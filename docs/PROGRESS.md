# 驗收進度

專案已整合。M0–M9 的功能依下表追蹤。開發採平行實作與整合驗收，未建立十個逐階段測試通過的歷史提交。

| 階段 | 已實作與驗證 |
|---|---|
| M0 骨架 | Next.js、Auth.js、嚴格 TypeScript、雙語導覽、測試與 CI |
| M1 資料 | SQLite migration、5 間收容所、220 隻毛孩、300 位合成使用者與 20,000 筆互動 |
| M2 滑卡 | 訪客滑卡與收藏、註冊合併、偏好與收藏頁 Chromium 流程通過 |
| M3 推薦 | 固定種子喜歡十隻橘色短毛貓後，下一批有 8 隻橘貓；合成資料與延遲結果見推薦報告 |
| M4 領養 | 草稿、補件、家訪與審核 Chromium 流程通過；資源授權與保留期有 SQLite 整合測試 |
| M5 配對 | 問卷至五張結果卡 Chromium 流程通過 |
| M6 捐款 | 模擬付款、收據、寵物進度更新 Chromium 流程通過；Webhook 重送冪等已測 |
| M7 任務 | 簽到、重複領取防護、60 秒遊戲與指定飯碗入帳 Chromium 流程通過 |
| M8 影片 | 備援分鏡與加入 WebM 後的字幕、解碼、SEO 切換 Chromium 流程通過 |
| M9 整合 | 已完成首頁與宣傳頁行動 Lighthouse、七個公開頁 390 px 寬度檢查；正式版建置、型別、lint、35 個單元與整合測試、6 個 Chromium 端對端情境皆通過 |

## 行動效能
本機正式版 Lighthouse，首頁效能 86、無障礙 100、LCP 2.183 秒；宣傳頁效能 99、無障礙 100、LCP 0.740 秒。數值是本次量測，裝置、伺服器或資料量改變時需重測。正式版滑卡 API 在 5 次暖機後以 50 次循序本機請求量測，p95 為 45.5 ms。

## 外部環境
正式金流、正式寄信、外部模型、贊助商與真實收容所尚未串接。本機 Docker Desktop 引擎未啟動，容器只驗證設定與建置說明。參見 [假設](ASSUMPTIONS.md)、[離線評估](eval-report.md) 與 [領養驗證](adoption-checks.md)。


## 最終整合驗收
- pnpm lint 與 pnpm typecheck 通過；pnpm test --coverage 為 35/35，src/lib 行覆蓋率 96.53%。
- pnpm e2e 使用獨立種子資料庫，6/6 通過，包含以真實計時完成接飯遊戲、結算與飯碗入帳。
- pnpm build 通過；正式版首頁、/discover 及 /api/health 均回傳 HTTP 200。
- S3 相容儲存共用圖片清理邏輯，已測試簽章與模擬端點。正式供應商尚未連線。

## 領養後近況追蹤
新增交接後的飼主回報與原收容所檢視。採用加法 migration 保留既有資料，依先前已記錄的 HANDOFF 事件銜接。驗收包含排程日期、提醒冪等、資料權限、近況回報、需要協助與收容所回應。
本次整合驗收通過 38 個單元與整合測試、7 個 Chromium 端對端情境、型別檢查與 ESLint。提醒批次連跑兩次，第一次建立示範提醒，第二次新增 0 筆。

## 生活配對問卷更新
每組設一題必填：平日在家時間、每天能散步或陪玩的時間、室內空間、曾照顧寵物、過敏程度。前後端共用必填定義，其他題目可留白。問卷以同站 POST /api/match 儲存答案及結果；登入逾時可另開分頁登入，再回原問卷重試。以 Chromium 在 390 px 與 1000 px 寬度測量按鈕間距，並在正式建置驗證完整填答、結果頁及資料讀回。全套 8 個端對端測試與 38 個單元及整合測試通過。

## 餐食接飯更新
飯碗從中線出發，支援點按與方向鍵滑動換道。掉落物使用 emoji，可在局內退出並返回原先選取的寵物任務。Chromium 實測三道置中、快速連按、退出重開與完整結算。

## 領養指南與簡單問答
指南總覽加入五題可展開的中英文問答，每篇文章顯示對應題目並連至養寵小學堂。總覽與文章都可返回上一頁。正式建置通過 Chromium 導覽與鍵盤問答測試。

## 接飯遊戲區
三道共用單一外框。Chromium 已在 390 與 1000 px 寬度驗證外框、點按和方向鍵換道。

## 領養旅程與相簿
交接後建立照護時間軸，並安排三次近況回報與六期相簿提醒。中英文照護庫包含 24 篇示範文章、62 題 FAQ。正式建置以獨立資料庫驗證交接、待辦保存、問答、求助回覆、三張照片上傳、人工核准及撤回。

## 2026-12-03 領養偏好
整合快速篩選、選填生活條件與必要條件，保留滑卡及配對演算法。
完成中英文偏好頁、帳號與訪客儲存、探索批次排序、測驗預填及收容所相處評估。未知相處能力不符合對應必要條件。已套用本機 migration，lint、typecheck、88 項測試通過，375px 訪客儲存及重設已驗證。部署前需套用 migration 並重新產生 Prisma Client。
2026-12-03 探索頁將本次篩選與長期領養偏好分區，保留原篩選行為。 已通過 lint、型別檢查、88 項測試及手機與桌機排列驗證。

## 2026-12-04 送養者類型
新增五種分類、刊登與編輯、詳情及探索篩選。既有資料預設未提供，審核權限維持不變。
2026-12-04 全站視覺改版：首頁海報、共用色彩與排版、響應式及減少動態效果。
完成首頁、共用樣式與動物頁排版。lint、typecheck、88 項測試通過。離線檢查雙語標題 320/390/768/1440px，未溢出。完整網站預覽連線逾時。
2026-12-05 A+C 全站改版：原創動物場景、分區敘事、操作頁與後台、跨裝置驗證。
完成首頁插畫、三段敘事及七區共用設計。lint、typecheck、88 項測試通過。Chrome 檢查 17 個路徑的手機與桌面寬度，其中 6 個導向登入，尚未驗收登入後畫面。雙語首頁另測 320、390、768、1440px。未部署。
2026-12-05 還原 63d8837 視覺，改用實拍主圖、分隔式導覽及原創品牌標誌。
照片來源 Snapwire / Pexels https://www.pexels.com/photo/46024/ 。lint、typecheck、88 項測試通過。Chrome 檢查雙語四種寬度及 Esc 關閉選單。未部署。

2026-12-05 設定 npm start 先建置再啟動，容器沿用映像內的建置結果。
實測 npm start 完成建置後啟動，首頁 HTTP 200 並載入新版照片。lint、typecheck、88 項測試通過。Docker 啟動指令已更新，未實跑容器。

## 2026-12-05 會員領養與送養
註冊預填、領養問答、獨立導覽、移除來源篩選、會員送養經人工審核後刊登。
已完成。Lint、型別檢查、91 項測試及正式版建置通過。隔離資料庫驗證手機註冊、申請預填、送養審核、刊登及私人欄位保護。Render 上線前需設定獨立管理員密碼，示範資料仍會隨部署重建。

2026-12-06 補齊雙語資料顯示、操作訊息與手機版，保留使用者原文。
完成雙語資料顯示、通知、配對說明、搜尋及手機排版。保留自訂原文。lint、typecheck、97 項測試、正式建置及 Chrome 雙語回歸通過。抽查四種寬度、三種示範角色，驗證通知來回切換。未部署。

2026-12-06 月份統計、Excel、提醒與企業物資認購。已整理設計規格，尚未實作。
規格已確認。完成近況月報及企業認購兩份實作計畫，待選擇執行方式。部署前須核對持久化與備份。

2026-12-06 執行已核准的月報、提醒、Excel 與企業認購計畫。分工實作，整合時驗證舊資料升級、權限與雙語流程。
2026-12-06 完成雙語領養月報、Excel、站內提醒與企業物資認購。已備份並升級本機資料庫。lint、typecheck、109 項測試、8 項 Chrome 流程及正式建置通過。另核對兩種語言、四種寬度及 Excel 明細。尚未部署。
2026-12-06 改善註冊失敗提示、雙語登入引導與返回原頁流程。 lint、typecheck、109 項測試及手機尺寸 Chrome 註冊引導測試通過。

## 2026-12-07 領養表單修正
檢查家庭人數、批次上傳與附件確認，移除棄養及過往去向問題。 續養計畫改占 8 分，既有審核紀錄保留。lint、typecheck 與 110 項測試通過。
2026-12-07 分開條件篩選與智慧配對，新增每日及每週貓咪故事，整理營運成本與容量。 已完成 7 支日選、3 支週選雙語動畫。新增 /filter，保留 /discover 滑卡與 /match 問卷。本機建置、Chrome 播放及篩選測試通過。10、30、50 人讀取測試共 900 次成功，詳見營運成本與容量估算。
2026-12-08 優先修正 1 至 8 項。準備持久儲存、啟動與錯誤提示，統一家庭驗證、會員資料、復原碼、附件管理、刪帳及草稿狀態。 已通過正式建置、lint、typecheck、112 項單元測試與 6 項 Chrome 測試。隔離資料庫確認進行中送養阻擋刪帳、已結案可刪除、回報統計保留及草稿失敗重試。免費主機休眠、持久磁碟與寄信條件見 HOSTING.md。
2026-12-08 第 9 至 15 項。封存模擬捐款、虛擬應援、配對偏好及狀態、再次申請、匿名報表驗證與外部提醒排程。
正式建置、lint、型別檢查及 114 項單元測試通過。隔離資料庫驗證偏好切換、狀態變更及刪帳前後 Excel 匿名統計。
2026-12-08 第 16 至 20 項。更新示範照片、短片與片庫、領養入口、匯出驗證及中英文政策。
首頁與領養入口採 Pexels 示意照。30 支雙語短片均為 15 秒並通過完整解碼。驗證會員 10 項基本資料與選項說明，更新註冊同意版本。正式建置、lint、typecheck、115 項單元測試及 7 項 Chrome 測試通過。
2026-12-10 示範毛孩實拍照、首頁字體、配對結果及應援照片選擇。
220 張實拍示意照已核對來源並提供授權頁。正式建置、lint、型別檢查、118 項測試與 8 項 Chrome 測試通過，另檢視手機和桌面的配對與應援畫面。

