importScripts('offline-revision.js');

const scope = new URL(self.registration.scope);
const prefix = `vilna-offline:${encodeURIComponent(scope.href)}:`;
const shellName = `${prefix}shell:${self.VILNA_OFFLINE_REVISION}`;
const metadataName = `${prefix}metadata`;
const inventoryUrl = assetUrl('offline-inventory.json');
const concurrency = 4;
let downloadInProgress;
const removing = new Set();
let inventoryPromise;
let cleanupPromise;

function assetUrl(path) {
  return new URL(path, scope).href;
}

function retryDelay(response, attempt) {
  const header = response?.headers.get('Retry-After');
  const seconds = Number(header);
  const delay = header && (Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now());
  return Math.min(15000, delay > 0 ? delay : 500 * 2 ** attempt);
}

async function fetchAsset(url) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, { cache: 'reload' });
    } catch (error) {
      if (attempt >= 3) throw error;
    }
    if (response?.ok) {
      if (response.headers.get('Content-Type')?.includes('text/html') && !url.endsWith('/index.html')) {
        throw new Error(`Expected an asset at ${url}`);
      }
      return response;
    }
    if (response && (attempt >= 3 || ![408, 429].includes(response.status) && response.status < 500)) {
      throw new Error(`Could not fetch ${url} (HTTP ${response.status})`);
    }
    await new Promise(resolve => setTimeout(resolve, retryDelay(response, attempt)));
  }
}

async function cacheAssets(cache, paths, progress = () => {}) {
  let next = 0;
  let completed = 0;
  let failure;
  async function takeAssets() {
    while (!failure && next < paths.length) {
      const url = assetUrl(paths[next++]);
      try {
        await cache.put(url, await fetchAsset(url));
        progress({ completed: ++completed, total: paths.length });
      } catch (error) {
        failure = error;
      }
    }
  }
  progress({ completed, total: paths.length });
  await Promise.all(Array.from({ length: Math.min(concurrency, paths.length) }, takeAssets));
  if (failure) throw failure;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(shellName);
    if (await shell.match(inventoryUrl)) return;
    try {
      const response = await fetchAsset(inventoryUrl);
      const inventory = await response.clone().json();
      if (inventory.version !== 1 || inventory.revision !== self.VILNA_OFFLINE_REVISION ||
          !Array.isArray(inventory.shell) || !inventory.tractates) {
        throw new Error('Invalid offline inventory');
      }
      await cacheAssets(shell, inventory.shell);
      await shell.put(inventoryUrl, response);
    } catch (error) {
      await caches.delete(shellName).catch(() => {});
      throw error;
    }
    // Take over open pages at once: a waiting worker would keep serving
    // downloaded data against the previous inventory while new code runs.
    // js/offline.js reloads controlled pages when the controller changes.
    await self.skipWaiting();
  })());
});

function cleanOrphanPacks() {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = (async () => {
    const metadata = await caches.open(metadataName);
    const referenced = new Set();
    for (const key of await metadata.keys()) {
      const record = await (await metadata.match(key))?.json();
      if (record) referenced.add(record.cacheName);
    }
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      name.startsWith(`${prefix}pack:`) && !referenced.has(name)
    ).map(name => caches.delete(name)));
  })().catch(error => {
    cleanupPromise = undefined;
    throw error;
  });
  return cleanupPromise;
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(`${prefix}shell:`) && name !== shellName)
      .map(name => caches.delete(name)));
    await cleanOrphanPacks();
    await self.clients.claim();
  })());
});

function recordUrl(tractate) {
  return assetUrl(`.offline-downloads/${encodeURIComponent(tractate)}`);
}

async function getRecord(tractate) {
  const metadata = await caches.open(metadataName);
  const entry = await metadata.match(recordUrl(tractate));
  return entry?.json();
}

function publicRecord(record) {
  return { files: record.files, bytes: record.bytes, downloadedAt: record.downloadedAt, revision: record.revision };
}

function getInventory() {
  if (!inventoryPromise) {
    inventoryPromise = (async () => {
      const shell = await caches.open(shellName);
      return (await shell.match(inventoryUrl)).json();
    })().catch(error => {
      inventoryPromise = undefined;
      throw error;
    });
  }
  return inventoryPromise;
}

async function status() {
  const inventory = await getInventory();
  const catalog = Object.fromEntries(Object.entries(inventory.tractates).map(([name, entry]) => [
    name, {
      files: Object.values(entry.dirs).reduce((count, files) => count + files.length, 0),
      bytes: entry.bytes, revision: entry.revision,
    },
  ]));
  const metadata = await caches.open(metadataName);
  const downloads = {};
  for (const key of await metadata.keys()) {
    const record = await (await metadata.match(key))?.json();
    if (!record?.partial && record?.cacheName.startsWith(packPrefix(record.name)) && await caches.has(record.cacheName)) {
      downloads[record.name] = publicRecord(record);
    }
  }
  return { catalog, downloads };
}

function packPrefix(tractate) {
  return `${prefix}pack:${encodeURIComponent(tractate)}:`;
}

function partialUrl(tractate) {
  return assetUrl(`.offline-partial/${encodeURIComponent(tractate)}`);
}

