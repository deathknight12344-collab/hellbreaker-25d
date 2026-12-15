/* ==================== HELLBREAKER 2.5D v4.7 MAIN GAME ENGINE ==================== */
import {
  WORLD_W,
  WORLD_H,
  SAVE_KEY,
  ELEM_META,
  WEAPONS,
  STAGES,
  ENDLESS_ARENA,
  RUNES,
  ARMORY_DEFS,
  STYLE_TIERS,
  ENEMY_CONFIGS,
  createDefaultSave
} from './config.js';
import { AudioSys } from './audio.js';
import { Vfx, buildFloorCache, safeArc } from './vfx.js';
import {
  createBossEntity,
  interruptBossSkill,
  clearBossState,
  getBossConstructs,
  damageBossConstruct,
  triggerBossPhaseShift,
  updateBossAI,
  renderBossTelegraphs,
  renderBossConstructs,
  drawBespokeBoss
} from './bosses.js';

/* ==================== 1. SAVE STATE ==================== */
let save = createDefaultSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    const p = JSON.parse(raw);
    save = Object.assign(save, p);
    save.upg = Object.assign({ tier: 0, dmg: 0, spd: 0, cdr: 0, crit: 0 }, p.upg || {});
  }
} catch (e) {}
const saveNow = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };

let selStage = 0, difficulty = 0, autoFire = true, bossRushMode = false;

/* ==================== 2. CANVAS & THEMED FLOOR PATTERN ==================== */
const canvas = document.getElementById('gc');
const ctx = canvas.getContext('2d');
let W = window.innerWidth, H = window.innerHeight, DPR = Math.min(window.devicePixelRatio || 1, 1.5);
let floorPattern = null;

const resize = () => {
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
};
window.addEventListener('resize', resize);
resize();

/* ==================== 3. GAME STATE & SMOOTH CAMERA ==================== */
let state = 'hub'; // hub, play, rune, pause, result
let gameMode = 'campaign'; // 'campaign' | 'endless'
let stageObj = STAGES[0], act = 1, actKills = 0, actQuota = 45, stageCoins = 0, kills = 0, runTime = 0;
let endlessWave = 0, endlessBossTimer = 60, endlessBossKills = 0, pendingEndlessBoss = null;
let hitStop = 0, bossWarnTimer = 0, eventBannerTimer = 0, activeEvent = null, bossKillSeq = null;
let styleTier = 0, styleMeter = 0, barrelTimer = 5, altarTimer = 16, spawnTimer = 0;
let cam = { x: 0, y: 0 };
let player, enemies = [], bullets = [], eBullets = [], pickups = [];
let zones = [], pillars = [], barrels = [], mines = [], altar = null;
let runRunes = {};

const keys = {};
let joy = { active: false, id: null, sx: 0, sy: 0, cx: 0, cy: 0, dx: 0, dy: 0 };
let firing = false, mouse = { x: W / 2, y: H / 2, down: false, active: false };

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const toast = (msg) => {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200);
};
const showBanner = (txt, dur = 3.2) => {
  const el = document.getElementById('eventBanner');
  el.textContent = txt; el.classList.remove('hidden');
  eventBannerTimer = dur;
};
const getUnlockedWeapons = () => save.allUnlock ? WEAPONS.map(w => w.id) : save.unlocked;
const getCdrMult = () => Math.max(0.45, (1 - save.upg.cdr * 0.06) * (runRunes.cdr ? 0.8 : 1));
const getDmgMult = () => (1 + save.upg.dmg * 0.12) * (runRunes.dmg ? 1.22 : 1);
const getShredMult = () => (runRunes.shred ? 1.45 : 1);
const getStyle = () => STYLE_TIERS[styleTier];

