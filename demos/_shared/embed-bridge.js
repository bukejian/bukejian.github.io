
/* ============================================================================
   Rizet Atelier Embed Bridge
   Handles: ?embed=1 class, Esc-to-close postMessage, shared sound mute state
   with parent localStorage['rizet-spatial-sound'], visibility RAF pause hook.
   ============================================================================ */
(() => {
  const STORAGE_KEY = 'rizet-spatial-sound';
  const params = new URLSearchParams(location.search);
  const isEmbedded = params.get('embed') === '1' || window.parent !== window;
  if (isEmbedded) document.body.classList.add('is-embedded');

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let soundEnabled = true;
  try { soundEnabled = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch {}

  const soundListeners = new Set();
  const pauseListeners = new Set();

  function setSoundEnabled(next, broadcast = false) {
    soundEnabled = Boolean(next);
    if (broadcast) {
      try { localStorage.setItem(STORAGE_KEY, soundEnabled ? 'on' : 'off'); } catch {}
    }
    for (const fn of soundListeners) {
      try { fn(soundEnabled); } catch {}
    }
  }

  function notifyPause(paused) {
    for (const fn of pauseListeners) {
      try { fn(paused); } catch {}
    }
  }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && window.parent !== window) {
      // Allow inputs to blur first if user is actively typing
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') {
        document.activeElement.blur();
        return;
      }
      window.parent.postMessage({ type: 'rizet-demo-close' }, '*');
    }
  });

  window.addEventListener('message', e => {
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'rizet-sound-state') {
      setSoundEnabled(Boolean(e.data.enabled), false);
    } else if (e.data.type === 'rizet-demo-pause') {
      notifyPause(true);
    } else if (e.data.type === 'rizet-demo-resume') {
      notifyPause(false);
    }
  });

  document.addEventListener('visibilitychange', () => {
    notifyPause(document.hidden);
  });

  window.RizetAtelierBridge = {
    isEmbedded,
    reducedMotion,
    get soundEnabled() { return soundEnabled; },
    setSoundEnabled(v) { setSoundEnabled(v, true); },
    onSoundChange(fn) {
      soundListeners.add(fn);
      fn(soundEnabled);
      return () => soundListeners.delete(fn);
    },
    onPauseChange(fn) {
      pauseListeners.add(fn);
      return () => pauseListeners.delete(fn);
    },
    requestClose() {
      if (window.parent !== window) {
        window.parent.postMessage({ type: 'rizet-demo-close' }, '*');
      }
    },
  };
})();