// Downloads at most `limit` missing files of a tractate per call, so no single
// worker event runs long enough for the browser to kill it.  Files land in a
// pending pack recorded under .offline-partial/, which survives failures and
// app restarts: the next call continues where the last one stopped.  The pack
// becomes the tractate's download only once every file is in it.
async function download(tractate, limit, progress) {
  if (downloadInProgress || removing.has(tractate)) {
    throw Object.assign(new Error('An offline storage operation is in progress'), { code: 'busy' });
  }
  downloadInProgress = tractate;
  try {
    const inventory = await getInventory();
    if (!Object.hasOwn(inventory.tractates, tractate)) {
      throw Object.assign(new Error('Unknown tractate'), { code: 'not-found' });
    }
    const entry = inventory.tractates[tractate];
    const paths = Object.entries(entry.dirs).flatMap(([directory, files]) =>
      files.map(file => `${directory}/${file}`));
    const metadata = await caches.open(metadataName);
    const old = await getRecord(tractate);
    let partial = await (await metadata.match(partialUrl(tractate)))?.json();
    const names = await caches.keys();
    if (old?.revision === entry.revision && names.includes(old.cacheName)) {
      if (partial) await metadata.delete(partialUrl(tractate));
      await Promise.all(names.filter(name => name.startsWith(packPrefix(tractate)) && name !== old.cacheName)
        .map(name => caches.delete(name)));
      progress({ completed: old.files, total: old.files });
      return { done: true, record: publicRecord(old) };
    }
    if (!partial || partial.revision !== entry.revision || !names.includes(partial.cacheName)) {
      partial = {
        name: tractate, partial: true, revision: entry.revision,
        cacheName: `${packPrefix(tractate)}${crypto.randomUUID()}`,
      };
      await caches.open(partial.cacheName);
      await metadata.put(partialUrl(tractate), new Response(JSON.stringify(partial)));
    }
    // Drop packs that are neither the current download nor the pending one.
    await Promise.all(names.filter(name => name.startsWith(packPrefix(tractate)) &&
      name !== old?.cacheName && name !== partial.cacheName).map(name => caches.delete(name)));

    const cache = await caches.open(partial.cacheName);
    const have = new Set((await cache.keys()).map(request => request.url));
    const missing = paths.filter(path => !have.has(assetUrl(path)));
    const present = paths.length - missing.length;
    const batch = missing.slice(0, Math.max(1, limit || missing.length));
    await cacheAssets(cache, batch, ({ completed }) =>
      progress({ completed: present + completed, total: paths.length }));
    if (batch.length < missing.length) return { done: false };

    const record = {
      name: tractate, cacheName: partial.cacheName, files: paths.length, bytes: entry.bytes,
      downloadedAt: Date.now(), revision: entry.revision,
    };
    await metadata.put(recordUrl(tractate), new Response(JSON.stringify(record)));
    await metadata.delete(partialUrl(tractate));
    if (old?.cacheName.startsWith(packPrefix(tractate)) && old.cacheName !== record.cacheName) {
      await caches.delete(old.cacheName).catch(() => {});
    }
    return { done: true, record: publicRecord(record) };
  } finally {
    downloadInProgress = undefined;
  }
}

async function remove(tractate) {
  if (downloadInProgress === tractate || removing.has(tractate)) {
    throw Object.assign(new Error('An offline storage operation is in progress'), { code: 'busy' });
  }
  removing.add(tractate);
  try {
    const metadata = await caches.open(metadataName);
    await metadata.delete(recordUrl(tractate));
    await metadata.delete(partialUrl(tractate));
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(packPrefix(tractate))).map(name => caches.delete(name)));
  } finally {
    removing.delete(tractate);
  }
}

self.addEventListener('message', event => {
  const port = event.ports[0];
  const { operation, tractate, limit } = event.data || {};
  if (!port || !['status', 'download', 'remove'].includes(operation)) return;
  event.waitUntil((async () => {
    try {
      // On a new worker process, clean remnants before accepting any mutation.
      await cleanOrphanPacks();
      let result;
      if (operation === 'status') result = await status();
      if (operation === 'download') result = await download(tractate, limit, progress => port.postMessage({ progress }));
      if (operation === 'remove') await remove(tractate);
      port.postMessage({ result });
    } catch (error) {
      const code = error.name === 'QuotaExceededError' ? 'quota' : error.code || 'network';
      port.postMessage({ error: { code, message: error.message } });
    }
  })());
});

function tractateFor(path) {
  const text = path.match(/^data\/offline\/([^/]+)\//);
  if (text) return decodeURIComponent(text[1]);
  const layout = path.match(/^data\/vilna-layout\/[^/]+\/([^/]+)\//);
  return layout ? decodeURIComponent(layout[1]).replaceAll('_', ' ') : null;
}

async function readAsset(request, path) {
  const tractate = tractateFor(path);
  let olderAsset;
  if (tractate) {
    const record = await getRecord(tractate);
    if (record?.cacheName.startsWith(packPrefix(tractate)) && await caches.has(record.cacheName)) {
      const cache = await caches.open(record.cacheName);
      const response = await cache.match(request);
      if (response) {
        const inventory = await getInventory();
        if (record.revision === inventory.tractates[tractate]?.revision) return response;
        olderAsset = response;
      }
    }
  }

  let online;
  try {
    online = await fetch(request);
    if (online.ok) return online;
  } catch (error) {
    // Try the complete shared shell when the host is unreachable.
  }
  if (olderAsset) return olderAsset;
  const shell = await caches.open(shellName);
  const fallback = request.mode === 'navigate' && (path === '' || path === 'index.html') ?
    assetUrl('index.html') : request;
  return (await shell.match(fallback, { ignoreSearch: true })) || online || Response.error();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate' && !['', 'index.html', 'LICENSE.md'].includes(path)) return;
  event.respondWith(readAsset(request, path));
});