2026-12-13 首頁題字加入屋簷線與相遇重點字，移除主照片標籤並調整六項入口順序。
正式建置、lint、型別檢查及 118 項測試通過。Chrome 核對中英文首頁在 320、390、768、1440 像素寬度的卡片順序與版面。

2026-12-14 中文動物年齡改以歲和剩餘月數顯示，未滿一歲保留月齡，整歲省略零個月。

2026-12-14 為 Render 新增外部 PostgreSQL 部署，保留本機 SQLite；驗證非破壞性啟動、登入和重新部署後的帳號保存。
本機隔離 PostgreSQL 套用遷移，新增測試會員後停止並重啟資料庫，再次執行遷移和初始化，確認會員與基本資料保留，304 個帳號、220 隻動物、20,000 筆滑卡紀錄數量不變。

2026-12-15 將 Render 私人附件改接 Neon Object Storage。切換前正式資料庫的領養附件、近況照片與支出單據均為零筆。
已通過 lint、型別檢查及 118 項測試。正式站共用示範會員上傳內建示意照至私人相簿，回傳 201，原圖和縮圖登入後均為 200，訪客均為 404。
更正驗證結果：先前 201 回應來自舊本機設定，已移除測試照片。Blueprint 同步後遇到上傳 400，補強傳輸與雲端實測。

2026-12-15 修正領養申請 PNG 附件上傳、滑卡目前與上一隻詳情、送養地點欄位、收容所返回及申請分流提示。維持收容所隔離。
已驗證非標準 PNG 格式標記及檔案內容檢查，收容所依組織分流，管理員可查看缺人案件並選定收容所。正式建置、lint、型別檢查、123 項測試與 6 項 Chrome 流程通過。測試只在隔離資料庫指派人員。

## 2026-12-15 多收容所管理
保留主收容所，新增逐間授權與工作台切換，排除私人送養。lint、型別檢查與 123 項測試通過。
正式建置與兩項 Chrome 測試通過，含跨所切換、撤權後退回主收容所及案件隔離。

2026-12-15 排查核准相簿公開後，訪客頁面早於審核結果載入的測試失敗。
測試在送出前確認審核勾選，等指定照片顯示已公開且訪客讀圖回傳 200，再開啟故事與動物頁。保留撤回與未公開照片的權限檢查。
2026-12-15 重新檢查領養評分、住家照片必填及收容所未結案件數。
領養流程已補上評分警示、住家照片前後端驗證與未結案統計。lint、typecheck、129 項測試、正式建置及隔離環境 5 項 Chrome 測試通過。
2026-12-15 調整我的帳戶首頁導覽與近期通知，保留角色及備援碼流程。
帳戶首頁插圖、分組導覽與通知時間軸完成。通過 lint、typecheck、129 項測試、建置及三種角色 Chrome 響應式檢查。
2026-12-16 調整管理員個人入口、會員資料、智慧配對、帳戶照片、滑卡區別及貓咪小劇場。
完成八項體驗調整，第三輪修正照片隨機選取、舊備註長度驗證和手機劇場。lint、typecheck、build、132 項測試及 8 項 Chrome 流程通過。
2026-12-17 以 HyperFrames 重製貓咪小劇場，保留 30 部原故事與雙語字幕，先製作預覽。
HyperFrames 30 集預覽完成，修正 SVG 定位，check 無錯誤，見 cinema-hf/REVIEW.md。等待預覽確認，未取代正式影片。
2026-12-17 小劇場第二版：調整貓咪解剖、步態、動作與自然光影。
第二版 30 集已生成與抽檢，見 cinema-hf/REVIEW.md，未替換正式影片。

## 2026-12-17 帳戶及評分修正
檢查收容所帳戶導覽、歷史評分一致性與雙語展示提示。
role-006 完成，網站 lint、型別檢查、136 項測試通過，尚未部署。

## score-007 免費規則式領養評分與可信度、雙語審查、歷史資料及回歸驗證

## score-008 客觀照護與回答品質分開計分，驗證部署後正式站對照測試

## copy-009 移除共用頁首及頁尾指定提示，保留品牌與導覽

## role-010 移除管理員個人領養及偏好入口，保留會員功能，驗證後發布。

## ops-011 r1 平台治理八項功能與收容所最終決策隔離

## ops-011 r2 平台治理八項功能與收容所最終決策隔離

## ops-011 r3 平台治理八項功能與收容所最終決策隔離

## M9 後續 family-012 第 1 輪
智慧配對條件與分析、送養身分和交接後追蹤、領養後故事。驗收中。

## M9 後續 family-012 第 2 輪
智慧配對條件與分析、送養身分和交接後追蹤、領養後故事。驗收中。

## M9 後續 family-012 第 3 輪
智慧配對條件與分析、送養身分和交接後追蹤、領養後故事。驗收中。
AC1–6 功能驗收完成。npm test 175/175，npm run typecheck、npm run build、npm run lint -- --ignore-pattern "cinema-hf/**"、git diff --check (src tests messages) 通過。獨立測試庫 Chrome 8/8，含重新配對新 ID、五步回填、5 篇故事、短片字幕及手機桌面版。送養身分另驗手機畫面。AI 使用模擬 provider 與規則，未連外部模型。全站 npm run lint 仍受既有未追蹤 cinema-hf/assets/gsap.min.js 8 個 no-this-alias 錯誤阻擋，另案處理後重跑；本輪不改該檔，不提交。

## M9 後續 iai-013 第 1 輪
本機智慧配對串接高科 iAI Furen-std，僅以合成問卷驗證分析與點數。
AC1–3 本機配對與單次量測程式就緒。npm test 195/195、npm run typecheck、npm run build、變更檔 eslint、git diff --check 通過。全站 lint 受既有 cinema-hf/assets/gsap.min.js 8 錯阻擋。IAI_API_KEY 尚未設定，未呼叫真實服務。待設定後核對 iAI 使用量前後差、單次合成測試的 HTTP、tokens、耗時和推薦內容。保留本輪待補驗。

## M9 後續 omni-014 第 1 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。

## M9 後續 omni-014 第 2 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。

## M9 後續 omni-014 第 3 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。

## M9 後續 omni-014 第 4 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。

## M9 後續 omni-014 第 5 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。

## M9 後續 omni-014 第 6 輪
本機預設 Furen-omni，改善評分、個人化與回應驗證。第二輪實測準備中。
AC1–4 已切換開發環境預設 Furen-omni、七項評分、前五名分析、驗證重試與本機備援。第二輪最終合成實測 5 次均於重試一次後取得 AI 結果，3 組相異輸入耗時 7.56、5.338、5.071 秒，另 2 次相同輸入 123、92 毫秒。一般情境前五分數 99、98、97、95、94。5 次 API 回報成本合計 0.005148，未核對點數。部分文字重複或混淆聲量與安靜度，仍需改善。216 項測試、typecheck、排除 cinema-hf 的 lint 及 build 通過。完整 lint 受既有 cinema-hf/assets/gsap.min.js 8 項錯誤阻擋，未提交或部署。
omni-015 r1 2026-12-24T00:41:54.4329666+08:00 第三輪配對分析，改善文字品質及首次成功率，驗收合成資料。
AC1–2 首答3/3通過，217項測試及型別通過。AC3–4 matching.ts 仍複述時數、重複理由及錯誤獨處推論，需改摘要輸入並補測，更新 README，重跑完整驗證。
omni-015 r2 2026-12-24T00:46:15.1289965+08:00 第三輪配對分析，改善文字品質及首次成功率，驗收合成資料。
首答5/5，typecheck及build通過。217/218 通過，iai.test.ts:250–254 必要字串遺失。AC3–4 貓散步問題及物種泛化須擋下，完整lint有既有動畫套件8錯。
omni-015 r3 2026-12-24T00:51:52.1284861+08:00 第三輪配對分析，改善文字品質及首次成功率，驗收合成資料。
首答5/5，提問25/25保留，理由有重複尾句。217/219 通過。omni.test.ts 468、559 的代號測試以貓散步為有效資料，改用室內互動以符合新規。
omni-015 r4 2026-12-24T00:54:20.7837714+08:00 第三輪配對分析，改善文字品質及首次成功率，驗收合成資料。
AC1–4 第三輪 Furen-omni 5 組合成問卷首次取得可用回覆 5/5，平均 1.7514 秒，API 回報合計 0.0017823，未核對實際扣點。最終本機過濾重播同批回覆，前五名分數及順序全數維持，保留 AI 理由14/25、提問25/25，仍有概括用語。220 項測試、typecheck、異動檔 lint、build 通過。全庫 lint 受既有 cinema-hf/assets/gsap.min.js 8 錯阻擋，未提交部署。
發布 family-012 至 omni-015，使用者授權提交與部署。以 Git 暫存快照檢查，排除本機素材、工作交接及環境檔。
omni-016 r1 2026-12-24T21:34:23.3524440+08:00 正式站智慧配對支援 Furen-omni，伺服器設定、存取範圍、失敗備援與驗證。
search-017 2026-12-26T15:31:53.2280234+08:00 使用者授權 Google Search Console 網址前置字元驗證，調查 Chrome 安全警告。
trust-018 r1 2026-12-26T15:41:30.3548472+08:00 說明示範站帳戶用途、減少自動帶入個資、提供本人會員 ID，準備安全性複審。
resend-019 r1 2026-12-26T17:42:30.4023619+08:00 本機串接領養後回報 Resend，排程及手動提醒保留站內通知。
AC1–4 234 項測試通過，排除工作樹額外 cinema-hf 的 lint 通過，tests/unit/followup-email.test.ts 的 5 筆收件者資料缺少 locale 造成 typecheck 失敗。
resend-019 r2 2026-12-26T17:49:23.4845582+08:00 本機串接領養後回報 Resend，排程及手動提醒保留站內通知。
AC1–4 第1至3期手動及排程回報搭配 Resend，站內通知優先保存。235 項測試、型別、排除未追蹤 cinema-hf 素材目錄的 lint、build 通過。僅本機模擬 API 測試，未真實寄送、未提交或部署。
gmail-020 r1 2026-12-26T18:02:47.1945744+08:00 僅本機將回報提醒換成 Apps Script MailApp，保留站內通知，模擬測試，不提交部署。
242 項測試、型別、排除未追蹤 cinema-hf 的 lint 通過。Code.gs 在 sendEmail 失敗後相同請求誤報成功，修正 AC3–4 並重測。
gmail-020 r2 2026-12-26T18:08:54.8679901+08:00 僅本機將回報提醒換成 Apps Script MailApp，保留站內通知，模擬測試，不提交部署。
AC1–4 本機驗證完成。242 項測試、型別、排除未追蹤 cinema-hf 的 lint、build 通過。以模擬 Google 服務執行 Code.gs，含失敗未確認去重驗證。未寄真信、未提交或部署。
gmail-021 r1 2026-12-27T15:31:32.7499331+08:00 優化雙語回報信與節流、去重，保留站內通知。
gmail-021 r2 2026-12-27T15:38:43.6846529+08:00 修正文案、核對中英文導覽與重跑測試。
gmail-021 AC1-3 通過。首輪物資測試逾時，單測及全套 245 項（2 workers）通過，型別與 lint（排除未追蹤 cinema-hf）通過。Search Console 已通過安全審查，寄件驗證三項均通過。

