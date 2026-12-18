/* ==================== HELLBREAKER 2.5D v6.5 MAIN GAME ENGINE ==================== */
import {
  WORLD_W,
  WORLD_H,
  SAVE_KEY,
  RUN_SAVE_KEY,
  ELEM_META,
  CHAPTERS,
  STAGES,
  ENDLESS_ARENA,
  CAMPAIGN_ROOMS,
  TOTAL_STAGES,
  SUBSTAGES_PER_STAGE,
  getSubstageMeta,
  RUNES,
  ARMORY_DEFS,
  STYLE_TIERS,
  ENEMY_CONFIGS,
  INFERNO_AFFIXES,
  BOUNTY_BONUS_PER_UNLOCK,
  BOUNTY_ACHIEVEMENTS,
  DEFAULT_CLASS_ID,
  PLAYER_CLASSES,
  SUBWEAPONS,
  DEFAULT_SUB_LOADOUT,
  getClassById,
  getSubweaponById,
  getClassDefaultSubs,
  getClassDefaultUlt,
  isSubCompatible,
  DEFAULT_SETTINGS,
  createDefaultSave
} from './config.js';
import { AudioSys } from './audio.js';
import { initSprites, drawSpriteKey } from './sprites.js';
import {
  Vfx,
  buildFloorCache,
  safeArc,
  drawPlayerMech,
  drawHologramDecoy,
  drawSlashWave,
  drawFirstPersonWeaponOverlay,
  drawCrosshairReticle,
  drawOrbitalPlasmaBeam,
  drawGrenade,
  drawSentryTurret,
  drawSanctuaryField,
  drawEnemySprite,
  drawActEnvironmentWalls,
  drawActPillar,
  drawStageBackdrop,
  drawGlowSprite,
  drawPlayerFootBars,
  drawOffscreenArrows
} from './vfx.js';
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

/* ==================== 1. SAVE STATE (BACKWARD-COMPATIBLE MIGRATION + SINGLE-RUN AUTO-SAVE) ==================== */
const toFiniteInt = (val, fallback, min = 0, max = Infinity) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return fallback;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
};

const toFiniteFloat = (val, fallback, min = 0, max = Infinity) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return fallback;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
};

const normalizeSave = (rawObj) => {
  const def = createDefaultSave();
  const p = (rawObj && typeof rawObj === 'object' && !Array.isArray(rawObj)) ? rawObj : {};
  const merged = Object.assign({}, def, p);

  merged.coins = toFiniteInt(p.coins, def.coins, 0, 99999999);

  // Sanitize cleared stage ranks
  const validRanks = new Set(['SSS', 'S', 'A', 'B', 'C', 'D', 'F']);
  const cleared = {};
  if (p.cleared && typeof p.cleared === 'object' && !Array.isArray(p.cleared)) {
    for (const st of STAGES) {
      const r = p.cleared[st.id];
      if (typeof r === 'string' && validRanks.has(r)) cleared[st.id] = r;
    }
  }
  merged.cleared = cleared;

  // Sanitize permanent core upgrades
  const rawUpg = (p.upg && typeof p.upg === 'object' && !Array.isArray(p.upg)) ? p.upg : {};
  const upg = {};
  for (const u of ARMORY_DEFS) {
    upg[u.k] = toFiniteInt(rawUpg[u.k], 0, 0, u.max);
  }
  merged.upg = upg;

  merged.endlessBestTime = toFiniteInt(p.endlessBestTime, 0, 0, 9999999);
  merged.endlessBestKills = toFiniteInt(p.endlessBestKills, 0, 0, 9999999);
  merged.difficulty = (p.difficulty === 1) ? 1 : 0;

  // Playable Mech Class migration (supports legacy 'sniper' -> 'ghost', 'vanguard' -> 'tactician')
  const rawClass = typeof p.playerClass === 'string' ? p.playerClass : DEFAULT_CLASS_ID;
  const mappedClass = rawClass === 'sniper' ? 'ghost' : (rawClass === 'vanguard' ? 'tactician' : rawClass);
  const validClassIds = new Set(PLAYER_CLASSES.map(c => c.id));
  merged.playerClass = validClassIds.has(mappedClass) ? mappedClass : DEFAULT_CLASS_ID;

  // 6-choose-2 Subweapon Loadout
  const validSubIds = new Set(SUBWEAPONS.map(s => s.id));
  const rawLoadout = Array.isArray(p.subLoadout) ? p.subLoadout.filter(id => typeof id === 'string' && validSubIds.has(id)) : [];
  const uniqSubs = Array.from(new Set(rawLoadout)).slice(0, 2);
  if (uniqSubs.length < 2) {
    const defaults = getClassDefaultSubs(merged.playerClass);
    for (const dId of defaults) {
      if (uniqSubs.length >= 2) break;
      if (!uniqSubs.includes(dId)) uniqSubs.push(dId);
    }
  }
  merged.subLoadout = uniqSubs.slice(0, 2);

  // Per-class 2-choose-1 Ultimate selection
  const rawUlt = (p.ultChoice && typeof p.ultChoice === 'object' && !Array.isArray(p.ultChoice)) ? p.ultChoice : {};
  const ultChoice = {};
  for (const cls of PLAYER_CLASSES) {
    const validUlts = new Set(cls.ultimates.map(u => u.id));
    ultChoice[cls.id] = (typeof rawUlt[cls.id] === 'string' && validUlts.has(rawUlt[cls.id]))
      ? rawUlt[cls.id]
      : cls.ultimates[0].id;
  }
  merged.ultChoice = ultChoice;

  // Inferno affixes migration
  const validAffixIds = new Set(INFERNO_AFFIXES.map(a => a.id));
  merged.affixes = Array.isArray(p.affixes)
    ? Array.from(new Set(p.affixes.filter(id => typeof id === 'string' && validAffixIds.has(id))))
    : [];

  // Inferno Bounty Gallery migration
  const rawBounties = (p.bounties && typeof p.bounties === 'object' && !Array.isArray(p.bounties)) ? p.bounties : {};
  const rawProg = (rawBounties.progress && typeof rawBounties.progress === 'object' && !Array.isArray(rawBounties.progress)) ? rawBounties.progress : {};
  const validBountyIds = new Set(BOUNTY_ACHIEVEMENTS.map(b => b.id));
  const unlockedBounties = new Set(
    Array.isArray(rawBounties.unlocked)
      ? rawBounties.unlocked.filter(id => typeof id === 'string' && validBountyIds.has(id))
      : []
  );
  const bountyProgress = {};
  for (const b of BOUNTY_ACHIEVEMENTS) {
    let val = toFiniteInt(rawProg[b.id], 0, 0, 99999999);
    if (unlockedBounties.has(b.id)) val = Math.max(val, b.target);
    else if (val >= b.target) unlockedBounties.add(b.id);
    bountyProgress[b.id] = val;
  }
  const unlockedList = BOUNTY_ACHIEVEMENTS.map(b => b.id).filter(id => unlockedBounties.has(id));
  const validTitles = new Set(BOUNTY_ACHIEVEMENTS.filter(b => unlockedBounties.has(b.id)).map(b => b.title));
  const activeTitle = (typeof rawBounties.activeTitle === 'string' && validTitles.has(rawBounties.activeTitle))
    ? rawBounties.activeTitle
    : null;
  merged.bounties = { progress: bountyProgress, unlocked: unlockedList, activeTitle };

  // Mobile Feel & Graphics Quality Settings
  const rawSettings = (p.settings && typeof p.settings === 'object' && !Array.isArray(p.settings)) ? p.settings : {};
  const joySens = Math.round(toFiniteFloat(rawSettings.joySensitivity, DEFAULT_SETTINGS.joySensitivity, 0.6, 1.6) * 10) / 10;
  const dynamicLighting = (typeof rawSettings.dynamicLighting === 'boolean') ? rawSettings.dynamicLighting : DEFAULT_SETTINGS.dynamicLighting;
  merged.settings = { joySensitivity: joySens, dynamicLighting };

  return merged;
};

let save = createDefaultSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) save = normalizeSave(JSON.parse(raw));
  else save = normalizeSave(save);
} catch (e) {
  save = normalizeSave(createDefaultSave());
}
const saveNow = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };

// Single-run auto-save helpers (Step 1 "繼續進度")
const loadRunState = () => {
  try {
    const raw = localStorage.getItem(RUN_SAVE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || !obj.playerClass) return null;
    return obj;
  } catch (e) {
    return null;
  }
};
const clearRunState = () => { try { localStorage.removeItem(RUN_SAVE_KEY); } catch (e) {} };
const hasRunState = () => Boolean(loadRunState());

let selStage = 0;
let difficulty = save.difficulty || 0;
let autoFire = true;
let bossRushMode = false;
let selectedMode = 'campaign'; // 'campaign' | 'endless'
let lobbyStep = 1; // 1..4
let portraitHintDismissed = false;

/* ==================== 2. CANVAS & THEMED FLOOR PATTERN ==================== */
let state = 'hub'; // hub, play, rune, pause, result
const canvas = document.getElementById('gc');
const ctx = canvas.getContext('2d');
let W = window.innerWidth, H = window.innerHeight, DPR = Math.min(window.devicePixelRatio || 1, 1.25);
let ZOOM = (window.innerWidth < window.innerHeight) ? 0.73 : 0.8;   // world-layer camera zoom (HUD/vignette unscaled)
const camClampX = (v) => { const vw = W / ZOOM; return WORLD_W <= vw ? (WORLD_W - vw) / 2 : Math.max(0, Math.min(WORLD_W - vw, v)); };
const camClampY = (v) => { const vh = H / ZOOM; return WORLD_H <= vh ? (WORLD_H - vh) / 2 : Math.max(0, Math.min(WORLD_H - vh, v)); };
let floorPattern = null;

const updatePortraitHintVisibility = () => {
  const el = document.getElementById('portraitHintOverlay');
  if (!el) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  el.classList.toggle('hidden', !(state === 'play' && isPortrait && !portraitHintDismissed));
};

const resize = () => {
  W = window.innerWidth; H = window.innerHeight; ZOOM = W < H ? 0.73 : 0.8;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  updatePortraitHintVisibility();
};
window.addEventListener('resize', resize);
resize();

/* ==================== 3. GAME STATE & SMOOTH CAMERA ==================== */
let gameMode = 'campaign'; // 'campaign' | 'endless'
let stageObj = STAGES[0], act = 1, actKills = 0, actQuota = 45, stageCoins = 0, kills = 0, runTime = 0;
let roomIdx = 0, roomWave = 0, roomTotalWaves = 2, roomSurvivalTimer = 0, roomCleared = false;
let roomPortal = null, waveTelegraphs = [], emergencyShieldUsed = false;
let endlessWave = 0, endlessBossTimer = 60, endlessBossKills = 0, pendingEndlessBoss = null;
let hitStop = 0, hitStopCd = 0, bossWarnTimer = 0, eventBannerTimer = 0, activeEvent = null, bossKillSeq = null;
let bossKillLocked = false, stageSettled = false;
let styleTier = 0, styleMeter = 0, barrelTimer = 5, supplyCrateTimer = 9, altarTimer = 16, spawnTimer = 0;
let autoSaveTimer = 0;
let avatarHitTimer = 0;
let ultCutinTimer = 0;
let cam = { x: 0, y: 0 };
let player, enemies = [], bullets = [], eBullets = [], pickups = [];
let zones = [], pillars = [], barrels = [], supplyCrates = [], mines = [], altar = null;
let turrets = [], sanctuaryFields = [], tacticianDrones = [], grenades = [];
let tacticianFocusTarget = null;
let hologram = null;
let huntTimer = 0, orbitalStrikes = [], orbitalCd = 0;
let slashWaves = [];
let runRunes = {};

// Hard caps for 60 FPS mobile stability in Double Horde & Endless Mode
const MAX_BULLETS = 150;
const MAX_EBULLETS = 180;
const MAX_ZONES = 24;
const MAX_PICKUPS = 90;
const MAX_SLASH_WAVES = 20;
const MAX_GRENADES = 24;

// Non-blocking hitstop helper strictly capped <= 40ms and driven by rawDt
const triggerHitStop = (sec = 0.03, force = false) => {
  if (!force && hitStopCd > 0) return;
  hitStop = Math.max(hitStop, Math.max(0.02, Math.min(0.04, sec)));
  hitStopCd = 0.14;
};

const pushZone = (z) => {
  if (zones.length >= MAX_ZONES) {
    const nonHostileIdx = zones.findIndex(item => !item.hostile);
    zones.splice(nonHostileIdx >= 0 ? nonHostileIdx : 0, 1);
  }
  zones.push(z);
};

const pushPickup = (pk) => {
  if (pickups.length >= MAX_PICKUPS) {
    if (pk.type === 'coin') {
      const existing = pickups.find(p => p.type === 'coin');
      if (existing) { existing.val += pk.val; existing.life = Math.max(existing.life, pk.life); return; }
    }
    pickups.shift();
  }
  pickups.push(pk);
};

const keys = {};
let joy = { active: false, id: null, sx: 0, sy: 0, cx: 0, cy: 0, dx: 0, dy: 0 };
let lookTouch = { active: false, id: null, lastX: 0, lastY: 0, manualTimer: 0 };
let firing = false, mouse = { x: W / 2, y: H / 2, down: false, active: false };

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const toast = (msg) => {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200);
};
const showBanner = (txt, dur = 3.2) => {
  const el = document.getElementById('eventBanner');
  if (!el) return;
  el.textContent = txt; el.classList.remove('hidden');
  eventBannerTimer = dur;
};
const hasAffix = (id) => Array.isArray(save.affixes) && save.affixes.includes(id);
const getAffixCoinBonus = () => INFERNO_AFFIXES.reduce((acc, a) => acc + (hasAffix(a.id) ? a.coinBonus : 0), 0);

const saveRunState = () => {
  if (!player || state === 'hub' || state === 'result' || stageSettled) return;
  try {
    const savedRoomIdx = roomPortal ? Math.min(TOTAL_ROOMS - 1, roomPortal.nextRoomIdx) : roomIdx;
    const savedMeta = getSubstageMeta(Math.floor(savedRoomIdx / SUBSTAGES_PER_STAGE), (savedRoomIdx % SUBSTAGES_PER_STAGE) + 1);
    const payload = {
      mode: gameMode,
      stageIdx: savedMeta.stageIdx,
      roomIdx: savedRoomIdx,
      act: savedMeta.act,
      actKills,
      actQuota,
      stageCoins,
      kills,
      runTime,
      endlessWave,
      endlessBossTimer,
      endlessBossKills,
      difficulty,
      playerClass: player.classId,
      subLoadout: [...player.subLoadout],
      ultId: player.ultId,
      hp: Math.max(1, Math.round(player.hp)),
      maxHp: player.maxHp,
      shield: Math.round(player.shield || 0),
      maxShield: player.maxShield || 0,
      emergencyShieldUsed,
      runRunes: { ...runRunes }
    };
    localStorage.setItem(RUN_SAVE_KEY, JSON.stringify(payload));
  } catch (e) {}
};

/* ==================== 2.5 INFERNO BOUNTY GALLERY & PERMANENT STAT BONUSES ==================== */
const getBountyBonus = () => {
  const count = (save.bounties && Array.isArray(save.bounties.unlocked)) ? save.bounties.unlocked.length : 0;
  return {
    count,
    dmg: count * BOUNTY_BONUS_PER_UNLOCK.dmg,
    hp: count * BOUNTY_BONUS_PER_UNLOCK.hp,
    spd: count * BOUNTY_BONUS_PER_UNLOCK.spd,
    crit: count * BOUNTY_BONUS_PER_UNLOCK.crit
  };
};

const bountyBannerQueue = [];
let bountyBannerActive = false;
let bountyBannerTimerId = null;
let lastBountySaveKills = 0;

const showNextBountyBanner = () => {
  const el = document.getElementById('bountyBanner');
  if (!el) { bountyBannerActive = false; bountyBannerQueue.length = 0; return; }
  const next = bountyBannerQueue.shift();
  if (!next) {
    bountyBannerActive = false;
    el.classList.add('hidden');
    return;
  }
  bountyBannerActive = true;
  document.getElementById('bbIco').textContent = next.ico;
  document.getElementById('bbTitle').textContent = `${next.name}（解鎖稱號：${next.title}）`;
  document.getElementById('bbSub').textContent = `全屬性永久強化：傷害 +2% ｜ 生命 +2 ｜ 移速 +1% ｜ 暴擊 +1%`;
  el.classList.remove('hidden');
  clearTimeout(bountyBannerTimerId);
  bountyBannerTimerId = setTimeout(() => {
    el.classList.add('hidden');
    bountyBannerTimerId = setTimeout(showNextBountyBanner, 180);
  }, 3200);
};

const enqueueBountyBanner = (ach) => {
  if (!ach) return;
  bountyBannerQueue.push(ach);
  if (!bountyBannerActive) showNextBountyBanner();
};

const recordBountyProgress = (id, value, mode = 'add', persistNow = false) => {
  const ach = BOUNTY_ACHIEVEMENTS.find(b => b.id === id);
  if (!ach || !save.bounties) return false;
  const prev = save.bounties.progress[id] || 0;
  const next = mode === 'max' ? Math.max(prev, value) : (prev + value);
  if (next === prev && save.bounties.unlocked.includes(id)) return false;
  save.bounties.progress[id] = Math.min(99999999, Math.max(0, Math.floor(next)));
  let newlyUnlocked = false;
  if (!save.bounties.unlocked.includes(id) && save.bounties.progress[id] >= ach.target) {
    save.bounties.unlocked.push(id);
    if (!save.bounties.activeTitle) save.bounties.activeTitle = ach.title;
    newlyUnlocked = true;
    saveNow();
    AudioSys.sfx('rune');
    enqueueBountyBanner(ach);
  } else if (persistNow && next !== prev) {
    saveNow();
  }
  return newlyUnlocked;
};

