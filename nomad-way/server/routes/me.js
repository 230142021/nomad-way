'use strict';
// The logged-in user's own data: profile, favorites, saved trips.
// Mounted at /api/me — every route needs "Authorization: Bearer <user token>".
const express = require('express');
const store = require('../storage');
const validate = require('../validate');
const auth = require('../auth');
const { publicUser, session } = require('./auth');

const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const MAX_TRIPS = 50;
const MAX_FAVORITES = 200;

// Accepts only user tokens of an existing, confirmed user, issued after the last password change.
const requireUser = wrap(async (req, res, next) => {
  const data = auth.verifyToken(auth.bearer(req));
  if (!data || data.role !== 'user') return res.status(401).json({ error: 'Unauthorized' });
  const user = await store.findUserById(data.sub);
  if (!user || !user.verified) return res.status(401).json({ error: 'Unauthorized' });
  if (data.iat < new Date(user.password_changed_at).getTime()) return res.status(401).json({ error: 'Session expired, log in again' });
  req.user = user;
  next();
});
router.use(requireUser);

// ----- profile -----
router.get('/', (req, res) => res.json(publicUser(req.user)));

// PATCH /api/me { name }
router.patch('/', wrap(async (req, res) => {
  const name = typeof (req.body || {}).name === 'string' ? req.body.name.trim().slice(0, 60) : '';
  if (!name) return res.status(400).json({ error: 'Invalid fields: name', code: 'VALIDATION' });
  res.json(publicUser(await store.updateUser(req.user.id, { name })));
}));

// POST /api/me/password { currentPassword, newPassword } -> { token, user } (other sessions are logged out)
router.post('/password', wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!validate.passwordOk(newPassword)) return res.status(400).json({ error: 'Invalid fields: newPassword (8–128 characters)', code: 'VALIDATION' });
  // Accounts created with Google have no password yet: they can set one without the current password.
  if (req.user.password_hash && !auth.verifyPassword(String(currentPassword || ''), req.user.password_hash)) {
    return res.status(400).json({ error: 'Current password is wrong', code: 'WRONG_PASSWORD' });
  }
  const updated = await store.updateUser(req.user.id, { password_hash: auth.hashPassword(newPassword), password_changed_at: new Date() });
  res.json(session(updated));
}));

// ----- favorites (destination slugs) -----
async function existingSlugs() {
  return new Set((await store.listDestinations()).map(d => d.slug));
}

router.get('/favorites', wrap(async (req, res) => {
  res.json(await store.listFavorites(req.user.id));
}));

// PUT /api/me/favorites ["issyk-kul", ...] — replace the whole list (used to sync favorites saved before login)
router.put('/favorites', wrap(async (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Body must be an array of slugs', code: 'VALIDATION' });
  const known = await existingSlugs();
  const slugs = [...new Set(req.body.filter(s => typeof s === 'string' && known.has(s)))].slice(0, MAX_FAVORITES);
  await store.setFavorites(req.user.id, slugs);
  res.json(await store.listFavorites(req.user.id));
}));

router.post('/favorites/:slug', wrap(async (req, res) => {
  if (!(await store.getDestination(req.params.slug))) return res.status(404).json({ error: 'Destination not found' });
  const current = await store.listFavorites(req.user.id);
  if (!current.includes(req.params.slug) && current.length >= MAX_FAVORITES) return res.status(400).json({ error: 'Favorites limit reached (' + MAX_FAVORITES + ')', code: 'LIMIT' });
  await store.addFavorite(req.user.id, req.params.slug);
  res.status(201).json(await store.listFavorites(req.user.id));
}));

router.delete('/favorites/:slug', wrap(async (req, res) => {
  await store.removeFavorite(req.user.id, req.params.slug);
  res.json(await store.listFavorites(req.user.id));
}));

// ----- tour bookings -----
router.use('/bookings', require('./bookings').userRouter);

// ----- saved trips (results of the Trip Planner) -----
router.get('/trips', wrap(async (req, res) => {
  res.json(await store.listTrips(req.user.id));
}));

// POST /api/me/trips { plan, title? }
router.post('/trips', wrap(async (req, res) => {
  const { value, errors } = validate.trip(req.body || {});
  if (errors.length) return res.status(400).json({ error: 'Invalid fields: ' + errors.join(', '), code: 'VALIDATION' });
  if ((await store.countTrips(req.user.id)) >= MAX_TRIPS) return res.status(400).json({ error: 'Trip limit reached (' + MAX_TRIPS + '), delete old ones first', code: 'LIMIT' });
  res.status(201).json(await store.addTrip(req.user.id, value.title, value.plan));
}));

router.delete('/trips/:id', wrap(async (req, res) => {
  const ok = await store.deleteTrip(req.user.id, req.params.id);
  if (!ok) return res.status(404).json({ error: 'Trip not found' });
  res.json({ ok: true });
}));

module.exports = router;