match-022 r1 2026-12-29T00:16:59+08:00 智慧配對量表量化、問卷回填與草稿隔離、重新配對輪替及評分校準。
adopt-023 r1 2026-12-29T01:11:46+08:00 我的送養入口、會員送養雙向交接與追蹤相片授權、收容所雙向隔離測試。實作中。
match-024 r1 2026-12-29T01:22:11+08:00 智慧配對跨裝置答案與偏好同步（最高版本同筆關聯）、首輪前五保留、精簡全量快照與分數區間篩選、雙收容所暫存庫隔離測試。實作中。
handoff-025 r1 2026-12-29T01:31:20+08:00 修正送養人收到新申請／補件／撤回通知的案件連結與 /me 末尾路徑解析及按鈕文案，補齊通知整合測試與暫存庫雙帳號會員交接 E2E 測試。實作中。
match-022、adopt-023、match-024、handoff-025 本機驗收完成。型別檢查與 lint 通過（略過未追蹤的 cinema-hf 及產生的 .next-e2e-*），269 項測試與 3 個 Playwright 流程通過。測試使用獨立 SQLite，未呼叫外部 AI 或寄信。
ui-026 r1 2026-12-29T11:57:33+08:00 智慧配對問卷載入完成前僅顯示雙語 role=status 提示並將 select 改為受控以確保首次可見值同步（含 0 與空值）；HandoffPanel readOnly 時將舊 confirmed、schedule_saved 對應至 completed 狀態；補齊 match-complete 與 member-handoff E2E 驗證。型別檢查與 lint 通過（略過 cinema-hf 及產生的 .next-e2e-*），269 項 Vitest 測試與 5 項 Playwright 測試通過，涵蓋智慧配對、雙方交接與領養申請。
org-027 r1 2026-12-29T12:51:02+08:00 抽出共用 organizationFilter 與 publicShelterFilter，套用至志工／中途選單與投遞交易、歷年捐款資金流向名單及資金頁查詢，並補齊整合與 E2E 測試。已完成實作與靜態檢查，動態 lint/typecheck/test/e2e 交由 Codex 執行器補驗。
org-027 r2 2026-12-29T12:55:05+08:00 新增 SQLite migration 20261229000200_association_provider，透過 RENAME/ADD/UPDATE/DROP 擴充 Pet.providerType CHECK 允許 ASSOCIATION 並保留既有值與 NOT NULL DEFAULT 限制；靜態核對 adoption-access.test.ts 保留三種身分與 ASSOCIATION fixture。動態測試與記憶體 SQLite 資料保留驗證交由 Codex 補驗。
org-027 本機驗收通過。型別檢查、lint（略過 cinema-hf 與產生的 .next-e2e-*）、270 項 Vitest 及 3 項 Playwright 測試通過。已在記憶體 SQLite 驗證既有送養類型、案件關聯與資料完整性。

## 2026-12-29 eight-029 第 1 輪
實作收容所送養獨立入口（AC1）、收容所工作台首屏重設計（AC2）、save-match 全量匿名結構特徵分批 AI 評分與快取回退（AC3）、領養問卷 7 大情境選項與交叉矛盾提示（AC4）、BasicFields 與領養問卷 0–99 下拉與共處經驗（AC5）、scoring.ts 條件/品質 70/30 計分與明細（AC6）、收容所與會員送養案件列表展開資訊（AC7）、Wizard 與 RerunMatchButton 真實等待狀態與來源區分（AC8）。僅本機修改，不連外部服務、不更動既有資料庫。已完成本機實作與驗證：`pnpm typecheck` 通過、ESLint（排除既有未追蹤 `cinema-hf/**` 與 `.next-e2e-*/**`）零錯誤、`pnpm test` 36/36（281/281 測試）通過。未執行 live 外部 AI 測試、未建置/部署、未提交。

## 2026-12-29 eight-029 第 2 輪
修正 AC3 動態完整索引模板評分（`{"scores":{"0":0,...}}`）、嚴格校驗與禁全 0、失敗重試 1 次、匿名固定英文 `semanticAnswers` 白名單、in-flight 快取僅共用數值分數、移除 `matching.ts` 未使用 `checkRateLimit`、`sources.ts` 舊資料無 `scoringProvider` 一律視為 `rules`、對齊前端配對總時限（105s）、擴充 `scripts/test-iai-score.ts --full`（216 合成資料與請求上限）。修正 Wizard 寵物編輯未完成清除舊摘要與切到 0 清除附屬值、前後端一致要求數量及 >0 共處經驗、保留舊申請閱讀與舊會員自由文字。對齊 `/shelter` 待追蹤連結與 `pendingReview` 篩選並恢復 `pm-task` class。更新 E2E 定位與增加 390px 收容所無橫溢、入口、案件及等待狀態斷言。

## 2026-12-29 eight-029 第 3 輪
處理 AC5（`Wizard.tsx` 舊 `pets` textarea 改 hidden register 並自動同步摘要、唯讀保留舊資料、移除交叉提示重複 `role="status"` 衝突、伺服器由結構化欄位推導 `pets` 摘要防偽造、更新 `adoption-{match,routing}.spec.ts` 略過 `pets` 並在選完 0 後驗證 hidden 值與無可編輯欄位）與 AC3（移除數值範本、改用中文 system prompt 與簡短特徵逐行 user content、direct map 與既有兩格式支援、每批 12 隻並行 3 依 ID 穩定混排、硬衝突上限 45、非硬衝突採純 AI 分數、更新 `scripts/test-iai-score.ts` 印分數分布與用量覆蓋率）。僅本機修改與離線測試，不連外部服務。

## 2026-12-29 eight-029 第 4 輪
處理 AC3（`formatCompactPetLine` 月齡改為年齡段以避免模型照抄月齡為分數、`scripts/test-iai-score.ts --full` 逾時對齊產品 25s、補邊界與無精確月齡單測）與 AC5（`adoption-match.spec.ts` staff 登入穩定等待、`adoption-routing.spec.ts` `/shelter/followups` `net::ERR_ABORTED` 單次重試、Wizard step8 與案件檢視移除重複顯示衍生 `petsSpecies` 等原始代碼）。僅本機修改與離線測試，不連外部服務。
已完成本輪本機修改與離線驗證：`pnpm typecheck` 通過、變更 8 檔 ESLint 零錯誤、`pnpm test` 36/36（285/285）通過、`git diff --check` 通過。未執行 live AI、E2E 或 git 寫入；E2E 與 live 交由 Codex 補驗。

## 2026-12-29 eight-029 第 5 輪
只修測試資料衝突與 E2E 定位／登入導覽穩定性（禁止修改產品程式）：將 `scripts/e2e-isolation.ts` 第 2 隔離帳號改指派 `shelter-3`（暖日中途站）與對應名稱，同步 `tests/e2e/shelter-isolation.spec.ts` 雙向隔離斷言為 `shelter-1` / `shelter-3` 與 `pet-001` / `pet-003`，並強化 `tests/e2e/adoption-routing.spec.ts` 登入導覽重試與後段 `#staff` 定位，保留原 `shelter-2` 未指派告警與所有斷言。
已完成本輪本機修改與靜態驗證：`pnpm typecheck` 通過、變更 3 檔 ESLint 零錯誤、`git diff --check` 通過。未執行 E2E、unit/live 測試或 git 寫入；E2E 交由 Codex 補驗。