const syncCollectionBounties = () => {
  const totalUpg = Object.values(save.upg || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  recordBountyProgress('coreMax', totalUpg, 'max', true);
  const clearedCount = Object.keys(save.cleared || {}).length;
  recordBountyProgress('campaignClear', clearedCount, 'max', true);
  if (save.endlessBestTime > 0) recordBountyProgress('endlessSurvive', save.endlessBestTime, 'max', false);
};

const getPlayerClass = () => getClassById(player && player.classId ? player.classId : save.playerClass);
const getCdrMult = () => Math.max(0.36, (1 - save.upg.cdr * 0.06) * (runRunes.cdr ? 0.8 : 1) * getPlayerClass().cdrMult);
const getDmgMult = () => (1 + save.upg.dmg * 0.12 + getBountyBonus().dmg) * (runRunes.dmg ? 1.22 : 1) * (hasAffix('glassCannon') ? 2.0 : 1) * (player && player.frenzyTime > 0 ? 1.3 : 1) * getPlayerClass().dmgMult;
const getShredMult = () => (runRunes.shred ? 1.45 : 1) * getPlayerClass().shredMult;
const getStyle = () => STYLE_TIERS[styleTier];
const getElemComboMult = () => 1.0;
const getRampBonus = () => (player && player.classId === 'berserker' ? Math.min(0.40, (player.killStacks || 0) * 0.08) : 0);

// Hunter's Mark (Ghost Sniper): lock the highest-HP enemy; marked hits always crit and pierce
const applyHuntMark = () => {
  let best = null;
  for (const e of enemies) {
    e.huntMark = false;
    if (e.dying || e._killed) continue;
    if (!best || e.hp > best.hp) best = e;
  }
  if (best) {
    best.huntMark = true;
    Vfx.addText(best.x, best.y - 40, '🎯 獵殺標記', '#22ff66', 14);
    Vfx.addShockwave(best.x, best.y, best.r + 26, '#22ff66', { lineWidth: 3, life: 0.3 });
  }
  return best;
};

const addStyle = (pts) => {
  styleMeter += pts;
  if (styleMeter >= 100 && styleTier < 5) {
    styleMeter = Math.min(99, styleMeter - 100);
    styleTier++;
    const el = document.getElementById('styleRank');
    if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  if (styleTier === 5) {
    styleMeter = Math.min(100, styleMeter);
    recordBountyProgress('sssStyle', 1, 'max', true);
  }
  AudioSys.setTempoBoost(styleTier >= 5 ? 1.22 : styleTier >= 4 ? 1.12 : 1.0);
};

// Tactician Winged Drones (2 permanent + 4 extra during Swarm Protocol = 6 total)
const syncTacticianDrones = () => {
  if (!player || player.classId !== 'tactician') {
    tacticianDrones = [];
    return;
  }
  const baseCount = runRunes && runRunes.tactician_extra_drone ? 3 : 2;
  const desired = (player.swarmTimer || 0) > 0 ? baseCount + 4 : baseCount;
  while (tacticianDrones.length < desired) {
    const idx = tacticianDrones.length;
    tacticianDrones.push({
      id: idx,
      x: player.x + Math.cos(idx * 1.2) * 44,
      y: player.y + Math.sin(idx * 1.2) * 36,
      ang: player.ang,
      fireCd: 0.18 + (idx % 3) * 0.08,
      muzzle: 0,
      extra: idx >= 2
    });
  }
  if (tacticianDrones.length > desired) {
    tacticianDrones.length = desired;
  }
};

// HUD Helmet Avatar & 0.4s Ultimate Cut-in
const syncHudAvatarStyle = (cls) => {
  const av = document.getElementById('hudAvatar');
  if (!av || !cls) return;
  av.style.backgroundImage = `url('${cls.portrait}')`;
  av.style.backgroundPosition = cls.avatarPos || '46% 24%';
  av.style.backgroundSize = cls.avatarSize || '420%';
  av.style.borderColor = cls.col;
  av.classList.remove('hit', 'low-hp', 'ult-ready');
};

const triggerUltCutin = (cls, ultDef) => {
  const wrap = document.getElementById('ultCutin');
  const img = document.getElementById('ultCutinImg');
  const nameEl = document.getElementById('ultCutinName');
  if (!wrap || !img || !nameEl) return;
  wrap.style.setProperty('--cutin-col', (ultDef && ultDef.col) || cls.col);
  img.style.backgroundImage = `url('${cls.portrait}')`;
  img.style.backgroundPosition = cls.cutinPos || '46% 25%';
  nameEl.textContent = `${ultDef ? ultDef.ico + ' ' + ultDef.name : cls.name}`;
  wrap.classList.remove('hidden');
  wrap.style.animation = 'none';
  void wrap.offsetWidth;
  wrap.style.animation = '';
  ultCutinTimer = 0.42;
};

const getSubDefForSlot = (slotIdx) => {
  const list = (player && player.subLoadout) ? player.subLoadout : (save.subLoadout || DEFAULT_SUB_LOADOUT);
  return getSubweaponById(list[slotIdx] || DEFAULT_SUB_LOADOUT[slotIdx]);
};

const getActiveUltDef = (cls, ultIdOverride = null) => {
  const c = cls || getPlayerClass();
  const id = ultIdOverride || (player && player.ultId) || (save.ultChoice && save.ultChoice[c.id]) || getClassDefaultUlt(c.id);
  return c.ultimates.find(u => u.id === id) || c.ultimates[0];
};

const syncCombatBtnLabels = () => {
  const s1 = getSubDefForSlot(0);
  const s2 = getSubDefForSlot(1);
  const cls = getPlayerClass();
  const ult = getActiveUltDef(cls);
  const b1 = document.getElementById('btnSub1');
  const b2 = document.getElementById('btnSub2');
  const bUlt = document.getElementById('btnUlt');
  if (b1) {
    const lbl = b1.querySelector('.lbl');
    if (lbl) lbl.innerHTML = s1.btnLabel;
    b1.style.borderColor = s1.col;
  }
  if (b2) {
    const lbl = b2.querySelector('.lbl');
    if (lbl) lbl.innerHTML = s2.btnLabel;
    b2.style.borderColor = s2.col;
  }
  if (bUlt) {
    const lbl = bUlt.querySelector('.lbl');
    if (lbl) lbl.innerHTML = `${ult.ico}<br>大絕`;
    bUlt.style.borderColor = ult.col || cls.col;
  }
};

const startGame = (mode, idx = 0, restoredRun = null) => {
  AudioSys.init();
  gameMode = restoredRun ? restoredRun.mode : mode;
  const stageIdx = restoredRun ? (restoredRun.stageIdx || 0) : idx;
  stageObj = gameMode === 'endless' ? ENDLESS_ARENA : (STAGES[stageIdx] || STAGES[0]);
  if (gameMode === 'campaign') selStage = stageObj.id;
  if (restoredRun && typeof restoredRun.difficulty === 'number') difficulty = restoredRun.difficulty;

  floorPattern = buildFloorCache(ctx, stageObj);
  pillars = stageObj.obs.map(o => ({ x: o[0], y: o[1], w: o[2], h: o[3], zH: 38 }));

  const cls = getClassById(restoredRun ? restoredRun.playerClass : save.playerClass);
  const subLoadout = restoredRun && Array.isArray(restoredRun.subLoadout) && restoredRun.subLoadout.length === 2
    ? [...restoredRun.subLoadout]
    : [...(save.subLoadout || getClassDefaultSubs(cls.id))];
  const ultId = (restoredRun && restoredRun.ultId)
    || (save.ultChoice && save.ultChoice[cls.id])
    || getClassDefaultUlt(cls.id);

  const baseMaxHp = 120 + save.upg.tier * 25 + getBountyBonus().hp;
  const maxHp = restoredRun ? Math.max(40, restoredRun.maxHp || Math.round(baseMaxHp * cls.hpMult)) : Math.max(40, Math.round(baseMaxHp * cls.hpMult));
  const maxShield = cls.shieldRatio > 0 ? Math.round(maxHp * cls.shieldRatio) : 0;

  const sub1Def = getSubweaponById(subLoadout[0]);
  const sub2Def = getSubweaponById(subLoadout[1]);
  const sub1BaseCd = Math.max(1.5, sub1Def.cd - (sub1Def.id === 'rail_dart' && isSubCompatible(sub1Def.id, cls.id) ? 1.0 : 0));
  const sub2BaseCd = Math.max(1.5, sub2Def.cd - (sub2Def.id === 'rail_dart' && isSubCompatible(sub2Def.id, cls.id) ? 1.0 : 0));

  player = {
    x: WORLD_W / 2, y: WORLD_H - 200, r: 18, vx: 0, vy: 0, ang: -Math.PI / 2,
    classId: cls.id,
    subLoadout,
    ultId,
    hp: restoredRun ? Math.min(maxHp, Math.max(1, restoredRun.hp || maxHp)) : maxHp,
    maxHp,
    shield: restoredRun ? Math.min(maxShield, restoredRun.shield || 0) : maxShield,
    maxShield,
    shieldDelay: 0, shieldRecharging: false, shieldRipple: 0,
    killStacks: 0, stackTimer: 0, meteors: 0,
    shotCounter: 0,
    recoil: 0, charge: 0, chargeHoldTime: 0, wasManualHolding: false,
    comboStep: 0, lastComboStep: 0, lastSwingDir: 1, comboResetTimer: 0,
    orbitalBeam: null,
    fireCd: 0, bladeCd: 0, bladeSwing: 0,
    dashCd: 0, dashMax: 2.5 * getCdrMult(), dashTime: 0, dashHitSet: new Set(), invuln: 0, grazeCd: 0,
    sub1Cd: 0, sub1Max: sub1BaseCd * getCdrMult(),
    sub2Cd: 0, sub2Max: sub2BaseCd * getCdrMult(),
    ultCd: 10.0 * getCdrMult(), ultMax: 38.0 * getCdrMult(),
    ovTime: 0, whirlwindTimer: 0, whirlwindTick: 0, bloodrageTimer: 0, swarmTimer: 0,
    berserk: 0, frenzyTime: 0, muzzle: 0, webSlow: 0, afterimages: [], inAltar: false
  };
  cam.x = camClampX(player.x - W / ZOOM / 2);
  cam.y = camClampY(player.y - H / ZOOM / 2);
  joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
  lookTouch.active = false; lookTouch.id = null; lookTouch.manualTimer = 0;
  firing = false; mouse.down = false;

  enemies = []; bullets = []; eBullets = []; pickups = [];
  zones = []; barrels = []; supplyCrates = []; mines = []; altar = null;
  turrets = []; sanctuaryFields = []; tacticianDrones = []; tacticianFocusTarget = null;
  grenades = [];
  hologram = null; slashWaves = [];
  huntTimer = cls.huntMarkInterval || 0; orbitalStrikes = []; orbitalCd = 0;
  syncTacticianDrones();
  Vfx.reset();
  Vfx.initAmbient(stageObj.theme, W, H);

  runRunes = restoredRun && restoredRun.runRunes ? { ...restoredRun.runRunes } : {};
  const maxRooms = TOTAL_STAGES * SUBSTAGES_PER_STAGE;
  roomIdx = restoredRun && Number.isFinite(restoredRun.roomIdx)
    ? Math.max(0, Math.min(maxRooms - 1, restoredRun.roomIdx))
    : Math.max(0, Math.min(TOTAL_STAGES - 1, idx | 0)) * SUBSTAGES_PER_STAGE;
  roomWave = 0; roomTotalWaves = 2; roomSurvivalTimer = 0; roomCleared = false;
  roomPortal = null; waveTelegraphs = [];
  emergencyShieldUsed = Boolean(restoredRun && restoredRun.emergencyShieldUsed);
  act = restoredRun ? (restoredRun.act || 1) : 1;
  actKills = restoredRun ? (restoredRun.actKills || 0) : 0;
  actQuota = restoredRun ? (restoredRun.actQuota || 45) : 45;
  stageCoins = restoredRun ? (restoredRun.stageCoins || 0) : 0;
  kills = restoredRun ? (restoredRun.kills || 0) : 0;
  runTime = restoredRun ? (restoredRun.runTime || 0) : 0;
  endlessWave = restoredRun ? (restoredRun.endlessWave || 0) : 0;
  endlessBossTimer = restoredRun ? (restoredRun.endlessBossTimer || 60) : 60;
  endlessBossKills = restoredRun ? (restoredRun.endlessBossKills || 0) : 0;
  pendingEndlessBoss = null;
  syncTacticianDrones();

  hitStop = 0; hitStopCd = 0; bossWarnTimer = 0; activeEvent = null; eventBannerTimer = 0; bossKillSeq = null;
  bossKillLocked = false; stageSettled = false; lastBountySaveKills = 0;
  avatarHitTimer = 0; ultCutinTimer = 0; autoSaveTimer = 2.0;
  styleTier = 0; styleMeter = 0; barrelTimer = 4; supplyCrateTimer = 14; altarTimer = 14; spawnTimer = 0;
  state = 'play';

  document.getElementById('hubOverlay').classList.add('hidden');
  document.getElementById('armoryOverlay').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('resultOverlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('bossBarWrap').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  document.getElementById('ultCutin').classList.add('hidden');

  const clsTag = document.getElementById('hudClassTag');
  if (clsTag) {
    clsTag.textContent = `${cls.ico} ${cls.name}`;
    clsTag.style.borderColor = cls.col;
    clsTag.style.color = cls.col;
  }
  syncHudAvatarStyle(cls);
  syncCombatBtnLabels();
  updatePortraitHintVisibility();
  updateHUD();
  spawnBarrel(); spawnBarrel();
  spawnSupplyCrate();
  saveRunState();

  // Boss Rush Direct Trial Mode!
  if (gameMode === 'campaign' && bossRushMode && !restoredRun) {
    act = 4; updateActLabel();
    bossWarnTimer = 1.6;
    document.getElementById('bossWarnTitle').textContent = '⚠ BOSS WARNING ⚠';
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！（火力破甲共振就緒）`;
    document.getElementById('bossWarning').classList.remove('hidden');
    AudioSys.sfx('siren');
  } else if (gameMode === 'campaign') {
    enterRoom(roomIdx, Boolean(restoredRun));
  } else {
    updateActLabel();
    spawnPortalPack(hasAffix('doubleHorde') ? 12 : 10);
    AudioSys.setTempoBoost(1.0);
    AudioSys.setTrack(3);
    if (restoredRun) {
      showBanner(`▶ 已恢復進度：無盡煉獄（波次 ${endlessWave}）`, 2.8);
    } else if (save.affixes && save.affixes.length > 0) {
      const pct = Math.round(getAffixCoinBonus() * 100);
      showBanner(`🔥 煉獄詞綴已啟動（${save.affixes.length} 項 ｜ 魂幣 +${pct}%）`, 3.0);
    }
  }
};

/* ==================== 4. SPAWNER, 12x3 STAGE FLOW & EPIC BOSS (v6.8) ==================== */
const TOTAL_ROOMS = TOTAL_STAGES * SUBSTAGES_PER_STAGE;
const getCurrentRoom = () => getSubstageMeta(Math.floor(roomIdx / SUBSTAGES_PER_STAGE), (roomIdx % SUBSTAGES_PER_STAGE) + 1);

const isPointBlocked = (x, y, r = 28) => {
  if (x < 95 || x > WORLD_W - 95 || y < 110 || y > WORLD_H - 95) return true;
  for (const pl of pillars) {
    if (x + r > pl.x - 10 && x - r < pl.x + pl.w + 10 && y + r > pl.y - 10 && y - r < pl.y + pl.h + 10) return true;
  }
  return false;
};

const findSafeSpawn = (baseX, baseY, r = 28) => {
  let tx = Math.max(110, Math.min(WORLD_W - 110, baseX));
  let ty = Math.max(130, Math.min(WORLD_H - 110, baseY));
  if (!isPointBlocked(tx, ty, r)) return { x: tx, y: ty };
  for (let ring = 1; ring <= 8; ring++) {
    const rad = ring * 48;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI * 2 * k) / 8;
      const cx = Math.max(110, Math.min(WORLD_W - 110, tx + Math.cos(a) * rad));
      const cy = Math.max(130, Math.min(WORLD_H - 110, ty + Math.sin(a) * rad));
      if (!isPointBlocked(cx, cy, r)) return { x: cx, y: cy };
    }
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
};

const updateActLabel = () => {
  if (gameMode === 'endless') {
    document.getElementById('actTxt').textContent = `無盡煉獄 ｜ 擊殺 ${kills} ｜ 魔王 ${endlessBossKills}`;
  } else if (bossRushMode) {
    document.getElementById('actTxt').textContent = `魔王直通 ｜ ${stageObj.boss}`;
  } else {
    const rm = getCurrentRoom();
    document.getElementById('actTxt').textContent = `第 ${rm.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${rm.subIdx}/${SUBSTAGES_PER_STAGE} 小關`;
  }
};

const pickRoomEnemyTypes = (rm, count) => {
  const types = [];
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    if (rm.type === 'elite') {
      types.push(i < 2 ? 'shield' : (r < 0.45 ? 'artillery' : (r < 0.7 ? 'bomber' : 'swarmer')));
    } else {
      types.push(r < 0.25 ? 'artillery' : (r < 0.45 ? 'bomber' : 'swarmer'));
    }
  }
  return types;
};

const scheduleNextWaveTelegraph = () => {
  const rm = getCurrentRoom();
  const baseCount = hasAffix('doubleHorde') ? Math.min(14, Math.round((rm.waveSize || 7) * 1.4)) : (rm.waveSize || 7);
  const clusters = 2;
  const perCluster = Math.max(3, Math.ceil(baseCount / clusters));
  for (let c = 0; c < clusters; c++) {
    const ang = (Math.PI * 2 * c) / clusters + Math.random() * 1.1;
    const dist = 260 + Math.random() * 180;
    const safe = findSafeSpawn(player.x + Math.cos(ang) * dist, player.y + Math.sin(ang) * dist, 36);
    waveTelegraphs.push({
      x: safe.x,
      y: safe.y,
      r: 56,
      timer: 1.05,
      maxTimer: 1.05,
      types: pickRoomEnemyTypes(rm, perCluster)
    });
  }
  roomWave++;
};

const openNextRoomPortal = () => {
  if (roomIdx >= TOTAL_ROOMS - 1) return;
  const safePortal = findSafeSpawn(WORLD_W / 2, 165, 58);
  roomPortal = {
    x: safePortal.x,
    y: safePortal.y,
    r: 58,
    nextRoomIdx: roomIdx + 1,
    pulse: 0
  };
  saveRunState();
  const nextRm = getSubstageMeta(Math.floor((roomIdx + 1) / SUBSTAGES_PER_STAGE), ((roomIdx + 1) % SUBSTAGES_PER_STAGE) + 1);
  showBanner(`🌀 傳送門開啟！前往第 ${nextRm.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${nextRm.subIdx}/3 小關`, 1.2);
};

const onRoomCleared = () => {
  if (roomCleared || stageSettled) return;
  roomCleared = true;
  waveTelegraphs = [];
  const rm = getCurrentRoom();
  const coreReward = Math.round((35 + rm.stageIdx * 14 + rm.subIdx * 10) * (rm.coreMult || 1));
  stageCoins += coreReward;
  AudioSys.sfx('coin');

  if (rm.subIdx === SUBSTAGES_PER_STAGE) {
    // Stage Boss defeated: heal 35% HP + full shield, unlock next stage permanently
    const healHp = Math.round(player.maxHp * 0.35);
    player.hp = Math.min(player.maxHp, player.hp + healHp);
    if (player.maxShield > 0) player.shield = player.maxShield;
    save.cleared[rm.stageIdx] = true;
    const nextUnlock = Math.min(TOTAL_STAGES, rm.stageIdx + 2);
    if (nextUnlock > (save.maxUnlockedStage || 1)) {
      save.maxUnlockedStage = nextUnlock;
    }
    saveNow();
    Vfx.addShockwave(player.x, player.y, 130, '#4ade80', { lineWidth: 4, life: 0.4 });
    if (roomIdx >= TOTAL_ROOMS - 1) {
      finishStage(true);
      return;
    }
    showBanner(`👑 第 ${rm.stageIdx + 1} 大關魔王討伐！回復 35% 生命與滿護盾`, 1.2);
    openNextRoomPortal();
    return;
  }

  openRuneChoice({
    forcedRarity: rm.subIdx === 2 ? 'rare' : null,
    roomTitle: `第 ${rm.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${rm.subIdx}/3 小關清空！獲得 🪙${coreReward}`,
    onPicked: () => openNextRoomPortal()
  });
};

const enterRoom = (idx, isRestored = false) => {
  roomIdx = Math.max(0, Math.min(TOTAL_ROOMS - 1, idx));
  const rm = getCurrentRoom();
  act = rm.act;
  stageObj = STAGES[rm.stageId] || STAGES[0];
  pillars = stageObj.obs.map(([x, y, w, h]) => ({ x, y, w, h }));
  floorPattern = buildFloorCache(ctx, stageObj);
  Vfx.initAmbient(stageObj.theme, W, H);

  enemies = []; eBullets = []; waveTelegraphs = []; roomPortal = null; activeEvent = null;
  roomCleared = false;
  roomWave = 0;
  roomTotalWaves = rm.waves || 0;
  roomSurvivalTimer = 0;

  const safeStart = findSafeSpawn(WORLD_W / 2, WORLD_H - 220, 26);
  player.x = safeStart.x;
  player.y = safeStart.y;
  cam.x = camClampX(player.x - W / ZOOM / 2);
  cam.y = camClampY(player.y - H / ZOOM / 2);

  document.getElementById('bossBarWrap').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  updateActLabel();
  AudioSys.setTempoBoost(1.0);
  AudioSys.setTrack(rm.track || 1);

  if (rm.subIdx === 2) {
    spawnBarrel(); spawnBarrel();
  }
  saveRunState();

  if (rm.subIdx === SUBSTAGES_PER_STAGE || rm.type === 'stageboss' || rm.type === 'finalboss') {
    roomWave = 1;
    bossWarnTimer = 1.4;
    document.getElementById('bossWarnTitle').textContent = rm.type === 'finalboss' ? '⚠ 終焉王座魔王 ⚠' : `⚠ 第 ${rm.stageIdx + 1} 大關魔王 ⚠`;
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！`;
    document.getElementById('bossWarning').classList.remove('hidden');
    AudioSys.sfx('siren');
    return;
  }

  // Sub-stage 1/3 (Standard) or 2/3 (Elite)
  scheduleNextWaveTelegraph();
  for (const wt of waveTelegraphs) wt.timer = 0.35;
  showBanner(
    isRestored
      ? `▶ 恢復：第 ${rm.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${rm.subIdx}/3 小關【${rm.actName}】`
      : `⚔️ 第 ${rm.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${rm.subIdx}/3 小關【${rm.actName}】`,
    1.2
  );
};

// Stage-themed enemy livery (rust / lava / toxic / arc / frost / void / hellgold)
const THEME_COL = ['#b45309','#b91c1c','#4ade80','#6d5dfc','#9a3412','#b45309','#38bdf8','#b91c1c','#6d5dfc','#b91c1c','#7c3aed','#a16207'];
const themeCol = (fallback) => (gameMode === 'endless' || !stageObj || stageObj.id > 11) ? fallback : (THEME_COL[stageObj.id] || fallback);
const spawnEnemy = (type, x, y, customBossStage = null) => {
  const dMult = difficulty ? 1.6 : 1;
  const sMult = gameMode === 'endless' ? (1 + endlessWave * 0.25 + runTime / 240) : (1 + stageObj.id * 0.16);
  const hpAffix = hasAffix('ironBoss') ? 1.45 : 1;
  const spdAffix = hasAffix('turbo') ? 1.3 : 1;
  const elemState = { aura: null, auraT: 0, reactCd: 0, resonance: 0, resonanceMax: 55, vulnTimer: 0 };

  if (type === 'boss') {
    const bStage = customBossStage || stageObj;
    const bossEnt = createBossEntity(bStage, sMult * hpAffix, dMult, difficulty);
    bossEnt.spd *= spdAffix;
    if (hasAffix('ironBoss')) {
      bossEnt.maxShield = Math.round(bossEnt.maxShield * 1.5);
      bossEnt.shield = bossEnt.maxShield;
    }
    enemies.push(bossEnt);
    if ((bStage.id | 0) === 10) {       // 第 11 關：4 人議會（host 為隱形總血條，4 隻全滅才過關）
      const mhp = Math.round(bossEnt.maxHp / 4);
      bossEnt.councilHost = true; bossEnt.maxHp = mhp * 4; bossEnt.hp = bossEnt.maxHp;
      bossEnt.shield = 0; bossEnt.maxShield = 1; bossEnt.x = bossEnt.y = -9999;
      const sp = [[0.25, 200], [0.75, 200], [0.25, 340], [0.75, 340]];
      for (let k = 0; k < 4; k++) {
        enemies.push({ type: 'swarmer', council: k, x: WORLD_W * sp[k][0], y: sp[k][1], r: k === 2 ? 38 : 30, hp: mhp, maxHp: mhp,
          spd: [105, 70, 88, 190][k] * spdAffix, col: '#a855f7', atkCd: 1.2 + k * 0.45, slow: 0, stunMob: 0, flash: 0, ang: 0, ...elemState });
      }
      bossEnt.shield = 0;
    }
    document.getElementById('bossBarWrap').classList.remove('hidden');
    document.getElementById('shieldWrap').classList.remove('hidden');
    const resWrap = document.getElementById('resWrap');
    if (resWrap) resWrap.classList.remove('hidden');
    document.getElementById('bossName').textContent = `☠️ ${bStage.boss}`;
    { const bp = document.getElementById('bossPortrait'); if (bp) { bp.src = `./assets/bosses/boss_${(bStage.id | 0) + 1}.jpg`; bp.style.display = ''; } }
    showBanner(`⚠️ 警告：${bStage.boss} 現身！`, 1.6);
    AudioSys.setTrack(2);
    return;
  }
  if (type === 'miniboss') {
    const hp = Math.round(1450 * sMult * dMult * hpAffix);
    enemies.push({
      type: 'miniboss', name: `${stageObj.name}・菁英門神`, x: WORLD_W / 2, y: 230, r: 36,
      hp, maxHp: hp, spd: 112 * spdAffix, col: themeCol('#ff9100'), atkCd: 1.45, slow: 0, stunMob: 0, flash: 0, ang: 0,
      ...elemState, resonanceMax: 75
    });
    document.getElementById('bossBarWrap').classList.remove('hidden');
    document.getElementById('shieldWrap').classList.add('hidden');
    const resWrap = document.getElementById('resWrap');
    if (resWrap) resWrap.classList.add('hidden');
    document.getElementById('bossName').textContent = `🔥 菁英門神（擊破進入魔王戰）`;
    document.getElementById('bossX').textContent = 'MINI';
    return;
  }
  const cfg = ENEMY_CONFIGS[type];
  const hp = Math.round(cfg.hp * sMult * dMult * hpAffix);
  enemies.push({
    type, x, y, r: cfg.r, hp, maxHp: hp, spd: cfg.spd * (difficulty ? 1.12 : 1) * spdAffix,
    col: (type === 'golden' || type === 'bomber') ? cfg.col : themeCol(cfg.col), atkCd: 1.0 + Math.random(), slow: 0, stunMob: 0, flash: 0, ang: 0,
    life: type === 'golden' ? 18 : 999, ...elemState
  });
};

const spawnPortalPack = (count) => {
  const maxPack = hasAffix('doubleHorde') ? 12 : 8;
  const n = Math.min(maxPack, Math.max(1, count));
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

const isInsideAnyPillar = (x, y, pad = 34) => {
  for (const p of pillars) {
    if (x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad) return true;
  }
  return false;
};

const spawnSupplyCrate = () => {
  if (supplyCrates.length >= 2) return;
  let sx = WORLD_W / 2, sy = WORLD_H / 2;
  for (let tries = 0; tries < 12; tries++) {
    const tx = 210 + Math.random() * (WORLD_W - 420);
    const ty = 210 + Math.random() * (WORLD_H - 420);
    if (!isInsideAnyPillar(tx, ty, 38)) { sx = tx; sy = ty; break; }
  }
  const reward = Math.random() < 0.5 ? 'ultOrb' : 'frenzy';
  supplyCrates.push({ x: sx, y: sy, r: 22, hp: 55, maxHp: 55, reward, flash: 0 });
  Vfx.addShockwave(sx, sy, 95, reward === 'ultOrb' ? '#e040fb' : '#ffd000', { lineWidth: 4, life: 0.35 });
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
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！（火力破甲共振就緒）`;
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

// Tactician Winged Drone independent target acquisition (prefers low-HP or nearest enemy in view)
const findDroneTarget = (d, maxD = 640) => {
  let lowBest = null, lowScore = Infinity;
  let nearBest = null, nearD = maxD;
  for (const e of enemies) {
    if (e.dying || e._killed) continue;
    const dist = Math.hypot(e.x - d.x, e.y - d.y);
    if (dist > maxD) continue;
    if (dist < nearD) { nearD = dist; nearBest = e; }
    const hpFrac = e.hp / Math.max(1, e.maxHp);
    if (hpFrac <= 0.38) {
      const score = hpFrac * 420 + dist * 0.5;
      if (score < lowScore) { lowScore = score; lowBest = e; }
    }
  }
  return lowBest || nearBest;
};

// Fixed Signature Primary Weapon per Class (v6.5 — Distinct 2.5D Physics & Tactile Feedback)
const firePrimary = (forceCharged = false) => {
  if (!player || bullets.length >= MAX_BULLETS) return;
  const cls = getPlayerClass();
  const pri = cls.primary;
  const hpRatio = player.hp / Math.max(1, player.maxHp);
  const bloodBonus = runRunes.bloodRage ? (1 - hpRatio) * 0.6 : 0;
  const rofBonus = 1 + getStyle().rof + bloodBonus + (player.inAltar ? 0.5 : 0);
  const rampBonus = getRampBonus();
  const ovGhost = cls.id === 'ghost' && player.ovTime > 0;
  const bloodrage = cls.id === 'berserker' && player.bloodrageTimer > 0;

  let cdMult = (runRunes.rof ? 0.75 : 1) / (1 + rampBonus)
    * (player.berserk > 0 ? 0.58 : 1)
    * (player.frenzyTime > 0 ? 0.52 : 1)
    * (ovGhost ? (1 / 1.6) : 1) // Phantom Overdrive: fire rate +60%
    * (bloodrage ? 0.50 : 1)     // Bloodrage Avatar: attack speed 2x
    / rofBonus;
  player.fireCd = Math.max(0.06, pri.cd * cdMult);
  player.muzzle = 0.08;

  const baseDmg = pri.dmg * getDmgMult();

  // ① GHOST SNIPER: High-Energy Green Plasma Sniper Cannon (貫穿最多2敵 + 蓄力磁軌重砲 + 35ms頓幀)
  if (cls.id === 'ghost') {
    player.shotCounter = (player.shotCounter || 0) + 1;
    const isCharged = Boolean(forceCharged || ovGhost || (player.charge || 0) >= 0.99);
    if (isCharged) {
      if (!ovGhost) player.charge = 0;
    } else {
      // Auto-fire / tap shots accumulate energy ring toward next charged railgun
      player.charge = Math.min(1, (player.charge || 0) + (1 / Math.max(2, pri.chargeEvery || 3)));
    }
    player.recoil = isCharged ? 1.55 : 0.92;
    const dmg = baseDmg * (isCharged ? 2.25 : 1.0);
    const col = isCharged ? '#b8fff0' : '#2ef2a2';
    const r = isCharged ? 11 : 6.5;
    AudioSys.sfx('shoot', isCharged ? 4 : 6);
    Vfx.addShake(isCharged ? 6.4 : 1.9);
    Vfx.addShell(player.x, player.y, player.ang, '#2ef2a2', 1);

    const bx = player.x + Math.cos(player.ang) * 28;
    const by = player.y + Math.sin(player.ang) * 28;
    if (isCharged) {
      Vfx.addBeam(bx, by - 8, bx + Math.cos(player.ang) * 480, by - 8 + Math.sin(player.ang) * 480, '#2ef2a2', 14, 0.18);
      Vfx.addShockwave(bx, by, 54, '#86efac', { lineWidth: 3.5, life: 0.18 });
    } else {
      Vfx.addBeam(bx, by - 8, bx + Math.cos(player.ang) * 180, by - 8 + Math.sin(player.ang) * 180, '#2ef2a2', 4.5, 0.08);
    }

    bullets.push({
      x: bx,
      y: by,
      vx: Math.cos(player.ang) * (isCharged ? pri.spd * 1.18 : pri.spd),
      vy: Math.sin(player.ang) * (isCharged ? pri.spd * 1.18 : pri.spd),
      dmg, col, wId: 4, elem: 'toxic', src: 'pri', ov: ovGhost, r,
      life: pri.range / pri.spd,
      pierce: isCharged ? 8 : (pri.pierce ?? 2), // Regular: pierces up to 2 enemies
      bounces: (runRunes.ricochet ? 2 : 0) + (ovGhost ? 1 : 0),
      blast: isCharged ? 105 : 0,
      isChargedRail: isCharged,
      chargedHitstop: isCharged ? (pri.chargedHitstop || 0.035) : 0,
      chargedWaveDone: false,
      ignoreBlock: isCharged,
      shieldMult: isCharged ? 2.4 : 1.35,
      extraCrit: isCharged ? 0.22 : 0,
      plasmaCritBounce: ovGhost,
      hitSet: new Set()
    });
    return;
  }

  // ② INFERNO BERSERKER: Double-Headed Flame Skull Battleaxe (110°三段連斬＋中距月牙火浪雙判定)
  if (cls.id === 'berserker') {
    const step = player.comboStep || 0; // 0: 左揮 -> 1: 右揮 -> 2: 重劈擊退
    player.lastComboStep = step;
    player.lastSwingDir = step === 1 ? -1 : 1;
    player.comboStep = (step + 1) % 3;
    player.comboResetTimer = 1.45;
    player.bladeSwing = step === 2 ? 0.22 : 0.18; AudioSys.sfx("slash");
    const isHeavy = step === 2;

    AudioSys.sfx('shoot', 9);
    Vfx.addShake(isHeavy ? (bloodrage ? 7.0 : 5.8) : (bloodrage ? 3.8 : 2.6));

    // Layer 1: Generous 110° close-range melee cleave (relaxed depth + point-blank safety)
    const cleaveR = (pri.cleaveR || 165) * (isHeavy ? 1.18 : 1.0) * (bloodrage ? 1.25 : 1.0);
    const halfArc = ((pri.cleaveArcDeg || 110) * Math.PI / 180) * 0.5 * (bloodrage ? 1.22 : 1.0);
    const comboMult = isHeavy ? 1.48 : (step === 1 ? 1.15 : 1.05);

    Vfx.addConeArc(
      player.x, player.y, player.ang, cleaveR, halfArc * 2,
      isHeavy ? '#ff2a00' : '#ff6d00', isHeavy ? 0.24 : 0.18,
      { coreCol: isHeavy ? '#ffffff' : '#fff59d', dir: player.lastSwingDir }
    );
    if (isHeavy) {
      Vfx.addShockwave(player.x + Math.cos(player.ang) * 44, player.y + Math.sin(player.ang) * 44, cleaveR * 0.72, '#ff5722', { lineWidth: 5.5, life: 0.24 });
    }

    let meleeHitAny = false;
    for (const e of [...enemies]) {
      if (e.dying) continue;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      if (dist <= cleaveR + e.r) {
        let diff = Math.abs(Math.atan2(e.y - player.y, e.x - player.x) - player.ang);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= halfArc || dist < 76) {
          meleeHitAny = true;
          damageEnemy(e, baseDmg * comboMult, 9, 'pri', isHeavy ? 1.9 : 1.5, e.x, e.y, 'fire');
          // Heavy 3rd hit knockback
          if (isHeavy && !e._killed && e.type !== 'boss') {
            const ka = Math.atan2(e.y - player.y, e.x - player.x);
            moveWithWallSlide(e, Math.cos(ka) * 88, Math.sin(ka) * 88);
          }
          // Compatible homing_missiles synergy: axe strike on burning enemy triggers "爆燃" AoE!
          if (!e._killed && (e.burnTimer || 0) > 0) {
            e.burnTimer = 0;
            Vfx.addShockwave(e.x, e.y, 108, '#ff6d00', { lineWidth: 5.5, life: 0.28 });
            Vfx.addText(e.x, e.y - 36, '💥 爆燃引爆!', '#ffab40', 16, 'burn');
            explodeAt(e.x, e.y, 108, baseDmg * 0.95, -1, 'sub1', 1.7, 'fire');
          }
        }
      }
    }
    if (isHeavy && meleeHitAny) triggerHitStop(0.030);

    // Layer 2: Mid-range ground-skimming crescent flame wave (slices enemy bullets; 2x width in Bloodrage)
    if (slashWaves.length >= MAX_SLASH_WAVES) slashWaves.shift();
    const baseWaveR = isHeavy ? 104 : 86;
    slashWaves.push({
      x: player.x + Math.cos(player.ang) * 28,
      y: player.y + Math.sin(player.ang) * 28,
      vx: Math.cos(player.ang) * pri.spd,
      vy: Math.sin(player.ang) * pri.spd,
      ang: player.ang,
      r: bloodrage ? baseWaveR * 2.0 : baseWaveR,
      arc: bloodrage ? Math.PI * 210 / 180 : Math.PI * 150 / 180,
      isHeavy,
      isBloodrage: bloodrage,
      convert: false,
      detonateBurn: true,
      dmg: baseDmg * (isHeavy ? 1.05 : 0.88),
      life: 0.50,
      maxLife: 0.50,
      hitSet: new Set()
    });
    return;
  }

  // ③ AEGIS TACTICIAN: Thunder Warhammer (近距範圍電弧＋1.2s暈眩＋連鎖感電)
  player.bladeSwing = 0.20; AudioSys.sfx("slash");
  AudioSys.sfx('shoot', 1);
  Vfx.addShake(2.8);
  const hammerR = 148;
  const stunDur = pri.stunDur || 1.2;
  Vfx.addConeArc(player.x, player.y, player.ang, hammerR, 2.2, '#38bdf8', 0.20, { coreCol: '#facc15', dir: 1 });
  for (const e of [...enemies]) {
    if (e.dying) continue;
    const dist = Math.hypot(e.x - player.x, e.y - player.y);
    if (dist <= hammerR + e.r) {
      let diff = Math.abs(Math.atan2(e.y - player.y, e.x - player.x) - player.ang);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff <= 1.15 || dist < 72) {
        if (e.type !== 'boss') e.stunMob = Math.max(e.stunMob || 0, stunDur);
        damageEnemy(e, baseDmg * 1.15, 1, 'pri', 1.55, e.x, e.y, 'volt');
        Vfx.addBeam(player.x, player.y - 10, e.x, e.y - 10, '#38bdf8', 8, 0.16);
        // Chain shock to up to 2 nearby enemies
        let prev = e;
        const chained = new Set([e]);
        for (let ci = 0; ci < 2; ci++) {
          const nxt = enemies.find(ne => !ne.dying && !ne._killed && !chained.has(ne) && Math.hypot(ne.x - prev.x, ne.y - prev.y) < 210);
          if (!nxt) break;
          chained.add(nxt);
          if (nxt.type !== 'boss') nxt.stunMob = Math.max(nxt.stunMob || 0, stunDur * 0.65);
          Vfx.addBeam(prev.x, prev.y - 10, nxt.x, nxt.y - 10, '#7dd3fc', 5.5, 0.16);
          damageEnemy(nxt, baseDmg * 0.62, 1, 'combo', 1.2, nxt.x, nxt.y, 'volt');
          prev = nxt;
        }
      }
    }
  }
  // Forward thunder-arc wave projectile
  bullets.push({
    x: player.x + Math.cos(player.ang) * 24,
    y: player.y + Math.sin(player.ang) * 24,
    vx: Math.cos(player.ang) * pri.spd,
    vy: Math.sin(player.ang) * pri.spd,
    dmg: baseDmg * 0.92, col: '#38bdf8', wId: 1, elem: 'volt', src: 'pri', ov: false, r: 8,
    life: pri.range / pri.spd,
    pierce: 2, bounces: runRunes.ricochet ? 2 : 0,
    blast: 48, chainArc: 2, stunDur, shieldMult: 1.45,
    hitSet: new Set()
  });
};

// Dash (標配 ~2.5s 冷卻, 0.25s 無敵幀 + AudioSys.sfx('dash'); Tactician upgrades to 光盾衝撞)
const doDash = () => {
  if (!player || state !== 'play') return;
  const freeDash = player.classId === 'tactician' && (player.swarmTimer || 0) > 0;
  if (player.dashCd > 0 && !freeDash) return;
  const cls = getPlayerClass();
  player.dashTime = cls.dashDur;
  player.invuln = Math.max(player.invuln || 0, 0.25);
  player.dashMax = 2.5 * getCdrMult();
  player.dashCd = freeDash ? 0 : player.dashMax;
  player.dashHitSet = new Set();
  AudioSys.sfx('dash');
  if (runRunes.dashMine) mines.push({ x: player.x, y: player.y, t: 0.75, maxT: 0.75, r: 120, dmg: 135 * getDmgMult(), kind: 'dash' });

  if (cls.id === 'ghost') {
    const dl = cls.decoyLife || 3.0;
    hologram = { x: player.x, y: player.y, r: 22, life: dl, maxLife: dl, aggro: true };
    Vfx.addShockwave(player.x, player.y, 74, '#22ff66', { lineWidth: 3.5, life: 0.28 });
    Vfx.addText(player.x, player.y - 32, `🎯 幽影誘餌 ${dl}s!`, '#86efac', 14);
  } else if (cls.id === 'berserker') {
    Vfx.addBurst(player.x, player.y, '#ff4500', 14, 210);
    Vfx.addShockwave(player.x, player.y, 76, '#ff9100', { lineWidth: 4, life: 0.26 });
  } else if (cls.id === 'tactician') {
    // 光盾衝撞 (Shield Bash Dash)
    player.shieldRipple = 0.35;
    Vfx.addShockwave(player.x, player.y, 102, '#38bdf8', { lineWidth: 5.5, life: 0.28 });
    Vfx.addText(player.x, player.y - 32, '🛡️ 光盾衝撞!', '#facc15', 14);
  }

  const kbX = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const kbY = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const dx = joy.active ? joy.dx : kbX;
  const dy = joy.active ? joy.dy : kbY;
  const ang = (Math.hypot(dx, dy) > 0.1) ? Math.atan2(dy, dx) : player.ang;
  const dashSpd = 820 * cls.dashSpdMult;
  player.vx = Math.cos(ang) * dashSpd;
  player.vy = Math.sin(ang) * dashSpd;
  Vfx.addBurst(player.x, player.y, cls.col, 8, 150);
};

// 6 Universal Instant-Cooldown Subweapons (with Exact v6.5 Class Synergy Bonuses)
const executeSubweapon = (subId, slotTag = 'sub1') => {
  const compat = isSubCompatible(subId, player.classId);
  const dmgMult = getDmgMult();
  recordBountyProgress('subMaster', 1, 'add', false);

  if (subId === 'plasma_grenade') {
    // 1. 電漿集束手雷: parabolic throw -> impact blast + splits into 3 bouncing cluster sub-grenades
    // Ghost synergy: marks hit enemies with 4s "電漿易傷" (+15% Ghost primary dmg)
    const dist = 210;
    const tx = Math.max(70, Math.min(WORLD_W - 70, player.x + Math.cos(player.ang) * dist));
    const ty = Math.max(70, Math.min(WORLD_H - 70, player.y + Math.sin(player.ang) * dist));
    if (grenades.length >= MAX_GRENADES) grenades.shift();
    grenades.push({
      sx: player.x, sy: player.y,
      x: player.x, y: player.y,
      tx, ty,
      z: 14, peakZ: 82,
      t: 0, dur: 0.28,
      sub: false,
      dmg: 132 * dmgMult,
      slotTag,
      compat
    });
    Vfx.addBurst(player.x + Math.cos(player.ang) * 16, player.y + Math.sin(player.ang) * 16, '#22ff66', 6, 140);
    return;
  }

  if (subId === 'rail_dart') {
    // 2. 高壓磁軌穿甲針: zero-drop instant ultra-fast armor-ignoring piercer; Ghost synergy -> +20% crit, -1s CD
    const dmg = 170 * dmgMult;
    const tx = player.x + Math.cos(player.ang) * 1050;
    const ty = player.y + Math.sin(player.ang) * 1050;
    Vfx.addBeam(player.x, player.y - 10, tx, ty - 10, compat ? '#22ff66' : '#38bdf8', 16, 0.24);
    Vfx.addShockwave(player.x, player.y, 76, '#38bdf8', { lineWidth: 4, life: 0.22 });
    const extraCrit = compat ? 0.20 : 0;
    for (const e of [...enemies]) {
      if (e.dying) continue;
      if (pointToSegDist(e.x, e.y, player.x, player.y, tx, ty) < e.r + 22) {
        damageEnemy(e, dmg, -1, slotTag, 3.2, e.x, e.y, 'volt', extraCrit, true);
        Vfx.addBurst(e.x, e.y, '#38bdf8', 8, 220);
      }
    }
    if (compat) Vfx.addText(player.x, player.y - 34, '⚡ 相容穿甲 暴擊+20%!', '#86efac', 13);
    return;
  }

  if (subId === 'homing_missiles') {
    // 3. 追蹤微型飛彈: 3 auto-curving missiles locking forward targets; Berserker synergy -> 3s burn (detonated by axe!)
    const dmg = 74 * dmgMult;
    const alive = enemies
      .filter(e => !e.dying)
      .sort((a, b) => {
        let da = Math.abs(Math.atan2(a.y - player.y, a.x - player.x) - player.ang);
        if (da > Math.PI) da = Math.PI * 2 - da;
        let db = Math.abs(Math.atan2(b.y - player.y, b.x - player.x) - player.ang);
        if (db > Math.PI) db = Math.PI * 2 - db;
        const sa = (da <= 1.35 ? 0 : 500) + Math.hypot(a.x - player.x, a.y - player.y);
        const sb = (db <= 1.35 ? 0 : 500) + Math.hypot(b.x - player.x, b.y - player.y);
        return sa - sb;
      });
    Vfx.addBurst(player.x, player.y, '#ff9100', 10, 190);
    for (let i = 0; i < 3; i++) {
      const a = player.ang + (i - 1) * 0.34;
      const targetRef = alive.length > 0 ? alive[i % alive.length] : null;
      bullets.push({
        x: player.x + Math.cos(a) * 18, y: player.y + Math.sin(a) * 18,
        vx: Math.cos(a) * 600, vy: Math.sin(a) * 600,
        dmg, col: '#ff9100', wId: -1, elem: 'fire', src: slotTag, r: 7, life: 2.2,
        homing: true, swarm: true, targetRef, blast: 68, shieldMult: 1.6, pierce: 0, bounces: 0,
        applyBurn: compat ? 3.0 : 0,
        hitSet: new Set()
      });
    }
    if (compat) Vfx.addText(player.x, player.y - 34, '🔥 相容灼燒飛彈 (3s)!', '#ff9100', 13);
    return;
  }

  if (subId === 'lava_mine') {
    // 4. 燃燒熔岩地雷: 5s lava zone ahead/underfoot dealing DoT + slow; Berserker synergy -> radius +25% & +3 HP/s while inside
    const mx = Math.max(80, Math.min(WORLD_W - 80, player.x + Math.cos(player.ang) * 145));
    const my = Math.max(80, Math.min(WORLD_H - 80, player.y + Math.sin(player.ang) * 145));
    const baseRad = 108;
    const rad = compat ? Math.round(baseRad * 1.25) : baseRad; // 135 when compatible (+25%)
    pushZone({
      x: mx, y: my, r: rad, life: 5.0, maxLife: 5.0, tick: 0.05,
      dmg: 36 * dmgMult, elem: 'fire', hostile: false,
      slowDur: 0.75,
      healBerserker: compat,
      healTimer: 0.45
    });
    Vfx.addShockwave(mx, my, rad, '#ff4500', { lineWidth: 5, life: 0.34 });
    Vfx.addExplosionGlow(mx, my, '#ff5722', rad * 1.1, 0.3);
    Vfx.addText(mx, my - 30, compat ? '🌋 強化熔岩區 (+25%｜+3HP/s)!' : '🌋 熔岩火區 5s!', '#ff9100', 14);
    return;
  }

  if (subId === 'sentry_turret') {
    // 5. 自動機槍砲台: 10s rotating auto-turret; Tactician synergy -> 13s & focuses drone target
    const tx = Math.max(70, Math.min(WORLD_W - 70, player.x + Math.cos(player.ang) * 90));
    const ty = Math.max(70, Math.min(WORLD_H - 70, player.y + Math.sin(player.ang) * 90));
    const dur = compat ? 13.0 : 10.0;
    if (turrets.length >= 2) turrets.shift();
    turrets.push({
      x: tx, y: ty, ang: player.ang,
      life: dur, maxLife: dur,
      fireCd: 0.12, muzzle: 0,
      dmg: 26 * dmgMult,
      compat
    });
    Vfx.addShockwave(tx, ty, 84, compat ? '#38bdf8' : '#facc15', { lineWidth: 4, life: 0.28 });
    Vfx.addText(tx, ty - 28, compat ? '🤖 相容砲台 13s!' : '🤖 自動砲台 10s!', '#facc15', 14);
    return;
  }

  if (subId === 'cryo_wave') {
    // 6. 極凍震盪波: forward cone freeze (1.5s) + strong knockback; Tactician synergy -> 2.3s freeze & +15% shield
    const coneR = 245;
    const halfArc = 1.12;
    const freezeDur = compat ? 2.3 : 1.5;
    const dmg = 96 * dmgMult;
    Vfx.addConeArc(player.x, player.y, player.ang, coneR, halfArc * 2, '#7ce8ff', 0.30, { coreCol: '#ffffff', dir: 1 });
    Vfx.addShockwave(player.x + Math.cos(player.ang) * 35, player.y + Math.sin(player.ang) * 35, coneR * 0.78, '#7ce8ff', { lineWidth: 6.5, life: 0.34 });
    Vfx.addBurst(player.x + Math.cos(player.ang) * 30, player.y + Math.sin(player.ang) * 30, '#7ce8ff', 14, 240);
    for (const e of [...enemies]) {
      if (e.dying) continue;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      if (dist <= coneR + e.r) {
        let diff = Math.abs(Math.atan2(e.y - player.y, e.x - player.x) - player.ang);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= halfArc || dist < 95) {
          e.slow = Math.max(e.slow || 0, freezeDur + 1.0);
          e.frozenTimer = Math.max(e.frozenTimer || 0, freezeDur);
          if (e.type !== 'boss') {
            e.stunMob = Math.max(e.stunMob || 0, freezeDur);
            const ka = Math.atan2(e.y - player.y, e.x - player.x);
            moveWithWallSlide(e, Math.cos(ka) * 110, Math.sin(ka) * 110);
          }
          damageEnemy(e, dmg, -1, slotTag, 1.8, e.x, e.y, 'ice');
        }
      }
    }
    if (compat && player.maxShield > 0) {
      const rec = Math.round(player.maxShield * 0.10);
      player.shield = Math.min(player.maxShield, player.shield + rec);
      Vfx.addText(player.x, player.y - 36, `❄️ +${rec} 護盾 & 凍結!`, '#7ce8ff', 14, 'freeze');
    }
    return;
  }

  if (subId === 'emp_pulse') {
    const r = 240;
    const dmg = 95 * getDmgMult();
    const shredMult = compat ? 2.45 : 2.1;
    Vfx.addShockwave(player.x, player.y, r, '#60a5fa', { lineWidth: 5, life: 0.35 });
    for (const e of enemies) {
      if (e.dying || e._killed) continue;
      if (Math.hypot(e.x - player.x, e.y - player.y) <= r + e.r) {
        if (e.type !== 'boss') e.stun = Math.max(e.stun || 0, 1.2);
        damageEnemy(e, dmg, -1, slotTag, shredMult, e.x, e.y, 'volt');
      }
    }
    return;
  }

  if (subId === 'ricochet_disc') {
    const dmg = 88 * getDmgMult();
    const maxBounces = compat ? 5 : 4;
    let curX = player.x, curY = player.y;
    const hitSet = new Set();
    for (let step = 0; step < maxBounces; step++) {
      let best = null, bd = 460;
      for (const e of enemies) {
        if (e.dying || e._killed || hitSet.has(e)) continue;
        const d = Math.hypot(e.x - curX, e.y - curY);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) break;
      hitSet.add(best);
      Vfx.addBeam(curX, curY - 10, best.x, best.y - 10, '#34d399', 6, 0.22);
      damageEnemy(best, dmg, -1, slotTag, 1.5, best.x, best.y, 'toxic');
      curX = best.x; curY = best.y;
    }
    if (hitSet.size === 0) {
      Vfx.addBeam(player.x, player.y - 10, player.x + Math.cos(player.ang) * 320, player.y - 10 + Math.sin(player.ang) * 320, '#34d399', 6, 0.18);
    }
    return;
  }

  if (subId === 'shockwave_slam') {
    const r = 215;
    const dmg = 110 * getDmgMult();
    Vfx.addShockwave(player.x, player.y, r, '#f97316', { lineWidth: 6, life: 0.34 });
    Vfx.addShake(8);
    for (const e of enemies) {
      if (e.dying || e._killed) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d <= r + e.r) {
        if (e.type !== 'boss') {
          const ka = Math.atan2(e.y - player.y, e.x - player.x);
          moveWithWallSlide(e, Math.cos(ka) * 140, Math.sin(ka) * 140);
        }
        if (compat) e.burn = Math.max(e.burn || 0, 3.0);
        damageEnemy(e, dmg, -1, slotTag, 1.6, e.x, e.y, 'fire');
      }
    }
    return;
  }

  if (subId === 'sawblade_orbit') {
    const dur = compat ? 5.0 : 4.0;
    const dmg = 52 * getDmgMult();
    Vfx.addShockwave(player.x, player.y, 130, '#fb7185', { lineWidth: 4, life: 0.3 });
    // Immediate radial sawblade sweep + lingering lava/blade ring zone around player
    zones.push({ x: player.x, y: player.y, r: 125, life: dur, maxLife: dur, dps: dmg * 1.4, tick: 0, col: '#fb7185', followPlayer: true });
    for (const e of enemies) {
      if (e.dying || e._killed) continue;
      if (Math.hypot(e.x - player.x, e.y - player.y) <= 135 + e.r) {
        damageEnemy(e, dmg, -1, slotTag, 1.4, e.x, e.y, 'fire');
      }
    }
    return;
  }

  if (subId === 'aegis_drone') {
    const clearR = 230;
    for (let i = eBullets.length - 1; i >= 0; i--) {
      const b = eBullets[i];
      if (Math.hypot(b.x - player.x, b.y - player.y) <= clearR) {
        eBullets.splice(i, 1);
      }
    }
    const baseRec = player.maxShield > 0 ? Math.round(player.maxShield * (compat ? 0.34 : 0.25)) : Math.round(player.maxHp * 0.12);
    if (player.maxShield > 0) {
      player.shield = Math.min(player.maxShield, player.shield + baseRec);
      Vfx.addText(player.x, player.y - 36, `🐝 +${baseRec} 護盾 & 清彈!`, '#38bdf8', 14, 'heal');
    } else {
      player.hp = Math.min(player.maxHp, player.hp + baseRec);
      Vfx.addText(player.x, player.y - 36, `🐝 +${baseRec} HP & 清彈!`, '#4ade80', 14, 'heal');
    }
    Vfx.addShockwave(player.x, player.y, clearR, '#38bdf8', { lineWidth: 4.5, life: 0.35 });
    return;
  }

  if (subId === 'arc_pylon') {
    const tx = Math.max(100, Math.min(WORLD_W - 100, player.x + Math.cos(player.ang) * 95));
    const ty = Math.max(120, Math.min(WORLD_H - 100, player.y + Math.sin(player.ang) * 95));
    turrets.push({
      x: tx, y: ty, life: 7.0, maxLife: 7.0, cd: 0.15, ang: player.ang,
      synergy: compat, isArcPylon: true, chainCount: compat ? 4 : 3
    });
    Vfx.addShockwave(tx, ty, 78, '#a855f7', { lineWidth: 3.5, life: 0.28 });
    return;
  }
};

const castSubSlot = (slotIdx) => {
  if (!player || state !== 'play') return false;
  const cdKey = slotIdx === 0 ? 'sub1Cd' : 'sub2Cd';
  const maxKey = slotIdx === 0 ? 'sub1Max' : 'sub2Max';
  if (player[cdKey] > 0) return false;
  const sub = getSubDefForSlot(slotIdx);
  const compat = isSubCompatible(sub.id, player.classId);
  const baseCd = Math.max(1.5, sub.cd - (sub.id === 'rail_dart' && compat ? 1.0 : 0));
  player[maxKey] = baseCd * getCdrMult();
  player[cdKey] = player[maxKey];
  AudioSys.sfx(slotIdx === 0 ? 'sub1' : 'sub2');
  Vfx.addShake(slotIdx === 0 ? 5.2 : 6.8);
  addStyle(10);
  executeSubweapon(sub.id, slotIdx === 0 ? 'sub1' : 'sub2');
  if (slotIdx === 1 && runRunes.dualSub) {
    executeSubweapon(getSubDefForSlot(0).id, 'sub1');
  }
  return true;
};

const doSub1 = () => castSubSlot(0);
const doSub2 = () => castSubSlot(1);

// 6 Exclusive Class Ultimates (2-choose-1 per class) + 0.4s Cut-in
const doUlt = () => {
  if (!player || state !== 'play' || player.ultCd > 0) return false;
  const cls = getPlayerClass();
  const ultDef = getActiveUltDef(cls);
  player.ultMax = 38.0 * getCdrMult();
  player.ultCd = player.ultMax;
  AudioSys.sfx('ult');
  Vfx.setShake(16);
  addStyle(22);
  Vfx.triggerChromatic(0.12, 1.25);
  Vfx.triggerScreenFlash(ultDef.col || '#fff4b8', 0.14, 0.28);
  triggerUltCutin(cls, ultDef);
  showBanner(`${ultDef.ico} ${ultDef.name} 發動！`, 2.6);

  const dmgMult = getDmgMult();
  const boss = enemies.find(e => e.type === 'boss');
  if (boss) boss._ultDmgTaken = 0;

  if (ultDef.id === 'orbital_plasma') {
    // Ghost 1: 1.5s continuous super-wide emerald plasma destruction beam piercing entire arena & forcing armor break
    player.orbitalBeam = {
      life: 1.5,
      maxLife: 1.5,
      tick: 0,
      width: 68,
      length: 1450,
      dmgPerTick: 118 * dmgMult
    };
    Vfx.addShockwave(player.x, player.y, 190, '#22ff66', { lineWidth: 7.5, life: 0.4 });
  } else if (ultDef.id === 'phantom_overdrive') {
    // Ghost 2: 8s fire rate +60%, zero-charge heavy railgun shots, move speed +25%, crit ricochet to 1 nearby enemy
    player.ovTime = 8.0;
    player.charge = 1.0;
    Vfx.addShockwave(player.x, player.y, 165, '#4ade80', { lineWidth: 6, life: 0.36 });
  } else if (ultDef.id === 'flame_whirlwind') {
    // Berserker 1: 2.0s 360° high-speed spin (super armor + 50% dmg reduction), continuous 360° flame waves, +4 HP per hit
    player.whirlwindTimer = 2.0;
    player.whirlwindTick = 0;
    Vfx.addShockwave(player.x, player.y, 210, '#ff5722', { lineWidth: 8, life: 0.4 });
  } else if (ultDef.id === 'bloodrage_avatar') {
    // Berserker 2: 8s doubled fire wave width & attack speed, move speed +30%, fatal damage locks HP at 1 HP
    player.bloodrageTimer = 8.0;
    Vfx.addShockwave(player.x, player.y, 185, '#ff1744', { lineWidth: 7, life: 0.38 });
  } else if (ultDef.id === 'swarm_protocol') {
    // Tactician 1: 10s +4 extra winged drones (6 total firing simultaneously) + 0 CD Shield Bash Dash
    player.swarmTimer = 10.0;
    player.dashCd = 0;
    syncTacticianDrones();
    Vfx.addShockwave(player.x, player.y, 175, '#38bdf8', { lineWidth: 6, life: 0.36 });
  } else if (ultDef.id === 'sanctuary_field') {
    // Tactician 2: 8s larger gold-blue field following player, 45% slow, lightning every 0.6s, +5% HP & +5% Shield per sec
    sanctuaryFields.push({
      x: player.x, y: player.y, r: 255,
      life: 8.0, maxLife: 8.0,
      followPlayer: true,
      boltCd: 0.05, healCd: 0.5,
      dmg: 145 * dmgMult
    });
    Vfx.addShockwave(player.x, player.y, 255, '#facc15', { lineWidth: 7, life: 0.42 });
  }
  return true;
};

const pointToSegDist = (px, py, x1, y1, x2, y2) => {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 < 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
};

/* ==================== 6. ELEMENTAL REACTIONS & BOSS DAMAGE ==================== */
const applyElementAndReact = (e, elem, baseDmg) => {
  if (!elem || !e || e.hp <= 0 || e.dying || e._killLocked) return;
  const effElem = elem === 'void' ? (['fire','volt','ice','toxic'][Math.floor(Math.random() * 4)]) : elem;
  if (e.aura && e.aura !== effElem && e.reactCd <= 0) {
    const pair = [e.aura, effElem].sort().join('+');
    const elemMult = getElemComboMult();
    const reactBase = baseDmg * elemMult;
    let reacted = false;
    if (pair === 'fire+ice') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(24);
      Vfx.addBurst(e.x, e.y, '#7ce8ff', 18, 260);
      Vfx.addText(e.x, e.y - 44, '💎 碎冰重擊！', '#7ce8ff', 17);
      damageEnemy(e, reactBase * 2.8, -1, 'combo', 3.2);
      explodeAt(e.x, e.y, 120, reactBase * 1.4, -1, 'combo', 2.0);
    } else if (pair === 'toxic+volt') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(24);
      Vfx.addBurst(e.x, e.y, '#76ff03', 20, 280);
      Vfx.addText(e.x, e.y - 44, '☣️ 毒氣引爆！', '#76ff03', 17);
      explodeAt(e.x, e.y, 175, reactBase * 2.1, -1, 'combo', 2.4);
    } else if (pair === 'fire+volt') {
      reacted = true; e.aura = null; e.auraT = 0; e.reactCd = 0.4;
      AudioSys.sfx('combo'); addStyle(22);
      Vfx.addBurst(e.x, e.y, '#ffe600', 18, 280);
      Vfx.addText(e.x, e.y - 44, '⚡ 超載震爆！', '#ffe600', 17);
      for (const ne of [...enemies]) {
        if (Math.hypot(ne.x - e.x, ne.y - e.y) < 155) {
          if (ne.type !== 'boss') ne.stunMob = Math.max(ne.stunMob || 0, 0.8);
          damageEnemy(ne, reactBase * 1.8, -1, 'combo', 2.5);
        }
      }
    }
    if (reacted) {
      recordBountyProgress('elemMaster', 1, 'add', false);
      addResonance(e, 30);
      return;
    }
  }
  e.aura = effElem; e.auraT = 5.0;
};

const triggerArmorBreakResonance = (e) => {
  if (!e || e.hp <= 0 || e.dying || e._killLocked || e._killed) return;
  e.resonance = 0;
  e.vulnTimer = 4.0;
  AudioSys.sfx('combo');
  Vfx.addShake(10);
  addStyle(22);
  Vfx.addShockwave(e.x, e.y, 175, '#ff9100', { lineWidth: 6.5, life: 0.36 });
  Vfx.addShockwave(e.x, e.y, 125, '#00e5ff', { lineWidth: 4, life: 0.30, innerRing: false });
  Vfx.addExplosionGlow(e.x, e.y, '#ff9100', 170, 0.32);
  Vfx.addBurst(e.x, e.y, '#ffe600', 20, 280);
  Vfx.addText(e.x, e.y - 46, '💥 破甲共振！易傷 +25% (4s)', '#ffab40', 16);

  if (e.type === 'boss' && !e.isStunned && e.shield > 0) {
    const shShred = Math.round(e.maxShield * 0.18);
    e.shield = Math.max(0, e.shield - shShred);
    if (e.shield <= 0) triggerBossShieldBreak(e);
  }

  const trueDmg = e.type === 'boss'
    ? Math.max(120, Math.round(e.maxHp * 0.04))
    : Math.max(60, Math.round(e.maxHp * 0.35));
  damageEnemy(e, trueDmg, -1, 'resonance', 1.0, e.x, e.y, null, 0, true);

  const aoeDmg = Math.max(70, Math.round(trueDmg * 0.55));
  for (const ne of [...enemies]) {
    if (ne === e || ne.dying || ne._killed) continue;
    if (Math.hypot(ne.x - e.x, ne.y - e.y) < 175 + ne.r) {
      ne.vulnTimer = Math.max(ne.vulnTimer || 0, 4.0);
      damageEnemy(ne, aoeDmg, -1, 'resonance', 1.0, ne.x, ne.y, null, 0, true);
    }
  }
};

const addResonance = (e, amount) => {
  if (!e || e.hp <= 0 || e.dying || e._killLocked || e._killed || !Number.isFinite(amount) || amount <= 0) return;
  const maxRes = e.resonanceMax || (e.type === 'boss' ? 100 : e.type === 'miniboss' ? 75 : 55);
  e.resonanceMax = maxRes;
  e.resonance = (e.resonance || 0) + amount;
  if (e.resonance >= maxRes) {
    triggerArmorBreakResonance(e);
  }
};

const safePushPlayer = (bx, by, distAmt) => {
  if (!player || !Number.isFinite(distAmt) || distAmt <= 0) return;
  const dx = player.x - bx, dy = player.y - by;
  const d = Math.max(0.001, Math.hypot(dx, dy));
  const totalDx = (dx / d) * distAmt;
  const totalDy = (dy / d) * distAmt;
  const steps = Math.max(1, Math.ceil(distAmt / Math.max(6, player.r * 0.5)));
  for (let i = 0; i < steps; i++) {
    moveWithWallSlide(player, totalDx / steps, totalDy / steps);
  }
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
  Vfx.addDiamonds(e.x, e.y, '#bfeaff', 18);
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
  if (!b || b.dying || b._killLocked || b._killed || bossKillLocked || bossKillSeq || stageSettled) return;
  bossKillLocked = true;
  b._killLocked = true;
  b.hp = 0;
  b.dying = true;
  clearBossState(b);
  b.isStunned = false;
  b.phaseInvulnTimer = 0;
  eBullets = [];
  zones = zones.filter(z => !z.hostile);
  hitStop = 0;
  player.invuln = Math.max(player.invuln, 2.2);

  bossKillSeq = {
    boss: b,
    timer: 1.5,
    duration: 1.5,
    boomCd: 0.04,
    boomCount: 0,
    finalBlastDone: false,
    settled: false,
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

const damageEnemy = (e, dmg, wId, src, shieldMult = 1.0, hitX = null, hitY = null, elem = null, extraCrit = 0, ignoreBlock = false) => {
  if (!e || e.hp <= 0 || e.dying || e._killLocked || e._killed || !Number.isFinite(dmg)) return;
  if (e.councilHost) return;
  if (e.type === 'boss' && (bossKillLocked || bossKillSeq)) return;
  if (e.type === 'boss' && e.phaseInvulnTimer > 0) { Vfx.addText(e.x, e.y - 42, '霸體無敵！', '#ff9100', 14); return; }

  const isTrueDmg = src === 'resonance';

  if (!isTrueDmg && e.type === 'shield' && src === 'pri' && hitX !== null && !ignoreBlock) {
    const angToHit = Math.atan2(hitY - e.y, hitX - e.x);
    let diff = Math.abs(angToHit - e.ang);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < 1.15) {
      dmg *= 0.35; Vfx.addText(e.x, e.y - 24, '格擋', '#94a3b8', 11); Vfx.addBurst(hitX, hitY, '#e2e8f0', 3, 100);
    }
  }

  const cls = getPlayerClass();
  if (!isTrueDmg && cls.longRangeMaxBonus > 0 && player && (src === 'pri' || src === 'sub1' || src === 'sub2')) {
    const distToEnemy = Math.hypot(e.x - player.x, e.y - player.y);
    const lrFrac = Math.max(0, Math.min(1, (distToEnemy - 120) / 400));
    if (lrFrac > 0) dmg *= (1 + lrFrac * cls.longRangeMaxBonus);
  }

  // Armor-Break Resonance vulnerability (+25% damage taken for 4s)
  const isVuln = !isTrueDmg && (e.vulnTimer || 0) > 0;
  if (isVuln) dmg *= 1.25;

  let crit = false;
  if (!isTrueDmg) {
    const bloodCrit = runRunes.bloodRage ? (1 - player.hp / Math.max(1, player.maxHp)) * 0.6 : 0;
    const huntCrit = e.huntMark && (src === 'pri' || src === 'sub1' || src === 'sub2');
    if (huntCrit || Math.random() < 0.08 + save.upg.crit * 0.05 + getBountyBonus().crit + cls.critBonus + bloodCrit + (extraCrit || 0)) { dmg *= 1.75; crit = true; }
    e.lastHitCrit = crit;
  }

  if (e.type === 'boss' && src === 'ult') {
    dmg *= 0.45;
    const cap = e.maxHp * 0.18;
    const rem = Math.max(0, cap - (e._ultDmgTaken || 0));
    dmg = Math.min(dmg, rem);
    e._ultDmgTaken = (e._ultDmgTaken || 0) + dmg;
    if (dmg <= 1) return;
  }

  // Universal 100% weapon damage to all 12 bosses (no weakness penalty!)
  if (e.type === 'boss') {
    if (!isTrueDmg && !e.isStunned && e.shield > 0) {
      const hasMirage = e.bossId === 9 && Array.isArray(e.constructs) && e.constructs.some(c => c.kind === 'mirage');
      const mirageFocusMult = hasMirage ? 1.85 : 1.0;
      const shDmg = dmg * shieldMult * getShredMult() * mirageFocusMult * (src === 'pri' ? 0.90 : 1.25);
      e.shield = Math.max(0, e.shield - shDmg);
      if (hasMirage && Math.random() < 0.25) {
        Vfx.addText(e.x, e.y - 46, '💠 看破真身！快速削盾!', '#22d3ee', 14);
      }
      if (e.shield <= 0) {
        triggerBossShieldBreak(e);
      }
    } else if (!isTrueDmg && e.isStunned) {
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

  // Ghost Sniper + plasma_grenade synergy: +15% primary weapon damage on marked targets
  if (src === 'pri' && player && player.classId === 'ghost' && (e.plasmaVuln || 0) > 0) {
    dmg *= 1.15;
  }

  e.hp -= dmg; e.flash = 0.06;
  Vfx.addSparks(e.x, e.y, e.type === 'boss' ? '#ffd000' : '#ffe08a', e.type === 'boss' ? 4 : 5);
  AudioSys.sfx('hit');
  if (src === 'pri' && player.ultCd > 0) player.ultCd = Math.max(0, player.ultCd - 0.15);

  // Semantic Floating Combat Text (object-pooled in Vfx) + Crit Micro-Hitstop (25ms)
  if (isTrueDmg) {
    Vfx.addText(e.x, e.y - 32, `💥 真傷 ${Math.round(dmg)}`, '#ffab40', 16, 'crit');
  } else if (e.type === 'boss' && e.isStunned) {
    Vfx.addText(e.x, e.y - 30, `破防 1.8x! ${Math.round(dmg)}`, '#ffd000', 17, 'crit');
  } else if (crit) {
    Vfx.addDamageText(e.x, e.y, dmg, 'crit');
    if (src === 'pri' || src === 'sub1' || src === 'sub2' || src === 'blade') {
      triggerHitStop(0.025);
    }
  } else if (elem === 'fire' || src === 'burn') {
    Vfx.addDamageText(e.x, e.y, dmg, 'burn');
  } else if (elem === 'volt') {
    Vfx.addDamageText(e.x, e.y, dmg, 'shock');
  } else if (elem === 'ice') {
    Vfx.addDamageText(e.x, e.y, dmg, 'freeze');
  } else if (isVuln) {
    Vfx.addText(e.x, e.y - 28, `易傷! ${Math.round(dmg)}`, '#fb923c', 14, 'normal');
  } else {
    Vfx.addDamageText(e.x, e.y, dmg, 'normal');
  }

  // Ghost Sniper phantom_overdrive: crits automatically ricochet to 1 nearby enemy
  if (crit && src === 'pri' && player && player.classId === 'ghost' && player.ovTime > 0 && !isTrueDmg) {
    let nxt = null, nd = 320;
    for (const oe of enemies) {
      if (oe !== e && !oe.dying && !oe._killed) {
        const dd = Math.hypot(oe.x - e.x, oe.y - e.y);
        if (dd < nd) { nd = dd; nxt = oe; }
      }
    }
    if (nxt) {
      Vfx.addBeam(e.x, e.y - 10, nxt.x, nxt.y - 10, '#22ff66', 5.5, 0.15);
      damageEnemy(nxt, dmg * 0.55, -1, 'combo', 1.2, nxt.x, nxt.y, 'toxic');
    }
  }

  // Accumulate Armor-Break Resonance on sustained hits (elemental combos add extra +30)
  if (!isTrueDmg && e.hp > 0 && !e.dying && !e._killLocked) {
    let resGain = 6;
    if (src === 'pri') resGain = 9;
    else if (src === 'sub1') resGain = 12;
    else if (src === 'sub2') resGain = 15;
    else if (src === 'ult') resGain = 18;
    else if (src === 'blade' || src === 'dash') resGain = 10;
    addResonance(e, resGain);
  }

  if (elem && src !== 'combo' && src !== 'burn' && !isTrueDmg && e.hp > 0 && !e.dying && !e._killLocked) applyElementAndReact(e, elem, dmg);
  if (e.hp <= 0 && !e._killed) {
    if (e.type === 'boss') startBossKillSequence(e, src);
    else killEnemy(e, src);
  }
};

const killEnemy = (e, src) => {
  if (!e || e._killed) return;
  const idx = enemies.indexOf(e);
  if (idx === -1) return;
  e._killed = true;
  enemies.splice(idx, 1);
  kills++; actKills++; addStyle(e.type === 'miniboss' ? 35 : e.type === 'shield' ? 12 : 7);
  // Execution hitstop (30-40ms) on elites/miniboss/heavy finishers
  if (e.type === 'miniboss' || e.type === 'golden') triggerHitStop(0.040, true);
  else if (e.type === 'shield' || src === 'ult') triggerHitStop(0.032);

  const persistKill = (kills - lastBountySaveKills >= 10);
  if (persistKill) lastBountySaveKills = kills;
  recordBountyProgress('firstBlood', 1, 'add', persistKill);
  recordBountyProgress('slayer1000', 1, 'add', persistKill);
  const isScorch = e.type === 'bomber' || e.type === 'boss';
  Vfx.addDecal(e.x, e.y, isScorch ? 'rgba(28,16,14,0.52)' : 'rgba(135,14,22,0.38)', e.r * 0.95, isScorch ? 'scorch' : 'blood');
  Vfx.addBurst(e.x, e.y, e.col, e.type === 'boss' ? 28 : 8, e.type === 'boss' ? 320 : 190);
  Vfx.addDebris(e.x, e.y, e.col, e.type === 'boss' ? 14 : e.type === 'miniboss' ? 12 : e.type === 'shield' ? 8 : 5, e.type === 'miniboss' || e.type === 'boss' ? 1.35 : 1.0);
  Vfx.addExplosionGlow(e.x, e.y, e.col, Math.max(36, e.r * 2.4), 0.18);

  if (e.type === 'bomber') {
    AudioSys.sfx('boom'); Vfx.addText(e.x, e.y - 26, '連鎖爆破!', '#ff6d00', 15, 'burn');
    explodeAt(e.x, e.y, 125, 110 * getDmgMult(), -1, 'chain', 1.8, 'fire');
  }
  if ((src === 'sub1' || src === 'sub2') && runRunes.chainSub1) {
    explodeAt(e.x, e.y, 95, 75 * getDmgMult(), -1, 'chain', 1.4, 'fire');
  }
  // Inferno Berserker: kill restores 8 HP (16 HP if enemy was burning!) + 4-corner lava lifesteal glow
  if (player && player.classId === 'berserker' && player.hp > 0) {
    const kcls = getPlayerClass();
    const wasBurning = (e.burnTimer || 0) > 0 || e.aura === 'fire';
    const healAmt = wasBurning ? ((kcls.primary && kcls.primary.burnKillHeal) || 16) : ((kcls.primary && kcls.primary.killHeal) || 8);
    player.killStacks = Math.min(5, (player.killStacks || 0) + 1);
    player.stackTimer = 4.0;
    if (player.killStacks >= 5) Vfx.addText(player.x, player.y - 46, '🔥 血怒 MAX +40%', '#ff9100', 13);
    player.hp = Math.min(player.maxHp, player.hp + healAmt);
    Vfx.addDamageText(player.x, player.y, healAmt, 'heal');
    Vfx.triggerCornerGlow('#ff4500', 0.38, wasBurning ? 0.68 : 0.46);
  }

  const coinMult = (difficulty ? 1.6 : 1) * (1 + getStyle().coin + getAffixCoinBonus());
  const cVal = Math.round((e.type === 'golden' ? 130 : e.type === 'boss' ? 240 : e.type === 'miniboss' ? 80 : e.type === 'shield' ? 14 : 5) * coinMult);
  pushPickup({ x: e.x, y: e.y, type: 'coin', val: cVal, life: 15 });

  if (src === 'sub1' || Math.random() < 0.1 || e.type === 'miniboss' || e.type === 'boss') {
    pushPickup({ x: e.x + 14, y: e.y, type: 'hp', val: e.type === 'boss' ? 40 : src === 'sub1' ? 16 : 22, life: 15 });
  }
  if (e.type === 'golden') {
    activeEvent = null; addStyle(30);
    for (let k = 0; k < 5; k++) pushPickup({ x: e.x + (Math.random() - 0.5) * 60, y: e.y + (Math.random() - 0.5) * 60, type: 'coin', val: 25, life: 15 });
    showBanner('💰 擊殺黃金寶藏惡魔！爆出巨額魂幣！', 3);
  }
  if (e.type === 'miniboss') {
    document.getElementById('bossBarWrap').classList.add('hidden');
    player.ultCd = Math.max(0, player.ultCd - player.ultMax * 0.5);
    advanceAct(4);
  }
  if (e.type === 'boss') {
    document.getElementById('bossBarWrap').classList.add('hidden');
    recordBountyProgress('bossHunter', 1, 'add', true);
    const activeAffixes = Array.isArray(save.affixes) ? save.affixes.length : 0;
    if (activeAffixes >= 2) recordBountyProgress('affixBoss', 1, 'max', true);
    if (activeAffixes >= 4) recordBountyProgress('affixAllBoss', 1, 'max', true);
    if (gameMode === 'endless') {
      endlessBossKills++;
      recordBountyProgress('endlessBoss3', endlessBossKills, 'max', true);
      stageCoins += Math.round((180 + endlessWave * 40) * (1 + getAffixCoinBonus()));
      for (let k = 0; k < 3; k++) pickups.push({ x: e.x + (Math.random() - 0.5) * 70, y: e.y + (Math.random() - 0.5) * 70, type: 'hp', val: 30, life: 15 });
      showBanner(`🔥 無盡魔王討伐成功！獲得惡魔符文三選一！`, 3.5);
      AudioSys.setTrack(3); openRuneChoice();
    } else if (!bossRushMode && roomIdx < TOTAL_ROOMS - 1) {
      bossKillLocked = false;
      onRoomCleared();
    } else {
      finishStage(true);
    }
  }
};

const explodeAt = (x, y, r, dmg, wId, src, shieldMult = 1.2, elem = null) => {
  const glowCol = src === 'sub2' ? '#c47aff' : elem === 'toxic' ? '#22ff66' : '#ff6a00';
  Vfx.addShake(7.0);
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
    const brl = barrels[i];
    if (!brl) continue;
    if (Math.hypot(brl.x - x, brl.y - y) < r + brl.r) detonateBarrel(i);
  }
  for (let i = supplyCrates.length - 1; i >= 0; i--) {
    const sc = supplyCrates[i];
    if (!sc) continue;
    if (Math.hypot(sc.x - x, sc.y - y) < r + sc.r) {
      sc.hp -= dmg; sc.flash = 0.08;
      if (sc.hp <= 0) destroySupplyCrate(i);
    }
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
  Vfx.addText(b.x, b.y - 26, '🛢️ 連鎖爆破!', '#ff5722', 16, 'burn');
  explodeAt(b.x, b.y, 175, 220 * getDmgMult(), -1, 'barrel', 3.6, 'fire');
};

const destroySupplyCrate = (idx) => {
  const sc = supplyCrates[idx]; if (!sc) return;
  supplyCrates.splice(idx, 1);
  const col = sc.reward === 'ultOrb' ? '#e040fb' : '#ffd000';
  AudioSys.sfx('barrel'); addStyle(12);
  Vfx.addShockwave(sc.x, sc.y, 130, col, { lineWidth: 6, life: 0.36 });
  Vfx.addBurst(sc.x, sc.y, col, 18, 250);
  Vfx.addDebris(sc.x, sc.y, col, 8, 1.15);
  Vfx.addText(sc.x, sc.y - 30, sc.reward === 'ultOrb' ? '📦 掉落：大絕充能球！' : '📦 掉落：6秒狂暴無限火力！', col, 15);
  pickups.push({ x: sc.x, y: sc.y, type: sc.reward, val: 1, life: 22 });
};

const hitPlayer = (dmg, srcX = null, srcY = null) => {
  if (bossKillSeq || bossKillLocked || stageSettled || state !== 'play') return;
  if (player.invuln > 0) return;
  const cls = getPlayerClass();

  // Resolve attacker world position for Tactician frontal shield block & directional hit indicator
  let ax = srcX, ay = srcY;
  if (!Number.isFinite(ax) || !Number.isFinite(ay)) {
    const fallbackSrc = enemies.find(e => e.type === 'boss' && !e.dying) || findNearestEnemy(950);
    if (fallbackSrc) { ax = fallbackSrc.x; ay = fallbackSrc.y; }
  }

  // Directional Hit Indicator (especially alerts mobile players to off-screen / flank hits)
  let frontalBlocked = false;
  if (Number.isFinite(ax) && Number.isFinite(ay)) {
    const hitAng = Math.atan2(ay - player.y, ax - player.x);
    const sx = (ax - cam.x) * ZOOM, sy = (ay - cam.y) * ZOOM;
    const isOffScreen = sx < 20 || sx > W - 20 || sy < 20 || sy > H - 20;
    Vfx.addHitIndicator(hitAng, isOffScreen ? 1.3 : 0.95);

    // Tactician Passive Frontal Energy Shield: 30% frontal damage reduction when not in hammer recovery
    if (cls.id === 'tactician' && (player.bladeSwing || 0) <= 0) {
      let diff = Math.abs(hitAng - player.ang);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff <= 1.22) {
        frontalBlocked = true;
        player.shieldRipple = 0.35;
        Vfx.addShockwave(player.x + Math.cos(player.ang) * 18, player.y + Math.sin(player.ang) * 18, 68, '#7dd3fc', { lineWidth: 3.5, life: 0.24 });
        Vfx.addText(player.x, player.y - 42, '🛡️ 光盾格擋 -30%', '#7dd3fc', 13, 'shock');
      }
    }
  }

  // Berserker Flame Whirlwind: 50% damage reduction; Tactician Frontal Shield: 30% reduction
  const superArmorMult = (player.whirlwindTimer > 0) ? 0.50 : (cls.id === 'tactician' && player.dashTime > 0 ? 0.45 : 1.0);
  const frontalMult = frontalBlocked ? ((cls.primary && cls.primary.frontalBlockMult) || 0.70) : 1.0;
  const red = (1 - save.upg.tier * 0.06) * cls.dmgTakenMult * superArmorMult * frontalMult;
  const glassMult = hasAffix('glassCannon') ? 2.0 : 1;
  let d = Math.max(4, Math.round(dmg * red * (difficulty ? 1.25 : 1) * glassMult));
  player.invuln = 0.48;
  player.shieldDelay = 6.0;
  player.shieldRecharging = false;

  // Trigger HUD Dynamic Helmet Avatar red flash & shake
  avatarHitTimer = 0.28;
  const av = document.getElementById('hudAvatar');
  if (av) { av.classList.remove('hit'); void av.offsetWidth; av.classList.add('hit'); }

  // Aegis Tactician: Personal Energy Shield absorbs damage first + reflects counter-lightning
  if (player.maxShield > 0 && player.shield > 0) {
    const absorbed = Math.min(player.shield, d);
    player.shield = Math.max(0, player.shield - absorbed);
    d -= absorbed;
    if (cls.id === 'tactician') {
      player.shieldRipple = 0.35;
      let rt = null, rd = 360;
      for (const en of enemies) {
        if (en.dying || en._killed) continue;
        const dd = Math.hypot(en.x - player.x, en.y - player.y);
        if (dd < rd) { rd = dd; rt = en; }
      }
      if (rt) {
        Vfx.addBeam(player.x, player.y - 10, rt.x, rt.y - 10, '#38bdf8', 6, 0.16);
        damageEnemy(rt, Math.max(28, absorbed * 2.5) * getDmgMult(), -1, 'reflect', 1.2, rt.x, rt.y, 'volt');
        player.reflects = (player.reflects || 0) + 1;
      }
    }
    Vfx.setShake(5.5);
    Vfx.addBurst(player.x, player.y, '#38bdf8', 10, 180);
    if (player.shield <= 0) {
      Vfx.addShockwave(player.x, player.y, 110, '#38bdf8', { lineWidth: 5, life: 0.3 });
      Vfx.addText(player.x, player.y - 34, '🛡️ 光能大盾破裂！', '#7dd3fc', 14);
    } else if (d <= 0) {
      Vfx.addText(player.x, player.y - 30, `🛡️ -${Math.round(absorbed)}`, '#7dd3fc', 13);
      return;
    }
  }

  Vfx.setShake(8.5);
  player.hp -= d;
  if (styleTier > 0) { styleTier--; styleMeter = 40; AudioSys.setTempoBoost(styleTier >= 4 ? 1.12 : 1.0); }
  Vfx.addBurst(player.x, player.y, '#ff1744', 9, 170);

  // Berserker Bloodrage Avatar: fatal damage locks HP at 1 HP!
  if (player.hp <= 0 && player.bloodrageTimer > 0) {
    player.hp = 1;
    Vfx.addText(player.x, player.y - 38, '🩸 血怒鎖血 1 HP！', '#ff1744', 15);
    Vfx.addShockwave(player.x, player.y, 90, '#ff1744', { lineWidth: 4, life: 0.25 });
    return;
  }

  // Permanent Core Upgrade (aegis): once-per-run emergency shield on lethal damage
  const aegisLv = (save.upg && save.upg.aegis) || 0;
  if (player.hp <= 0 && aegisLv > 0 && !emergencyShieldUsed) {
    emergencyShieldUsed = true;
    player.hp = Math.max(1, Math.round(player.maxHp * 0.25));
    const bonusShield = aegisLv * 40;
    player.maxShield = Math.max(player.maxShield || 0, bonusShield);
    player.shield = Math.min(player.maxShield, (player.shield || 0) + bonusShield);
    player.invuln = 1.25;
    Vfx.addShockwave(player.x, player.y, 140, '#38bdf8', { lineWidth: 6, life: 0.4 });
    Vfx.addText(player.x, player.y - 42, `🛡️ 瀕死緊急護盾啟動 (+${bonusShield})！`, '#38bdf8', 16);
    AudioSys.sfx('rune');
    return;
  }

  if (player.hp <= 0) { player.hp = 0; finishStage(false); }
};

const openRuneChoice = (opts = {}) => {
  state = 'rune';
  saveRunState();
  const clsId = player ? player.classId : save.playerClass;
  const classBoons = RUNES.filter(r => r.classId === clsId && !runRunes[r.id]).sort(() => Math.random() - 0.5);
  const univBoons = RUNES.filter(r => !r.classId && (!r.gold || !runRunes[r.id])).sort(() => Math.random() - 0.5);
  let pool = [];
  if (opts.forcedRarity === 'epic') {
    const epics = [...classBoons, ...univBoons.filter(r => r.rarity === 'epic' || r.gold)];
    pool = epics.slice(0, 3);
  } else if (opts.forcedRarity === 'rare') {
    const rares = [...classBoons.slice(0, 2), ...univBoons.filter(r => r.rarity === 'rare' || r.rarity === 'epic')];
    pool = rares.slice(0, 3);
  } else {
    pool = [...classBoons.slice(0, 1), ...univBoons.slice(0, 3)].slice(0, 3);
  }
  while (pool.length < 3) {
    const fallback = RUNES.find(r => (!r.classId || r.classId === clsId) && !pool.includes(r));
    if (!fallback) break;
    pool.push(fallback);
  }
  pool.sort(() => Math.random() - 0.5);

  const titleEl = document.getElementById('boonTitle');
  const subEl = document.getElementById('boonSub');
  if (titleEl) titleEl.textContent = opts.roomTitle || '✨ 煉獄祝福覺醒（三選一）';
  if (subEl) subEl.textContent = opts.forcedRarity === 'epic'
    ? '黃金整備房必出史詩級專屬祝福，選取後開啟下一房傳送門！'
    : '點擊任一張祝福卡片立即套用強化，並開啟下一房傳送門！';

  const grid = document.getElementById('runeGrid');
  grid.innerHTML = pool.map(r => {
    const isClass = Boolean(r.classId);
    const tagTxt = isClass ? '★ 職業專屬祝福' : (r.rarity === 'epic' ? '★ 史詩祝福' : (r.rarity === 'rare' ? '◆ 稀有祝福' : ''));
    return `
    <div class="rune-card ${r.gold || isClass ? 'golden' : ''}" data-id="${r.id}">
      ${tagTxt ? `<div class="r-tag">${tagTxt}</div>` : ''}
      <div class="r-ico">${r.ico}</div><div class="r-name">${r.name}</div><div class="r-desc">${r.desc}</div>
    </div>`;
  }).join('');
  grid.querySelectorAll('.rune-card').forEach(el => el.onclick = () => {
    const id = el.dataset.id; runRunes[id] = true;
    if (id === 'boon_vitality') {
      player.maxHp += 45; player.hp = Math.min(player.maxHp, player.hp + 45);
      player.maxShield = (player.maxShield || 0) + 35;
      player.shield = Math.min(player.maxShield, (player.shield || 0) + 35);
    }
    if (id === 'boon_sub_cdr') {
      player.sub1Max = Math.max(1.2, player.sub1Max * 0.8);
      player.sub2Max = Math.max(1.2, player.sub2Max * 0.8);
    }
    if (id === 'berserker_lava_cdr') {
      if (player.subLoadout[0] === 'lava_mine') player.sub1Max = Math.max(1.5, player.sub1Max * 0.6);
      if (player.subLoadout[1] === 'lava_mine') player.sub2Max = Math.max(1.5, player.sub2Max * 0.6);
    }
    if (id === 'boon_speed_dash') {
      player.dashMax = Math.max(0.8, player.dashMax * 0.75);
    }
    if (id === 'boon_ult_charge') {
      player.ultMax = Math.max(14, player.ultMax * 0.77);
      player.ultCd = Math.max(0, player.ultCd - 8);
    }
    if (id === 'tactician_extra_drone') {
      syncTacticianDrones();
    }
    AudioSys.sfx('rune');
    document.getElementById('runeOverlay').classList.add('hidden');
    state = 'play';
    if (typeof opts.onPicked === 'function') opts.onPicked();
    saveRunState();
    const picked = RUNES.find(x => x.id === id);
    toast(`已獲得祝福：${picked ? picked.name : id}`);
  });
  document.getElementById('runeOverlay').classList.remove('hidden');
};

const finishStage = (win) => {
  if (stageSettled || state === 'result') return;
  stageSettled = true;
  clearRunState();
  state = 'result'; AudioSys.setTempoBoost(1.0); AudioSys.setTrack(0);
  const affixMult = 1 + getAffixCoinBonus();
  const affixNote = save.affixes && save.affixes.length > 0
    ? `<br><span style="color:#ffab40">🔥 煉獄詞綴（${save.affixes.length} 項）：魂幣 +${Math.round(getAffixCoinBonus() * 100)}%</span>`
    : '';
  if (gameMode === 'endless') {
    const isNewTime = runTime > save.endlessBestTime;
    const isNewKills = kills > save.endlessBestKills;
    if (isNewTime) save.endlessBestTime = Math.floor(runTime);
    if (isNewKills) save.endlessBestKills = kills;
    recordBountyProgress('endlessSurvive', Math.floor(runTime), 'max', false);
    const bonus = Math.round((runTime * 1.5 + endlessBossKills * 120) * affixMult);
    const totalCoins = stageCoins + bonus;
    save.coins += totalCoins; saveNow();
    document.getElementById('resTitle').textContent = '🔥 無盡煉獄結算';
    document.getElementById('resRank').textContent = getStyle().name;
    document.getElementById('resBody').innerHTML = `
      存活時間：<b>${fmtTime(runTime)}</b> ${isNewTime ? '<span style="color:#ffd000">★新紀錄!</span>' : ''}<br>
      總擊殺數：<b>${kills}</b> ${isNewKills ? '<span style="color:#ffd000">★新紀錄!</span>' : ''}<br>
      討伐強化魔王：<b>${endlessBossKills} 隻</b> ｜ 獲得魂幣：<b>🪙 ${totalCoins}</b>${affixNote}`;
    document.getElementById('resultOverlay').classList.remove('hidden');
    return;
  }

  const mult = (difficulty ? 1.6 : 1) * affixMult;
  const bonus = win ? Math.round((140 + stageObj.id * 45) * mult) : 0;
  const totalCoins = stageCoins + bonus;
  save.coins += totalCoins;
  const rank = !win ? 'F' : (player.hp / Math.max(1, player.maxHp) > 0.65 ? 'S' : player.hp / Math.max(1, player.maxHp) > 0.35 ? 'A' : 'B');
  if (win) {
    save.cleared[stageObj.id] = rank;
    recordBountyProgress('campaignClear', Object.keys(save.cleared).length, 'max', false);
  }
  saveNow();
  document.getElementById('resTitle').textContent = win ? '🔥 史詩魔王討伐成功！' : '💀 獵手隕落';
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resBody').innerHTML = `關卡：${stageObj.name} ｜ 時間：${fmtTime(runTime)}<br>擊殺數：${kills} ｜ 最高評級：${getStyle().name} ｜ 魂幣：🪙 ${totalCoins}${affixNote}`;
  document.getElementById('resultOverlay').classList.remove('hidden');
};

/* ==================== 7. SILKY-SMOOTH SEPARATE-AXIS MOVEMENT & UPDATE ==================== */
// Separate X/Y Axis Circle-vs-AABB Wall-Sliding Collision (Zero Snagging + Boundary Safety)
const moveWithWallSlide = (ent, dx, dy) => {
  if (!ent) return;
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;
  const minX = ent.r + 22, maxX = WORLD_W - ent.r - 22;
  const minY = ent.r + 22, maxY = WORLD_H - ent.r - 22;

  // 1. Move X and resolve X collisions
  ent.x = Math.max(minX, Math.min(maxX, ent.x + safeDx));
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
  ent.y = Math.max(minY, Math.min(maxY, ent.y + safeDy));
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
  // 3. Safety depenetration pass (prevents corner snagging under strong gravity/hook pull) & final world clamp
  for (const p of pillars) {
    const cx = Math.max(p.x, Math.min(ent.x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(ent.y, p.y + p.h));
    const ox = ent.x - cx, oy = ent.y - cy, d2 = ox * ox + oy * oy;
    if (d2 < ent.r * ent.r) {
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const pen = ent.r - d;
        ent.x += (ox / d) * pen;
        ent.y += (oy / d) * pen;
      } else {
        // Center ended up inside AABB: push out along nearest face
        const dl = Math.abs(ent.x - p.x);
        const dr = Math.abs((p.x + p.w) - ent.x);
        const dt = Math.abs(ent.y - p.y);
        const db = Math.abs((p.y + p.h) - ent.y);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) ent.x = p.x - ent.r;
        else if (m === dr) ent.x = p.x + p.w + ent.r;
        else if (m === dt) ent.y = p.y - ent.r;
        else ent.y = p.y + p.h + ent.r;
      }
    }
  }
  ent.x = Math.max(minX, Math.min(maxX, ent.x));
  ent.y = Math.max(minY, Math.min(maxY, ent.y));
};

const update = (rawDt) => {
  if (state !== 'play') return;

  // Screen-space VFX (shake, 0.12s chromatic flash, corner glow, hit indicators, white flash) ALWAYS tick on rawDt
  Vfx.updateScreenFx(rawDt);
  if (hitStopCd > 0) hitStopCd = Math.max(0, hitStopCd - rawDt);

  // Micro hitStop ticks strictly via rawDt (max 0.040s, never freezes)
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

    if (bossKillSeq.timer <= 0 && !bossKillSeq.settled) {
      bossKillSeq.settled = true;
      const seq = bossKillSeq;
      bossKillSeq = null;
      killEnemy(seq.boss, seq.src);
      bossKillLocked = false;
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
  supplyCrateTimer -= simDt;
  if (supplyCrateTimer <= 0) { supplyCrateTimer = 19; spawnSupplyCrate(); }
  for (const sc of supplyCrates) if (sc.flash > 0) sc.flash -= simDt;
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

  // Spawner Logic (Endless vs Campaign + Double Horde Affix)
  const doubleHorde = hasAffix('doubleHorde');
  if (!bossKillSeq && gameMode === 'endless') {
    const baseDensity = Math.min(34, 20 + Math.floor(runTime / 25) * 2);
    const targetDensity = doubleHorde ? Math.min(54, Math.round(baseDensity * 1.8)) : baseDensity;
    spawnTimer -= simDt;
    if (enemies.length < targetDensity && spawnTimer <= 0) {
      spawnTimer = doubleHorde ? 0.85 : 1.3;
      spawnPortalPack(Math.min(doubleHorde ? 12 : 7, targetDensity - enemies.length + 2));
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
  } else if (!bossKillSeq && gameMode === 'campaign' && !bossRushMode) {
    // Tick red floor teleport telegraphs and spawn wave enemies
    for (let wi = waveTelegraphs.length - 1; wi >= 0; wi--) {
      const wt = waveTelegraphs[wi];
      wt.timer -= simDt;
      if (wt.timer <= 0) {
        Vfx.addPortal(wt.x, wt.y, 1.0);
        for (const t of wt.types) {
          spawnEnemy(t, wt.x + (Math.random() - 0.5) * 58, wt.y + (Math.random() - 0.5) * 58);
        }
        waveTelegraphs.splice(wi, 1);
      }
    }

    const rm = getCurrentRoom();
    const aliveEnemies = enemies.filter(e => !e.dying && !e._killed).length;

    if (!roomCleared) {
      if (rm.type === 'survival') {
        roomSurvivalTimer = Math.max(0, roomSurvivalTimer - simDt);
        if (aliveEnemies <= 2 && waveTelegraphs.length === 0 && roomSurvivalTimer > 2) {
          scheduleNextWaveTelegraph();
        }
        if (roomSurvivalTimer <= 0) {
          enemies = []; eBullets = []; waveTelegraphs = [];
          onRoomCleared();
        }
      } else if (rm.waves > 0) {
        // Zero-downtime wave telegraph: when <= 2 enemies remain, telegraph next wave immediately!
        if (aliveEnemies <= 4 && roomWave < roomTotalWaves && waveTelegraphs.length === 0) {
          scheduleNextWaveTelegraph();
        }
        if (aliveEnemies === 0 && roomWave >= roomTotalWaves && waveTelegraphs.length === 0 && bossWarnTimer <= 0) {
          onRoomCleared();
        }
      }
    } else if (roomPortal) {
      roomPortal.pulse += rawDt * 4.5;
      if (Math.hypot(player.x - roomPortal.x, player.y - roomPortal.y) < roomPortal.r + player.r + 14) {
        enterRoom(roomPortal.nextRoomIdx);
      }
    }
  }

  // RawDt UI feedback timers (0.4s Ult Cut-in & HUD Avatar Hit Flash — never stall)
  if (ultCutinTimer > 0) {
    ultCutinTimer -= rawDt;
    if (ultCutinTimer <= 0) {
      const ci = document.getElementById('ultCutin');
      if (ci) ci.classList.add('hidden');
    }
  }
  if (avatarHitTimer > 0) {
    avatarHitTimer -= rawDt;
    if (avatarHitTimer <= 0) {
      const av = document.getElementById('hudAvatar');
      if (av) av.classList.remove('hit');
    }
  }
  autoSaveTimer -= rawDt;
  if (autoSaveTimer <= 0) {
    autoSaveTimer = 5.0;
    saveRunState();
  }

  // Player Timers & Silky Frame-Rate Independent Velocity Smoothing
  if (player.fireCd > 0) player.fireCd -= simDt;
  if (player.bladeCd > 0) player.bladeCd = Math.max(0, player.bladeCd - simDt);
  if (player.bladeSwing > 0) player.bladeSwing = Math.max(0, player.bladeSwing - simDt);
  if (player.recoil > 0) player.recoil = Math.max(0, player.recoil - simDt * 6.5);
  if (player.shieldRipple > 0) player.shieldRipple = Math.max(0, player.shieldRipple - rawDt);
  if (player.comboResetTimer > 0) {
    player.comboResetTimer -= simDt;
    if (player.comboResetTimer <= 0) player.comboStep = 0;
  }
  if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - simDt);
  if (player.sub1Cd > 0) player.sub1Cd = Math.max(0, player.sub1Cd - simDt);
  if (player.sub2Cd > 0) player.sub2Cd = Math.max(0, player.sub2Cd - simDt);
  if (player.ultCd > 0) player.ultCd = Math.max(0, player.ultCd - simDt);
  if (player.invuln > 0) player.invuln -= simDt;
  if (player.grazeCd > 0) player.grazeCd -= simDt;
  if (player.muzzle > 0) player.muzzle -= simDt;
  if (player.ovTime > 0) player.ovTime = Math.max(0, player.ovTime - simDt);
  if (player.bloodrageTimer > 0) player.bloodrageTimer = Math.max(0, player.bloodrageTimer - simDt);
  if (player.swarmTimer > 0) {
    player.swarmTimer = Math.max(0, player.swarmTimer - simDt);
    player.dashCd = 0; // Swarm Protocol: 0 CD shield bash dash
    if (player.swarmTimer <= 0) syncTacticianDrones();
  }
  if (player.berserk > 0) player.berserk = Math.max(0, player.berserk - simDt);
  if (player.frenzyTime > 0) player.frenzyTime = Math.max(0, player.frenzyTime - simDt);
  if (player.webSlow > 0) player.webSlow = Math.max(0, player.webSlow - simDt);

  // Enemy status timers (plasmaVuln, frozenTimer, sanctuarySlow, burnTimer + periodic burn DoT)
  for (const e of [...enemies]) {
    if (e.dying || e._killed) continue;
    if ((e.plasmaVuln || 0) > 0) e.plasmaVuln = Math.max(0, e.plasmaVuln - simDt);
    if ((e.frozenTimer || 0) > 0) e.frozenTimer = Math.max(0, e.frozenTimer - simDt);
    if ((e.sanctuarySlow || 0) > 0) e.sanctuarySlow = Math.max(0, e.sanctuarySlow - simDt);
    if ((e.burnTimer || 0) > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - simDt);
      e.burnTick = (e.burnTick || 0.45) - simDt;
      if (e.burnTick <= 0 && !bossKillSeq) {
        e.burnTick = 0.50;
        damageEnemy(e, 14 * getDmgMult(), -1, 'burn', 0.8, e.x, e.y, 'fire');
      }
    }
  }

  // Ghost Ultimate 1: Orbital Plasma 1.5s continuous wide destruction beam (multi-hit full-arena pierce & forced armor break)
  if (player.orbitalBeam) {
    const ob = player.orbitalBeam;
    ob.life -= simDt;
    ob.tick -= simDt;
    if (ob.tick <= 0 && !bossKillSeq) {
      ob.tick = 0.15;
      Vfx.addShake(8.5);
      const tx = player.x + Math.cos(player.ang) * ob.length;
      const ty = player.y + Math.sin(player.ang) * ob.length;
      for (const e of [...enemies]) {
        if (e.dying || e._killed) continue;
        if (pointToSegDist(e.x, e.y, player.x, player.y, tx, ty) < e.r + ob.width * 0.65) {
          e.vulnTimer = Math.max(e.vulnTimer || 0, 4.0); // Forced armor break
          damageEnemy(e, ob.dmgPerTick, -1, 'ult', 3.6, e.x, e.y, 'toxic', 0.25, true);
          Vfx.addBurst(e.x, e.y, '#22ff66', 4, 180);
        }
      }
    }
    if (ob.life <= 0) player.orbitalBeam = null;
  }

  // Berserker Ultimate 1: Flame Whirlwind (2.0s 360° high-speed spin, super armor + 50% dmg reduction, +4 HP per hit)
  if ((player.whirlwindTimer || 0) > 0) {
    player.whirlwindTimer = Math.max(0, player.whirlwindTimer - simDt);
    player.whirlwindTick = (player.whirlwindTick || 0) - simDt;
    if (player.whirlwindTick <= 0 && !bossKillSeq) {
      player.whirlwindTick = 0.20;
      const wDmg = 96 * getDmgMult();
      Vfx.addShake(5.5);
      Vfx.addShockwave(player.x, player.y, 195, '#ff5722', { lineWidth: 6, life: 0.24 });
      Vfx.addConeArc(player.x, player.y, runTime * 18, 185, Math.PI * 1.9, '#ff5722', 0.18, { coreCol: '#ffd000', dir: 1 });
      let hitCnt = 0;
      for (const e of [...enemies]) {
        if (!e.dying && Math.hypot(e.x - player.x, e.y - player.y) <= 195 + e.r) {
          hitCnt++;
          damageEnemy(e, wDmg, -1, 'ult', 1.9, e.x, e.y, 'fire');
        }
      }
      if (hitCnt > 0) {
        const heal = hitCnt * 4;
        player.hp = Math.min(player.maxHp, player.hp + heal);
        Vfx.addDamageText(player.x, player.y, heal, 'heal');
        Vfx.triggerCornerGlow('#ff4500', 0.32, 0.52);
      }
    }
  }

  // Aegis Tactician: Auto-regenerating Personal Energy Shield (recharges after 6s without taking damage)
  if (player.maxShield > 0 && player.shield < player.maxShield) {
    if (player.shieldDelay > 0) {
      player.shieldDelay = Math.max(0, player.shieldDelay - simDt);
      player.shieldRecharging = false;
    } else {
      player.shieldRecharging = true;
      player.shield = Math.min(player.maxShield, player.shield + player.maxShield * 0.25 * simDt);
      if (player.shield >= player.maxShield) player.shieldRecharging = false;
    }
  } else {
    player.shieldRecharging = false;
  }

  // Ghost Sniper: Hologram Decoy timer
  if (hologram) {
    hologram.life -= simDt;
    if (hologram.life <= 0) {
      Vfx.addBurst(hologram.x, hologram.y, '#22ff66', 18, 260);
      Vfx.addShockwave(hologram.x, hologram.y, 170, '#86efac', { lineWidth: 6, life: 0.34 });
      Vfx.addExplosionGlow(hologram.x, hologram.y, '#ffffff', 170, 0.3);
      for (const be of enemies) {
        if (be.dying || be._killed || be.type === 'boss') continue;
        if (Math.hypot(be.x - hologram.x, be.y - hologram.y) < 170 + be.r) {
          be.blind = 2.5; be.blindedOnce = true;
          be.blindAng = Math.random() * Math.PI * 2;
        }
      }
      Vfx.addText(hologram.x, hologram.y - 34, '💥 誘餌自爆致盲！', '#86efac', 14);
      hologram = null;
    }
  }

  // Ghost Sniper: Hunter's Mark every 4s on highest-HP target
  if (player.classId === 'ghost' && !bossKillSeq) {
    huntTimer -= simDt;
    if (huntTimer <= 0) { huntTimer = getPlayerClass().huntMarkInterval || 4.0; applyHuntMark(); }
  }
  // Inferno Berserker: close-kill stack decay
  if (player.killStacks > 0) {
    player.stackTimer -= simDt;
    if (player.stackTimer <= 0) { player.killStacks = 0; player.stackTimer = 0; }
  }

  if (player.dashTime > 0) {
    player.dashTime -= simDt;
    if (player.dashTime <= 0 && player.classId === 'berserker') {
      player.meteors = (player.meteors || 0) + 1;
      Vfx.addShockwave(player.x, player.y, 120, '#ff6d00', { lineWidth: 7, life: 0.32 });
      Vfx.addExplosionGlow(player.x, player.y, '#ff5722', 130, 0.3);
      Vfx.addShake(5);
      explodeAt(player.x, player.y, 115, 110 * getDmgMult(), -1, 'dash', 2.0, 'fire');
    }
    player.afterimages.push({ x: player.x, y: player.y, life: 0.16 });
    // Berserker Flame Ram & Tactician Shield Bash (光盾衝撞: knocks back & stuns 1.2s) during Dash
    if ((player.classId === 'berserker' || player.classId === 'tactician') && !bossKillSeq) {
      for (const e of [...enemies]) {
        if (e.dying || (player.dashHitSet && player.dashHitSet.has(e))) continue;
        if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r + 28) {
          if (player.dashHitSet) player.dashHitSet.add(e);
          const isTac = player.classId === 'tactician';
          const ramDmg = (isTac ? 92 : 95) * getDmgMult();
          damageEnemy(e, ramDmg, -1, 'dash', 2.2, e.x, e.y, isTac ? 'volt' : 'fire');
          Vfx.addBurst(e.x, e.y, isTac ? '#38bdf8' : '#ff5722', 10, 220);
          Vfx.addText(e.x, e.y - 30, isTac ? '🛡️ 光盾衝撞暈眩!' : '🔥 烈焰撞擊!', isTac ? '#facc15' : '#ff9100', 15);
          if (e.type !== 'boss' && e.type !== 'miniboss') {
            if (isTac) e.stunMob = Math.max(e.stunMob || 0, 1.2);
            const ka = Math.atan2(e.y - player.y, e.x - player.x);
            moveWithWallSlide(e, Math.cos(ka) * (isTac ? 95 : 52), Math.sin(ka) * (isTac ? 95 : 52));
          }
        }
      }
    }
  } else {
    const kbX = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const kbY = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    let mx = joy.active ? joy.dx : kbX;
    let my = joy.active ? joy.dy : kbY;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const spd = 278 * 0.75 * getPlayerClass().spdMult * (1 + getRampBonus()) * (1 + save.upg.spd * 0.06 + getStyle().spd + getBountyBonus().spd)
      * (player.berserk > 0 ? 1.25 : 1)
      * (player.frenzyTime > 0 ? 1.2 : 1)
      * (player.ovTime > 0 ? 1.25 : 1)         // Phantom Overdrive: +25% move speed
      * (player.bloodrageTimer > 0 ? 1.30 : 1) // Bloodrage Avatar: +30% move speed
      * (hasAffix('turbo') ? 1.3 : 1)
      * (player.webSlow > 0 && (player.whirlwindTimer || 0) <= 0 ? 0.48 : 1);
    const smooth = 1 - Math.exp(-18 * rawDt);
    player.vx += (mx * spd - player.vx) * smooth;
    player.vy += (my * spd - player.vy) * smooth;
  }
  moveWithWallSlide(player, player.vx * simDt, player.vy * simDt);

  if (gameMode === 'endless' && Math.floor(runTime) >= 180) {
    recordBountyProgress('endlessSurvive', Math.floor(runTime), 'max', false);
  }

  // Tactician Winged Drones Update (2 independent shoulder-mounted drones @ 0.45s + 4 extra during Swarm Protocol = 6 total)
  tacticianFocusTarget = null;
  if (tacticianDrones.length > 0) {
    const dLerp = 1 - Math.exp(-11 * rawDt);
    const cnt = tacticianDrones.length;
    const baseInterval = (getPlayerClass().primary && getPlayerClass().primary.droneInterval) || 0.45;
    for (let di = 0; di < cnt; di++) {
      const d = tacticianDrones[di];
      let tx, ty;
      if (!d.extra) {
        // Left & Right shoulder floating positions
        const side = di === 0 ? -1 : 1;
        const shoulderAng = player.ang + side * (Math.PI * 0.58);
        tx = player.x + Math.cos(shoulderAng) * 38;
        ty = player.y - 16 + Math.sin(shoulderAng) * 30;
      } else {
        const extraIdx = di - 2;
        const orbitAng = runTime * 3.2 + (Math.PI * 2 * extraIdx) / Math.max(1, cnt - 2);
        tx = player.x + Math.cos(orbitAng) * 66;
        ty = player.y - 14 + Math.sin(orbitAng) * 52;
      }
      d.x += (tx - d.x) * dLerp;
      d.y += (ty - d.y) * dLerp;
      if (d.muzzle > 0) d.muzzle -= simDt;
      d.fireCd -= simDt;

      const dtgt = findDroneTarget(d, 640);
      if (dtgt && (!tacticianFocusTarget || di === 0)) tacticianFocusTarget = dtgt;
      if (dtgt) {
        d.ang = Math.atan2(dtgt.y - d.y, dtgt.x - d.x);
        if (!bossKillSeq && d.fireCd <= 0 && bullets.length < MAX_BULLETS - 6) {
          d.fireCd = player.swarmTimer > 0 ? 0.30 : baseInterval; // 0.45s standard
          d.muzzle = 0.06;
          Vfx.addShake(0.6); // Subtle light micro-shake for drone pulse
          bullets.push({
            x: d.x + Math.cos(d.ang) * 12, y: d.y + Math.sin(d.ang) * 12,
            vx: Math.cos(d.ang) * 940, vy: Math.sin(d.ang) * 940,
            dmg: 16 * getDmgMult(), col: di % 2 === 0 ? '#38bdf8' : '#facc15',
            wId: -1, elem: 'volt', src: 'drone', ov: player.swarmTimer > 0,
            r: 4.5, life: 0.72, pierce: 1, bounces: 0, blast: 0, slow: 0,
            hitSet: new Set()
          });
        }
      }
    }
  }

  // Sentry Turrets Update (sentry_turret subweapon; Tactician synergy prioritizes drone focus target)
  for (let ti = turrets.length - 1; ti >= 0; ti--) {
    const tr = turrets[ti];
    tr.life -= simDt;
    if (tr.muzzle > 0) tr.muzzle -= simDt;
    tr.fireCd -= simDt;
    let tgtT = (tr.compat && tacticianFocusTarget && !tacticianFocusTarget.dying && !tacticianFocusTarget._killed) ? tacticianFocusTarget : null;
    if (!tgtT) {
      let bd = 540;
      for (const e of enemies) {
        if (e.dying) continue;
        const dd = Math.hypot(e.x - tr.x, e.y - tr.y);
        if (dd < bd) { bd = dd; tgtT = e; }
      }
    }
    if (tgtT) {
      tr.ang = Math.atan2(tgtT.y - tr.y, tgtT.x - tr.x);
      if (!bossKillSeq && tr.fireCd <= 0 && bullets.length < MAX_BULLETS - 4) {
        tr.fireCd = 0.24;
        tr.muzzle = 0.05;
        Vfx.addShake(0.5);
        bullets.push({
          x: tr.x + Math.cos(tr.ang) * 18, y: tr.y + Math.sin(tr.ang) * 18,
          vx: Math.cos(tr.ang) * 920, vy: Math.sin(tr.ang) * 920,
          dmg: tr.dmg, col: tr.compat ? '#38bdf8' : '#facc15',
          wId: -1, elem: 'volt', src: 'sub1', r: 4.5, life: 0.7,
          pierce: 0, bounces: 0, hitSet: new Set()
        });
      }
    }
    if (tr.life <= 0) turrets.splice(ti, 1);
  }

  // Tactician Sanctuary Field Update (sanctuary_field ultimate: follows player 8s, 45% slow, lightning every 0.6s, +5% HP & +5% Shield/s)
  for (let fi = sanctuaryFields.length - 1; fi >= 0; fi--) {
    const sf = sanctuaryFields[fi];
    sf.life -= simDt;
    if (sf.followPlayer && player) {
      sf.x = player.x;
      sf.y = player.y;
    }
    sf.boltCd -= simDt;
    sf.healCd -= simDt;
    for (const e of enemies) {
      if (!e.dying && Math.hypot(e.x - sf.x, e.y - sf.y) <= sf.r + e.r) {
        e.sanctuarySlow = Math.max(e.sanctuarySlow || 0, 0.35); // 45% slow inside field
      }
    }
    if (sf.boltCd <= 0 && !bossKillSeq) {
      sf.boltCd = 0.60;
      const inField = enemies.filter(e => !e.dying && Math.hypot(e.x - sf.x, e.y - sf.y) <= sf.r + e.r);
      if (inField.length > 0) {
        const strikeT = inField[Math.floor(Math.random() * inField.length)];
        Vfx.addBeam(strikeT.x, strikeT.y - 380, strikeT.x, strikeT.y, '#facc15', 14, 0.22);
        Vfx.addShockwave(strikeT.x, strikeT.y, 78, '#38bdf8', { lineWidth: 4.5, life: 0.24 });
        Vfx.addShake(3.2);
        damageEnemy(strikeT, sf.dmg, -1, 'ult', 1.8, strikeT.x, strikeT.y, 'volt');
      }
    }
    if (sf.healCd <= 0 && Math.hypot(player.x - sf.x, player.y - sf.y) <= sf.r) {
      sf.healCd = 1.0;
      const hpGain = Math.max(1, Math.round(player.maxHp * 0.05));
      player.hp = Math.min(player.maxHp, player.hp + hpGain);
      if (player.maxShield > 0) {
        const shGain = Math.max(1, Math.round(player.maxShield * 0.05));
        player.shield = Math.min(player.maxShield, player.shield + shGain);
      }
      Vfx.addDamageText(player.x, player.y, hpGain, 'heal');
    }
    if (sf.life <= 0) sanctuaryFields.splice(fi, 1);
  }

  // Parabolic Plasma Cluster Grenades Update (lands -> blast + splits into 3 cluster sub-grenades -> secondary blasts + 4s Ghost plasmaVuln)
  for (let gi = grenades.length - 1; gi >= 0; gi--) {
    const g = grenades[gi];
    g.t += simDt;
    const prog = Math.min(1, g.t / Math.max(0.05, g.dur));
    g.x = g.sx + (g.tx - g.sx) * prog;
    g.y = g.sy + (g.ty - g.sy) * prog;
    g.z = Math.sin(prog * Math.PI) * (g.peakZ || 68);
    if (prog >= 1) {
      const blastR = g.sub ? 78 : 130;
      const col = g.sub ? '#86efac' : '#22ff66';
      AudioSys.sfx('boom');
      Vfx.addShockwave(g.tx, g.ty, blastR * 1.06, col, { lineWidth: g.sub ? 3.8 : 6, life: g.sub ? 0.26 : 0.34 });
      Vfx.addExplosionGlow(g.tx, g.ty, col, blastR * 1.15, 0.28);
      explodeAt(g.tx, g.ty, blastR, g.dmg, -1, g.slotTag, g.sub ? 1.5 : 2.0, 'toxic');
      if (g.compat) {
        let markedAny = false;
        for (const e of enemies) {
          if (!e.dying && Math.hypot(e.x - g.tx, e.y - g.ty) <= blastR + 40 + e.r) {
            e.plasmaVuln = 4.0;
            markedAny = true;
          }
        }
        if (!g.sub && markedAny) Vfx.addText(g.tx, g.ty - 36, '★ 電漿易傷 +15% (4s)!', '#22ff66', 14);
      }
      // Split primary grenade into 3 cluster sub-grenades
      if (!g.sub) {
        const baseA = Math.random() * Math.PI * 2;
        for (let k = 0; k < 3; k++) {
          if (grenades.length >= MAX_GRENADES) break;
          const ca = baseA + (Math.PI * 2 * k) / 3;
          const cx = Math.max(60, Math.min(WORLD_W - 60, g.tx + Math.cos(ca) * 76));
          const cy = Math.max(60, Math.min(WORLD_H - 60, g.ty + Math.sin(ca) * 76));
          grenades.push({
            sx: g.tx, sy: g.ty,
            x: g.tx, y: g.ty,
            tx: cx, ty: cy,
            z: 8, peakZ: 48,
            t: 0, dur: 0.22,
            sub: true,
            dmg: g.dmg * 0.52,
            slotTag: g.slotTag,
            compat: g.compat
          });
        }
      }
      grenades.splice(gi, 1);
    }
  }

  // Smooth Frame-Rate Independent Camera Follow + Parallax Ambient Particles
  const prevCamX = cam.x, prevCamY = cam.y;
  const targetCamX = camClampX(player.x - W / ZOOM / 2);
  const targetCamY = camClampY(player.y - H / ZOOM / 2);
  const camLerp = 1 - Math.exp(-10 * rawDt);
  cam.x += (targetCamX - cam.x) * camLerp;
  cam.y += (targetCamY - cam.y) * camLerp;
  Vfx.updateAmbient(simDt, stageObj.theme, W, H, cam.x - prevCamX, cam.y - prevCamY);

  player.afterimages = player.afterimages.filter(a => (a.life -= simDt) > 0);
  Vfx.updatePortals(simDt);

  // Right-Half View Swipe + Aim Assist Magnetism + Auto-Fire / Ghost Charge Hold
  if (lookTouch.manualTimer > 0) lookTouch.manualTimer = Math.max(0, lookTouch.manualTimer - rawDt);
  const target = findNearestEnemy();
  if (lookTouch.manualTimer > 0) {
    // Subtle horizontal/angular Aim Assist magnetism toward enemies near crosshair cone
    let assistT = null, bestDiff = 0.34;
    for (const e of enemies) {
      if (e.dying) continue;
      if (Math.hypot(e.x - player.x, e.y - player.y) > 840) continue;
      let diff = Math.atan2(e.y - player.y, e.x - player.x) - player.ang;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < bestDiff) { bestDiff = Math.abs(diff); assistT = diff; }
    }
    if (assistT !== null) {
      player.ang += assistT * (1 - Math.exp(-7 * rawDt));
    }
  } else {
    let desiredAng = player.ang;
    if (target) desiredAng = Math.atan2(target.y - player.y, target.x - player.x);
    else if (mouse.active) desiredAng = Math.atan2(mouse.y / ZOOM + cam.y - player.y, mouse.x / ZOOM + cam.x - player.x);
    else if (Math.hypot(player.vx, player.vy) > 15) desiredAng = Math.atan2(player.vy, player.vx);
    let angDiff = desiredAng - player.ang;
    while (angDiff > Math.PI) angDiff -= Math.PI * 2;
    while (angDiff < -Math.PI) angDiff += Math.PI * 2;
    player.ang += angDiff * (1 - Math.exp(-22 * rawDt));
  }

  const manualHold = Boolean(firing || mouse.down || keys.Space);
  if (!bossKillSeq) {
    if (player.classId === 'ghost' && player.ovTime <= 0) {
      const chgDur = (getPlayerClass().primary && getPlayerClass().primary.chargeTime) || 0.85;
      if (manualHold) {
        player.chargeHoldTime = (player.chargeHoldTime || 0) + simDt;
        if (!player.wasManualHolding && player.fireCd <= 0 && !autoFire) {
          // Crisp immediate shot on tap
          firePrimary(false);
        }
        if (player.chargeHoldTime >= 0.16) {
          // Holding manual fire charges the plasma railgun energy ring
          player.charge = Math.min(1, (player.charge || 0) + simDt / chgDur);
          if (player.charge >= 1 && player.fireCd <= 0) {
            firePrimary(true);
            player.chargeHoldTime = 0;
          }
        }
      } else {
        if (player.wasManualHolding && (player.charge || 0) >= 0.85 && player.fireCd <= 0) {
          // Release near-full charge unleashes heavy railgun
          firePrimary(true);
        }
        player.chargeHoldTime = 0;
        if (autoFire && target) {
          // Auto-fire passively charges energy ring between shots
          player.charge = Math.min(1, (player.charge || 0) + simDt * 0.24);
          if (player.fireCd <= 0) firePrimary(false);
        }
      }
      player.wasManualHolding = manualHold;
    } else {
      player.wasManualHolding = manualHold;
      const wantFire = manualHold || (autoFire && target);
      if (wantFire && player.fireCd <= 0) firePrimary(false);
    }
  }

  // Mines (Dash Mine, Sub2 Singularity Black-Hole Mine, Weapon 11 Spatial Collapse)
  for (let i = mines.length - 1; i >= 0; i--) {
    const m = mines[i];
    m.t -= simDt;
    if (m.kind === 'singularity' && m.t > 0) {
      const pullR = m.pullR || 280;
      for (const e of enemies) {
        if (e.dying || e.type === 'boss') continue;
        const dx = m.x - e.x, dy = m.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < pullR && d > 16) {
          const pullStep = Math.min(d - 14, (e.type === 'miniboss' ? 120 : 280) * simDt);
          moveWithWallSlide(e, (dx / d) * pullStep, (dy / d) * pullStep);
          e.slow = Math.max(e.slow || 0, 0.35);
        }
      }
    }
    if (m.t <= 0) {
      AudioSys.sfx('boom');
      if (m.kind === 'singularity') {
        Vfx.addShockwave(m.x, m.y, m.r * 1.15, '#a855f7', { lineWidth: 7, life: 0.38 });
        Vfx.addExplosionGlow(m.x, m.y, '#c084fc', m.r * 1.35, 0.32);
        explodeAt(m.x, m.y, m.r, m.dmg, -1, 'sub2', m.shieldMult || 3.2, 'void');
      } else if (m.kind === 'collapse') {
        Vfx.addShockwave(m.x, m.y, m.r * 1.1, '#a855f7', { lineWidth: 6, life: 0.34 });
        Vfx.addShockwave(m.x, m.y, m.r * 0.72, '#38bdf8', { lineWidth: 4, life: 0.28, innerRing: false });
        Vfx.addExplosionGlow(m.x, m.y, '#a855f7', m.r * 1.25, 0.3);
        explodeAt(m.x, m.y, m.r, m.dmg, m.wId ?? 11, 'pri', m.shieldMult || 1.6, m.leaveCryo ? 'ice' : 'void');
        if (m.leaveCryo) {
          pushZone({ x: m.x, y: m.y, r: Math.round(m.r * 0.85), dmg: m.dmg * 0.25, life: 3.0, tick: 0, hostile: false, elem: 'ice' });
        }
      } else {
        explodeAt(m.x, m.y, m.r, m.dmg, -1, 'mine', 2.0, 'fire');
      }
      mines.splice(i, 1);
    }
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
  const spawnClusterSubmunitions = (bx, by, baseDmg, wId) => {
    for (let k = 0; k < 4; k++) {
      if (bullets.length >= 146) break;
      const a = (Math.PI / 2) * k + 0.4;
      bullets.push({
        x: bx, y: by, vx: Math.cos(a) * 440, vy: Math.sin(a) * 440,
        dmg: baseDmg * 0.48, col: '#ff9100', wId, elem: 'fire', src: 'pri', ov: false,
        r: 5, life: 0.42, pierce: 0, bounces: 0, blast: 68, slow: 0, pool: false, bfg: false, kb: 0,
        hitSet: new Set()
      });
    }
  };

  const spawnSpatialCollapse = (b, cx, cy) => {
    if (!b.gravityCannon || b.collapseSpawned) return;
    b.collapseSpawned = true;
    mines.push({
      kind: 'collapse', x: cx, y: cy, t: 0.65, maxT: 0.65,
      r: b.collapseR || 125, dmg: b.dmg * (b.collapseDmgMult || 1.15),
      shieldMult: Math.max(1.6, b.shieldMult || 1.6),
      wId: b.wId, leaveCryo: Boolean(b.collapseCryo)
    });
    Vfx.addShockwave(cx, cy, (b.collapseR || 125) * 0.6, '#a855f7', { lineWidth: 3.5, life: 0.26 });
  };

  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i]; b.life -= simDt;
    if (b.homing && enemies.length) {
      let best = null;
      if (b.targetRef && !b.targetRef.dying && !b.targetRef._killed && enemies.includes(b.targetRef)) {
        best = b.targetRef;
      } else {
        let bestD = 760;
        for (const e of enemies) {
          if (e.dying) continue;
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d < bestD) { bestD = d; best = e; }
        }
      }
      if (best) {
        const ta = Math.atan2(best.y - b.y, best.x - b.x), spd = Math.hypot(b.vx, b.vy);
        const turnRate = b.swarm ? 0.22 : 0.16;
        b.vx = b.vx * (1 - turnRate) + Math.cos(ta) * spd * turnRate;
        b.vy = b.vy * (1 - turnRate) + Math.sin(ta) * spd * turnRate;
      }
    }
    b.x += b.vx * simDt; b.y += b.vy * simDt;

    // Weapon 9 (幽能斬艦刀): crescent wave slices enemy bullets along its path
    if (b.sliceBullets && eBullets.length) {
      const sliceR = b.sliceRadius || (b.r + 18);
      for (let bi = eBullets.length - 1; bi >= 0; bi--) {
        const eb = eBullets[bi];
        if (Math.hypot(eb.x - b.x, eb.y - b.y) < sliceR + eb.r) {
          Vfx.addBurst(eb.x, eb.y, '#00e5ff', 3, 130);
          eBullets.splice(bi, 1);
          addStyle(1);
        }
      }
    }

    // Weapon 11 (次元重力砲): slow & gently pull nearby non-boss enemies while traveling
    if (b.gravityCannon && enemies.length) {
      const pullR = b.collapseR ? Math.min(180, b.collapseR + 20) : 130;
      for (const e of enemies) {
        if (e.dying) continue;
        const dx = b.x - e.x, dy = b.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < pullR) {
          e.slow = Math.max(e.slow || 0, 1.2);
          if (e.type !== 'boss' && e.type !== 'miniboss' && d > 18) {
            const pullStep = 145 * simDt;
            moveWithWallSlide(e, (dx / d) * pullStep, (dy / d) * pullStep);
          }
        }
      }
    }

    if (b.bfg) {
      const bfgR = b.gravityWell ? 240 : (b.ov ? 210 : 140);
      const tickChance = b.gravityWell ? 0.36 : 0.25;
      for (const e of [...enemies]) {
        if (e.dying) continue;
        const d = Math.hypot(e.x - b.x, e.y - b.y);
        if (d < bfgR) {
          if (b.gravityWell && e.type !== 'boss' && e.type !== 'miniboss' && d > 18) {
            const pull = 240 * simDt;
            moveWithWallSlide(e, ((b.x - e.x) / d) * pull, ((b.y - e.y) / d) * pull);
          }
          if (Math.random() < tickChance) damageEnemy(e, b.dmg * 0.22, 7, 'pri', 1.2, null, null, 'void');
        }
      }
    }
    let hitWall = false;
    for (const p of pillars) if (b.x > p.x && b.x < p.x + p.w && b.y > p.y && b.y < p.y + p.h) hitWall = true;
    if (hitWall || b.life <= 0) {
      if (b.gravityCannon) spawnSpatialCollapse(b, b.x, b.y);
      if (b.blast) {
        explodeAt(b.x, b.y, b.blast, b.dmg * 0.8, b.wId, b.src, b.shieldMult || (b.src === 'sub1' ? 1.8 : 1.1), b.elem);
        if (b.awk === 'corrosiveNova') Vfx.addShockwave(b.x, b.y, b.blast, '#a3e635', { lineWidth: 5, life: 0.28 });
        else if (b.awk === 'binaryCollapse') Vfx.addShockwave(b.x, b.y, b.blast, '#f0abfc', { lineWidth: 5.5, life: 0.3 });
      }
      if (b.cluster) spawnClusterSubmunitions(b.x, b.y, b.dmg, b.wId);
      if (b.pool) pushZone({ x: b.x, y: b.y, r: b.poolR || (b.ov ? 110 : 68), dmg: b.dmg * (b.poolDmgMult || 0.55), life: b.poolLife || 3.2, tick: 0, hostile: false, elem: 'toxic' });
      if (b.firePool) pushZone({ x: b.x, y: b.y, r: b.blast ? 86 : 56, dmg: b.dmg * 0.42, life: 3.0, tick: 0, hostile: false, elem: 'fire' });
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

    let hitCrate = false;
    for (let si = supplyCrates.length - 1; si >= 0; si--) {
      const sc = supplyCrates[si];
      if (Math.hypot(b.x - sc.x, b.y - sc.y) < sc.r + b.r) {
        sc.hp -= b.dmg; sc.flash = 0.08;
        Vfx.addBurst(b.x, b.y, sc.reward === 'ultOrb' ? '#e040fb' : '#ffd000', 4, 130);
        if (sc.hp <= 0) destroySupplyCrate(si);
        if (b.pierce <= 0) { bullets.splice(i, 1); hitCrate = true; }
        break;
      }
    }
    if (hitCrate) continue;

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
          if (b.blast) explodeAt(b.x, b.y, b.blast, b.dmg * 0.65, b.wId, b.src, b.shieldMult || (b.src === 'sub1' ? 1.6 : 1.1), b.elem);
          if (b.pierce > 0) b.pierce--; else { bullets.splice(i, 1); hitConstruct = true; break; }
        }
      }
    }
    if (hitConstruct) continue;
    for (const e of [...enemies]) {
      if (e.dying || b.hitSet.has(e)) continue;
      if (Math.hypot(b.x - e.x, b.y - (e.y - e.r * 0.6)) < e.r * 1.2 + b.r) {
        b.hitSet.add(e);
        if (b.slow) e.slow = Math.max(e.slow || 0, b.slow);
        if (b.stunDur && e.type !== 'boss') e.stunMob = Math.max(e.stunMob || 0, b.stunDur);
        if (b.kb && e.type !== 'boss' && e.type !== 'miniboss') {
          const a = Math.atan2(e.y - b.y, e.x - b.x);
          moveWithWallSlide(e, Math.cos(a) * b.kb * 0.14, Math.sin(a) * b.kb * 0.14);
        }
        const bShieldMult = b.shieldMult || (b.src === 'sub1' ? 1.8 : 1.0);
        damageEnemy(e, b.dmg, b.wId, b.src, bShieldMult, b.x, b.y, b.elem, b.extraCrit || 0, Boolean(b.ignoreBlock));
        if (e.huntMark && b.src === 'pri' && b.pierce < 1) b.pierce = 1;
        Vfx.addBurst(b.x, b.y, b.col, 3, 120);
        if (b.applyBurn) e.burnTimer = Math.max(e.burnTimer || 0, b.applyBurn);
        if (b.gravityCannon) spawnSpatialCollapse(b, e.x, e.y);
        // Ghost Charged Plasma Railgun: Plasma Diffusion Wave + 35ms Hitstop
        if (b.isChargedRail && !b.chargedWaveDone) {
          b.chargedWaveDone = true;
          Vfx.addShockwave(e.x, e.y, b.blast || 105, '#22ff66', { lineWidth: 6.5, life: 0.30, useRawDt: true });
          Vfx.addShockwave(e.x, e.y, (b.blast || 105) * 0.65, '#bef264', { lineWidth: 3.5, life: 0.24, useRawDt: true });
          Vfx.addExplosionGlow(e.x, e.y, '#22ff66', 135, 0.28, true);
          if (b.chargedHitstop > 0) triggerHitStop(b.chargedHitstop, true);
        }
        if (b.blast) {
          explodeAt(b.x, b.y, b.blast, b.dmg * 0.65, b.wId, b.src, bShieldMult, b.elem);
          if (b.awk === 'corrosiveNova') Vfx.addShockwave(b.x, b.y, b.blast, '#a3e635', { lineWidth: 5, life: 0.28 });
          else if (b.awk === 'binaryCollapse') Vfx.addShockwave(b.x, b.y, b.blast, '#f0abfc', { lineWidth: 5.5, life: 0.3 });
        }
        if (b.sniperBlast) explodeAt(b.x, b.y, b.sniperBlast, b.dmg * 0.55, b.wId, b.src, 1.8, 'volt');
        if (b.cluster) spawnClusterSubmunitions(b.x, b.y, b.dmg, b.wId);
        if (b.pool) pushZone({ x: b.x, y: b.y, r: b.poolR || (b.ov ? 110 : 68), dmg: b.dmg * (b.poolDmgMult || 0.55), life: b.poolLife || 3.2, tick: 0, hostile: false, elem: 'toxic' });
        if (b.firePool) pushZone({ x: b.x, y: b.y, r: b.blast ? 86 : 52, dmg: b.dmg * 0.45, life: 3.0, tick: 0, hostile: false, elem: 'fire' });

        // Frost Shatter
        if (b.shatter && bullets.length < MAX_BULLETS - 6) {
          for (let k = 0; k < 3; k++) {
            const sa = Math.atan2(b.vy, b.vx) + (k - 1) * 0.65;
            bullets.push({
              x: b.x, y: b.y, vx: Math.cos(sa) * 720, vy: Math.sin(sa) * 720,
              dmg: b.dmg * 0.55, col: '#bae6fd', wId: b.wId, elem: 'ice', src: 'pri', ov: false,
              r: 4, life: 0.32, pierce: 1, bounces: 0, blast: 0, slow: 2.0, pool: false, bfg: false, kb: 0,
              hitSet: new Set([e])
            });
          }
        }

        // Chain Arc
        if (b.chainArc > 0) {
          let prev = e;
          const chained = new Set([e]);
          for (let cIdx = 0; cIdx < b.chainArc; cIdx++) {
            const nxt = enemies.find(ne => !ne.dying && !chained.has(ne) && Math.hypot(ne.x - prev.x, ne.y - prev.y) < 230);
            if (!nxt) break;
            chained.add(nxt);
            Vfx.addBeam(prev.x, prev.y - 10, nxt.x, nxt.y - 10, '#38bdf8', 6, 0.16);
            damageEnemy(nxt, b.dmg * 0.68, b.wId, 'pri', 1.2, nxt.x, nxt.y, 'volt');
            prev = nxt;
          }
        }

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

  // Inferno Berserker: Flame Skull Axe Waves (damage enemies, slice enemy bullets, detonate burn)
  for (let i = slashWaves.length - 1; i >= 0; i--) {
    const sw = slashWaves[i];
    sw.x += sw.vx * simDt;
    sw.y += sw.vy * simDt;
    sw.life -= simDt;
    const inArc = (tx, ty, tr) => {
      const dd = Math.hypot(tx - sw.x, ty - sw.y);
      if (dd >= sw.r + tr) return false;
      if (!sw.arc || dd < tr + 22) return true;
      let df = Math.abs(Math.atan2(ty - sw.y, tx - sw.x) - sw.ang);
      if (df > Math.PI) df = Math.PI * 2 - df;
      return df <= sw.arc / 2;
    };
    for (let bi = eBullets.length - 1; bi >= 0; bi--) {
      const eb = eBullets[bi];
      if (inArc(eb.x, eb.y, eb.r)) {
        Vfx.addBurst(eb.x, eb.y, '#ff6d00', 3, 130);
        eBullets.splice(bi, 1);
        addStyle(2);
      }
    }
    for (const e of [...enemies]) {
      if (e.dying || sw.hitSet.has(e)) continue;
      if (inArc(e.x, e.y, e.r)) {
        sw.hitSet.add(e);
        damageEnemy(e, sw.dmg, -1, 'blade', 1.6, sw.x, sw.y, 'fire');
        if (sw.detonateBurn && !e._killed && (e.burnTimer || 0) > 0) {
          e.burnTimer = 0;
          Vfx.addShockwave(e.x, e.y, 102, '#ff6d00', { lineWidth: 5.5, life: 0.26 });
          Vfx.addText(e.x, e.y - 34, '💥 爆燃引爆!', '#ffab40', 16, 'burn');
          explodeAt(e.x, e.y, 102, sw.dmg * 0.95, -1, 'sub1', 1.7, 'fire');
        }
        Vfx.addBurst(e.x, e.y, '#ff4500', 5, 160);
      }
    }
    const bossForWave = enemies.find(e => e.type === 'boss' && !e.dying);
    if (bossForWave) {
      for (const c of [...getBossConstructs(bossForWave)]) {
        if (!sw.hitSet.has(c) && Math.hypot(c.x - sw.x, c.y - sw.y) < sw.r + c.r) {
          sw.hitSet.add(c);
          damageBossConstruct(bossForWave, c, sw.dmg, bossConstructHooks);
        }
      }
    }
    for (let bi = barrels.length - 1; bi >= 0; bi--) {
      const brl = barrels[bi];
      if (!brl) continue;
      if (!sw.hitSet.has(brl) && Math.hypot(brl.x - sw.x, brl.y - sw.y) < sw.r + brl.r) {
        sw.hitSet.add(brl);
        brl.hp -= sw.dmg;
        if (brl.hp <= 0) detonateBarrel(bi);
      }
    }
    for (let si = supplyCrates.length - 1; si >= 0; si--) {
      const sc = supplyCrates[si];
      if (!sc) continue;
      if (!sw.hitSet.has(sc) && Math.hypot(sc.x - sw.x, sc.y - sw.y) < sw.r + sc.r) {
        sw.hitSet.add(sc);
        sc.hp -= sw.dmg; sc.flash = 0.08;
        if (sc.hp <= 0) destroySupplyCrate(si);
      }
    }
    if (sw.life <= 0) slashWaves.splice(i, 1);
  }

  // Zones & Beams
  for (let i = zones.length - 1; i >= 0; i--) {
    const z = zones[i]; z.life -= simDt; z.tick -= simDt;
    // Berserker lava_mine synergy: standing inside own lava zone heals 3 HP per second
    if (!z.hostile && z.healBerserker && player && player.classId === 'berserker') {
      if (Math.hypot(player.x - z.x, player.y - z.y) <= z.r) {
        z.healTimer = (z.healTimer !== undefined ? z.healTimer : 0.45) - simDt;
        if (z.healTimer <= 0) {
          z.healTimer = 1.0;
          player.hp = Math.min(player.maxHp, player.hp + 3);
          Vfx.addDamageText(player.x, player.y, 3, 'heal');
        }
      }
    }
    if (z.tick <= 0) {
      z.tick = 0.35;
      if (z.hostile) {
        if (Math.hypot(player.x - z.x, player.y - z.y) < z.r && player.invuln <= 0) hitPlayer(12, z.x, z.y);
      } else {
        const zElem = z.elem || 'toxic';
        const zWId = zElem === 'fire' ? 0 : zElem === 'ice' ? 11 : 3;
        for (const e of [...enemies]) {
          if (!e.dying && Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r) {
            if (zElem === 'ice') e.slow = Math.max(e.slow || 0, 1.8);
            if (z.slowDur) e.slow = Math.max(e.slow || 0, z.slowDur);
            if (zElem === 'fire') e.burnTimer = Math.max(e.burnTimer || 0, 1.5);
            damageEnemy(e, z.dmg, zWId, 'sub1', 1.0, null, null, zElem);
          }
        }
      }
    }
    if (z.life <= 0) zones.splice(i, 1);
  }
  Vfx.updateBeams(simDt);

  // Enforce hard caps on dynamic combat arrays (Double Horde / Endless 60 FPS guarantee)
  if (eBullets.length > MAX_EBULLETS) eBullets.splice(0, eBullets.length - MAX_EBULLETS);
  if (zones.length > MAX_ZONES) zones.splice(0, zones.length - MAX_ZONES);
  if (player.afterimages.length > 16) player.afterimages.splice(0, player.afterimages.length - 16);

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
    applyBossPull: (fx, fy) => {
      if (player.dashTime > 0 || (player.whirlwindTimer || 0) > 0 || bossKillSeq || bossKillLocked) return;
      if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
      const dist = Math.hypot(fx, fy);
      if (dist <= 0.0001) return;
      const maxStep = Math.max(4, player.r * 0.5);
      const steps = Math.max(1, Math.ceil(dist / maxStep));
      for (let s = 0; s < steps; s++) {
        moveWithWallSlide(player, fx / steps, fy / steps);
      }
    }
  };

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.dying) continue;
    if (e.flash > 0) e.flash -= simDt;
    if (e.slow > 0) e.slow -= simDt;
    if (e.vulnTimer > 0) e.vulnTimer = Math.max(0, e.vulnTimer - simDt);
    if (e.stunMob > 0) { e.stunMob -= simDt; continue; }
    if (e.blind > 0) {
      e.blind -= simDt;
      if (e.type !== 'boss') moveWithWallSlide(e, Math.cos(e.blindAng || 0) * e.spd * 0.35 * simDt, Math.sin(e.blindAng || 0) * e.spd * 0.35 * simDt);
      continue;
    }
    if (e.reactCd > 0) e.reactCd -= simDt;
    if (e.auraT > 0) { e.auraT -= simDt; if (e.auraT <= 0) e.aura = null; }

    // Apply slow (50%) or Sanctuary Field slow (45% -> 0.55x speed)
    const slowMult = e.slow > 0 ? 0.5 : ((e.sanctuarySlow || 0) > 0 ? 0.55 : 1);
    const spd = e.spd * slowMult;
    const aimTarget = (hologram && e.type !== 'golden') ? hologram : player;
    const dx = aimTarget.x - e.x, dy = aimTarget.y - e.y, d = Math.max(0.001, Math.hypot(dx, dy));
    e.ang = Math.atan2(dy, dx);

    if (e.councilHost) {
      const mem = enemies.filter(m => m.council !== undefined);
      const alive = mem.filter(m => !m.dying && !m._killed && m.hp > 0);
      for (const m of alive) { e.lastX = m.x; e.lastY = m.y; }
      e.hp = Math.max(0, alive.reduce((s, m) => s + m.hp, 0));
      if (!alive.length && !e.dying) { e.x = e.lastX ?? WORLD_W / 2; e.y = e.lastY ?? 260; startBossKillSequence(e, 'council'); }
      continue;
    }
    if (e.council !== undefined) {
      const k = e.council;
      e.atkCd -= simDt;
      const sx = dx / d, sy = dy / d;
      const aimB = (n, sp2, spread, col, dm = 14) => { for (let q = 0; q < n; q++) { const a = e.ang + (q - (n - 1) / 2) * spread; eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2, r: 7, dmg: dm, col, tint: themeCol(null), life: 3.0 }); } };
      if (k === 0) {                       // 法師：保持距離，三向魔彈
        const dir = d < 280 ? -1 : d > 380 ? 1 : 0;
        moveWithWallSlide(e, sx * spd * dir * simDt + -sy * spd * 0.35 * simDt, sy * spd * dir * simDt + sx * spd * 0.35 * simDt);
        if (e.atkCd <= 0) { e.atkCd = 1.7; aimB(3, 290, 0.22, '#c084fc'); }
      } else if (k === 1) {                // 蜘蛛砲台：緩慢，環形砲擊
        moveWithWallSlide(e, sx * spd * 0.5 * simDt, sy * spd * 0.5 * simDt);
        if (e.atkCd <= 0) { e.atkCd = 2.2; const off = Math.random() * 6; for (let q = 0; q < 10; q++) { const a = off + q * Math.PI / 5; eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 7, dmg: 13, col: '#a855f7', tint: themeCol(null), life: 3.2 }); } }
      } else if (k === 2) {                // 重裝盾錘：逼近，近身震波
        moveWithWallSlide(e, sx * spd * simDt, sy * spd * simDt);
        if (e.atkCd <= 0 && d < 190) { e.atkCd = 2.4; Vfx.addShockwave(e.x, e.y, 150, '#a855f7', { lineWidth: 6, life: 0.35 }); for (let q = 0; q < 12; q++) { const a = q * Math.PI / 6; eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, r: 8, dmg: 16, col: '#7c3aed', tint: themeCol(null), life: 1.4 }); } }
      } else {                             // 雙刃刺客：高速突進＋交叉雙刃
        moveWithWallSlide(e, sx * spd * simDt, sy * spd * simDt);
        if (e.atkCd <= 0) { e.atkCd = 1.5; aimB(2, 360, 0.5, '#e9d5ff', 12); }
      }
    } else if (e.type === 'boss') {
      const skipContact = updateBossAI(e, rawDt, simDt, dx, dy, d, spd, runTime, bossAiHooks);
      if (skipContact) continue;
    } else if (e.council !== undefined) {
      /* council member handled above */
    } else if (e.type === 'miniboss') {
      moveWithWallSlide(e, (dx / d) * spd * 0.75 * simDt, (dy / d) * spd * 0.75 * simDt);
      e.atkCd -= simDt;
      if (e.atkCd <= 0) {
        e.atkCd = 1.55;
        for (let k = -2; k <= 2; k++) {
          const a = e.ang + k * 0.22;
          eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 295, vy: Math.sin(a) * 295, r: 7, dmg: 15, col: '#ff9100', tint: themeCol(null), life: 3.0 });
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
          eBullets.push({ x: e.x, y: e.y, vx: Math.cos(e.ang) * 265, vy: Math.sin(e.ang) * 265, r: 6, dmg: 12, col: '#ff5252', tint: themeCol(null), life: 2.8 });
        }
      }
    }
    const distToPlayer = Math.hypot(player.x - e.x, player.y - e.y);
    if (distToPlayer < e.r + player.r && player.invuln <= 0 && e.type !== 'golden') {
      hitPlayer(e.type === 'boss' ? 24 : e.type === 'bomber' ? 22 : 14, e.x, e.y);
    }
  }

  // Enemy Bullets + Graze (Turbo affix boosts enemy bullet speed by +30%)
  const eBulletSpdMult = hasAffix('turbo') ? 1.3 : 1;
  for (let i = eBullets.length - 1; i >= 0; i--) {
    const b = eBullets[i];
    if (b.homing) {
      const target = hologram || player;
      const spd = Math.max(120, Math.hypot(b.vx, b.vy));
      const curA = Math.atan2(b.vy, b.vx);
      const wantA = Math.atan2(target.y - b.y, target.x - b.x);
      let diff = wantA - curA;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const step = Math.max(-(b.turnRate || 2.4) * simDt, Math.min((b.turnRate || 2.4) * simDt, diff));
      const nextA = curA + step;
      b.vx = Math.cos(nextA) * spd;
      b.vy = Math.sin(nextA) * spd;
    }
    b.x += b.vx * eBulletSpdMult * simDt; b.y += b.vy * eBulletSpdMult * simDt; b.life -= simDt;
    if (b.life <= 0) { eBullets.splice(i, 1); continue; }
    const d = Math.hypot(b.x - player.x, b.y - player.y);
    if (player.invuln > 0 && d < b.r + player.r + 36 && player.grazeCd <= 0) {
      player.grazeCd = 0.45; AudioSys.sfx('graze'); addStyle(22);
      Vfx.addText(player.x, player.y - 32, '✨ 極限擦彈!', '#00e5ff', 15);
      if (runRunes.grazeHeal) {
        const gHeal = Math.round(player.maxHp * 0.05);
        player.hp = Math.min(player.maxHp, player.hp + gHeal);
        player.ultCd = Math.max(0, player.ultCd - 2.0);
        Vfx.addDamageText(player.x, player.y, gHeal, 'heal');
      }
    } else if (d < b.r + player.r && player.invuln <= 0) {
      hitPlayer(b.dmg, b.x - b.vx * 0.12, b.y - b.vy * 0.12);
      if (b.lifesteal) {
        const liveBoss = enemies.find(en => en.type === 'boss' && !en.dying);
        if (liveBoss) {
          const phaseCap = liveBoss.phase === 3 ? liveBoss.maxHp : liveBoss.phase === 2 ? Math.round(liveBoss.maxHp * 0.667) : Math.round(liveBoss.maxHp * 0.333);
          const heal = Math.round(liveBoss.maxHp * 0.012);
          liveBoss.hp = Math.min(phaseCap, liveBoss.hp + heal);
          Vfx.addBeam(player.x, player.y - 10, liveBoss.x, liveBoss.y - 10, '#f43f5e', 8, 0.28);
          Vfx.addText(liveBoss.x, liveBoss.y - 44, `+${heal} 🩸吸血回復!`, '#fb7185', 14);
        }
      }
      eBullets.splice(i, 1);
    }
  }

  // Pickups (Coins, HP, Ult Charge Orb, 6s Frenzy Infinite Firepower Buff)
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.life -= simDt;
    const d = Math.hypot(player.x - p.x, player.y - p.y);
    if (d < 165) { p.x += (player.x - p.x) * 7.5 * simDt; p.y += (player.y - p.y) * 7.5 * simDt; }
    if (d < player.r + 16) {
      if (p.type === 'coin') {
        stageCoins += p.val; AudioSys.sfx('coin');
      } else if (p.type === 'ultOrb') {
        player.ultCd = 0; AudioSys.sfx('rune'); addStyle(18);
        Vfx.addShockwave(player.x, player.y, 140, '#e040fb', { lineWidth: 5, life: 0.32 });
        Vfx.addText(player.x, player.y - 34, '⚡ 大絕充能 100%！', '#e040fb', 16);
        showBanner('⚡ 拾取大絕充能球！大絕招立即就緒！', 2.6);
      } else if (p.type === 'frenzy') {
        player.frenzyTime = 6.0; AudioSys.sfx('rune'); addStyle(18);
        Vfx.addShockwave(player.x, player.y, 150, '#ff6d00', { lineWidth: 5, life: 0.34 });
        Vfx.addText(player.x, player.y - 34, '🔥 6秒狂暴無限火力！', '#ffd000', 16);
        showBanner('🔥 狂暴無限火力啟動！6 秒雙倍射速＋增傷！', 2.8);
      } else {
        player.hp = Math.min(player.maxHp, player.hp + p.val);
        Vfx.addDamageText(player.x, player.y, p.val, 'heal');
      }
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
  if (!player) return;
  const hpRatio = player.hp / Math.max(1, player.maxHp);
  document.getElementById('hpFill').style.width = Math.max(0, Math.min(100, hpRatio * 100)) + '%';
  document.getElementById('hpTxt').textContent = Math.ceil(player.hp);

  // Dynamic Helmet Avatar states: low-HP crack filter & ult-ready gold/green border glow
  const av = document.getElementById('hudAvatar');
  if (av) {
    av.classList.toggle('low-hp', hpRatio <= 0.30);
    av.classList.toggle('ult-ready', player.ultCd <= 0.05);
  }

  const shRow = document.getElementById('hudShieldRow');
  if (shRow) {
    const hasSh = player.maxShield > 0;
    shRow.classList.toggle('hidden', !hasSh);
    if (hasSh) {
      const shFill = document.getElementById('shFill');
      const shTxt = document.getElementById('shTxt');
      if (shFill) {
        shFill.style.width = Math.max(0, Math.min(100, (player.shield / Math.max(1, player.maxShield)) * 100)) + '%';
        shFill.classList.toggle('recharging', Boolean(player.shieldRecharging));
      }
      if (shTxt) shTxt.textContent = Math.ceil(player.shield);
    }
  }

  const ultPct = Math.round(Math.max(0, Math.min(100, (1 - player.ultCd / Math.max(0.1, player.ultMax)) * 100)));
  const ubFill = document.getElementById('ultBarFill');
  const ubTxt = document.getElementById('ultBarTxt');
  if (ubFill) ubFill.style.width = ultPct + '%';
  if (ubTxt) ubTxt.textContent = ultPct >= 100 ? '就緒!' : `${ultPct}%`;

  const pBuff = document.getElementById('primaryBuff');
  if (pBuff) {
    if (player.orbitalBeam && player.orbitalBeam.life > 0) {
      pBuff.classList.remove('hidden');
      pBuff.textContent = `☢️ 軌道殲滅砲 (${player.orbitalBeam.life.toFixed(1)}s)`;
    } else if (player.ovTime > 0) {
      pBuff.classList.remove('hidden');
      pBuff.textContent = `👻 幽影超載 (${player.ovTime.toFixed(1)}s)`;
    } else if (player.bloodrageTimer > 0) {
      pBuff.classList.remove('hidden');
      pBuff.textContent = `🩸 血怒鎖血 (${player.bloodrageTimer.toFixed(1)}s)`;
    } else if (player.whirlwindTimer > 0) {
      pBuff.classList.remove('hidden');
      pBuff.textContent = `🌪️ 烈焰旋風 (${player.whirlwindTimer.toFixed(1)}s)`;
    } else if (player.swarmTimer > 0) {
      pBuff.classList.remove('hidden');
      pBuff.textContent = `🛸 蜂群6機 (${player.swarmTimer.toFixed(1)}s)`;
    } else {
      pBuff.classList.add('hidden');
    }
  }

  const fEl = document.getElementById('frenzyBuff');
  if (fEl) {
    fEl.classList.toggle('hidden', player.frenzyTime <= 0);
    if (player.frenzyTime > 0) fEl.textContent = `🔥 狂暴無限火力 (${player.frenzyTime.toFixed(1)}s)`;
  }

  const dEl = document.getElementById('droneHud');
  if (dEl) {
    dEl.classList.toggle('hidden', tacticianDrones.length === 0);
    if (tacticianDrones.length > 0) {
      dEl.textContent = player.swarmTimer > 0
        ? `🛸 光翼蜂群 x${tacticianDrones.length} (${player.swarmTimer.toFixed(1)}s)`
        : `🛸 浮游無人機 x${tacticianDrones.length}`;
    }
  }

  if (gameMode === 'endless') {
    updateActLabel();
    document.getElementById('subTxt').textContent = `${fmtTime(runTime)} ｜ 🪙 ${stageCoins}`;
    document.getElementById('actProgFill').style.width = Math.max(0, Math.min(100, (1 - endlessBossTimer / 60) * 100)) + '%';
  } else if (bossRushMode) {
    document.getElementById('subTxt').textContent = `${fmtTime(runTime)} ｜ 🪙 ${stageCoins}`;
    document.getElementById('actProgFill').style.width = '100%';
  } else {
    const rm = getCurrentRoom();
    const extra = rm.type === 'survival' && !roomCleared ? ` ｜ ⏳ ${Math.ceil(roomSurvivalTimer)}s` : (roomPortal ? ' ｜ 🌀 進入傳送門' : '');
    document.getElementById('subTxt').textContent = `${fmtTime(runTime)} ｜ 🪙 ${stageCoins}${extra}`;
    document.getElementById('actProgFill').style.width = Math.min(100, ((roomIdx + 1) / TOTAL_ROOMS) * 100) + '%';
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
    const resEl = document.getElementById('resFill');
    if (resEl) {
      if ((boss.vulnTimer || 0) > 0) {
        resEl.style.width = Math.max(0, Math.min(100, (boss.vulnTimer / 4) * 100)) + '%';
        resEl.classList.add('vuln');
      } else {
        resEl.style.width = Math.max(0, Math.min(100, ((boss.resonance || 0) / Math.max(1, boss.resonanceMax || 100)) * 100)) + '%';
        resEl.classList.remove('vuln');
      }
    }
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
  drawActPillar(ctx, p, stageObj);
};

const drawBarrel = (b) => {
  ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 10, 16, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c62828'; ctx.fillRect(b.x - 12, b.y - 22, 24, 28);
  ctx.fillStyle = '#ffeb3b'; ctx.fillRect(b.x - 12, b.y - 12, 24, 5);
  ctx.fillStyle = '#ef5350'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 22, 12, 5, 0, 0, Math.PI * 2); ctx.fill();
};

const drawSupplyCrate = (sc) => {
  const col = sc.reward === 'ultOrb' ? '#e040fb' : '#ffd000';
  const pulse = Math.sin(runTime * 7) * 3;
  // Ground shadow + glowing pulse ring
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(sc.x, sc.y + 12, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 2.5;
  ctx.beginPath(); safeArc(ctx, sc.x, sc.y - 6, 26 + pulse); ctx.stroke();

  // 2.5D glowing ammo crate body
  ctx.fillStyle = sc.flash > 0 ? '#ffffff' : '#1f2937';
  ctx.fillRect(sc.x - 17, sc.y - 24, 34, 28);
  ctx.fillStyle = sc.flash > 0 ? '#ffffff' : '#374151';
  ctx.fillRect(sc.x - 17, sc.y - 30, 34, 10);
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.strokeRect(sc.x - 17, sc.y - 30, 34, 34);
  // Glowing energy strip
  ctx.fillStyle = col;
  ctx.fillRect(sc.x - 13, sc.y - 15, 26, 6);
  ctx.fillStyle = '#fff';
  ctx.fillRect(sc.x - 5, sc.y - 14, 10, 4);
  if (sc.hp < sc.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(sc.x - 18, sc.y - 38, 36, 4);
    ctx.fillStyle = col; ctx.fillRect(sc.x - 18, sc.y - 38, 36 * Math.max(0, sc.hp / Math.max(1, sc.maxHp)), 4);
  }
};

const drawDrone = (d) => {
  if (!d) return;
  const bob = Math.sin(runTime * 6.5) * 4;
  const isOv = d.overloadTimer > 0;
  const col = isOv ? '#ffe600' : d.def.col;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(d.x, d.y + 14, 10, 5, 0, 0, Math.PI * 2); ctx.fill();

  const dy = d.y - 20 + bob;
  if (isOv) {
    ctx.strokeStyle = d.id === 'medic' ? '#4ade80' : d.id === 'aegis' ? '#00e5ff' : '#ffe600';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, d.x, dy, 19 + Math.sin(runTime * 20) * 3); ctx.stroke();
  }
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); safeArc(ctx, d.x, dy, 12); ctx.stroke();
  ctx.fillStyle = '#181824';
  ctx.beginPath(); safeArc(ctx, d.x, dy, 10); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); safeArc(ctx, d.x, dy, 4.5); ctx.fill();

  if (d.id === 'vulcan') {
    ctx.save(); ctx.translate(d.x, dy); ctx.rotate(d.ang);
    ctx.fillStyle = isOv ? '#ffe600' : '#e5e7eb'; ctx.fillRect(4, -2.5, 11, 5);
    if (d.muzzle > 0) { ctx.fillStyle = '#fff59d'; ctx.beginPath(); safeArc(ctx, 16, 0, isOv ? 7 : 5); ctx.fill(); }
    ctx.restore();
  } else if (d.id === 'medic') {
    const pct = 1 - Math.max(0, Math.min(1, d.cd / Math.max(0.1, d.cdMax)));
    ctx.strokeStyle = '#86efac'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, d.x, dy, 15, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
  } else if (d.id === 'aegis') {
    const pct = d.shieldReady ? 1 : (1 - Math.max(0, Math.min(1, d.cd / Math.max(0.1, d.cdMax))));
    ctx.strokeStyle = d.shieldReady ? '#ffffff' : '#00e5ff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, d.x, dy, 15, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
  }
};

const drawPrismDrone = (d) => {
  const bob = Math.sin(runTime * 6.5 + 1.7) * 4;
  const isOv = d.overloadTimer > 0;
  const col = isOv ? '#ffe600' : '#6ee7b7';
  const dy = d.y - 20 + bob;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(d.x, d.y + 14, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(d.x, dy); ctx.rotate(runTime * 1.6);
  ctx.beginPath();
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 - Math.PI / 2; ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); }
  ctx.closePath();
  ctx.fillStyle = 'rgba(167,243,208,0.28)'; ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = col; ctx.beginPath(); safeArc(ctx, d.x, dy, 3.2); ctx.fill();
  if (d.muzzle > 0) { ctx.fillStyle = '#ecfdf5'; ctx.beginPath(); safeArc(ctx, d.x + Math.cos(d.ang) * 13, dy + Math.sin(d.ang) * 13, 5); ctx.fill(); }
};

const drawHuntMark = (e) => {
  const rr = (e.r || 20) + 14 + Math.sin(runTime * 8) * 2;
  ctx.save();
  ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 2.5;
  ctx.beginPath(); safeArc(ctx, e.x, e.y - 8, rr); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(e.x - rr - 6, e.y - 8); ctx.lineTo(e.x - rr + 8, e.y - 8);
  ctx.moveTo(e.x + rr + 6, e.y - 8); ctx.lineTo(e.x + rr - 8, e.y - 8);
  ctx.moveTo(e.x, e.y - 8 - rr - 6); ctx.lineTo(e.x, e.y - 8 - rr + 8);
  ctx.moveTo(e.x, e.y - 8 + rr + 6); ctx.lineTo(e.x, e.y - 8 + rr - 8);
  ctx.stroke();
  ctx.restore();
};

const drawOrbitalWarning = (os) => {
  const f = Math.max(0, Math.min(1, os.t / 0.55));
  ctx.save();
  ctx.strokeStyle = `rgba(110,231,183,${(0.35 + 0.5 * (1 - f)).toFixed(2)})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); safeArc(ctx, os.x, os.y, os.r * (0.35 + 0.65 * f)); ctx.stroke();
  ctx.beginPath(); safeArc(ctx, os.x, os.y, os.r); ctx.stroke();
  ctx.restore();
};

const drawTacticianDrone = (d) => {
  const bob = Math.sin(runTime * 7 + d.id * 1.4) * 4;
  const dy = d.y - 20 + bob;
  const col = d.extra ? '#facc15' : '#38bdf8';
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(d.x, d.y + 12, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(d.x, dy);
  ctx.rotate(d.ang);
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, 0); ctx.lineTo(-8, -9); ctx.lineTo(-4, 0); ctx.lineTo(-8, 9);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); safeArc(ctx, 2, 0, 3); ctx.fill();
  if (d.muzzle > 0) {
    ctx.fillStyle = col;
    ctx.beginPath(); safeArc(ctx, 14, 0, 5); ctx.fill();
  }
  ctx.restore();
};

const drawSlayer = (p) => {
  const cls = getClassById(p.classId || save.playerClass);
  const blinking = (p.invuln || 0) > 0 && Math.sin(runTime * 42) > 0;
  ctx.save();
  if (blinking) ctx.globalAlpha = 0.45;
  drawPlayerMech(ctx, p, {
    classId: cls.id,
    armorTier: save.upg.tier,
    weaponCol: cls.primary.col,
    runTime
  });
  ctx.restore();
  drawPlayerFootBars(ctx, p);
};

const drawEnemy = (e) => {
  if (e.councilHost) return;
  if (e.council !== undefined) {
    ctx.fillStyle = 'rgba(0,0,0,0.48)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.6, e.r, e.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    if (!drawSpriteKey(ctx, `boss_11_${e.council}`, e.x, e.y - 10, e.r * 3.4, Math.cos(e.ang || 0) >= 0 ? 1 : -1, { flash: e.flash > 0 })) drawEnemySprite(ctx, e, runTime);
    const bw = 46, by = e.y - e.r * 1.9 - 4;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(e.x - bw / 2, by, bw, 5);
    ctx.fillStyle = '#c084fc'; ctx.fillRect(e.x - bw / 2, by, bw * Math.max(0, e.hp / Math.max(1, e.maxHp)), 5);
    return;
  }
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
  } else if (e.hound) {
    // Mech lava hound (boss 10 escort)
    const f = Math.sin(runTime * 14 + (e.side || 0)) * 5;
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(0, 12, 20, 7, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 3;
    for (const lx of [-12, -4, 6, 14]) { ctx.beginPath(); ctx.moveTo(lx, 4); ctx.lineTo(lx + f * (lx > 0 ? 1 : -1) * 0.5, 14); ctx.stroke(); }
    ctx.fillStyle = e.flash > 0 ? '#fff' : '#2a2224'; ctx.beginPath(); ctx.ellipse(0, 0, 20, 11, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#ff6a00'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#3b2c2e'; ctx.beginPath(); ctx.moveTo(16, -8); ctx.lineTo(32, -2); ctx.lineTo(16, 6); ctx.fill();
    ctx.fillStyle = '#ffb300'; ctx.fillRect(22, -4, 4, 3);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6; ctx.fillStyle = '#ff6a00';
    ctx.beginPath(); ctx.moveTo(32, -3); ctx.lineTo(44 + f, 0); ctx.lineTo(32, 3); ctx.fill();
    ctx.restore();
  } else {
    drawEnemySprite(ctx, e, runTime);
    if (e.type !== 'miniboss' && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(e.x - 15, e.y - e.r - 18, 30, 4);
      ctx.fillStyle = '#ff3d00'; ctx.fillRect(e.x - 15, e.y - e.r - 18, 30 * Math.max(0, e.hp / Math.max(1, e.maxHp)), 4);
      if ((e.resonance || 0) > 0 || (e.vulnTimer || 0) > 0) {
        const pct = (e.vulnTimer || 0) > 0 ? Math.min(1, e.vulnTimer / 4) : Math.min(1, (e.resonance || 0) / Math.max(1, e.resonanceMax || 55));
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(e.x - 15, e.y - e.r - 13, 30, 2.5);
        ctx.fillStyle = (e.vulnTimer || 0) > 0 ? '#ffab40' : '#f59e0b';
        ctx.fillRect(e.x - 15, e.y - e.r - 13, 30 * pct, 2.5);
      }
    }
  }
  if ((e.vulnTimer || 0) > 0 || (e.plasmaVuln || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = (e.plasmaVuln || 0) > 0 ? 'rgba(34,255,102,0.88)' : 'rgba(255,171,64,0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); safeArc(ctx, e.x, e.y - 10, e.r + 10 + Math.sin(runTime * 14) * 2); ctx.stroke();
    ctx.restore();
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
  ctx.scale(ZOOM, ZOOM);
  ctx.translate(-cam.x + shakeX, -cam.y + shakeY);
  ctx.fillStyle = floorPattern || stageObj.pal[0]; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  drawStageBackdrop(ctx, stageObj, WORLD_W, WORLD_H, runTime);
  drawActEnvironmentWalls(ctx, WORLD_W, WORLD_H, stageObj, runTime);

  Vfx.renderDecals(ctx);
  for (const sf of sanctuaryFields) drawSanctuaryField(ctx, sf, runTime);
  for (const z of zones) {
    ctx.fillStyle = z.hostile ? 'rgba(255,60,0,0.28)'
      : z.elem === 'fire' ? 'rgba(255,95,20,0.34)'
      : z.elem === 'ice' ? 'rgba(56,189,248,0.26)'
      : 'rgba(118,255,3,0.26)';
    ctx.beginPath(); safeArc(ctx, z.x, z.y, z.r); ctx.fill();
  }
  Vfx.renderPortals(ctx);
  // v6.7 Red floor teleport telegraphs (zero-downtime next-wave preview)
  for (const wt of waveTelegraphs) {
    const frac = Math.max(0, Math.min(1, 1 - wt.timer / Math.max(0.05, wt.maxTimer)));
    ctx.strokeStyle = '#ff2a55';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); safeArc(ctx, wt.x, wt.y, wt.r); ctx.stroke();
    ctx.fillStyle = 'rgba(255,42,85,0.22)';
    ctx.beginPath(); safeArc(ctx, wt.x, wt.y, wt.r * frac); ctx.fill();
  }
  // v6.7 Next-room portal & glowing directional arrow from player
  if (roomPortal && player) {
    const pr = roomPortal.r + Math.sin(roomPortal.pulse) * 5;
    drawGlowSprite(ctx, roomPortal.x, roomPortal.y, pr + 26, '#38bdf8', 0.45, true);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(56,189,248,0.22)';
    ctx.beginPath(); safeArc(ctx, roomPortal.x, roomPortal.y, pr + 12); ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.beginPath(); safeArc(ctx, roomPortal.x, roomPortal.y, pr); ctx.stroke();
    ctx.strokeStyle = '#ffd000';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, roomPortal.x, roomPortal.y, pr * 0.65); ctx.stroke();
    // Directional guide arrow near player pointing to portal
    const pa = Math.atan2(roomPortal.y - player.y, roomPortal.x - player.x);
    const gx = player.x + Math.cos(pa) * 72;
    const gy = player.y + Math.sin(pa) * 72;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(pa);
    ctx.fillStyle = '#ffd000';
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-8, -10); ctx.lineTo(-4, 0); ctx.lineTo(-8, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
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

  for (const m of mines) {
    const frac = Math.max(0.05, Math.min(1, 1 - m.t / Math.max(0.1, m.maxT || 1)));
    ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, m.x, m.y, 9); ctx.fill();
    ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 2; ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * frac); ctx.stroke();
  }
  for (const p of pickups) {
    if (p.type === 'ultOrb' || p.type === 'frenzy') {
      const col = p.type === 'ultOrb' ? '#e040fb' : '#ff6d00';
      const pr = 10 + Math.sin(runTime * 10) * 2;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); safeArc(ctx, p.x, p.y, pr + 4); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); safeArc(ctx, p.x, p.y, pr); ctx.fill();
    } else {
      ctx.fillStyle = p.type === 'coin' ? '#ffd600' : '#4ade80';
      ctx.beginPath(); safeArc(ctx, p.x, p.y, 7); ctx.fill();
    }
  }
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
    ...supplyCrates.map(sc => ({ y: sc.y, fn: () => drawSupplyCrate(sc) })),
    ...turrets.map(tr => ({ y: tr.y, fn: () => drawSentryTurret(ctx, tr, runTime) })),
    ...enemies.map(e => ({ y: e.y, fn: () => drawEnemy(e) })),
    { y: player.y, fn: () => drawSlayer(player) }
  ];
  if (hologram) drawList.push({ y: hologram.y, fn: () => drawHologramDecoy(ctx, hologram, runTime) });
  for (const td of tacticianDrones) drawList.push({ y: td.y + 1, fn: () => drawTacticianDrone(td) });
  for (const e of enemies) if (e.huntMark && !e.dying) drawList.push({ y: e.y + 2, fn: () => drawHuntMark(e) });
  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) item.fn();
  renderBossConstructs(ctx, boss, runTime);

  Vfx.renderBeams(ctx);
  if (player.orbitalBeam && player.orbitalBeam.life > 0) {
    drawOrbitalPlasmaBeam(ctx, player.x, player.y - 10, player.ang, player.orbitalBeam, runTime);
  }
  for (const sw of slashWaves) drawSlashWave(ctx, sw);
  for (const g of grenades) drawGrenade(ctx, g);

  for (const b of bullets) {
    if (b.col === '#2ef2a2' || b.col === '#b8fff0') {
      // Ghost plasma: teal halo + short tail + white-hot core (additive, no shadowBlur)
      const sp = Math.hypot(b.vx, b.vy) || 1, tx = b.vx / sp, ty = b.vy / sp, tl = b.r * 3.2;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#2ef2a2'; ctx.lineCap = 'round';
      ctx.globalAlpha = 0.35; ctx.lineWidth = b.r * 1.9;
      ctx.beginPath(); ctx.moveTo(b.x, b.y - 10); ctx.lineTo(b.x - tx * tl, b.y - 10 - ty * tl); ctx.stroke();
      ctx.globalAlpha = 1; ctx.restore();
      drawGlowSprite(ctx, b.x, b.y - 10, b.r * 2.6, '#2ef2a2', 0.55, true);
      ctx.fillStyle = '#2ef2a2'; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r * 0.55); ctx.fill();
      continue;
    }
    ctx.fillStyle = b.col; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill();
  }

  // Dynamic Additive Lighting Layer (lighter blend mode) + Expanding Shockwaves
  const highLighting = !save.settings || save.settings.dynamicLighting !== false;
  if (highLighting) {
    Vfx.renderDynamicLighting(ctx, cam, W / ZOOM, H / ZOOM, {
      stageObj, player, bullets, eBullets, zones, altar, supplyCrates,
      activeEvent, mines, pickups, pillars, boss, bossKillSeq, runTime,
      hologram, slashWaves
    });
  }
  Vfx.renderShockwaves(ctx);
  // Instant additive colour flashes: skill bursts, boss/council wind-ups, enemy volleys (pre-rendered gradient + lighter)
  if (player.ovTime > 0 || player.whirlwindTimer > 0 || player.bloodrageTimer > 0 || player.berserk > 0) drawGlowSprite(ctx, player.x, player.y - 10, 90 + Math.sin(runTime * 16) * 8, player.bloodrageTimer > 0 ? '#ff1744' : player.whirlwindTimer > 0 ? '#ff5722' : '#2ef2a2', 0.38, true);
  for (const e of enemies) {
    if (e.dying || e.councilHost) continue;
    if ((e.type === 'boss' || e.council !== undefined) && (e.atkCd || 9) < 0.45) drawGlowSprite(ctx, e.x, e.y - 14, e.r * 2.6, e.col || '#ff4d1a', 0.55, true);
  }
  for (let bi = 0, bn = Math.min(eBullets.length, 60); bi < bn; bi++) { const b = eBullets[bi]; drawGlowSprite(ctx, b.x, b.y - 10, (b.r || 6) * 3.2, b.col || '#ff2a55', 0.35, true); }

  // Top-Layer High-Contrast Enemy Bullets (magenta/crimson outer rim + pure white bright core)
  for (const b of eBullets) {
    const br = Math.max(4.5, b.r || 6);
    if (b.shape === 'bat') {
      ctx.save();
      ctx.translate(b.x, b.y - 10);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = '#ff0066';
      ctx.beginPath();
      ctx.moveTo(br * 1.35, 0); ctx.lineTo(-br * 0.45, -br * 1.45); ctx.lineTo(-br * 0.1, 0); ctx.lineTo(-br * 0.45, br * 1.45);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); safeArc(ctx, 0, 0, br * 0.42); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = b.tint || '#e11d48';
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, br + 2.2); ctx.fill();
      ctx.strokeStyle = b.tint ? '#ffffff' : '#ff007f';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, Math.max(2.4, br * 0.52)); ctx.fill();
    }
  }

  // Class Tactical Aim Reticle & Converging Charge Ring (in world space ahead of player)
  const reticleDist = player.classId === 'ghost' ? 145 : (player.classId === 'berserker' ? 115 : 120);
  const rx = player.x + Math.cos(player.ang) * reticleDist;
  const ry = player.y - 10 + Math.sin(player.ang) * reticleDist;
  drawCrosshairReticle(ctx, rx, ry, player.ang, player, runTime);

  Vfx.renderParticlesAndTexts(ctx);
  ctx.restore();

  if (highLighting) {
    Vfx.renderEnvironmentLayer(ctx, W, H, stageObj.theme, runTime);
  }
  Vfx.renderScreenFx(ctx, W, H);

  // Directional Hit Indicator Arcs around player screen center
  Vfx.renderHitIndicators(ctx, (player.x - cam.x) * ZOOM, (player.y - 10 - cam.y) * ZOOM, 74);

  // Off-screen Red Enemy Arrows & Gold Portal Arrow
  drawOffscreenArrows(ctx, W, H, cam.x + W / ZOOM * 0.5, cam.y + H / ZOOM * 0.5, ZOOM, enemies, roomPortal ? { ...roomPortal, active: true } : null);

  // Floating Left Virtual Joystick Visual
  if (joy.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, joy.sx, joy.sy, 50); ctx.stroke();
    ctx.fillStyle = 'rgba(255,75,35,0.78)'; ctx.beginPath(); safeArc(ctx, joy.cx, joy.cy, 22); ctx.fill();
  }
};

