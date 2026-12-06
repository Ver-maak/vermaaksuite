ALTER TABLE public.journal_entries DROP CONSTRAINT journal_entries_source_type_check;
ALTER TABLE public.journal_entries ADD CONSTRAINT journal_entries_source_type_check CHECK (source_type IN ('invoice','receipt','invoice_reversal','supplier_bill','supplier_payment','bank_transfer','bank_charge'));
CREATE TABLE public.purchase_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, supplier_id uuid NOT NULL,
 order_number text NOT NULL, order_date date NOT NULL, due_date date NOT NULL, reference text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','billed')), payload jsonb NOT NULL, total numeric(24,2) NOT NULL CHECK(total>0),
 approved_by uuid, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,order_number),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id), FOREIGN KEY(organisation_id,supplier_id) REFERENCES public.business_parties(organisation_id,id));
GRANT SELECT ON public.purchase_orders TO authenticated; GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY purchase_orders_read ON public.purchase_orders FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX purchase_orders_scope ON public.purchase_orders(organisation_id,legal_entity_id,created_at DESC); CREATE INDEX purchase_orders_supplier ON public.purchase_orders(organisation_id,supplier_id);
CREATE TABLE public.supplier_bills (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, supplier_id uuid NOT NULL, purchase_order_id uuid,
 bill_number text NOT NULL, supplier_reference text NOT NULL DEFAULT '', issue_date date NOT NULL, due_date date NOT NULL CHECK(due_date>=issue_date), notes text NOT NULL DEFAULT '',
 tax_mode text NOT NULL CHECK(tax_mode IN ('exclusive','inclusive')), currency text NOT NULL, exchange_rate numeric NOT NULL DEFAULT 1 CHECK(exchange_rate=1),
 subtotal numeric(24,2) NOT NULL DEFAULT 0, tax_total numeric(24,2) NOT NULL DEFAULT 0, total numeric(24,2) NOT NULL DEFAULT 0, amount_paid numeric(24,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted')), journal_entry_id uuid, created_by uuid NOT NULL, posted_by uuid, posted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,bill_number), UNIQUE(purchase_order_id),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id), FOREIGN KEY(organisation_id,supplier_id) REFERENCES public.business_parties(organisation_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,purchase_order_id) REFERENCES public.purchase_orders(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,journal_entry_id) REFERENCES public.journal_entries(organisation_id,legal_entity_id,id));
GRANT SELECT ON public.supplier_bills TO authenticated; GRANT ALL ON public.supplier_bills TO service_role;
ALTER TABLE public.supplier_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplier_bills_read ON public.supplier_bills FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX supplier_bills_scope ON public.supplier_bills(organisation_id,legal_entity_id,created_at DESC); CREATE INDEX supplier_bills_supplier ON public.supplier_bills(organisation_id,supplier_id); CREATE INDEX supplier_bills_journal ON public.supplier_bills(journal_entry_id);
CREATE TABLE public.supplier_bill_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, bill_id uuid NOT NULL, account_id uuid NOT NULL,
 description text NOT NULL, quantity numeric(20,6) NOT NULL CHECK(quantity>0), unit_price numeric(24,6) NOT NULL CHECK(unit_price>=0), discount_rate numeric(9,6) NOT NULL DEFAULT 0 CHECK(discount_rate BETWEEN 0 AND 100),
 tax_rate_id uuid, net_amount numeric(24,2) NOT NULL, tax_amount numeric(24,2) NOT NULL, line_total numeric(24,2) NOT NULL, position integer NOT NULL,
 FOREIGN KEY(organisation_id,legal_entity_id,bill_id) REFERENCES public.supplier_bills(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,tax_rate_id) REFERENCES public.books_tax_rates(organisation_id,legal_entity_id,id));
GRANT SELECT ON public.supplier_bill_lines TO authenticated; GRANT ALL ON public.supplier_bill_lines TO service_role;
ALTER TABLE public.supplier_bill_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplier_bill_lines_read ON public.supplier_bill_lines FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX supplier_bill_lines_scope ON public.supplier_bill_lines(organisation_id,legal_entity_id,bill_id); CREATE INDEX supplier_bill_lines_account ON public.supplier_bill_lines(account_id); CREATE INDEX supplier_bill_lines_tax ON public.supplier_bill_lines(tax_rate_id);
CREATE TABLE public.supplier_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, supplier_id uuid NOT NULL, bill_id uuid NOT NULL,
 voucher_number text NOT NULL, payment_date date NOT NULL, amount numeric(24,2) NOT NULL CHECK(amount>0), account_id uuid NOT NULL, reference text NOT NULL DEFAULT '', idempotency_key uuid NOT NULL, journal_entry_id uuid NOT NULL,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organisation_id,legal_entity_id,idempotency_key),
 FOREIGN KEY(organisation_id,legal_entity_id,bill_id) REFERENCES public.supplier_bills(organisation_id,legal_entity_id,id), FOREIGN KEY(organisation_id,supplier_id) REFERENCES public.business_parties(organisation_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id), FOREIGN KEY(organisation_id,legal_entity_id,journal_entry_id) REFERENCES public.journal_entries(organisation_id,legal_entity_id,id));
