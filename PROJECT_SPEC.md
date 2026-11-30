# 寵物領養交友網站 — Codex 完整專案提示詞

Nov 27, 2026 · @xiaojay

## 使用說明（給你看的，不用貼給 Codex）

第 1 節到第 14 節是要貼給 Codex 的提示詞本體；這一節是給你的說明。

### 怎麼用

1. 把第 1–14 節整份複製給 Codex；或用文件的「匯出 → Markdown」存成 `PROJECT_SPEC.md`，放進空資料夾。
2. 對 Codex 說：「請閱讀 PROJECT\_SPEC.md，依第 13 節的里程碑從 M0 開始實作，每個里程碑跑完測試後 commit。」
3. 提示詞很長，Codex 可能做到一半用完上下文。這時說「繼續」，它會讀 `docs/PROGRESS.md` 接著做。

### 我替你補上或調整的決策

想改的話，直接在對應章節修改。

| 你的想法 | 我的處理 | 原因 |
| --- | --- | --- |
| 大數據演算法 | 改成可落地的混合式推薦（內容式 + 協同過濾 + 探索 + 多樣性），種子資料用合成使用者並標示 | 新網站一開始沒有真實大數據；假裝有會誤導使用者與你 |
| 審核家庭環境、判斷是否適合 | 規則計分只給審核員參考，不自動核准或拒絕；排除性別、婚姻、收入金額等欄位 | 避免歧視與誤判，也降低法律與名譽風險 |
| AI 分析最適合的寵物 | 規則引擎算分，LLM 只負責解釋與微調；沒有金鑰時退回規則版 | 結果可重現、可測試，也不會因 AI 幻覺推薦不存在的毛孩 |
| 募捐與指定捐贈 | 金流用 mock；指定的動物被領養後，款項轉入收容所的動物基金 | 見下方「上線前須注意」 |
| 飼料積分 | 虛擬點數，不能換現金；換真實飼料需贊助商，預設關閉 | 避免使用者以為做任務就有真飼料 |
| AI 貓咪切菜影片 | 交付製作包、站內備援動畫、可抽換的播放頁 | Codex 無法產出影片檔，你要用影片生成工具另外製作 |

### 上線前須注意