## 2026-12-29 counts-031 第 1 輪
修正 `/shelter` 工作台刊登與已隱藏統計及篩選連結（AC1）、補齊問卷與審核端雙向交叉判斷與提示且不重複扣分（AC2）、新增單元測試與 Playwright 實測覆蓋（AC3）。已完成本機實作與離線驗證：`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**"`、`pnpm test`（37/37 檔，293/293 測試）、`git diff --check` 均通過。未執行 live 與 Playwright E2E，交由 Codex 補驗；未執行 git 寫入、發布或部署。

## 2026-12-29 counts-031 第 2 輪
修正 AC2 `classifyTravelCarePlan` 與旅行照護品質檢查一致性：以小型可讀規則區分自行照顧／攜帶同行／否定獨處、家人同行無照顧與明確代養安排，補齊中英文單測與 warnings E2E。已完成本機實作與離線驗證：`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**"`、`pnpm test`（37/37 檔，293/293 測試）、`git diff --check` 均通過。未執行 live 與 Playwright E2E，交由 Codex 補驗；未執行 git 寫入、發布或部署。

## 2026-12-30 hydration-033 第 1 輪
領養申請 Wizard 首次 hydration 前暫不渲染表單，避免 JS 尚未載入時觸發原生 GET 送出並洩漏答案至網址。保留配對問卷、草稿、附件、雙向判斷、驗證與送出流程。已完成本機修復與驗證：修前 `hydration` E2E 確認失敗（`E2E_PORT=4331`）；修後 `pnpm typecheck` 通過、變更檔 ESLint 與 `git diff --check` 通過、`pnpm test` 單獨重跑 37/37 檔（293/293 測試）通過、隔離 `E2E_PORT=4332` 執行 `adoption-match.spec.ts` 5/5 通過。`pnpm run lint --ignore-pattern "cinema-hf/**"` 僅回報範圍外 `.local/verify032.cjs` 1 項 `@typescript-eslint/no-require-imports` 錯誤。未執行 git 寫入、發布或部署。

## 2026-12-30 review-038 第 1 輪
修正收容所跨所 `updatePet` 無匹配時 500（AC1）、跨所領養審核清單與詳情 303 轉址並顯示雙語固定提示碼且保留 `DENIED_TRANSITION`（AC2）、合法人員重複或舊頁送出審核造成誤記 `DENIED_TRANSITION` 並加上 `useFormStatus` 送出中停用與 `expectedStatus`/`expectedUpdatedAt` 樂觀併發保護（AC3），補齊整合測試與 Playwright E2E 夾具及腳本（AC4）。已完成本機實作與離線驗證：修前以 `adoption-access.test.ts` 重現 AC1（拋出 `找不到毛孩`）與 AC3（同人重複 `IN_REVIEW` 寫入 `DENIED_TRANSITION`）；修後 `pnpm test tests/integration/adoption-access.test.ts` 11/11、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`pnpm test`（37/37 檔、294/294 測試）及 `git diff --check` 均通過。Playwright E2E（`tests/e2e/review-038.spec.ts`）依分工交回 Codex 執行；未執行 git 寫入、發布或部署。

## 2026-12-30 review-038 第 2 輪
處理 AC3 共用 `transitionApplication` 依 `actor` 嚴格授權（禁止非申請人審核者／送養人於 `NEED_INFO` 代補件、stale 判斷限縮於 staff 操作）、`notices.ts` 改用 `Object.hasOwn` 檢查固定提示碼、AC4 `tests/e2e/review-038.spec.ts` alert/status 定位限定 `main p[role=...]` 並核對實際文字。已完成本機修正與離線驗證：`pnpm typecheck` 通過、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"` 通過、`pnpm test` 37/37 檔（295/295 測試）通過、`git diff --check` 通過。Playwright E2E 依分工交回 Codex 執行；未執行 git 寫入、發布或部署。

## 2026-12-31 progress-041 第 1 輪
領養審核五項狀態轉換（`IN_REVIEW`、`NEED_INFO`、`HOME_VISIT`、`APPROVED`、`REJECTED`，限 `actor === "staff"`）寄送申請人真實 Email（重用既有 Google Apps Script 簽章、節流、轉址與受眾檢查），新增 DB 原子認領防重、補齊 `/rehome` 與 `/rehome/applications/[id]` 隱藏版本欄位、更新 README 與新增單元／隔離 DB 端對端整合測試。已完成本機實作與離線驗證：相關測試 5/5 檔（45/45）、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`pnpm test` 39/39 檔（306/306 測試）均通過。僅使用隔離暫存 SQLite、假環境變數與 mock fetch，未真實寄信、未執行 git 寫入、發布或部署。

## 2026-12-31 progress-041 第 2 輪
修訂 AC2（共用 HTML/文字渲染、移除重複標籤與冒號/分號、改主旨分隔符為 `浪抵家｜` / `LangDiJia | `、修正英文 `your pet` fallback 句型、精簡自然文案與對應單元/整合測試）與 AC4（於 `tests/unit/gas-bridge.test.ts` 透過 `node:vm` 驗證新版 `application_status` 真實簽章請求經 `Code.gs` 去重與新 ID 正常寄送）。已完成本機修訂與離線驗證：相關測試 3/3 檔（17/17）、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`pnpm test` 39/39 檔（307/307 測試）均通過。僅使用隔離暫存庫、假環境變數與 mock fetch/MailApp，未真實寄信、未連正式站或非本機服務、未執行 git 寫入、發布或部署。

## 2026-12-31 mail-043 第 1 輪
改善五種 `application_status` 領養審核交易通知郵件的可辨識性與投遞品質（僅調整這五種郵件，保留既有 GAS 環境設定、驗證、節流、防重、回報提醒信與站內通知不變）。移除所有連結（含純文字網址）、按鈕、卡片與樣式，改採固定雙語主旨（不含毛孩名）、安全毛孩名回退（含中文域名／電話／格式控制字元防護）、文字與最小標準 HTML 同源渲染及手動路徑 `「我的帳戶」→「領養進度」` / `My account → Applications`，同步更新 `README.md` 再測建議與單元／GAS 模擬／整合測試。已完成本機實作與離線驗證：相關測試 4/4 檔（34/34）、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`pnpm test` 39/39 檔（307/307）及 `git diff --check` 均通過。僅使用隔離資料庫與模擬 fetch／MailApp，未真實寄信、未連外部服務、未執行 git 寫入、發布或部署；不承諾進收件匣效果。

## 2026-12-31 mail-043 第 2 輪
只修 AC2 五種 `application_status` 郵件中英文內文文案與相關測試（保留第一輪主旨、無連結、安全、站內路徑與其他機制；README 不再變動）。移除中英共用 `privacyLine` 與 `StatusCopy.action`，消除重複登入／查進度提示與機械句式，每封改為問候、專屬摘要與下一步、一次中性選單指引及署名；英文安全回退改採 `the pet` 避免假設已是對方寵物。已完成本機修訂與離線驗證：目標測試 4/4 檔（34/34）、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`pnpm test` 39/39 檔（307/307）及 `git diff --check` 均通過。僅使用隔離資料庫與模擬 fetch／MailApp，未真實寄信、未連外部服務、未執行 git 寫入、發布或部署。

## 2026-12-31 mail-046 第 1 輪
完成領養進度 Email 持久化節流排程隊列（AC1）、五種自然差異雙語文案與安全稱呼／實際 submittedAt 台灣日期（AC2）、進度信預設真純文字與環境切換及 GAS 驗證更新（AC3）、`/me/notifications` 雙語可鍵盤行動版通知設定與一次性驗證碼啟用（AC4）及 README 寄送衛生與自然分類測試指引（AC5）。已完成本機驗證：`pnpm exec prisma generate`、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`（0 errors, 0 warnings）、`pnpm test`（41/41 檔案、315/315 測試）與 `git diff --check` 皆通過。僅使用隔離暫存 SQLite、假環境變數與模擬 fetch／MailApp，未真實寄信、未改 `src/app/auth/actions.ts`、未執行 git 寫入、發布或部署。

## 2026-12-31 mail-046 第 2 輪
修正 AC4 挑戰紀錄保留限流欄位與併發單次消費、已驗證後信箱變更視為未開啟直到重驗（保留舊無偏好會員預設）、新會員註冊預設寫入 `enabled: false` 與註冊頁雙語提示、設定頁單一 `useActionState` 避免舊訊息衝突，並更新 README 與補齊回歸測試。已完成本機驗證：`pnpm exec prisma generate`、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`（0 errors, 0 warnings）、`pnpm test`（42/42 檔案、320/320 測試）與 `git diff --check` 皆通過。僅使用隔離暫存 SQLite、假環境變數與模擬 fetch／MailApp，未改回報信、未真實寄信、未執行 git 寫入、發布或部署。

## 2026-12-31 info-048 第 1 輪
已完成：優化 `NEED_INFO` 中英文領養進度通知主旨與安全補件指引文案（繁中採不含冒號的「浪抵家｜領養申請待補件」、英文採「LangDiJia | Adoption application information requested」並對齊站內 `Information requested`、`Additional information`、`Send information`、`My account → Applications`），保留原稱呼、隱私、不寫入備註、無連結、無冒號/分號、純文字/雙格式、即時優先、去重及其他四種信件。補齊雙語/日期有無/安全/操作路徑專屬單元測試與真實流程整合測試（修正測試夾具 `submittedAt` 欄位以分別驗證有日期與空值降級）。驗證結果：目標測試 3/3 檔（16/16）、`pnpm test` 42/42 檔（322/322）、`pnpm typecheck`、`pnpm run lint --ignore-pattern "cinema-hf/**" --ignore-pattern ".local/verify032.cjs"`、`git diff --check` 均通過（未執行真實寄信、連線外部服務、git 寫入或部署；不保證入匣）。

