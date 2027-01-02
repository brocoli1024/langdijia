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
| IAI_API_KEY | 開發環境（NODE_ENV=development）或正式環境（NODE_ENV=production）有非空 IAI_API_KEY 時優先使用校內 Furen-omni；正式環境對所有有效登入會員（user.id 非空、無前後空白、不含萬用符號）啟用並限每人每分鐘 6 次。舊環境變數 IAI_MATCH_USER_IDS 已不再影響啟用 |
| NEXT_PUBLIC_DEMO_MODE / PAYMENT_PROVIDER | 示範模式與 mock 金流 |
| DAILY_POINT_CAP | 每日應援積分上限，預設 200。只計虛擬互動，不兌換實物。 |
| NEXT_PUBLIC_SITE_URL | 分享頁、影片與回報提醒信的可信 HTTPS 網站網址（origin，不可含帳密、路徑、query 或 hash） |
| RENDER_EXTERNAL_URL | Render 自動提供的 HTTPS 網址；未設定 NEXT_PUBLIC_SITE_URL 時作為回報提醒信連結來源 |
| GAS_WEB_APP_URL / GAS_SHARED_SECRET | 同時設定 Google Apps Script 網頁應用程式網址（`https://script.google.com/macros/s/<部署ID>/exec`）與 64 位十六進位共享密鑰時，啟用第 1–3 期領養後近況回報提醒、五項領養審核狀態通知與 Email 通知設定一次性驗證碼經 Gmail 寄信；未同時設定時維持本機模擬 outbox |
| APPLICATION_EMAIL_FORMAT | 五項領養進度 Email 格式：預設 `text`（真純文字，不送 `html` / `htmlBody`）；設為 `multipart` 可切回原本純文字加最小 HTML 雙格式。**啟用 `text` 前請先更新並重新部署新版 `scripts/google-apps-script/Code.gs`**。領養後近況回報信維持原 HTML 雙格式不變。 |
| APPLICATION_RETENTION_DAYS | 婉拒／撤回後的資料保留天數，預設 180 |

## 更換示範服務

- **影片**：使用 [短片製作包](docs/promo/production-checklist.md)，將成品、字幕與封面放入 public/videos，更新 manifest.json，頁面會自動切換。
- **LLM**：設定上表四個 AI 變數。規則引擎先選出實際存在的候選動物，驗證模型回傳後才展示。
- **金流**：依正式服務的官方文件實作建立付款、驗簽、金額與訂單核對、退款及測試環境核帳。合作收容所確認收款責任後才啟用。目前已停用模擬付款。
- **資料**：取得收容所授權後，另外建立匯入與同步作業，驗證來源識別碼、送養狀態、影像授權與撤下流程。300 個合成帳號與 20,000 筆滑卡事件適用於離線示範。
- **PostgreSQL**：Render 使用外部 PostgreSQL，設定請見 [部署說明](docs/HOSTING.md)。本機與 Docker Compose 仍使用 SQLite。

### 校內 AI Hub（Furen-omni）開發測試與正式站啟用

僅限獲授權用途（如校內專題開發與已授權部署）使用，禁止輸入真實個資，亦不可在程式碼、文件、日誌或版本控制中放置 API 金鑰。

1. **本機開發**：在專案根目錄 `.env.local` 設定 `IAI_API_KEY=<你的金鑰>`（不要加入版本控制）。`NODE_ENV=development` 且 `IAI_API_KEY` 非空時優先啟用 `Furen-omni`（不限流）；`test` 環境一律不啟用。
2. **正式站（Render）啟用**：只需設定 `IAI_API_KEY`（非空）。`NODE_ENV=production`、`IAI_API_KEY` 非空，且伺服器已驗證的登入會員 `user.id` 有效（非空、無前後空白、不含 `*`／`?` 等萬用符號）時，所有有效登入會員的智慧配對與重新配對皆優先啟用 `Furen-omni` 評分及分析（固定端點、不跟隨 redirect、60 秒逾時、`temperature: 0`、`max_tokens: 2400`、`chat_template_kwargs: { enable_thinking: false }`、`response_format: { type: "json_object" }`）。舊環境變數 `IAI_MATCH_USER_IDS` 已移除解析與依賴，不再影響啟用。`user.id` 絕不送往模型或寫入日誌。
   - **限流與備援**：正式站每人每分鐘最多 6 次配對使用 `Furen-omni`，各會員限流彼此獨立，超量改用規則備援；缺金鑰、無效 `user.id` 或非 `production`／`development` 環境維持原本的 generic `rules`／`llm` adapter，呼叫失敗則回退規則結果；領養後 FAQ（aftercare）行為不變。
   - **確認與停用**：配對結果記錄模型欄位（成功呼叫時為 `Furen-omni`；備援或未啟用則非該模型）。要停用時，請在 Render 清除 `IAI_API_KEY`。
