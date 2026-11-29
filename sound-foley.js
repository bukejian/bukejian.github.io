(() => {
  const toggle = document.querySelector('#soundToggle');
  const Audio = window.AudioContext || window.webkitAudioContext;
  const storageKey = 'rizet-spatial-sound';
  const gestureEvents = ['pointerdown', 'pointerup', 'keydown', 'wheel'];
  const lastCue = new Map();
  const cooldown = { tear: 500, brush: 1150, wood: 650, touch: 180, page: 260, index: 190 };
  let enabled = true;
  let context, output, noise, resuming;
  let lastPlayed = -Infinity;

  try { enabled = localStorage.getItem(storageKey) !== 'off'; } catch {}

  function paintToggle() {
    toggle.setAttribute('aria-pressed', String(enabled));
  }

  function unlock() {
    if (!enabled || !Audio || resuming || context?.state === 'running'
        || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
    try {
      if (!context) {
        context = new Audio();
        output = context.createGain();
        output.gain.value = .17;
        output.connect(context.destination);
      }
      resuming = context.resume().catch(() => {}).finally(() => { resuming = null; });
    } catch {}
  }

  function gesture(event) {
    if (event.isTrusted) unlock();
  }

  function paper(at, duration, band, level, offset = 0, q = .85) {
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * .5), context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(band[0], at);
    filter.frequency.exponentialRampToValueAtTime(band[1], at + duration);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + duration * .24);
    envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
    envelope.gain.linearRampToValueAtTime(0, at + duration + .003);
    source.connect(filter).connect(envelope).connect(output);
    source.start(at, offset, duration + .003);
  }

  function tap(at, duration, start, end, level) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(start, at);
    oscillator.frequency.exponentialRampToValueAtTime(end, at + duration);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + .006);
    envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  const cues = {
    tear(at) {
      paper(at, .17, [1600, 3400], .37, .02);
      paper(at + .073, .11, [3500, 1750], .26, .23, 1.3);
    },
    brush(at) {
      paper(at, .23, [1450, 920], .27, .08);
    },
    wood(at) {
      tap(at, .16, 150, 75, .22);
      paper(at + .018, .20, [630, 310], .34, .08, 1.5);
    },
    touch(at) {
      paper(at, .040, [2600, 1650], .19, .26);
    },
    page(at) {
      paper(at, .18, [2100, 930], .33, .12);
      paper(at + .078, .064, [2700, 1400], .18, .26);
    },
    index(at) {
      tap(at, .055, 530, 240, .09);
      paper(at, .040, [3000, 2100], .18, .22);
    },
  };

  function play(cue, source = '') {
    if (!enabled || !context) return;
    const requested = performance.now();
    const key = cue + ':' + source;
    const schedule = () => {
      if (!enabled || context.state !== 'running' || performance.now() - requested > 150
          || requested - lastPlayed < 95 || requested - (lastCue.get(key) ?? -Infinity) < cooldown[cue]) return;
      lastPlayed = requested;
      lastCue.set(key, requested);
      cues[cue](context.currentTime + .008);
    };
    if (resuming) resuming.then(schedule);
    else schedule();
  }

  if (Audio) {
    paintToggle();
    toggle.hidden = false;
    for (const event of gestureEvents) window.addEventListener(event, gesture, { capture: true, passive: true });
    toggle.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem(storageKey, enabled ? 'on' : 'off'); } catch {}
      paintToggle();
      if (output) {
        output.gain.setTargetAtTime(enabled ? .17 : 0, context.currentTime, .012);
      }
      if (enabled) unlock();
    });
  }

  window.RizetFoley = { play, get state() { return context?.state || 'locked'; } };
})();
