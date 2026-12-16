/* ==================== 1. DATA, CLASSES, SUBWEAPONS & 12 BESPOKE STAGES/BOSSES (v6.4) ==================== */
export const WORLD_W = 1680;
export const WORLD_H = 1160;
export const SAVE_KEY = 'hb_v47_save';
export const RUN_SAVE_KEY = 'hb_v64_run_save';

export const ELEM_META = {
  fire:  { ico: '🔥', col: '#ff5722', name: '火焰' },
  volt:  { ico: '⚡', col: '#38bdf8', name: '電擊' },
  ice:   { ico: '❄️', col: '#7ce8ff', name: '冰凍' },
  toxic: { ico: '☢️', col: '#22ff66', name: '電漿' },
  void:  { ico: '🌌', col: '#e040fb', name: '虛空' }
};

// 3 Playable Mech Classes (v6.4 — Locked Portraits, Fixed Signature Primary & 2-Choose-1 Ultimates)
export const DEFAULT_CLASS_ID = 'ghost';

export const PLAYER_CLASSES = [
  {
    id: 'ghost',
    ico: '🎯',
    name: '幽靈狙擊者',
    role: '遠程狙擊',
    col: '#22ff66',
    accentCol: '#4ade80',
    portrait: './assets/portraits/ghost.jpg',
    avatarPos: '46% 24%',
    avatarSize: '420%',
    cutinPos: '46% 25%',
    dmgMult: 1.15,
    hpMult: 0.85,
    spdMult: 1.12,
    critBonus: 0.18,
    shredMult: 1.15,
    dmgTakenMult: 1.00,
    cdrMult: 1.00,
    shieldRatio: 0,
    dashSpdMult: 1.28,
    dashDur: 0.20,
    decoyLife: 3.0,
    huntMarkInterval: 4.0,
    primary: {
      id: 'ghost_plasma',
      name: '高能綠光電漿狙擊砲',
      short: '綠光電漿狙砲',
      elem: 'toxic',
      col: '#22ff66',
      cd: 0.34,
      dmg: 46,
      spd: 1280,
      range: 940,
      pierce: 6,
      chargeEvery: 3,
      desc: '高速貫穿綠光電漿彈，每第 3 發釋放蓄力重砲（2.2x 傷害＋破甲震爆）！'
    },
    ultimates: [
      {
        id: 'orbital_plasma',
        ico: '☢️',
        name: '軌道電漿殲滅砲',
        tag: '全場貫穿瞬殺',
        col: '#22ff66',
        desc: '直線貫穿全場的巨型綠光電漿洪流，高額破甲瞬殺精英與魔王。'
      },
      {
        id: 'phantom_overdrive',
        ico: '👻',
        name: '幽影超載模式',
        tag: '8秒免蓄力彈射',
        col: '#4ade80',
        desc: '8 秒內主武免蓄力高速連發、移速提升，暴擊觸發綠光電漿彈射。'
      }
    ],
    tags: ['綠光電漿重砲', '蓄力貫穿', '暴擊 +18%', '誘餌致盲'],
    desc: '遠程高爆發狙擊機甲，每 4 秒施加「獵殺標記」必暴擊，衝刺遺留全像誘餌自爆致盲敵軍。'
  },
  {
    id: 'berserker',
    ico: '🪓',
    name: '煉獄狂戰士',
    role: '近戰狂暴',
    col: '#ff5722',
    accentCol: '#ff9100',
    portrait: './assets/portraits/berserker.jpg',
    avatarPos: '45% 27%',
    avatarSize: '400%',
    cutinPos: '45% 27%',
    dmgMult: 1.20,
    hpMult: 1.10,
    spdMult: 1.15,
    critBonus: 0.05,
    shredMult: 1.35,
    dmgTakenMult: 0.92,
    cdrMult: 1.00,
    shieldRatio: 0,
    dashSpdMult: 1.14,
    dashDur: 0.19,
    primary: {
      id: 'berserker_axe',
      name: '雙面烈焰骷髏巨斧',
      short: '烈焰骷髏巨斧',
      elem: 'fire',
      col: '#ff5722',
      cd: 0.36,
      dmg: 54,
      spd: 720,
      range: 380,
      cleaveR: 138,
      lifestealKill: 0.05,
      desc: '近身大範圍烈焰橫掃＋中距離火焰斬擊波（可劈碎敵彈），擊殺回血 5% 續航！'
    },
    ultimates: [
      {
        id: 'flame_whirlwind',
        ico: '🌪️',
        name: '末日烈焰旋風',
        tag: '360°霸體吸血',
        col: '#ff5722',
        desc: '360° 範圍高速斬擊引爆熔岩衝擊波，期間霸體並大量吸血。'
      },
      {
        id: 'bloodrage_avatar',
        ico: '🩸',
        name: '血怒化身',
        tag: '8秒鎖血狂暴',
        col: '#ff1744',
        desc: '8 秒內火浪寬度與攻速翻倍、移速暴衝，期間致命傷鎖血 1 HP。'
      }
    ],
    tags: ['烈焰骷髏巨斧', '劈碎敵彈', '擊殺回血', '烈焰撞擊'],
    desc: '近戰重裝狂戰機甲，斧擊劈碎敵彈並累積近戰狂怒攻速移速，衝刺化為烈焰衝撞。'
  },
  {
    id: 'tactician',
    ico: '🛡️',
    name: '聖盾戰術官',
    role: '重盾戰術',
    col: '#38bdf8',
    accentCol: '#facc15',
    portrait: './assets/portraits/tactician.jpg',
    avatarPos: '48% 23%',
    avatarSize: '430%',
    cutinPos: '48% 23%',
    dmgMult: 1.06,
    hpMult: 1.25,
    spdMult: 1.02,
    critBonus: 0.04,
    shredMult: 1.15,
    dmgTakenMult: 0.80,
    cdrMult: 0.82,
    shieldRatio: 0.38,
    dashSpdMult: 1.05,
    dashDur: 0.18,
    primary: {
      id: 'tactician_hammer',
      name: '雷電戰錘＋光能大盾＋雙浮游無人機',
      short: '雷錘光盾雙機',
      elem: 'volt',
      col: '#38bdf8',
      cd: 0.35,
      dmg: 42,
      spd: 860,
      range: 460,
      stunDur: 0.75,
      desc: '戰錘近距雷擊暈眩＋電弧震波，雙浮游無人機自動鎖定補槍，舉盾衝撞減傷反擊！'
    },
    ultimates: [
      {
        id: 'swarm_protocol',
        ico: '🛸',
        name: '蜂群母艦協議',
        tag: '6機集火＋零CD衝撞',
        col: '#38bdf8',
        desc: '10 秒內額外召喚 4 架光翼無人機（共 6 架）自動集火，舉盾衝撞無冷卻。'
      },
      {
        id: 'sanctuary_field',
        ico: '⚜️',
        name: '聖域審判領域',
        tag: '金藍光陣落雷回盾',
        col: '#facc15',
        desc: '展開大範圍金藍光陣，陣內敵人緩速並持續落雷，自身每秒回血回盾。'
      }
    ],
    tags: ['金藍光盾戰錘', '雙浮游無人機', '減傷 20%', '自動再生護盾'],
    desc: '全能陣地戰術機甲，常駐雙光翼無人機與自動再生光能大盾，舉盾衝撞減傷反擊敵軍。'
  }
];

