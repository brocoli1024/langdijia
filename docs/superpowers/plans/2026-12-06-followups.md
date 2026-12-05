# 近況月報、Excel 與提醒 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal** — 讓收容所依月份檢視回報、下載相同資料並安全提醒領養人。

**Architecture** — 沿用 AdoptionFollowup、旅程所屬機構與小時排程。畫面與匯出共用查詢，提醒由單一交易處理。

**Tech Stack** — Next.js App Router、嚴格 TypeScript、Prisma SQLite、Zod、Vitest、Playwright。

**Spec** — [已確認規格](../specs/2026-12-06-followups-sponsorship-design.md)

## Global Constraints

依序執行近況月報、企業認購。每階段先更新 docs/PROGRESS.md，閱讀本機 Next.js 對應指南與指定設計技能。繁中預設、英文同步，保留使用者原文、鍵盤操作與減少動態效果。UTC 儲存，台北時間判斷月份與期限。不得信任前端傳入的機構或角色，不提交機密、真實資料或資料庫。

每項先以 npm test -- <測試路徑> 執行 Vitest，瀏覽器案例以 npx playwright test <測試路徑> 執行。使用獨立測試庫。關卡為 npm run lint、npm run typecheck、npm test 全通過，提交只包含該項相關檔案。完成後另跑 npm run build、兩種語言及 320、390、768、1440px 驗收，記錄結果。資料庫變更使用 prisma migrate deploy，禁止對現有資料執行 db:reset。

## Review Focus

- 台北月界與跨年
- 提前繳交與空分母
- 跨機構偽造識別碼
- 試算表公式與敏感資訊
- 排程和人工同時提醒

## 檔案分工與執行順序

### 1. 月份與統計

涉及 src/lib/followup-report.ts、src/server/followup-report.ts。

- [ ] 在 `tests/integration/followup-report.test.ts` 新增失敗案例。12 月 31 日 16:00 UTC 歸台北次年 1 月。建立兩所、提前交、跨月補交及空月份。驗證到期兩筆交一筆為 50%，未到期不入分母，空值顯示無到期紀錄。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。getReport(actor, filters, now) → {rows, totals, wellbeing, asOf}。驗證 YYYY-MM 或 all、狀態及近況，預設台北當月。由登入角色推導 journey.shelterId，只選安全欄位。半開區間依 dueAt，已交按 submittedAt 與期限判斷準時或補交。摘要與明細使用同批篩選結果。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「月份與統計」提交。

### 2. 雙語統計表

涉及 src/app/shelter/followups/page.tsx、src/features/followups/FollowupPage.tsx、src/features/followups/ReportTable.tsx、src/features/followups/followups.css、messages/followups.{zh-TW,en}.json。

- [ ] 在 `tests/e2e/followup-report.spec.ts` 新增失敗案例。切換前後月、全部、逾期、需要協助與無結果。重新整理保留條件。確認領養人看不到機構報表。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。以 GET 查詢驅動 getReport。顯示規格所有指標、分類與明細，連到原回報卡。標示台北時間、分母及篩選範圍。手機提供有標題的可捲動表格，保留鍵盤焦點、文字狀態及既有相簿。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「雙語統計表」提交。

### 3. 下載 Excel

涉及 src/server/followup-workbook.ts、src/app/shelter/followups/export/route.ts、src/features/followups/ReportTable.tsx、package.json 與兩份鎖檔。

- [ ] 在 `tests/integration/followup-export.test.ts` 新增失敗案例。重新讀取 xlsx 驗證兩工作表、跨頁總數、日期、百分比、空表、雙語及以 = + - @ 開頭的純文字。未登入及其他機構不可取得資料。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。Node 路由重新驗證 staff 與相同篩選。用伺服器端 ExcelJS 實作 buildWorkbook(report,locale)，只輸出允許欄位。台北本地日期儲存為 Excel 日期，凍結表頭、篩選、欄寬與換行。回傳正確 MIME、附件檔名、private/no-store。禁止公式、私人備註、聯絡資料及照片。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「下載 Excel」提交。

### 4. 提醒紀錄與併發控制

涉及 prisma/schema.prisma、prisma/migrations/202612060001_followup_reminders/migration.sql、src/server/followups.ts。

- [ ] 在 `tests/integration/followups.test.ts` 新增失敗案例。在舊資料副本套用遷移，確認 remindedAt 保留。驗證越權、無帳號、未到期、已交、23:59 冷卻、滿 24 小時、同時重送及郵件失敗。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。新增 FollowupReminder，保存期別外鍵、來源、時間與可空操作人，索引回報及時間。舊提醒以 legacy 記錄。remind(actor,id,now) 與排程共用交易，排程僅首次，手動需本所且達冷卻。條件更新成功才寫通知、歷程、稽核。交易後沿用模擬郵件，失敗保留站內通知。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「提醒紀錄與併發控制」提交。

### 5. 提醒操作與驗收

涉及 src/features/followups/actions.ts、src/features/followups/ReportTable.tsx、src/app/me/page.tsx、src/lib/notice-display.ts、README.md。

- [ ] 在 `tests/e2e/followup-reminder.spec.ts` 新增失敗案例。職員按提醒，領養人收到可開啟對應期別的通知。重新整理不重送。已回報不可再提醒，切換語言仍保留連結。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。新增 remindOwner(form)，驗證 id、權限及篩選，完成後回原月份並顯示結果、最近提醒及下次可發時間。通知使用站內安全路徑。說明服務休眠及模擬郵件限制。手動打開中英文試算表核對資料與版面。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「提醒操作與驗收」提交。

## 上線前

目前 render.yaml 使用本機儲存，未宣告持久磁碟。核對實際服務設定、資料備份及金鑰再決定遷移方式。Docker 建置用的示範庫不可覆蓋既有資料。先備份並驗證可還原，再遷移及啟動。失敗時停止寫入，還原配套資料、金鑰與程式。未確認持久化時只作示範，勿承諾資料永久保存或準時寄信。實作不含直接發布。