/* ==================== 9. 4-STEP PROGRESSIVE LOBBY, MODALS & ISOLATED MULTI-TOUCH CONTROLS (v6.4) ==================== */
const renderAffixes = () => {
  const grid = document.getElementById('affixGrid');
  const sum = document.getElementById('affixSummary');
  if (!grid || !sum) return;
  const activeCount = save.affixes.length;
  const totalPct = Math.round(getAffixCoinBonus() * 100);
  sum.textContent = activeCount > 0 ? `已啟用 ${activeCount} 項詞綴 ｜ 魂幣 +${totalPct}%` : '未啟用詞綴';
  grid.innerHTML = INFERNO_AFFIXES.map(a => {
    const on = hasAffix(a.id);
    return `<div class="affix-chip ${on ? 'on' : ''}" data-affix="${a.id}">
      <div class="affix-top"><span>${on ? '☑️' : '⬜'} ${a.ico} ${a.name}</span><span class="affix-tag">${a.tag}</span></div>
      <div class="affix-desc">${a.desc}</div>
    </div>`;
  }).join('');
  grid.querySelectorAll('.affix-chip').forEach(el => el.onclick = () => {
    const id = el.dataset.affix;
    const idx = save.affixes.indexOf(id);
    if (idx >= 0) save.affixes.splice(idx, 1);
    else save.affixes.push(id);
    saveNow();
    AudioSys.sfx('coin');
    renderAffixes();
  });
};

