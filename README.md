# 浪抵家

台灣寵物領養互動網站。訪客可以滑卡認識貓狗，登入後能依生活習慣配對、申請領養、替毛孩的飯碗累積虛擬點數。首頁與毛孩使用原創插畫。預設所有資料和金流皆為示範。

## 本機啟動

使用 Node.js 24、pnpm 11。在本資料夾執行：

```sh
pnpm install --frozen-lockfile
pnpm db:reset
pnpm dev
```

開啟 http://localhost:3000 。第一次執行 db:reset 會從 .env.example 建立 .env，建立 SQLite 資料庫、插畫、推薦相似度和偏好索引。**db:reset 會清除設定指向的本機示範資料庫**。下次只需執行 pnpm dev。在 Windows 若套件管理器因系統符號連結權限受阻，可使用 npm ci --legacy-peer-deps、npm run db:reset、npm run dev。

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

瀏覽器測試預設使用 3107 埠和獨立臨時資料庫。以 E2E_PORT 指定其他埠。整合測試使用獨立 SQLite。以 NODE_ENV=production 啟動時會禁止示範重設與植入。正式建置完成後執行 pnpm start。容器版可用 docker compose up --build 在本機啟動。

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
| KIBBLE_POINTS_PER_MEAL / DAILY_POINT_CAP | 每餐點數與每日貢獻上限，預設 100 / 200 |
| SPONSOR_REDEMPTION_ENABLED | 預設 false；管理員在資料庫儲存的設定優先 |
| NEXT_PUBLIC_SITE_URL | 分享頁與影片的正式網址 |
| APPLICATION_RETENTION_DAYS | 婉拒／撤回後的資料保留天數，預設 180 |

## 更換示範服務

- **影片**：使用 [短片製作包](docs/promo/production-checklist.md)，將成品、字幕與封面放入 public/videos，更新 manifest.json，頁面會自動切換。
- **LLM**：設定上表四個 AI 變數。規則引擎先選出實際存在的候選動物，驗證模型回傳後才展示。
- **金流**：依正式服務的官方文件實作建立付款、驗簽、金額與訂單核對、退款及測試環境核帳。合作收容所確認收款責任後才啟用。預設程式只接受模擬付款。
- **資料**：取得收容所授權後，另外建立匯入與同步作業，驗證來源識別碼、送養狀態、影像授權與撤下流程。300 個合成帳號與 20,000 筆滑卡事件適用於離線示範。
- **PostgreSQL**：在新分支切換 Prisma datasource provider 和連線字串，用空白 PostgreSQL 產生專屬 migration，匯入經核對的資料，再跑相同授權、金流及帳本測試。SQLite 的 migration SQL 不能直接套用。

[進度與驗收](docs/PROGRESS.md) · [假設與限制](docs/ASSUMPTIONS.md) · [資料與隱私](docs/PRIVACY.md) · [API](docs/API.md) · [推薦評估](docs/eval-report.md)

私有附件可切換為 S3 相容儲存，參見 [設定與驗證範圍](docs/STORAGE.md)。PostgreSQL 服務啟動範例位於 docker-compose.postgres.example.yml。

## 領養後近況追蹤
飼主可從「我的 → 領養後近況」進入 /me/followups；收容所可從工作台進入 /shelter/followups。示範領養帳號內有一筆已到期的回報，可用來體驗「需要協助」與收容所確認已閱。

收容所確認交接後，第一次回報在交接後第 7 天，第二次為交接後第 30 天。從第三次起，每次回報後再隔 90 天。同一件領養同時最多一份待填回報。系統會保留過期未填的回報，並在完成後繼續追蹤。

長時間運行的 Next.js 伺服器啟動時會掃描到期回報，之後每小時再掃描一次，每期只建立一次站內提醒。「我的」顯示近期通知。預設信件寫入本機模擬信箱。若部署在無常駐程序的環境，請設定 FOLLOWUP_SCHEDULER_ENABLED=false，使用主機排程定期執行 pnpm job:followup-reminders。

### 從先前版本升級
在原資料庫和 .local 金鑰仍可用的專案內執行 pnpm install --frozen-lockfile 與 pnpm exec prisma migrate deploy，接著重建並重啟。此 migration 保留舊資料，從已記錄的成功交接補建追蹤。DB 檔名、Cookie 與儲存位置沿用舊設定。db:reset 僅供重建示範環境時使用。