// 6 Instant-Cooldown Universal Subweapons (6-choose-2 + Class Synergy Bonus)
export const SUBWEAPONS = [
  {
    id: 'plasma_grenade',
    ico: '💚',
    name: '電漿集束手雷',
    short: '集束手雷',
    btnLabel: '💚<br>集束雷',
    elem: 'toxic',
    col: '#22ff66',
    cd: 5.5,
    compatClass: 'ghost',
    compatName: '幽靈狙擊者',
    compatBonus: '附加易傷標記，主武對其傷害 +15%',
    desc: '拋物線投擲電漿手雷，落地引發範圍分裂爆炸。'
  },
  {
    id: 'rail_dart',
    ico: '⚡',
    name: '高壓磁軌穿甲針',
    short: '磁軌穿甲針',
    btnLabel: '⚡<br>穿甲針',
    elem: 'volt',
    col: '#38bdf8',
    cd: 4.5,
    compatClass: 'ghost',
    compatName: '幽靈狙擊者',
    compatBonus: '暴擊率 +20%、冷卻縮短 1 秒',
    desc: '極速直線無視護甲穿刺彈，貫穿整條戰線敵軍。'
  },
  {
    id: 'homing_missiles',
    ico: '🚀',
    name: '追蹤微型飛彈',
    short: '追蹤微飛彈',
    btnLabel: '🚀<br>微飛彈',
    elem: 'fire',
    col: '#ff9100',
    cd: 5.0,
    compatClass: 'berserker',
    compatName: '煉獄狂戰士',
    compatBonus: '附加灼燒，近戰斧擊引爆額外爆燃傷害',
    desc: '自動鎖定前方 3 名目標齊射高爆微型追蹤飛彈。'
  },
  {
    id: 'lava_mine',
    ico: '🌋',
    name: '燃燒熔岩地雷',
    short: '熔岩地雷',
    btnLabel: '🌋<br>熔岩雷',
    elem: 'fire',
    col: '#ff4500',
    cd: 7.0,
    compatClass: 'berserker',
    compatName: '煉獄狂戰士',
    compatBonus: '火牆範圍 +25%，站立其中每秒微幅回血',
    desc: '於前方鋪設持續燃燒的高溫熔岩火牆封鎖敵陣。'
  },
  {
    id: 'sentry_turret',
    ico: '🤖',
    name: '自動機槍砲台',
    short: '機槍砲台',
    btnLabel: '🤖<br>機槍台',
    elem: 'volt',
    col: '#facc15',
    cd: 11.0,
    compatClass: 'tactician',
    compatName: '聖盾戰術官',
    compatBonus: '持續時間 +3 秒，優先集火無人機目標',
    desc: '落地架設 10 秒自動掃射機槍砲台支援火力。'
  },
  {
    id: 'cryo_wave',
    ico: '❄️',
    name: '極凍震盪波',
    short: '極凍震盪波',
    btnLabel: '❄️<br>極凍波',
    elem: 'ice',
    col: '#7ce8ff',
    cd: 6.5,
    compatClass: 'tactician',
    compatName: '聖盾戰術官',
    compatBonus: '凍結時間 +0.8 秒，同時回復 15% 護盾',
    desc: '近身扇形釋放極凍衝擊波，凍結並擊退貼臉怪。'
  }
];

