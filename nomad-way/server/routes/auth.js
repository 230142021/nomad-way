'use strict';
// Site user accounts: registration with an e-mail code, login, password reset, Google sign-in.
// Mounted at /api/auth
const crypto = require('crypto');
const express = require('express');
const store = require('../storage');
const validate = require('../validate');
const auth = require('../auth');
const mailer = require('../mailer');
const google = require('../google');

const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const CODE_TTL_MIN = 15;          // a code is valid for 15 minutes
const RESEND_COOLDOWN_S = 60;     // at most one e-mail per minute per address
const MAX_ATTEMPTS = 5;           // wrong guesses before the code is burned
const USER_TOKEN_TTL = 1000 * 60 * 60 * 24 * 30; // 30 days

// ---------- helpers ----------
function fail(res, status, error, code, extra) {
  return res.status(status).json(Object.assign({ error }, code ? { code } : {}, extra || {}));
}

// Simple in-memory rate limit per IP and action.
const hits = new Map();
function limited(req, action, max, windowMs) {
  const key = action + ':' + req.ip;
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}
const tooMany = res => fail(res, 429, 'Too many requests, try again later', 'RATE_LIMITED');

function publicUser(u) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    verified: !!u.verified,
    hasPassword: !!u.password_hash,
    google: !!u.google_id,
    createdAt: u.created_at
  };
}
function session(u) {
  return { token: auth.signToken(u.id, 'user', USER_TOKEN_TTL), user: publicUser(u) };
}

// Creates a code, stores its hash and e-mails it. Throws { status, code, retryAfter } on cooldown / mail failure.
async function issueCode(user, purpose, lang) {
  const prev = await store.getCode(user.email, purpose);
  if (prev) {
    const wait = RESEND_COOLDOWN_S - Math.floor((Date.now() - new Date(prev.sent_at).getTime()) / 1000);
    if (wait > 0) { const e = new Error('Please wait before requesting a new code'); e.status = 429; e.code = 'COOLDOWN'; e.retryAfter = wait; throw e; }
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await store.saveCode(user.email, purpose, auth.hashCode(user.email, purpose, code), new Date(Date.now() + CODE_TTL_MIN * 60000));
  try {
    await mailer.sendCode({ to: user.email, name: user.name, purpose, code, lang, minutes: CODE_TTL_MIN });
  } catch (err) {
    console.error('Mail:', err.message);
    await store.deleteCode(user.email, purpose);
    const e = new Error('Could not send the e-mail, try again later'); e.status = 502; e.code = 'MAIL_FAILED'; throw e;
  }
}
function sendIssueError(res, e) {
  if (!e.status) throw e;
  return fail(res, e.status, e.message, e.code, e.retryAfter ? { retryAfter: e.retryAfter } : null);
}

// Checks a submitted code. Returns null when OK, otherwise an [status, message, code, extra] tuple.
async function checkCode(email, purpose, code) {
  const row = await store.getCode(email, purpose);
  if (!row) return [400, 'Code is invalid or expired, request a new one', 'CODE_EXPIRED'];
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await store.deleteCode(email, purpose);
    return [400, 'Code is invalid or expired, request a new one', 'CODE_EXPIRED'];
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await store.deleteCode(email, purpose);
    return [429, 'Too many wrong attempts, request a new code', 'TOO_MANY_ATTEMPTS'];
  }
  const expected = Buffer.from(row.code_hash);
  const given = Buffer.from(auth.hashCode(email, purpose, code));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    await store.bumpCodeAttempts(email, purpose);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    if (left <= 0) await store.deleteCode(email, purpose);
    return [400, 'Wrong code', 'INVALID_CODE', { attemptsLeft: Math.max(left, 0) }];
  }
  await store.deleteCode(email, purpose);
  return null;
}

// A real scrypt hash to compare against when the user does not exist (keeps response time similar).
const DUMMY_HASH = auth.hashPassword(crypto.randomBytes(12).toString('hex'));

// ---------- routes ----------

// What the frontend needs to know: is Google sign-in on, are e-mails really sent.
router.get('/config', (req, res) => {
  res.json({ googleClientId: google.clientId(), emailDelivery: mailer.enabled() });
});

// POST /api/auth/register { name, email, password, lang }
router.post('/register', wrap(async (req, res) => {
  if (limited(req, 'register', 10, 15 * 60000)) return tooMany(res);
  const { value: v, errors } = validate.register(req.body || {});
  if (errors.length) return fail(res, 400, 'Invalid fields: ' + errors.join(', '), 'VALIDATION');

  let user = await store.findUserByEmail(v.email);
  if (user && user.verified) return fail(res, 409, 'This e-mail is already registered. Log in or reset the password.', 'EMAIL_TAKEN');
  const hash = auth.hashPassword(v.password);
  if (user) user = await store.updateUser(user.id, { name: v.name, password_hash: hash }); // re-registering an unconfirmed e-mail
  else user = await store.createUser({ email: v.email, name: v.name, password_hash: hash });

  try { await issueCode(user, 'verify', v.lang); } catch (e) { return sendIssueError(res, e); }
  res.status(201).json({ ok: true, email: user.email, expiresInMinutes: CODE_TTL_MIN });
}));