const applySettingsUI = () => {
  const sens = (save.settings && Number.isFinite(save.settings.joySensitivity)) ? save.settings.joySensitivity : 1.0;
  const high = !save.settings || save.settings.dynamicLighting !== false;
  const sensStr = `${sens.toFixed(1)}x`;
  for (const [sliderId, valId] of [['hubJoySens', 'hubJoySensVal'], ['pauseJoySens', 'pauseJoySensVal']]) {
    const sl = document.getElementById(sliderId);
    const vl = document.getElementById(valId);
    if (sl) sl.value = String(sens);
    if (vl) vl.textContent = sensStr;
  }
  for (const btnId of ['btnHubLighting', 'btnPauseLighting']) {
    const btn = document.getElementById(btnId);
    if (!btn) continue;
    btn.textContent = high ? '✨ 高畫質光影' : '⚡ 省電極速模式';
    btn.className = `btn ${high ? 'cyan' : 'sec'} setting-toggle`;
  }
};

const setJoySensitivity = (val) => {
  const clamped = Math.round(Math.max(0.6, Math.min(1.6, Number(val) || 1.0)) * 10) / 10;
  if (!save.settings) save.settings = { ...DEFAULT_SETTINGS };
  save.settings.joySensitivity = clamped;
  saveNow();
  applySettingsUI();
};