GRANT SELECT ON public.supplier_payments TO authenticated; GRANT ALL ON public.supplier_payments TO service_role;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplier_payments_read ON public.supplier_payments FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX supplier_payments_scope ON public.supplier_payments(organisation_id,legal_entity_id,created_at DESC); CREATE INDEX supplier_payments_bill ON public.supplier_payments(bill_id); CREATE INDEX supplier_payments_supplier ON public.supplier_payments(organisation_id,supplier_id); CREATE INDEX supplier_payments_account ON public.supplier_payments(account_id); CREATE INDEX supplier_payments_journal ON public.supplier_payments(journal_entry_id);
CREATE FUNCTION public.books_assert_scope(p_org uuid,p_entity uuid,p_permission text,p_date date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF auth.uid() IS NULL OR NOT public.has_organisation_permission(p_org,p_permission) THEN RAISE EXCEPTION 'You do not have the required Books permission'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity) THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 IF p_date IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounting_periods WHERE organisation_id=p_org AND legal_entity_id=p_entity AND p_date BETWEEN starts_on AND ends_on AND status='open') THEN RAISE EXCEPTION 'The date is outside an open accounting period'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.books_assert_scope(uuid,uuid,text,date) FROM public,anon,authenticated; GRANT EXECUTE ON FUNCTION public.books_assert_scope(uuid,uuid,text,date) TO service_role;
CREATE FUNCTION public.books_purchase_payload(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb; lines jsonb:='[]'; a uuid; tax uuid; rate numeric; gross numeric; net numeric; vat numeric; discount numeric; subtotal numeric:=0; tax_total numeric:=0; mode text:=p_payload->>'taxMode'; d date:=(p_payload->>'issueDate')::date; due date:=(p_payload->>'dueDate')::date; q numeric; price numeric; dr numeric; position integer:=0;
BEGIN
 IF d IS NULL OR due IS NULL OR due<d OR mode NOT IN('exclusive','inclusive') OR mode IS NULL THEN RAISE EXCEPTION 'Invalid purchase dates or tax mode'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.business_parties WHERE organisation_id=p_org AND id=(p_payload->>'supplierId')::uuid AND kind IN('supplier','both')) THEN RAISE EXCEPTION 'Select a supplier in this organisation'; END IF;
 IF jsonb_typeof(p_payload->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Add between 1 and 100 purchase lines'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'lines') LOOP
  a:=(item->>'accountId')::uuid; tax:=nullif(item->>'taxRateId','')::uuid; q:=(item->>'quantity')::numeric; price:=(item->>'unitPrice')::numeric; dr:=coalesce((item->>'discountRate')::numeric,0);
  IF q IS NULL OR q<=0 OR q>1000000000 OR price IS NULL OR price<0 OR price>1000000000000 OR dr NOT BETWEEN 0 AND 100 OR length(trim(coalesce(item->>'description',''))) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Invalid purchase line'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=a AND active AND account_type IN('asset','cost_of_sales','operating_expense','other_expense') AND system_key IS NULL) THEN RAISE EXCEPTION 'Select an active expense or non-control asset account'; END IF;
  rate:=0;
  IF tax IS NOT NULL THEN
   SELECT t.rate INTO rate FROM public.books_tax_rates t WHERE t.organisation_id=p_org AND t.legal_entity_id=p_entity AND t.id=tax AND t.active AND d>=t.effective_from AND (t.effective_to IS NULL OR d<=t.effective_to);
   IF rate IS NULL THEN RAISE EXCEPTION 'The tax rate is not effective on this date'; END IF;
   IF rate>0 AND NOT EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity AND tax_registered) THEN RAISE EXCEPTION 'VAT is off for this legal entity'; END IF;
  END IF;
  gross:=round(q*price,2); discount:=round(gross*dr/100,2); gross:=gross-discount;
  IF mode='inclusive' THEN net:=round(gross/(1+rate/100),2); vat:=gross-net; ELSE net:=gross; vat:=round(net*rate/100,2); END IF;
  subtotal:=subtotal+net; tax_total:=tax_total+vat;
  lines:=lines||jsonb_build_array(item||jsonb_build_object('net',net,'tax',vat,'total',net+vat,'position',position)); position:=position+1;
 END LOOP;
 IF subtotal+tax_total<=0 THEN RAISE EXCEPTION 'The purchase total must be positive'; END IF;
 RETURN p_payload||jsonb_build_object('lines',lines,'subtotal',subtotal,'taxTotal',tax_total,'total',subtotal+tax_total);
