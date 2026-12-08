(() => {
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
  const workerUrl = new URL('../offline-worker.js', document.currentScript.src);
  const chunkFiles = 60;
  let registrationPromise;
  let busy = 0;
  let reloadPending = false;

  // A new worker activates as soon as it installs (skipWaiting), so a page it
  // takes over is running the previous deploy's code: reload it, but not in
  // the middle of an offline operation.  The first install of a worker also
  // changes the controller; that page was loaded from the network already.
  if (supported && navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      registrationPromise = undefined;
      reloadPending = true;
      reloadWhenIdle();
    });
  }

  function reloadWhenIdle() {
    if (reloadPending && !busy) {
      reloadPending = false;
      location.reload();
    }
  }

  async function exclusive(work) {
    busy++;
    try {
      return await work();
    } finally {
      busy--;
      reloadWhenIdle();
    }
  }

  function unavailable(message) {
    return Object.assign(new Error(message), { code: 'unavailable' });
  }

  async function register() {
    const controller = navigator.serviceWorker.controller;
    if (controller?.scriptURL === workerUrl.href) {
      if (navigator.onLine) navigator.serviceWorker.getRegistration(workerUrl.href)
        .then(registration => registration?.update()).catch(() => {});
      return controller;
    }
    const existing = await navigator.serviceWorker.getRegistration(workerUrl.href);
    if (existing?.active?.scriptURL === workerUrl.href) {
      if (navigator.onLine) existing.update().catch(() => {});
      return existing.active;
    }
    const registration = await navigator.serviceWorker.register(workerUrl, { updateViaCache: 'none' });
    if (registration.active) return registration.active;
    const worker = registration.installing || registration.waiting;
    if (!worker) throw unavailable('The offline worker did not install');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(unavailable('The offline worker took too long to install')), 60000);
      function finish(error) {
        clearTimeout(timer);
        worker.removeEventListener('statechange', check);
        if (error) reject(error);
        else resolve(registration.active || worker);
      }
      function check() {
        if (worker.state === 'activated') finish();
        else if (worker.state === 'redundant') finish(unavailable('The offline worker did not install'));
      }
      worker.addEventListener('statechange', check);
      check();
    });
  }

  async function ready() {
    if (!supported) throw unavailable('Offline downloads require a browser with secure local storage');
    if (!registrationPromise) {
      registrationPromise = register().catch(error => {
        registrationPromise = undefined;
        throw error;
      });
    }
    const worker = await registrationPromise;
    if (worker.state === 'redundant') {
      registrationPromise = undefined;
      return ready();
    }
    return worker;
  }

  async function request(operation, tractate, onProgress, extra) {
    const worker = await ready();
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      let timer;
      function finish(error, result) {
        clearTimeout(timer);
        channel.port1.close();
        if (error) reject(error);
        else resolve(result);
      }
      function resetTimer() {
        clearTimeout(timer);
        timer = setTimeout(() => finish(Object.assign(new Error('The download did not respond'), {
          code: 'network',
        })), 120000);
      }
      channel.port1.onmessage = event => {
        const { progress, error, result } = event.data;
        if (progress) {
          resetTimer();
          onProgress?.(progress);
        } else {
          finish(error ? Object.assign(new Error(error.message), { code: error.code }) : null, result);
        }
      };
      resetTimer();
      try {
        worker.postMessage({ operation, tractate, ...extra }, [channel.port2]);
      } catch (error) {
        finish(error);
      }
    });
  }

  window.VilnaOffline = {
    supported,
    status: () => request('status'),
    // The worker fetches a tractate a chunk at a time and keeps what it got,
    // so a failed or interrupted download resumes instead of starting over.
    download(tractate, onProgress) {
      navigator.storage?.persist?.().catch(() => {});
      return exclusive(async () => {
        for (let failures = 0; ;) {
          let reply;
          try {
            reply = await request('download', tractate, onProgress, { limit: chunkFiles });
          } catch (error) {
            // A worker replaced mid-chunk drops the reply; the kept files survive.
            if (error.code !== 'network' || ++failures > 2) throw error;
            await new Promise(resolve => setTimeout(resolve, 1000 * failures));
            continue;
          }
          failures = 0;
          if (!reply || reply.done === undefined) return reply;  // a pre-chunking worker
          if (reply.done) return reply.record;
        }
      });
    },
    remove: tractate => exclusive(() => request('remove', tractate)),
  };
})();
