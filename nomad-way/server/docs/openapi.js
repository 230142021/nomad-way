'use strict';
// OpenAPI 3.0 specification for the Nomad Way REST API.
// Rendered by Swagger UI at /api-docs (raw JSON at /api-docs.json).

const REGIONS = ['chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];
const CATEGORIES = ['nature', 'adventure', 'culture', 'hiking', 'relaxation'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const DIFFICULTIES = ['easy', 'moderate', 'hard'];
const SCENES = ['lake', 'mountain', 'snow', 'canyon', 'forest', 'city', 'historic'];
const DURATIONS = ['1-3', '4-7', '8-14', '14+'];
const INTERESTS = ['nature', 'mountains', 'culture', 'adventure'];
const STYLES = ['relaxed', 'balanced', 'active'];

// ---------- Reusable responses ----------
const err = (description, example) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example: { error: example } } }
});

// Error with a machine-readable `code` (used by the account endpoints)
const errc = (description, message, code, extra) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' }, example: Object.assign({ error: message, code }, extra || {}) } }
});
const userAuth = [{ userAuth: [] }];
const sessionOk = description => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Session' } } } });
const rateLimited = errc('Too many requests from this IP (limits per 15 minutes).', 'Too many requests, try again later', 'RATE_LIMITED');
const userUnauthorized = err('Missing, invalid or expired user token, or the password was changed after the token was issued. Log in again.', 'Unauthorized');
const json = (schemaRef, example) => ({ required: true, content: { 'application/json': Object.assign({ schema: typeof schemaRef === 'string' ? { $ref: schemaRef } : schemaRef }, example !== undefined ? { example } : {}) } });

const responses = {
  BadRequest: err('Validation failed. `error` lists the invalid fields.', 'Invalid fields: name, region'),
  Unauthorized: err('Missing, invalid or expired admin token. Log in via `POST /api/admin/login` and click **Authorize**.', 'Unauthorized'),
  NotFound: err('Destination with this slug does not exist.', 'Destination not found'),
  Conflict: err('Another destination already uses this slug.', 'Slug already exists'),
  ServerError: err('Unexpected server error (e.g. database is unreachable).', 'Internal server error')
};

