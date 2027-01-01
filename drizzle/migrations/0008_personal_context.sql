CREATE TABLE public.context_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sources jsonb NOT NULL DEFAULT '{}'::jsonb,
  gmail_labels text[] NOT NULL DEFAULT '{}',
  gmail_days integer NOT NULL DEFAULT 3 CHECK (gmail_days BETWEEN 1 AND 30),
  docs jsonb NOT NULL DEFAULT '[]'::jsonb,
  auto_refresh boolean NOT NULL DEFAULT false,
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.context_settings TO authenticated;
GRANT ALL ON public.context_settings TO service_role;
ALTER TABLE public.context_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own context settings select" ON public.context_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own context settings insert" ON public.context_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own context settings update" ON public.context_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own context settings delete" ON public.context_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.context_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('chatgpt','claude','whatsapp','messenger')),
  source_key text NOT NULL CHECK (char_length(source_key) BETWEEN 1 AND 200),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  occurred_at timestamptz,
  message_count integer NOT NULL DEFAULT 0,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 24000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, source_key)
);
CREATE INDEX context_imports_user_idx ON public.context_imports (user_id, created_at DESC, id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.context_imports TO authenticated;
GRANT ALL ON public.context_imports TO service_role;
ALTER TABLE public.context_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own context imports select" ON public.context_imports FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own context imports insert" ON public.context_imports FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own context imports update" ON public.context_imports FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own context imports delete" ON public.context_imports FOR DELETE TO authenticated USING (auth.uid() = user_id);