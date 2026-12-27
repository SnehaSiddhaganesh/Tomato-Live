require('dotenv').config({ quiet: true });
const { parseEnv } = require('./schema');

// Validated once, at first import. Throws EnvValidationError, which never contains values.
module.exports = parseEnv(process.env);