const toggleDynamicLighting = () => {
  if (!save.settings) save.settings = { ...DEFAULT_SETTINGS };
  save.settings.dynamicLighting = save.settings.dynamicLighting === false;
  saveNow();
  applySettingsUI();
  AudioSys.sfx('swap');
  toast(save.settings.dynamicLighting ? '已切換：✨ 高畫質動態光影' : '已切換：⚡ 省電極速模式');
};

const renderBountyGallery = () => {
  syncCollectionBounties();
  const bonus = getBountyBonus();
  const sumEl = document.getElementById('bountyBonusSummary');
  if (sumEl) {
    sumEl.textContent = `已解鎖 ${bonus.count}/${BOUNTY_ACHIEVEMENTS.length} ｜ 全屬性加成：傷害 +${Math.round(bonus.dmg * 100)}% ｜ 生命 +${bonus.hp} ｜ 移速 +${Math.round(bonus.spd * 100)}% ｜ 暴擊 +${Math.round(bonus.crit * 100)}%`;
  }
  const activeTitle = save.bounties && save.bounties.activeTitle;
  const titleEl = document.getElementById('bountyActiveTitle');
  if (titleEl) titleEl.textContent = activeTitle || '未裝備';

  const grid = document.getElementById('bountyGrid');
  if (!grid) return;
  grid.innerHTML = BOUNTY_ACHIEVEMENTS.map(b => {
    const prog = Math.min(b.target, (save.bounties && save.bounties.progress && save.bounties.progress[b.id]) || 0);
    const unlocked = Boolean(save.bounties && save.bounties.unlocked && save.bounties.unlocked.includes(b.id));
    const pct = Math.min(100, Math.round((prog / Math.max(1, b.target)) * 100));
    const isEquipped = unlocked && activeTitle === b.title;
    return `<div class="bounty-card ${unlocked ? 'unlocked' : ''}" data-bounty="${b.id}">
      <div>
        <div class="bounty-head">
          <span>${b.ico} ${b.name}</span>
          <span>${unlocked ? '✅ 已達成' : `${prog}/${b.target}${b.unit}`}</span>
        </div>
        <div class="bounty-desc">${b.desc}</div>
      </div>
      <div class="bounty-prog-wrap"><div class="bounty-prog-fill" style="width:${pct}%"></div></div>
      <div class="bounty-foot">
        <span>🏅 稱號：${b.title}</span>
        ${unlocked
          ? `<button class="btn ${isEquipped ? 'cyan active' : 'gold'}" style="padding:4px 9px;font-size:10.5px" data-bounty-title="${b.title}">${isEquipped ? '已裝備' : '裝備稱號'}</button>`
          : `<span style="color:var(--muted)">+2%傷 +2血 +1%速/暴</span>`}
      </div>
    </div>`;
  }).join('');

  grid.querySelectorAll('button[data-bounty-title]').forEach(btn => btn.onclick = () => {
    const t = btn.dataset.bountyTitle;
    save.bounties.activeTitle = (save.bounties.activeTitle === t) ? null : t;
    saveNow();
    AudioSys.sfx('swap');
    renderBountyGallery();
    renderHub();
    toast(save.bounties.activeTitle ? `已裝備稱號：${save.bounties.activeTitle}` : '已卸下稱號');
  });
};

