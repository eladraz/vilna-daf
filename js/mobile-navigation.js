function bindMobileNavigation({ overlay, handle, nav, mobileReader, setOpen }) {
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

  function placeToolbar() {
    if (handle.getAttribute('aria-expanded') !== 'true') return;
    const safeTop = parseFloat(getComputedStyle(overlay).paddingTop) || 0;
    const navHeight = nav.offsetHeight;
    const dotTop = handle.offsetTop;
    // Leave the handle clear of controls wherever the reader placed it.
    const top = dotTop < safeTop + navHeight ? dotTop + handle.offsetHeight + 4 : safeTop;
    style.setProperty('--mobile-toolbar-start', `${top}px`);
    style.setProperty('--mobile-toolbar-end', `${top + navHeight}px`);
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
    placeToolbar();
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

  let gesture;
  let suppressPointerClick = false;
  function clearGesture() {
    clearTimeout(gesture?.holdTimer);
    gesture = undefined;
    handle.classList.remove('is-dragging');
  }

  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressPointerClick = false;
    gesture = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: handle.offsetLeft,
      top: handle.offsetTop,
      scale: viewport?.scale || 1,
      dragging: false,
    };
    gesture.holdTimer = setTimeout(() => {
      gesture.dragging = true;
      handle.classList.add('is-dragging');
    }, 450);
    handle.setPointerCapture(event.pointerId);
  });

  handle.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = (event.clientX - gesture.x) * gesture.scale;
    const dy = (event.clientY - gesture.y) * gesture.scale;
    if (gesture.dragging) {
      placeHandle(gesture.left + dx, gesture.top + dy);
      placeToolbar();
    } else if (Math.hypot(dx, dy) >= 10) {
      clearTimeout(gesture.holdTimer);
    }
  });

  handle.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = (event.clientX - gesture.x) * gesture.scale;
    const dy = (event.clientY - gesture.y) * gesture.scale;
    if (gesture.dragging) {
      suppressPointerClick = true;
      const position = [handle.offsetLeft, handle.offsetTop];
      placeHandle(...position);
      try { localStorage.setItem(storageKey, JSON.stringify(position)); } catch (error) {}
      placeToolbar();
    } else if (Math.abs(dy) >= 16 && Math.abs(dy) >= Math.abs(dx)) {
      suppressPointerClick = true;
      setOpen(dy > 0);
    } else if (Math.hypot(dx, dy) >= 10) {
      suppressPointerClick = true;
    }
    clearGesture();
  });

  function cancelGesture(event) {
    if (gesture?.id === event.pointerId) clearGesture();
  }
  handle.addEventListener('pointercancel', cancelGesture);
  handle.addEventListener('lostpointercapture', cancelGesture);
  handle.addEventListener('contextmenu', event => {
    if (gesture) event.preventDefault();
  });
  handle.addEventListener('click', event => {
    if (event.detail && suppressPointerClick) return;
    setOpen(handle.getAttribute('aria-expanded') !== 'true');
  });

  return sync;
}
