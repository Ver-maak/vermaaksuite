-- 1. business details shown on documents
ALTER TABLE public.books_settings ADD COLUMN business_name text NOT NULL DEFAULT '' CHECK (length(business_name)<=160);
ALTER TABLE public.books_settings ADD COLUMN business_address text NOT NULL DEFAULT '' CHECK (length(business_address)<=500);
ALTER TABLE public.books_settings ADD COLUMN business_phone text NOT NULL DEFAULT '' CHECK (length(business_phone)<=40);
ALTER TABLE public.books_settings ADD COLUMN business_email text NOT NULL DEFAULT '' CHECK (length(business_email)<=254);
ALTER TABLE public.books_settings ADD COLUMN business_tin text NOT NULL DEFAULT '' CHECK (length(business_tin)<=80);
ALTER TABLE public.books_settings ADD COLUMN payment_instructions text NOT NULL DEFAULT '' CHECK (length(payment_instructions)<=1000);
ALTER TABLE public.books_settings ADD COLUMN logo_data text NOT NULL DEFAULT '' CHECK (length(logo_data)<=300000 AND (logo_data='' OR logo_data ~ '^data:image/(png|jpeg);base64,'));
ALTER TABLE public.books_settings ADD COLUMN setup_dismissed boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.save_books_business(p_org uuid, p_entity uuid, p_payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 UPDATE public.books_settings SET
  business_name=CASE WHEN p_payload ? 'businessName' THEN trim(p_payload->>'businessName') ELSE business_name END,
  business_address=CASE WHEN p_payload ? 'businessAddress' THEN trim(p_payload->>'businessAddress') ELSE business_address END,
  business_phone=CASE WHEN p_payload ? 'businessPhone' THEN trim(p_payload->>'businessPhone') ELSE business_phone END,
  business_email=CASE WHEN p_payload ? 'businessEmail' THEN trim(p_payload->>'businessEmail') ELSE business_email END,
  business_tin=CASE WHEN p_payload ? 'businessTin' THEN trim(p_payload->>'businessTin') ELSE business_tin END,
  payment_instructions=CASE WHEN p_payload ? 'paymentInstructions' THEN trim(p_payload->>'paymentInstructions') ELSE payment_instructions END,
  logo_data=CASE WHEN p_payload ? 'logoData' THEN coalesce(p_payload->>'logoData','') ELSE logo_data END,
  setup_dismissed=CASE WHEN p_payload ? 'setupDismissed' THEN (p_payload->>'setupDismissed')::boolean ELSE setup_dismissed END,
  updated_at=now()
 WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_settings',p_entity,'update');
END $$;

-- 2. archive customers and suppliers
ALTER TABLE public.business_parties ADD COLUMN archived_at timestamptz;
CREATE FUNCTION public.archive_business_party(p_org uuid, p_id uuid, p_archive boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 UPDATE public.business_parties SET archived_at=CASE WHEN p_archive THEN coalesce(archived_at,now()) ELSE NULL END, updated_at=now() WHERE organisation_id=p_org AND id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'This record was not found'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'business_party',p_id,CASE WHEN p_archive THEN 'archive' ELSE 'restore' END);
END $$;

-- 3. reusable products and services
CREATE TABLE public.books_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL,
 legal_entity_id uuid NOT NULL,
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
 description text NOT NULL DEFAULT '' CHECK (length(description)<=300),
 kind text NOT NULL DEFAULT 'service' CHECK (kind IN ('product','service')),
 unit_price numeric NOT NULL DEFAULT 0 CHECK (unit_price>=0),
 income_account_id uuid,
 tax_rate_id uuid,
 archived_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organisation_id, legal_entity_id) REFERENCES public.books_settings(organisation_id, legal_entity_id),
 FOREIGN KEY (income_account_id) REFERENCES public.chart_of_accounts(id),
 FOREIGN KEY (tax_rate_id) REFERENCES public.books_tax_rates(id)
);
CREATE INDEX books_items_scope_idx ON public.books_items(organisation_id, legal_entity_id, name);
CREATE INDEX books_items_account_idx ON public.books_items(income_account_id);
CREATE INDEX books_items_tax_idx ON public.books_items(tax_rate_id);
GRANT SELECT ON public.books_items TO authenticated;
GRANT ALL ON public.books_items TO service_role;
ALTER TABLE public.books_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY books_items_read ON public.books_items FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));

