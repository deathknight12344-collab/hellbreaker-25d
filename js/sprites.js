/* Sprite pipeline: async queued load -> border flood-fill bg removal -> auto-trim -> one-time downsample cache.
   Until a sprite is ready (or if it fails) callers keep their existing procedural fallback. No shadowBlur. */
const VER = '?v=20261218';
const NAMES = [
  'hero_ghost', 'hero_berserker', 'hero_tactician',
  'mob_melee', 'mob_ranged', 'mob_elite', 'mob_epic', 'mob_hound',
  ...Array.from({ length: 12 }, (_, i) => `boss_${i + 1}`)
];
const cache = {};          // key -> { c: canvas, w, h }
const queue = [];
let started = false, busy = false;

// Default facing of the source art: 1 = faces right, -1 = faces left (flipped when needed to face the target)
export const flipDefault = { boss_2: -1, boss_6: -1, mob_hound: -1, boss_1: 1, boss_3: 1, boss_5: 1, boss_10: 1 };
export const drawScale = { boss_12: 1.45, boss_10: 1.25 };

const capFor = (k) => (k.startsWith('boss_') ? 256 : 160);

const isBg = (d, o) => {
  const r = d[o], g = d[o + 1], b = d[o + 2];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return d[o + 3] > 0 && mn >= 190 && (mx - mn) <= 34;   // bright + low saturation (white .. light-grey fake shadow)
};

const floodBorders = (img) => {
  const { width: w, height: h, data: d } = img;
  const seen = new Uint8Array(w * h), st = new Int32Array(w * h);
  let sp = 0;
  const push = (x, y) => {
    const i = y * w + x;
    if (seen[i] || !isBg(d, i * 4)) return;
    seen[i] = 1; st[sp++] = i;
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (sp > 0) {
    const i = st[--sp], x = i % w, y = (i / w) | 0;
    d[i * 4 + 3] = 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
};

// keep only the largest opaque connected component (kills isolated stray specks)
const keepLargest = (img) => {
  const { width: w, height: h, data: d } = img;
  const lab = new Int32Array(w * h), st = new Int32Array(w * h);
  let best = 0, bestN = 0, id = 0;
  for (let s = 0; s < w * h; s++) {
    if (lab[s] || d[s * 4 + 3] === 0) continue;
    id++; let sp = 0, n = 0; st[sp++] = s; lab[s] = id;
    while (sp > 0) {
      const i = st[--sp], x = i % w, y = (i / w) | 0; n++;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j >= 0 && !lab[j] && d[j * 4 + 3] !== 0) { lab[j] = id; st[sp++] = j; }
      }
    }
    if (n > bestN) { bestN = n; best = id; }
  }
  for (let i = 0; i < w * h; i++) if (lab[i] !== best) d[i * 4 + 3] = 0;
};

// source: Image or canvas region -> processed {c,w,h}
const process = (src, sx, sy, sw, sh, key, largestOnly) => {
  const oc = document.createElement('canvas');
  oc.width = sw; oc.height = sh;
  const octx = oc.getContext('2d', { willReadFrequently: true });
  octx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  const img = octx.getImageData(0, 0, sw, sh);
  floodBorders(img);
  if (largestOnly) keepLargest(img);
  // auto-trim
  const d = img.data;
  let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    if (d[(y * sw + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  octx.putImageData(img, 0, 0);
  const tw = x1 - x0 + 1, th = y1 - y0 + 1;
  const k = Math.min(1, capFor(key) / Math.max(tw, th));      // one-time downsample, aspect ratio preserved
  const w = Math.max(1, Math.round(tw * k)), h = Math.max(1, Math.round(th * k));
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const o = out.getContext('2d');
  o.imageSmoothingQuality = 'high';
  o.drawImage(oc, x0, y0, tw, th, 0, 0, w, h);
  return { c: out, w, h };
};

const handle = (name, im) => {
  if (name === 'boss_11') {                      // 2x2 council split, ~2% inset on each quadrant
    const W = im.naturalWidth, H = im.naturalHeight, hw = W / 2, hh = H / 2, ix = hw * 0.02, iy = hh * 0.02;
    for (let q = 0; q < 4; q++) {
      const qx = (q % 2) * hw + ix, qy = ((q / 2) | 0) * hh + iy;
      const r = process(im, Math.round(qx), Math.round(qy), Math.round(hw - ix * 2), Math.round(hh - iy * 2), 'boss_11', true);
      if (r) cache[`boss_11_${q}`] = r;
    }
    return;
  }
  const r = process(im, 0, 0, im.naturalWidth, im.naturalHeight, name, false);
  if (r) cache[name] = r;
};

const pump = () => {
  if (busy) return;
  const name = queue.shift();
  if (!name) return;
  busy = true;
  const im = new Image();
  im.onload = () => {
    setTimeout(() => {
      try { handle(name, im); } catch (e) { /* keep fallback */ }
      busy = false; setTimeout(pump, 0);
    }, 0);
  };
  im.onerror = () => { busy = false; setTimeout(pump, 0); };
  im.src = `./assets/sprites/${name}.png${VER}`;
};

export const initSprites = () => {
  if (started || typeof document === 'undefined') return;
  started = true;
  queue.push(...NAMES);
  pump();
};

export const getSprite = (key) => cache[key] || null;

// Bottom-center anchored draw: (x,y) is the legacy center (feet = y+10). Aspect ratio locked.
let tmpC = null;
export const drawSpriteKey = (ctx, key, x, y, size, dir = 1, opts = {}) => {
  const s = cache[key];
  if (!s) return false;
  const base = key.startsWith('boss_11_') ? 1 : (flipDefault[key] || 1);
  const k = (size * (drawScale[key] || 1)) / Math.max(s.w, s.h);
  const w = s.w * k, h = s.h * k;
  const t = performance.now() / 1000, ph = (x * 0.013 + y * 0.007);
  const mv = opts.moving !== false;
  const sy = mv ? 1 + Math.sin(t * 9 + ph) * 0.02 : 1 + Math.sin(t * 2.4 + ph) * 0.025;  // run bob / idle breathing
  const rot = mv ? Math.sin(t * 8 + ph) * 0.05 : 0;
  const lg = opts.lunge ? 1.1 : 1;
  const fy = y + 10;
  // soft ground shadow, offset up-left (light from lower-right)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(x - w * 0.1, fy - 2, w * 0.36, w * 0.12, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, fy);
  ctx.rotate(rot);
  ctx.scale((dir !== base ? -1 : 1) * lg, sy * lg);
  ctx.drawImage(s.c, -w / 2, -h, w, h);
  if (opts.flash) {                                 // white silhouette only (source-in on shared offscreen)
    if (!tmpC) tmpC = document.createElement('canvas');
    if (tmpC.width !== s.w || tmpC.height !== s.h) { tmpC.width = s.w; tmpC.height = s.h; }
    const tc = tmpC.getContext('2d');
    tc.globalCompositeOperation = 'source-over'; tc.clearRect(0, 0, s.w, s.h);
    tc.drawImage(s.c, 0, 0);
    tc.globalCompositeOperation = 'source-in'; tc.fillStyle = '#fff'; tc.fillRect(0, 0, s.w, s.h);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(tmpC, -w / 2, -h, w, h);
  }
  ctx.restore();
  return true;
};