const renderPauseBuild = () => {
  const cEl = document.getElementById('pauseClass');
  if (cEl && player) {
    const cls = getPlayerClass();
    cEl.innerHTML = `
      <div><b style="color:${cls.col}">${cls.ico} ${cls.name}</b>（${cls.role}）</div>
      <div style="font-size:11.5px;color:#ffe082;margin-top:3px">🔒 固定主武：<b>${cls.primary.name}</b> — ${cls.primary.desc}</div>
      <div style="font-size:11px;color:var(--muted);margin-top:3px">${cls.desc}</div>
    `;
  }
  const lEl = document.getElementById('pauseLoadout');
  if (lEl && player) {
    const s1 = getSubDefForSlot(0);
    const s2 = getSubDefForSlot(1);
    const ult = getActiveUltDef(getPlayerClass());
    const c1 = isSubCompatible(s1.id, player.classId);
    const c2 = isSubCompatible(s2.id, player.classId);
    lEl.innerHTML = `
      <div><b>副武器 1：</b>${s1.ico} ${s1.name} ${c1 ? '<span class="compat-badge">★ 相容強化</span>' : ''}</div>
      <div><b>副武器 2：</b>${s2.ico} ${s2.name} ${c2 ? '<span class="compat-badge">★ 相容強化</span>' : ''}</div>
      <div style="margin-top:3px;color:#ffe082"><b>專屬大絕：</b>${ult.ico} ${ult.name} — ${ult.desc}</div>
    `;
  }
  const rEl = document.getElementById('pauseRunes');
  if (rEl) {
    const activeRunes = RUNES.filter(r => runRunes[r.id]);
    rEl.innerHTML = activeRunes.length > 0
      ? activeRunes.map(r => `<div class="pause-chip ${r.gold ? 'golden' : ''}"><b>${r.ico} ${r.name}${r.gold ? ' ★' : ''}</b>${r.desc}</div>`).join('')
      : `<div class="pause-empty">本局尚未取得惡魔符文</div>`;
  }
  const aEl = document.getElementById('pauseAffixes');
  if (aEl) {
    const activeAffixes = INFERNO_AFFIXES.filter(a => hasAffix(a.id));
    aEl.innerHTML = activeAffixes.length > 0
      ? activeAffixes.map(a => `<div class="pause-chip"><b>${a.ico} ${a.name}（${a.tag}）</b>${a.desc}</div>`).join('')
      : `<div class="pause-empty">本局未啟用煉獄詞綴</div>`;
  }
};

