ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS telegram_symbols TEXT[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS public.telegram_signal_deliveries (
  signal_key TEXT NOT NULL,
  user_profile_id UUID NOT NULL
    REFERENCES public.user_profiles (id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (signal_key, user_profile_id)
);

CREATE INDEX IF NOT EXISTS telegram_signal_deliveries_updated_at_idx
  ON public.telegram_signal_deliveries (updated_at);

ALTER TABLE public.telegram_signal_deliveries ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_telegram_signal_delivery(
  p_signal_key TEXT,
  p_user_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.telegram_signal_deliveries AS delivery (
    signal_key,
    user_profile_id,
    status,
    updated_at
  )
  VALUES (p_signal_key, p_user_profile_id, 'sending', NOW())
  ON CONFLICT (signal_key, user_profile_id)
  DO UPDATE SET
    status = 'sending',
    updated_at = NOW()
  WHERE delivery.status = 'failed'
    OR (
      delivery.status = 'sending'
      AND delivery.updated_at < NOW() - INTERVAL '10 minutes'
    );

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_telegram_signal_delivery(TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_telegram_signal_delivery(TEXT, UUID)
  TO service_role;
