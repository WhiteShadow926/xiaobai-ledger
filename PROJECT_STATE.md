# PROJECT_STATE.md — 小白記賬 (XiaoBai HK Ledger)

## 1. Status Snapshot
- **App Name:** 小白記賬 (*XiaoBai HK Ledger*)
- **Current Stage:** Core App Built & Live on Vercel Hobby (Awaiting User Free Cloud Keys for Supabase + Groq/Gemini + Invite Code)
- **Live Cloud URL:** https://xiaobai-ledger-peach.vercel.app *(Vercel Hobby `$0/month`, HTTP `200` verified)*
- **GitHub Repo URL:** https://github.com/WhiteShadow926/xiaobai-ledger
- **Supabase Cloud Project:** *(pending creation once user provides temporary CLI token)*

---

## 2. Completed Milestones
- [x] Discovery Interview (`A1–A6`) and locked-in `SPEC.md`.
- [x] Additive zero-data-loss Supabase PostgreSQL schema + RLS migration (`supabase/migrations/20270101000000_init_xiaobai_ledger.sql`).
- [x] Serverless `/api/auth/signup` (invite-code gated) and `/api/ai/parse` (Groq Whisper v3 + Llama 3.3 ↔ Gemini 2.5 Flash auto-fallback, pinned to `sin1`).
- [x] Complete React 19 + TypeScript + Tailwind CSS v4 frontend:
  - 3 user-switchable HK theme skins (`茶餐廳波普`, `霓虹夜市`, `港鐵八達通`) + `繁 / EN` toggle.
  - Classic 小乖記賬 chat ledger + inline editable receipt cards + muteable 小白掌櫃 mascot + WeChat Input voice helper + in-app AI mic recorder.
  - Clean 錢迹-style Ledger tab with search/filters, manual entry, and custom category manager.
  - Analytics dashboard with monthly budget progress bar, SVG donut & daily trend charts, and styled 3-sheet `.xlsx` Excel export.
- [x] Twice-weekly GitHub Actions Supabase keep-alive workflow (`.github/workflows/supabase-keepalive.yml`).
- [ ] Provision dedicated free Supabase project (`ap-southeast-1`) & push RLS migration.
- [ ] Configure Vercel & GitHub Secrets (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `INVITE_CODE`) and redeploy.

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
