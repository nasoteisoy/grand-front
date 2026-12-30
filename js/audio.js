(function () {
  window.GF = window.GF || {};
  function createAudio() {
    let ctx = null, muted = false, unlocked = false, master = null;
    function ensure() {
      if (muted) return null;
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.28;
        master.connect(ctx.destination);
      }
      return ctx;
    }
    async function unlock() {
      const c = ensure();
      if (!c) return;
      try { if (c.state === 'suspended') await c.resume(); unlocked = true; } catch (_) {}
    }
    function beep(freq, dur, type, vol, slide) {
      if (muted || !unlocked) return;
      const c = ensure();
      if (!c || !master) return;
      try {
        const t0 = c.currentTime, o = c.createOscillator(), g = c.createGain();
        o.type = type || 'triangle';
        o.frequency.setValueAtTime(freq, t0);
        if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol || 0.16, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(master);
        o.start(t0); o.stop(t0 + dur + 0.02);
      } catch (_) {}
    }
    function noise(dur, vol) {
      if (muted || !unlocked) return;
      const c = ensure();
      if (!c || !master) return;
      try {
        const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
        src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 1200; g.gain.value = vol || 0.16;
        src.connect(f); f.connect(g); g.connect(master); src.start();
      } catch (_) {}
    }
    return {
      get muted() { return muted; },
      setMuted(v) { muted = !!v; },
      unlock,
      tap() { beep(520, 0.05, 'triangle', 0.1, 640); },
      order() { beep(440, 0.07, 'triangle', 0.14, 660); setTimeout(() => beep(660, 0.09, 'triangle', 0.12, 780), 60); },
      shot() { beep(320, 0.05, 'square', 0.06, 110); },
      boom() { beep(95, 0.22, 'sawtooth', 0.18, 38); noise(0.18, 0.18); },
      warn() { beep(560, 0.12, 'sawtooth', 0.13, 420); setTimeout(() => beep(560, 0.12, 'sawtooth', 0.13, 420), 170); },
      approve() { beep(523, 0.08, 'triangle', 0.14, 784); }
    };
  }
  window.GF.createAudio = createAudio;
})();