CREATE FUNCTION public.save_books_item(p_org uuid, p_entity uuid, p_id uuid, p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid; acct uuid:=nullif(p_payload->>'incomeAccountId','')::uuid; tax uuid:=nullif(p_payload->>'taxRateId','')::uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage',NULL);
 IF acct IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE id=acct AND organisation_id=p_org AND legal_entity_id=p_entity AND account_type IN('revenue','other_income')) THEN RAISE EXCEPTION 'Choose an income account from this legal entity'; END IF;
 IF tax IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.books_tax_rates WHERE id=tax AND organisation_id=p_org AND legal_entity_id=p_entity) THEN RAISE EXCEPTION 'Choose a tax rate from this legal entity'; END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.books_items(organisation_id,legal_entity_id,name,description,kind,unit_price,income_account_id,tax_rate_id)
  VALUES(p_org,p_entity,trim(p_payload->>'name'),coalesce(p_payload->>'description',''),coalesce(nullif(p_payload->>'kind',''),'service'),round(coalesce((p_payload->>'unitPrice')::numeric,0),2),acct,tax) RETURNING id INTO result;
 ELSE
  UPDATE public.books_items SET name=trim(p_payload->>'name'),description=coalesce(p_payload->>'description',''),kind=coalesce(nullif(p_payload->>'kind',''),'service'),unit_price=round(coalesce((p_payload->>'unitPrice')::numeric,0),2),income_account_id=acct,tax_rate_id=tax,
   archived_at=CASE WHEN coalesce((p_payload->>'archived')::boolean,false) THEN coalesce(archived_at,now()) ELSE NULL END,updated_at=now()
  WHERE id=p_id AND organisation_id=p_org AND legal_entity_id=p_entity RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'This product or service was not found'; END IF;
 END IF;
 RETURN result;
END $$;

-- 4. invoice sharing and history
CREATE TABLE public.invoice_share_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL,
 legal_entity_id uuid NOT NULL,
 invoice_id uuid NOT NULL REFERENCES public.invoices(id),
 token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 view_count integer NOT NULL DEFAULT 0,
 last_viewed_at timestamptz,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoice_share_links_invoice_idx ON public.invoice_share_links(invoice_id);
CREATE INDEX invoice_share_links_org_idx ON public.invoice_share_links(organisation_id);
GRANT SELECT ON public.invoice_share_links TO authenticated;
GRANT ALL ON public.invoice_share_links TO service_role;
ALTER TABLE public.invoice_share_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoice_share_links_read ON public.invoice_share_links FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.invoice_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL,
 legal_entity_id uuid NOT NULL,
 invoice_id uuid NOT NULL REFERENCES public.invoices(id),
 kind text NOT NULL CHECK (kind IN ('link_created','link_revoked','shared_whatsapp','viewed')),
 actor_id uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoice_events_invoice_idx ON public.invoice_events(invoice_id, created_at DESC);
CREATE INDEX invoice_events_org_idx ON public.invoice_events(organisation_id);
GRANT SELECT ON public.invoice_events TO authenticated;
GRANT ALL ON public.invoice_events TO service_role;
ALTER TABLE public.invoice_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoice_events_read ON public.invoice_events FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));

CREATE FUNCTION public.create_invoice_share_link(p_org uuid, p_entity uuid, p_invoice uuid, p_days integer) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage',NULL);
 IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 THEN RAISE EXCEPTION 'Choose between 1 and 90 days'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.invoices WHERE id=p_invoice AND organisation_id=p_org AND legal_entity_id=p_entity AND status='issued') THEN RAISE EXCEPTION 'Only a finalised invoice can be shared'; END IF;
 INSERT INTO public.invoice_share_links(organisation_id,legal_entity_id,invoice_id,token_hash,expires_at,created_by) VALUES(p_org,p_entity,p_invoice,encode(sha256(convert_to(token,'UTF8')),'hex'),now()+make_interval(days=>p_days),auth.uid());
 INSERT INTO public.invoice_events(organisation_id,legal_entity_id,invoice_id,kind,actor_id) VALUES(p_org,p_entity,p_invoice,'link_created',auth.uid());
 RETURN token;
