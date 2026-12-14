# 示範站與持久儲存

## Render 與外部 PostgreSQL

Docker 預設建置 hosted 階段。Render 的秘密環境變數 NEON_DATABASE_URL 使用獨立 PostgreSQL 資料庫的直接連線網址，包含 sslmode=require。保留原有 AUTH_SECRET、FIELD_ENCRYPTION_KEY，勿把連線字串或金鑰提交至 Git。若使用 Neon，選擇鄰近主機的區域，關閉連線池取得直接連線，設定 connect_timeout=20 以容許冷啟動。

建置時只重建隔離的 SQLite 示範檔。啟動時套用 prisma/postgres/migrations，首次空庫透過交易載入示範資料。已有會員時跳過初始化。未設定連線或遷移失敗會停止啟動。切換前須另行備份、轉移舊站資料，這個流程不會從舊容器搬移帳號。上傳檔案仍需另接持久儲存。

修改 prisma/schema.prisma 後執行 node scripts/postgres-schema.mjs，在獨立開發庫建立對應 PostgreSQL migration 並提交。上線後以測試會員註冊、登出，重啟服務後確認可再次登入並讀取原資料。

## 舊版 SQLite 主機

免費主機在應用程式啟動前可能回傳 503，此時站內載入畫面無法顯示。展示前先開啟 /api/health，確認回傳 ok。若持續失敗，檢查 Render 事件、建置紀錄與資料庫。現有服務請在後台核對健康檢查路徑。需要全天候服務時，另行評估常駐方案。

## 遷移前先備份

1. 暫停寫入，在重新部署前以 SQLite 線上備份取得一致副本，同步備份 .data/uploads 和必要的發信資料。分開安全保存原有 FIELD_ENCRYPTION_KEY 與 AUTH_SECRET。免費服務若無法匯出，不可假定下一次部署能找回舊資料。
2. 於支援磁碟的單一執行個體掛載 /var/data，還原 pawmatch.db、uploads 與 outbox。設定 PAW_DATA_DIR=/var/data。容器啟動時只執行遷移。若原先使用 S3，保留相同私有儲存設定。
3. 僅限全新空白示範磁碟，可首次設定 PAW_INITIALIZE_EMPTY_DEMO=yes 複製示範資料，成功後移除此變數。掛載缺失或預期資料庫不存在時停止啟動。
4. 核對會員與申請數、附件讀取、舊資料解密及重啟後保存。每日異地加密備份，定期在隔離環境演練還原。不要把資料庫、憑證或備份提交到 Git。

## 帳號復原

未設定寄信時，登入後至「我的 → 基本資料與帳號復原」輸入目前密碼產生一次性備援碼。另存於密碼管理器。共用示範帳號不可重設。資料重置也會清除備援碼。

若需寄信，在主機秘密設定加入 RESEND_API_KEY 與已驗證寄件地址 RESET_FROM。只在兩者均設定時提供寄信。驗證碼限 15 分鐘，重發會取代先前的郵件碼。重設後所有復原碼與原登入憑證失效。上線前以自有測試信箱確認送達。