const addStyle = (pts) => {
  styleMeter += pts;
  if (styleMeter >= 100 && styleTier < 5) {
    styleMeter = Math.min(99, styleMeter - 100);
    styleTier++;
    const el = document.getElementById('styleRank');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  if (styleTier === 5) styleMeter = Math.min(100, styleMeter);
  AudioSys.setTempoBoost(styleTier >= 5 ? 1.22 : styleTier >= 4 ? 1.12 : 1.0);
};

const startGame = (mode, idx = 0) => {
  AudioSys.init();
  gameMode = mode;
  stageObj = mode === 'endless' ? ENDLESS_ARENA : STAGES[idx];
  if (mode === 'campaign') selStage = idx;
  floorPattern = buildFloorCache(ctx, stageObj);
  pillars = stageObj.obs.map(o => ({ x: o[0], y: o[1], w: o[2], h: o[3], zH: 38 }));
  const maxHp = 120 + save.upg.tier * 25;
  player = {
    x: WORLD_W / 2, y: WORLD_H - 200, r: 18, vx: 0, vy: 0, ang: -Math.PI / 2,
    hp: maxHp, maxHp, wIdx: getUnlockedWeapons()[0] || 0, quickDrawTimer: 0,
    fireCd: 0, dashCd: 0, dashMax: 1.8, dashTime: 0, invuln: 0, grazeCd: 0,
    sub1Cd: 0, sub1Max: 4.0, sub2Cd: 0, sub2Max: 12.0, ultCd: 8.0, ultMax: 40.0,
    ovTime: 0, berserk: 0, muzzle: 0, webSlow: 0, afterimages: [], inAltar: false
  };
  cam.x = Math.max(0, Math.min(WORLD_W - W, player.x - W / 2));
  cam.y = Math.max(0, Math.min(WORLD_H - H, player.y - H / 2));
  joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;

  enemies = []; bullets = []; eBullets = []; pickups = [];
  zones = []; barrels = []; mines = []; altar = null;
  Vfx.reset();
  Vfx.initAmbient(stageObj.theme, W, H);
  runRunes = {}; act = 1; actKills = 0; actQuota = 45; stageCoins = 0; kills = 0; runTime = 0;
  endlessWave = 0; endlessBossTimer = 60; endlessBossKills = 0; pendingEndlessBoss = null;
  hitStop = 0; bossWarnTimer = 0; activeEvent = null; eventBannerTimer = 0; bossKillSeq = null;
  styleTier = 0; styleMeter = 0; barrelTimer = 4; altarTimer = 14; spawnTimer = 0;
  state = 'play';

  document.getElementById('hubOverlay').classList.add('hidden');
  document.getElementById('resultOverlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('bossBarWrap').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  renderWeaponBar();
  spawnBarrel(); spawnBarrel();

  // Boss Rush Direct Trial Mode!
  if (mode === 'campaign' && bossRushMode) {
    act = 4; updateActLabel();
    bossWarnTimer = 1.6;
    document.getElementById('bossWarnTitle').textContent = '⚠ BOSS WARNING ⚠';
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！（弱點：${stageObj.weakTxt}）`;
    document.getElementById('bossWarning').classList.remove('hidden');
    AudioSys.sfx('siren');
  } else {
    updateActLabel();
    spawnPortalPack(10);
    AudioSys.setTempoBoost(1.0);
    const battleTracks = [1, 3, 4, 5, 1, 4, 3, 5];
    AudioSys.setTrack(mode === 'endless' ? 3 : (battleTracks[stageObj.id] ?? 1));
  }
};

/* ==================== 4. SPAWNER, EVENTS & EPIC BOSS ==================== */
const updateActLabel = () => {
  if (gameMode === 'endless') {
    document.getElementById('actTxt').textContent = `無盡煉獄 ｜ 擊殺 ${kills} ｜ 魔王 ${endlessBossKills}`;
  } else {
    const labels = ['', '階段 1/4 前哨壓境', '階段 2/4 戰場突變', '階段 3/4 菁英門神', '階段 4/4 史詩魔王'];
    document.getElementById('actTxt').textContent = labels[act] || '';
  }
};

const spawnEnemy = (type, x, y, customBossStage = null) => {
  const dMult = difficulty ? 1.6 : 1;
  const sMult = gameMode === 'endless' ? (1 + endlessWave * 0.25 + runTime / 240) : (1 + stageObj.id * 0.16);
  const elemState = { aura: null, auraT: 0, reactCd: 0 };

  if (type === 'boss') {
    const bStage = customBossStage || stageObj;
    enemies.push(createBossEntity(bStage, sMult, dMult, difficulty));
    document.getElementById('bossBarWrap').classList.remove('hidden');
    document.getElementById('shieldWrap').classList.remove('hidden');
    document.getElementById('bossName').textContent = `☠️ ${bStage.boss}（弱點：${bStage.weakTxt}）`;
    AudioSys.setTrack(2);
    return;
  }
  if (type === 'miniboss') {
    const hp = Math.round(1450 * sMult * dMult);
    enemies.push({
      type: 'miniboss', name: `${stageObj.name}・菁英門神`, x: WORLD_W / 2, y: 230, r: 36,
      hp, maxHp: hp, spd: 112, col: '#ff9100', atkCd: 1.45, slow: 0, stunMob: 0, flash: 0, ang: 0, ...elemState
    });
    document.getElementById('bossBarWrap').classList.remove('hidden');
    document.getElementById('shieldWrap').classList.add('hidden');
    document.getElementById('bossName').textContent = `🔥 菁英門神（擊破進入魔王戰）`;
    document.getElementById('bossX').textContent = 'MINI';
    return;
  }
  const cfg = ENEMY_CONFIGS[type];
  const hp = Math.round(cfg.hp * sMult * dMult);
  enemies.push({
    type, x, y, r: cfg.r, hp, maxHp: hp, spd: cfg.spd * (difficulty ? 1.12 : 1),
    col: cfg.col, atkCd: 1.0 + Math.random(), slow: 0, stunMob: 0, flash: 0, ang: 0,
    life: type === 'golden' ? 18 : 999, ...elemState
  });
};

const spawnPortalPack = (count) => {
  const n = Math.min(8, Math.max(1, count));
  const a = Math.random() * Math.PI * 2, d = 360 + Math.random() * 240;
  const px = Math.max(90, Math.min(WORLD_W - 90, player.x + Math.cos(a) * d));
  const py = Math.max(90, Math.min(WORLD_H - 90, player.y + Math.sin(a) * d));
  Vfx.addPortal(px, py, 1.1);
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    let t = 'swarmer';
    if (r < 0.16) t = 'bomber';
    else if (r < 0.30) t = 'shield';
    else if (r < 0.48) t = 'artillery';
    spawnEnemy(t, px + (Math.random() - 0.5) * 64, py + (Math.random() - 0.5) * 64);
  }
};

const spawnBarrel = () => {
  if (barrels.length >= 4) return;
  barrels.push({ x: 180 + Math.random() * (WORLD_W - 360), y: 180 + Math.random() * (WORLD_H - 360), r: 18, hp: 28, maxHp: 28 });
};

const triggerAct2Event = () => {
  const ev = Math.floor(Math.random() * 4);
  const ex = 280 + Math.random() * (WORLD_W - 560), ey = 240 + Math.random() * (WORLD_H - 480);
  AudioSys.sfx('siren');
  if (ev === 0) {
    activeEvent = { type: 'orbital', x: ex, y: ey, r: 74, prog: 0, maxProg: 9.0 };
    showBanner('⚡ 戰場突變：軌道充能艙！停留圈內 9秒完成充能！', 4.5);
  } else if (ev === 1) {
    spawnEnemy('golden', ex, ey);
    activeEvent = { type: 'golden', x: ex, y: ey };
    showBanner('💰 戰場突變：黃金寶藏惡魔！18秒內擊殺奪取巨額魂幣！', 4.5);
  } else if (ev === 2) {
    activeEvent = { type: 'rift', x: ex, y: ey, r: 42, hp: 420, maxHp: 420, spawnCd: 2.4 };
    showBanner('🌀 戰場突變：深淵裂隙入侵！摧毀裂隙核心！', 4.5);
  } else {
    activeEvent = { type: 'berserk', x: ex, y: ey, r: 36, timer: 20 };
    Vfx.addBurst(ex, ey, '#ff3d00', 18, 240);
    showBanner('🔥 戰場突變：空投狂暴核心！拾取獲得 12秒射速狂飆！', 4.5);
  }
};

const advanceAct = (nextAct) => {
  act = nextAct; actKills = 0; updateActLabel();
  if (act === 2) {
    actQuota = 60; openRuneChoice(); triggerAct2Event();
  } else if (act === 3) {
    actQuota = 1; openRuneChoice(); spawnEnemy('miniboss');
    showBanner('🔥 階段 3/4：菁英門神降臨！', 3.5);
  } else if (act === 4) {
    openRuneChoice();
    enemies = []; eBullets = []; activeEvent = null;
    bossWarnTimer = 2.0;
    document.getElementById('bossWarnTitle').textContent = '⚠ BOSS WARNING ⚠';
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！（弱點：${stageObj.weakTxt}）`;
    document.getElementById('bossWarning').classList.remove('hidden');
    AudioSys.sfx('siren');
  }
};

/* ==================== 5. FOUR-TIER SKILLS & QUICK-DRAW ==================== */
const findNearestEnemy = (maxD = 820) => {
  let best = null, bd = maxD;
  for (const e of enemies) {
    if (e.dying) continue;
    const d = Math.hypot(e.x - player.x, e.y - player.y);
    if (d < bd) { bd = d; best = e; }
  }
  const boss = enemies.find(e => e.type === 'boss' && !e.dying);
  if (boss) {
    for (const c of getBossConstructs(boss)) {
      if (c.kind === 'icePillar') continue;
      const d = Math.hypot(c.x - player.x, c.y - player.y);
      if (d < bd) { bd = d; best = c; }
    }
  }
  if (activeEvent && activeEvent.type === 'rift') {
    const d = Math.hypot(activeEvent.x - player.x, activeEvent.y - player.y);
    if (d < bd) best = activeEvent;
  }
  return best;
};

const switchWeapon = (idx) => {
  if (!player || player.wIdx === idx) return;
  player.wIdx = idx;
  player.quickDrawTimer = 2.0;
  AudioSys.sfx('swap'); addStyle(5);
  Vfx.addText(player.x, player.y - 34, '⚡快拔 +35%!', '#ffe600', 15);
  Vfx.addBurst(player.x, player.y, '#ffd000', 8, 150);
  renderWeaponBar();
};

const cycleWeapon = () => {
  const unlocked = getUnlockedWeapons();
  if (unlocked.length <= 1) { toast('解鎖更多武器（或至軍械庫點全解鎖）即可觸發快拔連攜！'); return; }
  const curPos = unlocked.indexOf(player.wIdx);
  switchWeapon(unlocked[(curPos + 1) % unlocked.length]);
};

const firePrimary = () => {
  if (bullets.length >= 150) return;
  const w = WEAPONS[player.wIdx];
  const ov = player.ovTime > 0;
  const hpRatio = player.hp / Math.max(1, player.maxHp);
  const bloodBonus = runRunes.bloodRage ? (1 - hpRatio) * 0.6 : 0;
  const rofBonus = 1 + getStyle().rof + bloodBonus + (player.inAltar ? 0.5 : 0);
  const rofMult = (runRunes.rof ? 0.75 : 1) * (player.berserk > 0 ? 0.58 : 1) * (ov ? 0.72 : 1) / rofBonus;
  player.fireCd = Math.max(0.055, w.cd * rofMult);
  player.muzzle = 0.06;
  const qdMult = player.quickDrawTimer > 0 ? 1.35 : 1.0;
  const dmg = w.dmg * getDmgMult() * (ov ? 1.42 : 1) * qdMult;
  const count = (ov && w.id === 0 ? 8 : w.pellets) + (ov && w.id !== 0 && w.pellets === 1 ? 1 : 0);
  AudioSys.sfx('shoot', w.id);
  Vfx.addShake(w.id === 0 || w.id === 4 || w.id === 5 || w.id === 7 ? 3.5 : 1.2);
  const shellCol = (w.id === 0 || w.id === 5) ? '#facc15' : (ov ? '#ffe600' : w.col);
  Vfx.addShell(player.x, player.y, player.ang, shellCol, w.id === 0 ? 2 : 1);

  for (let i = 0; i < count; i++) {
    const spread = (ov && count > 1 ? Math.max(0.18, w.spread * 1.2) : w.spread);
    const ang = player.ang + (Math.random() - 0.5) * spread;
    bullets.push({
      x: player.x + Math.cos(player.ang) * 24, y: player.y + Math.sin(player.ang) * 24,
      vx: Math.cos(ang) * w.spd, vy: Math.sin(ang) * w.spd,
      dmg, col: ov ? '#ffe600' : w.col, wId: w.id, elem: w.elem, src: 'pri', ov,
      r: w.bfg ? (ov ? 20 : 15) : (w.pierce ? (ov ? 9 : 6) : 5),
      life: w.range / w.spd,
      pierce: (w.pierce || (ov && (w.id === 1 || w.id === 2 || w.id === 4)) ? 8 : 0),
      bounces: runRunes.ricochet ? 2 : 0,
      blast: w.blast || (ov && w.id === 0 ? 55 : 0),
      slow: w.slow || 0, pool: w.pool, bfg: w.bfg, kb: w.kb || 0, hitSet: new Set()
    });
  }
};

const doDash = () => {
  if (player.dashCd > 0) return;
  player.dashTime = 0.16; player.invuln = 0.25;
  player.dashMax = 1.8 * getCdrMult(); player.dashCd = player.dashMax;
  AudioSys.sfx('dash');
  if (runRunes.dashMine) mines.push({ x: player.x, y: player.y, t: 0.75, r: 120, dmg: 135 * getDmgMult() });
  const kbX = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const kbY = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const dx = joy.active ? joy.dx : kbX;
  const dy = joy.active ? joy.dy : kbY;
  const ang = (Math.hypot(dx, dy) > 0.1) ? Math.atan2(dy, dx) : player.ang;
  player.vx = Math.cos(ang) * 820; player.vy = Math.sin(ang) * 820;
  Vfx.addBurst(player.x, player.y, '#00e5ff', 8, 150);
};

const fireSub1Volley = () => {
  const count = 5, dmg = 44 * getDmgMult();
  Vfx.addBurst(player.x, player.y, '#ff9100', 12, 200);
  for (const e of [...enemies]) {
    if (Math.hypot(e.x - player.x, e.y - player.y) < 125) damageEnemy(e, dmg * 0.7, -1, 'sub1', 1.6, null, null, 'fire');
  }
  for (let i = 0; i < count; i++) {
    const a = player.ang + ((i - (count - 1) / 2) * 0.25);
    bullets.push({
      x: player.x, y: player.y, vx: Math.cos(a) * 530, vy: Math.sin(a) * 530,
      dmg, col: '#ff9100', wId: -1, elem: 'fire', src: 'sub1', r: 6.5, life: 1.8,
      homing: true, blast: 65, pierce: 0, bounces: 0, hitSet: new Set()
    });
  }
};

const doSub1 = () => {
  if (player.sub1Cd > 0) return;
  player.sub1Max = 4.0 * getCdrMult(); player.sub1Cd = player.sub1Max;
  AudioSys.sfx('sub1'); Vfx.addShake(5.0); addStyle(8);
  fireSub1Volley();
};

const doSub2 = () => {
  if (player.sub2Cd > 0) return;
  player.sub2Max = 12.0 * getCdrMult(); player.sub2Cd = player.sub2Max;
  AudioSys.sfx('sub2'); Vfx.addShake(10); addStyle(14);
  Vfx.triggerChromatic(0.12, 0.95);
  const dmg = 165 * getDmgMult();
  const tx = player.x + Math.cos(player.ang) * 780, ty = player.y + Math.sin(player.ang) * 780;
  Vfx.addBeam(player.x, player.y, tx, ty, '#c47aff', 22, 0.28);
  Vfx.addShockwave(player.x, player.y, 82, '#00e5ff', { lineWidth: 4, life: 0.24, innerRing: false });
  let detX = player.x + Math.cos(player.ang) * 380, detY = player.y + Math.sin(player.ang) * 380;
  for (const e of [...enemies]) {
    if (pointToSegDist(e.x, e.y, player.x, player.y, tx, ty) < e.r + 24) {
      detX = e.x; detY = e.y; e.slow = 1.4;
      damageEnemy(e, dmg, -1, 'sub2', 3.4, null, null, 'volt');
    }
  }
  const bossForSub2 = enemies.find(e => e.type === 'boss' && !e.dying);
  if (bossForSub2) {
    for (const c of [...getBossConstructs(bossForSub2)]) {
      if (pointToSegDist(c.x, c.y, player.x, player.y, tx, ty) < c.r + 24) {
        detX = c.x; detY = c.y;
        damageBossConstruct(bossForSub2, c, dmg, bossConstructHooks);
      }
    }
  }
  Vfx.addShockwave(detX, detY, 175, '#c47aff', { lineWidth: 6.5, life: 0.36 });
  Vfx.addExplosionGlow(detX, detY, '#c47aff', 180, 0.32);
  explodeAt(detX, detY, 138, dmg * 0.65, -1, 'sub2', 2.6, 'volt');
  if (runRunes.dualSub) fireSub1Volley();
};

const doUlt = () => {
  if (player.ultCd > 0) return;
  player.ultMax = 40.0 * getCdrMult(); player.ultCd = player.ultMax;
  player.ovTime = 5.0;
  AudioSys.sfx('ult'); Vfx.setShake(16); addStyle(20);
  Vfx.triggerChromatic(0.12, 1.25);
  Vfx.triggerScreenFlash('#fff4b8', 0.14, 0.28);
  showBanner('☄️ 軌道煉獄殲滅砲＋5秒主武覺醒超載！', 3.0);
  const dmg = 260 * getDmgMult();
  const boss = enemies.find(e => e.type === 'boss');
  if (boss) boss._ultDmgTaken = 0;
  for (let k = 0; k < 6; k++) {
    const tgt = enemies[k % Math.max(1, enemies.length)];
    const bx = tgt ? tgt.x + (Math.random() - 0.5) * 40 : player.x + (Math.random() - 0.5) * 420;
    const by = tgt ? tgt.y + (Math.random() - 0.5) * 40 : player.y + (Math.random() - 0.5) * 320;
    Vfx.addBeam(bx, by - 650, bx, by, '#ffe600', 36, 0.45);
    Vfx.addShockwave(bx, by, 185, '#ffe600', { lineWidth: 6, life: 0.38 });
    Vfx.addExplosionGlow(bx, by, '#ffe600', 195, 0.36);
    explodeAt(bx, by, 145, dmg, -1, 'ult', 2.2, 'fire');
  }
};

const pointToSegDist = (px, py, x1, y1, x2, y2) => {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 < 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
};

/* ==================== 6. ELEMENTAL REACTIONS & BOSS DAMAGE ==================== */
const applyElementAndReact = (e, elem, baseDmg) => {
  if (!elem || e.hp <= 0) return;
  const effElem = elem === 'void' ? (['fire','volt','ice','toxic'][Math.floor(Math.random() * 4)]) : elem;
  if (e.aura && e.aura !== effElem && e.reactCd <= 0) {
    const pair = [e.aura, effElem].sort().join('+');
    let reacted = false;
    if (pair === 'fire+ice') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(24);
      Vfx.addBurst(e.x, e.y, '#7ce8ff', 18, 260);
      Vfx.addText(e.x, e.y - 44, '💎 碎冰重擊！', '#7ce8ff', 17);
      damageEnemy(e, baseDmg * 2.8, -1, 'combo', 3.2);
      explodeAt(e.x, e.y, 120, baseDmg * 1.4, -1, 'combo', 2.0);
    } else if (pair === 'toxic+volt') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(24);
      Vfx.addBurst(e.x, e.y, '#76ff03', 20, 280);
      Vfx.addText(e.x, e.y - 44, '☣️ 毒氣引爆！', '#76ff03', 17);
      explodeAt(e.x, e.y, 175, baseDmg * 2.1, -1, 'combo', 2.4);
    } else if (pair === 'fire+volt') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(22);
      Vfx.addBurst(e.x, e.y, '#ffe600', 18, 280);
      Vfx.addText(e.x, e.y - 44, '⚡ 超載震爆！', '#ffe600', 17);
      for (const ne of [...enemies]) {
        if (Math.hypot(ne.x - e.x, ne.y - e.y) < 155) {
          if (ne.type !== 'boss') ne.stunMob = Math.max(ne.stunMob || 0, 0.8);
          damageEnemy(ne, baseDmg * 1.8, -1, 'combo', 2.5);
        }
      }
    }
    if (reacted) return;
  }
  e.aura = effElem; e.auraT = 5.0;
};