END $$;
CREATE FUNCTION public.revoke_invoice_share_link(p_org uuid, p_entity uuid, p_link uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage',NULL);
 UPDATE public.invoice_share_links SET revoked_at=now() WHERE id=p_link AND organisation_id=p_org AND legal_entity_id=p_entity AND revoked_at IS NULL RETURNING invoice_id INTO inv;
 IF inv IS NULL THEN RAISE EXCEPTION 'This link is not active'; END IF;
 INSERT INTO public.invoice_events(organisation_id,legal_entity_id,invoice_id,kind,actor_id) VALUES(p_org,p_entity,inv,'link_revoked',auth.uid());
END $$;
CREATE FUNCTION public.log_invoice_shared(p_org uuid, p_entity uuid, p_invoice uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage',NULL);
 IF NOT EXISTS(SELECT 1 FROM public.invoices WHERE id=p_invoice AND organisation_id=p_org AND legal_entity_id=p_entity AND status='issued') THEN RAISE EXCEPTION 'Only a finalised invoice can be shared'; END IF;
 INSERT INTO public.invoice_events(organisation_id,legal_entity_id,invoice_id,kind,actor_id) VALUES(p_org,p_entity,p_invoice,'shared_whatsapp',auth.uid());
END $$;

CREATE FUNCTION public.books_invoice_document(p_invoice uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT jsonb_build_object(
  'business',jsonb_build_object('name',coalesce(nullif(s.business_name,''),e.name),'address',s.business_address,'phone',s.business_phone,'email',s.business_email,'tin',coalesce(nullif(s.business_tin,''),e.tax_id),'vatNumber',CASE WHEN s.tax_registered THEN s.tax_registration_number ELSE '' END,'paymentInstructions',s.payment_instructions,'logo',s.logo_data),
  'customer',jsonb_build_object('name',c.name,'address',c.billing_address,'email',c.email,'telephone',c.telephone,'tin',c.tax_id),
  'invoice',jsonb_build_object('id',i.id,'number',coalesce(i.invoice_number,'Draft'),'status',i.status,'paymentStatus',i.payment_status,'issueDate',i.issue_date,'dueDate',i.due_date,'reference',i.customer_reference,'notes',i.notes,'taxMode',i.tax_mode,'currency',i.currency,'subtotal',i.subtotal,'discount',i.discount_total,'tax',i.tax_total,'total',i.total,'paid',i.amount_paid),
  'lines',(SELECT coalesce(jsonb_agg(jsonb_build_object('description',l.description,'quantity',l.quantity,'unitPrice',l.unit_price,'discountRate',l.discount_rate,'net',l.net_amount,'tax',l.tax_amount,'total',l.line_total,'taxLabel',coalesce(t.code||' '||trim(to_char(t.rate,'FM990.##'))||'%','')) ORDER BY l.position),'[]'::jsonb) FROM public.invoice_lines l LEFT JOIN public.books_tax_rates t ON t.id=l.tax_rate_id WHERE l.invoice_id=i.id))
 FROM public.invoices i JOIN public.business_parties c ON c.id=i.customer_id JOIN public.legal_entities e ON e.id=i.legal_entity_id JOIN public.books_settings s ON s.legal_entity_id=i.legal_entity_id AND s.organisation_id=i.organisation_id WHERE i.id=p_invoice;
$$;
REVOKE ALL ON FUNCTION public.books_invoice_document(uuid) FROM PUBLIC, anon, authenticated;

-- The only function a signed-out visitor may call: one issued invoice, by an unexpired, unrevoked secret link.
CREATE FUNCTION public.get_shared_invoice(p_token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE link public.invoice_share_links;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
 SELECT * INTO link FROM public.invoice_share_links WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 IF link.id IS NULL OR link.revoked_at IS NOT NULL OR link.expires_at<=now() THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.invoices i JOIN public.organisations o ON o.id=i.organisation_id WHERE i.id=link.invoice_id AND i.status IN('issued','void') AND o.status='active') THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.organisation_apps WHERE organisation_id=link.organisation_id AND app_key='books' AND status='active') THEN RETURN NULL; END IF;
 UPDATE public.invoice_share_links SET view_count=view_count+1,last_viewed_at=now() WHERE id=link.id;
 IF auth.uid() IS NULL OR NOT public.is_active_member(link.organisation_id) THEN
  INSERT INTO public.invoice_events(organisation_id,legal_entity_id,invoice_id,kind) VALUES(link.organisation_id,link.legal_entity_id,link.invoice_id,'viewed');
 END IF;
 RETURN public.books_invoice_document(link.invoice_id) || jsonb_build_object('expiresAt',link.expires_at);
END $$;

-- 5. signed-in reads for one invoice, lists and party profiles
CREATE FUNCTION public.get_invoice_detail(p_org uuid, p_entity uuid, p_invoice uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.invoices WHERE id=p_invoice AND organisation_id=p_org AND legal_entity_id=p_entity) THEN RAISE EXCEPTION 'This invoice was not found'; END IF;
 RETURN jsonb_build_object(
  'invoice',(SELECT to_jsonb(i) FROM public.invoices i WHERE i.id=p_invoice),
  'lines',(SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.position),'[]'::jsonb) FROM public.invoice_lines l WHERE l.invoice_id=p_invoice),
  'document',public.books_invoice_document(p_invoice),
  'payments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'receiptNumber',p.receipt_number,'date',p.payment_date,'amount',a.amount,'reference',p.reference,'account',c.name) ORDER BY p.created_at),'[]'::jsonb) FROM public.payment_allocations a JOIN public.payments p ON p.id=a.payment_id JOIN public.chart_of_accounts c ON c.id=p.deposit_account_id WHERE a.invoice_id=p_invoice),
  'links',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',k.id,'createdAt',k.created_at,'expiresAt',k.expires_at,'revokedAt',k.revoked_at,'views',k.view_count,'lastViewedAt',k.last_viewed_at) ORDER BY k.created_at DESC),'[]'::jsonb) FROM public.invoice_share_links k WHERE k.invoice_id=p_invoice),
  'events',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT v.kind,v.created_at AS at,coalesce(nullif(pr.full_name,''),CASE WHEN v.actor_id IS NULL THEN 'Customer' ELSE 'A member' END) AS who FROM public.invoice_events v LEFT JOIN public.profiles pr ON pr.id=v.actor_id WHERE v.invoice_id=p_invoice ORDER BY v.created_at DESC LIMIT 30) x));