## 2027-01-01 mail-051 第 1 輪
進行中，分五階段依序實作並保存累計 patch 至 `.local/mail051-1.patch`～`-5.patch`：
- 階段 1：僅將 `scripts/google-apps-script/Code.gs` 的 `SENDER_NAME` 改為 `浪抵家`，並以 `node:vm` 驗證 `MailApp.sendEmail` 與去重。
  - 結果：已通過 `pnpm exec vitest run tests/unit/gas-bridge.test.ts`（1/1 檔，6/6 測試）。累計 patch 存至 `.local/mail051-1.patch`。
- 階段 2：僅於五類領養進度主旨中英加入既有安全清理後毛孩名（保留可辨識狀態），無效／不安全名稱改用通用主旨並避免換行／個資／網址，更新單元、GAS 橋接及整合測試斷言。
  - 結果：已通過 `pnpm exec vitest run tests/unit/gas-bridge.test.ts tests/unit/application-email.test.ts tests/integration/application-email.test.ts tests/integration/register-email-preference.test.ts`（4/4 檔，22/22 測試）。累計 patch 存至 `.local/mail051-2.patch`。
- 階段 3：優化五類領養進度中英文內文（自然有溫度簡明，含稱呼、可缺日期、毛孩名、明確狀態與正確下一步；補件含「補充資料」「送出補件」與隱私提醒；核准明確不暗示已完成），保留純文字預設與 multipart 相容並測全部五種狀態。
  - 結果：已通過 `pnpm exec vitest run tests/unit/application-email.test.ts tests/unit/gas-bridge.test.ts tests/integration/application-email.test.ts tests/integration/register-email-preference.test.ts`（4/4 檔，22/22 測試）。累計 patch 存至 `.local/mail051-3.patch`。
- 階段 4：統一五類領養進度信為短段落排版（稱呼、狀態摘要、操作步驟、隱私提醒、署名共 5 段，以固定空行 `\n\n` 分隔），並驗證純文字與 multipart 內容完全一致、HTML 跳脫與無外部連結。
  - 結果：已通過 `pnpm exec vitest run tests/unit/application-email.test.ts tests/unit/gas-bridge.test.ts tests/integration/application-email.test.ts tests/integration/register-email-preference.test.ts`（4/4 檔，22/22 測試）。累計 patch 存至 `.local/mail051-4.patch`。
- 階段 5：將同程序全域 GAS 最小起寄間隔由 1 秒改為 3 秒（`GAS_MIN_START_INTERVAL_MS = 3_000`），保留起寄節流（不因前封慢回應長阻塞）、去重、急件優先、同人一般 10 分鐘與失敗處理；以假時鐘測併發／閒置／去重並新增佇列整合測試。
  - 限制說明：`getDefaultFollowupEmailLimiter()` 僅作用於單一 Node.js 程序（`globalThis`），跨執行個體、多程序或重啟後不共用起寄間隔狀態，亦不涵蓋 GAS 端外部直接呼叫；節流依據起寄時間而非上一封回應完成時間。
  - 結果：已通過 `pnpm exec vitest run tests/unit/followup-email.test.ts tests/integration/application-email-queue.test.ts`（2/2 檔，24/24 測試）。累計 patch 存至 `.local/mail051-5.patch`。
- 最終驗證：`pnpm typecheck` 通過；變更 8 份 TS 檔 `pnpm exec eslint` 通過（0 errors、0 warnings）；白名單 `git diff --check` 通過；`pnpm exec vitest run --maxWorkers=2` 通過（42/42 檔，323/323 測試）。預設並行 `pnpm test` 兩次分別為 41/42（321/323，2 項既有 OTP 測試與 tsc/eslint 並行逾時 5069ms/5153ms）與 41/42（322/323，1 項既有 OTP 測試逾時 5036ms）。未真寄信、未連外部服務、未執行 git 寫入或部署；不保證入匣。

## 2027-01-01 mail-051 第 2 輪
已完成：依 r1 REVIEW 僅修正 `src/server/adoption/application-email.ts` 中英 `privacyNote`（移除與稱呼矛盾的「不含個人資料」表述）與 `NEED_INFO` 精簡補件文案及操作指引，並同步更新 `tests/unit/application-email.test.ts`、`tests/integration/application-email.test.ts` 對應斷言（內容行數不變）。驗證：針對性測試 4/4 檔（22/22）、`pnpm typecheck`、8 份變動 TS 檔 `eslint`、白名單 `git diff --check`、全套 `vitest run --maxWorkers=2` 42/42 檔（323/323）皆通過；已更新 `.local/mail051-3.patch`、`mail051-4.patch`（移除過期 `index` 行，`git apply --cached --check` 通過且未更動索引）並重新匯出 `.local/mail051-5.patch`。未執行真寄信、連外、git 寫入或部署。

## 2027-01-01 inbox-053 第 1 輪
已完成：
1. 於 `src/app/me/notifications/NotificationSettings.tsx` 在狀態卡同一段加入條件式（`!isDemo && eligible && mailConfigured`）簡短中英文收信提示（公開寄件信箱 `langdijia.notify@gmail.com`），區分已啟用已驗證、預設啟用未驗證、待驗證三種狀態；沿用 `bodyText`（`overflow-wrap: anywhere`）與 `metaText`，避免未寄就宣稱已寄、避免與 `activeChallenge` 提示重複，亦不遮擋既有成功／錯誤回饋；新增 `tests/unit/notification-settings.test.tsx` 以 `renderToStaticMarkup` + mock actions 測中英、啟用、未驗證、排除條件與去重（7/7）。
2. 於 `tests/integration/application-email.test.ts` 新增獨立整合測試（不修改既有惡意輸入／邊界案例），以自然毛孩名小花、布丁、橘子、奶茶、黑糖與自然會員名（保留 DB 內部識別）逐一實測全部五種狀態（`IN_REVIEW`、`NEED_INFO`、`HOME_VISIT`、`APPROVED`、`REJECTED`）之主旨與內容不含內部測試 ID／審核備註、收件者正確、站內通知一致及去重。
3. 新增精簡繁中 `docs/EMAIL_DELIVERY_CHECK.md` 人工驗收清單與兩張空白匿名紀錄表（7–14 天冷卻期、3–5 名未收過且本人同意之同類補件、避免驗證信污染、其他四狀態分日獨立隱藏案件、先記原始標籤與 Gmail 原因提示再清理、隱私保護、不排程不寄信不保證入匣）。

驗證數字：針對性測試 `2/2` 檔（`15/15`）、變更 3 份 TS/TSX 檔 `eslint`（0 errors, 0 warnings）、`pnpm typecheck` 通過、全套 `pnpm exec vitest run --maxWorkers=2` `43/43` 檔（`331/331`）、`git diff --check` 通過。
限制：僅本機離線模擬測試；未真實寄信、未連線外部服務、未讀 `.env` 或真實個資、未執行瀏覽器渲染量測或 git 寫入／發布／部署；不保證進收件匣。


## 2027-01-01 dimensions-054 第 1 輪
已完成：
1. `src/lib/matching/dimensions.ts`：新增共用五面向（作息與獨處、活動與空間、聲量與環境、整理與照護、家庭相處）型別、嚴格 Zod 快照驗證（含總分／封頂／範圍／`petId`／`fitScore`／`hard` 核對）、匿名雙方快照建構，以及區分「吻合／已知差異／待確認／差異與待確認」的中英依據與對策生成器（注意聲量方向、未知不當不合、不宣稱推測為確定原因、重度過敏不推低敏、貓不建議外出散步）。
2. `src/server/ai/match-scoring.ts`：Furen-omni 第一階段改為匿名索引→固定順序五個 0..20 整數陣列、明確評估準則與 retry prompt；伺服器加總直接排名，硬衝突 45 上限獨立列出；嚴格驗證完整編號/整數/長度/範圍/禁混格式/禁全 0；保留舊單分相容但不虛構分項；快取（`v: 4`）與 in-flight 共享僅保留數值分數與深拷貝五面向陣列（按 `petId` 對應，不共享個人說明）；保留全批失敗回退原規則；第二階段文字流程不變。
3. `src/server/save-match.ts`：將推薦前五名之 `scoreBreakdowns` 直接附加寫入既有 `results` JSON（不經 `explainMatches`，不新增資料表），僅在 `scoringProvider === "llm"` 且具備合法 `dimensionsById` 並與最終 `fitScore` 一致時儲存；規則或舊單分不造假。
4. `src/app/match/result/[id]/ScoreDetails.tsx`、`page.tsx`、`result.css`：於可用推薦卡分數旁新增原生 `<details>`/`<summary>`（「為什麼是 95%？」／「Why 95%?」），呈現五列 `得分/20`、扣分、依據、可能適應問題及建議、五項合計差距與硬衝突封頂原因、非成功機率提醒；沿用既有配色字體與 `:focus-visible` 外框，手機寬度彈性換行避免橫向溢出；壞快照與規則/舊紀錄不顯示。
5. `tests/unit/eight-029.test.ts` 更新精確提示詞／結尾／重試斷言（保留既有保障）；新增 `tests/unit/dimensions.test.tsx` 覆蓋 95 差 5、100、硬衝突（封頂與未超上限）、壞資料/缺項、聲量方向、未知不當不合、快取與並行隔離、混批與舊單分、mock DB `saveMatch` 儲存與規則/舊紀錄忽略及中英 SSR 元件測試。