export const DEFAULT_SUB_LOADOUT = ['plasma_grenade', 'rail_dart'];

export const getClassById = (id) => {
  const mapped = id === 'sniper' ? 'ghost' : (id === 'vanguard' ? 'tactician' : id);
  return PLAYER_CLASSES.find(c => c.id === mapped) || PLAYER_CLASSES[0];
};

export const getSubweaponById = (id) => SUBWEAPONS.find(s => s.id === id) || SUBWEAPONS[0];

export const getClassDefaultSubs = (classId) => {
  const cls = getClassById(classId);
  const compat = SUBWEAPONS.filter(s => s.compatClass === cls.id).map(s => s.id);
  return compat.length >= 2 ? [compat[0], compat[1]] : [...DEFAULT_SUB_LOADOUT];
};

export const getClassDefaultUlt = (classId) => {
  const cls = getClassById(classId);
  return cls.ultimates[0].id;
};

export const isSubCompatible = (subId, classId) => {
  const sub = getSubweaponById(subId);
  return Boolean(sub && sub.compatClass === getClassById(classId).id);
};

// 3 Campaign Chapters (12 Stages total)
export const CHAPTERS = [
  { id: 1, title: '第 1 章 工業煉獄', range: 'STAGE 01 - 04', col: '#ff6d3d', stageIds: [0, 1, 2, 3] },
  { id: 2, title: '第 2 章 深淵要塞', range: 'STAGE 05 - 08', col: '#c084fc', stageIds: [4, 5, 6, 7] },
  { id: 3, title: '第 3 章 終焉星域', range: 'STAGE 09 - 12', col: '#22d3ee', stageIds: [8, 9, 10, 11] }
];