const safePushPlayer = (bx, by, distAmt) => {
  const dx = player.x - bx, dy = player.y - by;
  const d = Math.max(0.001, Math.hypot(dx, dy));
  player.x = Math.max(40, Math.min(WORLD_W - 40, player.x + (dx / d) * distAmt));
  player.y = Math.max(40, Math.min(WORLD_H - 40, player.y + (dy / d) * distAmt));
};

const bossPhaseHooks = {
  clearEnemyBullets: () => { eBullets = []; },
  setHitStop: (v) => { hitStop = v; },
  safePushPlayer,
  showBanner
};

const triggerBossShieldBreak = (e) => {
  if (!e || e.type !== 'boss' || e.dying || e.isStunned) return;
  e.shield = 0;
  e.isStunned = true;
  e.stunTimer = 4.0;
  interruptBossSkill(e);
  hitStop = 0.035; // Micro non-blocking hitStop strictly for Boss Shield Break
  Vfx.setShake(14); AudioSys.sfx('break'); addStyle(25);
  Vfx.addBurst(e.x, e.y, '#ffe600', 24, 300);
  Vfx.addDebris(e.x, e.y, '#e2e8f0', 10, 1.35);
  Vfx.addShockwave(e.x, e.y, 230, '#ffe600', { lineWidth: 8, life: 0.42, useRawDt: true });
  Vfx.addShockwave(e.x, e.y, 160, '#ffffff', { lineWidth: 5, life: 0.32, useRawDt: true });
  Vfx.addExplosionGlow(e.x, e.y, '#ffe600', 220, 0.35, true);
  Vfx.triggerChromatic(0.12, 1.15);
  Vfx.triggerScreenFlash('#ffffff', 0.12, 0.32);
  Vfx.addText(e.x, e.y - 54, '💥 破防暈眩！傷害 1.8x', '#ffe600', 18);
};

const bossConstructHooks = {
  addStyle,
  triggerBossShieldBreak,
  damageEnemy: (...args) => damageEnemy(...args)
};

const startBossKillSequence = (b, src) => {
  if (!b || b.dying || bossKillSeq) return;
  b.hp = 0;
  b.dying = true;
  clearBossState(b);
  b.isStunned = false;
  b.phaseInvulnTimer = 0;
  eBullets = [];
  hitStop = 0;
  player.invuln = Math.max(player.invuln, 2.2);

  bossKillSeq = {
    boss: b,
    timer: 1.5,
    duration: 1.5,
    boomCd: 0.04,
    boomCount: 0,
    finalBlastDone: false,
    src
  };

  Vfx.setShake(18);
  Vfx.triggerScreenFlash('#ffffff', 0.22, 0.55);
  Vfx.triggerChromatic(0.12, 1.3);
  Vfx.addShockwave(b.x, b.y, 260, '#ffffff', { lineWidth: 8, life: 0.52, useRawDt: true });
  Vfx.addShockwave(b.x, b.y, 195, b.col || '#ffe600', { lineWidth: 5, life: 0.44, useRawDt: true });
  Vfx.addExplosionGlow(b.x, b.y, '#ffffff', 220, 0.45, true);
  Vfx.addDebris(b.x, b.y, b.col || '#ff4d1a', 10, 1.4);
  AudioSys.sfx('break');
  AudioSys.sfx('ult');
  showBanner(`💥 史詩斬殺：${b.name}！`, 1.7);
};

const damageEnemy = (e, dmg, wId, src, shieldMult = 1.0, hitX = null, hitY = null, elem = null) => {
  if (!e || e.hp <= 0 || e.dying || !Number.isFinite(dmg)) return;
  if (e.type === 'boss' && e.phaseInvulnTimer > 0) { Vfx.addText(e.x, e.y - 42, '霸體無敵！', '#ff9100', 14); return; }

  if (e.type === 'shield' && src === 'pri' && hitX !== null) {
    const angToHit = Math.atan2(hitY - e.y, hitX - e.x);
    let diff = Math.abs(angToHit - e.ang);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < 1.15) {
      dmg *= 0.35; Vfx.addText(e.x, e.y - 24, '格擋', '#94a3b8', 11); Vfx.addBurst(hitX, hitY, '#e2e8f0', 3, 100);
    }
  }

  let weak = false, crit = false;
  if (e.type === 'boss' && wId >= 0 && (wId === e.weak || (e.weak >= 0 && WEAPONS[wId].elem === WEAPONS[e.weak].elem))) {
    dmg *= 2.0; shieldMult *= 2.2; weak = true; addStyle(3);
  }
  const bloodCrit = runRunes.bloodRage ? (1 - player.hp / Math.max(1, player.maxHp)) * 0.6 : 0;
  if (Math.random() < 0.08 + save.upg.crit * 0.05 + bloodCrit) { dmg *= 1.75; crit = true; }

  if (e.type === 'boss' && src === 'ult') {
    dmg *= 0.45;
    const cap = e.maxHp * 0.18;
    const rem = Math.max(0, cap - (e._ultDmgTaken || 0));
    dmg = Math.min(dmg, rem);
    e._ultDmgTaken = (e._ultDmgTaken || 0) + dmg;
    if (dmg <= 1) return;
  }

  if (e.type === 'boss') {
    if (!e.isStunned && e.shield > 0) {
      const shDmg = dmg * shieldMult * getShredMult() * (src === 'pri' && !weak ? 0.55 : 1.25);
      e.shield = Math.max(0, e.shield - shDmg);
      if (src === 'pri' && !weak) dmg *= 0.6;
      if (e.shield <= 0) {
        triggerBossShieldBreak(e);
      }
    } else if (e.isStunned) {
      dmg *= 1.8;
    }
    const nextHp = e.hp - dmg, t66 = e.maxHp * 0.667, t33 = e.maxHp * 0.333;
    if (e.phase === 3 && nextHp <= t66) {
      e.hp = t66;
      Vfx.addShockwave(e.x, e.y, 240, '#ff2a00', { lineWidth: 7, life: 0.42, useRawDt: true });
      Vfx.addExplosionGlow(e.x, e.y, '#ff2a00', 220, 0.38, true);
      triggerBossPhaseShift(e, 2, bossPhaseHooks);
      return;
    }
    if (e.phase === 2 && nextHp <= t33) {
      e.hp = t33;
      Vfx.addShockwave(e.x, e.y, 260, '#ff1744', { lineWidth: 7.5, life: 0.44, useRawDt: true });
      Vfx.addExplosionGlow(e.x, e.y, '#ff1744', 240, 0.4, true);
      triggerBossPhaseShift(e, 1, bossPhaseHooks);
      return;
    }
  }

  e.hp -= dmg; e.flash = 0.07;
  if (src === 'pri' && player.ultCd > 0) player.ultCd = Math.max(0, player.ultCd - 0.15);

  if (weak) Vfx.addText(e.x, e.y - 30, `弱點 2x! ${Math.round(dmg)}`, '#00e5ff', 15);
  else if (e.type === 'boss' && e.isStunned) Vfx.addText(e.x, e.y - 30, `破防 1.8x! ${Math.round(dmg)}`, '#ffe600', 15);
  else if (crit) Vfx.addText(e.x, e.y - 24, `暴擊! ${Math.round(dmg)}`, '#ffe600', 13);
  else if (e.type === 'boss' || e.type === 'miniboss') Vfx.addText(e.x + (Math.random() - 0.5) * 18, e.y - 22, `${Math.round(dmg)}`, '#fff', 12);

  if (elem && src !== 'combo' && e.hp > 0) applyElementAndReact(e, elem, dmg);
  if (e.hp <= 0) {
    if (e.type === 'boss') startBossKillSequence(e, src);
    else killEnemy(e, src);
  }
};

const killEnemy = (e, src) => {
  const idx = enemies.indexOf(e);
  if (idx === -1) return;
  enemies.splice(idx, 1);
  kills++; actKills++; addStyle(e.type === 'miniboss' ? 35 : e.type === 'shield' ? 12 : 7);
  const isScorch = e.type === 'bomber' || e.type === 'boss';
  Vfx.addDecal(e.x, e.y, isScorch ? 'rgba(28,16,14,0.52)' : 'rgba(135,14,22,0.38)', e.r * 0.95, isScorch ? 'scorch' : 'blood');
  Vfx.addBurst(e.x, e.y, e.col, e.type === 'boss' ? 28 : 8, e.type === 'boss' ? 320 : 190);
  Vfx.addDebris(e.x, e.y, e.col, e.type === 'boss' ? 14 : e.type === 'miniboss' ? 12 : e.type === 'shield' ? 8 : 5, e.type === 'miniboss' || e.type === 'boss' ? 1.35 : 1.0);
  Vfx.addExplosionGlow(e.x, e.y, e.col, Math.max(36, e.r * 2.4), 0.18);

  if (e.type === 'bomber') {
    AudioSys.sfx('boom'); Vfx.addText(e.x, e.y - 26, '連鎖爆破!', '#ff6d00', 15);
    explodeAt(e.x, e.y, 125, 110 * getDmgMult(), -1, 'chain', 1.8, 'fire');
  }
  if (src === 'sub1' && runRunes.chainSub1) {
    explodeAt(e.x, e.y, 95, 75 * getDmgMult(), -1, 'chain', 1.4, 'fire');
  }

  const coinMult = (difficulty ? 1.6 : 1) * (1 + getStyle().coin);
  const cVal = Math.round((e.type === 'golden' ? 130 : e.type === 'boss' ? 240 : e.type === 'miniboss' ? 80 : e.type === 'shield' ? 14 : 5) * coinMult);
  pickups.push({ x: e.x, y: e.y, type: 'coin', val: cVal, life: 15 });

  if (src === 'sub1' || Math.random() < 0.1 || e.type === 'miniboss' || e.type === 'boss') {
    pickups.push({ x: e.x + 14, y: e.y, type: 'hp', val: e.type === 'boss' ? 40 : src === 'sub1' ? 16 : 22, life: 15 });
  }
  if (e.type === 'golden') {
    activeEvent = null; addStyle(30);
    for (let k = 0; k < 5; k++) pickups.push({ x: e.x + (Math.random() - 0.5) * 60, y: e.y + (Math.random() - 0.5) * 60, type: 'coin', val: 25, life: 15 });
    showBanner('💰 擊殺黃金寶藏惡魔！爆出巨額魂幣！', 3);
  }
  if (e.type === 'miniboss') {
    document.getElementById('bossBarWrap').classList.add('hidden');
    player.ultCd = Math.max(0, player.ultCd - player.ultMax * 0.5);
    advanceAct(4);
  }
  if (e.type === 'boss') {
    document.getElementById('bossBarWrap').classList.add('hidden');
    if (gameMode === 'endless') {
      endlessBossKills++;
      stageCoins += 180 + endlessWave * 40;
      for (let k = 0; k < 3; k++) pickups.push({ x: e.x + (Math.random() - 0.5) * 70, y: e.y + (Math.random() - 0.5) * 70, type: 'hp', val: 30, life: 15 });
      showBanner(`🔥 無盡魔王討伐成功！獲得惡魔符文三選一！`, 3.5);
      AudioSys.setTrack(3); openRuneChoice();
    } else {
      finishStage(true);
    }
  }
};

