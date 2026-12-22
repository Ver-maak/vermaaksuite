
-- ===== Phase 1: organisation-local dates =====
CREATE FUNCTION public.books_today(p_org uuid) RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT (now() AT TIME ZONE coalesce((SELECT time_zone FROM public.organisations WHERE id=p_org),'Africa/Kampala'))::date $$;
REVOKE ALL ON FUNCTION public.books_today(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.books_today(uuid) TO authenticated,service_role;

-- ===== Phase 1: financial years =====
CREATE UNIQUE INDEX financial_years_entity_start_key ON public.financial_years(organisation_id,legal_entity_id,starts_on);
CREATE FUNCTION public.prevent_financial_year_overlap() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.financial_years y WHERE y.organisation_id=NEW.organisation_id AND y.legal_entity_id=NEW.legal_entity_id AND y.id<>NEW.id AND y.starts_on<=NEW.ends_on AND y.ends_on>=NEW.starts_on) THEN RAISE EXCEPTION 'Financial years cannot overlap'; END IF;
 RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.prevent_financial_year_overlap() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER financial_years_no_overlap BEFORE INSERT OR UPDATE OF starts_on,ends_on ON public.financial_years FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_year_overlap();

CREATE FUNCTION public.books_create_financial_year(p_org uuid,p_entity uuid,p_start date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE fy_id uuid; fy_end date:=(p_start+interval '1 year'-interval '1 day')::date; fy_name text; i integer;
BEGIN
 SELECT id INTO fy_id FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity AND starts_on=p_start;
 IF fy_id IS NOT NULL THEN RETURN fy_id; END IF;
 fy_name:=CASE WHEN EXTRACT(month FROM p_start)=1 AND EXTRACT(day FROM p_start)=1 THEN 'FY'||EXTRACT(year FROM p_start)::integer::text ELSE 'FY'||EXTRACT(year FROM p_start)::integer::text||'/'||to_char(fy_end,'YY') END;
 INSERT INTO public.financial_years(organisation_id,legal_entity_id,name,starts_on,ends_on) VALUES(p_org,p_entity,fy_name,p_start,fy_end) RETURNING id INTO fy_id;
 FOR i IN 0..11 LOOP
  INSERT INTO public.accounting_periods(organisation_id,legal_entity_id,financial_year_id,starts_on,ends_on) VALUES(p_org,p_entity,fy_id,(p_start+make_interval(months=>i))::date,(p_start+make_interval(months=>i+1)-interval '1 day')::date);
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'financial_year',fy_id,'insert');
 RETURN fy_id;
