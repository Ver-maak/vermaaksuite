CREATE TABLE public.books_form_progress (
 organisation_id uuid NOT NULL REFERENCES public.organisations(id),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 form_key text NOT NULL,
 payload jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organisation_id,user_id,form_key)
);
CREATE INDEX books_form_progress_user_idx ON public.books_form_progress(user_id);
GRANT SELECT ON public.books_form_progress TO authenticated;
GRANT ALL ON public.books_form_progress TO service_role;
ALTER TABLE public.books_form_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY form_progress_read ON public.books_form_progress FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()) AND public.has_organisation_permission(organisation_id,'books.manage'));
CREATE FUNCTION public.save_books_form_progress(p_org uuid,p_key text,p_payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'Books management access required'; END IF;
 IF length(p_key)>160 OR octet_length(coalesce(p_payload,'{}')::text)>100000 THEN RAISE EXCEPTION 'Form progress is too large'; END IF;
 IF p_payload IS NULL THEN DELETE FROM public.books_form_progress WHERE organisation_id=p_org AND user_id=auth.uid() AND form_key=p_key;
 ELSE INSERT INTO public.books_form_progress(organisation_id,user_id,form_key,payload) VALUES(p_org,auth.uid(),p_key,p_payload) ON CONFLICT(organisation_id,user_id,form_key) DO UPDATE SET payload=excluded.payload,updated_at=now(); END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_books_form_progress(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_books_form_progress(uuid,text,jsonb) TO authenticated,service_role;