/* ==================== 1. DATA & 12 BESPOKE STAGES/BOSSES (v6.2) ==================== */
export const WORLD_W = 1680;
export const WORLD_H = 1160;
export const SAVE_KEY = 'hb_v47_save';

export const ELEM_META = {
  fire:  { ico: '🔥', col: '#ff5722', name: '火焰' },
  volt:  { ico: '⚡', col: '#00e5ff', name: '電擊' },
  ice:   { ico: '❄️', col: '#7ce8ff', name: '冰凍' },
  toxic: { ico: '☠️', col: '#76ff03', name: '毒素' },
  void:  { ico: '🌌', col: '#e040fb', name: '虛空' }
};

// 12 Main Weapons aligned with the 12 Campaign Stages (v6.2 Resonance & Arsenal)
export const WEAPONS = [
  { id:0,  name:'雙管散彈槍',   short:'散彈',   elem:'fire',  cd:0.44, dmg:18, spd:820,  col:'#ff6d3d', pellets:5, spread:0.32, range:460, kb:150 },
  { id:1,  name:'脈衝突擊槍',   short:'脈衝',   elem:'volt',  cd:0.14, dmg:19, spd:900,  col:'#00e5ff', pellets:1, spread:0.05, range:720 },
  { id:2,  name:'絕對零度光束', short:'極凍',   elem:'ice',   cd:0.18, dmg:19, spd:850,  col:'#7ce8ff', pellets:2, spread:0.11, range:620, slow:2.5 },
  { id:3,  name:'腐蝕酸液砲',   short:'酸液',   elem:'toxic', cd:0.30, dmg:25, spd:680,  col:'#76ff03', pellets:1, spread:0.07, range:640, pool:true },
  { id:4,  name:'磁軌貫穿砲',   short:'磁軌',   elem:'volt',  cd:0.64, dmg:80, spd:1560, col:'#c084fc', pellets:1, spread:0,    range:960, pierce:true },
  { id:5,  name:'爆裂火箭筒',   short:'火箭',   elem:'fire',  cd:0.60, dmg:62, spd:640,  col:'#ff3d00', pellets:1, spread:0.03, range:780, blast:106 },
  { id:6,  name:'重型電漿加農', short:'電漿',   elem:'volt',  cd:0.26, dmg:36, spd:780,  col:'#38bdf8', pellets:1, spread:0.04, range:760, blast:64 },
  { id:7,  name:'末日奇點砲',   short:'奇點',   elem:'void',  cd:0.95, dmg:96, spd:360,  col:'#e040fb', pellets:1, spread:0,    range:880, bfg:true },
  { id:8,  name:'轉輪加特林',   short:'加特林', elem:'fire',  cd:0.15, dmg:15, spd:960,  col:'#fb923c', pellets:1, spread:0.11, range:720, spinup:true },
  { id:9,  name:'幽能斬艦刀',   short:'斬艦刀', elem:'void',  cd:0.36, dmg:52, spd:680,  col:'#38bdf8', pellets:1, spread:0.02, range:380, pierce:true, bladeWave:true, sliceBullets:true },
  { id:10, name:'天網蜂群飛彈', short:'蜂群',   elem:'volt',  cd:0.50, dmg:24, spd:580,  col:'#facc15', pellets:4, spread:0.68, range:840, blast:54, swarm:true },
  { id:11, name:'次元重力砲',   short:'重力砲', elem:'ice',   cd:0.78, dmg:68, spd:500,  col:'#a855f7', pellets:1, spread:0,    range:760, pierce:true, slow:3.0, gravityCannon:true }
];

// 3 Campaign Chapters (12 Stages total, v6.2)
export const CHAPTERS = [
  { id: 1, title: '第 1 章 工業煉獄', range: 'STAGE 01 - 04', col: '#ff6d3d', stageIds: [0, 1, 2, 3] },
  { id: 2, title: '第 2 章 深淵要塞', range: 'STAGE 05 - 08', col: '#c084fc', stageIds: [4, 5, 6, 7] },
  { id: 3, title: '第 3 章 終焉星域', range: 'STAGE 09 - 12', col: '#22d3ee', stageIds: [8, 9, 10, 11] }
];

