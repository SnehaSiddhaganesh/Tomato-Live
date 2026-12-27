// Returns shutdown(reason, exitCode). Later modules add DB and Redis closers to `cleanup`.
module.exports = ({ server, timeoutMs, cleanup = [], exit = process.exit, logger = console }) => {
  let started = false;

  return (reason, exitCode = 0) => {
    if (started) return;
    started = true;
    logger.log(`${reason} received, shutting down`);

    const force = setTimeout(() => {
      logger.error('Shutdown timed out, closing remaining connections');
      server.closeAllConnections();
      exit(1);
    }, timeoutMs);

    // Keep-alive connections that finish a request during shutdown must be closed too.
    const sweep = setInterval(() => server.closeIdleConnections(), 100);

    server.close(async (closeError) => {
      clearInterval(sweep);
      let code = exitCode;
      if (closeError) {
        logger.error(closeError);
        code = 1;
      }
      const results = await Promise.allSettled(cleanup.map(async (close) => close()));
      results
        .filter((result) => result.status === 'rejected')
        .forEach((result) => {
          logger.error(result.reason);
          code = 1;
        });
      clearTimeout(force);
      exit(code);
    });
  };
};