const explodeAt = (x, y, r, dmg, wId, src, shieldMult = 1.2, elem = null) => {
  const glowCol = src === 'sub2' ? '#c47aff' : elem === 'toxic' ? '#76ff03' : '#ff6a00';
  Vfx.addShake(7.5);
  Vfx.addDecal(x, y, 'rgba(20,15,15,0.44)', r * 0.38, 'scorch');
  Vfx.addBurst(x, y, glowCol, 12, 230);
  Vfx.addExplosionGlow(x, y, glowCol, r * 1.25, 0.28);
  for (const e of [...enemies]) if (Math.hypot(e.x - x, e.y - y) < r + e.r) damageEnemy(e, dmg, wId, src, shieldMult, null, null, elem);
  const bossForExp = enemies.find(e => e.type === 'boss' && !e.dying);
  if (bossForExp) {
    for (const c of [...getBossConstructs(bossForExp)]) {
      if (Math.hypot(c.x - x, c.y - y) < r + c.r) damageBossConstruct(bossForExp, c, dmg, bossConstructHooks);
    }
  }
  for (let i = barrels.length - 1; i >= 0; i--) {
    if (Math.hypot(barrels[i].x - x, barrels[i].y - y) < r + barrels[i].r) detonateBarrel(i);
  }
};

const detonateBarrel = (idx) => {
  const b = barrels[idx]; if (!b) return;
  barrels.splice(idx, 1);
  AudioSys.sfx('barrel'); addStyle(16);
  Vfx.addShockwave(b.x, b.y, 200, '#ff6a00', { lineWidth: 7, life: 0.38 });
  Vfx.addDebris(b.x, b.y, '#ef5350', 8, 1.2);
  Vfx.addExplosionGlow(b.x, b.y, '#ff5722', 200, 0.35);
  Vfx.triggerChromatic(0.12, 0.9);
  Vfx.addText(b.x, b.y - 26, '🛢️ 連鎖爆破!', '#ff5722', 16);
  explodeAt(b.x, b.y, 175, 220 * getDmgMult(), -1, 'barrel', 3.6, 'fire');
};

const hitPlayer = (dmg) => {
  if (bossKillSeq) return;
  const red = 1 - save.upg.tier * 0.06;
  const d = Math.max(4, Math.round(dmg * red * (difficulty ? 1.25 : 1)));
  player.invuln = 0.48; Vfx.setShake(8.5); player.hp -= d;
  if (styleTier > 0) { styleTier--; styleMeter = 40; AudioSys.setTempoBoost(styleTier >= 4 ? 1.12 : 1.0); }
  Vfx.addBurst(player.x, player.y, '#ff1744', 9, 170);
  if (player.hp <= 0) { player.hp = 0; finishStage(false); }
};

const openRuneChoice = () => {
  state = 'rune';
  const golds = RUNES.filter(r => r.gold && !runRunes[r.id]).sort(() => Math.random() - 0.5);
  const stds = RUNES.filter(r => !r.gold).sort(() => Math.random() - 0.5);
  const pool = [...golds.slice(0, 2), ...stds.slice(0, 3)].slice(0, 3).sort(() => Math.random() - 0.5);
  const grid = document.getElementById('runeGrid');
  grid.innerHTML = pool.map(r => `
    <div class="rune-card ${r.gold ? 'golden' : ''}" data-id="${r.id}">
      ${r.gold ? '<div class="r-tag">★ 質變符文</div>' : ''}
      <div class="r-ico">${r.ico}</div><div class="r-name">${r.name}</div><div class="r-desc">${r.desc}</div>
    </div>`).join('');
  grid.querySelectorAll('.rune-card').forEach(el => el.onclick = () => {
    const id = el.dataset.id; runRunes[id] = true;
    if (id === 'armor') { player.maxHp += 50; player.hp = Math.min(player.maxHp, player.hp + 50); }
    if (id === 'med') { player.hp = player.maxHp; player.ultCd = Math.max(0, player.ultCd - 15); }
    AudioSys.sfx('rune');
    document.getElementById('runeOverlay').classList.add('hidden');
    state = 'play';
    toast(`已啟用符文：${RUNES.find(x => x.id === id).name}`);
  });
  document.getElementById('runeOverlay').classList.remove('hidden');
};

const finishStage = (win) => {
  state = 'result'; AudioSys.setTempoBoost(1.0); AudioSys.setTrack(0);
  if (gameMode === 'endless') {
    const isNewTime = runTime > save.endlessBestTime;
    const isNewKills = kills > save.endlessBestKills;
    if (isNewTime) save.endlessBestTime = Math.floor(runTime);
    if (isNewKills) save.endlessBestKills = kills;
    const bonus = Math.round(runTime * 1.5 + endlessBossKills * 120);
    const totalCoins = stageCoins + bonus;
    save.coins += totalCoins; saveNow();
    document.getElementById('resTitle').textContent = '🔥 無盡煉獄結算';
    document.getElementById('resRank').textContent = getStyle().name;
    document.getElementById('resBody').innerHTML = `
      存活時間：<b>${fmtTime(runTime)}</b> ${isNewTime ? '<span style="color:#ffd000">★新紀錄!</span>' : ''}<br>
      總擊殺數：<b>${kills}</b> ${isNewKills ? '<span style="color:#ffd000">★新紀錄!</span>' : ''}<br>
      討伐強化魔王：<b>${endlessBossKills} 隻</b> ｜ 獲得魂幣：<b>🪙 ${totalCoins}</b>`;
    document.getElementById('resultOverlay').classList.remove('hidden');
    return;
  }

  const mult = difficulty ? 1.6 : 1;
  const bonus = win ? Math.round((140 + stageObj.id * 45) * mult) : 0;
  const totalCoins = stageCoins + bonus;
  save.coins += totalCoins;
  let unlockMsg = '';
  const rank = !win ? 'F' : (player.hp / Math.max(1, player.maxHp) > 0.65 ? 'S' : player.hp / Math.max(1, player.maxHp) > 0.35 ? 'A' : 'B');
  if (win) {
    save.cleared[stageObj.id] = rank;
    if (stageObj.rewardW >= 0 && !save.unlocked.includes(stageObj.rewardW)) {
      save.unlocked.push(stageObj.rewardW);
      unlockMsg = `<br><b style="color:#00e5ff">🔓 解鎖魔王武器：${WEAPONS[stageObj.rewardW].name}！</b>`;
    }
  }
  saveNow();
  document.getElementById('resTitle').textContent = win ? '🔥 史詩魔王討伐成功！' : '💀 獵手隕落';
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resBody').innerHTML = `關卡：${stageObj.name} ｜ 時間：${fmtTime(runTime)}<br>擊殺數：${kills} ｜ 最高評級：${getStyle().name} ｜ 魂幣：🪙 ${totalCoins}${unlockMsg}`;
  document.getElementById('resultOverlay').classList.remove('hidden');
};

