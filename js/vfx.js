/* ==================== VFX, DYNAMIC LIGHTING, PHYSICS DEBRIS, AMBIENT PARTICLES & FLOOR CACHE ==================== */

import { drawSpriteKey } from './sprites.js';

export const safeArc = (ctx, x, y, r, s = 0, e = Math.PI * 2) => {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  ctx.arc(x, y, Math.max(0.5, r), s, e);
};

export const drawHexRing = (ctx, r, col, lw = 2.5) => {
  ctx.strokeStyle = col;
  ctx.lineWidth = lw;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();
};

const floorCache = {};

export const buildFloorCache = (ctx, st) => {
  const key = st.theme + '_' + st.pal[0];
  if (floorCache[key]) return floorCache[key];

  const oc = document.createElement('canvas');
  oc.width = 256;
  oc.height = 256;
  const c = oc.getContext('2d');
  c.fillStyle = st.pal[0];
  c.fillRect(0, 0, 256, 256);

  for (let x = 0; x < 256; x += 64) {
    for (let y = 0; y < 256; y += 64) {
      c.fillStyle = st.pal[1];
      c.fillRect(x + 2, y + 2, 60, 60);
      c.strokeStyle = 'rgba(255,255,255,0.05)';
      c.strokeRect(x + 3, y + 3, 58, 58);
      c.strokeStyle = 'rgba(0,0,0,0.45)';
      c.strokeRect(x + 1, y + 1, 62, 62);
    }
  }

  // Theme-specific distinct floor geometry (12 bespoke themes, low-luminance matte walkable surface)
  c.strokeStyle = st.pal[2];
  c.lineWidth = 2;
  c.globalAlpha = 0.22;
  if (st.theme === 'steelworks') {
    // 1. 鏽蝕鋼鐵廠: diamond tread plates & rusted rivets
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.16;
    for (let x = 16; x < 256; x += 64) {
      for (let y = 16; y < 256; y += 64) {
        c.fillRect(x, y, 10, 3);
        c.fillRect(x + 24, y + 28, 3, 10);
      }
    }
    c.globalAlpha = 0.18;
    c.beginPath();
    c.moveTo(0, 128); c.lineTo(256, 128);
    c.stroke();
  } else if (st.theme === 'lava') {
    // 2. 熔岩核心爐: cracked basalt plates with dim ember fissures
    c.beginPath();
    c.moveTo(0, 64); c.lineTo(90, 95); c.lineTo(180, 50); c.lineTo(256, 64);
    c.moveTo(64, 0); c.lineTo(110, 140); c.lineTo(64, 256);
    c.stroke();
  } else if (st.theme === 'toxic') {
    // 3. 劇毒生化庫: biohazard grate drains & acid puddles
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.14;
    c.beginPath();
    c.arc(64, 64, 18, 0, Math.PI * 2);
    c.arc(192, 192, 14, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.2;
    for (let i = 0; i < 256; i += 32) {
      c.strokeRect(i + 4, 120, 24, 16);
    }
  } else if (st.theme === 'arcgrid' || st.theme === 'reactor') {
    // 4. 高壓電弧網: conductive circuit traces & node pads
    c.beginPath();
    c.moveTo(0, 32); c.lineTo(96, 32); c.lineTo(128, 64); c.lineTo(256, 64);
    c.moveTo(128, 0); c.lineTo(128, 192); c.lineTo(192, 256);
    c.stroke();
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.25;
    c.fillRect(124, 60, 8, 8);
    c.fillRect(124, 188, 8, 8);
  } else if (st.theme === 'bone') {
    // 5. 焦骨祭壇: fossilized rib-cracks & skeletal ash markings
    c.lineWidth = 2.2;
    c.globalAlpha = 0.2;
    c.beginPath();
    c.moveTo(16, 48); c.lineTo(84, 72); c.lineTo(140, 44); c.lineTo(232, 80);
    c.moveTo(40, 196); c.lineTo(118, 168); c.lineTo(192, 212);
    c.stroke();
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.12;
    c.beginPath();
    c.ellipse(64, 128, 16, 6, 0.35, 0, Math.PI * 2);
    c.ellipse(192, 128, 14, 5, -0.4, 0, Math.PI * 2);
    c.fill();
  } else if (st.theme === 'armory') {
    // 6. 深淵兵工廠: heavy armor plating with diagonal hazard chevrons
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.16;
    for (let i = 0; i < 256; i += 48) {
      c.beginPath();
      c.moveTo(i, 0); c.lineTo(i + 14, 0); c.lineTo(i + 28, 14); c.lineTo(i + 14, 14);
      c.closePath(); c.fill();
    }
    c.strokeRect(32, 32, 192, 192);
  } else if (st.theme === 'cryo') {
    // 7. 極凍冷卻室: crystalline frost fracture lines & coolant pipes
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(256, 256);
    c.moveTo(256, 0); c.lineTo(0, 256);
    c.moveTo(128, 0); c.lineTo(128, 256);
    c.stroke();
  } else if (st.theme === 'shadow') {
    // 8. 暗影監獄: iron prison grates & runic chain links
    c.globalAlpha = 0.22;
    for (let x = 0; x < 256; x += 32) {
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 256); c.stroke();
    }
    c.strokeRect(48, 48, 160, 160);
  } else if (st.theme === 'orbital') {
    // 9. 軌道砲陣地: launch rail tracks & targeting ticks
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.2;
    for (let i = 0; i < 256; i += 32) c.fillRect(i, 124, 14, 6);
    c.beginPath();
    c.moveTo(0, 64); c.lineTo(256, 64);
    c.moveTo(0, 192); c.lineTo(256, 192);
    c.stroke();
  } else if (st.theme === 'flesh') {
    // 10. 血肉熔爐: organic sinew veins & crimson ritual circles
    c.beginPath();
    c.arc(128, 128, 72, 0, Math.PI * 2);
    c.moveTo(0, 128); c.lineTo(256, 128);
    c.moveTo(128, 0); c.lineTo(128, 256);
    c.stroke();
    c.fillStyle = '#fb7185';
    c.globalAlpha = 0.1;
    c.beginPath(); c.arc(128, 128, 20, 0, Math.PI * 2); c.fill();
  } else if (st.theme === 'void') {
    // 11. 虛空裂隙: dimensional diamond lattice & rift tears
    c.beginPath();
    c.moveTo(128, 0); c.lineTo(256, 128); c.lineTo(128, 256); c.lineTo(0, 128); c.closePath();
    c.moveTo(64, 64); c.lineTo(192, 64); c.lineTo(192, 192); c.lineTo(64, 192); c.closePath();
    c.stroke();
    c.fillStyle = '#a855f7';
    c.globalAlpha = 0.18;
    c.fillRect(122, 122, 12, 12);
  } else {
    // 12. 煉獄王座殿: imperial gold-crimson throne mosaic
    c.beginPath();
    c.arc(128, 128, 92, 0, Math.PI * 2);
    c.arc(128, 128, 42, 0, Math.PI * 2);
    c.moveTo(0, 128); c.lineTo(256, 128);
    c.moveTo(128, 0); c.lineTo(128, 256);
    c.stroke();
  }

  const pattern = ctx.createPattern(oc, 'repeat');
  floorCache[key] = pattern;
  return pattern;
};

/* ==================== OFFSCREEN RADIAL GLOW & VIGNETTE CACHES (60 FPS MOBILE) ==================== */
const glowSpriteCache = {};
const vignetteCache = {};

const THEME_AMBIENCE = {
  steelworks:{ edge: 'rgba(32,20,12,0.72)',  mid: 'rgba(110,60,18,0.12)', wash: 'rgba(217,119,6,0.035)',  glow: '#d97706' },
  lava:      { edge: 'rgba(54,10,4,0.72)',   mid: 'rgba(130,30,6,0.14)',  wash: 'rgba(255,77,26,0.045)',  glow: '#ff4d1a' },
  toxic:     { edge: 'rgba(8,28,8,0.74)',    mid: 'rgba(44,108,12,0.14)', wash: 'rgba(118,255,3,0.04)',   glow: '#76ff03' },
  arcgrid:   { edge: 'rgba(4,16,38,0.74)',   mid: 'rgba(0,78,125,0.14)',  wash: 'rgba(0,229,255,0.04)',   glow: '#00e5ff' },
  reactor:   { edge: 'rgba(4,16,38,0.74)',   mid: 'rgba(0,78,125,0.14)',  wash: 'rgba(0,229,255,0.04)',   glow: '#00e5ff' },
  bone:      { edge: 'rgba(24,18,14,0.76)',  mid: 'rgba(98,80,62,0.15)',  wash: 'rgba(231,215,193,0.04)', glow: '#e7d7c1' },
  armory:    { edge: 'rgba(18,18,28,0.74)',  mid: 'rgba(90,65,24,0.14)',  wash: 'rgba(245,158,11,0.04)',  glow: '#f59e0b' },
  cryo:      { edge: 'rgba(6,24,44,0.70)',   mid: 'rgba(42,130,175,0.14)',wash: 'rgba(124,232,255,0.045)',glow: '#7ce8ff' },
  shadow:    { edge: 'rgba(16,8,30,0.78)',   mid: 'rgba(78,34,130,0.16)', wash: 'rgba(168,85,247,0.045)', glow: '#a855f7' },
  orbital:   { edge: 'rgba(10,14,24,0.74)',  mid: 'rgba(58,28,14,0.12)',  wash: 'rgba(250,204,21,0.035)', glow: '#facc15' },
  flesh:     { edge: 'rgba(46,4,12,0.76)',   mid: 'rgba(130,12,28,0.15)', wash: 'rgba(244,63,94,0.05)',   glow: '#f43f5e' },
  void:      { edge: 'rgba(14,6,32,0.78)',   mid: 'rgba(88,28,135,0.16)', wash: 'rgba(192,132,252,0.045)',glow: '#c084fc' },
  throne:    { edge: 'rgba(34,4,14,0.78)',   mid: 'rgba(115,18,28,0.16)', wash: 'rgba(255,208,0,0.05)',   glow: '#ffd000' }
};

const hexToRgb = (col) => {
  if (typeof col !== 'string') return [255, 255, 255];
  if (col[0] === '#') {
    const h = col.length === 4
      ? col[1] + col[1] + col[2] + col[2] + col[3] + col[3]
      : col.slice(1, 7);
    const num = parseInt(h, 16);
    if (Number.isFinite(num)) return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }
  return [255, 220, 140];
};

const getGlowSprite = (col) => {
  const key = col || '#ffffff';
  if (glowSpriteCache[key]) return glowSpriteCache[key];

  const [r, g, b] = hexToRgb(key);
  const oc = document.createElement('canvas');
  oc.width = 64;
  oc.height = 64;
  const c = oc.getContext('2d');
  const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(255,255,255,0.85)`);
  grad.addColorStop(0.24, `rgba(${r},${g},${b},0.65)`);
  grad.addColorStop(0.62, `rgba(${r},${g},${b},0.22)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = grad;
  c.fillRect(0, 0, 64, 64);

  glowSpriteCache[key] = oc;
  return oc;
};

const getVignetteCanvas = (theme) => {
  const key = THEME_AMBIENCE[theme] ? theme : 'lava';
  if (vignetteCache[key]) return vignetteCache[key];

  const meta = THEME_AMBIENCE[key];
  const oc = document.createElement('canvas');
  oc.width = 256;
  oc.height = 256;
  const c = oc.getContext('2d');
  const grad = c.createRadialGradient(128, 128, 56, 128, 128, 178);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.58, meta.mid);
  grad.addColorStop(1, meta.edge);
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 256);

  vignetteCache[key] = oc;
  return oc;
};

export const drawGlowSprite = (ctx, x, y, r, col, alpha = 0.6, additive = false) => {
  if (!Number.isFinite(x) || !Number.isFinite(y) || r <= 1 || alpha <= 0.01) return;
  const spr = getGlowSprite(col);
  if (additive) {
    const prevComp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
    ctx.globalCompositeOperation = prevComp;
  } else {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(spr, x - r, y - r, r * 2, r * 2);
  }
};

