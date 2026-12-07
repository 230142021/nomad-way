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
      'Login is rate-limited: after 10 failed attempts from one IP within 15 minutes it returns `429`.'
    ].join('\n')
  },
  servers: [{ url: '/', description: 'This server' }],
  tags: [
    { name: 'System', description: 'Service health' },
    { name: 'Destinations', description: 'Places to visit in Kyrgyzstan (public, read-only)' },
    { name: 'Trip Planner', description: 'Route templates and itinerary generation' },
    { name: 'Contact', description: 'Feedback form' },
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
        description: 'Token from `POST /api/admin/login`. Paste only the token, Swagger adds `Bearer ` itself.'
      }
    },
    responses,
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'string', description: 'Human-readable error message.' } }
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
              properties: { slug: { type: 'string' }, days: { type: 'integer' }, lat: { type: 'number' }, lng: { type: 'number' } }
            }
          },
          days: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'integer', example: 1 },
                slug: { type: 'string', description: 'Destination of this day.', example: 'bishkek' },
                kind: { type: 'string', enum: ['start', 'arrive', 'explore', 'free'], description: '`start` first day, `arrive` travel day, `explore` sightseeing, `free` rest day.' },
                travel: {
                  type: 'object',
                  nullable: true,
                  description: 'Only on `arrive` days, otherwise null.',
                  properties: { from: { type: 'string' }, km: { type: 'integer' }, hours: { type: 'number' } }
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
