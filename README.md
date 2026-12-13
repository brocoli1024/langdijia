# 浪抵家（LangDiJia）

台灣寵物領養互動網站。訪客可以滑卡認識貓狗，登入後能依生活習慣配對、申請領養、累積虛擬應援積分（不兌換食物）。首頁與領養入口採用[情境攝影](docs/PHOTO-CREDITS.md)，220 隻示範毛孩採用實拍示意照，逐張署名及授權見 /photo-credits。預設所有資料和金流皆為示範。

## 日常啟動

完成首次設定後，在專案根目錄執行 `npm start`。每次都會先建置本機已儲存的程式碼，成功後啟動 http://localhost:3000 。若已在執行，先按 Ctrl+C 停止再重啟。此指令不會自動同步 GitHub、部署或重設資料庫。開發時需要即時更新可用 `npm run dev`。

## 本機啟動

使用 Node.js 24。第一次啟動請在專案根目錄執行以下指令。

**注意，只有建立示範資料時才需要執行 `db:reset`。若已有資料，請先備份並參考下方升級說明。**

```sh
npm ci --legacy-peer-deps
npm run db:reset
npm run dev
```

開啟 http://localhost:3000 。第一次執行 db:reset 會從 .env.example 建立 .env，建立 SQLite 資料庫、推薦相似度和偏好索引。**db:reset 會清除設定指向的本機示範資料庫**。日後啟動只需執行 `npm run dev`。

若使用 pnpm 11，首次安裝請依序執行 `pnpm install --frozen-lockfile`、`pnpm db:reset`、`pnpm dev`。下方維護指令以 pnpm 為例。

| 角色 | 登入信箱 | 建議體驗 |
|---|---|---|
| 領養人 | adopter@example.com | 生活問卷、申請進度、任務 |
| 收容所人員 | staff@example.com | 審核自家收容所申請、款項登記 |
| 管理員 | admin@example.com | 管理題庫、任務、功能與稽核紀錄 |

三組示範帳號的密碼都是 `Passw0rd!demo`。也可以自行註冊。正式環境應使用獨立資料庫、獨立帳密與祕密金鑰。

## 驗證與維護

```sh
pnpm lint
pnpm typecheck
pnpm test --coverage
pnpm build
pnpm exec playwright install chromium
pnpm e2e
pnpm job:rebuild-profiles
pnpm job:similarity
pnpm eval:recommender
pnpm job:anonymize-applications
```

瀏覽器測試預設使用 3107 埠和獨立臨時資料庫。以 E2E_PORT 指定其他埠。整合測試使用獨立 SQLite。以 NODE_ENV=production 啟動時會禁止示範重設與植入。已有建置結果且不需要重新建置時可執行 `npm run serve`。容器版可用 docker compose up --build 在本機啟動。

## 架構

```mermaid
flowchart LR
 Browser[瀏覽器] --> Next[Next.js App Router]
 Next --> Auth[Auth.js 工作階段與角色]
 Next --> Domain[推薦、配對、審核與積分]
 Domain --> Data[Prisma / SQLite]
 Next --> Adapters[金流、模型、檔案、通知]
 Jobs[批次與離線評估] --> Data
```

| 環境變數 | 用途 |
|---|---|
| DATABASE_URL | 預設 file:./pawmatch.db，相對於 prisma/schema.prisma |
| AUTH_SECRET / FIELD_ENCRYPTION_KEY / MOCK_PAYMENT_KEY | 登入、AES-GCM 欄位加密與模擬金流簽章；開發環境自動產生在 .local |
| AI_PROVIDER / AI_ENDPOINT / AI_API_KEY / AI_MODEL | 預設 rules；選 llm 並提供相容端點時才發出請求 |
| NEXT_PUBLIC_DEMO_MODE / PAYMENT_PROVIDER | 示範模式與 mock 金流 |
| DAILY_POINT_CAP | 每日應援積分上限，預設 200。只計虛擬互動，不兌換實物。 |
| NEXT_PUBLIC_SITE_URL | 分享頁與影片的正式網址 |
| APPLICATION_RETENTION_DAYS | 婉拒／撤回後的資料保留天數，預設 180 |

## 更換示範服務

- **影片**：使用 [短片製作包](docs/promo/production-checklist.md)，將成品、字幕與封面放入 public/videos，更新 manifest.json，頁面會自動切換。
- **LLM**：設定上表四個 AI 變數。規則引擎先選出實際存在的候選動物，驗證模型回傳後才展示。
- **金流**：依正式服務的官方文件實作建立付款、驗簽、金額與訂單核對、退款及測試環境核帳。合作收容所確認收款責任後才啟用。目前已停用模擬付款。
- **資料**：取得收容所授權後，另外建立匯入與同步作業，驗證來源識別碼、送養狀態、影像授權與撤下流程。300 個合成帳號與 20,000 筆滑卡事件適用於離線示範。
- **PostgreSQL**：在新分支切換 Prisma datasource provider 和連線字串，用空白 PostgreSQL 產生專屬 migration，匯入經核對的資料，再跑相同授權、金流及帳本測試。SQLite 的 migration SQL 不能直接套用。