// 12 Themed Stages with distinct floor styles, obstacle aesthetics, and bespoke Boss IDs (0..11)
export const STAGES = [
  { id:0,  chapter:1, name:'煉獄熔爐',   boss:'熔核巨魔「伊弗利特」',     theme:'lava',
    pal:['#21100e','#331814','#ff4d1a'], obs:[[450,350,115,82],[1115,350,115,82],[775,720,145,82]] },
  { id:1,  chapter:1, name:'幽暗反應爐', boss:'電弧機甲「泰坦零號」',     theme:'reactor',
    pal:['#0e1826','#17273d','#00e5ff'], obs:[[430,525,105,110],[1145,525,105,110],[775,310,135,72],[775,795,135,72]] },
  { id:2,  chapter:1, name:'極寒冰封窖', boss:'寒霜巫妖「霜骸領主」',     theme:'cryo',
    pal:['#0f212e','#1a374a','#7ce8ff'], obs:[[435,370,105,82],[1140,370,105,82],[435,745,105,82],[1140,745,105,82]] },
  { id:3,  chapter:1, name:'腐蝕毒霧沼', boss:'劇毒母體「瘟疫蛛后」',     theme:'toxic',
    pal:['#111e10','#1b3019','#76ff03'], obs:[[775,510,140,110],[390,330,95,95],[1185,720,95,95]] },
  { id:4,  chapter:2, name:'電磁高塔',   boss:'風暴核心「磁暴女武神」',   theme:'emp',
    pal:['#181028','#281a42','#c084fc'], obs:[[510,500,115,120],[1055,500,115,120]] },
  { id:5,  chapter:2, name:'血肉祭壇',   boss:'深紅屠夫「嗜血魔神」',     theme:'flesh',
    pal:['#260c10','#3b141a','#ff1744'], obs:[[530,350,120,76],[1030,350,120,76],[530,730,120,76],[1030,730,120,76]] },
  { id:6,  chapter:2, name:'軌道廢墟',   boss:'殲星戰艦「虛空監察者」',   theme:'orbital',
    pal:['#1a1e24','#293038','#facc15'], obs:[[780,350,120,82],[515,650,115,92],[1050,650,115,92]] },
  { id:7,  chapter:2, name:'煉獄王座',   boss:'煉獄大君「阿薩托斯・改」', theme:'throne',
    pal:['#16070d','#290d16','#ffd000'], obs:[[480,430,112,112],[1088,430,112,112],[775,775,145,82]] },
  { id:8,  chapter:3, name:'骸骨荒原',   boss:'骨龍霸主・尼德霍格',       theme:'bone',
    pal:['#1a1613','#2c2520','#e7d7c1'], obs:[[440,380,108,86],[1132,380,108,86],[780,740,132,80]] },
  { id:9,  chapter:3, name:'量子迷宮',   boss:'鏡像幻影・零度分身',       theme:'quantum',
    pal:['#071521','#0f283d','#22d3ee'], obs:[[470,490,96,116],[1114,490,96,116],[785,320,120,70],[785,780,120,70]] },
  { id:10, chapter:3, name:'血月尖塔',   boss:'猩紅女皇・卡蜜拉',         theme:'bloodmoon',
    pal:['#1c0710','#320d1c','#f43f5e'], obs:[[455,365,108,84],[1115,365,108,84],[455,740,108,84],[1115,740,108,84]] },
  { id:11, chapter:3, name:'次元終點',   boss:'創世機神・歐米茄零式',     theme:'omega',
    pal:['#0a081c','#161338','#f59e0b'], obs:[[470,415,112,96],[1098,415,112,96],[780,765,140,78]] }
];

export const ENDLESS_ARENA = {
  id: 99, name: '無盡煉獄競技場', boss: '隨機專屬魔王', theme: 'throne',
  pal: ['#1a080c', '#2e0e14', '#ff2a00'],
  obs: [[460,360,110,80],[1110,360,110,80],[460,720,110,80],[1110,720,110,80]]
};

