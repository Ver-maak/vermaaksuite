-- Phase 5: staff read models and actions. Every action checks its permission and is logged.
CREATE FUNCTION public.admin_read(p_view text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_result jsonb; v_pat text; v_off integer:=greatest(coalesce(nullif(p_payload->>'offset','')::integer,0),0); v_id uuid:=nullif(p_payload->>'id','')::uuid;
 v_from timestamptz:=coalesce(nullif(p_payload->>'from','')::date,current_date-29)::timestamptz; v_to timestamptz:=(coalesce(nullif(p_payload->>'to','')::date,current_date)+1)::timestamptz; v_filter text:=coalesce(p_payload->>'filter','');
BEGIN
 v_pat:=CASE WHEN length(trim(coalesce(p_payload->>'search','')))>0 THEN '%'||replace(replace(replace(trim(left(p_payload->>'search',80)),'\','\\'),'%','\%'),'_','\_')||'%' END;
 IF p_view='overview' THEN
  PERFORM public.staff_require('overview.view');
  SELECT jsonb_build_object(
   'organisations',(SELECT count(*) FROM public.organisations),
   'newOrganisations',(SELECT count(*) FROM public.organisations WHERE created_at>=v_from AND created_at<v_to),
   'suspended',(SELECT count(*) FROM public.organisations WHERE status='suspended'),
   'users',(SELECT count(*) FROM public.profiles),
   'signUps',(SELECT count(*) FROM auth.users WHERE created_at>=v_from AND created_at<v_to),
   'activeUsers',(SELECT count(*) FROM auth.users WHERE last_sign_in_at>=v_from AND last_sign_in_at<v_to),
   'teamsActiveWeekly',(SELECT count(*) FROM (SELECT m.organisation_id FROM public.organisation_memberships m JOIN auth.users u ON u.id=m.user_id WHERE m.status='active' AND u.last_sign_in_at>=now()-interval '7 days' GROUP BY m.organisation_id HAVING count(*)>=2) x),
   'appActivations',(SELECT count(*) FROM public.organisation_apps WHERE status='active' AND activated_at>=v_from AND activated_at<v_to),
   'booksActive',(SELECT count(*) FROM public.organisation_apps WHERE app_key='books' AND status='active'),
   'booksSetUp',(SELECT count(DISTINCT organisation_id) FROM public.books_settings),
   'booksInvoicing',(SELECT count(DISTINCT organisation_id) FROM public.invoices WHERE status='issued'),
   'failedActions',(SELECT count(*) FROM public.system_events WHERE created_at>=v_from AND created_at<v_to),
   'openTickets',(SELECT count(*) FROM public.support_requests WHERE status NOT IN('resolved','closed')),
   'kycWaiting',(SELECT count(*) FROM public.organisation_kyc k WHERE k.declaration_status='self_declared' AND NOT EXISTS(SELECT 1 FROM public.organisation_kyc_reviews r WHERE r.organisation_id=k.organisation_id AND r.created_at>=k.declared_at))) INTO v_result;
 ELSIF p_view='organisations' THEN
  PERFORM public.staff_require('orgs.view');
  WITH f AS (SELECT o.id,o.name,o.industry,o.country,o.status,o.created_at,(SELECT count(*) FROM public.organisation_memberships m WHERE m.organisation_id=o.id AND m.status='active') AS members,coalesce((SELECT plan FROM public.organisation_plans p WHERE p.organisation_id=o.id),'free') AS plan,
    coalesce((SELECT r.decision FROM public.organisation_kyc_reviews r WHERE r.organisation_id=o.id ORDER BY r.created_at DESC LIMIT 1),(SELECT k.declaration_status FROM public.organisation_kyc k WHERE k.organisation_id=o.id),'not_started') AS kyc
   FROM public.organisations o WHERE (v_pat IS NULL OR o.name ILIKE v_pat) AND (v_filter='' OR o.status=v_filter))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF p_view='organisation' THEN
  PERFORM public.staff_require('orgs.view');
  SELECT jsonb_build_object('id',o.id,'name',o.name,'industry',o.industry,'country',o.country,'currency',o.default_currency,'timeZone',o.time_zone,'status',o.status,'createdAt',o.created_at,
   'members',(SELECT coalesce(jsonb_agg(jsonb_build_object('userId',m.user_id,'name',p.full_name,'email',u.email,'status',m.status,'lastSignIn',u.last_sign_in_at,'roles',(SELECT coalesce(string_agg(coalesce(d.name,initcap(r.role)),', '),'') FROM public.membership_roles r LEFT JOIN public.organisation_role_definitions d ON d.id=r.role_definition_id WHERE r.membership_id=m.id)) ORDER BY m.created_at),'[]'::jsonb) FROM public.organisation_memberships m JOIN public.profiles p ON p.id=m.user_id JOIN auth.users u ON u.id=m.user_id WHERE m.organisation_id=o.id),
   'invitations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'status',i.status,'expiresAt',i.expires_at) ORDER BY i.created_at DESC),'[]'::jsonb) FROM public.organisation_invitations i WHERE i.organisation_id=o.id AND i.status IN('pending','expired')),
   'apps',(SELECT coalesce(jsonb_agg(jsonb_build_object('app',c.app_key,'release',c.release_status,'activated',coalesce((SELECT a.status='active' FROM public.organisation_apps a WHERE a.organisation_id=o.id AND a.app_key=c.app_key),false),'access',coalesce((SELECT x.access FROM public.organisation_app_access x WHERE x.organisation_id=o.id AND x.app_key=c.app_key),'')) ORDER BY c.app_key),'[]'::jsonb) FROM public.app_catalogue c),
   'plan',(SELECT to_jsonb(p) FROM public.organisation_plans p WHERE p.organisation_id=o.id),
   'entities',(SELECT count(*) FROM public.legal_entities e WHERE e.organisation_id=o.id),
   'kyc',CASE WHEN public.staff_can('kyc.review') THEN (SELECT to_jsonb(k) FROM public.organisation_kyc k WHERE k.organisation_id=o.id) ELSE (SELECT jsonb_build_object('declaration_status',k.declaration_status,'declared_at',k.declared_at) FROM public.organisation_kyc k WHERE k.organisation_id=o.id) END,
   'kycReviews',(SELECT coalesce(jsonb_agg(jsonb_build_object('decision',r.decision,'notes',r.notes,'internalNotes',r.internal_notes,'at',r.created_at,'reviewer',(SELECT full_name FROM public.profiles WHERE id=r.reviewer_id)) ORDER BY r.created_at DESC),'[]'::jsonb) FROM public.organisation_kyc_reviews r WHERE r.organisation_id=o.id),
   'activity',(SELECT coalesce(jsonb_agg(jsonb_build_object('type',record_type,'action',action,'count',n,'last',last) ORDER BY last DESC),'[]'::jsonb) FROM (SELECT record_type,action,count(*) n,max(created_at) last FROM public.audit_logs WHERE organisation_id=o.id AND created_at>now()-interval '30 days' GROUP BY record_type,action ORDER BY max(created_at) DESC LIMIT 30) a),
   'access',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,'reason',g.reason,'expiresAt',g.expires_at,'createdAt',g.created_at,'mine',g.requested_by=auth.uid(),'staffName',(SELECT full_name FROM public.profiles WHERE id=g.requested_by)) ORDER BY g.created_at DESC),'[]'::jsonb) FROM public.support_access_grants g WHERE g.organisation_id=o.id),
   'staffActions',(SELECT coalesce(jsonb_agg(jsonb_build_object('action',l.action,'reason',l.reason,'at',l.created_at,'by',(SELECT full_name FROM public.profiles WHERE id=l.actor_id)) ORDER BY l.created_at DESC),'[]'::jsonb) FROM (SELECT * FROM public.staff_audit_log WHERE organisation_id=o.id ORDER BY created_at DESC LIMIT 20) l)) INTO v_result
  FROM public.organisations o WHERE o.id=v_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
 ELSIF p_view='users' THEN
  PERFORM public.staff_require('users.view');
  WITH f AS (SELECT p.id,p.full_name AS name,u.email,u.created_at,u.last_sign_in_at,u.email_confirmed_at IS NOT NULL AS verified,coalesce((SELECT a.status FROM public.user_access a WHERE a.user_id=p.id),'active') AS access,(SELECT count(*) FROM public.organisation_memberships m WHERE m.user_id=p.id AND m.status='active') AS organisations
   FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE v_pat IS NULL OR p.full_name ILIKE v_pat OR u.email ILIKE v_pat)
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF p_view='user' THEN
  PERFORM public.staff_require('users.view');
  SELECT jsonb_build_object('id',p.id,'name',p.full_name,'email',u.email,'telephone',p.telephone,'jobTitle',p.job_title,'createdAt',u.created_at,'lastSignIn',u.last_sign_in_at,'verified',u.email_confirmed_at IS NOT NULL,
   'access',coalesce((SELECT to_jsonb(a) FROM public.user_access a WHERE a.user_id=p.id),jsonb_build_object('status','active')),
   'memberships',(SELECT coalesce(jsonb_agg(jsonb_build_object('organisationId',o.id,'organisation',o.name,'status',m.status,'organisationStatus',o.status,'roles',(SELECT coalesce(string_agg(coalesce(d.name,initcap(r.role)),', '),'') FROM public.membership_roles r LEFT JOIN public.organisation_role_definitions d ON d.id=r.role_definition_id WHERE r.membership_id=m.id)) ORDER BY m.created_at),'[]'::jsonb) FROM public.organisation_memberships m JOIN public.organisations o ON o.id=m.organisation_id WHERE m.user_id=p.id),
   'invitations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'organisation',i.organisation_name,'status',i.status,'expiresAt',i.expires_at) ORDER BY i.created_at DESC),'[]'::jsonb) FROM public.organisation_invitations i WHERE lower(i.email)=lower(u.email) AND i.status IN('pending','expired')),
   'staffRole',(SELECT s.role FROM public.staff_members s WHERE s.user_id=p.id AND s.status='active')) INTO v_result
  FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=v_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
 ELSIF p_view='kyc' THEN
  PERFORM public.staff_require('kyc.review');
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.waiting DESC,r.declared_at),'[]'::jsonb)) INTO v_result FROM (
   SELECT o.id,o.name,k.legal_name,k.business_type,k.country,k.declared_at,(SELECT r.decision FROM public.organisation_kyc_reviews r WHERE r.organisation_id=o.id ORDER BY r.created_at DESC LIMIT 1) AS decision,
    NOT EXISTS(SELECT 1 FROM public.organisation_kyc_reviews r WHERE r.organisation_id=o.id AND r.created_at>=k.declared_at) AS waiting
   FROM public.organisation_kyc k JOIN public.organisations o ON o.id=k.organisation_id WHERE k.declaration_status='self_declared' AND (v_pat IS NULL OR o.name ILIKE v_pat) LIMIT 500) r;
 ELSIF p_view='apps' THEN
  PERFORM public.staff_require('apps.manage');
  SELECT jsonb_build_object(
   'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('app',c.app_key,'release',c.release_status,'built',c.built,'flags',c.flags,'activeOrganisations',(SELECT count(*) FROM public.organisation_apps a WHERE a.app_key=c.app_key AND a.status='active'),'notify',(SELECT count(*) FROM public.app_requests q WHERE q.app_key=c.app_key AND q.kind='notify' AND q.status='open')) ORDER BY c.built DESC,c.app_key),'[]'::jsonb) FROM public.app_catalogue c),
   'requests',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT q.app_key AS app,q.kind,q.created_at,o.name AS organisation,(SELECT full_name FROM public.profiles WHERE id=q.user_id) AS person FROM public.app_requests q JOIN public.organisations o ON o.id=q.organisation_id WHERE q.status='open' ORDER BY q.created_at DESC LIMIT 300) r),
   'access',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT x.organisation_id,x.app_key AS app,x.access,x.reason,x.changed_at,o.name AS organisation FROM public.organisation_app_access x JOIN public.organisations o ON o.id=x.organisation_id ORDER BY x.changed_at DESC LIMIT 300) r)) INTO v_result;
 ELSIF p_view='tickets' THEN
  PERFORM public.staff_require('support.view');
  WITH f AS (SELECT t.id,t.subject,t.category,t.priority,t.status,t.created_at,t.updated_at,t.assignee_id,(SELECT full_name FROM public.profiles WHERE id=t.assignee_id) AS assignee,(SELECT full_name FROM public.profiles WHERE id=t.user_id) AS person,(SELECT name FROM public.organisations WHERE id=t.organisation_id) AS organisation
   FROM public.support_requests t WHERE (v_pat IS NULL OR t.subject ILIKE v_pat) AND (v_filter='' OR (v_filter='open' AND t.status NOT IN('resolved','closed')) OR t.status=v_filter))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY (status IN('resolved','closed')),array_position(ARRAY['urgent','high','normal','low'],priority),created_at DESC LIMIT 50 OFFSET v_off) r),
   'staff',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'name',(SELECT full_name FROM public.profiles WHERE id=s.user_id))),'[]'::jsonb) FROM public.staff_members s WHERE s.status='active')) INTO v_result;
 ELSIF p_view='ticket' THEN
  PERFORM public.staff_require('support.view');
  SELECT jsonb_build_object('id',t.id,'subject',t.subject,'message',t.message,'category',t.category,'priority',t.priority,'status',t.status,'createdAt',t.created_at,'assigneeId',coalesce(t.assignee_id::text,''),'organisationId',t.organisation_id,'organisation',(SELECT name FROM public.organisations WHERE id=t.organisation_id),'person',(SELECT full_name FROM public.profiles WHERE id=t.user_id),'email',(SELECT email FROM auth.users WHERE id=t.user_id),
   'messages',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'body',m.body,'fromStaff',m.from_staff,'internal',m.internal,'at',m.created_at,'author',(SELECT full_name FROM public.profiles WHERE id=m.author_id)) ORDER BY m.created_at),'[]'::jsonb) FROM public.support_messages m WHERE m.request_id=t.id)) INTO v_result
  FROM public.support_requests t WHERE t.id=v_id;
  IF v_result IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
 ELSIF p_view='plans' THEN
  PERFORM public.staff_require('plans.view');
  WITH f AS (SELECT o.id,o.name,o.status AS organisation_status,coalesce(p.plan,'free') AS plan,coalesce(p.status,'active') AS status,p.trial_ends_on,p.member_limit,p.legal_entity_limit,coalesce(p.notes,'') AS notes,(SELECT count(*) FROM public.organisation_memberships m WHERE m.organisation_id=o.id AND m.status='active') AS members,(SELECT count(*) FROM public.legal_entities e WHERE e.organisation_id=o.id) AS entities,o.created_at
   FROM public.organisations o LEFT JOIN public.organisation_plans p ON p.organisation_id=o.id WHERE (v_pat IS NULL OR o.name ILIKE v_pat) AND (v_filter='' OR coalesce(p.plan,'free')=v_filter))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF p_view='announcements' THEN
  PERFORM public.staff_require('announcements.manage');
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) INTO v_result FROM (SELECT a.id,a.title,a.body,a.kind,a.audience,a.starts_at,a.ends_at,a.cancelled_at,cardinality(a.organisation_ids) AS organisations,(SELECT full_name FROM public.profiles WHERE id=a.created_by) AS author,CASE WHEN a.cancelled_at IS NOT NULL THEN 'cancelled' WHEN now()<a.starts_at THEN 'scheduled' WHEN now()>a.ends_at THEN 'ended' ELSE 'live' END AS state FROM public.announcements a ORDER BY a.created_at DESC LIMIT 200) r;
 ELSIF p_view='health' THEN
  PERFORM public.staff_require('health.view');
  SELECT jsonb_build_object(
   'counts',(SELECT coalesce(jsonb_object_agg(kind,n),'{}'::jsonb) FROM (SELECT kind,count(*) n FROM public.system_events WHERE created_at>=v_from AND created_at<v_to GROUP BY kind) c),
   'recurringFailures',(SELECT count(*) FROM public.recurring_documents WHERE last_error<>''),
   'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT e.id,e.kind,e.message,e.detail->>'where' AS place,e.created_at,(SELECT name FROM public.organisations WHERE id=e.organisation_id) AS organisation FROM public.system_events e WHERE e.created_at>=v_from AND e.created_at<v_to AND (v_filter='' OR e.kind=v_filter) ORDER BY e.created_at DESC LIMIT 50 OFFSET v_off) r),
   'total',(SELECT count(*) FROM public.system_events e WHERE e.created_at>=v_from AND e.created_at<v_to AND (v_filter='' OR e.kind=v_filter))) INTO v_result;
 ELSIF p_view='audit' THEN
  PERFORM public.staff_require('audit.view');
  WITH f AS (SELECT l.id,l.action,l.target_type,l.target_id,l.reason,l.before_value,l.after_value,l.created_at,l.actor_role,(SELECT full_name FROM public.profiles WHERE id=l.actor_id) AS actor,(SELECT name FROM public.organisations WHERE id=l.organisation_id) AS organisation FROM public.staff_audit_log l WHERE v_pat IS NULL OR l.action ILIKE v_pat OR l.reason ILIKE v_pat)
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF p_view='staff' THEN
  PERFORM public.staff_require('staff.manage');
  SELECT jsonb_build_object('me',auth.uid(),'rows',coalesce(jsonb_agg(jsonb_build_object('id',s.user_id,'name',p.full_name,'email',u.email,'role',s.role,'status',s.status,'since',s.created_at,'secondFactor',EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=s.user_id AND f.status='verified')) ORDER BY s.status,s.created_at),'[]'::jsonb)) INTO v_result FROM public.staff_members s JOIN public.profiles p ON p.id=s.user_id JOIN auth.users u ON u.id=s.user_id;
 ELSE RAISE EXCEPTION 'Not found'; END IF;
 RETURN v_result;
