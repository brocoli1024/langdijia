# 領養與生活配對驗證

## 已驗證

- 18 個 Vitest 案例通過。七項評分維度、所有硬性與柔性提醒、規則權限及狀態轉換均有斷言。其他收容所人員無法讀取私人附件或變更申請，遭拒的狀態變更會記入稽核紀錄。
- 獨立 SQLite 測試確認，申請人匯出時可讀取自己的電話與志工意願。審核內部備註不包含在匯出檔。婉拒或撤回達 180 天後，批次工作會移除附件實體檔並清除申請身分、答案及評分。重複執行不影響其他申請。
- 圖片測試涵蓋大小限制、錯誤 MIME、副檔名與無效內容。有效圖片會改為隨機檔名、轉成 WebP 並移除 EXIF。AES-GCM 測試涵蓋隨機 nonce 與竄改偵測。
- 配對測試涵蓋時間少、空間小、重度過敏、出現未知寵物 ID、模型回覆無效、識別資訊過濾、分數調整上限，以及外型偏好最多加三分。Playwright 已驗證以示範帳號登入、略過部分問卷並取得五張配對卡。

## 重跑

兩個 Playwright 案例在新建立的 SQLite 資料庫與 Chromium 上通過，共 1.2 分鐘。領養案例實際操作儲存草稿、重新整理後續填、簽名送件、收容所要求補件、申請人回覆、安排家訪和核准，並確認收容所可執行交接。另一個案例驗證問卷與五張配對卡。測試期間開發伺服器曾出現版面程式區塊載入錯誤，Fast Refresh 自動重新載入後完成兩個案例。

```sh
pnpm exec vitest run tests/unit/adoption.test.ts tests/unit/matching.test.ts tests/integration/adoption-access.test.ts tests/integration/adoption-photos.test.ts
pnpm exec playwright test tests/e2e/adoption-match.spec.ts
```

## 執行條件與限制

線上模型採相容聊天完成端點，驗證使用假 provider，未呼叫付費服務。報告說明以填寫當下的語言保存。公開分享圖僅含示範毛孩名稱與分數。正式部署需提供持久的欄位加密金鑰及備份、受限的私有檔案空間、郵件服務與排程工作。預設郵件僅寫入本機 outbox。生活配對以美容照護需求作為掉毛負擔的近似值，收容所仍須確認個別毛孩的狀況。