// 6 Golden Transformative Runes + 6 Standard Runes
export const RUNES = [
  { id:'dashMine',  gold:true, ico:'💣', name:'衝刺爆破',   desc:'每次衝刺在原地留下一顆延時高爆核彈，炸飛追兵！' },
  { id:'ricochet',  gold:true, ico:'⚡', name:'彈幕彈射',   desc:'主武器命中敵人後，自動折射彈跳至附近最多 2 隻怪！' },
  { id:'dualSub',   gold:true, ico:'🚀', name:'雙副武連動', desc:'施放副武器 2 時，自動免費加碼發動一次副武器 1！' },
  { id:'chainSub1', gold:true, ico:'💥', name:'連鎖引爆',   desc:'被副武器擊殺的敵人，會引發二次範圍高爆衝擊！' },
  { id:'grazeHeal', gold:true, ico:'✨', name:'極限擦彈',   desc:'衝刺閃過敵方子彈時，回復 5% 最大生命並縮短大絕 2 秒冷卻！' },
  { id:'bloodRage', gold:true, ico:'🩸', name:'血怒狂戰',   desc:'血量越低越狂暴，最高提升 +60% 射速與暴擊率！' },
  { id:'dmg',       gold:false, ico:'🔥', name:'火力強化',  desc:'所有武器與技能傷害 +22%' },
  { id:'rof',       gold:false, ico:'⚙️', name:'射速超頻',  desc:'主武器射速 +25%，火力壓制更猛烈' },
  { id:'cdr',       gold:false, ico:'⏱️', name:'技能急速',  desc:'副武器與大絕招冷卻時間 -20%' },
  { id:'shred',     gold:false, ico:'🛡️', name:'破盾專家',  desc:'對魔王白色護盾破壞力 +45%' },
  { id:'armor',     gold:false, ico:'🔰', name:'裝甲護盾',  desc:'最大生命 +50 並立即回復 50 點生命' },
  { id:'med',       gold:false, ico:'❤️', name:'緊急補給',  desc:'立即回滿生命，且大絕招冷卻立即縮減 15 秒' }
];

// Core Permanent Upgrades (煉獄核心強化 — HP, Attack, Cooldown, Move Speed, Crit)
export const ARMORY_DEFS = [
  { k:'tier', name:'基礎血量裝甲 (MK-1~6)', desc:'永久提升最大生命 (+25/級) 與減傷 (+6%/級)', base:80, max:5 },
  { k:'dmg',  name:'煉獄攻擊核心',          desc:'永久提升所有主武、副武與大絕傷害 (+12%/級)', base:75, max:8 },
  { k:'cdr',  name:'戰術冷卻核心',          desc:'永久縮減副武器、衝刺與大絕冷卻 (-6%/級)', base:85, max:6 },
  { k:'spd',  name:'推進跑速核心',          desc:'永久提升基礎移動速度 (+6%/級)', base:70, max:6 },
  { k:'crit', name:'精密暴擊核心',          desc:'永久提升暴擊率 (+5%/級)', base:75, max:6 }
];

export const STYLE_TIERS = [
  { name:'D',   col:'#94a3b8', spd:0,    rof:0,    coin:0    },
  { name:'C',   col:'#38bdf8', spd:0.04, rof:0.06, coin:0.12 },
  { name:'B',   col:'#4ade80', spd:0.08, rof:0.12, coin:0.24 },
  { name:'A',   col:'#facc15', spd:0.12, rof:0.18, coin:0.36 },
  { name:'S',   col:'#fb923c', spd:0.15, rof:0.24, coin:0.48 },
  { name:'SSS', col:'#ff2a55', spd:0.18, rof:0.30, coin:0.60 }
];

export const ENEMY_CONFIGS = {
  swarmer:   { r: 13, hp: 36,  spd: 175, col: '#ff4d4d' },
  bomber:    { r: 16, hp: 48,  spd: 195, col: '#ff1744' },
  shield:    { r: 23, hp: 160, spd: 92,  col: '#64748b' },
  artillery: { r: 17, hp: 68,  spd: 108, col: '#ff9800' },
  golden:    { r: 20, hp: 260, spd: 215, col: '#ffd600' }
};

export const INFERNO_AFFIXES = [
  { id: 'doubleHorde', ico: '👹', name: '雙倍怪潮', tag: '魂幣 +60%', coinBonus: 0.60, desc: '怪潮密度翻倍且刷新加速，魂幣 +60%！' },
  { id: 'turbo',       ico: '⚡', name: '全場極速 +30%', tag: '魂幣 +35%', coinBonus: 0.35, desc: '敵我移速與敵方彈速 +30%，魂幣 +35%！' },
  { id: 'glassCannon', ico: '💀', name: '玻璃大砲', tag: '魂幣 +50%', coinBonus: 0.50, desc: '造成傷害 2.0x，承受傷害亦 2.0x，魂幣 +50%！' },
  { id: 'ironBoss',    ico: '🛡️', name: '鐵壁霸體', tag: '魂幣 +40%', coinBonus: 0.40, desc: '敵人生命 +45%、魔王護盾 +50%，魂幣 +40%！' }
];