END $$;

-- Reading a customer's Books is itself logged, so it is a separate, non-stable function.
CREATE FUNCTION public.admin_view_books(p_org uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_result jsonb;
BEGIN
  PERFORM public.staff_require('access.request');
  IF NOT EXISTS(SELECT 1 FROM public.support_access_grants g WHERE g.organisation_id=p_org AND g.requested_by=auth.uid() AND g.status='approved' AND g.expires_at>now()) THEN RAISE EXCEPTION 'The organisation owner has not approved access, or it has ended'; END IF;
  SELECT jsonb_build_object('organisation',o.name,'expiresAt',(SELECT max(g.expires_at) FROM public.support_access_grants g WHERE g.organisation_id=p_org AND g.requested_by=auth.uid() AND g.status='approved'),
   'entities',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',e.name,'currency',e.functional_currency,
     'trialBalance',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'debit',s.debit,'credit',s.credit) ORDER BY a.code),'[]'::jsonb) FROM public.chart_of_accounts a JOIN (SELECT l.account_id,sum(l.debit) debit,sum(l.credit) credit FROM public.journal_entry_lines l WHERE l.organisation_id=o.id AND l.legal_entity_id=e.id GROUP BY l.account_id) s ON s.account_id=a.id),
     'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT i.invoice_number AS number,i.status,i.payment_status,i.issue_date,i.due_date,i.total,i.amount_paid FROM public.invoices i WHERE i.organisation_id=o.id AND i.legal_entity_id=e.id ORDER BY i.created_at DESC LIMIT 50) r),
     'bills',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT b.bill_number AS number,b.status,b.issue_date,b.due_date,b.total,b.amount_paid FROM public.supplier_bills b WHERE b.organisation_id=o.id AND b.legal_entity_id=e.id ORDER BY b.created_at DESC LIMIT 50) r),
     'periods',(SELECT jsonb_build_object('open',count(*) FILTER(WHERE status='open'),'closed',count(*) FILTER(WHERE status='closed')) FROM public.accounting_periods p WHERE p.organisation_id=o.id AND p.legal_entity_id=e.id)) ORDER BY e.created_at),'[]'::jsonb) FROM public.legal_entities e WHERE e.organisation_id=o.id)) INTO v_result
  FROM public.organisations o WHERE o.id=p_org;
 PERFORM public.staff_log('books.view','organisation',p_org::text,p_org,'Read-only support access approved by the owner',NULL,NULL);
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action,detail) VALUES(p_org,auth.uid(),'support_access',p_org,'viewed',jsonb_build_object('by','Vermaak support'));
 RETURN v_result;
