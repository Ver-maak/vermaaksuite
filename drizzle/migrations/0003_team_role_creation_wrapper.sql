CREATE FUNCTION public.create_organisation_role(p_org uuid,p_name text,p_permissions text[]) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$ SELECT public.save_organisation_role(p_org,NULL,p_name,p_permissions); $$;
REVOKE ALL ON FUNCTION public.create_organisation_role(uuid,text,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organisation_role(uuid,text,text[]) TO authenticated;
CREATE INDEX membership_roles_definition_idx ON public.membership_roles(organisation_id,role_definition_id);
CREATE INDEX invitation_role_idx ON public.organisation_invitations(organisation_id,role_definition_id);
CREATE INDEX invitation_email_time_idx ON public.organisation_invitations(email,created_at DESC);
CREATE INDEX invitation_sender_idx ON public.organisation_invitations(invited_by);