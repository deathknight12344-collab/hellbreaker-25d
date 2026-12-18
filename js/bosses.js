/* ==================== BESPOKE 8-BOSS ENTITY, AI & 2.5D RENDERER ==================== */
import { WORLD_W, WORLD_H } from './config.js';
import { AudioSys } from './audio.js';
import { Vfx, safeArc, drawHexRing } from './vfx.js';
import { drawSpriteKey } from './sprites.js';

const clampArena = (x, y, pad = 90) => ({
  x: Math.max(pad, Math.min(WORLD_W - pad, x)),
  y: Math.max(pad, Math.min(WORLD_H - pad, y))
});

const pushBossBullet = (eBullets, bullet) => {
  if (eBullets.length >= 180) return;
  eBullets.push(bullet);
};

const pushBossZone = (zones, zone) => {
  if (zones.length >= 28) zones.shift();
  zones.push(zone);
};

export const createBossEntity = (bStage, sMult, dMult, difficulty) => {
  const totalHp = Math.round(7000 * sMult * dMult);
  const maxShield = Math.round(totalHp * 0.22);
  const isOmega = bStage.id === 11;
  const initSegments = bStage.id === 8
    ? Array.from({ length: 6 }, (_, i) => ({ x: WORLD_W / 2, y: 260 - (i + 1) * 28 }))
    : [];
  return {
    type: 'boss',
    bossId: bStage.id,
    name: bStage.boss,
    sMult,
    dMult,
    x: WORLD_W / 2,
    y: 260,
    r: isOmega ? 64 : 56,
    hp: totalHp,
    maxHp: totalHp,
    shield: maxShield,
    maxShield,
    isStunned: false,
    stunTimer: 0,
    phase: 3,
    phaseInvulnTimer: 0,
    spd: 118 * (difficulty ? 1.15 : 1),
    col: bStage.pal[2],
    atkCd: 1.4,
    atkIdx: 0,
    riftCd: 12,
    charge: null,
    laser: null,
    bombs: [],
    // Per-boss bespoke mechanics & arena hazards
    constructs: [],       // Destructible entities: coil, icePillar, egg, pylon, boneSpike, mirage
    pendingSpawns: [],    // Ground-telegraphed construct spawns before materializing
    lavaSlam: null,       // Stage 1: cross magma fissure slam + traveling waves
    fissureWaves: [],     // Stage 1: expanding magma waves leaving burning lava zones
    teslaLink: null,      // Stage 2: high-voltage laser state between 2 coils
    blizzard: null,       // Stage 3: full-screen ice storm cast + active channel
    webs: [],             // Stage 4: slowing spiderweb toxic zones
    tripleSlash: null,    // Stage 5: high-speed 3-hit afterimage dash slash
    afterimages: [],      // Stage 5: valkyrie dash afterimages
    railFan: null,        // Stage 5: tracking fan railgun barrage
    bloodHook: null,      // Stage 6: red-line blood hook pull + cleave
    chainsawSpin: null,   // Stage 6: berserk spinning chainsaw pursuit
    blackHole: null,      // Stage 8: central gravity singularity
    dualSpiral: null,     // Stage 8: bi-directional spiral bullet hell
    dragonSegments: initSegments, // Stage 9: multi-segment bone dragon body
    bloodMoon: null,      // Stage 11: blood moon domain field
    batSpiral: null,      // Stage 11: high-speed spiral bat barrage
    crossBeams: null,     // Stage 12: dual-track cross sweeping beams
    dashThroughCd: 0,
    slow: 0,
    stunMob: 0,
    flash: 0,
    resonance: 0,
    resonanceMax: 100,
    vulnTimer: 0,
    ang: Math.PI / 2,
    aura: null,
    auraT: 0,
    reactCd: 0
  };
};

// Interrupts active channels/casts cleanly (called on Shield Break & Phase Shift so boss NEVER stalls)
export const interruptBossSkill = (b) => {
  if (!b) return;
  b.charge = null;
  b.laser = null;
  b.lavaSlam = null;
  b.blizzard = null;
  b.tripleSlash = null;
  b.railFan = null;
  b.bloodHook = null;
  b.chainsawSpin = null;
  b.dualSpiral = null;
  b.batSpiral = null;
  b.crossBeams = null;
};

// Clears all boss hazards/constructs cleanly (called on Boss Finisher / Death)
export const clearBossState = (b) => {
  if (!b) return;
  interruptBossSkill(b);
  b.bombs = [];
  b.constructs = [];
  b.pendingSpawns = [];
  b.fissureWaves = [];
  b.teslaLink = null;
  b.webs = [];
  b.afterimages = [];
  b.blackHole = null;
  b.bloodMoon = null;
};

export const getBossConstructs = (b) => (b && Array.isArray(b.constructs) ? b.constructs : []);

export const damageBossConstruct = (b, c, dmg, hooks) => {
  if (!b || !c || c.hp <= 0 || !Number.isFinite(dmg)) return;
  c.hp -= dmg;
  c.flash = 0.08;
  if (c.hp > 0) return;

  const idx = b.constructs.indexOf(c);
  if (idx !== -1) b.constructs.splice(idx, 1);

  if (c.kind === 'icePillar') {
    AudioSys.sfx('break');
    Vfx.addBurst(c.x, c.y, '#7ce8ff', 14, 210);
    Vfx.addDebris(c.x, c.y, '#bae6fd', 6, 1.0);
    Vfx.addText(c.x, c.y - 24, '❄️ 冰柱碎裂!', '#7ce8ff', 13);
  } else if (c.kind === 'egg') {
    AudioSys.sfx('boom');
    Vfx.addBurst(c.x, c.y, '#76ff03', 14, 200);
    Vfx.addText(c.x, c.y - 24, '💥 蛛卵已摧毀!', '#76ff03', 14);
    if (hooks.addStyle) hooks.addStyle(10);
  } else if (c.kind === 'coil') {
    AudioSys.sfx('boom');
    Vfx.addBurst(c.x, c.y, '#00e5ff', 16, 230);
    Vfx.addText(c.x, c.y - 24, '⚡ 避雷線圈摧毀!', '#00e5ff', 14);
    if (hooks.addStyle) hooks.addStyle(12);
  } else if (c.kind === 'boneSpike') {
    AudioSys.sfx('break');
    Vfx.addBurst(c.x, c.y, '#e7d7c1', 14, 210);
    Vfx.addDebris(c.x, c.y, '#e7d7c1', 7, 1.05);
    Vfx.addText(c.x, c.y - 24, '🦴 骨刺擊碎!', '#e7d7c1', 13);
    if (hooks.addStyle) hooks.addStyle(8);
  } else if (c.kind === 'mirage') {
    AudioSys.sfx('break');
    Vfx.addBurst(c.x, c.y, '#22d3ee', 16, 230);
    Vfx.addShockwave(c.x, c.y, 90, '#a855f7', { lineWidth: 4, life: 0.26 });
    Vfx.addText(c.x, c.y - 24, '💠 幻象分身破滅!', '#22d3ee', 14);
    if (hooks.addStyle) hooks.addStyle(12);
  } else if (c.kind === 'pylon') {
    AudioSys.sfx('break');
    Vfx.addBurst(c.x, c.y, '#facc15', 18, 250);
    Vfx.addBeam(c.x, c.y - 12, b.x, b.y - 12, '#ffe600', 14, 0.32);
    Vfx.addShockwave(c.x, c.y, 120, '#facc15', { lineWidth: 5, life: 0.32 });
    if (hooks.addStyle) hooks.addStyle(16);
    if (!b.dying && b.phaseInvulnTimer <= 0) {
      if (!b.isStunned && b.shield > 0) {
        const shred = Math.round(b.maxShield * 0.38);
        b.shield = Math.max(0, b.shield - shred);
        Vfx.addText(b.x, b.y - 46, `⚡ 護盾塔反噬 -${shred} 盾!`, '#ffe600', 16);
        if (b.shield <= 0 && hooks.triggerBossShieldBreak) {
          hooks.triggerBossShieldBreak(b);
        }
      } else if (hooks.damageEnemy) {
        Vfx.addText(b.x, b.y - 46, '⚡ 核心過載重創!', '#ffe600', 16);
        hooks.damageEnemy(b, b.maxHp * 0.035, -1, 'combo', 1.5);
      }
    }
  }
};

export const triggerBossPhaseShift = (b, newPhase, hooks) => {
  b.phase = newPhase;
  b.phaseInvulnTimer = 1.2;
  b.isStunned = false;
  b.stunTimer = 0;
  interruptBossSkill(b);
  b.bombs = [];
  b.pendingSpawns = [];
  b.fissureWaves = [];
  b.shield = b.maxShield;
  b.atkCd = 0.9;
  hooks.clearEnemyBullets();
  Vfx.setShake(15);
  hooks.setHitStop(0.035);
  AudioSys.sfx('siren');
  Vfx.addBurst(b.x, b.y, '#ff2a00', 26, 320);
  hooks.safePushPlayer(b.x, b.y, 120);
  hooks.showBanner(`🔥 ${b.name} 階段狂暴！（剩餘血條 x${newPhase}）`, 3.0);
};

// Helper: checks if point (px, py) is shielded behind a circular pillar (cx, cy, cr) relative to origin (ox, oy)
const isBlockedByPillar = (ox, oy, px, py, cx, cy, cr) => {
  const vx = px - ox, vy = py - oy;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1) return false;
  const t = ((cx - ox) * vx + (cy - oy) * vy) / len2;
  if (t <= 0.05 || t >= 0.98) return false;
  const projX = ox + t * vx, projY = oy + t * vy;
  return Math.hypot(cx - projX, cy - projY) <= cr;
};

const spawnStage3IcePillars = (e, count) => {
  const existing = e.constructs.filter(c => c.kind === 'icePillar').length + e.pendingSpawns.filter(p => p.kind === 'icePillar').length;
  const need = Math.max(0, count - existing);
  if (need <= 0) return;
  const baseAng = Math.random() * Math.PI * 2;
  for (let k = 0; k < need; k++) {
    const a = baseAng + (Math.PI * 2 / Math.max(1, need)) * k + (Math.random() - 0.5) * 0.35;
    const dist = 210 + Math.random() * 90;
    const pos = clampArena(e.x + Math.cos(a) * dist, e.y + Math.sin(a) * dist, 120);
    e.pendingSpawns.push({
      kind: 'icePillar',
      x: pos.x,
      y: pos.y,
      r: 30,
      t: 0.7,
      maxT: 0.7,
      hp: Math.round(230 * (e.sMult || 1))
    });
  }
};

const spawnStage7Pylons = (e, targetCount, hooks) => {
  const existing = e.constructs.filter(c => c.kind === 'pylon').length + e.pendingSpawns.filter(p => p.kind === 'pylon').length;
  const need = Math.max(0, targetCount - existing);
  if (need <= 0) return;
  const baseAng = Math.random() * Math.PI * 2;
  for (let k = 0; k < need; k++) {
    const a = baseAng + (Math.PI * 2 / targetCount) * k;
    const orbitR = 155;
    const pos = clampArena(e.x + Math.cos(a) * orbitR, e.y + Math.sin(a) * orbitR, 80);
    e.pendingSpawns.push({
      kind: 'pylon',
      x: pos.x,
      y: pos.y,
      r: 22,
      t: 0.7,
      maxT: 0.7,
      orbitAng: a,
      orbitR,
      hp: Math.round(180 * (e.sMult || 1))
    });
  }
  hooks.showBanner(`🛡️ ${e.name} 部署 ${targetCount} 座旋轉護盾塔！摧毀可大幅削減白盾！`, 2.8);
};