const slugParam = {
  name: 'slug',
  in: 'path',
  required: true,
  description: 'URL identifier of the destination (lowercase latin letters, digits and hyphens).',
  schema: { type: 'string', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' },
  example: 'issyk-kul'
};

const destinationExample = {
  slug: 'issyk-kul',
  name: { en: 'Issyk-Kul Lake', ru: 'Озеро Иссык-Куль' },
  short: { en: 'A vast, never-freezing alpine lake ringed by snowy peaks.', ru: 'Огромное незамерзающее высокогорное озеро.' },
  description: { en: 'Issyk-Kul is one of the largest alpine lakes in the world…', ru: 'Иссык-Куль — одно из крупнейших высокогорных озёр мира…' },
  region: 'issykkul',
  categories: ['nature', 'relaxation'],
  seasons: ['summer', 'autumn'],
  difficulty: 'easy',
  scene: 'lake',
  lat: 42.45,
  lng: 77.25,
  featured: true,
  activities: ['swimming', 'beach', 'boating'],
  tips: { en: ['Best swimming is July–August.'], ru: ['Лучшее время для купания — июль–август.'] },
  images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Lake_Issyk-Kul%2C_Kyrgyzstan.jpg?width=1280'],
  credits: ['Bgag']
};

const newDestinationExample = Object.assign({}, destinationExample, {
  slug: 'test-place',
  name: { en: 'Test Place', ru: 'Тестовое место' },
  featured: false
});

const routeExample = {
  id: 'bishkek-around',
  duration: '1-3',
  title: { en: 'Bishkek & Mountain Day Trips', ru: 'Бишкек и горы рядом' },
  summary: { en: 'The capital plus easy escapes to alpine gorges and the Silk Road.', ru: 'Столица и лёгкие выезды в горные ущелья.' },
  interests: ['nature', 'mountains', 'culture'],
  start: 'bishkek',
  stops: ['bishkek', 'ala-archa', 'kol-tor', 'burana', 'konorchek']
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Nomad Way API',
    version: '1.0.0',
    description: [
      'REST API of **Nomad Way** — a bilingual (EN/RU) tourism website about Kyrgyzstan.',
      '',
      '### Conventions',
      '- All requests and responses use JSON (`Content-Type: application/json`). Max request body: 200 KB.',
      '- Text shown to users comes in both languages as an object `{ "en": "...", "ru": "..." }`.',
      '- Every error has the same shape: `{ "error": "message" }`.',
      '- Destinations are identified by their `slug` (e.g. `issyk-kul`), not by a numeric id.',
      '',
      '### Admin endpoints 🔒',
      '1. Call `POST /api/admin/login` with the admin username and password (Try it out).',
      '2. Copy the `token` from the response.',
      '3. Click **Authorize** (top right), paste the token (without the word `Bearer`) and confirm.',
      '4. Admin requests now send `Authorization: Bearer <token>`. Tokens are valid for **8 hours**.',
      '',
      '### User accounts 👤',
      'Visitors can register with e-mail + password (confirmed by a **6-digit code** sent by e-mail) or sign in with **Google**.',
      '',
      '**Registration flow:** `POST /api/auth/register` → user gets an e-mail with a code → `POST /api/auth/verify` → `{ token, user }`.',
      '**Login:** `POST /api/auth/login` → `{ token, user }`. If the e-mail is not confirmed yet the answer is `403` with `code: EMAIL_NOT_VERIFIED` — call `POST /api/auth/resend` and show the code screen.',
      '**Forgot password:** `POST /api/auth/forgot` → code by e-mail → `POST /api/auth/reset` with the code and a new password → `{ token, user }`.',
      '**Google:** show the Google button with `googleClientId` from `GET /api/auth/config`, then send the received `credential` to `POST /api/auth/google`.',
      '',
      'Then send `Authorization: Bearer <user token>` to the `/api/me/...` endpoints (in Swagger: **Authorize → userAuth**). User tokens are valid for **30 days**; they stop working when the password is changed or reset.',
      'Admin and user tokens are separate: one never opens the other\'s endpoints.',
      '',
      '### Booking a tour 🧳',
      '1. Build a route: `POST /api/planner` → plan.',
      '2. Show the price live: `POST /api/bookings/quote` with `{ plan, startDate, adults, children }` (no login needed). It returns `errors` (e.g. `SEASON_MISMATCH`, `DATE_TOO_SOON`) together with the price, so the form can show both.',
      '3. Logged-in user sends the request: `POST /api/me/bookings` → status `pending`. The owner gets a Telegram message, the user an e-mail.',
      '4. Admin confirms or declines: `PATCH /api/admin/bookings/{id}` (`pending → confirmed | rejected | cancelled`, `confirmed → completed | cancelled`). The user gets an e-mail.',
      '5. The user can cancel until 2 days before the start: `POST /api/me/bookings/{id}/cancel`.',
      '',
      '**The server never trusts the plan or price from the browser:** it rebuilds the route from `plan.input` and computes the price itself.',
      'Price = days × (adults × day rate + children × ½ day rate) + km × 30 KGS × vehicles (1 per 6 people). Day rate: relaxed 5000, balanced 4500, active 4000 KGS.',
      'Rules: start 3–365 days from today (Bishkek time), start date must be in the season the route was built for, 1–20 travellers, no second active booking of the same route on the same date.',
      '',
      '**Codes:** valid 15 minutes, max 5 wrong attempts (then the code is burned), a new code can be requested once per 60 seconds.',
      'Account errors include a machine-readable `code` (e.g. `INVALID_CODE`, `EMAIL_TAKEN`) — use it to choose the message in the UI instead of parsing `error`.',
      '',
      'Login is rate-limited: after 10 failed attempts from one IP within 15 minutes it returns `429`.'
    ].join('\n')
  },
  servers: [{ url: '/', description: 'This server' }],
  tags: [
    { name: 'System', description: 'Service health' },
    { name: 'Destinations', description: 'Places to visit in Kyrgyzstan (public, read-only)' },
    { name: 'Trip Planner', description: 'Route templates and itinerary generation' },
    { name: 'Contact', description: 'Feedback form' },
    { name: 'Auth', description: 'User registration with e-mail code, login, password reset, Google sign-in' },
    { name: 'Account', description: 'The logged-in user\'s profile, favorites and saved trips (requires user token)' },
    { name: 'Bookings', description: 'Booking a tour built in the Trip Planner: price quote, requests, statuses' },
    { name: 'Admin', description: 'Authentication and content management (requires Bearer token)' }
  ],
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description: 'Checks that the server is running and the database is reachable. Used by Render as the health check.',
        operationId: 'getHealth',
        responses: {
          200: {
            description: 'Server and storage are OK.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Health' } } }
          },
          500: responses.ServerError
        }
      }
    },

    '/api/destinations': {
      get: {
        tags: ['Destinations'],
        summary: 'List destinations (with search and filters)',
        description: 'Returns all destinations. All query parameters are optional and can be combined (AND). ' +
          'Unknown values simply return an empty array, not an error.',
        operationId: 'listDestinations',
        parameters: [
          { name: 'q', in: 'query', description: 'Case-insensitive search in the English and Russian name.', schema: { type: 'string' }, example: 'lake' },
          { name: 'region', in: 'query', description: 'Filter by region.', schema: { type: 'string', enum: REGIONS } },
          { name: 'category', in: 'query', description: 'Destinations that have this category.', schema: { type: 'string', enum: CATEGORIES } },
          { name: 'season', in: 'query', description: 'Destinations recommended for this season.', schema: { type: 'string', enum: SEASONS } },
          { name: 'difficulty', in: 'query', description: 'Filter by difficulty.', schema: { type: 'string', enum: DIFFICULTIES } }
        ],
        responses: {
          200: {
            description: 'Array of destinations (may be empty).',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Destination' } }, example: [destinationExample] } }
          },
          500: responses.ServerError
        }
      }
    },

    '/api/destinations/{slug}': {
      get: {
        tags: ['Destinations'],
        summary: 'Get one destination',
        description: 'Returns full details of a destination for its detail page.',
        operationId: 'getDestination',
        parameters: [slugParam],
        responses: {
          200: { description: 'The destination.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Destination' } } } },
          404: responses.NotFound,
          500: responses.ServerError
        }
      }
    },

    '/api/routes': {
      get: {
        tags: ['Trip Planner'],
        summary: 'List route templates',
        description: 'Predefined route templates used by the Trip Planner (and shown as “Recommended routes” on the home page). ' +
          '`stops` contains destination slugs — fetch them with `GET /api/destinations/{slug}`.',
        operationId: 'listRoutes',
        responses: {
          200: {
            description: 'Array of route templates.',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/RouteTemplate' } }, example: [routeExample] } }
          },
          500: responses.ServerError
        }
      }
    },

    '/api/planner': {
      post: {
        tags: ['Trip Planner'],
        summary: 'Generate a day-by-day itinerary',
        description: 'Builds a trip plan from the user’s preferences. Every field is optional: missing or invalid values fall back to defaults ' +
          '(`duration` = `4-7`, `interests` = `["nature"]`, `season` = `summer`, `style` = `balanced`), so this endpoint never returns 400. ' +
          'The `input` field of the response shows the values that were actually used.',
        operationId: 'generatePlan',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PlannerRequest' },
              example: { duration: '4-7', interests: ['nature', 'culture'], season: 'summer', style: 'balanced' }
            }
          }
        },
        responses: {
          200: { description: 'Generated itinerary.', content: { 'application/json': { schema: { $ref: '#/components/schemas/PlannerResult' } } } },
          503: err('No route templates are configured in the database.', 'No route templates configured'),
          500: responses.ServerError
        }
      }
    },

    '/api/contact': {
      post: {
        tags: ['Contact'],
        summary: 'Send a message from the contact form',
        description: 'Saves the message (visible in the admin panel) and forwards it to the owner’s Telegram if configured. ' +
          'Telegram failures do not affect the response.',
        operationId: 'sendContactMessage',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactRequest' },
              example: { name: 'Aigerim', email: 'aigerim@example.com', subject: 'Tour to Song-Kul', message: 'Hello! Is it possible to visit Song-Kul in September?' }
            }
          }
        },
        responses: {
          201: {
            description: 'Message saved.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Ok' }, example: { ok: true } } }
          },
          400: err('Required field missing or e-mail is invalid.', 'Invalid fields: email, message'),
          500: responses.ServerError
        }
      }
    },

    '/api/admin/login': {
      post: {
        tags: ['Admin'],
        summary: 'Admin login → token',
        description: 'Checks the username and password and returns a signed token valid for 8 hours. ' +
          'Use it in the `Authorization: Bearer <token>` header (click **Authorize** above).',
        operationId: 'adminLogin',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
              example: { username: 'admin', password: 'your-password' }
            }
          }
        },
        responses: {
          200: { description: 'Logged in.', content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginResponse' } } } },
          401: err('Wrong username or password.', 'Invalid credentials'),
          429: err('10 failed attempts from this IP in the last 15 minutes.', 'Too many attempts, try again later'),
          500: responses.ServerError
        }
      }
    },

    '/api/admin/destinations': {
      post: {
        tags: ['Admin'],
        summary: 'Create a destination 🔒',
        operationId: 'createDestination',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/DestinationInput' }, example: newDestinationExample } }
        },
        responses: {
          201: { description: 'Created. Returns the saved destination.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Destination' } } } },
          400: responses.BadRequest,
          401: responses.Unauthorized,
          409: responses.Conflict,
          500: responses.ServerError
        }
      }
    },

    '/api/admin/destinations/{slug}': {
      put: {
        tags: ['Admin'],
        summary: 'Update a destination 🔒',
        description: 'Full replacement: send **all** fields, the same as for create. ' +
          'The `slug` in the body may differ from the one in the URL — this renames the destination.',
        operationId: 'updateDestination',
        security: [{ bearerAuth: [] }],
        parameters: [slugParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/DestinationInput' }, example: destinationExample } }
        },
        responses: {
          200: { description: 'Updated destination.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Destination' } } } },
          400: responses.BadRequest,
          401: responses.Unauthorized,
          404: responses.NotFound,
          409: responses.Conflict,
          500: responses.ServerError
        }
      },
      delete: {
        tags: ['Admin'],
        summary: 'Delete a destination 🔒',
        operationId: 'deleteDestination',
        security: [{ bearerAuth: [] }],
        parameters: [Object.assign({}, slugParam, { example: 'test-place' })],
        responses: {
          200: { description: 'Deleted.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Ok' }, example: { ok: true } } } },
          401: responses.Unauthorized,
          404: responses.NotFound,
          500: responses.ServerError
        }
      }
    },

    '/api/admin/routes': {
      put: {
        tags: ['Admin'],
        summary: 'Replace all route templates 🔒',
        description: '**Replaces the whole list** — templates not included in the array are deleted. ' +
          'Usual flow: `GET /api/routes`, edit the array, send it back here.',
        operationId: 'replaceRoutes',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'array', items: { $ref: '#/components/schemas/RouteTemplate' } },
              example: [routeExample]
            }
          }
        },
        responses: {
          200: {
            description: 'Saved.',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/RoutesSaved' } } }
          },
          400: err('Body is not an array, or an item is invalid (duplicate/missing id, bad duration, empty stops).', 'Invalid fields: routes[0].duration'),
          401: responses.Unauthorized,
          500: responses.ServerError
        }
      }
    },

    '/api/auth/config': {
      get: {
        tags: ['Auth'],
        summary: 'Sign-in settings for the frontend',
        description: '`googleClientId` — pass it to the Google button (null = Google sign-in is off, hide the button). ' +
          '`emailDelivery` — false means the server has no e-mail service configured and codes are only printed to the server log (development).',
        operationId: 'authConfig',
        responses: { 200: { description: 'Settings.', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthConfig' } } } } }
      }
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register with e-mail and password → code by e-mail',
        description: 'Creates an **unconfirmed** account and e-mails a 6-digit code. Next step: `POST /api/auth/verify`.\n\n' +
          'If the e-mail is registered but not confirmed, the name and password are replaced and a new code is sent. ' +
          'E-mail is case-insensitive (stored lowercase). `lang` chooses the e-mail language.',
        operationId: 'register',
        requestBody: json('#/components/schemas/RegisterRequest', { name: 'Aigerim', email: 'aigerim@example.com', password: 'mountains2026', lang: 'ru' }),
        responses: {
          201: { description: 'Account created, code sent.', content: { 'application/json': { schema: { $ref: '#/components/schemas/CodeSent' } } } },
          400: errc('Invalid fields.', 'Invalid fields: password (8–128 characters)', 'VALIDATION'),
          409: errc('A confirmed account with this e-mail already exists.', 'This e-mail is already registered. Log in or reset the password.', 'EMAIL_TAKEN'),
          429: errc('A code was sent to this e-mail less than 60 s ago (`retryAfter` = seconds to wait), or `RATE_LIMITED`.', 'Please wait before requesting a new code', 'COOLDOWN', { retryAfter: 42 }),
          502: errc('The e-mail service failed. Nothing was sent, try again.', 'Could not send the e-mail, try again later', 'MAIL_FAILED'),
          500: responses.ServerError
        }
      }
    },
    '/api/auth/verify': {
      post: {
        tags: ['Auth'],
        summary: 'Confirm e-mail with the code → token',
        description: 'On success the account becomes confirmed and the user is logged in.',
        operationId: 'verifyEmail',
        requestBody: json('#/components/schemas/CodeRequest', { email: 'aigerim@example.com', code: '483920' }),
        responses: {
          200: sessionOk('E-mail confirmed, logged in.'),
          400: errc('`INVALID_CODE` (with `attemptsLeft`), `CODE_EXPIRED` (no code / expired / burned — request a new one) or `VALIDATION`.', 'Wrong code', 'INVALID_CODE', { attemptsLeft: 3 }),
          409: errc('E-mail is already confirmed — just log in.', 'E-mail is already confirmed, just log in', 'ALREADY_VERIFIED'),
          429: errc('5 wrong attempts — the code is burned (`TOO_MANY_ATTEMPTS`), or `RATE_LIMITED`.', 'Too many wrong attempts, request a new code', 'TOO_MANY_ATTEMPTS'),
          500: responses.ServerError
        }
      }
    },
    '/api/auth/resend': {
      post: {
        tags: ['Auth'],
        summary: 'Send the confirmation code again',
        description: 'Always answers `200 { ok: true }` for a valid e-mail (even if there is no such unconfirmed account), so it cannot be used to check which e-mails are registered.',
        operationId: 'resendCode',
        requestBody: json('#/components/schemas/EmailRequest', { email: 'aigerim@example.com', lang: 'ru' }),
        responses: {
          200: { description: 'Done.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Ok' }, example: { ok: true } } } },
          400: errc('Invalid e-mail.', 'Invalid fields: email', 'VALIDATION'),
          429: errc('Less than 60 s since the last code (`retryAfter`), or `RATE_LIMITED`.', 'Please wait before requesting a new code', 'COOLDOWN', { retryAfter: 37 }),
          502: errc('The e-mail service failed.', 'Could not send the e-mail, try again later', 'MAIL_FAILED'),
          500: responses.ServerError
        }
      }
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in with e-mail and password → token',
        operationId: 'login',
        requestBody: json('#/components/schemas/LoginUserRequest', { email: 'aigerim@example.com', password: 'mountains2026' }),
        responses: {
          200: sessionOk('Logged in.'),
          401: errc('`INVALID_CREDENTIALS`, or `USE_GOOGLE` — the account was created with Google and has no password yet.', 'Wrong e-mail or password', 'INVALID_CREDENTIALS'),
          403: errc('Password is right but the e-mail is not confirmed. Call `/api/auth/resend` and show the code screen.', 'E-mail is not confirmed yet', 'EMAIL_NOT_VERIFIED'),
          429: rateLimited,
          500: responses.ServerError
        }
      }
    },
    '/api/auth/forgot': {
      post: {
        tags: ['Auth'],
        summary: 'Forgot password → reset code by e-mail',
        description: 'Always answers `200` for a valid e-mail, whether or not an account exists. Next step: `POST /api/auth/reset`.',
        operationId: 'forgotPassword',
        requestBody: json('#/components/schemas/EmailRequest', { email: 'aigerim@example.com', lang: 'ru' }),
        responses: {
          200: { description: 'Done.', content: { 'application/json': { schema: { $ref: '#/components/schemas/CodeSent' }, example: { ok: true, expiresInMinutes: 15 } } } },
          400: errc('Invalid e-mail.', 'Invalid fields: email', 'VALIDATION'),
          429: errc('Less than 60 s since the last code (`retryAfter`), or `RATE_LIMITED`.', 'Please wait before requesting a new code', 'COOLDOWN', { retryAfter: 51 }),
          502: errc('The e-mail service failed.', 'Could not send the e-mail, try again later', 'MAIL_FAILED'),
          500: responses.ServerError
        }
      }
    },
    '/api/auth/reset': {
      post: {
        tags: ['Auth'],
        summary: 'Set a new password with the reset code → token',
        description: 'Also confirms the e-mail. All previously issued tokens of this user stop working.',
        operationId: 'resetPassword',
        requestBody: json('#/components/schemas/ResetRequest', { email: 'aigerim@example.com', code: '193847', password: 'newPassword2026' }),
        responses: {
          200: sessionOk('Password changed, logged in.'),
          400: errc('`INVALID_CODE` (with `attemptsLeft`), `CODE_EXPIRED` or `VALIDATION`.', 'Wrong code', 'INVALID_CODE', { attemptsLeft: 4 }),
          429: errc('5 wrong attempts (`TOO_MANY_ATTEMPTS`) or `RATE_LIMITED`.', 'Too many wrong attempts, request a new code', 'TOO_MANY_ATTEMPTS'),
          500: responses.ServerError
        }
      }
    },
    '/api/auth/google': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with Google → token',
        description: 'Send the `credential` (ID token) that the Google Identity Services button returns. ' +
          'Creates an account on first sign-in (confirmed, without a password). If an account with the same e-mail exists, Google is linked to it.\n\n' +
          '_Cannot be tried here without a real Google credential — use the button on the website._',
        operationId: 'googleSignIn',
        requestBody: json('#/components/schemas/GoogleRequest', { credential: 'eyJhbGciOiJSUzI1NiIsImtpZCI6…' }),
        responses: {
          200: sessionOk('Logged in.'),
          401: errc('The credential is invalid, expired, or issued for another app.', 'Invalid Google credential', 'INVALID_GOOGLE_TOKEN'),
          429: rateLimited,
          503: errc('`GOOGLE_CLIENT_ID` is not set on the server.', 'Google sign-in is not configured', 'GOOGLE_DISABLED'),
          500: responses.ServerError
        }
      }
    },

    '/api/me': {
      get: {
        tags: ['Account'],
        summary: 'Current user',
        operationId: 'getMe',
        security: userAuth,
        responses: {
          200: { description: 'The user.', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          401: userUnauthorized,
          500: responses.ServerError
        }
      },
      patch: {
        tags: ['Account'],
        summary: 'Change name',
        operationId: 'updateMe',
        security: userAuth,
        requestBody: json({ type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 60 } } }, { name: 'Aigerim K.' }),
        responses: {
          200: { description: 'Updated user.', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          400: errc('Empty name.', 'Invalid fields: name', 'VALIDATION'),
          401: userUnauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/me/password': {
      post: {
        tags: ['Account'],
        summary: 'Change (or set) password → new token',
        description: '`currentPassword` is required only if the account has a password (`user.hasPassword`). Google-only accounts can set a first password without it.\n\n' +
          'All other sessions are logged out; **replace the stored token with the one from the response**.',
        operationId: 'changePassword',
        security: userAuth,
        requestBody: json('#/components/schemas/ChangePasswordRequest', { currentPassword: 'mountains2026', newPassword: 'newPassword2026' }),
        responses: {
          200: sessionOk('Password changed. New token.'),
          400: errc('`WRONG_PASSWORD` (current password) or `VALIDATION` (new password 8–128 characters).', 'Current password is wrong', 'WRONG_PASSWORD'),
          401: userUnauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/me/favorites': {
      get: {
        tags: ['Account'],
        summary: 'Favorite destinations (slugs)',
        operationId: 'listFavorites',
        security: userAuth,
        responses: {
          200: { description: 'Array of destination slugs, oldest first.', content: { 'application/json': { schema: { $ref: '#/components/schemas/SlugList' } } } },
          401: userUnauthorized,
          500: responses.ServerError
        }
      },
      put: {
        tags: ['Account'],
        summary: 'Replace all favorites',
        description: 'Used after login to merge favorites saved in the browser before login: `GET`, add local slugs, `PUT` the result. ' +
          'Unknown slugs and duplicates are dropped silently. Max 200. Send `[]` to clear.',
        operationId: 'replaceFavorites',
        security: userAuth,
        requestBody: json('#/components/schemas/SlugList', ['issyk-kul', 'song-kul']),
        responses: {
          200: { description: 'Saved list.', content: { 'application/json': { schema: { $ref: '#/components/schemas/SlugList' } } } },
          400: errc('Body is not an array.', 'Body must be an array of slugs', 'VALIDATION'),
          401: userUnauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/me/favorites/{slug}': {
      post: {
        tags: ['Account'],
        summary: 'Add to favorites',
        description: 'Adding a slug that is already there is fine (no duplicate).',
        operationId: 'addFavorite',
        security: userAuth,
        parameters: [slugParam],
        responses: {
          201: { description: 'Added. Returns the whole list.', content: { 'application/json': { schema: { $ref: '#/components/schemas/SlugList' } } } },
          400: errc('Already 200 favorites.', 'Favorites limit reached (200)', 'LIMIT'),
          401: userUnauthorized,
          404: responses.NotFound,
          500: responses.ServerError
        }
      },
      delete: {
        tags: ['Account'],
        summary: 'Remove from favorites',
        description: 'Idempotent: removing a slug that is not in the list also returns 200.',
        operationId: 'removeFavorite',
        security: userAuth,
        parameters: [slugParam],
        responses: {
          200: { description: 'Removed. Returns the whole list.', content: { 'application/json': { schema: { $ref: '#/components/schemas/SlugList' } } } },
          401: userUnauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/me/trips': {
      get: {
        tags: ['Account'],
        summary: 'Saved trips',
        description: 'Newest first.',
        operationId: 'listTrips',
        security: userAuth,
        responses: {
          200: { description: 'Array of trips.', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Trip' } } } } },
          401: userUnauthorized,
          500: responses.ServerError
        }
      },
      post: {
        tags: ['Account'],
        summary: 'Save a trip from the planner',
        description: 'Send the exact object returned by `POST /api/planner` as `plan`. `title` is optional (defaults to the English template title). Max 50 trips per user, plan ≤ 100 KB.',
        operationId: 'saveTrip',
        security: userAuth,
        requestBody: json('#/components/schemas/TripRequest'),
        responses: {
          201: { description: 'Saved.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Trip' } } } },
          400: errc('`plan` missing / not a planner result (`VALIDATION`) or 50 trips already (`LIMIT`).', 'Invalid fields: plan', 'VALIDATION'),
          401: userUnauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/me/trips/{id}': {
      delete: {
        tags: ['Account'],
        summary: 'Delete a saved trip',
        operationId: 'deleteTrip',
        security: userAuth,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' }, example: 1 }],
        responses: {
          200: { description: 'Deleted.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Ok' }, example: { ok: true } } } },
          401: userUnauthorized,
          404: err('No such trip for this user.', 'Trip not found'),
          500: responses.ServerError
        }
      }
    },

    '/api/bookings/quote': {
      post: {
        tags: ['Bookings'],
        summary: 'Price and date check for a route (no login)',
        description: 'Always `200` when a plan is given: `ok` tells whether the booking would be accepted, `errors` lists the problems (same codes as `POST /api/me/bookings`), ' +
          '`quote` is the price (null only if the number of travellers is invalid), `plan` is the route as rebuilt by the server.',
        operationId: 'bookingQuote',
        requestBody: json('#/components/schemas/QuoteRequest', { plan: { input: { duration: '4-7', interests: ['nature'], season: 'summer', style: 'balanced' } }, startDate: '2027-06-01', adults: 2, children: 1 }),
        responses: {
          200: { description: 'Quote.', content: { 'application/json': { schema: { $ref: '#/components/schemas/QuoteResponse' } } } },
          400: errc('No `plan` / `input`.', 'plan (result of /api/planner) or input is required', 'VALIDATION'),
          500: responses.ServerError
        }
      }
    },
    '/api/me/bookings': {
      get: {
        tags: ['Bookings'],
        summary: 'My bookings',
        description: 'Newest first. `canCancel` tells whether the cancel button should be shown.',
        operationId: 'listMyBookings',
        security: userAuth,
        responses: {
          200: { description: 'Array of bookings.', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Booking' } } } } },
          401: userUnauthorized,
          500: responses.ServerError
        }
      },
      post: {
        tags: ['Bookings'],
        summary: 'Book a tour',
        description: 'Creates a request with status `pending`. `name` and `email` default to the account’s. The route and the price are computed by the server.',
        operationId: 'createBooking',
        security: userAuth,
        requestBody: json('#/components/schemas/BookingRequest', { plan: { input: { duration: '4-7', interests: ['nature'], season: 'summer', style: 'balanced' } }, startDate: '2027-06-01', adults: 2, children: 1, name: 'Aigerim', phone: '+996 555 123 456', comment: 'Airport pick-up please', lang: 'ru' }),
        responses: {
          201: { description: 'Booking created.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Booking' } } } },
          400: errc('Invalid input. `fields` lists every problem: `INVALID_DATE`, `DATE_TOO_SOON` (+ `earliest`), `DATE_TOO_FAR`, `SEASON_MISMATCH` (+ `routeSeason`, `dateSeason`), `INVALID_PEOPLE`, `TOO_MANY_PEOPLE`, `INVALID_PHONE`, `VALIDATION`; or `LIMIT` (10 active bookings).',
            'This route was built for summer, but 2027-01-10 is winter. …', 'SEASON_MISMATCH', { fields: [{ field: 'startDate', code: 'SEASON_MISMATCH', routeSeason: 'summer', dateSeason: 'winter' }] }),
          401: userUnauthorized,
          409: errc('An active booking of this route on this date already exists.', 'You already have a booking of this route on this date', 'DUPLICATE_BOOKING'),
          500: responses.ServerError
        }
      }
    },
    '/api/me/bookings/{id}/cancel': {
      post: {
        tags: ['Bookings'],
        summary: 'Cancel my booking',
        description: 'Allowed for `pending` and `confirmed` bookings until 2 days before the start (Bishkek time).',
        operationId: 'cancelMyBooking',
        security: userAuth,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' }, example: 1 }],
        responses: {
          200: { description: 'Cancelled booking.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Booking' } } } },
          401: userUnauthorized,
          404: err('No such booking for this user.', 'Booking not found'),
          409: errc('`TOO_LATE` (less than 2 days before the start) or `FINAL_STATUS` (already cancelled / rejected / completed).', 'Bookings can be cancelled online until 2 days before the start. Please contact us.', 'TOO_LATE'),
          500: responses.ServerError
        }
      }
    },
    '/api/admin/bookings': {
      get: {
        tags: ['Admin'],
        summary: 'All bookings 🔒',
        description: 'Newest first; with `status` — that status only, sorted by start date.',
        operationId: 'adminListBookings',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['pending', 'confirmed', 'rejected', 'cancelled', 'completed'] } }],
        responses: {
          200: { description: 'Array of bookings (with `userId`, `userEmail`).', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Booking' } } } } },
          400: errc('Unknown status.', 'Unknown status', 'VALIDATION'),
          401: responses.Unauthorized,
          500: responses.ServerError
        }
      }
    },
    '/api/admin/bookings/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Change booking status / note 🔒',
        description: 'Allowed changes: `pending → confirmed | rejected | cancelled`, `confirmed → completed | cancelled`; final statuses cannot change. ' +
          'A status change e-mails the client (in `lang`, default ru) with `adminNote`.',
        operationId: 'adminUpdateBooking',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' }, example: 1 }],
        requestBody: json({ type: 'object', properties: { status: { type: 'string', enum: ['confirmed', 'rejected', 'cancelled', 'completed'] }, adminNote: { type: 'string', maxLength: 1000 }, lang: { type: 'string', enum: ['en', 'ru'] } } },
          { status: 'confirmed', adminNote: 'Your guide is Azamat, he will meet you at the airport.' }),
        responses: {
          200: { description: 'Updated booking.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Booking' } } } },
          400: errc('Unknown status.', 'Unknown status', 'VALIDATION'),
          401: responses.Unauthorized,
          404: err('No such booking.', 'Booking not found'),
          409: errc('This status change is not allowed (`allowed` lists the possible ones).', 'Cannot change status from pending to completed', 'INVALID_TRANSITION', { allowed: ['confirmed', 'rejected', 'cancelled'] }),
          500: responses.ServerError
        }
      }
    },

    '/api/admin/messages': {
      get: {
        tags: ['Admin'],
        summary: 'List contact messages 🔒',
        description: 'All messages sent through the contact form, newest first.',
        operationId: 'listMessages',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Array of messages.', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/ContactMessage' } } } } },
          401: responses.Unauthorized,
          500: responses.ServerError
        }
      }
    }
  },

  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'Admin token from `POST /api/admin/login`. Paste only the token, Swagger adds `Bearer ` itself.'
      },
      userAuth: {
        type: 'http',
        scheme: 'bearer',
        description: 'User token from `/api/auth/verify`, `/login`, `/reset` or `/google`. Paste only the token.'
      }
    },
    responses,
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', description: 'Human-readable error message (English).' },
          code: {
            type: 'string',
            description: 'Machine-readable reason (account endpoints). Use it to pick the UI message.',
            enum: ['VALIDATION', 'EMAIL_TAKEN', 'EMAIL_NOT_VERIFIED', 'ALREADY_VERIFIED', 'INVALID_CREDENTIALS', 'USE_GOOGLE', 'INVALID_CODE', 'CODE_EXPIRED',
              'TOO_MANY_ATTEMPTS', 'COOLDOWN', 'MAIL_FAILED', 'RATE_LIMITED', 'WRONG_PASSWORD', 'INVALID_GOOGLE_TOKEN', 'GOOGLE_DISABLED', 'LIMIT',
              'INVALID_DATE', 'DATE_TOO_SOON', 'DATE_TOO_FAR', 'SEASON_MISMATCH', 'INVALID_PEOPLE', 'TOO_MANY_PEOPLE', 'INVALID_PHONE', 'DUPLICATE_BOOKING',
              'TOO_LATE', 'FINAL_STATUS', 'INVALID_TRANSITION']
          },
          retryAfter: { type: 'integer', description: 'Only with `COOLDOWN`: seconds until a new code can be requested.' },
          attemptsLeft: { type: 'integer', description: 'Only with `INVALID_CODE`: wrong guesses left before the code is burned.' }
        }
      },
      QuoteRequest: {
        type: 'object',
        required: ['plan'],
        properties: {
          plan: { description: 'Result of `POST /api/planner` (only `plan.input` is used). Alternatively send `input` directly.', allOf: [{ $ref: '#/components/schemas/PlannerResult' }] },
          startDate: { type: 'string', format: 'date', example: '2027-06-01' },
          adults: { type: 'integer', minimum: 1, maximum: 20, example: 2 },
          children: { type: 'integer', minimum: 0, maximum: 20, default: 0, description: 'Under 12, half price.' }
        }
      },
      BookingRequest: {
        allOf: [{ $ref: '#/components/schemas/QuoteRequest' }, {
          type: 'object',
          required: ['startDate', 'adults', 'phone'],
          properties: {
            name: { type: 'string', maxLength: 100, description: 'Defaults to the account name.' },
            phone: { type: 'string', maxLength: 30, example: '+996 555 123 456', description: 'At least 7 digits.' },
            email: { type: 'string', format: 'email', description: 'Defaults to the account e-mail.' },
            comment: { type: 'string', maxLength: 1000 },
            lang: { type: 'string', enum: ['en', 'ru'], default: 'ru', description: 'Language of the confirmation e-mail.' }
          }
        }]
      },
      Quote: {
        type: 'object',
        properties: {
          startDate: { type: 'string', format: 'date' }, endDate: { type: 'string', format: 'date', nullable: true },
          days: { type: 'integer', example: 7 }, nights: { type: 'integer', example: 6 },
          adults: { type: 'integer' }, children: { type: 'integer' }, vehicles: { type: 'integer', example: 1 },
          currency: { type: 'string', example: 'KGS' },
          breakdown: {
            type: 'object',
            properties: {
              dayRate: { type: 'integer', example: 4500 }, childRate: { type: 'integer', example: 2250 }, stay: { type: 'integer', example: 78750 },
              km: { type: 'integer', example: 705 }, kmRate: { type: 'integer', example: 30 }, transport: { type: 'integer', example: 21150 }
            }
          },
          total: { type: 'integer', example: 99900 }
        }
      },
      QuoteResponse: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          errors: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, code: { type: 'string' }, message: { type: 'string' }, earliest: { type: 'string', format: 'date' }, routeSeason: { type: 'string' }, dateSeason: { type: 'string' } } } },
          quote: { allOf: [{ $ref: '#/components/schemas/Quote' }], nullable: true },
          plan: { $ref: '#/components/schemas/PlannerResult' }
        }
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          templateId: { type: 'string', example: 'issykkul-loop' },
          title: { $ref: '#/components/schemas/LocalizedText' },
          plan: { $ref: '#/components/schemas/PlannerResult' },
          startDate: { type: 'string', format: 'date', example: '2027-06-01' },
          endDate: { type: 'string', format: 'date', example: '2027-06-07' },
          adults: { type: 'integer', example: 2 }, children: { type: 'integer', example: 1 },
          name: { type: 'string' }, phone: { type: 'string' }, email: { type: 'string', format: 'email' }, comment: { type: 'string' },
          price: { type: 'integer', example: 99900 }, currency: { type: 'string', example: 'KGS' },
          status: { type: 'string', enum: ['pending', 'confirmed', 'rejected', 'cancelled', 'completed'] },
          adminNote: { type: 'string', description: 'Message from the manager to the client.' },
          canCancel: { type: 'boolean', description: 'The user may cancel it now.' },
          createdAt: { type: 'string', format: 'date-time' }, updatedAt: { type: 'string', format: 'date-time' },
          userId: { type: 'integer', description: 'Admin only.' }, userEmail: { type: 'string', description: 'Admin only.' }
        }
      },
      AuthConfig: {
        type: 'object',
        properties: {
          googleClientId: { type: 'string', nullable: true, example: '1234567890-abc.apps.googleusercontent.com' },
          emailDelivery: { type: 'boolean', example: true }
        }
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 7 },
          email: { type: 'string', format: 'email', example: 'aigerim@example.com' },
          name: { type: 'string', example: 'Aigerim' },
          verified: { type: 'boolean', example: true },
          hasPassword: { type: 'boolean', description: 'false for accounts created with Google that have not set a password.', example: true },
          google: { type: 'boolean', description: 'A Google account is linked.', example: false },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      Session: {
        type: 'object',
        properties: {
          token: { type: 'string', description: 'User token (30 days). Send as `Authorization: Bearer <token>`.', example: 'eyJzdWIiOiI3Iiwicm9sZSI6InVzZXIi…' },
          user: { $ref: '#/components/schemas/User' }
        }
      },
      CodeSent: {
        type: 'object',
        properties: { ok: { type: 'boolean', example: true }, email: { type: 'string', example: 'aigerim@example.com' }, expiresInMinutes: { type: 'integer', example: 15 } }
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', maxLength: 60 },
          email: { type: 'string', format: 'email', maxLength: 150 },
          password: { type: 'string', format: 'password', minLength: 8, maxLength: 128 },
          lang: { type: 'string', enum: ['en', 'ru'], default: 'en', description: 'Language of the e-mail.' }
        }
      },
      EmailRequest: {
        type: 'object',
        required: ['email'],
        properties: { email: { type: 'string', format: 'email' }, lang: { type: 'string', enum: ['en', 'ru'], default: 'en' } }
      },
      CodeRequest: {
        type: 'object',
        required: ['email', 'code'],
        properties: { email: { type: 'string', format: 'email' }, code: { type: 'string', pattern: '^\\d{6}$', description: '6 digits from the e-mail.' } }
      },
      ResetRequest: {
        type: 'object',
        required: ['email', 'code', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          code: { type: 'string', pattern: '^\\d{6}$' },
          password: { type: 'string', format: 'password', minLength: 8, maxLength: 128, description: 'New password.' }
        }
      },
      LoginUserRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', format: 'password' } }
      },
      GoogleRequest: {
        type: 'object',
        required: ['credential'],
        properties: { credential: { type: 'string', description: 'ID token (JWT) from Google Identity Services: `response.credential` in the button callback.' } }
      },
      ChangePasswordRequest: {
        type: 'object',
        required: ['newPassword'],
        properties: {
          currentPassword: { type: 'string', format: 'password', description: 'Required when `user.hasPassword` is true.' },
          newPassword: { type: 'string', format: 'password', minLength: 8, maxLength: 128 }
        }
      },
      SlugList: { type: 'array', items: { type: 'string' }, example: ['issyk-kul', 'song-kul'] },
      TripRequest: {
        type: 'object',
        required: ['plan'],
        properties: {
          plan: { $ref: '#/components/schemas/PlannerResult' },
          title: { type: 'string', maxLength: 200, description: 'Optional custom name.' }
        }
      },
      Trip: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 12 },
          title: { type: 'string', example: 'Classic Issyk-Kul Loop' },
          plan: { $ref: '#/components/schemas/PlannerResult' },
          created_at: { type: 'string', format: 'date-time' }
        }
      },
      Ok: {
        type: 'object',
        properties: { ok: { type: 'boolean', example: true } }
      },
      Health: {
        type: 'object',
        properties: {
          ok: { type: 'boolean', example: true },
          storage: { type: 'string', enum: ['postgres', 'jsonfile'], description: 'Which storage is active: PostgreSQL or the JSON-file fallback.' },
          telegram: { type: 'boolean', description: 'Whether Telegram notifications are configured.' }
        }
      },
      LocalizedText: {
        type: 'object',
        description: 'Text in English and Russian.',
        properties: { en: { type: 'string' }, ru: { type: 'string' } },
        example: { en: 'Issyk-Kul Lake', ru: 'Озеро Иссык-Куль' }
      },
      LocalizedList: {
        type: 'object',
        description: 'List of strings in English and Russian.',
        properties: { en: { type: 'array', items: { type: 'string' } }, ru: { type: 'array', items: { type: 'string' } } }
      },
      Destination: {
        type: 'object',
        properties: {
          slug: { type: 'string', description: 'Unique URL identifier.', example: 'issyk-kul' },
          name: { $ref: '#/components/schemas/LocalizedText' },
          short: { allOf: [{ $ref: '#/components/schemas/LocalizedText' }], description: 'One-line teaser for cards.' },
          description: { allOf: [{ $ref: '#/components/schemas/LocalizedText' }], description: 'Full description for the detail page.' },
          region: { type: 'string', enum: REGIONS },
          categories: { type: 'array', items: { type: 'string', enum: CATEGORIES } },
          seasons: { type: 'array', items: { type: 'string', enum: SEASONS }, description: 'Recommended seasons.' },
          difficulty: { type: 'string', enum: DIFFICULTIES },
          scene: { type: 'string', enum: SCENES, description: 'Type of SVG illustration shown when there are no photos.' },
          lat: { type: 'number', format: 'double', description: 'Latitude (39–44).', example: 42.45 },
          lng: { type: 'number', format: 'double', description: 'Longitude (69–81).', example: 77.25 },
          featured: { type: 'boolean', description: 'Shown in “Popular destinations” on the home page.' },
          activities: { type: 'array', items: { type: 'string' }, description: 'Activity keys, e.g. `hiking`, `swimming`.' },
          tips: { $ref: '#/components/schemas/LocalizedList' },
          images: { type: 'array', items: { type: 'string', format: 'uri' }, description: 'Photo URLs. The first one is the cover.' },
          credits: { type: 'array', items: { type: 'string' }, description: 'Photo authors, same order as `images`.' }
        },
        example: destinationExample
      },
      DestinationInput: {
        type: 'object',
        description: 'Body for create/update. Strings are trimmed; unknown enum values in arrays are silently dropped; ' +
          'images that are not http(s) URLs are dropped together with their credit.',
        required: ['slug', 'name', 'region', 'categories', 'seasons', 'difficulty', 'lat', 'lng'],
        properties: {
          slug: { type: 'string', maxLength: 80, pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' },
          name: { type: 'object', required: ['en', 'ru'], description: 'Both languages are required.', properties: { en: { type: 'string', maxLength: 200 }, ru: { type: 'string', maxLength: 200 } } },
          short: { type: 'object', properties: { en: { type: 'string', maxLength: 600 }, ru: { type: 'string', maxLength: 600 } } },
          description: { type: 'object', properties: { en: { type: 'string', maxLength: 5000 }, ru: { type: 'string', maxLength: 5000 } } },
          region: { type: 'string', enum: REGIONS },
          categories: { type: 'array', minItems: 1, items: { type: 'string', enum: CATEGORIES } },
          seasons: { type: 'array', minItems: 1, items: { type: 'string', enum: SEASONS } },
          difficulty: { type: 'string', enum: DIFFICULTIES },
          scene: { type: 'string', enum: SCENES, default: 'mountain' },
          lat: { type: 'number', minimum: 39, maximum: 44 },
          lng: { type: 'number', minimum: 69, maximum: 81 },
          featured: { type: 'boolean', default: false },
          activities: { type: 'array', items: { type: 'string', maxLength: 40 } },
          tips: { $ref: '#/components/schemas/LocalizedList' },
          images: { type: 'array', items: { type: 'string', format: 'uri' } },
          credits: { type: 'array', items: { type: 'string', maxLength: 200 } }
        }
      },
      RouteTemplate: {
        type: 'object',
        required: ['id', 'duration', 'stops'],
        properties: {
          id: { type: 'string', maxLength: 80, description: 'Unique id.' },
          duration: { type: 'string', enum: DURATIONS, description: 'Trip length in days.' },
          title: { $ref: '#/components/schemas/LocalizedText' },
          summary: { $ref: '#/components/schemas/LocalizedText' },
          interests: { type: 'array', items: { type: 'string', enum: INTERESTS } },
          start: { type: 'string', description: 'Slug of the starting destination.' },
          stops: { type: 'array', minItems: 1, items: { type: 'string' }, description: 'Destination slugs in travel order.' }
        },
        example: routeExample
      },
      RoutesSaved: {
        type: 'object',
        properties: { ok: { type: 'boolean', example: true }, count: { type: 'integer', example: 8, description: 'Number of templates saved.' } }
      },
      PlannerRequest: {
        type: 'object',
        properties: {
          duration: { type: 'string', enum: DURATIONS, default: '4-7', description: 'Trip length: 1-3 → 3 days, 4-7 → 7, 8-14 → 12, 14+ → 18.' },
          interests: { type: 'array', items: { type: 'string', enum: INTERESTS }, default: ['nature'] },
          season: { type: 'string', enum: SEASONS, default: 'summer', description: 'Only destinations open in this season are used.' },
          style: { type: 'string', enum: STYLES, default: 'balanced', description: '`relaxed` = more days per stop and fewer hard places; `active` = prefers hard places.' }
        }
      },
      PlannerResult: {
        type: 'object',
        properties: {
          input: { allOf: [{ $ref: '#/components/schemas/PlannerRequest' }], description: 'Normalized input that was actually used.' },
          template: {
            type: 'object',
            description: 'Route template the plan is based on.',
            properties: { id: { type: 'string' }, title: { $ref: '#/components/schemas/LocalizedText' }, summary: { $ref: '#/components/schemas/LocalizedText' } }
          },
          totalDays: { type: 'integer', example: 7 },
          totalKm: { type: 'integer', description: 'Approximate road distance in km.', example: 540 },
          stops: {
            type: 'array',
            description: 'Selected destinations in travel order (for drawing the route on the map).',
            items: {
              type: 'object',
              properties: {
                slug: { type: 'string' }, days: { type: 'integer', description: '0 for sights on the way.' }, lat: { type: 'number' }, lng: { type: 'number' },
                via: { type: 'boolean' }, daytrip: { type: 'boolean' }
              }
            }
          },
          days: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'integer', example: 1 },
                slug: { type: 'string', description: 'Destination of this day.', example: 'bishkek' },
                kind: {
                  type: 'string', enum: ['start', 'arrive', 'explore', 'free', 'daytrip', 'transit', 'return'],
                  description: '`start` first day, `arrive` moving to a new place, `explore` sightseeing, `free` rest day, `daytrip` trip from the current hotel and back, ' +
                    '`transit` long drive with a night on the way, `return` drive back to Bishkek / departure.'
                },
                travel: {
                  type: 'object',
                  nullable: true,
                  description: 'Drive of this day (null when there is none).',
                  properties: {
                    from: { type: 'string' }, km: { type: 'integer' }, hours: { type: 'number', description: 'Driving time plus ~1 h per sight on the way.' },
                    via: { type: 'array', items: { type: 'string' }, description: 'Small sights visited on the way (no overnight stay).' },
                    daytrip: { type: 'boolean', description: 'km is there and back.' },
                    continued: { type: 'boolean', description: 'Second half of a long transfer.' }
                  }
                },
                back: {
                  type: 'object', nullable: true,
                  description: 'Short trips only: the drive back to Bishkek in the evening of the last day.',
                  properties: { from: { type: 'string' }, to: { type: 'string' }, km: { type: 'integer' }, hours: { type: 'number' } }
                },
                activities: { type: 'array', items: { type: 'string' } }
              }
            }
          },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      ContactRequest: {
        type: 'object',
        required: ['name', 'email', 'message'],
        properties: {
          name: { type: 'string', maxLength: 100 },
          email: { type: 'string', format: 'email', maxLength: 150 },
          subject: { type: 'string', maxLength: 150 },
          message: { type: 'string', maxLength: 3000 }
        }
      },
      ContactMessage: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          subject: { type: 'string' },
          message: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' }
        }
      },
      LoginRequest: {
        type: 'object',
        required: ['username', 'password'],
        properties: { username: { type: 'string', example: 'admin' }, password: { type: 'string', format: 'password' } }
      },
      LoginResponse: {
        type: 'object',
        properties: {
          token: { type: 'string', description: 'Bearer token, valid 8 hours.', example: 'eyJzdWIiOiJhZG1pbiIsImV4cCI6MTc2NTEwMDAwMDAwMH0.Xk3…' },
          username: { type: 'string', example: 'admin' }
        }
      }
    }
  }
};
