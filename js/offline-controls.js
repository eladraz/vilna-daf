function bindOfflineControls({ tractates, open }) {
  const offline = window.VilnaOffline;
  const status = document.getElementById('offline-status');
  const progress = document.getElementById('offline-progress');
  const download = document.getElementById('btn-offline-download');
  const remove = document.getElementById('btn-offline-remove');
  const library = document.getElementById('offline-library');
  const savedTractate = document.getElementById('offline-tractate');
  const lastReadKey = 'vilnaDafOfflineLocations:' + new URL('.', document.baseURI).pathname;
  const names = new Map(tractates.map(tractate => [tractate.name_en, tractate.name_he]));
  const errors = {
    quota: 'אין מספיק מקום במכשיר. אפשר לפנות מקום ולנסות שוב.',
    busy: 'מתבצעת הורדה אחרת. אפשר לנסות שוב כשהיא תסתיים.',
    unavailable: 'הורדה ללא אינטרנט אינה זמינה בדפדפן זה.',
    network: 'הפעולה נכשלה. יש לבדוק את החיבור לאינטרנט ולנסות שוב.',
  };
  const number = new Intl.NumberFormat('he', { maximumFractionDigits: 1 });
  let selected;
  let catalog = {};
  let downloads = {};
  let operation;
  let error;
  let revision = 0;

  function locations() {
    try { return JSON.parse(localStorage.getItem(lastReadKey)) || {}; }
    catch (error) { return {}; }
  }

  function remember(tractate, page, side) {
    try {
      localStorage.setItem(lastReadKey, JSON.stringify({
        ...locations(), [tractate]: { tractate, page, side, viewedAt: Date.now() },
      }));
    } catch (error) {}
  }

  async function savedStart() {
    // A controlled launch may be served by the worker after an origin failure
    // even while the OS still reports network connectivity.
    if (!offline?.supported || (!navigator.serviceWorker.controller && navigator.onLine)) return null;
    try {
      const { downloads } = await offline.status();
      const lastRead = locations();
      const available = Object.entries(downloads).filter(([tractate]) => names.has(tractate));
      available.sort(([a, packA], [b, packB]) =>
        (lastRead[b]?.viewedAt || packB.downloadedAt) - (lastRead[a]?.viewedAt || packA.downloadedAt));
      const tractate = available[0]?.[0];
      return tractate ? (lastRead[tractate] || { tractate, page: 2, side: 'a' }) : null;
    } catch (error) { return null; }
  }

  function renderLibrary() {
    const available = Object.keys(downloads).filter(tractate => names.has(tractate));
    const previous = savedTractate.value;
    savedTractate.replaceChildren(...available.map(tractate => new Option(names.get(tractate), tractate)));
    if (available.includes(previous)) savedTractate.value = previous;
    else if (available.includes(selected)) savedTractate.value = selected;
    library.hidden = !available.length;
  }

  function render() {
    const name = names.get(selected);
    const pack = downloads[selected];
    const planned = catalog[selected];
    const canUpdate = pack && planned && pack.revision !== planned.revision;
    const downloading = operation?.kind === 'download';
    const canRetryStatus = !planned && !pack && !!error && error !== 'unavailable';
    download.hidden = pack ? !canUpdate : !planned && !canRetryStatus;
    remove.hidden = !pack;
    download.disabled = remove.disabled = !!operation;
    if (canRetryStatus) download.textContent = 'בדיקה חוזרת';
    else if (canUpdate) download.textContent = error ? 'ניסיון חוזר לעדכן את ההורדה' : 'עדכון ההורדה';
    else download.textContent = error ? 'ניסיון חוזר להורדת המסכת' : 'הורדת המסכת';
    progress.hidden = !downloading;
    if (downloading && operation.total) {
      progress.max = operation.total;
      progress.value = operation.completed;
    } else {
      progress.removeAttribute('value');
    }
    if (operation) {
      const name = names.get(operation.tractate);
      status.textContent = downloading
        ? (operation.total
          ? `בהורדה: ${name} (${operation.completed} מתוך ${operation.total} קבצים)`
          : `מכין הורדה: ${name}`)
        : `מוחק את ההורדה: ${name}`;
    } else if (error) {
      const description = errors[error] || errors.network;
      status.textContent = pack ? `${description} ${name} עדיין זמינה לקריאה ללא אינטרנט.` : description;
    } else if (pack) {
      const ready = `${name} זמינה לקריאה ללא אינטרנט (${number.format(pack.bytes / 1000000)} MB).`;
      status.textContent = canUpdate
        ? `${ready} קיים עדכון (${number.format(planned.bytes / 1000000)} MB).` : ready;
    } else if (planned) {
      status.textContent = `גודל ההורדה של ${name}: ${number.format(planned.bytes / 1000000)} MB.`;
    } else {
      status.textContent = name ? 'גודל ההורדה אינו זמין כרגע.' : 'יש לבחור מסכת כדי להוריד אותה.';
    }
  }

  async function refresh(tractate) {
    selected = tractate;
    if (operation) { render(); return; }
    error = null;
    if (!offline?.supported) {
      error = 'unavailable';
      render();
      return;
    }
    status.textContent = 'בודק הורדות זמינות…';
    const request = ++revision;
    try {
      const result = await offline.status();
      if (request !== revision) return;
      ({ catalog, downloads } = result);
    } catch (failure) {
      if (request !== revision) return;
      error = failure.code || 'network';
    }
    render();
    renderLibrary();
  }

  async function run(kind) {
    if (operation || !selected) return;
    ++revision;
    const tractate = selected;
    operation = { kind, tractate };
    error = null;
    render();
    try {
      if (kind === 'download') {
        downloads[tractate] = await offline.download(tractate, update => {
          Object.assign(operation, update);
          render();
        });
      } else {
        await offline.remove(tractate);
        delete downloads[tractate];
      }
    } catch (failure) {
      error = failure.code || 'network';
    } finally {
      operation = null;
      render();
      renderLibrary();
    }
  }

  download.addEventListener('click', () => catalog[selected] ? run('download') : refresh(selected));
  remove.addEventListener('click', () => run('remove'));
  document.getElementById('btn-offline-open').addEventListener('click', () => {
    const tractate = savedTractate.value;
    if (!downloads[tractate]) return;
    const known = locations()[tractate];
    open(tractate, known?.page || 2, known?.side || 'a');
  });

  return { refresh, remember, savedStart };
}