/* ==================== 7. SILKY-SMOOTH SEPARATE-AXIS MOVEMENT & UPDATE ==================== */
// Separate X/Y Axis Circle-vs-AABB Wall-Sliding Collision (Zero Snagging!)
const moveWithWallSlide = (ent, dx, dy) => {
  // 1. Move X and resolve X collisions
  ent.x = Math.max(ent.r + 22, Math.min(WORLD_W - ent.r - 22, ent.x + dx));
  for (const p of pillars) {
    const cx = Math.max(p.x, Math.min(ent.x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(ent.y, p.y + p.h));
    const ox = ent.x - cx, oy = ent.y - cy, d2 = ox * ox + oy * oy;
    if (d2 < ent.r * ent.r) {
      if (Math.abs(ox) > 0.0001) {
        const push = Math.sqrt(Math.max(0, ent.r * ent.r - oy * oy)) - Math.abs(ox);
        ent.x += (ox > 0 ? push : -push);
      } else {
        ent.x = ent.x < p.x + p.w * 0.5 ? p.x - ent.r : p.x + p.w + ent.r;
      }
    }
  }
  // 2. Move Y and resolve Y collisions
  ent.y = Math.max(ent.r + 22, Math.min(WORLD_H - ent.r - 22, ent.y + dy));
  for (const p of pillars) {
    const cx = Math.max(p.x, Math.min(ent.x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(ent.y, p.y + p.h));
    const ox = ent.x - cx, oy = ent.y - cy, d2 = ox * ox + oy * oy;
    if (d2 < ent.r * ent.r) {
      if (Math.abs(oy) > 0.0001) {
        const push = Math.sqrt(Math.max(0, ent.r * ent.r - ox * ox)) - Math.abs(oy);
        ent.y += (oy > 0 ? push : -push);
      } else {
        ent.y = ent.y < p.y + p.h * 0.5 ? p.y - ent.r : p.y + p.h + ent.r;
      }
    }
  }
};

const update = (rawDt) => {
  if (state !== 'play') return;

  // Screen-space VFX (shake, 0.12s chromatic flash, white flash, rawDt shockwaves) ALWAYS tick on rawDt
  Vfx.updateScreenFx(rawDt);

  // Micro hitStop ticks strictly via rawDt (max 0.035s, never freezes)
  if (hitStop > 0) {
    hitStop = Math.max(0, hitStop - rawDt);
    return;
  }

  // True 0.25x slow-motion during 1.5s Boss Finisher while countdown uses strict rawDt (never stalls!)
  const simDt = bossKillSeq ? rawDt * 0.25 : rawDt;
  runTime += simDt;
  if (eventBannerTimer > 0) { eventBannerTimer -= rawDt; if (eventBannerTimer <= 0) document.getElementById('eventBanner').classList.add('hidden'); }

  if (bossKillSeq) {
    const b = bossKillSeq.boss;
    b.flash = 0.08;
    bossKillSeq.timer -= rawDt;
    bossKillSeq.boomCd -= rawDt;

    if (bossKillSeq.boomCd <= 0 && bossKillSeq.timer > 0.22) {
      bossKillSeq.boomCd = 0.17;
      bossKillSeq.boomCount++;
      const bx = b.x + (Math.random() - 0.5) * 116;
      const by = b.y + (Math.random() - 0.5) * 96;
      const blastCol = bossKillSeq.boomCount % 2 === 0 ? '#ffe600' : (b.col || '#ff4d1a');
      AudioSys.sfx(bossKillSeq.boomCount % 2 === 0 ? 'boom' : 'sub2');
      Vfx.addShake(14 + Math.min(8, bossKillSeq.boomCount * 1.2));
      Vfx.addBurst(bx, by, blastCol, 16, 290);
      Vfx.addDebris(bx, by, b.col || '#ff4d1a', 6, 1.35);
      Vfx.addDecal(bx, by, 'rgba(18,12,12,0.52)', 22 + Math.random() * 18, 'scorch');
      Vfx.addShockwave(bx, by, 150 + Math.random() * 70, blastCol, { lineWidth: 5.5, life: 0.36, useRawDt: true });
      Vfx.addExplosionGlow(bx, by, '#ffaa44', 155, 0.28, true);
      Vfx.triggerScreenFlash('#ffffff', 0.1, 0.26);
    }

    if (bossKillSeq.timer <= 0.22 && !bossKillSeq.finalBlastDone) {
      bossKillSeq.finalBlastDone = true;
      AudioSys.sfx('ult');
      AudioSys.sfx('boom');
      Vfx.setShake(24);
      Vfx.triggerScreenFlash('#ffffff', 0.38, 0.88);
      Vfx.triggerChromatic(0.14, 1.5);
      Vfx.addShockwave(b.x, b.y, 420, '#ffffff', { lineWidth: 12, life: 0.5, useRawDt: true });
      Vfx.addShockwave(b.x, b.y, 310, '#ffe600', { lineWidth: 7, life: 0.44, useRawDt: true });
      Vfx.addShockwave(b.x, b.y, 220, b.col || '#ff3d00', { lineWidth: 5, life: 0.38, useRawDt: true });
      Vfx.addBurst(b.x, b.y, '#ffe600', 28, 380);
      Vfx.addDebris(b.x, b.y, b.col || '#ff4d1a', 16, 1.6);
      Vfx.addExplosionGlow(b.x, b.y, '#ffffff', 320, 0.45, true);
      Vfx.addDecal(b.x, b.y, 'rgba(15,10,10,0.62)', 62, 'scorch');
    }

    if (bossKillSeq.timer <= 0) {
      const seq = bossKillSeq;
      bossKillSeq = null;
      killEnemy(seq.boss, seq.src);
      updateHUD();
      return;
    }
  }

  // Style Meter Decay
  if (styleMeter > 0 || styleTier > 0) {
    styleMeter -= (6 + styleTier * 2.5) * simDt;
    if (styleMeter < 0) {
      if (styleTier > 0) { styleTier--; styleMeter = 75; AudioSys.setTempoBoost(styleTier >= 4 ? 1.12 : 1.0); }
      else styleMeter = 0;
    }
  }

  if (bossWarnTimer > 0) {
    bossWarnTimer -= rawDt;
    Vfx.updateAmbient(rawDt, stageObj.theme, W, H, 0, 0);
    if (bossWarnTimer <= 0) {
      document.getElementById('bossWarning').classList.add('hidden');
      if (gameMode === 'endless' && pendingEndlessBoss) {
        spawnEnemy('boss', WORLD_W / 2, 260, pendingEndlessBoss);
        pendingEndlessBoss = null;
      } else {
        spawnEnemy('boss');
      }
    }
    updateHUD(); return;
  }

  // Arena Gimmicks
  barrelTimer -= simDt;
  if (barrelTimer <= 0) { barrelTimer = 14; spawnBarrel(); }
  altarTimer -= simDt;
  if (altarTimer <= 0 && !altar) {
    altar = { x: 260 + Math.random() * (WORLD_W - 520), y: 240 + Math.random() * (WORLD_H - 480), r: 74, life: 15 };
    altarTimer = 28;
    showBanner('✨ 過載狂暴圓陣已降臨！站入獲得 +50% 射速！', 3.0);
  }
  if (altar) {
    altar.life -= simDt;
    player.inAltar = Math.hypot(player.x - altar.x, player.y - altar.y) < altar.r;
    if (altar.life <= 0) { altar = null; player.inAltar = false; }
  }

  // Spawner Logic (Endless vs Campaign)
  if (!bossKillSeq && gameMode === 'endless') {
    const targetDensity = Math.min(34, 20 + Math.floor(runTime / 25) * 2);
    spawnTimer -= simDt;
    if (enemies.length < targetDensity && spawnTimer <= 0) {
      spawnTimer = 1.3;
      spawnPortalPack(Math.min(7, targetDensity - enemies.length + 2));
    }
    const hasBoss = enemies.some(e => e.type === 'boss');
    if (!hasBoss) {
      endlessBossTimer -= simDt;
      if (endlessBossTimer <= 0) {
        endlessBossTimer = 60; endlessWave++;
        pendingEndlessBoss = STAGES[Math.floor(Math.random() * STAGES.length)];
        bossWarnTimer = 2.0;
        document.getElementById('bossWarnTitle').textContent = '⚠ 煉獄魔王空降 ⚠';
        document.getElementById('bossWarnSub').textContent = `無盡第 ${endlessWave} 波：${pendingEndlessBoss.boss} 降臨！`;
        document.getElementById('bossWarning').classList.remove('hidden');
        AudioSys.sfx('siren');
      }
    }
  } else if (!bossKillSeq && act <= 3) {
    const targetDensity = difficulty ? 32 : 22;
    spawnTimer -= simDt;
    if (enemies.length < targetDensity && spawnTimer <= 0) {
      spawnTimer = 1.4;
      spawnPortalPack(Math.min(7, targetDensity - enemies.length + 2));
    }
    if (act === 1 && actKills >= actQuota) advanceAct(2);
    else if (act === 2 && actKills >= actQuota && (!activeEvent || activeEvent.type === 'berserk')) advanceAct(3);
  }

  // Player Timers & Silky Frame-Rate Independent Velocity Smoothing
  if (player.fireCd > 0) player.fireCd -= simDt;
  if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - simDt);
  if (player.sub1Cd > 0) player.sub1Cd = Math.max(0, player.sub1Cd - simDt);
  if (player.sub2Cd > 0) player.sub2Cd = Math.max(0, player.sub2Cd - simDt);
  if (player.ultCd > 0) player.ultCd = Math.max(0, player.ultCd - simDt);
  if (player.quickDrawTimer > 0) player.quickDrawTimer = Math.max(0, player.quickDrawTimer - simDt);
  if (player.invuln > 0) player.invuln -= simDt;
  if (player.grazeCd > 0) player.grazeCd -= simDt;
  if (player.muzzle > 0) player.muzzle -= simDt;
  if (player.ovTime > 0) player.ovTime = Math.max(0, player.ovTime - simDt);
  if (player.berserk > 0) player.berserk = Math.max(0, player.berserk - simDt);
  if (player.webSlow > 0) player.webSlow = Math.max(0, player.webSlow - simDt);

  if (player.dashTime > 0) {
    player.dashTime -= simDt;
    player.afterimages.push({ x: player.x, y: player.y, life: 0.16 });
  } else {
    const kbX = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const kbY = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    let mx = joy.active ? joy.dx : kbX;
    let my = joy.active ? joy.dy : kbY;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const spd = 278 * (1 + save.upg.spd * 0.06 + getStyle().spd) * (player.berserk > 0 ? 1.25 : 1) * (player.ovTime > 0 ? 1.12 : 1) * (player.webSlow > 0 ? 0.48 : 1);
    const smooth = 1 - Math.exp(-18 * rawDt);
    player.vx += (mx * spd - player.vx) * smooth;
    player.vy += (my * spd - player.vy) * smooth;
  }
  moveWithWallSlide(player, player.vx * simDt, player.vy * simDt);

  // Smooth Frame-Rate Independent Camera Follow + Parallax Ambient Particles
  const prevCamX = cam.x, prevCamY = cam.y;
  const targetCamX = Math.max(0, Math.min(WORLD_W - W, player.x - W / 2));
  const targetCamY = Math.max(0, Math.min(WORLD_H - H, player.y - H / 2));
  const camLerp = 1 - Math.exp(-10 * rawDt);
  cam.x += (targetCamX - cam.x) * camLerp;
  cam.y += (targetCamY - cam.y) * camLerp;
  Vfx.updateAmbient(simDt, stageObj.theme, W, H, cam.x - prevCamX, cam.y - prevCamY);

  player.afterimages = player.afterimages.filter(a => (a.life -= simDt) > 0);
  Vfx.updatePortals(simDt);

  // Semi-Auto Aim (never affects 360-degree movement direction)
  const target = findNearestEnemy();
  let desiredAng = player.ang;
  if (target) desiredAng = Math.atan2(target.y - player.y, target.x - player.x);
  else if (mouse.active) desiredAng = Math.atan2(mouse.y + cam.y - player.y, mouse.x + cam.x - player.x);
  else if (Math.hypot(player.vx, player.vy) > 15) desiredAng = Math.atan2(player.vy, player.vx);
  let angDiff = desiredAng - player.ang;
  while (angDiff > Math.PI) angDiff -= Math.PI * 2;
  while (angDiff < -Math.PI) angDiff += Math.PI * 2;
  player.ang += angDiff * (1 - Math.exp(-22 * rawDt));

  if (!bossKillSeq && (firing || mouse.down || keys.Space || (autoFire && target)) && player.fireCd <= 0) firePrimary();

  // Mines
  for (let i = mines.length - 1; i >= 0; i--) {
    mines[i].t -= simDt;
    if (mines[i].t <= 0) { AudioSys.sfx('boom'); explodeAt(mines[i].x, mines[i].y, mines[i].r, mines[i].dmg, -1, 'mine', 2.0, 'fire'); mines.splice(i, 1); }
  }

  // Active Event
  if (activeEvent && activeEvent.type !== 'golden') {
    if (activeEvent.timer !== undefined) { activeEvent.timer -= simDt; if (activeEvent.timer <= 0) activeEvent = null; }
    if (activeEvent && activeEvent.type === 'rift') {
      activeEvent.spawnCd -= simDt;
      if (activeEvent.spawnCd <= 0 && enemies.length < 34) { activeEvent.spawnCd = 2.8; spawnEnemy('swarmer', activeEvent.x, activeEvent.y); }
    } else if (activeEvent && activeEvent.type === 'berserk' && Math.hypot(player.x - activeEvent.x, player.y - activeEvent.y) < activeEvent.r + player.r) {
      player.berserk = 12; AudioSys.sfx('rune'); showBanner('🔥 狂暴核心啟動！12秒極速射擊！', 3); activeEvent = null;
    } else if (activeEvent && activeEvent.type === 'orbital') {
      if (Math.hypot(player.x - activeEvent.x, player.y - activeEvent.y) < activeEvent.r) {
        activeEvent.prog += simDt;
        if (activeEvent.prog >= activeEvent.maxProg) {
          stageCoins += 100; player.hp = player.maxHp; player.ultCd = 0; AudioSys.sfx('rune');
          Vfx.addBurst(activeEvent.x, activeEvent.y, '#00e5ff', 22, 300);
          showBanner('⚡ 軌道充能完成！滿血＋大絕就緒＋100魂幣！', 3.5); activeEvent = null;
        }
      }
    }
  }

  // Bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; b.life -= simDt;
    if (b.homing && enemies.length) {
      const t = enemies.find(e => !e.dying);
      if (t) {
        const ta = Math.atan2(t.y - b.y, t.x - b.x), spd = Math.hypot(b.vx, b.vy);
        b.vx = b.vx * 0.86 + Math.cos(ta) * spd * 0.14; b.vy = b.vy * 0.86 + Math.sin(ta) * spd * 0.14;
      }
    }
    b.x += b.vx * simDt; b.y += b.vy * simDt;
    if (b.bfg) {
      for (const e of [...enemies]) if (!e.dying && Math.hypot(e.x - b.x, e.y - b.y) < (b.ov ? 210 : 140) && Math.random() < 0.25) damageEnemy(e, b.dmg * 0.22, 7, 'pri', 1.2, null, null, 'void');
    }
    let hitWall = false;
    for (const p of pillars) if (b.x > p.x && b.x < p.x + p.w && b.y > p.y && b.y < p.y + p.h) hitWall = true;
    if (hitWall || b.life <= 0) {
      if (b.blast) explodeAt(b.x, b.y, b.blast, b.dmg * 0.8, b.wId, b.src, b.src === 'sub1' ? 1.8 : 1.1, b.elem);
      if (b.pool) zones.push({ x: b.x, y: b.y, r: b.ov ? 110 : 68, dmg: b.dmg * 0.55, life: 3.2, tick: 0, hostile: false });
      bullets.splice(i, 1); continue;
    }
    let hitBarrel = false;
    for (let bi = barrels.length - 1; bi >= 0; bi--) {
      if (Math.hypot(b.x - barrels[bi].x, b.y - barrels[bi].y) < barrels[bi].r + b.r) {
        barrels[bi].hp -= b.dmg; Vfx.addBurst(b.x, b.y, '#ff9100', 4, 120);
        if (barrels[bi].hp <= 0) detonateBarrel(bi);
        if (b.pierce <= 0) { bullets.splice(i, 1); hitBarrel = true; }
        break;
      }
    }
    if (hitBarrel) continue;

    if (activeEvent && activeEvent.type === 'rift' && Math.hypot(b.x - activeEvent.x, b.y - activeEvent.y) < activeEvent.r + b.r) {
      activeEvent.hp -= b.dmg; Vfx.addBurst(b.x, b.y, '#e040fb', 4, 120);
      if (b.pierce <= 0) bullets.splice(i, 1); else b.pierce--;
      if (activeEvent.hp <= 0) {
        Vfx.addBurst(activeEvent.x, activeEvent.y, '#e040fb', 24, 300);
        stageCoins += 90; player.hp = player.maxHp; activeEvent = null;
        showBanner('🌀 深淵裂隙已摧毀！獲得 90魂幣＋滿血！', 3.5);
      }
      continue;
    }
    const bossForBullet = enemies.find(e => e.type === 'boss' && !e.dying);
    let hitConstruct = false;
    if (bossForBullet) {
      for (const c of [...getBossConstructs(bossForBullet)]) {
        if (b.hitSet.has(c)) continue;
        if (Math.hypot(b.x - c.x, b.y - c.y) < c.r + b.r) {
          b.hitSet.add(c);
          damageBossConstruct(bossForBullet, c, b.dmg, bossConstructHooks);
          Vfx.addBurst(b.x, b.y, b.col, 3, 120);
          if (b.blast) explodeAt(b.x, b.y, b.blast, b.dmg * 0.65, b.wId, b.src, b.src === 'sub1' ? 1.6 : 1.1, b.elem);
          if (b.pierce > 0) b.pierce--; else { bullets.splice(i, 1); hitConstruct = true; break; }
        }
      }
    }
    if (hitConstruct) continue;
    for (const e of [...enemies]) {
      if (e.dying || b.hitSet.has(e)) continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r) {
        b.hitSet.add(e);
        if (b.slow) e.slow = b.slow;
        if (b.kb && e.type !== 'boss' && e.type !== 'miniboss') {
          const a = Math.atan2(e.y - b.y, e.x - b.x);
          moveWithWallSlide(e, Math.cos(a) * b.kb * 0.14, Math.sin(a) * b.kb * 0.14);
        }
        damageEnemy(e, b.dmg, b.wId, b.src, b.src === 'sub1' ? 1.8 : 1.0, b.x, b.y, b.elem);
        Vfx.addBurst(b.x, b.y, b.col, 3, 120);
        if (b.blast) explodeAt(b.x, b.y, b.blast, b.dmg * 0.65, b.wId, b.src, b.src === 'sub1' ? 1.6 : 1.1, b.elem);
        if (b.pool) zones.push({ x: b.x, y: b.y, r: b.ov ? 110 : 68, dmg: b.dmg * 0.55, life: 3.2, tick: 0, hostile: false });

        if (b.bounces > 0) {
          const next = enemies.find(ne => !ne.dying && !b.hitSet.has(ne) && Math.hypot(ne.x - e.x, ne.y - e.y) < 280);
          if (next) {
            b.bounces--;
            const spd = Math.hypot(b.vx, b.vy), na = Math.atan2(next.y - b.y, next.x - b.x);
            b.vx = Math.cos(na) * spd; b.vy = Math.sin(na) * spd; b.dmg *= 0.82;
            break;
          }
        }
        if (b.pierce > 0) b.pierce--; else { bullets.splice(i, 1); break; }
      }
    }
  }

  // Zones & Beams
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i]; z.life -= simDt; z.tick -= simDt;
    if (z.tick <= 0) {
      z.tick = 0.3;
      if (z.hostile) {
        if (Math.hypot(player.x - z.x, player.y - z.y) < z.r && player.invuln <= 0) hitPlayer(12);
      } else {
        for (const e of [...enemies]) if (!e.dying && Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r) damageEnemy(e, z.dmg, 3, 'pri', 1.0, null, null, 'toxic');
      }
    }
    if (z.life <= 0) zones.splice(i, 1);
  }
  Vfx.updateBeams(simDt);

  // Enemies AI
  const bossAiHooks = {
    player,
    enemies,
    eBullets,
    zones,
    clearEnemyBullets: () => { eBullets = []; },
    spawnEnemy,
    moveWithWallSlide,
    pointToSegDist,
    hitPlayer,
    safePushPlayer,
    showBanner,
    addStyle,
    damageEnemy,
    triggerBossShieldBreak,
    applyBossPull: (fx, fy) => { if (player.dashTime <= 0 && !bossKillSeq) moveWithWallSlide(player, fx, fy); }
  };

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dying) continue;
    if (e.flash > 0) e.flash -= simDt;
    if (e.slow > 0) e.slow -= simDt;
    if (e.stunMob > 0) { e.stunMob -= simDt; continue; }
    if (e.reactCd > 0) e.reactCd -= simDt;
    if (e.auraT > 0) { e.auraT -= simDt; if (e.auraT <= 0) e.aura = null; }

    const spd = e.spd * (e.slow > 0 ? 0.5 : 1);
    const dx = player.x - e.x, dy = player.y - e.y, d = Math.max(0.001, Math.hypot(dx, dy));
    e.ang = Math.atan2(dy, dx);

    if (e.type === 'boss') {
      const skipContact = updateBossAI(e, rawDt, simDt, dx, dy, d, spd, runTime, bossAiHooks);
      if (skipContact) continue;
    } else if (e.type === 'miniboss') {
      moveWithWallSlide(e, (dx / d) * spd * 0.75 * simDt, (dy / d) * spd * 0.75 * simDt);
      e.atkCd -= simDt;
      if (e.atkCd <= 0) {
        e.atkCd = 1.55;
        for (let k = -2; k <= 2; k++) {
          const a = e.ang + k * 0.22;
          eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 295, vy: Math.sin(a) * 295, r: 7, dmg: 15, col: '#ff9100', life: 3.0 });
        }
      }
    } else if (e.type === 'golden') {
      e.life -= simDt;
      moveWithWallSlide(e, -(dx / d) * spd * simDt, -(dy / d) * spd * simDt);
      if (Math.random() < 0.05) pickups.push({ x: e.x, y: e.y, type: 'coin', val: 8, life: 12 });
      if (e.life <= 0) { enemies.splice(i, 1); activeEvent = null; continue; }
    } else {
      if (e.type === 'artillery' && d < 260) moveWithWallSlide(e, -(dx / d) * spd * 0.4 * simDt, -(dy / d) * spd * 0.4 * simDt);
      else moveWithWallSlide(e, (dx / d) * spd * simDt, (dy / d) * spd * simDt);
      if (e.type === 'artillery') {
        e.atkCd -= simDt;
        if (e.atkCd <= 0) {
          e.atkCd = 2.0;
          eBullets.push({ x: e.x, y: e.y, vx: Math.cos(e.ang) * 265, vy: Math.sin(e.ang) * 265, r: 6, dmg: 12, col: '#ff5252', life: 2.8 });
        }
      }
    }
    if (d < e.r + player.r && player.invuln <= 0 && e.type !== 'golden') hitPlayer(e.type === 'boss' ? 24 : e.type === 'bomber' ? 22 : 14);
  }

  // Enemy Bullets + Graze
  for (let i = eBullets.length - 1; i >= 0; i--) {
    const b = eBullets[i]; b.x += b.vx * simDt; b.y += b.vy * simDt; b.life -= simDt;
    if (b.life <= 0) { eBullets.splice(i, 1); continue; }
    const d = Math.hypot(b.x - player.x, b.y - player.y);
    if (player.invuln > 0 && d < b.r + player.r + 36 && player.grazeCd <= 0) {
      player.grazeCd = 0.45; AudioSys.sfx('graze'); addStyle(22);
      Vfx.addText(player.x, player.y - 32, '✨ 極限擦彈!', '#00e5ff', 15);
      if (runRunes.grazeHeal) {
        player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.05);
        player.ultCd = Math.max(0, player.ultCd - 2.0);
      }
    } else if (d < b.r + player.r && player.invuln <= 0) {
      hitPlayer(b.dmg); eBullets.splice(i, 1);
    }
  }

  // Pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.life -= simDt;
    const d = Math.hypot(player.x - p.x, player.y - p.y);
    if (d < 165) { p.x += (player.x - p.x) * 7.5 * simDt; p.y += (player.y - p.y) * 7.5 * simDt; }
    if (d < player.r + 14) {
      if (p.type === 'coin') { stageCoins += p.val; AudioSys.sfx('coin'); }
      else { player.hp = Math.min(player.maxHp, player.hp + p.val); Vfx.addText(player.x, player.y - 22, `+${p.val} HP`, '#4ade80', 13); }
      pickups.splice(i, 1); continue;
    }
    if (p.life <= 0) pickups.splice(i, 1);
  }

  Vfx.updateParticlesAndTexts(simDt);
  updateHUD();
};