3. 精簡協議（omni adapter）：僅傳送精簡匿名問卷（`answers` 與 `answerSummary` 皆排除 `exercise`、`trips`、`shed`、`allergy`、`noise`、`quiet` 等；`answerSummary` 的 `hours`／`play`／`area` 轉為中英定性描述，不傳精確範圍）與前 5 名候選（不足則全部）的代號（`P1`–`P5`）、客觀 `facts`（排除 `noise`）、引擎分數、`hard` 標記與排除過敏／聲量後的必要警示（不傳既有制式理由與第一週建議；聲量、安靜度、過敏與規則評分皆保留於本機）。模型依序輸出相同數量的精簡 JSON（`overallSummary`、`speciesAdvice`、`pets: [{ id, reason, tip }]`），兩段中文摘要各 70 字內，給具體觀察建議且不得列舉問卷或泛化貓狗。凡 AI 欄位提及過敏、低敏、醫療、聲量／安靜度評分（如 `安靜 1/5`、`聲量數值 1/5`）、數字加小時／分鐘／坪、適合無人陪伴、每週／每日運動或問卷清單皆棄用該欄；被阻擋的摘要改用短觀察建議加`（依問卷整理）`（`allergy === "2"` 維持本機重度過敏前綴，alias 洩漏保留原替換契約）。`reason` 或 `tip` 若部分重複僅保留第一筆（其餘 `reason` 保留原規則理由，其餘 `tip` 改用該隻真實特徵的本機雙語問題且不計入 `keptAiCount`）。全批相同、跨寵物或未知 `P數字` 代號仍拒收，`keptAiCount === 0` 時重試後 fallback 至規則結果。
4. 配對規則引擎採多維加權契合度（總基礎權重 100 分，依實際填答與特徵漸進給分，不依名次、亂數或 ID 製造分差，不推測掉毛或病史；空間契合度 `spaceFit` 在 `sizeDiff = 0` 處連續遞減，空間增加不會扣分）：

| 維度 | 權重 |
|---|---|
| 日常作息與陪伴（在家時數、工作型態、外宿、獨立偏好） | 22 |
| 活動量與陪玩（陪玩時間、運動頻率、戶外偏好） | 20 |
| 居住空間與體型（室內坪數、住宅型態、電梯、陽台/庭院） | 14 |
| 毛髮整理與過敏（梳理頻率、清潔、過敏程度、預算） | 14 |
| 聲量與安靜偏好（噪音容忍度、偏好安靜、睡眠作息） | 12 |
| 新手訓練與特殊照護（經驗、耐心、基礎訓練、給藥與健檢） | 10 |
| 家庭互動與友善度（幼兒、其他動物、照顧膽小動物技能） | 8 |

另可選納入滑卡外型偏好最多 +3 分；重度過敏（`allergy === 2`）一律於每隻候選加上明確警示（勿依梳理需求斷定低敏），其中重度過敏搭高梳理需求（`grooming >= 4`）或極低時間＋小空間搭大型高活動量犬隻觸發硬性限制，分數上限 45 分。

5. 執行一次性合成實測（固定合成問卷與 6 隻虛構候選，不連資料庫）：

```sh
node --env-file=.env.local --import tsx scripts/test-iai-match.ts --live
node --env-file=.env.local --import tsx scripts/test-iai-axis.ts
node --env-file=.env.local --import tsx scripts/test-iai-axis.ts --full
node --env-file=.env.local --import tsx scripts/test-iai-axis.ts --full --typical
node --env-file=.env.local --import tsx scripts/test-iai-axis.ts --full --short
node --env-file=.env.local --import tsx scripts/test-iai-play.ts
node --env-file=.env.local --import tsx scripts/test-iai-ordinal.ts
```

