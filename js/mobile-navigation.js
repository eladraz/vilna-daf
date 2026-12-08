function bindMobileNavigation({ overlay, handle, nav, dismiss, mobileReader, setOpen }) {
  const storageKey = 'vilnaDafNavDotPosition';
  const viewport = window.visualViewport;
  const style = overlay.style;

  function placeHandle(x, y) {
    style.setProperty('--mobile-dot-x', `${x}px`);
    style.setProperty('--mobile-dot-y', `${y}px`);
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved) && saved.length === 2 && saved.every(Number.isFinite)) {
      placeHandle(...saved);
    }
  } catch (error) {
    // Storage can be unavailable or contain old data.
  }

  function sync() {
    if (!mobileReader.matches) return;
    if (viewport) {
      const scale = viewport.scale;
      style.setProperty('--mobile-visible-left', `${viewport.offsetLeft}px`);
      style.setProperty('--mobile-visible-top', `${viewport.offsetTop}px`);
      style.setProperty('--mobile-visible-width', `${viewport.width * scale}px`);
      style.setProperty('--mobile-visible-height', `${viewport.height * scale}px`);
      style.setProperty('--mobile-visible-inverse-scale', 1 / scale);
    }
    if (nav.offsetHeight) style.setProperty('--mobile-toolbar-end', `${nav.offsetHeight}px`);
  }

  let frame;
  function syncNextFrame() {
    if (!mobileReader.matches || frame) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  }
  viewport?.addEventListener('scroll', syncNextFrame, { passive: true });
  viewport?.addEventListener('resize', syncNextFrame);
  window.addEventListener('scroll', syncNextFrame, { passive: true });
  window.addEventListener('resize', syncNextFrame);

  function pointerPosition(event) {
    const scale = viewport?.scale || 1;
    return {
      x: (event.clientX - (viewport?.offsetLeft || 0)) * scale,
      y: (event.clientY - (viewport?.offsetTop || 0)) * scale,
    };
  }

  let drag;
  let wasDragged;
  let openOnTouchEnd = false;
  let touchEndConsumed = false;
  handle.addEventListener('pointerdown', event => {
    if (!mobileReader.matches || !event.isPrimary || event.button !== 0) return;
    if (event.pointerType === 'touch') {
      event.preventDefault();
      openOnTouchEnd = false;
      touchEndConsumed = false;
    }
    wasDragged = false;
    drag = {
      id: event.pointerId,
      origin: pointerPosition(event),
      left: handle.offsetLeft,
      top: handle.offsetTop,
    };
    handle.setPointerCapture(event.pointerId);
  });
  function updateDrag(event) {
    const point = pointerPosition(event);
    const dx = point.x - drag.origin.x;
    const dy = point.y - drag.origin.y;
    if (!wasDragged && Math.hypot(dx, dy) < 7) return;
    wasDragged = true;
    handle.classList.add('is-dragging');
    placeHandle(drag.left + dx, drag.top + dy);
  }
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) updateDrag(event);
  });

  handle.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    updateDrag(event);
    const touch = event.pointerType === 'touch';
    if (wasDragged) {
      const position = [handle.offsetLeft, handle.offsetTop];
      placeHandle(...position);
      try { localStorage.setItem(storageKey, JSON.stringify(position)); } catch (error) {}
    }
    drag = undefined;
    handle.classList.remove('is-dragging');
    if (touch && !wasDragged && mobileReader.matches) {
      if (touchEndConsumed || !('ontouchend' in handle)) setOpen(true);
      else openOnTouchEnd = true;
    }
  });
  handle.addEventListener('touchend', event => {
    if (!mobileReader.matches) return;
    // Consume the original tap before exposing native controls underneath it.
    event.preventDefault();
    touchEndConsumed = event.touches.length === 0;
    const open = openOnTouchEnd && touchEndConsumed;
    openOnTouchEnd = false;
    if (open) setOpen(true);
  }, { passive: false });
  function cancelDrag(event) {
    if (drag?.id !== event.pointerId) return;
    if (wasDragged) placeHandle(drag.left, drag.top);
    drag = undefined;
    handle.classList.remove('is-dragging');
  }
  handle.addEventListener('pointercancel', cancelDrag);
  handle.addEventListener('lostpointercapture', cancelDrag);
  handle.addEventListener('contextmenu', event => {
    if (drag) event.preventDefault();
  });
  handle.addEventListener('click', event => {
    if (!mobileReader.matches || (event.detail && wasDragged)) return;
    setOpen(true);
  });

  let swipe;
  let movedAcrossToolbar = false;
  nav.addEventListener('pointerdown', event => {
    if (!mobileReader.matches || !event.isPrimary || event.button !== 0) return;
    movedAcrossToolbar = false;
    swipe = undefined;
    if (event.target.closest('.settings-panel, .lang-menu, #mobile-daf-panel')) return;
    swipe = { id: event.pointerId, origin: pointerPosition(event) };
    if (dismiss.contains(event.target)) dismiss.setPointerCapture(event.pointerId);
  });
  function trackToolbarSwipe(event) {
    const point = pointerPosition(event);
    const dx = point.x - swipe.origin.x;
    const dy = point.y - swipe.origin.y;
    movedAcrossToolbar ||= Math.hypot(dx, dy) >= 7;
    return dy <= -18 && -dy > Math.abs(dx);
  }
  nav.addEventListener('pointermove', event => {
    if (mobileReader.matches && swipe?.id === event.pointerId) trackToolbarSwipe(event);
  });
  nav.addEventListener('pointerup', event => {
    if (!mobileReader.matches || swipe?.id !== event.pointerId) return;
    const dismissToolbar = trackToolbarSwipe(event);
    swipe = undefined;
    if (dismissToolbar) setOpen(false);
  });
  function cancelSwipe(event) {
    if (swipe?.id === event.pointerId) swipe = undefined;
  }
  nav.addEventListener('pointercancel', cancelSwipe);
  nav.addEventListener('lostpointercapture', cancelSwipe);
  nav.addEventListener('click', event => {
    if (!mobileReader.matches || !event.detail || !movedAcrossToolbar) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  dismiss.addEventListener('click', () => {
    if (mobileReader.matches) setOpen(false);
  });
  mobileReader.addEventListener('change', () => {
    openOnTouchEnd = false;
    touchEndConsumed = false;
    swipe = undefined;
    movedAcrossToolbar = false;
  });

  return sync;
}

function bindMobileDafPicker({ tractates, current, openDaf, closeSettings }) {
  const panel = document.getElementById('mobile-daf-panel');
  const title = document.getElementById('btn-mobile-daf');
  const search = document.getElementById('btn-mobile-search');
  const form = document.getElementById('mobile-daf-search');
  const query = document.getElementById('mobile-daf-query');
  const error = document.getElementById('mobile-daf-search-error');
  const picker = document.getElementById('tractate-select');
  const normalize = text => text.normalize('NFKC').toLowerCase()
    .replace(/[׳״'"‘’“”]/g, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const names = tractates.flatMap(tractate => [tractate.name_he, tractate.name_en, tractate.sefaria_name]
    .filter(Boolean).map(name => ({ name: normalize(name), tractate })))
    .sort((a, b) => b.name.length - a.name.length);
  const letters = 'אבגדהוזחטיכלמנסעפצקרשת';
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400];
  let opener;

  function close(restoreFocus = false) {
    panel.hidden = true;
    for (const button of [title, search]) button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) opener?.focus({ preventScroll: true });
    opener = undefined;
  }

  function toggle(button, focus) {
    if (opener === button && !panel.hidden) {
      close();
      return;
    }
    closeSettings();
    opener = button;
    panel.hidden = false;
    error.textContent = '';
    for (const control of [title, search]) control.setAttribute('aria-expanded', String(control === button));
    focus.focus({ preventScroll: true });
  }

  title.addEventListener('click', () => toggle(title, picker));
  search.addEventListener('click', () => toggle(search, query));
  document.addEventListener('click', event => {
    if (!panel.hidden && !event.target.closest('#mobile-daf-panel, #btn-mobile-daf, #btn-mobile-search')) close();
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close(true);
  });
  query.addEventListener('input', () => { error.textContent = ''; });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = normalize(query.value);
    if (!text) return;
    const named = names.find(({ name }) => text === name || text.startsWith(name + ' '));
    const tractate = named?.tractate || tractates.find(entry => entry.name_en === current());
    const suffix = (named ? text.slice(named.name.length) : text).trim().replace(/^דף\s+/, '');
    const match = suffix.match(/^(\d+|[א-ת]{1,3})(?:\s*(?:ע\s*)?([abאב]))?$/);
    const number = match?.[1];
    const page = number && /^\d+$/.test(number) ? Number(number)
      : number ? [...number].reduce((sum, letter) => sum + values[letters.indexOf(letter)], 0)
        : tractate?.first_page || 2;
    const side = ['b', 'ב'].includes(match?.[2]) ? 'b' : 'a';
    if (!tractate || (!match && (suffix || !named)) || !(page >= (tractate.first_page || 2) &&
        (page < tractate.last_page || page === tractate.last_page && (side === 'a' || tractate.ends_on_b)))) {
      error.textContent = 'לא נמצא דף מתאים. נסו שם מסכת ומספר דף.';
      return;
    }
    query.value = '';
    close();
    openDaf(tractate.name_en, page, side);
  });

  return close;
}
