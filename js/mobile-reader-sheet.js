function bindMobileReaderSheet({ panel, close, sectionChanged }) {
  const backdrop = document.getElementById('settings-backdrop');
  const title = document.getElementById('reader-sheet-title');
  const back = document.getElementById('btn-reader-sheet-back');
  const dismiss = document.getElementById('btn-reader-sheet-close');
  const content = panel.querySelector('.reader-sheet-content');
  const titles = {
    settings: 'הגדרות',
    commentary: 'פריסה ומפרשים',
    extras: 'מפרשים נוספים',
    text: 'שפה וגופן',
    fonts: 'גופן וגדלים',
    language: 'שפה',
    reading: 'הגדרות קריאה',
  };
  let restoreFocus;
  const sectionStack = [];
  let mobileOpen = false;

  function showSection(section) {
    panel.dataset.readerSection = section;
    title.textContent = titles[section];
    back.hidden = !sectionStack.length;
    if (sectionStack.length) back.setAttribute('aria-label', 'חזרה אל ' + titles[sectionStack.at(-1).section]);
    content.scrollTop = 0;
    sectionChanged(section);
  }

  function setOpen(open, mobile, section, trigger) {
    panel.hidden = !open;
    backdrop.hidden = !open || !mobile;
    if (open && mobile) {
      if (!mobileOpen) restoreFocus = trigger;
      mobileOpen = true;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', title.id);
      sectionStack.length = 0;
      if (section !== 'settings') sectionStack.push({ section: 'settings' });
      showSection(section);
      dismiss.focus({ preventScroll: true });
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-labelledby');
      if (mobileOpen && restoreFocus?.getClientRects().length) restoreFocus.focus({ preventScroll: true });
      mobileOpen = false;
      restoreFocus = null;
    }
  }

  panel.addEventListener('click', event => {
    const link = event.target.closest('[data-open-reader-section]');
    if (!mobileOpen || !link) return;
    sectionStack.push({ section: panel.dataset.readerSection, target: link.dataset.openReaderSection });
    showSection(link.dataset.openReaderSection);
    back.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => {
    const previous = sectionStack.pop();
    if (!previous) return;
    showSection(previous.section);
    const link = previous.target && panel.querySelector(`[data-open-reader-section="${previous.target}"]`);
    if (link?.getClientRects().length) link.focus({ preventScroll: true });
    else dismiss.focus({ preventScroll: true });
  });
  dismiss.addEventListener('click', close);
  backdrop.addEventListener('pointerdown', event => event.stopPropagation());
  backdrop.addEventListener('click', close);

  const grip = panel.querySelector('.reader-sheet-handle');
  let gesture;
  grip.addEventListener('pointerdown', event => {
    if (!mobileOpen || !event.isPrimary || event.button !== 0) return;
    gesture = { id: event.pointerId, y: event.clientY };
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const travel = (event.clientY - gesture.y) * (window.visualViewport?.scale || 1);
    gesture = null;
    if (travel >= 36) close();
  });
  grip.addEventListener('pointercancel', () => { gesture = null; });

  document.addEventListener('keydown', event => {
    if (!mobileOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      const controls = [...panel.querySelectorAll('button, select, input, summary, a[href]')]
        .filter(control => !control.disabled && control.getClientRects().length);
      const edge = event.shiftKey ? controls[0] : controls.at(-1);
      if (document.activeElement === edge || !panel.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
      }
    }
  }, true);
  return { setOpen };
}
