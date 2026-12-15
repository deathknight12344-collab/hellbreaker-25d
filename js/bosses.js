/* ==================== BESPOKE 8-BOSS ENTITY, AI & 2.5D RENDERER ==================== */
import { WORLD_W, WORLD_H } from './config.js';
import { AudioSys } from './audio.js';
import { Vfx, safeArc, drawHexRing } from './vfx.js';

export const createBossEntity = (bStage, sMult, dMult, difficulty) => {
  const totalHp = Math.round(7000 * sMult * dMult);
  const maxShield = Math.round(totalHp * 0.22);
  return {
    type: 'boss',
    bossId: bStage.id,
    name: bStage.boss,
    x: WORLD_W / 2,
    y: 260,
    r: 56,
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
    atkCd: 1.6,
    atkIdx: 0,
    riftCd: 12,
    charge: null,
    laser: null,
    bombs: [],
    slow: 0,
    stunMob: 0,
    flash: 0,
    weak: bStage.weak,
    ang: Math.PI / 2,
    aura: null,
    auraT: 0,
    reactCd: 0
  };
};

export const triggerBossPhaseShift = (b, newPhase, hooks) => {
  b.phase = newPhase;
  b.phaseInvulnTimer = 1.2;
  b.isStunned = false;
  b.stunTimer = 0;
  b.charge = null;
  b.laser = null;
  b.shield = b.maxShield;
  hooks.clearEnemyBullets();
  Vfx.setShake(15);
  hooks.setHitStop(0.035);
  AudioSys.sfx('siren');
  Vfx.addBurst(b.x, b.y, '#ff2a00', 26, 320);
  hooks.safePushPlayer(b.x, b.y, 120);
  hooks.showBanner(`🔥 ${b.name} 階段狂暴！（剩餘血條 x${newPhase}）`, 3.0);
};