[進度與驗收](docs/PROGRESS.md) · [假設與限制](docs/ASSUMPTIONS.md) · [資料與隱私](docs/PRIVACY.md) · [API](docs/API.md) · [推薦評估](docs/eval-report.md)

私有附件可切換為 S3 相容儲存，參見 [設定與驗證範圍](docs/STORAGE.md)。PostgreSQL 服務啟動範例位於 docker-compose.postgres.example.yml。

## 領養後近況追蹤
飼主可從「我的 → 領養後近況」進入 /me/followups；收容所可從工作台進入 /shelter/followups。示範領養帳號內有一筆已到期的回報，可用來體驗「需要協助」與收容所確認已閱。

交接後一次建立第 1 週、第 1 個月與第 3 個月三份回報。飼主可分別填寫適應、飲食與健康狀況。勾選「需要收容所協助」會建立求助單，收容所可回覆、結案，飼主在旅程頁查看回覆。

旅程頁依交接當天的物種、年齡及健康紀錄產生七階段待辦。領養指南連到 `/aftercare` 和 `/aftercare/ask`，照護內容為尚未經獸醫審閱的示範資料。預設 FAQ 可離線檢索。啟用 `AFTERCARE_AI=true` 並設定既有 AI adapter 後，可對檢索結果排序。未通過來源核對時回傳原 FAQ。

相簿在滿 1、2、3、6、9、12 個月時提醒，每期最多兩次。每次可上傳 5 張，每張最多 8 MB，每月上限 20 張。伺服器移除 EXIF 並產生縮圖。預設與原收容所分享，公開前須由飼主提出申請並完成人工審核。宣傳適用標記仍需搭配另行取得的飼主授權。

長時間運行的 Next.js 伺服器啟動時會掃描到期回報，之後每小時再掃描一次，排程只送出每期首次站內提醒。原收容所職員可在統計表提醒已到期、尚未回報且已連結帳號的領養人。每期距離上次提醒須滿 24 小時。領養人可從「我的」近期通知開啟該期回報。服務休眠期間可能延遲提醒。預設信件僅寫入本機模擬信箱，寄送失敗仍保留站內通知。若部署在無常駐程序的環境，請設定 FOLLOWUP_SCHEDULER_ENABLED=false，使用主機排程定期執行 pnpm job:followup-reminders。

### 從先前版本升級
在原資料庫和 .local 金鑰仍可用的專案內執行 pnpm ci --legacy-peer-deps 與 pnpm exec prisma migrate deploy，再執行 pnpm job:aftercare-bootstrap 以載入 FAQ 並補建照護待辦，接著重建並重啟。此 migration 保留舊資料，從已記錄的成功交接補建追蹤。DB 檔名、Cookie 與儲存位置沿用舊設定。db:reset 僅供重建示範環境時使用。

### 會員送養
會員在 /rehome 提交申請，管理員在 /admin/rehoming 人工審核。只有核准才建立公開毛孩。共用示範會員不得在 Render 提交送養。既有 Render 服務需另設 DEMO_ADMIN_PASSWORD（獨立隨機密碼，至少 24 字元）才可用 admin@example.com 審核。未設定時禁止示範管理員登入。請勿使用真實個資。現有 Docker 示範部署重建時會重置 SQLite，正式保存案件前須改用持久化資料庫及固定加密金鑰。

### 領養月報與企業認購

收容所登入後到 /shelter/followups，依台北時間的應回報月份篩選，預設當月，也可查看全部。Excel 依同一篩選條件匯出統計與明細。手機可左右滑動表格，在符合條件的案件旁發送提醒。

企業在 /sponsorship 選擇物資需求並登記數量，到 /me/sponsorships 追蹤及更新寄送狀態。收容所在 /shelter/supplies 管理需求與確認收件。平台不代收款或配送。舊版 /donate 與模擬收據仍保留。

升級前先備份資料庫、金鑰和上傳檔案。停止舊服務，依序執行 npm ci --legacy-peer-deps、npx prisma migrate deploy、npm start。只有示範環境需要範例時才執行 npx tsx prisma/seed-supplies.ts。保留資料時切勿執行 db:reset。回復舊版時應一併還原相符的備份和程式版本。

## 領養與應援更新

舊模擬捐款只保留歷史紀錄、收據及統計。付款頁導向企業認購，舊 webhook 回傳 410。實際物資需求與遊戲積分分開計算。智慧配對可逐次忽略已存篩選與滑卡偏好。婉拒或撤回後，毛孩仍開放領養時可建立獨立新申請。

公開儲存庫的 reminders.yml 每小時第 17 分嘗試喚醒網站並掃描到期提醒，也可手動執行。GitHub Actions 使用短效 OIDC 身分，站端核對簽章、有效期、受眾、專案、分支、工作流程及事件。保留站內每小時掃描作為備援。可在 Actions 查看執行紀錄。排程可能延遲，公開專案長期無活動時須檢查是否停用。提醒依賴資料仍存在，免費主機重啟可能重置資料，見 docs/HOSTING.md。提醒仍為站內通知，未啟用正式寄信。

貓咪小劇場收錄 30 支原創示範動畫，附中英文字幕。台灣時間每日及每週一午夜輪替，完整片庫位於 /promo。會員匯出保留 basic 原值，basicDetails 提供中英文欄名及選項。
