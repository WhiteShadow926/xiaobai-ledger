-- ============================================================================
-- 小白記賬 (XiaoBai HK Ledger) — Initial Additive Schema & Strict RLS Migration
-- Zero-Data-Loss Rule: Future migrations must ONLY use additive statements
-- (CREATE TABLE IF NOT EXISTS, ALTER TABLE ... ADD COLUMN IF NOT EXISTS).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (preferences, budget, invite-code approval state)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  preferred_lang text NOT NULL DEFAULT 'zh' CHECK (preferred_lang IN ('zh', 'en')),
  skin text NOT NULL DEFAULT 'cct' CHECK (skin IN ('cct', 'neon', 'mtr')),
  mascot_muted boolean NOT NULL DEFAULT false,
  monthly_budget numeric(12,2) NOT NULL DEFAULT 8000.00 CHECK (monthly_budget >= 0),
  is_approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent non-service-role clients from elevating is_approved from false to true
CREATE OR REPLACE FUNCTION public.guard_profile_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.role() <> 'service_role' AND NEW.is_approved IS DISTINCT FROM OLD.is_approved THEN
    NEW.is_approved := OLD.is_approved;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_approval ON public.profiles;
CREATE TRIGGER trg_guard_profile_approval
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_approval();

-- 2. User Categories (per-user customizable HK expense & income genres)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug text NOT NULL,
  type text NOT NULL CHECK (type IN ('expense', 'income')),
  name_zh text NOT NULL,
  name_en text NOT NULL,
  icon_key text NOT NULL DEFAULT 'receipt',
  color_hex text NOT NULL DEFAULT '#EF4444',
  sort_order integer NOT NULL DEFAULT 0,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_categories_user_sort
  ON public.categories (user_id, type, is_archived, sort_order);

-- 3. Transactions (with immutable category snapshots so edits/archives never lose history)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'expense' CHECK (type IN ('expense', 'income')),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  category_slug_snapshot text NOT NULL,
  category_name_zh_snapshot text NOT NULL,
  category_name_en_snapshot text NOT NULL,
  icon_key_snapshot text NOT NULL DEFAULT 'receipt',
  color_hex_snapshot text NOT NULL DEFAULT '#EF4444',
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  description text NOT NULL,
  payment_method text NOT NULL DEFAULT 'octopus',
  tx_date date NOT NULL DEFAULT CURRENT_DATE,
  input_mode text NOT NULL DEFAULT 'chat' CHECK (input_mode IN ('chat', 'voice', 'manual')),
  raw_input text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON public.transactions (user_id, tx_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_category
  ON public.transactions (user_id, type, category_slug_snapshot);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- 4. Conversational Chat Messages (小乖記賬-style chat history linked to transaction IDs)
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  input_mode text NOT NULL DEFAULT 'chat',
  provider text,
  transaction_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_user_created
  ON public.chat_messages (user_id, created_at DESC);

-- 5. Keep-Alive Heartbeats (for scheduled GitHub Actions ping to prevent free-tier pause)
CREATE TABLE IF NOT EXISTS public.keepalive_heartbeats (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_ping_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Strict Row-Level Security (RLS) — Complete Multi-User Isolation
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keepalive_heartbeats ENABLE ROW LEVEL SECURITY;

-- Profiles policies
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id AND is_approved = false);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Categories policies (only approved owners can access their own categories)
DROP POLICY IF EXISTS "categories_all_own" ON public.categories;
CREATE POLICY "categories_all_own"
  ON public.categories FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  );

-- Transactions policies (strictly isolated per approved user)
DROP POLICY IF EXISTS "transactions_all_own" ON public.transactions;
CREATE POLICY "transactions_all_own"
  ON public.transactions FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  );

-- Chat messages policies (strictly isolated per approved user)
DROP POLICY IF EXISTS "chat_messages_all_own" ON public.chat_messages;
CREATE POLICY "chat_messages_all_own"
  ON public.chat_messages FOR ALL
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_approved = true
    )
  );

-- Keep-alive table: no public client access (service_role bypasses RLS)

-- ============================================================================
-- Helper RPC: Seed Default HK Expense & Income Categories for a User
-- ============================================================================
CREATE OR REPLACE FUNCTION public.seed_default_categories_for_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  INSERT INTO public.categories (user_id, slug, type, name_zh, name_en, icon_key, color_hex, sort_order)
  VALUES
    -- 10 HK Expense Categories
    (p_user_id, 'food',          'expense', '餐飲美食', 'Food & Dining',   'food',          '#EF4444', 10),
    (p_user_id, 'transport',     'expense', '交通出行', 'Transport',       'transport',     '#0EA5E9', 20),
    (p_user_id, 'groceries',     'expense', '超市買餸', 'Groceries',       'groceries',     '#10B981', 30),
    (p_user_id, 'shopping',      'expense', '購物服飾', 'Shopping',        'shopping',      '#EC4899', 40),
    (p_user_id, 'entertainment', 'expense', '娛樂消遣', 'Entertainment',   'entertainment', '#8B5CF6', 50),
    (p_user_id, 'housing',       'expense', '住屋水電', 'Housing & Bills', 'housing',       '#F59E0B', 60),
    (p_user_id, 'health',        'expense', '醫療健康', 'Health',          'health',        '#14B8A6', 70),
    (p_user_id, 'education',     'expense', '教育進修', 'Education',       'education',     '#3B82F6', 80),
    (p_user_id, 'gifts',         'expense', '人情禮物', 'Gifts & Social',  'gifts',         '#F97316', 90),
    (p_user_id, 'other_expense', 'expense', '其他支出', 'Other Expense',   'other',         '#64748B', 100),
    -- 6 HK Income Categories
    (p_user_id, 'salary',        'income',  '糧單薪金', 'Salary',          'salary',        '#10B981', 110),
    (p_user_id, 'bonus',         'income',  '獎金花紅', 'Bonus',           'bonus',         '#F59E0B', 120),
    (p_user_id, 'side_income',   'income',  '兼職外快', 'Side Income',     'side_income',   '#06B6D4', 130),
    (p_user_id, 'investment',    'income',  '投資回報', 'Investment',      'investment',    '#6366F1', 140),
    (p_user_id, 'rebate',        'income',  '退稅/禮金', 'Rebate & Gift',  'rebate',        '#EC4899', 150),
    (p_user_id, 'other_income',  'income',  '其他收入', 'Other Income',    'other',         '#64748B', 160)
  ON CONFLICT (user_id, slug) DO NOTHING;
END;
$$;