// Returns true if Boss is currently invulnerable or stunned (skips contact damage)
export const updateBossAI = (e, rawDt, simDt, dx, dy, d, spd, runTime, hooks) => {
  const { player, enemies, eBullets, zones } = hooks;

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

  if (e.phase <= 2) {
    e.riftCd -= simDt;
    if (e.riftCd <= 0 && enemies.length < 10) {
      e.riftCd = 12;
      const rx = Math.max(90, Math.min(WORLD_W - 90, e.x + (Math.random() - 0.5) * 260));
      const ry = Math.max(90, Math.min(WORLD_H - 90, e.y + (Math.random() - 0.5) * 200));
      Vfx.addPortal(rx, ry, 1.2);
      for (let k = 0; k < 5; k++) {
        hooks.spawnEnemy('swarmer', rx + (Math.random() - 0.5) * 50, ry + (Math.random() - 0.5) * 50);
      }
    }
  }

  for (let k = e.bombs.length - 1; k >= 0; k--) {
    const bm = e.bombs[k];
    bm.t -= simDt;
    if (bm.t <= 0) {
      Vfx.addShake(8);
      Vfx.addBurst(bm.x, bm.y, '#ff2a00', 12, 210);
      if (Math.hypot(player.x - bm.x, player.y - bm.y) < bm.r && player.invuln <= 0) hooks.hitPlayer(22);
      if (e.phase <= 2) zones.push({ x: bm.x, y: bm.y, r: 62, life: 5.5, tick: 0.3, hostile: true });
      e.bombs.splice(k, 1);
    }
  }

  if (e.laser) {
    e.laser.t -= simDt;
    if (e.laser.stage === 'aim' && e.laser.t <= 0) {
      e.laser.stage = 'fire';
      e.laser.t = 2.0;
      AudioSys.sfx('sub2');
    } else if (e.laser.stage === 'fire') {
      e.laser.ang += 1.05 * simDt;
      const lx = e.x + Math.cos(e.laser.ang) * 750;
      const ly = e.y + Math.sin(e.laser.ang) * 750;
      if (hooks.pointToSegDist(player.x, player.y, e.x, e.y, lx, ly) < player.r + 14 && player.invuln <= 0) {
        hooks.hitPlayer(20);
      }
      if (e.laser.t <= 0) e.laser = null;
    }
  } else if (e.charge) {
    e.charge.t -= simDt;
    if (e.charge.stage === 'aim' && e.charge.t <= 0) {
      e.charge.stage = 'dash';
      e.charge.t = 0.44;
      AudioSys.sfx('dash');
    } else if (e.charge.stage === 'dash') {
      hooks.moveWithWallSlide(e, Math.cos(e.charge.ang) * 760 * simDt, Math.sin(e.charge.ang) * 760 * simDt);
      if (e.charge.t <= 0) e.charge = null;
    }
  } else {
    hooks.moveWithWallSlide(e, (dx / d) * spd * 0.55 * simDt, (dy / d) * spd * 0.55 * simDt);
    e.atkCd -= simDt;
    if (e.atkCd <= 0) {
      e.atkCd = e.phase === 1 ? 1.55 : e.phase === 2 ? 1.85 : 2.15;
      const maxPat = e.phase <= 2 ? 4 : 3;
      const pat = e.atkIdx++ % maxPat;
      if (pat === 0) {
        e.charge = { stage: 'aim', ang: Math.atan2(dy, dx), t: e.phase === 1 ? 0.72 : 0.85 };
      } else if (pat === 1) {
        const n = e.phase === 1 ? 14 : e.phase === 2 ? 11 : 8;
        for (let k = 0; k < n; k++) {
          const a = (Math.PI * 2 / n) * k + runTime;
          eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 285, vy: Math.sin(a) * 285, r: 7.5, dmg: 16, col: e.col, life: 3.4 });
        }
      } else if (pat === 2) {
        const cnt = e.phase === 1 ? 6 : e.phase === 2 ? 5 : 4;
        for (let k = 0; k < cnt; k++) {
          const bx = k === 0 ? player.x : player.x + (Math.random() - 0.5) * 380;
          const by = k === 0 ? player.y : player.y + (Math.random() - 0.5) * 320;
          e.bombs.push({
            x: Math.max(80, Math.min(WORLD_W - 80, bx)),
            y: Math.max(80, Math.min(WORLD_H - 80, by)),
            r: 80,
            t: 1.0
          });
        }
      } else {
        e.laser = { stage: 'aim', ang: Math.atan2(dy, dx) - 0.8, t: 0.75 };
      }
    }
  }

  return false;
};

