/* ==================== HELLBREAKER 2.5D v6.2 MAIN GAME ENGINE ==================== */
import {
  WORLD_W,
  WORLD_H,
  SAVE_KEY,
  ELEM_META,
  WEAPONS,
  CHAPTERS,
  STAGES,
  ENDLESS_ARENA,
  RUNES,
  ARMORY_DEFS,
  STYLE_TIERS,
  ENEMY_CONFIGS,
  WEAPON_MAX_LV,
  WEAPON_AWAKENINGS,
  DEFAULT_SUB1_ID,
  DEFAULT_SUB2_ID,
  SUB1_DEFS,
  SUB2_DEFS,
  DRONE_DEFS,
  INFERNO_AFFIXES,
  BOUNTY_BONUS_PER_UNLOCK,
  BOUNTY_ACHIEVEMENTS,
  DEFAULT_CLASS_ID,
  PLAYER_CLASSES,
  isMasteryWeapon,
  MASTERY_DMG_BONUS,
  DEFAULT_SETTINGS,
  createDefaultSave
} from './config.js';
import { AudioSys } from './audio.js';
import { Vfx, buildFloorCache, safeArc, drawPlayerMech, drawHologramDecoy, drawSlashWave } from './vfx.js';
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

/* ==================== 1. SAVE STATE (BACKWARD-COMPATIBLE MIGRATION) ==================== */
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

  // Sanitize unlocked weapon IDs (reject invalid/out-of-range IDs instead of clamping)
  const unlockedSet = new Set([0]);
  if (Array.isArray(p.unlocked)) {
    for (const rawId of p.unlocked) {
      if (rawId === null || rawId === undefined || rawId === '' || typeof rawId === 'boolean') continue;
      const num = typeof rawId === 'number' ? rawId : Number(rawId);
      if (Number.isInteger(num) && num >= 0 && num < WEAPONS.length) unlockedSet.add(num);
    }
  }
  merged.unlocked = Array.from(unlockedSet).sort((a, b) => a - b);

  // Sanitize armory upgrades (guard against NaN, negative, or out-of-range values)
  const rawUpg = (p.upg && typeof p.upg === 'object' && !Array.isArray(p.upg)) ? p.upg : {};
  const upg = {};
  for (const u of ARMORY_DEFS) {
    upg[u.k] = toFiniteInt(rawUpg[u.k], 0, 0, u.max);
  }
  merged.upg = upg;

  merged.allUnlock = Boolean(p.allUnlock);
  merged.endlessBestTime = toFiniteInt(p.endlessBestTime, 0, 0, 9999999);
  merged.endlessBestKills = toFiniteInt(p.endlessBestKills, 0, 0, 9999999);

  // Drones migration
  const rawDrones = (p.drones && typeof p.drones === 'object' && !Array.isArray(p.drones)) ? p.drones : {};
  const rawLevels = (rawDrones.levels && typeof rawDrones.levels === 'object' && !Array.isArray(rawDrones.levels)) ? rawDrones.levels : {};
  const validDroneIds = DRONE_DEFS.map(d => d.id);
  const levels = {};
  for (const d of DRONE_DEFS) {
    levels[d.id] = toFiniteInt(rawLevels[d.id], 0, 0, d.maxLv);
  }
  let equipped = validDroneIds.includes(rawDrones.equipped) ? rawDrones.equipped : null;
  if (equipped && levels[equipped] <= 0) equipped = null;
  merged.drones = { equipped, levels };

  // Customizable Subweapon Loadouts migration (v6.2, backward-compatible with legacy saves)
  const rawSub = (p.subWeapons && typeof p.subWeapons === 'object' && !Array.isArray(p.subWeapons)) ? p.subWeapons : {};
  const validSub1 = new Set(SUB1_DEFS.map(s => s.id));
  const validSub2 = new Set(SUB2_DEFS.map(s => s.id));
  merged.subWeapons = {
    sub1: (typeof rawSub.sub1 === 'string' && validSub1.has(rawSub.sub1)) ? rawSub.sub1 : DEFAULT_SUB1_ID,
    sub2: (typeof rawSub.sub2 === 'string' && validSub2.has(rawSub.sub2)) ? rawSub.sub2 : DEFAULT_SUB2_ID
  };

  // Weapon upgrades & A/B awakening branches migration
  const rawWUpg = (p.weaponUpg && typeof p.weaponUpg === 'object' && !Array.isArray(p.weaponUpg)) ? p.weaponUpg : {};
  const rawWBr = (p.weaponBranch && typeof p.weaponBranch === 'object' && !Array.isArray(p.weaponBranch)) ? p.weaponBranch : {};
  const weaponUpg = {};
  const weaponBranch = {};
  for (const w of WEAPONS) {
    weaponUpg[w.id] = toFiniteInt(rawWUpg[w.id], 0, 0, WEAPON_MAX_LV);
    const br = rawWBr[w.id];
    weaponBranch[w.id] = (typeof br === 'string' && br.toUpperCase() === 'B') ? 'B' : 'A';
  }
  merged.weaponUpg = weaponUpg;
  merged.weaponBranch = weaponBranch;

  // Inferno affixes migration
  const validAffixIds = new Set(INFERNO_AFFIXES.map(a => a.id));
  merged.affixes = Array.isArray(p.affixes)
    ? Array.from(new Set(p.affixes.filter(id => typeof id === 'string' && validAffixIds.has(id))))
    : [];

  // Inferno Bounty Gallery migration (v5.6)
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

  // Mobile Feel & Graphics Quality Settings migration (v5.6)
  const rawSettings = (p.settings && typeof p.settings === 'object' && !Array.isArray(p.settings)) ? p.settings : {};
  const joySens = Math.round(toFiniteFloat(rawSettings.joySensitivity, DEFAULT_SETTINGS.joySensitivity, 0.6, 1.6) * 10) / 10;
  const dynamicLighting = (typeof rawSettings.dynamicLighting === 'boolean') ? rawSettings.dynamicLighting : DEFAULT_SETTINGS.dynamicLighting;
  merged.settings = { joySensitivity: joySens, dynamicLighting };

  // Playable Mech Class migration (v6.0, backward-compatible with legacy saves)
  const validClassIds = new Set(PLAYER_CLASSES.map(c => c.id));
  merged.playerClass = (typeof p.playerClass === 'string' && validClassIds.has(p.playerClass))
    ? p.playerClass
    : DEFAULT_CLASS_ID;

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
let bossKillLocked = false, stageSettled = false;
let styleTier = 0, styleMeter = 0, barrelTimer = 5, supplyCrateTimer = 9, altarTimer = 16, spawnTimer = 0;
let cam = { x: 0, y: 0 };
let player, enemies = [], bullets = [], eBullets = [], pickups = [];
let zones = [], pillars = [], barrels = [], supplyCrates = [], mines = [], altar = null;
let droneState = null;
let hologram = null;
let droneState2 = null;
let huntTimer = 0, orbitalStrikes = [], orbitalCd = 0;
let slashWaves = [];
let runRunes = {};

// Hard caps for 60 FPS mobile stability in Double Horde & Endless Mode
const MAX_BULLETS = 150;
const MAX_EBULLETS = 180;
const MAX_ZONES = 24;
const MAX_PICKUPS = 90;
const MAX_AFTERIMAGES = 16;
const MAX_SLASH_WAVES = 20;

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
const hasAffix = (id) => Array.isArray(save.affixes) && save.affixes.includes(id);
const getAffixCoinBonus = () => INFERNO_AFFIXES.reduce((acc, a) => acc + (hasAffix(a.id) ? a.coinBonus : 0), 0);
const getWeaponLv = (wId) => Math.max(0, Math.min(WEAPON_MAX_LV, (save.weaponUpg && save.weaponUpg[wId]) || 0));
const getWeaponBranch = (wId) => (getWeaponLv(wId) >= WEAPON_MAX_LV ? ((save.weaponBranch && save.weaponBranch[wId]) || 'A') : null);
const getWeaponAwakeningId = (wId) => {
  const br = getWeaponBranch(wId);
  return br && WEAPON_AWAKENINGS[wId] && WEAPON_AWAKENINGS[wId][br] ? WEAPON_AWAKENINGS[wId][br].id : null;
};
const getEquippedDrone = () => {
  if (!save.drones || !save.drones.equipped) return null;
  const def = DRONE_DEFS.find(d => d.id === save.drones.equipped);
  if (!def) return null;
  const lv = (save.drones.levels && save.drones.levels[def.id]) || 0;
  return lv > 0 ? { def, lv } : null;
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
  const awakenedCount = WEAPONS.filter(w => getWeaponLv(w.id) >= WEAPON_MAX_LV).length;
  recordBountyProgress('allAwaken', awakenedCount, 'max', true);
  const clearedCount = Object.keys(save.cleared || {}).length;
  recordBountyProgress('campaignClear', clearedCount, 'max', true);
  if (save.endlessBestTime > 0) recordBountyProgress('endlessSurvive', save.endlessBestTime, 'max', false);
};

const getPlayerClass = () => PLAYER_CLASSES.find(c => c.id === (player && player.classId ? player.classId : save.playerClass)) || PLAYER_CLASSES[0];
const getCdrMult = () => Math.max(0.36, (1 - save.upg.cdr * 0.06) * (runRunes.cdr ? 0.8 : 1) * getPlayerClass().cdrMult);
const getDmgMult = () => (1 + save.upg.dmg * 0.12 + getBountyBonus().dmg) * (runRunes.dmg ? 1.22 : 1) * (hasAffix('glassCannon') ? 2.0 : 1) * (player && player.frenzyTime > 0 ? 1.3 : 1) * getPlayerClass().dmgMult;
const getShredMult = () => (runRunes.shred ? 1.45 : 1) * getPlayerClass().shredMult;
const getStyle = () => STYLE_TIERS[styleTier];
const isMastery = (wId) => Boolean(player) && isMasteryWeapon(getPlayerClass(), wId);
const getMasteryDmgMult = (wId) => (isMastery(wId) ? 1 + MASTERY_DMG_BONUS : 1);
const getElemComboMult = () => {
  const c = getPlayerClass();
  return c.elemComboMult * (c.masteryElemBonus && player && isMasteryWeapon(c, player.wIdx) ? 1 + c.masteryElemBonus : 1);
};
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
    Vfx.addText(best.x, best.y - 40, '🎯 獵殺標記', '#ff5252', 14);
    Vfx.addShockwave(best.x, best.y, best.r + 26, '#ff5252', { lineWidth: 3, life: 0.3 });
  }
  return best;
};

// Aegis Tactician: Orbital Laser Bombardment (delayed strike with ground warning ring)
const triggerOrbitalLaser = (tx, ty, force = false) => {
  if (!player || player.classId !== 'vanguard') return false;
  if (!force && orbitalCd > 0) return false;
  if (orbitalStrikes.length >= 4) return false;
  orbitalCd = 2.5;
  orbitalStrikes.push({ x: tx, y: ty, t: 0.55, r: 115, dmg: 150 * getDmgMult() });
  Vfx.addShockwave(tx, ty, 115, '#34d399', { lineWidth: 3, life: 0.55 });
  Vfx.addText(tx, ty - 34, '🛰️ 軌道雷射轟炸！', '#6ee7b7', 14);
  return true;
};

