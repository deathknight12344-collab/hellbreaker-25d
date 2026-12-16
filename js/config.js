/* ==================== 1. DATA, CLASSES, SUBWEAPONS & 12 BESPOKE STAGES/BOSSES (v6.5) ==================== */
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

// 3 Playable Mech Classes (v6.5 — Locked Portraits, Signature Primary Physics & 2-Choose-1 Ultimates)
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
      spd: 1320,
      range: 960,
      pierce: 2,
      chargeEvery: 3,
      chargeTime: 0.85,
      chargedHitstop: 0.035,
      desc: '高速翠綠電漿束（最多穿透 2 名敵人），長按或間隔蓄滿釋放破甲綠光磁軌重砲（電漿擴散波＋35ms頓幀）！'
    },
    ultimates: [
      {
        id: 'orbital_plasma',
        ico: '☢️',
        name: '軌道電漿殲滅砲',
        tag: '1.5s全場破甲光柱',
        col: '#22ff66',
        desc: '向前方轟出持續 1.5 秒的超寬綠光毀滅光柱，每秒多段高傷穿透全場並強制破甲。'
      },
      {
        id: 'phantom_overdrive',
        ico: '👻',
        name: '幽影超載模式',
        tag: '8s射速+60%連發重砲',
        col: '#4ade80',
        desc: '持續 8 秒，主武射速 +60%、免蓄力直接連發重砲級彈幕、移速 +25%，暴擊自動彈射 1 名鄰近敵人。'
      }
    ],
    tags: ['翠綠穿透電漿', '蓄力磁軌重砲', '暴擊 +18%', '誘餌致盲'],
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
      spd: 760,
      range: 420,
      cleaveR: 165,
      cleaveArcDeg: 110,
      killHeal: 8,
      burnKillHeal: 16,
      desc: '前方 110° 三段連斬（左揮→右揮→重劈擊退）＋中距月牙火浪，擊殺回 8 HP（燃燒目標加倍回 16 HP）！'
    },
    ultimates: [
      {
        id: 'flame_whirlwind',
        ico: '🌪️',
        name: '末日烈焰旋風',
        tag: '2s霸體50%減傷吸血',
        col: '#ff5722',
        desc: '原地高速旋轉巨斧 2 秒（期間霸體＋50%減傷），四周甩出 360° 烈焰衝擊波，每次命中回復 4 HP。'
      },
      {
        id: 'bloodrage_avatar',
        ico: '🩸',
        name: '血怒化身',
        tag: '8s翻倍火浪＋鎖血1HP',
        col: '#ff1744',
        desc: '持續 8 秒，巨斧火浪寬度與攻速翻倍、移速 +30%，致命傷觸發不屈鎖血（最低保留 1 HP）。'
      }
    ],
    tags: ['110°三段連斬', '中距月牙火浪', '擊殺回血8/16', '烈焰撞擊'],
    desc: '近戰重裝狂戰機甲，貼身 110° 寬幅連斬搭配中距火浪劈碎敵彈，擊殺吸血越戰越勇。'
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
      stunDur: 1.2,
      frontalBlockMult: 0.70,
      droneInterval: 0.45,
      desc: '雙肩無人機每 0.45s 索敵補槍、正面未揮錘減傷 30%，雷錘 1.2s 暈眩連鎖感電＋光盾衝撞！'
    },
    ultimates: [
      {
        id: 'swarm_protocol',
        ico: '🛸',
        name: '蜂群母艦協議',
        tag: '10s六機齊射＋零CD衝撞',
        col: '#38bdf8',
        desc: '持續 10 秒，額外召喚 4 架光翼無人機（共 6 架同時齊射），期間光盾衝撞冷卻歸零可連衝。'
      },
      {
        id: 'sanctuary_field',
        ico: '⚜️',
        name: '聖域審判領域',
        tag: '8s跟隨光陣落雷回血盾',
        col: '#facc15',
        desc: '展開跟隨移動的金藍光陣 8 秒，陣內敵人緩速 45% 並每 0.6s 落雷劈擊，自身每秒回復 5% 血量與護盾。'
      }
    ],
    tags: ['正面30%光盾減傷', '雙肩無人機0.45s', '雷錘1.2s暈眩', '光盾衝撞'],
    desc: '全能陣地戰術機甲，雙肩浮游無人機自動索敵補槍，六角光盾正面減傷並強化衝刺為光盾衝撞。'
  }
];