END $$;

CREATE FUNCTION public.list_books_invoices(p_org uuid, p_entity uuid, p_search text, p_status text, p_customer uuid, p_sort text, p_desc boolean, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pattern text; today date; result jsonb; lim integer := least(greatest(coalesce(p_limit,25),1),1000);
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 today := public.books_today(p_org);
 pattern := CASE WHEN length(trim(coalesce(p_search,'')))>0 THEN '%'||replace(replace(replace(trim(left(p_search,80)),'\','\\'),'%','\%'),'_','\_')||'%' END;
 WITH base AS (
  SELECT i.id,i.invoice_number,i.status,i.payment_status,i.issue_date,i.due_date,i.total,i.amount_paid,i.currency,i.customer_id,c.name AS customer_name,i.created_at,
   CASE WHEN i.status='void' THEN 'void' WHEN i.status='draft' THEN 'draft' WHEN i.payment_status='paid' THEN 'paid' WHEN i.due_date<today THEN 'overdue' WHEN i.payment_status='partially_paid' THEN 'partly_paid' ELSE 'unpaid' END AS state
  FROM public.invoices i JOIN public.business_parties c ON c.id=i.customer_id
  WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND (p_customer IS NULL OR i.customer_id=p_customer)
   AND (pattern IS NULL OR i.invoice_number ILIKE pattern OR c.name ILIKE pattern OR i.customer_reference ILIKE pattern)
 ), filtered AS (
  SELECT * FROM base WHERE coalesce(p_status,'all')='all' OR state=p_status OR (p_status='outstanding' AND state IN('unpaid','partly_paid','overdue'))
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'outstanding',(SELECT coalesce(sum(total-amount_paid),0) FROM filtered WHERE state IN('unpaid','partly_paid','overdue')),
  'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (
   SELECT * FROM filtered ORDER BY
    CASE WHEN NOT coalesce(p_desc,true) THEN CASE p_sort WHEN 'customer' THEN customer_name WHEN 'number' THEN coalesce(invoice_number,'') WHEN 'due' THEN due_date::text WHEN 'date' THEN issue_date::text END END ASC,
    CASE WHEN coalesce(p_desc,true) THEN CASE p_sort WHEN 'customer' THEN customer_name WHEN 'number' THEN coalesce(invoice_number,'') WHEN 'due' THEN due_date::text WHEN 'date' THEN issue_date::text END END DESC,
    CASE WHEN p_sort='total' AND NOT coalesce(p_desc,true) THEN total END ASC,
    CASE WHEN p_sort='total' AND coalesce(p_desc,true) THEN total END DESC,
    created_at DESC, id
   LIMIT lim OFFSET greatest(coalesce(p_offset,0),0)) r)) INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.list_business_parties(p_org uuid, p_entity uuid, p_kind text, p_search text, p_archived boolean, p_sort text, p_desc boolean, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pattern text; result jsonb; lim integer := least(greatest(coalesce(p_limit,25),1),1000);
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 IF p_kind NOT IN ('customer','supplier') THEN RAISE EXCEPTION 'Choose customers or suppliers'; END IF;
 pattern := CASE WHEN length(trim(coalesce(p_search,'')))>0 THEN '%'||replace(replace(replace(trim(left(p_search,80)),'\','\\'),'%','\%'),'_','\_')||'%' END;
 WITH filtered AS (
  SELECT b.id,b.name,b.kind,b.email,b.telephone,b.tax_id,b.billing_address,b.archived_at,b.created_at,
   CASE WHEN p_kind='customer' THEN (SELECT coalesce(sum(i.total-i.amount_paid),0) FROM public.invoices i WHERE i.customer_id=b.id AND i.legal_entity_id=p_entity AND i.status='issued')
    ELSE (SELECT coalesce(sum(s.total-s.amount_paid),0) FROM public.supplier_bills s WHERE s.supplier_id=b.id AND s.legal_entity_id=p_entity AND s.status='posted') END AS balance,
   CASE WHEN p_kind='customer' THEN (SELECT count(*) FROM public.invoices i WHERE i.customer_id=b.id AND i.legal_entity_id=p_entity)
    ELSE (SELECT count(*) FROM public.supplier_bills s WHERE s.supplier_id=b.id AND s.legal_entity_id=p_entity) END AS documents
  FROM public.business_parties b
  WHERE b.organisation_id=p_org AND b.kind IN (p_kind,'both') AND (b.archived_at IS NOT NULL)=coalesce(p_archived,false)
   AND (pattern IS NULL OR b.name ILIKE pattern OR b.email ILIKE pattern OR b.telephone ILIKE pattern OR b.tax_id ILIKE pattern)
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),
  'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (
   SELECT * FROM filtered ORDER BY
    CASE WHEN p_sort='balance' AND coalesce(p_desc,false) THEN balance END DESC,
    CASE WHEN p_sort='balance' AND NOT coalesce(p_desc,false) THEN balance END ASC,
    CASE WHEN p_sort='created' AND coalesce(p_desc,false) THEN created_at END DESC,
    CASE WHEN p_sort='created' AND NOT coalesce(p_desc,false) THEN created_at END ASC,
    CASE WHEN coalesce(p_sort,'name')='name' AND coalesce(p_desc,false) THEN lower(name) END DESC,
    lower(name), id
   LIMIT lim OFFSET greatest(coalesce(p_offset,0),0)) r)) INTO result;
 RETURN result;
END $$;

CREATE FUNCTION public.get_party_profile(p_org uuid, p_entity uuid, p_party uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.business_parties WHERE id=p_party AND organisation_id=p_org) THEN RAISE EXCEPTION 'This record was not found'; END IF;
 RETURN jsonb_build_object(
  'party',(SELECT to_jsonb(b) FROM public.business_parties b WHERE b.id=p_party),
  'receivable',(SELECT coalesce(sum(total-amount_paid),0) FROM public.invoices WHERE customer_id=p_party AND legal_entity_id=p_entity AND status='issued'),
  'payable',(SELECT coalesce(sum(total-amount_paid),0) FROM public.supplier_bills WHERE supplier_id=p_party AND legal_entity_id=p_entity AND status='posted'),
  'invoiceCount',(SELECT count(*) FROM public.invoices WHERE customer_id=p_party AND legal_entity_id=p_entity),
  'billCount',(SELECT count(*) FROM public.supplier_bills WHERE supplier_id=p_party AND legal_entity_id=p_entity),
  'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT id,coalesce(invoice_number,'Draft invoice') AS number,issue_date AS date,due_date,status,payment_status,total,amount_paid FROM public.invoices WHERE customer_id=p_party AND legal_entity_id=p_entity ORDER BY issue_date DESC,created_at DESC LIMIT 20) x),
  'bills',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT id,bill_number AS number,issue_date AS date,due_date,status,total,amount_paid FROM public.supplier_bills WHERE supplier_id=p_party AND legal_entity_id=p_entity ORDER BY issue_date DESC,created_at DESC LIMIT 20) x));
END $$;

-- 6. opening balances: one balanced entry per legal entity
ALTER TABLE public.journal_entries DROP CONSTRAINT journal_entries_source_type_check;
ALTER TABLE public.journal_entries ADD CONSTRAINT journal_entries_source_type_check CHECK (source_type IN ('invoice','receipt','invoice_reversal','supplier_bill','supplier_payment','bank_transfer','bank_charge','opening_balance'));
CREATE FUNCTION public.post_opening_balances(p_org uuid, p_entity uuid, p_date date, p_lines jsonb, p_key uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE journal uuid := gen_random_uuid(); existing uuid; debits numeric; credits numeric; n integer;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',p_date);
 IF p_key IS NULL OR jsonb_typeof(p_lines)<>'array' THEN RAISE EXCEPTION 'Enter the opening balances'; END IF;
 SELECT id INTO existing FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key='opening:'||p_key;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 IF EXISTS(SELECT 1 FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND source_type='opening_balance') THEN RAISE EXCEPTION 'Opening balances have already been posted for this legal entity'; END IF;
 SELECT count(*),coalesce(sum(round(coalesce((l->>'debit')::numeric,0),2)),0),coalesce(sum(round(coalesce((l->>'credit')::numeric,0),2)),0) INTO n,debits,credits FROM jsonb_array_elements(p_lines) l;
 IF n<2 OR n>500 THEN RAISE EXCEPTION 'Enter between 2 and 500 opening balance lines'; END IF;
 IF debits<=0 OR debits<>credits THEN RAISE EXCEPTION 'Opening balances must balance: total debits % and total credits % differ', debits, credits; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE (round(coalesce((l->>'debit')::numeric,0),2)>0)=(round(coalesce((l->>'credit')::numeric,0),2)>0) OR coalesce((l->>'debit')::numeric,0)<0 OR coalesce((l->>'credit')::numeric,0)<0) THEN RAISE EXCEPTION 'Each line needs either a debit or a credit greater than zero'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l LEFT JOIN public.chart_of_accounts a ON a.id=(l->>'accountId')::uuid AND a.organisation_id=p_org AND a.legal_entity_id=p_entity AND a.active WHERE a.id IS NULL) THEN RAISE EXCEPTION 'An opening balance line uses an account that is not active in this legal entity'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l JOIN public.chart_of_accounts a ON a.id=(l->>'accountId')::uuid WHERE a.system_key IN('accounts_receivable','accounts_payable','input_vat','output_vat')) THEN RAISE EXCEPTION 'Enter unpaid customer invoices and supplier bills individually, not as an opening balance, so statements and ageing agree'; END IF;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'OB-'||journal::text,p_date,'Opening balances','opening_balance',journal,'opening:'||p_key,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,credit,description)
 SELECT p_org,p_entity,journal,(l->>'accountId')::uuid,round(coalesce((l->>'debit')::numeric,0),2),round(coalesce((l->>'credit')::numeric,0),2),'Opening balance' FROM jsonb_array_elements(p_lines) l;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'opening_balance',journal,'post');
 RETURN journal;
