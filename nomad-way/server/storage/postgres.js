'use strict';
// PostgreSQL storage (used when DATABASE_URL is set).
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false
});

function rowToDestination(r) {
  return {
    slug: r.slug,
    name: { en: r.name_en, ru: r.name_ru },
    short: { en: r.short_en, ru: r.short_ru },
    description: { en: r.description_en, ru: r.description_ru },
    region: r.region,
    categories: r.categories,
    seasons: r.seasons,
    difficulty: r.difficulty,
    scene: r.scene,
    lat: r.lat,
    lng: r.lng,
    featured: r.featured,
    activities: r.activities,
    tips: { en: r.tips_en, ru: r.tips_ru },
    images: r.images,
    credits: r.credits || []
  };
}

function destinationParams(d) {
  return [
    d.slug, d.name.en, d.name.ru, d.short.en || '', d.short.ru || '', d.description.en || '', d.description.ru || '',
    d.region, d.categories, d.seasons, d.difficulty, d.scene || 'mountain', d.lat, d.lng, !!d.featured,
    d.activities || [], (d.tips && d.tips.en) || [], (d.tips && d.tips.ru) || [], d.images || [], d.credits || []
  ];
}

const COLS = 'slug, name_en, name_ru, short_en, short_ru, description_en, description_ru, region, categories, seasons, difficulty, scene, lat, lng, featured, activities, tips_en, tips_ru, images, credits';