// Returns true if Boss is currently invulnerable or stunned (skips contact damage)
export const updateBossAI = (e, rawDt, simDt, dx, dy, d, spd, runTime, hooks) => {
  const { player, enemies, eBullets, zones } = hooks;
  const id = e.bossId ?? 0;

  // 1. Strict rawDt countdown for Phase Invulnerability & Shield-Break Stun (GAME_RULES Rule 3: Zero-Stall!)
  if (e.phaseInvulnTimer > 0) {
    e.phaseInvulnTimer = Math.max(0, e.phaseInvulnTimer - rawDt);
    return true;
  }

  if (e.isStunned) {
    e.stunTimer = Math.max(0, e.stunTimer - rawDt);
    if (Math.random() < 0.2) Vfx.addBurst(e.x, e.y, '#ffe600', 2, 110);
    if (e.stunTimer <= 0) {
      e.isStunned = false;
      e.stunTimer = 0;
      e.shield = Math.round(e.maxShield * 0.70);
      hooks.clearEnemyBullets();
      Vfx.setShake(14);
      AudioSys.sfx('siren');
      Vfx.addBurst(e.x, e.y, '#ffffff', 20, 280);
      hooks.safePushPlayer(e.x, e.y, 95);
      hooks.showBanner('🛡️ 魔王護盾再生！', 2.6);
    }
    return true;
  }

  if (e.dashThroughCd > 0) e.dashThroughCd = Math.max(0, e.dashThroughCd - simDt);

  // Decay Valkyrie afterimages
  for (let i = e.afterimages.length - 1; i >= 0; i--) {
    e.afterimages[i].life -= simDt;
    if (e.afterimages[i].life <= 0) e.afterimages.splice(i, 1);
  }

  // 2. Phase 2/1 Rift Reinforcements (kept light for 60 FPS)
  if (e.phase <= 2) {
    e.riftCd -= simDt;
    if (e.riftCd <= 0 && enemies.length < 10) {
      e.riftCd = 14;
      const rx = Math.max(90, Math.min(WORLD_W - 90, e.x + (Math.random() - 0.5) * 260));
      const ry = Math.max(90, Math.min(WORLD_H - 90, e.y + (Math.random() - 0.5) * 200));
      Vfx.addPortal(rx, ry, 1.2);
      for (let k = 0; k < 4; k++) {
        hooks.spawnEnemy('swarmer', rx + (Math.random() - 0.5) * 50, ry + (Math.random() - 0.5) * 50);
      }
    }
  }

  // 3. Update Pending Ground-Telegraphed Construct Spawns
  for (let i = e.pendingSpawns.length - 1; i >= 0; i--) {
    const ps = e.pendingSpawns[i];
    ps.t -= simDt;
    if (ps.t <= 0) {
      if (ps.kind === 'coil') {
        e.constructs.push({
          kind: 'coil', x: ps.x, y: ps.y, r: 22, hp: ps.hp, maxHp: ps.hp,
          life: 8.5, maxLife: 8.5, vx: ps.vx || 0, vy: ps.vy || 0, flash: 0
        });
        AudioSys.sfx('sub2');
        Vfx.addBurst(ps.x, ps.y, '#00e5ff', 12, 180);
      } else if (ps.kind === 'icePillar') {
        e.constructs.push({
          kind: 'icePillar', x: ps.x, y: ps.y, r: 30, hp: ps.hp, maxHp: ps.hp,
          life: 16.0, maxLife: 16.0, flash: 0
        });
        AudioSys.sfx('boom');
        Vfx.addBurst(ps.x, ps.y, '#7ce8ff', 12, 190);
        if (Math.hypot(player.x - ps.x, player.y - ps.y) < ps.r + player.r && player.invuln <= 0) {
          hooks.hitPlayer(14);
        }
      } else if (ps.kind === 'egg') {
        const hatchMax = e.phase === 1 ? 5.5 : 6.5;
        e.constructs.push({
          kind: 'egg', x: ps.x, y: ps.y, r: 22, hp: ps.hp, maxHp: ps.hp,
          hatchTimer: hatchMax, maxHatch: hatchMax, flash: 0
        });
        Vfx.addBurst(ps.x, ps.y, '#76ff03', 10, 150);
      } else if (ps.kind === 'pylon') {
        e.constructs.push({
          kind: 'pylon', x: ps.x, y: ps.y, r: 22, hp: ps.hp, maxHp: ps.hp,
          orbitAng: ps.orbitAng, orbitR: ps.orbitR, fireCd: 1.5 + Math.random(), flash: 0
        });
        AudioSys.sfx('sub2');
        Vfx.addBurst(ps.x, ps.y, '#facc15', 12, 190);
      } else if (ps.kind === 'boneSpike') {
        e.constructs.push({
          kind: 'boneSpike', x: ps.x, y: ps.y, r: 24, hp: ps.hp, maxHp: ps.hp,
          life: 11.0, maxLife: 11.0, flash: 0
        });
        AudioSys.sfx('boom');
        Vfx.addBurst(ps.x, ps.y, '#e7d7c1', 10, 180);
        if (Math.hypot(player.x - ps.x, player.y - ps.y) < ps.r + player.r && player.invuln <= 0) {
          hooks.hitPlayer(16);
        }
      } else if (ps.kind === 'mirage') {
        e.constructs.push({
          kind: 'mirage', x: ps.x, y: ps.y, r: 30, hp: ps.hp, maxHp: ps.hp,
          life: 14.0, maxLife: 14.0, orbitAng: ps.orbitAng || 0, orbitR: ps.orbitR || 220,
          fireCd: 1.1 + Math.random() * 0.5, flash: 0
        });
        AudioSys.sfx('sub2');
        Vfx.addBurst(ps.x, ps.y, '#22d3ee', 14, 210);
      }
      e.pendingSpawns.splice(i, 1);
    }
  }

  // Stage 9: Update multi-segment Bone Dragon body trailing behind head
  if (id === 8 && Array.isArray(e.dragonSegments) && e.dragonSegments.length) {
    let leadX = e.x, leadY = e.y;
    for (let s = 0; s < e.dragonSegments.length; s++) {
      const seg = e.dragonSegments[s];
      const sdx = leadX - seg.x, sdy = leadY - seg.y;
      const dist = Math.hypot(sdx, sdy);
      const spacing = 30 - s * 1.5;
      if (dist > spacing && Number.isFinite(dist)) {
        const pull = dist - spacing;
        seg.x += (sdx / dist) * pull;
        seg.y += (sdy / dist) * pull;
      }
      leadX = seg.x;
      leadY = seg.y;
    }
  }

  // Stage 11: Update Blood Moon Domain
  if (e.bloodMoon) {
    const bm = e.bloodMoon;
    bm.life -= simDt;
    bm.tick -= simDt;
    if (bm.tick <= 0) {
      bm.tick = 0.55;
      if (Math.hypot(player.x - bm.x, player.y - bm.y) < bm.r) {
        if (player.invuln <= 0) {
          hooks.hitPlayer(12);
          Vfx.addBurst(player.x, player.y, '#f43f5e', 8, 160);
          const phaseCap = e.phase === 3 ? e.maxHp : e.phase === 2 ? Math.round(e.maxHp * 0.667) : Math.round(e.maxHp * 0.333);
          const heal = Math.round(e.maxHp * 0.008);
          e.hp = Math.min(phaseCap, e.hp + heal);
          Vfx.addText(e.x, e.y - 44, `+${heal} 🩸血月汲取`, '#fb7185', 13);
        }
      }
    }
    if (bm.life <= 0) e.bloodMoon = null;
  }

  // 4. Update Active Constructs
  for (let i = e.constructs.length - 1; i >= 0; i--) {
    const c = e.constructs[i];
    if (c.flash > 0) c.flash -= simDt;

    if (c.kind === 'coil') {
      c.life -= simDt;
      c.x = Math.max(85, Math.min(WORLD_W - 85, c.x + (c.vx || 0) * simDt));
      c.y = Math.max(85, Math.min(WORLD_H - 85, c.y + (c.vy || 0) * simDt));
      if (c.x <= 86 || c.x >= WORLD_W - 86) c.vx = -(c.vx || 0);
      if (c.y <= 86 || c.y >= WORLD_H - 86) c.vy = -(c.vy || 0);
      if (c.life <= 0) {
        Vfx.addBurst(c.x, c.y, '#00e5ff', 8, 130);
        e.constructs.splice(i, 1);
      }
    } else if (c.kind === 'icePillar') {
      c.life -= simDt;
      // Ice pillars block boss/enemy projectiles
      for (let bi = eBullets.length - 1; bi >= 0; bi--) {
        if (Math.hypot(eBullets[bi].x - c.x, eBullets[bi].y - c.y) < c.r + eBullets[bi].r) {
          Vfx.addBurst(eBullets[bi].x, eBullets[bi].y, '#bae6fd', 3, 90);
          eBullets.splice(bi, 1);
        }
      }
      if (c.life <= 0) {
        Vfx.addBurst(c.x, c.y, '#bae6fd', 10, 140);
        e.constructs.splice(i, 1);
      }
    } else if (c.kind === 'egg') {
      c.hatchTimer -= simDt;
      if (c.hatchTimer <= 0) {
        AudioSys.sfx('boom');
        Vfx.addBurst(c.x, c.y, '#76ff03', 18, 240);
        Vfx.addText(c.x, c.y - 26, '🕷️ 蛛卵孵化自爆！', '#ff5252', 14);
        if (enemies.length < 18) hooks.spawnEnemy('bomber', c.x, c.y);
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI * 2 / 6) * k;
          pushBossBullet(eBullets, { x: c.x, y: c.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, r: 7, dmg: 14, col: '#76ff03', life: 2.6 });
        }
        e.constructs.splice(i, 1);
      }
    } else if (c.kind === 'pylon') {
      c.orbitAng += (e.phase === 1 ? 1.15 : 0.85) * simDt;
      const pos = clampArena(e.x + Math.cos(c.orbitAng) * c.orbitR, e.y + Math.sin(c.orbitAng) * c.orbitR, 64);
      c.x = pos.x;
      c.y = pos.y;
      c.fireCd -= simDt;
      if (c.fireCd <= 0) {
        c.fireCd = e.phase === 1 ? 1.8 : 2.3;
        const pa = Math.atan2(player.y - c.y, player.x - c.x);
        pushBossBullet(eBullets, { x: c.x, y: c.y, vx: Math.cos(pa) * 290, vy: Math.sin(pa) * 290, r: 6.5, dmg: 13, col: '#facc15', life: 2.8 });
      }
    } else if (c.kind === 'boneSpike') {
      c.life -= simDt;
      // Destructible bone cage spike physically pushes player away if touched
      const bdx = player.x - c.x, bdy = player.y - c.y;
      const bd = Math.hypot(bdx, bdy);
      if (Number.isFinite(bd) && bd > 0.01 && bd < c.r + player.r && player.dashTime <= 0) {
        const push = (c.r + player.r - bd) + 2;
        if (hooks.applyBossPull) hooks.applyBossPull((bdx / bd) * push, (bdy / bd) * push);
        if (player.invuln <= 0) hooks.hitPlayer(10);
      }
      if (c.life <= 0) {
        Vfx.addBurst(c.x, c.y, '#e7d7c1', 8, 140);
        e.constructs.splice(i, 1);
      }
    } else if (c.kind === 'mirage') {
      c.life -= simDt;
      c.orbitAng += (e.phase === 1 ? 0.92 : 0.68) * simDt;
      const pos = clampArena(e.x + Math.cos(c.orbitAng) * c.orbitR, e.y + Math.sin(c.orbitAng) * c.orbitR, 80);
      c.x = pos.x;
      c.y = pos.y;
      c.fireCd -= simDt;
      if (c.fireCd <= 0) {
        c.fireCd = e.phase === 1 ? 1.35 : 1.75;
        const pa = Math.atan2(player.y - c.y, player.x - c.x);
        for (const off of [-0.14, 0, 0.14]) {
          pushBossBullet(eBullets, {
            x: c.x, y: c.y, vx: Math.cos(pa + off) * 310, vy: Math.sin(pa + off) * 310,
            r: 6.5, dmg: 12, col: '#22d3ee', life: 2.8
          });
        }
      }
      if (c.life <= 0) {
        Vfx.addBurst(c.x, c.y, '#22d3ee', 10, 150);
        e.constructs.splice(i, 1);
      }
    }
  }

  // 5. Update Stage 2 Tesla Coil High-Voltage Laser Link
  if (id === 1) {
    const coils = e.constructs.filter(c => c.kind === 'coil');
    if (coils.length >= 2) {
      if (!e.teslaLink) {
        e.teslaLink = { stage: 'aim', t: 0.9, maxT: 0.9 };
      } else if (e.teslaLink.stage === 'aim') {
        e.teslaLink.t -= simDt;
        if (e.teslaLink.t <= 0) {
          e.teslaLink.stage = 'active';
          AudioSys.sfx('sub2');
          Vfx.addShake(7);
        }
      } else if (e.teslaLink.stage === 'active') {
        const c1 = coils[0], c2 = coils[1];
        const distToBeam = hooks.pointToSegDist(player.x, player.y, c1.x, c1.y, c2.x, c2.y);
        if (distToBeam < player.r + 12) {
          if (player.invuln > 0) {
            if (e.dashThroughCd <= 0) {
              e.dashThroughCd = 0.55;
              AudioSys.sfx('graze');
              if (hooks.addStyle) hooks.addStyle(18);
              Vfx.addText(player.x, player.y - 34, '⚡ 衝刺穿越成功!', '#00e5ff', 15);
            }
          } else {
            hooks.hitPlayer(20);
            Vfx.addBurst(player.x, player.y, '#00e5ff', 10, 180);
          }
        }
      }
    } else {
      e.teslaLink = null;
    }
  }

  // 6. Update Stage 1 Expanding Magma Fissure Waves
  for (let i = e.fissureWaves.length - 1; i >= 0; i--) {
    const fw = e.fissureWaves[i];
    fw.stepCd -= simDt;
    if (fw.stepCd <= 0) {
      fw.stepCd = 0.08;
      fw.step++;
      const dist = fw.step * 78;
      const fx = fw.ox + Math.cos(fw.ang) * dist;
      const fy = fw.oy + Math.sin(fw.ang) * dist;
      if (fx < 50 || fx > WORLD_W - 50 || fy < 50 || fy > WORLD_H - 50 || fw.step > fw.maxSteps) {
        e.fissureWaves.splice(i, 1);
        continue;
      }
      Vfx.addBurst(fx, fy, '#ff5722', 8, 170);
      Vfx.addDecal(fx, fy, 'rgba(35,12,8,0.5)', 36, 'scorch');
      pushBossZone(zones, { x: fx, y: fy, r: 52, life: 5.5, tick: 0.25, hostile: true, kind: 'lava' });
      if (Math.hypot(player.x - fx, player.y - fy) < 52 + player.r && player.invuln <= 0) {
        hooks.hitPlayer(18);
      }
      if (fw.step >= fw.maxSteps) e.fissureWaves.splice(i, 1);
    }
  }

  // 7. Update Stage 4 Slowing Spiderwebs
  for (let i = e.webs.length - 1; i >= 0; i--) {
    const w = e.webs[i];
    w.life -= simDt;
    w.tick -= simDt;
    if (Math.hypot(player.x - w.x, player.y - w.y) < w.r) {
      player.webSlow = Math.max(player.webSlow || 0, 0.25);
      if (w.tick <= 0) {
        w.tick = 0.55;
        if (player.invuln <= 0) hooks.hitPlayer(10);
      }
    }
    if (w.life <= 0) e.webs.splice(i, 1);
  }

  // 8. Update Stage 8 Central Black Hole Singularity
  if (e.blackHole) {
    const bh = e.blackHole;
    bh.t -= simDt;
    if (bh.stage === 'aim' && bh.t <= 0) {
      bh.stage = 'active';
      bh.t = e.phase === 1 ? 5.6 : 4.8;
      bh.maxT = bh.t;
      AudioSys.sfx('ult');
      Vfx.addShake(10);
      Vfx.addShockwave(bh.x, bh.y, 260, '#e040fb', { lineWidth: 6, life: 0.4 });
    } else if (bh.stage === 'active') {
      const bdx = bh.x - player.x, bdy = bh.y - player.y;
      const bd = Math.hypot(bdx, bdy);
      if (Number.isFinite(bd) && bd > 2 && bd < bh.pullR && hooks.applyBossPull) {
        const pullStrength = (125 + (1 - bd / bh.pullR) * 120) * (e.phase === 1 ? 1.18 : 1.0);
        const step = Math.min(bd - 1, Math.min(player.r * 0.75, pullStrength * simDt));
        if (step > 0) {
          hooks.applyBossPull((bdx / bd) * step, (bdy / bd) * step);
        }
      }
      if (Number.isFinite(bd) && bd < bh.coreR + player.r * 0.6 && player.invuln <= 0) {
        hooks.hitPlayer(18);
        Vfx.addBurst(player.x, player.y, '#e040fb', 10, 170);
      }
      if (bh.t <= 0) {
        Vfx.addShockwave(bh.x, bh.y, 220, '#ffd000', { lineWidth: 5, life: 0.35 });
        e.blackHole = null;
      }
    }
  }

  // 9. Update Telegraphed Ground Bombs (shared utility with per-boss flavor)
  for (let k = e.bombs.length - 1; k >= 0; k--) {
    const bm = e.bombs[k];
    bm.t -= simDt;
    if (bm.t <= 0) {
      Vfx.addShake(7);
      Vfx.addBurst(bm.x, bm.y, bm.col || '#ff2a00', 12, 210);
      if (bm.kind === 'web') {
        e.webs.push({ x: bm.x, y: bm.y, r: bm.r, life: 7.0, tick: 0.3 });
      } else {
        if (Math.hypot(player.x - bm.x, player.y - bm.y) < bm.r && player.invuln <= 0) hooks.hitPlayer(bm.dmg || 20);
        if (bm.leaveLava || (id === 0 && e.phase <= 2)) {
          pushBossZone(zones, { x: bm.x, y: bm.y, r: 58, life: 5.5, tick: 0.3, hostile: true, kind: 'lava' });
        }
      }
      e.bombs.splice(k, 1);
    }
  }

  // 10. Execute Active Boss Channel / Action Skill
  if (e.lavaSlam) {
    e.lavaSlam.t -= simDt;
    if (e.lavaSlam.t <= 0) {
      AudioSys.sfx('boom');
      Vfx.setShake(14);
      Vfx.addShockwave(e.x, e.y, 220, '#ff4d1a', { lineWidth: 7, life: 0.38 });
      if (Math.hypot(player.x - e.x, player.y - e.y) < 115 && player.invuln <= 0) hooks.hitPlayer(24);
      for (const ang of e.lavaSlam.arms) {
        e.fissureWaves.push({ ox: e.x, oy: e.y, ang, step: 0, maxSteps: 6, stepCd: 0.01 });
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(ang) * 320, vy: Math.sin(ang) * 320, r: 8, dmg: 16, col: '#ff6d00', life: 2.8 });
      }
      e.lavaSlam = null;
    }
    return false;
  }

  if (e.blizzard) {
    e.blizzard.t -= simDt;
    if (e.blizzard.stage === 'cast' && e.blizzard.t <= 0) {
      e.blizzard.stage = 'active';
      e.blizzard.t = 1.5;
      e.blizzard.tick = 0.05;
      AudioSys.sfx('ult');
      Vfx.setShake(12);
      Vfx.addShockwave(e.x, e.y, 380, '#7ce8ff', { lineWidth: 8, life: 0.45 });
    } else if (e.blizzard.stage === 'active') {
      e.blizzard.tick -= simDt;
      if (e.blizzard.tick <= 0) {
        e.blizzard.tick = 0.45;
        const pillars = e.constructs.filter(c => c.kind === 'icePillar');
        const safe = pillars.some(p => isBlockedByPillar(e.x, e.y, player.x, player.y, p.x, p.y, p.r + 16));
        if (safe) {
          Vfx.addText(player.x, player.y - 34, '🛡️ 冰柱擋傷!', '#7ce8ff', 15);
          if (hooks.addStyle) hooks.addStyle(8);
        } else if (player.invuln <= 0) {
          hooks.hitPlayer(22);
          player.webSlow = Math.max(player.webSlow || 0, 0.4);
          Vfx.addBurst(player.x, player.y, '#7ce8ff', 10, 180);
        }
      }
      if (e.blizzard.t <= 0) e.blizzard = null;
    }
    return false;
  }

  if (e.tripleSlash) {
    const ts = e.tripleSlash;
    ts.t -= simDt;
    if (ts.stage === 'aim') {
      if (ts.t <= 0) {
        ts.stage = 'dash';
        ts.t = 0.22;
        ts.hitDone = false;
        AudioSys.sfx('dash');
        Vfx.addShake(6);
      }
    } else if (ts.stage === 'dash') {
      e.afterimages.push({ x: e.x, y: e.y, ang: ts.ang, life: 0.28 });
      hooks.moveWithWallSlide(e, Math.cos(ts.ang) * 1080 * simDt, Math.sin(ts.ang) * 1080 * simDt);
      if (!ts.hitDone && Math.hypot(player.x - e.x, player.y - e.y) < e.r + player.r + 18 && player.invuln <= 0) {
        ts.hitDone = true;
        hooks.hitPlayer(22);
        Vfx.addBurst(player.x, player.y, '#c084fc', 12, 220);
      }
      if (ts.t <= 0) {
        ts.slashesLeft--;
        if (ts.slashesLeft > 0) {
          ts.stage = 'aim';
          ts.t = e.phase === 1 ? 0.36 : 0.44;
          ts.maxT = ts.t;
          ts.ang = Math.atan2(player.y - e.y, player.x - e.x);
        } else {
          e.tripleSlash = null;
        }
      }
    }
    return false;
  }

  if (e.railFan) {
    const rf = e.railFan;
    rf.t -= simDt;
    if (rf.t > 0.30) {
      // Smoothly track player during the first part of aim, then lock for clear dodge window
      let diff = Math.atan2(player.y - e.y, player.x - e.x) - rf.baseAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rf.baseAng += diff * Math.min(1, simDt * 3.8);
    }
    if (rf.t <= 0) {
      AudioSys.sfx('sub2');
      Vfx.addShake(11);
      const half = (rf.count - 1) / 2;
      for (let k = 0; k < rf.count; k++) {
        const a = rf.baseAng + (k - half) * rf.spread;
        const tx = e.x + Math.cos(a) * 840, ty = e.y + Math.sin(a) * 840;
        Vfx.addBeam(e.x, e.y - 10, tx, ty, '#c084fc', 14, 0.28);
        if (hooks.pointToSegDist(player.x, player.y, e.x, e.y, tx, ty) < player.r + 12 && player.invuln <= 0) {
          hooks.hitPlayer(20);
        }
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 460, vy: Math.sin(a) * 460, r: 6.5, dmg: 15, col: '#facc15', life: 2.2 });
      }
      e.railFan = null;
    }
    return false;
  }

  if (e.bloodHook) {
    const bh = e.bloodHook;
    bh.t -= simDt;
    if (bh.stage === 'aim') {
      if (bh.t <= 0) {
        bh.stage = 'extend';
        bh.t = 0.38;
        bh.len = 40;
        AudioSys.sfx('dash');
      }
    } else if (bh.stage === 'extend') {
      bh.len = Math.min(bh.maxLen, bh.len + 1750 * simDt);
      const hx = e.x + Math.cos(bh.ang) * bh.len;
      const hy = e.y + Math.sin(bh.ang) * bh.len;
      if (Math.hypot(player.x - hx, player.y - hy) < player.r + 24 && player.invuln <= 0) {
        hooks.hitPlayer(18);
        Vfx.addBurst(player.x, player.y, '#ff1744', 14, 210);
        Vfx.addText(player.x, player.y - 34, '🪝 血鉤命中！衝刺掙脫!', '#ff1744', 15);
        bh.stage = 'pull';
        bh.t = 0.42;
      } else if (bh.len >= bh.maxLen || bh.t <= 0) {
        bh.stage = 'retract';
        bh.t = 0.25;
      }
    } else if (bh.stage === 'pull') {
      if (player.dashTime > 0) {
        // Player dashed to break free!
        Vfx.addText(player.x, player.y - 34, '⚡ 掙脫血鉤!', '#00e5ff', 14);
        e.bloodHook = null;
      } else {
        const pdx = e.x - player.x, pdy = e.y - player.y;
        const pd = Math.max(1, Math.hypot(pdx, pdy));
        bh.len = pd;
        bh.ang = Math.atan2(player.y - e.y, player.x - e.x);
        if (pd > e.r + player.r + 36 && hooks.applyBossPull) {
          hooks.applyBossPull((pdx / pd) * 620 * simDt, (pdy / pd) * 620 * simDt);
        }
        if (bh.t <= 0 || pd <= e.r + player.r + 42) {
          // Follow-up close cleave burst
          AudioSys.sfx('boom');
          Vfx.addShockwave(e.x, e.y, 130, '#ff1744', { lineWidth: 6, life: 0.3 });
          if (Math.hypot(player.x - e.x, player.y - e.y) < 120 && player.invuln <= 0) hooks.hitPlayer(16);
          e.bloodHook = null;
        }
      }
    } else if (bh.stage === 'retract') {
      bh.len = Math.max(0, bh.len - 2200 * simDt);
      if (bh.t <= 0 || bh.len <= 10) e.bloodHook = null;
    }
    return false;
  }

  if (e.chainsawSpin) {
    const cs = e.chainsawSpin;
    cs.t -= simDt;
    if (cs.stage === 'windup') {
      if (cs.t <= 0) {
        cs.stage = 'spin';
        cs.t = e.phase === 1 ? 3.2 : 2.6;
        cs.shootCd = 0.25;
        AudioSys.sfx('siren');
        Vfx.addShake(8);
      }
    } else if (cs.stage === 'spin') {
      const chaseSpd = spd * (e.phase === 1 ? 1.55 : 1.38);
      hooks.moveWithWallSlide(e, (dx / d) * chaseSpd * simDt, (dy / d) * chaseSpd * simDt);
      if (Math.hypot(player.x - e.x, player.y - e.y) < cs.r + player.r * 0.7 && player.invuln <= 0) {
        hooks.hitPlayer(22);
      }
      cs.shootCd -= simDt;
      if (cs.shootCd <= 0) {
        cs.shootCd = 0.38;
        for (let k = 0; k < 4; k++) {
          const a = runTime * 5 + (Math.PI / 2) * k;
          pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 290, vy: Math.sin(a) * 290, r: 7, dmg: 14, col: '#ff1744', life: 2.2 });
        }
      }
      if (cs.t <= 0) e.chainsawSpin = null;
    }
    return false;
  }

  if (e.dualSpiral) {
    const ds = e.dualSpiral;
    ds.t -= simDt;
    if (ds.stage === 'windup') {
      if (ds.t <= 0) {
        ds.stage = 'fire';
        ds.t = e.phase === 1 ? 3.2 : 2.6;
        ds.tick = 0.02;
        AudioSys.sfx('sub2');
      }
    } else if (ds.stage === 'fire') {
      ds.tick -= simDt;
      if (ds.tick <= 0) {
        ds.tick = e.phase === 1 ? 0.14 : 0.17;
        ds.angA += 0.34;
        ds.angB -= 0.34;
        const arms = e.phase === 1 ? 4 : 3;
        for (let k = 0; k < arms; k++) {
          const a1 = ds.angA + (Math.PI * 2 / arms) * k;
          const a2 = ds.angB + (Math.PI * 2 / arms) * k;
          pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a1) * 280, vy: Math.sin(a1) * 280, r: 7, dmg: 15, col: '#ffd000', life: 3.4 });
          pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a2) * 255, vy: Math.sin(a2) * 255, r: 7, dmg: 15, col: '#e040fb', life: 3.4 });
        }
      }
      if (ds.t <= 0) e.dualSpiral = null;
    }
    return false;
  }

  if (e.batSpiral) {
    const bs = e.batSpiral;
    bs.t -= simDt;
    if (bs.stage === 'windup') {
      if (bs.t <= 0) {
        bs.stage = 'fire';
        bs.t = e.phase === 1 ? 3.0 : 2.5;
        bs.tick = 0.02;
        AudioSys.sfx('sub2');
      }
    } else if (bs.stage === 'fire') {
      bs.tick -= simDt;
      if (bs.tick <= 0) {
        bs.tick = e.phase === 1 ? 0.11 : 0.14;
        bs.ang += 0.42;
        const arms = e.phase === 1 ? 4 : 3;
        for (let k = 0; k < arms; k++) {
          const a = bs.ang + (Math.PI * 2 / arms) * k;
          pushBossBullet(eBullets, {
            x: e.x, y: e.y, vx: Math.cos(a) * 340, vy: Math.sin(a) * 340,
            r: 7.5, dmg: 15, col: k % 2 === 0 ? '#f43f5e' : '#e879f9', life: 3.0, shape: 'bat'
          });
        }
      }
      if (bs.t <= 0) e.batSpiral = null;
    }
    return false;
  }

  if (e.crossBeams) {
    const cb = e.crossBeams;
    cb.t -= simDt;
    if (cb.stage === 'aim' && cb.t <= 0) {
      cb.stage = 'fire';
      cb.t = cb.dur || 2.2;
      AudioSys.sfx('ult');
      Vfx.addShake(11);
    } else if (cb.stage === 'fire') {
      cb.angA += cb.rotSpd * simDt;
      cb.angB -= cb.rotSpd * simDt;
      const tracks = [cb.angA, cb.angA + Math.PI, cb.angB, cb.angB + Math.PI];
      for (const a of tracks) {
        const lx = e.x + Math.cos(a) * 860;
        const ly = e.y + Math.sin(a) * 860;
        if (hooks.pointToSegDist(player.x, player.y, e.x, e.y, lx, ly) < player.r + 14 && player.invuln <= 0) {
          hooks.hitPlayer(22);
        }
      }
      if (cb.t <= 0) e.crossBeams = null;
    }
    return false;
  }

  if (e.laser) {
    e.laser.t -= simDt;
    if (e.laser.stage === 'aim' && e.laser.t <= 0) {
      e.laser.stage = 'fire';
      e.laser.t = e.laser.dur || 1.9;
      AudioSys.sfx('sub2');
    } else if (e.laser.stage === 'fire') {
      e.laser.ang += (e.laser.rotSpd || 1.0) * simDt;
      const beams = e.laser.beams || 1;
      for (let k = 0; k < beams; k++) {
        const a = e.laser.ang + (Math.PI * 2 / beams) * k;
        const lx = e.x + Math.cos(a) * 780;
        const ly = e.y + Math.sin(a) * 780;
        if (hooks.pointToSegDist(player.x, player.y, e.x, e.y, lx, ly) < player.r + 14 && player.invuln <= 0) {
          hooks.hitPlayer(20);
        }
      }
      if (e.laser.t <= 0) e.laser = null;
    }
    return false;
  }

  if (e.charge) {
    e.charge.t -= simDt;
    if (e.charge.stage === 'aim' && e.charge.t <= 0) {
      e.charge.stage = 'dash';
      e.charge.t = e.charge.dur || 0.42;
      AudioSys.sfx('dash');
      if (e.charge.swoop) Vfx.addShake(8);
    } else if (e.charge.stage === 'dash') {
      const dashSpd = e.charge.spd || 760;
      hooks.moveWithWallSlide(e, Math.cos(e.charge.ang) * dashSpd * simDt, Math.sin(e.charge.ang) * dashSpd * simDt);
      if (e.charge.t <= 0) {
        if (id === 0) {
          pushBossZone(zones, { x: e.x, y: e.y, r: 64, life: 5.0, tick: 0.25, hostile: true, kind: 'lava' });
          Vfx.addBurst(e.x, e.y, '#ff5722', 14, 220);
        } else if (id === 8 && e.charge.swoop) {
          AudioSys.sfx('boom');
          Vfx.addShockwave(e.x, e.y, 160, '#e7d7c1', { lineWidth: 6, life: 0.32 });
          Vfx.addDebris(e.x, e.y, '#e7d7c1', 8, 1.1);
          for (let k = 0; k < 8; k++) {
            const a = (Math.PI * 2 / 8) * k;
            pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 290, vy: Math.sin(a) * 290, r: 7, dmg: 15, col: '#e7d7c1', life: 2.6 });
          }
        }
        e.charge = null;
      }
    }
    return false;
  }

  // 11. Idle Movement & Bespoke Pattern Selection per Boss (0..11)
  hooks.moveWithWallSlide(e, (dx / d) * spd * 0.52 * simDt, (dy / d) * spd * 0.52 * simDt);
  e.atkCd -= simDt;
  if (e.atkCd > 0) return false;

  e.atkCd = e.phase === 1 ? 1.45 : e.phase === 2 ? 1.75 : 2.05;
  const pat = e.atkIdx++ % 3;

  if (id >= 6) { lateBossAI(e, id, pat, dx, dy, runTime, hooks); return false; }

  if (id === 0) {
    /* STAGE 1: 熔核巨魔 — 砸地十字擴散岩漿裂縫（留地燃燒） */
    if (pat === 0) {
      const base = (e.atkIdx % 2 === 0) ? 0 : Math.PI / 4;
      const count = e.phase === 1 ? 8 : 4;
      const arms = Array.from({ length: count }, (_, k) => base + (Math.PI * 2 / count) * k);
      const t = e.phase === 1 ? 0.72 : 0.85;
      e.lavaSlam = { t, maxT: t, arms };
      AudioSys.sfx('siren');
    } else if (pat === 1) {
      const cnt = e.phase === 1 ? 6 : 4;
      for (let k = 0; k < cnt; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 360, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 300, 80);
        e.bombs.push({ x: pos.x, y: pos.y, r: 78, t: 0.95, maxT: 0.95, col: '#ff4d1a', dmg: 22, leaveLava: true });
      }
    } else {
      e.charge = { stage: 'aim', ang: Math.atan2(dy, dx), t: e.phase === 1 ? 0.68 : 0.82 };
    }

  } else if (id === 1) {
    /* STAGE 2: 電弧機甲 — 場上部署 2 座避雷線圈拉出高壓雷射線，需衝刺穿越 */
    if (pat === 0) {
      const activeCoils = e.constructs.filter(c => c.kind === 'coil').length + e.pendingSpawns.filter(p => p.kind === 'coil').length;
      if (activeCoils < 2) {
        const perp = Math.atan2(dy, dx) + Math.PI / 2;
        const driftAng = Math.atan2(dy, dx);
        const driftSpd = e.phase === 1 ? 75 : 52;
        for (const side of [-1, 1]) {
          const pos = clampArena(player.x + Math.cos(perp) * side * 260, player.y + Math.sin(perp) * side * 260, 100);
          e.pendingSpawns.push({
            kind: 'coil', x: pos.x, y: pos.y, r: 24, t: 0.85, maxT: 0.85,
            hp: Math.round(240 * (e.sMult || 1)),
            vx: Math.cos(driftAng) * driftSpd, vy: Math.sin(driftAng) * driftSpd
          });
        }
        hooks.showBanner('⚡ 避雷線圈部署中！高壓雷射線需衝刺穿越！', 2.8);
      } else {
        e.laser = { stage: 'aim', ang: Math.atan2(dy, dx) - 0.7, t: 0.75, dur: 1.8, rotSpd: 1.0, beams: 1, col: '#00e5ff' };
      }
    } else if (pat === 1) {
      const n = e.phase === 1 ? 12 : 9;
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(dy, dx) + (k - (n - 1) / 2) * 0.16;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 330, vy: Math.sin(a) * 330, r: 7, dmg: 15, col: '#00e5ff', life: 3.0 });
      }
      AudioSys.sfx('shoot', 1);
    } else {
      e.laser = { stage: 'aim', ang: Math.atan2(dy, dx) - 0.75, t: 0.75, dur: 1.9, rotSpd: 1.05, beams: e.phase === 1 ? 2 : 1, col: '#00e5ff' };
    }

  } else if (id === 2) {
    /* STAGE 3: 寒霜巫妖 — 召喚可破壞冰柱，讀條全屏寒冰風暴，躲冰柱後可擋傷 */
    if (pat === 0) {
      spawnStage3IcePillars(e, e.phase === 1 ? 2 : 3);
      AudioSys.sfx('siren');
    } else if (pat === 1) {
      spawnStage3IcePillars(e, 2);
      const castDur = e.phase === 1 ? 2.0 : 2.4;
      e.blizzard = { stage: 'cast', t: castDur, maxT: castDur, tick: 0 };
      AudioSys.sfx('siren');
      hooks.showBanner('❄️ 全屏寒冰風暴讀條中！快躲到冰柱後方擋傷！', 2.8);
    } else {
      const n = e.phase === 1 ? 12 : 8;
      for (let k = 0; k < n; k++) {
        const a = (Math.PI * 2 / n) * k + runTime;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 280, vy: Math.sin(a) * 280, r: 7.5, dmg: 15, col: '#7ce8ff', life: 3.2 });
      }
      for (let k = 0; k < 3; k++) {
        const pos = clampArena(player.x + (k === 0 ? 0 : (Math.random() - 0.5) * 280), player.y + (k === 0 ? 0 : (Math.random() - 0.5) * 240), 80);
        e.bombs.push({ x: pos.x, y: pos.y, r: 72, t: 0.9, maxT: 0.9, col: '#7ce8ff', dmg: 18 });
      }
    }

  } else if (id === 3) {
    /* STAGE 4: 瘟疫蛛后 — 吐出減速毒網並產出 3 顆限時未打爆會孵化的自爆蛛卵 */
    if (pat === 0) {
      for (let k = 0; k < 3; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 320, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 260, 95);
        e.bombs.push({ x: pos.x, y: pos.y, r: 92, t: 0.65, maxT: 0.65, col: '#76ff03', kind: 'web' });
      }
      AudioSys.sfx('shoot', 3);
    } else if (pat === 1) {
      const liveEggs = e.constructs.filter(c => c.kind === 'egg').length + e.pendingSpawns.filter(p => p.kind === 'egg').length;
      const toSpawn = Math.max(0, Math.min(3, 6 - liveEggs));
      for (let k = 0; k < toSpawn; k++) {
        const a = (Math.PI * 2 / 3) * k + Math.random() * 0.6;
        const pos = clampArena(e.x + Math.cos(a) * 180, e.y + Math.sin(a) * 160, 95);
        e.pendingSpawns.push({ kind: 'egg', x: pos.x, y: pos.y, r: 26, t: 0.6, maxT: 0.6, hp: Math.round(125 * (e.sMult || 1)) });
      }
      if (toSpawn > 0) {
        AudioSys.sfx('siren');
        hooks.showBanner('🕷️ 瘟疫蛛后產下 3 顆自爆蛛卵！限時打爆阻止孵化！', 2.8);
      }
    } else {
      e.charge = { stage: 'aim', ang: Math.atan2(dy, dx), t: 0.72 };
      for (let k = -2; k <= 2; k++) {
        const a = Math.atan2(dy, dx) + k * 0.2;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 290, vy: Math.sin(a) * 290, r: 7, dmg: 15, col: '#76ff03', life: 3.0 });
      }
    }

  } else if (id === 4) {
    /* STAGE 5: 磁暴女武神 — 高速三連殘影突襲斬＋扇形追蹤磁軌 */
    if (pat === 0) {
      const t = e.phase === 1 ? 0.40 : 0.48;
      e.tripleSlash = { stage: 'aim', slashesLeft: 3, ang: Math.atan2(dy, dx), t, maxT: t, hitDone: false };
      AudioSys.sfx('siren');
    } else if (pat === 1) {
      const t = e.phase === 1 ? 0.90 : 1.05;
      e.railFan = { baseAng: Math.atan2(dy, dx), count: e.phase === 1 ? 7 : 5, spread: 0.19, t, maxT: t };
      AudioSys.sfx('siren');
    } else {
      const cnt = e.phase === 1 ? 6 : 4;
      for (let k = 0; k < cnt; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 340, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 280, 80);
        e.bombs.push({ x: pos.x, y: pos.y, r: 74, t: 0.85, maxT: 0.85, col: '#c084fc', dmg: 20 });
      }
    }

  } else if (id === 5) {
    /* STAGE 6: 嗜血魔神 — 紅線預警血鉤拉拽＋狂暴旋轉電鋸追擊 */
    if (pat === 0) {
      const t = e.phase === 1 ? 0.68 : 0.78;
      e.bloodHook = { stage: 'aim', ang: Math.atan2(dy, dx), t, maxT: t, len: 0, maxLen: 660 };
      AudioSys.sfx('siren');
    } else if (pat === 1) {
      const t = e.phase === 1 ? 0.65 : 0.75;
      e.chainsawSpin = { stage: 'windup', t, maxT: t, r: 104, shootCd: 0 };
      AudioSys.sfx('siren');
    } else {
      for (let k = -2; k <= 2; k++) {
        const a = Math.atan2(dy, dx) + k * 0.22;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 320, vy: Math.sin(a) * 320, r: 8, dmg: 16, col: '#ff1744', life: 2.8 });
      }
      for (let k = 0; k < 3; k++) {
        const pos = clampArena(player.x + (k === 0 ? 0 : (Math.random() - 0.5) * 260), player.y + (k === 0 ? 0 : (Math.random() - 0.5) * 220), 80);
        e.bombs.push({ x: pos.x, y: pos.y, r: 76, t: 0.85, maxT: 0.85, col: '#ff1744', dmg: 20 });
      }
    }

  } else if (id === 6) {
    /* STAGE 7: 虛空監察者 — 召喚 2~4 座旋轉護盾塔，摧毀護盾塔可大幅削減魔王白盾 */
    const targetPylons = e.phase === 1 ? 4 : e.phase === 2 ? 3 : 2;
    const livePylons = e.constructs.filter(c => c.kind === 'pylon').length + e.pendingSpawns.filter(p => p.kind === 'pylon').length;
    if (pat === 0 && livePylons < targetPylons) {
      spawnStage7Pylons(e, targetPylons, hooks);
      AudioSys.sfx('siren');
    } else if (pat === 1 || (pat === 0 && livePylons >= targetPylons)) {
      e.laser = { stage: 'aim', ang: Math.atan2(dy, dx) - 0.6, t: 0.75, dur: 2.0, rotSpd: 0.95, beams: 2, col: '#facc15' };
    } else {
      const cnt = e.phase === 1 ? 7 : 5;
      for (let k = 0; k < cnt; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 400, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 340, 80);
        e.bombs.push({ x: pos.x, y: pos.y, r: 78, t: 0.92, maxT: 0.92, col: '#facc15', dmg: 20 });
      }
    }

  } else if (id === 7) {
    /* STAGE 8: 煉獄大君 — 中央黑洞引力拉扯＋雙向螺旋彈幕 */
    if (pat === 0 && !e.blackHole) {
      const t = 0.95;
      e.blackHole = { stage: 'aim', x: WORLD_W / 2, y: WORLD_H / 2, coreR: 82, pullR: 620, t, maxT: t };
      AudioSys.sfx('siren');
      hooks.showBanner('🌌 中央煉獄黑洞展開！小心引力拉扯！', 2.8);
    } else if (pat === 1 || (pat === 0 && e.blackHole)) {
      const t = 0.75;
      e.dualSpiral = { stage: 'windup', t, maxT: t, angA: runTime, angB: -runTime, tick: 0 };
      AudioSys.sfx('siren');
    } else {
      e.laser = { stage: 'aim', ang: Math.atan2(dy, dx), t: 0.85, dur: 1.9, rotSpd: 0.75, beams: 4, col: '#ffd000' };
    }

  } else if (id === 8) {
    /* STAGE 9: 骨龍霸主・尼德霍格 — 高速紅線俯衝衝鋒＋地面升起可破壞骨刺牢籠 */
    if (pat === 0) {
      e.charge = {
        stage: 'aim',
        ang: Math.atan2(dy, dx),
        t: e.phase === 1 ? 0.56 : 0.68,
        dur: 0.44,
        spd: e.phase === 1 ? 1080 : 960,
        swoop: true
      };
      AudioSys.sfx('siren');
    } else if (pat === 1) {
      const liveSpikes = e.constructs.filter(c => c.kind === 'boneSpike').length + e.pendingSpawns.filter(p => p.kind === 'boneSpike').length;
      const toSpawn = Math.max(0, Math.min(6, 8 - liveSpikes));
      if (toSpawn > 0) {
        const cageR = 138;
        const baseA = Math.random() * Math.PI * 2;
        for (let k = 0; k < toSpawn; k++) {
          const a = baseA + (Math.PI * 2 / toSpawn) * k;
          const pos = clampArena(player.x + Math.cos(a) * cageR, player.y + Math.sin(a) * cageR, 88);
          e.pendingSpawns.push({
            kind: 'boneSpike', x: pos.x, y: pos.y, r: 24, t: 0.72, maxT: 0.72,
            hp: Math.round(135 * (e.sMult || 1))
          });
        }
        AudioSys.sfx('siren');
        hooks.showBanner('🦴 骨刺牢籠升起！擊碎骨刺突圍或衝刺閃避俯衝！', 2.8);
      } else {
        e.charge = { stage: 'aim', ang: Math.atan2(dy, dx), t: 0.6, dur: 0.42, spd: 1020, swoop: true };
      }
    } else {
      const n = e.phase === 1 ? 11 : 8;
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(dy, dx) + (k - (n - 1) / 2) * 0.14;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 335, vy: Math.sin(a) * 335, r: 7.5, dmg: 16, col: '#34d399', life: 3.0 });
      }
      for (let k = 0; k < 3; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 300, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 260, 84);
        e.bombs.push({ x: pos.x, y: pos.y, r: 76, t: 0.88, maxT: 0.88, col: '#e7d7c1', dmg: 20 });
      }
    }

  } else if (id === 9) {
    /* STAGE 10: 鏡像幻影・零度分身 — 召喚 2 具低血量幻象分身協同射擊，集火真身可快速削盾 */
    const liveMirages = e.constructs.filter(c => c.kind === 'mirage').length + e.pendingSpawns.filter(p => p.kind === 'mirage').length;
    if (pat === 0 && liveMirages < 2) {
      const need = 2 - liveMirages;
      const baseA = Math.atan2(dy, dx) + Math.PI / 2;
      for (let k = 0; k < need; k++) {
        const a = baseA + k * Math.PI + (Math.random() - 0.5) * 0.35;
        const pos = clampArena(e.x + Math.cos(a) * 220, e.y + Math.sin(a) * 220, 96);
        e.pendingSpawns.push({
          kind: 'mirage', x: pos.x, y: pos.y, r: 30, t: 0.65, maxT: 0.65,
          orbitAng: a, orbitR: 220, hp: Math.round(145 * (e.sMult || 1))
        });
      }
      AudioSys.sfx('siren');
      hooks.showBanner('💠 鏡像幻影分裂 2 具分身！集中火力攻擊真身可快速削盾！', 3.0);
    } else if (pat === 1 || (pat === 0 && liveMirages >= 2)) {
      // Quantum blink + synchronized diamond volley
      const blinkA = Math.atan2(dy, dx) + (Math.random() < 0.5 ? 1.15 : -1.15);
      const bPos = clampArena(player.x + Math.cos(blinkA) * 300, player.y + Math.sin(blinkA) * 240, 110);
      Vfx.addBurst(e.x, e.y, '#22d3ee', 14, 220);
      e.x = bPos.x; e.y = bPos.y;
      Vfx.addShockwave(e.x, e.y, 120, '#22d3ee', { lineWidth: 5, life: 0.28 });
      const aimA = Math.atan2(player.y - e.y, player.x - e.x);
      const cnt = e.phase === 1 ? 9 : 7;
      for (let k = 0; k < cnt; k++) {
        const a = aimA + (k - (cnt - 1) / 2) * 0.16;
        pushBossBullet(eBullets, { x: e.x, y: e.y, vx: Math.cos(a) * 340, vy: Math.sin(a) * 340, r: 7, dmg: 15, col: '#22d3ee', life: 3.0 });
      }
      AudioSys.sfx('sub2');
    } else {
      e.laser = { stage: 'aim', ang: Math.atan2(dy, dx) - 0.65, t: 0.72, dur: 1.85, rotSpd: 1.05, beams: e.phase === 1 ? 3 : 2, col: '#22d3ee' };
    }

  } else if (id === 10) {
    /* STAGE 11: 猩紅女皇・卡蜜拉 — 血月領域＋追蹤吸血光球＋高速螺旋蝙蝠彈幕 */
    if (pat === 0) {
      const mPos = clampArena(player.x, player.y, 150);
      e.bloodMoon = { x: mPos.x, y: mPos.y, r: e.phase === 1 ? 168 : 146, life: 7.0, maxLife: 7.0, tick: 0.45 };
      const orbCnt = e.phase === 1 ? 3 : 2;
      for (let k = 0; k < orbCnt; k++) {
        const a = Math.atan2(dy, dx) + (k - (orbCnt - 1) / 2) * 0.65;
        pushBossBullet(eBullets, {
          x: e.x, y: e.y, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215,
          r: 10, dmg: 18, col: '#f43f5e', life: 4.5, homing: true, turnRate: 2.6, lifesteal: true
        });
      }
      AudioSys.sfx('siren');
      hooks.showBanner('🩸 血月領域降臨！閃避追蹤吸血光球！', 2.8);
    } else if (pat === 1) {
      const t = 0.65;
      e.batSpiral = { stage: 'windup', t, maxT: t, ang: runTime, tick: 0 };
      AudioSys.sfx('siren');
    } else {
      e.charge = { stage: 'aim', ang: Math.atan2(dy, dx), t: 0.62, dur: 0.36, spd: 900 };
      for (let k = 0; k < 4; k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 320, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 260, 84);
        e.bombs.push({ x: pos.x, y: pos.y, r: 78, t: 0.86, maxT: 0.86, col: '#f43f5e', dmg: 20 });
      }
    }

  } else {
    /* STAGE 12: 創世機神・歐米茄零式 — 雙軌交叉掃射光束＋四象限轟炸紅圈 */
    if (pat === 0) {
      const baseA = Math.atan2(dy, dx);
      e.crossBeams = {
        stage: 'aim',
        angA: baseA - 0.48,
        angB: baseA + 0.48,
        rotSpd: e.phase === 1 ? 0.82 : 0.66,
        t: 0.85,
        maxT: 0.85,
        dur: e.phase === 1 ? 2.5 : 2.1
      };
      AudioSys.sfx('siren');
      hooks.showBanner('⚡ 歐米茄零式啟動雙軌交叉掃射光束！', 2.8);
    } else if (pat === 1) {
      // Four-quadrant bombardment red circles around arena center & player
      const cx = WORLD_W / 2, cy = WORLD_H / 2;
      const quads = [
        [cx - 320, cy - 210], [cx + 320, cy - 210],
        [cx - 320, cy + 210], [cx + 320, cy + 210]
      ];
      for (const [qx, qy] of quads) {
        const pos = clampArena(qx + (Math.random() - 0.5) * 140, qy + (Math.random() - 0.5) * 110, 110);
        e.bombs.push({ x: pos.x, y: pos.y, r: 122, t: 1.05, maxT: 1.05, col: '#f59e0b', dmg: 24 });
      }
      // Plus 2 targeted circles near player
      for (let k = 0; k < (e.phase === 1 ? 3 : 2); k++) {
        const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 280, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 220, 95);
        e.bombs.push({ x: pos.x, y: pos.y, r: 88, t: 0.92, maxT: 0.92, col: '#ff2a55', dmg: 22 });
      }
      AudioSys.sfx('siren');
      hooks.showBanner('☄️ 四象限軌道轟炸鎖定！快撤離紅圈！', 2.8);
    } else {
      const t = 0.72;
      e.dualSpiral = { stage: 'windup', t, maxT: t, angA: runTime, angB: -runTime, tick: 0 };
      AudioSys.sfx('siren');
    }
  }

  return false;
};

