/* ==================== PURE WEB AUDIO HEAVY METAL SYNTH ==================== */
export const AudioSys = (() => {
  let ctx = null, step = 0, timer = null, track = 0, tempoBoost = 1.0, distCurve = null, muted = false;

  const clampF = (f) => Math.max(40, Math.min(12000, Number.isFinite(f) ? f : 220));

  const makeDist = (a = 65) => {
    const c = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i * 2 / 256 - 1;
      c[i] = (3 + a) * x * 20 * (Math.PI / 180) / (Math.PI + a * Math.abs(x));
    }
    return c;
  };

  const init = () => {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        distCurve = makeDist(65);
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) {}
  };

  const RIFFS = [
    [55,0,55,0, 65.4,0,58.3,0, 55,0,55,73.4, 65.4,58.3,55,0],
    [55,55,0,55, 61.7,55,0,55, 65.4,0,58.3,55, 73.4,65.4,58.3,55],
    [49,49,49,0, 51.9,49,65.4,49, 49,49,58.3,49, 73.4,65.4,58.3,51.9],
    [65.4,65.4,73.4,65.4, 82.4,73.4,65.4,58.3, 65.4,73.4,87.3,98, 87.3,82.4,73.4,65.4]
  ];

  const playStep = () => {
    try {
      if (!ctx || muted || ctx.state !== 'running') return;
      const now = ctx.currentTime, f = (RIFFS[track] || RIFFS[0])[step % 16];
      if (f > 0) {
        const o = ctx.createOscillator(), ws = ctx.createWaveShaper(), g = ctx.createGain();
        o.type = track >= 2 ? 'sawtooth' : 'square'; o.frequency.setValueAtTime(clampF(f), now); ws.curve = distCurve;
        g.gain.setValueAtTime(0.045, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        o.connect(ws); ws.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now + 0.11);
      }
      if (step % 4 === 0 || (track >= 2 && step % 4 === 2)) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(132, now); o.frequency.exponentialRampToValueAtTime(40, now + 0.08);
        g.gain.setValueAtTime(0.095, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        o.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now + 0.09);
      }
      if (step % 8 === 4) {
        const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.055)), ctx.sampleRate);
        const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = buf; g.gain.setValueAtTime(0.048, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        s.connect(g); g.connect(ctx.destination); s.start(now);
      }
      step++;
    } catch (e) {}
  };

  const restartTimer = () => {
    if (timer) clearInterval(timer);
    const baseMs = track === 0 ? 155 : track === 1 ? 118 : track === 2 ? 90 : 98;
    timer = setInterval(playStep, Math.max(66, Math.round(baseMs / tempoBoost)));
  };

  const setTrack = (t) => { track = t; restartTimer(); };
  const setTempoBoost = (b) => { if (Math.abs(b - tempoBoost) > 0.02) { tempoBoost = b; restartTimer(); } };
  const isMuted = () => muted;
  const setMuted = (v) => { muted = !!v; return muted; };
  const toggleMute = () => { muted = !muted; return muted; };

  const sfx = (type, p = 0) => {
    try {
      if (!ctx || muted || ctx.state !== 'running') return;
      const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      if (type === 'shoot') {
        const fr = [145, 560, 680, 295, 920, 175, 420, 110];
        o.type = (p === 1 || p === 4) ? 'sawtooth' : 'triangle';
        o.frequency.setValueAtTime(clampF(fr[p] || 220), now); o.frequency.exponentialRampToValueAtTime(48, now + 0.075);
        g.gain.setValueAtTime(0.065, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        o.start(now); o.stop(now + 0.085);
      } else if (type === 'sub1') {
        o.type = 'sawtooth'; o.frequency.setValueAtTime(340, now); o.frequency.exponentialRampToValueAtTime(110, now + 0.14);
        g.gain.setValueAtTime(0.09, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        o.start(now); o.stop(now + 0.16);
      } else if (type === 'sub2' || type === 'ult' || type === 'boom') {
        o.type = 'sawtooth'; o.frequency.setValueAtTime(type === 'ult' ? 115 : 195, now);
        o.frequency.exponentialRampToValueAtTime(40, now + (type === 'ult' ? 0.4 : 0.24));
        g.gain.setValueAtTime(0.13, now); g.gain.exponentialRampToValueAtTime(0.001, now + (type === 'ult' ? 0.42 : 0.25));
        o.start(now); o.stop(now + 0.43);
      } else if (type === 'break' || type === 'combo') {
        o.type = 'square'; o.frequency.setValueAtTime(type === 'combo' ? 660 : 880, now);
        o.frequency.exponentialRampToValueAtTime(type === 'combo' ? 1320 : 180, now + 0.22);
        g.gain.setValueAtTime(0.11, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        o.start(now); o.stop(now + 0.25);
      } else if (type === 'swap' || type === 'graze') {
        o.type = 'sine'; o.frequency.setValueAtTime(type === 'swap' ? 620 : 1150, now);
        o.frequency.exponentialRampToValueAtTime(type === 'swap' ? 1240 : 1760, now + 0.09);
        g.gain.setValueAtTime(0.08, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        o.start(now); o.stop(now + 0.11);
      } else if (type === 'siren') {
        o.type = 'sawtooth'; o.frequency.setValueAtTime(420, now); o.frequency.linearRampToValueAtTime(760, now + 0.35);
        o.frequency.linearRampToValueAtTime(420, now + 0.7);
        g.gain.setValueAtTime(0.10, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        o.start(now); o.stop(now + 0.74);
      } else if (type === 'dash') {
        o.type = 'sine'; o.frequency.setValueAtTime(450, now); o.frequency.exponentialRampToValueAtTime(110, now + 0.11);
        g.gain.setValueAtTime(0.075, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        o.start(now); o.stop(now + 0.13);
      } else if (type === 'coin' || type === 'rune') {
        o.type = 'sine'; o.frequency.setValueAtTime(type === 'rune' ? 540 : 880, now);
        o.frequency.setValueAtTime(type === 'rune' ? 1080 : 1320, now + 0.055);
        g.gain.setValueAtTime(0.068, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        o.start(now); o.stop(now + 0.15);
      }
    } catch (e) {}
  };

  return { init, setTrack, setTempoBoost, sfx, isMuted, setMuted, toggleMute };
})();