`scripts/test-iai-ordinal.ts` 以 `typical` 短陪玩基準與 216 隻合成候選（僅共用本次執行內未變軸快取以控制外呼並設 `requestCap`）先測 `groom` 每日→隔天→每週，再逐一測試其餘 10 個有序欄位（共 11 欄：`hours`、`trips` 反向、`exercise`、`play`、`area`、`groom`、`patience`、`noise`、`shed`、`money` 僅明確金額且 `"0"` 規劃中視為未知、`allergy` 反向），確保量尺滿足 `max(較嚴) <= min(較寬)` 或等價證據共用同一組快取鍵與判斷（規則備援 `rankPets` 同樣修正 `compFit` 充裕倒扣與 `money=0` 未知處理）；極端複合重度過敏／高需求碰撞時合法採用 `[0]` 單分區間避免 0 分夾限破壞單調，並保留所有過敏／高需求與缺值警示。限制：實際外部模型 `Furen-omni` 實測由驗收階段執行，模型仍僅能在量尺允許選項中選分，`money=0` 等未定／未知欄位不作為金額級距排序。

`scripts/test-iai-axis.ts` 直接以正式分軸評分流程（五面向物理拆分呼叫、每軸依全部實際證據與選項去重並穩定排序分組、每批最多 6 組、並行最多 4、總時限 40 秒、關閉快取、每項量尺至少 2 個不同整數分數，模型直接回傳合法分數 `{"0":20,"1":18}`，不向模型傳遞其他面向、排名或全局硬衝突標記）執行基準及五項單變因對照（在家時間、陪玩 45 分以上→15 分以下含活力 5、聲量耐受、梳理頻率、幼兒相容），檢查焦點目標下降且全部 6 隻非目標面向漂移為 0；`--full`（寬鬆基準）、`--full --typical` 與 `--full --short` 會跑 216 隻合成毛孩並印出總分分布、全 18／全 20 隻數、原始前 5 與推薦前 5 對照（含比較名額數 `diversityComparisonCount`）及 105 秒總時限驗收結果。`scripts/test-iai-play.ts` 會以同一批 216 隻合成候選關閉快取跑寬鬆 `base` 與 `typical` 長／中／短（`play=2/1/0`）四輪，逐 ID 比較每段總分升降、活動反升數（量尺保證 `max(短) <= min(中)` 且 `max(中) <= min(長)`）、其他四項漂移數、全 20 隻數、不同總分數，以及原始前 5 與推薦前 5 五項對照（當 AI 具備五項簽名且有 5 名非硬衝突候選、原前五至少四名同分時，保留原前三與原本不同分項，最多置換 2 個重複席位為原始分數相差 3 分內、不低於安全門檻 70 分、分項與總分不同之合適毛孩比較，並記錄 `rotation.diversityComparisonCount`；舊 `comparisonAdded` 用途不變，結果頁僅確實有比較項時顯示中英說明，完整原始排序可於「所有配對結果」查看）。缺金鑰、回退規則、非法分數、不合理同分、活動反升或方向／隔離不符皆以非 0 退出並印出安全錯誤分類（不印原文）。結果頁隱藏內部代碼，僅於上方說明一次「AI 依各項量尺評分，系統呈現對應理由」，每項精簡標示「給分理由」或「扣分理由」，並保留中英文舊資料相容。

6. 實測輸出僅列出 HTTP 狀態、耗時、`usage` token 數、回應若有提供的 `x-litellm-response-cost` 數值（未提供時不推論點數）以及通過驗證的分析與分數；若發生 fallback 會以非 0 狀態碼退出並顯示安全錯誤分類。實際點數與用量請至校方 AI Hub 後台比對測試前後差額。

[進度與驗收](docs/PROGRESS.md) · [假設與限制](docs/ASSUMPTIONS.md) · [資料與隱私](docs/PRIVACY.md) · [API](docs/API.md) · [推薦評估](docs/eval-report.md)