/* ==================== GROUND TELEGRAPHS & ARENA MECHANICS RENDERER ==================== */
export const renderBossTelegraphs = (ctx, boss, runTime = 0) => {
  if (!boss) return;

  // Stage 4: Slowing Toxic Spiderwebs
  for (const w of boss.webs) {
    ctx.save();
    ctx.fillStyle = 'rgba(118,255,3,0.16)';
    ctx.beginPath();
    safeArc(ctx, w.x, w.y, w.r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,242,100,0.68)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI / 4) * k;
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.lineTo(w.x + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r);
      ctx.stroke();
    }
    for (const frac of [0.35, 0.68, 1.0]) {
      ctx.beginPath();
      safeArc(ctx, w.x, w.y, w.r * frac);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Stage 8: Central Black Hole Gravity Well
  if (boss.blackHole) {
    const bh = boss.blackHole;
    ctx.save();
    if (bh.stage === 'aim') {
      const prog = Math.max(0, Math.min(1, 1 - bh.t / Math.max(0.01, bh.maxT)));
      ctx.fillStyle = 'rgba(224,64,251,0.14)';
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR); ctx.fill();
      ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 3;
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR); ctx.stroke();
      ctx.strokeStyle = '#e040fb'; ctx.lineWidth = 5;
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR + 10, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    } else {
      // Swirling accretion disk + gravity pull rings
      const pulse = Math.sin(runTime * 8) * 5;
      ctx.strokeStyle = 'rgba(224,64,251,0.22)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const rr = bh.coreR + (((1 - ((runTime * 0.7 + k / 3) % 1)) * 220));
        ctx.beginPath(); safeArc(ctx, bh.x, bh.y, rr); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10,2,18,0.92)';
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR); ctx.fill();
      ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 4;
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR + pulse * 0.4); ctx.stroke();
      ctx.strokeStyle = '#e040fb'; ctx.lineWidth = 2.5;
      ctx.beginPath(); safeArc(ctx, bh.x, bh.y, bh.coreR + 14 + pulse); ctx.stroke();
    }
    ctx.restore();
  }

  // Stage 1: Cross Magma Fissure Slam Telegraph
  if (boss.lavaSlam) {
    const ls = boss.lavaSlam;
    const prog = Math.max(0, Math.min(1, 1 - ls.t / Math.max(0.01, ls.maxT)));
    ctx.save();
    for (const a of ls.arms) {
      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(255,40,0,0.20)';
      ctx.fillRect(0, -22, 520, 44);
      ctx.fillStyle = 'rgba(255,110,0,0.45)';
      ctx.fillRect(0, -22 * prog, 520 * prog, 44 * prog);
      ctx.strokeStyle = '#ff3d00';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(0, -22, 520, 44);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,30,0,0.22)';
    ctx.beginPath(); safeArc(ctx, boss.x, boss.y, 115); ctx.fill();
    ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 4;
    ctx.beginPath(); safeArc(ctx, boss.x, boss.y, 115, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Stage 2: High-Voltage Laser Line Between Tesla Coils
  if (boss.teslaLink) {
    const coils = boss.constructs.filter(c => c.kind === 'coil');
    if (coils.length >= 2) {
      const c1 = coils[0], c2 = coils[1];
      ctx.save();
      if (boss.teslaLink.stage === 'aim') {
        ctx.setLineDash([12, 8]);
        ctx.strokeStyle = 'rgba(255,40,40,0.85)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(c1.x, c1.y - 12); ctx.lineTo(c2.x, c2.y - 12); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(255,23,68,0.55)';
        ctx.lineWidth = 22;
        ctx.beginPath(); ctx.moveTo(c1.x, c1.y - 12); ctx.lineTo(c2.x, c2.y - 12); ctx.stroke();
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Stage 3: Blizzard Cast Ring + Safe Shadow Cones Behind Ice Pillars
  if (boss.blizzard) {
    const bz = boss.blizzard;
    ctx.save();
    const pillars = boss.constructs.filter(c => c.kind === 'icePillar');
    // Draw safe-cover shadow cones behind every live ice pillar
    for (const p of pillars) {
      const a = Math.atan2(p.y - boss.y, p.x - boss.x);
      const spread = Math.atan2(p.r + 12, Math.max(40, Math.hypot(p.x - boss.x, p.y - boss.y)));
      ctx.fillStyle = bz.stage === 'active' ? 'rgba(74,222,128,0.34)' : 'rgba(124,232,255,0.28)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a - spread) * 520, p.y + Math.sin(a - spread) * 520);
      ctx.lineTo(p.x + Math.cos(a + spread) * 520, p.y + Math.sin(a + spread) * 520);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (bz.stage === 'cast') {
      const prog = Math.max(0, Math.min(1, 1 - bz.t / Math.max(0.01, bz.maxT)));
      ctx.fillStyle = `rgba(255,40,60,${0.06 + prog * 0.12})`;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.strokeStyle = '#ff2a55';
      ctx.lineWidth = 6;
      ctx.beginPath();
      safeArc(ctx, boss.x, boss.y, 120, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(124,232,255,0.22)';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }
    ctx.restore();
  }

  // Stage 5: Valkyrie Triple Slash Path Telegraph
  if (boss.tripleSlash && boss.tripleSlash.stage === 'aim') {
    const ts = boss.tripleSlash;
    const prog = Math.max(0, Math.min(1, 1 - ts.t / Math.max(0.01, ts.maxT)));
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(ts.ang);
    ctx.fillStyle = 'rgba(255,23,68,0.22)';
    ctx.fillRect(0, -28, 340, 56);
    ctx.fillStyle = 'rgba(192,132,252,0.45)';
    ctx.fillRect(0, -28, 340 * prog, 56);
    ctx.strokeStyle = '#ff1744';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, -28, 340, 56);
    ctx.restore();
  }

  // Stage 5: Tracking Fan Railgun Telegraph
  if (boss.railFan) {
    const rf = boss.railFan;
    const locked = rf.t <= 0.30;
    const half = (rf.count - 1) / 2;
    ctx.save();
    ctx.strokeStyle = locked ? '#ff1744' : 'rgba(250,204,21,0.75)';
    ctx.lineWidth = locked ? 6 : 3;
    for (let k = 0; k < rf.count; k++) {
      const a = rf.baseAng + (k - half) * rf.spread;
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y - 10);
      ctx.lineTo(boss.x + Math.cos(a) * 840, boss.y + Math.sin(a) * 840);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Stage 6: Blood Hook Red-Line Telegraph & Chain
  if (boss.bloodHook) {
    const bh = boss.bloodHook;
    ctx.save();
    if (bh.stage === 'aim') {
      const prog = Math.max(0, Math.min(1, 1 - bh.t / Math.max(0.01, bh.maxT)));
      ctx.strokeStyle = 'rgba(255,23,68,0.9)';
      ctx.lineWidth = 4 + prog * 4;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(boss.x + Math.cos(bh.ang) * bh.maxLen, boss.y + Math.sin(bh.ang) * bh.maxLen);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const hx = boss.x + Math.cos(bh.ang) * bh.len;
      const hy = boss.y + Math.sin(bh.ang) * bh.len;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(boss.x, boss.y - 8); ctx.lineTo(hx, hy - 8); ctx.stroke();
      ctx.strokeStyle = '#ff1744';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ff1744';
      ctx.beginPath(); safeArc(ctx, hx, hy - 8, 12); ctx.fill();
    }
    ctx.restore();
  }

  // Stage 6: Chainsaw Spin Telegraph / Active Saw Ring
  if (boss.chainsawSpin) {
    const cs = boss.chainsawSpin;
    ctx.save();
    if (cs.stage === 'windup') {
      const prog = Math.max(0, Math.min(1, 1 - cs.t / Math.max(0.01, cs.maxT)));
      ctx.fillStyle = 'rgba(255,23,68,0.20)';
      ctx.beginPath(); safeArc(ctx, boss.x, boss.y, cs.r); ctx.fill();
      ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 5;
      ctx.beginPath(); safeArc(ctx, boss.x, boss.y, cs.r, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    } else {
      ctx.translate(boss.x, boss.y);
      ctx.rotate(runTime * 16);
      ctx.fillStyle = 'rgba(255,23,68,0.24)';
      ctx.beginPath(); safeArc(ctx, 0, 0, cs.r); ctx.fill();
      ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 5;
      ctx.beginPath(); safeArc(ctx, 0, 0, cs.r); ctx.stroke();
      for (let k = 0; k < 12; k++) {
        const a = (Math.PI * 2 / 12) * k;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (cs.r - 12), Math.sin(a) * (cs.r - 12));
        ctx.lineTo(Math.cos(a) * (cs.r + 12), Math.sin(a) * (cs.r + 12));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Stage 8: Dual Spiral Windup Magic Circle
  if (boss.dualSpiral && boss.dualSpiral.stage === 'windup') {
    const ds = boss.dualSpiral;
    const prog = Math.max(0, Math.min(1, 1 - ds.t / Math.max(0.01, ds.maxT)));
    ctx.save();
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 4;
    ctx.beginPath(); safeArc(ctx, boss.x, boss.y, 110, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#e040fb'; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, boss.x, boss.y, 92, Math.PI / 2, Math.PI / 2 - prog * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Stage 11: Blood Moon Domain Field
  if (boss.bloodMoon) {
    const bm = boss.bloodMoon;
    const pulse = Math.sin(runTime * 6) * 6;
    ctx.save();
    ctx.fillStyle = 'rgba(159,18,57,0.28)';
    ctx.beginPath(); safeArc(ctx, bm.x, bm.y, bm.r); ctx.fill();
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 4;
    ctx.beginPath(); safeArc(ctx, bm.x, bm.y, bm.r + pulse * 0.4); ctx.stroke();
    ctx.strokeStyle = 'rgba(253,164,175,0.65)'; ctx.lineWidth = 2;
    ctx.beginPath(); safeArc(ctx, bm.x, bm.y, bm.r * 0.62, runTime, runTime + Math.PI * 1.45); ctx.stroke();
    ctx.restore();
  }

  // Stage 11: Spiral Bat Barrage Windup Circle
  if (boss.batSpiral && boss.batSpiral.stage === 'windup') {
    const bs = boss.batSpiral;
    const prog = Math.max(0, Math.min(1, 1 - bs.t / Math.max(0.01, bs.maxT)));
    ctx.save();
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 4;
    ctx.beginPath(); safeArc(ctx, boss.x, boss.y, 102, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Stage 12: Dual-Track Cross Sweeping Beams
  if (boss.crossBeams) {
    const cb = boss.crossBeams;
    const tracks = [
      { ang: cb.angA, col: '#f59e0b' },
      { ang: cb.angA + Math.PI, col: '#f59e0b' },
      { ang: cb.angB, col: '#38bdf8' },
      { ang: cb.angB + Math.PI, col: '#38bdf8' }
    ];
    ctx.save();
    for (const tr of tracks) {
      const lx = boss.x + Math.cos(tr.ang) * 860;
      const ly = boss.y + Math.sin(tr.ang) * 860;
      ctx.strokeStyle = cb.stage === 'aim' ? 'rgba(255,42,85,0.78)' : tr.col;
      ctx.lineWidth = cb.stage === 'aim' ? 5 : 26;
      if (cb.stage === 'aim') ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y - 10);
      ctx.lineTo(lx, ly);
      ctx.stroke();
      ctx.setLineDash([]);
      if (cb.stage === 'fire') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 8;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Pending Construct Spawn Telegraphs (Coils, Ice Pillars, Eggs, Pylons, Bone Spikes, Mirages)
  for (const ps of boss.pendingSpawns) {
    const prog = Math.max(0, Math.min(1, 1 - ps.t / Math.max(0.01, ps.maxT)));
    const col = ps.kind === 'coil' ? '#00e5ff'
      : ps.kind === 'icePillar' ? '#7ce8ff'
      : ps.kind === 'egg' ? '#76ff03'
      : ps.kind === 'boneSpike' ? '#e7d7c1'
      : ps.kind === 'mirage' ? '#22d3ee'
      : '#facc15';
    ctx.save();
    ctx.fillStyle = 'rgba(255,30,30,0.18)';
    ctx.beginPath(); safeArc(ctx, ps.x, ps.y, ps.r + 8); ctx.fill();
    ctx.strokeStyle = '#ff2a00'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, ps.x, ps.y, ps.r + 8); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.beginPath(); safeArc(ctx, ps.x, ps.y, ps.r + 8, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Standard Charge Red-Line Telegraph
  if (boss.charge && boss.charge.stage === 'aim') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,30,0,0.88)';
    ctx.lineWidth = boss.charge.swoop ? 10 : 6;
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y);
    ctx.lineTo(boss.x + Math.cos(boss.charge.ang) * (boss.charge.swoop ? 860 : 720), boss.y + Math.sin(boss.charge.ang) * (boss.charge.swoop ? 860 : 720));
    ctx.stroke();
    if (boss.charge.swoop) {
      ctx.strokeStyle = '#ffe600';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Multi-Beam Laser Telegraph & Fire
  if (boss.laser) {
    const beams = boss.laser.beams || 1;
    const beamCol = boss.laser.col || '#ff1744';
    for (let k = 0; k < beams; k++) {
      const a = boss.laser.ang + (Math.PI * 2 / beams) * k;
      const lx = boss.x + Math.cos(a) * 780;
      const ly = boss.y + Math.sin(a) * 780;
      ctx.strokeStyle = boss.laser.stage === 'aim' ? 'rgba(255,200,0,0.72)' : beamCol;
      ctx.lineWidth = boss.laser.stage === 'aim' ? 4 : 22;
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y - 10);
      ctx.lineTo(lx, ly);
      ctx.stroke();
      if (boss.laser.stage === 'fire') {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 7;
        ctx.stroke();
      }
    }
  }

  // Telegraphed Ground Bombs (with expanding fill progress)
  for (const bm of boss.bombs) {
    const prog = bm.maxT ? Math.max(0, Math.min(1, 1 - bm.t / bm.maxT)) : 0.5;
    ctx.fillStyle = 'rgba(255,20,0,0.20)';
    ctx.strokeStyle = bm.col || '#ff2a00';
    ctx.lineWidth = 3;
    ctx.beginPath();
    safeArc(ctx, bm.x, bm.y, bm.r);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,40,0,0.26)';
    ctx.beginPath();
    safeArc(ctx, bm.x, bm.y, bm.r * prog);
    ctx.fill();
  }
};

/* ==================== DESTRUCTIBLE BOSS CONSTRUCTS & AFTERIMAGES RENDERER ==================== */
export const renderBossConstructs = (ctx, boss, runTime = 0) => {
  if (!boss) return;

  // Stage 5: Valkyrie Afterimages
  for (const ai of boss.afterimages) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ai.life * 2.4);
    ctx.translate(ai.x, ai.y - 10);
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.moveTo(0, -34); ctx.lineTo(22, 0); ctx.lineTo(0, 32); ctx.lineTo(-22, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  for (const c of boss.constructs) {
    ctx.save();
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 12, c.r * 0.95, c.r * 0.45, 0, 0, Math.PI * 2); ctx.fill();

    if (c.kind === 'coil') {
      ctx.fillStyle = c.flash > 0 ? '#fff' : '#1e293b';
      ctx.fillRect(c.x - 14, c.y - 34, 28, 38);
      ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; ctx.strokeRect(c.x - 14, c.y - 34, 28, 38);
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 38, 10 + Math.sin(runTime * 16) * 2); ctx.fill();
    } else if (c.kind === 'icePillar') {
      ctx.fillStyle = c.flash > 0 ? '#fff' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(c.x - 24, c.y + 8);
      ctx.lineTo(c.x - 18, c.y - 46);
      ctx.lineTo(c.x, c.y - 62);
      ctx.lineTo(c.x + 18, c.y - 46);
      ctx.lineTo(c.x + 24, c.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2.5; ctx.stroke();
    } else if (c.kind === 'egg') {
      const pulse = Math.sin(runTime * 14) * 2.5;
      ctx.fillStyle = c.flash > 0 ? '#fff' : '#365314';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 8, c.r + pulse); ctx.fill();
      ctx.strokeStyle = '#76ff03'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ff1744';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 10, 7 + pulse * 0.4); ctx.fill();
      // Prominent hatch countdown ring
      const ratio = Math.max(0, Math.min(1, c.hatchTimer / Math.max(0.1, c.maxHatch)));
      ctx.strokeStyle = ratio < 0.35 ? '#ff1744' : '#ffe600';
      ctx.lineWidth = 4;
      ctx.beginPath();
      safeArc(ctx, c.x, c.y - 8, c.r + 8, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
      ctx.stroke();
    } else if (c.kind === 'boneSpike') {
      // Jagged rising skeletal spike cage pillar
      ctx.fillStyle = c.flash > 0 ? '#fff' : '#d6c7b2';
      ctx.beginPath();
      ctx.moveTo(c.x - 18, c.y + 8);
      ctx.lineTo(c.x - 10, c.y - 38);
      ctx.lineTo(c.x, c.y - 56);
      ctx.lineTo(c.x + 11, c.y - 34);
      ctx.lineTo(c.x + 18, c.y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#57534e'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#34d399';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 22, 4.5); ctx.fill();
    } else if (c.kind === 'mirage') {
      // Quantum holographic diamond clone
      const hover = Math.sin(runTime * 8 + c.orbitAng) * 5;
      ctx.globalAlpha = 0.78 + Math.sin(runTime * 20) * 0.14;
      ctx.translate(c.x, c.y - 10 + hover);
      ctx.fillStyle = c.flash > 0 ? '#fff' : 'rgba(34,211,238,0.45)';
      ctx.beginPath();
      ctx.moveTo(0, -34); ctx.lineTo(24, 0); ctx.lineTo(0, 34); ctx.lineTo(-24, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); safeArc(ctx, 0, 0, 7); ctx.fill();
      ctx.translate(-c.x, -(c.y - 10 + hover));
      ctx.globalAlpha = 1;
    } else if (c.kind === 'pylon') {
      // Energy tether beam to Boss
      ctx.strokeStyle = 'rgba(250,204,21,0.58)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - 14); ctx.lineTo(boss.x, boss.y - 14); ctx.stroke();
      ctx.fillStyle = c.flash > 0 ? '#fff' : '#334155';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 12, c.r); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ffe600';
      ctx.beginPath(); safeArc(ctx, c.x, c.y - 12, 9 + Math.sin(runTime * 10) * 2); ctx.fill();
    }

    // Construct HP Bar
    if (c.maxHp > 0) {
      const pct = Math.max(0, c.hp / c.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(c.x - 20, c.y - c.r - 24, 40, 5);
      ctx.fillStyle = c.kind === 'icePillar' ? '#7ce8ff'
        : c.kind === 'pylon' ? '#facc15'
        : c.kind === 'boneSpike' ? '#e7d7c1'
        : c.kind === 'mirage' ? '#22d3ee'
        : '#76ff03';
      ctx.fillRect(c.x - 20, c.y - c.r - 24, 40 * pct, 5);
    }
    ctx.restore();
  }
};

/* ==================== BOSS 7-12 THEMED AI (batch B) ==================== */
const councilPos = (e, i, rt) => {
  const a = rt * 0.6 + i * Math.PI / 2;
  return { x: e.x + Math.cos(a) * 84, y: e.y - 10 + Math.sin(a) * 52 };
};

const lateBossAI = (e, id, pat, dx, dy, runTime, hooks) => {
  const { player, enemies, eBullets } = hooks;
  const aim = Math.atan2(dy, dx);
  const p1 = e.phase === 1;
  const B = (x, y, a, s, col, r = 7, dmg = 15, ex) => pushBossBullet(eBullets, Object.assign({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r, dmg, col, life: 3.2 }, ex));
  const ring = (x, y, n, off, s, col, r = 7) => { for (let k = 0; k < n; k++) B(x, y, off + (Math.PI * 2 / n) * k, s, col, r); };
  const bombAt = (n, rr, col, dmg, extra) => {
    for (let k = 0; k < n; k++) {
      const pos = clampArena(k === 0 ? player.x : player.x + (Math.random() - 0.5) * 380, k === 0 ? player.y : player.y + (Math.random() - 0.5) * 300, 80);
      e.bombs.push(Object.assign({ x: pos.x, y: pos.y, r: rr, t: 0.9, maxT: 0.9, col, dmg }, extra));
    }
  };
  AudioSys.sfx('siren');

  if (id === 6) {            // 冰霜甲蟲領主：冰霜衝撞／直線冰刺／寒冰碎片
    if (pat === 0) {
      e.charge = { stage: 'aim', ang: aim, t: p1 ? 0.6 : 0.74, dur: 0.4, spd: 980 };
      for (let k = -1; k <= 1; k++) B(e.x, e.y, aim + Math.PI + k * 0.35, 220, '#bfeaff', 8);
    } else if (pat === 1) {
      const n = p1 ? 7 : 5;
      for (let k = 0; k < n; k++) { const off = (k - (n - 1) / 2) * 34; B(e.x - Math.sin(aim) * off, e.y + Math.cos(aim) * off, aim, 420, '#7ce8ff', 6, 16); }
    } else {
      ring(e.x, e.y, p1 ? 14 : 10, runTime, 260, '#e0f7ff', 6);
      bombAt(3, 72, '#7ce8ff', 18);
    }
  } else if (id === 7) {     // 拉格納羅斯：擴散烈焰環／熔岩噴泉
    if (pat === 0) {
      e.charge = null; Vfx.addShockwave(e.x, e.y, 150, '#ff6a00', { lineWidth: 6, life: 0.35 });
      ring(e.x, e.y, 18, 0, 230, '#ff6a00', 8); ring(e.x, e.y, 18, Math.PI / 18, 330, '#ffb300', 6);
    } else if (pat === 1) {
      bombAt(p1 ? 7 : 5, 78, '#ff4d1a', 22, { leaveLava: true });
      hooks.showBanner('🌋 熔岩噴泉！', 1.6);
    } else {
      for (let k = 0; k < 3; k++) ring(e.x, e.y, 12, k * 0.3 + runTime, 190 + k * 70, '#ff8a00', 7);
    }
  } else if (id === 8) {     // 軌道砲陣：橘黃雷射束／光彈網
    if (pat === 0) {
      e.laser = { stage: 'aim', ang: aim - 0.65, t: 0.8, dur: 1.9, rotSpd: 0.8, beams: p1 ? 4 : 3, col: '#fb923c' };
    } else if (pat === 1) {
      for (const [ox, oy] of [[-78, -30], [78, -30], [-100, 14], [100, 14]]) {
        const a = Math.atan2(player.y - (e.y + oy), player.x - (e.x + ox));
        for (let k = -1; k <= 1; k++) B(e.x + ox, e.y + oy, a + k * 0.18, 340, '#fbbf24', 7);
      }
    } else {
      for (let k = 0; k < 9; k++) { const x = 100 + (WORLD_W - 200) * k / 8; B(x, 60, Math.PI / 2, 250, '#fb923c', 7); B(x, WORLD_H - 60, -Math.PI / 2, 250, '#fbbf24', 7); }
      bombAt(3, 70, '#fb923c', 18);
    }
  } else if (id === 9) {     // 古雷曼格＋2 熔火獵犬
    const hounds = enemies.filter(h => h.hound && h.hp > 0);
    if (!e.houndsSpawned) {
      e.houndsSpawned = true;
      for (let k = 0; k < 2; k++) {
        hooks.spawnEnemy('swarmer', e.x + (k ? 110 : -110), e.y + 60);
        const h = enemies[enemies.length - 1];
        if (h) { h.hound = true; h.r = 15; h.hp = h.maxHp = Math.round(h.hp * 2.2); h.spd *= 1.5; h.side = k ? 1 : -1; h.col = '#ff6a00'; }
      }
      hooks.showBanner('🐕‍🔥 兩隻機械熔火獵犬護衛出擊！', 2.4);
    }
    if (pat === 0) {                      // 重拳砸地：扇形熔岩震波
      Vfx.addShockwave(e.x, e.y, 170, '#ff4d1a', { lineWidth: 7, life: 0.4 });
      for (let k = -4; k <= 4; k++) B(e.x, e.y, aim + k * 0.2, 300, '#ff6a00', 9, 17);
      bombAt(3, 82, '#ff4d1a', 22, { leaveLava: true });
    } else if (pat === 1) {
      e.charge = { stage: 'aim', ang: aim, t: 0.62, dur: 0.36, spd: 900 };
    } else {
      for (const h of hounds) for (let k = -1; k <= 1; k++) B(h.x, h.y, Math.atan2(player.y - h.y, player.x - h.x) + k * 0.2, 300, '#ffb300', 6, 12);
    }
  } else if (id === 10) {    // 虛空議會 4 魔王（共用總血條）
    const role = (e.councilIdx = ((e.councilIdx || 0) + 1) % 4);
    const c = councilPos(e, role, runTime);
    const a = Math.atan2(player.y - c.y, player.x - c.x);
    e.atkCd *= 0.62;
    if (role === 0) {                     // 巨盾坦克：戰錘震盪波
      Vfx.addShockwave(c.x, c.y, 140, '#a855f7', { lineWidth: 6, life: 0.35 });
      ring(c.x, c.y, 14, runTime, 250, '#a855f7', 8);
    } else if (role === 1) {              // 雙刃刺客：交叉斬擊
      e.charge = { stage: 'aim', ang: aim, t: 0.5, dur: 0.3, spd: 1000 };
      for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) B(c.x, c.y, a + s * 0.6 + k * 0.07, 380, '#d8b4fe', 6, 14);
    } else if (role === 2) {              // 大法師：追蹤法球＋紫電射線
      for (let k = -1; k <= 1; k++) B(c.x, c.y, a + k * 0.5, 215, '#c084fc', 10, 16, { homing: true, turnRate: 2.4, life: 4.2 });
      e.laser = { stage: 'aim', ang: aim - 0.5, t: 0.8, dur: 1.5, rotSpd: 0.9, beams: 1, col: '#a855f7' };
    } else {                              // 重砲蜘蛛：雙管重砲＋微型飛彈
      for (const s of [-1, 1]) B(c.x + s * 10, c.y, a + s * 0.05, 400, '#9333ea', 11, 20);
      for (let k = 0; k < 6; k++) B(c.x, c.y, a + (k - 2.5) * 0.35, 190, '#e9d5ff', 5, 12, { homing: true, turnRate: 1.8, life: 3.6 });
    }
  } else {                   // 12 煉獄帝王
    if (pat === 0) {                      // 金色火浪橫掃
      const gap = 160 + Math.random() * (WORLD_H - 320);
      for (let y = 60; y < WORLD_H - 40; y += 56) if (Math.abs(y - gap) > 90) B(40, y, 0, 300, '#fbbf24', 9, 17, { life: 6 });
    } else if (pat === 1) {               // 六翼羽毛火雨
      for (let k = 0; k < 6; k++) { const wx = e.x + (k - 2.5) * 34; for (let j = 0; j < 2; j++) B(wx, e.y - 20, Math.PI / 2 + (k - 2.5) * 0.14 + (j ? 0.07 : 0), 230 + j * 70, '#ff5a1f', 6, 14); }
      bombAt(4, 70, '#ff5a1f', 20);
    } else {                              // 十字審判斬擊
      e.crossBeams = { stage: 'aim', angA: aim, angB: aim + Math.PI / 2, rotSpd: p1 ? 0.7 : 0.55, t: 0.85, maxT: 0.85, dur: p1 ? 2.4 : 2.0 };
      hooks.showBanner('⚔️ 十字審判斬擊！', 2.0);
    }
  }
};

/* ==================== NEW HEAVY-MECH CHASSIS (replaces legacy bodies; batch B) ==================== */
const PAL = [['#2a1c1a', '#ff4d1a', '#ffe600'], ['#1e293b', '#00e5ff', '#7ce8ff'], ['#1e3a4a', '#7ce8ff', '#e0f7ff'], ['#14271a', '#76ff03', '#d9ffb0'], ['#2a1a3a', '#c084fc', '#f0abfc'], ['#3a0f14', '#ff1744', '#ffb3c0']];
const gl = (ctx, x, y, r, col, al) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al; ctx.fillStyle = col; ctx.beginPath(); safeArc(ctx, x, y, r); ctx.fill(); ctx.restore(); };
const ln = (ctx, pts, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); };
const poly = (ctx, pts, fill, stroke, w = 2) => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.stroke(); } };

const drawHeavyChassis = (ctx, e, t, id, hit) => {   // stages 1-6 torso + base (parts overlay drawn afterwards)
  const [m, edge, core] = PAL[id];
  ctx.fillStyle = '#15171c'; ctx.beginPath(); ctx.roundRect(-62, 30, 124, 18, 6); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 2.5; ctx.stroke();
  for (let k = 0; k < 6; k++) { ctx.fillStyle = '#2b2f38'; ctx.fillRect(-54 + k * 19, 34, 12, 10); }
  poly(ctx, [[-50, 30], [-60, -14], [-34, -40], [34, -40], [60, -14], [50, 30]], hit ? '#fff' : m, edge, 3);
  poly(ctx, [[-22, -40], [-16, -58], [16, -58], [22, -40]], hit ? '#fff' : '#101318', edge, 2);
  ctx.fillStyle = core; ctx.fillRect(-12, -50, 24, 5);
  const cr = 14 + Math.sin(t * 6) * 2.5;
  gl(ctx, 0, -2, cr + 8, edge, 0.4); ctx.fillStyle = core; ctx.beginPath(); safeArc(ctx, 0, -2, cr); ctx.fill();
  for (const s of [-1, 1]) { poly(ctx, [[s * 46, -30], [s * 74, -22], [s * 70, -2], [s * 50, 0]], hit ? '#fff' : '#20242c', edge, 2.5); }
};

const drawLateBoss = (ctx, e, t, id, hit, rt) => {
  const a = 0.5 + 0.5 * Math.sin(t * 2.6);
  const wind = e.atkCd !== undefined && e.atkCd < 0.5;
  if (id === 6) {            // 冰霜甲蟲領主
    for (let k = 0; k < 6; k++) {
      const s = k < 3 ? -1 : 1, j = k % 3, ph = Math.sin(t * 5 + k * 1.9) * 7;
      const x0 = s * 30, y0 = -6 + j * 18, kx = s * (58 + j * 4), ky = y0 - 12 + ph, fx = s * (74 + j * 6), fy = y0 + 18 + ph * 0.6;
      ln(ctx, [[x0, y0], [kx, ky], [fx, fy]], '#9bd4ff', 5); ln(ctx, [[x0, y0], [kx, ky], [fx, fy]], '#1e3a5f', 2);
    }
    ctx.fillStyle = hit ? '#fff' : '#cfeaff'; ctx.beginPath(); ctx.ellipse(0, 6, 54, 44, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -36); ctx.lineTo(0, 48); ctx.stroke();
    for (const s of [-1, 1]) { ln(ctx, [[s * 14, -22], [s * 30, 0], [s * 24, 28]], '#e0f7ff', 4); gl(ctx, s * 30, 0, 7, '#7ce8ff', 0.6 + 0.3 * a); }
    ctx.fillStyle = '#1e3a5f'; ctx.beginPath(); safeArc(ctx, 0, -38, 15); ctx.fill(); ctx.fillStyle = '#7ce8ff'; ctx.fillRect(-9, -41, 5, 4); ctx.fillRect(4, -41, 5, 4);
    for (const s of [-1, 1]) {                     // 尖刺冰盾巨鉗
      const open = wind ? 0.9 : 0.3 + a * 0.3, ax = s * 70, ay = -4;
      poly(ctx, [[ax - s * 6, ay - 26], [ax + s * 18, ay - 4], [ax - s * 6, ay + 22]], '#bfeaff', '#38bdf8', 2.5);
      for (const j of [-1, 1]) poly(ctx, [[ax, ay + 20], [ax + s * 14 + j * 16 * open, ay + 50], [ax + s * 2 + j * 4, ay + 26]], '#e0f7ff', '#38bdf8', 2);
    }
  } else if (id === 7) {     // 拉格納羅斯
    for (let k = 0; k < 4; k++) {
      ctx.save(); ctx.translate(0, 34); ctx.rotate(t * (2.4 - k * 0.4) * (k % 2 ? -1 : 1)); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = ['#ff3d00', '#ff6a00', '#ffb300', '#ffe600'][k]; ctx.globalAlpha = 0.75; ctx.lineWidth = 5 - k;
      ctx.beginPath(); ctx.ellipse(0, 0, 66 - k * 11, 20 - k * 3, 0, 0.3, 5.4); ctx.stroke(); ctx.restore();
    }
    poly(ctx, [[-28, 30], [-44, -14], [-30, -44], [30, -44], [44, -14], [28, 30]], hit ? '#fff' : '#2b1d1a', '#ff6a00', 3);
    gl(ctx, 0, -6, 22 + 4 * a, '#ff6a00', 0.5); ctx.fillStyle = '#ffb300'; ctx.beginPath(); safeArc(ctx, 0, -6, 11); ctx.fill();
    ctx.fillStyle = '#1b1210'; ctx.beginPath(); safeArc(ctx, 0, -56, 14); ctx.fill(); ctx.fillStyle = '#ffe600'; ctx.fillRect(-8, -58, 16, 4);
    for (let k = 0; k < 3; k++) { ctx.fillStyle = '#ff6a00'; ctx.beginPath(); ctx.moveTo(-10 + k * 10, -66); ctx.lineTo(-5 + k * 10, -86 - 6 * Math.sin(t * 9 + k)); ctx.lineTo(k * 10, -66); ctx.fill(); }
    const sw = (wind ? 0.8 : Math.sin(t * 2.2) * 0.3);        // 高舉釘頭巨錘薩弗拉斯
    for (const s of [-1, 1]) ln(ctx, [[s * 40, -26], [s * 30 + sw * 20, -66]], '#4b2a22', 9);
    ctx.save(); ctx.translate(sw * 20, -66); ctx.rotate(sw * 0.5);
    ln(ctx, [[0, 40], [0, -10]], '#5b4636', 6); ctx.fillStyle = hit ? '#fff' : '#3f2a24'; ctx.fillRect(-34, -40, 68, 30); ctx.strokeStyle = '#ff6a00'; ctx.lineWidth = 3; ctx.strokeRect(-34, -40, 68, 30);
    ctx.fillStyle = '#ffb300'; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(-30 + k * 15, -40); ctx.lineTo(-24 + k * 15, -52); ctx.lineTo(-18 + k * 15, -40); ctx.fill(); }
    gl(ctx, 0, -25, 26, '#ff6a00', 0.35); ctx.restore();
  } else if (id === 8) {     // 浮游光束砲陣指揮官
    ctx.fillStyle = 'rgba(251,146,60,0.18)'; ctx.beginPath(); ctx.ellipse(0, 52, 44, 10, 0, 0, 6.283); ctx.fill();
    for (let k = 0; k < 4; k++) {                  // 四組獨立懸浮瞄準的軌道光束砲翼
      const s = k < 2 ? -1 : 1, up = k % 2 ? 1 : -1;
      const wx = s * (84 + (k % 2) * 20), wy = -34 + (k % 2) * 46 + Math.sin(t * 2 + k * 1.3) * 5;
      const ang = (s > 0 ? 0 : Math.PI) + Math.sin(t * 1.6 + k) * 0.25;
      ctx.save(); ctx.translate(wx, wy); ctx.rotate(ang);
      poly(ctx, [[-26, -9], [20, -6], [26, 0], [20, 6], [-26, 9]], '#9aa4b2', '#fb923c', 2.5);
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(18, -3, 16, 6); ctx.restore();
      gl(ctx, wx + Math.cos(ang) * 32, wy + Math.sin(ang) * 32, 6 + 3 * a + (e.laser ? 4 : 0), '#fb923c', 0.8);
    }
    poly(ctx, [[-34, 36], [-48, -6], [-30, -40], [30, -40], [48, -6], [34, 36]], hit ? '#fff' : '#9aa4b2', '#64748b', 3);
    poly(ctx, [[-18, -40], [-12, -62], [12, -62], [18, -40]], hit ? '#fff' : '#cbd5e1', '#fb923c', 2.5);
    ctx.fillStyle = '#fb923c'; ctx.fillRect(-12, -54, 24, 5); gl(ctx, 0, -4, 16 + 3 * a, '#fbbf24', 0.6);
    ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 2; ctx.strokeRect(-20, 10, 40, 14);
  } else if (id === 9) {     // 焚化者古雷曼格
    const pound = e.atkCd < 0.5 ? -16 : Math.sin(t * 3) * 6;
    poly(ctx, [[-36, 38], [-62, -8], [-44, -48], [44, -48], [62, -8], [36, 38]], hit ? '#fff' : '#1d1a1c', '#ff4d1a', 3.5);
    ctx.fillStyle = '#0b0809'; ctx.fillRect(-24, -26, 48, 40);
    for (let k = 0; k < 5; k++) { ctx.fillStyle = k % 2 ? '#ff6a00' : '#b91c1c'; ctx.fillRect(-22, -24 + k * 8, 44, 3); }
    for (let k = 0; k < 4; k++) { const dy2 = ((t * 30 + k * 11) % 40); ctx.fillStyle = '#ffb300'; ctx.beginPath(); safeArc(ctx, -15 + k * 10, 14 + dy2, 2.6); ctx.fill(); }
    gl(ctx, 0, -6, 30, '#ff4d1a', 0.25 + 0.15 * a);
    ctx.fillStyle = '#15110f'; ctx.beginPath(); ctx.roundRect(-18, -66, 36, 22, 6); ctx.fill(); ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#ffb300'; ctx.fillRect(-11, -58, 8, 4); ctx.fillRect(3, -58, 8, 4);
    for (const s of [-1, 1]) { const py = -4 + (s > 0 ? pound : -pound); ln(ctx, [[s * 54, -20], [s * 76, py]], '#2a2224', 14); ctx.fillStyle = hit ? '#fff' : '#2a2224'; ctx.fillRect(s * 76 - 15, py - 4, 30, 34); ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 2.5; ctx.strokeRect(s * 76 - 15, py - 4, 30, 34); gl(ctx, s * 76, py + 26, 12, '#ff6a00', 0.5); }
  } else if (id === 10) {    // 虛空議會 4 魔王（頭像共用總血條）
    gl(ctx, 0, -6, 26 + 4 * a, '#a855f7', 0.55); poly(ctx, [[0, -26], [14, -6], [0, 16], [-14, -6]], hit ? '#fff' : '#3b0764', '#d8b4fe', 2.5);
    for (let i = 0; i < 4; i++) {
      const c = councilPos(e, i, rt), x = c.x - e.x, y = c.y - (e.y - 10), f = i === 1 ? Math.sin(rt * 20) * 0.0 : 0;
      ctx.save(); ctx.translate(x, y);
      gl(ctx, 0, 0, 26, '#a855f7', 0.22);
      if (i === 0) { ctx.fillStyle = hit ? '#fff' : '#1b1028'; ctx.fillRect(-18, -18, 36, 40); ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2.5; ctx.strokeRect(-18, -18, 36, 40); poly(ctx, [[-26, -14], [-6, -20], [-6, 20], [-26, 12]], '#6d28d9', '#e9d5ff', 2.5); ln(ctx, [[20, -10], [20, 22]], '#6b7280', 4); ctx.fillStyle = '#c084fc'; ctx.fillRect(12, -16, 16, 10); }
      else if (i === 1) { ctx.fillStyle = hit ? '#fff' : '#1b1028'; poly(ctx, [[0, -20], [12, 20], [-12, 20]], '#1b1028', '#a855f7', 2.5); ctx.rotate(Math.sin(rt * 6) * 0.3); for (const s of [-1, 1]) ln(ctx, [[s * 6, 0], [s * 30, -22]], '#e9d5ff', 4); gl(ctx, -26 + f, -18, 5, '#d8b4fe', 0.8); gl(ctx, 26, -18, 5, '#d8b4fe', 0.8); }
      else if (i === 2) { ctx.fillStyle = hit ? '#fff' : '#1b1028'; poly(ctx, [[-14, 20], [0, -16], [14, 20]], '#1b1028', '#a855f7', 2.5); for (let k = 0; k < 5; k++) { const aa = rt * 2 + k * 1.2566; gl(ctx, Math.cos(aa) * 20, -26 + Math.sin(aa) * 6, 4, '#e9d5ff', 0.9); } }
      else { ctx.fillStyle = hit ? '#fff' : '#1b1028'; ctx.beginPath(); ctx.ellipse(0, 4, 20, 13, 0, 0, 6.283); ctx.fill(); ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 2.5; ctx.stroke(); for (let k = 0; k < 4; k++) { const s = k < 2 ? -1 : 1; ln(ctx, [[s * 14, 4], [s * 28, -4 + (k % 2) * 16 + Math.sin(rt * 6 + k) * 3], [s * 34, 20]], '#6d28d9', 3); } for (const s of [-1, 1]) { ctx.fillStyle = '#9333ea'; ctx.fillRect(s * 8 - 2, -18, 4, 18); } }
      ctx.restore();
    }
  } else {                   // 12 六翼墮落煉獄帝王
    for (let k = 0; k < 6; k++) {                  // 六片獨立扇動烈焰機甲翼
      const s = k < 3 ? -1 : 1, j = k % 3, fl = Math.sin(t * 4 + k * 0.9) * 0.14;
      ctx.save(); ctx.rotate(s * (0.5 + j * 0.42 + fl)); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8;
      ctx.fillStyle = ['#ff3d00', '#ff7a00', '#ffb300'][j]; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(s * (96 - j * 8), -42 + j * 22); ctx.lineTo(s * 40, 10); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.save(); ctx.translate(0, -76); ctx.rotate(t * 1.3);   // 旋轉燃燒符文光環
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; ctx.beginPath(); safeArc(ctx, 0, 0, 24); ctx.stroke();
    for (let k = 0; k < 6; k++) { ctx.rotate(1.0472); gl(ctx, 24, 0, 4, '#ff5a1f', 0.9); ctx.fillStyle = '#fbbf24'; ctx.fillRect(21, -1.5, 6, 3); }
    ctx.restore();
    poly(ctx, [[-34, 40], [-48, -10], [-28, -46], [28, -46], [48, -10], [34, 40]], hit ? '#fff' : '#14100a', '#fbbf24', 3.5);   // 黑金胸甲
    for (const x of [-18, 0, 18]) { ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 7, 24); ctx.lineTo(x - 7, -8); ctx.arc(x, -8, 7, Math.PI, 0); ctx.lineTo(x + 7, 24); ctx.stroke(); gl(ctx, x, 8, 5, '#ff5a1f', 0.45); }
    ctx.fillStyle = '#14100a'; ctx.beginPath(); safeArc(ctx, 0, -56, 15); ctx.fill(); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#ff5a1f'; ctx.fillRect(-9, -58, 18, 4);
    const sw = wind ? 0.9 : Math.sin(t * 1.8) * 0.2;           // 巨型煉獄審判魔劍
    ctx.save(); ctx.translate(58, -4); ctx.rotate(sw);
    ln(ctx, [[0, 24], [0, -4]], '#3f2a10', 7); ctx.fillStyle = '#fbbf24'; ctx.fillRect(-14, -8, 28, 6);
    poly(ctx, [[-8, -8], [8, -8], [10, -92], [0, -112], [-10, -92]], '#fde68a', '#ff5a1f', 2.5); gl(ctx, 0, -56, 16, '#ff5a1f', 0.4); ctx.restore();
    ln(ctx, [[36, -30], [58, 0]], '#14100a', 9);
  }
};

/* Articulated bespoke parts for bosses 1-6 (overlay on new chassis; animated joints, additive glows only) */

const drawBossParts = (ctx, e, t, id, hit) => {
  const a = 0.5 + 0.5 * Math.sin(t * 2.6);                 // open/close cycle
  const wind = (e.atkCd !== undefined && e.atkCd < 0.5) ? 1 : 0; // wind-up strike pose
  const glow = (x, y, r, col, al) => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al; ctx.fillStyle = col; ctx.beginPath(); safeArc(ctx, x, y, r); ctx.fill(); ctx.restore(); };
  const line = (pts, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); };
  ctx.save();
  if (id === 0) {          // crane mech: hazard pauldrons + hydraulic pincers
    for (const s of [-1, 1]) {
      ctx.fillStyle = hit ? '#fff' : '#facc15'; ctx.fillRect(s * 52 - 14, -44, 28, 16);
      ctx.fillStyle = '#111'; for (let k = 0; k < 3; k++) ctx.fillRect(s * 52 - 12 + k * 9, -44, 4, 16);
      const open = (wind ? 0.9 : 0.25 + a * 0.35);
      const ax = s * 66, ay = 4;
      line([[s * 44, -8], [ax, ay + 10]], '#94a3b8', 7);
      for (const j of [-1, 1]) { line([[ax, ay + 10], [ax + s * 8 + j * 14 * open * 1.4, ay + 34 + (j === -1 ? 0 : 2)]], '#e2e8f0', 6); line([[ax, ay + 10], [ax + s * 8 + j * 14 * open * 1.4, ay + 34]], '#475569', 2.5); }
    }
    glow(0, 2, 22, '#ff4d1a', 0.35 + 0.2 * a);
  } else if (id === 1) {   // mech scorpion: segmented body, raised laser tail, drill + saw
    for (let k = 0; k < 3; k++) { ctx.fillStyle = hit ? '#fff' : '#3b1d17'; ctx.beginPath(); ctx.ellipse(0, 26 + k * 12, 34 - k * 6, 8, 0, 0, 6.283); ctx.fill(); ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 1.6; ctx.stroke(); }
    const sw = Math.sin(t * 2.2) * 8;
    const tail = [[0, 30], [-4, 52], [-20 + sw, 62], [-26 + sw, 40], [-14 + sw, 22]];
    line(tail.map(p => [p[0], p[1] - 34]), '#7f1d1d', 8); line(tail.map(p => [p[0], p[1] - 34]), '#ef4444', 2.5);
    glow(-14 + sw, -12, 8 + 3 * a + wind * 6, '#ff2a2a', 0.7);
    ctx.save(); ctx.translate(46, 6); ctx.rotate(t * 16); ctx.fillStyle = '#cbd5e1';
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(14, 0); ctx.lineTo(0, 4); ctx.fill(); ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ctx.save(); ctx.translate(-46, 6); ctx.rotate(-t * 12); ctx.fillStyle = '#94a3b8'; ctx.beginPath(); safeArc(ctx, 0, 0, 13); ctx.fill();
    ctx.fillStyle = '#111'; for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.fillRect(10, -2, 6, 4); } ctx.restore();
  } else if (id === 2) {   // twin toxin tanks + gas mask + giant needle arm
    for (const s of [-1, 1]) {
      const px = s * 34, py = -34, r = 13 + a * 2;
      ctx.fillStyle = '#10261a'; ctx.beginPath(); ctx.roundRect(px - 11, py - 18, 22, 36, 8); ctx.fill();
      ctx.strokeStyle = '#76ff03'; ctx.lineWidth = 2; ctx.stroke();
      glow(px, py, r, '#76ff03', 0.35 + 0.35 * a);
    }
    ctx.fillStyle = hit ? '#fff' : '#1f2937'; ctx.beginPath(); safeArc(ctx, 0, -6, 11); ctx.fill();
    ctx.fillStyle = '#76ff03'; ctx.fillRect(-7, -9, 5, 4); ctx.fillRect(2, -9, 5, 4); ctx.fillStyle = '#374151'; ctx.fillRect(-4, -2, 8, 8);
    const th = wind ? 22 : 6 * a;
    line([[34, 4], [52 + th, 12]], '#6b7280', 7); line([[50 + th, 12], [86 + th, 26]], '#d9ffb0', 3.5); glow(86 + th, 26, 4, '#76ff03', 0.8);
  } else if (id === 3) {   // thunder lord: 4 tesla towers + arc axes
    for (let k = 0; k < 4; k++) {
      const tx = (k - 1.5) * 24, ty = -50 - (k % 2) * 8;
      ctx.fillStyle = '#1e293b'; ctx.fillRect(tx - 3, ty, 6, 22); ctx.fillStyle = '#6d5dfc'; ctx.beginPath(); safeArc(ctx, tx, ty, 5); ctx.fill();
      glow(tx, ty, 11, '#a78bfa', 0.35 + 0.35 * Math.abs(Math.sin(t * 9 + k * 1.7)));
      if (Math.sin(t * 7 + k * 2.3) > 0.35) line([[tx, ty], [tx + 10 * Math.sin(t * 31 + k), ty - 12], [tx - 6, ty - 22]], '#c4b5fd', 1.6);
    }
    for (const s of [-1, 1]) {
      const sw = Math.sin(t * 2 + s) * 0.3 + (wind ? s * 0.9 : 0), hx = s * 50, hy = 6;
      line([[hx, hy], [hx + Math.sin(sw) * 34 * s, hy - Math.cos(sw) * 34]], '#475569', 4);
      const ex = hx + Math.sin(sw) * 34 * s, ey = hy - Math.cos(sw) * 34;
      ctx.fillStyle = '#818cf8'; ctx.beginPath(); ctx.moveTo(ex, ey - 12); ctx.lineTo(ex + s * 18, ey); ctx.lineTo(ex, ey + 12); ctx.fill();
      glow(ex + s * 8, ey, 12, '#6d5dfc', 0.45);
    }
  } else if (id === 4) {   // bone forge war-god: skull helm, glowing rib furnace, bone axe
    ctx.fillStyle = hit ? '#fff' : '#e7d7c1'; ctx.beginPath(); safeArc(ctx, 0, -40, 14); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillRect(-8, -43, 6, 6); ctx.fillRect(2, -43, 6, 6); glow(-5, -40, 5, '#ef4444', 0.8); glow(5, -40, 5, '#ef4444', 0.8);
    glow(0, -4, 26 + 4 * a, '#ef4444', 0.28 + 0.2 * a);
    ctx.strokeStyle = '#e7d7c1'; ctx.lineWidth = 3; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(0, -16 + k * 9, 24 - k * 3, 0.3, Math.PI - 0.3); ctx.stroke(); }
    const sw = Math.sin(t * 2.4) * 0.5 + (wind ? 1.1 : 0);
    ctx.save(); ctx.translate(50, 0); ctx.rotate(-0.4 + sw);
    line([[0, 40], [0, -44]], '#5b4636', 5);
    ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(0, -44); ctx.quadraticCurveTo(34, -52, 30, -14); ctx.lineTo(0, -22); ctx.fill();
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2; ctx.stroke(); glow(18, -34, 12, '#ef4444', 0.45); ctx.restore();
  } else if (id === 5) {   // siege mech: shoulder missile pods + burning green hammer
    for (const s of [-1, 1]) {
      ctx.fillStyle = hit ? '#fff' : '#27272f'; ctx.fillRect(s * 46 - 12, -50, 24, 18);
      ctx.fillStyle = '#4ade80'; for (let k = 0; k < 4; k++) { ctx.beginPath(); safeArc(ctx, s * 46 - 7.5 + (k % 2) * 15, -45 + Math.floor(k / 2) * 9, 3); ctx.fill(); }
    }
    const sw = Math.sin(t * 1.8) * 0.4 + (wind ? 1.2 : 0);
    ctx.save(); ctx.translate(-52, 4); ctx.rotate(0.3 - sw);
    line([[0, 34], [0, -34]], '#52525b', 6);
    ctx.fillStyle = '#3f3f46'; ctx.fillRect(-18, -50, 36, 22); ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2; ctx.strokeRect(-18, -50, 36, 22);
    for (let k = 0; k < 3; k++) glow((k - 1) * 12, -52 - 6 * Math.abs(Math.sin(t * 8 + k)), 9, '#4ade80', 0.55);
    ctx.restore();
  }
  ctx.restore();
};

export const drawBespokeBoss = (ctx, e, runTime) => {
  const t = runTime * (e.phase === 1 ? 1.8 : e.phase === 2 ? 1.35 : 1.0);
  const hitFlash = e.flash > 0;
  const rage = e.phase <= 2;

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.56)';
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 32, e.r * 1.12, e.r * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rage crimson aura in Phase 2/3
  if (rage) {
    ctx.strokeStyle = e.phase === 1 ? 'rgba(255,30,0,0.78)' : 'rgba(255,110,0,0.5)';
    ctx.lineWidth = e.phase === 1 ? 4 : 2.5;
    ctx.beginPath();
    safeArc(ctx, e.x, e.y - 6, e.r + 16 + Math.sin(t * 7) * 5);
    ctx.stroke();
  }

  // Apply trembling tilt during 4s Shield-Break Stun or Chainsaw Spin rotation
  ctx.translate(e.x, e.y - 10);
  if (e.isStunned) ctx.rotate(Math.sin(runTime * 42) * 0.12);
  else if (e.chainsawSpin && e.chainsawSpin.stage === 'spin') ctx.rotate(runTime * 18);

  const id = e.bossId ?? 0;

  // Batch B: new chassis only; legacy generic bodies below are skipped (no overlap)
  if (drawSpriteKey(ctx, `boss_${id + 1}`, 0, 0, e.r * 3.2, Math.cos(e.ang || 0) >= 0 ? 1 : -1, { flash: hitFlash })) { /* sprite drawn */ }
  else if (id <= 5) drawHeavyChassis(ctx, e, t, id, hitFlash); else drawLateBoss(ctx, e, t, id, hitFlash, runTime);

  if (false) if (id === 0) {
    /* STAGE 1: 熔核巨魔「伊弗利特」 (Inferno Behemoth) */
    ctx.save(); ctx.translate(0, 26); ctx.rotate(t * 0.9);
    ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, 0, 0, 62); ctx.stroke();
    ctx.strokeRect(-40, -40, 80, 80); ctx.restore();
    ctx.fillStyle = '#292226';
    ctx.fillRect(-44, -56, 14, 28); ctx.fillRect(30, -56, 14, 28);
    ctx.fillStyle = '#ff6d00';
    ctx.beginPath(); safeArc(ctx, -37, -58 - (t * 25 % 16), 5); safeArc(ctx, 37, -58 - ((t * 25 + 8) % 16), 5); ctx.fill();
    ctx.fillStyle = hitFlash ? '#fff' : '#1e191d';
    ctx.beginPath(); ctx.roundRect(-48, -36, 96, 68, 16); ctx.fill();
    ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 3; ctx.stroke();
    const coreR = 17 + Math.sin(t * 6) * 3;
    ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, 0, 2, coreR + 4); ctx.fill();
    ctx.fillStyle = '#ffe600'; ctx.beginPath(); safeArc(ctx, 0, 2, coreR * 0.65); ctx.fill();
    ctx.strokeStyle = '#110d10'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-22, -32); ctx.quadraticCurveTo(-52, -56, -32, -74);
    ctx.moveTo(22, -32); ctx.quadraticCurveTo(52, -56, 32, -74); ctx.stroke();
    const punch = e.lavaSlam ? -18 : Math.sin(t * 4) * 8;
    ctx.fillStyle = '#ff5722';
    ctx.fillRect(-70, -8 + punch, 22, 34); ctx.fillRect(48, -8 - punch, 22, 34);
    ctx.fillStyle = '#ffd000'; ctx.fillRect(-66, 2 + punch, 14, 10); ctx.fillRect(52, 2 - punch, 14, 10);
    ctx.fillStyle = '#ffe600'; ctx.fillRect(-14, -24, 9, 5); ctx.fillRect(5, -24, 9, 5);

  } else if (id === 1) {
    /* STAGE 2: 電弧機甲「泰坦零號」 (Volt Titan-0) */
    ctx.save(); ctx.rotate(t * 1.1);
    ctx.strokeStyle = 'rgba(0,229,255,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, 0, 0, 66, 0, 1.4); ctx.stroke();
    ctx.beginPath(); safeArc(ctx, 0, 0, 66, Math.PI, Math.PI + 1.4); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#334155'; ctx.fillRect(-38, -62, 12, 30); ctx.fillRect(26, -62, 12, 30);
    ctx.fillStyle = '#00e5ff'; ctx.beginPath(); safeArc(ctx, -32, -64, 7); safeArc(ctx, 32, -64, 7); ctx.fill();
    ctx.strokeStyle = '#7ce8ff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-32, -64); ctx.lineTo(-10, -72 + Math.sin(t * 28) * 9);
    ctx.lineTo(10, -58 + Math.cos(t * 24) * 9); ctx.lineTo(32, -64); ctx.stroke();
    ctx.fillStyle = hitFlash ? '#fff' : '#1e293b';
    ctx.fillRect(-42, -34, 84, 64);
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; ctx.strokeRect(-42, -34, 84, 64);
    ctx.fillStyle = '#475569'; ctx.fillRect(-64, -18, 20, 42); ctx.fillRect(44, -18, 20, 42);
    ctx.fillStyle = '#00e5ff'; ctx.fillRect(-60, 18, 12, 10); ctx.fillRect(48, 18, 12, 10);
    ctx.fillStyle = '#0f172a'; ctx.fillRect(-26, -22, 52, 14);
    const scanX = Math.cos(e.ang) * 14;
    ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, scanX, -15, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); safeArc(ctx, scanX, -15, 3); ctx.fill();

  } else if (id === 2) {
    /* STAGE 3: 寒霜巫妖「霜骸領主」 (Frostbite Wraith) */
    const hover = Math.sin(t * 3.5) * 7;
    ctx.translate(0, hover);
    ctx.fillStyle = 'rgba(124,232,255,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 34, 46, 16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hitFlash ? '#fff' : '#0f2942';
    ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(38, 26); ctx.lineTo(16, 14); ctx.lineTo(0, 32);
    ctx.lineTo(-16, 14); ctx.lineTo(-38, 26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7ce8ff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath(); ctx.moveTo(-22, -34); ctx.lineTo(-16, -62); ctx.lineTo(-6, -42);
    ctx.lineTo(0, -70); ctx.lineTo(6, -42); ctx.lineTo(16, -62); ctx.lineTo(22, -34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath(); safeArc(ctx, -46, 2, 11 + Math.sin(t * 6) * 2); safeArc(ctx, 46, 2, 11 + Math.cos(t * 6) * 2); ctx.fill();
    for (let k = 0; k < 4; k++) {
      const a = t * 2.2 + (Math.PI / 2) * k;
      const sx = Math.cos(a) * 66, sy = Math.sin(a) * 44;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, 0); ctx.lineTo(0, 14); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#7ce8ff'; ctx.beginPath(); safeArc(ctx, -9, -20, 4.5); safeArc(ctx, 9, -20, 4.5); ctx.fill();

  } else if (id === 3) {
    /* STAGE 4: 劇毒母體「瘟疫蛛后」 (Plague Matriarch) */
    ctx.strokeStyle = '#365314'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 3; k++) {
        const swing = Math.sin(t * 7 + k * 2 + (s > 0 ? Math.PI : 0)) * 10;
        const by = -10 + k * 14;
        ctx.beginPath(); ctx.moveTo(s * 24, by); ctx.lineTo(s * 54, by - 14 + swing); ctx.lineTo(s * 72, by + 18 + swing); ctx.stroke();
      }
    }
    const sacR = 34 + Math.sin(t * 5) * 4;
    ctx.fillStyle = hitFlash ? '#fff' : '#4d7c0f';
    ctx.beginPath(); safeArc(ctx, 0, -24, sacR); ctx.fill();
    ctx.fillStyle = '#76ff03'; ctx.beginPath(); safeArc(ctx, -10, -28, 9); safeArc(ctx, 12, -20, 7); safeArc(ctx, 0, -38, 6); ctx.fill();
    ctx.fillStyle = '#1a2e05'; ctx.beginPath(); safeArc(ctx, 0, 12, 24); ctx.fill();
    ctx.strokeStyle = '#76ff03'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-14, 28); ctx.quadraticCurveTo(-24, 46, -8, 48);
    ctx.moveTo(14, 28); ctx.quadraticCurveTo(24, 46, 8, 48); ctx.stroke();
    ctx.fillStyle = '#ff1744';
    for (const [ex, ey, er] of [[-10, 16, 4], [10, 16, 4], [-4, 22, 3], [4, 22, 3], [0, 12, 3.5]]) {
      ctx.beginPath(); safeArc(ctx, ex, ey, er); ctx.fill();
    }

  } else if (id === 4) {
    /* STAGE 5: 風暴核心「磁暴女武神」 (Storm Valkyrie) */
    const hover = Math.sin(t * 5) * 6;
    ctx.translate(0, hover);
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 3; k++) {
        const fan = Math.sin(t * 6 + k * 0.6) * 0.14;
        ctx.save(); ctx.rotate(s * (0.35 + k * 0.34 + fan));
        ctx.fillStyle = k % 2 === 0 ? 'rgba(192,132,252,0.82)' : 'rgba(250,204,21,0.78)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 76, -18 - k * 6); ctx.lineTo(s * 54, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -48, 22, 7, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = hitFlash ? '#fff' : '#311042';
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(22, 0); ctx.lineTo(0, 36); ctx.lineTo(-22, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.save(); ctx.rotate(e.ang);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(8, -4, 72, 8);
    ctx.fillStyle = '#c084fc'; ctx.fillRect(28, -2, 54, 4);
    ctx.restore();

  } else if (id === 5) {
    /* STAGE 6: 深紅屠夫「嗜血魔神」 (Crimson Butcher) */
    for (let k = 0; k < 4; k++) {
      const a = t * 1.8 + k * Math.PI / 2;
      ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, Math.cos(a) * 64, Math.sin(a) * 52, 5); ctx.fill();
    }
    ctx.fillStyle = '#f1e5d6';
    for (const sx of [-30, -12, 12, 30]) {
      ctx.beginPath(); ctx.moveTo(sx - 6, -24); ctx.lineTo(sx * 1.35, -62); ctx.lineTo(sx + 6, -24); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = hitFlash ? '#fff' : '#7f1d1d';
    ctx.beginPath(); ctx.ellipse(0, 0, 44, 38, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 3; ctx.stroke();
    ctx.save(); ctx.translate(-56, 4); ctx.rotate(t * 14);
    ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); safeArc(ctx, 0, 0, 22); ctx.fill();
    ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 4;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI / 4) * k;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(40, -4); ctx.lineTo(60, 14); ctx.arc(54, 24, 14, -0.5, 2.5); ctx.stroke();
    ctx.fillStyle = '#ffe600'; ctx.fillRect(-14, -14, 10, 6); ctx.fillRect(6, -14, 10, 6);

  } else if (id === 6) {
    /* STAGE 7: 殲星戰艦「虛空監察者」 (Void Dreadnought) */
    ctx.save(); ctx.rotate(-t * 0.6); drawHexRing(ctx, 68, 'rgba(250,204,21,0.45)', 2); ctx.restore();
    ctx.fillStyle = hitFlash ? '#fff' : '#334155';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      if (i === 0) ctx.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      else ctx.lineTo(Math.cos(a) * 54, Math.sin(a) * 54);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.stroke();
    for (let k = 0; k < 4; k++) {
      const a = t * 0.8 + k * Math.PI / 2;
      const tx = Math.cos(a) * 44, ty = Math.sin(a) * 44;
      ctx.fillStyle = '#1e293b'; ctx.beginPath(); safeArc(ctx, tx, ty, 11); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); safeArc(ctx, tx + Math.cos(e.ang) * 7, ty + Math.sin(e.ang) * 7, 4); ctx.fill();
    }
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); safeArc(ctx, 0, 0, 22); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.stroke();
    const ex = Math.cos(e.ang) * 8, ey = Math.sin(e.ang) * 8;
    ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, ex, ey, 11); ctx.fill();
    ctx.fillStyle = '#ffe600'; ctx.beginPath(); safeArc(ctx, ex, ey, 4.5); ctx.fill();

  } else if (id === 7) {
    /* STAGE 8: 煉獄大君「阿薩托斯・改」 (Overlord Azathoth) */
    ctx.save(); ctx.translate(0, 28); ctx.rotate(t * 1.1);
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2.5; ctx.beginPath(); safeArc(ctx, 0, 0, 72); ctx.stroke();
    ctx.rotate(-t * 2.2); ctx.strokeStyle = '#ff1744'; ctx.strokeRect(-48, -48, 96, 96); ctx.restore();
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 2; k++) {
        const flap = Math.sin(t * 5 + k) * 0.18;
        ctx.save(); ctx.rotate(s * (0.28 + k * 0.42 + flap));
        ctx.fillStyle = e.phase === 1 ? 'rgba(255,23,68,0.88)' : 'rgba(255,110,0,0.82)';
        ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(s * 86, -42 + k * 24); ctx.lineTo(s * 52, 12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      }
    }
    ctx.fillStyle = hitFlash ? '#fff' : '#1a0b12';
    ctx.beginPath(); ctx.roundRect(-42, -40, 84, 72, 14); ctx.fill();
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.fillStyle = '#ffd000';
    ctx.beginPath(); ctx.moveTo(-24, -40); ctx.lineTo(-18, -64); ctx.lineTo(-6, -48); ctx.lineTo(0, -72);
    ctx.lineTo(6, -48); ctx.lineTo(18, -64); ctx.lineTo(24, -40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#000'; ctx.beginPath(); safeArc(ctx, 0, -2, 17); ctx.fill();
    ctx.strokeStyle = '#e040fb'; ctx.lineWidth = 3; ctx.beginPath(); safeArc(ctx, 0, -2, 19 + Math.sin(t * 8) * 2); ctx.stroke();
    ctx.fillStyle = '#ff3d00'; ctx.fillRect(-62, -44, 10, 74); ctx.fillStyle = '#ffd000'; ctx.fillRect(-70, 12, 26, 7);
    ctx.fillStyle = '#c084fc'; ctx.fillRect(52, -38, 8, 70); ctx.beginPath(); safeArc(ctx, 56, -44, 11); ctx.fill();

  } else if (id === 8) {
    /* STAGE 9: 骨龍霸主・尼德霍格 (Nidhogg, Multi-Segment Bone Dragon) */
    // Multi-segment trailing skeletal spine & ribs
    if (Array.isArray(e.dragonSegments)) {
      for (let i = e.dragonSegments.length - 1; i >= 0; i--) {
        const seg = e.dragonSegments[i];
        const rx = seg.x - e.x, ry = seg.y - e.y;
        const sr = Math.max(10, 26 - i * 2.6);
        const sway = Math.sin(t * 6 + i * 0.9) * 3;
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath(); ctx.ellipse(rx, ry + 26, sr * 0.9, sr * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = hitFlash ? '#fff' : '#d6c7b2';
        ctx.beginPath(); safeArc(ctx, rx + sway, ry, sr); ctx.fill();
        ctx.strokeStyle = '#57534e'; ctx.lineWidth = 2.2; ctx.stroke();
        // Bone rib spikes
        ctx.strokeStyle = '#e7d7c1'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(rx - sr * 1.3, ry - 4); ctx.lineTo(rx + sr * 1.3, ry - 4);
        ctx.stroke();
        ctx.fillStyle = '#34d399';
        ctx.beginPath(); safeArc(ctx, rx + sway, ry, sr * 0.34); ctx.fill();
      }
    }
    // Tattered skeletal dragon wings
    for (let s = -1; s <= 1; s += 2) {
      const flap = Math.sin(t * 5.2) * 0.22;
      ctx.save(); ctx.rotate(s * (0.28 + flap));
      ctx.fillStyle = 'rgba(52,211,153,0.18)';
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(s * 90, -36); ctx.lineTo(s * 76, 8); ctx.lineTo(s * 42, 20);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e7d7c1'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(s * 90, -36);
      ctx.moveTo(s * 34, -20); ctx.lineTo(s * 76, 8);
      ctx.moveTo(s * 20, -14); ctx.lineTo(s * 42, 20);
      ctx.stroke();
      ctx.restore();
    }
    // Horned Bone Dragon Skull
    ctx.fillStyle = hitFlash ? '#fff' : '#e7d7c1';
    ctx.beginPath();
    ctx.moveTo(0, -44); ctx.lineTo(34, -14); ctx.lineTo(24, 34); ctx.lineTo(0, 44);
    ctx.lineTo(-24, 34); ctx.lineTo(-34, -14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#44403c'; ctx.lineWidth = 3; ctx.stroke();
    // Curved dragon horns
    ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, -30); ctx.quadraticCurveTo(-52, -52, -38, -72);
    ctx.moveTo(22, -30); ctx.quadraticCurveTo(52, -52, 38, -72);
    ctx.stroke();
    // Necrotic emerald dragon eyes & soul core
    ctx.fillStyle = '#064e3b'; ctx.fillRect(-18, -14, 12, 8); ctx.fillRect(6, -14, 12, 8);
    ctx.fillStyle = '#34d399'; ctx.beginPath(); safeArc(ctx, -12, -10, 4.5); safeArc(ctx, 12, -10, 4.5); ctx.fill();
    ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, 0, 14, 9 + Math.sin(t * 9) * 2); ctx.fill();

  } else if (id === 9) {
    /* STAGE 10: 鏡像幻影・零度分身 (Zero Mirage, Diamond Quantum Light-Body) */
    const hover = Math.sin(t * 4.5) * 7;
    ctx.translate(0, hover);
    // Counter-rotating outer holographic diamond lattices
    ctx.save(); ctx.rotate(t * 1.2);
    ctx.strokeStyle = 'rgba(34,211,238,0.65)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(-44, -44, 88, 88);
    ctx.rotate(-t * 2.4);
    ctx.strokeStyle = 'rgba(168,85,247,0.72)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(-36, -36, 72, 72);
    ctx.restore();
    // Orbiting quantum prism shards
    for (let k = 0; k < 4; k++) {
      const a = t * 2.0 + (Math.PI / 2) * k;
      const sx = Math.cos(a) * 64, sy = Math.sin(a) * 46;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a + Math.PI / 4);
      ctx.fillStyle = k % 2 === 0 ? '#22d3ee' : '#a855f7';
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
    // Core Diamond Quantum Light-Body
    ctx.fillStyle = hitFlash ? '#fff' : 'rgba(14,116,144,0.88)';
    ctx.beginPath();
    ctx.moveTo(0, -54); ctx.lineTo(42, 0); ctx.lineTo(0, 54); ctx.lineTo(-42, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 3.5; ctx.stroke();
    // Inner glowing crystalline prism
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(0, -26); ctx.lineTo(20, 0); ctx.lineTo(0, 26); ctx.lineTo(-20, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath(); safeArc(ctx, 0, 0, 9 + Math.sin(t * 10) * 2.5); ctx.fill();

  } else if (id === 10) {
    /* STAGE 11: 猩紅女皇・卡蜜拉 (Carmilla, Blood-Wing Levitating Empress) */
    const hover = Math.sin(t * 3.8) * 8;
    ctx.translate(0, hover);
    // Pulsing Blood Moon Halo behind crown
    ctx.fillStyle = 'rgba(244,63,94,0.22)';
    ctx.beginPath(); safeArc(ctx, 0, -22, 48 + Math.sin(t * 5) * 4); ctx.fill();
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2.5; ctx.stroke();
    // Wide animated Crimson Blood Wings
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 3; k++) {
        const flap = Math.sin(t * 5.5 + k * 0.5) * 0.2;
        ctx.save(); ctx.rotate(s * (0.22 + k * 0.34 + flap));
        ctx.fillStyle = k === 0 ? 'rgba(244,63,94,0.88)' : 'rgba(159,18,57,0.84)';
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(s * (88 - k * 10), -34 + k * 18); ctx.lineTo(s * 48, 16);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#fda4af'; ctx.lineWidth = 1.8; ctx.stroke();
        ctx.restore();
      }
    }
    // Gothic Crimson Gown Silhouette
    ctx.fillStyle = hitFlash ? '#fff' : '#3b0718';
    ctx.beginPath();
    ctx.moveTo(0, -44); ctx.lineTo(28, 34); ctx.lineTo(0, 44); ctx.lineTo(-28, 34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 3; ctx.stroke();
    // Ruby Spire Crown
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.moveTo(-18, -38); ctx.lineTo(-12, -58); ctx.lineTo(-4, -44); ctx.lineTo(0, -64);
    ctx.lineTo(4, -44); ctx.lineTo(12, -58); ctx.lineTo(18, -38);
    ctx.closePath(); ctx.fill();
    // Glowing Vampire Eyes & Blood Core
    ctx.fillStyle = '#ffe4e6'; ctx.beginPath(); safeArc(ctx, -8, -22, 4); safeArc(ctx, 8, -22, 4); ctx.fill();
    ctx.fillStyle = '#f43f5e'; ctx.beginPath(); safeArc(ctx, 0, 2, 11 + Math.sin(t * 7) * 2.5); ctx.fill();

  } else {
    /* STAGE 12: 創世機神・歐米茄零式 (Omega Zero, Ultra-Giant Interstellar Transforming Core Mech) */
    // Grand outer dimensional halo ring
    ctx.save(); ctx.rotate(t * 0.75);
    drawHexRing(ctx, 82, 'rgba(245,158,11,0.72)', 3);
    ctx.rotate(-t * 1.5);
    drawHexRing(ctx, 68, 'rgba(56,189,248,0.62)', 2.5);
    ctx.restore();
    // 4 Transforming Winged Thruster Pods (flare open during Phase 2/1 or Cross Beams)
    const flare = (e.crossBeams || e.phase <= 2) ? 16 : 0;
    for (let s = -1; s <= 1; s += 2) {
      for (const py of [-26, 18]) {
        ctx.fillStyle = '#1e1b4b';
        ctx.fillRect(s * (48 + flare) - (s > 0 ? 0 : 28), py - 12, 28, 24);
        ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5;
        ctx.strokeRect(s * (48 + flare) - (s > 0 ? 0 : 28), py - 12, 28, 24);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); safeArc(ctx, s * (62 + flare), py, 6 + Math.sin(t * 10) * 1.5); ctx.fill();
      }
    }
    // Ultra-Giant Armored Interstellar Chassis
    ctx.fillStyle = hitFlash ? '#fff' : '#0f172a';
    ctx.beginPath(); ctx.roundRect(-52, -46, 104, 86, 18); ctx.fill();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4; ctx.stroke();
    // Twin Shoulder Orbital Beam Cannons
    ctx.fillStyle = '#334155';
    ctx.fillRect(-46, -68, 16, 26); ctx.fillRect(30, -68, 16, 26);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-42, -72, 8, 8); ctx.fillRect(34, -72, 8, 8);
    // Genesis Crown Crest
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(-24, -46); ctx.lineTo(-14, -70); ctx.lineTo(0, -56); ctx.lineTo(14, -70); ctx.lineTo(24, -46);
    ctx.closePath(); ctx.fill();
    // Blazing Interstellar Omega Core
    const coreR = 20 + Math.sin(t * 7) * 3.5;
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); safeArc(ctx, 0, -2, coreR + 5); ctx.fill();
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); safeArc(ctx, 0, -2, coreR); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); safeArc(ctx, 0, -2, coreR * 0.48); ctx.fill();
    // Scanning Tri-Visor
    ctx.fillStyle = '#ff2a55';
    ctx.fillRect(-18, -32, 36, 6);
  }

  if (id <= 5) drawBossParts(ctx, e, t, id, hitFlash);

  // Shared Boss Visual State Cues: Shield Hex Ring & Stun Ring
  if (!e.isStunned && e.shield > 0) {
    ctx.save(); ctx.rotate(runTime * 0.7);
    drawHexRing(ctx, e.r + 16, 'rgba(220,242,255,0.68)', 3);
    ctx.restore();
  } else if (e.isStunned) {
    ctx.save(); ctx.translate(0, -e.r - 18); ctx.rotate(runTime * 6);
    ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, 0, 0, 18, 0, 4.5); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
};