export const BOUNTY_BONUS_PER_UNLOCK = {
  dmg: 0.02,
  hp: 2,
  spd: 0.01,
  crit: 0.01
};

export const BOUNTY_ACHIEVEMENTS = [
  { id: 'firstBlood',     ico: '🩸', name: '煉獄初陣',     title: '煉獄新兵',   target: 100,  unit: '擊殺', desc: '累計擊殺 100 隻煉獄魔物。' },
  { id: 'slayer1000',     ico: '💀', name: '千人斬獵手',   title: '屠魔先鋒',   target: 1000, unit: '擊殺', desc: '累計擊殺 1,000 隻煉獄魔物。' },
  { id: 'sssStyle',       ico: '🔥', name: '華麗極致',     title: '嗜血舞者',   target: 1,    unit: '次',   desc: '在實戰中將風格評級推升至 SSS。' },
  { id: 'subMaster',      ico: '💥', name: '戰術配裝師',   title: '軍械專家',   target: 20,   unit: '次',   desc: '在實戰中累計施放副武器技能 20 次。' },
  { id: 'elemMaster',     ico: '⚡', name: '元素煉金師',   title: '元素主宰',   target: 25,   unit: '次',   desc: '在實戰中觸發 25 次元素連攜反應。' },
  { id: 'bossHunter',     ico: '👑', name: '魔王終結者',   title: '弒神獵人',   target: 5,    unit: '隻',   desc: '累計討伐 5 隻專屬魔王。' },
  { id: 'affixBoss',      ico: '😈', name: '煉獄試煉者',   title: '煉獄征服者', target: 1,    unit: '次',   desc: '開啟至少 2 項煉獄詞綴並擊敗魔王。' },
  { id: 'affixAllBoss',   ico: '🌋', name: '全詞綴修羅',   title: '修羅降世',   target: 1,    unit: '次',   desc: '同時開啟全部 4 項煉獄詞綴並擊敗魔王。' },
  { id: 'endlessSurvive', ico: '⏳', name: '無盡生還者',   title: '永夜行者',   target: 180,  unit: '秒',   desc: '在無盡煉獄模式單局存活達 180 秒。' },
  { id: 'endlessBoss3',   ico: '⚔️', name: '競技場霸主',   title: '競技場霸主', target: 3,    unit: '隻',   desc: '在無盡煉獄模式單局討伐 3 隻魔王。' },
  { id: 'coreMax',        ico: '✨', name: '核心覺醒',     title: '煉獄工程師', target: 10,   unit: '級',   desc: '在煉獄核心強化累計升級達 10 次。' },
  { id: 'campaignClear',  ico: '🏆', name: '終焉制霸',     title: '煉獄大君',   target: 12,   unit: '關',   desc: '通關全部 12 大煉獄戰役關卡。' }
];

export const DEFAULT_SETTINGS = {
  joySensitivity: 1.0,
  dynamicLighting: true
};

export const createDefaultSave = () => {
  const bountyProgress = {};
  for (const b of BOUNTY_ACHIEVEMENTS) bountyProgress[b.id] = 0;
  return {
    coins: 200,
    playerClass: DEFAULT_CLASS_ID,
    subLoadout: [...DEFAULT_SUB_LOADOUT],
    ultChoice: {
      ghost: 'orbital_plasma',
      berserker: 'flame_whirlwind',
      tactician: 'swarm_protocol'
    },
    difficulty: 0,
    cleared: {},
    upg: { tier: 0, dmg: 0, spd: 0, cdr: 0, crit: 0 },
    endlessBestTime: 0,
    endlessBestKills: 0,
    affixes: [],
    bounties: {
      progress: bountyProgress,
      unlocked: [],
      activeTitle: null
    },
    settings: { ...DEFAULT_SETTINGS }
  };
};
