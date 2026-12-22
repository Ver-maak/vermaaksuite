-- 1. apps.manage permission
ALTER TABLE public.organisation_role_definitions DROP CONSTRAINT organisation_role_definitions_permissions_check;
ALTER TABLE public.organisation_role_definitions ADD CONSTRAINT organisation_role_definitions_permissions_check CHECK (permissions <@ ARRAY['organisation.edit','structure.manage','team.invite','team.manage','apps.manage','books.view','books.manage','books.post']);

-- 2. organisation-level activation
CREATE TABLE public.organisation_apps (
 organisation_id uuid NOT NULL REFERENCES public.organisations(id),
 app_key text NOT NULL CHECK (app_key IN ('crm','books','expense','projects','drive','forms','campaigns')),
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
 activated_by uuid,
 activated_at timestamptz NOT NULL DEFAULT now(),
 deactivated_by uuid,
 deactivated_at timestamptz,
 PRIMARY KEY (organisation_id, app_key)
);
GRANT SELECT ON public.organisation_apps TO authenticated;
GRANT ALL ON public.organisation_apps TO service_role;
ALTER TABLE public.organisation_apps ENABLE ROW LEVEL SECURITY;
CREATE POLICY organisation_apps_member_read ON public.organisation_apps FOR SELECT TO authenticated USING (organisation_id IN (SELECT m.organisation_id FROM public.organisation_memberships m WHERE m.user_id=(SELECT auth.uid()) AND m.status='active'));
COMMENT ON TABLE public.organisation_apps IS 'Applications an organisation has activated. Deactivation blocks access and keeps data.';

INSERT INTO public.organisation_apps(organisation_id, app_key)
SELECT DISTINCT organisation_id, 'books' FROM public.books_settings ON CONFLICT DO NOTHING;
INSERT INTO public.organisation_apps(organisation_id, app_key)
SELECT DISTINCT organisation_id, 'books' FROM public.user_dashboard_apps WHERE app_key='books' ON CONFLICT DO NOTHING;