const setBtnCd = (id, cd, max) => {
  const el = document.getElementById(id);
  const sw = el.querySelector('.cd-sweep'), num = el.querySelector('.cd-num');
  if (cd > 0.05) {
    sw.style.background = `conic-gradient(rgba(0,0,0,0.75) ${(cd / Math.max(0.1, max)) * 360}deg, transparent 0deg)`;
    num.textContent = cd >= 10 ? Math.ceil(cd) : cd.toFixed(1);
    el.classList.remove('ready');
  } else {
    sw.style.background = 'none'; num.textContent = ''; el.classList.add('ready');
  }
};

const updateHUD = () => {
  document.getElementById('hpFill').style.width = (player.hp / Math.max(1, player.maxHp) * 100) + '%';
  document.getElementById('hpTxt').textContent = Math.ceil(player.hp);
  document.getElementById('ovFill').style.width = (player.ovTime / 5.0 * 100) + '%';
  document.getElementById('ovTxt').textContent = player.ovTime > 0 ? `${player.ovTime.toFixed(1)}s` : '待命';
  document.getElementById('qdBuff').classList.toggle('hidden', player.quickDrawTimer <= 0);
  if (player.quickDrawTimer > 0) document.getElementById('qdBuff').textContent = `⚡ 快拔 +35% (${player.quickDrawTimer.toFixed(1)}s)`;

  if (gameMode === 'endless') {
    updateActLabel();
    document.getElementById('subTxt').textContent = `${fmtTime(runTime)} ｜ 🪙 ${stageCoins}`;
    document.getElementById('actProgFill').style.width = Math.max(0, Math.min(100, (1 - endlessBossTimer / 60) * 100)) + '%';
  } else {
    document.getElementById('subTxt').textContent = `${fmtTime(runTime)} ｜ 🪙 ${stageCoins}`;
    document.getElementById('actProgFill').style.width = (act <= 2 ? Math.min(100, actKills / Math.max(1, actQuota) * 100) : 100) + '%';
  }

  const st = getStyle();
  const sr = document.getElementById('styleRank');
  sr.textContent = st.name; sr.style.color = st.col;
  document.getElementById('styleFill').style.width = Math.max(0, Math.min(100, styleMeter)) + '%';
  document.getElementById('styleBonus').textContent = `射速+${Math.round(st.rof * 100)}% 幣+${Math.round(st.coin * 100)}%`;

  setBtnCd('btnDash', player.dashCd, player.dashMax);
  setBtnCd('btnSub1', player.sub1Cd, player.sub1Max);
  setBtnCd('btnSub2', player.sub2Cd, player.sub2Max);
  setBtnCd('btnUlt',  player.ultCd,  player.ultMax);

  const boss = enemies.find(e => e.type === 'boss');
  if (boss) {
    const seg = boss.maxHp / 3;
    const barIdx = boss.hp > seg * 2 ? 3 : boss.hp > seg ? 2 : 1;
    const segPct = Math.max(0, Math.min(100, ((boss.hp - (barIdx - 1) * seg) / Math.max(1, seg)) * 100));
    const colors = { 3: ['#22c55e', '#eab308'], 2: ['#eab308', '#ef4444'], 1: ['#ef4444', '#1a0d12'] }[barIdx];
    document.getElementById('bossX').textContent = `x${barIdx}`;
    document.getElementById('bossFill').style.background = colors[0];
    document.getElementById('bossFill').style.width = segPct + '%';
    document.getElementById('bossBgFill').style.background = colors[1];
    const shEl = document.getElementById('shieldFill');
    if (boss.isStunned) { shEl.style.width = (boss.stunTimer / 4 * 100) + '%'; shEl.classList.add('broken'); }
    else { shEl.style.width = (boss.shield / Math.max(1, boss.maxShield) * 100) + '%'; shEl.classList.remove('broken'); }
  } else {
    const mb = enemies.find(e => e.type === 'miniboss');
    if (mb) {
      document.getElementById('bossFill').style.background = 'linear-gradient(90deg, #ff6d00, #ffab00)';
      document.getElementById('bossFill').style.width = Math.max(0, mb.hp / Math.max(1, mb.maxHp) * 100) + '%';
      document.getElementById('bossBgFill').style.background = '#1a0d12';
    }
  }
};

