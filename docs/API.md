# API 與授權

同站頁面以 Auth.js httpOnly cookie 維持登入。匿名滑卡另使用伺服器建立的訪客識別。修改請求檢查來源、輸入與資料擁有者。與模擬金流系統往來的回呼使用 HMAC。

| 方法與路徑 | 目的 |
|---|---|
| GET /api/health | 查詢 SQLite 可用性，健康回傳 200 |
| GET /api/discover | 依條件取得下一批卡片與推薦理由 |
| POST /api/swipes | 提交 petId、action、dwellMs、clientEventId；相同事件識別碼避免重送 |
| DELETE /api/swipes?id=… | 撤銷最近一次滑卡 |
| /api/favorites | 目前使用者或匿名訪客的收藏操作 |
| GET /api/me/preferences | 讀取自己的偏好；其他控制見該路由實作 |
| DELETE /api/me/swipes | 刪除自己的滑卡 |
| GET /api/adoption/attachments/[id] | 經申請擁有者／收容所授權後讀取附件 |
| GET /api/match/[id]/share | 產生自己的配對分享圖 |
| POST /api/payment/webhook | JSON 內含 providerRef 與 outcome；x-signature 是原始內容的 SHA-256 HMAC，重送不會重複分配 |
| GET /me/privacy/export | 登入者匯出自己的 JSON |
| GET /shelter/donations/csv | 收容所人員匯出所屬機構的模擬收款 |

註冊、登入、審核、捐款模擬、任務與管理後台透過同站表單與 Server Actions 操作。公開收據只顯示示範狀態、收據編號、日期、金額與款項分配。

