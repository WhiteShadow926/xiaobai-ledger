-- ============================================================================
-- 小白記賬 (XiaoBai HK Ledger) v1.2.0 — Phone Auto-Record Webhooks,
-- Screenshot Quota Control & Optional Personal AI Keys (BYOK)
-- 100% Additive & Bi-Directionally Compatible with v1.1.0 Rollbacks!
-- ============================================================================

-- 1. Extend public.profiles with daily_screenshot_limit (DEFAULT 5 for v1.1.0 rollback safety)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS daily_screenshot_limit integer NOT NULL DEFAULT 5;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_daily_screenshot_limit_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_daily_screenshot_limit_check
      CHECK (daily_screenshot_limit >= 0);
  END IF;
END;
$$;

-- Owner gets unlimited screenshots
UPDATE public.profiles p
SET daily_screenshot_limit = 999999
FROM auth.users u
WHERE p.id = u.id
  AND lower(u.email) = 'epedison7@gmail.com';

-- Lock privileged columns including daily_screenshot_limit against client self-updates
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
    NEW.daily_screenshot_limit := OLD.daily_screenshot_limit;
    NEW.plan_expires_at := OLD.plan_expires_at;
    NEW.admin_notes := OLD.admin_notes;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 2. Extend public.platform_settings with default_daily_screenshot_limit
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS default_daily_screenshot_limit integer NOT NULL DEFAULT 5;

-- 3. Widen input_mode & input_type CHECK constraints cleanly (v1.1.0 reads all safely)
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_input_mode_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_input_mode_check
  CHECK (input_mode IN ('chat', 'voice', 'manual', 'webhook', 'screenshot'));

ALTER TABLE public.ai_usage_logs
  DROP CONSTRAINT IF EXISTS ai_usage_logs_input_type_check;
ALTER TABLE public.ai_usage_logs
  ADD CONSTRAINT ai_usage_logs_input_type_check
  CHECK (input_type IN ('voice', 'text', 'screenshot'));

ALTER TABLE public.ai_usage_logs
  ADD COLUMN IF NOT EXISTS key_source text NOT NULL DEFAULT 'platform';

-- 4. Opt-in Phone Auto-Record Webhooks (iOS Shortcuts / Android MacroDroid)
CREATE TABLE IF NOT EXISTS public.user_webhooks (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  encrypted_token text NOT NULL,
  token_preview text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  total_triggers integer NOT NULL DEFAULT 0,
  zero_ai_triggers integer NOT NULL DEFAULT 0,
  last_triggered_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_webhooks_hash
  ON public.user_webhooks (token_hash);

ALTER TABLE public.user_webhooks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_webhooks_select_own" ON public.user_webhooks;
CREATE POLICY "user_webhooks_select_own"
  ON public.user_webhooks FOR SELECT
  USING (auth.uid() = user_id);

-- 5. Optional Bring Your Own AI Key (AES-256-GCM encrypted server-side only)
CREATE TABLE IF NOT EXISTS public.user_ai_keys (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('gemini', 'openai_compat')),
  encrypted_key text NOT NULL,
  key_preview text NOT NULL,
  base_url text NULL,
  model_name text NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  last_tested_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_ai_keys ENABLE ROW LEVEL SECURITY;
-- No public client SELECT policy on user_ai_keys: decrypted & accessed strictly via service_role in serverless APIs.
