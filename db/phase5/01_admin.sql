-- Phase 5: Vermaak operations (staff) area. Staff roles live apart from customer roles.
CREATE TABLE public.staff_members (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role IN ('super_admin','operations','support','finance','read_only')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
 added_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.staff_audit_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, actor_role text NOT NULL, action text NOT NULL,
 target_type text NOT NULL, target_id text NOT NULL DEFAULT '', organisation_id uuid, reason text NOT NULL DEFAULT '',
 before_value jsonb, after_value jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX staff_audit_created_idx ON public.staff_audit_log(created_at DESC);
CREATE INDEX staff_audit_org_idx ON public.staff_audit_log(organisation_id);
CREATE TABLE public.user_access (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 status text NOT NULL CHECK (status IN ('active','deactivated')), reason text NOT NULL DEFAULT '', changed_by uuid, changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.organisation_plans (
 organisation_id uuid PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
 plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','starter','business','enterprise')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('trial','active','past_due','cancelled')),
 trial_ends_on date, member_limit integer CHECK (member_limit>0), legal_entity_limit integer CHECK (legal_entity_limit>0),
 notes text NOT NULL DEFAULT '', updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.organisation_kyc_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 decision text NOT NULL CHECK (decision IN ('approved','rejected','more_information')), notes text NOT NULL DEFAULT '', internal_notes text NOT NULL DEFAULT '',
 reviewer_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX kyc_reviews_org_idx ON public.organisation_kyc_reviews(organisation_id,created_at DESC);
CREATE TABLE public.app_catalogue (
 app_key text PRIMARY KEY CHECK (app_key IN ('crm','books','expense','projects','drive','forms','campaigns')),
 release_status text NOT NULL DEFAULT 'coming_soon' CHECK (release_status IN ('coming_soon','early_access','released','paused')),
 built boolean NOT NULL DEFAULT false, flags jsonb NOT NULL DEFAULT '{}'::jsonb, updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.app_catalogue(app_key,release_status,built) VALUES ('books','released',true),('crm','coming_soon',false),('expense','coming_soon',false),('projects','coming_soon',false),('drive','coming_soon',false),('forms','coming_soon',false),('campaigns','coming_soon',false);
CREATE TABLE public.organisation_app_access (
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, app_key text NOT NULL REFERENCES public.app_catalogue(app_key),
 access text NOT NULL CHECK (access IN ('early_access','blocked')), reason text NOT NULL DEFAULT '', changed_by uuid, changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organisation_id,app_key));
CREATE INDEX organisation_app_access_app_idx ON public.organisation_app_access(app_key);
ALTER TABLE public.support_requests ADD COLUMN priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')), ADD COLUMN assignee_id uuid, ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.support_requests DROP CONSTRAINT support_requests_status_check;
ALTER TABLE public.support_requests ADD CONSTRAINT support_requests_status_check CHECK (status IN ('received','in_progress','waiting_customer','resolved','closed'));
CREATE TABLE public.support_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES public.support_requests(id) ON DELETE CASCADE,
 author_id uuid NOT NULL, from_staff boolean NOT NULL DEFAULT false, internal boolean NOT NULL DEFAULT false,
 body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 4000), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX support_messages_request_idx ON public.support_messages(request_id,created_at);
CREATE TABLE public.announcements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 160), body text NOT NULL CHECK (length(trim(body)) BETWEEN 3 AND 2000),
 kind text NOT NULL DEFAULT 'info' CHECK (kind IN ('info','maintenance')), audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all','selected')), organisation_ids uuid[] NOT NULL DEFAULT '{}',
 starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL, cancelled_at timestamptz, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX announcements_window_idx ON public.announcements(ends_at);
CREATE TABLE public.system_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK (kind IN ('client_error','failed_action','import_failure','email_failure')),
 organisation_id uuid, user_id uuid, message text NOT NULL, detail jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX system_events_created_idx ON public.system_events(created_at DESC);
CREATE INDEX system_events_user_idx ON public.system_events(user_id,created_at DESC);
CREATE TABLE public.support_access_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 requested_by uuid NOT NULL, reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 10 AND 500),
 status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','denied','revoked')),
 decided_by uuid, decided_at timestamptz, expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX support_access_org_idx ON public.support_access_grants(organisation_id,created_at DESC);
CREATE INDEX support_access_staff_idx ON public.support_access_grants(requested_by);

