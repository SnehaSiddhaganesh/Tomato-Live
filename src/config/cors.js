// An origin that is not allowed gets no CORS headers, so the browser blocks the response.
module.exports = (origins) => {
  // Lets browser code read the rate limit state.
  const exposedHeaders = ['RateLimit', 'RateLimit-Policy', 'Retry-After'];
  if (origins.includes('*')) return { origin: '*', exposedHeaders };
  return { origin: origins.length > 0 ? origins : false, exposedHeaders };
};