驗證結果：變更範圍 7 檔 `eslint` 通過（0 errors、0 warnings）、`pnpm typecheck` 通過、`pnpm exec vitest run --maxWorkers=2` 通過（`44/44` 檔，`339/339` 測試）、白名單 `git diff --check` 通過。僅本機離線模擬測試；未真呼叫 AI、未讀秘密、未連外、未執行瀏覽器視覺量測或 git 寫入／發布／部署。

## 2027-01-01 dimensions-054 第 2 輪
已完成：
1. `src/lib/matching/dimensions.ts`：修正五個面向（`routine`、`activity`、`noise`、`care`、`household`）在 `deduction === 0` 分支原本覆蓋 `kind` 並丟棄 `issues` / `suggestions` 的問題，改為保留 `resolveKind(deduction, hasKnownGap, hasUnknown)`、`possibleIssue` 與 `suggestion`，分數維持不變；並更新 `genericDeductionIssue` 中英文表述，明確說明為系統對照檢查方向而非模型回傳的確切原因（保留「未顯示單一確定原因」）。
2. `src/app/match/result/[id]/ScoreDetails.tsx`：移除 `row.deduction > 0 &&` 限制，滿分有已知差異或未知相容性建議皆完整顯示；滿分卻有已知差異時新增提醒註記說明 AI 給 20/20 未扣分、分數維持不變；正常滿分無風險仍不顯示扣分或警示；補充中英文來源說明（AI 提供五項分項分數，依據／可能問題／建議皆由系統依問卷及毛孩紀錄對照產生），並於標籤加註「系統對照」／`(system check)`。
3. `src/app/match/result/[id]/result.css`：將 `.match-copy ul` 收斂為 `.match-copy > section ul`，避免覆寫 `.score-dim-list`；新增 `.score-source-note` 與 `.score-dim-full-warning` 樣式。
4. `tests/unit/dimensions.test.tsx`：新增滿分衝突實際元件 SSR 測試（含 `kids=1` + `childFit=false` 中英、未知相容性 `needs_confirm`、`mixed`、其餘四面向滿分衝突、正常 100/100 無扣分／無警示、中英文來源說明及 `result.css` 選擇器範圍檢查）。

驗證結果：變更範圍 `eslint`（`src/lib/matching/dimensions.ts`、`src/app/match/result/[id]/ScoreDetails.tsx`、`tests/unit/dimensions.test.tsx`）通過（EXIT=0）、`pnpm typecheck` 通過（EXIT=0）、`pnpm exec vitest run --maxWorkers=2` 通過（`44/44` 檔、`340/340` 測試，EXIT=0）、白名單 `git diff --check` 通過（EXIT=0）。僅本機離線模擬測試；未連外、未讀秘密、未真呼叫 AI、未執行瀏覽器渲染量測或 git 寫入／發布／部署。

## 2027-01-02 omni-all-055 第 1 輪
已完成：
1. `src/server/ai/iai.ts`：移除 `parseIaiMatchUserIds` 與 `IAI_MATCH_USER_IDS` 依賴，改為正式站有非空 `IAI_API_KEY` 時所有有效登入會員（`user.id` 非空、無前後空白、不含 `*`／`?`）的配對與重新配對皆優先使用 `Furen-omni` 評分及分析；保留 `NODE_ENV=development`（啟用且不限流）、`test`／其他環境（停用）、缺金鑰及失敗備援、匿名 payload 與領養後 FAQ。`src/server/ai/matching.ts` 既有每人每分鐘 6 次限流與 `src/server/save-match.ts` 評分／分析串接維持不變。
2. `README.md`：更新環境變數表與 `Furen-omni` 正式站啟用說明，註明舊 `IAI_MATCH_USER_IDS` 不再影響啟用並移除填入 `user.id` 白名單指引，保留限流、備援、匿名與 FAQ 說明。
3. `tests/unit/iai.test.ts` 與 `tests/unit/eight-029.test.ts`（保留既有修改）：涵蓋無名單與舊名單外會員兩條路徑、`user.id` 合法性檢查、缺金鑰／無效 ID／非正式與開發環境退回、以及每人每分鐘 6 次獨立限流隔離與重置。

驗證結果：變更範圍 `pnpm exec eslint src/server/ai/iai.ts tests/unit/iai.test.ts tests/unit/eight-029.test.ts` 通過（`EXIT=0`）、`pnpm typecheck` 通過（`EXIT=0`）、`pnpm exec vitest run --maxWorkers=2` 通過（`44/44` 檔，`340/340` 測試）、白名單 `git diff --check` 通過（`EXIT=0`）。僅本機離線模擬測試；未讀秘密、未真呼叫 AI、未執行 git 寫入或部署。

## 2027-01-02 axis-056 第 1 輪
已完成：
1. `src/lib/matching/axis-rubric.ts`（新增）：建立五面向（`routine`、`activity`、`noise`、`care`、`household`）各自獨立的證據與合法分級量尺選項產生器（每選項綁定代碼、整數分數與雙語具體滿分／失分原因，無總分輸入／平均／亂數），嚴格隔離無關面向、中性處理未知資料（不視為不相容）、無幼兒／無寵物不誤扣、活力 4/5 配 15 分鐘以下陪玩明確低分區間（活力 5 最高 9 分、配滿其他四軸最多 89 分 < 90）、聲量方向正確、重度過敏不推低敏、貓建議不含外出散步；提供 `validateAxisBatchChoices` 嚴格驗證代碼並偵測異常整批複製（`uniform_batch_copy`）與無效代碼，允許合理同分且絕不偷偷改分。
2. `src/server/ai/match-scoring.ts`、`src/server/save-match.ts`：批次大小調整為 `SCORE_BATCH_SIZE = 6`，新增 `PRODUCTION_SCORE_OPTIONS`（`batchSize: 6`、`maxConcurrency: 4`、`overallTimeoutMs: 40_000`，與第二階段 60s 合計 100s <= 105s 總時限）。`createIaiScoreProvider` 啟用 `mode: "axis-rubric"`，有限重試 1 次，快取 `v: 5` 深拷貝隔離 `axisChoices`，保留硬衝突 45 上限、匿名、限流、規則備援與舊 mock 相容。`saveMatch` 為前五名持久化 `version: 2` 快照（含綁定 `axisChoices`），規則或舊單分不杜撰。
3. `src/lib/matching/dimensions.ts`、`src/app/match/result/[id]/ScoreDetails.tsx`、`result.css`：支援 `version: 1` 與 `version: 2` 嚴格 Zod 驗證（核對代碼軸序與分數一致），於原生 `<details>` 內清楚區分「AI 選擇原因／AI 滿分原因」與「系統對照依據／建議」，舊 `v1` 紀錄維持原系統對照說明不杜撰，延續網站配色、響應式與鍵盤 focus 樣式。
4. `scripts/test-iai-axis.ts`（新增）、`scripts/test-iai-score.ts`、`tests/unit/axis.test.ts`（新增）、`tests/unit/eight-029.test.ts`、`README.md`：`test-iai-axis.ts` 僅由 `process.env.IAI_API_KEY` 取金鑰、使用正式評分流程關閉快取、固定 6 隻完全合成候選執行基準與五項單變因對照（在家時間、陪玩 45+→15 以下含活力 5、聲量耐受、梳理頻率、幼兒相容），另支援 `--full` 216 隻驗收時間；不印秘密或原始回應，缺金鑰／回退／方向不符皆非零退出。

驗證結果：變更範圍 11 檔 `eslint` 通過（0 errors、0 warnings）、`pnpm typecheck` 通過（`EXIT=0`）、`pnpm exec vitest run --maxWorkers=2` 通過（`45/45` 檔、`351/351` 測試）、`git diff --check` 通過（`EXIT=0`）。未呼叫外部 AI 服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-axis.ts` 與 `--full`。未執行 git 寫入或部署。

## 2027-01-02 axis-056 第 2 輪
已完成：
1. `src/lib/matching/axis-rubric.ts`：依 r1 REVIEW（實測基準回傳 `rules invalid_code`）改用每軸共用簡短選項索引（每隻固定長度 5 的 `0`/`1` 整數陣列 `[r,a,n,c,h]`）。將原本 12 個 3 選項分支收斂為前 2 個真實相異選項（所有 38 個分支均嚴格為 2 項且代碼、分數、中英文理由皆有差異，無過期扣分文字），移除提示詞中的 `[硬衝突]` 全局標記與個別選項代碼（減少跨隻漂移，伺服器加總後仍獨立套用 45 分上限），重寫 `validateAxisBatchChoices` 嚴格檢查長度 5 整數陣列與索引邊界（`invalid_shape` / `invalid_index` / `all_zero` / `uniform_batch_copy`，絕不修正無效值、錯誤細節不回顯原始字串），保留並對照回真實代碼與中英文理由供 `version: 2` 儲存。
2. `src/server/ai/match-scoring.ts`：快取鍵升為 `v: 6` 隔離舊格式，更新 `strictRubric` 的驗證與 JSON 解析重試提示為長度 5 的 `0`/`1` 索引陣列，保留既有驗證、異常重試、深拷貝快取、`version: 1`/`2` 舊資料相容。
3. `scripts/test-iai-axis.ts`、`scripts/test-iai-score.ts`、`README.md`：實測腳本直接使用 `PRODUCTION_SCORE_OPTIONS`（關閉快取）並以白名單 `safeErrorCategory` 輸出安全錯誤分類（不印原文或秘密），保留基準與五項單變因對照及 `--full` 216 隻驗收；同步更新 `README.md` 說明。
4. `tests/unit/axis.test.ts`、`tests/unit/eight-029.test.ts`：更新模擬回覆為索引陣列，新增全分支皆嚴格 2 項相異選項且隱藏 `[硬衝突]`、索引越界／浮點／字串／舊物件／缺項皆拒收且不回顯原文、`invalid_index` 安全錯誤分類退出碼非 0 等測試。

驗證結果：變更 6 份 TS/TSX 檔 `pnpm exec eslint` 通過（`EXIT=0`）、`pnpm typecheck` 通過（`EXIT=0`）、`pnpm exec vitest run --maxWorkers=2` 通過（`45/45` 檔、`352/352` 測試，`EXIT=0`）、`git diff --check` 通過（`EXIT=0`）。未呼叫外部 AI 服務，真實 API 實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-axis.ts` 與 `--full`。未執行 git 寫入或部署。