// 12 Instant-Cooldown Universal Subweapons (12-choose-2 + Balanced Class Synergy Bonus +10%~12%)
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
    compatBonus: '命中掛上 4 秒電漿易傷，狙擊者主武傷害 +12%',
    desc: '拋物線投擲電漿手雷，落地分裂 3 顆子雷引發二次爆炸。'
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
    compatBonus: '暴擊率額外 +12%、基礎冷卻縮短 10%',
    desc: '無下墜瞬發極速穿刺針，無視護甲貫穿直線敵軍。'
  },
  {
    id: 'emp_pulse',
    ico: '🔋',
    name: '電磁脈衝彈',
    short: '電磁脈衝',
    btnLabel: '🔋<br>脈衝彈',
    elem: 'volt',
    col: '#60a5fa',
    cd: 6.0,
    compatClass: 'ghost',
    compatName: '幽靈狙擊者',
    compatBonus: '對護盾破甲傷害 +12%',
    desc: '引爆高壓電磁脈衝波，大範圍破盾並暈眩敵軍 1.2 秒。'
  },
  {
    id: 'ricochet_disc',
    ico: '💿',
    name: '電漿彈射盤',
    short: '電漿彈盤',
    btnLabel: '💿<br>彈射盤',
    elem: 'toxic',
    col: '#34d399',
    cd: 5.0,
    compatClass: 'ghost',
    compatName: '幽靈狙擊者',
    compatBonus: '額外多彈射 +1 次（共 5 次）',
    desc: '擲出高速電漿圓盤，在 4 名敵人間自動高速彈射切割。'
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
    compatBonus: '附加 3 秒灼燒，巨斧砍中觸發 +12% 爆燃傷',
    desc: '發射 3 枚自動轉彎追蹤飛彈鎖定前方目標。'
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
    compatBonus: '火區半徑 +12%，狂戰士站內每秒回復 3 HP',
    desc: '生成持續 5 秒熔岩火區，持續傷害並減速敵人。'
  },
  {
    id: 'shockwave_slam',
    ico: '💥',
    name: '裂地衝擊環',
    short: '裂地衝擊',
    btnLabel: '💥<br>裂地環',
    elem: 'fire',
    col: '#f97316',
    cd: 5.5,
    compatClass: 'berserker',
    compatName: '煉獄狂戰士',
    compatBonus: '衝擊波附帶 3 秒烈焰灼燒效果',
    desc: '重踏地面釋放 360° 震盪衝擊環，大範圍擊退並震傷周圍敵軍。'
  },
  {
    id: 'sawblade_orbit',
    ico: '⚙️',
    name: '烈焰旋轉鋸',
    short: '烈焰旋鋸',
    btnLabel: '⚙️<br>旋轉鋸',
    elem: 'fire',
    col: '#fb7185',
    cd: 8.5,
    compatClass: 'berserker',
    compatName: '煉獄狂戰士',
    compatBonus: '旋轉鋸存在時間 +1 秒（共 5 秒）',
    desc: '召喚 2 把燃燒圓鋸環繞機甲高速旋轉 4 秒，絞殺近身敵群。'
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
    compatBonus: '存在時間延長 +12%，優先集火無人機鎖定目標',
    desc: '於前方架設自動旋轉掃射機槍砲台（持續 10 秒）。'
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
    compatBonus: '凍結時間延長 +12%，立即回復 10% 護盾值',
    desc: '向正前方扇形噴發低溫衝擊，凍結 1.5 秒並大幅擊退。'
  },
  {
    id: 'aegis_drone',
    ico: '🐝',
    name: '護盾修復蜂',
    short: '護盾修蜂',
    btnLabel: '🐝<br>修復蜂',
    elem: 'ice',
    col: '#38bdf8',
    cd: 9.0,
    compatClass: 'tactician',
    compatName: '聖盾戰術官',
    compatBonus: '護盾回復量額外 +12%',
    desc: '釋放修復蜂回復護盾，並釋放淨化脈衝清除近身敵方子彈。'
  },
  {
    id: 'arc_pylon',
    ico: '🗼',
    name: '電弧信標塔',
    short: '電弧信標',
    btnLabel: '🗼<br>信標塔',
    elem: 'volt',
    col: '#a855f7',
    cd: 10.0,
    compatClass: 'tactician',
    compatName: '聖盾戰術官',
    compatBonus: '電弧連鎖目標數 +1',
    desc: '部署持續 7 秒的高壓電弧信標塔，週期性釋放連鎖電弧電擊敵軍。'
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
  { id:0,  chapter:1, name:'鏽蝕鋼鐵廠', boss:'熔核巨魔「伊弗利特」',     theme:'steelworks',
    pal:['#1c1714','#2a221d','#d97706'], obs:[[450,350,115,82],[1115,350,115,82],[775,720,145,82]] },
  { id:1,  chapter:1, name:'熔岩核心爐', boss:'電弧機甲「泰坦零號」',     theme:'lava',
    pal:['#21100e','#331814','#ff4d1a'], obs:[[430,525,105,110],[1145,525,105,110],[775,310,135,72],[775,795,135,72]] },
  { id:2,  chapter:1, name:'劇毒生化庫', boss:'劇毒母體「瘟疫蛛后」',     theme:'toxic',
    pal:['#101d12','#182e1a','#76ff03'], obs:[[435,370,105,82],[1140,370,105,82],[435,745,105,82],[1140,745,105,82]] },
  { id:3,  chapter:1, name:'高壓電弧網', boss:'風暴核心「磁暴女武神」',   theme:'arcgrid',
    pal:['#0e1826','#17273d','#00e5ff'], obs:[[775,510,140,110],[390,330,95,95],[1185,720,95,95]] },
  { id:4,  chapter:2, name:'焦骨祭壇',   boss:'骨龍霸主・尼德霍格',       theme:'bone',
    pal:['#1a1613','#2c2520','#e7d7c1'], obs:[[510,500,115,120],[1055,500,115,120]] },
  { id:5,  chapter:2, name:'深淵兵工廠', boss:'深紅屠夫「嗜血魔神」',     theme:'armory',
    pal:['#18181f','#272733','#f59e0b'], obs:[[530,350,120,76],[1030,350,120,76],[530,730,120,76],[1030,730,120,76]] },
  { id:6,  chapter:2, name:'極凍冷卻室', boss:'寒霜巫妖「霜骸領主」',     theme:'cryo',
    pal:['#0f212e','#1a374a','#7ce8ff'], obs:[[780,350,120,82],[515,650,115,92],[1050,650,115,92]] },
  { id:7,  chapter:2, name:'暗影監獄',   boss:'鏡像幻影・零度分身',       theme:'shadow',
    pal:['#120e1c','#1f1830','#a855f7'], obs:[[480,430,112,112],[1088,430,112,112],[775,775,145,82]] },
  { id:8,  chapter:3, name:'軌道砲陣地', boss:'殲星戰艦「虛空監察者」',   theme:'orbital',
    pal:['#161b22','#232b36','#facc15'], obs:[[440,380,108,86],[1132,380,108,86],[780,740,132,80]] },
  { id:9,  chapter:3, name:'血肉熔爐',   boss:'猩紅女皇・卡蜜拉',         theme:'flesh',
    pal:['#240a0f','#381118','#f43f5e'], obs:[[470,490,96,116],[1114,490,96,116],[785,320,120,70],[785,780,120,70]] },
  { id:10, chapter:3, name:'虛空裂隙',   boss:'煉獄大君「阿薩托斯・改」', theme:'void',
    pal:['#0c081a','#171033','#c084fc'], obs:[[455,365,108,84],[1115,365,108,84],[455,740,108,84],[1115,740,108,84]] },
  { id:11, chapter:3, name:'煉獄王座殿', boss:'創世機神・歐米茄零式',     theme:'throne',
    pal:['#16070d','#290d16','#ffd000'], obs:[[470,415,112,96],[1098,415,112,96],[780,765,140,78]] }
];