/* ==================== 8. WORLD & ENTITY 2.5D RENDERER ==================== */
const drawPillar = (p) => {
  ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.fillRect(p.x + 10, p.y + 12, p.w, p.h);
  ctx.fillStyle = '#18151f'; ctx.fillRect(p.x, p.y + p.h - p.zH, p.w, p.zH);
  ctx.fillStyle = stageObj.pal[2]; ctx.globalAlpha = 0.72;
  ctx.fillRect(p.x + 8, p.y + p.h - p.zH + 12, p.w - 16, 4); ctx.globalAlpha = 1;
  ctx.fillStyle = '#322d3d'; ctx.fillRect(p.x, p.y - p.zH, p.w, p.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2; ctx.strokeRect(p.x + 2, p.y - p.zH + 2, p.w - 4, p.h - 4);
};

const drawBarrel = (b) => {
  ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 10, 16, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c62828'; ctx.fillRect(b.x - 12, b.y - 22, 24, 28);
  ctx.fillStyle = '#ffeb3b'; ctx.fillRect(b.x - 12, b.y - 12, 24, 5);
  ctx.fillStyle = '#ef5350'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 22, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
};

const drawSlayer = (p) => {
  for (const a of p.afterimages) {
    ctx.fillStyle = `rgba(0,229,255,${Math.max(0, a.life * 2.2)})`;
    ctx.beginPath(); safeArc(ctx, a.x, a.y - 10, 16); ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.52)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 12, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
  if (p.ovTime > 0 || p.berserk > 0 || p.inAltar || p.quickDrawTimer > 0) {
    ctx.strokeStyle = (p.ovTime > 0 || p.inAltar || p.quickDrawTimer > 0) ? '#ffe600' : '#ff3d00'; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, p.x, p.y - 10, 27 + Math.sin(runTime * 18) * 3); ctx.stroke();
  }
  const tierCol = ['#4a5d4e','#2e7d5b','#0284c7','#7c3aed','#ea580c','#eab308'][save.upg.tier] || '#4a5d4e';
  ctx.fillStyle = '#1f2428'; ctx.fillRect(p.x - 9, p.y + 2, 6, 10); ctx.fillRect(p.x + 3, p.y + 2, 6, 10);
  ctx.fillStyle = tierCol; ctx.fillRect(p.x - 13, p.y - 22, 26, 25);
  ctx.fillStyle = '#20242a'; ctx.fillRect(p.x - 18, p.y - 21, 7, 15); ctx.fillRect(p.x + 11, p.y - 21, 7, 15);
  ctx.fillStyle = '#2b3830'; ctx.beginPath(); safeArc(ctx, p.x, p.y - 26, 11); ctx.fill();
  ctx.fillStyle = p.ovTime > 0 ? '#ffe600' : '#00e5ff'; ctx.fillRect(p.x - 6, p.y - 28, 12, 4);
  ctx.save(); ctx.translate(p.x, p.y - 10); ctx.rotate(p.ang);
  ctx.fillStyle = '#18181e'; ctx.fillRect(4, -4, 24, 8);
  ctx.fillStyle = p.ovTime > 0 ? '#ffe600' : WEAPONS[p.wIdx].col; ctx.fillRect(15, -2, 13, 4);
  if (p.muzzle > 0) { ctx.fillStyle = '#fff59d'; ctx.beginPath(); safeArc(ctx, 30, 0, 9); ctx.fill(); }
  ctx.restore();
};

const drawEnemy = (e) => {
  if (e.type === 'boss') {
    if (e.dying && bossKillSeq && bossKillSeq.finalBlastDone) return;
    if (e.dying) {
      ctx.save();
      ctx.translate((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
      drawBespokeBoss(ctx, e, runTime);
      ctx.restore();
    } else {
      drawBespokeBoss(ctx, e, runTime);
    }
  } else {
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.5, Math.max(1, e.r * 0.9), Math.max(1, e.r * 0.45), 0, 0, Math.PI * 2); ctx.fill();
    const pulse = e.type === 'bomber' ? Math.sin(runTime * 18) * 2.5 : 0;
    ctx.fillStyle = e.flash > 0 ? '#fff' : (e.slow > 0 ? '#7ce8ff' : e.col);
    ctx.beginPath(); safeArc(ctx, e.x, e.y - 10, e.r + pulse); ctx.fill();
    ctx.fillStyle = '#140b10'; ctx.beginPath(); safeArc(ctx, e.x, e.y - 12, e.r * 0.52); ctx.fill();
    ctx.fillStyle = e.type === 'golden' ? '#fff' : '#ffea00';
    ctx.fillRect(e.x - e.r * 0.35, e.y - 15, e.r * 0.25, 5);
    ctx.fillRect(e.x + e.r * 0.1, e.y - 15, e.r * 0.25, 5);
    if (e.type === 'shield') {
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 5;
      ctx.beginPath(); safeArc(ctx, e.x, e.y - 10, e.r + 5, e.ang - 1.0, e.ang + 1.0); ctx.stroke();
    }
    if (e.type !== 'miniboss' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(e.x - 15, e.y - e.r - 18, 30, 4);
      ctx.fillStyle = '#ff3d00'; ctx.fillRect(e.x - 15, e.y - e.r - 18, 30 * Math.max(0, e.hp / Math.max(1, e.maxHp)), 4);
    }
  }
  if (e.aura && ELEM_META[e.aura]) {
    const em = ELEM_META[e.aura];
    ctx.strokeStyle = em.col; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, e.x, e.y - 10, e.r + 6); ctx.stroke();
    ctx.font = '14px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(em.ico, e.x, e.y - e.r - 24);
  }
};

const render = () => {
  ctx.clearRect(0, 0, W, H);
  if (state === 'hub') { ctx.fillStyle = '#07050a'; ctx.fillRect(0, 0, W, H); return; }

  // Render-only screen shake (NEVER mutates cam or player world coords)
  const { x: shakeX, y: shakeY } = Vfx.getShakeOffset();

  ctx.save();
  ctx.translate(-cam.x + shakeX, -cam.y + shakeY);
  ctx.fillStyle = floorPattern || stageObj.pal[0]; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.strokeStyle = stageObj.pal[2]; ctx.lineWidth = 6; ctx.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);

  Vfx.renderDecals(ctx);
  for (const z of zones) {
    ctx.fillStyle = z.hostile ? 'rgba(255,60,0,0.28)' : 'rgba(118,255,3,0.26)';
    ctx.beginPath(); safeArc(ctx, z.x, z.y, z.r); ctx.fill();
  }
  Vfx.renderPortals(ctx);
  if (altar) {
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 3.5;
    ctx.beginPath(); safeArc(ctx, altar.x, altar.y, altar.r + Math.sin(runTime * 8) * 3); ctx.stroke();
    ctx.fillStyle = 'rgba(255,208,0,0.14)'; ctx.fill();
  }

  const boss = enemies.find(e => e.type === 'boss');
  renderBossTelegraphs(ctx, boss, runTime);

  if (activeEvent && activeEvent.type !== 'golden') {
    const col = activeEvent.type === 'berserk' ? '#ff3d00' : activeEvent.type === 'rift' ? '#e040fb' : '#00e5ff';
    ctx.strokeStyle = col; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, activeEvent.x, activeEvent.y, activeEvent.r + Math.sin(runTime * 7) * 4); ctx.stroke();
    ctx.fillStyle = col; ctx.globalAlpha = 0.2; ctx.fill(); ctx.globalAlpha = 1;
    if (activeEvent.type === 'orbital') {
      ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 5;
      ctx.beginPath(); safeArc(ctx, activeEvent.x, activeEvent.y, activeEvent.r - 6, -Math.PI / 2, -Math.PI / 2 + (activeEvent.prog / Math.max(0.1, activeEvent.maxProg)) * Math.PI * 2); ctx.stroke();
    }
  }

  for (const m of mines) { ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, m.x, m.y, 9); ctx.fill(); ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 2; ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * Math.max(0.05, 1 - m.t)); ctx.stroke(); }
  for (const p of pickups) { ctx.fillStyle = p.type === 'coin' ? '#ffd600' : '#4ade80'; ctx.beginPath(); safeArc(ctx, p.x, p.y, 7); ctx.fill(); }
  Vfx.renderShellsAndDebris(ctx);

  const tgt = findNearestEnemy();
  if (tgt) {
    ctx.strokeStyle = 'rgba(255,55,25,0.24)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(player.x, player.y - 10); ctx.lineTo(tgt.x, tgt.y - 10); ctx.stroke();
    ctx.strokeStyle = '#ff3b1f'; ctx.lineWidth = 2;
    ctx.beginPath(); safeArc(ctx, tgt.x, tgt.y - 10, (tgt.r || 26) + 8); ctx.stroke();
  }

  const drawList = [
    ...pillars.map(p => ({ y: p.y + p.h, fn: () => drawPillar(p) })),
    ...barrels.map(b => ({ y: b.y, fn: () => drawBarrel(b) })),
    ...enemies.map(e => ({ y: e.y, fn: () => drawEnemy(e) })),
    { y: player.y, fn: () => drawSlayer(player) }
  ];
  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) item.fn();
  renderBossConstructs(ctx, boss, runTime);

  Vfx.renderBeams(ctx);

  for (const b of bullets) { ctx.fillStyle = b.col; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill(); }
  for (const b of eBullets) { ctx.fillStyle = b.col; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill(); }

  // Dynamic Additive Lighting Layer (lighter blend mode) + Expanding Shockwaves
  Vfx.renderDynamicLighting(ctx, cam, W, H, {
    stageObj, player, bullets, eBullets, zones, altar,
    activeEvent, mines, pickups, pillars, boss, bossKillSeq, runTime
  });
  Vfx.renderShockwaves(ctx);
  Vfx.renderParticlesAndTexts(ctx);
  ctx.restore();

  // Dynamic Environmental Vignette + 8-Stage Ambient Particles
  Vfx.renderEnvironmentLayer(ctx, W, H, stageObj.theme, runTime);

  // Screen-space 0.12s Chromatic Aberration & White Impact/Finisher Flash
  Vfx.renderScreenFx(ctx, W, H);

  // Off-screen Directional Arrow
  const arrowTarget = activeEvent ? (activeEvent.type === 'golden' ? enemies.find(e => e.type === 'golden') : activeEvent) : enemies.find(e => !e.dying);
  if (arrowTarget) {
    const sx = arrowTarget.x - cam.x, sy = arrowTarget.y - cam.y;
    if (sx < 24 || sx > W - 24 || sy < 24 || sy > H - 24) {
      const ang = Math.atan2(sy - H / 2, sx - W / 2);
      const ax = W / 2 + Math.cos(ang) * Math.min(W, H) * 0.38, ay = H / 2 + Math.sin(ang) * Math.min(W, H) * 0.38;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
      ctx.fillStyle = activeEvent ? '#ffe600' : '#ff4d4d';
      ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-9, -9); ctx.lineTo(-9, 9); ctx.fill();
      ctx.restore();
    }
  }

  // Floating Left Virtual Joystick Visual
  if (joy.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, joy.sx, joy.sy, 50); ctx.stroke();
    ctx.fillStyle = 'rgba(255,75,35,0.78)'; ctx.beginPath(); safeArc(ctx, joy.cx, joy.cy, 22); ctx.fill();
  }
};