// 12 Themed Stages with distinct floor styles, obstacle aesthetics, and bespoke Boss IDs (0..11)
// All weapons deal full 100% base damage to every Boss via the universal Armor-Break Resonance system
export const STAGES = [
  { id:0,  chapter:1, name:'煉獄熔爐',   boss:'熔核巨魔「伊弗利特」',     rewardW:0,  theme:'lava',
    pal:['#21100e','#331814','#ff4d1a'], obs:[[450,350,115,82],[1115,350,115,82],[775,720,145,82]] },
  { id:1,  chapter:1, name:'幽暗反應爐', boss:'電弧機甲「泰坦零號」',     rewardW:1,  theme:'reactor',
    pal:['#0e1826','#17273d','#00e5ff'], obs:[[430,525,105,110],[1145,525,105,110],[775,310,135,72],[775,795,135,72]] },
  { id:2,  chapter:1, name:'極寒冰封窖', boss:'寒霜巫妖「霜骸領主」',     rewardW:2,  theme:'cryo',
    pal:['#0f212e','#1a374a','#7ce8ff'], obs:[[435,370,105,82],[1140,370,105,82],[435,745,105,82],[1140,745,105,82]] },
  { id:3,  chapter:1, name:'腐蝕毒霧沼', boss:'劇毒母體「瘟疫蛛后」',     rewardW:3,  theme:'toxic',
    pal:['#111e10','#1b3019','#76ff03'], obs:[[775,510,140,110],[390,330,95,95],[1185,720,95,95]] },
  { id:4,  chapter:2, name:'電磁高塔',   boss:'風暴核心「磁暴女武神」',   rewardW:4,  theme:'emp',
    pal:['#181028','#281a42','#c084fc'], obs:[[510,500,115,120],[1055,500,115,120]] },
  { id:5,  chapter:2, name:'血肉祭壇',   boss:'深紅屠夫「嗜血魔神」',     rewardW:5,  theme:'flesh',
    pal:['#260c10','#3b141a','#ff1744'], obs:[[530,350,120,76],[1030,350,120,76],[530,730,120,76],[1030,730,120,76]] },
  { id:6,  chapter:2, name:'軌道廢墟',   boss:'殲星戰艦「虛空監察者」',   rewardW:6,  theme:'orbital',
    pal:['#1a1e24','#293038','#facc15'], obs:[[780,350,120,82],[515,650,115,92],[1050,650,115,92]] },
  { id:7,  chapter:2, name:'煉獄王座',   boss:'煉獄大君「阿薩托斯・改」', rewardW:7,  theme:'throne',
    pal:['#16070d','#290d16','#ffd000'], obs:[[480,430,112,112],[1088,430,112,112],[775,775,145,82]] },
  { id:8,  chapter:3, name:'骸骨荒原',   boss:'骨龍霸主・尼德霍格',       rewardW:8,  theme:'bone',
    pal:['#1a1613','#2c2520','#e7d7c1'], obs:[[440,380,108,86],[1132,380,108,86],[780,740,132,80]] },
  { id:9,  chapter:3, name:'量子迷宮',   boss:'鏡像幻影・零度分身',       rewardW:9,  theme:'quantum',
    pal:['#071521','#0f283d','#22d3ee'], obs:[[470,490,96,116],[1114,490,96,116],[785,320,120,70],[785,780,120,70]] },
  { id:10, chapter:3, name:'血月尖塔',   boss:'猩紅女皇・卡蜜拉',         rewardW:10, theme:'bloodmoon',
    pal:['#1c0710','#320d1c','#f43f5e'], obs:[[455,365,108,84],[1115,365,108,84],[455,740,108,84],[1115,740,108,84]] },
  { id:11, chapter:3, name:'次元終點',   boss:'創世機神・歐米茄零式',     rewardW:11, theme:'omega',
    pal:['#0a081c','#161338','#f59e0b'], obs:[[470,415,112,96],[1098,415,112,96],[780,765,140,78]] }
];