END $$;

-- 7. bulk imports
CREATE FUNCTION public.import_business_parties(p_org uuid, p_kind text, p_rows jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE added integer; n integer;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 IF p_kind NOT IN('customer','supplier') OR jsonb_typeof(p_rows)<>'array' THEN RAISE EXCEPTION 'Nothing to import'; END IF;
 n := jsonb_array_length(p_rows);
 IF n<1 OR n>2000 THEN RAISE EXCEPTION 'Import between 1 and 2,000 rows at a time'; END IF;
 WITH incoming AS (
  SELECT DISTINCT ON (lower(trim(r->>'name'))) trim(r->>'name') AS name,coalesce(trim(r->>'email'),'') AS email,coalesce(trim(r->>'telephone'),'') AS telephone,coalesce(trim(r->>'taxId'),'') AS tax_id,coalesce(trim(r->>'billingAddress'),'') AS address
  FROM jsonb_array_elements(p_rows) r WHERE length(trim(coalesce(r->>'name','')))>=2
 ), ins AS (
  INSERT INTO public.business_parties(organisation_id,name,kind,email,telephone,tax_id,billing_address)
  SELECT p_org,left(i.name,160),p_kind,left(i.email,254),left(i.telephone,40),left(i.tax_id,80),left(i.address,500) FROM incoming i
  WHERE NOT EXISTS(SELECT 1 FROM public.business_parties b WHERE b.organisation_id=p_org AND lower(b.name)=lower(i.name) AND b.kind IN(p_kind,'both'))
  RETURNING 1)
 SELECT count(*) INTO added FROM ins;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'business_party_import',p_org,'insert');
 RETURN jsonb_build_object('added',added,'skipped',n-added);
