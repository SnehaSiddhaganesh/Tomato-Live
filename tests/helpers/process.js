const stopChild = (child, signal = 'SIGTERM') =>
  new Promise((resolve, reject) => {
    let settled = false;
    const finish = (code, signalCode) => {
      if (settled) return;
      settled = true;
      resolve({ code, signal: signalCode });
    };
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    child.once('exit', (code, signalCode) => finish(code, signalCode));

    if (process.platform === 'win32' && typeof child.send === 'function') {
      try {
        child.send(
          { type: 'tomato-live:shutdown', signal },
          (err) => {
            if (err && !settled) child.kill(signal);
          }
        );
      } catch {
        if (!settled) child.kill(signal);
      }
      const timeout = setTimeout(() => {
        if (!settled) child.kill(signal);
      }, 5000);
      child.once('exit', () => clearTimeout(timeout));
      return;
    }
    child.kill(signal);
  });

module.exports = { stopChild };