END $$;

CREATE FUNCTION public.admin_action(p_action text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid:=nullif(p_payload->>'id','')::uuid; v_reason text:=trim(coalesce(p_payload->>'reason','')); v_before jsonb; v_after jsonb; v_user uuid; v_text text; v_org uuid; v_row record;
BEGIN
 IF p_action IN('org.suspend','org.reactivate') THEN
  PERFORM public.staff_require('orgs.suspend');
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  SELECT jsonb_build_object('status',status) INTO v_before FROM public.organisations WHERE id=v_id FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  v_text:=CASE p_action WHEN 'org.suspend' THEN 'suspended' ELSE 'active' END;
  IF v_before->>'status'=v_text THEN RAISE EXCEPTION 'The organisation is already %',v_text; END IF;
  UPDATE public.organisations SET status=v_text,updated_at=now() WHERE id=v_id;
  PERFORM public.staff_log(p_action,'organisation',v_id::text,v_id,v_reason,v_before,jsonb_build_object('status',v_text));
 ELSIF p_action IN('user.deactivate','user.reactivate') THEN
  PERFORM public.staff_require('users.manage');
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  IF v_id=auth.uid() THEN RAISE EXCEPTION 'You cannot change your own access'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_id) THEN RAISE EXCEPTION 'Not found'; END IF;
  IF EXISTS(SELECT 1 FROM public.staff_members WHERE user_id=v_id AND status='active') AND NOT public.staff_can('staff.manage') THEN RAISE EXCEPTION 'Only a Super Admin can change a staff member''s access'; END IF;
  SELECT jsonb_build_object('status',status) INTO v_before FROM public.user_access WHERE user_id=v_id;
  v_text:=CASE p_action WHEN 'user.deactivate' THEN 'deactivated' ELSE 'active' END;
  INSERT INTO public.user_access(user_id,status,reason,changed_by) VALUES(v_id,v_text,left(v_reason,300),auth.uid()) ON CONFLICT (user_id) DO UPDATE SET status=EXCLUDED.status,reason=EXCLUDED.reason,changed_by=auth.uid(),changed_at=now();
  PERFORM public.staff_log(p_action,'user',v_id::text,NULL,v_reason,coalesce(v_before,jsonb_build_object('status','active')),jsonb_build_object('status',v_text));
 ELSIF p_action='user.password_reset' THEN
  PERFORM public.staff_require('users.manage');
  SELECT email INTO v_text FROM auth.users WHERE id=v_id;
  IF v_text IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  PERFORM public.staff_log(p_action,'user',v_id::text,NULL,coalesce(nullif(v_reason,''),'Password reset email requested for the user'),NULL,NULL);
  RETURN jsonb_build_object('email',v_text);
 ELSIF p_action='invitation.renew' THEN
  PERFORM public.staff_require('users.manage');
  SELECT organisation_id,jsonb_build_object('status',status,'expiresAt',expires_at) INTO v_org,v_before FROM public.organisation_invitations WHERE id=v_id AND status IN('pending','expired') FOR UPDATE;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Only a pending or expired invitation can be sent again'; END IF;
  UPDATE public.organisation_invitations SET status='pending',expires_at=now()+interval '7 days' WHERE id=v_id;
  PERFORM public.staff_log(p_action,'invitation',v_id::text,v_org,coalesce(nullif(v_reason,''),'Invitation renewed for 7 days'),v_before,jsonb_build_object('status','pending'));
 ELSIF p_action='kyc.decide' THEN
  PERFORM public.staff_require('kyc.review');
  IF (p_payload->>'decision') NOT IN('approved','rejected','more_information') THEN RAISE EXCEPTION 'Choose a decision'; END IF;
  IF (p_payload->>'decision')<>'approved' AND length(trim(coalesce(p_payload->>'notes','')))<5 THEN RAISE EXCEPTION 'Tell the organisation what is needed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organisation_kyc WHERE organisation_id=v_id AND declaration_status='self_declared') THEN RAISE EXCEPTION 'This organisation has not submitted its details'; END IF;
  SELECT jsonb_build_object('decision',decision) INTO v_before FROM public.organisation_kyc_reviews WHERE organisation_id=v_id ORDER BY created_at DESC LIMIT 1;
  INSERT INTO public.organisation_kyc_reviews(organisation_id,decision,notes,internal_notes,reviewer_id) VALUES(v_id,p_payload->>'decision',left(trim(coalesce(p_payload->>'notes','')),1000),left(trim(coalesce(p_payload->>'internalNotes','')),1000),auth.uid());
  FOR v_row IN SELECT m.user_id FROM public.organisation_memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.organisation_id=v_id AND m.status='active' AND r.role='owner' LOOP
   PERFORM public.notify_user(v_row.user_id,v_id,'admin','Business details reviewed by Vermaak',CASE p_payload->>'decision' WHEN 'approved' THEN 'Your business details were approved.' WHEN 'rejected' THEN 'Your business details were not approved. Open them to see why.' ELSE 'Vermaak needs more information about your business.' END,'/organisation-kyc');
  END LOOP;
  PERFORM public.staff_log(p_action,'organisation',v_id::text,v_id,coalesce(p_payload->>'notes',''),v_before,jsonb_build_object('decision',p_payload->>'decision'));
 ELSIF p_action='app.release' THEN
  PERFORM public.staff_require('apps.manage');
  v_text:=p_payload->>'status';
  SELECT jsonb_build_object('release',release_status) INTO v_before FROM public.app_catalogue WHERE app_key=p_payload->>'app' FOR UPDATE;
  IF v_before IS NULL OR v_text NOT IN('coming_soon','early_access','released','paused') THEN RAISE EXCEPTION 'Choose a valid release status'; END IF;
  IF v_text<>'coming_soon' AND NOT EXISTS(SELECT 1 FROM public.app_catalogue WHERE app_key=p_payload->>'app' AND built) THEN RAISE EXCEPTION 'This application has not been built yet, so it stays Coming soon'; END IF;
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  UPDATE public.app_catalogue SET release_status=v_text,updated_by=auth.uid(),updated_at=now() WHERE app_key=p_payload->>'app';
  PERFORM public.staff_log(p_action,'application',p_payload->>'app',NULL,v_reason,v_before,jsonb_build_object('release',v_text));
 ELSIF p_action='app.flag' THEN
  PERFORM public.staff_require('apps.manage');
  IF (p_payload->>'flag') !~ '^[a-z][a-z0-9_]{1,40}$' THEN RAISE EXCEPTION 'Use a short name in lower case, such as new_reports'; END IF;
  SELECT jsonb_build_object('flags',flags) INTO v_before FROM public.app_catalogue WHERE app_key=p_payload->>'app' FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  UPDATE public.app_catalogue SET flags=CASE WHEN (p_payload->>'on')::boolean THEN flags||jsonb_build_object(p_payload->>'flag',true) ELSE flags-(p_payload->>'flag') END,updated_by=auth.uid(),updated_at=now() WHERE app_key=p_payload->>'app' RETURNING jsonb_build_object('flags',flags) INTO v_after;
  PERFORM public.staff_log(p_action,'application',p_payload->>'app',NULL,v_reason,v_before,v_after);
 ELSIF p_action='app.access' THEN
  PERFORM public.staff_require('apps.manage');
  v_text:=coalesce(p_payload->>'access','');
  IF v_text NOT IN('','early_access','blocked') OR NOT EXISTS(SELECT 1 FROM public.organisations WHERE id=v_id) OR NOT EXISTS(SELECT 1 FROM public.app_catalogue WHERE app_key=p_payload->>'app') THEN RAISE EXCEPTION 'Choose an organisation, application and access'; END IF;
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  SELECT jsonb_build_object('access',access) INTO v_before FROM public.organisation_app_access WHERE organisation_id=v_id AND app_key=p_payload->>'app';
  IF v_text='' THEN DELETE FROM public.organisation_app_access WHERE organisation_id=v_id AND app_key=p_payload->>'app';
  ELSE INSERT INTO public.organisation_app_access(organisation_id,app_key,access,reason,changed_by) VALUES(v_id,p_payload->>'app',v_text,left(v_reason,300),auth.uid()) ON CONFLICT (organisation_id,app_key) DO UPDATE SET access=EXCLUDED.access,reason=EXCLUDED.reason,changed_by=auth.uid(),changed_at=now(); END IF;
  PERFORM public.staff_log(p_action,'organisation',v_id::text,v_id,v_reason,v_before,jsonb_build_object('app',p_payload->>'app','access',v_text));
 ELSIF p_action='ticket.update' THEN
  PERFORM public.staff_require('support.manage');
  SELECT jsonb_build_object('status',status,'priority',priority,'assignee',assignee_id),organisation_id INTO v_before,v_org FROM public.support_requests WHERE id=v_id FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  IF nullif(p_payload->>'assigneeId','') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.staff_members WHERE user_id=(p_payload->>'assigneeId')::uuid AND status='active') THEN RAISE EXCEPTION 'Assign the ticket to a staff member'; END IF;
  UPDATE public.support_requests SET status=coalesce(nullif(p_payload->>'status',''),status),priority=coalesce(nullif(p_payload->>'priority',''),priority),assignee_id=CASE WHEN p_payload ? 'assigneeId' THEN nullif(p_payload->>'assigneeId','')::uuid ELSE assignee_id END,updated_at=now() WHERE id=v_id RETURNING jsonb_build_object('status',status,'priority',priority,'assignee',assignee_id),user_id INTO v_after,v_user;
  IF v_after->>'status' IS DISTINCT FROM v_before->>'status' THEN PERFORM public.notify_user(v_user,NULL,'support','Your support request was updated','Status: '||replace(v_after->>'status','_',' '),'/workspace'); END IF;
  PERFORM public.staff_log(p_action,'ticket',v_id::text,v_org,v_reason,v_before,v_after);
 ELSIF p_action='ticket.reply' THEN
  PERFORM public.staff_require('support.manage');
  SELECT user_id,organisation_id INTO v_user,v_org FROM public.support_requests WHERE id=v_id FOR UPDATE;
  IF v_user IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  INSERT INTO public.support_messages(request_id,author_id,from_staff,internal,body) VALUES(v_id,auth.uid(),true,coalesce((p_payload->>'internal')::boolean,false),trim(p_payload->>'body'));
  IF NOT coalesce((p_payload->>'internal')::boolean,false) THEN
   UPDATE public.support_requests SET status=CASE WHEN status IN('received','in_progress') THEN 'waiting_customer' ELSE status END,updated_at=now() WHERE id=v_id;
   PERFORM public.notify_user(v_user,NULL,'support','Vermaak replied to your support request','Open Help, then My requests, to read the reply.','/workspace');
  END IF;
  PERFORM public.staff_log(p_action,'ticket',v_id::text,v_org,CASE WHEN coalesce((p_payload->>'internal')::boolean,false) THEN 'Internal note' ELSE 'Reply to customer' END,NULL,NULL);
 ELSIF p_action='plan.save' THEN
  PERFORM public.staff_require('plans.manage');
  IF NOT EXISTS(SELECT 1 FROM public.organisations WHERE id=v_id) THEN RAISE EXCEPTION 'Not found'; END IF;
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  SELECT to_jsonb(p) INTO v_before FROM public.organisation_plans p WHERE p.organisation_id=v_id;
  INSERT INTO public.organisation_plans(organisation_id,plan,status,trial_ends_on,member_limit,legal_entity_limit,notes,updated_by) VALUES(v_id,p_payload->>'plan',p_payload->>'status',nullif(p_payload->>'trialEndsOn','')::date,nullif(p_payload->>'memberLimit','')::integer,nullif(p_payload->>'entityLimit','')::integer,left(coalesce(p_payload->>'notes',''),1000),auth.uid())
   ON CONFLICT (organisation_id) DO UPDATE SET plan=EXCLUDED.plan,status=EXCLUDED.status,trial_ends_on=EXCLUDED.trial_ends_on,member_limit=EXCLUDED.member_limit,legal_entity_limit=EXCLUDED.legal_entity_limit,notes=EXCLUDED.notes,updated_by=auth.uid(),updated_at=now();
  SELECT to_jsonb(p) INTO v_after FROM public.organisation_plans p WHERE p.organisation_id=v_id;
  PERFORM public.staff_log(p_action,'organisation',v_id::text,v_id,v_reason,v_before,v_after);
 ELSIF p_action='announcement.save' THEN
  PERFORM public.staff_require('announcements.manage');
  IF (p_payload->>'endsAt')::timestamptz<=coalesce(nullif(p_payload->>'startsAt','')::timestamptz,now()) THEN RAISE EXCEPTION 'The end must be after the start'; END IF;
  IF p_payload->>'audience'='selected' AND jsonb_array_length(coalesce(p_payload->'organisationIds','[]'::jsonb))=0 THEN RAISE EXCEPTION 'Choose at least one organisation'; END IF;
  INSERT INTO public.announcements(title,body,kind,audience,organisation_ids,starts_at,ends_at,created_by) VALUES(trim(p_payload->>'title'),trim(p_payload->>'body'),p_payload->>'kind',p_payload->>'audience',coalesce((SELECT array_agg(x::uuid) FROM jsonb_array_elements_text(coalesce(p_payload->'organisationIds','[]'::jsonb)) x WHERE EXISTS(SELECT 1 FROM public.organisations WHERE id=x::uuid)),'{}'),coalesce(nullif(p_payload->>'startsAt','')::timestamptz,now()),(p_payload->>'endsAt')::timestamptz,auth.uid()) RETURNING id INTO v_id;
  PERFORM public.staff_log(p_action,'announcement',v_id::text,NULL,p_payload->>'title',NULL,jsonb_build_object('audience',p_payload->>'audience','kind',p_payload->>'kind'));
 ELSIF p_action='announcement.cancel' THEN
  PERFORM public.staff_require('announcements.manage');
  UPDATE public.announcements SET cancelled_at=now() WHERE id=v_id AND cancelled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found'; END IF;
  PERFORM public.staff_log(p_action,'announcement',v_id::text,NULL,v_reason,NULL,NULL);
 ELSIF p_action IN('staff.add','staff.role','staff.remove') THEN
  PERFORM public.staff_require('staff.manage');
  IF length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
  IF p_action='staff.add' THEN
   SELECT u.id INTO v_user FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE lower(u.email)=lower(trim(p_payload->>'email')) AND u.email_confirmed_at IS NOT NULL;
   IF v_user IS NULL THEN RAISE EXCEPTION 'That person needs an existing, verified Vermaak account first'; END IF;
  ELSE v_user:=v_id; END IF;
  IF v_user=auth.uid() THEN RAISE EXCEPTION 'You cannot change your own staff access'; END IF;
  IF p_action<>'staff.remove' AND (p_payload->>'role') NOT IN('super_admin','operations','support','finance','read_only') THEN RAISE EXCEPTION 'Choose a staff role'; END IF;
  SELECT jsonb_build_object('role',role,'status',status) INTO v_before FROM public.staff_members WHERE user_id=v_user;
  IF p_action<>'staff.add' AND v_before IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  IF p_action='staff.remove' THEN UPDATE public.staff_members SET status='removed',updated_at=now() WHERE user_id=v_user;
  ELSE INSERT INTO public.staff_members(user_id,role,added_by) VALUES(v_user,p_payload->>'role',auth.uid()) ON CONFLICT (user_id) DO UPDATE SET role=EXCLUDED.role,status='active',updated_at=now(); END IF;
  SELECT jsonb_build_object('role',role,'status',status) INTO v_after FROM public.staff_members WHERE user_id=v_user;
  PERFORM public.staff_log(p_action,'staff',v_user::text,NULL,v_reason,v_before,v_after);
 ELSIF p_action='access.request' THEN
  PERFORM public.staff_require('access.request');
  IF length(v_reason)<10 THEN RAISE EXCEPTION 'Explain why access is needed, in at least 10 characters'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.organisations WHERE id=v_id) THEN RAISE EXCEPTION 'Not found'; END IF;
  IF EXISTS(SELECT 1 FROM public.support_access_grants WHERE organisation_id=v_id AND requested_by=auth.uid() AND (status='requested' OR (status='approved' AND expires_at>now()))) THEN RAISE EXCEPTION 'You already have a request or access for this organisation'; END IF;
  INSERT INTO public.support_access_grants(organisation_id,requested_by,reason) VALUES(v_id,auth.uid(),left(v_reason,500)) RETURNING id INTO v_user;
  FOR v_row IN SELECT m.user_id FROM public.organisation_memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.organisation_id=v_id AND m.status='active' AND r.role='owner' LOOP
   PERFORM public.notify_user(v_row.user_id,v_id,'admin','Vermaak support asks to view your records','Read-only and time-limited. Approve or decline in Organisation settings.','/organisation');
  END LOOP;
  PERFORM public.staff_log(p_action,'organisation',v_id::text,v_id,v_reason,NULL,jsonb_build_object('grant',v_user));
 ELSIF p_action='access.end' THEN
  PERFORM public.staff_require('access.request');
  UPDATE public.support_access_grants SET status='revoked',decided_at=now() WHERE id=v_id AND status IN('requested','approved') AND (requested_by=auth.uid() OR public.staff_can('staff.manage')) RETURNING organisation_id INTO v_org;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Not found'; END IF;
  PERFORM public.staff_log(p_action,'organisation',v_org::text,v_org,coalesce(nullif(v_reason,''),'Access ended by staff'),NULL,NULL);
 ELSE RAISE EXCEPTION 'Not found'; END IF;
 RETURN '{}'::jsonb;
END $$;

DO $do$ DECLARE v_f record; BEGIN
 FOR v_f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('admin_read','admin_view_books','admin_action') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon',v_f.sig);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role',v_f.sig);
 END LOOP;
END $do$;