私有附件可切換為 S3 相容儲存，參見 [設定與驗證範圍](docs/STORAGE.md)。PostgreSQL 服務啟動範例位於 docker-compose.postgres.example.yml。

## 領養後近況追蹤
飼主可從「我的 → 領養後近況」進入 /me/followups；收容所可從工作台進入 /shelter/followups。示範領養帳號內有一筆已到期的回報，可用來體驗「需要協助」與收容所確認已閱。

交接後一次建立第 1 週、第 1 個月與第 3 個月三份回報。飼主可分別填寫適應、飲食與健康狀況。勾選「需要收容所協助」會建立求助單，收容所可回覆、結案，飼主在旅程頁查看回覆。

旅程頁依交接當天的物種、年齡及健康紀錄產生七階段待辦。領養指南連到 `/aftercare` 和 `/aftercare/ask`，照護內容為尚未經獸醫審閱的示範資料。預設 FAQ 可離線檢索。啟用 `AFTERCARE_AI=true` 並設定既有 AI adapter 後，可對檢索結果排序。未通過來源核對時回傳原 FAQ。

相簿在滿 1、2、3、6、9、12 個月時提醒，每期最多兩次。每次可上傳 5 張，每張最多 8 MB，每月上限 20 張。伺服器移除 EXIF 並產生縮圖。預設與原收容所分享，公開前須由飼主提出申請並完成人工審核。宣傳適用標記仍需搭配另行取得的飼主授權。

長時間運行的 Next.js 伺服器啟動時會掃描到期回報，之後每小時再掃描一次，排程只送出每期首次站內提醒。原收容所職員可在統計表提醒已到期、尚未回報且已連結帳號的領養人。每期距離上次提醒須滿 24 小時。領養人可從「我的」近期通知開啟該期回報。服務休眠期間可能延遲提醒。未同時設定 `GAS_WEB_APP_URL` 與 64 位十六進位 `GAS_SHARED_SECRET` 時，信件僅寫入本機模擬信箱（`.data/outbox`）；同時設定且具備合法 HTTPS `NEXT_PUBLIC_SITE_URL` 或 `RENDER_EXTERNAL_URL` 時，第 1–3 期到期／手動提醒與五項領養審核狀態通知（收容所人員或會員送養人操作；僅這五種採無連結精簡格式）改經 Google Apps Script（Gmail）寄出（真實寄送不另留 outbox）。寄送失敗仍保留站內通知。若部署在無常駐程序的環境，請設定 FOLLOWUP_SCHEDULER_ENABLED=false，使用主機排程定期執行 pnpm job:followup-reminders。

### 從先前版本升級
在原資料庫和 .local 金鑰仍可用的專案內執行 pnpm ci --legacy-peer-deps 與 pnpm exec prisma migrate deploy，再執行 pnpm job:aftercare-bootstrap 以載入 FAQ 並補建照護待辦，接著重建並重啟。此 migration 保留舊資料，從已記錄的成功交接補建追蹤。DB 檔名、Cookie 與儲存位置沿用舊設定。db:reset 僅供重建示範環境時使用。

### 會員送養
會員在 /rehome 提交申請，管理員在 /admin/rehoming 人工審核。只有核准才建立公開毛孩。共用示範會員不得在 Render 提交送養。既有 Render 服務需另設 DEMO_ADMIN_PASSWORD（獨立隨機密碼，至少 24 字元）才可用 admin@example.com 審核。未設定時禁止示範管理員登入。請勿使用真實個資。外部 PostgreSQL 可保留會員資料。附件需另行配置持久儲存，並保留原始加密金鑰。

### 領養月報與企業認購

收容所登入後到 /shelter/followups，依台北時間的應回報月份篩選，預設當月，也可查看全部。Excel 依同一篩選條件匯出統計與明細。手機可左右滑動表格，在符合條件的案件旁發送提醒。

企業在 /sponsorship 選擇物資需求並登記數量，到 /me/sponsorships 追蹤及更新寄送狀態。收容所在 /shelter/supplies 管理需求與確認收件。平台不代收款或配送。舊版 /donate 與模擬收據仍保留。

