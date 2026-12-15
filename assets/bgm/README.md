# Optional External BGM (`assets/bgm/`)

`js/audio.js` 內建純 Web Audio API 重金屬合成器，無需任何外部音檔即可播放 4 首戰場重金屬 BGM 與 1 首魔王戰狂暴 BGM。

若要使用自訂外部音檔（無縫循環並保留 Style Rank S/SSS 動態加速）：

1. 將 `stage.mp3`（一般／無盡戰場 BGM）或 `boss.mp3`（魔王戰 BGM）放入本目錄 `assets/bgm/`。
2. 編輯同目錄下的 `manifest.json`，填入對應檔名（僅使用相對檔名，禁止 `/` 開頭絕對路徑）：

```json
{
  "stage": "stage.mp3",
  "boss": "boss.mp3"
}
```

3. 留空 `""` 或檔案載入失敗時，系統將自動無縫回退至內建重金屬合成器，且不會產生任何 HTTP 404 或 Console 錯誤。
