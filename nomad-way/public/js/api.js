/*
 * Nomad Way — data layer.
 * "server" mode: talks to the Node.js/Express REST API (PostgreSQL behind it).
 * "local" mode: runs fully in the browser (demo / static hosting) using bundled JSON + localStorage.
 */
(function (root) {
  'use strict';

  var LS = {
    get: function (k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } }
  };
  var mem = {};

  function fetchJSON(url, opts, timeout) {
    opts = opts || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctrl) opts.signal = ctrl.signal;
    var timer = ctrl && timeout ? setTimeout(function () { ctrl.abort(); }, timeout) : null;
    return fetch(url, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) { var err = new Error(body.error || ('HTTP ' + res.status)); err.status = res.status; err.code = body.code; err.data = body; throw err; }
        return body;
      });
    });
  }

  var API = {
    mode: 'local',
    token: LS.get('nw_admin_token', null),

    init: function () {
      if (root.__STATIC__) { API.mode = 'local'; return Promise.resolve('local'); }
      // Opened as a file (no server at all) → demo mode right away.
      if (!/^https?:$/.test(location.protocol)) { API.mode = 'local'; return Promise.resolve('local'); }
      // The page itself came from our server, so the API is there — it may just be slow (free hosting wakes up,
      // the database answers late). Wait up to ~20 s with retries instead of falling back to demo mode after 1.5 s.
      var waits = [5000, 7000, 8000];
      function attempt(i) {
        return fetchJSON('/api/health', { cache: 'no-store' }, waits[i])
          .then(function (r) { if (!r || !r.ok) throw new Error('not ok'); API.mode = 'server'; return 'server'; })
          .catch(function (err) {
            // A 404 means this is plain static hosting without the Node.js server: demo mode.
            if (err && err.status === 404) { API.mode = 'local'; return 'local'; }
            if (i + 1 < waits.length) return new Promise(function (res) { setTimeout(res, 800); }).then(function () { return attempt(i + 1); });
            API.mode = 'local'; return 'local';
          });
      }
      return attempt(0);
    },

    i18n: function (lang) {
      if (root.__I18N__ && root.__I18N__[lang]) return Promise.resolve(root.__I18N__[lang]);
      return fetchJSON('i18n/' + lang + '.json');
    },

    // ----- bundled data (local mode) -----
    _bundled: function (name) {
      if (mem[name]) return Promise.resolve(mem[name]);
      if (root.__DATA__ && root.__DATA__[name]) { mem[name] = root.__DATA__[name]; return Promise.resolve(mem[name]); }
      return fetchJSON('data/' + name + '.json').then(function (d) { mem[name] = d; return d; });
    },
    _localDestinations: function () {
      var saved = LS.get('nw_local_destinations', null);
      return saved ? Promise.resolve(saved) : API._bundled('destinations');
    },
    _localRoutes: function () {
      var saved = LS.get('nw_local_routes', null);
      return saved ? Promise.resolve(saved) : API._bundled('routes');
    },

    // ----- public -----
    destinations: function () {
      if (API.mode === 'server') return fetchJSON('/api/destinations');
      return API._localDestinations();
    },
    destination: function (slug) {
      if (API.mode === 'server') return fetchJSON('/api/destinations/' + encodeURIComponent(slug));
      return API._localDestinations().then(function (list) {
        var d = list.filter(function (x) { return x.slug === slug; })[0];
        if (!d) { var e = new Error('Not found'); e.status = 404; throw e; }
        return d;
      });
    },
    routes: function () {
      if (API.mode === 'server') return fetchJSON('/api/routes');
      return API._localRoutes();
    },
    planner: function (input) {
      if (API.mode === 'server') {
        return fetchJSON('/api/planner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      }
      return Promise.all([API._localDestinations(), API._localRoutes()]).then(function (r) {
        return root.NomadPlanner.generate(input, r[0], r[1]);
      });
    },
    contact: function (msg) {
      if (API.mode === 'server') {
        return fetchJSON('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
      }
      var list = LS.get('nw_local_messages', []);
      list.unshift(Object.assign({ id: Date.now(), created_at: new Date().toISOString() }, msg));
      LS.set('nw_local_messages', list);
      return new Promise(function (res) { setTimeout(function () { res({ ok: true }); }, 500); });
    },

    // ----- admin -----
    admin: {
      isLoggedIn: function () { return !!API.token; },
      _auth: function () { return { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API.token }; },
      login: function (username, password) {
        if (API.mode === 'server') {
          return fetchJSON('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: username, password: password }) })
            .then(function (r) { API.token = r.token; LS.set('nw_admin_token', r.token); return r; });
        }
        if (username === 'admin' && password === 'admin123') {
          API.token = 'local-demo'; LS.set('nw_admin_token', API.token); return Promise.resolve({ token: API.token });
        }
        var e = new Error('Invalid credentials'); e.status = 401; return Promise.reject(e);
      },
      logout: function () { API.token = null; LS.del('nw_admin_token'); },
      bookings: function (status) {
        if (API.mode !== 'server') return Promise.resolve([]);
        return fetchJSON('/api/admin/bookings' + (status ? '?status=' + encodeURIComponent(status) : ''), { headers: API.admin._auth() });
      },
      updateBooking: function (id, fields) {
        return fetchJSON('/api/admin/bookings/' + encodeURIComponent(id), { method: 'PATCH', headers: API.admin._auth(), body: JSON.stringify(fields) });
      },
      saveDestination: function (d, isNew) {
        if (API.mode === 'server') {
          var url = isNew ? '/api/admin/destinations' : '/api/admin/destinations/' + encodeURIComponent(d._originalSlug || d.slug);
          return fetchJSON(url, { method: isNew ? 'POST' : 'PUT', headers: API.admin._auth(), body: JSON.stringify(d) });
        }
        return API._localDestinations().then(function (list) {
          list = list.slice();
          var orig = d._originalSlug || d.slug;
          var clean = Object.assign({}, d); delete clean._originalSlug;
          if (isNew) {
            if (list.some(function (x) { return x.slug === clean.slug; })) throw new Error('Slug already exists');
            list.push(clean);
          } else {
            var i = list.findIndex(function (x) { return x.slug === orig; });
            if (i === -1) throw new Error('Not found');
            list[i] = clean;
          }
          LS.set('nw_local_destinations', list);
          return clean;
        });
      },
      deleteDestination: function (slug) {
        if (API.mode === 'server') {
          return fetchJSON('/api/admin/destinations/' + encodeURIComponent(slug), { method: 'DELETE', headers: API.admin._auth() });
        }
        return API._localDestinations().then(function (list) {
          LS.set('nw_local_destinations', list.filter(function (x) { return x.slug !== slug; }));
          return { ok: true };
        });
      },
      messages: function () {
        if (API.mode === 'server') return fetchJSON('/api/admin/messages', { headers: API.admin._auth() });
        return Promise.resolve(LS.get('nw_local_messages', []));
      },
      saveRoutes: function (routes) {
        if (API.mode === 'server') {
          return fetchJSON('/api/admin/routes', { method: 'PUT', headers: API.admin._auth(), body: JSON.stringify(routes) });
        }
        LS.set('nw_local_routes', routes);
        return Promise.resolve({ ok: true });
      },
      resetDemo: function () {
        LS.del('nw_local_destinations'); LS.del('nw_local_routes'); LS.del('nw_local_messages');
      }
    },

    // ----- site user accounts (server mode only) -----
    user: {
      token: LS.get('nw_user_token', null),
      info: LS.get('nw_user', null),
      _config: null,
      available: function () { return API.mode === 'server'; },
      isLoggedIn: function () { return API.mode === 'server' && !!API.user.token; },
      _h: function () { return { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API.user.token }; },
      _post: function (url, body) { return fetchJSON(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); },
      _req: function (method, url, body) {
        return fetchJSON(url, { method: method, headers: API.user._h(), body: body === undefined ? undefined : JSON.stringify(body) });
      },
      // Stores { token, user } returned by verify / login / reset / google
      setSession: function (r) {
        API.user.token = r.token; API.user.info = r.user;
        LS.set('nw_user_token', r.token); LS.set('nw_user', r.user);
        return r;
      },
      logout: function () { API.user.token = null; API.user.info = null; LS.del('nw_user_token'); LS.del('nw_user'); },
      config: function () {
        if (API.user._config) return Promise.resolve(API.user._config);
        return fetchJSON('/api/auth/config').then(function (c) { API.user._config = c; return c; });
      },
      register: function (name, email, password, lang) { return API.user._post('/api/auth/register', { name: name, email: email, password: password, lang: lang }); },
      verify: function (email, code) { return API.user._post('/api/auth/verify', { email: email, code: code }).then(API.user.setSession); },
      resend: function (email, lang) { return API.user._post('/api/auth/resend', { email: email, lang: lang }); },
      login: function (email, password) { return API.user._post('/api/auth/login', { email: email, password: password }).then(API.user.setSession); },
      forgot: function (email, lang) { return API.user._post('/api/auth/forgot', { email: email, lang: lang }); },
      reset: function (email, code, password) { return API.user._post('/api/auth/reset', { email: email, code: code, password: password }).then(API.user.setSession); },
      google: function (credential) { return API.user._post('/api/auth/google', { credential: credential }).then(API.user.setSession); },
      me: function () {
        return API.user._req('GET', '/api/me').then(function (u) { API.user.info = u; LS.set('nw_user', u); return u; });
      },
      updateName: function (name) {
        return API.user._req('PATCH', '/api/me', { name: name }).then(function (u) { API.user.info = u; LS.set('nw_user', u); return u; });
      },
      changePassword: function (current, next) {
        return API.user._req('POST', '/api/me/password', { currentPassword: current, newPassword: next }).then(API.user.setSession);
      },
      favorites: function () { return API.user._req('GET', '/api/me/favorites'); },
      setFavorites: function (slugs) { return API.user._req('PUT', '/api/me/favorites', slugs); },
      addFavorite: function (slug) { return API.user._req('POST', '/api/me/favorites/' + encodeURIComponent(slug)); },
      removeFavorite: function (slug) { return API.user._req('DELETE', '/api/me/favorites/' + encodeURIComponent(slug)); },
      trips: function () { return API.user._req('GET', '/api/me/trips'); },
      addTrip: function (plan) { return API.user._req('POST', '/api/me/trips', { plan: plan }); },
      deleteTrip: function (id) { return API.user._req('DELETE', '/api/me/trips/' + encodeURIComponent(id)); },
      bookings: function () { return API.user._req('GET', '/api/me/bookings'); },
      book: function (data) { return API.user._req('POST', '/api/me/bookings', data); },
      cancelBooking: function (id) { return API.user._req('POST', '/api/me/bookings/' + encodeURIComponent(id) + '/cancel'); }
    },

    // Price + date checks for a route (no account needed)
    bookingQuote: function (plan, startDate, adults, children) {
      return fetchJSON('/api/bookings/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: plan, startDate: startDate, adults: adults, children: children }) });
    },

    // ----- browser storage for visitors -----
    store: LS
  };

  root.NomadAPI = API;
})(typeof self !== 'undefined' ? self : this);
