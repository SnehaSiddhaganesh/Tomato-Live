// Expected response shapes, shared by tests.
const health = {
  status: 'ok',
  service: 'tomato-live-backend',
  uptime: expect.any(Number),
  timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
};

const error = (code, message) => ({ success: false, error: { code, message } });

module.exports = { health, error };