END $$;
CREATE FUNCTION public.import_books_items(p_org uuid, p_entity uuid, p_rows jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE added integer; n integer;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage',NULL);
 IF jsonb_typeof(p_rows)<>'array' THEN RAISE EXCEPTION 'Nothing to import'; END IF;
 n := jsonb_array_length(p_rows);
 IF n<1 OR n>2000 THEN RAISE EXCEPTION 'Import between 1 and 2,000 rows at a time'; END IF;
 WITH incoming AS (
  SELECT DISTINCT ON (lower(trim(r->>'name'))) trim(r->>'name') AS name,coalesce(r->>'description','') AS description,CASE WHEN lower(coalesce(r->>'kind',''))='product' THEN 'product' ELSE 'service' END AS kind,round(greatest(coalesce((r->>'unitPrice')::numeric,0),0),2) AS price,
   (SELECT a.id FROM public.chart_of_accounts a WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity AND a.code=upper(trim(coalesce(r->>'accountCode',''))) AND a.account_type IN('revenue','other_income')) AS account_id,
   (SELECT t.id FROM public.books_tax_rates t WHERE t.organisation_id=p_org AND t.legal_entity_id=p_entity AND t.code=upper(trim(coalesce(r->>'taxCode',''))) ORDER BY t.effective_from DESC LIMIT 1) AS tax_id
  FROM jsonb_array_elements(p_rows) r WHERE length(trim(coalesce(r->>'name','')))>=2
 ), ins AS (
  INSERT INTO public.books_items(organisation_id,legal_entity_id,name,description,kind,unit_price,income_account_id,tax_rate_id)
  SELECT p_org,p_entity,left(i.name,160),left(i.description,300),i.kind,i.price,i.account_id,i.tax_id FROM incoming i
  WHERE NOT EXISTS(SELECT 1 FROM public.books_items b WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND lower(b.name)=lower(i.name))
  RETURNING 1)
 SELECT count(*) INTO added FROM ins;
 RETURN jsonb_build_object('added',added,'skipped',n-added);
END $$;

REVOKE ALL ON FUNCTION public.save_books_business(uuid,uuid,jsonb), public.archive_business_party(uuid,uuid,boolean), public.save_books_item(uuid,uuid,uuid,jsonb), public.create_invoice_share_link(uuid,uuid,uuid,integer), public.revoke_invoice_share_link(uuid,uuid,uuid), public.log_invoice_shared(uuid,uuid,uuid), public.get_shared_invoice(text), public.get_invoice_detail(uuid,uuid,uuid), public.list_books_invoices(uuid,uuid,text,text,uuid,text,boolean,integer,integer), public.list_business_parties(uuid,uuid,text,text,boolean,text,boolean,integer,integer), public.get_party_profile(uuid,uuid,uuid), public.post_opening_balances(uuid,uuid,date,jsonb,uuid), public.import_business_parties(uuid,text,jsonb), public.import_books_items(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_books_business(uuid,uuid,jsonb), public.archive_business_party(uuid,uuid,boolean), public.save_books_item(uuid,uuid,uuid,jsonb), public.create_invoice_share_link(uuid,uuid,uuid,integer), public.revoke_invoice_share_link(uuid,uuid,uuid), public.log_invoice_shared(uuid,uuid,uuid), public.get_shared_invoice(text), public.get_invoice_detail(uuid,uuid,uuid), public.list_books_invoices(uuid,uuid,text,text,uuid,text,boolean,integer,integer), public.list_business_parties(uuid,uuid,text,text,boolean,text,boolean,integer,integer), public.get_party_profile(uuid,uuid,uuid), public.post_opening_balances(uuid,uuid,date,jsonb,uuid), public.import_business_parties(uuid,text,jsonb), public.import_books_items(uuid,uuid,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_shared_invoice(text) TO anon;