// POST /api/auth/verify { email, code } -> { token, user }
router.post('/verify', wrap(async (req, res) => {
  if (limited(req, 'verify', 30, 15 * 60000)) return tooMany(res);
  const { value: v, errors } = validate.codeInput(req.body || {});
  if (errors.length) return fail(res, 400, 'Invalid fields: ' + errors.join(', '), 'VALIDATION');
  const user = await store.findUserByEmail(v.email);
  if (!user) return fail(res, 400, 'Code is invalid or expired, request a new one', 'CODE_EXPIRED');
  if (user.verified) return fail(res, 409, 'E-mail is already confirmed, just log in', 'ALREADY_VERIFIED');
  const bad = await checkCode(v.email, 'verify', v.code);
  if (bad) return fail(res, bad[0], bad[1], bad[2], bad[3]);
  const updated = await store.updateUser(user.id, { verified: true });
  res.json(session(updated));
}));

// POST /api/auth/resend { email, lang } — new confirmation code. Same answer whether or not the e-mail exists.
router.post('/resend', wrap(async (req, res) => {
  if (limited(req, 'resend', 10, 15 * 60000)) return tooMany(res);
  const { value: emailAddr, errors } = validate.email(req.body || {});
  if (errors.length) return fail(res, 400, 'Invalid fields: email', 'VALIDATION');
  const user = await store.findUserByEmail(emailAddr);
  if (user && !user.verified) {
    try { await issueCode(user, 'verify', req.body.lang); } catch (e) { return sendIssueError(res, e); }
  }
  res.json({ ok: true });
}));

// POST /api/auth/login { email, password } -> { token, user }
router.post('/login', wrap(async (req, res) => {
  if (limited(req, 'login', 20, 15 * 60000)) return tooMany(res);
  const { value: emailAddr } = validate.email(req.body || {});
  const password = String((req.body || {}).password || '');
  const user = emailAddr ? await store.findUserByEmail(emailAddr) : null;
  const ok = auth.verifyPassword(password, user && user.password_hash ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) {
    if (user && !user.password_hash && user.google_id) return fail(res, 401, 'This account uses Google sign-in. Use the Google button or reset the password.', 'USE_GOOGLE');
    return fail(res, 401, 'Wrong e-mail or password', 'INVALID_CREDENTIALS');
  }
  if (!user.verified) return fail(res, 403, 'E-mail is not confirmed yet', 'EMAIL_NOT_VERIFIED');
  res.json(session(user));
}));

// POST /api/auth/forgot { email, lang } — e-mails a reset code. Same answer whether or not the e-mail exists.
router.post('/forgot', wrap(async (req, res) => {
  if (limited(req, 'forgot', 10, 15 * 60000)) return tooMany(res);
  const { value: emailAddr, errors } = validate.email(req.body || {});
  if (errors.length) return fail(res, 400, 'Invalid fields: email', 'VALIDATION');
  const user = await store.findUserByEmail(emailAddr);
  if (user) {
    try { await issueCode(user, 'reset', req.body.lang); } catch (e) { return sendIssueError(res, e); }
  }
  res.json({ ok: true, expiresInMinutes: CODE_TTL_MIN });
}));

// POST /api/auth/reset { email, code, password } -> { token, user }
router.post('/reset', wrap(async (req, res) => {
  if (limited(req, 'reset', 30, 15 * 60000)) return tooMany(res);
  const { value: v, errors } = validate.codeInput(req.body || {}, true);
  if (errors.length) return fail(res, 400, 'Invalid fields: ' + errors.join(', '), 'VALIDATION');
  const user = await store.findUserByEmail(v.email);
  if (!user) return fail(res, 400, 'Code is invalid or expired, request a new one', 'CODE_EXPIRED');
  const bad = await checkCode(v.email, 'reset', v.code);
  if (bad) return fail(res, bad[0], bad[1], bad[2], bad[3]);
  // Proving access to the mailbox also confirms the e-mail. Old sessions are logged out.
  const updated = await store.updateUser(user.id, { password_hash: auth.hashPassword(v.password), verified: true, password_changed_at: new Date() });
  res.json(session(updated));
}));

// POST /api/auth/google { credential } -> { token, user }
router.post('/google', wrap(async (req, res) => {
  if (!google.enabled()) return fail(res, 503, 'Google sign-in is not configured', 'GOOGLE_DISABLED');
  if (limited(req, 'google', 30, 15 * 60000)) return tooMany(res);
  let info;
  try { info = await google.verifyCredential((req.body || {}).credential); } catch (e) {
    if (e.status === 401) return fail(res, 401, e.message, 'INVALID_GOOGLE_TOKEN');
    throw e;
  }
  let user = await store.findUserByGoogleId(info.sub);
  if (!user) {
    user = await store.findUserByEmail(info.email);
    if (user) {
      // Same e-mail registered before: link Google to it. Google has confirmed the address.
      const fields = { google_id: info.sub, verified: true };
      if (!user.verified) { fields.password_hash = ''; fields.password_changed_at = new Date(); } // unconfirmed password may belong to someone else
      user = await store.updateUser(user.id, fields);
    } else {
      user = await store.createUser({ email: info.email, name: info.name || info.email.split('@')[0], password_hash: '', verified: true, google_id: info.sub });
    }
  }
  res.json(session(user));
}));

module.exports = router;
module.exports.publicUser = publicUser;
module.exports.session = session;
