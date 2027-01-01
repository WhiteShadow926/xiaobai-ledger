# SPEC.md — 小白記賬 (XiaoBai HK Ledger)

## 1. Overview & App Name
- **App Name:** 小白記賬 (*XiaoBai HK Ledger*)
- **Goal:** A `$0/month`, 24/7 cloud-hosted Hong Kong personal expenditure & income tracker inspired by classic **小乖記賬** conversational accounting, upgraded with **咔皮記賬**-style inline editable receipt cards and **錢迹**-style clean ledger & analytics views.
- **Reference Architecture:** Built on the proven `$0/month` Vercel Hobby + Supabase Free Tier (`ap-southeast-1`) + GitHub Actions keep-alive + local `%LOCALAPPDATA%` NTFS staging pattern from `P009_HKFoodSelector` (*小屁孩飯堂*).

---

## 2. Locked-In Product & Design Decisions (Discovery `A1–A6`)

### A1 — Core Experience (Classic 小乖記賬 + 咔皮記賬 + 錢迹)
- **對話記賬 (Chat Ledger):** Conversational chat-bubble input supporting natural HK Cantonese, Putonghua, English, and mixed code-switching. Automatically splits multi-item sentences into separate categorized transactions and resolves relative dates (*尋日 / 尋晚 / 前日 / yesterday*).
- **小白掌櫃 Mascot:** Friendly HK shopkeeper mascot replying with witty Cantonese/English feedback, paired with a **1-tap Mute Mascot (`靜音掌櫃`)** preference saved per user.
- **Inline Editable Receipt Cards:** Every AI-logged transaction appears as a tappable receipt card inside the chat stream so users can fix category, amount, date, description, or payment method in 1 tap.
- **Clean Multi-Tab Navigation:**
  1. `對話記賬 / Chat`
  2. `賬單明細 / Ledger` (search, filters, daily grouping, manual entry, custom category manager)
  3. `統計報表 / Analytics` (monthly budget progress bar, SVG donut & daily trend charts, styled 3-sheet Excel `.xlsx` export)

### A2 — 3 User-Switchable HK Theme Skins + `繁 / EN` Bilingual Toggle
1. **茶餐廳波普 (`cct` — Default):** Matching *小屁孩飯堂* — milk-tea cream `#FFF8E7`, neon signboard red `#EF4444`, mosaic tile jade `#10B981`, pineapple-bun yellow `#FACC15`, bold `3px` comic outlines & hard offset shadows.
2. **霓虹夜市 (`neon` — Dark Mode):** Mong Kok midnight `#0B1120` surface with glowing cyan `#06B6D4`, neon rose `#F43F5E`, and warm amber `#FBBF24` accents.
3. **港鐵八達通 (`mtr` — Clean Modern):** Crisp pearl `#F4F6F9`, MTR Navy `#003057`, Octopus multi-wave accent bar, sleek borderless soft-shadow cards.

### A3 — Dual Voice Input (`微信輸入法` + Built-In Free AI Mic)
1. **Native WeChat Input (`微信輸入法 / WeType`) Path:** IME-composition-safe chat bar + 1-tap setup tip guide so users can use Tencent's native keyboard voice dictation directly at zero API cost.
2. **In-App Hold/Tap-to-Talk AI Mic:** Browser `MediaRecorder` (`audio/webm;codecs=opus` / iOS `audio/mp4`) → Vercel Serverless `/api/ai/parse` (`sin1` Singapore) → **Groq Free Tier (`whisper-large-v3-turbo` + `llama-3.3-70b-versatile`)** with automatic fallback to **Google Gemini 2.5 Flash Free Tier** multimodal audio/text, and local HK smart parser fallback offline.

### A4 — Multi-User Privacy & Invite-Code Protection
- **Email + Password Login** with server-side **Invite Code** verification (`/api/auth/signup`) using Supabase Admin SDK (`email_confirm: true` to bypass Free Tier SMTP rate limits and stop unauthorized users from consuming free AI quota).
- **Strict Row-Level Security (RLS):** Every table (`profiles`, `categories`, `transactions`, `chat_messages`) enforces `auth.uid() = user_id` at the PostgreSQL engine level.

### A5 — Accounting Scope & HK Features
- **Expenses + Income + Monthly Budget** in HKD (`HK$`).
- **8 HK Payment Tags:** 八達通 Octopus, PayMe, 轉數快 FPS, AlipayHK, WeChat Pay HK, 信用卡 Card, 現金 Cash, 銀行轉賬 Bank.
- **10 Starter HK Expense Categories + 6 Income Categories**, fully editable/archivable per user and dynamically passed to the AI prompt.

### A6 — Multi-Sheet Excel Export & Zero-Data-Loss Guarantee
- **3-Sheet Styled `.xlsx` Export:** `收支明細 (Transactions)` with `HK$#,##0.00` formatting & AutoFilter, `分類統計 (Category Summary)`, and `月度總覽 (Monthly Overview)`.
- **Zero-Data-Loss Architecture:** Stateless Vercel code deploys decoupled from Supabase PostgreSQL, additive-only versioned SQL migrations, immutable category snapshot columns on transactions, local offline unsent queue, and twice-weekly GitHub Actions keep-alive cron (`Mon & Thu 10:00 HKT`).
