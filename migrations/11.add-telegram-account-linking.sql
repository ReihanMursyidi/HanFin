ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS telegram_link_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS telegram_link_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_telegram_chat_id_unique
  ON public.user_profiles (telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL AND telegram_chat_id <> '';