export const ENDLESS_ARENA = {
  id: 99, name: '無盡煉獄競技場', boss: '隨機專屬魔王', rewardW: -1, theme: 'throne',
  pal: ['#1a080c', '#2e0e14', '#ff2a00'],
  obs: [[460,360,110,80],[1110,360,110,80],[460,720,110,80],[1110,720,110,80]]
};

// 6 Golden Transformative Runes + 6 Standard Runes
export const RUNES = [
  { id:'dashMine',  gold:true, ico:'💣', name:'衝刺爆破',   desc:'每次衝刺在原地留下一顆延時高爆核彈，炸飛追兵！' },
  { id:'ricochet',  gold:true, ico:'⚡', name:'彈幕彈射',   desc:'主武器命中敵人後，自動折射彈跳至附近最多 2 隻怪！' },
  { id:'dualSub',   gold:true, ico:'🚀', name:'雙副武連動', desc:'施放 #2 中冷卻副武時，自動免費加碼發動一次 #1 副武！' },
  { id:'chainSub1', gold:true, ico:'💥', name:'連鎖引爆',   desc:'被 #1 副武擊殺的敵人，會引發二次範圍高爆衝擊！' },
  { id:'grazeHeal', gold:true, ico:'✨', name:'極限擦彈',   desc:'衝刺閃過敵方子彈時，回復 5% 最大生命並縮短大絕 2秒冷卻！' },
  { id:'bloodRage', gold:true, ico:'🩸', name:'血怒狂戰',   desc:'血量越低越狂暴，最高提升 +60% 射速與暴擊率！' },
  { id:'dmg',       gold:false, ico:'🔥', name:'火力強化',  desc:'所有武器與技能傷害 +22%' },
  { id:'rof',       gold:false, ico:'⚙️', name:'射速超頻',  desc:'主武器射速 +25%，超載彈幕更密集' },
  { id:'cdr',       gold:false, ico:'⏱️', name:'技能急速',  desc:'#1、#2 副武器與大絕招冷卻時間 -20%' },
  { id:'shred',     gold:false, ico:'🛡️', name:'破盾專家',  desc:'對魔王白色護盾破壞力 +45%' },
  { id:'armor',     gold:false, ico:'🔰', name:'裝甲護盾',  desc:'最大生命 +50 並立即回復 50 點生命' },
  { id:'med',       gold:false, ico:'❤️', name:'緊急補給',  desc:'立即回滿生命，且大絕招冷卻立即縮減 15 秒' }
];

