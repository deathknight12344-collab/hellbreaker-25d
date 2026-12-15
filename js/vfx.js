/* ==================== VFX, PARTICLES, SCREEN SHAKE & FLOOR TEXTURE CACHE ==================== */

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

  // Theme-specific floor accents
  c.strokeStyle = st.pal[2];
  c.lineWidth = 2;
  c.globalAlpha = 0.28;
  if (st.theme === 'lava' || st.theme === 'throne') {
    c.beginPath();
    c.moveTo(0, 64); c.lineTo(90, 95); c.lineTo(180, 50); c.lineTo(256, 64);
    c.moveTo(64, 0); c.lineTo(110, 140); c.lineTo(64, 256);
    c.stroke();
  } else if (st.theme === 'cryo') {
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(256, 256);
    c.moveTo(256, 0); c.lineTo(0, 256);
    c.stroke();
  } else if (st.theme === 'toxic') {
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.14;
    c.beginPath();
    c.arc(64, 64, 20, 0, Math.PI * 2);
    c.arc(192, 192, 16, 0, Math.PI * 2);
    c.fill();
  } else if (st.theme === 'orbital') {
    c.fillStyle = st.pal[2];
    c.globalAlpha = 0.22;
    for (let i = 0; i < 256; i += 32) c.fillRect(i, 124, 14, 6);
  } else {
    c.beginPath();
    c.moveTo(0, 128); c.lineTo(256, 128);
    c.moveTo(128, 0); c.lineTo(128, 256);
    c.stroke();
  }

  const pattern = ctx.createPattern(oc, 'repeat');
  floorCache[key] = pattern;
  return pattern;
};

export const Vfx = (() => {
  let particles = [];
  let texts = [];
  let decals = [];
  let beams = [];
  let portals = [];
  let shake = 0;

  const reset = () => {
    particles = [];
    texts = [];
    decals = [];
    beams = [];
    portals = [];
    shake = 0;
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

  const addText = (x, y, txt, col = '#fff', sz = 14) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (texts.length >= 24) texts.shift();
    texts.push({ x, y, txt, col, sz, vy: -48, life: 0.78 });
  };

  const addDecal = (x, y, col, r) => {
    decals.push({ x, y, col, r: Math.max(2, r) });
    if (decals.length > 36) decals.shift();
  };

  const addBurst = (x, y, col, n = 8, spd = 200) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const cnt = Math.min(n, 28);
    for (let i = 0; i < cnt; i++) {
      if (particles.length >= 120) break;
      const a = Math.random() * Math.PI * 2;
      const s = 35 + Math.random() * spd;
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        col,
        r: 2 + Math.random() * 3.0,
        life: 0.18 + Math.random() * 0.22
      });
    }
  };

  const addBeam = (x1, y1, x2, y2, col, w, life) => {
    beams.push({ x1, y1, x2, y2, col, w, life });
  };

  const addPortal = (x, y, life) => {
    portals.push({ x, y, life });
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
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      if ((p.life -= simDt) <= 0) particles.splice(i, 1);
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.y += t.vy * simDt;
      if ((t.life -= simDt) <= 0) texts.splice(i, 1);
    }
  };

  const renderDecals = (ctx) => {
    for (const d of decals) {
      ctx.fillStyle = d.col;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + 4, Math.max(1, d.r), Math.max(1, d.r * 0.65), 0, 0, Math.PI * 2);
      ctx.fill();
    }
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
      ctx.strokeStyle = bm.col;
      ctx.lineWidth = Math.max(1, bm.w * (bm.life * 2.5));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1, bm.w * 0.35 * (bm.life * 2.5));
      ctx.stroke();
    }
  };

  const renderParticlesAndTexts = (ctx) => {
    for (const p of particles) {
      ctx.fillStyle = p.col;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.beginPath();
      safeArc(ctx, p.x, p.y - 8, p.r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const t of texts) {
      ctx.font = `900 ${t.sz}px system-ui`;
      ctx.fillStyle = t.col;
      ctx.fillText(t.txt, t.x, t.y - 16);
    }
  };

  return {
    reset,
    addShake,
    setShake,
    decayShake,
    getShakeOffset,
    addText,
    addDecal,
    addBurst,
    addBeam,
    addPortal,
    updatePortals,
    updateBeams,
    updateParticlesAndTexts,
    renderDecals,
    renderPortals,
    renderBeams,
    renderParticlesAndTexts
  };
})();