-- Nothing here is writable or readable directly, except a member's own support messages.
DO $do$ DECLARE v_t text; BEGIN
 FOREACH v_t IN ARRAY ARRAY['staff_members','staff_audit_log','user_access','organisation_plans','organisation_kyc_reviews','app_catalogue','organisation_app_access','support_messages','announcements','system_events','support_access_grants'] LOOP
  EXECUTE format('GRANT ALL ON public.%I TO service_role',v_t);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_t);
 END LOOP;
END $do$;
GRANT SELECT ON public.support_messages, public.app_catalogue TO authenticated;
CREATE POLICY support_messages_read_own ON public.support_messages FOR SELECT TO authenticated USING (NOT internal AND request_id IN (SELECT id FROM public.support_requests WHERE user_id=(SELECT auth.uid())));
CREATE POLICY app_catalogue_read ON public.app_catalogue FOR SELECT TO authenticated USING (true);
CREATE FUNCTION public.protect_staff_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'The staff audit log cannot be changed'; END $$;
CREATE TRIGGER staff_audit_immutable BEFORE UPDATE OR DELETE ON public.staff_audit_log FOR EACH ROW EXECUTE FUNCTION public.protect_staff_audit();

CREATE FUNCTION public.staff_role_permissions(p_role text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE p_role
  WHEN 'super_admin' THEN ARRAY['overview.view','orgs.view','orgs.suspend','users.view','users.manage','kyc.review','apps.manage','support.view','support.manage','plans.view','plans.manage','announcements.manage','health.view','audit.view','staff.manage','access.request']
  WHEN 'operations' THEN ARRAY['overview.view','orgs.view','orgs.suspend','users.view','users.manage','kyc.review','apps.manage','support.view','plans.view','announcements.manage','health.view','audit.view']
  WHEN 'support' THEN ARRAY['overview.view','orgs.view','users.view','support.view','support.manage','access.request','health.view']
  WHEN 'finance' THEN ARRAY['overview.view','orgs.view','plans.view','plans.manage']
  WHEN 'read_only' THEN ARRAY['overview.view','orgs.view','users.view','support.view','plans.view']
  ELSE ARRAY[]::text[] END;
$$;
-- Staff permission: an active staff member, with the role's permission, signed in with a second factor.
CREATE FUNCTION public.staff_can(p_permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND coalesce(auth.jwt()->>'aal','')='aal2'
  AND EXISTS(SELECT 1 FROM public.staff_members s WHERE s.user_id=auth.uid() AND s.status='active' AND p_permission=ANY(public.staff_role_permissions(s.role)));
$$;
CREATE FUNCTION public.staff_status() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce((SELECT jsonb_build_object('staff',true,'role',s.role,'secondFactor',coalesce(auth.jwt()->>'aal','')='aal2','permissions',to_jsonb(public.staff_role_permissions(s.role))) FROM public.staff_members s WHERE s.user_id=auth.uid() AND s.status='active'),jsonb_build_object('staff',false));
$$;
CREATE FUNCTION public.staff_require(p_permission text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN IF NOT public.staff_can(p_permission) THEN RAISE EXCEPTION 'Not found'; END IF; END $$;
CREATE FUNCTION public.staff_log(p_action text,p_type text,p_id text,p_org uuid,p_reason text,p_before jsonb,p_after jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 INSERT INTO public.staff_audit_log(actor_id,actor_role,action,target_type,target_id,organisation_id,reason,before_value,after_value)
 SELECT auth.uid(),s.role,p_action,p_type,coalesce(p_id,''),p_org,left(trim(coalesce(p_reason,'')),500),p_before,p_after FROM public.staff_members s WHERE s.user_id=auth.uid();
$$;

-- Suspension and deactivation are enforced where every permission starts.
CREATE OR REPLACE FUNCTION public.is_active_member(org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT EXISTS(SELECT 1 FROM public.organisation_memberships m JOIN public.organisations o ON o.id=m.organisation_id WHERE m.organisation_id=org AND m.user_id=auth.uid() AND m.status='active' AND o.status='active')
  AND NOT EXISTS(SELECT 1 FROM public.user_access a WHERE a.user_id=auth.uid() AND a.status='deactivated');
$function$;
CREATE FUNCTION public.protect_organisation_status() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND current_user IN ('authenticated','anon') THEN RAISE EXCEPTION 'Only Vermaak can change whether an organisation is suspended'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER organisation_status_guard BEFORE UPDATE ON public.organisations FOR EACH ROW EXECUTE FUNCTION public.protect_organisation_status();
CREATE OR REPLACE FUNCTION public.app_is_released(app text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT EXISTS(SELECT 1 FROM public.app_catalogue c WHERE c.app_key=app AND c.built AND c.release_status IN ('released','early_access'));
$function$;
CREATE FUNCTION public.app_available(org uuid, app text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.app_catalogue c WHERE c.app_key=app AND c.built AND (
   (c.release_status='released' AND NOT EXISTS(SELECT 1 FROM public.organisation_app_access x WHERE x.organisation_id=org AND x.app_key=app AND x.access='blocked'))
   OR (c.release_status='early_access' AND EXISTS(SELECT 1 FROM public.organisation_app_access x WHERE x.organisation_id=org AND x.app_key=app AND x.access='early_access'))));
$$;
CREATE OR REPLACE FUNCTION public.app_is_open(org uuid, app text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT public.app_available(org,app)
  AND EXISTS(SELECT 1 FROM public.organisation_apps a WHERE a.organisation_id=org AND a.app_key=app AND a.status='active')
  AND EXISTS(SELECT 1 FROM public.user_dashboard_apps u WHERE u.organisation_id=org AND u.app_key=app AND u.user_id=auth.uid());
$function$;

-- Members: what they can see of Vermaak's side.
CREATE FUNCTION public.get_workspace_notices(p_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 RETURN jsonb_build_object(
  'deactivated',EXISTS(SELECT 1 FROM public.user_access WHERE user_id=auth.uid() AND status='deactivated'),
  'suspended',(SELECT coalesce(jsonb_agg(o.name),'[]'::jsonb) FROM public.organisation_memberships m JOIN public.organisations o ON o.id=m.organisation_id WHERE m.user_id=auth.uid() AND m.status='active' AND o.status='suspended'),
  'announcements',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'kind',a.kind,'endsAt',a.ends_at) ORDER BY a.starts_at DESC),'[]'::jsonb) FROM public.announcements a WHERE a.cancelled_at IS NULL AND now() BETWEEN a.starts_at AND a.ends_at AND (a.audience='all' OR (p_org IS NOT NULL AND public.is_active_member(p_org) AND p_org=ANY(a.organisation_ids)))),
  'supportAccess',CASE WHEN p_org IS NOT NULL AND public.is_active_member(p_org) THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'reason',g.reason,'expiresAt',g.expires_at,'staffName',(SELECT full_name FROM public.profiles WHERE id=g.requested_by),'createdAt',g.created_at) ORDER BY g.created_at DESC),'[]'::jsonb) FROM public.support_access_grants g WHERE g.organisation_id=p_org AND ((g.status='approved' AND g.expires_at>now()) OR (g.status='requested' AND public.is_organisation_owner(p_org)))) ELSE '[]'::jsonb END,
  'isOwner',p_org IS NOT NULL AND public.is_organisation_owner(p_org),
  'kycReview',CASE WHEN p_org IS NOT NULL AND public.has_role_permission(p_org,'organisation.edit') THEN (SELECT jsonb_build_object('decision',r.decision,'notes',r.notes,'at',r.created_at) FROM public.organisation_kyc_reviews r WHERE r.organisation_id=p_org ORDER BY r.created_at DESC LIMIT 1) END);
