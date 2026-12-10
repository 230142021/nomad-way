'use strict';
// JSON-file storage — fallback for quick local demos when DATABASE_URL is not set.
// Production should use PostgreSQL (see storage/postgres.js).
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '..', 'data', 'db.json');
const PUBLIC_DATA = path.join(__dirname, '..', '..', 'public', 'data');

function load() {
  if (!fs.existsSync(FILE)) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const seed = {
      destinations: JSON.parse(fs.readFileSync(path.join(PUBLIC_DATA, 'destinations.json'), 'utf8')),
      routes: JSON.parse(fs.readFileSync(path.join(PUBLIC_DATA, 'routes.json'), 'utf8')),
      messages: [],
      admins: []
    };
    fs.writeFileSync(FILE, JSON.stringify(seed, null, 2));
  }
  const db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  // Collections added in later versions
  db.users = db.users || [];
  db.codes = db.codes || [];
  db.favorites = db.favorites || [];
  db.trips = db.trips || [];
  db.bookings = db.bookings || [];
  return db;
}
const nextId = list => list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
function save(db) {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

module.exports = {
  kind: 'jsonfile',
  async ping() { load(); },

  async listDestinations() {
    return load().destinations.slice().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  },
  async getDestination(slug) { return load().destinations.find(d => d.slug === slug) || null; },
  async createDestination(d) {
    const db = load();
    if (db.destinations.some(x => x.slug === d.slug)) { const e = new Error('Slug already exists'); e.code = '23505'; throw e; }
    db.destinations.push(d); save(db); return d;
  },
  async updateDestination(slug, d) {
    const db = load();
    const i = db.destinations.findIndex(x => x.slug === slug);
    if (i === -1) return null;
    if (d.slug !== slug && db.destinations.some(x => x.slug === d.slug)) { const e = new Error('Slug already exists'); e.code = '23505'; throw e; }
    db.destinations[i] = d; save(db); return d;
  },
  async deleteDestination(slug) {
    const db = load();
    const before = db.destinations.length;
    db.destinations = db.destinations.filter(x => x.slug !== slug);
    save(db);
    return db.destinations.length < before;
  },

  async listRoutes() { return load().routes; },
  async replaceRoutes(routes) { const db = load(); db.routes = routes; save(db); },

  async addMessage(m) {
    const db = load();
    const row = { id: Date.now(), name: m.name, email: m.email, subject: m.subject || '', message: m.message, created_at: new Date().toISOString() };
    db.messages.unshift(row); save(db); return row;
  },
  async listMessages() { return load().messages; },

  async findAdmin(username) { return load().admins.find(a => a.username === username) || null; },
  async upsertAdmin(username, passwordHash) {
    const db = load();
    const a = db.admins.find(x => x.username === username);
    if (a) a.password_hash = passwordHash; else db.admins.push({ username, password_hash: passwordHash });
    save(db);
  },

  // ----- site users -----
  async findUserByEmail(email) { return load().users.find(u => u.email === email) || null; },
  async findUserByGoogleId(gid) { return load().users.find(u => u.google_id === gid) || null; },
  async findUserById(id) { return load().users.find(u => u.id === Number(id)) || null; },
  async createUser(u) {
    const db = load();
    if (db.users.some(x => x.email === u.email)) { const e = new Error('Email exists'); e.code = '23505'; throw e; }
    const now = new Date().toISOString();
    const row = { id: nextId(db.users), email: u.email, name: u.name, password_hash: u.password_hash || '', verified: !!u.verified, google_id: u.google_id || null, password_changed_at: now, created_at: now };
    db.users.push(row); save(db); return row;
  },
  async updateUser(id, fields) {
    const db = load();
    const u = db.users.find(x => x.id === Number(id));
    if (!u) return null;
    ['name', 'password_hash', 'verified', 'password_changed_at', 'google_id'].forEach(k => {
      if (k in fields) u[k] = fields[k] instanceof Date ? fields[k].toISOString() : fields[k];
    });
    save(db); return u;
  },

  async saveCode(email, purpose, codeHash, expiresAt) {
    const db = load();
    db.codes = db.codes.filter(c => !(c.email === email && c.purpose === purpose));
    db.codes.push({ email, purpose, code_hash: codeHash, attempts: 0, expires_at: new Date(expiresAt).toISOString(), sent_at: new Date().toISOString() });
    save(db);
  },
  async getCode(email, purpose) { return load().codes.find(c => c.email === email && c.purpose === purpose) || null; },
  async bumpCodeAttempts(email, purpose) {
    const db = load();
    const c = db.codes.find(x => x.email === email && x.purpose === purpose);
    if (c) { c.attempts++; save(db); }
  },
  async deleteCode(email, purpose) {
    const db = load();
    db.codes = db.codes.filter(c => !(c.email === email && c.purpose === purpose));
    save(db);
  },

  async listFavorites(userId) { return load().favorites.filter(f => f.user_id === userId).map(f => f.slug); },
  async addFavorite(userId, slug) {
    const db = load();
    if (!db.favorites.some(f => f.user_id === userId && f.slug === slug)) { db.favorites.push({ user_id: userId, slug }); save(db); }
  },
  async removeFavorite(userId, slug) {
    const db = load();
    const before = db.favorites.length;
    db.favorites = db.favorites.filter(f => !(f.user_id === userId && f.slug === slug));
    save(db);
    return db.favorites.length < before;
  },
  async setFavorites(userId, slugs) {
    const db = load();
    db.favorites = db.favorites.filter(f => f.user_id !== userId).concat([...new Set(slugs)].map(slug => ({ user_id: userId, slug })));
    save(db);
  },

  async listTrips(userId) {
    return load().trips.filter(t => t.user_id === userId)
      .sort((a, b) => b.id - a.id)
      .map(({ user_id, ...t }) => t); // eslint-disable-line no-unused-vars
  },
  async countTrips(userId) { return load().trips.filter(t => t.user_id === userId).length; },
  async addTrip(userId, title, plan) {
    const db = load();
    const row = { id: nextId(db.trips), user_id: userId, title, plan, created_at: new Date().toISOString() };
    db.trips.push(row); save(db);
    const { user_id, ...trip } = row; // eslint-disable-line no-unused-vars
    return trip;
  },
  async deleteTrip(userId, id) {
    const db = load();
    const before = db.trips.length;
    db.trips = db.trips.filter(t => !(t.user_id === userId && t.id === Number(id)));
    save(db);
    return db.trips.length < before;
  },

  // ----- tour bookings -----
  async createBooking(b) {
    const db = load();
    const now = new Date().toISOString();
    const row = Object.assign({ id: nextId(db.bookings), status: 'pending', admin_note: '', created_at: now, updated_at: now }, b);
    db.bookings.push(row); save(db);
    return this.getBooking(row.id);
  },
  async getBooking(id) {
    const db = load();
    const b = db.bookings.find(x => x.id === Number(id));
    if (!b) return null;
    const u = db.users.find(x => x.id === b.user_id);
    return Object.assign({}, b, { user_email: u ? u.email : null });
  },
  async listBookingsByUser(userId) {
    const db = load();
    const ids = db.bookings.filter(b => b.user_id === userId).sort((a, b) => b.id - a.id).map(b => b.id);
    return Promise.all(ids.map(id => this.getBooking(id)));
  },
  async listBookings(status) {
    const db = load();
    let list = db.bookings.slice();
    if (status) list = list.filter(b => b.status === status).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id);
    else list.sort((a, b) => b.id - a.id);
    return Promise.all(list.map(b => this.getBooking(b.id)));
  },
  async findActiveBooking(userId, templateId, startDate) {
    return load().bookings.find(b => b.user_id === userId && b.template_id === templateId && b.start_date === startDate && ['pending', 'confirmed'].includes(b.status)) || null;
  },
  async updateBooking(id, fields) {
    const db = load();
    const b = db.bookings.find(x => x.id === Number(id));
    if (!b) return null;
    ['status', 'admin_note'].forEach(k => { if (k in fields) b[k] = fields[k]; });
    b.updated_at = new Date().toISOString();
    save(db);
    return this.getBooking(id);
  }
};
