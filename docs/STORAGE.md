# 私有圖片儲存

本機預設 `STORAGE_PROVIDER=local`，檔案放在 `.data/uploads`。Render 使用 `STORAGE_PROVIDER=s3`，將領養申請附件、近況照片與縮圖、收容所支出單據放在 Neon Object Storage 的私人儲存桶。應用程式先檢查存取權，再以私有回應傳送圖片。個人送養的照片及影片仍由 PostgreSQL 保存。

正式站使用 langdijia 專案 production 分支的 `langdijia-private`。保持 Private，勿開放匿名讀取。從 Neon 的 Object storage → Connect → .env 取得 AWS_ENDPOINT_URL_S3、AWS_REGION、AWS_ACCESS_KEY_ID 和 AWS_SECRET_ACCESS_KEY，依序對應下表的端點、區域及兩個金鑰欄位。僅在 Render 伺服器環境設定，勿提交憑證。換金鑰後用私人相簿驗證新舊圖片都能讀取。

## 啟用 S3 相容服務

1. 建立私有 bucket，在其中的 `attachments/*` 前綴授予應用程式角色 `s3:PutObject`、`s3:GetObject`、`s3:DeleteObject`。
2. 在伺服器環境設定下列變數。重新啟動應用程式，再用一張示範圖片驗證上傳、授權讀取與刪除。

| 變數 | 意義 |
|---|---|
| STORAGE_PROVIDER | `local` 或 `s3` |
| S3_ENDPOINT | HTTPS 服務端點，可含服務路徑，例如 `https://objects.example.org` |
| S3_BUCKET | 已存在的私有 bucket 名稱 |
| S3_REGION | 服務端指定的簽署區域 |
| S3_ACCESS_KEY_ID | 限制於上述前綴的伺服器存取金鑰 ID |
| S3_SECRET_ACCESS_KEY | 對應的伺服器密鑰 |
| S3_SESSION_TOKEN | 使用臨時憑證時提供，固定金鑰可留空 |

服務使用 path-style URL。物件路徑為 `/<bucket>/attachments/<UUID>.webp`。程式透過 aws4fetch 產生 SigV4 簽章與內容雜湊，採 HTTPS 直接呼叫物件服務。端點須支援對應的 path-style、簽署區域與操作。[aws4fetch 的簽署介面](https://github.com/mhart/aws4fetch#promiserequest-awssigninput-init)

## 圖片與搬移

本機與遠端共用 Sharp 解碼與重編碼。上傳接受 JPEG、PNG、WebP，檢查檔名副檔名、MIME、實際影像格式、400 萬位元組與 2,400 萬像素上限。輸出套用 EXIF 方向、等比例縮至最長邊 1,600 像素、移除 EXIF 並以隨機 UUID 命名。

切換 provider 會影響新的上傳。舊本機物件由無前綴的鍵識別，S3 物件以 `s3/` 識別。為讓既有檔案仍可讀取及清除，保留原本機儲存卷或原 bucket 與讀寫憑證。切換 bucket 或端點時，應先完整搬移原前綴內容；應用程式只配置一個 S3 bucket。使用物件版本管理時，另以服務端生命週期政策處理刪除版本的保存期限。

整合測試使用暫存本機目錄與模擬 HTTPS transport，檢查簽章、內容雜湊、上傳、讀取、刪除、憑證錯誤與切換 provider。實際部署的 DNS、TLS、IAM 與服務端相容性需要在該環境驗證。