## 2027-01-02 axis-056 第 3 輪
已完成：
1. `src/lib/matching/axis-rubric.ts`：依 r2 REVIEW 移除合併五軸中間版代碼（`axisRubricSystemPrompt`、`buildAxisBatchSystemPrompt`、`buildAxisBatchUserContent`、`validateAxisBatchChoices`、`AXIS_SHORT_*`），改為五面向各自獨立的 `SINGLE_AXIS_SYSTEM_PROMPTS`、`buildSingleAxisSystemPrompt`、`buildSingleAxisUserContent`、`computeAxisRubricItemKey`（SHA-256 含 `axis`/`signature`/`evidence`/`options` 全部實際欄位）、`validateSingleAxisBatchChoices`（簡潔索引 `{"0":0,"1":1}`、嚴格整數邊界、不回顯原文、允許同證據與跨證據合理選同分）。補齊 `routine`（`stage`/`sleep`）、`activity`（`out`）、`care`（`patience`）的 `signature` 與證據一致性；移除所有無證據虛構扣分因素（訪客、門鈴、剪指甲、環境豐富化、任意磨合／緩衝），完整已知且無衝突時直接提供滿分 `20` 選項，較低分嚴格依據實際條件或未知欄位，模型同時看到選項分數與完整具體理由；無幼兒／無其他動物時正確不構成衝突。
2. `src/server/ai/match-scoring.ts`：正式 Furen（`mode: "axis-rubric"`）物理拆為五個獨立面向呼叫，抽出共用 `buildSingleAxisBatchPlan`（忽略排名與全局硬衝突標記、每軸去重與 ASCII 穩定排序、每批最多 6 組唯一證據）；單軸並發上限 4、共用總時限 40s、有限重試 1 次、fail closed。新增單軸項目 TTL/LRU 快取（`v: 7`，深拷貝隔離）與單軸批次 in-flight 共享；`clearMatchScoreCache` 一併清除；保留既有舊版相容路徑。
3. `src/lib/matching/dimensions.ts`、`src/app/match/result/[id]/ScoreDetails.tsx`：移除 `dimensions.ts` 中扣分備註／回退建議的門鈴、剪指甲、陌生訪客字樣；`ScoreDetails` 中英文明示分數級距由 AI 依該面向獨立證據選取，級距對應文字理由由系統依量尺呈現。
4. `scripts/test-iai-axis.ts`、`scripts/test-iai-score.ts`、`README.md`：請求上限適應分軸去重批次（由 `buildSingleAxisBatchPlan` 計算 ×2）；`test-iai-axis.ts` 強制檢查每個對照焦點目標下降、焦點非目標最大漂移為 0，且全部 6 隻非目標漂移皆為 0（否則以安全分類 `non_target_drift` 非零退出），`--full` 印出總分分布、全 18 隻數、推薦前 5 五項；同步更新 `README.md`。
5. `tests/unit/axis.test.ts`、`tests/unit/eight-029.test.ts`：更新並擴充物理隔離與 byte-for-byte 不漂移、去重與穩定排序、單軸快取命中與深拷貝隔離、禁虛構扣分因素矩陣、單軸嚴格驗證與允許合理全 `0`、`non_target_drift`／`invalid_index`／`fallback`、`--full` 分布／全 18 隻數／前 5 五項及 `ScoreDetails` 雙語展示測試。

驗證結果：變更 8 份 TS/TSX 檔 `pnpm exec eslint` 通過（0 errors、0 warnings，`EXIT=0`）、`pnpm typecheck` 通過（`EXIT=0`）、`pnpm exec vitest run --maxWorkers=2` 通過（`45/45` 檔、`352/352` 測試，`EXIT=0`）、`git diff --check` 通過（`EXIT=0`）。禁止自行呼叫外部服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-axis.ts` 與 `--full`。未執行 git 寫入或部署。

## 2027-01-02 axis-056 第 4 輪
已完成：
1. `src/lib/matching/axis-rubric.ts`：保留五面向物理隔離呼叫與獨立證據／選項（`computeAxisRubricItemKey` 升為 `v: 3`，`care` 納入 `shed` 欄位），改由模型直接回傳該軸合法整數分數（`{"0":20,"1":18}`，移除 `0=` 索引格式與無條件「優先選滿分」提示詞）；明確區分 `20`（條件充分且有餘裕）、`18–19`（接近條件界線或具體資料限制如級距／下限／未填欄位，不虛構衝突、不刻意拉開差異）及更低分（實際落差／風險）。補齊全部 6 個原本單一 `20` 分選項分支為至少 2 個不同整數分數（`20` 與 `19`/`18`）；`validateSingleAxisBatchChoices` 嚴格比對候選量尺（拒收索引或未列分數回 `invalid_score`、不回顯原文），並保留不合理跨層級同分偵測（`uniform_batch_copy`）與合法同分允許。
2. `src/server/ai/match-scoring.ts`：單軸快取鍵與批次 in-flight 鍵升為 `v: 8`，重試提示詞改為合法整數分數格式（`{"0":20,"1":18}`），保留物理隔離、去重、穩定排序、並發 4、總時限 40s 與 fail closed。
3. `src/app/match/result/[id]/ScoreDetails.tsx`：精簡理由文字、移除內部代碼（`RF1` 等）與重複說明，僅於上方標示一處「AI 依各項量尺評分，系統呈現對應理由。」／`"AI scores each dimension against its rubric; the system displays the matching reason."`，每項改標「給分理由：」／「扣分理由：」（英文 `Score reason:` / `Deduction reason:`），保留 `v1` 舊資料誠實說明。
4. `scripts/test-iai-axis.ts`、`scripts/test-iai-score.ts`、`README.md`：安全錯誤分類補齊 `invalid_score`、`uniform_batch_copy`、`invalid_scenario_flags`；新增 `buildAxisScenarioAnswers` 支援 `--full --typical` 與 `--full --short` 合成情境（沿用 `AXIS_BASE_ANSWERS` 覆寫指定 11 欄、移除 `careCheckup`/`skill1`/`skill2`/`skill4`/`skill5`），拒絕無效旗標組合，保留寬鬆 `--full` 與全 6 隻對照，增印 `全20隻數`；同步更新 `README.md`。
5. `tests/unit/axis.test.ts`、`tests/unit/eight-029.test.ts`：更新模擬回覆為直接分數格式，驗證全矩陣皆 `>=2` 相異整數分數且每項具非空相異理由、無虛構扣分因素與無條件滿分偏好、拒收索引與未列分數、`uniform_batch_copy` 偵測與合法同分允許、`ScoreDetails` 雙語隱藏代碼與「給分／扣分理由」、`--full --typical`／`--full --short` 與無效旗標拒絕。

驗證結果：變更 7 份 TS/TSX 檔 `pnpm exec eslint` 通過（`ESLINT=0`）、`pnpm typecheck` 通過（`TYPECHECK=0`）、`git diff --check` 通過（`DIFFCHECK=0`，僅 Windows LF→CRLF 提示）、`pnpm exec vitest run --maxWorkers=2` 通過（`45/45` 檔、`353/353` 測試，`VITEST=0`）。未呼叫外部 AI 服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-axis.ts` 及 `--full`／`--full --typical`／`--full --short`。未執行 git 寫入或部署。

## 2027-01-02 play-057 第 1 輪
已完成：
1. `src/lib/matching/axis-rubric.ts`（`computeAxisRubricItemKey` 升為 `v: 4`）：
   - AC1：重構 `buildActivityRubric` 為 `resolveActivityPlayTier` + 獨立 `independentPenalty`（空間/體型/電梯/運動/戶外/租屋與缺值，上限 9，與 `play` 無關），數學保證所有組合含最壞 AI 選擇皆滿足 `max(短) <= min(中)` 且 `max(中) <= min(長)`，維持活力 5 短 `<= 9`、活力 4 短 `<= 10`，低活力（1/2）每階僅差 1 分，短陪玩不消除其他限制，缺值不自動滿分；五軸完全獨立。
   - AC2：依真實條件分層五面向（滿分須充分正面依據，區分剛好達標、餘裕、高需求、證據未知與每月外宿；`routine` 納入 `ind`/`work`/`stage`/`skill4`/`trips`；`noise` 區分聲量 1–5 與零餘裕 `petNoise=5` `[17,15]`；`care` 納入 `clean`/`shed`/`money`/`patience`/`specialNeeds` 且將 `skill2`/`careCheckup` `undefined` 誠實標為待確認；`household` 不因無幼兒扣兒童不相容、未知不視為不相容並誠實處理 `skill5` `undefined`）。離線模擬 216 隻合成毛孩：寬鬆 `base` 全 20 由 `85/216` 降至 `0/216`、總分數由 `4` 增至 `7`（`typical` 長 `12`／中 `15`／短 `18` 種），四輪批次皆為 `15` 批。`validateSingleAxisBatchChoices` 將 `n >= 4` 的 `uniform_batch_copy` 門檻由 `2` 調整為 `3` 並驗證四輪所有批次合法共選皆零誤判。
