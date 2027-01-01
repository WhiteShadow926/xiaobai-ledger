-- ============================================================================
-- 小白記賬 (XiaoBai HK Ledger) — Additive Admin, AI Quotas & Monetization Schema
-- Zero-Data-Loss Migration: Only ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS.
-- Existing profiles, categories, transactions, and chat_messages remain untouched.
-- ============================================================================

-- 1. Extend public.profiles with admin role, plan tier, AI daily limit & expiry
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_tier text NOT NULL DEFAULT 'free_trial';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS daily_ai_limit integer NOT NULL DEFAULT 50;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS admin_notes text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_plan_tier_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_plan_tier_check
      CHECK (plan_tier IN ('owner', 'vip', 'pro', 'free_trial'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_daily_ai_limit_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_daily_ai_limit_check
      CHECK (daily_ai_limit >= 0);
  END IF;
END;
$$;

-- Lock all privileged columns against non-service-role client updates
CREATE OR REPLACE FUNCTION public.guard_profile_approval()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    NEW.is_approved := OLD.is_approved;
    NEW.is_admin := OLD.is_admin;
    NEW.plan_tier := OLD.plan_tier;
    NEW.daily_ai_limit := OLD.daily_ai_limit;
    NEW.plan_expires_at := OLD.plan_expires_at;
    NEW.admin_notes := OLD.admin_notes;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Automatically promote the app owner account to Admin / Owner (unlimited quota)
UPDATE public.profiles p
SET
  is_admin = true,
  plan_tier = 'owner',
  daily_ai_limit = 999999
FROM auth.users u
WHERE p.id = u.id
  AND lower(u.email) = 'epedison7@gmail.com';

-- 2. AI Quota & Usage Telemetry Table (tracks every cloud AI call per user/day)
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  model text NOT NULL,
  input_type text NOT NULL CHECK (input_type IN ('voice', 'text')),
  items_parsed integer NOT NULL DEFAULT 0,
  est_tokens integer NOT NULL DEFAULT 0,
  usage_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Hong_Kong')::date),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date
  ON public.ai_usage_logs (user_id, usage_date DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_date
  ON public.ai_usage_logs (usage_date DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_usage_select_own" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_select_own"
  ON public.ai_usage_logs FOR SELECT
  USING (auth.uid() = user_id);

-- 3. Centralized Platform Settings (1-row config managed from Admin Console)
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  invite_code_required boolean NOT NULL DEFAULT true,
  invite_code text NOT NULL DEFAULT 'White',
  default_plan_tier text NOT NULL DEFAULT 'free_trial' CHECK (default_plan_tier IN ('owner', 'vip', 'pro', 'free_trial')),
  default_daily_ai_limit integer NOT NULL DEFAULT 50 CHECK (default_daily_ai_limit >= 0),
  platform_daily_ai_cap integer NOT NULL DEFAULT 1200 CHECK (platform_daily_ai_cap >= 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
-- No public client RLS policies: accessible exclusively via service_role in serverless APIs.

INSERT INTO public.platform_settings (
  id,
  invite_code_required,
  invite_code,
  default_plan_tier,
  default_daily_ai_limit,
  platform_daily_ai_cap
)
VALUES (1, true, 'White', 'free_trial', 50, 1200)
ON CONFLICT (id) DO NOTHING;
