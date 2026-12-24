DROP POLICY IF EXISTS app_catalogue_read ON public.app_catalogue;
REVOKE ALL ON public.app_catalogue FROM anon, authenticated;
COMMENT ON TABLE public.app_catalogue IS 'Release status of each application. No direct reads: members and staff reach it only through the database functions that check who is asking.';