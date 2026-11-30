# 交付與替換

- [ ] 審查角色一致性、圓頭道具與安全動作，確認所有素材為原創或已授權。
- [ ] 匯出直式 1080 × 1920 與橫式 1920 × 1080，24–30 fps。片內保留「AI 生成」、核對過的網址與三秒片尾。
- [ ] 製作封面與 UTF-8 WebVTT 字幕。對照成片重校範例字幕的入點、出點與文字。
- [ ] 將 MP4 放到 `public/videos/pawmatch.mp4`；可選 WebM 放到 `public/videos/pawmatch.webm`。若用不同檔名，更新同目錄 `manifest.json` 的 `src`、`webm`、`poster`、`captions` 與 `aiGenerated`。
- [ ] 設定 `NEXT_PUBLIC_SITE_URL` 為正式網站來源網址，重新佈署資產，在首頁及 `/promo` 驗證靜音、循環、字幕、分享與預覽圖。
- [ ] 移除影片再驗證備援動畫，開啟減少動態效果時檢查三張靜態分鏡。
