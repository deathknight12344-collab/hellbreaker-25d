# HELLBREAKER 2.5D（v4.7）開發鐵律（GAME_RULES）

本文件定義 **HELLBREAKER 2.5D：煉獄獵殺** 的不可破壞核心規範。所有後續功能擴充、重構、修復與 PR 審核皆必須嚴格遵守以下五條鐵律。

---

## 鐵律 1：純靜態架構與相對路徑載入（GitHub Pages 子路徑相容）

- **禁止引入任何需編譯或打包的建置步驟**（不得依賴 Webpack、Vite、Rollup、Babel、TypeScript 編譯等），專案必須保持純靜態 HTML / CSS / 原生 ES Modules（`<script type="module">`），讓瀏覽器可直接執行。
- **所有靜態資源載入必須使用相對路徑**（例如 `./css/style.css`、`./js/game.js`、模組內部使用 `./config.js`、`./audio.js`、`./vfx.js`、`./bosses.js`）。
- **嚴禁使用 `/` 開頭的絕對路徑**（如 `/css/style.css`、`/js/game.js`），確保部署至 GitHub Pages 子目錄（例如 `https://<user>.github.io/hellbreaker-25d/`）時所有資源皆可正確載入。

---

## 鐵律 2：手機雙手獨立觸控與絲滑手感不可破壞

- **左半屏獨立虛擬搖桿（`#joyZone`）**：
  - 嚴格隔離於左半側觸控區，與右側按鈕完全互不干擾。
  - 必須嚴格綁定並追蹤 `touch.identifier`（`joy.id`），防止多點觸控放開他指時誤斷移動。
  - 移動速度平滑採幀率無關指數插值（`1 - Math.exp(-18 * rawDt)`），並具備死區平滑縮放。
- **X/Y 分軸滑牆碰撞（`moveWithWallSlide`）**：
  - 必須維持 X 軸與 Y 軸分開推進與圓形對 AABB 柱體的分離解析，嚴禁改回單步合併碰撞造成卡牆黏滯感。
- **右手扇形技能鍵（`#ctrlRight`）**：
  - 保留人體工學扇形配置（`#btnFire` 主射擊、`#btnDash` 衝刺、`#btnSwap` 切槍、`#btnSub1` #1微飛彈、`#btnSub2` #2電漿砲、`#btnUlt` 大絕招），按鈕事件必須 `preventDefault()` 與 `stopPropagation()` 且具備 `touch-action: none`。

---

## 鐵律 3：`rawDt` 與 `simDt` 分離機制（零卡死保證）

- 主迴圈必須嚴格限制單幀時間步長：`rawDt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000))`，並區分 `rawDt`（真實時間）與 `simDt`（模擬時間）。
- **任何頓幀與倒數皆不可導致遊戲永久卡死**：
  - 微頓幀 `hitStop` 嚴格使用 `rawDt` 遞減（上限極短，如破盾 / 轉階段僅 `0.035s`）。
  - 魔王破盾暈眩倒數（`stunTimer`）、魔王轉階段霸體無敵倒數（`phaseInvulnTimer`）、魔王降臨預警倒數（`bossWarnTimer`）、螢幕震動衰減（`shake`）與提示條倒數皆必須以 `rawDt` 推進，確保任何狀態轉換必定準時恢復。
- `update(rawDt)` 與 `render()` 必須保有異常防護（`try / catch`），確保主迴圈永不因單幀異常而中斷。

---

## 鐵律 4：手機瀏覽器 60 FPS 效能上限與資源控管

- 畫面縮放倍率（DPR）上限鎖定為 `1.5`（`Math.min(window.devicePixelRatio || 1, 1.5)`），兼顧清晰度與手機 GPU 填充率。
- 關卡地板必須使用離屏 Canvas 快取（`floorCache` + `createPattern`），禁止每幀重畫地板格線與裝飾。
- 嚴格維持物件池／數量上限以維持穩定 60 FPS：
  - 玩家子彈 `bullets` 上限：`150`
  - 特效粒子 `particles` 上限：`120`
  - 浮動傷害文字 `texts` 上限：`24`
  - 地面血跡與焦痕 `decals` 上限：`36`
  - 螢幕震動僅作用於渲染平移（`shakeX` / `shakeY`），嚴禁污染相機或角色世界座標。

---

## 鐵律 5：改動後必跑本機實測與零 Console 報錯門檻

- **每次改動後，必須啟動本機靜態伺服器**（同時驗證根路徑與模擬 GitHub Pages 子路徑）並透過瀏覽器實測以下完整流程：
  1. 開啟遊戲大廳，確認零資源 404 與零 Console 錯誤。
  2. 測試基本介面互動（切換難度、開啟軍械庫、選擇關卡）。
  3. 進入一般戰役關卡，確認畫面渲染、HUD 更新與操作（移動、射擊、衝刺、技能）正常。
  4. 返回並開啟「**魔王直通試玩（Boss Rush）**」，點進關卡等待預警結束確認專屬魔王成功降臨、血條與護盾條正確顯示、戰鬥推進零報錯。
  5. 確認瀏覽器 Console **零紅字錯誤**（`console.error` 數量為 `0`、`pageerror` 數量為 `0`、靜態資源請求全部 HTTP 200）才可回報完成。

---

## 模組化檔案架構

```text
.
├── index.html          # 頁面結構、HUD 與相對路徑引用
├── css/
│   └── style.css       # 版面、覆蓋層、HUD 與手機雙手觸控樣式
├── js/
│   ├── config.js       # 武器、8 大關卡/魔王設定、符文、軍械庫與風格評級數值表
│   ├── audio.js        # Web Audio 重金屬動態配樂與戰鬥音效合成器
│   ├── vfx.js          # 特效粒子、浮動文字、地面焦痕、雷射光束、螢幕震動與地板貼圖快取
│   ├── bosses.js       # 八大專屬魔王 2.5D 外觀繪製與 AI 招式／轉階段／預警渲染
│   └── game.js         # 主迴圈、存檔、輸入控制、分軸滑牆碰撞、物理與狀態機
├── tests/
│   └── verify.py       # 自動化驗證腳本（靜態檢查 + 本機子路徑伺服器 + 實機瀏覽器測試）
└── GAME_RULES.md       # 本開發鐵律文件
```

## 執行自動化測試

```bash
python3 tests/verify.py
```