END $$;
CREATE FUNCTION public.decide_support_access(p_grant uuid,p_approve boolean,p_hours integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_g public.support_access_grants;
BEGIN
 SELECT * INTO v_g FROM public.support_access_grants WHERE id=p_grant FOR UPDATE;
 IF v_g.id IS NULL OR NOT public.is_organisation_owner(v_g.organisation_id) THEN RAISE EXCEPTION 'Only an organisation owner can decide this'; END IF;
 IF v_g.status='requested' THEN
  IF p_approve AND coalesce(p_hours,0) NOT BETWEEN 1 AND 72 THEN RAISE EXCEPTION 'Choose between 1 and 72 hours'; END IF;
  UPDATE public.support_access_grants SET status=CASE WHEN p_approve THEN 'approved' ELSE 'denied' END,decided_by=auth.uid(),decided_at=now(),expires_at=CASE WHEN p_approve THEN now()+make_interval(hours=>p_hours) END WHERE id=p_grant;
 ELSIF v_g.status='approved' AND NOT p_approve THEN
  UPDATE public.support_access_grants SET status='revoked',decided_by=auth.uid(),decided_at=now() WHERE id=p_grant;
 ELSE RAISE EXCEPTION 'This request can no longer be changed'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action,detail) VALUES(v_g.organisation_id,auth.uid(),'support_access',p_grant,CASE WHEN v_g.status='approved' THEN 'revoke' WHEN p_approve THEN 'approve' ELSE 'deny' END,jsonb_build_object('hours',p_hours));
 PERFORM public.notify_user(v_g.requested_by,NULL,'admin','Support access '||CASE WHEN v_g.status='approved' THEN 'revoked' WHEN p_approve THEN 'approved' ELSE 'declined' END,'An organisation owner responded to your access request.','/admin?tab=organisations&id='||v_g.organisation_id::text);
