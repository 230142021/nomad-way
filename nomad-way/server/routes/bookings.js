'use strict';
// Tour bookings.
//   Public:  POST /api/bookings/quote                  price + dates for a route (no account needed)
//   User:    GET/POST /api/me/bookings, POST /api/me/bookings/:id/cancel   (mounted from routes/me.js)
//   Admin:   GET /api/admin/bookings, PATCH /api/admin/bookings/:id        (mounted from routes/admin.js)
const express = require('express');
const store = require('../storage');
const booking = require('../booking');
const telegram = require('../telegram');
const mailer = require('../mailer');

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ACTIVE = 10;

function view(b, forAdmin) {
  const v = {
    id: b.id,
    templateId: b.template_id,
    title: b.title,
    plan: b.plan,
    startDate: b.start_date,
    endDate: b.end_date,
    adults: b.adults,
    children: b.children,
    name: b.name,
    phone: b.phone,
    email: b.email,
    comment: b.comment,
    price: b.price,
    currency: b.currency,
    status: b.status,
    adminNote: b.admin_note,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
    canCancel: booking.canUserCancel(b).ok
  };
  if (forAdmin) { v.userId = b.user_id; v.userEmail = b.user_email; }
  return v;
}

function validationFail(res, errors) {
  return res.status(400).json(Object.assign({ error: errors[0].message, code: errors[0].code, fields: errors }, errors[0].earliest ? { earliest: errors[0].earliest } : {}));
}

async function planFrom(body) {
  const [destinations, templates] = await Promise.all([store.listDestinations(), store.listRoutes()]);
  return booking.rebuildPlan(body || {}, destinations, templates);
}

// ---------- public ----------
const publicRouter = express.Router();

// POST /api/bookings/quote { plan | input, startDate, adults, children }
publicRouter.post('/quote', wrap(async (req, res) => {
  const plan = await planFrom(req.body);
  if (!plan) return res.status(400).json({ error: 'plan (result of /api/planner) or input is required', code: 'VALIDATION' });
  const { value, errors } = booking.checkRequest(req.body || {}, plan);
  // A quote is useful even with a bad date: return the price and the problems together.
  const peopleOk = !errors.some(e => e.field === 'adults' || e.field === 'children');
  res.json({
    ok: errors.length === 0,
    errors,
    quote: peopleOk ? booking.quote(plan, value.startDate, value.adults, value.children) : null,
    plan
  });
}));

// ---------- user (needs req.user, set by routes/me.js) ----------
const userRouter = express.Router();

userRouter.get('/', wrap(async (req, res) => {
  res.json((await store.listBookingsByUser(req.user.id)).map(b => view(b)));
}));

// POST /api/me/bookings { plan | input, startDate, adults, children, name, phone, email?, comment?, lang? }
userRouter.post('/', wrap(async (req, res) => {
  const body = req.body || {};
  const plan = await planFrom(body);
  if (!plan) return res.status(400).json({ error: 'plan (result of /api/planner) or input is required', code: 'VALIDATION' });
  const { value, errors } = booking.checkRequest(body, plan);

  const name = String(body.name == null ? req.user.name : body.name).trim().slice(0, 100);
  const phone = String(body.phone || '').trim().slice(0, 30);
  const email = String(body.email || req.user.email).trim().toLowerCase().slice(0, 150);
  const comment = String(body.comment || '').trim().slice(0, 1000);
  if (!name) errors.push({ field: 'name', code: 'VALIDATION', message: 'name is required' });
  if (!/^\+?[\d\s()-]{7,20}$/.test(phone) || phone.replace(/\D/g, '').length < 7) errors.push({ field: 'phone', code: 'INVALID_PHONE', message: 'phone must contain at least 7 digits, e.g. +996 555 123 456' });
  if (!EMAIL_RE.test(email)) errors.push({ field: 'email', code: 'VALIDATION', message: 'email is invalid' });
  if (errors.length) return validationFail(res, errors);

  if (await store.findActiveBooking(req.user.id, plan.template.id, value.startDate)) {
    return res.status(409).json({ error: 'You already have a booking of this route on this date', code: 'DUPLICATE_BOOKING' });
  }
  const active = (await store.listBookingsByUser(req.user.id)).filter(b => b.status === 'pending' || b.status === 'confirmed');
  if (active.length >= MAX_ACTIVE) return res.status(400).json({ error: `At most ${MAX_ACTIVE} active bookings`, code: 'LIMIT' });

  const q = booking.quote(plan, value.startDate, value.adults, value.children);
  const b = await store.createBooking({
    user_id: req.user.id,
    template_id: plan.template.id,
    title: plan.template.title,
    plan,
    start_date: q.startDate,
    end_date: q.endDate,
    adults: q.adults,
    children: q.children,
    name, phone, email, comment,
    price: q.total,
    currency: q.currency
  });

  telegram.send(telegram.bookingMessage(b, 'new')).catch(err => console.error('Telegram:', err.message));
  mailer.sendBooking(b, 'created', body.lang).catch(err => console.error('Mail:', err.message));
  res.status(201).json(view(b));
}));

// POST /api/me/bookings/:id/cancel
userRouter.post('/:id/cancel', wrap(async (req, res) => {
  const b = await store.getBooking(req.params.id);
  if (!b || b.user_id !== req.user.id) return res.status(404).json({ error: 'Booking not found' });
  const check = booking.canUserCancel(b);
  if (!check.ok) {
    return res.status(409).json(check.code === 'TOO_LATE'
      ? { error: `Bookings can be cancelled online until ${booking.CANCEL_DAYS_BEFORE} days before the start. Please contact us.`, code: 'TOO_LATE' }
      : { error: 'This booking is already ' + b.status, code: 'FINAL_STATUS' });
  }
  const updated = await store.updateBooking(b.id, { status: 'cancelled' });
  telegram.send(telegram.bookingMessage(updated, 'cancelled')).catch(err => console.error('Telegram:', err.message));
  res.json(view(updated));
}));

// ---------- admin (needs requireAdmin, set by routes/admin.js) ----------
const adminRouter = express.Router();

adminRouter.get('/', wrap(async (req, res) => {
  const status = req.query.status;
  if (status && !booking.STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status', code: 'VALIDATION' });
  res.json((await store.listBookings(status)).map(b => view(b, true)));
}));

// PATCH /api/admin/bookings/:id { status?, adminNote?, lang? }
adminRouter.patch('/:id', wrap(async (req, res) => {
  const b = await store.getBooking(req.params.id);
  if (!b) return res.status(404).json({ error: 'Booking not found' });
  const body = req.body || {};
  const fields = {};
  if (body.adminNote != null) fields.admin_note = String(body.adminNote).trim().slice(0, 1000);
  if (body.status != null && body.status !== b.status) {
    if (!booking.STATUSES.includes(body.status)) return res.status(400).json({ error: 'Unknown status', code: 'VALIDATION' });
    if (!booking.ADMIN_TRANSITIONS[b.status].includes(body.status)) {
      return res.status(409).json({ error: `Cannot change status from ${b.status} to ${body.status}`, code: 'INVALID_TRANSITION', allowed: booking.ADMIN_TRANSITIONS[b.status] });
    }
    fields.status = body.status;
  }
  if (!Object.keys(fields).length) return res.json(view(b, true));
  const updated = await store.updateBooking(b.id, fields);
  if (fields.status) mailer.sendBooking(updated, 'status', body.lang).catch(err => console.error('Mail:', err.message));
  res.json(view(updated, true));
}));

module.exports = { publicRouter, userRouter, adminRouter, view };