END $$;
REVOKE ALL ON FUNCTION public.books_purchase_payload(uuid,uuid,jsonb) FROM public,anon,authenticated; GRANT EXECUTE ON FUNCTION public.books_purchase_payload(uuid,uuid,jsonb) TO service_role;
CREATE FUNCTION public.save_supplier_bill(p_org uuid,p_entity uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE bid uuid:=coalesce(p_id,gen_random_uuid()); payload jsonb; line jsonb; currency_code text; po uuid:=nullif(p_payload->>'purchaseOrderId','')::uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage'); payload:=public.books_purchase_payload(p_org,p_entity,p_payload);
 SELECT functional_currency INTO currency_code FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 IF p_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_id AND status='draft') THEN RAISE EXCEPTION 'Only a draft bill in this entity can be edited'; END IF;
  DELETE FROM public.supplier_bill_lines WHERE bill_id=p_id AND organisation_id=p_org AND legal_entity_id=p_entity;
 ELSE
  IF po IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.purchase_orders WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=po AND status='approved' AND supplier_id=(payload->>'supplierId')::uuid) THEN RAISE EXCEPTION 'Select an approved order for this supplier'; END IF;
  INSERT INTO public.supplier_bills(id,organisation_id,legal_entity_id,supplier_id,purchase_order_id,bill_number,issue_date,due_date,tax_mode,currency,created_by) VALUES(bid,p_org,p_entity,(payload->>'supplierId')::uuid,po,'BILL-'||upper(substr(replace(bid::text,'-',''),1,12)),(payload->>'issueDate')::date,(payload->>'dueDate')::date,payload->>'taxMode',currency_code,auth.uid());
  IF po IS NOT NULL THEN UPDATE public.purchase_orders SET status='billed' WHERE id=po; END IF;
 END IF;
 UPDATE public.supplier_bills SET supplier_id=(payload->>'supplierId')::uuid,supplier_reference=left(coalesce(payload->>'reference',''),120),issue_date=(payload->>'issueDate')::date,due_date=(payload->>'dueDate')::date,notes=left(coalesce(payload->>'notes',''),2000),tax_mode=payload->>'taxMode',subtotal=(payload->>'subtotal')::numeric,tax_total=(payload->>'taxTotal')::numeric,total=(payload->>'total')::numeric,updated_at=now() WHERE id=bid;
 FOR line IN SELECT value FROM jsonb_array_elements(payload->'lines') LOOP
  INSERT INTO public.supplier_bill_lines(organisation_id,legal_entity_id,bill_id,account_id,description,quantity,unit_price,discount_rate,tax_rate_id,net_amount,tax_amount,line_total,position) VALUES(p_org,p_entity,bid,(line->>'accountId')::uuid,trim(line->>'description'),(line->>'quantity')::numeric,(line->>'unitPrice')::numeric,(line->>'discountRate')::numeric,nullif(line->>'taxRateId','')::uuid,(line->>'net')::numeric,(line->>'tax')::numeric,(line->>'total')::numeric,(line->>'position')::int);
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'supplier_bill',bid,'save_draft'); RETURN bid;
END $$;
CREATE FUNCTION public.post_supplier_bill(p_org uuid,p_entity uuid,p_bill uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.supplier_bills; journal uuid:=gen_random_uuid(); ap uuid; vat uuid; line record;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post'); SELECT * INTO b FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_bill FOR UPDATE;
 IF b.id IS NULL THEN RAISE EXCEPTION 'Bill not found'; END IF; IF b.status='posted' THEN RETURN b.id; END IF;
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',b.issue_date);
 IF b.total<=0 OR NOT EXISTS(SELECT 1 FROM public.supplier_bill_lines WHERE bill_id=b.id) THEN RAISE EXCEPTION 'Add positive bill lines'; END IF;
 IF EXISTS(SELECT 1 FROM public.supplier_bill_lines l JOIN public.chart_of_accounts a ON a.id=l.account_id LEFT JOIN public.books_tax_rates t ON t.id=l.tax_rate_id WHERE l.bill_id=b.id AND (NOT a.active OR (l.tax_rate_id IS NOT NULL AND (NOT t.active OR b.issue_date<t.effective_from OR b.issue_date>t.effective_to)))) THEN RAISE EXCEPTION 'An account or tax rate is no longer active'; END IF;
 IF b.tax_total>0 AND NOT EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity AND tax_registered) THEN RAISE EXCEPTION 'VAT is off for this legal entity'; END IF;
 SELECT id INTO ap FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_payable' AND active;
 SELECT id INTO vat FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='input_vat' AND active;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||journal::text,b.issue_date,'Supplier bill '||b.bill_number,'supplier_bill',b.id,'supplier_bill:'||b.id,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) VALUES(p_org,p_entity,journal,ap,b.total,'Accounts payable');
 FOR line IN SELECT account_id,sum(net_amount) amount FROM public.supplier_bill_lines WHERE bill_id=b.id GROUP BY account_id LOOP
  IF line.amount>0 THEN INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,line.account_id,line.amount,'Supplier bill'); END IF;
 END LOOP;
 IF b.tax_total>0 THEN INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,vat,b.tax_total,'Recoverable input VAT'); END IF;
 UPDATE public.supplier_bills SET status='posted',journal_entry_id=journal,posted_by=auth.uid(),posted_at=now(),updated_at=now() WHERE id=b.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'supplier_bill',b.id,'post'); RETURN b.id;