/* ==================== 9. UI & ISOLATED MULTI-TOUCH CONTROLS ==================== */
const renderHub = () => {
  document.getElementById('hubCoins').textContent = save.coins;
  document.getElementById('hubTier').textContent = `MK-${save.upg.tier + 1}`;
  document.getElementById('endlessRecTxt').textContent = `最佳存活時間：${fmtTime(save.endlessBestTime)} ｜ 最高擊殺數：${save.endlessBestKills}`;
  const grid = document.getElementById('stageGrid');
  grid.innerHTML = STAGES.map(s => `
    <div class="stage-card ${s.id === selStage ? 'sel' : ''}" data-id="${s.id}">
      ${save.cleared[s.id] ? `<span class="s-clear">通關 ${save.cleared[s.id]}</span>` : ''}
      <div class="s-num">STAGE 0${s.id + 1}</div>
      <div class="s-name">${s.name}</div>
      <div class="s-boss">BOSS：${s.boss}</div>
      <div class="s-weak">弱點：${s.weakTxt} ｜ 獎勵：${WEAPONS[s.rewardW].short}</div>
    </div>`).join('');
  grid.querySelectorAll('.stage-card').forEach(el => el.onclick = () => { selStage = +el.dataset.id; renderHub(); });
};

const renderArmory = () => {
  document.getElementById('armCoins').textContent = save.coins;
  document.getElementById('btnUnlockAll').textContent = save.allUnlock ? '✅ 全武器已解鎖' : '🔓 全武器試玩解鎖';
  const grid = document.getElementById('armoryGrid');
  grid.innerHTML = ARMORY_DEFS.map(a => {
    const lv = save.upg[a.k] || 0, cost = Math.round(a.base * Math.pow(1.45, lv)), maxed = lv >= a.max;
    return `<div class="arm-item"><div><h4>${a.name} <span>Lv.${lv}/${a.max}</span></h4><p>${a.desc}</p></div>
      <button class="btn ${maxed ? 'sec' : 'gold'}" data-k="${a.k}" ${maxed ? 'disabled' : ''}>${maxed ? '已滿級' : `強化 🪙${cost}`}</button></div>`;
  }).join('');
  grid.querySelectorAll('button[data-k]').forEach(btn => btn.onclick = () => {
    const a = ARMORY_DEFS.find(x => x.k === btn.dataset.k), lv = save.upg[a.k] || 0, cost = Math.round(a.base * Math.pow(1.45, lv));
    if (lv >= a.max || save.coins < cost) { toast('魂幣不足！'); return; }
    save.coins -= cost; save.upg[a.k] = lv + 1; saveNow(); AudioSys.sfx('coin'); renderArmory(); renderHub();
  });
};

const renderWeaponBar = () => {
  const unlocked = getUnlockedWeapons();
  const bar = document.getElementById('weaponBar');
  bar.innerHTML = WEAPONS.map(w => {
    const isUnl = unlocked.includes(w.id), isWeak = stageObj && stageObj.weak === w.id;
    return `<div class="w-slot ${player && player.wIdx === w.id ? 'act' : ''} ${isWeak ? 'weak-glow' : ''} ${isUnl ? '' : 'locked'}" data-w="${w.id}">
      ${isWeak ? '<span class="w-weak">剋!</span>' : ''}<div>${ELEM_META[w.elem].ico}${w.short}</div></div>`;
  }).join('');
  bar.querySelectorAll('.w-slot').forEach(el => el.onclick = () => switchWeapon(+el.dataset.w));
};

document.getElementById('chkBossRush').onchange = (e) => {
  bossRushMode = e.target.checked;
  document.getElementById('rushTxt').textContent = bossRushMode ? '開啟' : '關閉';
};
document.getElementById('btnStartStage').onclick = () => startGame('campaign', selStage);
document.getElementById('btnStartEndless').onclick = () => startGame('endless');
document.getElementById('btnDiffNorm').onclick = () => { difficulty = 0; document.getElementById('btnDiffNorm').classList.add('active'); document.getElementById('btnDiffNight').classList.remove('active'); };
document.getElementById('btnDiffNight').onclick = () => { difficulty = 1; document.getElementById('btnDiffNight').classList.add('active'); document.getElementById('btnDiffNorm').classList.remove('active'); };
document.getElementById('btnOpenArmory').onclick = () => { renderArmory(); document.getElementById('armoryOverlay').classList.remove('hidden'); };
document.getElementById('btnCloseArmory').onclick = () => document.getElementById('armoryOverlay').classList.add('hidden');
document.getElementById('btnGiveCoins').onclick = () => { save.coins += 5000; saveNow(); AudioSys.sfx('coin'); renderArmory(); renderHub(); toast('已領取 +5000 試玩魂幣！'); };
document.getElementById('btnUnlockAll').onclick = () => { save.allUnlock = !save.allUnlock; saveNow(); renderArmory(); toast(save.allUnlock ? '已解鎖全部 8 把元素武器！' : '已恢復正常進度'); };
document.getElementById('btnResRetry').onclick = () => startGame(gameMode, selStage);
document.getElementById('btnResHub').onclick = () => { state = 'hub'; document.getElementById('resultOverlay').classList.add('hidden'); document.getElementById('hud').classList.add('hidden'); document.getElementById('hubOverlay').classList.remove('hidden'); renderHub(); };

const toggleMute = () => {
  const isMuted = AudioSys.toggleMute();
  document.getElementById('btnMute').textContent = isMuted ? '🔇' : '🔊';
  document.getElementById('btnHubMute').textContent = isMuted ? '🔇 靜音' : '🔊 音效';
};
document.getElementById('btnMute').onclick = toggleMute;
document.getElementById('btnHubMute').onclick = toggleMute;
document.getElementById('btnAuto').onclick = (e) => { autoFire = !autoFire; e.target.textContent = autoFire ? '自動:開' : '自動:關'; e.target.classList.toggle('on', autoFire); };
document.getElementById('btnPause').onclick = () => { if (state === 'play') { state = 'pause'; toast('已暫停'); } else if (state === 'pause') { state = 'play'; toast('繼續戰鬥！'); } };

// Dedicated Floating Left Virtual Joystick (strictly tracking joy.id on #joyZone)
const joyZone = document.getElementById('joyZone');
joyZone.addEventListener('touchstart', (e) => {
  e.preventDefault(); AudioSys.init();
  if (joy.id !== null) return;
  const t = e.changedTouches[0];
  if (!t) return;
  joy = { active: true, id: t.identifier, sx: t.clientX, sy: t.clientY, cx: t.clientX, cy: t.clientY, dx: 0, dy: 0 };
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (joy.id === null) return;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      const dx = t.clientX - joy.sx, dy = t.clientY - joy.sy;
      const dist = Math.hypot(dx, dy), maxR = 48;
      const cl = Math.min(dist, maxR);
      joy.cx = joy.sx + (dist > 0.001 ? (dx / dist) * cl : 0);
      joy.cy = joy.sy + (dist > 0.001 ? (dy / dist) * cl : 0);
      const norm = cl / maxR;
      if (norm < 0.08) { joy.dx = 0; joy.dy = 0; }
      else {
        const scaled = (norm - 0.08) / 0.92;
        joy.dx = (dx / dist) * scaled;
        joy.dy = (dy / dist) * scaled;
      }
      break;
    }
  }
}, { passive: false });

const releaseJoy = (e) => {
  if (joy.id === null) return;
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
      break;
    }
  }
};
joyZone.addEventListener('touchend', releaseJoy, { passive: false });
joyZone.addEventListener('touchcancel', releaseJoy, { passive: false });

const bindBtn = (id, downFn, upFn) => {
  const el = document.getElementById(id);
  el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); AudioSys.init(); downFn(); }, { passive: false });
  el.addEventListener('mousedown', (e) => { e.stopPropagation(); AudioSys.init(); downFn(); });
  if (upFn) {
    el.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); upFn(); }, { passive: false });
    el.addEventListener('touchcancel', (e) => { e.preventDefault(); upFn(); }, { passive: false });
    el.addEventListener('mouseup', upFn);
    el.addEventListener('mouseleave', upFn);
  }
};
bindBtn('btnFire', () => firing = true, () => firing = false);
bindBtn('btnDash', doDash);
bindBtn('btnSwap', cycleWeapon);
bindBtn('btnSub1', doSub1);
bindBtn('btnSub2', doSub2);
bindBtn('btnUlt',  doUlt);

// Desktop Controls
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (state !== 'play') return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); doDash(); }
  if (e.code === 'KeyQ') doSub1();
  if (e.code === 'KeyE') doSub2();
  if (e.code === 'KeyR') doUlt();
  if (e.code === 'KeyF') cycleWeapon();
  if (e.code.startsWith('Digit')) { const idx = +e.code.slice(5) - 1; if (getUnlockedWeapons().includes(idx)) switchWeapon(idx); }
});
window.addEventListener('keyup', (e) => keys[e.code] = false);
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
canvas.addEventListener('mousedown', (e) => { AudioSys.init(); if (e.button === 2) doSub1(); else mouse.down = true; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mouseup', () => mouse.down = false);

/* ==================== 10. CRASH-PROOF MAIN LOOP ==================== */
let lastT = performance.now();
const loop = (now) => {
  requestAnimationFrame(loop);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  try { update(rawDt); } catch (err) { console.error('Update error:', err); }
  try { render(); } catch (err) { console.error('Render error:', err); }
};

const boot = () => {
  renderHub();
  AudioSys.setTrack(0);
  requestAnimationFrame(loop);
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
