# PawMatch 專案規約
依 PROJECT_SPEC.md 第 1 至 14 節，以 M0 至 M9 的順序開發。每階段先記錄 docs/PROGRESS.md，通過 lint、typecheck、test 後提交。
採用嚴格 TypeScript、Next.js App Router、Prisma SQLite。所有寫入檢查輸入與角色，收容所資料依所屬組織隔離。金額使用整數 TWD，時間儲存 UTC，每日任務使用 Asia/Taipei。
介面預設繁體中文，提供英文。示範資料、模擬付款、虛擬積分清楚標示。領養結果由人員裁定。圖像採原創 SVG，支援鍵盤與減少動態效果。
常用指令見 README.md。不得提交環境機密、真實個資或本機資料庫。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