export const ENDLESS_ARENA = {
  id: 99, name: '無盡煉獄競技場', boss: '隨機專屬魔王', theme: 'throne',
  pal: ['#1a080c', '#2e0e14', '#ff2a00'],
  obs: [[460,360,110,80],[1110,360,110,80],[460,720,110,80],[1110,720,110,80]]
};

// 12 Stages x 3 Sub-Stages (36 Rooms total) — v6.8 Campaign Structure
export const TOTAL_STAGES = 12;
export const SUBSTAGES_PER_STAGE = 3;

export const getSubstageMeta = (stageIdx, subIdx) => {
  const sIdx = Math.max(0, Math.min(TOTAL_STAGES - 1, stageIdx | 0));
  const sub = Math.max(1, Math.min(SUBSTAGES_PER_STAGE, subIdx | 0));
  const st = STAGES[sIdx] || STAGES[0];
  const baseTotal = Math.min(24, 14 + Math.floor(sIdx * 0.9) + (sub === 2 ? 2 : 0));
  const waves = sub === 3 ? 1 : (baseTotal >= 19 ? 3 : 2);
  const waveSize = sub === 3 ? 1 : Math.ceil(baseTotal / waves);
  if (sub === 1) {
    return { stageIdx: sIdx, subIdx: 1, act: st.chapter, actName: st.name, name: '標準殲滅', type: 'combat', waves, waveSize, totalEnemies: baseTotal, stageId: sIdx, track: (sIdx % 3 === 0 ? 1 : (sIdx % 3 === 1 ? 3 : 4)), coreMult: 1.0 + sIdx * 0.08 };
  }
  if (sub === 2) {
    return { stageIdx: sIdx, subIdx: 2, act: st.chapter, actName: st.name, name: '精英高壓', type: 'elite', waves, waveSize, totalEnemies: baseTotal, stageId: sIdx, track: (sIdx % 2 === 0 ? 4 : 5), coreMult: 1.35 + sIdx * 0.1 };
  }
  return { stageIdx: sIdx, subIdx: 3, act: st.chapter, actName: st.name, name: `魔王戰：${st.boss}`, type: (sIdx === TOTAL_STAGES - 1 ? 'finalboss' : 'stageboss'), waves: 1, waveSize: 1, totalEnemies: 1, stageId: sIdx, track: 2, coreMult: 2.0 + sIdx * 0.15 };
};

