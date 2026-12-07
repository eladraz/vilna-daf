(() => {
  const appMode = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const page = document.documentElement;
  let installPrompt;
  let installed = false;
  const updateInstallVisibility = () => {
    page.classList.toggle('installed-web-app', installed || appMode.matches || navigator.standalone === true);
  };
  updateInstallVisibility();
  appMode.addEventListener('change', updateInstallVisibility);

  window.addEventListener('beforeinstallprompt', event => {
    const mobileSettings = document.querySelector('.mobile-settings');
    if (!mobileSettings || getComputedStyle(mobileSettings).display === 'none') return;
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    installed = true;
    updateInstallVisibility();
  });

  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instructions = isIOS
    ? 'ב־Safari, פתחו את תפריט השיתוף ובחרו ״הוספה למסך הבית״. אם מופיעה האפשרות ״פתיחה כיישום אינטרנט״, הפעילו אותה ואז בחרו ״הוסף״.'
    : 'פתחו את תפריט הדפדפן ובחרו ״התקנת אפליקציה״ או ״הוספה למסך הבית״.';

  document.addEventListener('click', async event => {
    const button = event.target.closest('#btn-install-app');
    if (!button) return;
    const help = document.getElementById('install-app-help');

    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      try {
        await prompt.prompt();
        return;
      } catch {
        // Blocking the browser prompt still leaves its menu available.
      }
    }
    help.textContent = instructions;
    help.hidden = !help.hidden;
    button.setAttribute('aria-expanded', String(!help.hidden));
  });
})();