END $$;
CREATE FUNCTION public.log_system_event(p_kind text,p_org uuid,p_message text,p_detail jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR p_kind NOT IN('client_error','failed_action','import_failure') THEN RETURN; END IF;
 IF (SELECT count(*) FROM public.system_events WHERE user_id=auth.uid() AND created_at>now()-interval '1 hour')>=30 THEN RETURN; END IF;
 INSERT INTO public.system_events(kind,organisation_id,user_id,message,detail) VALUES(p_kind,CASE WHEN p_org IS NOT NULL AND public.is_active_member(p_org) THEN p_org END,auth.uid(),left(coalesce(p_message,''),300),jsonb_build_object('where',left(coalesce(p_detail->>'where',''),200)));
END $$;
CREATE FUNCTION public.get_my_support_requests() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'subject',r.subject,'message',r.message,'category',r.category,'status',r.status,'createdAt',r.created_at,
  'messages',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'body',m.body,'fromStaff',m.from_staff,'at',m.created_at) ORDER BY m.created_at),'[]'::jsonb) FROM public.support_messages m WHERE m.request_id=r.id AND NOT m.internal)) ORDER BY r.created_at DESC),'[]'::jsonb)
 FROM (SELECT * FROM public.support_requests WHERE user_id=auth.uid() ORDER BY created_at DESC LIMIT 50) r;
$$;
CREATE FUNCTION public.reply_support_request(p_request uuid,p_body text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.support_requests WHERE id=p_request AND user_id=auth.uid() AND status<>'closed') THEN RAISE EXCEPTION 'This request is closed or was not found'; END IF;
 IF (SELECT count(*) FROM public.support_messages WHERE author_id=auth.uid() AND created_at>now()-interval '1 day')>=50 THEN RAISE EXCEPTION 'You have sent many messages today. Please wait before sending another.'; END IF;
 INSERT INTO public.support_messages(request_id,author_id,body) VALUES(p_request,auth.uid(),trim(p_body));
 UPDATE public.support_requests SET status=CASE WHEN status IN('waiting_customer','resolved') THEN 'in_progress' ELSE status END,updated_at=now() WHERE id=p_request;
END $$;

-- The first Super Admin: one time only, and only for an existing, verified account.
DO $do$ DECLARE v_user uuid; BEGIN
 IF EXISTS(SELECT 1 FROM public.staff_members) THEN RAISE EXCEPTION 'Staff already exist; the first Super Admin can only be set once'; END IF;
 SELECT u.id INTO v_user FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE lower(u.email)='vermaakinc1@gmail.com' AND u.email_confirmed_at IS NOT NULL;
 IF v_user IS NULL THEN RAISE EXCEPTION 'The first Super Admin needs an existing, verified account'; END IF;
 INSERT INTO public.staff_members(user_id,role,added_by) VALUES(v_user,'super_admin',NULL);
 INSERT INTO public.staff_audit_log(actor_id,actor_role,action,target_type,target_id,reason,after_value) VALUES(v_user,'super_admin','staff.seed','staff',v_user::text,'First Super Admin set by one-time setup',jsonb_build_object('role','super_admin'));
END $do$;

DO $do$ DECLARE v_f record; BEGIN
 FOR v_f IN SELECT p.oid::regprocedure AS sig,p.proname FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('protect_staff_audit','staff_role_permissions','staff_can','staff_status','staff_require','staff_log','protect_organisation_status','app_available','get_workspace_notices','decide_support_access','log_system_event','get_my_support_requests','reply_support_request','app_is_released','app_is_open','is_active_member') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',v_f.sig);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',v_f.sig);
  IF v_f.proname NOT IN ('protect_staff_audit','staff_log','protect_organisation_status','staff_require','staff_role_permissions') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',v_f.sig); END IF;
 END LOOP;
END $do$;
