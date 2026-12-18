/* ==================== HEAVY METAL ARCADE AUDIO ENGINE (v5.1) ====================
- Pure Web Audio API heavy metal soundscape + optional gapless external BGM loader.
- - Precision WebAudio Lookahead Scheduler (jitter-free infinite looping & zero hiccup tempo scaling)
- - WaveShaperNode high-gain distorted electric guitar + heavy bass + double-kick drums
- - 4 distinct Heavy Metal Battle BGMs (tracks 1, 3, 4, 5) + 1 Boss Frenzy BGM (track 2) + Hub Doom (track 0)
- - Style Rank S/SSS dynamic tempo & intensity acceleration (synth & external BGM)
- - Multi-layered SFX for all 12 primary weapons, #1, #2, Ultimate, Shield Break & High-Explosive Barrels
- - Optional external BGM (./assets/bgm/stage.mp3 & ./assets/bgm/boss.mp3 via ./assets/bgm/manifest.json)
-   with automatic seamless fallback & interruption recovery, zero 404 requests.
 */
export const AudioSys = (() => {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let bgmGain = null;
  let sfxGain = null;

  let step = 0;
  let timer = null;
  let track = 0;
  let tempoBoost = 1.0;
  let muted = false;

  // Precision WebAudio Lookahead Scheduler state
  const LOOKAHEAD_MS = 25;         // Scheduler poll interval (ms)
  const SCHEDULE_AHEAD_SEC = 0.16; // Hardware audio clock lookahead window (sec)
  let nextNoteTime = 0;

  // Reusable DSP curves & pre-generated noise buffers (zero per-hit GC churn)
  let curveMetal = null;
  let curveLead = null;
  let curveBass = null;
  let curveCrunch = null;
  let whiteNoiseBuf = null;
  let pinkNoiseBuf = null;

  // Optional external BGM system (manifest-driven to guarantee zero HTTP 404s)
  const EXT_MANIFEST_URL = './assets/bgm/manifest.json';
  const extState = {
    manifestLoaded: false,
    manifestLoading: false,
    urls: { stage: null, boss: null },
    buffers: { stage: null, boss: null },
    loading: { stage: false, boss: false },
    failed: { stage: false, boss: false },
    activeSlot: null,
    activeSource: null,
    activeGain: null
  };

  const clampF = (f) => Math.max(24, Math.min(14000, Number.isFinite(f) ? f : 220));
  const safeTime = (t) => (Number.isFinite(t) && t >= 0 ? t : 0);

  // Asymmetric tube/high-gain metal waveshaper curve (rich odd + even harmonics)
  const makeDistCurve = (drive = 85, asym = 0.14) => {
    const n = 512;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      const shifted = x + asym * (1 - x * x);
      const shaped = Math.tanh(shifted * (1 + drive / 14));
      const hard = Math.max(-0.92, Math.min(0.92, shaped * 1.12));
      c[i] = hard;
    }
    return c;
  };

  const buildNoiseBuffers = (audioCtx) => {
    const len = Math.max(1, Math.floor(audioCtx.sampleRate * 1.5));
    const wBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const wData = wBuf.getChannelData(0);
    for (let i = 0; i < len; i++) wData[i] = Math.random() * 2 - 1;

    const pBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const pData = pBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    whiteNoiseBuf = wBuf;
    pinkNoiseBuf = pBuf;
  };

  const resolveRelativeBgmUrl = (val) => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (!trimmed || trimmed.startsWith('/')) return null;
    if (trimmed.startsWith('./') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    return `./assets/bgm/${trimmed}`;
  };

  const getExternalSlotForTrack = (t) => {
    if (t === 2) return 'boss';
    if (t === 1 || t === 3 || t === 4 || t === 5) return 'stage';
    return null;
  };

  const stopExternalSource = (fadeSec = 0.01) => {
    try {
      if (extState.activeSource) {
        const src = extState.activeSource;
        const g = extState.activeGain;
        extState.activeSource = null;
        extState.activeGain = null;
        extState.activeSlot = null;
        if (ctx && g) {
          const now = ctx.currentTime;
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        }
        setTimeout(() => {
          try { src.stop(); src.disconnect(); } catch (e) {}
          try { if (g) g.disconnect(); } catch (e) {}
        }, Math.ceil(fadeSec * 1000) + 25);
      }
    } catch (e) {
      extState.activeSource = null;
      extState.activeGain = null;
      extState.activeSlot = null;
    }
  };

  const startExternalSlotIfReady = (slot) => {
    try {
      if (!ctx || !bgmGain || !slot) return false;
      const buf = extState.buffers[slot];
      if (!buf) return false;
      if (extState.activeSlot === slot && extState.activeSource) {
        if (extState.activeSource.playbackRate) {
          extState.activeSource.playbackRate.setTargetAtTime(tempoBoost, ctx.currentTime, 0.08);
        }
        return true;
      }
      stopExternalSource(0.06);
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = buf.duration;
      src.playbackRate.setValueAtTime(tempoBoost, ctx.currentTime);
      src.onended = () => {
        if (extState.activeSource === src) {
          extState.activeSource = null;
          extState.activeGain = null;
          extState.activeSlot = null;
        }
      };
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.9, now + 0.14);
      src.connect(g);
      g.connect(bgmGain);
      src.start(now);
      extState.activeSource = src;
      extState.activeGain = g;
      extState.activeSlot = slot;
      return true;
    } catch (e) {
      return false;
    }
  };

  const fetchAndDecodeExternalSlot = async (slot) => {
    if (!ctx || !slot) return;
    const url = extState.urls[slot];
    if (!url || extState.buffers[slot] || extState.loading[slot] || extState.failed[slot]) return;
    extState.loading[slot] = true;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        extState.failed[slot] = true;
        return;
      }
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      extState.buffers[slot] = decoded;
      if (getExternalSlotForTrack(track) === slot && ctx.state === 'running') {
        startExternalSlotIfReady(slot);
      }
    } catch (e) {
      extState.failed[slot] = true;
    } finally {
      extState.loading[slot] = false;
    }
  };

  const loadExternalManifest = async () => {
    if (extState.manifestLoaded || extState.manifestLoading) return;
    if (typeof fetch !== 'function') return;
    extState.manifestLoading = true;
    try {
      const res = await fetch(EXT_MANIFEST_URL);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          if (!extState.urls.stage) extState.urls.stage = resolveRelativeBgmUrl(data.stage);
          if (!extState.urls.boss) extState.urls.boss = resolveRelativeBgmUrl(data.boss);
        }
      }
      extState.manifestLoaded = true;
      if (ctx) {
        if (extState.urls.stage) fetchAndDecodeExternalSlot('stage');
        if (extState.urls.boss) fetchAndDecodeExternalSlot('boss');
      }
    } catch (e) {
      extState.manifestLoaded = true;
    } finally {
      extState.manifestLoading = false;
    }
  };

  const updateMasterGain = () => {
    try {
      if (!ctx || !masterGain) return;
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.88, now, 0.015);
    } catch (e) {}
  };

  let unlocked = false;
  let globalListenersBound = false;

  const playSilentUnlockBuffer = () => {
    try {
      if (!ctx) return;
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) {}
  };

  const onContextRunning = () => {
    unlocked = true;
    updateMasterGain();
    ensureScheduler();
    const slot = getExternalSlotForTrack(track);
    if (slot && extState.buffers[slot]) {
      startExternalSlotIfReady(slot);
    } else {
      schedulerTick();
    }
  };

  const ensureContext = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(12, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.15, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(muted ? 0 : 0.88, ctx.currentTime);

      bgmGain = ctx.createGain();
      bgmGain.gain.setValueAtTime(0.3, ctx.currentTime);

      sfxGain = ctx.createGain();
      sfxGain.gain.setValueAtTime(1.0, ctx.currentTime);

      bgmGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      curveMetal = makeDistCurve(95, 0.16);
      curveLead = makeDistCurve(130, 0.22);
      curveBass = makeDistCurve(42, 0.08);
      curveCrunch = makeDistCurve(110, 0.18);
      buildNoiseBuffers(ctx);

      ctx.onstatechange = () => {
        if (ctx && ctx.state === 'running') {
          onContextRunning();
        } else {
          nextNoteTime = 0;
        }
      };
    }
    return ctx;
  };

  const resumeContext = (fromUserGesture = false) => {
    try {
      if (!ctx) return;
      if (fromUserGesture && (!unlocked || ctx.state !== 'running')) {
        playSilentUnlockBuffer();
      }
      if (ctx.state !== 'running') {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (ctx && ctx.state === 'running') onContextRunning();
          }).catch(() => {});
        }
      } else {
        onContextRunning();
      }
    } catch (e) {}
  };

  const init = () => {
    try {
      if (!ensureContext()) return;
      resumeContext(true);
      updateMasterGain();
      loadExternalManifest();
      if (extState.urls.stage) fetchAndDecodeExternalSlot('stage');
      if (extState.urls.boss) fetchAndDecodeExternalSlot('boss');
      const slot = getExternalSlotForTrack(track);
      if (slot && extState.buffers[slot] && ctx.state === 'running') startExternalSlotIfReady(slot);
      ensureScheduler();
    } catch (e) {}
  };

  const unlock = () => {
    init();
    return ctx ? ctx.state : 'uninitialized';
  };

  const bindGlobalUnlock = () => {
    if (globalListenersBound || typeof window === 'undefined' || typeof document === 'undefined') return;
    globalListenersBound = true;

    const onceWake = () => { init(); };
    const persistentWake = () => {
      if (!ctx || ctx.state !== 'running') {
        init();
      } else if (!unlocked) {
        onContextRunning();
      }
    };
    const resumeOnForeground = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') {
        nextNoteTime = 0;
        return;
      }
      if (ctx) resumeContext(false);
    };

    // One-time guaranteed initial unlock on first gesture
    window.addEventListener('pointerdown', onceWake, { capture: true, once: true, passive: true });
    window.addEventListener('touchstart', onceWake, { capture: true, once: true, passive: true });
    window.addEventListener('click', onceWake, { capture: true, once: true, passive: true });
    window.addEventListener('keydown', onceWake, { capture: true, once: true, passive: true });

    // Persistent wake-up for iOS Safari / Android Chrome after background suspension or interruption
    window.addEventListener('pointerdown', persistentWake, { capture: true, passive: true });
    window.addEventListener('touchstart', persistentWake, { capture: true, passive: true });
    window.addEventListener('keydown', persistentWake, { capture: true, passive: true });

    // Foreground resume when returning from background tab / home screen
    document.addEventListener('visibilitychange', resumeOnForeground);
    window.addEventListener('pageshow', resumeOnForeground);
    window.addEventListener('focus', resumeOnForeground);
  };

  bindGlobalUnlock();

  /* ==================== HEAVY METAL SYNTH INSTRUMENTS ==================== */

  // Distorted Electric Guitar (dual-osc power chord -> tone filter -> WaveShaper -> cab filter)
  const playGuitar = (now, freq, dur, opts = {}) => {
    const {
      vol = 0.068,
      palmMute = false,
      powerChord = true,
      lead = false,
      bright = 1.0
    } = opts;
    const f = clampF(freq);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const preFilter = ctx.createBiquadFilter();
    const ws = ctx.createWaveShaper();
    const cabFilter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    o1.type = 'sawtooth';
    o2.type = lead ? 'sawtooth' : 'square';
    o1.frequency.setValueAtTime(f, now);
    if (lead) {
      o2.frequency.setValueAtTime(clampF(f * 1.0055), now);
    } else if (powerChord) {
      o2.frequency.setValueAtTime(clampF(f * 1.4983), now); // Perfect 5th power chord
    } else {
      o2.frequency.setValueAtTime(clampF(f * 1.004), now);
    }

    // Pre-distortion mid-bite shaping
    preFilter.type = 'peaking';
    preFilter.frequency.setValueAtTime(lead ? 1800 : 1150, now);
    preFilter.Q.setValueAtTime(1.4, now);
    preFilter.gain.setValueAtTime(lead ? 6 : 4, now);

    ws.curve = lead ? curveLead : curveMetal;
    ws.oversample = 'none'; // Cab low-pass below already rolls off aliasing; avoids heavy mobile CPU overhead

    // Guitar cabinet low-pass (tighter on palm mute, brighter on S/SSS tempoBoost)
    cabFilter.type = 'lowpass';
    const baseCut = palmMute ? 1650 : (lead ? 4200 : 3100);
    cabFilter.frequency.setValueAtTime(clampF(baseCut * bright), now);
    cabFilter.Q.setValueAtTime(palmMute ? 2.2 : 1.1, now);

    const endT = now + Math.max(0.04, dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, endT);

    o1.connect(preFilter);
    o2.connect(preFilter);
    preFilter.connect(ws);
    ws.connect(cabFilter);
    cabFilter.connect(g);
    g.connect(bgmGain);

    o1.start(now);
    o2.start(now);
    o1.stop(endT + 0.015);
    o2.stop(endT + 0.015);
  };

  // Heavy Low-End Metal Bass (sub triangle + gritty overdriven sawtooth)
  const playBass = (now, freq, dur, vol = 0.13) => {
    const f = clampF(freq * 0.5);
    const sub = ctx.createOscillator();
    const grit = ctx.createOscillator();
    const ws = ctx.createWaveShaper();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    sub.type = 'triangle';
    grit.type = 'sawtooth';
    sub.frequency.setValueAtTime(f, now);
    grit.frequency.setValueAtTime(clampF(freq), now);

    ws.curve = curveBass;
    ws.oversample = 'none';
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.exponentialRampToValueAtTime(185, now + Math.max(0.05, dur));
    lp.Q.setValueAtTime(1.6, now);

    const endT = now + Math.max(0.05, dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, endT);

    sub.connect(lp);
    grit.connect(ws);
    ws.connect(lp);
    lp.connect(g);
    g.connect(bgmGain);

    sub.start(now);
    grit.start(now);
    sub.stop(endT + 0.015);
    grit.stop(endT + 0.015);
  };

  // Metal Double-Kick Bass Drum (punchy sub drop + sharp beater click for 16th-note clarity)
  const playKick = (now, accent = 1.0) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155 * accent, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.068);
    g.gain.setValueAtTime(0.18 * accent, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    o.connect(g);
    g.connect(bgmGain);
    o.start(now);
    o.stop(now + 0.105);

    // Beater click transient so fast double-kick cuts through distorted guitars
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(2100, now);
    click.frequency.exponentialRampToValueAtTime(420, now + 0.014);
    cg.gain.setValueAtTime(0.065 * accent, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.016);
    click.connect(cg);
    cg.connect(bgmGain);
    click.start(now);
    click.stop(now + 0.02);
  };

  // Heavy Metal Snare (body crack + filtered noise snap)
  const playSnare = (now, accent = 1.0) => {
    if (whiteNoiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.Q.setValueAtTime(0.9, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.095 * accent, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(bgmGain);
      src.start(now, Math.random() * 0.5, 0.1);
    }
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, now);
    body.frequency.exponentialRampToValueAtTime(110, now + 0.045);
    bg.gain.setValueAtTime(0.09 * accent, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    body.connect(bg);
    bg.connect(bgmGain);
    body.start(now);
    body.stop(now + 0.065);
  };

  // Metallic Hi-Hat & Crash Cymbal
  const playHat = (now, open = false, vol = 0.032) => {
    if (!whiteNoiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6200 : 8200, now);
    const g = ctx.createGain();
    const dur = open ? 0.14 : 0.032;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(bgmGain);
    src.start(now, Math.random() * 0.6, dur + 0.01);
  };

  const playCrash = (now, vol = 0.06) => {
    if (!whiteNoiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);
    src.connect(hp);
    hp.connect(g);
    g.connect(bgmGain);
    src.start(now, Math.random() * 0.4, 0.38);
  };

  /* ==================== 6 HEAVY METAL TRACKS (32-STEP / 2-BAR PATTERNS) ====================
- Track 0: Hub / Menu — Doom Industrial Groove (Drop A, 104 BPM)
- Track 1: Battle Style 1 — Thrash Assault (E Phrygian Dominant, 162 BPM)
- Track 2: BOSS FRENZY — Cyber-Djent / Deathcore (Drop F#, 182 BPM, extreme pressure!)
- Track 3: Battle Style 2 — Industrial Cyber-Metal (Drop D, 136 BPM, Endless / Tech)
- Track 4: Battle Style 3 — Melodic Death / Power Metal (A Harmonic Minor, 156 BPM)
- Track 5: Battle Style 4 — Sludge / Groove Metal (Drop C, 126 BPM)
   */
  const TRACKS = {
    // 0: Hub Doom Groove (slow, heavy, ominous)
    0: {
      name: 'Doom Industrial Hub',
      stepMs: 144,
      riff: [
        55, 0, 55, 0,  65.4, 0, 58.3, 0,   55, 0, 55, 73.4,  65.4, 58.3, 55, 0,
        55, 0, 55, 55, 73.4, 0, 65.4, 0,   58.3, 0, 55, 0,   51.9, 55, 0, 0
      ],
      mute: [
        1,0,1,0, 0,0,1,0, 1,0,1,0, 0,1,1,0,
        1,0,1,1, 0,0,0,0, 1,0,1,0, 0,0,0,0
      ],
      lead: [
        0,0,0,0, 0,0,0,0, 0,0,0,0, 220,0,233.1,0,
        0,0,0,0, 0,0,0,0, 261.6,0,233.1,0, 220,0,0,0
      ],
      kick:  [1,0,0,0, 0,0,1,0, 1,0,1,0, 0,0,1,0,  1,0,0,1, 0,0,1,0, 1,0,0,0, 1,0,1,0],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0,  1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0],
      crash: [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    },

    // 1: Battle Style 1 — Thrash Assault (galloping palm-mute + relentless double-kick)
    1: {
      name: 'Thrash Assault',
      stepMs: 92,
      riff: [
        82.4, 82.4, 0, 82.4,  87.3, 82.4, 0, 82.4,   98.0, 82.4, 87.3, 82.4,  110.0, 98.0, 87.3, 82.4,
        82.4, 82.4, 82.4, 0,  98.0, 82.4, 110.0, 82.4, 123.5, 110.0, 98.0, 87.3, 82.4, 87.3, 73.4, 82.4
      ],
      mute: [
        1,1,0,1, 0,1,0,1, 0,1,1,1, 0,0,1,1,
        1,1,1,0, 0,1,0,1, 0,0,1,1, 1,1,0,0
      ],
      lead: [
        329.6,0,0,0, 349.2,0,329.6,0, 392.0,0,349.2,0, 440.0,0,392.0,0,
        329.6,0,349.2,0, 392.0,0,440.0,0, 493.9,440.0,392.0,349.2, 329.6,0,0,0
      ],
      kick:  [1,1,0,1, 1,0,1,1, 1,1,0,1, 1,1,1,0,  1,1,1,0, 1,1,0,1, 1,1,1,1, 1,1,1,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0,  1,0,1,0, 1,0,1,0, 1,0,1,0, 2,0,1,0],
      crash: [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    },

    // 2: BOSS FRENZY — Ultra-High-Pressure Cyber-Djent / Deathcore
    2: {
      name: 'Boss Frenzy Cyber-Djent',
      stepMs: 82,
      riff: [
        46.25, 46.25, 46.25, 0,  49.0, 46.25, 65.4, 46.25,   46.25, 46.25, 61.7, 46.25,  69.3, 65.4, 61.7, 49.0,
        46.25, 46.25, 0, 46.25,  55.0, 46.25, 69.3, 46.25,   73.4, 69.3, 65.4, 61.7,     55.0, 49.0, 46.25, 46.25
      ],
      mute: [
        1,1,1,0, 0,1,0,1, 1,1,0,1, 0,0,1,1,
        1,1,0,1, 0,1,0,1, 0,0,0,1, 1,1,1,1
      ],
      lead: [
        370.0,0,392.0,0, 466.2,0,392.0,0, 370.0,392.0,523.3,0, 554.4,523.3,466.2,392.0,
        370.0,0,466.2,0, 554.4,0,622.3,0, 587.3,554.4,523.3,466.2, 440.0,392.0,370.0,0
      ],
      kick:  [1,1,1,1, 1,1,1,1, 1,1,0,1, 1,1,1,1,  1,1,1,1, 1,0,1,1, 1,1,1,1, 1,1,1,1],
      snare: [0,0,1,0, 0,0,1,0, 0,0,1,0, 1,0,1,0,  0,0,1,0, 0,0,1,0, 0,0,1,0, 1,1,0,1],
      hat:   [1,1,1,1, 1,1,2,1, 1,1,1,1, 1,1,2,1,  1,1,1,1, 1,1,2,1, 1,1,1,1, 2,1,2,1],
      crash: [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0,  1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0]
    },

    // 3: Battle Style 2 — Industrial Cyber-Metal (Mick Gordon chainsaw syncopation)
    3: {
      name: 'Industrial Cyber-Metal',
      stepMs: 108,
      riff: [
        73.4, 0, 73.4, 73.4,  0, 77.8, 73.4, 0,   87.3, 0, 73.4, 73.4,  82.4, 77.8, 73.4, 0,
        73.4, 73.4, 0, 87.3,  0, 73.4, 98.0, 0,   110.0, 98.0, 87.3, 0, 77.8, 73.4, 65.4, 73.4
      ],
      mute: [
        0,0,1,1, 0,0,1,0, 0,0,1,1, 0,1,1,0,
        1,1,0,0, 0,1,0,0, 0,0,0,0, 1,1,0,1
      ],
      lead: [
        0,0,293.7,0, 0,311.1,0,0, 349.2,0,0,0, 329.6,311.1,293.7,0,
        293.7,0,0,349.2, 0,0,392.0,0, 440.0,392.0,349.2,0, 311.1,293.7,0,0
      ],
      kick:  [1,0,1,1, 0,0,1,0, 1,0,1,1, 0,1,1,0,  1,1,0,1, 0,1,1,0, 1,0,1,1, 1,1,1,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:   [1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,2,0,  1,0,1,0, 1,0,1,1, 1,0,1,0, 2,0,1,1],
      crash: [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    },

    // 4: Battle Style 3 — Melodic Death / Power Metal (A Harmonic Minor twin-guitar gallop)
    4: {
      name: 'Melodic Death Metal',
      stepMs: 96,
      riff: [
        55.0, 55.0, 55.0, 0,  65.4, 55.0, 73.4, 55.0,  65.4, 55.0, 58.3, 55.0,  51.9, 55.0, 65.4, 58.3,
        55.0, 55.0, 65.4, 0,  73.4, 73.4, 82.4, 0,     87.3, 82.4, 73.4, 65.4,  61.7, 58.3, 55.0, 0
      ],
      mute: [
        1,1,1,0, 0,1,0,1, 0,1,1,1, 0,1,0,1,
        1,1,0,0, 1,1,0,0, 0,0,1,1, 0,1,1,0
      ],
      lead: [
        440.0,0,493.9,0, 523.3,0,587.3,0, 523.3,493.9,440.0,0, 415.3,440.0,523.3,493.9,
        440.0,0,523.3,0, 587.3,0,659.3,0, 698.5,659.3,587.3,523.3, 493.9,415.3,440.0,0
      ],
      kick:  [1,1,1,0, 1,1,1,0, 1,1,1,0, 1,1,1,1,  1,1,1,0, 1,1,1,0, 1,1,1,1, 1,1,1,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,2,0,  1,0,1,0, 1,0,1,0, 1,0,1,0, 2,0,1,0],
      crash: [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    },

    // 5: Battle Style 4 — Sludge / Groove Metal (Drop C crushing syncopated riff + double-kick bursts)
    5: {
      name: 'Sludge Groove Metal',
      stepMs: 118,
      riff: [
        65.4, 0, 65.4, 77.8,  0, 65.4, 73.4, 65.4,   65.4, 0, 87.3, 0,   77.8, 73.4, 65.4, 61.7,
        65.4, 65.4, 0, 98.0,  0, 87.3, 77.8, 0,      73.4, 0, 65.4, 65.4, 61.7, 58.3, 65.4, 0
      ],
      mute: [
        0,0,1,0, 0,1,0,1, 0,0,0,0, 0,1,1,0,
        1,1,0,0, 0,0,0,0, 0,0,1,1, 0,0,0,0
      ],
      lead: [
        261.6,0,0,311.1, 0,0,293.7,0, 261.6,0,349.2,0, 311.1,293.7,261.6,0,
        0,0,0,392.0, 0,349.2,311.1,0, 293.7,0,261.6,0, 246.9,233.1,261.6,0
      ],
      kick:  [1,0,1,0, 0,1,1,0, 1,0,1,1, 0,1,1,0,  1,1,0,1, 0,1,1,0, 1,1,1,0, 1,1,1,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,1,0],
      hat:   [1,0,1,0, 1,0,2,0, 1,0,1,0, 1,0,2,0,  1,0,1,0, 1,0,2,0, 1,0,1,0, 2,0,2,0],
      crash: [1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  1,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0]
    }
  };

  /* ==================== WEBAUDIO LOOKAHEAD SCHEDULER ==================== */

  const getStepSec = (tr) => {
    const baseMs = (tr && tr.stepMs) ? tr.stepMs : 120;
    return Math.max(0.052, (baseMs / 1000) / tempoBoost);
  };

  const scheduleStepAt = (time) => {
    try {
      const tr = TRACKS[track] || TRACKS[0];
      const idx = ((step % 32) + 32) % 32;
      const stepSec = getStepSec(tr);
      const hype = tempoBoost >= 1.2 ? 1.28 : tempoBoost >= 1.1 ? 1.14 : 1.0;
      const t = safeTime(time);

      const riffFreq = tr.riff[idx];
      if (riffFreq > 0) {
        const isMute = !!tr.mute[idx];
        const gDur = isMute ? stepSec * 0.72 : stepSec * 1.45;
        playGuitar(t, riffFreq, gDur, {
          vol: (track === 2 ? 0.082 : 0.068) * (isMute ? 0.92 : 1.06),
          palmMute: isMute,
          powerChord: true,
          bright: hype
        });
        playBass(t, riffFreq, isMute ? stepSec * 0.9 : stepSec * 1.65, track === 2 ? 0.145 : 0.125);
      }

      // Screaming Lead Guitar / Synth (always active on Boss & Melodic Death, unlocked/boosted at S/SSS!)
      const leadFreq = tr.lead[idx];
      const playLeadNow = leadFreq > 0 && (
        track === 2 || track === 4 || (step % 64 >= 32) || tempoBoost >= 1.1
      );
      if (playLeadNow) {
        playGuitar(t, leadFreq, stepSec * 1.55, {
          vol: track === 2 ? 0.056 : 0.044,
          palmMute: false,
          powerChord: false,
          lead: true,
          bright: hype * 1.08
        });
      }

      // Double-Kick Bass Drum
      if (tr.kick[idx]) {
        playKick(t, idx % 4 === 0 ? 1.06 : 0.88);
      }

      // Snare
      if (tr.snare[idx]) {
        playSnare(t, track === 2 ? 1.1 : 1.0);
      }

      // Hi-Hat & Crash
      const h = tr.hat[idx];
      if (h) playHat(t, h === 2, (h === 2 ? 0.042 : 0.028) * hype);
      if (tr.crash[idx] && (step % 64 === 0 || track === 2)) {
        playCrash(t, track === 2 ? 0.068 : 0.052);
      }

      // Bound step at 64 (4-bar phrasing) for seamless infinite looping
      step = (step + 1) % 64;
    } catch (e) {}
  };

  const schedulerTick = () => {
    try {
      if (!ctx || muted || ctx.state !== 'running') {
        nextNoteTime = 0;
        return;
      }

      // If external BGM is loaded for this track, ensure it is actively playing (auto-recovers after mobile interruptions)
      const extSlot = getExternalSlotForTrack(track);
      if (extSlot && extState.buffers[extSlot]) {
        if (extState.activeSlot !== extSlot || !extState.activeSource) {
          startExternalSlotIfReady(extSlot);
        }
        if (extState.activeSlot === extSlot && extState.activeSource) {
          nextNoteTime = 0;
          return;
        }
      }

      const now = ctx.currentTime;
      const tr = TRACKS[track] || TRACKS[0];
      const stepSec = getStepSec(tr);

      // Cleanly anchor timeline on start, unmute, track switch, or foreground resume
      if (!Number.isFinite(nextNoteTime) || nextNoteTime <= 0 || nextNoteTime < now - 0.12 || nextNoteTime > now + 0.5) {
        nextNoteTime = now + 0.03;
      }

      // Schedule all steps within hardware lookahead window (capped at 4 steps to prevent wake bursts)
      let scheduled = 0;
      while (nextNoteTime < now + SCHEDULE_AHEAD_SEC && scheduled < 4) {
        scheduleStepAt(nextNoteTime);
        nextNoteTime += stepSec;
        scheduled++;
      }
    } catch (e) {}
  };

  const ensureScheduler = () => {
    if (!timer) {
      timer = setInterval(schedulerTick, LOOKAHEAD_MS);
    }
    schedulerTick();
  };

  const setTrack = (t) => {
    const nextTrack = TRACKS[t] ? t : 0;
    const changed = nextTrack !== track;
    track = nextTrack;

    const extSlot = getExternalSlotForTrack(track);
    if (extSlot && extState.buffers[extSlot] && ctx && ctx.state === 'running') {
      startExternalSlotIfReady(extSlot);
    } else if (changed || !extSlot) {
      if (extState.activeSlot !== extSlot) {
        stopExternalSource(0.08);
      }
      if (extSlot && extState.urls[extSlot] && ctx) {
        fetchAndDecodeExternalSlot(extSlot);
      }
    }

    // Only reset phrase & timeline when track actually changes (prevents redundant-call stutters)
    if (changed) {
      step = 0;
      nextNoteTime = (ctx && ctx.state === 'running') ? ctx.currentTime + 0.04 : 0;
    }
    ensureScheduler();
  };

  const setTempoBoost = (b) => {
    const clamped = Math.max(0.8, Math.min(1.5, Number.isFinite(b) ? b : 1.0));
    if (Math.abs(clamped - tempoBoost) > 0.02) {
      tempoBoost = clamped;
      // Lookahead scheduler seamlessly adopts the new tempo on the next step without resetting the timer
      try {
        if (ctx && extState.activeSource && extState.activeSource.playbackRate) {
          extState.activeSource.playbackRate.setTargetAtTime(tempoBoost, ctx.currentTime, 0.08);
        }
      } catch (e) {}
    }
  };

  const isMuted = () => muted;
  const setMuted = (v) => {
    muted = !!v;
    if (!muted) {
      init();
      nextNoteTime = 0;
      ensureScheduler();
    }
    updateMasterGain();
    return muted;
  };
  const toggleMute = () => {
    muted = !muted;
    if (!muted) {
      init();
      nextNoteTime = 0;
      ensureScheduler();
    }
    updateMasterGain();
    return muted;
  };
  const getState = () => (ctx ? ctx.state : 'uninitialized');

  // Optional runtime API to configure external stage.mp3 / boss.mp3 paths dynamically
  const setExternalBgm = (cfg = {}) => {
    try {
      if (cfg.stage !== undefined) {
        extState.urls.stage = resolveRelativeBgmUrl(cfg.stage);
        extState.buffers.stage = null;
        extState.failed.stage = false;
        if (extState.urls.stage && ctx) fetchAndDecodeExternalSlot('stage');
      }
      if (cfg.boss !== undefined) {
        extState.urls.boss = resolveRelativeBgmUrl(cfg.boss);
        extState.buffers.boss = null;
        extState.failed.boss = false;
        if (extState.urls.boss && ctx) fetchAndDecodeExternalSlot('boss');
      }
    } catch (e) {}
  };

  const getTrack = () => track;
  const getExternalStatus = () => ({
    manifestLoaded: extState.manifestLoaded,
    urls: { ...extState.urls },
    loaded: { stage: !!extState.buffers.stage, boss: !!extState.buffers.boss },
    activeSlot: extState.activeSlot
  });

  /* ==================== MULTI-LAYERED ARCADE SFX HELPERS ==================== */

  const tone = (now, type, f0, f1, dur, vol, opts = {}) => {
    const { delay = 0, dist = null, filterType = null, filterFreq = 2000, filterQ = 1, dest = sfxGain } = opts;
    const t0 = safeTime(now + delay);
    const t1 = t0 + Math.max(0.015, dur);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(clampF(f0), t0);
    if (f1 !== null && f1 !== undefined) {
      o.frequency.exponentialRampToValueAtTime(clampF(f1), t1);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0008, t1);

    let node = o;
    if (dist) {
      const ws = ctx.createWaveShaper();
      ws.curve = dist;
      ws.oversample = 'none';
      node.connect(ws);
      node = ws;
    }
    if (filterType) {
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(clampF(filterFreq), t0);
      flt.Q.setValueAtTime(filterQ, t0);
      node.connect(flt);
      node = flt;
    }
    node.connect(g);
    g.connect(dest);
    o.start(t0);
    o.stop(t1 + 0.015);
  };

  const noise = (now, dur, vol, opts = {}) => {
    const {
      delay = 0,
      pink = false,
      filterType = 'bandpass',
      f0 = 1600,
      f1 = null,
      q = 1.0,
      dist = null,
      dest = sfxGain
    } = opts;
    const buf = pink ? pinkNoiseBuf : whiteNoiseBuf;
    if (!buf) return;
    const t0 = safeTime(now + delay);
    const t1 = t0 + Math.max(0.015, dur);
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(clampF(f0), t0);
    if (f1 !== null && f1 !== undefined) {
      flt.frequency.exponentialRampToValueAtTime(clampF(f1), t1);
    }
    flt.Q.setValueAtTime(q, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.005, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, t1);

    let node = src;
    node.connect(flt);
    node = flt;
    if (dist) {
      const ws = ctx.createWaveShaper();
      ws.curve = dist;
      ws.oversample = 'none';
      node.connect(ws);
      node = ws;
    }
    node.connect(g);
    g.connect(dest);
    src.start(t0, Math.random() * 0.6, dur + 0.02);
  };

  /* ==================== 12 PRIMARY WEAPONS + SKILLS SFX ==================== */

  const playWeaponSfx = (now, wId) => {
    switch (wId) {
      case 0: // 雙管散彈槍 — 重低音轟鳴 + 破音衝擊 + 寬頻爆裂噪音
        tone(now, 'sine', 142, 32, 0.16, 0.24);
        tone(now, 'sawtooth', 195, 42, 0.12, 0.12, { dist: curveCrunch, filterType: 'lowpass', filterFreq: 1400 });
        noise(now, 0.14, 0.16, { pink: true, filterType: 'bandpass', f0: 980, f1: 260, q: 0.7 });
        tone(now, 'triangle', 1200, 420, 0.025, 0.06, { delay: 0.02 }); // shell rack snap
        break;

      case 1: // 脈衝突擊槍 — 緊湊雙頻高能電漿脈衝
        tone(now, 'sawtooth', 1050, 210, 0.075, 0.085, { filterType: 'bandpass', filterFreq: 1600, filterQ: 1.4 });
        tone(now, 'square', 680, 140, 0.065, 0.065);
        noise(now, 0.032, 0.06, { filterType: 'highpass', f0: 3600 });
        break;

      case 2: // 絕對零度光束 — 冰晶高頻震盪 + 寒氣噴射嘶鳴
        tone(now, 'sine', 2100, 1080, 0.11, 0.075);
        tone(now, 'triangle', 3150, 1650, 0.095, 0.055);
        noise(now, 0.10, 0.085, { filterType: 'highpass', f0: 4400, f1: 2200, q: 1.8 });
        break;

      case 3: // 腐蝕酸液砲 — 共振濾波黏稠噴發 + 酸液滋滋腐蝕聲
        tone(now, 'sawtooth', 360, 115, 0.13, 0.10, { filterType: 'bandpass', filterFreq: 720, filterQ: 5.5 });
        tone(now, 'triangle', 520, 260, 0.09, 0.07, { delay: 0.025 });
        noise(now, 0.15, 0.10, { filterType: 'bandpass', f0: 2600, f1: 1100, q: 2.2 });
        break;

      case 4: // 磁軌貫穿砲 — 蓄力尖嘯 + 超音速電磁爆裂貫穿
        tone(now, 'sawtooth', 540, 2950, 0.05, 0.095, { filterType: 'highpass', filterFreq: 480 });
        tone(now, 'sawtooth', 1680, 52, 0.20, 0.14, { delay: 0.042, dist: curveLead, filterType: 'lowpass', filterFreq: 3800 });
        tone(now, 'sine', 135, 34, 0.18, 0.20, { delay: 0.042 });
        noise(now, 0.15, 0.14, { delay: 0.042, filterType: 'bandpass', f0: 2800, f1: 520, q: 0.9 });
        break;

      case 5: // 爆裂火箭筒 — 炮管沉重發射悶響 + 火箭尾焰推進嘯叫
        tone(now, 'sine', 160, 44, 0.14, 0.20);
        tone(now, 'sawtooth', 240, 75, 0.12, 0.09, { dist: curveBass });
        noise(now, 0.24, 0.14, { pink: true, filterType: 'bandpass', f0: 620, f1: 1950, q: 1.4 });
        break;

      case 6: // 重型電漿加農 — 厚重離子砲轟擊 + 電弧共振
        tone(now, 'sawtooth', 460, 88, 0.15, 0.12, { dist: curveMetal, filterType: 'lowpass', filterFreq: 2100 });
        tone(now, 'square', 890, 190, 0.11, 0.07);
        tone(now, 'sine', 130, 42, 0.13, 0.16);
        noise(now, 0.08, 0.08, { filterType: 'bandpass', f0: 2200, f1: 700, q: 1.6 });
        break;

      case 7: // 末日奇點砲 (BFG) — 重力塌縮深淵重低音 + 不協和扭曲和弦 + 吸扯氣浪
        tone(now, 'sine', 96, 26, 0.36, 0.25);
        tone(now, 'sawtooth', 110, 48, 0.30, 0.11, { dist: curveLead, filterType: 'lowpass', filterFreq: 1600 });
        tone(now, 'sawtooth', 155.6, 68, 0.28, 0.09, { dist: curveLead, filterType: 'bandpass', filterFreq: 900, filterQ: 2.0 });
        tone(now, 'triangle', 680, 120, 0.22, 0.08, { delay: 0.03 });
        noise(now, 0.32, 0.13, { pink: true, filterType: 'bandpass', f0: 1800, f1: 180, q: 1.5 });
        break;

      case 8: // 轉輪加特林 — 高轉速金屬機砲擊發 + 清脆彈殼彈跳
        tone(now, 'sawtooth', 260, 72, 0.048, 0.10, { dist: curveCrunch, filterType: 'bandpass', filterFreq: 1450, filterQ: 1.3 });
        tone(now, 'square', 820, 220, 0.032, 0.055);
        noise(now, 0.04, 0.085, { filterType: 'bandpass', f0: 2400, f1: 720, q: 1.0 });
        break;

      case 9: // 幽能斬艦刀 — 銳利幽能劍氣破空呼嘯 + 晶體共鳴金屬音
        tone(now, 'sawtooth', 1480, 320, 0.14, 0.095, { dist: curveLead, filterType: 'bandpass', filterFreq: 2100, filterQ: 1.8 });
        tone(now, 'triangle', 2650, 960, 0.12, 0.07);
        noise(now, 0.13, 0.11, { filterType: 'highpass', f0: 3200, f1: 1100, q: 1.2 });
        break;

      case 10: // 天網蜂群飛彈 — 鎖定電子音 + 多枚微飛彈交錯點火呼嘯
        tone(now, 'sine', 1680, 2340, 0.04, 0.065);
        for (let i = 0; i < 3; i++) {
          const d = i * 0.032;
          tone(now, 'sawtooth', 420 + i * 95, 160, 0.10, 0.075, { delay: d, dist: curveBass });
          noise(now, 0.11, 0.08, { delay: d, filterType: 'bandpass', f0: 1500 + i * 260, f1: 2900, q: 1.6 });
        }
        break;

      case 11: // 次元重力砲 — 深層空間彎曲重低音 + 重力場脈衝塌縮
        tone(now, 'sine', 124, 30, 0.28, 0.22);
        tone(now, 'triangle', 540, 110, 0.22, 0.10, { dist: curveBass, filterType: 'lowpass', filterFreq: 1300 });
        tone(now, 'sine', 1120, 280, 0.18, 0.07, { delay: 0.04 });
        noise(now, 0.22, 0.11, { pink: true, filterType: 'bandpass', f0: 1400, f1: 220, q: 1.8 });
        break;

      default:
        tone(now, 'triangle', 260, 56, 0.085, 0.09);
        break;
    }
  };

  const sfxLast = {};
  const sfx = (type, p = 0) => {
    try {
      if (!ctx || muted || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - (sfxLast[type] || -1) < 0.04) return;   // 40ms per-type throttle (anti-clip)
      sfxLast[type] = now;
      if (type === 'hit') {
        tone(now, 'square', 320, 120, 0.05, 0.07, { dist: curveMetal });
        noise(now, 0.05, 0.07, { filterType: 'highpass', f0: 3000, f1: 1500, q: 1 });
        return;
      }
      if (type === 'slash') {
        noise(now, 0.12, 0.10, { filterType: 'bandpass', f0: 3200, f1: 900, q: 1.2 });
        tone(now, 'sawtooth', 900, 260, 0.08, 0.07, {});
        return;
      }

      if (type === 'shoot') {
        playWeaponSfx(now, p);
      } else if (type === 'sub1') {
        if (p === 'chainsaw') {
          tone(now, 'sawtooth', 165, 58, 0.22, 0.16, { dist: curveCrunch, filterType: 'bandpass', filterFreq: 920, filterQ: 1.4 });
          tone(now, 'square', 420, 140, 0.16, 0.09, { dist: curveMetal });
          noise(now, 0.20, 0.14, { filterType: 'bandpass', f0: 2100, f1: 680, q: 1.2 });
        } else if (p === 'arcChain') {
          tone(now, 'sawtooth', 1850, 420, 0.12, 0.11, { dist: curveLead });
          tone(now, 'square', 2400, 960, 0.09, 0.08, { delay: 0.03 });
          noise(now, 0.12, 0.11, { filterType: 'highpass', f0: 3600, f1: 1400, q: 1.5 });
        } else {
          // #1 微飛彈齊射 — 3 連發交錯火箭呼嘯 + 點火推力
          for (let i = 0; i < 3; i++) {
            const d = i * 0.038;
            tone(now, 'sawtooth', 360 + i * 75, 130, 0.13, 0.09, { delay: d, dist: curveBass });
            tone(now, 'sine', 165, 58, 0.085, 0.11, { delay: d });
            noise(now, 0.14, 0.10, { delay: d, filterType: 'bandpass', f0: 1300 + i * 240, f1: 2600, q: 1.6 });
          }
        }
      } else if (type === 'sub2') {
        if (p === 'singularityMine') {
          tone(now, 'sine', 140, 28, 0.34, 0.24);
          tone(now, 'sawtooth', 520, 82, 0.28, 0.12, { dist: curveLead, filterType: 'lowpass', filterFreq: 1400 });
          noise(now, 0.26, 0.13, { pink: true, filterType: 'bandpass', f0: 1600, f1: 240, q: 1.6 });
        } else if (p === 'orbitalBarrage') {
          for (let i = 0; i < 3; i++) {
            const d = i * 0.05;
            tone(now, 'sine', 150, 34, 0.18, 0.20, { delay: d });
            tone(now, 'sawtooth', 260, 58, 0.16, 0.12, { delay: d, dist: curveCrunch });
            noise(now, 0.20, 0.14, { delay: d, pink: true, filterType: 'lowpass', f0: 1800, f1: 220 });
          }
        } else {
          // #2 電漿砲 — 高壓電弧點火 + 失真轟鳴雷射主束 + 重低音震盪
          tone(now, 'sawtooth', 2400, 320, 0.14, 0.11, { dist: curveLead });
          tone(now, 'sawtooth', 260, 54, 0.30, 0.15, { dist: curveCrunch, filterType: 'lowpass', filterFreq: 2200 });
          tone(now, 'sine', 135, 32, 0.28, 0.22);
          noise(now, 0.24, 0.14, { filterType: 'bandpass', f0: 2400, f1: 420, q: 1.1 });
        }
      } else if (type === 'ult') {
        // 大絕招：軌道煉獄殲滅砲 — 軌道鎖定尖嘯 + 毀滅性 Sub-bass drop + 煉獄轟鳴
        tone(now, 'sawtooth', 1200, 3100, 0.09, 0.10, { filterType: 'highpass', filterFreq: 700 });
        tone(now, 'sine', 118, 24, 0.62, 0.30, { delay: 0.06 });
        tone(now, 'sawtooth', 165, 36, 0.52, 0.16, { delay: 0.06, dist: curveLead, filterType: 'lowpass', filterFreq: 1800 });
        tone(now, 'square', 220, 44, 0.44, 0.10, { delay: 0.08, dist: curveCrunch });
        noise(now, 0.55, 0.19, { delay: 0.06, pink: true, filterType: 'lowpass', f0: 2600, f1: 160, q: 0.8 });
      } else if (type === 'break') {
        // 破盾 — 玻璃/水晶爆裂碎響 + 震撼胸腔低頻重擊 Sub-bass drop + 護甲斷裂
        tone(now, 'sine', 102, 26, 0.48, 0.30);
        tone(now, 'triangle', 148, 36, 0.34, 0.14, { dist: curveBass });
        const shards = [2450, 3320, 4180, 5120, 2980, 4680, 5860];
        for (let i = 0; i < shards.length; i++) {
          const d = i * 0.016 + Math.random() * 0.01;
          const f = shards[i] * (0.94 + Math.random() * 0.12);
          tone(now, 'triangle', f, f * 0.52, 0.075 + Math.random() * 0.04, 0.075, { delay: d });
        }
        noise(now, 0.19, 0.17, { filterType: 'highpass', f0: 3600, f1: 1800, q: 1.2 });
        tone(now, 'sawtooth', 620, 95, 0.16, 0.12, { dist: curveCrunch });
      } else if (type === 'barrel' || type === 'boom') {
        // 高爆油桶 / 連鎖爆破 — 金屬油桶破裂脆響 + 巨量重低音衝擊 + 烈焰怒吼
        if (type === 'barrel') {
          tone(now, 'square', 920, 210, 0.055, 0.09, { filterType: 'bandpass', filterFreq: 1600, filterQ: 3.0 });
        }
        tone(now, 'sine', 128, 28, 0.36, 0.27);
        tone(now, 'sawtooth', 180, 38, 0.28, 0.14, { dist: curveCrunch, filterType: 'lowpass', filterFreq: 1300 });
        noise(now, 0.40, 0.20, { pink: true, filterType: 'lowpass', f0: 1500, f1: 140, q: 0.9 });
        noise(now, 0.18, 0.10, { delay: 0.03, filterType: 'bandpass', f0: 3200, f1: 900, q: 1.4 });
      } else if (type === 'combo') {
        // 元素連攜引爆 — 高張力和弦琶音 + 電流爆裂
        tone(now, 'square', 587.3, 880, 0.09, 0.09);
        tone(now, 'sawtooth', 880, 1318.5, 0.13, 0.10, { delay: 0.045, dist: curveBass });
        tone(now, 'sine', 140, 48, 0.16, 0.15);
        noise(now, 0.11, 0.09, { filterType: 'highpass', f0: 2800 });
      } else if (type === 'swap') {
        // 快拔切槍 — 機械槍機上膛聲 + 銳利高頻確認音
        noise(now, 0.028, 0.085, { filterType: 'bandpass', f0: 2600, q: 2.5 });
        tone(now, 'triangle', 680, 1360, 0.075, 0.085, { delay: 0.015 });
      } else if (type === 'graze') {
        // 極限擦彈 — 閃電般的晶體掠過提示音
        tone(now, 'sine', 1280, 2240, 0.085, 0.085);
        noise(now, 0.06, 0.06, { filterType: 'highpass', f0: 4800 });
      } else if (type === 'siren') {
        // 魔王降臨 / 戰場突變警報 — 工業重金屬戰爭號角警報
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const ws = ctx.createWaveShaper();
        const g = ctx.createGain();
        o1.type = 'sawtooth';
        o2.type = 'sawtooth';
        ws.curve = curveMetal;
        ws.oversample = 'none';
        o1.frequency.setValueAtTime(380, now);
        o1.frequency.linearRampToValueAtTime(740, now + 0.34);
        o1.frequency.linearRampToValueAtTime(360, now + 0.72);
        o2.frequency.setValueAtTime(384, now);
        o2.frequency.linearRampToValueAtTime(746, now + 0.34);
        o2.frequency.linearRampToValueAtTime(364, now + 0.72);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.11, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
        o1.connect(ws);
        o2.connect(ws);
        ws.connect(g);
        g.connect(sfxGain);
        o1.start(now);
        o2.start(now);
        o1.stop(now + 0.76);
        o2.stop(now + 0.76);
      } else if (type === 'dash') {
        // 推進衝刺 — 噴射氣流 + 低中頻推進脈衝
        tone(now, 'sine', 420, 95, 0.11, 0.10);
        noise(now, 0.12, 0.095, { filterType: 'bandpass', f0: 1900, f1: 420, q: 1.2 });
      } else if (type === 'coin') {
        tone(now, 'sine', 987.8, 1318.5, 0.06, 0.075);
        tone(now, 'triangle', 1318.5, 1975.5, 0.09, 0.065, { delay: 0.045 });
      } else if (type === 'rune') {
        tone(now, 'triangle', 523.3, 659.3, 0.10, 0.085);
        tone(now, 'sawtooth', 659.3, 1046.5, 0.16, 0.075, { delay: 0.055, filterType: 'lowpass', filterFreq: 3200 });
        tone(now, 'sine', 1046.5, 1568.0, 0.18, 0.065, { delay: 0.10 });
      }
    } catch (e) {}
  };

  return {
    init,
    unlock,
    getState,
    setTrack,
    setTempoBoost,
    sfx,
    isMuted,
    setMuted,
    toggleMute,
    getTrack,
    setExternalBgm,
    getExternalStatus
  };
})();