const openPauseModal = () => {
  if (state !== 'play') return;
  state = 'pause';
  joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
  lookTouch.active = false; lookTouch.id = null;
  firing = false; mouse.down = false;
  saveNow();
  saveRunState();
  renderPauseBuild();
  applySettingsUI();
  document.getElementById('pauseOverlay').classList.remove('hidden');
};

const closePauseModal = () => {
  if (state !== 'pause') return;
  document.getElementById('pauseOverlay').classList.add('hidden');
  state = 'play';
  toast('繼續戰鬥！');
};

/* ==================== 4-STEP PROGRESSIVE COMBAT PREP LOBBY ==================== */
let classCarouselBuilt = false;

const selectClassByIndex = (idx, autoSelectCompatSubs = false) => {
  const len = PLAYER_CLASSES.length;
  const wrapped = ((idx % len) + len) % len;
  const cls = PLAYER_CLASSES[wrapped];
  const changed = save.playerClass !== cls.id;
  save.playerClass = cls.id;
  if (autoSelectCompatSubs) {
    save.subLoadout = getClassDefaultSubs(cls.id);
  }
  saveNow();
  updateClassCarouselPosition();
  if (changed) AudioSys.sfx('swap');
  if (lobbyStep === 3) renderStep3Loadout();
  if (lobbyStep === 4) renderStep4Summary();
};

const updateClassCarouselPosition = () => {
  const idx = Math.max(0, PLAYER_CLASSES.findIndex(c => c.id === save.playerClass));
  const track = document.getElementById('classCarouselTrack');
  if (track) track.style.transform = `translateX(-${idx * 100}%)`;
  document.querySelectorAll('#classDots .c-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === idx);
  });
};

const renderStep2Carousel = () => {
  const track = document.getElementById('classCarouselTrack');
  const dots = document.getElementById('classDots');
  if (!track || !dots) return;
  if (!classCarouselBuilt) {
    classCarouselBuilt = true;
    track.innerHTML = PLAYER_CLASSES.map(c => `
      <div class="class-slide" data-class="${c.id}" style="--class-col:${c.col}">
        <img class="class-portrait-img" src="${c.portrait}" alt="${c.name}" draggable="false">
        <div class="class-slide-scrim"></div>
        <div class="class-slide-info">
          <div class="cs-left">
            <div class="cs-head">
              <span class="cs-name">${c.ico} ${c.name}</span>
              <span class="cs-role">${c.role}</span>
            </div>
            <div class="cs-tags">${c.tags.map(t => `<span class="cs-tag">${t}</span>`).join('')}</div>
            <div class="cs-desc">${c.desc}</div>
          </div>
          <div class="cs-primary-box">
            <div class="cs-pri-kicker">🔒 固定主武器（不可更換）</div>
            <div class="cs-pri-name">${c.primary.name}</div>
            <div class="cs-pri-desc">${c.primary.desc}</div>
          </div>
        </div>
      </div>
    `).join('');
    dots.innerHTML = PLAYER_CLASSES.map((c, i) =>
      `<button class="c-dot" data-idx="${i}" aria-label="${c.name}"></button>`
    ).join('');
    dots.querySelectorAll('.c-dot').forEach(btn => btn.onclick = () => selectClassByIndex(+btn.dataset.idx, true));
  }
  updateClassCarouselPosition();
};