export const Vfx = (() => {
  // Strict object pool caps (GAME_RULES.md Rule 4)
  const MAX_PARTICLES = 120;
  const MAX_TEXTS = 24;
  const MAX_DECALS = 36;
  const MAX_SHOCKWAVES = 16;
  const MAX_SHELLS = 32;
  const MAX_DEBRIS = 40;
  const MAX_FLASH_GLOWS = 24;
  const MAX_BEAMS = 24;
  const MAX_PORTALS = 20;
  const MAX_HIT_INDICATORS = 6;
  const MAX_CONE_ARCS = 12;
  const AMBIENT_COUNT = 30;

  let particles = [];
  // Pre-allocated floating text object pool (zero GC during combat)
  const textPool = Array.from({ length: MAX_TEXTS }, () => ({
    active: false, x: 0, y: 0, txt: '', col: '#fff', sz: 14, vy: -48,
    life: 0, maxLife: 0.78, style: 'normal', seq: 0
  }));
  let textSeq = 0;

  // Pre-allocated directional hit indicator pool (driven by rawDt)
  const hitIndicatorPool = Array.from({ length: MAX_HIT_INDICATORS }, () => ({
    active: false, ang: 0, life: 0, maxLife: 0.78, intensity: 1.0, seq: 0
  }));
  let hitIndSeq = 0;

  // Pre-allocated melee / cryo cone sweep pool
  const coneArcPool = Array.from({ length: MAX_CONE_ARCS }, () => ({
    active: false, x: 0, y: 0, ang: 0, r: 120, arc: 1.9, col: '#ff5722',
    coreCol: '#ffd000', dir: 1, life: 0, maxLife: 0.22, seq: 0
  }));
  let coneSeq = 0;

  let decals = [];
  let beams = [];
  let portals = [];
  let shockwaves = [];
  let shells = [];
  let debris = [];
  let flashGlows = [];
  let ambient = [];
  let ambientTheme = '';

  // RawDt-driven screen-space effects (never stall or freeze)
  let shake = 0;
  let chromaTimer = 0;
  let chromaMax = 0.12;
  let chromaIntensity = 1.0;
  let screenFlash = null; // { col, timer, maxDur, alpha }
  const cornerGlow = { active: false, col: '#ff4500', timer: 0, maxDur: 0.38, alpha: 0.52 };

  const reset = () => {
    particles = [];
    for (let i = 0; i < MAX_TEXTS; i++) textPool[i].active = false;
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) hitIndicatorPool[i].active = false;
    for (let i = 0; i < MAX_CONE_ARCS; i++) coneArcPool[i].active = false;
    textSeq = 0;
    hitIndSeq = 0;
    coneSeq = 0;
    decals = [];
    beams = [];
    portals = [];
    shockwaves = [];
    shells = [];
    debris = [];
    flashGlows = [];
    ambient = [];
    ambientTheme = '';
    shake = 0;
    chromaTimer = 0;
    chromaMax = 0.12;
    chromaIntensity = 1.0;
    screenFlash = null;
    cornerGlow.active = false;
    cornerGlow.timer = 0;
  };

  const addShake = (amount) => {
    shake = Math.max(shake, amount);
  };

  const setShake = (amount) => {
    shake = amount;
  };

  const decayShake = (rawDt) => {
    if (shake > 0) shake = Math.max(0, shake - rawDt * 42);
  };

  // Render-only screen shake (NEVER mutates cam or player world coords)
  const getShakeOffset = () => ({
    x: shake > 0.1 ? (Math.random() - 0.5) * shake : 0,
    y: shake > 0.1 ? (Math.random() - 0.5) * shake : 0
  });

  const triggerChromatic = (duration = 0.12, intensity = 1.0) => {
    chromaTimer = Math.max(chromaTimer, duration);
    chromaMax = Math.max(0.06, duration);
    chromaIntensity = Math.max(chromaIntensity, intensity);
  };

  const triggerScreenFlash = (col = '#ffffff', duration = 0.16, alpha = 0.45) => {
    const dur = Math.max(0.05, duration);
    if (!screenFlash || alpha >= screenFlash.alpha * (screenFlash.timer / Math.max(0.01, screenFlash.maxDur))) {
      screenFlash = { col, timer: dur, maxDur: dur, alpha };
    } else {
      screenFlash.timer = Math.max(screenFlash.timer, dur * 0.6);
    }
  };

  const triggerCornerGlow = (col = '#ff4500', duration = 0.38, alpha = 0.55) => {
    const dur = Math.max(0.08, duration);
    cornerGlow.active = true;
    cornerGlow.col = col;
    cornerGlow.timer = dur;
    cornerGlow.maxDur = dur;
    cornerGlow.alpha = Math.max(0.1, Math.min(0.95, alpha));
  };

  const addHitIndicator = (ang, intensity = 1.0) => {
    if (!Number.isFinite(ang)) return;
    let slot = null;
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) {
      if (!hitIndicatorPool[i].active) { slot = hitIndicatorPool[i]; break; }
      if (!slot || hitIndicatorPool[i].seq < slot.seq) slot = hitIndicatorPool[i];
    }
    slot.active = true;
    slot.ang = ang;
    slot.life = 0.78;
    slot.maxLife = 0.78;
    slot.intensity = Math.max(0.5, Math.min(1.5, intensity));
    slot.seq = ++hitIndSeq;
  };

  const addConeArc = (x, y, ang, r, arc = 1.92, col = '#ff5722', life = 0.20, opts = {}) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let slot = null;
    for (let i = 0; i < MAX_CONE_ARCS; i++) {
      if (!coneArcPool[i].active) { slot = coneArcPool[i]; break; }
      if (!slot || coneArcPool[i].seq < slot.seq) slot = coneArcPool[i];
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.ang = ang;
    slot.r = Math.max(24, r);
    slot.arc = Math.max(0.3, arc);
    slot.col = col;
    slot.coreCol = opts.coreCol || '#fff59d';
    slot.dir = opts.dir || 1;
    slot.life = Math.max(0.08, life);
    slot.maxLife = slot.life;
    slot.seq = ++coneSeq;
  };

  const addText = (x, y, txt, col = '#fff', sz = 14, style = 'normal') => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let slot = null;
    for (let i = 0; i < MAX_TEXTS; i++) {
      if (!textPool[i].active) { slot = textPool[i]; break; }
      if (!slot || textPool[i].seq < slot.seq) slot = textPool[i];
    }
    const dur = style === 'crit' ? 0.88 : style === 'heal' ? 0.84 : 0.76;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.txt = String(txt);
    slot.col = col;
    slot.sz = sz;
    slot.vy = style === 'crit' ? -58 : style === 'heal' ? -52 : -46;
    slot.life = dur;
    slot.maxLife = dur;
    slot.style = style;
    slot.seq = ++textSeq;
  };

  const addDamageText = (x, y, amount, style = 'normal') => {
    const v = Math.max(1, Math.round(amount));
    const jx = x + (Math.random() - 0.5) * 18;
    if (style === 'crit') {
      addText(jx, y - 28, `★ ${v}!`, '#ffd000', 19, 'crit');
    } else if (style === 'burn') {
      addText(jx, y - 22, `🔥 ${v}`, '#ff5722', 13, 'burn');
    } else if (style === 'shock') {
      addText(jx, y - 24, `⚡ ${v}`, '#38bdf8', 14, 'shock');
    } else if (style === 'freeze') {
      addText(jx, y - 24, `❄️ ${v}`, '#7ce8ff', 14, 'freeze');
    } else if (style === 'heal') {
      addText(jx, y - 28, `+${v} HP`, '#22ff66', 15, 'heal');
    } else {
      addText(jx, y - 20, `${v}`, '#ffffff', 12, 'normal');
    }
  };

  const addDecal = (x, y, col, r, kind = 'blood') => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const rad = Math.max(3, r);
    const blobs = [];
    const blobCnt = kind === 'scorch' ? 2 : 3;
    for (let i = 0; i < blobCnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = rad * (0.45 + Math.random() * 0.65);
      blobs.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist * 0.68,
        rx: rad * (0.24 + Math.random() * 0.28),
        ry: rad * (0.16 + Math.random() * 0.20)
      });
    }
    decals.push({ x, y, col, r: rad, kind, blobs });
    if (decals.length > MAX_DECALS) decals.shift();
  };

  const addBurst = (x, y, col, n = 8, spd = 200) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const cnt = Math.min(n, 28);
    for (let i = 0; i < cnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 35 + Math.random() * spd;
      const life = 0.18 + Math.random() * 0.24;
      pushParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, col, r: 2 + Math.random() * 3.0, life, maxLife: life });
    }
  };

  // Fixed-cap ring buffer: when full, overwrite oldest slot (no shift/splice churn)
  let pRing = 0;
  const pushParticle = (o) => {
    if (particles.length < MAX_PARTICLES) particles.push(o);
    else { particles[pRing] = o; pRing = (pRing + 1) % MAX_PARTICLES; }
  };

  const addSparks = (x, y, col = '#ffe08a', n = 5) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    for (let i = 0; i < Math.min(n, 8); i++) {
      const a = Math.random() * Math.PI * 2, s = 120 + Math.random() * 220, life = 0.12 + Math.random() * 0.12;
      pushParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, col: i % 2 ? '#ffffff' : col, r: 1.2 + Math.random() * 1.4, life, maxLife: life });
    }
  };

  const addDiamonds = (x, y, col = '#bfeaff', n = 14) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    for (let i = 0; i < Math.min(n, 20); i++) {
      const a = (Math.PI * 2 / n) * i + Math.random() * 0.3, s = 120 + Math.random() * 260, life = 0.3 + Math.random() * 0.25;
      pushParticle({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, col: i % 3 ? col : '#ffffff', r: 3.5 + Math.random() * 3, life, maxLife: life, dia: true });
    }
  };

  const addShell = (x, y, gunAng, col = '#facc15', count = 1) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const n = Math.min(3, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      if (shells.length >= MAX_SHELLS) shells.shift();
      // Eject roughly perpendicular to barrel right side
      const ejectAng = gunAng + Math.PI * 0.55 + (Math.random() - 0.5) * 0.55;
      const spd = 75 + Math.random() * 75;
      shells.push({
        x: x + Math.cos(gunAng) * 8,
        y: y + Math.sin(gunAng) * 8,
        vx: Math.cos(ejectAng) * spd,
        vy: Math.sin(ejectAng) * spd,
        z: 11 + Math.random() * 4,
        vz: 95 + Math.random() * 75,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 14),
        col,
        life: 0.72 + Math.random() * 0.28,
        maxLife: 1.0
      });
    }
  };

  const addDebris = (x, y, col = '#94a3b8', count = 6, scale = 1.0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const n = Math.min(16, Math.max(1, count));
    for (let i = 0; i < n; i++) {
      if (debris.length >= MAX_DEBRIS) debris.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = (80 + Math.random() * 190) * scale;
      const isArmor = i % 3 !== 0;
      const w = (3.5 + Math.random() * 4.5) * Math.min(1.5, scale);
      const h = (2.2 + Math.random() * 3.0) * Math.min(1.5, scale);
      const life = 0.65 + Math.random() * 0.45;
      debris.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        z: 10 + Math.random() * 12,
        vz: (125 + Math.random() * 135) * Math.min(1.4, scale),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 22,
        w, h,
        col: isArmor ? col : '#334155',
        edge: isArmor ? '#ffffff' : col,
        life,
        maxLife: life
      });
    }
  };

  const addShockwave = (x, y, maxR, col = '#ffffff', opts = {}) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (shockwaves.length >= MAX_SHOCKWAVES) shockwaves.shift();
    const life = opts.life || 0.34;
    shockwaves.push({
      x, y,
      startR: opts.startR || 12,
      maxR: Math.max(24, maxR),
      col,
      lineWidth: opts.lineWidth || 5,
      life,
      maxLife: life,
      useRawDt: !!opts.useRawDt,
      innerRing: opts.innerRing !== false
    });
  };

  const addExplosionGlow = (x, y, col = '#ff8a00', r = 135, life = 0.28, useRawDt = false) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (flashGlows.length >= MAX_FLASH_GLOWS) flashGlows.shift();
    flashGlows.push({
      x, y, col, r: Math.max(20, r),
      life, maxLife: life,
      useRawDt: !!useRawDt
    });
  };

  const addBeam = (x1, y1, x2, y2, col, w, life) => {
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
    if (beams.length >= MAX_BEAMS) beams.shift();
    beams.push({ x1, y1, x2, y2, col, w, life, maxLife: life });
  };

  const addPortal = (x, y, life) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (portals.length >= MAX_PORTALS) portals.shift();
    portals.push({ x, y, life });
  };

  /* ==================== 12-STAGE AMBIENT PARTICLES ==================== */
  const makeAmbientParticle = (theme, W, H, randPos = true) => {
    const x = Math.random() * W;
    const y = randPos ? Math.random() * H : (theme === 'cryo' ? -8 : H + 8);
    const par = 0.25 + Math.random() * 0.45;
    const phase = Math.random() * Math.PI * 2;
    if (theme === 'lava') {
      return { x, y, vx: (Math.random() - 0.5) * 18, vy: -(28 + Math.random() * 44), r: 1.6 + Math.random() * 2.4, par, phase, col: Math.random() < 0.35 ? '#ffe600' : '#ff5722', alpha: 0.45 + Math.random() * 0.45 };
    }
    if (theme === 'reactor') {
      return { x, y, vx: (Math.random() - 0.5) * 32, vy: -(12 + Math.random() * 24), r: 1.4 + Math.random() * 2.2, par, phase, col: Math.random() < 0.3 ? '#ffffff' : '#00e5ff', alpha: 0.4 + Math.random() * 0.45 };
    }
    if (theme === 'cryo') {
      return { x, y, vx: -18 - Math.random() * 22, vy: 28 + Math.random() * 38, r: 1.6 + Math.random() * 2.8, par, phase, col: Math.random() < 0.4 ? '#ffffff' : '#bae6fd', alpha: 0.45 + Math.random() * 0.4 };
    }
    if (theme === 'toxic') {
      return { x, y, vx: (Math.random() - 0.5) * 14, vy: -(10 + Math.random() * 20), r: 2.2 + Math.random() * 3.0, par, phase, col: Math.random() < 0.3 ? '#bef264' : '#76ff03', alpha: 0.35 + Math.random() * 0.4 };
    }
    if (theme === 'emp') {
      return { x, y, vx: (Math.random() - 0.5) * 48, vy: (Math.random() - 0.5) * 48, r: 1.5 + Math.random() * 2.2, par, phase, col: Math.random() < 0.35 ? '#facc15' : '#c084fc', alpha: 0.45 + Math.random() * 0.45 };
    }
    if (theme === 'flesh') {
      return { x, y, vx: (Math.random() - 0.5) * 12, vy: -(14 + Math.random() * 22), r: 2.0 + Math.random() * 3.0, par, phase, col: Math.random() < 0.35 ? '#ff5252' : '#ff1744', alpha: 0.36 + Math.random() * 0.38 };
    }
    if (theme === 'orbital') {
      return { x, y, vx: -(20 + Math.random() * 30), vy: 6 + Math.random() * 14, r: 1.3 + Math.random() * 2.2, par, phase, col: Math.random() < 0.38 ? '#ff2a3c' : '#facc15', alpha: 0.4 + Math.random() * 0.45 };
    }
    if (theme === 'bone') {
      // Drifting pale bone ash & ghostly necrotic embers
      return { x, y, vx: -16 - Math.random() * 24, vy: -(8 + Math.random() * 18), r: 1.8 + Math.random() * 2.6, par, phase, col: Math.random() < 0.32 ? '#34d399' : '#e7d7c1', alpha: 0.38 + Math.random() * 0.4 };
    }
    if (theme === 'quantum') {
      // Shimmering holographic quantum diamonds
      const horiz = Math.random() < 0.5;
      return { x, y, vx: horiz ? (Math.random() < 0.5 ? -36 : 36) : 0, vy: horiz ? 0 : (Math.random() < 0.5 ? -32 : 32), r: 1.8 + Math.random() * 2.4, par, phase, col: Math.random() < 0.38 ? '#a855f7' : '#22d3ee', alpha: 0.45 + Math.random() * 0.45 };
    }
    if (theme === 'bloodmoon') {
      // Rising crimson blood-mist petals & ruby sparks
      return { x, y, vx: (Math.random() - 0.5) * 20, vy: -(18 + Math.random() * 32), r: 2.0 + Math.random() * 2.8, par, phase, col: Math.random() < 0.35 ? '#fda4af' : '#f43f5e', alpha: 0.42 + Math.random() * 0.45 };
    }
    if (theme === 'omega') {
      // Dimensional golden star-motes & cyan cosmic streaks
      return { x, y, vx: (Math.random() - 0.5) * 34, vy: -(20 + Math.random() * 36), r: 1.6 + Math.random() * 2.6, par, phase, col: Math.random() < 0.45 ? '#f59e0b' : (Math.random() < 0.5 ? '#38bdf8' : '#e879f9'), alpha: 0.48 + Math.random() * 0.45 };
    }
    // throne / endless
    return { x, y, vx: (Math.random() - 0.5) * 24, vy: -(24 + Math.random() * 42), r: 1.8 + Math.random() * 2.6, par, phase, col: Math.random() < 0.4 ? '#ffd000' : (Math.random() < 0.5 ? '#ff2a55' : '#e040fb'), alpha: 0.45 + Math.random() * 0.45 };
  };

  const initAmbient = (theme, W, H) => {
    ambientTheme = theme || 'lava';
    ambient = [];
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      ambient.push(makeAmbientParticle(ambientTheme, Math.max(320, W), Math.max(240, H), true));
    }
  };

  const updateAmbient = (dt, theme, W, H, camDx = 0, camDy = 0) => {
    if (ambientTheme !== theme || ambient.length === 0) {
      initAmbient(theme, W, H);
    }
    const pad = 16;
    for (let i = 0; i < ambient.length; i++) {
      const p = ambient[i];
      p.phase += dt * (theme === 'emp' || theme === 'quantum' ? 6.0 : 2.6);
      const sway = theme === 'cryo' || theme === 'toxic' || theme === 'lava' || theme === 'throne' || theme === 'bone' || theme === 'bloodmoon' || theme === 'omega'
        ? Math.sin(p.phase) * (theme === 'cryo' ? 20 : 14)
        : (theme === 'emp' ? Math.cos(p.phase * 1.7) * 28 : 0);

      p.x += (p.vx + sway) * dt - camDx * p.par;
      p.y += p.vy * dt - camDy * p.par;

      if (p.x < -pad) p.x += W + pad * 2;
      else if (p.x > W + pad) p.x -= W + pad * 2;
      if (p.y < -pad) p.y += H + pad * 2;
      else if (p.y > H + pad) p.y -= H + pad * 2;
    }
  };

  /* ==================== UPDATE TIMERS ==================== */
  const updateScreenFx = (rawDt) => {
    decayShake(rawDt);
    if (chromaTimer > 0) {
      chromaTimer = Math.max(0, chromaTimer - rawDt);
      if (chromaTimer <= 0) chromaIntensity = 1.0;
    }
    if (screenFlash) {
      screenFlash.timer -= rawDt;
      if (screenFlash.timer <= 0) screenFlash = null;
    }
    if (cornerGlow.active) {
      cornerGlow.timer -= rawDt;
      if (cornerGlow.timer <= 0) {
        cornerGlow.active = false;
        cornerGlow.timer = 0;
      }
    }
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) {
      const hi = hitIndicatorPool[i];
      if (!hi.active) continue;
      hi.life -= rawDt;
      if (hi.life <= 0) hi.active = false;
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      if (shockwaves[i].useRawDt) {
        shockwaves[i].life -= rawDt;
        if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
      }
    }
    for (let i = flashGlows.length - 1; i >= 0; i--) {
      if (flashGlows[i].useRawDt) {
        flashGlows[i].life -= rawDt;
        if (flashGlows[i].life <= 0) flashGlows.splice(i, 1);
      }
    }
  };

  const updatePortals = (simDt) => {
    portals = portals.filter(p => (p.life -= simDt) > 0);
  };

  const updateBeams = (simDt) => {
    for (let i = beams.length - 1; i >= 0; i--) {
      if ((beams[i].life -= simDt) <= 0) beams.splice(i, 1);
    }
  };

  const updateParticlesAndTexts = (simDt) => {
    const drag = Math.max(0.5, 1 - simDt * 3.0);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      p.vx *= drag;
      p.vy *= drag;
      if ((p.life -= simDt) <= 0) { const last = particles.pop(); if (i < particles.length) particles[i] = last; if (pRing >= particles.length) pRing = 0; }
    }
    for (let i = 0; i < MAX_TEXTS; i++) {
      const t = textPool[i];
      if (!t.active) continue;
      t.y += t.vy * simDt;
      t.vy *= Math.max(0.82, 1 - simDt * 1.4);
      t.life -= simDt;
      if (t.life <= 0) t.active = false;
    }
    for (let i = 0; i < MAX_CONE_ARCS; i++) {
      const ca = coneArcPool[i];
      if (!ca.active) continue;
      ca.life -= simDt;
      if (ca.life <= 0) ca.active = false;
    }
    // Bouncing miniature shell casings
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i];
      s.x += s.vx * simDt;
      s.y += s.vy * simDt;
      s.vz -= 520 * simDt;
      s.z += s.vz * simDt;
      s.rot += s.vrot * simDt;
      if (s.z <= 0) {
        s.z = 0;
        if (Math.abs(s.vz) > 28) {
          s.vz = -s.vz * 0.44;
          s.vx *= 0.64;
          s.vy *= 0.64;
          s.vrot *= 0.55;
        } else {
          s.vz = 0;
          s.vx *= 0.82;
          s.vy *= 0.82;
          s.vrot *= 0.6;
        }
      }
      if ((s.life -= simDt) <= 0) shells.splice(i, 1);
    }
    // Bouncing armor/gore debris shards
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.x += d.vx * simDt;
      d.y += d.vy * simDt;
      d.vz -= 640 * simDt;
      d.z += d.vz * simDt;
      d.rot += d.vrot * simDt;
      if (d.z <= 0) {
        d.z = 0;
        if (Math.abs(d.vz) > 36) {
          d.vz = -d.vz * 0.48;
          d.vx *= 0.62;
          d.vy *= 0.62;
          d.vrot *= 0.55;
        } else {
          d.vz = 0;
          d.vx *= 0.80;
          d.vy *= 0.80;
          d.vrot = 0;
        }
      }
      if ((d.life -= simDt) <= 0) debris.splice(i, 1);
    }
    // SimDt shockwaves & flashGlows
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      if (!shockwaves[i].useRawDt) {
        shockwaves[i].life -= simDt;
        if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
      }
    }
    for (let i = flashGlows.length - 1; i >= 0; i--) {
      if (!flashGlows[i].useRawDt) {
        flashGlows[i].life -= simDt;
        if (flashGlows[i].life <= 0) flashGlows.splice(i, 1);
      }
    }
  };

  /* ==================== WORLD-SPACE RENDERERS ==================== */
  const renderDecals = (ctx) => {
    for (const d of decals) {
      ctx.fillStyle = d.col;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 4, Math.max(1, d.r), Math.max(1, d.r * 0.65), 0, 0, Math.PI * 2);
      ctx.fill();
      if (d.blobs) {
        for (const b of d.blobs) {
          ctx.beginPath();
          ctx.ellipse(d.x + b.ox, d.y + 4 + b.oy, Math.max(1, b.rx), Math.max(1, b.ry), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (d.kind === 'scorch') {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y + 4, Math.max(1, d.r * 0.55), Math.max(1, d.r * 0.35), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  const renderShellsAndDebris = (ctx) => {
    // Miniature brass/energy shells
    for (const s of shells) {
      const alpha = Math.max(0, Math.min(1, s.life * 2.5));
      ctx.globalAlpha = alpha * 0.35;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 2, 2.6, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y - s.z);
      ctx.rotate(s.rot);
      ctx.fillStyle = s.col;
      ctx.fillRect(-2.4, -1.0, 4.8, 2.0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.0, -0.8, 1.8, 0.8);
      ctx.restore();
    }
    // Bouncing armor shards
    for (const d of debris) {
      const alpha = Math.max(0, Math.min(1, (d.life / d.maxLife) * 2.2));
      ctx.globalAlpha = alpha * 0.38;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 3, Math.max(1.5, d.w * 0.55), Math.max(1, d.h * 0.4), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(d.x, d.y - d.z);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.col;
      ctx.beginPath();
      ctx.moveTo(-d.w * 0.6, -d.h * 0.45);
      ctx.lineTo(d.w * 0.65, -d.h * 0.15);
      ctx.lineTo(d.w * 0.25, d.h * 0.6);
      ctx.lineTo(-d.w * 0.5, d.h * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = d.edge;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };

  const renderPortals = (ctx) => {
    for (const pt of portals) {
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 3;
      ctx.beginPath();
      safeArc(ctx, pt.x, pt.y, 26 * pt.life);
      ctx.stroke();
    }
  };

  const renderBeams = (ctx) => {
    for (const bm of beams) {
      const frac = Math.max(0, bm.life / Math.max(0.05, bm.maxLife || 0.4));
      ctx.strokeStyle = bm.col;
      ctx.lineWidth = Math.max(1, bm.w * frac * 1.15);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1, bm.w * 0.38 * frac);
      ctx.stroke();
    }
  };

  const renderShockwaves = (ctx) => {
    let hasCone = false;
    for (let i = 0; i < MAX_CONE_ARCS; i++) {
      if (coneArcPool[i].active) { hasCone = true; break; }
    }
    if (!shockwaves.length && !hasCone) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of shockwaves) {
      const prog = 1 - Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
      // Ease-out expansion for snappy shockwave punch
      const ease = 1 - Math.pow(1 - prog, 2.6);
      const curR = sw.startR + (sw.maxR - sw.startR) * ease;
      const alpha = Math.max(0, (1 - prog) * 0.92);
      ctx.strokeStyle = sw.col;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(1, sw.lineWidth * (1 - prog * 0.72));
      ctx.beginPath();
      safeArc(ctx, sw.x, sw.y - 6, curR);
      ctx.stroke();

      if (sw.innerRing && curR > 22) {
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = alpha * 0.55;
        ctx.lineWidth = Math.max(1, sw.lineWidth * 0.35 * (1 - prog));
        ctx.beginPath();
        safeArc(ctx, sw.x, sw.y - 6, curR * 0.76);
        ctx.stroke();
      }
    }
    // Sweeping melee / cryo cone arcs (zero shadowBlur)
    for (let i = 0; i < MAX_CONE_ARCS; i++) {
      const ca = coneArcPool[i];
      if (!ca.active) continue;
      const prog = 1 - Math.max(0, ca.life / Math.max(0.01, ca.maxLife));
      const alpha = Math.max(0, (1 - prog) * 0.86);
      const half = ca.arc * 0.5;
      const startA = ca.ang - half;
      const endA = ca.ang + half;
      const curR = ca.r * (0.76 + 0.28 * prog);

      ctx.globalAlpha = alpha * 0.24;
      ctx.fillStyle = ca.col;
      ctx.beginPath();
      ctx.moveTo(ca.x, ca.y - 8);
      safeArc(ctx, ca.x, ca.y - 8, curR, startA, endA);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ca.col;
      ctx.lineWidth = Math.max(2, 12 * (1 - prog * 0.55));
      ctx.lineCap = 'round';
      ctx.beginPath();
      safeArc(ctx, ca.x, ca.y - 8, curR, startA, endA);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = ca.coreCol;
      ctx.lineWidth = Math.max(1.5, 4.5 * (1 - prog * 0.6));
      ctx.beginPath();
      safeArc(ctx, ca.x, ca.y - 8, curR * 0.92, startA + 0.08, endA - 0.08);
      ctx.stroke();
    }
    ctx.restore();
  };

  const renderParticlesAndTexts = (ctx) => {
    for (const p of particles) {
      ctx.fillStyle = p.col;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.6));
      ctx.beginPath();
      if (p.dia) { const y0 = p.y - 8; ctx.moveTo(p.x, y0 - p.r * 1.4); ctx.lineTo(p.x + p.r, y0); ctx.lineTo(p.x, y0 + p.r * 1.4); ctx.lineTo(p.x - p.r, y0); ctx.closePath(); }
      else safeArc(ctx, p.x, p.y - 8, p.r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (let i = 0; i < MAX_TEXTS; i++) {
      const t = textPool[i];
      if (!t.active) continue;
      const elapsed = t.maxLife - t.life;
      const fade = Math.max(0, Math.min(1, t.life / Math.min(0.28, t.maxLife)));
      let scale = 1.0;
      if (t.style === 'crit' && elapsed < 0.14) {
        scale = 1.38 - (elapsed / 0.14) * 0.38;
      } else if (t.style === 'heal' && elapsed < 0.12) {
        scale = 1.22 - (elapsed / 0.12) * 0.22;
      }
      const effSz = Math.round(t.sz * scale);
      ctx.globalAlpha = fade;
      ctx.font = `900 ${effSz}px system-ui`;
      ctx.strokeStyle = 'rgba(8,6,14,0.88)';
      ctx.lineWidth = t.style === 'crit' ? 3.5 : 2.6;
      ctx.strokeText(t.txt, t.x, t.y - 16);
      ctx.fillStyle = t.col;
      ctx.fillText(t.txt, t.x, t.y - 16);
    }
    ctx.globalAlpha = 1;
  };

  /* ==================== DYNAMIC ADDITIVE LIGHTING LAYER (lighter) ==================== */
  const renderDynamicLighting = (ctx, cam, W, H, data) => {
    const {
      stageObj, player, bullets, eBullets, zones, altar,
      activeEvent, mines, pickups, pillars, boss, bossKillSeq, runTime
    } = data;

    const minX = cam.x - 160, maxX = cam.x + W + 160;
    const minY = cam.y - 160, maxY = cam.y + H + 160;
    const inView = (x, y, pad = 0) => x >= minX - pad && x <= maxX + pad && y >= minY - pad && y <= maxY + pad;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Subtle themed pillar & lava/reactor accent glows
    if (pillars && stageObj) {
      const pCol = stageObj.pal[2];
      const pulse = 0.16 + Math.sin(runTime * 3.2) * 0.04;
      for (const p of pillars) {
        const cx = p.x + p.w * 0.5, cy = p.y + p.h - 24;
        if (inView(cx, cy, 80)) {
          drawGlowSprite(ctx, cx, cy, Math.max(p.w, p.h) * 0.72, pCol, pulse);
        }
      }
    }

    // 2. Lava / Toxic / Cryo Zones & Altar Circle & Portals & Active Events
    if (zones) {
      const zPulse = 0.42 + Math.sin(runTime * 6.5) * 0.08;
      for (const z of zones) {
        if (inView(z.x, z.y, z.r)) {
          const zCol = z.hostile ? '#ff4d1a' : z.elem === 'fire' ? '#ff6d00' : z.elem === 'ice' ? '#38bdf8' : '#76ff03';
          drawGlowSprite(ctx, z.x, z.y, z.r * 1.48, zCol, zPulse);
        }
      }
    }
    if (altar && inView(altar.x, altar.y, altar.r * 1.6)) {
      drawGlowSprite(ctx, altar.x, altar.y, altar.r * (1.55 + Math.sin(runTime * 7) * 0.12), '#ffd000', 0.48);
    }
    for (const pt of portals) {
      if (inView(pt.x, pt.y, 80)) {
        drawGlowSprite(ctx, pt.x, pt.y, 46 + pt.life * 28, '#ff2a55', Math.min(0.65, pt.life * 0.6));
      }
    }
    if (activeEvent && activeEvent.type !== 'golden' && inView(activeEvent.x, activeEvent.y, 120)) {
      const evCol = activeEvent.type === 'berserk' ? '#ff3d00' : activeEvent.type === 'rift' ? '#e040fb' : '#00e5ff';
      drawGlowSprite(ctx, activeEvent.x, activeEvent.y, (activeEvent.r || 42) * 1.9, evCol, 0.48 + Math.sin(runTime * 6) * 0.1);
    }
    if (mines) {
      for (const m of mines) {
        if (inView(m.x, m.y, 80)) {
          const prog = Math.max(0, Math.min(1, 1 - m.t / Math.max(0.1, m.maxT || 1)));
          const mCol = (m.kind === 'singularity' || m.kind === 'collapse') ? '#a855f7' : '#ff3d00';
          const mRad = (m.kind === 'singularity' || m.kind === 'collapse') ? (48 + prog * 46) : (34 + prog * 28);
          drawGlowSprite(ctx, m.x, m.y, mRad, mCol, 0.58);
        }
      }
    }
    if (data.supplyCrates) {
      const cPulse = 0.52 + Math.sin(runTime * 7.5) * 0.14;
      for (const sc of data.supplyCrates) {
        if (inView(sc.x, sc.y, 70)) {
          drawGlowSprite(ctx, sc.x, sc.y - 8, 56 + Math.sin(runTime * 6) * 6, sc.reward === 'ultOrb' ? '#e040fb' : '#ffd000', cPulse);
        }
      }
    }
    if (pickups) {
      for (const pk of pickups) {
        if (inView(pk.x, pk.y, 32)) {
          const pkCol = pk.type === 'coin' ? '#ffd600' : pk.type === 'ultOrb' ? '#e040fb' : pk.type === 'frenzy' ? '#ff6d00' : '#4ade80';
          const pkR = (pk.type === 'ultOrb' || pk.type === 'frenzy') ? 34 : 18;
          const pkA = (pk.type === 'ultOrb' || pk.type === 'frenzy') ? 0.58 : 0.34;
          drawGlowSprite(ctx, pk.x, pk.y, pkR, pkCol, pkA);
        }
      }
    }

    // 3. Player Muzzle Flash, Power Aura, Hologram Decoy & Berserker Slash Waves
    if (player) {
      if (player.muzzle > 0) {
        const mx = player.x + Math.cos(player.ang) * 30;
        const my = player.y - 10 + Math.sin(player.ang) * 30;
        const mCol = player.ovTime > 0 ? '#ffe600' : '#ffb74d';
        drawGlowSprite(ctx, mx, my, 58 + Math.sin(runTime * 60) * 6, mCol, 0.82);
        drawGlowSprite(ctx, mx, my, 24, '#ffffff', 0.72);
      }
      if (player.ovTime > 0 || player.berserk > 0 || player.inAltar) {
        const aCol = player.ovTime > 0 || player.inAltar ? '#ffe600' : '#ff3d00';
        drawGlowSprite(ctx, player.x, player.y - 10, 56 + Math.sin(runTime * 14) * 6, aCol, 0.36);
      }
      if (player.maxShield > 0 && player.shield > 0) {
        drawGlowSprite(ctx, player.x, player.y - 10, 44, '#10b981', 0.24);
      }
    }
    if (data.hologram && inView(data.hologram.x, data.hologram.y, 70)) {
      drawGlowSprite(ctx, data.hologram.x, data.hologram.y - 10, 58 + Math.sin(runTime * 14) * 6, '#00e5ff', 0.52);
    }
    if (data.slashWaves) {
      for (const sw of data.slashWaves) {
        if (inView(sw.x, sw.y, sw.r + 30)) {
          drawGlowSprite(ctx, sw.x, sw.y - 10, sw.r * 1.35, '#ff1744', 0.58);
        }
      }
    }

    // 4. Bullets & Enemy Bullets Dynamic Glow
    if (bullets) {
      for (const b of bullets) {
        if (!inView(b.x, b.y, 40)) continue;
        const gr = b.bfg ? (b.ov ? 68 : 54) : (b.blast ? 30 : (b.pierce ? 26 : 19));
        drawGlowSprite(ctx, b.x, b.y - 10, gr, b.col, b.ov ? 0.62 : 0.48);
      }
    }
    if (eBullets) {
      for (const b of eBullets) {
        if (!inView(b.x, b.y, 28)) continue;
        drawGlowSprite(ctx, b.x, b.y - 10, Math.max(18, b.r * 3.1), b.col, 0.46);
      }
    }

    // 5. Boss Aura, Skills (Bombs, Charge, Sweeping Laser) & Finisher Flare
    if (boss) {
      const bossCol = boss.dying ? '#ffffff' : (boss.isStunned ? '#ffe600' : boss.col);
      const bossGlowR = boss.dying ? 155 : (boss.phase <= 2 ? 125 : 95);
      const bossGlowA = boss.dying ? 0.75 : (boss.phase === 1 ? 0.52 : 0.34);
      if (inView(boss.x, boss.y, bossGlowR)) {
        drawGlowSprite(ctx, boss.x, boss.y - 10, bossGlowR + Math.sin(runTime * 8) * 10, bossCol, bossGlowA);
      }
      if (boss.bombs) {
        for (const bm of boss.bombs) {
          if (inView(bm.x, bm.y, bm.r * 1.4)) {
            const urgency = Math.max(0.25, 1 - bm.t);
            drawGlowSprite(ctx, bm.x, bm.y, bm.r * (0.9 + urgency * 0.55), '#ff2a00', 0.28 + urgency * 0.45);
          }
        }
      }
      if (boss.charge) {
        const cCol = boss.charge.stage === 'dash' ? '#ff5722' : '#ff1744';
        drawGlowSprite(ctx, boss.x, boss.y - 10, boss.charge.stage === 'dash' ? 120 : 88, cCol, 0.65);
      }
      if (boss.laser) {
        const isFire = boss.laser.stage === 'fire';
        const lx = boss.x + Math.cos(boss.laser.ang) * 750;
        const ly = boss.y + Math.sin(boss.laser.ang) * 750;
        ctx.strokeStyle = isFire ? '#ff2a55' : '#ffd000';
        ctx.globalAlpha = isFire ? 0.52 : 0.28;
        ctx.lineWidth = isFire ? 44 : 12;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(boss.x, boss.y - 10);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        drawGlowSprite(ctx, boss.x, boss.y - 10, isFire ? 110 : 62, isFire ? '#ff1744' : '#ffe600', isFire ? 0.8 : 0.5);
      }
      if (boss.bloodMoon && inView(boss.bloodMoon.x, boss.bloodMoon.y, boss.bloodMoon.r * 1.4)) {
        drawGlowSprite(ctx, boss.bloodMoon.x, boss.bloodMoon.y, boss.bloodMoon.r * 1.25, '#f43f5e', 0.42 + Math.sin(runTime * 6) * 0.08);
      }
      if (boss.crossBeams && boss.crossBeams.stage === 'fire') {
        drawGlowSprite(ctx, boss.x, boss.y - 10, 140, '#f59e0b', 0.72);
      }
      if (boss.constructs && boss.constructs.length) {
        for (const c of boss.constructs) {
          if (!inView(c.x, c.y, 70)) continue;
          const cCol = c.kind === 'mirage' ? '#22d3ee' : c.kind === 'boneSpike' ? '#e7d7c1' : c.kind === 'pylon' ? '#facc15' : '#00e5ff';
          drawGlowSprite(ctx, c.x, c.y - 10, c.r * 2.1, cCol, c.kind === 'mirage' ? 0.52 : 0.28);
        }
      }
    }

    // 6. Beams Additive Outer Halo (Player #2 Plasma Cannon & Ult Orbital Strikes)
    for (const bm of beams) {
      const frac = Math.max(0, bm.life / Math.max(0.05, bm.maxLife || 0.4));
      ctx.strokeStyle = bm.col;
      ctx.globalAlpha = 0.42 * frac;
      ctx.lineWidth = Math.max(4, bm.w * 2.1 * frac);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      drawGlowSprite(ctx, bm.x2, bm.y2, bm.w * 3.2, bm.col, 0.55 * frac);
    }

    // 7. Explosion / Impact Flash Glows
    for (const fg of flashGlows) {
      if (!inView(fg.x, fg.y, fg.r)) continue;
      const frac = Math.max(0, fg.life / Math.max(0.01, fg.maxLife));
      drawGlowSprite(ctx, fg.x, fg.y - 8, fg.r * (0.75 + (1 - frac) * 0.45), fg.col, frac * 0.85);
    }

    // 8. Boss Finisher Extra Blazing Core
    if (bossKillSeq && bossKillSeq.boss && inView(bossKillSeq.boss.x, bossKillSeq.boss.y, 240)) {
      const prog = 1 - Math.max(0, bossKillSeq.timer / Math.max(0.1, bossKillSeq.duration));
      drawGlowSprite(ctx, bossKillSeq.boss.x, bossKillSeq.boss.y - 10, 110 + prog * 180, '#ffffff', 0.45 + prog * 0.45);
    }

    ctx.restore();
  };

  /* ==================== SCREEN-SPACE ENVIRONMENT VIGNETTE & AMBIENT PARTICLES ==================== */
  const renderEnvironmentLayer = (ctx, W, H, theme, runTime) => {
    const key = THEME_AMBIENCE[theme] ? theme : 'lava';
    const meta = THEME_AMBIENCE[key];

    // 1. Cached soft theme vignette (single fast quad draw)
    const vig = getVignetteCanvas(key);
    ctx.drawImage(vig, 0, 0, W, H);

    // 2. Subtle breathing ambient edge atmosphere
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = meta.wash;
    ctx.globalAlpha = 0.55 + Math.sin(runTime * 1.9) * 0.25;
    ctx.fillRect(0, 0, W, H);

    // Orbital Ruins Stage: rhythmic red emergency alert warning beacons
    if (key === 'orbital') {
      const blink = Math.max(0, Math.sin(runTime * 4.2));
      if (blink > 0.08) {
        const a = blink * blink * 0.34;
        drawGlowSprite(ctx, W * 0.08, H * 0.14, Math.min(W, H) * 0.34, '#ff1744', a);
        drawGlowSprite(ctx, W * 0.92, H * 0.14, Math.min(W, H) * 0.34, '#ff1744', a);
      }
    } else if (key === 'bloodmoon') {
      // Blood Moon Spire: ominous crimson moon halo at top-center horizon
      const pulse = 0.22 + Math.sin(runTime * 2.4) * 0.07;
      drawGlowSprite(ctx, W * 0.5, H * 0.06, Math.min(W, H) * 0.45, '#f43f5e', pulse);
    } else if (key === 'omega') {
      // Dimensional Terminus: dual cosmic horizon beacons (gold & cyan)
      const pulse = 0.18 + Math.sin(runTime * 3.0) * 0.06;
      drawGlowSprite(ctx, W * 0.16, H * 0.12, Math.min(W, H) * 0.36, '#38bdf8', pulse);
      drawGlowSprite(ctx, W * 0.84, H * 0.12, Math.min(W, H) * 0.36, '#f59e0b', pulse);
    }

    // 3. Stage-specific Ambient Particles
    const additiveAmbient = key !== 'cryo' && key !== 'bone';
    if (!additiveAmbient) ctx.globalCompositeOperation = 'source-over';

    for (let i = 0; i < ambient.length; i++) {
      const p = ambient[i];
      const flicker = 0.65 + 0.35 * Math.sin(p.phase * 2.1);
      ctx.globalAlpha = p.alpha * flicker;

      if (key === 'cryo' || key === 'bone') {
        // Shimmering snow crystals / drifting skeletal ash motes
        ctx.fillStyle = p.col;
        ctx.beginPath();
        safeArc(ctx, p.x, p.y, p.r);
        ctx.fill();
      } else if (key === 'reactor' || key === 'emp') {
        // Electric sparks & micro-streaks
        ctx.strokeStyle = p.col;
        ctx.lineWidth = Math.max(1, p.r * 0.75);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.09, p.y - p.vy * 0.09);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        safeArc(ctx, p.x, p.y, p.r * 0.6);
        ctx.fill();
      } else if (key === 'quantum') {
        // Holographic diamond shards
        drawGlowSprite(ctx, p.x, p.y, p.r * 3.4, p.col, p.alpha * flicker * 0.48);
        ctx.fillStyle = p.col;
        ctx.globalAlpha = p.alpha * flicker;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.r * 1.4);
        ctx.lineTo(p.x + p.r * 1.1, p.y);
        ctx.lineTo(p.x, p.y + p.r * 1.4);
        ctx.lineTo(p.x - p.r * 1.1, p.y);
        ctx.closePath();
        ctx.fill();
      } else if (key === 'toxic') {
        // Glowing toxic spores with hollow bubble halo
        drawGlowSprite(ctx, p.x, p.y, p.r * 3.8, p.col, p.alpha * flicker * 0.45);
        ctx.fillStyle = p.col;
        ctx.globalAlpha = p.alpha * flicker;
        ctx.beginPath();
        safeArc(ctx, p.x, p.y, p.r * 0.85);
        ctx.fill();
      } else if (key === 'orbital' || key === 'omega') {
        // Drifting debris sparks / golden dimensional star-motes
        drawGlowSprite(ctx, p.x, p.y, p.r * 4.2, p.col, p.alpha * flicker * 0.5);
        ctx.fillStyle = p.col;
        ctx.globalAlpha = p.alpha * flicker;
        ctx.fillRect(p.x - p.r * 0.6, p.y - p.r * 0.6, p.r * 1.4, p.r * 1.4);
      } else {
        // lava embers, flesh/bloodmoon sparks, throne cinders
        drawGlowSprite(ctx, p.x, p.y, p.r * 3.6, p.col, p.alpha * flicker * 0.55);
        ctx.fillStyle = p.col;
        ctx.globalAlpha = p.alpha * flicker;
        ctx.beginPath();
        safeArc(ctx, p.x, p.y, p.r * 0.85);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  /* ==================== SCREEN-SPACE CHROMATIC FLASH, LAVA CORNER GLOW & WHITE FLASH ==================== */
  const renderScreenFx = (ctx, W, H) => {
    // 1. 0.12s Lightweight Chromatic Aberration Flash (Zero getImageData, Mobile 60 FPS)
    if (chromaTimer > 0) {
      const frac = Math.max(0, Math.min(1, chromaTimer / Math.max(0.01, chromaMax)));
      const strength = frac * Math.min(1.6, chromaIntensity);
      const band = Math.max(6, Math.round(14 * strength));

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Left Cyan / Right Crimson chromatic edge split
      ctx.fillStyle = `rgba(0,240,255,${(0.18 * strength).toFixed(3)})`;
      ctx.fillRect(0, 0, band, H);
      ctx.fillStyle = `rgba(255,20,85,${(0.18 * strength).toFixed(3)})`;
      ctx.fillRect(W - band, 0, band, H);

      // Top / Bottom subtle RGB fringe
      ctx.fillStyle = `rgba(0,229,255,${(0.09 * strength).toFixed(3)})`;
      ctx.fillRect(0, 0, W, Math.max(3, band * 0.5));
      ctx.fillStyle = `rgba(255,40,80,${(0.09 * strength).toFixed(3)})`;
      ctx.fillRect(0, H - Math.max(3, band * 0.5), W, Math.max(3, band * 0.5));

      // Subtle chromatic horizontal glitch streaks
      const y1 = ((chromaTimer * 970) % Math.max(100, H - 40)) + 20;
      const y2 = ((chromaTimer * 1540 + H * 0.45) % Math.max(100, H - 40)) + 20;
      ctx.fillStyle = `rgba(0,240,255,${(0.11 * strength).toFixed(3)})`;
      ctx.fillRect(0, y1, W, 3);
      ctx.fillStyle = `rgba(255,30,80,${(0.11 * strength).toFixed(3)})`;
      ctx.fillRect(0, y2, W, 3);

      ctx.restore();
    }

    // 2. 4-Corner Lava Lifesteal / Heal Micro-Glow (Zero shadowBlur, cached radial glow sprite)
    if (cornerGlow.active && cornerGlow.timer > 0) {
      const frac = Math.max(0, cornerGlow.timer / Math.max(0.01, cornerGlow.maxDur));
      const a = cornerGlow.alpha * frac;
      const rad = Math.max(130, Math.min(W, H) * 0.34);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawGlowSprite(ctx, 0, 0, rad, cornerGlow.col, a);
      drawGlowSprite(ctx, W, 0, rad, cornerGlow.col, a);
      drawGlowSprite(ctx, 0, H, rad, cornerGlow.col, a);
      drawGlowSprite(ctx, W, H, rad, cornerGlow.col, a);
      ctx.restore();
    }

    // 3. Crisp Impact / Boss Finisher White Flash
    if (screenFlash && screenFlash.timer > 0) {
      const frac = Math.max(0, screenFlash.timer / Math.max(0.01, screenFlash.maxDur));
      ctx.save();
      ctx.fillStyle = screenFlash.col;
      ctx.globalAlpha = Math.max(0, Math.min(0.92, screenFlash.alpha * frac * frac));
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  };

  /* ==================== DIRECTIONAL HIT INDICATOR ARCS (OFF-SCREEN ATTACK WARNING) ==================== */
  const renderHitIndicators = (ctx, cx, cy, radius = 72) => {
    let any = false;
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) {
      if (hitIndicatorPool[i].active) { any = true; break; }
    }
    if (!any) return;
    ctx.save();
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) {
      const hi = hitIndicatorPool[i];
      if (!hi.active) continue;
      const frac = Math.max(0, Math.min(1, hi.life / Math.max(0.01, hi.maxLife)));
      const alpha = Math.min(0.95, frac * 1.15 * hi.intensity);
      const span = 0.42;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ff1744';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      safeArc(ctx, cx, cy, radius, hi.ang - span, hi.ang + span);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = '#ff8a80';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      safeArc(ctx, cx, cy, radius + 3, hi.ang - span * 0.72, hi.ang + span * 0.72);
      ctx.stroke();

      // Outward chevron arrow pointing to attacker
      const tipR = radius + 14;
      const baseR = radius + 5;
      ctx.fillStyle = '#ff1744';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(hi.ang) * tipR, cy + Math.sin(hi.ang) * tipR);
      ctx.lineTo(cx + Math.cos(hi.ang - 0.12) * baseR, cy + Math.sin(hi.ang - 0.12) * baseR);
      ctx.lineTo(cx + Math.cos(hi.ang + 0.12) * baseR, cy + Math.sin(hi.ang + 0.12) * baseR);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  const getStats = () => {
    let activeTexts = 0;
    let activeHitIndicators = 0;
    let activeConeArcs = 0;
    const activeTextStyles = [];
    for (let i = 0; i < MAX_TEXTS; i++) {
      if (textPool[i].active) {
        activeTexts++;
        activeTextStyles.push(textPool[i].style);
      }
    }
    for (let i = 0; i < MAX_HIT_INDICATORS; i++) {
      if (hitIndicatorPool[i].active) activeHitIndicators++;
    }
    for (let i = 0; i < MAX_CONE_ARCS; i++) {
      if (coneArcPool[i].active) activeConeArcs++;
    }
    return {
      particles: particles.length,
      texts: activeTexts,
      textPoolSize: textPool.length,
      activeTextStyles,
      hitIndicators: activeHitIndicators,
      coneArcs: activeConeArcs,
      cornerGlowActive: cornerGlow.active,
      decals: decals.length,
      shockwaves: shockwaves.length,
      shells: shells.length,
      debris: debris.length,
      flashGlows: flashGlows.length,
      beams: beams.length,
      portals: portals.length,
      caps: {
        particles: MAX_PARTICLES,
        texts: MAX_TEXTS,
        decals: MAX_DECALS,
        shockwaves: MAX_SHOCKWAVES,
        shells: MAX_SHELLS,
        debris: MAX_DEBRIS,
        flashGlows: MAX_FLASH_GLOWS,
        beams: MAX_BEAMS,
        portals: MAX_PORTALS
      }
    };
  };

  return {
    reset,
    getStats,
    addShake,
    setShake,
    decayShake,
    getShakeOffset,
    triggerChromatic,
    triggerScreenFlash,
    triggerCornerGlow,
    addHitIndicator,
    addConeArc,
    addText,
    addDamageText,
    addDecal,
    addBurst,
    addSparks,
    addDiamonds,
    addShell,
    addDebris,
    addShockwave,
    addExplosionGlow,
    addBeam,
    addPortal,
    initAmbient,
    updateAmbient,
    updateScreenFx,
    updatePortals,
    updateBeams,
    updateParticlesAndTexts,
    renderDecals,
    renderShellsAndDebris,
    renderPortals,
    renderBeams,
    renderShockwaves,
    renderParticlesAndTexts,
    renderDynamicLighting,
    renderEnvironmentLayer,
    renderScreenFx,
    renderHitIndicators
  };
})();

/* ==================== BESPOKE 2.5D PLAYER MECH, HOLOGRAM DECOY & PLASMA SLASH RENDERERS (v6.0) ==================== */
export const drawHologramDecoy = (ctx, decoy, runTime) => {
  if (!decoy) return;
  const frac = Math.max(0, Math.min(1, decoy.life / Math.max(0.1, decoy.maxLife || 2.0)));
  const flicker = 0.62 + Math.sin(runTime * 34) * 0.16;

  // Ground pulsing taunt beacon ring
  ctx.save();
  ctx.strokeStyle = `rgba(0,229,255,${(0.75 * frac).toFixed(3)})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  safeArc(ctx, decoy.x, decoy.y + 4, 24 + Math.sin(runTime * 10) * 3);
  ctx.stroke();

  // Remaining duration arc
  ctx.strokeStyle = '#a5f3fc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  safeArc(ctx, decoy.x, decoy.y + 4, 30, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.stroke();

  // Translucent neon-cyan sniper hologram body
  ctx.globalAlpha = Math.max(0.18, flicker * (0.35 + frac * 0.65));
  ctx.fillStyle = 'rgba(0,229,255,0.28)';
  ctx.fillRect(decoy.x - 10, decoy.y - 22, 20, 24);
  ctx.beginPath();
  safeArc(ctx, decoy.x, decoy.y - 26, 9);
  ctx.fill();

  // Holographic scanlines
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(decoy.x - 10, decoy.y - 22, 20, 24);
  for (let sy = -22; sy <= 0; sy += 5) {
    ctx.beginPath();
    ctx.moveTo(decoy.x - 12, decoy.y + sy);
    ctx.lineTo(decoy.x + 12, decoy.y + sy);
    ctx.stroke();
  }
  // Single-eye scope dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  safeArc(ctx, decoy.x + 2, decoy.y - 26, 2.5);
  ctx.fill();

  ctx.globalAlpha = 0.9;
  ctx.font = '900 10px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#67e8f9';
  ctx.fillText('誘餌', decoy.x, decoy.y - 38);
  ctx.restore();
};

export const drawSlashWave = (ctx, sw) => {
  if (!sw) return;
  const frac = Math.max(0, Math.min(1, sw.life / Math.max(0.05, sw.maxLife || 0.28)));
  ctx.save();
  ctx.translate(sw.x, sw.y - 10);
  ctx.rotate(sw.ang);

  const half = sw.arc ? sw.arc / 2 : 0.92; // 160° plasma blade arc for Berserker
  // Outer crimson plasma crescent
  ctx.globalAlpha = Math.min(1, frac * 1.4);
  const sp = sw.teal ? ['#2ef2a2', '#3d2e5c', '#dffff4'] : ['#ff1744', '#ff6d00', '#fff59d'];
  ctx.strokeStyle = sp[0];
  ctx.lineWidth = 11 * (0.55 + frac * 0.45);
  ctx.lineCap = 'round';
  ctx.beginPath();
  safeArc(ctx, -10, 0, sw.r, -half, half);
  ctx.stroke();

  // Mid blazing orange arc
  ctx.strokeStyle = sp[1];
  ctx.lineWidth = 6 * (0.55 + frac * 0.45);
  ctx.beginPath();
  safeArc(ctx, -8, 0, sw.r + 2, -half * 0.9, half * 0.9);
  ctx.stroke();

  // Razor-hot pale gold leading edge
  ctx.strokeStyle = sp[2];
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  safeArc(ctx, -6, 0, sw.r + 4, -half * 0.8, half * 0.8);
  ctx.stroke();

  ctx.restore();
};

export const drawPlayerMech = (ctx, p, opts) => {
  const rawCls = (opts && opts.classId) || 'ghost';
  const classId = rawCls === 'sniper' ? 'ghost' : (rawCls === 'vanguard' ? 'tactician' : rawCls);
  const { armorTier = 0, weaponCol = '#22ff66', runTime = 0 } = opts || {};
  const tierTrim = ['#94a3b8', '#4ade80', '#38bdf8', '#c084fc', '#fb923c', '#ffd000'][armorTier] || '#94a3b8';

  // 1. Class-themed dash afterimages
  const aiRgb = classId === 'berserker' ? '255,85,20' : classId === 'tactician' ? '250,204,21' : '34,255,102';
  if (classId === 'ghost') {
    // 3-stage fading indigo + teal mech afterimages
    const n = p.afterimages.length;
    for (let i = n - 1, seg = 0; i >= 0 && seg < 3; i -= 3, seg++) {
      const a = p.afterimages[i], al = Math.max(0, a.life * 4.2);
      ctx.globalAlpha = Math.min(0.6, al);
      ctx.fillStyle = '#3d2e5c'; ctx.fillRect(a.x - 11, a.y - 22, 22, 30);
      ctx.fillStyle = '#233b54'; ctx.fillRect(a.x - 8, a.y - 18, 16, 14);
      ctx.fillStyle = '#2ef2a2'; ctx.fillRect(a.x - 6, a.y - 29, 12, 3);
      ctx.strokeStyle = '#2ef2a2'; ctx.lineWidth = 1.6; ctx.strokeRect(a.x - 11, a.y - 22, 22, 30);
      ctx.globalAlpha = 1;
    }
  }
  for (const a of (classId === 'ghost' ? [] : p.afterimages)) {
    ctx.fillStyle = `rgba(${aiRgb},${Math.max(0, a.life * 2.4)})`;
    ctx.beginPath();
    safeArc(ctx, a.x, a.y - 10, classId === 'tactician' ? 18 : 16);
    ctx.fill();
  }

  // 2. Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 12, classId === 'tactician' ? 21 : 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Active Ultimate / Buff Auras
  if (p.ovTime > 0 || p.berserk > 0 || p.frenzyTime > 0 || p.inAltar || p.whirlwindTimer > 0 || p.bloodrageTimer > 0) {
    const auraCol = p.bloodrageTimer > 0 ? '#ff1744'
      : p.whirlwindTimer > 0 ? '#ff5722'
      : classId === 'ghost' ? '#2ef2a2'
      : classId === 'tactician' ? '#facc15' : '#ff6d00';
    ctx.strokeStyle = auraCol;
    ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, p.x, p.y - 10, 28 + Math.sin(runTime * 18) * 3); ctx.stroke();
  }

  if (drawSpriteKey(ctx, `hero_${classId}`, p.x, p.y - 12, 76, Math.cos(p.ang || 0) >= 0 ? 1 : -1, { moving: Math.hypot(p.vx || 0, p.vy || 0) > 20, lunge: p.muzzle > 0 })) {
    if (p.muzzle > 0) drawGlowSprite(ctx, p.x + Math.cos(p.ang || 0) * 26, p.y - 12 + Math.sin(p.ang || 0) * 26, 46, aiRgb === '34,255,102' ? '#2ef2a2' : classId === 'berserker' ? '#ff6d00' : '#facc15', 0.5, true);
    return;
  }

  // ==================== CLASS 1: GHOST SNIPER (幽靈狙擊者 — 綠光電漿重砲) ====================
  if (classId === 'ghost') {
    // Indigo/teal layered armor, bronze trim, cyan-green glow (ghost.jpg palette)
    const mv = Math.hypot(p.vx || 0, p.vy || 0) > 20, lean = mv ? 2 : 0, br = 0.5 + 0.5 * Math.sin(runTime * 3.2);
    if (mv) { drawGlowSprite(ctx, p.x - Math.cos(p.ang || 0) * 6, p.y + 6, 9 + br * 3, '#2ef2a2', 0.5, true); }
    ctx.fillStyle = '#233b54'; ctx.fillRect(p.x - 9, p.y + 1, 6, 11); ctx.fillRect(p.x + 3, p.y + 1, 6, 11);
    ctx.fillStyle = '#b8894a'; ctx.fillRect(p.x - 9, p.y + 9, 6, 3); ctx.fillRect(p.x + 3, p.y + 9, 6, 3);
    ctx.fillStyle = '#3d2e5c'; ctx.fillRect(p.x - 11 + lean, p.y - 6, 22, 9);
    ctx.fillStyle = '#233b54'; ctx.fillRect(p.x - 12 + lean, p.y - 22, 24, 17);
    ctx.fillStyle = '#3d2e5c'; ctx.fillRect(p.x - 8 + lean, p.y - 19, 16, 11);
    ctx.fillStyle = '#b8894a'; ctx.fillRect(p.x - 12 + lean, p.y - 22, 24, 2);
    drawGlowSprite(ctx, p.x + lean, p.y - 12, 7 + br * 3, '#2ef2a2', 0.55, true);
    ctx.fillStyle = '#2ef2a2'; ctx.beginPath(); safeArc(ctx, p.x + lean, p.y - 12, 3.2 + br * 0.8); ctx.fill();
    ctx.fillStyle = '#3d2e5c';
    const rkv = Math.min(10, (p.recoil || 0) * 7.5) * 0.35, rkx = -Math.cos(p.ang || 0) * rkv, rky = -Math.sin(p.ang || 0) * rkv;
    ctx.fillRect(p.x - 19 + lean + rkx, p.y - 24 + rky, 8, 14); ctx.fillRect(p.x + 11 + lean + rkx, p.y - 24 + rky, 8, 14);
    ctx.beginPath(); ctx.moveTo(p.x - 19 + lean, p.y - 24); ctx.lineTo(p.x - 16 + lean, p.y - 31); ctx.lineTo(p.x - 12 + lean, p.y - 24);
    ctx.moveTo(p.x + 19 + lean, p.y - 24); ctx.lineTo(p.x + 16 + lean, p.y - 31); ctx.lineTo(p.x + 12 + lean, p.y - 24); ctx.fill();
    ctx.fillStyle = '#b8894a'; ctx.fillRect(p.x - 19 + lean, p.y - 24, 8, 2); ctx.fillRect(p.x + 11 + lean, p.y - 24, 8, 2);
    ctx.fillStyle = '#233b54'; ctx.beginPath(); safeArc(ctx, p.x + lean, p.y - 27, 10); ctx.fill();
    ctx.strokeStyle = '#b8894a'; ctx.lineWidth = 2.4; ctx.beginPath();
    ctx.moveTo(p.x - 7 + lean, p.y - 32); ctx.lineTo(p.x - 14 + lean, p.y - 42); ctx.moveTo(p.x + 7 + lean, p.y - 32); ctx.lineTo(p.x + 14 + lean, p.y - 42); ctx.stroke();
    ctx.fillStyle = '#2ef2a2'; ctx.fillRect(p.x - 6 + lean, p.y - 29, 12, 3);

    // Heavy Green Plasma Sniper Cannon (高能綠光電漿狙擊砲 — 俐落後座力回彈＋蓄力核心發亮)
    ctx.save();
    ctx.translate(p.x, p.y - 10);
    ctx.rotate(p.ang);
    const kick = Math.min(10, (p.recoil || 0) * 7.5);
    const chg = Math.max(0, Math.min(1, p.ovTime > 0 ? 1 : (p.charge || 0)));
    ctx.strokeStyle = chg >= 0.9 ? 'rgba(134,239,172,0.85)' : 'rgba(34,255,102,0.42)';
    ctx.lineWidth = chg >= 0.9 ? 2.2 : 1.4;
    ctx.beginPath(); ctx.moveTo(32 - kick, 0); ctx.lineTo(78, 0); ctx.stroke();
    ctx.fillStyle = '#3d2e5c'; ctx.fillRect(3 - kick, -5, 31, 10);
    ctx.fillStyle = '#233b54'; ctx.fillRect(10 - kick, -3.5, 20, 7);
    ctx.fillStyle = chg >= 0.9 ? '#86efac' : '#2ef2a2'; ctx.fillRect(12 - kick, -2.5, 16, 5);
    ctx.fillStyle = '#dcfce7'; ctx.fillRect(15 - kick, -1, 11, 2);
    ctx.fillStyle = '#b8894a'; for (let fi = 0; fi < 3; fi++) ctx.fillRect(5 - kick + fi * 9, -7, 3, 14);
    if (chg > 0.15) {
      ctx.strokeStyle = chg >= 0.95 ? '#ffffff' : '#2ef2a2';
      ctx.lineWidth = 2;
      ctx.beginPath(); safeArc(ctx, 35 - kick, 0, Math.max(3, 12 - chg * 7)); ctx.stroke();
    }
    if (p.muzzle > 0) {
      ctx.fillStyle = '#86efac';
      ctx.beginPath(); safeArc(ctx, 37 - kick * 0.5, 0, 8 + kick * 0.3); ctx.fill();
      // cross starburst (additive)
      const sl = 16 + kick * 1.6;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#2ef2a2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(37 - sl, 0); ctx.lineTo(37 + sl, 0); ctx.moveTo(37, -sl); ctx.lineTo(37, sl); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(37 - sl * 0.6, 0); ctx.lineTo(37 + sl * 0.6, 0); ctx.moveTo(37, -sl * 0.6); ctx.lineTo(37, sl * 0.6); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // ==================== CLASS 2: INFERNO BERSERKER (煉獄狂戰士 — 橘紅烈焰骷髏巨斧) ====================
  if (classId === 'berserker') {
    if (p.dashTime > 0) {
      ctx.save();
      ctx.translate(p.x, p.y - 10);
      ctx.rotate(Math.atan2(p.vy, p.vx));
      ctx.fillStyle = 'rgba(255,69,0,0.42)';
      ctx.beginPath();
      ctx.moveTo(34, 0); ctx.lineTo(-14, -24); ctx.lineTo(-8, 0); ctx.lineTo(-14, 24);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.restore();
    }

    // Heavy Obsidian-Gold Greaves
    ctx.fillStyle = '#181115';
    ctx.fillRect(p.x - 10, p.y + 1, 7, 11);
    ctx.fillRect(p.x + 3, p.y + 1, 7, 11);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p.x - 10, p.y + 4, 7, 2.5);
    ctx.fillRect(p.x + 3, p.y + 4, 7, 2.5);

    // Broad Obsidian-Gold-Lava Torso
    ctx.fillStyle = '#181115';
    ctx.fillRect(p.x - 15, p.y - 23, 30, 26);
    ctx.fillStyle = '#331618';
    ctx.fillRect(p.x - 12, p.y - 21, 24, 20);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(p.x - 12, p.y - 21, 24, 3);
    ctx.fillStyle = '#ff9100';
    ctx.beginPath(); safeArc(ctx, p.x, p.y - 12, 4.4); ctx.fill();
    ctx.fillStyle = '#fff59d';
    ctx.beginPath(); safeArc(ctx, p.x, p.y - 12, 2.0); ctx.fill();

    // Spiked Pauldrons
    ctx.fillStyle = '#271a1c';
    ctx.fillRect(p.x - 21, p.y - 23, 8, 16);
    ctx.fillRect(p.x + 13, p.y - 23, 8, 16);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(p.x - 20, p.y - 23); ctx.lineTo(p.x - 27, p.y - 31); ctx.lineTo(p.x - 14, p.y - 23);
    ctx.moveTo(p.x + 20, p.y - 23); ctx.lineTo(p.x + 27, p.y - 31); ctx.lineTo(p.x + 14, p.y - 23);
    ctx.fill();

    // Horned Berserker Helmet
    ctx.fillStyle = '#1f161a';
    ctx.beginPath(); safeArc(ctx, p.x, p.y - 27, 11); ctx.fill();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y - 31); ctx.quadraticCurveTo(p.x - 18, p.y - 37, p.x - 14, p.y - 45);
    ctx.moveTo(p.x + 8, p.y - 31); ctx.quadraticCurveTo(p.x + 18, p.y - 37, p.x + 14, p.y - 45);
    ctx.stroke();
    ctx.fillStyle = '#ff2a1f';
    ctx.fillRect(p.x - 6, p.y - 29, 4.5, 3);
    ctx.fillRect(p.x + 1.5, p.y - 29, 4.5, 3);

    // Double-Headed Flame Skull Battleaxe (三段連斬節奏: 左揮 -> 右揮 -> 重劈)
    ctx.save();
    ctx.translate(p.x, p.y - 10);
    const whirlRot = p.whirlwindTimer > 0 ? runTime * 24 : 0;
    const swingDir = p.lastSwingDir || 1;
    const swingProg = p.bladeSwing > 0 ? Math.max(0, Math.min(1, 1 - p.bladeSwing / 0.18)) : 0;
    const swingOff = p.bladeSwing > 0
      ? (p.lastComboStep === 2
        ? Math.sin(swingProg * Math.PI) * 2.1 - 0.95
        : (swingProg * 2.2 - 1.1) * swingDir)
      : -0.35;
    ctx.rotate(p.ang + swingOff + whirlRot);
    // Shaft
    ctx.fillStyle = '#4a3a35';
    ctx.fillRect(4, -2.5, 36, 5);
    // Double flame axe blades
    ctx.fillStyle = p.lastComboStep === 2 && p.bladeSwing > 0 ? '#ff6d00' : '#ff4500';
    ctx.beginPath();
    ctx.moveTo(26, -3); ctx.quadraticCurveTo(38, -22, 48, -14); ctx.quadraticCurveTo(44, -4, 38, -2); ctx.closePath();
    ctx.moveTo(26, 3); ctx.quadraticCurveTo(38, 22, 48, 14); ctx.quadraticCurveTo(44, 4, 38, 2); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2.2; ctx.stroke();
    // Skull hub
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); safeArc(ctx, 35, 0, 4.5); ctx.fill();
    ctx.restore();
    return;
  }

  // ==================== CLASS 3: AEGIS TACTICIAN (聖盾戰術官 — 金藍光能大盾＋雷電戰錘) ====================
  if (p.maxShield > 0 && p.shield > 0) {
    ctx.save();
    ctx.translate(p.x, p.y - 10);
    ctx.rotate(runTime * 0.65);
    const shAlpha = 0.25 + 0.45 * (p.shield / Math.max(1, p.maxShield));
    drawHexRing(ctx, 31 + Math.sin(runTime * 5) * 1.5, `rgba(56,189,248,${shAlpha.toFixed(3)})`, 2.2);
    ctx.restore();
  }

  // Crimson-Gold Paladin Greaves
  ctx.fillStyle = '#451219';
  ctx.fillRect(p.x - 11, p.y + 1, 8, 12);
  ctx.fillRect(p.x + 3, p.y + 1, 8, 12);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p.x - 11, p.y + 2, 8, 3);
  ctx.fillRect(p.x + 3, p.y + 2, 8, 3);

  // Crimson-Gold Bastion Chassis
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(p.x - 16, p.y - 24, 32, 27);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(p.x - 13, p.y - 22, 26, 21);
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2;
  ctx.strokeRect(p.x - 13, p.y - 22, 26, 21);
  ctx.fillStyle = '#facc15';
  ctx.beginPath(); safeArc(ctx, p.x, p.y - 12, 4.0); ctx.fill();

  // Golden Winged Pauldrons
  ctx.fillStyle = '#b45309';
  ctx.fillRect(p.x - 22, p.y - 24, 9, 16);
  ctx.fillRect(p.x + 13, p.y - 24, 9, 16);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(p.x - 22, p.y - 24, 9, 4);
  ctx.fillRect(p.x + 13, p.y - 24, 9, 4);

  // Hooded Knight Helmet + Gold Visor
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath(); safeArc(ctx, p.x, p.y - 27, 12); ctx.fill();
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(p.x - 6, p.y - 29, 12, 3.2);

  // Right-Hand Thunder Warhammer (雷電戰錘) + Left-Hand Gold-Blue Energy Tower Shield (金藍光能大盾)
  ctx.save();
  ctx.translate(p.x, p.y - 10);
  ctx.rotate(p.ang);

  // Right-hand Thunder Warhammer
  const hamSwing = p.bladeSwing > 0 ? Math.sin((1 - p.bladeSwing / 0.18) * Math.PI) * 0.95 : 0;
  ctx.save();
  ctx.rotate(hamSwing);
  ctx.fillStyle = '#475569'; ctx.fillRect(5, 4, 24, 4.5);
  ctx.fillStyle = '#facc15'; ctx.fillRect(24, -4, 12, 20);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.strokeRect(24, -4, 12, 20);
  if (p.muzzle > 0) {
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath(); safeArc(ctx, 32, 6, 9); ctx.fill();
  }
  ctx.restore();

  // Left-hand Gold-Blue Energy Tower Shield + Hex Grid Ripple on Frontal Block
  const hasShield = p.shield > 0 || (p.bladeSwing <= 0);
  const ripple = Math.max(0, Math.min(1, (p.shieldRipple || 0) / 0.35));
  ctx.save();
  ctx.translate(12, -14);
  ctx.rotate(-0.3);
  ctx.scale(1.38, 1.38);
  ctx.fillStyle = ripple > 0
    ? `rgba(125,211,252,${(0.45 + ripple * 0.45).toFixed(3)})`
    : (hasShield ? 'rgba(56,189,248,0.44)' : 'rgba(56,189,248,0.16)');
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const rx = Math.cos(a) * 11, ry = Math.sin(a) * 14;
    if (i === 0) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = ripple > 0 ? '#ffffff' : (hasShield ? '#7dd3fc' : '#0284c7');
  ctx.lineWidth = ripple > 0 ? 3.2 : 2.4;
  ctx.stroke();
  drawHexRing(ctx, 5.5, hasShield ? '#facc15' : 'rgba(250,204,21,0.45)', 1.6);
  if (ripple > 0) {
    const ripProg = 1 - ripple;
    drawHexRing(ctx, 8 + ripProg * 14, `rgba(125,211,252,${ripple.toFixed(3)})`, 2.2);
    drawHexRing(ctx, 5 + ripProg * 9, `rgba(250,204,21,${(ripple * 0.9).toFixed(3)})`, 1.6);
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); safeArc(ctx, 0, 0, 2.5); ctx.fill();
  ctx.restore();

  ctx.restore();
};

/* ==================== ROUTE B OFFSCREEN WEAPON & GAUNTLET SPRITE CACHE (v6.6) ==================== */
const weaponSpriteCache = {};

const createOffscreen = (w, h) => {
  const oc = document.createElement('canvas');
  oc.width = w;
  oc.height = h;
  return oc;
};

const getWeaponSprite = (key) => {
  if (weaponSpriteCache[key]) return weaponSpriteCache[key];

  if (key === 'ghost_idle' || key === 'ghost_fire') {
    const isFire = key === 'ghost_fire';
    const oc = createOffscreen(180, 170);
    const c = oc.getContext('2d');
    c.translate(90, 150);

    // 1. Obsidian lava-fissured armored gauntlet (left grip + right rear grip)
    const gGrad = c.createLinearGradient(-46, -42, 46, 12);
    gGrad.addColorStop(0, '#141219');
    gGrad.addColorStop(0.5, '#27232f');
    gGrad.addColorStop(1, '#120f17');
    c.fillStyle = gGrad;
    c.strokeStyle = '#3f384a';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-42, -34, 84, 42, 10);
    c.fill();
    c.stroke();

    // Armored knuckle plates & spiked vambrace silhouette
    c.fillStyle = '#1b1822';
    c.beginPath();
    c.moveTo(-48, -14); c.lineTo(-56, -34); c.lineTo(-34, -30); c.closePath();
    c.moveTo(48, -14); c.lineTo(56, -34); c.lineTo(34, -30); c.closePath();
    c.fill();
    c.strokeStyle = '#52495e';
    c.lineWidth = 1.4;
    c.stroke();

    // Glowing orange-gold lava fissures across obsidian gauntlet
    c.strokeStyle = '#ff6d00';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-36, -6); c.lineTo(-24, -18); c.lineTo(-14, -10);
    c.moveTo(34, -8); c.lineTo(20, -22); c.lineTo(10, -14);
    c.moveTo(-8, -2); c.lineTo(0, -16); c.lineTo(14, -4);
    c.stroke();
    c.strokeStyle = '#ffd54f';
    c.lineWidth = 1.0;
    c.stroke();

    // 2. Heavy gunmetal industrial plasma sniper cannon body
    const bodyGrad = c.createLinearGradient(-34, -120, 34, -20);
    bodyGrad.addColorStop(0, '#4b5563');
    bodyGrad.addColorStop(0.45, '#2b333c');
    bodyGrad.addColorStop(1, '#181e24');
    c.fillStyle = bodyGrad;
    c.strokeStyle = '#64748b';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-26, -24);
    c.lineTo(-30, -56);
    c.lineTo(-22, -118);
    c.lineTo(-12, -132);
    c.lineTo(12, -132);
    c.lineTo(22, -118);
    c.lineTo(30, -56);
    c.lineTo(26, -24);
    c.closePath();
    c.fill();
    c.stroke();

    // Weathered industrial cooling vents & rivets
    c.fillStyle = '#0f1419';
    for (let i = 0; i < 4; i++) {
      const vy = -114 + i * 10;
      c.fillRect(-20, vy, 5, 5);
      c.fillRect(15, vy, 5, 5);
    }
    c.strokeStyle = '#94a3b8';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-24, -60); c.lineTo(-14, -60);
    c.moveTo(14, -60); c.lineTo(24, -60);
    c.stroke();

    // 3. Transparent central plasma glass tube housing
    c.fillStyle = '#061a0e';
    c.strokeStyle = isFire ? '#bbf7d0' : '#22ff66';
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(-11, -116, 22, 68, 5);
    c.fill();
    c.stroke();

    // Glass tube specular reflection
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fillRect(-8, -112, 4, 60);

    // Muzzle emitter ring
    c.fillStyle = isFire ? '#dcfce7' : '#16a34a';
    c.beginPath();
    c.ellipse(0, -132, 13, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#86efac';
    c.lineWidth = 1.8;
    c.stroke();

    if (isFire) {
      c.fillStyle = '#ecfccb';
      c.beginPath();
      c.moveTo(-14, -134); c.lineTo(0, -148); c.lineTo(14, -134); c.closePath();
      c.fill();
    }

    weaponSpriteCache[key] = oc;
    return oc;
  }

  if (key === 'berserker_idle' || key === 'berserker_swing') {
    const isSwing = key === 'berserker_swing';
    const oc = createOffscreen(220, 180);
    const c = oc.getContext('2d');
    c.translate(110, 155);

    // 1. Iron-bound heavy shaft
    const shaftGrad = c.createLinearGradient(-10, -120, 10, 10);
    shaftGrad.addColorStop(0, '#3b241a');
    shaftGrad.addColorStop(0.5, '#1f1315');
    shaftGrad.addColorStop(1, '#4a2b1d');
    c.fillStyle = shaftGrad;
    c.strokeStyle = '#b45309';
    c.lineWidth = 1.8;
    c.fillRect(-8, -118, 16, 128);
    c.strokeRect(-8, -118, 16, 128);

    // Shaft spikes
    c.fillStyle = '#9ca3af';
    for (let sy = -36; sy >= -68; sy -= 16) {
      c.beginPath();
      c.moveTo(-8, sy); c.lineTo(-16, sy - 4); c.lineTo(-8, sy - 8);
      c.moveTo(8, sy); c.lineTo(16, sy - 4); c.lineTo(8, sy - 8);
      c.fill();
    }

    // 2. Massive double-bladed skull greataxe
    const bladeGrad = c.createLinearGradient(-74, -118, 74, -52);
    bladeGrad.addColorStop(0, '#ff4500');
    bladeGrad.addColorStop(0.22, '#2d1c1d');
    bladeGrad.addColorStop(0.5, '#4b2c20');
    bladeGrad.addColorStop(0.78, '#2d1c1d');
    bladeGrad.addColorStop(1, '#ff4500');
    c.fillStyle = bladeGrad;
    c.beginPath();
    // Left crescent blade
    c.moveTo(-8, -108);
    c.quadraticCurveTo(-54, -132, -74, -92);
    c.quadraticCurveTo(-66, -54, -44, -44);
    c.quadraticCurveTo(-24, -64, -8, -70);
    // Right crescent blade
    c.moveTo(8, -108);
    c.quadraticCurveTo(54, -132, 74, -92);
    c.quadraticCurveTo(66, -54, 44, -44);
    c.quadraticCurveTo(24, -64, 8, -70);
    c.closePath();
    c.fill();

    // Superheated orange-gold flame blade edges
    c.strokeStyle = isSwing ? '#fef08a' : '#ff8c00';
    c.lineWidth = isSwing ? 4.2 : 3.0;
    c.stroke();

    // Glowing magma fissures etched across both blades
    c.strokeStyle = '#ff6d00';
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-22, -96); c.lineTo(-42, -102); c.lineTo(-56, -86);
    c.moveTo(-28, -78); c.lineTo(-48, -72);
    c.moveTo(22, -96); c.lineTo(42, -102); c.lineTo(56, -86);
    c.moveTo(28, -78); c.lineTo(48, -72);
    c.stroke();
    c.strokeStyle = '#fde047';
    c.lineWidth = 1.0;
    c.stroke();

    // Top spear spike
    c.fillStyle = '#d97706';
    c.beginPath();
    c.moveTo(-9, -112); c.lineTo(0, -142); c.lineTo(9, -112); c.closePath();
    c.fill();
    c.strokeStyle = '#fde68a'; c.lineWidth = 1.4; c.stroke();

    // 3. Golden skull centerpiece
    c.fillStyle = '#d97706';
    c.strokeStyle = '#fef08a';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, -90, 14, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#1c1014';
    c.beginPath();
    c.arc(-5, -92, 3.2, 0, Math.PI * 2);
    c.arc(5, -92, 3.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ff3d00';
    c.beginPath();
    c.arc(-5, -92, 1.5, 0, Math.PI * 2);
    c.arc(5, -92, 1.5, 0, Math.PI * 2);
    c.fill();

    // 4. Dark-gold spiked lava armored gauntlets gripping shaft
    c.fillStyle = '#1e1519';
    c.strokeStyle = '#f59e0b';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-24, -30, 48, 34, 8);
    c.fill();
    c.stroke();
    c.strokeStyle = '#ff5722';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(-18, -12); c.lineTo(-6, -22); c.lineTo(8, -10); c.lineTo(18, -18);
    c.stroke();

    if (isSwing) {
      // Wide fiery crescent slash arc baked into swing frame
      c.strokeStyle = 'rgba(255,110,0,0.82)';
      c.lineWidth = 12;
      c.beginPath();
      c.arc(0, -82, 86, Math.PI * 1.12, Math.PI * 1.88);
      c.stroke();
      c.strokeStyle = 'rgba(255,245,157,0.9)';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(0, -82, 88, Math.PI * 1.16, Math.PI * 1.84);
      c.stroke();
    }

    weaponSpriteCache[key] = oc;
    return oc;
  }

  if (key === 'tactician_shield' || key === 'tactician_shield_active') {
    const isActive = key === 'tactician_shield_active';
    const oc = createOffscreen(140, 170);
    const c = oc.getContext('2d');
    c.translate(70, 92);

    // Translucent cyan-blue hexagonal honeycomb energy tower shield
    const shGrad = c.createLinearGradient(0, -78, 0, 68);
    shGrad.addColorStop(0, isActive ? 'rgba(186,230,253,0.72)' : 'rgba(56,189,248,0.34)');
    shGrad.addColorStop(0.5, isActive ? 'rgba(56,189,248,0.58)' : 'rgba(14,165,233,0.22)');
    shGrad.addColorStop(1, isActive ? 'rgba(125,211,252,0.68)' : 'rgba(2,132,199,0.28)');
    c.fillStyle = shGrad;
    c.beginPath();
    c.moveTo(0, -76);
    c.lineTo(44, -46);
    c.lineTo(38, 42);
    c.lineTo(0, 68);
    c.lineTo(-38, 42);
    c.lineTo(-44, -46);
    c.closePath();
    c.fill();

    // Hexagonal honeycomb mesh clipped inside shield
    c.save();
    c.clip();
    c.strokeStyle = isActive ? 'rgba(224,242,254,0.85)' : 'rgba(125,211,252,0.45)';
    c.lineWidth = isActive ? 1.5 : 1.0;
    const hr = 11;
    const dx = hr * 1.5;
    const dy = hr * Math.sqrt(3);
    for (let row = -5; row <= 5; row++) {
      for (let col = -4; col <= 4; col++) {
        const hx = col * dx;
        const hy = row * dy + (col % 2 ? dy * 0.5 : 0);
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const px = hx + Math.cos(a) * hr;
          const py = hy + Math.sin(a) * hr;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();
      }
    }
    c.restore();

    // Ornate gold outer rim
    c.strokeStyle = isActive ? '#fef08a' : '#facc15';
    c.lineWidth = isActive ? 4.2 : 3.2;
    c.beginPath();
    c.moveTo(0, -76);
    c.lineTo(44, -46);
    c.lineTo(38, 42);
    c.lineTo(0, 68);
    c.lineTo(-38, 42);
    c.lineTo(-44, -46);
    c.closePath();
    c.stroke();

    // Crimson & gold central cross emblem
    c.fillStyle = '#991b1b';
    c.strokeStyle = '#facc15';
    c.lineWidth = 2;
    c.fillRect(-7, -50, 14, 92);
    c.strokeRect(-7, -50, 14, 92);
    c.fillRect(-26, -14, 52, 14);
    c.strokeRect(-26, -14, 52, 14);

    // Radiant core jewel
    c.fillStyle = '#fef9c3';
    c.beginPath();
    c.arc(0, -7, 8, 0, Math.PI * 2);
    c.fill();

    weaponSpriteCache[key] = oc;
    return oc;
  }

  if (key === 'tactician_hammer' || key === 'tactician_hammer_swing') {
    const isSwing = key === 'tactician_hammer_swing';
    const oc = createOffscreen(160, 170);
    const c = oc.getContext('2d');
    c.translate(80, 150);

    // Hammer shaft
    c.fillStyle = '#451a03';
    c.strokeStyle = '#facc15';
    c.lineWidth = 1.8;
    c.fillRect(-7, -96, 14, 102);
    c.strokeRect(-7, -96, 14, 102);

    // Gilded thunder warhammer head
    const hGrad = c.createLinearGradient(-44, -126, 44, -84);
    hGrad.addColorStop(0, '#fde047');
    hGrad.addColorStop(0.35, '#b45309');
    hGrad.addColorStop(0.5, '#fef08a');
    hGrad.addColorStop(0.65, '#b45309');
    hGrad.addColorStop(1, '#fde047');
    c.fillStyle = hGrad;
    c.strokeStyle = '#fef9c3';
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(-42, -126, 84, 38, 6);
    c.fill();
    c.stroke();

    // Glowing rune inlays & central power core
    c.fillStyle = '#1e293b';
    c.fillRect(-34, -118, 20, 22);
    c.fillRect(14, -118, 20, 22);
    c.strokeStyle = isSwing ? '#ffffff' : '#38bdf8';
    c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(-30, -112); c.lineTo(-22, -106); c.lineTo(-28, -100);
    c.moveTo(30, -112); c.lineTo(22, -106); c.lineTo(28, -100);
    c.stroke();
    c.fillStyle = isSwing ? '#ffffff' : '#fde047';
    c.beginPath();
    c.arc(0, -107, 9, 0, Math.PI * 2);
    c.fill();

    // Red-and-gold armored gauntlet gripping hammer
    c.fillStyle = '#7f1d1d';
    c.strokeStyle = '#facc15';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-20, -32, 40, 36, 8);
    c.fill();
    c.stroke();

    if (isSwing) {
      // Crackling golden-cyan lightning arcs
      c.strokeStyle = '#fef08a';
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(-48, -118); c.lineTo(-34, -134); c.lineTo(-12, -128); c.lineTo(8, -142); c.lineTo(36, -132); c.lineTo(50, -114);
      c.stroke();
    }

    weaponSpriteCache[key] = oc;
    return oc;
  }

  // tactician_drone: sleek white-gold winged hovering drone
  const oc = createOffscreen(110, 70);
  const c = oc.getContext('2d');
  c.translate(55, 35);

  // Swept platinum-gold wings
  c.fillStyle = '#e2e8f0';
  c.strokeStyle = '#facc15';
  c.lineWidth = 1.8;
  c.beginPath();
  c.moveTo(-8, -4); c.lineTo(-46, -16); c.lineTo(-34, 2); c.lineTo(-10, 6); c.closePath();
  c.moveTo(8, -4); c.lineTo(46, -16); c.lineTo(34, 2); c.lineTo(10, 6); c.closePath();
  c.fill();
  c.stroke();

  // Central chassis
  c.fillStyle = '#334155';
  c.beginPath();
  c.ellipse(0, 0, 16, 11, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#f8fafc';
  c.lineWidth = 1.6;
  c.stroke();

  // Glowing golden-white optic core
  c.fillStyle = '#fef08a';
  c.beginPath();
  c.arc(0, 2, 5.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(0, 2, 2.5, 0, Math.PI * 2);
  c.fill();

  weaponSpriteCache[key] = oc;
  return oc;
};

/* ==================== FIRST-PERSON OVERLAY REMOVED IN v6.8 (TOP-DOWN DUAL-HAND WEAPONS) ==================== */
export const drawFirstPersonWeaponOverlay = () => {
  // v6.8: Bottom giant first-person weapon overlay disabled; weapons are rendered top-down on the player mech.
  return;
};
const _legacyFirstPersonOverlayUnused = (ctx, W, H, p, runTime) => {
  if (!p) return;
  const classId = p.classId === 'sniper' ? 'ghost' : (p.classId === 'vanguard' ? 'tactician' : p.classId);
  const bob = Math.sin(runTime * 6.5) * 3.8;
  const swayX = Math.cos(runTime * 3.25) * 2.2;
  const gunRecoil = Math.min(24, (p.recoil || 0) * 18);
  const swingRecoil = p.bladeSwing > 0 ? Math.sin((1 - p.bladeSwing / 0.18) * Math.PI) * 22 : 0;
  const recoil = classId === 'ghost' ? Math.max(gunRecoil, p.muzzle > 0 ? 12 : 0) : swingRecoil;
  const scale = Math.max(0.62, Math.min(1.05, W / 960));
  const isOverdrive = (p.ovTime || 0) > 0 || (p.ultActive || 0) > 0;

  ctx.save();

  if (classId === 'ghost') {
    const bx = W * 0.58 + swayX;
    const by = H + 8 + bob + recoil * 0.95;
    const chg = Math.max(0, Math.min(1, isOverdrive ? 1 : (p.charge || 0)));
    const spr = getWeaponSprite(p.muzzle > 0 ? 'ghost_fire' : 'ghost_idle');

    ctx.translate(bx, by);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.88;
    ctx.drawImage(spr, -90, -150);

    // Segmented emerald-green charge cells lighting up one-by-one inside central tube
    const segments = 5;
    const litCount = Math.max(1, Math.ceil(chg * segments));
    for (let i = 0; i < segments; i++) {
      const sy = -58 - i * 11;
      const lit = i < litCount;
      ctx.fillStyle = lit ? (chg >= 0.92 ? '#bef264' : '#22ff66') : 'rgba(16,60,28,0.55)';
      ctx.globalAlpha = lit ? 0.92 : 0.45;
      ctx.fillRect(-7, sy, 14, 7);
    }

    // Flowing high-saturation emerald plasma lightning arc inside transparent tube
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = chg >= 0.92 ? '#ecfccb' : '#4ade80';
    ctx.lineWidth = chg >= 0.92 ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    for (let k = 1; k <= 5; k++) {
      const ny = -52 - k * 12;
      const nx = Math.sin(runTime * 28 + k * 2.1) * (4.5 + chg * 3.5);
      ctx.lineTo(nx, ny);
    }
    ctx.stroke();

    // Additive pre-rendered green glow sprite at plasma core & muzzle
    if (p.muzzle > 0 || chg >= 0.75 || isOverdrive) {
      drawGlowSprite(ctx, 0, -134, p.muzzle > 0 ? 58 : 34, '#22ff66', p.muzzle > 0 ? 0.88 : 0.48, true);
    }
    if (isOverdrive) {
      drawGlowSprite(ctx, 0, -84, 52, '#4ade80', 0.52, true);
    }
  } else if (classId === 'berserker') {
    const bx = W * 0.58 + swayX;
    const by = H + 10 + bob + recoil * 0.48;
    const dir = p.lastSwingDir || 1;
    const rotSwing = p.lastComboStep === 2 ? (-0.28 + recoil * 0.036) : (-0.18 + recoil * 0.028 * dir);
    const spr = getWeaponSprite(p.bladeSwing > 0 ? 'berserker_swing' : 'berserker_idle');

    ctx.translate(bx, by);
    ctx.scale(scale, scale);
    ctx.rotate(rotSwing);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(spr, -110, -155);

    // Wide orange-red crescent fire wave & additive magma glow on slash or overdrive
    if (p.bladeSwing > 0) {
      drawGlowSprite(ctx, 0, -90, p.lastComboStep === 2 ? 78 : 60, '#ff5722', 0.82, true);
    } else if (isOverdrive) {
      drawGlowSprite(ctx, 0, -90, 62, '#ff6d00', 0.58, true);
    }
  } else {
    // Tactician:
    // 1. Left translucent gold-trimmed cyan hexagonal honeycomb energy tower shield (does not obstruct center crosshair)
    const ripple = Math.max(0, Math.min(1, (p.shieldRipple || 0) / 0.35));
    const shSpr = getWeaponSprite(ripple > 0.05 ? 'tactician_shield_active' : 'tactician_shield');
    ctx.save();
    ctx.translate(W * 0.24 - swayX * 0.6, H - 36 + bob);
    ctx.scale(scale, scale);
    ctx.globalAlpha = ripple > 0.05 ? 0.94 : 0.78;
    ctx.drawImage(shSpr, -70, -92);
    if (ripple > 0.05) {
      const rp = 1 - ripple;
      drawHexRing(ctx, 18 + rp * 34, `rgba(125,211,252,${ripple.toFixed(3)})`, 2.6);
      drawHexRing(ctx, 11 + rp * 22, `rgba(250,204,21,${(ripple * 0.9).toFixed(3)})`, 2.0);
      drawGlowSprite(ctx, 0, -7, 46, '#38bdf8', ripple * 0.68, true);
    }
    ctx.restore();

    // 2. Right gilded lightning warhammer
    const hmSpr = getWeaponSprite((p.muzzle > 0 || p.bladeSwing > 0) ? 'tactician_hammer_swing' : 'tactician_hammer');
    ctx.save();
    ctx.translate(W * 0.64 + swayX, H + 8 + bob + recoil * 0.45);
    ctx.scale(scale, scale);
    ctx.rotate(0.14 - recoil * 0.022);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(hmSpr, -80, -150);
    if (p.muzzle > 0 || p.bladeSwing > 0 || isOverdrive) {
      drawGlowSprite(ctx, 0, -108, 56, '#facc15', 0.72, true);
      drawGlowSprite(ctx, 0, -108, 40, '#38bdf8', 0.55, true);
    }
    ctx.restore();

    // 3. Upper-left & upper-right sleek white-gold winged hovering drones
    const drSpr = getWeaponSprite('tactician_drone');
    const droneBobL = Math.sin(runTime * 4.2) * 5;
    const droneBobR = Math.cos(runTime * 4.2 + 0.8) * 5;
    const drScale = scale * 0.76;

    ctx.save();
    ctx.translate(W * 0.14, H * 0.17 + droneBobL);
    ctx.scale(drScale, drScale);
    ctx.globalAlpha = 0.84;
    ctx.drawImage(drSpr, -55, -35);
    drawGlowSprite(ctx, 0, 2, 20, '#38bdf8', 0.42, true);
    ctx.restore();

    ctx.save();
    ctx.translate(W * 0.86, H * 0.17 + droneBobR);
    ctx.scale(-drScale, drScale);
    ctx.globalAlpha = 0.84;
    ctx.drawImage(drSpr, -55, -35);
    drawGlowSprite(ctx, 0, 2, 20, '#38bdf8', 0.42, true);
    ctx.restore();
  }

  ctx.restore();
};

/* ==================== CLASS CROSSHAIR & CONVERGING CHARGE RETICLE (v6.5) ==================== */
export const drawCrosshairReticle = (ctx, x, y, ang, p, runTime) => {
  if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const cls = p.classId;
  ctx.save();
  ctx.translate(x, y);

  if (cls === 'ghost') {
    const chg = Math.max(0, Math.min(1, p.ovTime > 0 ? 1 : (p.charge || 0)));
    const outerR = 26 - chg * 13; // Converges tightly as charge builds
    const ready = chg >= 0.95;
    ctx.strokeStyle = ready ? '#bef264' : '#22ff66';
    ctx.lineWidth = ready ? 2.6 : 1.8;
    ctx.globalAlpha = 0.55 + chg * 0.42;
    ctx.beginPath(); safeArc(ctx, 0, 0, outerR); ctx.stroke();

    // Energy ring fill arc
    if (chg > 0.02) {
      ctx.strokeStyle = ready ? '#ffffff' : '#4ade80';
      ctx.lineWidth = ready ? 3.2 : 2.4;
      ctx.beginPath();
      safeArc(ctx, 0, 0, outerR + 4, -Math.PI / 2, -Math.PI / 2 + chg * Math.PI * 2);
      ctx.stroke();
    }
    // 4 converging sniper ticks
    const tIn = Math.max(4, outerR - 4);
    const tOut = outerR + 7;
    ctx.strokeStyle = ready ? '#ffffff' : '#86efac';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-tOut, 0); ctx.lineTo(-tIn, 0);
    ctx.moveTo(tIn, 0); ctx.lineTo(tOut, 0);
    ctx.moveTo(0, -tOut); ctx.lineTo(0, -tIn);
    ctx.moveTo(0, tIn); ctx.lineTo(0, tOut);
    ctx.stroke();
    if (ready) {
      ctx.globalCompositeOperation = 'lighter';
      drawGlowSprite(ctx, 0, 0, 24 + Math.sin(runTime * 22) * 3, '#22ff66', 0.65);
    }
  } else if (cls === 'berserker') {
    // 3-step combo pips + subtle forward aim chevron
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(255,145,0,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(-6, -8); ctx.moveTo(10, 0); ctx.lineTo(-6, 8);
    ctx.stroke();
    ctx.rotate(-ang);
    const step = p.comboStep || 0;
    for (let i = 0; i < 3; i++) {
      const px = (i - 1) * 9;
      ctx.fillStyle = i < step ? '#ff5722' : (i === step ? '#ffd000' : 'rgba(255,255,255,0.28)');
      ctx.beginPath(); safeArc(ctx, px, 16, i === 2 ? 3.4 : 2.6); ctx.fill();
    }
  } else {
    // Tactician hex reticle (glows cyan when frontal shield guard is active)
    const guardActive = (p.bladeSwing || 0) <= 0;
    ctx.globalAlpha = guardActive ? 0.8 : 0.45;
    drawHexRing(ctx, 13, guardActive ? '#38bdf8' : '#94a3b8', 1.8);
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); safeArc(ctx, 0, 0, 2.5); ctx.fill();
  }
  ctx.restore();
};

/* ==================== CONTINUOUS 1.5S ORBITAL PLASMA ANNIHILATION BEAM (v6.5) ==================== */
export const drawOrbitalPlasmaBeam = (ctx, x, y, ang, beam, runTime) => {
  if (!beam || beam.life <= 0) return;
  const frac = Math.max(0, Math.min(1, beam.life / Math.max(0.1, beam.maxLife || 1.5)));
  const fade = frac < 0.15 ? frac / 0.15 : 1.0;
  const pulse = 1 + Math.sin(runTime * 55) * 0.12;
  const len = beam.length || 1450;
  const w = (beam.width || 68) * fade * pulse;
  const ex = x + Math.cos(ang) * len;
  const ey = y + Math.sin(ang) * len;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  // Outer emerald plasma torrent
  ctx.globalAlpha = 0.42 * fade;
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = w * 1.45;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();

  // Mid bright neon plasma column
  ctx.globalAlpha = 0.85 * fade;
  ctx.strokeStyle = '#22ff66';
  ctx.lineWidth = w * 0.82;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();

  // Incandescent white-lime core
  ctx.globalAlpha = 0.96 * fade;
  ctx.strokeStyle = '#ecfccb';
  ctx.lineWidth = w * 0.34;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();

  // Muzzle flare & traveling plasma nodes
  drawGlowSprite(ctx, x, y, w * 1.35, '#22ff66', 0.88 * fade);
  const offset = (runTime * 900) % 180;
  for (let d = offset; d < Math.min(len, 950); d += 180) {
    const nx = x + Math.cos(ang) * d;
    const ny = y + Math.sin(ang) * d;
    drawGlowSprite(ctx, nx, ny, w * 0.72, '#86efac', 0.55 * fade);
  }
  ctx.restore();
};

/* ==================== PARABOLIC PLASMA CLUSTER GRENADE RENDERER (v6.5) ==================== */
export const drawGrenade = (ctx, g) => {
  if (!g) return;
  const r = g.sub ? 5.5 : 8.5;
  const z = Math.max(0, g.z || 0);
  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(g.x, g.y + 4, r * 0.95, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  // Landing ring for primary grenade
  if (!g.sub && Number.isFinite(g.tx) && Number.isFinite(g.ty)) {
    ctx.strokeStyle = 'rgba(34,255,102,0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath(); safeArc(ctx, g.tx, g.ty, 36); ctx.stroke();
  }
  // Airborne glowing plasma orb
  ctx.fillStyle = g.sub ? '#86efac' : '#22ff66';
  ctx.beginPath(); safeArc(ctx, g.x, g.y - z - 6, r); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); safeArc(ctx, g.x - 1.5, g.y - z - 7.5, r * 0.42); ctx.fill();
  ctx.restore();
};

export const drawSentryTurret = (ctx, t, runTime) => {
  if (!t) return;
  const frac = Math.max(0, Math.min(1, t.life / Math.max(0.1, t.maxLife || 10)));
  ctx.save();
  // Tripod base
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(t.x, t.y + 8, 18, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = t.compat ? '#38bdf8' : '#facc15';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  safeArc(ctx, t.x, t.y + 4, 20, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath(); safeArc(ctx, t.x, t.y - 6, 12); ctx.fill();
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();

  // Rotating twin barrel
  ctx.translate(t.x, t.y - 6);
  ctx.rotate(t.ang || 0);
  ctx.fillStyle = '#334155';
  ctx.fillRect(2, -6, 20, 4);
  ctx.fillRect(2, 2, 20, 4);
  ctx.fillStyle = t.compat ? '#38bdf8' : '#facc15';
  ctx.beginPath(); safeArc(ctx, 0, 0, 5); ctx.fill();
  if (t.muzzle > 0) {
    ctx.fillStyle = '#fff59d';
    ctx.beginPath(); safeArc(ctx, 24, 0, 6); ctx.fill();
  }
  ctx.restore();
};

export const drawSanctuaryField = (ctx, f, runTime) => {
  if (!f) return;
  const frac = Math.max(0, Math.min(1, f.life / Math.max(0.1, f.maxLife || 8)));
  ctx.save();
  ctx.fillStyle = `rgba(56,189,248,${(0.14 * frac + 0.04).toFixed(3)})`;
  ctx.beginPath(); safeArc(ctx, f.x, f.y, f.r); ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); safeArc(ctx, f.x, f.y, f.r + Math.sin(runTime * 6) * 3); ctx.stroke();
  ctx.translate(f.x, f.y);
  ctx.rotate(runTime * 0.45);
  drawHexRing(ctx, f.r * 0.72, 'rgba(250,204,21,0.55)', 2);
  ctx.rotate(-runTime * 0.9);
  drawHexRing(ctx, f.r * 0.45, 'rgba(56,189,248,0.65)', 2);
  ctx.restore();
};

/* ==================== ROUTE B OFFSCREEN ENEMY SPRITE CACHE & STATUS OVERLAYS (v6.6) ==================== */
const enemySpriteCache = {};

const renderEnemyFrameToCanvas = (type, baseCol, frame) => {
  const size = type === 'miniboss' ? 112 : 76;
  const oc = createOffscreen(size, size);
  const c = oc.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const isHit = frame === 'hit';
  const isWindup = frame === 'windup';
  const step = frame === 'walk1' ? 1 : 0;
  const r = type === 'miniboss' ? 34 : (type === 'shield' ? 23 : type === 'artillery' ? 21 : type === 'bomber' ? 20 : 18);

  c.save();
  c.translate(cx, cy);

  const bodyFill = isHit ? '#ffffff' : (isWindup ? '#ff9100' : (baseCol || '#ef4444'));
  const armorFill = isHit ? '#ffffff' : '#1b1620';
  const rimCol = isHit ? '#ffffff' : (isWindup ? '#fef08a' : (type === 'golden' ? '#fef08a' : '#f59e0b'));

  // Animated legs / treads (2-frame stride)
  c.fillStyle = isHit ? '#ffffff' : '#120f17';
  const legOff = step ? 4 : -4;
  c.fillRect(-r * 0.65, r * 0.45 + legOff * 0.5, r * 0.42, r * 0.45);
  c.fillRect(r * 0.23, r * 0.45 - legOff * 0.5, r * 0.42, r * 0.45);

  if (type === 'bomber') {
    // Volatile magma-core barrel-fiend
    c.fillStyle = bodyFill;
    c.beginPath(); c.arc(0, step ? -2 : 0, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = isHit ? '#fff' : '#fde047'; c.lineWidth = 2.5; c.stroke();
    // Industrial hazard bands
    if (!isHit) {
      c.strokeStyle = '#18181b'; c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(-r * 0.8, -4); c.lineTo(r * 0.8, -4); c.stroke();
      c.fillStyle = isWindup ? '#ffffff' : '#ffea00';
      c.beginPath(); c.arc(0, 4, r * 0.38, 0, Math.PI * 2); c.fill();
    }
  } else if (type === 'shield') {
    // Heavy riot-shield industrial juggernaut
    c.fillStyle = armorFill;
    c.beginPath(); c.roundRect(-r, -r * 0.9, r * 2, r * 1.8, 7); c.fill();
    c.strokeStyle = rimCol; c.lineWidth = 2.4; c.stroke();
    c.fillStyle = bodyFill;
    c.beginPath(); c.roundRect(-r * 0.72, -r * 0.62, r * 1.44, r * 1.24, 5); c.fill();
    // Shoulder pauldrons
    c.fillStyle = isHit ? '#fff' : '#334155';
    c.fillRect(-r * 1.15, -r * 0.55 + (step ? -2 : 2), r * 0.35, r * 0.9);
    c.fillRect(r * 0.8, -r * 0.55 - (step ? -2 : 2), r * 0.35, r * 0.9);
  } else if (type === 'artillery') {
    // Quad-legged plasma mortar-walker
    c.strokeStyle = isHit ? '#fff' : '#475569'; c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-r * 0.6, 0); c.lineTo(-r * 1.15, r * 0.7 + legOff * 0.5);
    c.moveTo(r * 0.6, 0); c.lineTo(r * 1.15, r * 0.7 - legOff * 0.5);
    c.stroke();
    c.fillStyle = armorFill;
    c.beginPath(); c.arc(0, -2, r * 0.95, 0, Math.PI * 2); c.fill();
    c.strokeStyle = bodyFill; c.lineWidth = 3; c.stroke();
    // Cannon barrel
    c.fillStyle = isHit ? '#fff' : '#64748b';
    c.fillRect(-5, -r * 1.35, 10, r * 0.85);
    c.fillStyle = isWindup ? '#ffffff' : '#e040fb';
    c.beginPath(); c.arc(0, -r * 1.35, 5.5, 0, Math.PI * 2); c.fill();
  } else if (type === 'miniboss') {
    // Horned obsidian-gold gatekeeper
    c.fillStyle = armorFill;
    c.beginPath(); c.arc(0, step ? -2 : 0, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = rimCol; c.lineWidth = 3.5; c.stroke();
    // Demonic horns
    c.fillStyle = isHit ? '#fff' : '#d97706';
    c.beginPath();
    c.moveTo(-r * 0.65, -r * 0.55); c.lineTo(-r * 1.15, -r * 1.2); c.lineTo(-r * 0.25, -r * 0.85); c.closePath();
    c.moveTo(r * 0.65, -r * 0.55); c.lineTo(r * 1.15, -r * 1.2); c.lineTo(r * 0.25, -r * 0.85); c.closePath();
    c.fill();
    // Glowing chest furnace core
    c.fillStyle = isWindup ? '#ffffff' : '#ff5722';
    c.beginPath(); c.arc(0, 4, r * 0.34, 0, Math.PI * 2); c.fill();
  } else {
    // Swarmer / Golden / Default horned industrial imp
    c.fillStyle = bodyFill;
    c.beginPath(); c.arc(0, step ? -2 : 0, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = rimCol; c.lineWidth = 2; c.stroke();
    c.fillStyle = isHit ? '#fff' : '#27272a';
    c.beginPath();
    c.moveTo(-r * 0.55, -r * 0.6); c.lineTo(-r * 0.95, -r * 1.15); c.lineTo(-r * 0.15, -r * 0.8); c.closePath();
    c.moveTo(r * 0.55, -r * 0.6); c.lineTo(r * 0.95, -r * 1.15); c.lineTo(r * 0.15, -r * 0.8); c.closePath();
    c.fill();
  }

  // Visor & glowing eyes (unless pure white hit silhouette)
  if (!isHit) {
    c.fillStyle = '#120a10';
    c.beginPath(); c.roundRect(-r * 0.55, -r * 0.35, r * 1.1, r * 0.42, 4); c.fill();
    c.fillStyle = isWindup ? '#ffffff' : (type === 'golden' ? '#ffffff' : '#ffea00');
    c.fillRect(-r * 0.38, -r * 0.24, r * 0.28, r * 0.2);
    c.fillRect(r * 0.1, -r * 0.24, r * 0.28, r * 0.2);
    if (isWindup) {
      c.strokeStyle = '#fef08a';
      c.lineWidth = 2.5;
      c.beginPath(); c.arc(0, 0, r + 5, 0, Math.PI * 2); c.stroke();
    }
  }

  c.restore();
  return oc;
};

const getEnemySprite = (type, col, frame) => {
  const key = `${type}_${col || 'def'}_${frame}`;
  if (enemySpriteCache[key]) return enemySpriteCache[key];
  const oc = renderEnemyFrameToCanvas(type, col, frame);
  enemySpriteCache[key] = oc;
  return oc;
};

export const drawEnemySprite = (ctx, e, runTime) => {
  if (!e) return;
  const isFrozen = (e.frozenTimer || 0) > 0 || (e.slow || 0) > 0;
  const isBurning = (e.burnTimer || 0) > 0 || e.aura === 'fire';
  const isShocked = e.aura === 'volt' || ((e.stunMob || 0) > 0 && !isFrozen);
  const isPlasmaVuln = (e.plasmaVuln || 0) > 0;
  const isWindup = !isFrozen && (e.atkCd || 1) < 0.34;

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + e.r * 0.52, Math.max(1, e.r * 0.92), Math.max(1, e.r * 0.44), 0, 0, Math.PI * 2);
  ctx.fill();

  // Select cached frame: pause animation when frozen
  let frame = 'walk0';
  if (e.flash > 0) frame = 'hit';
  else if (isWindup) frame = 'windup';
  else if (!isFrozen) frame = (Math.floor(runTime * 6 + (e.x + e.y) * 0.02) % 2 === 0) ? 'walk0' : 'walk1';

  const mobKey = e.hound ? 'mob_hound' : ({ swarmer: 'mob_melee', artillery: 'mob_ranged', shield: 'mob_elite', miniboss: 'mob_elite', bomber: 'mob_epic' })[e.type];
  if (mobKey && drawSpriteKey(ctx, mobKey, e.x, e.y - 10, Math.max(40, e.r * 3.2), Math.cos(e.ang || 0) >= 0 ? 1 : -1, { flash: e.flash > 0.04 || (e.flash > 0 && e.flash <= 0.06), lunge: isWindup })) {
    if (isWindup) drawGlowSprite(ctx, e.x, e.y - 10, e.r + 14, '#ffab00', 0.42, true);
    return;
  }
  const spr = getEnemySprite(e.type, e.col, frame);
  const pulse = e.type === 'bomber' && !isFrozen ? Math.sin(runTime * 18) * 2.2 : 0;
  const drawSize = spr.width + pulse * 2;
  ctx.drawImage(spr, e.x - drawSize / 2, e.y - 10 - drawSize / 2, drawSize, drawSize);

  // Windup warning additive glow
  if (isWindup) {
    drawGlowSprite(ctx, e.x, e.y - 10, e.r + 14, '#ffab00', 0.42, true);
  }

  // Directional riot shield arc
  if (e.type === 'shield') {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    safeArc(ctx, e.x, e.y - 10, e.r + 6, (e.ang || 0) - 1.0, (e.ang || 0) + 1.0);
    ctx.stroke();
  }

  // Status 1: Burning — rising orange-red embers & warm additive glow
  if (isBurning) {
    drawGlowSprite(ctx, e.x, e.y - 10, e.r + 12, '#ff5722', 0.36, true);
    ctx.fillStyle = '#ff6d00';
    for (let i = 0; i < 4; i++) {
      const phase = (runTime * 2.8 + i * 0.25) % 1;
      const ex = e.x + Math.sin(runTime * 7 + i * 1.9) * (e.r * 0.72);
      const ey = e.y + 4 - phase * (e.r * 1.9);
      ctx.globalAlpha = 1 - phase;
      ctx.beginPath();
      safeArc(ctx, ex, ey, 2.8 * (1 - phase * 0.5));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Status 2: Frozen — translucent crystalline ice shell polygon
  if (isFrozen) {
    ctx.save();
    ctx.translate(e.x, e.y - 10);
    ctx.fillStyle = 'rgba(124,232,255,0.34)';
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const ir = e.r + 5;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const rad = ir * (i % 2 === 0 ? 1.08 : 0.92);
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Specular ice facet line
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-ir * 0.45, -ir * 0.35);
    ctx.lineTo(0, -ir * 0.65);
    ctx.lineTo(ir * 0.35, -ir * 0.15);
    ctx.stroke();
    ctx.restore();
  }

  // Status 3: Shocked — crackling gold-blue lightning arcs around body
  if (isShocked) {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.0;
    for (let j = 0; j < 2; j++) {
      const a0 = runTime * 11 + j * Math.PI;
      const r0 = e.r + 4;
      ctx.beginPath();
      ctx.moveTo(e.x + Math.cos(a0) * r0, e.y - 10 + Math.sin(a0) * r0);
      ctx.lineTo(e.x + Math.cos(a0 + 0.6) * (r0 + 7), e.y - 10 + Math.sin(a0 + 0.6) * (r0 + 7));
      ctx.lineTo(e.x + Math.cos(a0 + 1.2) * (r0 - 2), e.y - 10 + Math.sin(a0 + 1.2) * (r0 - 2));
      ctx.stroke();
    }
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  // Status 4: Plasma Vulnerable — emerald lock-on crosshair above head
  if (isPlasmaVuln) {
    const mx = e.x;
    const my = e.y - e.r - 28 + Math.sin(runTime * 10) * 2.5;
    ctx.save();
    ctx.strokeStyle = '#22ff66';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    safeArc(ctx, mx, my, 8);
    ctx.moveTo(mx - 12, my); ctx.lineTo(mx - 5, my);
    ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 12, my);
    ctx.moveTo(mx, my - 12); ctx.lineTo(mx, my - 5);
    ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 12);
    ctx.stroke();
    ctx.restore();
  }
};

/* ==================== THREE-ACT INDUSTRIAL ENVIRONMENT TEXTURE CACHES (v6.6 Route B) ==================== */
const actWallCache = {};
const actSkyCache = {};

export const getActNumber = (stageObj) => {
  if (!stageObj) return 1;
  if (stageObj.act) return stageObj.act;
  if (stageObj.chapter) return stageObj.chapter;
  const t = stageObj.theme || 'lava';
  if (t === 'emp' || t === 'flesh' || t === 'orbital' || t === 'throne') return 2;
  if (t === 'bone' || t === 'quantum' || t === 'bloodmoon' || t === 'omega') return 3;
  return 1;
};

const getActWallTile = (act) => {
  if (actWallCache[act]) return actWallCache[act];
  const oc = createOffscreen(128, 64);
  const c = oc.getContext('2d');

  if (act === 1) {
    // Act 1 (外圍煉獄鋼廠): Rusted heavy-industrial steel I-beam wall + yellow-black hazard stripes
    c.fillStyle = '#272326';
    c.fillRect(0, 0, 128, 64);
    // Rusted steel plate seams & I-beam ribs
    c.fillStyle = '#3a2b25';
    c.fillRect(4, 4, 120, 40);
    c.fillStyle = '#1b181b';
    for (let x = 0; x < 128; x += 32) {
      c.fillRect(x, 0, 6, 46);
      c.fillStyle = '#5c3c2e';
      c.fillRect(x + 6, 6, 4, 34);
      c.fillStyle = '#1b181b';
    }
    // Yellow-black industrial hazard stripe along bottom border
    c.fillStyle = '#facc15';
    c.fillRect(0, 48, 128, 16);
    c.fillStyle = '#18181b';
    for (let x = -16; x < 144; x += 24) {
      c.beginPath();
      c.moveTo(x, 64); c.lineTo(x + 12, 64); c.lineTo(x + 24, 48); c.lineTo(x + 12, 48);
      c.closePath();
      c.fill();
    }
  } else if (act === 2) {
    // Act 2 (熔岩核心爐): Obsidian masonry wall inlaid with glowing flowing lava conduits
    c.fillStyle = '#140c10';
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#23161c';
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        c.fillRect(col * 32 + (row ? 16 : 2), row * 28 + 2, 28, 24);
      }
    }
    // Glowing molten lava conduit channel
    c.fillStyle = '#ff4500';
    c.fillRect(0, 28, 128, 8);
    c.fillStyle = '#ffab00';
    c.fillRect(0, 30, 128, 4);
    c.fillStyle = '#fef08a';
    for (let x = 8; x < 128; x += 32) c.fillRect(x, 31, 14, 2);
  } else {
    // Act 3 (深淵審判殿): Dark-gold & crimson Gothic heavy-industrial wall with glowing judgment runes
    c.fillStyle = '#180c14';
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#2a121d';
    c.fillRect(4, 4, 120, 56);
    // Ornate dark-gold Gothic arch ribs
    c.strokeStyle = '#d97706';
    c.lineWidth = 3;
    c.strokeRect(2, 2, 124, 60);
    c.beginPath();
    c.arc(64, 48, 32, Math.PI, 0);
    c.stroke();
    // Glowing crimson-gold judgment rune
    c.strokeStyle = '#fb7185';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(64, 14); c.lineTo(54, 34); c.lineTo(74, 34); c.closePath();
    c.moveTo(64, 10); c.lineTo(64, 46);
    c.stroke();
  }

  actWallCache[act] = oc;
  return oc;
};

const getActSkyboxCanvas = (act) => {
  if (actSkyCache[act]) return actSkyCache[act];
  const oc = createOffscreen(512, 140);
  const c = oc.getContext('2d');

  if (act === 1) {
    // Smoky fiery industrial steel-foundry horizon
    const g = c.createLinearGradient(0, 0, 0, 140);
    g.addColorStop(0, '#0f1014');
    g.addColorStop(0.55, '#2b1b18');
    g.addColorStop(1, '#5c2614');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 140);
    // Distant smokestacks & industrial towers
    c.fillStyle = '#161316';
    const stacks = [32, 96, 178, 260, 340, 420, 472];
    for (const sx of stacks) {
      c.fillRect(sx, 48, 18, 92);
      c.fillRect(sx - 12, 82, 42, 58);
      // Furnace fire glow at stack top
      c.fillStyle = 'rgba(255,109,0,0.45)';
      c.beginPath(); c.arc(sx + 9, 46, 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#161316';
    }
  } else if (act === 2) {
    // Dark-red molten core furnace skybox with heatwave glow
    const g = c.createLinearGradient(0, 0, 0, 140);
    g.addColorStop(0, '#14060a');
    g.addColorStop(0.5, '#3b0d10');
    g.addColorStop(1, '#7c1d12');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 140);
    // Vertical glowing magma conduits in distance
    for (let x = 40; x < 512; x += 96) {
      c.fillStyle = '#1c0c10';
      c.fillRect(x - 14, 16, 28, 124);
      c.fillStyle = 'rgba(255,69,0,0.55)';
      c.fillRect(x - 4, 24, 8, 116);
    }
  } else {
    // Abyssal rift skybox with crimson-gold Gothic spires
    const g = c.createLinearGradient(0, 0, 0, 140);
    g.addColorStop(0, '#090412');
    g.addColorStop(0.5, '#240b24');
    g.addColorStop(1, '#4c1124');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 140);
    // Abyssal rift tear
    c.strokeStyle = 'rgba(244,63,94,0.65)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(140, 26); c.lineTo(220, 44); c.lineTo(280, 22); c.lineTo(360, 48);
    c.stroke();
    // Gothic cathedral spires
    c.fillStyle = '#140812';
    for (let x = 24; x < 512; x += 84) {
      c.beginPath();
      c.moveTo(x, 140); c.lineTo(x + 18, 34); c.lineTo(x + 36, 140);
      c.closePath();
      c.fill();
    }
  }

  actSkyCache[act] = oc;
  return oc;
};

export const drawActEnvironmentWalls = (ctx, worldW, worldH, stageObj, runTime) => {
  const act = getActNumber(stageObj);
  const wallTile = getActWallTile(act);
  const sky = getActSkyboxCanvas(act);

  // Top industrial skybox horizon strip above northern arena wall
  ctx.drawImage(sky, 0, -92, worldW, 96);

  // Tiled northern perimeter wall
  for (let x = 0; x < worldW; x += 128) {
    ctx.drawImage(wallTile, x, 0, Math.min(128, worldW - x), 42);
  }
  // Southern, western, eastern hazard/conduit border trim
  ctx.strokeStyle = act === 1 ? '#facc15' : act === 2 ? '#ff5722' : '#d97706';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, worldW - 8, worldH - 8);

  // Subtle pulsing additive wall accents for Act 2 lava / Act 3 runes
  if (act === 2) {
    const pulse = 0.25 + Math.sin(runTime * 4) * 0.1;
    drawGlowSprite(ctx, worldW * 0.25, 22, 68, '#ff4500', pulse, true);
    drawGlowSprite(ctx, worldW * 0.75, 22, 68, '#ff4500', pulse, true);
  } else if (act === 3) {
    const pulse = 0.24 + Math.sin(runTime * 3.5) * 0.1;
    drawGlowSprite(ctx, worldW * 0.5, 22, 82, '#f43f5e', pulse, true);
  }
};


/* ==================== v7 STAGE BACKDROP (bg images + ambient particles) & THEMED COVER ==================== */
const bgImgs = {}; const bgCache = {};
const getStageBg = (idx, w, h) => {
  const k = idx + 1;
  if (bgCache[k]) return bgCache[k];
  if (!bgImgs[k]) { const im = new Image(); im.src = `./assets/backgrounds/bg_${k}.jpeg`; bgImgs[k] = im; }
  const im = bgImgs[k];
  if (!im.complete || !im.naturalWidth) return null;
  const oc = document.createElement('canvas'); oc.width = w; oc.height = h;
  const c = oc.getContext('2d');
  const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
  c.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
  c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(0, 0, w, h); // keep gameplay readable
  bgCache[k] = oc; return oc;
};
// [color, kind] per stage id: 0 rise,1 drift-down(ember),2 bubble,3 arc,4 snow,5 void dust
const AMB = { 0:['#ffb347',0],5:['#ffb347',0],1:['#ff6a1a',0],7:['#ff6a1a',0],9:['#ff5a14',0],2:['#76ff03',2],3:['#a78bfa',3],6:['#bfeeff',4],10:['#c084fc',5],11:['#ffc83d',0] };
export const drawStageBackdrop = (ctx, st, w, h, t) => {
  if (!st || st.id == null || st.id > 11) return;
  const bg = getStageBg(st.id, w, h);
  if (bg) ctx.drawImage(bg, 0, 0);
  const a = AMB[st.id]; if (!a) return;
  const [col, kind] = a;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = col;
  for (let i = 0; i < 26; i++) {
    const sd = i * 97.13;
    const bx = (sd * 13.7) % w, ph = (t * (0.05 + (i % 5) * 0.02) + sd) % 1;
    let x = bx + Math.sin(t * 0.8 + i) * 18, y, r = 1.6 + (i % 3), al = 0.5 * Math.sin(ph * Math.PI);
    if (kind === 4) y = (ph * h * 1.0), x = bx + Math.sin(t + i) * 30;
    else if (kind === 3) { y = (sd * 7.3) % h; al = (Math.sin(t * 9 + i * 3) > 0.92) ? 0.8 : 0; r = 3; }
    else if (kind === 5) { y = (sd * 5.1) % h; al = 0.25 + 0.25 * Math.sin(t * 2 + i); r = 1.4; }
    else y = h - ph * h;
    if (al <= 0.02) continue;
    ctx.globalAlpha = al;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    if (kind === 3) { ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 24, y + 10); ctx.lineTo(x + 12, y + 18); ctx.lineTo(x + 40, y + 34); ctx.stroke(); }
    if (kind === 2) { ctx.globalAlpha = al * 0.6; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 6.283); ctx.stroke(); }
  }
  ctx.restore();
};

const PILLAR_KIND = ['box','lava','tank','box','stone','box','ice','lava','box','lava','void','stone'];
const drawThemedPillar = (ctx, p, id) => {
  const kind = PILLAR_KIND[id] || 'box';
  const x = p.x, w = p.w, S = 16, top = p.y - S, bh = p.h;
  const sy = top + bh; // side face top
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x + 8, top + 12, w + 6, bh + S);
  const pal = { box:['#6b5a2a','#3a3320','#facc15'], lava:['#2a1512','#120807','#ff5a14'], tank:['#1c3a22','#0d1f12','#76ff03'],
    stone:['#3b3228','#1c1712','#c9a24a'], ice:['#8fd8f0','#4c93b5','#e0f7ff'], void:['#3a2160','#1a0d33','#c084fc'] };
  const [topC, sideC, acc] = pal[kind === 'box' && id === 3 ? 'box' : kind];
  ctx.fillStyle = sideC; ctx.fillRect(x, sy, w, S);
  ctx.fillStyle = topC; ctx.fillRect(x, top, w, bh);
  if (kind === 'ice') { ctx.globalAlpha = 0.78; ctx.fillStyle = topC; ctx.fillRect(x, top, w, bh); ctx.globalAlpha = 1; }
  if (kind === 'box') {
    ctx.fillStyle = '#111';
    for (let sx = x; sx < x + w - 6; sx += 20) { ctx.beginPath(); ctx.moveTo(sx, sy + S); ctx.lineTo(sx + 10, sy + S); ctx.lineTo(sx + 18, sy); ctx.lineTo(sx + 8, sy); ctx.fill(); }
    ctx.fillStyle = acc; ctx.fillRect(x, sy, w, 3);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
    for (let sx = x + 12; sx < x + w - 6; sx += 14) { ctx.beginPath(); ctx.moveTo(sx, top + 4); ctx.lineTo(sx, top + bh - 4); ctx.stroke(); }
  } else if (kind === 'lava') {
    ctx.strokeStyle = acc; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(x + w * 0.2, top + 4); ctx.lineTo(x + w * 0.4, top + bh * 0.45); ctx.lineTo(x + w * 0.3, top + bh - 4);
    ctx.moveTo(x + w * 0.7, top + 6); ctx.lineTo(x + w * 0.6, top + bh * 0.6); ctx.lineTo(x + w * 0.8, top + bh - 5); ctx.stroke();
    ctx.fillStyle = acc; ctx.fillRect(x + w * 0.35, sy + 4, 4, S - 5); ctx.fillRect(x + w * 0.7, sy + 3, 3, S - 4);
  } else if (kind === 'tank') {
    ctx.fillStyle = '#76ff03'; ctx.globalAlpha = 0.5; ctx.fillRect(x + 6, top + 6, w - 12, bh - 12); ctx.globalAlpha = 1;
    ctx.fillStyle = '#d9ffb0'; ctx.beginPath(); ctx.arc(x + w * 0.3, top + bh * 0.4, 4, 0, 6.283); ctx.arc(x + w * 0.65, top + bh * 0.65, 3, 0, 6.283); ctx.fill();
  } else if (kind === 'stone') {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(x + 8, top + 8, w - 16, bh - 16);
    ctx.fillStyle = acc; ctx.fillRect(x + w / 2 - 2, top + 8, 4, bh - 16); ctx.fillRect(x + 8, top + bh / 2 - 2, w - 16, 4);
  } else if (kind === 'ice') {
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.moveTo(x + 6, top + bh - 6); ctx.lineTo(x + w * 0.4, top + 6); ctx.lineTo(x + w * 0.55, top + bh - 6); ctx.fill();
  } else if (kind === 'void') {
    ctx.fillStyle = acc; ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.moveTo(x + w / 2, top + 4); ctx.lineTo(x + w - 8, top + bh / 2); ctx.lineTo(x + w / 2, top + bh - 4); ctx.lineTo(x + 8, top + bh / 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  // metallic bevel highlight frame
  ctx.strokeStyle = acc; ctx.lineWidth = 2.2; ctx.strokeRect(x + 1.2, top + 1.2, w - 2.4, bh - 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 3, top + 3); ctx.lineTo(x + w - 3, top + 3); ctx.moveTo(x + 3, top + 3); ctx.lineTo(x + 3, top + bh - 3); ctx.stroke();
};

export const drawActPillar = (ctx, p, stageObj) => {
  if (stageObj && stageObj.id != null && stageObj.id <= 11) { drawThemedPillar(ctx, p, stageObj.id); return; }
  const act = getActNumber(stageObj);
  // High-contrast deep bottom drop shadow (no shadowBlur)
  ctx.fillStyle = 'rgba(0,0,0,0.62)';
  ctx.fillRect(p.x + 8, p.y + 10, p.w + 4, p.h + 4);

  // Front vertical 2.5D thickness bevel
  const fy = p.y + p.h - p.zH;
  ctx.fillStyle = act === 1 ? '#1f1c20' : act === 2 ? '#190e14' : '#1d0b16';
  ctx.fillRect(p.x, fy, p.w, p.zH);

  // Yellow-black hazard base strip on all obstacles for instant impassable readability
  ctx.fillStyle = '#facc15';
  ctx.fillRect(p.x + 2, fy + p.zH - 9, p.w - 4, 7);
  ctx.fillStyle = '#111114';
  for (let sx = p.x + 4; sx < p.x + p.w - 8; sx += 14) {
    ctx.fillRect(sx, fy + p.zH - 9, 7, 7);
  }

  // Act-specific pillar front accent
  if (act === 2) {
    ctx.fillStyle = '#ff4500';
    ctx.fillRect(p.x + p.w * 0.5 - 4, fy + 6, 8, Math.max(4, p.zH - 18));
  } else if (act === 3) {
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(p.x + p.w * 0.5 - 3, fy + 8, 6, Math.max(4, p.zH - 20));
  }

  // Top cap with bright metallic bevel border
  ctx.fillStyle = act === 1 ? '#3f383d' : act === 2 ? '#341e27' : '#3d192b';
  ctx.fillRect(p.x, p.y - p.zH, p.w, p.h);
  // Bright metallic highlight top/left edge
  ctx.strokeStyle = act === 1 ? '#fde047' : act === 2 ? '#fb923c' : '#facc15';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(p.x + 1.5, p.y - p.zH + 1.5, p.w - 3, p.h - 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x + 4, p.y - p.zH + 4);
  ctx.lineTo(p.x + p.w - 4, p.y - p.zH + 4);
  ctx.stroke();
};

/* ==================== PLAYER FOOT MICRO-BARS (HP + DASH CD) ==================== */
export const drawPlayerFootBars = (ctx, p) => {
  if (!p) return;
  const bw = 34;
  const bx = p.x - bw * 0.5;
  const by = p.y + 18;
  const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 4.5);
  ctx.fillStyle = hpRatio > 0.35 ? '#4ade80' : '#ff3b30';
  ctx.fillRect(bx, by, bw * hpRatio, 2.5);

  const dashCd = Math.max(0, p.dashCd || 0);
  const dashMax = Math.max(0.2, p.dashCdMax || 1.4);
  const dashRatio = Math.max(0, Math.min(1, 1 - dashCd / dashMax));
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(bx - 1, by + 4.5, bw + 2, 3.5);
  ctx.fillStyle = dashRatio >= 0.99 ? '#38bdf8' : '#94a3b8';
  ctx.fillRect(bx, by + 5, bw * dashRatio, 2);
};

/* ==================== OFF-SCREEN ENEMY & PORTAL EDGE ARROWS ==================== */
export const drawOffscreenArrows = (ctx, W, H, camX, camY, camZoom, enemies, portal) => {
  const pad = 26;
  const halfW = (W * 0.5) / camZoom;
  const halfH = (H * 0.5) / camZoom;
  const drawArrow = (wx, wy, col, size) => {
    const dx = wx - camX;
    const dy = wy - camY;
    if (Math.abs(dx) <= halfW - 16 && Math.abs(dy) <= halfH - 16) return;
    const ang = Math.atan2(dy, dx);
    const sx = W * 0.5 + Math.cos(ang) * (W * 0.5 - pad);
    const sy = H * 0.5 + Math.sin(ang) * (H * 0.5 - pad);
    const cx = Math.max(pad, Math.min(W - pad, sx));
    const cy = Math.max(pad + 44, Math.min(H - pad, sy));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, -size * 0.65);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.7, size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  if (portal && portal.active) {
    drawArrow(portal.x, portal.y, '#ffd000', 11);
  } else if (enemies && enemies.length) {
    const maxArrows = Math.min(enemies.length, 6);
    for (let i = 0; i < maxArrows; i++) {
      const e = enemies[i];
      if (e && e.hp > 0) drawArrow(e.x, e.y, '#ff2a55', 8.5);
    }
  }
};