END $$;
REVOKE ALL ON FUNCTION public.books_create_financial_year(uuid,uuid,date) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.open_next_financial_year(p_org uuid,p_entity uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE last_end date;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 SELECT max(ends_on) INTO last_end FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF last_end IS NULL THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 IF EXISTS(SELECT 1 FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity AND starts_on>public.books_today(p_org)) THEN RAISE EXCEPTION 'The next financial year is already open'; END IF;
 RETURN public.books_create_financial_year(p_org,p_entity,last_end+1);
END $$;
REVOKE ALL ON FUNCTION public.open_next_financial_year(uuid,uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.open_next_financial_year(uuid,uuid) TO authenticated,service_role;

CREATE FUNCTION public.ensure_books_financial_years(p_org uuid,p_entity uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE last_end date; v_today date:=public.books_today(p_org); created integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 SELECT max(ends_on) INTO last_end FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF last_end IS NULL OR last_end-v_today>60 THEN RETURN 0; END IF;
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 LOOP
  SELECT max(ends_on) INTO last_end FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity;
  EXIT WHEN last_end-v_today>60 OR created>=10;
  PERFORM public.books_create_financial_year(p_org,p_entity,last_end+1); created:=created+1;
 END LOOP;
 RETURN created;
END $$;
REVOKE ALL ON FUNCTION public.ensure_books_financial_years(uuid,uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.ensure_books_financial_years(uuid,uuid) TO authenticated,service_role;

CREATE FUNCTION public.initialise_books_for_year(p_org uuid,p_entity uuid,p_start_month integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE fy_start date; v_today date:=public.books_today(p_org);
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 PERFORM 1 FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Legal entity not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.books_settings WHERE legal_entity_id=p_entity) THEN RETURN; END IF;
 IF p_start_month IS NULL OR p_start_month NOT BETWEEN 1 AND 12 THEN RAISE EXCEPTION 'Choose the month your financial year starts in'; END IF;
 INSERT INTO public.books_settings(organisation_id,legal_entity_id,financial_year_start_month) VALUES(p_org,p_entity,p_start_month);
 INSERT INTO public.chart_of_accounts(organisation_id,legal_entity_id,code,name,account_type,system_key) VALUES
 (p_org,p_entity,'1000','Cash on hand','asset','cash'),(p_org,p_entity,'1100','Operating bank account','asset','bank'),
 (p_org,p_entity,'1110','Mobile money','asset','mobile_money'),(p_org,p_entity,'1200','Accounts receivable','asset','accounts_receivable'),
 (p_org,p_entity,'1300','Recoverable input VAT','asset','input_vat'),(p_org,p_entity,'2000','Accounts payable','liability','accounts_payable'),
 (p_org,p_entity,'2100','Output VAT payable','liability','output_vat'),(p_org,p_entity,'3000','Opening balance equity','equity','opening_balance_equity'),
 (p_org,p_entity,'4000','Sales revenue','revenue','sales_revenue'),(p_org,p_entity,'4100','Other income','other_income',NULL),
 (p_org,p_entity,'5000','Cost of sales','cost_of_sales',NULL),(p_org,p_entity,'6000','Operating expenses','operating_expense',NULL),
 (p_org,p_entity,'6100','Bank charges','operating_expense',NULL);
 INSERT INTO public.books_tax_rates(organisation_id,legal_entity_id,code,name,rate,effective_from) VALUES
 (p_org,p_entity,'ZERO','Zero-rated',0,'2000-01-01'),(p_org,p_entity,'VAT18','Uganda standard VAT',18,'2000-01-01');
 fy_start:=make_date(EXTRACT(year FROM v_today)::integer,p_start_month,1);
 IF fy_start>v_today THEN fy_start:=(fy_start-interval '1 year')::date; END IF;
 PERFORM public.books_create_financial_year(p_org,p_entity,fy_start);
 IF (fy_start+interval '1 year'-interval '1 day')::date-v_today<=60 THEN PERFORM public.books_create_financial_year(p_org,p_entity,(fy_start+interval '1 year')::date); END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_setup',p_entity,'insert');
END; $$;
REVOKE ALL ON FUNCTION public.initialise_books_for_year(uuid,uuid,integer) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.initialise_books_for_year(uuid,uuid,integer) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.initialise_books(p_org uuid,p_entity uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN PERFORM public.initialise_books_for_year(p_org,p_entity,1); END $$;

-- Open the next year for entities already using Books whose latest year ends within 60 days.
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT s.organisation_id,s.legal_entity_id,max(y.ends_on) last_end FROM public.books_settings s JOIN public.financial_years y ON y.organisation_id=s.organisation_id AND y.legal_entity_id=s.legal_entity_id GROUP BY 1,2 LOOP
  IF r.last_end-public.books_today(r.organisation_id)<=60 THEN PERFORM public.books_create_financial_year(r.organisation_id,r.legal_entity_id,r.last_end+1); END IF;
 END LOOP; END $$;

-- ===== Phase 1: overview balances =====
CREATE OR REPLACE FUNCTION public.get_books_report(p_org uuid,p_entity uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 SELECT jsonb_build_object(
 'metrics',(SELECT jsonb_build_object(
  'revenue',coalesce(sum(CASE WHEN a.account_type IN('revenue','other_income') THEN l.credit-l.debit ELSE 0 END) FILTER (WHERE j.entry_date>=p_from),0),
  'expenses',coalesce(sum(CASE WHEN a.account_type IN('cost_of_sales','operating_expense','other_expense') THEN l.debit-l.credit ELSE 0 END) FILTER (WHERE j.entry_date>=p_from),0),
  'cash',coalesce(sum(CASE WHEN a.cash_equivalent OR a.system_key IN('bank','cash','mobile_money') THEN l.debit-l.credit ELSE 0 END),0),
  'receivables',coalesce(sum(CASE WHEN a.system_key='accounts_receivable' THEN l.debit-l.credit ELSE 0 END),0),
  'payables',coalesce(sum(CASE WHEN a.system_key='accounts_payable' THEN l.credit-l.debit ELSE 0 END),0))
  FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date<=p_to),
 'trialBalance',(SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.id,'code',a.code,'name',a.name,'accountType',a.account_type,'debit',sums.debit,'credit',sums.credit,'balance',sums.debit-sums.credit) ORDER BY a.code),'[]'::jsonb) FROM public.chart_of_accounts a JOIN (SELECT l.account_id,sum(l.debit) debit,sum(l.credit) credit FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to GROUP BY l.account_id) sums ON sums.account_id=a.id WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity),
 'ledger',(SELECT coalesce(jsonb_agg(row_data ORDER BY entry_date DESC,reference DESC),'[]'::jsonb) FROM (SELECT jsonb_build_object('id',l.id,'entryDate',j.entry_date,'reference',j.reference,'memo',j.memo,'accountCode',a.code,'accountName',a.name,'debit',l.debit,'credit',l.credit) AS row_data,j.entry_date,j.reference FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to ORDER BY j.entry_date DESC,j.reference DESC,l.id LIMIT 100) rows)
 ) INTO result; RETURN result;
END; $$;

-- ===== Phase 1: idempotent drafts =====
ALTER TABLE public.invoices ADD COLUMN idempotency_key uuid;
ALTER TABLE public.supplier_bills ADD COLUMN idempotency_key uuid;
CREATE UNIQUE INDEX invoices_idempotency_key ON public.invoices(organisation_id,legal_entity_id,idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX supplier_bills_idempotency_key ON public.supplier_bills(organisation_id,legal_entity_id,idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.save_invoice(p_org uuid,p_entity uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
<<invoice_save>>
DECLARE result uuid:=p_id; v_key uuid:=nullif(p_payload->>'idempotencyKey','')::uuid; v_status text; line jsonb; line_number integer:=0; customer uuid; issue date; due date; mode text; currency_value text; qty numeric; price numeric; discount_rate numeric; gross numeric; discount numeric; net numeric; tax numeric; total_line numeric; rate numeric:=0; tax_id uuid; revenue_id uuid; subtotal numeric:=0; discounts numeric:=0; taxes numeric:=0; grand_total numeric:=0; registered boolean;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 PERFORM 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 IF jsonb_typeof(p_payload->'lines')<>'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Add between 1 and 100 invoice lines'; END IF;
 IF result IS NULL AND v_key IS NOT NULL THEN
  SELECT i.id,i.status INTO result,v_status FROM public.invoices i WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND i.idempotency_key=v_key;
  IF result IS NOT NULL AND v_status<>'draft' THEN RETURN result; END IF;
 END IF;
 customer:=(p_payload->>'customerId')::uuid; issue:=(p_payload->>'issueDate')::date; due:=(p_payload->>'dueDate')::date; mode:=coalesce(p_payload->>'taxMode','exclusive');
 IF due<issue OR mode NOT IN('exclusive','inclusive') THEN RAISE EXCEPTION 'Check invoice dates and tax mode'; END IF;
 PERFORM 1 FROM public.business_parties WHERE organisation_id=p_org AND id=customer AND kind IN('customer','both');
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose a customer in this organisation'; END IF;
 SELECT functional_currency INTO currency_value FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 SELECT tax_registered INTO registered FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF result IS NULL THEN
  INSERT INTO public.invoices(organisation_id,legal_entity_id,customer_id,issue_date,due_date,customer_reference,notes,tax_mode,currency,created_by,idempotency_key) VALUES(p_org,p_entity,customer,issue,due,coalesce(p_payload->>'customerReference',''),coalesce(p_payload->>'notes',''),mode,currency_value,auth.uid(),v_key) RETURNING id INTO result;
 ELSE
  UPDATE public.invoices SET customer_id=customer,issue_date=issue,due_date=due,customer_reference=coalesce(p_payload->>'customerReference',''),notes=coalesce(p_payload->>'notes',''),tax_mode=mode,updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=result AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a draft invoice in this legal entity can be edited'; END IF;
  DELETE FROM public.invoice_lines WHERE invoice_id=result;
 END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(p_payload->'lines') LOOP
  line_number:=line_number+1; qty:=(line->>'quantity')::numeric; price:=(line->>'unitPrice')::numeric; discount_rate:=coalesce((line->>'discountRate')::numeric,0); revenue_id:=(line->>'revenueAccountId')::uuid;
  IF qty<=0 OR price<0 OR discount_rate NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Check quantities, prices and discounts'; END IF;
  PERFORM 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=revenue_id AND active AND account_type IN('revenue','other_income');
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active revenue account for every line'; END IF;
  gross:=round(qty*price,2); discount:=round(gross*discount_rate/100,2); tax_id:=nullif(line->>'taxRateId','')::uuid; rate:=0;
  IF tax_id IS NOT NULL THEN
   SELECT tr.rate INTO rate FROM public.books_tax_rates tr WHERE tr.organisation_id=p_org AND tr.legal_entity_id=p_entity AND tr.id=tax_id AND tr.active AND tr.effective_from<=issue AND (tr.effective_to IS NULL OR tr.effective_to>=issue);
   IF NOT FOUND THEN RAISE EXCEPTION 'A selected tax rate is not effective on the invoice date'; END IF;
   IF rate>0 AND NOT registered THEN RAISE EXCEPTION 'Enable tax registration before charging VAT'; END IF;
  ELSE tax_id:=NULL; END IF;
  IF mode='inclusive' THEN net:=round((gross-discount)/(1+rate/100),2); tax:=(gross-discount)-net; total_line:=gross-discount;
  ELSE net:=gross-discount; tax:=round(net*rate/100,2); total_line:=net+tax; END IF;
  INSERT INTO public.invoice_lines(organisation_id,legal_entity_id,invoice_id,description,revenue_account_id,quantity,unit_price,discount_rate,tax_rate_id,line_subtotal,discount_amount,net_amount,tax_amount,line_total,position) VALUES(p_org,p_entity,result,trim(line->>'description'),revenue_id,qty,price,discount_rate,tax_id,gross,discount,net,tax,total_line,line_number);
  subtotal:=subtotal+net; discounts:=discounts+discount; taxes:=taxes+tax; grand_total:=grand_total+total_line;
 END LOOP;
 UPDATE public.invoices SET subtotal=invoice_save.subtotal,discount_total=discounts,tax_total=taxes,total=grand_total,updated_at=now() WHERE id=result;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'invoice',result,CASE WHEN p_id IS NULL THEN 'insert' ELSE 'update' END); RETURN result;
END; $function$;

CREATE OR REPLACE FUNCTION public.save_supplier_bill(p_org uuid,p_entity uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE v_id uuid:=p_id; bid uuid; v_payload jsonb; line jsonb; currency_code text; po uuid:=nullif(p_payload->>'purchaseOrderId','')::uuid; v_key uuid:=nullif(p_payload->>'idempotencyKey','')::uuid; v_status text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF v_id IS NULL AND v_key IS NOT NULL THEN
  SELECT b.id,b.status INTO v_id,v_status FROM public.supplier_bills b WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.idempotency_key=v_key;
  IF v_id IS NOT NULL AND v_status<>'draft' THEN RETURN v_id; END IF;
 END IF;
 bid:=coalesce(v_id,gen_random_uuid());
 v_payload:=public.books_purchase_payload(p_org,p_entity,p_payload);
 SELECT functional_currency INTO currency_code FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 IF v_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='draft') THEN RAISE EXCEPTION 'Only a draft bill in this entity can be edited'; END IF;
  DELETE FROM public.supplier_bill_lines WHERE bill_id=v_id AND organisation_id=p_org AND legal_entity_id=p_entity;
 ELSE
  IF po IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.purchase_orders WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=po AND status='approved' AND supplier_id=(v_payload->>'supplierId')::uuid) THEN RAISE EXCEPTION 'Select an approved order for this supplier'; END IF;
  INSERT INTO public.supplier_bills(id,organisation_id,legal_entity_id,supplier_id,purchase_order_id,bill_number,issue_date,due_date,tax_mode,currency,created_by,idempotency_key) VALUES(bid,p_org,p_entity,(v_payload->>'supplierId')::uuid,po,'BILL-'||upper(substr(replace(bid::text,'-',''),1,12)),(v_payload->>'issueDate')::date,(v_payload->>'dueDate')::date,v_payload->>'taxMode',currency_code,auth.uid(),v_key);
  IF po IS NOT NULL THEN UPDATE public.purchase_orders SET status='billed' WHERE id=po; END IF;
 END IF;
 UPDATE public.supplier_bills SET supplier_id=(v_payload->>'supplierId')::uuid,supplier_reference=left(coalesce(v_payload->>'reference',''),120),issue_date=(v_payload->>'issueDate')::date,due_date=(v_payload->>'dueDate')::date,notes=left(coalesce(v_payload->>'notes',''),2000),tax_mode=v_payload->>'taxMode',subtotal=(v_payload->>'subtotal')::numeric,tax_total=(v_payload->>'taxTotal')::numeric,total=(v_payload->>'total')::numeric,updated_at=now() WHERE id=bid;
 FOR line IN SELECT value FROM jsonb_array_elements(v_payload->'lines') LOOP
  INSERT INTO public.supplier_bill_lines(organisation_id,legal_entity_id,bill_id,account_id,description,quantity,unit_price,discount_rate,tax_rate_id,net_amount,tax_amount,line_total,position) VALUES(p_org,p_entity,bid,(line->>'accountId')::uuid,trim(line->>'description'),(line->>'quantity')::numeric,(line->>'unitPrice')::numeric,(line->>'discountRate')::numeric,nullif(line->>'taxRateId','')::uuid,(line->>'net')::numeric,(line->>'tax')::numeric,(line->>'total')::numeric,(line->>'position')::int);
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'supplier_bill',bid,'save_draft'); RETURN bid;
END $function$;

-- ===== Phase 1: reversal dated in the organisation's time zone =====
CREATE OR REPLACE FUNCTION public.reverse_invoice(p_org uuid,p_entity uuid,p_invoice uuid,p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.invoices; journal uuid:=gen_random_uuid();
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.post') THEN RAISE EXCEPTION 'You need Books posting permission'; END IF;
 IF length(trim(p_reason))<5 THEN RAISE EXCEPTION 'Give a reason for the reversal'; END IF;
 SELECT * INTO inv FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_invoice FOR UPDATE;
 IF inv.id IS NULL OR inv.status<>'issued' OR inv.amount_paid>0 THEN RAISE EXCEPTION 'Only an unpaid issued invoice can be reversed'; END IF;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||upper(substr(replace(journal::text,'-',''),1,10)),public.books_today(p_org),'Reversal of '||inv.invoice_number||': '||trim(p_reason),'invoice_reversal',inv.id,'invoice-reversal:'||inv.id::text,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,credit,description) SELECT p_org,p_entity,journal,account_id,credit,debit,'Reversal: '||description FROM public.journal_entry_lines WHERE journal_entry_id=inv.journal_entry_id;
 UPDATE public.invoices SET status='void',updated_at=now() WHERE id=inv.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'invoice',inv.id,'reverse'); RETURN journal;
END; $$;

-- ===== Add-app prompt: per-user dashboard applications =====
CREATE TABLE public.user_dashboard_apps (
 organisation_id uuid NOT NULL REFERENCES public.organisations(id),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 app_key text NOT NULL CHECK(app_key IN('crm','books','expense','projects','drive','forms','campaigns')),
 position integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organisation_id,user_id,app_key)
);
CREATE INDEX user_dashboard_apps_user_idx ON public.user_dashboard_apps(user_id,organisation_id);
GRANT SELECT ON public.user_dashboard_apps TO authenticated;
GRANT ALL ON public.user_dashboard_apps TO service_role;
ALTER TABLE public.user_dashboard_apps ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_dashboard_apps_read_own ON public.user_dashboard_apps FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
COMMENT ON TABLE public.user_dashboard_apps IS 'Applications each member has added to their own dashboard, per organisation.';

CREATE FUNCTION public.add_dashboard_app(p_org uuid,p_app text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_member(p_org) THEN RAISE EXCEPTION 'You do not have access to this organisation'; END IF;
 IF p_app IS DISTINCT FROM 'books' THEN RAISE EXCEPTION 'This application is coming soon and cannot be added yet'; END IF;
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'Ask your organisation owner for Books access before adding it'; END IF;
 INSERT INTO public.user_dashboard_apps(organisation_id,user_id,app_key,position)
 VALUES(p_org,auth.uid(),p_app,coalesce((SELECT max(position)+1 FROM public.user_dashboard_apps WHERE organisation_id=p_org AND user_id=auth.uid()),0))
 ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION public.remove_dashboard_app(p_org uuid,p_app text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 DELETE FROM public.user_dashboard_apps WHERE organisation_id=p_org AND user_id=auth.uid() AND app_key=p_app;
END $$;
REVOKE ALL ON FUNCTION public.add_dashboard_app(uuid,text),public.remove_dashboard_app(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_dashboard_app(uuid,text),public.remove_dashboard_app(uuid,text) TO authenticated,service_role;

-- Members who already use Books keep it on their dashboard.
INSERT INTO public.user_dashboard_apps(organisation_id,user_id,app_key)
SELECT DISTINCT m.organisation_id,m.user_id,'books' FROM public.organisation_memberships m
JOIN public.membership_roles r ON r.membership_id=m.id AND r.organisation_id=m.organisation_id
LEFT JOIN public.organisation_role_definitions d ON d.id=r.role_definition_id
WHERE m.status='active' AND EXISTS(SELECT 1 FROM public.books_settings s WHERE s.organisation_id=m.organisation_id) AND (r.role='owner' OR 'books.view'=ANY(d.permissions))
ON CONFLICT DO NOTHING;

-- ===== Phase 1: no anonymous execution of tenant or financial functions =====
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f' AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon',f.sig);
 END LOOP; END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
