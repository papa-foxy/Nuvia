-- "Lose fat & build muscle" was offered in the app but missing here, so saving
-- it failed and the old goal came back.
-- Run once in Supabase: SQL Editor → paste → Run.

alter type public.user_goal add value if not exists 'recomposition';