升級前先備份資料庫、金鑰和上傳檔案。停止舊服務，依序執行 npm ci --legacy-peer-deps、npx prisma migrate deploy、npm start。只有示範環境需要範例時才執行 npx tsx prisma/seed-supplies.ts。保留資料時切勿執行 db:reset。回復舊版時應一併還原相符的備份和程式版本。

## 領養與應援更新

舊模擬捐款只保留歷史紀錄、收據及統計。付款頁導向企業認購，舊 webhook 回傳 410。實際物資需求與遊戲積分分開計算。智慧配對可逐次忽略已存篩選與滑卡偏好。婉拒或撤回後，毛孩仍開放領養時可建立獨立新申請。

公開儲存庫的 reminders.yml 每小時第 17 分嘗試喚醒網站並掃描到期提醒，也可手動執行。GitHub Actions 使用短效 OIDC 身分，站端核對簽章、有效期、受眾、專案、分支、工作流程及事件。保留站內每小時掃描作為備援。可在 Actions 查看執行紀錄。排程可能延遲，公開專案長期無活動時須檢查是否停用。提醒依賴資料仍存在，免費主機重啟可能重置資料，見 docs/HOSTING.md。

### 領養提醒與審核進度寄信（Google Apps Script / Gmail / Render）

1. **建立 Apps Script 專案**：前往 [Google Apps Script](https://script.google.com/) 建立新專案，將本專案 `scripts/google-apps-script/Code.gs` 完整貼入 `Code.gs`（使用 V8 執行環境）。
2. **執行 `setup()` 產生密鑰並完成授權**：在編輯器選擇函式 `setup` 並執行一次。首次執行會以兩個 `Utilities.getUuid()`（移除橫線）產生 64 位十六進位密鑰並存入指令碼屬性 `GAS_SHARED_SECRET`（之後重跑不會覆寫、也不會寫入日誌），同時呼叫 `MailApp.getRemainingDailyQuota()` 觸發 Gmail 寄信授權確認。
3. **取得共享密鑰**：前往「專案設定 → 指令碼屬性」，複製 `GAS_SHARED_SECRET` 的值（切勿提交至版本控制或貼到公開處）。
4. **部署網頁應用程式（重要：升級純文字模式前請先更新腳本）**：點選「部署 → 新增部署作業 → 網頁應用程式」：
   - **執行身分**：我（使用授權寄信的 Google 帳號）
   - **誰可以存取**：任何人（免登入，供伺服器呼叫；安全性由 HMAC-SHA256 簽章與時效檢查保護）
   - 複製產生的 `/exec` 網址（格式須為 `https://script.google.com/macros/s/<部署ID>/exec`）。日後修改 `Code.gs` 須透過「管理部署作業」建立新版本才會生效。
   - **升級順序提醒**：`mail-046` 起領養進度信與一次性驗證碼預設改為真純文字（payload 不含 `html`，GAS 不傳 `htmlBody`）。**務必先將新版 `scripts/google-apps-script/Code.gs` 更新至 Apps Script 並建立新部署版本，再部署或啟動伺服器**；舊版腳本會因缺少 `html` 而回傳 `invalid_html`。若需暫時切回舊雙格式，可設定 `APPLICATION_EMAIL_FORMAT=multipart`。
5. **Render 環境設定**：在 Render Environment（秘密變數）設定 `GAS_WEB_APP_URL`（上一步 `/exec` 網址）與 `GAS_SHARED_SECRET`（64 位十六進位密鑰），並確認已有合法 HTTPS origin 的 `NEXT_PUBLIC_SITE_URL` 或 Render 提供的 `RENDER_EXTERNAL_URL`（不可含帳密、路徑、query 或 hash；缺合法網址會跳過寄送並記錄脫敏警告）。
6. **安全測試與限制**：
   - **本機測試**：可透過 `tests/unit/followup-email.test.ts` 與 `tests/unit/gas-bridge.test.ts`（使用 `node:vm` 載入真正的 `Code.gs` 並模擬 Google APIs）驗證簽章、UTF-8 中英文、302 轉址、錯密鑰、過期、重送、額度不足與失敗降級，不連網也不寄出真實信件。
   - **適用範圍**：涵蓋第 1–3 期到期排程／收容所手動提醒，以及領養審核人員／會員送養人執行的五項狀態轉換（`SUBMITTED → IN_REVIEW` 開始審核、`NEED_INFO` 要求補件、`HOME_VISIT` 進入家訪安排、`APPROVED` 核准、`REJECTED` 未通過）。領養審核信件只寄給該筆申請的申請人，不寄給其他待領養人、會員自行補件回 `IN_REVIEW`、撤回或其他舊通知。寄件顯示名稱固定為 `浪抵家｜領養關懷中心`，不影響密碼重設或其他站內通知；未同時配置 `GAS_WEB_APP_URL` 與 `GAS_SHARED_SECRET` 時維持本機模擬 outbox。
   - **收件過濾與內容**：排除示範帳號（`isDemo`）、停權帳號、非法地址及 `example.com`／`example.net`／`example.org`（含子網域）。信件依 `user.locale` 提供中英文主旨與內容，使用短且安全的寵物名（拒絕換行、控制／雙向／格式字元、網址、中英文網域、電話樣式數字串、電子郵件、HTML／腳本與標頭注入字樣，必要時回退為「毛孩」／`the pet`，最多保留 24 個字碼點並保留 HTML escaping）。回報提醒信維持原有雙格式 HTML 模板，含期別、台北應回報日期與單一 `/me/followups#report-<編碼ID>` 連結；站內通知亦維持不變。**五種 `application_status` 領養審核通知**採自然差異化的中英雙語文案、固定且不含毛孩名的主旨（`浪抵家｜...` / `LangDiJia | ...`）、經安全淨化的暱稱或稱呼（無安全值則中性問候），以及申請實際 `submittedAt` 的台灣日期（無日期則中性降級，不編造日期）；預設移除任何連結、按鈕、卡片、樣式、圖片與追蹤，並預設以**真純文字**寄送（GAS 端省略 `htmlBody`；設 `APPLICATION_EMAIL_FORMAT=multipart` 可切回純文字＋最小 HTML 雙格式）。文案皆不含審核備註、拒絕理由、聯絡資料或問卷內容，收尾以自然語句引導至「我的帳戶」→「領養進度」（`My account → Applications`）。
   - **持久化排隊與 10 分鐘節流**：五項進度信透過資料庫持久化隊列（`ApplicationEmailJob`，僅存通知／申請／會員 ID、狀態、優先序與時間戳，**不存信件內容或地址**）處理。同會員非急件（`IN_REVIEW`、`HOME_VISIT`）首次立即寄送，後續與上一封非急件至少間隔 **10 分鐘**（原子更新 `ApplicationEmailPreference.lastNormalEmailAt` 防止並行搶送）；急件（`NEED_INFO`、`APPROVED`、`REJECTED`）優先權較高，立即寄送且不受非急件間隔阻塞。背景排程沿用 `FOLLOWUP_SCHEDULER_ENABLED` 開關，維持每小時掃描回報提醒不變，另加獨立每分鐘清隊列計時器，重啟可續。每次交易外寄信前均重查通知／申請歸屬、現況（狀態已變更或撤回即取消）、資格與偏好，網路呼叫一律在資料庫交易外，不重寄結果不明的信件。
   - **會員通知設定與一次性驗證碼（`/me/notifications`）**：會員可於「我的帳戶 → 領養進度 Email 通知」隨時關閉通知（立即取消所有 `QUEUED` 排隊信，站內通知不變），或透過寄給登入帳號自身信箱的 6 位數一次性驗證碼驗證／重新啟用（不可指定其他收件人）。驗證碼採每筆隨機 salt 的 `scrypt` 雜湊與固定時間比較、綁定 `userId` 與目前信箱雜湊，限頻每 60 秒 1 次、每小時最多 3 次、10 分鐘失效、最多嘗試 5 次（關閉偏好、驗證成功或超過猜測次數只會清空驗證碼雜湊並將挑戰設為失效，保留 `lastSentAt`／`windowStart`／`sendCount` 限流紀錄）；禁止示範與停權帳號修改或發信，且不寫入敏感日誌。若帳號在完成驗證後變更信箱，入隊、寄送與設定頁都會自動視為未開啟，直到對新信箱重新完成驗證。**既有／新增會員說明**：新註冊會員於註冊時預設建立 `enabled: false`（未驗證），須至「我的帳戶 → 領養進度 Email 通知」完成一次性驗證碼後才會開始寄送領養進度 Email；尚無偏好紀錄的既有會員則維持原本預設訂閱行為並於介面標示「預設啟用（未驗證）」。
   - **降低集中寄送、自然分類測試與寄件信譽指引**：
     - **降低集中寄送**：保留非急件 10 分鐘間隔、急件優先與單程序最小 1 秒發送間隔，避免同一時間大量連續寄給相同收件人；鼓勵會員在不需要時透過 `/me/notifications` 關閉進度信，減少無效投遞與退信。
     - **隔離、單封、分時 A/B 自然分類測試**：若要評估郵件分類表現，每次只調整一項變因（例如純文字 vs `multipart`），使用專用且彼此隔離的測試帳號，一次只寄單封並將測試分散在不同時段；紀錄時請將「是否實際收到」與「自然落入收件匣或垃圾信匣」分開統計。
     - **寄件信譽與合規原則**：維持一致的寄件身分與透明真實的交易性內容，留意 Gmail 額度與退信／檢舉異常。本系統與任何文案／純文字調整皆**不保證必然進入收件匣**，且**嚴禁製造假互動**（不得透過自動化腳本點「非垃圾郵件」、批量回信、加星號或偽造開信行為）。
   - **傳輸安全、節流與重試**：伺服器以 HMAC-SHA256 簽章 UTF-8 JSON payload（含 `ts`、`notificationId`、`to`、`subject`、`text`、`html`），POST 僅送 `{ payload, signature }`（不傳密鑰），逾時 10 秒、`redirect: "manual"`，僅接受 `302`／`303` 轉址至無帳密的 `https://script.googleusercontent.com/` 並以不帶原內容且禁止後續轉址的 GET 取得 JSON 結果；網路或短暫 `429`／`5xx` 故障最多同鍵重試一次。真實 GAS 發送在同程序跨呼叫共用最小 1 秒啟動間隔（併發安全、不阻塞非寄信或略過寄送流程、無閒置計時器），並依 `notificationId` 合併併發請求、於完成或失敗後自動清理（不影響其他收件者），保留既有 GAS 去重、重試、24 小時業務規則與既有 API／GAS 協議；單元測試可注入隔離的 limiter、時鐘與 `sleep` 以避免真實等待。
   - **防重、取捨與失敗降級**：領養審核寄信在應用程式層與資料庫層雙重防護——`mail.deliver` 先於交易外確認設定、context 與收件資格，再以 `AuditLog` 獨立命名空間（`id = email_claim:application_status:<notificationId>`、`entity = "EmailDelivery"`、`actorId = null`、`meta = "{}"`，不儲存個資、不影響審核統計與歷史）執行唯一原子認領。同 `notificationId` 併發或分開重複呼叫會遇到 `P2002` 而跳過寄送；成功後更新為 `SENT`，逾時／失敗／狀態不明則標記為 `UNCONFIRMED` 且不冒險盲目重寄。取捨上，採「最多一次嘗試（寧可少寄一封信、保留站內通知，也不重複打擾申請人）」，若要讓新一輪補件重寄，須經實際新一輪狀態轉換產生新的通知 ID（`rehome` 舊頁表單已補 `expectedStatus`／`expectedUpdatedAt` 防止過期送出）。Apps Script 端亦驗證簽章（固定時間比較）、限制 5 分鐘時間窗，並以 `LockService.getScriptLock()` 搭配 `ScriptProperties` 僅存 `notificationId` 與時間戳防止重複寄信（15 分鐘有效窗並自動清理過期鍵）；寄送前先寫入負數時間戳代表嘗試中／尚未確認，成功後改寫為正數時間戳。Gmail 每日寄信額度受 Google 帳號限制，額度不足或任何失敗皆安全降級、僅記錄脫敏警告（不含密鑰、網址、收件地址或信件內容）並保留站內通知與原審核結果。真實寄送不寫入 `.data/outbox`。

貓咪小劇場收錄 30 支原創示範動畫，附中英文字幕。台灣時間每日及每週一午夜輪替，完整片庫位於 /promo。會員匯出保留 basic 原值，basicDetails 提供中英文欄名及選項。