export const ARMORY_DEFS = [
  { k:'tier', name:'裝甲階級 (MK-1~6)', desc:'升級動力裝甲外觀、減傷 (+6%/級) 與最大生命 (+25/級)', base:80, max:5 },
  { k:'dmg',  name:'火力增幅模組',      desc:'永久提升所有武器、技能與元素反應傷害 (+12%/級)', base:75, max:8 },
  { k:'spd',  name:'推進引擎強化',      desc:'永久提升基礎移動速度 (+6%/級)', base:70, max:6 },
  { k:'cdr',  name:'技能急速核心',      desc:'永久縮減所有技能冷卻時間 (-6%/級)', base:85, max:6 },
  { k:'crit', name:'精密暴擊核心',      desc:'永久提升暴擊率 (+5%/級)', base:75, max:6 }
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

export const WEAPON_MAX_LV = 5;

// 8 Main Weapons A / B Awakening Branches (unlocked at weapon Lv.5)
export const WEAPON_AWAKENINGS = {
  0: {
    A: { id: 'dragonsBreath', name: '龍息燃燒海', desc: '彈丸增至 8 發大扇形散射，命中留存高溫燃燒火海持續灼燒敵人！' },
    B: { id: 'heavySlug',     name: '重裝破盾獨頭彈', desc: '凝聚為單發穿甲獨頭彈，3.6x 傷害、貫穿 2 敵且無視舉盾格擋並 2.4x 破盾！' }
  },
  1: {
    A: { id: 'burstVolley',   name: '過載三連點射', desc: '每次開火齊射 3 發高頻扇形脈衝彈，傾瀉極限火力壓制怪潮！' },
    B: { id: 'homingNeedles', name: '追蹤電磁針', desc: '轉化為自動鎖敵的追蹤電磁針，單發傷害 +45%、射速 +15% 並強化破盾！' }
  },
  2: {
    A: { id: 'frostShatter',  name: '寒冰碎片風暴', desc: '命中時爆裂出 3 枚四散冰晶碎片造成二次穿刺傷害，極速大範圍凍結！' },
    B: { id: 'cryoLance',     name: '絕對零度穿刺柱', desc: '超長距高壓極凍貫穿光束，穿透 6 敵、傷害 2.2x 且凍結減速 4.5 秒！' }
  },
  3: {
    A: { id: 'acidDeluge',    name: '劇毒沼澤擴散', desc: '酸液毒池半徑 +65%、持續時間延至 5.5 秒且毒傷 +40%，封鎖全場！' },
    B: { id: 'corrosiveNova', name: '高壓腐蝕爆彈', desc: '改為直接引爆高壓腐蝕衝擊波（半徑 118），傷害 +75% 並大幅腐蝕護盾！' }
  },
  4: {
    A: { id: 'twinRail',      name: '雙軌齊射', desc: '並行發射兩道高能磁軌貫穿光束，覆蓋超寬戰線並造成雙重貫穿打擊！' },
    B: { id: 'railSniper',    name: '超電磁狙殺', desc: '傷害 +85%、暴擊率額外 +35%，命中目標時觸發高壓電磁範圍震爆！' }
  },
  5: {
    A: { id: 'clusterRocket', name: '集束子母彈', desc: '主火箭引爆後分裂出 4 枚火焰子彈向四周爆射，清場極致爽快！' },
    B: { id: 'thermobaric',   name: '溫壓核爆彈', desc: '爆炸半徑擴大至 175、傷害 +55%，並於爆心留下持續燃燒焦土火海！' }
  },
  6: {
    A: { id: 'chainArc',      name: '連鎖電弧', desc: '電漿命中後自動向周圍最多 3 名敵人跳躍高壓連鎖閃電並附加電擊！' },
    B: { id: 'megaOrb',       name: '超大爆裂球', desc: '發射巨型高能電漿球（半徑 16），爆炸範圍擴大至 155 且傷害 2.1x！' }
  },
  7: {
    A: { id: 'gravityWell',   name: '重力黑洞井', desc: '奇點球飛行中強力牽引 240px 內怪群至中心並高頻虛空絞殺！' },
    B: { id: 'binaryCollapse',name: '雙星坍縮彈', desc: '齊發兩顆高速坍縮奇點（速度 +75%、射速 +22%），終點引發虛空坍縮爆破！' }
  },
  8: {
    A: { id: 'incendiaryBelt', name: '燃燒彈鏈', desc: '加特林全速傾瀉燃燒穿甲彈，傷害 +28%、破盾 +35%，高轉速命中留存烈焰焦土！' },
    B: { id: 'twinRotary',     name: '雙聯超頻機砲', desc: '升級為雙管並行掃射（2 發/次）並提升最高轉速射速 +25%，彈幕極限傾瀉！' }
  },
  9: {
    A: { id: 'phantomCrescent', name: '幻影三連斬', desc: '揮出三道扇形穿透月牙劍氣，大範圍橫掃敵陣並同時劈碎整排敵方彈幕！' },
    B: { id: 'voidCleaver',     name: '虛空斷界斬', desc: '釋放巨型斷界斬波（傷害 1.85x、射程 +45%、無視舉盾並 2.0x 破盾）！' }
  },
  10: {
    A: { id: 'hiveBarrage',     name: '蜂巢飽和齊射', desc: '單輪發射增至 7 枚多目標自動追蹤微飛彈，全面鎖定並覆蓋整片戰場！' },
    B: { id: 'empTorpedo',      name: '電磁破甲魚雷', desc: '轉化為 3 枚重型電磁魚雷（傷害 1.9x、爆炸半徑 96、2.2x 破盾並觸發連鎖電弧）！' }
  },
  11: {
    A: { id: 'eventHorizon',    name: '視界坍縮場', desc: '延時空間坍縮半徑擴大至 210、傷害 +55%，強烈牽引怪群並留下極凍力場！' },
    B: { id: 'chronoPulse',     name: '時空雙重震爆', desc: '射速 +22%，命中即刻引發一次重力震爆並於 0.65 秒後再度引爆 2.0x 破盾坍縮！' }
  }
};

// Customizable Subweapon Loadouts (v6.2, saved to localStorage, backward-compatible)
export const DEFAULT_SUB1_ID = 'missile';
export const DEFAULT_SUB2_ID = 'plasma';

export const SUB1_DEFS = [
  {
    id: 'missile',
    ico: '🚀',
    name: '追蹤微飛彈',
    tag: '擊殺掉血球',
    btnLabel: '🚀<br>微飛彈',
    col: '#ff9100',
    desc: '原版 5 枚追蹤微飛彈齊射＋近身震爆，擊殺敵人必定掉落補血球！'
  },
  {
    id: 'chainsaw',
    ico: '🪚',
    name: '鏈鋸衝擊波',
    tag: '切彈＋吸血',
    btnLabel: '🪚<br>鏈鋸波',
    col: '#ff1744',
    desc: '向前方釋放寬扇形電鋸衝擊波，劈碎敵彈、造成高額撕裂傷害並直接吸血回復！'
  },
  {
    id: 'arcChain',
    ico: '⚡',
    name: '閃電弧光鎖鏈',
    tag: '彈跳麻痺',
    btnLabel: '⚡<br>電弧鏈',
    col: '#00e5ff',
    desc: '釋放高壓閃電鎖鏈於最多 6 名敵人間高速彈跳麻痺目標，擊殺掉落補血球！'
  }
];

export const SUB2_DEFS = [
  {
    id: 'plasma',
    ico: '🔮',
    name: '貫穿電漿砲',
    tag: '超高破盾',
    btnLabel: '🔮<br>電漿砲',
    col: '#c47aff',
    desc: '原版超高破盾貫穿電漿光束＋終點高壓電磁震爆（觸發無人機超載）！'
  },
  {
    id: 'singularityMine',
    ico: '🌌',
    name: '奇點黑洞雷',
    tag: '聚怪坍縮',
    btnLabel: '🌌<br>黑洞雷',
    col: '#a855f7',
    desc: '投擲重力奇點黑洞雷，持續 1.2 秒強力聚怪牽引後引發毀滅性空間坍縮爆破！'
  },
  {
    id: 'orbitalBarrage',
    ico: '☄️',
    name: '軌道高爆霰彈幕',
    tag: '扇形轟炸',
    btnLabel: '☄️<br>高爆幕',
    col: '#ff5722',
    desc: '向前方大扇形連發高爆破盾轟炸彈幕，覆蓋廣域並重創魔王護盾與共振值！'
  }
];

// 3 Tactical Drones (3-choose-1 active deployment, unlock & upgrade with Soul Coins)
export const DRONE_DEFS = [
  {
    id: 'vulcan',
    ico: '🔫',
    name: '火神自動機槍僚機',
    col: '#ff9100',
    unlockCost: 180,
    upgBase: 120,
    maxLv: 5,
    desc: '自動鎖敵傾瀉火神彈幕（Lv.4 雙聯射擊）；施放 #2 或大絕招觸發 4 秒【雙倍狂暴連射】超載！',
    overloadDesc: '4 秒雙倍狂暴連射，射速翻倍並追加額外烈焰彈道！'
  },
  {
    id: 'medic',
    ico: '💚',
    name: '醫療奈米無人機',
    col: '#4ade80',
    unlockCost: 180,
    upgBase: 120,
    maxLv: 5,
    desc: '定時空投奈米補血球；施放 #2 或大絕招觸發 4 秒【持續回血光環】超載，每秒持續治療！',
    overloadDesc: '4 秒展開翠綠奈米光環，持續回復獵手生命！'
  },
  {
    id: 'aegis',
    ico: '🛡️',
    name: '電磁護盾無人機',
    col: '#00e5ff',
    unlockCost: 220,
    upgBase: 135,
    maxLv: 5,
    desc: '定時充能電磁護盾抵擋傷害；施放 #2 或大絕招觸發 4 秒【電磁衝擊波】超載，震退並清除周圍敵彈！',
    overloadDesc: '4 秒持續脈衝釋放電磁衝擊波，震退敵彈並擊退近身敵軍！'
  }
];

// Toggleable Inferno Affixes for Campaign & Endless Mode
export const INFERNO_AFFIXES = [
  {
    id: 'doubleHorde',
    ico: '👹',
    name: '雙倍怪潮',
    tag: '魂幣 +60%',
    coinBonus: 0.60,
    desc: '怪潮密度翻倍且刷新加速，魂幣掉落與通關獎金 +60%！'
  },
  {
    id: 'turbo',
    ico: '⚡',
    name: '全場極速 +30%',
    tag: '魂幣 +35%',
    coinBonus: 0.35,
    desc: '全場敵我移速與敵方彈速全面 +30%，極限高速交火，魂幣 +35%！'
  },
  {
    id: 'glassCannon',
    ico: '💀',
    name: '玻璃大砲',
    tag: '魂幣 +50%',
    coinBonus: 0.50,
    desc: '玩家造成傷害 2.0x，承受傷害亦為 2.0x，高風險極致秒殺，魂幣 +50%！'
  },
  {
    id: 'ironBoss',
    ico: '🛡️',
    name: '鐵壁霸體',
    tag: '魂幣 +40%',
    coinBonus: 0.40,
    desc: '敵人生命 +45%、魔王護盾 +50%，硬核攻堅挑戰，魂幣 +40%！'
  }
];

// 12 Trackable Inferno Bounty Achievements (v5.6)
// Each unlocked bounty grants a permanent title + permanent all-stat micro-bonus
export const BOUNTY_BONUS_PER_UNLOCK = {
  dmg: 0.02,   // +2% all damage per achievement
  hp: 2,       // +2 max HP per achievement
  spd: 0.01,   // +1% move speed per achievement
  crit: 0.01   // +1% crit chance per achievement
};

export const BOUNTY_ACHIEVEMENTS = [
  { id: 'firstBlood',     ico: '🩸', name: '煉獄初陣',     title: '煉獄新兵',   target: 100,  unit: '擊殺', desc: '累計擊殺 100 隻煉獄魔物。' },
  { id: 'slayer1000',     ico: '💀', name: '千人斬獵手',   title: '屠魔先鋒',   target: 1000, unit: '擊殺', desc: '累計擊殺 1,000 隻煉獄魔物。' },
  { id: 'sssStyle',       ico: '🔥', name: '華麗極致',     title: '嗜血舞者',   target: 1,    unit: '次',   desc: '在實戰中將風格評級推升至 SSS。' },
  { id: 'droneOverload',  ico: '🤖', name: '機甲共振',     title: '戰術指揮官', target: 10,   unit: '次',   desc: '以 #2 副武或大絕招觸發戰術無人機超載 10 次。' },
  { id: 'elemMaster',     ico: '⚡', name: '元素煉金師',   title: '元素主宰',   target: 25,   unit: '次',   desc: '在實戰中觸發 25 次元素連攜反應。' },
  { id: 'bossHunter',     ico: '👑', name: '魔王終結者',   title: '弒神獵人',   target: 5,    unit: '隻',   desc: '累計討伐 5 隻專屬魔王。' },
  { id: 'affixBoss',      ico: '😈', name: '煉獄試煉者',   title: '煉獄征服者', target: 1,    unit: '次',   desc: '開啟至少 2 項煉獄詞綴並擊敗魔王。' },
  { id: 'affixAllBoss',   ico: '🌋', name: '全詞綴修羅',   title: '修羅降世',   target: 1,    unit: '次',   desc: '同時開啟全部 4 項煉獄詞綴並擊敗魔王。' },
  { id: 'endlessSurvive', ico: '⏳', name: '無盡生還者',   title: '永夜行者',   target: 180,  unit: '秒',   desc: '在無盡煉獄模式單局存活達 180 秒。' },
  { id: 'endlessBoss3',   ico: '⚔️', name: '競技場霸主',   title: '競技場霸主', target: 3,    unit: '隻',   desc: '在無盡煉獄模式單局討伐 3 隻魔王。' },
  { id: 'allAwaken',      ico: '✨', name: '軍武覺醒大師', title: '傳奇軍械師', target: 8,    unit: '把',   desc: '將全部 8 把主武器強化至滿級並解鎖 A/B 覺醒分支。' },
  { id: 'campaignClear',  ico: '🏆', name: '終焉制霸',     title: '煉獄大君',   target: 12,   unit: '關',   desc: '通關全部 12 大煉獄戰役關卡。' }
];

// 3 Playable Mech Classes (v6.0)
export const DEFAULT_CLASS_ID = 'sniper';

export const MASTERY_DMG_BONUS = 0.25;

export const PLAYER_CLASSES = [
  {
    id: 'sniper',
    ico: '🎯',
    name: '幽靈狙擊者',
    role: '遠程型',
    col: '#00e5ff',
    dmgMult: 1.15,
    hpMult: 0.80,
    spdMult: 1.12,
    critBonus: 0.18,
    rangeMult: 1.00,
    projSpdMult: 1.00,
    longRangeMaxBonus: 0,
    shredMult: 1.00,
    dmgTakenMult: 1.00,
    cdrMult: 1.00,
    quickDrawExtra: 0,
    elemComboMult: 1.00,
    droneOverloadMult: 1.00,
    shieldRatio: 0,
    dashSpdMult: 1.30,
    dashDur: 0.20,
    decoyLife: 3.0,
    huntMarkInterval: 4.0,
    // 本命武器專精：磁軌貫穿砲(4)、末日奇點砲(7，光束步槍)、脈衝突擊槍(1，重型突擊步槍)、次元重力砲(11)
    masteryWeapons: [4, 7, 1, 11],
    masteryProjBonus: 0.20,
    masteryDesc: '額外彈速與射程 +20%',
    tags: ['傷害 1.15x', '血量 0.80x', '移速 1.12x', '暴擊 +18%', '獵殺標記'],
    desc: '每 4 秒鎖定血量最高目標施加「獵殺標記」（命中必暴擊並穿刺）；衝刺距離 +30%，原地留下 3 秒高仇恨全像誘餌，結束時自爆致盲敵人。'
  },
  {
    id: 'berserker',
    ico: '⚔️',
    name: '煉獄狂戰士',
    role: '近戰型',
    col: '#ff3b30',
    dmgMult: 1.20,
    hpMult: 1.05,
    spdMult: 1.15,
    critBonus: 0,
    rangeMult: 1.00,
    projSpdMult: 1.00,
    longRangeMaxBonus: 0,
    shredMult: 1.35,
    dmgTakenMult: 1.00,
    cdrMult: 1.00,
    quickDrawExtra: 0,
    elemComboMult: 1.00,
    droneOverloadMult: 1.00,
    shieldRatio: 0,
    dashSpdMult: 1.12,
    dashDur: 0.18,
    // 本命武器專精：雙管散彈槍(0)、腐蝕酸液砲(3，火焰噴射器)、爆裂火箭筒(5)、幽能斬艦刀(9)
    masteryWeapons: [0, 3, 5, 9],
    masteryLifesteal: 0.03,
    masteryDesc: '額外近距吸血 +3%',
    tags: ['傷害 1.20x', '血量 1.05x', '移速 1.15x', '破盾 1.35x', '160° 劈彈'],
    desc: '開火同步揮出 160° 猩紅電漿刃波（劈碎敵彈並轉化為護盾）；近距擊殺疊加最高 +40% 攻速移速；衝刺化為烈焰隕石撞擊。'
  },
  {
    id: 'vanguard',
    ico: '🛡️',
    name: '聖盾戰術官',
    role: '混合型',
    col: '#10b981',
    dmgMult: 1.05,
    hpMult: 1.25,
    spdMult: 1.00,
    critBonus: 0,
    rangeMult: 1.00,
    projSpdMult: 1.00,
    longRangeMaxBonus: 0,
    shredMult: 1.00,
    dmgTakenMult: 0.80,
    cdrMult: 0.75,
    quickDrawExtra: 0,
    elemComboMult: 1.00,
    droneOverloadMult: 1.50,
    shieldRatio: 0.35,
    dashSpdMult: 1.00,
    dashDur: 0.16,
    // 本命武器專精：重型電漿加農(6，電漿步槍)、絕對零度光束(2，急凍冰霜槍)、轉輪加特林(8)、天網蜂群飛彈(10)
    masteryWeapons: [6, 2, 8, 10],
    masteryElemBonus: 0.40,
    masteryDesc: '額外元素連攜傷害 +40%',
    tags: ['傷害 1.05x', '血量 1.25x', '減傷 20%', '冷卻 -25%', '雙無人機'],
    desc: '出戰同時召喚 2 架無人機（主選機＋戰術光稜子機），超載時間 +50%；元素連攜或切槍時召喚軌道雷射轟炸；自動再生六角反射護盾。'
  }
];

export const isMasteryWeapon = (cls, wId) => Boolean(cls && cls.masteryWeapons && cls.masteryWeapons.includes(wId));

export const DEFAULT_SETTINGS = {
  joySensitivity: 1.0,
  dynamicLighting: true
};

export const createDefaultSave = () => {
  const weaponUpg = {};
  const weaponBranch = {};
  for (const w of WEAPONS) {
    weaponUpg[w.id] = 0;
    weaponBranch[w.id] = 'A';
  }
  const bountyProgress = {};
  for (const b of BOUNTY_ACHIEVEMENTS) {
    bountyProgress[b.id] = 0;
  }
  return {
    coins: 200,
    playerClass: DEFAULT_CLASS_ID,
    cleared: {},
    unlocked: [0],
    upg: { tier: 0, dmg: 0, spd: 0, cdr: 0, crit: 0 },
    allUnlock: false,
    endlessBestTime: 0,
    endlessBestKills: 0,
    drones: {
      equipped: null,
      levels: { vulcan: 0, medic: 0, aegis: 0 }
    },
    subWeapons: {
      sub1: DEFAULT_SUB1_ID,
      sub2: DEFAULT_SUB2_ID
    },
    weaponUpg,
    weaponBranch,
    affixes: [],
    bounties: {
      progress: bountyProgress,
      unlocked: [],
      activeTitle: null
    },
    settings: { ...DEFAULT_SETTINGS }
  };
};