2. `src/lib/matching/engine.ts`：移除陪玩充裕倒扣（`play === 2 && out === 1` 與 `p.energy < targetEnergy - 1.5`），陪玩為可用時間上限，`p.energy <= targetEnergy` 一律 `actFit = 1`。
3. `src/lib/matching/rotation.ts`、`src/server/save-match.ts`、`src/server/ai/match-scoring.ts`（單軸快取鍵升為 `v: 9`）：`selectMatchBatch` 新增確定性 `pickWithDiverseTies`，於同總分邊界群組優先挑選不同 `dimensionSignature`（不降排名、兼容原輪替、真正同條件可同分），`saveMatch` 移除暫存 `dimensionSignature` 不寫入 `results` 或傳入 `explainMatches`。
4. `scripts/test-iai-play.ts`（新增）、`README.md`：以 `buildFullAxisCandidates(216)` 跑寬鬆 `base` 與 `typical` 長／中／短（`play=2/1/0`）四輪（關閉快取、`PRODUCTION_SCORE_OPTIONS`、預先計算 `requestCap`），逐 ID 比較每段總分升降、活動反升數、其他四項漂移數、全 20 隻數、不同總分數與推薦前 5 五項；缺金鑰、備援、反升、漂移與超預算皆非零退出且不印秘密。
5. `tests/unit/play-stability.test.ts`（新增）、`tests/unit/axis.test.ts`、`tests/unit/matching.test.ts`：窮舉驗證 25,920 組合之單調性（含最壞 AI 選擇）、獨立限制疊加、缺值不滿分、規則引擎單調性、216 隻分層與零誤判、同分多樣化輪替、`test-iai-play.ts` 離線情境（缺金鑰、正常 4 輪、非目標漂移、備援、活動反升）。

驗證結果：變更 9 份 TS 檔 `pnpm exec eslint` 通過（`ESLINT=0`）、`pnpm typecheck` 通過（`TYPECHECK=0`）、白名單 `git diff --check` 通過（`DIFFCHECK=0`，僅 Windows LF→CRLF 提示）、`pnpm exec vitest run --maxWorkers=2` 通過（`46/46` 檔、`363/363` 測試）。禁止自行呼叫外部服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-play.ts`。未執行 git 寫入或部署。

## 2027-01-02 play-057 第 2 輪
已完成：
1. 保留 r1 AC1 單調量尺與所有測試；將 `src/lib/matching/axis-rubric.ts` 的 `const lo = rawHi > rawLo ? rawLo : rawLo;` 簡化為 `const lo = rawLo;`，並新增極端低分邊界（`energy=5, play=0`, `independentPenalty=9` -> `[1, 0]` 且對 `play=1` 單調）驗證。
2. `src/lib/matching/rotation.ts`（修正 AC2）：新增 `MAX_COMPARISON_SCORE_DIFF = 3`、`MIN_COMPARISON_FIT_SCORE = 70`、`diversityComparisonCount` 選填欄位（舊 `comparisonAdded` 用途不變）與 `applyDiversityComparisons`。僅在 AI 具五項簽名且有 5 名非硬衝突候選、原前五至少四名同分時觸發：保留原前三與原本不同分項（亦保護輪替未看項），最多置換 2 個重複席位為原始分數差 1..3 分內、不低於安全門檻 70、分項與總分不同之合適毛孩（優先挑選與前五總分皆不同者）；不選硬衝突、不推翻輪替未看優先與前輪排除、不改動原分與完整排行榜。`parseRotationMeta` 嚴格解析 `0..2` 整數，無效值略過且相容舊紀錄。
3. `src/app/match/result/[id]/page.tsx`：延續既有 `<p className="match-empty-notice" role="status">`，僅於 `(rotation?.diversityComparisonCount ?? 0) > 0` 時明示中英原因、名額、3 分範圍與完整原始排序可於「所有配對結果」／`"All match results"` 查看；保留舊 `comparisonAdded` 提示。
4. `scripts/test-iai-play.ts`、`scripts/test-iai-axis.ts`、`scripts/test-iai-score.ts`、`README.md`：顯示原始前 5 與推薦前 5 對照及 `diversityComparisonCount`，保留原測試與模型呼叫上限。
5. `tests/unit/play-stability.test.ts`、`tests/unit/dimensions.test.tsx`（AC3 回歸）：補齊前 5 全同、4 同（含 `[98,95x4]`、`[95x4,93]`、`[95(A)x4,95(B)]`）、真平手無替代、>3 分與低於 70 安全門檻、非 AI、硬衝突、輪替未看優先與前輪排除、`saveMatch` 實際保存（保留原分與完整 `allRankings`、無 `dimensionSignature` 外洩）及舊版 `parseRotationMeta` 與結果頁條件文案驗證；因 Windows 雙 worker 負載下 AC1 25,920 組合窮舉約 24.8s，僅將該單測 timeout 由 `20_000` 調為 `45_000`（未更動組合數與斷言）。

驗證結果：變更 8 份 TS/TSX 檔 `pnpm exec eslint` 通過（`ESLINT=0`）、`pnpm typecheck` 通過（`TYPECHECK=0`）、`pnpm exec vitest run --maxWorkers=2` 通過（`46/46` 檔、`370/370` 測試，`VITEST=0`）、`git diff --check` 通過（`DIFFCHECK=0`，僅 Windows LF→CRLF 提示）。禁止自行呼叫外部服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-play.ts`。未執行 git 寫入或部署。

## 2027-01-02 ordinal-058 第 1 輪
已完成：
1. `src/lib/matching/ordered-rubric.ts`（新增）：盤點 `src/features/forms/lifestyle.ts` 11 項有序欄位（`hours`、`trips` 反向、`exercise`、`play`、`area`、`groom`、`patience`、`noise`、`shed`、`money` 僅明確金額且 `"0"` 規劃中視為未知、`allergy` 反向），提供 `ORDINAL_LIFESTYLE_SPECS`、`getAdjacentOrdinalPairs`、`readExplicitMoneyIndex`、`toSpreadOneRange` 與 `satisfiesWorstCaseMonotonicity`。
2. `src/lib/matching/axis-rubric.ts`（`computeAxisRubricItemKey` 升為 `v: 5`）：重構 `routine`、`activity`、`noise`、`care` 四軸為獨立可加總、等價證據共用同一組 `signature`/`evidence`/快取鍵、非重疊 `spread=1` 區間（`[hi, hi-1]`），並針對極端 0 分邊界提供正規化地板（`A:FLOOR`、`C:FLOOR`、`C:A1F`、`C:A2F`、`C:A2C`）防止 0 分夾限或過敏嚴重度碰撞破壞單調；`money=0`（規劃中）嚴格視為未知不當衝突，修復 `groom` 低需求（如小島丸 `grooming=1, trainability=1` 在 `groom=0/1/2` 產生完全相同量尺與快取鍵）、`area`/`exercise` 重疊、`noise` `diff>=3` 未正規化及 `sleep=0` 邊界重疊；保留硬衝突 45 上限、原陪玩上限、5 軸物理獨立、所有過敏／高需求與缺值警示，並讓 `validateSingleAxisBatchChoices` 在量尺本身合法僅含 `[0]` 時不誤判 `all_zero`。
3. `src/lib/matching/engine.ts`、`src/lib/matching/dimensions.ts`、`src/server/ai/match-scoring.ts`（`buildAxisItemCacheKey`/`buildAxisBatchFlightKey` 升為 `v: 10`、`buildCacheKey` 升為 `v: 7`）：修復規則引擎 `compFit` 充裕倒扣（`p.independence >= targetIndependence` 一律為 `1`）與 `money=0` 誤當最低預算問題；`dimensions.ts` 將 `money=0` 標為待確認。
4. `scripts/test-iai-ordinal.ts`（新增）、`README.md`：以 `typical` 短陪玩基準與 216 隻合成候選（僅共用本次執行內未變軸快取與 `requestCap` 安全上限）先測 `groom` `2→1→0`，再逐一比較其餘 10 項有序欄位全相鄰級距，輸出總分升平降、目標軸反升、非目標漂移、請求數與耗時；反升／漂移／規則備援／缺金鑰皆非 0 退出且不洩漏秘密；保持 `test-iai-axis.ts` 與 `test-iai-play.ts` 可用；README 補齊實際保證與限制。
5. `tests/unit/ordinal.test.ts`（新增）、`tests/unit/axis.test.ts`：覆蓋 11 欄清點、小島丸等價快取鍵、`money=0` 未知行為、全相鄰組合最壞 AI 選分與規則引擎 216 隻單調性、其他四軸不變、過敏／缺值警示、`[0]` 合法驗證與 `test-iai-ordinal.ts` 離線情境（缺金鑰、通過、規則備援、目標軸反升、非目標漂移）；同步調整 `axis.test.ts` 兩處配合新 `spread=1` 及穩定選分之測試資料（保留原斷言意圖）。

驗證結果：變更 8 份 TS 檔 `pnpm exec eslint` 通過（`ESLINT=0`）、`pnpm typecheck` 通過（`TYPECHECK=0`）、白名單 `git diff --check` 通過（`DIFFCHECK=0`，僅 Windows LF→CRLF 提示）、`pnpm exec vitest run --maxWorkers=2` 通過（`47/47` 檔、`379/379` 測試，`VITEST=0`）。禁止自行呼叫外部服務，實測交由 Codex 執行 `node --env-file=.env.local --import tsx scripts/test-iai-ordinal.ts`。未執行 git 寫入或部署。