END $$;
CREATE FUNCTION public.record_supplier_payment(p_org uuid,p_entity uuid,p_bill uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.supplier_bills; pid uuid:=gen_random_uuid(); journal uuid:=gen_random_uuid(); existing public.supplier_payments; amt numeric:=round((p_payload->>'amount')::numeric,2); d date:=(p_payload->>'paymentDate')::date; a uuid:=(p_payload->>'accountId')::uuid; key uuid:=(p_payload->>'idempotencyKey')::uuid; ap uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',d);
 IF d IS NULL OR key IS NULL OR amt IS NULL OR amt<=0 THEN RAISE EXCEPTION 'Enter a positive payment, date and unique key'; END IF;
 SELECT * INTO existing FROM public.supplier_payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=key;
 IF existing.id IS NOT NULL THEN
  IF existing.bill_id<>p_bill OR existing.amount<>amt OR existing.payment_date<>d OR existing.account_id<>a OR existing.reference<>coalesce(p_payload->>'reference','') THEN RAISE EXCEPTION 'This payment key was already used for different details'; END IF; RETURN existing.id;
 END IF;
 SELECT * INTO b FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_bill FOR UPDATE;
 IF b.id IS NULL OR b.status<>'posted' THEN RAISE EXCEPTION 'Only posted bills can be paid'; END IF;
 IF d<b.issue_date THEN RAISE EXCEPTION 'Payment cannot precede the bill date'; END IF;
 IF amt>b.total-b.amount_paid THEN RAISE EXCEPTION 'Payment exceeds the outstanding bill balance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=a AND active AND system_key IN('bank','cash','mobile_money')) THEN RAISE EXCEPTION 'Select an active bank, cash or mobile-money account'; END IF;
 SELECT id INTO ap FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_payable' AND active;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||journal::text,d,'Supplier payment '||b.bill_number,'supplier_payment',pid,'supplier_payment:'||key,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,ap,amt,'Accounts payable settlement');
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) VALUES(p_org,p_entity,journal,a,amt,'Supplier payment');
 INSERT INTO public.supplier_payments(id,organisation_id,legal_entity_id,supplier_id,bill_id,voucher_number,payment_date,amount,account_id,reference,idempotency_key,journal_entry_id,created_by) VALUES(pid,p_org,p_entity,b.supplier_id,b.id,'PV-'||upper(substr(replace(pid::text,'-',''),1,12)),d,amt,a,left(coalesce(p_payload->>'reference',''),120),key,journal,auth.uid());
 UPDATE public.supplier_bills SET amount_paid=amount_paid+amt,updated_at=now() WHERE id=b.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'supplier_payment',pid,'post'); RETURN pid;
