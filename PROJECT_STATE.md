# PROJECT_STATE.md — 小白記賬 (XiaoBai HK Ledger)

## 1. Status Snapshot
- **App Name:** 小白記賬 (*XiaoBai HK Ledger*)
- **Current Stage:** ALL PHASES COMPLETE & LIVE IN PRODUCTION (Cloud Auth + RLS + Gemini 3.5 Flash + Scheduled Keep-Alive)
- **Live Cloud URL:** https://xiaobai-ledger-peach.vercel.app *(Vercel Hobby `$0/month`, HTTP `200` verified)*
- **GitHub Repo URL:** https://github.com/WhiteShadow926/xiaobai-ledger
- **Supabase Cloud Project:** `hplilsdbffjeqxzqnqsn` (`ap-southeast-1`, Free Tier `$0/month`, Organization `Rascal Canteen`)

---

## 2. Completed Milestones
- [x] Discovery Interview (`A1–A6`) and locked-in `SPEC.md`.
- [x] Additive zero-data-loss Supabase PostgreSQL schema + RLS migration (`supabase/migrations/20270101000000_init_xiaobai_ledger.sql`).
- [x] Serverless `/api/auth/signup` (invite-code gated) and `/api/ai/parse` (Gemini 3.5 Flash / 3.5 Flash-Lite multimodal voice & text + optional Groq + local HK fallback, pinned to `sin1`).
- [x] Complete React 19 + TypeScript + Tailwind CSS v4 frontend:
  - 3 user-switchable HK theme skins (`茶餐廳波普`, `霓虹夜市`, `港鐵八達通`) + `繁 / EN` toggle.
  - Classic 小乖記賬 chat ledger + inline editable receipt cards + muteable 小白掌櫃 mascot + WeChat Input voice helper + in-app AI mic recorder.
  - Clean 錢迹-style Ledger tab with search/filters, manual entry, and custom category manager.
  - Analytics dashboard with monthly budget progress bar, SVG donut & daily trend charts, and styled 3-sheet `.xlsx` Excel export.
- [x] Twice-weekly GitHub Actions Supabase keep-alive workflow (`.github/workflows/supabase-keepalive.yml`).
- [x] Provisioned dedicated free Supabase project (`hplilsdbffjeqxzqnqsn`, `ap-southeast-1`) & pushed RLS migration across all 5 tables.
- [x] Configured Vercel & GitHub Secrets (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `INVITE_CODE`, `ADMIN_EMAILS`) and deployed live to production.
- [x] Extracted custom **HK$10 Coin Lucky Cat** PNG icons (`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `favicon-64.png`) for iPhone "Add to Home Screen" & in-app mascot.
- [x] Added additive zero-data-loss migration (`20270102000000_admin_quotas_and_monetization.sql`), owner-only **Admin & Quota Management Console (`/api/admin/manage`)**, per-user/platform AI quota tracking, and **Monthly + Yearly Expenditure** analytics & full-year Excel export.
- [x] Locked **`v1.1.0`** baseline snapshot (`af12c34`, Git tag + `release/v1.1.0` branch + GitHub Release) and added `VERSION_MANAGER.bat` + Admin Version Control Center for 1-click zero-data-loss rollbacks.
- [x] Deployed **`v1.2.0`** additive update (`20270102010000_auto_record_byok_and_screenshots.sql`): optional **Phone Auto-Record (`⚡ 自動記賬` via `/api/webhook/ingest` 3-Tier Zero-AI-First engine)** with iOS & Android guides, client-compressed **Screenshot Scan (`📷`)** with duplicate guard & daily cap, and encrypted optional **Bring Your Own AI Key (`🔑 BYOK`)**.
- [x] Deployed **`v1.2.1`**: expanded BYOK into **5 HK VPN-free provider presets** (Google Vertex AI Express, OpenRouter `openrouter/free`, Zhipu BigModel `GLM-4-Flash` + auto `GLM-4V-Flash` vision, SiliconFlow `Qwen`, DeepSeek/Custom) with bilingual comparison table & step-by-step setup guides.

---

## 3. Cloud Environment Variables Checklist (`$0/month`)
- **Vercel Hobby (`xiaobai-ledger`):**
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `GROQ_API_KEY`
  - `GEMINI_API_KEY`
  - `INVITE_CODE`
- **GitHub Actions Secrets (`WhiteShadow926/xiaobai-ledger`):**
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
- **Local NTFS Staging Mirror:** Clean source in `g:\My Drive\CodeEdi\P010_Expenditure Tracker` (zero `node_modules` on Google Drive); installs/builds/deploys run in `%LOCALAPPDATA%\xiaobai-ledger-stage`.