module.exports = {
  kind: 'postgres',
  pool,

  async ping() { await pool.query('SELECT 1'); },

  async listDestinations() {
    const { rows } = await pool.query('SELECT * FROM destinations ORDER BY featured DESC, id ASC');
    return rows.map(rowToDestination);
  },
  async getDestination(slug) {
    const { rows } = await pool.query('SELECT * FROM destinations WHERE slug = $1', [slug]);
    return rows[0] ? rowToDestination(rows[0]) : null;
  },
  async createDestination(d) {
    const ph = destinationParams(d).map((_, i) => '$' + (i + 1)).join(', ');
    const { rows } = await pool.query(`INSERT INTO destinations (${COLS}) VALUES (${ph}) RETURNING *`, destinationParams(d));
    return rowToDestination(rows[0]);
  },
  async updateDestination(slug, d) {
    const sets = COLS.split(', ').map((c, i) => `${c} = $${i + 1}`).join(', ');
    const params = destinationParams(d).concat([slug]);
    const { rows } = await pool.query(`UPDATE destinations SET ${sets}, updated_at = NOW() WHERE slug = $${params.length} RETURNING *`, params);
    return rows[0] ? rowToDestination(rows[0]) : null;
  },
  async deleteDestination(slug) {
    const { rowCount } = await pool.query('DELETE FROM destinations WHERE slug = $1', [slug]);
    return rowCount > 0;
  },

  async listRoutes() {
    const { rows } = await pool.query('SELECT id, duration, data FROM route_templates ORDER BY position ASC, id ASC');
    return rows.map(r => Object.assign({ id: r.id, duration: r.duration }, r.data));
  },
  async replaceRoutes(routes) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM route_templates');
      for (let i = 0; i < routes.length; i++) {
        const { id, duration, ...data } = routes[i];
        await client.query('INSERT INTO route_templates (id, position, duration, data) VALUES ($1, $2, $3, $4)', [id, i, duration, data]);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async addMessage(m) {
    const { rows } = await pool.query(
      'INSERT INTO contact_messages (name, email, subject, message) VALUES ($1, $2, $3, $4) RETURNING *',
      [m.name, m.email, m.subject || '', m.message]
    );
    return rows[0];
  },
  async listMessages() {
    const { rows } = await pool.query('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 500');
    return rows;
  },

  async findAdmin(username) {
    const { rows } = await pool.query('SELECT * FROM admins WHERE username = $1', [username]);
    return rows[0] || null;
  },
  async upsertAdmin(username, passwordHash) {
    await pool.query(
      'INSERT INTO admins (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash',
      [username, passwordHash]
    );
  },

  // ----- site users -----
  async findUserByEmail(email) {
    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    return rows[0] || null;
  },
  async findUserByGoogleId(gid) {
    const { rows } = await pool.query('SELECT * FROM users WHERE google_id = $1', [gid]);
    return rows[0] || null;
  },
  async findUserById(id) {
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [Number(id) || 0]);
    return rows[0] || null;
  },
  async createUser(u) {
    const { rows } = await pool.query(
      'INSERT INTO users (email, name, password_hash, verified, google_id, password_changed_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [u.email, u.name, u.password_hash || '', !!u.verified, u.google_id || null, new Date()]
    );
    return rows[0];
  },
  // fields: any of name, password_hash, verified, password_changed_at
  async updateUser(id, fields) {
    const allowed = ['name', 'password_hash', 'verified', 'password_changed_at', 'google_id'];
    const keys = Object.keys(fields).filter(k => allowed.includes(k));
    if (!keys.length) return this.findUserById(id);
    const sets = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
    const { rows } = await pool.query(`UPDATE users SET ${sets} WHERE id = $${keys.length + 1} RETURNING *`, keys.map(k => fields[k]).concat([id]));
    return rows[0] || null;
  },

  async saveCode(email, purpose, codeHash, expiresAt) {
    await pool.query(
      `INSERT INTO email_codes (email, purpose, code_hash, attempts, expires_at, sent_at) VALUES ($1, $2, $3, 0, $4, NOW())
       ON CONFLICT (email, purpose) DO UPDATE SET code_hash = EXCLUDED.code_hash, attempts = 0, expires_at = EXCLUDED.expires_at, sent_at = NOW()`,
      [email, purpose, codeHash, expiresAt]
    );
  },
  async getCode(email, purpose) {
    const { rows } = await pool.query('SELECT * FROM email_codes WHERE email = $1 AND purpose = $2', [email, purpose]);
    return rows[0] || null;
  },
  async bumpCodeAttempts(email, purpose) {
    await pool.query('UPDATE email_codes SET attempts = attempts + 1 WHERE email = $1 AND purpose = $2', [email, purpose]);
  },
  async deleteCode(email, purpose) {
    await pool.query('DELETE FROM email_codes WHERE email = $1 AND purpose = $2', [email, purpose]);
  },

  async listFavorites(userId) {
    const { rows } = await pool.query('SELECT slug FROM user_favorites WHERE user_id = $1 ORDER BY created_at ASC', [userId]);
    return rows.map(r => r.slug);
  },
  async addFavorite(userId, slug) {
    await pool.query('INSERT INTO user_favorites (user_id, slug) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, slug]);
  },
  async removeFavorite(userId, slug) {
    const { rowCount } = await pool.query('DELETE FROM user_favorites WHERE user_id = $1 AND slug = $2', [userId, slug]);
    return rowCount > 0;
  },
  async setFavorites(userId, slugs) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_favorites WHERE user_id = $1', [userId]);
      // clock_timestamp() (not NOW()) keeps the given order inside one transaction
      for (const s of slugs) await client.query('INSERT INTO user_favorites (user_id, slug, created_at) VALUES ($1, $2, clock_timestamp()) ON CONFLICT DO NOTHING', [userId, s]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async listTrips(userId) {
    const { rows } = await pool.query('SELECT id, title, plan, created_at FROM user_trips WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [userId]);
    return rows;
  },
  async countTrips(userId) {
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM user_trips WHERE user_id = $1', [userId]);
    return rows[0].n;
  },
  async addTrip(userId, title, plan) {
    const { rows } = await pool.query(
      'INSERT INTO user_trips (user_id, title, plan) VALUES ($1, $2, $3) RETURNING id, title, plan, created_at',
      [userId, title, plan]
    );
    return rows[0];
  },
  async deleteTrip(userId, id) {
    const { rowCount } = await pool.query('DELETE FROM user_trips WHERE user_id = $1 AND id = $2', [userId, Number(id) || 0]);
    return rowCount > 0;
  }
};
