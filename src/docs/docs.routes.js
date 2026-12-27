const express = require('express');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./openapi');

const mountDocs = (app) => {
  app.get('/docs/openapi.json', (req, res) => res.json(openapi));
  app.get('/docs', swaggerUi.setup(openapi, {
    customSiteTitle: 'Tomato Live API Documentation',
  }));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi, {
    customSiteTitle: 'Tomato Live API Documentation',
  }));
};

module.exports = mountDocs;
