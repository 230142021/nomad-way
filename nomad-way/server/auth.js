'use strict';
// Password hashing (scrypt) and signed admin tokens (HMAC-SHA256) using only Node's crypto.
const crypto = require('crypto');

const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  if (!stored || stored.indexOf(':') === -1) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(password), salt, 64);
  const known = Buffer.from(hash, 'hex');
  return known.length === test.length && crypto.timingSafeEqual(known, test);
}

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }

// role: 'admin' (admin panel) or 'user' (site visitor account). Admin tokens never open user routes and vice versa.
function signToken(sub, role, ttlMs) {
  const now = Date.now();
  const payload = b64url(JSON.stringify({ sub: String(sub), role: role || 'admin', iat: now, exp: now + (ttlMs || TOKEN_TTL_MS) }));
  const sig = b64url(crypto.createHmac('sha256', SECRET).update(payload).digest());
  return payload + '.' + sig;
}

function verifyToken(token) {
  if (!token || token.indexOf('.') === -1) return null;
  const [payload, sig] = token.split('.');
  const expected = b64url(crypto.createHmac('sha256', SECRET).update(payload).digest());
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
    return data.exp > Date.now() ? data : null;
  } catch (e) { return null; }
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const data = verifyToken(token);
  if (!data || (data.role && data.role !== 'admin')) return res.status(401).json({ error: 'Unauthorized' });
  req.admin = data.sub;
  next();
}

function bearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

// Keyed hash for one-time e-mail codes (so a leaked database does not reveal valid codes).
function hashCode(email, purpose, code) {
  return crypto.createHmac('sha256', SECRET).update(email + '|' + purpose + '|' + code).digest('hex');
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken, requireAdmin, bearer, hashCode };
