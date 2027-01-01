ALTER POLICY "own context settings select" ON public.context_settings USING ((select auth.uid()) = user_id);
ALTER POLICY "own context settings insert" ON public.context_settings WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "own context settings update" ON public.context_settings USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "own context settings delete" ON public.context_settings USING ((select auth.uid()) = user_id);
ALTER POLICY "own context imports select" ON public.context_imports USING ((select auth.uid()) = user_id);
ALTER POLICY "own context imports insert" ON public.context_imports WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "own context imports update" ON public.context_imports USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "own context imports delete" ON public.context_imports USING ((select auth.uid()) = user_id);