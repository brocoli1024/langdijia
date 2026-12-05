# 企業物資認購 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal** — 以實物需求、認購及收貨追蹤取代主要捐款入口。

**Architecture** — 新增獨立需求及認購資料，不轉換舊款項。所有寫入由服務層驗證角色、狀態與數量。

**Tech Stack** — Next.js App Router、嚴格 TypeScript、Prisma SQLite、Zod、Vitest、Playwright。

**Spec** — [已確認規格](../specs/2026-12-06-followups-sponsorship-design.md)

## Global Constraints

依序執行近況月報、企業認購。每階段先更新 docs/PROGRESS.md，閱讀本機 Next.js 對應指南與指定設計技能。繁中預設、英文同步，保留使用者原文、鍵盤操作與減少動態效果。UTC 儲存，台北時間判斷月份與期限。不得信任前端傳入的機構或角色，不提交機密、真實資料或資料庫。

每項先以 npm test -- <測試路徑> 執行 Vitest，瀏覽器案例以 npx playwright test <測試路徑> 執行。使用獨立測試庫。關卡為 npm run lint、npm run typecheck、npm test 全通過，提交只包含該項相關檔案。完成後另跑 npm run build、兩種語言及 320、390、768、1440px 驗收，記錄結果。資料庫變更使用 prisma migrate deploy，禁止對現有資料執行 db:reset。

## Review Focus

- 同時認購最後一件
- 重送表單
- 午夜截止及取消釋量
- 聯絡資訊外洩
- 歷史收據與舊連結

## 檔案分工與執行順序

### 1. 新增資料並保留歷史

涉及 prisma/schema.prisma、prisma/migrations/202612060002_sponsorship/migration.sql、prisma/seed.ts。

- [ ] 在 `tests/integration/sponsorship-migration.test.ts` 新增失敗案例。於暫存資料庫建立舊捐款及收據，套用遷移後逐筆核對。測試空庫與多機構資料。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。SupplyNeed 保存機構、品項、類別、規格、單位、需求量、用途、截止時間、交付說明、狀態與版本。SupplyPledge 保存需求、會員、企業、公開同意、加密聯絡資料、數量、狀態、取消原因與時間。會員及請求鍵唯一，依機構、需求、會員與狀態建索引。加非負與正數約束。僅示範環境建立虛構物資。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「新增資料並保留歷史」提交。

### 2. 需求管理

涉及 src/server/supply-needs.ts、src/app/shelter/supplies/page.tsx、src/app/shelter/supplies/actions.ts、src/app/shelter/page.tsx。

- [ ] 在 `tests/integration/supply-needs.test.ts` 新增失敗案例。驗證他所無法讀寫、零及小數拒絕、已有認購不能下修低於承諾量、台北截止日最後一秒仍可認購。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。saveNeed(actor,input) 與 closeNeed(actor,id) 由 staff 推導機構。Zod 驗證文字長度、類別、正整數及截止日。草稿、發布、關閉分離，截止以次日台北零時排除。已認購後鎖定品項與單位，保留交付承諾。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「需求管理」提交。

### 3. 認購、取消與收貨

涉及 src/server/supply-pledges.ts、src/server/adoption/private-data.ts（沿用加密）、src/server/adoption/mail.ts（沿用通知）。

- [ ] 在 `tests/integration/supply-pledges.test.ts` 新增失敗案例。兩人搶最後一件只成功一次。重送同鍵不重複，取消釋量，已寄出會員不可取消，職員取消須理由。重複收貨與越權失敗。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。reserve(actor,input) 及 transition(actor,id,action,reason?) 在交易內先依版本條件取得需求寫入權，重算非取消總量，再寫入。衝突重新讀取並有限重試。承諾含 RESERVED、SHIPPED、RECEIVED，整筆收貨，關閉仍可履約。通知雙方及稽核與狀態同交易，禁止記錄聯絡內容。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「認購、取消與收貨」提交。

### 4. 公開認購與個人進度

涉及 src/app/sponsorship/page.tsx、src/app/sponsorship/[id]/page.tsx、src/app/sponsorship/actions.ts、src/app/me/sponsorships/page.tsx、src/app/shelter/supplies/page.tsx、messages/sponsorship.{zh-TW,en}.json。

- [ ] 在 `tests/e2e/sponsorship.spec.ts` 新增失敗案例。訪客篩選、會員提交及標記寄出、本所確認、他所拒絕。檢查 HTML 和回傳資料不含私人欄位。測試額滿、空結果、鍵盤及手機。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。公開僅列發布需求，可依機構、類別及可認購狀態篩選。每項分列目標、承諾、收貨、剩餘及單位。登入後確認企業、數量、聯絡及交付，公開名稱預設關閉。會員僅見自己的明細，職員僅見本所。明示示範、無扣款及分批分單。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「公開認購與個人進度」提交。

### 5. 替換入口及部署演練

涉及 src/app/layout.tsx、src/app/page.tsx、src/app/me/page.tsx、src/app/pets/[id]/page.tsx、src/app/donate/page.tsx、messages/{zh-TW,en}.json、README.md、docs/PRIVACY.md。

- [ ] 在 `tests/e2e/sponsorship-navigation.spec.ts` 新增失敗案例。中英文桌機及手機主要入口皆到企業認購。回訪舊捐款、資金流向、收據與權限檢查仍有效。
- [ ] 單獨執行案例，確認因缺少預期功能而失敗。
- [ ] 實作介面與行為。搜尋所有 /donate 引用，區分歷史付款及新認購入口。英文完整標題 Corporate Sponsorship，窄導覽可用 Sponsor。記錄資料保留、加密金鑰備份、遷移與復原步驟。用副本演練升級及重啟，確認資料仍在。
- [ ] 重跑該檔，核對上述斷言全部通過，檢查跨機構隔離與雙語顯示。
- [ ] 執行共用關卡，更新進度並以「替換入口及部署演練」提交。

## 上線前

目前 render.yaml 使用本機儲存，未宣告持久磁碟。核對實際服務設定、資料備份及金鑰再決定遷移方式。Docker 建置用的示範庫不可覆蓋既有資料。先備份並驗證可還原，再遷移及啟動。失敗時停止寫入，還原配套資料、金鑰與程式。未確認持久化時只作示範，勿承諾資料永久保存或準時寄信。實作不含直接發布。
