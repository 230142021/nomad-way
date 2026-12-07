'use strict';
// Mounts Swagger UI:
//   /api-docs       -> interactive documentation (Try it out)
//   /api-docs.json  -> raw OpenAPI spec (import into Postman, codegen, etc.)
const spec = require('./openapi');

const uiOptions = {
  persistAuthorization: true,   // keep the admin token after page reload
  displayRequestDuration: true,
  docExpansion: 'list',
  filter: true,
  tryItOutEnabled: true
};

module.exports = function mountSwagger(app) {
  app.get('/api-docs.json', (req, res) => res.json(spec));

  let swaggerUi = null;
  try { swaggerUi = require('swagger-ui-express'); } catch (e) { /* fallback below */ }

  if (swaggerUi) {
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, {
      customSiteTitle: 'Nomad Way API — Swagger',
      swaggerOptions: uiOptions
    }));
    return;
  }

  // Fallback if swagger-ui-express is not installed: load Swagger UI from a CDN.
  console.warn('swagger-ui-express not installed — serving Swagger UI from CDN');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Nomad Way API — Swagger</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
</head><body><div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>window.ui = SwaggerUIBundle(Object.assign({ url: '/api-docs.json', dom_id: '#swagger-ui' }, ${JSON.stringify(uiOptions)}));</script>
</body></html>`;
  app.get(['/api-docs', '/api-docs/'], (req, res) => res.type('html').send(html));
};