const renderStep3Loadout = () => {
  const cls = getClassById(save.playerClass);
  // Top locked class & fixed primary banner
  const banner = document.getElementById('step3LockedBanner');
  if (banner) {
    banner.style.setProperty('--class-col', cls.col);
    banner.innerHTML = `
      <div class="lp-left">
        <div class="lp-avatar" style="background-image:url('${cls.portrait}');background-position:${cls.avatarPos};background-size:${cls.avatarSize};border-color:${cls.col}"></div>
        <div>
          <div class="lp-title">${cls.ico} ${cls.name} — ${cls.primary.name}</div>
          <div class="lp-sub">${cls.primary.desc}</div>
        </div>
      </div>
      <span class="lp-lock-badge">🔒 主武器鎖定出戰</span>
    `;
  }

  // Subweapon 6-choose-2 pool
  const subPool = document.getElementById('subWeaponPool');
  const selList = save.subLoadout || getClassDefaultSubs(cls.id);
  const compatCount = selList.filter(id => isSubCompatible(id, cls.id)).length;
  const cntEl = document.getElementById('subSelectedCount');
  if (cntEl) cntEl.textContent = `已選 ${selList.length}/2`;
  const synEl = document.getElementById('step3SynergyHint');
  if (synEl) synEl.textContent = `★ 職業相容強化：${compatCount}/2`;

  if (subPool) {
    subPool.innerHTML = SUBWEAPONS.map(s => {
      const slotIdx = selList.indexOf(s.id);
      const isSel = slotIdx >= 0;
      const isCompat = s.compatClass === cls.id;
      const effectiveCd = Math.max(1.5, s.cd - (s.id === 'rail_dart' && isCompat ? 1.0 : 0));
      return `<div class="sub-card ${isSel ? 'sel' : ''} ${isCompat ? 'compat' : ''}" data-sub-id="${s.id}" style="--sub-col:${s.col}">
        <div>
          <div class="sub-card-top">
            <span>${s.ico} ${s.name}</span>
            <span class="sub-cd">${effectiveCd.toFixed(1)}s</span>
          </div>
          ${isCompat ? `<span class="compat-badge">★ 相容強化</span>` : ''}
          <div class="sub-card-desc">${s.desc}</div>
          ${isCompat ? `<div class="sub-compat-txt">加成：${s.compatBonus}</div>` : ''}
        </div>
        <div class="sub-slot-pill">${isSel ? `✅ 副武 #${slotIdx + 1}` : '點擊裝配'}</div>
      </div>`;
    }).join('');

    subPool.querySelectorAll('.sub-card').forEach(card => card.onclick = () => {
      const id = card.dataset.subId;
      const cur = [...(save.subLoadout || [])];
      const existingIdx = cur.indexOf(id);
      if (existingIdx >= 0) {
        if (cur.length <= 1) { toast('至少保留 1 項副武器，或點擊其他項目替換'); return; }
        cur.splice(existingIdx, 1);
      } else {
        if (cur.length >= 2) cur.shift();
        cur.push(id);
      }
      save.subLoadout = cur;
      saveNow();
      AudioSys.sfx('swap');
      renderStep3Loadout();
    });
  }

  // Exclusive Ultimate 2-choose-1 pool
  const ultPool = document.getElementById('ultPool');
  const ultHint = document.getElementById('ultClassHint');
  if (ultHint) ultHint.textContent = `${cls.name} 專屬`;
  const activeUltId = (save.ultChoice && save.ultChoice[cls.id]) || cls.ultimates[0].id;
  if (ultPool) {
    ultPool.innerHTML = cls.ultimates.map(u => {
      const isSel = u.id === activeUltId;
      return `<div class="ult-card ${isSel ? 'sel' : ''}" data-ult-id="${u.id}" style="--ult-col:${u.col}">
        <div class="ult-top">
          <span>${u.ico} ${u.name}</span>
          <span class="ult-tag">${u.tag}</span>
        </div>
        <div class="ult-desc">${u.desc}</div>
        <div class="sub-slot-pill">${isSel ? '✅ 已裝備大絕' : '點擊選擇'}</div>
      </div>`;
    }).join('');
    ultPool.querySelectorAll('.ult-card').forEach(card => card.onclick = () => {
      const uid = card.dataset.ultId;
      if (!save.ultChoice) save.ultChoice = {};
      save.ultChoice[cls.id] = uid;
      saveNow();
      AudioSys.sfx('swap');
      renderStep3Loadout();
    });
  }

  // Difficulty & Mode buttons
  document.getElementById('btnDiffNorm').classList.toggle('active', difficulty === 0);
  document.getElementById('btnDiffNight').classList.toggle('active', difficulty === 1);
  document.getElementById('btnModeCampaign').classList.toggle('active', selectedMode === 'campaign');
  document.getElementById('btnModeEndless').classList.toggle('active', selectedMode === 'endless');

  // Compact 12-stage selector
  const stageRow = document.getElementById('stageSelectRow');
  if (stageRow) {
    const maxUnlocked = Math.max(1, Math.min(TOTAL_STAGES, save.maxUnlockedStage || 1));
    if (selStage >= maxUnlocked) selStage = maxUnlocked - 1;
    stageRow.classList.toggle('hidden', selectedMode === 'endless');
    stageRow.innerHTML = STAGES.map(s => {
      const unlocked = (s.id + 1) <= maxUnlocked;
      const cleared = Boolean(save.cleared && save.cleared[s.id]);
      return `<button class="stage-pill ${s.id === selStage ? 'sel' : ''} ${cleared ? 'cleared' : ''} ${unlocked ? '' : 'locked'}" data-stage-id="${s.id}" ${unlocked ? '' : 'disabled'}>
        ${unlocked ? '' : '🔒 '}${String(s.id + 1).padStart(2, '0')} ${s.name}${cleared ? ' ✓' : ''}
      </button>`;
    }).join('');
    stageRow.querySelectorAll('.stage-pill:not([disabled])').forEach(btn => btn.onclick = () => {
      selStage = +btn.dataset.stageId;
      renderStep3Loadout();
    });
  }
};

const renderStep4Summary = () => {
  const wrap = document.getElementById('deploySummaryWrap');
  if (!wrap) return;
  const cls = getClassById(save.playerClass);
  const subs = (save.subLoadout && save.subLoadout.length === 2) ? save.subLoadout : getClassDefaultSubs(cls.id);
  const s1 = getSubweaponById(subs[0]);
  const s2 = getSubweaponById(subs[1]);
  const c1 = isSubCompatible(s1.id, cls.id);
  const c2 = isSubCompatible(s2.id, cls.id);
  const ult = getActiveUltDef(cls, save.ultChoice && save.ultChoice[cls.id]);
  const st = selectedMode === 'endless' ? ENDLESS_ARENA : (STAGES[selStage] || STAGES[0]);
  const diffTxt = difficulty ? '煉獄難度 (1.6x 魂幣)' : '普通難度';

  wrap.innerHTML = `
    <div class="deploy-card" style="--class-col:${cls.col}">
      <div class="deploy-head">
        <div class="deploy-avatar" style="background-image:url('${cls.portrait}');background-position:${cls.avatarPos};background-size:${cls.avatarSize};border-color:${cls.col}"></div>
        <div>
          <div style="font-size:18px;font-weight:900;color:#fff">${cls.ico} ${cls.name} <span class="cs-role" style="background:${cls.col};margin-left:6px">${cls.role}</span></div>
          <div style="font-size:12px;color:#ffe082;font-weight:800;margin-top:3px">🔒 固定主武器：${cls.primary.name}</div>
          <div style="font-size:11px;color:#d6cac4;margin-top:2px">起始大關：<b>第 ${st.id + 1}/${TOTAL_STAGES} 大關 ${st.name}</b>${selectedMode === 'campaign' ? `（BOSS：${st.boss}）` : ''} ｜ ${diffTxt}${bossRushMode && selectedMode === 'campaign' ? ' ｜ ⚡ 魔王直通' : ''}</div>
        </div>
      </div>
      <div class="deploy-grid">
        <div class="deploy-box">
          <h4>副武器 #1（瞬發冷卻）</h4>
          <div class="db-main">${s1.ico} ${s1.name}</div>
          ${c1 ? `<span class="compat-badge" style="margin-top:4px">★ 相容強化</span><div class="db-sub" style="color:#ffe082">${s1.compatBonus}</div>` : `<div class="db-sub">${s1.desc}</div>`}
        </div>
        <div class="deploy-box">
          <h4>副武器 #2（瞬發冷卻）</h4>
          <div class="db-main">${s2.ico} ${s2.name}</div>
          ${c2 ? `<span class="compat-badge" style="margin-top:4px">★ 相容強化</span><div class="db-sub" style="color:#ffe082">${s2.compatBonus}</div>` : `<div class="db-sub">${s2.desc}</div>`}
        </div>
        <div class="deploy-box">
          <h4>專屬大絕招</h4>
          <div class="db-main">${ult.ico} ${ult.name}</div>
          <div class="db-sub">${ult.desc}</div>
        </div>
      </div>
    </div>
  `;
};

const setLobbyStep = (step) => {
  lobbyStep = Math.max(1, Math.min(4, step));
  for (let i = 1; i <= 4; i++) {
    const sec = document.getElementById(`lobbyStep${i}`);
    if (sec) sec.classList.toggle('hidden', i !== lobbyStep);
  }
  document.querySelectorAll('#lobbyStepper .step-pill').forEach(btn => {
    const s = +btn.dataset.step;
    btn.classList.toggle('active', s === lobbyStep);
    btn.classList.toggle('done', s < lobbyStep);
  });
  if (lobbyStep === 2) renderStep2Carousel();
  else if (lobbyStep === 3) renderStep3Loadout();
  else if (lobbyStep === 4) renderStep4Summary();
};

const renderHub = () => {
  document.getElementById('hubCoins').textContent = save.coins;
  document.getElementById('hubTier').textContent = `MK-${save.upg.tier + 1}`;

  const bCount = (save.bounties && save.bounties.unlocked) ? save.bounties.unlocked.length : 0;
  const bProgEl = document.getElementById('hubBountyProg');
  if (bProgEl) bProgEl.textContent = `${bCount}/${BOUNTY_ACHIEVEMENTS.length}`;
  const titleBadge = document.getElementById('hubTitleBadge');
  const titleTxt = document.getElementById('hubTitle');
  const activeTitle = save.bounties && save.bounties.activeTitle;
  if (titleBadge && titleTxt) {
    titleBadge.classList.toggle('hidden', !activeTitle);
    titleTxt.textContent = activeTitle || '無';
  }

  // Step 1 Continue Run button state
  const contBtn = document.getElementById('btnContinueRun');
  const contHint = document.getElementById('continueRunHint');
  const savedRun = loadRunState();
  if (contBtn && contHint) {
    contBtn.disabled = !savedRun;
    if (savedRun) {
      const rCls = getClassById(savedRun.playerClass);
      const rIdx = Math.max(0, Math.min(TOTAL_ROOMS - 1, savedRun.roomIdx || 0));
      const rMeta = getSubstageMeta(Math.floor(rIdx / SUBSTAGES_PER_STAGE), (rIdx % SUBSTAGES_PER_STAGE) + 1);
      contHint.textContent = savedRun.mode === 'endless'
        ? `${rCls.name}｜無盡煉獄 波次 ${savedRun.endlessWave || 0}`
        : `${rCls.name}｜第 ${rMeta.stageIdx + 1}/${TOTAL_STAGES} 大關 - 第 ${rMeta.subIdx}/3 小關`;
    } else {
      contHint.textContent = '尚無進行中單局存檔';
    }
  }

  const recEl = document.getElementById('endlessRecTxt');
  if (recEl) recEl.textContent = `無盡最佳：${fmtTime(save.endlessBestTime)} ｜ 最高擊殺：${save.endlessBestKills}`;

  applySettingsUI();
  renderAffixes();
  setLobbyStep(lobbyStep);
};

const renderArmory = () => {
  document.getElementById('armCoins').textContent = save.coins;
  const grid = document.getElementById('armoryGrid');
  if (grid) {
    grid.innerHTML = ARMORY_DEFS.map(a => {
      const lv = save.upg[a.k] || 0, cost = Math.round(a.base * Math.pow(1.45, lv)), maxed = lv >= a.max;
      return `<div class="arm-item"><div><h4>${a.name} <span>Lv.${lv}/${a.max}</span></h4><p>${a.desc}</p></div>
        <button class="btn ${maxed ? 'sec' : 'gold'}" data-k="${a.k}" ${maxed ? 'disabled' : ''}>${maxed ? '已滿級' : `強化 🪙${cost}`}</button></div>`;
    }).join('');
    grid.querySelectorAll('button[data-k]').forEach(btn => btn.onclick = () => {
      const a = ARMORY_DEFS.find(x => x.k === btn.dataset.k), lv = save.upg[a.k] || 0, cost = Math.round(a.base * Math.pow(1.45, lv));
      if (lv >= a.max || save.coins < cost) { toast('魂幣不足！'); return; }
      save.coins -= cost; save.upg[a.k] = lv + 1; saveNow(); AudioSys.sfx('coin');
      syncCollectionBounties();
      renderArmory(); renderHub();
    });
  }
  applySettingsUI();
  renderAffixes();
};

// Lobby Step Navigation & Controls
document.querySelectorAll('#lobbyStepper .step-pill').forEach(btn => {
  btn.onclick = () => { AudioSys.init(); setLobbyStep(+btn.dataset.step); };
});
document.getElementById('btnNewRun').onclick = () => { AudioSys.init(); setLobbyStep(2); };
document.getElementById('btnContinueRun').onclick = () => {
  const savedRun = loadRunState();
  if (!savedRun) { toast('尚無可繼續的單局存檔'); return; }
  startGame(savedRun.mode, savedRun.stageIdx || 0, savedRun);
};
document.getElementById('btnOpenCoreUpgrade').onclick = () => {
  AudioSys.init();
  renderArmory();
  document.getElementById('armoryOverlay').classList.remove('hidden');
};
document.getElementById('btnClassPrev').onclick = () => {
  const idx = Math.max(0, PLAYER_CLASSES.findIndex(c => c.id === save.playerClass));
  selectClassByIndex(idx - 1, true);
};
document.getElementById('btnClassNext').onclick = () => {
  const idx = Math.max(0, PLAYER_CLASSES.findIndex(c => c.id === save.playerClass));
  selectClassByIndex(idx + 1, true);
};
document.getElementById('btnStep2Back').onclick = () => setLobbyStep(1);
document.getElementById('btnStep2Next').onclick = () => setLobbyStep(3);
document.getElementById('btnStep3Back').onclick = () => setLobbyStep(2);
document.getElementById('btnStep3Next').onclick = () => {
  if (!save.subLoadout || save.subLoadout.length < 2) {
    toast('請先選滿 2 項副武器！');
    return;
  }
  setLobbyStep(4);
};
document.getElementById('btnStep4Back').onclick = () => setLobbyStep(3);
document.getElementById('btnConfirmDeploy').onclick = () => {
  AudioSys.init();
  startGame(selectedMode, selStage);
};

// Step 2 Touch Swipe Gesture on Class Carousel (pan-y safe, horizontal swipe switches class)
const carouselVP = document.getElementById('classCarouselViewport');
if (carouselVP) {
  let swipeStartX = 0, swipeStartY = 0, swiping = false;
  carouselVP.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    if (!t) return;
    swipeStartX = t.clientX; swipeStartY = t.clientY; swiping = true;
  }, { passive: true });
  carouselVP.addEventListener('touchend', (e) => {
    if (!swiping) return;
    swiping = false;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - swipeStartX;
    const dy = t.clientY - swipeStartY;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      const idx = Math.max(0, PLAYER_CLASSES.findIndex(c => c.id === save.playerClass));
      selectClassByIndex(dx < 0 ? idx + 1 : idx - 1, true);
    }
  }, { passive: true });
}

document.getElementById('chkBossRush').onchange = (e) => {
  bossRushMode = e.target.checked;
  document.getElementById('rushTxt').textContent = bossRushMode ? '魔王直通:開' : '魔王直通:關';
};
document.getElementById('btnDiffNorm').onclick = () => { difficulty = 0; save.difficulty = 0; saveNow(); renderStep3Loadout(); };
document.getElementById('btnDiffNight').onclick = () => { difficulty = 1; save.difficulty = 1; saveNow(); renderStep3Loadout(); };
document.getElementById('btnModeCampaign').onclick = () => { selectedMode = 'campaign'; renderStep3Loadout(); };
document.getElementById('btnModeEndless').onclick = () => { selectedMode = 'endless'; renderStep3Loadout(); };

document.getElementById('btnCloseArmory').onclick = () => document.getElementById('armoryOverlay').classList.add('hidden');
document.getElementById('btnOpenBounty').onclick = () => { renderBountyGallery(); document.getElementById('bountyOverlay').classList.remove('hidden'); };
document.getElementById('btnCloseBounty').onclick = () => document.getElementById('bountyOverlay').classList.add('hidden');
document.getElementById('btnGiveCoins').onclick = () => { save.coins += 5000; saveNow(); AudioSys.sfx('coin'); renderArmory(); renderHub(); toast('已領取 +5000 試玩魂幣！'); };
document.getElementById('btnResRetry').onclick = () => startGame(gameMode, selStage);
document.getElementById('btnResHub').onclick = () => {
  state = 'hub';
  document.getElementById('resultOverlay').classList.add('hidden');
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('hubOverlay').classList.remove('hidden');
  lobbyStep = 1;
  renderHub();
};

document.getElementById('btnDismissPortraitHint').onclick = () => {
  portraitHintDismissed = true;
  updatePortraitHintVisibility();
};

// Mobile Feel & Graphics Quality Settings bindings (Core Upgrade Modal & Pause Modal synced)
document.getElementById('hubJoySens').oninput = (e) => setJoySensitivity(e.target.value);
document.getElementById('pauseJoySens').oninput = (e) => setJoySensitivity(e.target.value);
document.getElementById('btnHubLighting').onclick = toggleDynamicLighting;
document.getElementById('btnPauseLighting').onclick = toggleDynamicLighting;

// Pause Modal Actions
document.getElementById('btnPauseResume').onclick = closePauseModal;
document.getElementById('btnPauseRestart').onclick = () => {
  document.getElementById('pauseOverlay').classList.add('hidden');
  startGame(gameMode, selStage);
};
document.getElementById('btnPauseHub').onclick = () => {
  saveRunState();
  state = 'hub';
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  document.getElementById('hubOverlay').classList.remove('hidden');
  AudioSys.setTempoBoost(1.0);
  AudioSys.setTrack(0);
  lobbyStep = 1;
  renderHub();
};

const toggleMute = () => {
  const isMuted = AudioSys.toggleMute();
  document.getElementById('btnMute').textContent = isMuted ? '🔇' : '🔊';
  document.getElementById('btnHubMute').textContent = isMuted ? '🔇' : '🔊';
};
document.getElementById('btnMute').onclick = toggleMute;
document.getElementById('btnHubMute').onclick = toggleMute;
document.getElementById('btnAuto').onclick = (e) => {
  autoFire = !autoFire;
  e.target.textContent = autoFire ? '⚡自動' : '✋手動';
  e.target.classList.toggle('on', autoFire);
};
document.getElementById('btnPause').onclick = () => {
  if (state === 'play') openPauseModal();
  else if (state === 'pause') closePauseModal();
};
const btnPauseFs = document.getElementById('btnPauseFullscreen');
if (btnPauseFs) {
  btnPauseFs.onclick = () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen();
      }
    } catch (_) {}
  };
}

// ==================== STRICT MULTI-TOUCH ISOLATION (Touch.identifier) ====================
// 1. Left Half-Screen Dynamic Virtual Joystick (#joyZone)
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
        const sens = (save.settings && Number.isFinite(save.settings.joySensitivity)) ? save.settings.joySensitivity : 1.0;
        const scaled = Math.min(1, ((norm - 0.08) / 0.92) * sens);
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

// 2. Right Half-Screen Blank Area Top-Down Twin-Stick 360° Aim & Fire (#lookZone)
const lookZone = document.getElementById('lookZone');
lookZone.addEventListener('touchstart', (e) => {
  if (e.target !== lookZone) return;
  e.preventDefault(); AudioSys.init();
  if (lookTouch.id !== null) return;
  const t = e.changedTouches[0];
  if (!t) return;
  lookTouch.active = true;
  lookTouch.id = t.identifier;
  lookTouch.startX = t.clientX;
  lookTouch.startY = t.clientY;
  lookTouch.lastX = t.clientX;
  lookTouch.lastY = t.clientY;
  lookTouch.manualTimer = 1.6;
  firing = true;
}, { passive: false });

lookZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (lookTouch.id === null || !player) return;
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouch.id) {
      const dx = t.clientX - (lookTouch.startX ?? lookTouch.lastX);
      const dy = t.clientY - (lookTouch.startY ?? lookTouch.lastY);
      lookTouch.lastX = t.clientX;
      lookTouch.lastY = t.clientY;
      if (Math.hypot(dx, dy) > 6) {
        player.ang = Math.atan2(dy, dx);
      }
      lookTouch.manualTimer = 1.6;
      firing = true;
      break;
    }
  }
}, { passive: false });

const releaseLook = (e) => {
  if (lookTouch.id === null) return;
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouch.id) {
      lookTouch.active = false;
      lookTouch.id = null;
      firing = false;
      break;
    }
  }
};
lookZone.addEventListener('touchend', releaseLook, { passive: false });
lookZone.addEventListener('touchcancel', releaseLook, { passive: false });

// 3. Bottom-Right Ergonomic 4-Button Fan Cluster + Manual Fire (strictly isolated with stopPropagation)
const bindBtn = (id, downFn, upFn) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); AudioSys.init(); downFn(); }, { passive: false });
  el.addEventListener('mousedown', (e) => { e.stopPropagation(); AudioSys.init(); downFn(); });
  if (upFn) {
    el.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); upFn(); }, { passive: false });
    el.addEventListener('touchcancel', (e) => { e.preventDefault(); e.stopPropagation(); upFn(); }, { passive: false });
    el.addEventListener('mouseup', upFn);
    el.addEventListener('mouseleave', upFn);
  }
};
bindBtn('btnFire', () => firing = true, () => firing = false);
bindBtn('btnDash', doDash);
bindBtn('btnSub1', doSub1);
bindBtn('btnSub2', doSub2);
bindBtn('btnUlt',  doUlt);

// Desktop Controls
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play') { e.preventDefault(); openPauseModal(); return; }
    if (state === 'pause') { e.preventDefault(); closePauseModal(); return; }
  }
  if (state !== 'play') return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); doDash(); }
  if (e.code === 'KeyQ') doSub1();
  if (e.code === 'KeyE') doSub2();
  if (e.code === 'KeyR') doUlt();
});
window.addEventListener('keyup', (e) => keys[e.code] = false);
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
canvas.addEventListener('mousedown', (e) => { AudioSys.init(); if (e.button === 2) doSub1(); else mouse.down = true; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mouseup', () => mouse.down = false);

/* ==================== 10. CRASH-PROOF MAIN LOOP & TEST BRIDGE ==================== */
let lastT = performance.now();
const loop = (now) => {
  requestAnimationFrame(loop);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  try { update(rawDt); } catch (err) { console.error('Update error:', err); }
  try { render(); } catch (err) { console.error('Render error:', err); }
};

window.__HB_TEST__ = {
  getState: () => ({
    state, gameMode, lobbyStep, act, kills, endlessBossKills,
    playerClass: save.playerClass,
    bossKillLocked, stageSettled, hasBossKillSeq: Boolean(bossKillSeq),
    ultCutinTimer, avatarHitTimer, hitStop,
    tacticianDroneCount: tacticianDrones.length,
    turretCount: turrets.length,
    sanctuaryCount: sanctuaryFields.length,
    sanctuaryPos: sanctuaryFields[0] ? { x: sanctuaryFields[0].x, y: sanctuaryFields[0].y, r: sanctuaryFields[0].r } : null,
    hasOrbitalBeam: Boolean(player && player.orbitalBeam && player.orbitalBeam.life > 0),
    grenadeCount: grenades.length,
    hasHologram: Boolean(hologram),
    bountyBonus: getBountyBonus(),
    settings: { ...save.settings },
    runRunes: { ...runRunes },
    player: player ? {
      x: player.x, y: player.y, r: player.r, ang: player.ang,
      hp: player.hp, maxHp: player.maxHp,
      classId: player.classId, subLoadout: [...player.subLoadout], ultId: player.ultId,
      shield: player.shield, maxShield: player.maxShield, shieldRipple: player.shieldRipple || 0,
      charge: player.charge || 0, recoil: player.recoil || 0, comboStep: player.comboStep || 0,
      dashCd: player.dashCd, sub1Cd: player.sub1Cd, sub2Cd: player.sub2Cd, ultCd: player.ultCd,
      ovTime: player.ovTime, whirlwindTimer: player.whirlwindTimer,
      bloodrageTimer: player.bloodrageTimer, swarmTimer: player.swarmTimer,
      invuln: player.invuln
    } : null,
    counts: { bullets: bullets.length, eBullets: eBullets.length, zones: zones.length, enemies: enemies.length, slashWaves: slashWaves.length, grenades: grenades.length }
  }),
  getVfxStats: () => Vfx.getStats(),
  getSave: () => JSON.parse(JSON.stringify(save)),
  normalizeSave: (raw) => normalizeSave(raw),
  getAudioState: () => AudioSys.getState(),
  setRawSaveAndHalt: (rawObj) => {
    state = 'hub';
    bossKillSeq = null;
    bossKillLocked = false;
    stageSettled = true;
    localStorage.setItem(SAVE_KEY, JSON.stringify(rawObj));
  },
  setUltReady: () => {
    if (!player) return false;
    player.ultCd = 0;
    updateHUD();
    return true;
  },
  hitPlayerTest: (dmg = 40, srcX = null, srcY = null) => {
    if (!player) return null;
    player.invuln = 0;
    hitPlayer(dmg, srcX, srcY);
    updateHUD();
    return {
      hp: player.hp,
      maxHp: player.maxHp,
      shield: player.shield,
      shieldRipple: player.shieldRipple || 0,
      avatarHitTimer,
      hitIndicators: Vfx.getStats().hitIndicators
    };
  },
  tickSim: (steps = 5, dt = 0.05) => {
    for (let i = 0; i < steps; i++) update(dt);
    return { ultCutinTimer, avatarHitTimer, hitStop, vfx: Vfx.getStats() };
  },
  spawnDummyAndTestSub: (subId) => {
    if (!player) return null;
    const prevAuto = autoFire;
    autoFire = false;
    enemies = []; bullets = []; zones = []; turrets = []; grenades = []; slashWaves = [];
    player.x = WORLD_W / 2; player.y = WORLD_H - 220; player.ang = 0; hitStop = 0; hitStopCd = 0; if (state === 'rune') state = 'play';
    spawnEnemy('shield', player.x + 150, player.y);
    const e0 = enemies[0];
    e0.hp = 1200; e0.maxHp = 1200; e0.stunMob = 10;
    const hpBefore = e0.hp;
    const xBefore = e0.x;
    const shBefore = player.shield;
    if (player.maxShield > 0) player.shield = Math.max(0, player.maxShield * 0.5);
    const shStart = player.shield;
    executeSubweapon(subId, 'sub1');
    const grenadeSpawned = grenades.length;
    for (let i = 0; i < 16; i++) update(0.05);
    autoFire = prevAuto;
    return {
      subId,
      grenadeSpawned,
      dmgDealt: hpBefore - e0.hp,
      knockbackDist: e0.x - xBefore,
      plasmaVuln: e0.plasmaVuln || 0,
      burnTimer: e0.burnTimer || 0,
      frozenTimer: e0.frozenTimer || 0,
      turretCount: turrets.length,
      turretLife: turrets[0] ? turrets[0].maxLife : 0,
      zoneCount: zones.length,
      zoneR: zones[0] ? zones[0].r : 0,
      shieldGained: player.shield - shStart,
      slowed: (e0.slow || 0) > 0,
      vfxTexts: Vfx.getStats().texts,
      shBefore
    };
  },
  testClassPrimaryPhysics: () => {
    if (!player) return null;
    const prevAuto = autoFire;
    autoFire = false;
    enemies = []; bullets = []; zones = []; slashWaves = []; grenades = [];
    if (state === 'rune') state = 'play';
    player.x = WORLD_W / 2; player.y = WORLD_H - 260; player.ang = 0;
    player.fireCd = 0; player.bladeSwing = 0; player.ovTime = 0; player.bloodrageTimer = 0;
    hitStop = 0; hitStopCd = 0;

    if (player.classId === 'ghost') {
      // 1. Regular shot pierces up to 2 enemies in line
      spawnEnemy('swarmer', player.x + 110, player.y);
      spawnEnemy('swarmer', player.x + 170, player.y);
      spawnEnemy('swarmer', player.x + 230, player.y);
      for (const e of enemies) { e.hp = 900; e.maxHp = 900; e.stunMob = 5; }
      player.charge = 0;
      firePrimary(false);
      const recoilAfterShot = player.recoil;
      for (let i = 0; i < 10; i++) update(0.03);
      const piercedHits = enemies.filter(e => e.hp < e.maxHp).length;

      // 2. Charged heavy railgun triggers plasma diffusion wave + 35ms hitstop
      bullets = []; hitStop = 0; hitStopCd = 0;
      player.charge = 1.0;
      player.fireCd = 0;
      firePrimary(true);
      let sawHitstop = 0;
      for (let i = 0; i < 12; i++) {
        update(0.02);
        if (hitStop > sawHitstop) sawHitstop = hitStop;
      }
      autoFire = prevAuto;
      return { classId: 'ghost', recoilAfterShot, piercedHits, sawHitstop, vfxTexts: Vfx.getStats().texts };
    }

    if (player.classId === 'berserker') {
      // 1. 3-step combo (left -> right -> heavy knockback) + mid-range flame wave
      spawnEnemy('shield', player.x + 115, player.y);
      const e0 = enemies[0];
      e0.hp = 2000; e0.maxHp = 2000; e0.stunMob = 10;
      const startX = e0.x;
      player.comboStep = 0;
      firePrimary(false); const step1 = player.lastComboStep; const wavesAfter1 = slashWaves.length;
      firePrimary(false); const step2 = player.lastComboStep;
      firePrimary(false); const step3 = player.lastComboStep;
      const knockbackOnHeavy = e0.x - startX;

      // 2. Kill heal: +8 HP normal, +16 HP burning + lava corner glow
      enemies = [];
      player.hp = Math.max(10, player.maxHp - 40);
      const hpBeforeNorm = player.hp;
      spawnEnemy('swarmer', player.x + 80, player.y);
      enemies[0].hp = 1; enemies[0].burnTimer = 0; enemies[0].aura = null;
      killEnemy(enemies[0], 'pri');
      const normalKillHeal = player.hp - hpBeforeNorm;

      const hpBeforeBurn = player.hp;
      spawnEnemy('swarmer', player.x + 80, player.y);
      enemies[0].hp = 1; enemies[0].burnTimer = 2.5;
      killEnemy(enemies[0], 'pri');
      const burnKillHeal = player.hp - hpBeforeBurn;
      const cornerGlowActive = Vfx.getStats().cornerGlowActive;

      autoFire = prevAuto;
      return {
        classId: 'berserker', steps: [step1, step2, step3],
        wavesAfter1, knockbackOnHeavy, normalKillHeal, burnKillHeal, cornerGlowActive,
        vfxTexts: Vfx.getStats().texts
      };
    }

    // Tactician: shoulder drones @ 0.45s, thunder hammer 1.2s stun + chain shock, 30% frontal shield reduction, Shield Bash dash
    spawnEnemy('shield', player.x + 100, player.y);
    spawnEnemy('swarmer', player.x + 170, player.y + 20);
    for (const e of enemies) { e.hp = 1500; e.maxHp = 1500; e.stunMob = 0; }
    firePrimary(false);
    const hammerStun = enemies[0].stunMob || 0;
    const chainHitSecond = enemies[1].hp < enemies[1].maxHp;

    // Frontal 30% shield reduction test (front vs rear when not swinging)
    player.bladeSwing = 0;
    player.shield = 0; // Measure raw HP loss to compare front vs rear cleanly
    player.hp = player.maxHp;
    player.invuln = 0;
    hitPlayer(100, player.x + 200, player.y); // Front (ang = 0)
    const frontDmgTaken = player.maxHp - player.hp;
    const rippleOnFront = player.shieldRipple || 0;

    player.hp = player.maxHp;
    player.invuln = 0;
    hitPlayer(100, player.x - 200, player.y); // Rear (behind player)
    const rearDmgTaken = player.maxHp - player.hp;

    // Drone auto-fire check
    bullets = [];
    for (const d of tacticianDrones) d.fireCd = 0.01;
    update(0.05);
    const droneBulletsFired = bullets.filter(b => b.src === 'drone').length;

    // Shield Bash Dash stun & knockback
    enemies[0].x = player.x + 42; enemies[0].y = player.y; enemies[0].stunMob = 0;
    const preBashX = enemies[0].x;
    player.dashCd = 0;
    doDash();
    for (let i = 0; i < 4; i++) update(0.04);
    const bashStun = enemies[0].stunMob || 0;
    const bashKnockback = enemies[0].x - preBashX;

    autoFire = prevAuto;
    return {
      classId: 'tactician',
      droneCount: tacticianDrones.length,
      droneBulletsFired,
      hammerStun,
      chainHitSecond,
      frontDmgTaken,
      rearDmgTaken,
      rippleOnFront,
      bashStun,
      bashKnockback,
      vfxTexts: Vfx.getStats().texts
    };
  },
  testAllUltimates: () => {
    if (!player) return null;
    const prevAuto = autoFire;
    autoFire = false;
    enemies = []; bullets = []; zones = []; sanctuaryFields = [];
    player.x = WORLD_W / 2; player.y = WORLD_H - 260; player.ang = 0;
    const res = {};
    const cls = getPlayerClass();
    for (const u of cls.ultimates) {
      player.ultId = u.id;
      player.ultCd = 0;
      player.orbitalBeam = null;
      player.ovTime = 0;
      player.whirlwindTimer = 0;
      player.bloodrageTimer = 0;
      player.swarmTimer = 0;
      sanctuaryFields = [];
      enemies = [];
      spawnEnemy('shield', player.x + 120, player.y);
      enemies[0].hp = 3000; enemies[0].maxHp = 3000; enemies[0].stunMob = 10;
      const e0 = enemies[0];
      const hpBefore = e0.hp;
      player.hp = Math.max(20, player.maxHp - 40);
      if (player.maxShield > 0) player.shield = Math.max(0, player.maxShield - 20);
      const pHpBefore = player.hp;
      const pShBefore = player.shield;
      doUlt();
      if (u.id === 'sanctuary_field') {
        player.x += 60; // Move player to verify field follows!
      }
      for (let i = 0; i < 12; i++) update(0.05);
      res[u.id] = {
        dmgDealt: hpBefore - e0.hp,
        orbitalActive: Boolean(player.orbitalBeam && player.orbitalBeam.life > 0),
        ovTime: player.ovTime,
        whirlwindTimer: player.whirlwindTimer,
        bloodrageTimer: player.bloodrageTimer,
        swarmTimer: player.swarmTimer,
        droneCount: tacticianDrones.length,
        playerHpGained: player.hp - pHpBefore,
        playerShieldGained: player.shield - pShBefore,
        sanctuaryFollows: sanctuaryFields[0] ? Math.hypot(sanctuaryFields[0].x - player.x, sanctuaryFields[0].y - player.y) < 1 : false,
        sanctuarySlowed: (e0.sanctuarySlow || 0) > 0
      };
    }
    autoFire = prevAuto;
    return res;
  },
  recordBountyProgress: (id, val, mode, persist) => recordBountyProgress(id, val, mode, persist),
  grantRunRune: (id) => { runRunes[id] = true; },
  stressVfx: () => {
    Vfx.reset();
    for (let i = 0; i < 200; i++) {
      Vfx.addBurst(500, 500, '#ff4d1a', 12, 220);
      Vfx.addDecal(500, 500, 'rgba(135,14,22,0.4)', 14, 'blood');
      Vfx.addShell(500, 500, 0, '#facc15', 2);
      Vfx.addDebris(500, 500, '#ff4d1a', 6, 1.0);
      Vfx.addExplosionGlow(500, 500, '#ff9100', 120, 0.3);
      Vfx.addShockwave(500, 500, 120, '#ffd000');
      Vfx.addBeam(400, 400, 600, 600, '#00e5ff', 10, 0.3);
      Vfx.addPortal(500, 500, 1.0);
      Vfx.addDamageText(500, 500, 999, ['crit', 'burn', 'shock', 'freeze', 'heal'][i % 5]);
      Vfx.addHitIndicator(i * 0.5, 1.0);
    }
    return Vfx.getStats();
  },
  triggerBossKillUnderDot: () => {
    if (state !== 'play') return { ok: false, reason: 'not_in_play', state };
    const boss = enemies.find(e => e.type === 'boss');
    if (!boss) return { ok: false, reason: 'no_boss', state };
    boss.phase = 1;
    boss.phaseInvulnTimer = 0;
    boss.shield = 0;
    boss.hp = 10;
    const coinsBefore = save.coins;
    const hpBefore = player.hp;
    damageEnemy(boss, 500, 0, 'pri', 1.0, boss.x, boss.y, 'fire');
    const lockedImmediately = bossKillLocked && Boolean(bossKillSeq);
    for (let i = 0; i < 40; i++) {
      damageEnemy(boss, 999, 3, 'pri', 1.0, boss.x, boss.y, 'toxic');
      hitPlayer(50);
      update(0.05);
    }
    damageEnemy(boss, 999, 0, 'pri', 1.0, boss.x, boss.y, 'fire');
    const coinsAfter = save.coins;
    if (state === 'result') finishStage(true);
    const coinsAfterDup = save.coins;
    return {
      ok: true,
      lockedImmediately,
      state,
      bossKillLocked,
      hasBossKillSeq: Boolean(bossKillSeq),
      playerHpUnchangedDuringSlowMo: player.hp === hpBefore,
      coinsDelta: coinsAfter - coinsBefore,
      noDuplicateCoins: coinsAfterDup === coinsAfter,
      endlessBossKills
    };
  },
  getRoomState: () => ({
    roomIdx,
    room: getCurrentRoom(),
    roomWave,
    roomTotalWaves,
    roomCleared,
    hasPortal: Boolean(roomPortal),
    runRunes: { ...runRunes },
    state
  }),
  clearCurrentRoom: () => {
    if (state !== 'play') return { ok: false, state };
    hitStop = 0;
    bossWarnTimer = 0;
    enemies = [];
    waveTelegraphs = [];
    roomWave = roomTotalWaves;
    update(0.05);
    return {
      ok: true,
      state,
      roomCleared,
      boonCards: document.querySelectorAll('#runeGrid .rune-card').length
    };
  },
  enterRoomPortal: () => {
    if (!roomPortal || !player) return { ok: false, hasPortal: Boolean(roomPortal) };
    player.x = roomPortal.x;
    player.y = roomPortal.y;
    update(0.05);
    return {
      ok: true,
      roomIdx,
      room: getCurrentRoom(),
      actTxt: document.getElementById('actTxt')?.textContent || ''
    };
  }
};

const boot = () => {
  initSprites();
  renderHub();
  AudioSys.setTrack(0);
  requestAnimationFrame(loop);
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
