CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT 'New chat',
  pinned boolean NOT NULL DEFAULT false,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_user_recent_idx ON public.conversations (user_id, last_message_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;
GRANT ALL ON public.conversations TO service_role;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own conversations select" ON public.conversations FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own conversations insert" ON public.conversations FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own conversations update" ON public.conversations FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own conversations delete" ON public.conversations FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL DEFAULT '',
  proposals jsonb NOT NULL DEFAULT '[]'::jsonb,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  mode text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversation_messages_conv_idx ON public.conversation_messages (conversation_id, created_at);
CREATE INDEX conversation_messages_user_idx ON public.conversation_messages (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_messages TO authenticated;
GRANT ALL ON public.conversation_messages TO service_role;
ALTER TABLE public.conversation_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own messages select" ON public.conversation_messages FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own messages insert" ON public.conversation_messages FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND conversation_id IN (SELECT id FROM public.conversations WHERE user_id = (select auth.uid())));
CREATE POLICY "Own messages update" ON public.conversation_messages FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own messages delete" ON public.conversation_messages FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.playbook_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  source text,
  search tsvector,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX playbook_entries_user_idx ON public.playbook_entries (user_id, updated_at DESC);
CREATE INDEX playbook_entries_search_idx ON public.playbook_entries USING gin (search);
CREATE INDEX playbook_entries_tags_idx ON public.playbook_entries USING gin (tags);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.playbook_entries TO authenticated;
GRANT ALL ON public.playbook_entries TO service_role;
ALTER TABLE public.playbook_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own playbook select" ON public.playbook_entries FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own playbook insert" ON public.playbook_entries FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own playbook update" ON public.playbook_entries FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own playbook delete" ON public.playbook_entries FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE FUNCTION public.playbook_entries_before_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.search :=
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(array_to_string(NEW.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('english', coalesce(NEW.content, '')), 'C');
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER playbook_entries_before_write BEFORE INSERT OR UPDATE ON public.playbook_entries
  FOR EACH ROW EXECUTE FUNCTION public.playbook_entries_before_write();

CREATE FUNCTION public.match_playbook(q text, max_results int DEFAULT 4)
RETURNS TABLE (id uuid, title text, content text, tags text[], source text, rank real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH query AS (
    SELECT string_agg('''' || replace(lexeme, '''', '''''') || '''', ' | ')::tsquery AS tsq
    FROM unnest(to_tsvector('english', left(coalesce(q, ''), 2000)))
  )
  SELECT p.id, p.title, p.content, p.tags, p.source, ts_rank(p.search, query.tsq) AS rank
  FROM public.playbook_entries p, query
  WHERE query.tsq IS NOT NULL
    AND p.user_id = (select auth.uid())
    AND p.search @@ query.tsq
  ORDER BY rank DESC, p.updated_at DESC
  LIMIT least(greatest(max_results, 1), 8);
$$;
REVOKE EXECUTE ON FUNCTION public.match_playbook(text, int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.match_playbook(text, int) TO authenticated, service_role;

ALTER TABLE public.tasks
  ADD COLUMN scheduled_start timestamptz,
  ADD COLUMN scheduled_end timestamptz,
  ADD COLUMN source_key text,
  ADD COLUMN google_event_id text,
  ADD COLUMN reschedule_count integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX tasks_user_source_key_idx ON public.tasks (user_id, source_key) WHERE source_key IS NOT NULL;
CREATE INDEX tasks_user_scheduled_idx ON public.tasks (user_id, scheduled_start) WHERE scheduled_start IS NOT NULL;

ALTER TABLE public.outcomes ADD COLUMN source_key text;
CREATE UNIQUE INDEX outcomes_user_source_key_idx ON public.outcomes (user_id, source_key) WHERE source_key IS NOT NULL;

ALTER TABLE public.profiles
  ADD COLUMN nudges_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN quiet_hours_start text NOT NULL DEFAULT '21:00',
  ADD COLUMN quiet_hours_end text NOT NULL DEFAULT '08:00',
  ADD COLUMN nudge_snoozed_until timestamptz,
  ADD COLUMN nudge_dismissed_on date;