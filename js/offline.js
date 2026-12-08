(() => {
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
  const workerUrl = new URL('../offline-worker.js', document.currentScript.src);
  let registrationPromise;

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

  async function request(operation, tractate, onProgress) {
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
        worker.postMessage({ operation, tractate }, [channel.port2]);
      } catch (error) {
        finish(error);
      }
    });
  }

  window.VilnaOffline = {
    supported,
    status: () => request('status'),
    download(tractate, onProgress) {
      navigator.storage?.persist?.().catch(() => {});
      return request('download', tractate, onProgress);
    },
    remove: tractate => request('remove', tractate),
  };
})();
