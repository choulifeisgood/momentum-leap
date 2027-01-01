ALTER TABLE public.profiles ADD COLUMN assistant_access_paused boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.approved_methods(env text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'version', r.version,
    'methods', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', l->>'id',
        'title', left(COALESCE(l->>'title', ''), 200),
        'domain', left(COALESCE(l->>'domain', ''), 80),
        'applies_when', left(COALESCE(l->>'applies_when', ''), 600),
        'abstain_when', left(COALESCE(l->>'abstain_when', ''), 600),
        'action', left(COALESCE(l->>'action', ''), 1200),
        'tags', CASE WHEN jsonb_typeof(l->'tags') = 'array' THEN l->'tags' ELSE '[]'::jsonb END
      ))
      FROM (SELECT l FROM jsonb_array_elements(CASE WHEN jsonb_typeof(r.snapshot->'lessons') = 'array' THEN r.snapshot->'lessons' ELSE '[]'::jsonb END) AS l LIMIT 200) s
    ), '[]'::jsonb)
  )
  FROM public.studio_releases r
  WHERE r.is_active AND r.environment = env AND env IN ('preview', 'published')
  LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.approved_methods(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approved_methods(text) TO authenticated, service_role;