// Legacy 12-room export retained for compatibility
export const CAMPAIGN_ROOMS = Array.from({ length: 12 }, (_, i) => ({
  room: i + 1,
  ...getSubstageMeta(i, 1)
}));

// Universal + Class-Exclusive Boon Draft Pool (v6.8 — Balanced Values & Stacking Caps)
export const RUNES = [
  // Class-Exclusive Boons: Ghost Sniper
  { id:'ghost_pierce',         gold:true,  classId:'ghost',     rarity:'epic',   maxStacks: 2, ico:'🎯', name:'超貫穿電漿束',   desc:'【幽靈專屬】電漿狙擊彈貫穿目標數 +1（上限 +2）' },
  { id:'ghost_fast_charge',    gold:true,  classId:'ghost',     rarity:'epic',   maxStacks: 3, ico:'⚡', name:'極速磁軌充能',   desc:'【幽靈專屬】充能重砲蓄力時間 -15%（上限 -35%）' },
  { id:'ghost_cluster_double', gold:true,  classId:'ghost',     rarity:'rare',   maxStacks: 2, ico:'💚', name:'集束子彈增殖',   desc:'【幽靈專屬】電漿集束手雷分裂子雷 +1 顆' },
  // Class-Exclusive Boons: Inferno Berserker
  { id:'berserker_wide_wave',  gold:true,  classId:'berserker', rarity:'epic',   maxStacks: 3, ico:'🔥', name:'烈焰寬幅斬波',   desc:'【狂戰專屬】火焰斬擊波寬度 +12%（上限 +36%）' },
  { id:'berserker_double_heal',gold:true,  classId:'berserker', rarity:'epic',   maxStacks: 3, ico:'🩸', name:'嗜血回復強化',   desc:'【狂戰專屬】擊殺回血量額外 +3 HP' },
  { id:'berserker_lava_cdr',   gold:true,  classId:'berserker', rarity:'rare',   maxStacks: 3, ico:'🌋', name:'熔岩冷卻縮減',   desc:'【狂戰專屬】熔岩地雷與火系副武冷卻 -12%' },
  // Class-Exclusive Boons: Aegis Tactician
  { id:'tactician_drone_rof',  gold:true,  classId:'tactician', rarity:'rare',   maxStacks: 3, ico:'🛸', name:'無人機射速超頻', desc:'【戰術專屬】浮游無人機射速 +12%' },
  { id:'tactician_extra_drone',gold:true,  classId:'tactician', rarity:'epic',   maxStacks: 1, ico:'🛸', name:'浮游機甲增援',   desc:'【戰術專屬】額外增援 +1 架浮游無人機（上限 +1 架）' },
  { id:'tactician_chain_plus', gold:true,  classId:'tactician', rarity:'epic',   maxStacks: 2, ico:'⚡', name:'高壓連鎖雷錘',   desc:'【戰術專屬】雷電戰錘連鎖彈跳目標 +1（上限 +2）' },
  { id:'tactician_shield_45',  gold:true,  classId:'tactician', rarity:'rare',   maxStacks: 4, ico:'🛡️', name:'光能壁壘強化',   desc:'【戰術專屬】光能大盾正面減傷 +3%（總上限 42%）' },
  // Universal Boons (Nerfed & Capped)
  { id:'boon_crit',            gold:false, classId:null,        rarity:'rare',   maxStacks: 5, ico:'💥', name:'致命超頻',       desc:'暴擊率 +5%，暴擊傷害倍率 +12%' },
  { id:'boon_sub_cdr',         gold:false, classId:null,        rarity:'common', maxStacks: 6, ico:'⏱️', name:'副武急速裝填',   desc:'所有副武器冷卻時間 -6%（上限 -35%）' },
  { id:'boon_ult_charge',      gold:false, classId:null,        rarity:'rare',   maxStacks: 4, ico:'☢️', name:'大絕充能核心',   desc:'大絕招充能速度 +10%' },
  { id:'boon_speed_dash',      gold:false, classId:null,        rarity:'common', maxStacks: 6, ico:'💨', name:'推進疾行引擎',   desc:'移動速度 +5%（上限 +30%）' },
  { id:'boon_vitality',        gold:false, classId:null,        rarity:'common', maxStacks: 5, ico:'🔰', name:'煉獄裝甲擴容',   desc:'最大生命與護盾上限 +10% 並立即回復' },
  // Classic Transformative Boons
  { id:'dashMine',             gold:true,  classId:null,        rarity:'rare',   maxStacks: 1, ico:'💣', name:'衝刺爆破',       desc:'每次衝刺在原地留下一顆延時高爆核彈！' },
  { id:'ricochet',             gold:true,  classId:null,        rarity:'epic',   maxStacks: 1, ico:'⚡', name:'彈幕彈射',       desc:'主武器命中敵人後，自動折射彈跳至附近 1 名敵人！' },
  { id:'dmg',                  gold:false, classId:null,        rarity:'common', maxStacks: 5, ico:'🔥', name:'火力強化',       desc:'所有武器與技能傷害 +10%' },
  { id:'rof',                  gold:false, classId:null,        rarity:'common', maxStacks: 4, ico:'⚙️', name:'射速超頻',       desc:'主武器射速 +10%' },
  { id:'shred',                gold:false, classId:null,        rarity:'common', maxStacks: 4, ico:'🛡️', name:'破盾專家',       desc:'對魔王白色護盾破壞力 +18%' }
];

// Core Permanent Upgrades (煉獄核心強化 — 5 Core Stats: HP, Attack, Cooldown, Move Speed, Emergency Shield)
export const ARMORY_DEFS = [
  { k:'tier',  name:'最大生命核心 (MK-1~6)', desc:'永久提升最大生命 (+25/級) 與減傷 (+6%/級)', base:80, max:5 },
  { k:'dmg',   name:'基礎攻擊核心',          desc:'永久提升所有主武、副武與大絕傷害 (+12%/級)', base:75, max:8 },
  { k:'cdr',   name:'冷卻縮減核心',          desc:'永久縮減副武器、衝刺與大絕冷卻 (-6%/級)', base:85, max:6 },
  { k:'spd',   name:'移動速度核心',          desc:'永久提升基礎移動速度 (+6%/級)', base:70, max:6 },
  { k:'aegis', name:'瀕死緊急護盾',          desc:'每局觸發 1 次：承受致命傷時鎖血並展開緊急護盾 (+40盾/級)', base:120, max:3 }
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
    maxUnlockedStage: 1,
    cleared: {},
    upg: { tier: 0, dmg: 0, spd: 0, cdr: 0, crit: 0, aegis: 0 },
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