END $$;
CREATE FUNCTION public.save_purchase_order(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid uuid:=gen_random_uuid(); payload jsonb;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage'); payload:=public.books_purchase_payload(p_org,p_entity,p_payload);
 INSERT INTO public.purchase_orders(id,organisation_id,legal_entity_id,supplier_id,order_number,order_date,due_date,reference,notes,payload,total,created_by) VALUES(pid,p_org,p_entity,(payload->>'supplierId')::uuid,'PO-'||upper(substr(replace(pid::text,'-',''),1,12)),(payload->>'issueDate')::date,(payload->>'dueDate')::date,left(coalesce(payload->>'reference',''),120),left(coalesce(payload->>'notes',''),2000),payload,(payload->>'total')::numeric,auth.uid());
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'purchase_order',pid,'create'); RETURN pid;
END $$;
CREATE FUNCTION public.approve_purchase_order(p_org uuid,p_entity uuid,p_order uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post');
 UPDATE public.purchase_orders SET status='approved',approved_by=auth.uid() WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_order AND status='draft';
 IF NOT FOUND THEN RAISE EXCEPTION 'Only a draft order can be approved'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'purchase_order',p_order,'approve');
END $$;
REVOKE ALL ON FUNCTION public.save_supplier_bill(uuid,uuid,uuid,jsonb),public.post_supplier_bill(uuid,uuid,uuid),public.record_supplier_payment(uuid,uuid,uuid,jsonb),public.save_purchase_order(uuid,uuid,jsonb),public.approve_purchase_order(uuid,uuid,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_supplier_bill(uuid,uuid,uuid,jsonb),public.post_supplier_bill(uuid,uuid,uuid),public.record_supplier_payment(uuid,uuid,uuid,jsonb),public.save_purchase_order(uuid,uuid,jsonb),public.approve_purchase_order(uuid,uuid,uuid) TO authenticated,service_role;