const addStyle = (pts) => {
  styleMeter += pts;
  if (styleMeter >= 100 && styleTier < 5) {
    styleMeter = Math.min(99, styleMeter - 100);
    styleTier++;
    const el = document.getElementById('styleRank');
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  if (styleTier === 5) {
    styleMeter = Math.min(100, styleMeter);
    recordBountyProgress('sssStyle', 1, 'max', true);
  }
  AudioSys.setTempoBoost(styleTier >= 5 ? 1.22 : styleTier >= 4 ? 1.12 : 1.0);
};

const initDroneForRun = () => {
  droneState2 = null;
  let eq = getEquippedDrone();
  const isTactician = Boolean(player) && player.classId === 'vanguard';
  // Aegis Tactician always deploys 2 drones: main selected drone (fallback Vulcan Lv.1) + Prism sub-drone
  if (isTactician) {
    droneState2 = { id: 'prism', x: player.x + 42, y: player.y - 24, ang: 0, fireCd: 0.5, muzzle: 0, overloadTimer: 0 };
    if (!eq) eq = { def: DRONE_DEFS.find(d => d.id === 'vulcan'), lv: 1 };
  }
  if (!eq) { droneState = null; return; }
  const { def, lv } = eq;
  if (def.id === 'vulcan') {
    droneState = { id: 'vulcan', def, lv, x: player.x - 42, y: player.y - 24, ang: player.ang, fireCd: 0.4, muzzle: 0, overloadTimer: 0, overloadPulseCd: 0 };
  } else if (def.id === 'medic') {
    const cdMax = Math.max(8, 15 - (lv - 1) * 1.2);
    droneState = { id: 'medic', def, lv, x: player.x - 42, y: player.y - 24, ang: 0, cdMax, cd: cdMax, overloadTimer: 0, overloadPulseCd: 0 };
  } else if (def.id === 'aegis') {
    const cdMax = Math.max(9, 18 - (lv - 1) * 1.5);
    droneState = { id: 'aegis', def, lv, x: player.x - 42, y: player.y - 24, ang: 0, cdMax, cd: 0, shieldReady: true, overloadTimer: 0, overloadPulseCd: 0 };
  } else {
    droneState = null;
  }
};

const fireAegisEmpWave = () => {
  if (!player || !droneState) return 0;
  const empR = 175 + (droneState.lv - 1) * 12;
  let clearedBullets = 0;
  for (let i = eBullets.length - 1; i >= 0; i--) {
    const eb = eBullets[i];
    if (Math.hypot(eb.x - player.x, eb.y - player.y) <= empR) {
      Vfx.addBurst(eb.x, eb.y, '#00e5ff', 3, 120);
      eBullets.splice(i, 1);
      clearedBullets++;
    }
  }
  const empDmg = (22 + (droneState.lv - 1) * 8) * getDmgMult();
  for (const e of [...enemies]) {
    const dist = Math.hypot(e.x - player.x, e.y - player.y);
    if (dist <= empR + e.r) {
      if (e.type !== 'boss') {
        const ang = Math.atan2(e.y - player.y, e.x - player.x);
        moveWithWallSlide(e, Math.cos(ang) * 42, Math.sin(ang) * 42);
      }
      damageEnemy(e, empDmg, -1, 'drone', 2.0, null, null, 'volt');
    }
  }
  Vfx.addShockwave(player.x, player.y, empR, '#00e5ff', { lineWidth: 5, life: 0.3 });
  Vfx.addExplosionGlow(player.x, player.y, '#00e5ff', empR * 0.85, 0.2);
  return clearedBullets;
};

const triggerDroneOverload = () => {
  if (!droneState || !player) return false;
  const ovDur = Math.round(4.0 * getPlayerClass().droneOverloadMult * 10) / 10;
  droneState.overloadTimer = ovDur;
  droneState.overloadPulseCd = 0;
  if (droneState2) droneState2.overloadTimer = ovDur;
  recordBountyProgress('droneOverload', 1, 'add', true);
  if (droneState.id === 'vulcan') {
    droneState.fireCd = 0;
    Vfx.addShockwave(droneState.x, droneState.y, 92, '#ff9100', { lineWidth: 4.5, life: 0.28 });
    Vfx.addText(droneState.x, droneState.y - 26, `🔥 火神狂暴超載 ${ovDur}s!`, '#ffe600', 14);
  } else if (droneState.id === 'medic') {
    Vfx.addShockwave(player.x, player.y, 115, '#4ade80', { lineWidth: 4.5, life: 0.32 });
    Vfx.addText(droneState.x, droneState.y - 26, `💚 持續回血光環 ${ovDur}s!`, '#4ade80', 14);
  } else if (droneState.id === 'aegis') {
    fireAegisEmpWave();
    droneState.overloadPulseCd = 0.85;
    Vfx.addText(droneState.x, droneState.y - 26, `🛡️ 電磁衝擊波 ${ovDur}s!`, '#00e5ff', 14);
  }
  return true;
};

const getSub1Def = () => {
  const id = (save.subWeapons && save.subWeapons.sub1) || DEFAULT_SUB1_ID;
  return SUB1_DEFS.find(s => s.id === id) || SUB1_DEFS[0];
};
const getSub2Def = () => {
  const id = (save.subWeapons && save.subWeapons.sub2) || DEFAULT_SUB2_ID;
  return SUB2_DEFS.find(s => s.id === id) || SUB2_DEFS[0];
};
const syncSubBtnLabels = () => {
  const s1 = getSub1Def(), s2 = getSub2Def();
  const b1 = document.getElementById('btnSub1');
  const b2 = document.getElementById('btnSub2');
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
};

const startGame = (mode, idx = 0) => {
  AudioSys.init();
  gameMode = mode;
  stageObj = mode === 'endless' ? ENDLESS_ARENA : STAGES[idx];
  if (mode === 'campaign') selStage = idx;
  floorPattern = buildFloorCache(ctx, stageObj);
  pillars = stageObj.obs.map(o => ({ x: o[0], y: o[1], w: o[2], h: o[3], zH: 38 }));
  const cls = PLAYER_CLASSES.find(c => c.id === save.playerClass) || PLAYER_CLASSES[0];
  const baseMaxHp = 120 + save.upg.tier * 25 + getBountyBonus().hp;
  const maxHp = Math.max(40, Math.round(baseMaxHp * cls.hpMult));
  const maxShield = cls.shieldRatio > 0 ? Math.round(maxHp * cls.shieldRatio) : (cls.id === 'berserker' ? Math.round(maxHp * 0.25) : 0);
  player = {
    x: WORLD_W / 2, y: WORLD_H - 200, r: 18, vx: 0, vy: 0, ang: -Math.PI / 2,
    classId: cls.id, hp: maxHp, maxHp,
    shield: cls.id === 'berserker' ? 0 : maxShield, maxShield, shieldDelay: 0, shieldRecharging: false,
    noShieldRegen: cls.id === 'berserker', killStacks: 0, stackTimer: 0, meteors: 0,
    wIdx: getUnlockedWeapons()[0] || 0, quickDrawTimer: 0, gatlingSpin: 0,
    fireCd: 0, bladeCd: 0, bladeSwing: 0,
    dashCd: 0, dashMax: 1.8 * cls.cdrMult, dashTime: 0, dashHitSet: new Set(), invuln: 0, grazeCd: 0,
    sub1Cd: 0, sub1Max: 4.0 * cls.cdrMult, sub2Cd: 0, sub2Max: 12.0 * cls.cdrMult, ultCd: 8.0 * cls.cdrMult, ultMax: 40.0 * cls.cdrMult,
    ovTime: 0, berserk: 0, frenzyTime: 0, muzzle: 0, webSlow: 0, afterimages: [], inAltar: false
  };
  cam.x = Math.max(0, Math.min(WORLD_W - W, player.x - W / 2));
  cam.y = Math.max(0, Math.min(WORLD_H - H, player.y - H / 2));
  joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
  firing = false; mouse.down = false;

  enemies = []; bullets = []; eBullets = []; pickups = [];
  zones = []; barrels = []; supplyCrates = []; mines = []; altar = null;
  hologram = null; slashWaves = [];
  huntTimer = cls.huntMarkInterval || 0; orbitalStrikes = []; orbitalCd = 0;
  initDroneForRun();
  Vfx.reset();
  Vfx.initAmbient(stageObj.theme, W, H);
  runRunes = {}; act = 1; actKills = 0; actQuota = 45; stageCoins = 0; kills = 0; runTime = 0;
  endlessWave = 0; endlessBossTimer = 60; endlessBossKills = 0; pendingEndlessBoss = null;
  hitStop = 0; bossWarnTimer = 0; activeEvent = null; eventBannerTimer = 0; bossKillSeq = null;
  bossKillLocked = false; stageSettled = false; lastBountySaveKills = 0;
  styleTier = 0; styleMeter = 0; barrelTimer = 4; supplyCrateTimer = 14; altarTimer = 14; spawnTimer = 0;
  state = 'play';

  document.getElementById('hubOverlay').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('resultOverlay').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  document.getElementById('bossBarWrap').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  const clsTag = document.getElementById('hudClassTag');
  if (clsTag) {
    clsTag.textContent = `${cls.ico} ${cls.name}（${cls.role}）`;
    clsTag.style.borderColor = cls.col;
    clsTag.style.color = cls.col;
  }
  syncSubBtnLabels();
  renderWeaponBar();
  updateHUD();
  spawnBarrel(); spawnBarrel();
  spawnSupplyCrate();

  // Boss Rush Direct Trial Mode!
  if (mode === 'campaign' && bossRushMode) {
    act = 4; updateActLabel();
    bossWarnTimer = 1.6;
    document.getElementById('bossWarnTitle').textContent = '⚠ BOSS WARNING ⚠';
    document.getElementById('bossWarnSub').textContent = `${stageObj.boss} 正在降臨！（火力破甲共振就緒）`;
    document.getElementById('bossWarning').classList.remove('hidden');
    AudioSys.sfx('siren');
  } else {
    updateActLabel();
    spawnPortalPack(hasAffix('doubleHorde') ? 12 : 10);
    AudioSys.setTempoBoost(1.0);
    const battleTracks = [1, 3, 4, 5, 1, 4, 3, 5, 4, 3, 5, 1];
    AudioSys.setTrack(mode === 'endless' ? 3 : (battleTracks[stageObj.id] ?? 1));
    if (save.affixes && save.affixes.length > 0) {
      const pct = Math.round(getAffixCoinBonus() * 100);
      showBanner(`🔥 煉獄詞綴已啟動（${save.affixes.length} 項 ｜ 魂幣 +${pct}%）`, 3.0);
    }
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
    document.getElementById('bossBarWrap').classList.remove('hidden');
    document.getElementById('shieldWrap').classList.remove('hidden');
    const resWrap = document.getElementById('resWrap');
    if (resWrap) resWrap.classList.remove('hidden');
    document.getElementById('bossName').textContent = `☠️ ${bStage.boss}`;
    AudioSys.setTrack(2);
    return;
  }
  if (type === 'miniboss') {
    const hp = Math.round(1450 * sMult * dMult * hpAffix);
    enemies.push({
      type: 'miniboss', name: `${stageObj.name}・菁英門神`, x: WORLD_W / 2, y: 230, r: 36,
      hp, maxHp: hp, spd: 112 * spdAffix, col: '#ff9100', atkCd: 1.45, slow: 0, stunMob: 0, flash: 0, ang: 0,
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
    col: cfg.col, atkCd: 1.0 + Math.random(), slow: 0, stunMob: 0, flash: 0, ang: 0,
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

const switchWeapon = (idx) => {
  if (!player || player.wIdx === idx) return;
  player.wIdx = idx;
  player.quickDrawTimer = 2.0;
  player.gatlingSpin = 0;
  AudioSys.sfx('swap'); addStyle(5);
  const qdPct = Math.round((0.35 + getPlayerClass().quickDrawExtra) * 100);
  Vfx.addText(player.x, player.y - 34, `⚡快拔 +${qdPct}%!`, '#ffe600', 15);
  Vfx.addBurst(player.x, player.y, '#ffd000', 8, 150);
  renderWeaponBar();
  if (player.classId === 'vanguard') {
    const tg = findNearestEnemy(900);
    triggerOrbitalLaser(tg ? tg.x : player.x + Math.cos(player.ang) * 260, tg ? tg.y : player.y + Math.sin(player.ang) * 260);
  }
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
  const cls = getPlayerClass();
  const ov = player.ovTime > 0;
  const wLv = getWeaponLv(w.id);
  const awk = getWeaponAwakeningId(w.id);
  const hpRatio = player.hp / Math.max(1, player.maxHp);
  const bloodBonus = runRunes.bloodRage ? (1 - hpRatio) * 0.6 : 0;
  const rofBonus = 1 + getStyle().rof + bloodBonus + (player.inAltar ? 0.5 : 0);
  const rampBonus = getRampBonus();
  let cdMult = (runRunes.rof ? 0.75 : 1) / (1 + rampBonus) * (player.berserk > 0 ? 0.58 : 1) * (player.frenzyTime > 0 ? 0.52 : 1) * (ov ? 0.72 : 1) / rofBonus;
  if (w.spinup) {
    const spinStep = awk === 'twinRotary' ? 0.16 : 0.12;
    player.gatlingSpin = Math.min(1.0, (player.gatlingSpin || 0) + spinStep);
    const spinBoost = awk === 'twinRotary' ? 1.45 : 1.20;
    cdMult /= (1 + player.gatlingSpin * spinBoost);
  }
  if (awk === 'homingNeedles') cdMult *= 0.85;
  else if (awk === 'railSniper') cdMult *= 1.15;
  else if (awk === 'megaOrb') cdMult *= 1.35;
  else if (awk === 'binaryCollapse') cdMult *= 0.78;
  else if (awk === 'chronoPulse') cdMult *= 0.78;
  player.fireCd = Math.max(0.04, w.cd * cdMult);
  player.muzzle = 0.06;

  const qdBonus = 0.35 + cls.quickDrawExtra;
  const qdMult = player.quickDrawTimer > 0 ? (1 + qdBonus) : 1.0;
  const wLvMult = 1 + wLv * 0.10;
  const masteryMult = getMasteryDmgMult(w.id);
  let dmg = w.dmg * wLvMult * getDmgMult() * (ov ? 1.42 : 1) * qdMult * masteryMult;
  let count = (ov && w.id === 0 ? 8 : w.pellets) + (ov && w.id !== 0 && w.pellets === 1 ? 1 : 0);
  const projMastery = (cls.masteryProjBonus && masteryMult > 1) ? 1 + cls.masteryProjBonus : 1;
  let spd = w.spd * cls.projSpdMult * projMastery;
  let range = w.range * cls.rangeMult * projMastery;
  let spread = (ov && count > 1 ? Math.max(0.18, w.spread * 1.2) : w.spread);
  let col = ov ? '#ffe600' : w.col;
  let r = w.bfg ? (ov ? 20 : 15) : w.bladeWave ? (ov ? 22 : 18) : w.gravityCannon ? (ov ? 15 : 12) : (w.pierce ? (ov ? 9 : 6) : 5);
  let pierce = (w.pierce || (ov && (w.id === 1 || w.id === 2 || w.id === 4)) ? 8 : 0);
  let blast = w.blast || (ov && w.id === 0 ? 55 : 0);
  let slow = w.slow || 0;
  let pool = Boolean(w.pool);
  let bfg = Boolean(w.bfg);
  let kb = w.kb || 0;
  let homing = Boolean(w.swarm);
  let swarm = Boolean(w.swarm);
  let bladeWave = Boolean(w.bladeWave);
  let sliceBullets = Boolean(w.sliceBullets);
  let sliceRadius = w.bladeWave ? 38 : 0;
  let gravityCannon = Boolean(w.gravityCannon);
  let collapseR = w.gravityCannon ? 148 : 0;
  let collapseDmgMult = w.gravityCannon ? 1.1 : 0;
  let collapseCryo = false;
  let shieldMult = 1.0;
  let ignoreBlock = false;
  let extraCrit = 0;
  let firePool = false;
  let shatter = false;
  let cluster = false;
  let chainArc = 0;
  let gravityWell = false;
  let sniperBlast = 0;
  let poolR = ov ? 110 : 68;
  let poolLife = 3.2;
  let poolDmgMult = 0.55;
  let parallelOffsets = null;

  // Apply 12 Weapons x A / B Awakening Branches
  if (awk === 'dragonsBreath') {
    count = ov ? 10 : 8; spread = 0.48; firePool = true; col = '#ff7043';
  } else if (awk === 'heavySlug') {
    count = 1; dmg *= 3.6; spd *= 1.45; range *= 1.65; spread = 0.01;
    pierce = Math.max(pierce, 2); r = 9; shieldMult = 2.4; ignoreBlock = true; col = '#ffab00';
  } else if (awk === 'burstVolley') {
    count = ov ? 4 : 3; spread = 0.22; dmg *= 0.72;
  } else if (awk === 'homingNeedles') {
    dmg *= 1.45; homing = true; shieldMult = 1.45; col = '#67e8f9';
  } else if (awk === 'frostShatter') {
    shatter = true; col = '#a5f3fc';
  } else if (awk === 'cryoLance') {
    count = 1; dmg *= 2.2; spd *= 1.4; range *= 1.5; pierce = Math.max(pierce, 6); slow = 4.5; r = 8; spread = 0.01; col = '#38bdf8';
  } else if (awk === 'acidDeluge') {
    pool = true; poolR = ov ? 150 : 112; poolLife = 5.5; poolDmgMult = 0.78;
  } else if (awk === 'corrosiveNova') {
    pool = false; blast = 118; dmg *= 1.75; shieldMult = 1.9; r = 8; col = '#a3e635';
  } else if (awk === 'twinRail') {
    count = 2; dmg *= 0.72; pierce = 10; parallelOffsets = [-14, 14]; spread = 0; col = '#a855f7';
  } else if (awk === 'railSniper') {
    count = 1; dmg *= 1.85; extraCrit = 0.35; sniperBlast = 110; r = 9; col = '#f0abfc';
  } else if (awk === 'clusterRocket') {
    cluster = true;
  } else if (awk === 'thermobaric') {
    blast = 175; dmg *= 1.55; firePool = true; r = 8; col = '#ff5722';
  } else if (awk === 'chainArc') {
    chainArc = 3; col = '#00e5ff';
  } else if (awk === 'megaOrb') {
    count = 1; spd *= 0.68; r = 16; blast = 155; dmg *= 2.1; col = '#7dd3fc';
  } else if (awk === 'gravityWell') {
    gravityWell = true; r = ov ? 22 : 17;
  } else if (awk === 'binaryCollapse') {
    count = 2; spd *= 1.75; dmg *= 0.75; blast = 125; r = 11; spread = 0; col = '#f0abfc';
  } else if (awk === 'incendiaryBelt') {
    dmg *= 1.28; shieldMult = 1.35; firePool = (player.gatlingSpin || 0) >= 0.45; col = '#ff5722';
  } else if (awk === 'twinRotary') {
    count = 2; parallelOffsets = [-9, 9]; dmg *= 0.72; spread = 0.06; col = '#ffd000';
  } else if (awk === 'phantomCrescent') {
    count = 3; spread = 0.36; dmg *= 0.76; sliceRadius = 46; col = '#67e8f9';
  } else if (awk === 'voidCleaver') {
    count = 1; dmg *= 1.85; range *= 1.45; r = 26; sliceRadius = 56; shieldMult = 2.0; ignoreBlock = true; col = '#e879f9';
  } else if (awk === 'hiveBarrage') {
    count = 7; spread = 0.96; dmg *= 0.85; col = '#fde047';
  } else if (awk === 'empTorpedo') {
    count = 3; dmg *= 1.9; blast = 96; shieldMult = 2.2; chainArc = 2; r = 8; col = '#38bdf8';
  } else if (awk === 'eventHorizon') {
    collapseR = 210; dmg *= 1.55; collapseDmgMult = 1.45; collapseCryo = true; r = 15; col = '#c084fc';
  } else if (awk === 'chronoPulse') {
    blast = 92; collapseR = 160; collapseDmgMult = 1.35; shieldMult = 2.0; col = '#7ce8ff';
  }

  AudioSys.sfx('shoot', w.id);
  Vfx.addShake(w.id === 0 || w.id === 4 || w.id === 5 || w.id === 7 || w.id === 11 ? 3.5 : 1.2);
  const shellCol = (w.id === 0 || w.id === 5 || w.id === 8) ? '#facc15' : (ov ? '#ffe600' : w.col);
  Vfx.addShell(player.x, player.y, player.ang, shellCol, w.id === 0 ? 2 : 1);

  const perpX = -Math.sin(player.ang), perpY = Math.cos(player.ang);
  if (awk === 'cryoLance') {
    Vfx.addBeam(player.x + Math.cos(player.ang) * 20, player.y + Math.sin(player.ang) * 20, player.x + Math.cos(player.ang) * 260, player.y + Math.sin(player.ang) * 260, '#38bdf8', 7, 0.12);
  } else if (awk === 'twinRail') {
    for (const lat of parallelOffsets) {
      const sx = player.x + Math.cos(player.ang) * 20 + perpX * lat;
      const sy = player.y + Math.sin(player.ang) * 20 + perpY * lat;
      Vfx.addBeam(sx, sy, sx + Math.cos(player.ang) * 320, sy + Math.sin(player.ang) * 320, '#c084fc', 5, 0.12);
    }
  } else if (awk === 'railSniper') {
    Vfx.addBeam(player.x + Math.cos(player.ang) * 20, player.y + Math.sin(player.ang) * 20, player.x + Math.cos(player.ang) * 380, player.y + Math.sin(player.ang) * 380, '#f0abfc', 9, 0.15);
  }

  // Inferno Berserker: Emit forward crimson plasma greatblade wave (damages enemies & slices enemy bullets)
  if (cls.id === 'berserker' && player.bladeCd <= 0) {
    player.bladeCd = 0.12;
    player.bladeSwing = 0.18;
    if (slashWaves.length >= MAX_SLASH_WAVES) slashWaves.shift();
    slashWaves.push({
      x: player.x + Math.cos(player.ang) * 26,
      y: player.y + Math.sin(player.ang) * 26,
      vx: Math.cos(player.ang) * 520,
      vy: Math.sin(player.ang) * 520,
      ang: player.ang,
      r: 84,
      arc: Math.PI * 160 / 180,
      convert: true,
      dmg: 38 * getDmgMult() * (ov ? 1.35 : 1) * qdMult * masteryMult,
      life: 0.28,
      maxLife: 0.28,
      hitSet: new Set()
    });
  }

  // Pre-sort alive enemies by distance for multi-target Swarm missiles
  let swarmTargets = null;
  if (swarm && enemies.length > 0) {
    swarmTargets = enemies
      .filter(en => !en.dying)
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
  }

  for (let i = 0; i < count; i++) {
    if (bullets.length >= 150) break;
    let ang = player.ang + (Math.random() - 0.5) * spread;
    if ((awk === 'burstVolley' || awk === 'phantomCrescent' || swarm) && count > 1) {
      ang = player.ang + ((i - (count - 1) / 2) * (swarm ? 0.22 : 0.16));
    }
    if (awk === 'binaryCollapse') ang = player.ang + (i === 0 ? -0.14 : 0.14);
    const lat = parallelOffsets ? (parallelOffsets[i] || 0) : 0;
    const targetRef = (swarmTargets && swarmTargets.length > 0) ? swarmTargets[i % swarmTargets.length] : null;
    bullets.push({
      x: player.x + Math.cos(player.ang) * 24 + perpX * lat,
      y: player.y + Math.sin(player.ang) * 24 + perpY * lat,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      dmg, col, wId: w.id, elem: w.elem, src: 'pri', ov, r, awk,
      life: range / Math.max(1, spd),
      pierce, bounces: runRunes.ricochet ? 2 : 0,
      blast, slow, pool, bfg, kb, homing, swarm, targetRef,
      bladeWave, sliceBullets, sliceRadius,
      gravityCannon, collapseR, collapseDmgMult, collapseCryo, collapseSpawned: false,
      shieldMult, ignoreBlock, extraCrit, firePool, shatter, cluster, chainArc, gravityWell, sniperBlast,
      poolR, poolLife, poolDmgMult,
      hitSet: new Set()
    });
  }
};

const doDash = () => {
  if (player.dashCd > 0) return;
  const cls = getPlayerClass();
  player.dashTime = cls.dashDur;
  player.invuln = Math.max(0.25, cls.dashDur + 0.10);
  player.dashMax = 1.8 * getCdrMult();
  player.dashCd = player.dashMax;
  player.dashHitSet = new Set();
  AudioSys.sfx('dash');
  if (runRunes.dashMine) mines.push({ x: player.x, y: player.y, t: 0.75, maxT: 0.75, r: 120, dmg: 135 * getDmgMult(), kind: 'dash' });

  // Ghost Sniper: leave a 2.0s holographic decoy at origin that attracts enemies
  if (cls.id === 'sniper') {
    const dl = cls.decoyLife || 3.0;
    hologram = { x: player.x, y: player.y, r: 22, life: dl, maxLife: dl, aggro: true };
    Vfx.addShockwave(player.x, player.y, 74, '#00e5ff', { lineWidth: 3.5, life: 0.28 });
    Vfx.addText(player.x, player.y - 32, `🎯 高仇恨誘餌 ${dl}s!`, '#67e8f9', 14);
  } else if (cls.id === 'berserker') {
    Vfx.addBurst(player.x, player.y, '#ff3d00', 14, 210);
    Vfx.addShockwave(player.x, player.y, 72, '#ff6d00', { lineWidth: 4, life: 0.26 });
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

const fireSub1Volley = () => {
  const sub1 = getSub1Def();
  if (sub1.id === 'chainsaw') {
    // 鏈鋸衝擊波: forward wide fan high-damage cone + bullet slicing + direct lifesteal
    const dmg = 118 * getDmgMult();
    const coneR = 220;
    const halfAng = 0.82;
    Vfx.addShockwave(player.x + Math.cos(player.ang) * 40, player.y + Math.sin(player.ang) * 40, coneR * 0.72, '#ff1744', { lineWidth: 6.5, life: 0.30 });
    Vfx.addBurst(player.x + Math.cos(player.ang) * 36, player.y + Math.sin(player.ang) * 36, '#ff1744', 14, 230);
    // Emit 3 visual chainsaw crescent waves
    for (const off of [-0.36, 0, 0.36]) {
      const a = player.ang + off;
      if (slashWaves.length >= MAX_SLASH_WAVES) slashWaves.shift();
      slashWaves.push({
        x: player.x + Math.cos(a) * 28, y: player.y + Math.sin(a) * 28,
        vx: Math.cos(a) * 560, vy: Math.sin(a) * 560,
        ang: a, r: 52, dmg: dmg * 0.45, life: 0.24, maxLife: 0.24, hitSet: new Set()
      });
    }
    // Slice enemy bullets inside cone
    for (let bi = eBullets.length - 1; bi >= 0; bi--) {
      const eb = eBullets[bi];
      const dist = Math.hypot(eb.x - player.x, eb.y - player.y);
      if (dist <= coneR) {
        let diff = Math.abs(Math.atan2(eb.y - player.y, eb.x - player.x) - player.ang);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= halfAng) {
          Vfx.addBurst(eb.x, eb.y, '#ff6d00', 3, 120);
          eBullets.splice(bi, 1);
        }
      }
    }
    let hits = 0;
    for (const e of [...enemies]) {
      if (e.dying) continue;
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      if (dist <= coneR + e.r) {
        let diff = Math.abs(Math.atan2(e.y - player.y, e.x - player.x) - player.ang);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff <= halfAng || dist < 90) {
          hits++;
          damageEnemy(e, dmg, -1, 'sub1', 1.9, e.x, e.y, 'fire', 0.15, true);
          Vfx.addBurst(e.x, e.y, '#ff1744', 7, 190);
        }
      }
    }
    if (hits > 0 && player.hp > 0) {
      const healPct = Math.min(0.15, hits * 0.05);
      const before = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * healPct));
      if (player.hp > before) {
        Vfx.addText(player.x, player.y - 34, `+${Math.round(player.hp - before)} 🪚吸血!`, '#ff6b6b', 14);
      }
    }
    return;
  }

  if (sub1.id === 'arcChain') {
    // 閃電弧光鎖鏈: jumps across up to 6 targets, paralyzes non-bosses, kills drop HP orbs (src: 'sub1')
    const dmg = 92 * getDmgMult();
    const visited = new Set();
    let ox = player.x, oy = player.y;
    let jumps = 0;
    for (let k = 0; k < 6; k++) {
      let best = null, bestD = 360;
      for (const e of enemies) {
        if (e.dying || visited.has(e)) continue;
        const d = Math.hypot(e.x - ox, e.y - oy);
        if (d < bestD) { bestD = d; best = e; }
      }
      if (!best) break;
      visited.add(best);
      jumps++;
      Vfx.addBeam(ox, oy - 10, best.x, best.y - 10, '#00e5ff', 9, 0.24);
      Vfx.addBurst(best.x, best.y, '#00e5ff', 8, 180);
      if (best.type !== 'boss') best.stunMob = Math.max(best.stunMob || 0, 1.2);
      damageEnemy(best, dmg * Math.pow(0.92, k), -1, 'sub1', 1.8, best.x, best.y, 'volt');
      ox = best.x; oy = best.y;
    }
    if (jumps === 0) {
      const tx = player.x + Math.cos(player.ang) * 280;
      const ty = player.y + Math.sin(player.ang) * 280;
      Vfx.addBeam(player.x, player.y - 10, tx, ty - 10, '#00e5ff', 9, 0.22);
    }
    return;
  }

  // Default: 追蹤微飛彈 (original)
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
  const sub1 = getSub1Def();
  player.sub1Max = 4.0 * getCdrMult(); player.sub1Cd = player.sub1Max;
  AudioSys.sfx('sub1', sub1.id); Vfx.addShake(5.0); addStyle(8);
  fireSub1Volley();
};

const doSub2 = () => {
  if (player.sub2Cd > 0) return;
  const sub2 = getSub2Def();
  player.sub2Max = 12.0 * getCdrMult(); player.sub2Cd = player.sub2Max;
  AudioSys.sfx('sub2', sub2.id); Vfx.addShake(10); addStyle(14);
  Vfx.triggerChromatic(0.12, 0.95);

  if (sub2.id === 'singularityMine') {
    // 奇點黑洞雷: deploy black-hole gravity mine that pulls mobs for 1.2s then detonates
    const mx = Math.max(90, Math.min(WORLD_W - 90, player.x + Math.cos(player.ang) * 230));
    const my = Math.max(90, Math.min(WORLD_H - 90, player.y + Math.sin(player.ang) * 230));
    mines.push({
      kind: 'singularity', x: mx, y: my, t: 1.2, maxT: 1.2,
      pullR: 290, r: 185, dmg: 235 * getDmgMult(), shieldMult: 3.2
    });
    Vfx.addBeam(player.x, player.y - 10, mx, my - 10, '#a855f7', 8, 0.22);
    Vfx.addShockwave(mx, my, 120, '#a855f7', { lineWidth: 5, life: 0.32 });
    Vfx.addText(mx, my - 28, '🌌 奇點黑洞展開!', '#e0aaff', 14);
  } else if (sub2.id === 'orbitalBarrage') {
    // 軌道高爆霰彈幕: wide fan armor-shredding bombardment
    const dmg = 82 * getDmgMult();
    const shells = 9;
    Vfx.addShockwave(player.x, player.y, 110, '#ff5722', { lineWidth: 5, life: 0.28 });
    for (let i = 0; i < shells; i++) {
      if (bullets.length >= 150) break;
      const a = player.ang + ((i - (shells - 1) / 2) * 0.14);
      bullets.push({
        x: player.x + Math.cos(a) * 24, y: player.y + Math.sin(a) * 24,
        vx: Math.cos(a) * 760, vy: Math.sin(a) * 760,
        dmg, col: '#ff5722', wId: -1, elem: 'fire', src: 'sub2', r: 8, life: 0.95,
        blast: 96, shieldMult: 2.8, pierce: 0, bounces: 0, hitSet: new Set()
      });
    }
    for (const off of [-0.32, 0, 0.32]) {
      const bx = Math.max(80, Math.min(WORLD_W - 80, player.x + Math.cos(player.ang + off) * 270));
      const by = Math.max(80, Math.min(WORLD_H - 80, player.y + Math.sin(player.ang + off) * 270));
      Vfx.addShockwave(bx, by, 130, '#ff6d00', { lineWidth: 5, life: 0.30 });
      explodeAt(bx, by, 115, dmg * 0.85, -1, 'sub2', 2.8, 'fire');
    }
  } else {
    // Default: 貫穿電漿砲 (original)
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
    for (let si = supplyCrates.length - 1; si >= 0; si--) {
      const sc = supplyCrates[si];
      if (pointToSegDist(sc.x, sc.y, player.x, player.y, tx, ty) < sc.r + 24) {
        sc.hp -= dmg; sc.flash = 0.08;
        if (sc.hp <= 0) destroySupplyCrate(si);
      }
    }
    Vfx.addShockwave(detX, detY, 175, '#c47aff', { lineWidth: 6.5, life: 0.36 });
    Vfx.addExplosionGlow(detX, detY, '#c47aff', 180, 0.32);
    explodeAt(detX, detY, 138, dmg * 0.65, -1, 'sub2', 2.6, 'volt');
  }

  if (runRunes.dualSub) fireSub1Volley();
  triggerDroneOverload();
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
  triggerDroneOverload();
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
      triggerOrbitalLaser(e.x, e.y);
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

  e.hp -= dmg; e.flash = 0.07;
  if (src === 'pri' && player.ultCd > 0) player.ultCd = Math.max(0, player.ultCd - 0.15);

  if (isTrueDmg) Vfx.addText(e.x, e.y - 32, `💥 真傷 ${Math.round(dmg)}`, '#ffab40', 16);
  else if (e.type === 'boss' && e.isStunned) Vfx.addText(e.x, e.y - 30, `破防 1.8x! ${Math.round(dmg)}`, '#ffe600', 15);
  else if (isVuln) Vfx.addText(e.x, e.y - 28, `易傷! ${Math.round(dmg)}`, '#fb923c', 14);
  else if (crit) Vfx.addText(e.x, e.y - 24, `暴擊! ${Math.round(dmg)}`, '#ffe600', 13);
  else if (e.type === 'boss' || e.type === 'miniboss') Vfx.addText(e.x + (Math.random() - 0.5) * 18, e.y - 22, `${Math.round(dmg)}`, '#fff', 12);

  // Accumulate Armor-Break Resonance on sustained hits (elemental combos add extra +30)
  if (!isTrueDmg && e.hp > 0 && !e.dying && !e._killLocked) {
    let resGain = 6;
    if (src === 'pri') {
      const wRef = wId >= 0 ? WEAPONS[wId] : null;
      resGain = wRef ? Math.min(18, Math.max(5, Math.round(wRef.cd * 26))) : 8;
    } else if (src === 'sub1') resGain = 11;
    else if (src === 'sub2') resGain = 20;
    else if (src === 'ult') resGain = 14;
    else if (src === 'blade' || src === 'dash') resGain = 10;
    addResonance(e, resGain);
  }

  if (elem && src !== 'combo' && !isTrueDmg && e.hp > 0 && !e.dying && !e._killLocked) applyElementAndReact(e, elem, dmg);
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
    AudioSys.sfx('boom'); Vfx.addText(e.x, e.y - 26, '連鎖爆破!', '#ff6d00', 15);
    explodeAt(e.x, e.y, 125, 110 * getDmgMult(), -1, 'chain', 1.8, 'fire');
  }
  if (src === 'sub1' && runRunes.chainSub1) {
    explodeAt(e.x, e.y, 95, 75 * getDmgMult(), -1, 'chain', 1.4, 'fire');
  }
  // Inferno Berserker: close-range kill restores 3% max HP
  if (player && player.classId === 'berserker' && player.hp > 0) {
    const kDist = Math.hypot(e.x - player.x, e.y - player.y);
    if (kDist <= 220 || src === 'blade' || src === 'dash') {
      const kcls = getPlayerClass();
      const lifesteal = 0.03 + (isMasteryWeapon(kcls, player.wIdx) ? (kcls.masteryLifesteal || 0) : 0);
      player.killStacks = Math.min(5, (player.killStacks || 0) + 1);
      player.stackTimer = 4.0;
      if (player.killStacks >= 5) Vfx.addText(player.x, player.y - 46, '🔥 血怒 MAX +40%', '#ff9100', 13);
      const healAmt = Math.max(1, Math.round(player.maxHp * lifesteal));
      const beforeHp = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      if (player.hp > beforeHp) {
        Vfx.addText(player.x, player.y - 28, `+${Math.round(player.hp - beforeHp)} 🩸`, '#ff6b6b', 12);
      }
    }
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
  Vfx.addText(b.x, b.y - 26, '🛢️ 連鎖爆破!', '#ff5722', 16);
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

const hitPlayer = (dmg) => {
  if (bossKillSeq || bossKillLocked || stageSettled || state !== 'play') return;
  // Aegis Electromagnetic Shield Drone auto-block!
  if (droneState && droneState.id === 'aegis' && droneState.shieldReady) {
    droneState.shieldReady = false;
    droneState.cd = droneState.cdMax;
    player.invuln = Math.max(player.invuln, 1.2 + (droneState.lv - 1) * 0.15);
    AudioSys.sfx('graze');
    Vfx.setShake(6);
    Vfx.addShockwave(player.x, player.y, 155, '#00e5ff', { lineWidth: 6, life: 0.36 });
    Vfx.addBurst(player.x, player.y, '#00e5ff', 16, 230);
    Vfx.addText(player.x, player.y - 38, '🛡️ 電磁護盾抵擋！', '#00e5ff', 16);
    for (const e of enemies) {
      if (!e.dying && e.type !== 'boss' && Math.hypot(e.x - player.x, e.y - player.y) < 155) {
        e.stunMob = Math.max(e.stunMob || 0, 0.9);
      }
    }
    return;
  }
  const cls = getPlayerClass();
  const red = (1 - save.upg.tier * 0.06) * cls.dmgTakenMult;
  const glassMult = hasAffix('glassCannon') ? 2.0 : 1;
  let d = Math.max(4, Math.round(dmg * red * (difficulty ? 1.25 : 1) * glassMult));
  player.invuln = 0.48;
  player.shieldDelay = 6.0;
  player.shieldRecharging = false;

  // Aegis Vanguard: Personal Energy Shield absorbs damage first
  if (player.maxShield > 0 && player.shield > 0) {
    const absorbed = Math.min(player.shield, d);
    player.shield = Math.max(0, player.shield - absorbed);
    d -= absorbed;
    if (cls.id === 'vanguard') {
      // Hex reflective shield: bounce a portion of absorbed damage back to the nearest enemy
      let rt = null, rd = 340;
      for (const en of enemies) {
        if (en.dying || en._killed) continue;
        const dd = Math.hypot(en.x - player.x, en.y - player.y);
        if (dd < rd) { rd = dd; rt = en; }
      }
      if (rt) {
        Vfx.addBeam(player.x, player.y - 10, rt.x, rt.y - 10, '#34d399', 5, 0.16);
        damageEnemy(rt, Math.max(24, absorbed * 2.5) * getDmgMult(), -1, 'reflect', 1.0, rt.x, rt.y, null);
        player.reflects = (player.reflects || 0) + 1;
      }
    }
    Vfx.setShake(5.5);
    Vfx.addBurst(player.x, player.y, '#34d399', 10, 180);
    if (player.shield <= 0) {
      Vfx.addShockwave(player.x, player.y, 110, '#34d399', { lineWidth: 5, life: 0.3 });
      Vfx.addText(player.x, player.y - 34, '🛡️ 能量護盾破裂！', '#6ee7b7', 14);
    } else if (d <= 0) {
      Vfx.addText(player.x, player.y - 30, `🛡️ -${Math.round(absorbed)}`, '#6ee7b7', 13);
      return;
    }
  }

  Vfx.setShake(8.5); player.hp -= d;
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
  if (stageSettled || state === 'result') return;
  stageSettled = true;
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
  let unlockMsg = '';
  const rank = !win ? 'F' : (player.hp / Math.max(1, player.maxHp) > 0.65 ? 'S' : player.hp / Math.max(1, player.maxHp) > 0.35 ? 'A' : 'B');
  if (win) {
    save.cleared[stageObj.id] = rank;
    if (stageObj.rewardW >= 0 && !save.unlocked.includes(stageObj.rewardW)) {
      save.unlocked.push(stageObj.rewardW);
      unlockMsg = `<br><b style="color:#00e5ff">🔓 解鎖魔王武器：${WEAPONS[stageObj.rewardW].name}！</b>`;
    }
    recordBountyProgress('campaignClear', Object.keys(save.cleared).length, 'max', false);
  }
  saveNow();
  document.getElementById('resTitle').textContent = win ? '🔥 史詩魔王討伐成功！' : '💀 獵手隕落';
  document.getElementById('resRank').textContent = rank;
  document.getElementById('resBody').innerHTML = `關卡：${stageObj.name} ｜ 時間：${fmtTime(runTime)}<br>擊殺數：${kills} ｜ 最高評級：${getStyle().name} ｜ 魂幣：🪙 ${totalCoins}${affixNote}${unlockMsg}`;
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
  } else if (!bossKillSeq && act <= 3) {
    const baseDensity = difficulty ? 32 : 22;
    const targetDensity = doubleHorde ? Math.min(54, Math.round(baseDensity * 1.85)) : baseDensity;
    spawnTimer -= simDt;
    if (enemies.length < targetDensity && spawnTimer <= 0) {
      spawnTimer = doubleHorde ? 0.9 : 1.4;
      spawnPortalPack(Math.min(doubleHorde ? 12 : 7, targetDensity - enemies.length + 2));
    }
    if (act === 1 && actKills >= actQuota) advanceAct(2);
    else if (act === 2 && actKills >= actQuota && (!activeEvent || activeEvent.type === 'berserk')) advanceAct(3);
  }

  // Player Timers & Silky Frame-Rate Independent Velocity Smoothing
  if (player.fireCd > 0) player.fireCd -= simDt;
  if (player.bladeCd > 0) player.bladeCd = Math.max(0, player.bladeCd - simDt);
  if (player.bladeSwing > 0) player.bladeSwing = Math.max(0, player.bladeSwing - simDt);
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
  if (player.frenzyTime > 0) player.frenzyTime = Math.max(0, player.frenzyTime - simDt);
  if (player.webSlow > 0) player.webSlow = Math.max(0, player.webSlow - simDt);

  // Aegis Vanguard: Auto-regenerating Personal Energy Shield (recharges after 6s without taking damage)
  if (player.maxShield > 0 && !player.noShieldRegen && player.shield < player.maxShield) {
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
      // Decoy self-destructs: flashbang blinds nearby enemies
      Vfx.addBurst(hologram.x, hologram.y, '#00e5ff', 18, 260);
      Vfx.addShockwave(hologram.x, hologram.y, 170, '#e0f7ff', { lineWidth: 6, life: 0.34 });
      Vfx.addExplosionGlow(hologram.x, hologram.y, '#ffffff', 170, 0.3);
      for (const be of enemies) {
        if (be.dying || be._killed || be.type === 'boss') continue;
        if (Math.hypot(be.x - hologram.x, be.y - hologram.y) < 170 + be.r) {
          be.blind = 2.5; be.blindedOnce = true;
          be.blindAng = Math.random() * Math.PI * 2;
        }
      }
      Vfx.addText(hologram.x, hologram.y - 34, '💥 誘餌自爆致盲！', '#e0f7ff', 14);
      hologram = null;
    }
  }

  // Ghost Sniper: Hunter's Mark every 4s on highest-HP target
  if (player.classId === 'sniper' && !bossKillSeq) {
    huntTimer -= simDt;
    if (huntTimer <= 0) { huntTimer = getPlayerClass().huntMarkInterval || 4.0; applyHuntMark(); }
  }
  // Inferno Berserker: close-kill stack decay
  if (player.killStacks > 0) {
    player.stackTimer -= simDt;
    if (player.stackTimer <= 0) { player.killStacks = 0; player.stackTimer = 0; }
  }
  // Aegis Tactician: Orbital laser strikes
  if (orbitalCd > 0) orbitalCd = Math.max(0, orbitalCd - simDt);
  for (let oi = orbitalStrikes.length - 1; oi >= 0; oi--) {
    const os = orbitalStrikes[oi];
    os.t -= simDt;
    if (os.t <= 0) {
      Vfx.addBeam(os.x, os.y - 560, os.x, os.y, '#6ee7b7', 16, 0.28);
      Vfx.addExplosionGlow(os.x, os.y, '#34d399', os.r * 1.4, 0.3);
      Vfx.addShake(6);
      explodeAt(os.x, os.y, os.r, os.dmg, -1, 'orbital', 1.8, 'volt');
      orbitalStrikes.splice(oi, 1);
      player.orbitalHits = (player.orbitalHits || 0) + 1;
    }
  }

  if (player.dashTime > 0) {
    player.dashTime -= simDt;
    if (player.dashTime <= 0 && player.classId === 'berserker') {
      // Flame Meteor impact at dash end
      player.meteors = (player.meteors || 0) + 1;
      Vfx.addShockwave(player.x, player.y, 120, '#ff6d00', { lineWidth: 7, life: 0.32 });
      Vfx.addExplosionGlow(player.x, player.y, '#ff5722', 130, 0.3);
      Vfx.addShake(5);
      explodeAt(player.x, player.y, 115, 110 * getDmgMult(), -1, 'dash', 2.0, 'fire');
    }
    player.afterimages.push({ x: player.x, y: player.y, life: 0.16 });
    // Inferno Berserker: Flame Ram dash collides & scorches enemies in path
    if (player.classId === 'berserker' && !bossKillSeq) {
      for (const e of [...enemies]) {
        if (e.dying || (player.dashHitSet && player.dashHitSet.has(e))) continue;
        if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r + 22) {
          if (player.dashHitSet) player.dashHitSet.add(e);
          const ramDmg = 95 * getDmgMult();
          damageEnemy(e, ramDmg, -1, 'dash', 2.0, e.x, e.y, 'fire');
          Vfx.addBurst(e.x, e.y, '#ff5722', 10, 220);
          Vfx.addText(e.x, e.y - 30, '🔥 烈焰撞擊!', '#ff9100', 15);
          if (e.type !== 'boss' && e.type !== 'miniboss') {
            const ka = Math.atan2(e.y - player.y, e.x - player.x);
            moveWithWallSlide(e, Math.cos(ka) * 40, Math.sin(ka) * 40);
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
    const spd = 278 * getPlayerClass().spdMult * (1 + getRampBonus()) * (1 + save.upg.spd * 0.06 + getStyle().spd + getBountyBonus().spd)
      * (player.berserk > 0 ? 1.25 : 1)
      * (player.frenzyTime > 0 ? 1.2 : 1)
      * (player.ovTime > 0 ? 1.12 : 1)
      * (hasAffix('turbo') ? 1.3 : 1)
      * (player.webSlow > 0 ? 0.48 : 1);
    const smooth = 1 - Math.exp(-18 * rawDt);
    player.vx += (mx * spd - player.vx) * smooth;
    player.vy += (my * spd - player.vy) * smooth;
  }
  moveWithWallSlide(player, player.vx * simDt, player.vy * simDt);

  if (gameMode === 'endless' && Math.floor(runTime) >= 180) {
    recordBountyProgress('endlessSurvive', Math.floor(runTime), 'max', false);
  }

  // Tactical Drone Update (Vulcan / Medic / Aegis + 4s Skill Synergy Overload)
  if (droneState) {
    if (droneState.overloadTimer > 0) {
      droneState.overloadTimer = Math.max(0, droneState.overloadTimer - simDt);
    }
    const isOverloaded = droneState.overloadTimer > 0;
    const orbitAng = runTime * (isOverloaded ? 3.8 : 2.2);
    const tx = player.x + Math.cos(orbitAng) * 44;
    const ty = player.y - 12 + Math.sin(orbitAng) * 34;
    const dLerp = 1 - Math.exp(-10 * rawDt);
    droneState.x += (tx - droneState.x) * dLerp;
    droneState.y += (ty - droneState.y) * dLerp;

    if (droneState.id === 'vulcan') {
      if (droneState.muzzle > 0) droneState.muzzle -= simDt;
      droneState.fireCd -= simDt;
      const dtgt = findNearestEnemy(560);
      if (dtgt) {
        droneState.ang = Math.atan2(dtgt.y - droneState.y, dtgt.x - droneState.x);
        if (!bossKillSeq && droneState.fireCd <= 0 && bullets.length < 142) {
          const baseCd = Math.max(0.16, 0.38 - (droneState.lv - 1) * 0.045);
          droneState.fireCd = isOverloaded ? baseCd * 0.5 : baseCd;
          droneState.muzzle = 0.05;
          const dDmg = (12 + (droneState.lv - 1) * 5) * getDmgMult() * (isOverloaded ? 1.15 : 1);
          const shots = (droneState.lv >= 4 ? 2 : 1) + (isOverloaded ? 1 : 0);
          for (let s = 0; s < shots; s++) {
            if (bullets.length >= MAX_BULLETS) break;
            const spreadOffset = shots > 1 ? ((s - (shots - 1) / 2) * 0.09) : 0;
            const a = droneState.ang + spreadOffset;
            bullets.push({
              x: droneState.x + Math.cos(a) * 12, y: droneState.y + Math.sin(a) * 12,
              vx: Math.cos(a) * (isOverloaded ? 960 : 860), vy: Math.sin(a) * (isOverloaded ? 960 : 860),
              dmg: dDmg, col: isOverloaded ? '#ffe600' : '#ffab40', wId: -1, elem: 'fire', src: 'drone', ov: isOverloaded,
              r: isOverloaded ? 4.8 : 4, life: 0.72, pierce: 0, bounces: 0, blast: 0, slow: 0, pool: false, bfg: false, kb: 0,
              hitSet: new Set()
            });
          }
        }
      }
    } else if (droneState.id === 'medic') {
      droneState.cd -= simDt;
      if (droneState.cd <= 0) {
        droneState.cd = droneState.cdMax;
        const healVal = 24 + (droneState.lv - 1) * 6;
        pushPickup({ x: droneState.x, y: droneState.y + 8, type: 'hp', val: healVal, life: 18 });
        Vfx.addBurst(droneState.x, droneState.y, '#4ade80', 10, 140);
        Vfx.addText(droneState.x, droneState.y - 22, '💚 奈米補血球!', '#4ade80', 13);
      }
      if (isOverloaded) {
        droneState.overloadPulseCd -= simDt;
        if (droneState.overloadPulseCd <= 0) {
          droneState.overloadPulseCd = 0.5;
          const auraHeal = Math.round(5 + droneState.lv * 2);
          const beforeHp = player.hp;
          player.hp = Math.min(player.maxHp, player.hp + auraHeal);
          Vfx.addBurst(player.x, player.y - 8, '#4ade80', 6, 110);
          if (player.hp > beforeHp) {
            Vfx.addText(player.x, player.y - 34, `+${Math.round(player.hp - beforeHp)} 💚`, '#4ade80', 12);
          }
        }
      }
    } else if (droneState.id === 'aegis') {
      if (!droneState.shieldReady) {
        droneState.cd -= simDt;
        if (droneState.cd <= 0) {
          droneState.cd = 0;
          droneState.shieldReady = true;
          Vfx.addShockwave(player.x, player.y, 70, '#00e5ff', { lineWidth: 3.5, life: 0.28 });
          Vfx.addText(player.x, player.y - 34, '🛡️ 電磁護盾就緒!', '#00e5ff', 13);
        }
      }
      if (isOverloaded) {
        droneState.overloadPulseCd -= simDt;
        if (droneState.overloadPulseCd <= 0) {
          droneState.overloadPulseCd = 0.85;
          fireAegisEmpWave();
        }
      }
    }
  }

  // Aegis Tactician: Prism sub-drone (light-prism bolts, shares overload timer)
  if (droneState2) {
    const d2 = droneState2;
    if (d2.overloadTimer > 0) d2.overloadTimer = Math.max(0, d2.overloadTimer - simDt);
    const ov2 = d2.overloadTimer > 0;
    const oa2 = runTime * (ov2 ? 3.8 : 2.2) + Math.PI;
    const l2 = 1 - Math.exp(-10 * rawDt);
    d2.x += (player.x + Math.cos(oa2) * 44 - d2.x) * l2;
    d2.y += (player.y - 12 + Math.sin(oa2) * 34 - d2.y) * l2;
    if (d2.muzzle > 0) d2.muzzle -= simDt;
    d2.fireCd -= simDt;
    const t2 = findNearestEnemy(560);
    if (t2) {
      d2.ang = Math.atan2(t2.y - d2.y, t2.x - d2.x);
      if (!bossKillSeq && d2.fireCd <= 0 && bullets.length < 142) {
        d2.fireCd = ov2 ? 0.26 : 0.55;
        d2.muzzle = 0.06;
        d2.shots = (d2.shots || 0) + 1;
        for (const off of (ov2 ? [-0.14, 0, 0.14] : [0])) {
          const a = d2.ang + off;
          bullets.push({
            x: d2.x + Math.cos(a) * 12, y: d2.y + Math.sin(a) * 12,
            vx: Math.cos(a) * 880, vy: Math.sin(a) * 880,
            dmg: 11 * getDmgMult() * (ov2 ? 1.2 : 1), col: '#a7f3d0', wId: -1, elem: 'volt', src: 'drone', ov: ov2,
            r: 4.5, life: 0.7, pierce: ov2 ? 2 : 1, bounces: 0, blast: 0, slow: 0, pool: false, bfg: false, kb: 0,
            hitSet: new Set()
          });
        }
      }
    }
  }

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

  const curWeaponObj = WEAPONS[player.wIdx] || WEAPONS[0];
  const wantFire = !bossKillSeq && (firing || mouse.down || keys.Space || (autoFire && target));
  if (wantFire && player.fireCd <= 0) firePrimary();
  if (!curWeaponObj.spinup) {
    player.gatlingSpin = 0;
  } else if (!wantFire) {
    player.gatlingSpin = Math.max(0, (player.gatlingSpin || 0) - simDt * 0.85);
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
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r) {
        b.hitSet.add(e);
        if (b.slow) e.slow = Math.max(e.slow || 0, b.slow);
        if (b.kb && e.type !== 'boss' && e.type !== 'miniboss') {
          const a = Math.atan2(e.y - b.y, e.x - b.x);
          moveWithWallSlide(e, Math.cos(a) * b.kb * 0.14, Math.sin(a) * b.kb * 0.14);
        }
        const bShieldMult = b.shieldMult || (b.src === 'sub1' ? 1.8 : 1.0);
        damageEnemy(e, b.dmg, b.wId, b.src, bShieldMult, b.x, b.y, b.elem, b.extraCrit || 0, Boolean(b.ignoreBlock));
        if (e.huntMark && b.src === 'pri' && b.pierce < 1) b.pierce = 1;
        Vfx.addBurst(b.x, b.y, b.col, 3, 120);
        if (b.gravityCannon) spawnSpatialCollapse(b, e.x, e.y);
        if (b.blast) {
          explodeAt(b.x, b.y, b.blast, b.dmg * 0.65, b.wId, b.src, bShieldMult, b.elem);
          if (b.awk === 'corrosiveNova') Vfx.addShockwave(b.x, b.y, b.blast, '#a3e635', { lineWidth: 5, life: 0.28 });
          else if (b.awk === 'binaryCollapse') Vfx.addShockwave(b.x, b.y, b.blast, '#f0abfc', { lineWidth: 5.5, life: 0.3 });
        }
        if (b.sniperBlast) explodeAt(b.x, b.y, b.sniperBlast, b.dmg * 0.55, b.wId, b.src, 1.8, 'volt');
        if (b.cluster) spawnClusterSubmunitions(b.x, b.y, b.dmg, b.wId);
        if (b.pool) pushZone({ x: b.x, y: b.y, r: b.poolR || (b.ov ? 110 : 68), dmg: b.dmg * (b.poolDmgMult || 0.55), life: b.poolLife || 3.2, tick: 0, hostile: false, elem: 'toxic' });
        if (b.firePool) pushZone({ x: b.x, y: b.y, r: b.blast ? 86 : 52, dmg: b.dmg * 0.45, life: 3.0, tick: 0, hostile: false, elem: 'fire' });

        // Frost Shatter (Weapon 2 Branch A): burst 3 ice shards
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

        // Chain Arc (Weapon 6 Branch A): jump lightning to up to 3 nearby enemies
        if (b.chainArc > 0) {
          let prev = e;
          const chained = new Set([e]);
          for (let cIdx = 0; cIdx < b.chainArc; cIdx++) {
            const nxt = enemies.find(ne => !ne.dying && !chained.has(ne) && Math.hypot(ne.x - prev.x, ne.y - prev.y) < 230);
            if (!nxt) break;
            chained.add(nxt);
            Vfx.addBeam(prev.x, prev.y - 10, nxt.x, nxt.y - 10, '#00e5ff', 6, 0.16);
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

  // Inferno Berserker: Crimson Plasma Greatblade Waves (damage enemies & slice enemy bullets)
  for (let i = slashWaves.length - 1; i >= 0; i--) {
    const sw = slashWaves[i];
    sw.x += sw.vx * simDt;
    sw.y += sw.vy * simDt;
    sw.life -= simDt;
    // Slice enemy bullets in wave radius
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
        // Crimson blade converts sliced bullets into personal shield
        if (sw.convert && player && player.maxShield > 0) {
          player.shield = Math.min(player.maxShield, player.shield + Math.max(3, (eb.dmg || 10) * 0.8));
          player.slicedConverted = (player.slicedConverted || 0) + 1;
        }
      }
    }
    // Damage enemies in wave radius (once per wave)
    for (const e of [...enemies]) {
      if (e.dying || sw.hitSet.has(e)) continue;
      if (inArc(e.x, e.y, e.r)) {
        sw.hitSet.add(e);
        damageEnemy(e, sw.dmg, -1, 'blade', 1.6, sw.x, sw.y, 'fire');
        Vfx.addBurst(e.x, e.y, '#ff1744', 5, 160);
      }
    }
    // Damage boss constructs, barrels, and supply crates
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
    if (z.tick <= 0) {
      z.tick = 0.3;
      if (z.hostile) {
        if (Math.hypot(player.x - z.x, player.y - z.y) < z.r && player.invuln <= 0) hitPlayer(12);
      } else {
        const zElem = z.elem || 'toxic';
        const zWId = zElem === 'fire' ? 0 : zElem === 'ice' ? 11 : 3;
        for (const e of [...enemies]) {
          if (!e.dying && Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r) {
            if (zElem === 'ice') e.slow = Math.max(e.slow || 0, 1.8);
            damageEnemy(e, z.dmg, zWId, 'pri', 1.0, null, null, zElem);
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
  if (player.afterimages.length > MAX_AFTERIMAGES) player.afterimages.splice(0, player.afterimages.length - MAX_AFTERIMAGES);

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
      if (player.dashTime > 0 || bossKillSeq || bossKillLocked) return;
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

    const spd = e.spd * (e.slow > 0 ? 0.5 : 1);
    const aimTarget = (hologram && e.type !== 'golden') ? hologram : player;
    const dx = aimTarget.x - e.x, dy = aimTarget.y - e.y, d = Math.max(0.001, Math.hypot(dx, dy));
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
    const distToPlayer = Math.hypot(player.x - e.x, player.y - e.y);
    if (distToPlayer < e.r + player.r && player.invuln <= 0 && e.type !== 'golden') hitPlayer(e.type === 'boss' ? 24 : e.type === 'bomber' ? 22 : 14);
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
        player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.05);
        player.ultCd = Math.max(0, player.ultCd - 2.0);
      }
    } else if (d < b.r + player.r && player.invuln <= 0) {
      hitPlayer(b.dmg);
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
        Vfx.addText(player.x, player.y - 22, `+${p.val} HP`, '#4ade80', 13);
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
  document.getElementById('hpFill').style.width = (player.hp / Math.max(1, player.maxHp) * 100) + '%';
  document.getElementById('hpTxt').textContent = Math.ceil(player.hp);
  const shRow = document.getElementById('hudShieldRow');
  if (shRow) {
    const hasSh = player.maxShield > 0 && (player.classId !== 'berserker' || player.shield > 0);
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
  document.getElementById('ovFill').style.width = (player.ovTime / 5.0 * 100) + '%';
  document.getElementById('ovTxt').textContent = player.ovTime > 0 ? `${player.ovTime.toFixed(1)}s` : '待命';
  document.getElementById('qdBuff').classList.toggle('hidden', player.quickDrawTimer <= 0);
  if (player.quickDrawTimer > 0) {
    const qdPct = Math.round((0.35 + getPlayerClass().quickDrawExtra) * 100);
    document.getElementById('qdBuff').textContent = `⚡ 快拔 +${qdPct}% (${player.quickDrawTimer.toFixed(1)}s)`;
  }

  const fEl = document.getElementById('frenzyBuff');
  if (fEl) {
    fEl.classList.toggle('hidden', player.frenzyTime <= 0);
    if (player.frenzyTime > 0) fEl.textContent = `🔥 狂暴無限火力 (${player.frenzyTime.toFixed(1)}s)`;
  }

  const dEl = document.getElementById('droneHud');
  if (dEl) {
    dEl.classList.toggle('hidden', !droneState);
    if (droneState) {
      const ov = droneState.overloadTimer > 0;
      dEl.classList.toggle('overload', ov);
      if (ov) {
        const t = droneState.overloadTimer.toFixed(1);
        if (droneState.id === 'vulcan') dEl.textContent = `⚡ 火神狂暴超載 ${t}s`;
        else if (droneState.id === 'medic') dEl.textContent = `💚 持續回血光環 ${t}s`;
        else if (droneState.id === 'aegis') dEl.textContent = `🛡️ 電磁衝擊波 ${t}s`;
      } else {
        if (droneState.id === 'vulcan') dEl.textContent = `🔫 火神僚機 Lv.${droneState.lv}`;
        else if (droneState.id === 'medic') dEl.textContent = `💚 醫療補球 ${Math.max(0, droneState.cd).toFixed(1)}s`;
        else if (droneState.id === 'aegis') dEl.textContent = droneState.shieldReady ? `🛡️ 電磁護盾就緒` : `🛡️ 護盾充能 ${Math.max(0, droneState.cd).toFixed(1)}s`;
      }
      if (droneState2) dEl.textContent += ' ＋ 💎光稜子機';
    }
  }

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

const drawSlayer = (p) => {
  drawPlayerMech(ctx, p, {
    classId: p.classId || save.playerClass,
    armorTier: save.upg.tier,
    weaponCol: (WEAPONS[p.wIdx] && WEAPONS[p.wIdx].col) || '#ff6d3d',
    runTime,
    droneState
  });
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
      if ((e.resonance || 0) > 0 || (e.vulnTimer || 0) > 0) {
        const pct = (e.vulnTimer || 0) > 0 ? Math.min(1, e.vulnTimer / 4) : Math.min(1, (e.resonance || 0) / Math.max(1, e.resonanceMax || 55));
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(e.x - 15, e.y - e.r - 13, 30, 2.5);
        ctx.fillStyle = (e.vulnTimer || 0) > 0 ? '#ffab40' : '#f59e0b';
        ctx.fillRect(e.x - 15, e.y - e.r - 13, 30 * pct, 2.5);
      }
    }
  }
  if ((e.vulnTimer || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,171,64,0.85)';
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
  ctx.translate(-cam.x + shakeX, -cam.y + shakeY);
  ctx.fillStyle = floorPattern || stageObj.pal[0]; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.strokeStyle = stageObj.pal[2]; ctx.lineWidth = 6; ctx.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);

  Vfx.renderDecals(ctx);
  for (const z of zones) {
    ctx.fillStyle = z.hostile ? 'rgba(255,60,0,0.28)'
      : z.elem === 'fire' ? 'rgba(255,95,20,0.32)'
      : z.elem === 'ice' ? 'rgba(56,189,248,0.26)'
      : 'rgba(118,255,3,0.26)';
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

  for (const m of mines) {
    const frac = Math.max(0.05, Math.min(1, 1 - m.t / Math.max(0.1, m.maxT || 1)));
    if (m.kind === 'singularity') {
      ctx.fillStyle = 'rgba(168,85,247,0.14)';
      ctx.beginPath(); safeArc(ctx, m.x, m.y, (m.pullR || 260) * (1 - frac * 0.35)); ctx.fill();
      ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2.5;
      ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * (1.05 - frac * 0.65)); ctx.stroke();
      ctx.fillStyle = '#140624'; ctx.beginPath(); safeArc(ctx, m.x, m.y, 16 + Math.sin(runTime * 22) * 3); ctx.fill();
      ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 3;
      ctx.beginPath(); safeArc(ctx, m.x, m.y, 20 + Math.sin(runTime * 18) * 2); ctx.stroke();
    } else if (m.kind === 'collapse') {
      ctx.fillStyle = 'rgba(139,92,246,0.18)';
      ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * (1 - frac * 0.55)); ctx.fill();
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
      ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * (1 - frac * 0.72)); ctx.stroke();
      ctx.fillStyle = '#e879f9'; ctx.beginPath(); safeArc(ctx, m.x, m.y, 10 + frac * 6); ctx.fill();
    } else {
      ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, m.x, m.y, 9); ctx.fill();
      ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 2; ctx.beginPath(); safeArc(ctx, m.x, m.y, m.r * frac); ctx.stroke();
    }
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
    ...enemies.map(e => ({ y: e.y, fn: () => drawEnemy(e) })),
    { y: player.y, fn: () => drawSlayer(player) }
  ];
  if (hologram) drawList.push({ y: hologram.y, fn: () => drawHologramDecoy(ctx, hologram, runTime) });
  if (droneState) drawList.push({ y: droneState.y + 1, fn: () => drawDrone(droneState) });
  if (droneState2) drawList.push({ y: droneState2.y + 1, fn: () => drawPrismDrone(droneState2) });
  for (const e of enemies) if (e.huntMark && !e.dying) drawList.push({ y: e.y + 2, fn: () => drawHuntMark(e) });
  for (const os of orbitalStrikes) drawList.push({ y: os.y, fn: () => drawOrbitalWarning(os) });
  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) item.fn();
  renderBossConstructs(ctx, boss, runTime);

  Vfx.renderBeams(ctx);
  for (const sw of slashWaves) drawSlashWave(ctx, sw);

  for (const b of bullets) {
    if (b.bladeWave) {
      const ang = Math.atan2(b.vy, b.vx);
      const rad = Math.max(22, b.r * 2.1);
      ctx.save();
      ctx.translate(b.x, b.y - 10);
      ctx.rotate(ang);
      ctx.strokeStyle = b.col;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath(); safeArc(ctx, -rad * 0.28, 0, rad, -0.95, 0.95); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath(); safeArc(ctx, -rad * 0.24, 0, rad * 0.95, -0.78, 0.78); ctx.stroke();
      ctx.restore();
    } else if (b.gravityCannon) {
      const pulse = Math.sin(runTime * 18) * 2.5;
      ctx.strokeStyle = 'rgba(168,85,247,0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r + 12 + pulse); ctx.stroke();
      ctx.fillStyle = '#1e1038';
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r * 0.72); ctx.stroke();
    } else {
      ctx.fillStyle = b.col; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill();
    }
  }
  for (const b of eBullets) {
    if (b.shape === 'bat') {
      ctx.save();
      ctx.translate(b.x, b.y - 10);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = b.col;
      ctx.beginPath();
      ctx.moveTo(b.r * 1.2, 0);
      ctx.lineTo(-b.r * 0.4, -b.r * 1.35);
      ctx.lineTo(-b.r * 0.1, 0);
      ctx.lineTo(-b.r * 0.4, b.r * 1.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (b.lifesteal) {
      ctx.fillStyle = b.col;
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r + Math.sin(runTime * 16) * 1.5); ctx.fill();
      ctx.fillStyle = '#ffe4e6';
      ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r * 0.45); ctx.fill();
    } else {
      ctx.fillStyle = b.col; ctx.beginPath(); safeArc(ctx, b.x, b.y - 10, b.r); ctx.fill();
    }
  }

  // Dynamic Additive Lighting Layer (lighter blend mode) + Expanding Shockwaves
  const highLighting = !save.settings || save.settings.dynamicLighting !== false;
  if (highLighting) {
    Vfx.renderDynamicLighting(ctx, cam, W, H, {
      stageObj, player, bullets, eBullets, zones, altar, supplyCrates,
      activeEvent, mines, pickups, pillars, boss, bossKillSeq, runTime,
      hologram, slashWaves
    });
  }
  Vfx.renderShockwaves(ctx);
  Vfx.renderParticlesAndTexts(ctx);
  ctx.restore();

  // Dynamic Environmental Vignette + 8-Stage Ambient Particles (skipped in Power-Saving Mode)
  if (highLighting) {
    Vfx.renderEnvironmentLayer(ctx, W, H, stageObj.theme, runTime);
  }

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
      <div style="font-size:11px;color:#e5d8d0;margin-top:3px">${cls.tags.join(' ｜ ')}</div>
      <div style="font-size:11px;color:var(--muted);margin-top:3px">${cls.desc}</div>
    `;
  }

  const wEl = document.getElementById('pauseWeapon');
  if (wEl && player) {
    const w = WEAPONS[player.wIdx] || WEAPONS[0];
    const lv = getWeaponLv(w.id);
    const br = getWeaponBranch(w.id);
    const awkInfo = br && WEAPON_AWAKENINGS[w.id] && WEAPON_AWAKENINGS[w.id][br];
    const unlockedAwk = WEAPONS.filter(item => getWeaponLv(item.id) >= WEAPON_MAX_LV).map(item => {
      const b = getWeaponBranch(item.id);
      const info = WEAPON_AWAKENINGS[item.id][b];
      return `${ELEM_META[item.elem].ico}${item.short}[${b}:${info.name}]`;
    });
    const sub1 = getSub1Def();
    const sub2 = getSub2Def();
    wEl.innerHTML = `
      <div><b>${ELEM_META[w.elem].ico} ${w.name}</b>（Lv.${lv}/${WEAPON_MAX_LV} ｜ 基礎傷害 +${lv * 10}%）</div>
      ${awkInfo
        ? `<div style="color:#ffe082;margin-top:3px">★ 覺醒分支 ${br}：<b>${awkInfo.name}</b> — ${awkInfo.desc}</div>`
        : `<div style="color:var(--muted);margin-top:3px">尚未達滿級（滿級 Lv.5 解鎖 A / B 雙分支覺醒改造）</div>`}
      <div style="font-size:11px;color:#7dd3fc;margin-top:4px">副武裝配：<b>#1 ${sub1.ico}${sub1.name}</b> ｜ <b>#2 ${sub2.ico}${sub2.name}</b></div>
      ${unlockedAwk.length > 0 ? `<div style="font-size:11px;color:#c4b5fd;margin-top:4px">已覺醒軍武：${unlockedAwk.join(' ｜ ')}</div>` : ''}
    `;
  }

  const dEl = document.getElementById('pauseDrone');
  if (dEl) {
    if (droneState) {
      dEl.innerHTML = `
        <div><b>${droneState.def.ico} ${droneState.def.name}</b>（Lv.${droneState.lv}/${droneState.def.maxLv}）</div>
        <div style="color:#80f0ff;margin-top:3px">⚡ 連攜超載（#2 / 大絕招觸發）：${droneState.def.overloadDesc}</div>
      `;
    } else {
      dEl.innerHTML = `<div class="pause-empty">尚未裝備戰術無人機（可於大廳軍械庫解鎖並出戰）</div>`;
    }
  }

  const rEl = document.getElementById('pauseRunes');
  if (rEl) {
    const activeRunes = RUNES.filter(r => runRunes[r.id]);
    rEl.innerHTML = activeRunes.length > 0
      ? activeRunes.map(r => `<div class="pause-chip ${r.gold ? 'golden' : ''}"><b>${r.ico} ${r.name}${r.gold ? ' ★' : ''}</b>${r.desc}</div>`).join('')
      : `<div class="pause-empty">本局尚未取得惡魔符文（完成階段或討伐無盡魔王可三選一覺醒）</div>`;
  }

  const aEl = document.getElementById('pauseAffixes');
  if (aEl) {
    const activeAffixes = INFERNO_AFFIXES.filter(a => hasAffix(a.id));
    aEl.innerHTML = activeAffixes.length > 0
      ? activeAffixes.map(a => `<div class="pause-chip"><b>${a.ico} ${a.name}（${a.tag}）</b>${a.desc}</div>`).join('')
      : `<div class="pause-empty">本局未啟用煉獄詞綴（一般標準模式）</div>`;
  }
};

const openPauseModal = () => {
  if (state !== 'play') return;
  state = 'pause';
  joy.active = false; joy.id = null; joy.dx = 0; joy.dy = 0;
  firing = false; mouse.down = false;
  saveNow();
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

const renderClassSelector = () => {
  const grid = document.getElementById('classGrid');
  const hint = document.getElementById('classSelectedHint');
  const curCls = PLAYER_CLASSES.find(c => c.id === save.playerClass) || PLAYER_CLASSES[0];
  if (hint) hint.textContent = `當前：${curCls.ico} ${curCls.name}（${curCls.role}）`;
  if (!grid) return;
  grid.innerHTML = PLAYER_CLASSES.map(c => {
    const isSel = c.id === curCls.id;
    return `<div class="class-card ${isSel ? 'sel' : ''}" data-class="${c.id}" style="--class-col:${c.col}">
      <div>
        <div class="class-top">
          <span class="class-name">${c.ico} ${c.name}</span>
          <span class="class-role">${c.role}</span>
        </div>
        <div class="class-tags" style="margin-top:5px">
          ${c.tags.map(t => `<span class="class-tag">${t}</span>`).join('')}
        </div>
        <div class="class-desc" style="margin-top:5px">${c.desc}</div>
        <div class="class-mastery" style="margin-top:5px">★ 專精：${c.masteryWeapons.map(id => (WEAPONS[id] || {}).short).join('／')}（+25%｜${c.masteryDesc}）</div>
      </div>
      <div class="class-foot">${isSel ? '✅ 出戰中' : '點擊切換出戰'}</div>
    </div>`;
  }).join('');
  grid.querySelectorAll('.class-card').forEach(el => el.onclick = () => {
    const nextId = el.dataset.class;
    if (!PLAYER_CLASSES.some(c => c.id === nextId)) return;
    if (save.playerClass !== nextId) {
      save.playerClass = nextId;
      saveNow();
      AudioSys.sfx('swap');
      const chosen = PLAYER_CLASSES.find(c => c.id === nextId);
      renderHub();
      renderArmory();
      toast(`已切換出戰職業：${chosen.ico} ${chosen.name}！`);
    }
  });
};

const renderHub = () => {
  document.getElementById('hubCoins').textContent = save.coins;
  document.getElementById('hubTier').textContent = `MK-${save.upg.tier + 1}`;
  const curCls = PLAYER_CLASSES.find(c => c.id === save.playerClass) || PLAYER_CLASSES[0];
  const hubClsEl = document.getElementById('hubClass');
  if (hubClsEl) hubClsEl.textContent = `${curCls.ico} ${curCls.name}`;
  const eqDrone = getEquippedDrone();
  const hubDroneEl = document.getElementById('hubDrone');
  if (hubDroneEl) hubDroneEl.textContent = eqDrone ? `${eqDrone.def.ico} ${eqDrone.def.name.slice(0, 4)} Lv.${eqDrone.lv}` : '未裝備';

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

  renderClassSelector();
  applySettingsUI();
  document.getElementById('endlessRecTxt').textContent = `最佳存活時間：${fmtTime(save.endlessBestTime)} ｜ 最高擊殺數：${save.endlessBestKills}`;
  renderAffixes();
  const grid = document.getElementById('stageGrid');
  grid.innerHTML = CHAPTERS.map(ch => {
    const chStages = ch.stageIds.map(id => STAGES[id]).filter(Boolean);
    const cardsHtml = chStages.map(s => {
      const rewardLabel = s.rewardW >= 0 && WEAPONS[s.rewardW] ? WEAPONS[s.rewardW].short : (s.rewardTxt || '🪙 終焉賞金');
      return `
        <div class="stage-card ${s.id === selStage ? 'sel' : ''}" data-id="${s.id}" data-chapter="${ch.id}">
          ${save.cleared[s.id] ? `<span class="s-clear">通關 ${save.cleared[s.id]}</span>` : ''}
          <div class="s-num">STAGE ${String(s.id + 1).padStart(2, '0')}</div>
          <div class="s-name">${s.name}</div>
          <div class="s-boss">BOSS：${s.boss}</div>
          <div class="s-weak">💥 破甲共振 ｜ 獎勵：${rewardLabel}</div>
        </div>`;
    }).join('');
    return `
      <div class="chapter-group" data-chapter="${ch.id}">
        <div class="chapter-head">
          <span class="chapter-title" style="color:${ch.col}">${ch.title}</span>
          <span class="chapter-range">${ch.range}</span>
        </div>
        <div class="chapter-grid">${cardsHtml}</div>
      </div>`;
  }).join('');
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

  // 0. Customizable Subweapon Loadout (#1 Short CD 3-choose-1 & #2 Medium CD 3-choose-1)
  const swGrid = document.getElementById('subWeaponGrid');
  if (swGrid) {
    const curS1 = getSub1Def().id;
    const curS2 = getSub2Def().id;
    const renderSubCol = (slotKey, title, defs, curId) => `
      <div class="subw-col" data-sub-slot="${slotKey}">
        <div class="subw-col-head">${title}</div>
        <div class="subw-grid">
          ${defs.map(d => {
            const sel = d.id === curId;
            return `<div class="subw-card ${sel ? 'sel' : ''}" data-sub-slot="${slotKey}" data-sub-id="${d.id}" style="--sub-col:${d.col}">
              <div class="subw-top">
                <span class="subw-name">${d.ico} ${d.name}</span>
                <span class="subw-tag">${d.tag}</span>
              </div>
              <div class="subw-desc">${d.desc}</div>
              <div class="subw-foot">${sel ? '✅ 已裝配' : '點擊裝配'}</div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    swGrid.innerHTML =
      renderSubCol('sub1', '⚡ #1 短冷卻副武（4s CD ｜ 3 選 1）', SUB1_DEFS, curS1) +
      renderSubCol('sub2', '💥 #2 中冷卻副武（12s CD ｜ 3 選 1 ｜ 觸發無人機超載）', SUB2_DEFS, curS2);

    swGrid.querySelectorAll('.subw-card').forEach(card => card.onclick = () => {
      const slot = card.dataset.subSlot;
      const id = card.dataset.subId;
      if (slot === 'sub1' && SUB1_DEFS.some(x => x.id === id)) {
        save.subWeapons.sub1 = id;
      } else if (slot === 'sub2' && SUB2_DEFS.some(x => x.id === id)) {
        save.subWeapons.sub2 = id;
      } else {
        return;
      }
      saveNow();
      syncSubBtnLabels();
      AudioSys.sfx('swap');
      renderArmory();
      const chosen = (slot === 'sub1' ? SUB1_DEFS : SUB2_DEFS).find(x => x.id === id);
      toast(`已裝配 ${slot === 'sub1' ? '#1' : '#2'} 副武器：${chosen.ico} ${chosen.name}！`);
    });
  }

  // 1. Tactical Drones Section (3-choose-1 active)
  const dGrid = document.getElementById('droneGrid');
  if (dGrid) {
    dGrid.innerHTML = DRONE_DEFS.map(d => {
      const lv = (save.drones && save.drones.levels && save.drones.levels[d.id]) || 0;
      const isEq = save.drones && save.drones.equipped === d.id && lv > 0;
      const maxed = lv >= d.maxLv;
      const cost = lv === 0 ? d.unlockCost : Math.round(d.upgBase * Math.pow(1.45, lv - 1));
      return `<div class="drone-card ${isEq ? 'equipped' : ''}" data-drone="${d.id}">
        <div>
          <h4><span>${d.ico} ${d.name}</span><span>${lv > 0 ? `Lv.${lv}/${d.maxLv}` : '未解鎖'}</span></h4>
          <p>${d.desc}</p>
        </div>
        <div class="drone-actions">
          <button class="btn ${maxed ? 'sec' : 'gold'}" data-drone-upg="${d.id}" ${maxed ? 'disabled' : ''}>
            ${lv === 0 ? `解鎖 🪙${cost}` : maxed ? '已滿級' : `升級 🪙${cost}`}
          </button>
          ${lv > 0 ? `<button class="btn ${isEq ? 'cyan active' : 'sec'}" data-drone-eq="${d.id}">${isEq ? '✅ 已出戰' : '出戰'}</button>` : ''}
        </div>
      </div>`;
    }).join('');

    dGrid.querySelectorAll('button[data-drone-upg]').forEach(btn => btn.onclick = () => {
      const id = btn.dataset.droneUpg;
      const d = DRONE_DEFS.find(x => x.id === id);
      if (!d) return;
      const lv = save.drones.levels[id] || 0;
      const cost = lv === 0 ? d.unlockCost : Math.round(d.upgBase * Math.pow(1.45, lv - 1));
      if (lv >= d.maxLv || save.coins < cost) { toast('魂幣不足！'); return; }
      save.coins -= cost;
      save.drones.levels[id] = lv + 1;
      if (!save.drones.equipped) save.drones.equipped = id;
      saveNow(); AudioSys.sfx('coin'); renderArmory(); renderHub();
      toast(lv === 0 ? `已解鎖並裝備：${d.name}！` : `${d.name} 已升級至 Lv.${lv + 1}！`);
    });

    dGrid.querySelectorAll('button[data-drone-eq]').forEach(btn => btn.onclick = () => {
      const id = btn.dataset.droneEq;
      if ((save.drones.levels[id] || 0) <= 0) return;
      save.drones.equipped = (save.drones.equipped === id) ? null : id;
      saveNow(); AudioSys.sfx('swap'); renderArmory(); renderHub();
    });
  }

  // 2. Main Weapon Upgrades & A / B Awakening Branches (12 Weapons)
  const wGrid = document.getElementById('weaponUpgGrid');
  if (wGrid) {
    const unlocked = getUnlockedWeapons();
    wGrid.innerHTML = WEAPONS.map(w => {
      const isUnl = unlocked.includes(w.id);
      const lv = getWeaponLv(w.id);
      const maxed = lv >= WEAPON_MAX_LV;
      const cost = Math.round((70 + w.id * 15) * Math.pow(1.4, lv));
      const br = getWeaponBranch(w.id);
      const awkPair = WEAPON_AWAKENINGS[w.id];
      const dmgPct = lv * 10;
      const curCls = PLAYER_CLASSES.find(c => c.id === save.playerClass) || PLAYER_CLASSES[0];
      const mast = isMasteryWeapon(curCls, w.id);
      return `<div class="wupg-card ${maxed ? 'awakened' : ''} ${isUnl ? '' : 'locked'} ${mast ? 'mastery' : ''}" data-wcard="${w.id}">
        <div>
          ${mast ? `<div class="mastery-tag" data-mastery="${w.id}">★ 職業專精 +25%</div><div class="mastery-desc">${curCls.name}本命武器：傷害 +25%｜${curCls.masteryDesc}</div>` : ''}
          <div class="wupg-head">
            <span>${ELEM_META[w.elem].ico} ${w.name}</span>
            <span>${isUnl ? (maxed ? '★ 滿級覺醒' : `Lv.${lv}/${WEAPON_MAX_LV}`) : '🔒 未解鎖'}</span>
          </div>
          <div class="wupg-stat">基礎傷害加成：+${dmgPct}% ${maxed ? `｜ 覺醒分支：${br}` : '｜ 滿級解鎖 A / B 覺醒改造'}</div>
        </div>
        ${maxed ? `
          <div class="branch-wrap">
            <button class="branch-btn ${br === 'A' ? 'sel' : ''}" data-w-br="${w.id}:A">
              <div class="b-title">${br === 'A' ? '★ ' : ''}A：${awkPair.A.name}</div>
              <div class="b-desc">${awkPair.A.desc}</div>
            </button>
            <button class="branch-btn ${br === 'B' ? 'sel' : ''}" data-w-br="${w.id}:B">
              <div class="b-title">${br === 'B' ? '★ ' : ''}B：${awkPair.B.name}</div>
              <div class="b-desc">${awkPair.B.desc}</div>
            </button>
          </div>` : `
          <button class="btn ${isUnl ? 'gold' : 'sec'}" data-w-upg="${w.id}" ${isUnl ? '' : 'disabled'}>
            ${isUnl ? `強化至 Lv.${lv + 1} 🪙${cost}` : '通關對應魔王或試玩解鎖'}
          </button>`}
      </div>`;
    }).join('');

    wGrid.querySelectorAll('button[data-w-upg]').forEach(btn => btn.onclick = () => {
      const wId = +btn.dataset.wUpg;
      if (!getUnlockedWeapons().includes(wId)) return;
      const lv = getWeaponLv(wId);
      const cost = Math.round((70 + wId * 15) * Math.pow(1.4, lv));
      if (lv >= WEAPON_MAX_LV || save.coins < cost) { toast('魂幣不足！'); return; }
      save.coins -= cost;
      save.weaponUpg[wId] = lv + 1;
      if (!save.weaponBranch[wId]) save.weaponBranch[wId] = 'A';
      saveNow(); AudioSys.sfx(lv + 1 >= WEAPON_MAX_LV ? 'rune' : 'coin');
      syncCollectionBounties();
      renderArmory(); renderHub();
      if (lv + 1 >= WEAPON_MAX_LV) toast(`★ ${WEAPONS[wId].name} 已達滿級，開放 A / B 覺醒改造！`);
    });

    wGrid.querySelectorAll('button[data-w-br]').forEach(btn => btn.onclick = () => {
      const [wIdStr, br] = btn.dataset.wBr.split(':');
      const wId = +wIdStr;
      if (getWeaponLv(wId) < WEAPON_MAX_LV) return;
      save.weaponBranch[wId] = (br === 'B') ? 'B' : 'A';
      saveNow(); AudioSys.sfx('swap');
      renderArmory();
      const chosen = WEAPON_AWAKENINGS[wId][save.weaponBranch[wId]];
      toast(`${WEAPONS[wId].short} 切換為 ${save.weaponBranch[wId]} 分支：${chosen.name}`);
    });
  }
};

const renderWeaponBar = () => {
  const unlocked = getUnlockedWeapons();
  const bar = document.getElementById('weaponBar');
  bar.innerHTML = WEAPONS.map(w => {
    const isUnl = unlocked.includes(w.id);
    const br = getWeaponBranch(w.id);
    return `<div class="w-slot ${player && player.wIdx === w.id ? 'act' : ''} ${isUnl ? '' : 'locked'}" data-w="${w.id}">
      ${br ? `<span class="w-branch-tag">${br}</span>` : ''}<div>${ELEM_META[w.elem].ico}${w.short}</div></div>`;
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
document.getElementById('btnOpenBounty').onclick = () => { renderBountyGallery(); document.getElementById('bountyOverlay').classList.remove('hidden'); };
document.getElementById('btnCloseBounty').onclick = () => document.getElementById('bountyOverlay').classList.add('hidden');
document.getElementById('btnGiveCoins').onclick = () => { save.coins += 5000; saveNow(); AudioSys.sfx('coin'); renderArmory(); renderHub(); toast('已領取 +5000 試玩魂幣！'); };
document.getElementById('btnUnlockAll').onclick = () => { save.allUnlock = !save.allUnlock; saveNow(); renderArmory(); toast(save.allUnlock ? '已解鎖全部 12 把元素武器！' : '已恢復正常進度'); };
document.getElementById('btnResRetry').onclick = () => startGame(gameMode, selStage);
document.getElementById('btnResHub').onclick = () => { state = 'hub'; document.getElementById('resultOverlay').classList.add('hidden'); document.getElementById('hud').classList.add('hidden'); document.getElementById('hubOverlay').classList.remove('hidden'); renderHub(); };

// Mobile Feel & Graphics Quality Settings bindings (Hub & Pause Modal synced)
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
  state = 'hub';
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('bossWarning').classList.add('hidden');
  document.getElementById('hubOverlay').classList.remove('hidden');
  AudioSys.setTempoBoost(1.0);
  AudioSys.setTrack(0);
  renderHub();
};

const toggleMute = () => {
  const isMuted = AudioSys.toggleMute();
  document.getElementById('btnMute').textContent = isMuted ? '🔇' : '🔊';
  document.getElementById('btnHubMute').textContent = isMuted ? '🔇 靜音' : '🔊 音效';
};
document.getElementById('btnMute').onclick = toggleMute;
document.getElementById('btnHubMute').onclick = toggleMute;
document.getElementById('btnAuto').onclick = (e) => { autoFire = !autoFire; e.target.textContent = autoFire ? '自動:開' : '自動:關'; e.target.classList.toggle('on', autoFire); };
document.getElementById('btnPause').onclick = () => {
  if (state === 'play') openPauseModal();
  else if (state === 'pause') closePauseModal();
};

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
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play') { e.preventDefault(); openPauseModal(); return; }
    if (state === 'pause') { e.preventDefault(); closePauseModal(); return; }
  }
  if (state !== 'play') return;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); doDash(); }
  if (e.code === 'KeyQ') doSub1();
  if (e.code === 'KeyE') doSub2();
  if (e.code === 'KeyR') doUlt();
  if (e.code === 'KeyF') cycleWeapon();
  if (e.code.startsWith('Digit')) {
    const d = +e.code.slice(5);
    const idx = d === 0 ? 9 : d - 1;
    if (getUnlockedWeapons().includes(idx)) switchWeapon(idx);
  }
  if (e.code === 'Minus' && getUnlockedWeapons().includes(10)) switchWeapon(10);
  if (e.code === 'Equal' && getUnlockedWeapons().includes(11)) switchWeapon(11);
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

// Lightweight diagnostic bridge for automated verification suite (zero runtime overhead)
window.__HB_TEST__ = {
  getState: () => ({
    state, gameMode, act, kills, endlessBossKills,
    playerClass: save.playerClass,
    bossKillLocked, stageSettled, hasBossKillSeq: Boolean(bossKillSeq),
    drone: droneState ? { id: droneState.id, lv: droneState.lv, overloadTimer: droneState.overloadTimer } : null,
    bountyBonus: getBountyBonus(),
    settings: { ...save.settings },
    runRunes: { ...runRunes },
    hasHologram: Boolean(hologram),
    hologramLife: hologram ? hologram.life : 0,
    slashWaveCount: slashWaves.length,
    drone2: droneState2 ? { id: droneState2.id, overloadTimer: droneState2.overloadTimer, shots: droneState2.shots || 0 } : null,
    droneCount: (droneState ? 1 : 0) + (droneState2 ? 1 : 0),
    orbitalStrikes: orbitalStrikes.length,
    player: player ? {
      x: player.x, y: player.y, r: player.r, hp: player.hp, maxHp: player.maxHp,
      classId: player.classId, shield: player.shield, maxShield: player.maxShield,
      shieldDelay: player.shieldDelay, shieldRecharging: player.shieldRecharging,
      wIdx: player.wIdx, killStacks: player.killStacks || 0, rampBonus: getRampBonus(),
      meteors: player.meteors || 0, orbitalHits: player.orbitalHits || 0, reflects: player.reflects || 0
    } : null,
    pillars: pillars.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h })),
    counts: { bullets: bullets.length, eBullets: eBullets.length, zones: zones.length, pickups: pickups.length, enemies: enemies.length, slashWaves: slashWaves.length }
  }),
  simulateClassTest: (classId) => {
    if (!player || player.classId !== classId) return null;
    if (classId === 'sniper') {
      enemies = []; eBullets = [];
      player.x = WORLD_W / 2; player.y = WORLD_H - 180;
      player.vx = 0; player.vy = 0;
      player.ang = 0;
      player.dashCd = 0;
      const startX = player.x, startY = player.y;
      doDash();
      const hasDecoyImmediate = Boolean(hologram);
      const decoyLifeImmediate = hologram ? hologram.life : 0;
      for (let i = 0; i < 6; i++) update(0.04);
      const dashDist = Math.hypot(player.x - startX, player.y - startY);
      return { classId, hasDecoyImmediate, decoyLifeImmediate, dashDist, maxHp: player.maxHp };
    }
    if (classId === 'berserker') {
      enemies = [];
      slashWaves = [];
      player.x = WORLD_W / 2; player.y = WORLD_H - 180;
      player.vx = 0; player.vy = 0;
      player.bladeCd = 0;
      player.fireCd = 0;
      player.ang = 0;
      eBullets = [
        { x: player.x + 56, y: player.y, vx: -60, vy: 0, r: 6, dmg: 10, col: '#ff5252', life: 3 }
      ];
      firePrimary();
      const wavesSpawned = slashWaves.length;
      player.shield = 0;
      update(0.05);
      const eBulletsAfterSlash = eBullets.length;
      const shieldGained = player.shield;
      // Test Flame Ram dash damaging enemy in front
      enemies = [];
      spawnEnemy('shield', Math.min(WORLD_W - 80, player.x + 65), player.y);
      const dummy = enemies[enemies.length - 1];
      const dummyHpBefore = dummy.hp;
      player.dashCd = 0;
      player.ang = 0;
      const meteorsBefore = player.meteors || 0;
      doDash();
      for (let i = 0; i < 6; i++) update(0.04);
      return {
        classId, wavesSpawned, eBulletsAfterSlash, shieldGained, meteorFired: (player.meteors || 0) > meteorsBefore,
        rammedEnemy: dummy.hp < dummyHpBefore,
        maxHp: player.maxHp
      };
    }
    if (classId === 'vanguard') {
      const maxSh = player.maxShield;
      if (droneState && droneState.id === 'aegis') droneState.shieldReady = false;
      enemies = []; eBullets = []; spawnTimer = 99;
      spawnEnemy('shield', Math.min(WORLD_W - 80, player.x + 120), player.y);
      const refTarget = enemies[enemies.length - 1];
      if (refTarget) { refTarget.hp = 5000; refTarget.maxHp = 5000; refTarget.stunMob = 30; }
      player.reflects = 0;
      player.invuln = 0;
      const hpBefore = player.hp;
      const shBefore = player.shield;
      hitPlayer(25);
      const shAfterHit = player.shield;
      const hpAfterHit = player.hp;
      const delayAfterHit = player.shieldDelay;
      // Advance 6.5s without taking damage to verify auto-regeneration
      enemies = []; eBullets = []; spawnTimer = 99;
      player.invuln = 10;
      for (let i = 0; i < 140; i++) update(0.05);
      const shAfterRegen = player.shield;
      // Verify drone overload duration +50% (6.0s)
      save.drones.levels.vulcan = Math.max(1, save.drones.levels.vulcan || 0);
      save.drones.equipped = 'vulcan';
      initDroneForRun();
      triggerDroneOverload();
      const ovDur = droneState ? droneState.overloadTimer : 0;
      const ov2 = droneState2 ? droneState2.overloadTimer : 0;
      return {
        classId, maxHp: player.maxHp, maxSh, shBefore, shAfterHit,
        hpBefore, hpAfterHit, delayAfterHit, shAfterRegen, ovDur, ov2, droneCount: (droneState ? 1 : 0) + (droneState2 ? 1 : 0), reflected: player.reflects || 0
      };
    }
    return null;
  },
  // v6.3: Weapon Mastery probe (fires one volley and reports damage / projectile ratios vs non-mastery baseline)
  masteryProbe: (wId) => {
    if (!player) return null;
    const w = WEAPONS[wId];
    const keepLv = save.weaponUpg[wId];
    save.weaponUpg[wId] = 0;
    bullets = []; player.wIdx = wId; player.fireCd = 0; player.quickDrawTimer = 0; player.ovTime = 0; player.frenzyTime = 0;
    player.killStacks = 0;
    firePrimary();
    const b = bullets[0];
    const cls = getPlayerClass();
    const expected = w.dmg * getDmgMult();
    const out = {
      wId, mastery: isMastery(wId),
      dmgRatio: b ? b.dmg / expected : 0,
      spdRatio: b ? Math.hypot(b.vx, b.vy) / (w.spd * cls.projSpdMult) : 0,
      rangeRatio: b ? (b.life * Math.hypot(b.vx, b.vy)) / (w.range * cls.rangeMult) : 0,
      elemMult: getElemComboMult()
    };
    save.weaponUpg[wId] = keepLv;
    bullets = [];
    return out;
  },
  // v6.3: Ghost Sniper Hunter's Mark probe: marked target takes guaranteed crit and bullet pierces through to the enemy behind
  huntMarkProbe: () => {
    if (!player || player.classId !== 'sniper') return null;
    enemies = []; eBullets = []; bullets = []; spawnTimer = 99; bossKillSeq = null;
    player.invuln = 99; player.hp = player.maxHp; player.vx = 0; player.vy = 0;
    player.x = WORLD_W / 2; player.y = WORLD_H - 180; player.ang = 0;
    spawnEnemy('shield', player.x + 150, player.y);
    spawnEnemy('shield', player.x + 270, player.y);
    const A = enemies[enemies.length - 2], B = enemies[enemies.length - 1];
    for (const en of [A, B]) { en.hp = 99999; en.maxHp = 99999; en.stunMob = 30; en.ang = Math.PI; }
    B.hp = 120000;
    const marked = applyHuntMark();
    const pickedHighest = marked === B;
    A.huntMark = true; B.huntMark = false;
    const aHp = A.hp, bHp = B.hp;
    player.wIdx = 1; player.fireCd = 0;
    firePrimary();
    let aCrit = false;
    for (let i = 0; i < 40; i++) { huntTimer = 99; update(0.03); if (A.hp < aHp) aCrit = Boolean(A.lastHitCrit); if (B.hp < bHp) break; }
    return { pickedHighest, aHit: A.hp < aHp, aCrit, pierced: B.hp < bHp, interval: getPlayerClass().huntMarkInterval };
  },
  // v6.3: Decoy self-detonation blind probe
  blindProbe: () => {
    if (!player || player.classId !== 'sniper') return null;
    enemies = []; eBullets = []; bullets = []; spawnTimer = 99;
    player.invuln = 99; player.hp = player.maxHp;
    player.x = WORLD_W / 2; player.y = WORLD_H - 180; player.vx = 0; player.vy = 0; player.dashCd = 0;
    spawnEnemy('shield', player.x + 60, player.y - 40);
    const E = enemies[enemies.length - 1];
    E.hp = 99999; E.maxHp = 99999;
    doDash();
    const lifeStart = hologram ? hologram.life : 0;
    for (let i = 0; i < 70; i++) { huntTimer = 99; update(0.05); }
    return { lifeStart, blinded: Boolean(E.blindedOnce), decoyGone: !hologram };
  },
  // v6.3: Berserker kill-stack probe (close kills stack up to +40%)
  berserkerStackProbe: () => {
    if (!player || player.classId !== 'berserker') return null;
    enemies = []; spawnTimer = 99; player.killStacks = 0; player.stackTimer = 0;
    const steps = [];
    for (let i = 0; i < 6; i++) {
      spawnEnemy('swarmer', player.x + 60, player.y);
      const en = enemies[enemies.length - 1];
      damageEnemy(en, 99999, -1, 'pri', 1.0, en.x, en.y, null);
      steps.push(getRampBonus());
    }
    const stacks = player.killStacks;
    return { steps, stacks, maxBonus: getRampBonus() };
  },
  // v6.3: Tactician Orbital Laser probe (weapon swap summons strike)
  orbitalProbe: () => {
    if (!player || player.classId !== 'vanguard') return null;
    enemies = []; eBullets = []; spawnTimer = 99; orbitalStrikes = []; orbitalCd = 0;
    player.invuln = 99;
    spawnEnemy('shield', player.x + 100, player.y - 100);
    const E = enemies[enemies.length - 1];
    E.hp = 5000; E.maxHp = 5000; E.stunMob = 30;
    const hp0 = E.hp;
    const swapTo = player.wIdx === 0 ? 1 : 0;
    switchWeapon(swapTo);
    const queued = orbitalStrikes.length;
    for (let i = 0; i < 16; i++) update(0.05);
    return { queued, enemyDamaged: E.hp < hp0 };
  },
  getSave: () => JSON.parse(JSON.stringify(save)),
  setRawSaveAndHalt: (rawObj) => {
    state = 'hub';
    firing = false;
    mouse.down = false;
    bossKillSeq = null;
    localStorage.setItem(SAVE_KEY, JSON.stringify(rawObj));
  },
  normalizeSave,
  recordBountyProgress,
  grantRunRune: (id) => { runRunes[id] = true; },
  simulateDroneOverloadTest: (droneId, skillType = 'sub2') => {
    if (!player) return null;
    save.drones.levels[droneId] = Math.max(2, save.drones.levels[droneId] || 0);
    save.drones.equipped = droneId;
    saveNow();
    initDroneForRun();
    // Prevent accidental player death or stray enemy interference during deterministic test ticks
    player.invuln = Math.max(player.invuln, 2.0);
    if (droneId === 'medic') {
      player.hp = Math.max(10, player.maxHp - 40);
    } else if (droneId === 'aegis') {
      eBullets = [];
      for (let i = 0; i < 6; i++) {
        eBullets.push({ x: player.x + 60 + i * 10, y: player.y, vx: -50, vy: 0, r: 6, col: '#ff4d4d', dmg: 10, life: 4 });
      }
    } else if (droneId === 'vulcan') {
      bullets = [];
    }
    const hpBefore = player.hp;
    const eBulletsBefore = eBullets.length;
    if (skillType === 'ult') { player.ultCd = 0; doUlt(); }
    else { player.sub2Cd = 0; doSub2(); }
    const ovImmediate = droneState ? droneState.overloadTimer : 0;
    const eBulletsAfterImmediate = eBullets.length;
    if (droneId === 'vulcan') {
      // Spawn a durable dummy target safely within Vulcan's 560px lock-on range after skill cast
      spawnEnemy('shield', Math.min(WORLD_W - 80, player.x + 220), Math.max(80, player.y - 120));
      const dummy = enemies[enemies.length - 1];
      if (dummy) { dummy.hp = 5000; dummy.maxHp = 5000; }
    }
    let droneBulletsFired = 0;
    const seenDroneBullets = new Set();
    for (let i = 0; i < 16; i++) {
      update(0.05);
      for (const b of bullets) {
        if (b.src === 'drone' && !seenDroneBullets.has(b)) {
          seenDroneBullets.add(b);
          droneBulletsFired++;
        }
      }
    }
    return {
      droneId,
      ovImmediate,
      ovAfter: droneState ? droneState.overloadTimer : 0,
      hpBefore,
      hpAfter: player.hp,
      eBulletsBefore,
      eBulletsAfterImmediate,
      eBulletsAfter: eBullets.length,
      droneBulletsFired
    };
  },
  getAudioState: () => AudioSys.getState(),
  unlockAudio: () => AudioSys.unlock(),
  getVfxStats: () => Vfx.getStats(),
  stressVfx: () => {
    for (let i = 0; i < 160; i++) {
      Vfx.addBurst(400 + (i % 50), 400, '#ff6d00', 8, 200);
      Vfx.addShell(400, 400, i * 0.1, '#facc15', 2);
      Vfx.addDebris(400, 400, '#94a3b8', 4, 1.0);
      Vfx.addDecal(400 + i, 400, 'rgba(20,15,15,0.4)', 18, 'scorch');
      Vfx.addExplosionGlow(400, 400, '#ff8a00', 120, 0.3);
      Vfx.addShockwave(400, 400, 160, '#ffd000', { life: 0.3 });
      Vfx.addBeam(300, 300, 500, 500, '#00e5ff', 6, 0.2);
      Vfx.addPortal(400, 400, 1.0);
      Vfx.addText(400, 400, '999', '#fff', 14);
    }
    return Vfx.getStats();
  },
  fireWeaponSnapshot: (wId) => {
    if (!player) return null;
    bullets = [];
    player.wIdx = wId;
    player.ovTime = 0;
    player.fireCd = 0;
    player.gatlingSpin = 0;
    firePrimary();
    return bullets.map(b => ({
      wId: b.wId, awk: b.awk, dmg: b.dmg, r: b.r, pierce: b.pierce, blast: b.blast,
      homing: b.homing, swarm: b.swarm, bladeWave: b.bladeWave, sliceBullets: b.sliceBullets,
      gravityCannon: b.gravityCannon, collapseR: b.collapseR, collapseCryo: b.collapseCryo,
      firePool: b.firePool, shatter: b.shatter, cluster: b.cluster,
      chainArc: b.chainArc, gravityWell: b.gravityWell, sniperBlast: b.sniperBlast,
      pool: b.pool, poolR: b.poolR, ignoreBlock: b.ignoreBlock, shieldMult: b.shieldMult,
      extraCrit: b.extraCrit, slow: b.slow, fireCd: player.fireCd, gatlingSpin: player.gatlingSpin
    }));
  },
  simulateNewWeaponsTest: () => {
    if (!player) return null;
    state = 'play'; spawnTimer = 99; actKills = 0;
    document.getElementById('runeOverlay')?.classList.add('hidden');
    enemies = []; eBullets = []; bullets = []; mines = [];
    player.x = WORLD_W / 2; player.y = WORLD_H - 220;
    player.ang = 0; player.ovTime = 0;

    // 1. Weapon 8 (轉輪加特林): spin-up increases RoF (decreases fireCd)
    player.wIdx = 8; player.gatlingSpin = 0; player.fireCd = 0;
    firePrimary();
    const firstCd = player.fireCd;
    for (let k = 0; k < 12; k++) { player.fireCd = 0; firePrimary(); }
    const spunCd = player.fireCd;
    const spunVal = player.gatlingSpin;

    // 2. Weapon 9 (幽能斬艦刀): crescent wave slices enemy bullets
    bullets = [];
    eBullets = [{ x: player.x + 65, y: player.y, vx: -40, vy: 0, r: 6, dmg: 10, col: '#ff5252', life: 3 }];
    player.wIdx = 9; player.fireCd = 0;
    firePrimary();
    const bladeCount = bullets.filter(b => b.bladeWave && b.sliceBullets).length;
    for (let i = 0; i < 4; i++) update(0.03);
    const eBulletsAfterBlade = eBullets.length;

    // 3. Weapon 10 (天網蜂群飛彈): multi-target homing missiles
    bullets = []; enemies = [];
    spawnEnemy('shield', player.x + 260, player.y - 60);
    spawnEnemy('shield', player.x + 260, player.y + 60);
    player.wIdx = 10; player.fireCd = 0;
    firePrimary();
    const swarmBullets = bullets.filter(b => b.swarm && b.homing);
    const uniqueTargets = new Set(swarmBullets.map(b => b.targetRef).filter(Boolean)).size;

    // 4. Weapon 11 (次元重力砲): hits enemy -> spawns spatial collapse mine -> detonates
    bullets = []; mines = []; enemies = [];
    spawnEnemy('shield', player.x + 110, player.y);
    const gDummy = enemies[0];
    gDummy.hp = 4000; gDummy.maxHp = 4000;
    player.wIdx = 11; player.fireCd = 0;
    firePrimary();
    let collapseCreated = false;
    for (let i = 0; i < 12; i++) {
      update(0.04);
      if (mines.some(m => m.kind === 'collapse')) collapseCreated = true;
    }
    const hpBeforeCollapse = gDummy.hp;
    for (let i = 0; i < 20; i++) update(0.05);
    const hpAfterCollapse = gDummy.hp;

    return {
      firstCd, spunCd, spunVal,
      bladeCount, eBulletsAfterBlade,
      swarmCount: swarmBullets.length, uniqueTargets,
      collapseCreated, collapseDamaged: hpAfterCollapse < hpBeforeCollapse
    };
  },
  simulateResonanceTest: () => {
    if (!player) return null;
    state = 'play'; spawnTimer = 99; actKills = 0;
    document.getElementById('runeOverlay')?.classList.add('hidden');
    enemies = []; bullets = []; eBullets = []; mines = [];
    player.x = WORLD_W / 2; player.y = WORLD_H - 220;
    player.invuln = 5;
    spawnEnemy('shield', player.x + 140, player.y);
    spawnEnemy('shield', player.x + 190, player.y + 30);
    const primary = enemies[0];
    const neighbor = enemies[1];
    primary.hp = 5000; primary.maxHp = 5000;
    neighbor.hp = 5000; neighbor.maxHp = 5000;
    primary.resonance = 0; primary.resonanceMax = 100; primary.vulnTimer = 0;
    neighbor.vulnTimer = 0;

    // Fill resonance to 100 via addResonance -> verify AoE true damage + 4s vulnTimer
    const pHp0 = primary.hp, nHp0 = neighbor.hp;
    addResonance(primary, 100);
    const pHpAfterRes = primary.hp;
    const nHpAfterRes = neighbor.hp;
    const vulnPrimary = primary.vulnTimer;
    const vulnNeighbor = neighbor.vulnTimer;

    // Verify +25% vulnerability amplifies next hit compared to non-vulnerable enemy at identical distance
    spawnEnemy('shield', player.x - 140, player.y);
    const control = enemies[2];
    control.hp = 5000; control.maxHp = 5000; control.vulnTimer = 0; control.resonance = 0;
    // Use deterministic crit suppression via temporary override? Compare average or direct ratio using high base dmg
    const origRand = Math.random;
    Math.random = () => 0.99; // disable random crit for exact ratio verification
    try {
      const pBefore = primary.hp, cBefore = control.hp;
      damageEnemy(primary, 100, 0, 'pri', 1.0, null, null, null, 0, true);
      damageEnemy(control, 100, 0, 'pri', 1.0, null, null, null, 0, true);
      const vulnHitDmg = pBefore - primary.hp;
      const normalHitDmg = cBefore - control.hp;

      // Verify Boss takes equal 100% base damage from different weapons (wId 0 vs wId 8 vs wId 11)
      enemies = [];
      spawnEnemy('boss', player.x + 160, player.y);
      const b = enemies.find(e => e.type === 'boss');
      b.phaseInvulnTimer = 0; b.shield = b.maxShield; b.isStunned = false; b.vulnTimer = 0; b.resonance = 0;
      const b0 = b.hp;
      damageEnemy(b, 100, 0, 'pri', 1.0, null, null, null, 0, true);
      const dW0 = b0 - b.hp;
      const b1 = b.hp;
      damageEnemy(b, 100, 8, 'pri', 1.0, null, null, null, 0, true);
      const dW8 = b1 - b.hp;
      const b2 = b.hp;
      damageEnemy(b, 100, 11, 'pri', 1.0, null, null, null, 0, true);
      const dW11 = b2 - b.hp;
      return {
        trueDmgDealt: pHp0 - pHpAfterRes,
        aoeTrueDmgDealt: nHp0 - nHpAfterRes,
        vulnPrimary, vulnNeighbor,
        vulnHitDmg, normalHitDmg,
        vulnRatio: Number((vulnHitDmg / Math.max(1, normalHitDmg)).toFixed(2)),
        bossDmgW0: Math.round(dW0), bossDmgW8: Math.round(dW8), bossDmgW11: Math.round(dW11)
      };
    } finally {
      Math.random = origRand;
    }
  },
  simulateSubWeaponTest: (slot, subId) => {
    if (!player) return null;
    state = 'play'; spawnTimer = 99; actKills = 0;
    document.getElementById('runeOverlay')?.classList.add('hidden');
    enemies = []; bullets = []; eBullets = []; mines = []; slashWaves = [];
    player.x = WORLD_W / 2; player.y = WORLD_H - 220;
    player.ang = 0; player.invuln = 5;
    player.hp = Math.max(20, Math.round(player.maxHp * 0.6));
    if (slot === 'sub1') save.subWeapons.sub1 = subId;
    else if (slot === 'sub2') save.subWeapons.sub2 = subId;
    saveNow();
    syncSubBtnLabels();

    // Ensure drone is active for sub2 overload check
    save.drones.levels.vulcan = Math.max(1, save.drones.levels.vulcan || 0);
    save.drones.equipped = 'vulcan';
    initDroneForRun();

    spawnEnemy('shield', player.x + 120, player.y);
    spawnEnemy('shield', player.x + 180, player.y + 25);
    const e0 = enemies[0], e1 = enemies[1];
    e0.hp = 3000; e0.maxHp = 3000;
    e1.hp = 3000; e1.maxHp = 3000;
    eBullets = [{ x: player.x + 80, y: player.y, vx: -30, vy: 0, r: 6, dmg: 10, col: '#ff5252', life: 3 }];

    const hpBefore = player.hp;
    const e0HpBefore = e0.hp;
    const e1HpBefore = e1.hp;
    const btnText = document.getElementById(slot === 'sub1' ? 'btnSub1' : 'btnSub2')?.innerText || '';

    if (slot === 'sub1') {
      player.sub1Cd = 0;
      doSub1();
    } else {
      player.sub2Cd = 0;
      doSub2();
    }
    const minesAfter = mines.length;
    const bulletsAfter = bullets.length;
    const wavesAfter = slashWaves.length;
    const e0Stunned = (e0.stunMob || 0) > 0;
    const ovTimer = droneState ? droneState.overloadTimer : 0;

    // Advance simulation so homing/singularity/barrage resolve cleanly (autoFire suppressed during isolated ticks)
    const prevAuto = autoFire;
    autoFire = false;
    try {
      for (let i = 0; i < 30; i++) update(0.05);
    } finally {
      autoFire = prevAuto;
    }

    return {
      slot, subId, btnText,
      hpDelta: player.hp - hpBefore,
      e0Dmg: Math.round(e0HpBefore - e0.hp),
      e1Dmg: Math.round(e1HpBefore - e1.hp),
      e0Stunned,
      eBulletsRemaining: eBullets.length,
      minesAfter, bulletsAfter, wavesAfter, ovTimer
    };
  },
  simulateBlackHolePullIntoCover: () => {
    if (!player || !pillars.length) return null;
    const p = pillars[0];
    // Place player just outside the left side of pillar[0], pull directly toward center (through pillar)
    player.x = p.x - player.r - 4;
    player.y = p.y + p.h * 0.5;
    player.dashTime = 0;
    for (let step = 0; step < 80; step++) {
      const bdx = WORLD_W / 2 - player.x;
      const bdy = WORLD_H / 2 - player.y;
      const bd = Math.max(1, Math.hypot(bdx, bdy));
      const pull = Math.min(player.r * 0.75, 280 * 0.033);
      moveWithWallSlide(player, (bdx / bd) * pull, (bdy / bd) * pull);
    }
    // Also test extreme outward pull beyond world bounds
    const savedX = player.x, savedY = player.y;
    moveWithWallSlide(player, -5000, -5000);
    const minClamp = { x: player.x, y: player.y };
    moveWithWallSlide(player, 9000, 9000);
    const maxClamp = { x: player.x, y: player.y };
    player.x = savedX; player.y = savedY;
    // Check overlap with any pillar
    const overlapsPillar = pillars.some(pil => {
      const cx = Math.max(pil.x, Math.min(player.x, pil.x + pil.w));
      const cy = Math.max(pil.y, Math.min(player.y, pil.y + pil.h));
      return Math.hypot(player.x - cx, player.y - cy) < player.r - 0.5;
    });
    return {
      x: player.x, y: player.y, r: player.r, overlapsPillar,
      minClamp, maxClamp, worldW: WORLD_W, worldH: WORLD_H
    };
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
    // Deal lethal hit + spam continuous DoT hits & player hits during slow-mo
    damageEnemy(boss, 500, 0, 'pri', 1.0, boss.x, boss.y, 'fire');
    const lockedImmediately = bossKillLocked && Boolean(bossKillSeq);
    for (let i = 0; i < 40; i++) {
      damageEnemy(boss, 999, 3, 'pri', 1.0, boss.x, boss.y, 'toxic');
      hitPlayer(50);
      update(0.05); // 40 * 0.05 = 2.0s > 1.5s slow-mo duration
    }
    // Try duplicate finishStage / damageEnemy after completion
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
  }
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