-- 3. access helpers
CREATE FUNCTION public.has_role_permission(org uuid, permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.is_active_member(org) AND (public.is_organisation_owner(org) OR EXISTS(SELECT 1 FROM public.organisation_memberships m JOIN public.membership_roles r ON r.membership_id=m.id AND r.organisation_id=m.organisation_id JOIN public.organisation_role_definitions d ON d.id=r.role_definition_id AND d.organisation_id=r.organisation_id WHERE m.organisation_id=org AND m.user_id=auth.uid() AND m.status='active' AND permission=ANY(d.permissions)));
$$;
CREATE FUNCTION public.app_is_released(app text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT app='books' $$;
CREATE FUNCTION public.app_is_open(org uuid, app text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.app_is_released(app)
  AND EXISTS(SELECT 1 FROM public.organisation_apps a WHERE a.organisation_id=org AND a.app_key=app AND a.status='active')
  AND EXISTS(SELECT 1 FROM public.user_dashboard_apps u WHERE u.organisation_id=org AND u.app_key=app AND u.user_id=auth.uid());
$$;
-- Application permissions now also need the application to be activated and added.
CREATE OR REPLACE FUNCTION public.has_organisation_permission(org uuid, permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.has_role_permission(org, permission) AND (permission NOT LIKE 'books.%' OR public.app_is_open(org,'books'));
$$;
-- Granting a role compares against the granter's role permissions, not their dashboard.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('create_team_invitation','update_team_member') LOOP
  EXECUTE replace(pg_get_functiondef(f.oid),'public.has_organisation_permission(p_org,permission)','public.has_role_permission(p_org,permission)');
 END LOOP;
END $$;

-- 4. profile preferences
ALTER TABLE public.profiles ADD COLUMN theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light','dark'));
ALTER TABLE public.profiles ADD COLUMN last_organisation_id uuid;
ALTER TABLE public.profiles ADD COLUMN dashboard_layout jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 5. notifications
CREATE TABLE public.notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 organisation_id uuid REFERENCES public.organisations(id),
 kind text NOT NULL CHECK (kind IN ('apps','team')),
 title text NOT NULL,
 body text NOT NULL DEFAULT '',
 link text NOT NULL DEFAULT '',
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON public.notifications(user_id, created_at DESC);
CREATE INDEX notifications_organisation_idx ON public.notifications(organisation_id);
GRANT SELECT ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_read_own ON public.notifications FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()));

CREATE FUNCTION public.notify_user(p_user uuid, p_org uuid, p_kind text, p_title text, p_body text, p_link text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_user IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND coalesce(notification_preferences->>p_kind,'true')<>'false') THEN RETURN; END IF;
 INSERT INTO public.notifications(user_id,organisation_id,kind,title,body,link) VALUES(p_user,p_org,p_kind,left(p_title,160),left(p_body,400),p_link);
END $$;
REVOKE ALL ON FUNCTION public.notify_user(uuid,uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.mark_notifications_read(p_ids uuid[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 UPDATE public.notifications SET read_at=now() WHERE user_id=auth.uid() AND read_at IS NULL AND (p_ids IS NULL OR id=ANY(p_ids));
END $$;

-- 6. application requests
CREATE TABLE public.app_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 app_key text NOT NULL CHECK (app_key IN ('crm','books','expense','projects','drive','forms','campaigns')),
 kind text NOT NULL CHECK (kind IN ('activation','notify')),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','fulfilled','dismissed','cancelled')),
 resolved_by uuid,
 resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX app_requests_one_open ON public.app_requests(organisation_id,user_id,app_key,kind) WHERE status='open';
CREATE INDEX app_requests_user_idx ON public.app_requests(user_id);
GRANT SELECT ON public.app_requests TO authenticated;
GRANT ALL ON public.app_requests TO service_role;
ALTER TABLE public.app_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_requests_read ON public.app_requests FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()) OR (kind='activation' AND public.has_role_permission(organisation_id,'apps.manage')));

CREATE FUNCTION public.app_label(app text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT CASE app WHEN 'crm' THEN 'CRM' ELSE initcap(app) END $$;

CREATE FUNCTION public.activate_organisation_app(p_org uuid, p_app text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; org_name text;
BEGIN
 SELECT name INTO org_name FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF auth.uid() IS NULL OR NOT public.has_role_permission(p_org,'apps.manage') THEN RAISE EXCEPTION 'You need permission to manage applications in this organisation'; END IF;
 IF NOT public.app_is_released(p_app) THEN RAISE EXCEPTION 'This application is coming soon and cannot be activated yet'; END IF;
 INSERT INTO public.organisation_apps(organisation_id,app_key,activated_by) VALUES(p_org,p_app,auth.uid())
 ON CONFLICT (organisation_id,app_key) DO UPDATE SET status='active',activated_by=auth.uid(),activated_at=now(),deactivated_by=NULL,deactivated_at=NULL WHERE public.organisation_apps.status<>'active';
 INSERT INTO public.user_dashboard_apps(organisation_id,user_id,app_key,position)
 VALUES(p_org,auth.uid(),p_app,coalesce((SELECT max(position)+1 FROM public.user_dashboard_apps WHERE organisation_id=p_org AND user_id=auth.uid()),0)) ON CONFLICT DO NOTHING;
 FOR r IN UPDATE public.app_requests SET status='fulfilled',resolved_by=auth.uid(),resolved_at=now() WHERE organisation_id=p_org AND app_key=p_app AND kind='activation' AND status='open' RETURNING user_id LOOP
  PERFORM public.notify_user(r.user_id,p_org,'apps',public.app_label(p_app)||' is now active',public.app_label(p_app)||' was activated for '||org_name||'. Add it to your workspace to open it.','/applications');
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'application_'||p_app,p_org,'activate');
END $$;

CREATE FUNCTION public.deactivate_organisation_app(p_org uuid, p_app text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; org_name text;
BEGIN
 SELECT name INTO org_name FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF auth.uid() IS NULL OR NOT public.has_role_permission(p_org,'apps.manage') THEN RAISE EXCEPTION 'You need permission to manage applications in this organisation'; END IF;
 UPDATE public.organisation_apps SET status='inactive',deactivated_by=auth.uid(),deactivated_at=now() WHERE organisation_id=p_org AND app_key=p_app AND status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'This application is not active for this organisation'; END IF;
 FOR r IN SELECT user_id FROM public.user_dashboard_apps WHERE organisation_id=p_org AND app_key=p_app AND user_id<>auth.uid() LOOP
  PERFORM public.notify_user(r.user_id,p_org,'apps',public.app_label(p_app)||' was deactivated',public.app_label(p_app)||' is no longer active for '||org_name||'. Its records are kept.','/applications');
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'application_'||p_app,p_org,'deactivate');
END $$;

CREATE OR REPLACE FUNCTION public.add_dashboard_app(p_org uuid, p_app text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 IF NOT public.app_is_released(p_app) THEN RAISE EXCEPTION 'This application is coming soon and cannot be added yet'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.organisation_apps WHERE organisation_id=p_org AND app_key=p_app AND status='active') THEN RAISE EXCEPTION 'This application is not activated for your organisation yet. Request activation first.'; END IF;
 IF NOT public.has_role_permission(p_org,p_app||'.view') THEN RAISE EXCEPTION 'Ask your organisation owner for access to this application before adding it'; END IF;
 INSERT INTO public.user_dashboard_apps(organisation_id,user_id,app_key,position)
 VALUES(p_org,auth.uid(),p_app,coalesce((SELECT max(position)+1 FROM public.user_dashboard_apps WHERE organisation_id=p_org AND user_id=auth.uid()),0))
 ON CONFLICT DO NOTHING;
END $$;

CREATE FUNCTION public.reorder_dashboard_apps(p_org uuid, p_apps text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 UPDATE public.user_dashboard_apps u SET position=o.ord::int-1 FROM unnest(p_apps) WITH ORDINALITY o(app,ord) WHERE u.organisation_id=p_org AND u.user_id=auth.uid() AND u.app_key=o.app;
END $$;

CREATE FUNCTION public.request_app(p_org uuid, p_app text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_kind text; r record; who text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 IF p_app NOT IN ('crm','books','expense','projects','drive','forms','campaigns') THEN RAISE EXCEPTION 'Unknown application'; END IF;
 v_kind := CASE WHEN public.app_is_released(p_app) THEN 'activation' ELSE 'notify' END;
 IF v_kind='activation' AND EXISTS(SELECT 1 FROM public.organisation_apps WHERE organisation_id=p_org AND app_key=p_app AND status='active') THEN RAISE EXCEPTION 'This application is already active for your organisation'; END IF;
 INSERT INTO public.app_requests(organisation_id,user_id,app_key,kind) VALUES(p_org,auth.uid(),p_app,v_kind) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN v_kind; END IF;
 IF v_kind='activation' THEN
  SELECT coalesce(nullif(full_name,''),'A member') INTO who FROM public.profiles WHERE id=auth.uid();
  FOR r IN SELECT DISTINCT m.user_id FROM public.organisation_memberships m JOIN public.membership_roles mr ON mr.membership_id=m.id AND mr.organisation_id=m.organisation_id LEFT JOIN public.organisation_role_definitions d ON d.id=mr.role_definition_id AND d.organisation_id=m.organisation_id WHERE m.organisation_id=p_org AND m.status='active' AND m.user_id<>auth.uid() AND (mr.role='owner' OR 'apps.manage'=ANY(d.permissions)) LOOP
   PERFORM public.notify_user(r.user_id,p_org,'apps',who||' asked for '||public.app_label(p_app),'Activate '||public.app_label(p_app)||' for the organisation from the App Library, or dismiss the request.','/applications');
  END LOOP;
 END IF;
 RETURN v_kind;
END $$;

CREATE FUNCTION public.close_app_request(p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE q public.app_requests;
BEGIN
 SELECT * INTO q FROM public.app_requests WHERE id=p_request AND status='open' FOR UPDATE;
 IF q.id IS NULL THEN RAISE EXCEPTION 'This request is no longer open'; END IF;
 IF q.user_id=auth.uid() THEN UPDATE public.app_requests SET status='cancelled',resolved_by=auth.uid(),resolved_at=now() WHERE id=q.id;
 ELSIF q.kind='activation' AND public.has_role_permission(q.organisation_id,'apps.manage') THEN
  UPDATE public.app_requests SET status='dismissed',resolved_by=auth.uid(),resolved_at=now() WHERE id=q.id;
  PERFORM public.notify_user(q.user_id,q.organisation_id,'apps','Your request for '||public.app_label(q.app_key)||' was not approved','Speak to your organisation owner if you still need it.','/applications');
 ELSE RAISE EXCEPTION 'You cannot change this request'; END IF;
END $$;

-- Everything the App Library needs for the signed-in member.
CREATE FUNCTION public.get_app_library(p_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE can_manage boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 can_manage := public.has_role_permission(p_org,'apps.manage');
 RETURN jsonb_build_object('canManage',can_manage,
  'apps',(SELECT jsonb_agg(jsonb_build_object('key',k,'released',public.app_is_released(k),
    'active',EXISTS(SELECT 1 FROM public.organisation_apps a WHERE a.organisation_id=p_org AND a.app_key=k AND a.status='active'),
    'permitted',public.app_is_released(k) AND public.has_role_permission(p_org,k||'.view'),
    'added',EXISTS(SELECT 1 FROM public.user_dashboard_apps u WHERE u.organisation_id=p_org AND u.app_key=k AND u.user_id=auth.uid()),
    'requested',EXISTS(SELECT 1 FROM public.app_requests q WHERE q.organisation_id=p_org AND q.app_key=k AND q.user_id=auth.uid() AND q.status='open'),
    'members',CASE WHEN can_manage THEN (SELECT count(*) FROM public.user_dashboard_apps u WHERE u.organisation_id=p_org AND u.app_key=k) ELSE NULL END))
   FROM unnest(ARRAY['crm','books','expense','projects','drive','forms','campaigns']) k),
  'requests',CASE WHEN can_manage THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'app',q.app_key,'name',coalesce(nullif(p.full_name,''),'A member'),'createdAt',q.created_at) ORDER BY q.created_at),'[]'::jsonb) FROM public.app_requests q JOIN public.profiles p ON p.id=q.user_id WHERE q.organisation_id=p_org AND q.kind='activation' AND q.status='open') ELSE '[]'::jsonb END);
END $$;

-- 7. support requests from the Help menu
CREATE TABLE public.support_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 organisation_id uuid REFERENCES public.organisations(id),
 category text NOT NULL CHECK (category IN ('question','problem','account','billing','idea')),
 subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 3 AND 160),
 message text NOT NULL CHECK (length(trim(message)) BETWEEN 10 AND 4000),
 status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','resolved')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_requests_user_idx ON public.support_requests(user_id, created_at DESC);
CREATE INDEX support_requests_organisation_idx ON public.support_requests(organisation_id);
GRANT SELECT ON public.support_requests TO authenticated;
GRANT ALL ON public.support_requests TO service_role;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_requests_read_own ON public.support_requests FOR SELECT TO authenticated USING (user_id=(SELECT auth.uid()));
CREATE FUNCTION public.create_support_request(p_org uuid, p_category text, p_subject text, p_message text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 IF p_org IS NOT NULL AND NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 IF (SELECT count(*) FROM public.support_requests WHERE user_id=auth.uid() AND created_at>now()-interval '1 day')>=20 THEN RAISE EXCEPTION 'You have sent many requests today. Please wait before sending another.'; END IF;
 INSERT INTO public.support_requests(user_id,organisation_id,category,subject,message) VALUES(auth.uid(),p_org,p_category,trim(p_subject),trim(p_message)) RETURNING id INTO result;
 RETURN result;
END $$;

-- 8. team notifications
CREATE FUNCTION public.notify_invitation_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE target uuid; who text;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT id INTO target FROM auth.users WHERE lower(email)=lower(NEW.email) LIMIT 1;
  PERFORM public.notify_user(target,NULL,'team','You are invited to join '||NEW.organisation_name,'Open Team & access to accept or decline the invitation.','/team');
 ELSIF NEW.status='accepted' AND OLD.status<>'accepted' THEN
  SELECT coalesce(nullif(full_name,''),NEW.email) INTO who FROM public.profiles WHERE id=NEW.accepted_by;
  PERFORM public.notify_user(NEW.invited_by,NEW.organisation_id,'team',coalesce(who,NEW.email)||' joined '||NEW.organisation_name,'They accepted your invitation.','/team');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invitation_notifications AFTER INSERT OR UPDATE OF status ON public.organisation_invitations FOR EACH ROW EXECUTE FUNCTION public.notify_invitation_change();

-- 9. home dashboard
CREATE FUNCTION public.get_dashboard(p_org uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE books boolean; today date; month_start date; money jsonb := '[]'::jsonb; attention jsonb := '{}'::jsonb; activity jsonb := '[]'::jsonb; checklist jsonb := '[]'::jsonb; books_active boolean; books_added boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 today := public.books_today(p_org); month_start := date_trunc('month',today)::date;
 books := public.has_organisation_permission(p_org,'books.view');
 books_active := EXISTS(SELECT 1 FROM public.organisation_apps WHERE organisation_id=p_org AND app_key='books' AND status='active');
 books_added := EXISTS(SELECT 1 FROM public.user_dashboard_apps WHERE organisation_id=p_org AND app_key='books' AND user_id=auth.uid());
 IF books THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO money FROM (
   SELECT e.functional_currency AS currency,
    coalesce(sum(CASE WHEN a.cash_equivalent OR a.system_key IN('bank','cash','mobile_money') THEN l.debit-l.credit ELSE 0 END),0) AS cash,
    coalesce(sum(CASE WHEN a.system_key='accounts_receivable' THEN l.debit-l.credit ELSE 0 END),0) AS receivables,
    coalesce(sum(CASE WHEN a.system_key='accounts_payable' THEN l.credit-l.debit ELSE 0 END),0) AS payables,
    coalesce(sum(CASE WHEN j.entry_date>=month_start AND a.account_type IN('revenue','other_income') THEN l.credit-l.debit WHEN j.entry_date>=month_start AND a.account_type IN('cost_of_sales','operating_expense','other_expense') THEN l.credit-l.debit ELSE 0 END),0) AS profit
   FROM public.legal_entities e JOIN public.books_settings s ON s.legal_entity_id=e.id AND s.organisation_id=e.organisation_id
   LEFT JOIN public.journal_entries j ON j.organisation_id=e.organisation_id AND j.legal_entity_id=e.id AND j.entry_date<=today
   LEFT JOIN public.journal_entry_lines l ON l.journal_entry_id=j.id
   LEFT JOIN public.chart_of_accounts a ON a.id=l.account_id
   WHERE e.organisation_id=p_org GROUP BY e.functional_currency ORDER BY e.functional_currency) x;
  attention := jsonb_build_object(
   'overdueInvoices',(SELECT jsonb_build_object('count',count(*),'amount',coalesce(sum(total-amount_paid),0)) FROM public.invoices WHERE organisation_id=p_org AND status='issued' AND payment_status<>'paid' AND due_date<today),
   'billsDue',(SELECT jsonb_build_object('count',count(*),'amount',coalesce(sum(total-amount_paid),0)) FROM public.supplier_bills WHERE organisation_id=p_org AND status='posted' AND total-amount_paid>0 AND due_date<=today+7),
   'ordersToApprove',(SELECT count(*) FROM public.purchase_orders WHERE organisation_id=p_org AND status='draft'),
   'unreconciledStatements',(SELECT count(*) FROM public.bank_statements WHERE organisation_id=p_org AND status='open'),
   'draftInvoices',(SELECT count(*) FROM public.invoices WHERE organisation_id=p_org AND status='draft'));
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO activity FROM (
   SELECT j.id,'books' AS area,j.reference AS title,j.memo AS detail,j.created_at AS at FROM public.journal_entries j WHERE j.organisation_id=p_org ORDER BY j.created_at DESC LIMIT 8) x;
 END IF;
 IF public.can_manage_organisation(p_org) THEN
  SELECT activity || coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO activity FROM (
   SELECT g.id,'organisation' AS area,g.record_type AS title,g.action AS detail,g.created_at AS at FROM public.audit_logs g WHERE g.organisation_id=p_org ORDER BY g.created_at DESC LIMIT 8) x;
 END IF;
 attention := attention || jsonb_build_object(
  'appRequests',CASE WHEN public.has_role_permission(p_org,'apps.manage') THEN (SELECT count(*) FROM public.app_requests WHERE organisation_id=p_org AND kind='activation' AND status='open') ELSE 0 END,
  'invitations',(SELECT count(*) FROM public.organisation_invitations i JOIN auth.users u ON lower(u.email)=lower(i.email) WHERE u.id=auth.uid() AND i.status='pending' AND i.expires_at>now()));
 checklist := jsonb_build_array(jsonb_build_object('key','organisation','done',true));
 IF public.has_role_permission(p_org,'organisation.edit') THEN checklist := checklist || jsonb_build_object('key','kyc','done',EXISTS(SELECT 1 FROM public.organisation_kyc WHERE organisation_id=p_org AND declaration_status='self_declared')); END IF;
 IF public.has_role_permission(p_org,'team.invite') THEN checklist := checklist || jsonb_build_object('key','team','done',(SELECT count(*) FROM public.organisation_memberships WHERE organisation_id=p_org)>1 OR EXISTS(SELECT 1 FROM public.organisation_invitations WHERE organisation_id=p_org)); END IF;
 IF public.has_role_permission(p_org,'apps.manage') OR public.has_role_permission(p_org,'books.view') THEN checklist := checklist || jsonb_build_object('key','booksAdded','done',books_active AND books_added); END IF;
 IF books THEN checklist := checklist
  || jsonb_build_object('key','booksSetup','done',EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org))
  || jsonb_build_object('key','customer','done',EXISTS(SELECT 1 FROM public.business_parties WHERE organisation_id=p_org AND kind IN('customer','both')))
  || jsonb_build_object('key','invoice','done',EXISTS(SELECT 1 FROM public.invoices WHERE organisation_id=p_org AND status='issued'));
 END IF;
 RETURN jsonb_build_object('books',books,'booksManage',public.has_organisation_permission(p_org,'books.manage'),'booksPost',public.has_organisation_permission(p_org,'books.post'),'canInvite',public.has_role_permission(p_org,'team.invite'),'money',money,'attention',attention,
  'activity',(SELECT coalesce(jsonb_agg(v ORDER BY v->>'at' DESC),'[]'::jsonb) FROM (SELECT v FROM jsonb_array_elements(activity) v ORDER BY v->>'at' DESC LIMIT 10) s),
  'checklist',checklist,'today',today);
END $$;

-- 10. workspace search
CREATE FUNCTION public.search_workspace(p_org uuid, p_query text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pattern text; result jsonb := '[]'::jsonb; part jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 IF length(trim(coalesce(p_query,'')))<2 THEN RETURN result; END IF;
 pattern := '%'||replace(replace(replace(trim(left(p_query,80)),'\','\\'),'%','\%'),'_','\_')||'%';
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO part FROM (SELECT 'member' AS type,m.id,coalesce(nullif(p.full_name,''),'Member') AS title,'Team member' AS detail FROM public.organisation_memberships m JOIN public.profiles p ON p.id=m.user_id WHERE m.organisation_id=p_org AND m.status='active' AND p.full_name ILIKE pattern ORDER BY p.full_name LIMIT 5) x;
 result := result || part;
 IF public.has_organisation_permission(p_org,'books.view') THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO part FROM (SELECT CASE WHEN b.kind='supplier' THEN 'supplier' ELSE 'customer' END AS type,b.id,b.name AS title,initcap(b.kind)||CASE WHEN b.email<>'' THEN ' · '||b.email ELSE '' END AS detail FROM public.business_parties b WHERE b.organisation_id=p_org AND (b.name ILIKE pattern OR b.email ILIKE pattern OR b.telephone ILIKE pattern) ORDER BY b.name LIMIT 6) x;
  result := result || part;
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO part FROM (SELECT 'invoice' AS type,i.id,coalesce(i.invoice_number,'Draft invoice') AS title,b.name||' · '||i.currency||' '||trim(to_char(i.total,'FM999,999,999,990.00'))||' · '||i.status AS detail,i.legal_entity_id AS entity FROM public.invoices i JOIN public.business_parties b ON b.id=i.customer_id WHERE i.organisation_id=p_org AND (i.invoice_number ILIKE pattern OR b.name ILIKE pattern OR i.customer_reference ILIKE pattern) ORDER BY i.created_at DESC LIMIT 6) x;
  result := result || part;
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO part FROM (SELECT 'bill' AS type,s.id,s.bill_number AS title,b.name||' · '||s.currency||' '||trim(to_char(s.total,'FM999,999,999,990.00'))||' · '||s.status AS detail,s.legal_entity_id AS entity FROM public.supplier_bills s JOIN public.business_parties b ON b.id=s.supplier_id WHERE s.organisation_id=p_org AND (s.bill_number ILIKE pattern OR b.name ILIKE pattern OR s.supplier_reference ILIKE pattern) ORDER BY s.created_at DESC LIMIT 6) x;
  result := result || part;
 END IF;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION public.has_role_permission(uuid,text), public.app_is_released(text), public.app_is_open(uuid,text), public.app_label(text), public.mark_notifications_read(uuid[]), public.activate_organisation_app(uuid,text), public.deactivate_organisation_app(uuid,text), public.reorder_dashboard_apps(uuid,text[]), public.request_app(uuid,text), public.close_app_request(uuid), public.get_app_library(uuid), public.create_support_request(uuid,text,text,text), public.notify_invitation_change(), public.get_dashboard(uuid), public.search_workspace(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role_permission(uuid,text), public.app_is_released(text), public.app_is_open(uuid,text), public.app_label(text), public.mark_notifications_read(uuid[]), public.activate_organisation_app(uuid,text), public.deactivate_organisation_app(uuid,text), public.reorder_dashboard_apps(uuid,text[]), public.request_app(uuid,text), public.close_app_request(uuid), public.get_app_library(uuid), public.create_support_request(uuid,text,text,text), public.get_dashboard(uuid), public.search_workspace(uuid,text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.notify_invitation_change() FROM authenticated;