- **募款**：在台灣，公益性質的公開募款原則上要由勸募團體向主管機關申請許可（[公益勸募條例第 7 條](https://laws.gov.taipei/law/LawSearch/LawPrint/FL039208?type=0)）。網站本身不應自己收款，建議與合法立案的收容所或協會合作，由對方收款並開收據。細節請先向主管機關或律師確認（我不是律師）。
- **個資**：領養表單含聯絡方式與居住資訊，正式上線前需要隱私權政策、同意流程與資安檢視。
- **真實寵物資料**：提示詞使用虛構資料。日後要接真實資料，需與收容所合作取得授權。
- **影片**：用 `docs/promo/prompts.md` 的提示詞在你選的影片生成工具產生，並標示「AI 生成」。

## 1. 角色與目標

**以下整份是給 Codex 的指令。** 請完整讀完後直接開始實作；遇到不確定的地方自行做合理決定，並記錄在 `docs/ASSUMPTIONS.md`，不要停下來問我。

你是一位資深全端工程師兼產品設計師。請在目前的空資料夾中，從零建立一個**完整、可執行、可測試**的網站專案。

- **專案名稱（暫定）**：毛孩緣 PawMatch
- **一句話描述**：像交友軟體一樣左滑／右滑認識待領養的貓與狗；系統從滑卡行為學習使用者喜歡的外型（毛色、品種、體型、年齡、個性）並推薦相似的毛孩；真的要領養時，用表單與家庭環境審核評估是否適合；無法領養的人可以募捐，或用任務為毛孩賺飼料積分。
- **主要使用者與語言**：以台灣使用者為主，介面預設繁體中文（zh-TW），保留英文（en）切換。

### 六大功能（專案範圍）

1. 寵物滑卡 + 偏好推薦演算法（第 5 節）
2. 領養申請表單 + 家庭環境審核（第 6 節）
3. 生活習慣問卷 + AI 配對最適合的寵物（第 7 節）
4. 募捐管道，可指定捐贈給某隻動物（第 8 節）
5. 完成任務與小遊戲，為寵物賺取飼料積分（第 9 節）
6. 「AI 貓咪切菜」宣傳影片與播放頁（第 10 節）

### 產品價值觀（影響所有文案與決策）

- **領養代替購買**：全站不使用「購買、商品、下單」等字眼。
- **動物福祉優先**：審核的目的是替每隻動物找到最合適的家，不是刁難使用者；語氣友善、不說教。
- **AI 只輔助、不裁決**：任何會影響領養結果的判斷，最終都由收容所人員決定，並且可以被解釋。
- **誠實**：示範資料、模擬付款、虛擬積分都要在畫面上明確標示，不得讓人誤以為是真的。

### 工作原則

1. 先在專案根目錄建立 `AGENTS.md`，寫入技術規範、常用指令與本檔重點，之後每個里程碑都遵守它。
2. **零金鑰可運行**：LLM、金流、Email、檔案儲存、影片都以 adapter 介面包裝，預設使用 mock／規則版實作；有金鑰時才切換真實服務。
3. 嚴格依第 13 節的里程碑順序進行；每個里程碑結束都要 lint、typecheck、測試全綠並 git commit。
4. 不使用受版權保護的圖片、角色、商標或迷因素材；圖像一律用程式產生的原創 SVG 或自製佔位圖。
5. 機密只放 `.env`，並提供 `.env.example`；不得把金鑰寫進程式碼。
6. 不為了讓測試通過而弱化或刪除測試。

## 2. 技術堆疊與程式規範

| 類別 | 選用 | 備註 |
| --- | --- | --- |
| 框架 | Next.js（App Router，用建立當下的最新穩定版）+ React + TypeScript（strict） | 優先 Server Components；寫入用 Server Actions 與 Route Handlers |
| 樣式與元件 | Tailwind CSS + Radix UI（shadcn/ui 風格） | 字型 Noto Sans TC |
| 動畫與手勢 | Framer Motion | 滑卡拖曳、飯碗動畫 |
| 資料庫 | Prisma + SQLite（開發與測試） | 不用 enum 與資料庫專屬功能；列舉以字串 + Zod 驗證，JSON 以字串欄位存放並加型別層；README 說明如何切到 PostgreSQL |
| 驗證授權 | Auth.js（Credentials）+ 角色型存取控制（RBAC） | 密碼用 argon2 或 bcrypt |
| 表單與驗證 | react-hook-form + Zod | 前後端共用同一份 schema |
| 圖表 | Recharts | 偏好視覺化、審核雷達圖、募款流向 |
| 多語系 | next-intl | zh-TW 預設、en |
| 測試 | Vitest + Testing Library；Playwright | 單元、整合、e2e |
| 品質與營運 | ESLint、Prettier、pnpm、pino、GitHub Actions、Dockerfile |  |

### 專案結構

```text
.
├─ AGENTS.md
├─ README.md
├─ docs/            # ALGORITHMS、ASSUMPTIONS、API、PRIVACY、PROGRESS、promo/
├─ prisma/          # schema.prisma、migrations、seed.ts
├─ scripts/         # gen-pet-avatars.ts、eval-recommender.ts、批次任務
├─ public/          # videos/、icons
├─ messages/        # zh-TW.json、en.json
├─ src/
│  ├─ app/          # 路由：discover、pets、adopt、match、donate、play、promo、shelter、admin、me、auth
│  ├─ features/     # 依功能分資料夾：swipe、recommender、adoption、matching、donation、points、promo
│  ├─ lib/          # 純函式領域邏輯：scoring、preference、ledger、state-machine
│  ├─ server/       # adapters（ai、payment、storage、mail）、db client、auth
│  └─ components/   # 共用 UI
└─ tests/           # unit、integration、e2e
```

### 程式規範

- 領域邏輯寫成不依賴 React 與資料庫的純函式，放在 `src/lib`，並附單元測試。
- 所有輸入以 Zod 驗證；所有 Server Action 與 API 都檢查登入與角色；不得使用 `any`。
- 時間一律存 UTC；每日任務的日界以 Asia/Taipei 計算。
- 金額以整數新台幣（TWD）儲存，不用浮點數。
- 以下指令必須存在且可用：

```bash
pnpm install
pnpm db:reset            # migrate + seed
pnpm dev
pnpm lint && pnpm typecheck && pnpm test
pnpm e2e
pnpm build
pnpm job:rebuild-profiles   # 重建使用者偏好向量
pnpm job:similarity         # 重算寵物相似度（協同過濾）
pnpm eval:recommender       # 推薦演算法離線評估報告
```

## 3. 使用者角色與頁面地圖

### 角色

| 角色 | 可以做什麼 |
| --- | --- |
| 訪客 | 瀏覽、滑卡（以匿名 ID 暫存偏好，註冊後合併）、看宣傳影片、捐款（可匿名） |
| 領養人（登入使用者） | 訪客全部 + 領養申請、問卷與 AI 配對、任務與積分、查看自己的偏好與申請進度 |
| 收容所人員 | 管理自家寵物、審核申請、管理捐款使用紀錄（只能看自己所屬收容所的資料） |
| 平台管理員 | 管理收容所帳號、任務與題庫設定、功能開關、稽核紀錄 |

### 頁面地圖

| 路由 | 內容 | 權限 |
| --- | --- | --- |
| `/` | 首頁：Hero、宣傳影片區塊、統計數字、六大功能入口 | 公開 |
| `/discover` | 滑卡主畫面 | 公開 |
| `/pets/[id]` | 寵物詳情、募款進度、飯碗積分、「我想領養」 | 公開 |
| `/me/preferences` | 我的偏好分析視覺化、重設與刪除紀錄 | 登入 |
| `/me/favorites` | 我喜歡的毛孩 | 登入 |
| `/me/applications` | 我的領養申請與進度時間軸 | 登入 |
| `/me/privacy` | 匯出與刪除我的資料、同意紀錄 | 登入 |
| `/adopt/[petId]/apply` | 領養申請（多步驟表單） | 登入 |
| `/match` 與 `/match/result/[id]` | 生活習慣問卷與 AI 配對結果 | 登入 |
| `/donate`、`/donate/thanks/[id]` | 募捐與感謝頁、電子收據 | 公開 |
| `/play` 與 `/play/games/[game]` | 任務中心、小遊戲 | 登入 |
| `/promo` | AI 貓咪切菜宣傳影片頁 | 公開 |
| `/shelter/*` | 寵物管理、申請審核（`/applications/[id]`）、捐款管理 | 收容所人員 |
| `/admin/*` | 使用者與收容所、任務與題庫、功能開關、稽核紀錄 | 平台管理員 |
| `/auth/login`、`/auth/register` | 登入與註冊 | 公開 |
| `/about`、`/privacy`、`/terms` | 關於、隱私權政策、條款 | 公開 |
| /guides 與 /guides/\[slug\] | 領養指南文章（至少 5 篇，放 content/guides/\*.md：領養流程、新手貓狗準備清單、結紭與晶片登記、為什麼領養代替購買、第一週適應） | 公開 |
| /volunteer | 志工與中途寄養意願表單（選擇收容所、可服務時段、備註），送出後通知該收容所人員 | 登入 |

全站導覽列要能從任何頁面到達六大功能；行動裝置使用底部分頁列（滑卡、配對、募捐、任務、我的）。

## 4. 資料模型

請用 Prisma 寫出完整 schema（含索引、唯一鍵、關聯）。以下是必備實體與關鍵欄位，可以再補充，但不可省略。

| 實體 | 關鍵欄位 | 備註 |
| --- | --- | --- |
| User | id、email、passwordHash、name、role（ADOPTER、SHELTER\_STAFF、ADMIN）、shelterId?、locale、consentVersion、consentAt | 角色用字串儲存 |
| Shelter | id、name、city、district、contactEmail、phone、description、verifiedAt?、isDemo | 示範收容所必須 isDemo=true |
| Pet | id、shelterId、name、species（CAT、DOG）、breed、breedGroup、sex、ageMonths、size（S、M、L）、coatColors（多值）、coatPattern、coatLength、energy、1–5、friendliness、trainability、grooming、independence、noise、neutered、vaccinated、microchipped、specialNeeds、description、photoUrls、fundGoal、status（AVAILABLE、PENDING、ADOPTED、HOLD）、arrivedAt、isDemo | arrivedAt 用來計算「久住曝光加成」 |
| SwipeEvent | id、userId?、anonId?、petId、action（LIKE、PASS、SUPERLIKE）、dwellMs、source（ranked、explore、filter）、createdAt | append-only，建立 (userId, createdAt)、(petId) 索引 |
| PreferenceProfile | userId（unique）、weights（JSON：特徵 → 權重）、swipeCount、personalizationEnabled、updatedAt | 可由 SwipeEvent 重建 |
| PetSimilarity | petId、otherPetId、score、computedAt | 協同過濾批次結果 |
| Impression | id、userId、petId、score、strategy（cb、cf、explore、welfare）、reasons（JSON）、createdAt | 離線評估用 |
| AdoptionApplication | id、userId、petId、status、answers（JSON）、suitabilityScore、scoreBreakdown（JSON）、flags（JSON）、reviewerId?、reviewerNote、decisionReason、submittedAt、decidedAt | 狀態機見第 6 節 |
| ApplicationAttachment | id、applicationId、kind（HOME\_PHOTO、LANDLORD\_CONSENT）、storageKey、mime、size | 不收身分證件 |
| LifestyleProfile | id、userId、answers（JSON）、version、createdAt | 問卷版本化 |
| MatchResult | id、userId、lifestyleProfileId、results（JSON）、provider（rules、llm）、model?、createdAt |  |
| Donation | id、userId?、donorName?、isAnonymous、amount（整數 TWD）、type（GENERAL、SHELTER、PET）、shelterId、petId?、purpose、recurring、status（PENDING、PAID、FAILED、REFUNDED）、provider、providerRef（unique）、receiptNo?、message、createdAt |  |
| FundUsage | id、shelterId、petId?、amount、purpose、receiptKey?、createdAt | 收容所回報款項使用 |
| Task | id、key（unique）、title、type（DAILY、ONCE、REPEAT）、rewardPoints、dailyCap、config（JSON）、active |  |
| TaskCompletion | id、userId、taskId、petId、dayKey、idempotencyKey（unique）、createdAt |  |
| PointLedger | id、userId、petId、delta、reason、refType、refId、createdAt | **append-only**，不可修改或刪除；總分由加總產生 |
| GameSession | id、userId、game、seed、startedAt、endedAt、clientScore、verifiedScore、valid | 伺服器產生 seed、伺服器驗證 |
| Badge 與 UserBadge | key、title、rule；userId、badgeKey、awardedAt |  |
| QuizQuestion | id、topic、question、options（JSON）、answerIndex、explanation | ≥ 60 題 |
| AuditLog | id、actorId、action、entity、entityId、meta（JSON）、createdAt | 所有狀態變更與權限操作都要寫入 |
| VolunteerPledge | id、userId、shelterId?、kind（VOLUNTEER、FOSTER）、availability、note、createdAt | 對應 volunteer\_pledge 任務 |

特別規定：**飼料積分沒有「扣除」行為**。每一筆 PointLedger 都代表「某位使用者為某隻寵物賺到 N 分」，寵物飯碗積分 = 該寵物所有 delta 加總，使用者貢獻值 = 該使用者所有 delta 加總，這樣不會有經濟系統的通膨或套利問題。

## 5. 功能一：寵物滑卡與偏好推薦

### 使用體驗（`/discover`）

- 卡片堆疊顯示 3 張；**右滑＝喜歡、左滑＝略過、上滑＝超級喜歡**。同時提供按鈕與鍵盤（← → ↑）、撤銷上一張。所有手勢都要有等效按鈕（無障礙）。
- 卡片內容：大圖（點左右半邊切換照片）、名字、品種、性別、年齡、所在收容所與縣市、3–5 個特徵標籤（毛色、體型、個性），以及\*\*「為什麼推薦給你」\*\*（例如「你常右滑橘色短毛貓」）。
- 篩選：物種（貓／狗／都可以）、縣市、體型、年齡層。
- 一次向後端取 10 張，剩 3 張時背景補貨並預載圖片。
- 訪客用匿名 ID（cookie）滑卡，註冊或登入後合併匿名紀錄。
- 每右滑 10 次，彈出一張「你的毛孩偏好小結」卡片，連到 `/me/preferences`。
- 右滑後顯示輕量提示：查看詳情、加入收藏、「想領養？先做個小測驗」。
- `/me/preferences`：用圖表呈現偏好（毛色分佈長條圖、品種 Top 5、體型與年齡與活力雷達圖），並提供「重設偏好」「刪除我的滑卡紀錄」「關閉個人化」三個控制。

### 演算法

全部寫成純函式並單元測試，參數集中在 `src/lib/recommender/config.ts`。

1. **特徵編碼**：把每隻寵物轉成稀疏特徵向量：物種、品種、品種群、毛色（多值）、花紋、毛長、體型、年齡層（幼＜6 個月／青年＜2 歲／成年＜7 歲／老年）、性別、活力分級（低、中、高）、親人程度分級、所在縣市。
2. **使用者偏好向量**：特徵 → 權重。每次滑動更新：喜歡 +1.0、超級喜歡 +2.0、略過 −0.4；略過且停留 ≥ 4 秒視為「猶豫」，只扣 −0.1。權重做時間衰減（半衰期 30 天）；小樣本以 Beta 先驗平滑，避免滑兩次就下定論。
3. **內容式分數 s\_cb**：寵物特徵向量與偏好向量內積，正規化到 0–1。
4. **協同過濾分數 s\_cf**：批次任務 `pnpm job:similarity` 用「使用者 × 寵物」互動矩陣算 item-item 餘弦相似度，存入 PetSimilarity；使用者喜歡過的寵物，其相似寵物得分較高。
5. **混合**：見下方公式。滑動次數 n 少時主要靠內容式與熱門度（煽門度 = 平滑後的喜歡率），n 達 30 以後協同過濾權重上升到 0.4。
6. **福祉曝光加成**：久住（收容 > 90 天）、老年、特殊照護需求、黑色毛色的毛孩較少被看見，給予最多 +15% 的加成；加成不得推翻使用者明確設定的篩選條件。
7. **探索與利用**：每 10 張約 2 張為探索（抽取與目前偏好差異大的毛孩），探索比例隨 n 遠減到 15%，避免資訊繭房。
8. **多樣性重排（MMR）**：避免連續 5 張同品種同毛色。
9. **可解釋**：每筆推薦輸出貢獻最大的 2 個特徵作為「為什麼推薦」。

```latex
score(u,p) = \alpha_n \cdot s_{cb}(u,p) + (1-\alpha_n) \cdot s_{cf}(u,p) + \lambda \cdot welfare(p)
\alpha_n = 1 - 0.4 \cdot \min(n/30,\ 1), \quad \lambda \le 0.15
```

### 「大數據」的落地方式

- 事件表 append-only；定義 `RecommenderService` 介面，目前實作是 in-process + SQLite；在 `docs/ALGORITHMS.md` 說明日後如何改接 SQL 倉儲、向量資料庫或串流處理。
- **不可假裝有真實大數據**：seed 的 300 位合成使用者、20,000 筆滑動事件必須標示為「合成示範資料」。合成使用者有 6 種隱含偏好 persona（愛橘貓、愛大型狗、愛黑貓、愛老年狗、愛長毛貓、無特定偏好）。

### 離線評估 `pnpm eval:recommender`

- 用合成使用者留出最後 20% 事件，計算 Precision@10、NDCG@10、覆蓋率、多樣性；比較「隨機、純熱門、純內容式、混合」四種策略。
- **推薦引擎不得讀取 persona 標籤**（那是答案），只能看滑動事件。
- 輸出 Markdown 報告到 `docs/eval-report.md`。

### API

- `GET /api/discover?count=10&species=&city=`：回傳排序後的寵物與推薦理由
- `POST /api/swipes`：`{ petId, action, dwellMs, clientEventId }`，以 clientEventId 保證冗等
- `GET /api/me/preferences`、`DELETE /api/me/swipes`

### 驗收標準

- 固定隨機種子下，使用者右滑 10 隻橘色短毛貓後，下一批 10 張至少 5 張是橘色貓。
- 每張推薦卡都有可讀的理由。
- 關閉個人化後，回到「熱門 + 福祉加成」排序，且不再更新偏好向量。
- seed 資料量下 p95 回應 < 200ms。
- 單元測試涵蓋：偏好更新、時間衰減、平滑、混合權重、探索比例、MMR、福祉加成上限。

## 6. 功能二：領養申請與家庭環境審核

### 流程

從寵物頁按「我想領養」後：

1. **資格快篩**（3 題）：已滿 18 歲、住處允許養寵物、同意領養後定期回報近況。
2. **領養前想一想**（5 題反思，不計分）：例如「牲可能陪你 10–20 年，你的生活在 5 年內預期有哪些變動？」。目的是避免衝動領養。
3. **多步驟申請表單**：可存草稿、自動儲存、離開後可繼續。
4. **送出後由收容所審核**：可要求補件、安排視訊或實地家訪。
5. **核准或婉拒**。

快篩不通過或被婉拒時不是死路：頁面要友善地導向「為毛孩賺飼料積分」、「捐款」、「志工與中途寄養」、「生活習慣問卷（找到更適合你的毛孩）」。

### 表單步驟

| 步驟 | 欄位 |
| --- | --- |
| 1 基本資料 | 姓名、年齡區間（須 ≥ 18）、聯絡電話與 Email、居住縣市與行政區（不收完整住址）、個資使用同意（記錄版本與時間） |
| 2 家庭成員 | 同住人數、6 歲以下幼兒、長者、**所有同住成員是否同意領養**、是否有人對動物毛髮過敏 |
| 3 居住環境 | 住宅型態、自有或租賃、租賃者是否取得房東同意（上傳同意書或勾選聲明）、社區規約是否允許、室內坪數區間、陽台或庭院、門窗與陽台防墜措施（貓：紗窗或防墜網；狗：圍籬與牵繩動線）、寵物休息與躲藏空間、環境照片（客廳、窗邊或陽台、預計寵物休息區） |
| 4 飼養經驗 | 過往飼養年數、目前同住寵物（種類、數量、是否結紭與疫苗）、過往寵物的去向（包含曾否送養或棄養，有則需說明） |
| 5 時間與經濟 | 平日每天在家時數、最長連續獨處時數、出差或旅行時的照顧安排、每月預估花費區間、是否有緊急醫療預備金（區間選項，不要求證明）、未來 3–5 年可能的重大變動（搬家、結婚、生子、換工作） |
| 6 福祉承諾 | 勾選：終身照顧不棄養；依規定結紭；植入晶片並辦理寵物登記（依當地規定）；定期疫苗與預防；室內飼養、外出牵繩或使用提籠；同意回報近況與家訪／視訊家訪；不繁殖不買賣 |
| 7 確認送出 | 摘要預覽、電子簽名（輸入姓名） |

### 審核計分

實作在 `src/lib/adoption/scoring.ts`（純函式）。規則型計分 0–100 分，**僅作為審核員的參考，不會自動核准或拒絕**。

| 維度 | 權重 | 看什麼 |
| --- | --- | --- |
| 環境適配 | 20 | 空間對照寵物體型與活力、防墜或圍籬、休息空間 |
| 居住穩定與許可 | 15 | 自有或租賃、房東同意、社區規約 |
| 家庭共識與安全 | 15 | 家人同意、幼兒或過敏與該寵物的相容性 |
| 時間與陪伴 | 15 | 在家時數與最長獨處時數，對照寵物的獨立程度與年齡（幼貓幼狗需要更多陪伴） |
| 福祉承諾 | 15 | 承諾勾選完整度（結紭、晶片、回報） |
| 經驗與持續性 | 10 | 飼養經驗、過往寵物去向、未來變動 |
| 經濟準備 | 10 | 每月預估花費與緊急醫療預備（只看是否有準備，不看收入多寡） |

- **硬性提醒（hard flags）**：未滿 18 歲；租賃但無房東同意；有同住者反對；任一福祉承諾未勾選；過往有棄養紀錄；有同住者重度過敏。以紅色標籤顯示並要求人工處理，不自動拒絕。
- **柔性提醒（soft flags）**：最長獨處 > 10 小時、無防墜措施、6 歲以下幼兒 + 高活力大型狗、首次飼養 + 特殊照護需求的寵物。
- **建議分級**：≥ 80 建議核准；60–79 建議補件或視訊家訪；< 60 建議面談後再決定。
- **公平性**：不得使用性別、種族、宗教、性傾向、婚姻狀態、國籍、職業類別、收入金額作為評分輸入；用單元測試斷言 `scoreApplication` 的輸入型別中不含這些欄位。
- **AI 輔助（選用、走 `AiProvider` adapter）**：針對自由文字欄位（飼養計畫、過往經驗說明）產生「審核摘要」與「需追問的問題」，預設用規則或模板版。AI 絕不輸出核准或拒絕的建議。

### 狀態機

`DRAFT → SUBMITTED → IN_REVIEW → (NEED_INFO ⇄ IN_REVIEW) → HOME_VISIT → APPROVED 或 REJECTED`；`WITHDRAWN` 可從任何未結案狀態進入。

- 核准後寵物狀態變 `PENDING`；收容所確認交接後變 `ADOPTED`。同一隻寵物同時只能有一件 `APPROVED`，其他申請自動收到友善通知與替代推薦。
- 不合法的轉換要在狀態機層拒絕，並寫入 `AuditLog`。
- 婉拒必須選原因類別並填寫說明；系統自動附上給申請人的友善建議與替代方案。

### 介面與通知

- 申請人 `/me/applications`：進度時間軸、補件入口、撤回、婉拒後的替代方案。
- 審核員 `/shelter/applications/[id]`：左側完整申請內容與照片；右側分數雷達圖、旗標、AI 摘要、備註欄、動作按鈕（要求補件、安排家訪、核准、婉拒）。列表可依狀態、分數、送件時間篩選排序。
- 通知：站內通知 + Email adapter（預設把信件寫入 `.data/outbox/`，不真的寄出）。

### 驗收標準

- 完整 e2e：申請人送件 → 審核員要求補件 → 申請人補件 → 核准 → 寵物狀態更新。
- 單元測試：每個維度計分、硬性與柔性旗標、狀態機合法與非法轉換、公平性斷言。
- 草稿可離開再回來繼續；上傳檔案限制型別與大小，並去除 EXIF。
- 審核員只能存取自己收容所的申請（授權測試）。

## 7. 功能三：生活習慣問卷與 AI 配對

### 與領養申請的差別

領養申請是「已經看上某隻毛孩」；這份問卷是「還不確定該養什麼」，所以放在 `/match`，不需要選定寵物，也不需要上傳照片。

### 問卷設計

約 22 題，分 5 組，有進度條、可跳過、可回上一題。

| 組別 | 題目重點 |
| --- | --- |
| 1 作息 | 平日平均在家時數、工作型態（遠距、辦公室、輪班、學生）、出差或外宿頻率、睡眠作息 |
| 2 活動力 | 每週運動頻率、願意每天陪玩或散步的分鐘數、戶外或居家偏好 |
| 3 居住與空間 | 住宅型態、坪數區間、有無電梯、陽台或庭院、是否租屋 |
| 4 技能與耐心 | 飼養經驗、整理打掃習慣、願意梳毛的頻率、訓練耐心（1–5）、能否處理基本醫療（餐藥、擦藥）、噪音容忍度、掉毛容忍度、每月預算區間 |
| 5 性格與家庭 | 黏人或獨立偏好、安靜或活潑偏好、有無幼兒、有無其他寵物、是否有人過敏 |

- 「生活技能」用勾選清單呈現：梳毛、基礎訓練、餐藥打針、烹煮鮮食、長時間陪伴、處理焦慮或膽小的動物。
- 選項開關「把我的滑卡偏好一起納入」（預設開）：外型偏好（毛色、品種）只作為加分，不得壓過生活適配。

### 配對流程（混合式：確定性規則計分 + AI 解釋）

1. **`MatchingEngine`（純函式）**：對每隻 AVAILABLE 寵物算 0–100 相容度，以「需求對供給」配對：寵物的陪伴需求 vs 在家時數、活力 vs 運動意願、體型 vs 空間、掉毛與美容需求 vs 耐心與預算、吵鬧程度 vs 噪音容忍、訓練難度 vs 經驗、對幼兒與其他寵物的相容度。過敏或無法接受的條件做硬性降權。
2. **`AiProvider` adapter**：
   - `rules`（預設）：用模板產生「優點、需留意、第一週照顧小抄」文字。
   - `llm`（選用，由環境變數啟用；模型與金鑰由 env 設定，不要寫死供應商）：輸入為去識別化的問卷摘要 + 規則引擎的前 10 名候選資料；要求輸出符合 Zod schema 的 JSON：`{ rankings: [{ petId, fitScore, reasons[], cautions[], firstWeekTips[] }], speciesAdvice, overallSummary }`。
   - **護欄**：petId 必須在候選集內；不得編造資料庫沒有的寵物屬性（寫在 system prompt）；JSON 驗證失敗重試一次，仍失敗就退回 `rules`；送出前移除姓名、電話、住址等個資；LLM 只能微調排序（±10 分內）與提供解釋，不得推翻硬性降權。
3. **結果頁 `/match/result/[id]`**：前 5 名配對卡（相容度環形圖、優點、需留意、第一週照顧小抄）、「最適合你的物種與體型類型」、**「比較不適合你的類型與原因」（誠實說）**、「你可以先做的準備」（例如買貓爬架、固定遙狗時間）、一鍵「申請領養」、不含個資的分享圖。
4. 使用者可修改答案重新計算；每次結果保留版本；結果頁註明「這是參考工具，不是保證」。
5. Prompt 模板放 `src/server/ai/prompts/`，用快照測試鎖住輸出 schema 與去識別化。

### 驗收標準

- 沒有任何 API 金鑰也能完整跑完問卷並得到結果。
- 規則引擎是確定性的：同樣答案永遠得到同樣排序（單元測試）。
- 情境測試：「獨居上班族、平日在家 < 4 小時、小套房、無飼養經驗」→ 前 3 名不得出現高活力大型狗，且至少 2 名為獨立型貓咪或低活力小型動物。
- 「家有幼兒 + 有人重度過敏」→ 高掉毛寵物被降權並說明原因。
- LLM 回傳無效 JSON 或不存在的 petId 時，自動退回規則版（用假的 provider 測試）。
- 去識別化測試：任何送往 LLM 的 payload 都不含姓名、電話、Email、地址。

## 8. 功能四：募捐與指定捐贈

### 入口

`/donate` 要能從導覽列、寵物頁、**資格快篩不通過頁、申請被婉拒頁**、首頁到達。

### 捐款流程

1. 選擇對象（單選）：**全站平均分配**（依各收容所動物數量比例）、**指定收容所**、**指定動物**（可搜尋，或從「我喜歡的」清單挑）。
2. 金額：快速選項 100／300／500／1,000 元 + 自訂（下限 50、上限 50,000，可設定）；可選「每月定期定額」。
3. 用途（選填）：飼料、醫療、結紭與疫苗、住宿與日用品。
4. 給毛孩的加油留言（選填，審核後顯示）、是否匿名。
5. 付款（見下方）→ 感謝頁 → 電子收據（HTML，可列印或存成 PDF，含收據編號、收容所名稱、金額、日期；示範模式下的收據要明確標示「示範，無效」）。

### 金流（`PaymentProvider` adapter）

- 預設 `MockProvider`：模擬付款頁，可選「成功／失敗／取消」，用來跑完整流程與測試；mock 模式下整站常駐橫幅「示範模式：不會真的扣款」。
- 預留 `ECPayProvider`、`NewebPayProvider`、`StripeProvider` 的檔案骨架與 README 說明（只寫介面與待辦，**不要杜撰這些服務的 API 細節**）。
- Webhook 要驗證簽章（mock 用 HMAC 示範）並且**冗等**：providerRef 唯一，重送不重複入帳。金額一律整數 TWD；不得儲存卡號。

### 指定捐贈給動物

- 寵物頁顯示**募款進度條**（目標 `fundGoal`，已募金額由 PAID 的 Donation 加總）。
- 達標後仍可捐，但捐款頁要明示：「超出的金額會用在同一間收容所的其他動物」；這句話要在捐款前出現，並寫入條款。
- 若被指定的動物已被領養、轉送或離世：款項轉入該收容所的「動物基金」，通知捐款人，並寫入 AuditLog（對應單元測試 `reallocateDonation`）。
- 捐款牆：選擇公開才顯示暱稱與留言；匿名者只顯示「一位愛心人士」。

### 透明度與後台

- 每間收容所有公開的「資金流向」頁：收到多少、用在哪裡（Recharts 圖表，資料來自 `FundUsage`）。
- `/shelter/donations`：收容所人員查看捐款、登記款項使用（金額、用途、單據附件），並可匯出 CSV。
- 防濫用：速率限制、單筆與單日上限、短時間大量小額捐款標記為可疑待人工檢視。

### 驗收標準

- Mock 付款完整 e2e：選動物 → 捐款 → 成功 → 收據 → 進度條與捐款牆更新；失敗與取消不入帳。
- Webhook 重送 3 次只入帳一次。
- 匿名捐款在任何公開頁面與 API 都不洩漏姓名與 Email。
- 轉撥邏輯與進度條計算有單元測試。

## 9. 功能五：飼料積分任務與小遊戲

### 概念

使用者完成任務或玩小遊戲 → 賺到**飼料積分** → 倒進自己選的一隻毛孩的「飯碗」。寵物頁顯示飯碗動畫與累積的「餐數」，收容所後台可以看到各毛孩的積分關注度。

- 設定值 `KIBBLE_POINTS_PER_MEAL = 100`（可設定）。
- **積分是虛擬的**：不是貨幣，不能交易或提領，所有相關畫面都要明確標示「虛擬點數」。
- 是否能換成真實飼料由贊助商預算決定：`SPONSOR_REDEMPTION_ENABLED=false`（預設關）。關閉時後台只顯示「已累積 X 餐，等待贊助商」；打開時收容所可登記「贊助商已兌現 N 餐」。不要假裝已經有贊助。

### 任務清單

作為種子資料，可在 `/admin` 調整。

| 任務 key | 說明 | 積分 | 限制 |
| --- | --- | --- | --- |
| daily\_checkin | 每日簽到 | +10 | 每日 1 次；連續 7 天額外 +50 |
| swipe\_10 | 今日滑卡 10 隻 | +20 | 每日 1 次 |
| care\_quiz | 養寵小學堂：每天 3 題（題庫 ≥ 60 題：貓狗照護、結紭、晶片登記、為什麼不該買賣、不能吃的食物） | 每題答對 +10 | 每日上限 30 |
| complete\_profile | 完成偏好分析或生活習慣問卷 | +50 | 一次性 |
| read\_guide | 閱讀領養指南文章 | +20 | 每篇一次（停留至少 20 秒且捲到底） |
| share\_pet | 分享寵物頁（Web Share 或複製連結） | +15 | 每日上限 3 次；同一寵物每日 1 次 |
| volunteer\_pledge | 填寫志工或中途意願 | +30 | 一次性 |
| donate\_any | 完成任何一筆捐款 | +50 | 每週 1 次 |

### 小遊戲（`/play/games/[game]`）

1. **餐食接飯（必做）**：60 秒內左右移動飯碗接掉落的飼料；避開巧克力、洋蔥、葡萄等寵物不能吃的食物（碰到扣時間並彈出一句小知識）。每 10 分 = 1 積分，單場最多 +30。
2. **毛孩記憶配對（必做）**：翻牌配對貓狗品種與毛色卡；三種難度；依步數與時間給 +10 到 +30。
3. **切菜節奏（加分項）**：卡通貓切菜的節奏小遊戲，呼應宣傳影片；單場最多 +30。

遊戲用 Canvas 或 DOM 都可以，要支援觸控與鍵盤；`prefers-reduced-motion` 時降低動畫，音效預設關閉。

### 防作弊（以伺服器為準）

- 前端只回報事件摘要；伺服器在開局時產生 `GameSession`（含 seed 與開始時間），結束時依事件與時間戳重算分數，超出合理上限（例如每秒最高得分）就判無效。
- 每位使用者每日積分總上限預設 200，可設定；所有入帳需 `idempotencyKey`，重送不重複給分。
- 每日日界以 Asia/Taipei 計算；連續簽到邏輯需處理跨日與漏簽。
- `PointLedger` append-only；入帳與任務完成記錄必須在同一個資料庫交易內。
- 速率限制套用於簽到、答題、遊戲結算。

### 介面

- `/play`：今日任務清單與進度、連續簽到日曆、**選擇今天要餐哪隻毛孩**（預設為最近右滑或收藏的那隻）、飯碗動畫、徽章牆（首次簽到、連續 7 天、累積 10 餐、100 餐…）。
- 週排行榜：本週貢獻最多的使用者，需 opt-in，預設顯示暱稱而非本名。
- 寵物頁：飯碗動畫、累積餐數、最近餐食的人（暱稱）。

### 驗收標準

- e2e：完成簽到與一場「餐食接飯」→ 指定毛孩的飯碗積分增加，帳本多出對應筆數。
- 單元測試：每日上限、冗等、時區日界、連續簽到與漏簽、遊戲分數驗證（含作弊情境：不合理高分被拒）、徽章授予。
- 所有積分相關畫面都有「虛擬點數」標示。

## 10. 功能六：AI 貓咪切菜宣傳影片

**先說清楚：Codex 不能生成真正的影片檔。** 所以這個功能要交付三樣東西，缺一不可：① 製作包 `docs/promo/`；② 網站內可立即呈現的**備援動畫**；③ 影片檔放入後**零程式改動**就能切換的播放頁。

### ① 製作包 `docs/promo/`

| 檔案 | 內容 |
| --- | --- |
| concept.md | 創意概念：15–30 秒、直式 9:16（另附 16:9 版本說明）。一隻原創的卡通擬人貓咪主廁，在乾淨可愛的廁房裡有節奏地切菜（高麗菜、紅蘿蔔、小黃瓜），節奏愈來愈快，最後切好的菜擺成愛心，貓咪轉頭看鏡頭，字幕「領養代替購買，下一個家就是你」與網址 |
| storyboard.md | 8–10 個鏡頭的表格：鏡號、秒數、畫面、鏡頭運動、音效、字幕 |
| prompts.md | 可直接貼到文字生影片工具（例如 Sora、Veo、Kling、Runway 等）的英文提示詞：主提示詞、逐鏡提示詞、negative prompt、角色一致性做法（先生成角色設定圖再圖生影片）、建議規格（9:16、1080×1920、24–30 fps）。**不要寫死任何服務的 API 細節** |
| script.md | 字幕與旁白文案（繁中與英文），15／30／60 秒三種長度，另含 IG Reels、YouTube Shorts、TikTok 的貼文文案與 hashtag |
| sound.md | 音效清單：切菜聲、節奏木魚或鼓點、貓叫點綤、轉場音 |
| production-checklist.md | 上線前檢查：標示「AI 生成」、字幕、封面圖、檔名與尺寸 |

創作規範（寫進 concept.md）：貓是 AI 生成的**原創**卡通／3D 角色，不模仿任何既有角色、品牌或網路迷因素材；刀具為圓頭卡通刀，不出現血腥或讓動物受傷、處於危險中的畫面；**不使用真實動物拍攝**；影片中必須標示「AI 生成」。

### ② 備援動畫 `<CatChefAnimation />`

- 以 SVG + Framer Motion 繪製原創卡通貓：拿圓頭刀規律切菜、菜塊飛出、節奏加快、結尾愛心 + 行動呼籲按鈕「看看等你回家的毛孩」。
- 循環播放；`prefers-reduced-motion` 時改為靜態分鏡圖；可選音效（預設靜音，點擊開啟，用 Web Audio API 合成切菜聲，不需外部音檔）。

### ③ 影片播放 `/promo` 與首頁區塊 `<PromoVideo />`

- 讀取 `public/videos/manifest.json`（欄位：`src`、`webm`、`poster`、`captions`、`aiGenerated`）。檔案存在就用 `<video>`（muted、loop、playsInline、有控制列與字幕軌）；不存在就顯示 `CatChefAnimation`。
- 畫面上要有「AI 生成」標籤與分享按鈕（Web Share API，不支援時複製連結）。
- SEO：OG 影片 metadata 與 `VideoObject` JSON-LD（僅在影片檔存在時輸出）。
- README 寫明：如何用製作包產生影片，並放進 `public/videos/`。

### 驗收標準

- 沒有影片檔時，`/promo` 與首頁仍有完整動畫與文案，沒有破圖或錯誤。
- 放入測試用影片檔與 manifest 後，自動切換成 `<video>`（e2e 用 fixture 測）。
- 不自動播放有聲音的內容；有字幕與替代文字；Lighthouse 無障礙 ≥ 90。

## 11. 非功能需求

### 安全

- 遵循 OWASP Top 10：Auth.js session cookie 設 httpOnly 與 sameSite；密碼用 argon2 或 bcrypt；Server Actions 內建 CSRF 防護，Route Handlers 要自行驗證來源。
- 速率限制（抽象成 adapter，預設記憶體實作）：登入、註冊、滑卡、答題、遊戲結算、捐款。
- 所有輸入以 Zod 在伺服器端驗證；輸出做 XSS 防護；設定 CSP 與安全標頭。
- 檔案上傳：副檔名與 MIME 白名單、大小上限、重新編碼圖片並移除 EXIF（含 GPS）、隨機檔名；儲存走 `StorageProvider` adapter（本機開發、S3 相容儲存）。
- 資源層授權：收容所人員只能存取自己收容所的寵物、申請與捐款；每個 API 都要有授權測試。

### 隱私與個資（參照台灣個人資料保護法的精神）

- 蒐集最小化：只收縣市與行政區，不收完整住址；不收身分證件與收入證明。
- 聯絡電話與自由文字欄位做欄位級加密（AES-GCM，金鑰來自 env）。
- 同意紀錄（版本與時間）；`/me/privacy` 可匯出與刪除自己的資料。
- 保留期限：被婉拒或撤回的申請在 180 天後自動匿名化（可設定）；寫成批次任務並有測試。
- 日誌不得含個資；送往 LLM 前先去識別化。
- 提供 `docs/PRIVACY.md`（資料清單、用途、保留期限）與隱私權政策頁草稿，並註明需經法務檢視。

### 無障礙

WCAG 2.2 AA；滑卡有按鈕與鍵盤替代；對比度足夠；表單錯誤以文字與 `aria-live` 提示；遵守 `prefers-reduced-motion`；全站可純鍵盤操作。

### 效能與品質

行動裝置 LCP < 2.5 秒（seed 資料量）；圖片使用 `next/image` 並預載下一張；滑卡手勢 60fps；列表分頁；避免 N+1 查詢。Lighthouse 行動版：效能 ≥ 85、無障礙 ≥ 90。

### 多語系

next-intl，zh-TW 預設、en 完整對照；文案全部放 `messages/*.json`，不要寫死在元件；日期用 Asia/Taipei，金額用 TWD 格式。

### 設計與文案

- 溫暖親切的插畫風：暖橘 + 奶油白 + 深棕／墨綠；大圓角卡片；字型 Noto Sans TC；手機優先、桌機也要好用；深色模式為加分。
- 語氣：友善、不說教、不用壓力式文案（例如不寫「再不領養牲就要…」這類恐嚇）。
- 全站不得出現「購買、商品、下單」。示範資料加「示範資料」標籤，mock 付款加常駐橫幅。

### 觀測性

pino 結構化日誌；`/api/health`；隱私友善的自家事件統計（不使用第三方追蹤）。

## 12. 種子資料、測試與品質

### 種子資料（`pnpm db:seed`）

- 5 間**虛構**收容所（分布在台北、新北、台中、高雄、花蓮），皆 `isDemo=true`。
- ≥ 200 隻虛構寵物（貓約 55%、狗約 45%）：貓涵蓋米克斯、英短、美短、布偶、波斯、暹羅、孟加拉等；狗涵蓋台灣土狗（米克斯）、柴犬、黃金獵犬、拉布拉多、柯基、貴賢、法鬥、比熊等。毛色、花紋（虎斑、三花、猲瑁、乳牛、純色…）、毛長、體型、年齡、個性分佈合理，並**刻意讓特徵有群聚**，好讓推薦演算法學得到東西。
- 圖片：`scripts/gen-pet-avatars.ts` 以參數化 SVG 產生插畫風頭像（依物種、毛色、花紋、耳型），不使用任何受版權保護的照片。
- 300 位合成使用者（6 種隱含偏好 persona）與約 20,000 筆滑動事件；60 題養寵小學堂題庫；任務與徽章。
- 示範帳號：`adopter@example.com`、`staff@example.com`、`admin@example.com`，密碼 `Passw0rd!demo`；seed 在 `NODE_ENV=production` 時必須拒絕執行，README 註明正式環境要換掉。
- 所有虛構資料一律 `isDemo=true`，UI 顯示「示範資料」。

### 測試

| 層級 | 範圍 |
| --- | --- |
| 單元（Vitest） | 偏好更新、時間衰減、混合權重、MMR、探索比例、福祉加成；審核計分與公平性斷言；配對引擎；點數帳本與每日上限；狀態機；付款冗等；去識別化；Zod schema |
| 整合 | Route Handlers 與資料庫（獨立測試庫）、授權測試 |
| e2e（Playwright） | ① 訪客滑卡 → 註冊 → 偏好頁；② 提交領養申請 → 收容所審核 → 核准；③ 問卷 → 配對結果；④ 指定捐贈（mock）→ 進度條更新；⑤ 完成任務 → 飯碗增加；⑥ `/promo` 備援動畫與影片切換 |
| 品質門檻 | 領域邏輯（`src/lib`）行覆蓋率 ≥ 85%；ESLint 與 typecheck 零錯誤 |

### 文件與 CI

- `README.md`：快速開始、環境變數表、架構圖（Mermaid）、設計決策、已知限制。
- `docs/`：`ALGORITHMS.md`（推薦、審核、配對的公式與參數）、`ASSUMPTIONS.md`、`API.md`、`PRIVACY.md`、`PROGRESS.md`、`eval-report.md`、`promo/*`。
- GitHub Actions：install → lint → typecheck → unit → build → e2e。
- `Dockerfile` 與 `docker-compose.yml`（app，另附 PostgreSQL 選用範例）。
- `.env.example` 列出所有環境變數（含 `AI_PROVIDER`、`PAYMENT_PROVIDER`、`NEXT_PUBLIC_DEMO_MODE`、`KIBBLE_POINTS_PER_MEAL`、`SPONSOR_REDEMPTION_ENABLED` 等），預設值都能零金鑰運行。

## 13. 里程碑與執行規則

請依序完成 M0 到 M9，不要跳步。

| 里程碑 | 內容 | 完成條件 |
| --- | --- | --- |
| M0 專案骨架 | 初始化 Next.js、TypeScript、Tailwind、ESLint／Prettier、Vitest、Playwright、next-intl、Auth.js 骨架；`AGENTS.md`、CI、版面與設計 token、README 骨架 | `pnpm dev`、lint、typecheck、test 皆可執行 |
| M1 資料層與種子 | Prisma schema 與 migration；seed（收容所、寵物、合成使用者、滑動事件、題庫、任務）；SVG 頭像產生器 | `pnpm db:reset` 一鍵成功，資料量達標且標示示範 |
| M2 滑卡 | `/discover`（手勢、按鈕、鍵盤、撤銷、篩選）、`/pets/[id]`、滑卡 API、匿名 ID 與登入合併、收藏 | 訪客可滑卡，註冊後紀錄合併 |
| M3 推薦引擎 | 特徵編碼、偏好更新、內容式、協同過濾批次、混合、探索、MMR、理由、`/me/preferences`、評估腳本 | 單元測試全綠；`pnpm eval:recommender` 產出報告 |
| M4 領養申請與審核 | 快篩、多步驟表單、草稿、上傳 adapter、計分、旗標、狀態機、審核後台、通知 | 申請 e2e 通過；公平性與授權測試通過 |
| M5 問卷與 AI 配對 | 問卷、`MatchingEngine`、`AiProvider`（rules + llm）、結果頁 | 無金鑰可跑；情境測試通過 |
| M6 募捐 | 捐款流程、`PaymentProvider`（mock）、收據、募款進度條、轉撥、收容所捐款後台、資金流向頁 | 捐款 e2e 通過；Webhook 冗等測試通過 |
| M7 飼料積分 | 任務、帳本、2 款必做遊戲（加分第 3 款）、飯碗 UI、徽章、排行榜、防作弊 | 積分 e2e 通過；防作弊測試通過 |
| M8 宣傳影片 | `docs/promo/` 製作包、`CatChefAnimation`、`PromoVideo`、`/promo`、首頁區塊、SEO | 無影片檔也完整可用；影片切換 e2e 通過 |
| M9 打磨與驗收 | 無障礙檢查、效能、安全檢查清單、完整 e2e、文件定稿、Docker、逐項勾選完成定義 | 第 14 節全部勾選 |

### 執行規則

1. 每個里程碑開始前，在 `docs/PROGRESS.md` 寫下計畫；結束後更新完成項目與下一步。
2. 每個里程碑結束都要 `pnpm lint && pnpm typecheck && pnpm test` 全綠（M9 另加 `pnpm build` 與 `pnpm e2e`），然後 `git commit -m "feat(Mx): ..."`。
3. 不為了通過測試而降低測試強度、刪除測試或硬寫死答案。
4. 遇到阻塞（套件裝不起來、沙盒沒有網路），改用替代方案並記錄在 `docs/ASSUMPTIONS.md`，不要停下來。
5. 逐檔寫入，不要一次輸出整個專案；上下文快用完時，先更新 `docs/PROGRESS.md`（已完成、進行中、下一步）再結束，我說「繼續」時從那裡接著做。
6. 先讓端到端流程跑通，再打磨細節；範圍衝突時以「零金鑰可運行」與「誠實標示」為最高原則。

## 14. 完成定義與最終交付物

### 完成定義（全部勾選才算完成）

- [ ] `pnpm install && pnpm db:reset && pnpm dev` 一鍵啟動，不需任何外部金鑰
- [ ] 六大功能都能從首頁導覽到並完整操作
- [ ] lint、typecheck、單元、整合、e2e 全綠；`src/lib` 覆蓋率 ≥ 85%
- [ ] `pnpm eval:recommender` 產出報告；混合策略在合成資料上 NDCG@10 優於隨機與純熱門（目標：比隨機高 ≥ 30%、比純熱門高 ≥ 10%）。未達標時如實記錄於 `docs/ALGORITHMS.md`，**不得為了達標讓推薦引擎讀取 persona 標籤或測試答案**
- [ ] 公平性斷言與授權測試通過；日誌與送往 LLM 的資料不含個資
- [ ] Lighthouse 行動版：效能 ≥ 85、無障礙 ≥ 90
- [ ] 所有示範資料、mock 付款、虛擬積分、AI 生成內容都有明確標示
- [ ] 沒有受版權保護的圖片、角色、商標或迷因素材
- [ ] README 與 `docs/` 全部文件齊備

### 最終回報

全部完成後，請用繁體中文回報：① 完成了哪些功能；② 如何啟動與示範帳號；③ 已知限制與假設（引用 `docs/ASSUMPTIONS.md`）；④ 下一步建議：如何接上真實金流、LLM、影片檔與真實收容所資料。