export const renderBossTelegraphs = (ctx, boss) => {
  if (!boss) return;
  if (boss.charge && boss.charge.stage === 'aim') {
    ctx.strokeStyle = 'rgba(255,30,0,0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y);
    ctx.lineTo(boss.x + Math.cos(boss.charge.ang) * 720, boss.y + Math.sin(boss.charge.ang) * 720);
    ctx.stroke();
  }
  if (boss.laser) {
    const lx = boss.x + Math.cos(boss.laser.ang) * 750;
    const ly = boss.y + Math.sin(boss.laser.ang) * 750;
    ctx.strokeStyle = boss.laser.stage === 'aim' ? 'rgba(255,200,0,0.65)' : '#ff1744';
    ctx.lineWidth = boss.laser.stage === 'aim' ? 4 : 24;
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y - 10);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    if (boss.laser.stage === 'fire') {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 8;
      ctx.stroke();
    }
  }
  for (const bm of boss.bombs) {
    ctx.fillStyle = 'rgba(255,20,0,0.22)';
    ctx.strokeStyle = '#ff2a00';
    ctx.lineWidth = 3;
    ctx.beginPath();
    safeArc(ctx, bm.x, bm.y, bm.r);
    ctx.fill();
    ctx.stroke();
  }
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

  // Apply trembling tilt during 4s Shield-Break Stun
  ctx.translate(e.x, e.y - 10);
  if (e.isStunned) ctx.rotate(Math.sin(runTime * 42) * 0.12);

  const id = e.bossId ?? 0;

  if (id === 0) {
    /* STAGE 1: 熔核巨魔「伊弗利特」 (Inferno Behemoth) */
    // Fiery runic circle beneath
    ctx.save(); ctx.translate(0, 26); ctx.rotate(t * 0.9);
    ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); safeArc(ctx, 0, 0, 62); ctx.stroke();
    ctx.strokeRect(-40, -40, 80, 80); ctx.restore();
    // Dual shoulder smokestacks belching embers
    ctx.fillStyle = '#292226';
    ctx.fillRect(-44, -56, 14, 28); ctx.fillRect(30, -56, 14, 28);
    ctx.fillStyle = '#ff6d00';
    ctx.beginPath(); safeArc(ctx, -37, -58 - (t * 25 % 16), 5); safeArc(ctx, 37, -58 - ((t * 25 + 8) % 16), 5); ctx.fill();
    // Broad obsidian armored torso
    ctx.fillStyle = hitFlash ? '#fff' : '#1e191d';
    ctx.beginPath(); ctx.roundRect(-48, -36, 96, 68, 16); ctx.fill();
    ctx.strokeStyle = '#ff4d1a'; ctx.lineWidth = 3; ctx.stroke();
    // Pulsing magma furnace core in chest
    const coreR = 17 + Math.sin(t * 6) * 3;
    ctx.fillStyle = '#ff3d00'; ctx.beginPath(); safeArc(ctx, 0, 2, coreR + 4); ctx.fill();
    ctx.fillStyle = '#ffe600'; ctx.beginPath(); safeArc(ctx, 0, 2, coreR * 0.65); ctx.fill();
    // Massive curved black demon horns
    ctx.strokeStyle = '#110d10'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-22, -32); ctx.quadraticCurveTo(-52, -56, -32, -74);
    ctx.moveTo(22, -32); ctx.quadraticCurveTo(52, -56, 32, -74); ctx.stroke();
    // Giant molten-hammer fists
    const punch = Math.sin(t * 4) * 8;
    ctx.fillStyle = '#ff5722';
    ctx.fillRect(-70, -8 + punch, 22, 34); ctx.fillRect(48, -8 - punch, 22, 34);
    ctx.fillStyle = '#ffd000'; ctx.fillRect(-66, 2 + punch, 14, 10); ctx.fillRect(52, 2 - punch, 14, 10);
    // Glowing eyes
    ctx.fillStyle = '#ffe600'; ctx.fillRect(-14, -24, 9, 5); ctx.fillRect(5, -24, 9, 5);

  } else if (id === 1) {
    /* STAGE 2: 電弧機甲「泰坦零號」 (Volt Titan-0) */
    // Rotating metallic shield rings
    ctx.save(); ctx.rotate(t * 1.1);
    ctx.strokeStyle = 'rgba(0,229,255,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); safeArc(ctx, 0, 0, 66, 0, 1.4); ctx.stroke();
    ctx.beginPath(); safeArc(ctx, 0, 0, 66, Math.PI, Math.PI + 1.4); ctx.stroke(); ctx.restore();
    // Dual back-mounted Tesla coils + animated cyan lightning arc
    ctx.fillStyle = '#334155'; ctx.fillRect(-38, -62, 12, 30); ctx.fillRect(26, -62, 12, 30);
    ctx.fillStyle = '#00e5ff'; ctx.beginPath(); safeArc(ctx, -32, -64, 7); safeArc(ctx, 32, -64, 7); ctx.fill();
    ctx.strokeStyle = '#7ce8ff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-32, -64); ctx.lineTo(-10, -72 + Math.sin(t * 28) * 9);
    ctx.lineTo(10, -58 + Math.cos(t * 24) * 9); ctx.lineTo(32, -64); ctx.stroke();
    // Heavy tracked/bipedal mech chassis
    ctx.fillStyle = hitFlash ? '#fff' : '#1e293b';
    ctx.fillRect(-42, -34, 84, 64);
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.5; ctx.strokeRect(-42, -34, 84, 64);
    // Twin plasma gatling arms
    ctx.fillStyle = '#475569'; ctx.fillRect(-64, -18, 20, 42); ctx.fillRect(44, -18, 20, 42);
    ctx.fillStyle = '#00e5ff'; ctx.fillRect(-60, 18, 12, 10); ctx.fillRect(48, 18, 12, 10);
    // Glowing red cyclops visor scanning toward player
    ctx.fillStyle = '#0f172a'; ctx.fillRect(-26, -22, 52, 14);
    const scanX = Math.cos(e.ang) * 14;
    ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, scanX, -15, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); safeArc(ctx, scanX, -15, 3); ctx.fill();

  } else if (id === 2) {
    /* STAGE 3: 寒霜巫妖「霜骸領主」 (Frostbite Wraith) */
    const hover = Math.sin(t * 3.5) * 7;
    ctx.translate(0, hover);
    // Frost mist base
    ctx.fillStyle = 'rgba(124,232,255,0.22)';
    ctx.beginPath(); ctx.ellipse(0, 34, 46, 16, 0, 0, Math.PI * 2); ctx.fill();
    // Floating legless spectral cloak body
    ctx.fillStyle = hitFlash ? '#fff' : '#0f2942';
    ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(38, 26); ctx.lineTo(16, 14); ctx.lineTo(0, 32);
    ctx.lineTo(-16, 14); ctx.lineTo(-38, 26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7ce8ff'; ctx.lineWidth = 2.5; ctx.stroke();
    // Jagged ice crystal crown
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath(); ctx.moveTo(-22, -34); ctx.lineTo(-16, -62); ctx.lineTo(-6, -42);
    ctx.lineTo(0, -70); ctx.lineTo(6, -42); ctx.lineTo(16, -62); ctx.lineTo(22, -34); ctx.closePath(); ctx.fill();
    // Glowing cryo-orb hands
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath(); safeArc(ctx, -46, 2, 11 + Math.sin(t * 6) * 2); safeArc(ctx, 46, 2, 11 + Math.cos(t * 6) * 2); ctx.fill();
    // 4 sharp orbiting crystalline shards
    for (let k = 0; k < 4; k++) {
      const a = t * 2.2 + (Math.PI / 2) * k;
      const sx = Math.cos(a) * 66, sy = Math.sin(a) * 44;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, 0); ctx.lineTo(0, 14); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // Hollow glowing eyes
    ctx.fillStyle = '#7ce8ff'; ctx.beginPath(); safeArc(ctx, -9, -20, 4.5); safeArc(ctx, 9, -20, 4.5); ctx.fill();

  } else if (id === 3) {
    /* STAGE 4: 劇毒母體「瘟疫蛛后」 (Plague Matriarch) */
    // 6 articulated mechanical arachnid legs animating in alternating gait
    ctx.strokeStyle = '#365314'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 3; k++) {
        const swing = Math.sin(t * 7 + k * 2 + (s > 0 ? Math.PI : 0)) * 10;
        const by = -10 + k * 14;
        ctx.beginPath(); ctx.moveTo(s * 24, by); ctx.lineTo(s * 54, by - 14 + swing); ctx.lineTo(s * 72, by + 18 + swing); ctx.stroke();
      }
    }
    // Huge pulsing neon-green bloated venom sac abdomen
    const sacR = 34 + Math.sin(t * 5) * 4;
    ctx.fillStyle = hitFlash ? '#fff' : '#4d7c0f';
    ctx.beginPath(); safeArc(ctx, 0, -24, sacR); ctx.fill();
    ctx.fillStyle = '#76ff03'; ctx.beginPath(); safeArc(ctx, -10, -28, 9); safeArc(ctx, 12, -20, 7); safeArc(ctx, 0, -38, 6); ctx.fill();
    // Armored thorax & dripping acid pincers
    ctx.fillStyle = '#1a2e05'; ctx.beginPath(); safeArc(ctx, 0, 12, 24); ctx.fill();
    ctx.strokeStyle = '#76ff03'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-14, 28); ctx.quadraticCurveTo(-24, 46, -8, 48);
    ctx.moveTo(14, 28); ctx.quadraticCurveTo(24, 46, 8, 48); ctx.stroke();
    // Cluster of glowing crimson spider eyes
    ctx.fillStyle = '#ff1744';
    for (const [ex, ey, er] of [[-10, 16, 4], [10, 16, 4], [-4, 22, 3], [4, 22, 3], [0, 12, 3.5]]) {
      ctx.beginPath(); safeArc(ctx, ex, ey, er); ctx.fill();
    }

  } else if (id === 4) {
    /* STAGE 5: 風暴核心「磁暴女武神」 (Storm Valkyrie) */
    const hover = Math.sin(t * 5) * 6;
    ctx.translate(0, hover);
    // 6 radiant violet-gold plasma wings fanning dynamically
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 3; k++) {
        const fan = Math.sin(t * 6 + k * 0.6) * 0.14;
        ctx.save(); ctx.rotate(s * (0.35 + k * 0.34 + fan));
        ctx.fillStyle = k % 2 === 0 ? 'rgba(192,132,252,0.82)' : 'rgba(250,204,21,0.78)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 76, -18 - k * 6); ctx.lineTo(s * 54, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    // Electromagnetic halo crown
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, -48, 22, 7, 0, 0, Math.PI * 2); ctx.stroke();
    // Sleek hovering valkyrie frame
    ctx.fillStyle = hitFlash ? '#fff' : '#311042';
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(22, 0); ctx.lineTo(0, 36); ctx.lineTo(-22, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5; ctx.stroke();
    // Long rail-lance aimed at player
    ctx.save(); ctx.rotate(e.ang);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(8, -4, 72, 8);
    ctx.fillStyle = '#c084fc'; ctx.fillRect(28, -2, 54, 4);
    ctx.restore();

  } else if (id === 5) {
    /* STAGE 6: 深紅屠夫「嗜血魔神」 (Crimson Butcher) */
    // Orbiting blood runes
    for (let k = 0; k < 4; k++) {
      const a = t * 1.8 + k * Math.PI / 2;
      ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, Math.cos(a) * 64, Math.sin(a) * 52, 5); ctx.fill();
    }
    // 4 pale bone spikes jutting from back
    ctx.fillStyle = '#f1e5d6';
    for (const sx of [-30, -12, 12, 30]) {
      ctx.beginPath(); ctx.moveTo(sx - 6, -24); ctx.lineTo(sx * 1.35, -62); ctx.lineTo(sx + 6, -24); ctx.closePath(); ctx.fill();
    }
    // Hulking asymmetrical demonic brute torso
    ctx.fillStyle = hitFlash ? '#fff' : '#7f1d1d';
    ctx.beginPath(); ctx.ellipse(0, 0, 44, 38, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 3; ctx.stroke();
    // Huge spinning saw-blade chainsaw grafted onto left arm
    ctx.save(); ctx.translate(-56, 4); ctx.rotate(t * 14);
    ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); safeArc(ctx, 0, 0, 22); ctx.fill();
    ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 4;
    for (let k = 0; k < 8; k++) {
      const a = (Math.PI / 4) * k;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16); ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27); ctx.stroke();
    }
    ctx.restore();
    // Heavy butcher hook right arm
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(40, -4); ctx.lineTo(60, 14); ctx.arc(54, 24, 14, -0.5, 2.5); ctx.stroke();
    // Glowing eyes
    ctx.fillStyle = '#ffe600'; ctx.fillRect(-14, -14, 10, 6); ctx.fillRect(6, -14, 10, 6);

  } else if (id === 6) {
    /* STAGE 7: 殲星戰艦「虛空監察者」 (Void Dreadnought) */
    // Hexagonal energy defense grid
    ctx.save(); ctx.rotate(-t * 0.6); drawHexRing(ctx, 68, 'rgba(250,204,21,0.45)', 2); ctx.restore();
    // Massive octagonal armored war-fortress
    ctx.fillStyle = hitFlash ? '#fff' : '#334155';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      if (i === 0) ctx.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
      else ctx.lineTo(Math.cos(a) * 54, Math.sin(a) * 54);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.stroke();
    // 4 outer rotating gun turrets
    for (let k = 0; k < 4; k++) {
      const a = t * 0.8 + k * Math.PI / 2;
      const tx = Math.cos(a) * 44, ty = Math.sin(a) * 44;
      ctx.fillStyle = '#1e293b'; ctx.beginPath(); safeArc(ctx, tx, ty, 11); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); safeArc(ctx, tx + Math.cos(e.ang) * 7, ty + Math.sin(e.ang) * 7, 4); ctx.fill();
    }
    // Giant central rotating crimson-gold mechanical eye tracking player
    ctx.fillStyle = '#0f172a'; ctx.beginPath(); safeArc(ctx, 0, 0, 22); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3; ctx.stroke();
    const ex = Math.cos(e.ang) * 8, ey = Math.sin(e.ang) * 8;
    ctx.fillStyle = '#ff1744'; ctx.beginPath(); safeArc(ctx, ex, ey, 11); ctx.fill();
    ctx.fillStyle = '#ffe600'; ctx.beginPath(); safeArc(ctx, ex, ey, 4.5); ctx.fill();

  } else {
    /* STAGE 8: 煉獄大君「阿薩托斯・改」 (Overlord Azathoth) */
    // Dual counter-rotating hellish magic circles beneath
    ctx.save(); ctx.translate(0, 28); ctx.rotate(t * 1.1);
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2.5; ctx.beginPath(); safeArc(ctx, 0, 0, 72); ctx.stroke();
    ctx.rotate(-t * 2.2); ctx.strokeStyle = '#ff1744'; ctx.strokeRect(-48, -48, 96, 96); ctx.restore();
    // 4 flapping hellfire fallen wings
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 2; k++) {
        const flap = Math.sin(t * 5 + k) * 0.18;
        ctx.save(); ctx.rotate(s * (0.28 + k * 0.42 + flap));
        ctx.fillStyle = e.phase === 1 ? 'rgba(255,23,68,0.88)' : 'rgba(255,110,0,0.82)';
        ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(s * 86, -42 + k * 24); ctx.lineTo(s * 52, 12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      }
    }
    // Colossal dark-gold crowned demon sovereign body
    ctx.fillStyle = hitFlash ? '#fff' : '#1a0b12';
    ctx.beginPath(); ctx.roundRect(-42, -40, 84, 72, 14); ctx.fill();
    ctx.strokeStyle = '#ffd000'; ctx.lineWidth = 3.5; ctx.stroke();
    // Crown
    ctx.fillStyle = '#ffd000';
    ctx.beginPath(); ctx.moveTo(-24, -40); ctx.lineTo(-18, -64); ctx.lineTo(-6, -48); ctx.lineTo(0, -72);
    ctx.lineTo(6, -48); ctx.lineTo(18, -64); ctx.lineTo(24, -40); ctx.closePath(); ctx.fill();
    // Swirling black-hole singularity core in chest
    ctx.fillStyle = '#000'; ctx.beginPath(); safeArc(ctx, 0, -2, 17); ctx.fill();
    ctx.strokeStyle = '#e040fb'; ctx.lineWidth = 3; ctx.beginPath(); safeArc(ctx, 0, -2, 19 + Math.sin(t * 8) * 2); ctx.stroke();
    // Dual-wielding fiery judgment greatsword (left) & abyssal scepter (right)
    ctx.fillStyle = '#ff3d00'; ctx.fillRect(-62, -44, 10, 74); ctx.fillStyle = '#ffd000'; ctx.fillRect(-70, 12, 26, 7);
    ctx.fillStyle = '#c084fc'; ctx.fillRect(52, -38, 8, 70); ctx.beginPath(); safeArc(ctx, 56, -44, 11); ctx.fill();
  }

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
