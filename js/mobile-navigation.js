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
  let touchClickUntil = -Infinity;
  window.addEventListener('pointerdown', () => { touchClickUntil = -Infinity; }, true);
  window.addEventListener('click', event => {
    // A browser can send the follow-up click after the dot has been hidden.
    if (event.timeStamp > touchClickUntil || (!event.detail && event.pointerType !== 'touch')) return;
    touchClickUntil = -Infinity;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  handle.addEventListener('pointerdown', event => {
    if (!mobileReader.matches || !event.isPrimary || event.button !== 0) return;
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
    if (touch) touchClickUntil = event.timeStamp + 500;
    if (wasDragged) {
      const position = [handle.offsetLeft, handle.offsetTop];
      placeHandle(...position);
      try { localStorage.setItem(storageKey, JSON.stringify(position)); } catch (error) {}
    }
    drag = undefined;
    handle.classList.remove('is-dragging');
    if (touch && !wasDragged && mobileReader.matches) setOpen(true);
  });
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
    if (event.target.closest('.settings-panel, .lang-menu')) return;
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
    touchClickUntil = -Infinity;
    swipe = undefined;
    movedAcrossToolbar = false;
  });

  return sync;
}
