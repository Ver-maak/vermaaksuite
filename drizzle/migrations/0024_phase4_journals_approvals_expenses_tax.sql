-- Phase 4 (part 2): reversals, manual journals, approvals, quotations, recurring documents, expenses,
-- attachments, period closing, bank suggestions, withholding tax, budgets, tags and report readers.
CREATE TABLE public.manual_journals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 journal_number text NOT NULL, entry_date date NOT NULL, memo text NOT NULL CHECK (length(trim(memo)) BETWEEN 3 AND 200),
 lines jsonb NOT NULL, total numeric(24,2) NOT NULL CHECK (total>0),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','reversed')),
 journal_entry_id uuid REFERENCES public.journal_entries(id), created_by uuid NOT NULL, posted_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,legal_entity_id,journal_number));
CREATE TABLE public.books_approval_rules (
 legal_entity_id uuid PRIMARY KEY, organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 bill_limit numeric(24,2) CHECK (bill_limit>=0), payment_limit numeric(24,2) CHECK (payment_limit>=0), journal_limit numeric(24,2) CHECK (journal_limit>=0),
 prevent_self_approval boolean NOT NULL DEFAULT true, updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.books_approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 record_type text NOT NULL CHECK (record_type IN ('supplier_bill','supplier_payment','manual_journal')), record_id uuid NOT NULL,
 label text NOT NULL, amount numeric(24,2) NOT NULL CHECK (amount>0),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','used')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX books_approvals_one_pending ON public.books_approvals(record_type,record_id) WHERE status='pending';
CREATE INDEX books_approvals_scope_idx ON public.books_approvals(organisation_id,legal_entity_id,created_at DESC);
CREATE TABLE public.quotations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 customer_id uuid NOT NULL REFERENCES public.business_parties(id), quote_number text NOT NULL, quote_date date NOT NULL, valid_until date NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','declined','converted')),
 payload jsonb NOT NULL, total numeric(24,2) NOT NULL, invoice_id uuid REFERENCES public.invoices(id),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,legal_entity_id,quote_number));
CREATE INDEX quotations_customer_idx ON public.quotations(customer_id);
CREATE TABLE public.recurring_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('invoice','bill')), name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
 frequency text NOT NULL CHECK (frequency IN ('weekly','monthly','quarterly','yearly')),
 next_date date NOT NULL, end_date date, payload jsonb NOT NULL, active boolean NOT NULL DEFAULT true,
 last_run_date date, last_error text NOT NULL DEFAULT '', created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX recurring_documents_scope_idx ON public.recurring_documents(organisation_id,legal_entity_id);
CREATE TABLE public.books_expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 expense_number text NOT NULL, expense_date date NOT NULL, account_id uuid NOT NULL REFERENCES public.chart_of_accounts(id), money_account_id uuid NOT NULL REFERENCES public.chart_of_accounts(id),
 supplier_id uuid REFERENCES public.business_parties(id), amount numeric(24,2) NOT NULL CHECK (amount>0), description text NOT NULL CHECK (length(trim(description)) BETWEEN 2 AND 300),
 status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','reversed')), journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id),
 idempotency_key uuid NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,legal_entity_id,idempotency_key));
CREATE INDEX books_expenses_scope_idx ON public.books_expenses(organisation_id,legal_entity_id,expense_date DESC);
CREATE TABLE public.books_attachments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 record_type text NOT NULL CHECK (record_type IN ('invoice','bill','expense','manual_journal','credit','quotation','payment','supplier_payment')), record_id uuid NOT NULL,
 path text NOT NULL UNIQUE, file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200), size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760), mime_type text NOT NULL,
 uploaded_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX books_attachments_record_idx ON public.books_attachments(record_type,record_id);
CREATE INDEX books_attachments_scope_idx ON public.books_attachments(organisation_id,legal_entity_id);
CREATE TABLE public.period_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 period_id uuid NOT NULL REFERENCES public.accounting_periods(id) ON DELETE CASCADE, action text NOT NULL CHECK (action IN ('closed','reopened')),
 reason text NOT NULL, actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX period_events_period_idx ON public.period_events(period_id,created_at DESC);
CREATE INDEX period_events_scope_idx ON public.period_events(organisation_id,legal_entity_id);
CREATE TABLE public.withholding_tax_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 direction text NOT NULL CHECK (direction IN ('customer','supplier')), party_id uuid NOT NULL REFERENCES public.business_parties(id), doc_id uuid NOT NULL,
 record_date date NOT NULL, rate numeric(7,4) NOT NULL CHECK (rate>0 AND rate<=100), amount numeric(24,2) NOT NULL CHECK (amount>0), certificate_number text NOT NULL DEFAULT '',
 journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id), idempotency_key uuid NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organisation_id,legal_entity_id,idempotency_key));
CREATE INDEX withholding_scope_idx ON public.withholding_tax_records(organisation_id,legal_entity_id,record_date DESC);
CREATE INDEX withholding_party_idx ON public.withholding_tax_records(party_id);
CREATE TABLE public.books_budgets (
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE, legal_entity_id uuid NOT NULL,
 financial_year_id uuid NOT NULL REFERENCES public.financial_years(id) ON DELETE CASCADE, account_id uuid NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE CASCADE,
 amount numeric(24,2) NOT NULL CHECK (amount>0), updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (legal_entity_id,financial_year_id,account_id));
CREATE INDEX books_budgets_org_idx ON public.books_budgets(organisation_id);
CREATE INDEX books_budgets_year_idx ON public.books_budgets(financial_year_id);
CREATE INDEX books_budgets_account_idx ON public.books_budgets(account_id);

DO $do$ DECLARE v_t text; BEGIN
 FOREACH v_t IN ARRAY ARRAY['manual_journals','books_approval_rules','books_approvals','quotations','recurring_documents','books_expenses','books_attachments','period_events','withholding_tax_records','books_budgets'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',v_t);
  EXECUTE format('GRANT ALL ON public.%I TO service_role',v_t);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,''books.view''))',v_t||'_read',v_t);
 END LOOP;
END $do$;
CREATE TRIGGER period_events_immutable BEFORE UPDATE OR DELETE ON public.period_events FOR EACH ROW EXECUTE FUNCTION public.protect_posted_accounting();

-- Approval rules by amount.
CREATE FUNCTION public.books_check_approval(p_org uuid,p_entity uuid,p_type text,p_record uuid,p_amount numeric) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_limit numeric; v_id uuid;
BEGIN
 SELECT CASE p_type WHEN 'supplier_bill' THEN bill_limit WHEN 'supplier_payment' THEN payment_limit ELSE journal_limit END INTO v_limit FROM public.books_approval_rules WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF v_limit IS NULL OR p_amount<v_limit THEN RETURN; END IF;
 SELECT id INTO v_id FROM public.books_approvals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND record_type=p_type AND record_id=p_record AND status='approved' AND amount>=p_amount ORDER BY decided_at LIMIT 1 FOR UPDATE;
 IF v_id IS NULL THEN RAISE EXCEPTION 'This is above the approval limit. Ask for approval on the Approvals page first.'; END IF;
 UPDATE public.books_approvals SET status='used' WHERE id=v_id;
END $$;
CREATE FUNCTION public.books_save_approval_rules(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.approve');
 INSERT INTO public.books_approval_rules(legal_entity_id,organisation_id,bill_limit,payment_limit,journal_limit,prevent_self_approval,updated_by)
  VALUES(p_entity,p_org,nullif(p_payload->>'billLimit','')::numeric,nullif(p_payload->>'paymentLimit','')::numeric,nullif(p_payload->>'journalLimit','')::numeric,coalesce((p_payload->>'preventSelfApproval')::boolean,true),auth.uid())
  ON CONFLICT (legal_entity_id) DO UPDATE SET bill_limit=EXCLUDED.bill_limit,payment_limit=EXCLUDED.payment_limit,journal_limit=EXCLUDED.journal_limit,prevent_self_approval=EXCLUDED.prevent_self_approval,updated_by=auth.uid(),updated_at=now();
 PERFORM public.books_audit(p_org,'approval_rules',p_entity,'update',p_payload);
 RETURN '{}'::jsonb;
END $$;
CREATE FUNCTION public.books_request_approval(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_type text:=p_payload->>'type'; v_record uuid:=(p_payload->>'recordId')::uuid; v_amount numeric; v_label text; v_id uuid; v_owner uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF v_type='supplier_bill' THEN SELECT total,'Bill '||bill_number INTO v_amount,v_label FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_record AND status='draft';
 ELSIF v_type='supplier_payment' THEN SELECT least(total-amount_paid,coalesce(nullif(p_payload->>'amount','')::numeric,total-amount_paid)),'Payment for bill '||bill_number INTO v_amount,v_label FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_record AND status='posted';
 ELSIF v_type='manual_journal' THEN SELECT total,'Journal '||journal_number INTO v_amount,v_label FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_record AND status='draft';
 END IF;
 IF v_amount IS NULL OR v_amount<=0 THEN RAISE EXCEPTION 'Choose a document that is waiting to be finalised or paid'; END IF;
 IF EXISTS(SELECT 1 FROM public.books_approvals WHERE record_type=v_type AND record_id=v_record AND status='pending') THEN RAISE EXCEPTION 'Approval has already been requested for this'; END IF;
 INSERT INTO public.books_approvals(organisation_id,legal_entity_id,record_type,record_id,label,amount,requested_by) VALUES(p_org,p_entity,v_type,v_record,v_label,round(v_amount,2),auth.uid()) RETURNING id INTO v_id;
 FOR v_owner IN SELECT m.user_id FROM public.organisation_memberships m JOIN public.membership_roles r ON r.membership_id=m.id WHERE m.organisation_id=p_org AND m.status='active' AND r.role='owner' AND m.user_id<>auth.uid() LOOP
  PERFORM public.notify_user(v_owner,p_org,'books','Approval requested',v_label||' is waiting for approval.','/books?section=accounting&tab=approvals');
 END LOOP;
 PERFORM public.books_audit(p_org,'approval',v_id,'request',jsonb_build_object('label',v_label,'amount',v_amount));
 RETURN jsonb_build_object('id',v_id);
END $$;
CREATE FUNCTION public.books_decide_approval(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_a public.books_approvals; v_ok boolean:=coalesce((p_payload->>'approve')::boolean,false);
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.approve');
 SELECT * INTO v_a FROM public.books_approvals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'id')::uuid FOR UPDATE;
 IF v_a.id IS NULL OR v_a.status<>'pending' THEN RAISE EXCEPTION 'This request is no longer waiting'; END IF;
 IF v_a.requested_by=auth.uid() AND coalesce((SELECT prevent_self_approval FROM public.books_approval_rules WHERE legal_entity_id=p_entity),true) THEN RAISE EXCEPTION 'You cannot approve your own request'; END IF;
 UPDATE public.books_approvals SET status=CASE WHEN v_ok THEN 'approved' ELSE 'rejected' END,decided_by=auth.uid(),decided_at=now(),note=left(trim(coalesce(p_payload->>'note','')),300) WHERE id=v_a.id;
 PERFORM public.notify_user(v_a.requested_by,p_org,'books',CASE WHEN v_ok THEN 'Approved' ELSE 'Not approved' END,v_a.label||CASE WHEN v_ok THEN ' was approved. You can now finalise it.' ELSE ' was not approved.' END,'/books?section=accounting&tab=approvals');
 PERFORM public.books_audit(p_org,'approval',v_a.id,CASE WHEN v_ok THEN 'approve' ELSE 'reject' END,jsonb_build_object('label',v_a.label,'amount',v_a.amount));
 RETURN '{}'::jsonb;
END $$;
DO $do$ DECLARE v_def text; v_new text; BEGIN
 v_def:=pg_get_functiondef('public.post_supplier_bill(uuid,uuid,uuid)'::regprocedure);
 v_new:=replace(v_def,$a$RAISE EXCEPTION 'Add positive bill lines'; END IF;$a$,$a$RAISE EXCEPTION 'Add positive bill lines'; END IF; PERFORM public.books_check_approval(p_org,p_entity,'supplier_bill',b.id,b.total);$a$);
 IF v_new=v_def THEN RAISE EXCEPTION 'post_supplier_bill patch failed'; END IF; EXECUTE v_new;
 v_def:=pg_get_functiondef('public.record_supplier_payment(uuid,uuid,uuid,jsonb)'::regprocedure);
 v_new:=replace(v_def,$a$RAISE EXCEPTION 'Payment exceeds the outstanding bill balance'; END IF;$a$,$a$RAISE EXCEPTION 'Payment exceeds the outstanding bill balance'; END IF; PERFORM public.books_check_approval(p_org,p_entity,'supplier_payment',b.id,amt);$a$);
 IF v_new=v_def THEN RAISE EXCEPTION 'record_supplier_payment patch failed'; END IF; EXECUTE v_new;
 v_def:=pg_get_functiondef('public.get_books_party_statement(uuid,uuid,uuid,text,date,date)'::regprocedure);
 v_new:=replace(v_def,$a$AND ((j.source_type IN('invoice','invoice_reversal')$a$,$a$AND (EXISTS(SELECT 1 FROM public.journal_tags t WHERE t.journal_entry_id=j.id AND t.party_id=p_party) OR (j.source_type IN('invoice','invoice_reversal')$a$);
 v_new:=replace(v_new,$a$AND ((j.source_type='supplier_bill'$a$,$a$AND (EXISTS(SELECT 1 FROM public.journal_tags t WHERE t.journal_entry_id=j.id AND t.party_id=p_party) OR (j.source_type='supplier_bill'$a$);
 IF length(v_new)-length(v_def)<200 THEN RAISE EXCEPTION 'statement patch failed'; END IF; EXECUTE v_new;
 v_def:=pg_get_functiondef('public.get_books_financial_reports(uuid,uuid,date,date)'::regprocedure);
 v_new:=replace(v_def,$a$(SELECT sum(pa.amount) FROM public.payment_allocations pa JOIN public.payments p ON p.id=pa.payment_id WHERE pa.invoice_id=i.id AND p.payment_date<=p_to)$a$,$a$(SELECT sum(s.amount) FROM public.document_settlements s WHERE s.doc_type='invoice' AND s.doc_id=i.id AND s.settle_date<=p_to)$a$);
 IF v_new=v_def THEN RAISE EXCEPTION 'receivable ageing patch failed'; END IF; v_def:=v_new;
 v_new:=replace(v_def,$a$(SELECT sum(p.amount) FROM public.supplier_payments p WHERE p.bill_id=b.id AND p.payment_date<=p_to)$a$,$a$(SELECT sum(s.amount) FROM public.document_settlements s WHERE s.doc_type='bill' AND s.doc_id=b.id AND s.settle_date<=p_to)$a$);
 IF v_new=v_def THEN RAISE EXCEPTION 'payable ageing patch failed'; END IF; v_def:=v_new;
 v_new:=replace(v_def,$a$WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND j.entry_date<=p_to)$a$,$a$WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.status<>'void' AND j.entry_date<=p_to)$a$);
 IF v_new=v_def THEN RAISE EXCEPTION 'void bill patch failed'; END IF; EXECUTE v_new;
END $do$;

-- Reversals through linked reversing entries.
CREATE FUNCTION public.books_reverse(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_type text:=p_payload->>'type'; v_id uuid:=(p_payload->>'id')::uuid; v_reason text:=p_payload->>'reason'; v_today date:=public.books_today(p_org); v_j uuid; v_row record; v_journal uuid; v_party uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_today);
 IF v_type='supplier_bill' THEN
  SELECT journal_entry_id,supplier_id INTO v_journal,v_party FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='posted' AND amount_paid=0 FOR UPDATE;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'Only a finalised bill with nothing paid or credited can be cancelled'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason,v_party);
  UPDATE public.supplier_bills SET status='void',updated_at=now() WHERE id=v_id;
 ELSIF v_type='receipt' THEN
  SELECT journal_entry_id,customer_id INTO v_journal,v_party FROM public.payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND reversed_at IS NULL FOR UPDATE;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'This receipt was not found or is already reversed'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason,v_party);
  FOR v_row IN SELECT invoice_id,amount FROM public.payment_allocations WHERE payment_id=v_id LOOP
   PERFORM public.books_settle(p_org,p_entity,'invoice',v_row.invoice_id,-v_row.amount,v_today,'reversal',v_id,v_j);
  END LOOP;
  UPDATE public.payments SET reversed_at=now(),reversal_journal_id=v_j WHERE id=v_id;
 ELSIF v_type='supplier_payment' THEN
  SELECT journal_entry_id,supplier_id INTO v_journal,v_party FROM public.supplier_payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND reversed_at IS NULL;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'This payment was not found or is already reversed'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason,v_party);
  FOR v_row IN SELECT id,bill_id,amount FROM public.supplier_payments WHERE journal_entry_id=v_journal FOR UPDATE LOOP
   PERFORM public.books_settle(p_org,p_entity,'bill',v_row.bill_id,-v_row.amount,v_today,'reversal',v_row.id,v_j);
   UPDATE public.supplier_payments SET reversed_at=now(),reversal_journal_id=v_j WHERE id=v_row.id;
  END LOOP;
 ELSIF v_type='expense' THEN
  SELECT journal_entry_id INTO v_journal FROM public.books_expenses WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='posted' FOR UPDATE;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'This expense was not found or is already reversed'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason);
  UPDATE public.books_expenses SET status='reversed' WHERE id=v_id;
 ELSIF v_type='manual_journal' THEN
  SELECT journal_entry_id INTO v_journal FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='posted' FOR UPDATE;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'Only a finalised journal can be reversed'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason);
  UPDATE public.manual_journals SET status='reversed',updated_at=now() WHERE id=v_id;
 ELSIF v_type='credit' THEN
  SELECT journal_entry_id INTO v_journal FROM public.books_credits WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='posted' AND amount_applied=0 AND amount_refunded=0 FOR UPDATE;
  IF v_journal IS NULL THEN RAISE EXCEPTION 'Only a credit or advance that has not been used or refunded can be cancelled'; END IF;
  v_j:=public.books_reverse_journal(p_org,p_entity,v_journal,v_reason);
  UPDATE public.books_credits SET status='void' WHERE id=v_id;
 ELSE RAISE EXCEPTION 'This cannot be reversed here'; END IF;
 PERFORM public.books_audit(p_org,v_type,v_id,'reverse',jsonb_build_object('reason',trim(v_reason),'journal',v_j));
 RETURN jsonb_build_object('journal',v_j);
END $$;

-- Manual journals.
CREATE FUNCTION public.books_save_manual_journal(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid:=nullif(p_payload->>'id','')::uuid; v_date date:=(p_payload->>'date')::date; v_lines jsonb:=p_payload->'lines'; v_debit numeric; v_credit numeric; v_number text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF v_id IS NOT NULL AND coalesce((p_payload->>'discard')::boolean,false) THEN
  DELETE FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a draft journal can be discarded'; END IF; RETURN '{}'::jsonb;
 END IF;
 IF v_date IS NULL OR jsonb_typeof(v_lines)<>'array' OR jsonb_array_length(v_lines) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Enter a date and at least two lines'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_lines) x WHERE NOT ((coalesce((x->>'debit')::numeric,0)>0 AND coalesce((x->>'credit')::numeric,0)=0) OR (coalesce((x->>'credit')::numeric,0)>0 AND coalesce((x->>'debit')::numeric,0)=0))) THEN RAISE EXCEPTION 'Each line needs either a debit or a credit'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_lines) x LEFT JOIN public.chart_of_accounts a ON a.id=(x->>'accountId')::uuid AND a.organisation_id=p_org AND a.legal_entity_id=p_entity AND a.active WHERE a.id IS NULL OR a.system_key IN('accounts_receivable','accounts_payable')) THEN RAISE EXCEPTION 'Choose active accounts. Customer and supplier balances change only through invoices, bills and payments.'; END IF;
 SELECT sum(round(coalesce((x->>'debit')::numeric,0),2)),sum(round(coalesce((x->>'credit')::numeric,0),2)) INTO v_debit,v_credit FROM jsonb_array_elements(v_lines) x;
 IF v_debit<>v_credit THEN RAISE EXCEPTION 'Debits and credits must be equal'; END IF;
 IF v_id IS NULL THEN
  v_number:='MJ-'||lpad(((SELECT count(*) FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity)+1)::text,5,'0');
  WHILE EXISTS(SELECT 1 FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND journal_number=v_number) LOOP v_number:=v_number||'A'; END LOOP;
  INSERT INTO public.manual_journals(organisation_id,legal_entity_id,journal_number,entry_date,memo,lines,total,created_by) VALUES(p_org,p_entity,v_number,v_date,trim(p_payload->>'memo'),v_lines,v_debit,auth.uid()) RETURNING id INTO v_id;
 ELSE
  UPDATE public.manual_journals SET entry_date=v_date,memo=trim(p_payload->>'memo'),lines=v_lines,total=v_debit,updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status='draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a draft journal can be changed'; END IF;
  UPDATE public.books_approvals SET status='rejected',note='The journal was changed after the request' WHERE record_type='manual_journal' AND record_id=v_id AND status IN('pending','approved');
 END IF;
 RETURN jsonb_build_object('id',v_id);
END $$;
CREATE FUNCTION public.books_post_manual_journal(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_m public.manual_journals; v_j uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post');
 SELECT * INTO v_m FROM public.manual_journals WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'id')::uuid FOR UPDATE;
 IF v_m.id IS NULL THEN RAISE EXCEPTION 'The journal was not found'; END IF;
 IF v_m.status='posted' THEN RETURN jsonb_build_object('id',v_m.id); END IF;
 IF v_m.status<>'draft' THEN RAISE EXCEPTION 'Only a draft journal can be finalised'; END IF;
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_m.entry_date);
 PERFORM public.books_check_approval(p_org,p_entity,'manual_journal',v_m.id,v_m.total);
 v_j:=public.books_post_journal(p_org,p_entity,v_m.entry_date,v_m.journal_number||': '||v_m.memo,'manual_journal',v_m.id,'manual:'||v_m.id::text,(SELECT jsonb_agg(jsonb_build_object('account',x->>'accountId','debit',x->>'debit','credit',x->>'credit','description',x->>'description')) FROM jsonb_array_elements(v_m.lines) x));
 UPDATE public.manual_journals SET status='posted',journal_entry_id=v_j,posted_by=auth.uid(),updated_at=now() WHERE id=v_m.id;
 PERFORM public.books_audit(p_org,'manual_journal',v_m.id,'post',jsonb_build_object('total',v_m.total));
 RETURN jsonb_build_object('id',v_m.id);
END $$;

-- Quotations.
CREATE FUNCTION public.books_payload_total(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(sum(CASE WHEN p_payload->>'taxMode'='inclusive' THEN g ELSE round(g*(1+coalesce(r,0)/100),2) END),0) FROM (
  SELECT round(round((x->>'quantity')::numeric*(x->>'unitPrice')::numeric,2)*(1-coalesce(nullif(x->>'discountRate','')::numeric,0)/100),2) g,(SELECT t.rate FROM public.books_tax_rates t WHERE t.organisation_id=p_org AND t.legal_entity_id=p_entity AND t.id=nullif(x->>'taxRateId','')::uuid) r
  FROM jsonb_array_elements(p_payload->'lines') x) q;
$$;
CREATE FUNCTION public.books_save_quotation(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid:=nullif(p_payload->>'id','')::uuid; v_doc jsonb:=p_payload->'document'; v_status text:=p_payload->>'status'; v_customer uuid; v_total numeric; v_number text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF v_doc IS NULL THEN
  IF v_status NOT IN('sent','accepted','declined','draft') THEN RAISE EXCEPTION 'Choose a valid status'; END IF;
  UPDATE public.quotations SET status=v_status,updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status<>'converted';
  IF NOT FOUND THEN RAISE EXCEPTION 'This quotation can no longer be changed'; END IF; RETURN jsonb_build_object('id',v_id);
 END IF;
 v_customer:=(v_doc->>'customerId')::uuid;
 IF NOT EXISTS(SELECT 1 FROM public.business_parties WHERE organisation_id=p_org AND id=v_customer AND kind IN('customer','both')) THEN RAISE EXCEPTION 'Select a customer'; END IF;
 IF jsonb_typeof(v_doc->'lines')<>'array' OR jsonb_array_length(v_doc->'lines') NOT BETWEEN 1 AND 100 OR (v_doc->>'dueDate')::date<(v_doc->>'issueDate')::date THEN RAISE EXCEPTION 'Add at least one line and a valid-until date on or after the quotation date'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v_doc->'lines') x LEFT JOIN public.chart_of_accounts a ON a.id=(x->>'revenueAccountId')::uuid AND a.organisation_id=p_org AND a.legal_entity_id=p_entity AND a.active AND a.account_type IN('revenue','other_income') WHERE a.id IS NULL OR length(trim(coalesce(x->>'description','')))=0 OR coalesce((x->>'quantity')::numeric,0)<=0 OR coalesce((x->>'unitPrice')::numeric,-1)<0) THEN RAISE EXCEPTION 'Check each line: description, quantity, price and income account'; END IF;
 v_total:=public.books_payload_total(p_org,p_entity,v_doc);
 IF v_total<=0 THEN RAISE EXCEPTION 'The quotation total must be greater than zero'; END IF;
 IF v_id IS NULL THEN
  v_number:='QT-'||lpad(((SELECT count(*) FROM public.quotations WHERE organisation_id=p_org AND legal_entity_id=p_entity)+1)::text,5,'0');
  INSERT INTO public.quotations(organisation_id,legal_entity_id,customer_id,quote_number,quote_date,valid_until,payload,total,created_by) VALUES(p_org,p_entity,v_customer,v_number,(v_doc->>'issueDate')::date,(v_doc->>'dueDate')::date,v_doc,v_total,auth.uid()) RETURNING id INTO v_id;
 ELSE
  UPDATE public.quotations SET customer_id=v_customer,quote_date=(v_doc->>'issueDate')::date,valid_until=(v_doc->>'dueDate')::date,payload=v_doc,total=v_total,updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id AND status IN('draft','sent');
  IF NOT FOUND THEN RAISE EXCEPTION 'This quotation can no longer be changed'; END IF;
 END IF;
 RETURN jsonb_build_object('id',v_id);
END $$;
CREATE FUNCTION public.books_convert_quotation(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_q public.quotations; v_inv uuid; v_today date:=public.books_today(p_org); v_terms integer;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 SELECT * INTO v_q FROM public.quotations WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'id')::uuid FOR UPDATE;
 IF v_q.id IS NULL THEN RAISE EXCEPTION 'The quotation was not found'; END IF;
 IF v_q.status='converted' THEN RETURN jsonb_build_object('invoiceId',v_q.invoice_id); END IF;
 IF v_q.status='declined' THEN RAISE EXCEPTION 'A declined quotation cannot become an invoice'; END IF;
 SELECT payment_terms_days INTO v_terms FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 v_inv:=public.save_invoice(p_org,p_entity,NULL,v_q.payload||jsonb_build_object('issueDate',v_today,'dueDate',v_today+coalesce(v_terms,0),'idempotencyKey',v_q.id,'customerReference',left(v_q.quote_number||' '||coalesce(v_q.payload->>'customerReference',''),120)));
 UPDATE public.quotations SET status='converted',invoice_id=v_inv,updated_at=now() WHERE id=v_q.id;
 PERFORM public.books_audit(p_org,'quotation',v_q.id,'convert',jsonb_build_object('invoice',v_inv));
 RETURN jsonb_build_object('invoiceId',v_inv);
END $$;

-- Recurring invoices and bills: drafts are created when someone with Books management opens Books.
CREATE FUNCTION public.books_save_recurring(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid:=nullif(p_payload->>'id','')::uuid; v_kind text:=p_payload->>'kind'; v_source uuid:=nullif(p_payload->>'sourceId','')::uuid; v_doc jsonb;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF v_id IS NOT NULL THEN
  UPDATE public.recurring_documents SET active=coalesce((p_payload->>'active')::boolean,active),next_date=coalesce(nullif(p_payload->>'nextDate','')::date,next_date),end_date=CASE WHEN p_payload ? 'endDate' THEN nullif(p_payload->>'endDate','')::date ELSE end_date END,last_error='' WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'The schedule was not found'; END IF; RETURN jsonb_build_object('id',v_id);
 END IF;
 IF v_kind='invoice' THEN
  SELECT jsonb_build_object('customerId',i.customer_id,'issueDate',i.issue_date,'dueDate',i.due_date,'customerReference',i.customer_reference,'notes',i.notes,'taxMode',i.tax_mode,'lines',(SELECT jsonb_agg(jsonb_build_object('description',l.description,'revenueAccountId',l.revenue_account_id,'quantity',l.quantity,'unitPrice',l.unit_price,'discountRate',l.discount_rate,'taxRateId',coalesce(l.tax_rate_id::text,'')) ORDER BY l.position) FROM public.invoice_lines l WHERE l.invoice_id=i.id)) INTO v_doc FROM public.invoices i WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND i.id=v_source;
 ELSIF v_kind='bill' THEN
  SELECT jsonb_build_object('supplierId',b.supplier_id,'issueDate',b.issue_date,'dueDate',b.due_date,'reference',b.supplier_reference,'notes',b.notes,'taxMode',b.tax_mode,'purchaseOrderId','','lines',(SELECT jsonb_agg(jsonb_build_object('description',l.description,'accountId',l.account_id,'quantity',l.quantity,'unitPrice',l.unit_price,'discountRate',l.discount_rate,'taxRateId',coalesce(l.tax_rate_id::text,'')) ORDER BY l.position) FROM public.supplier_bill_lines l WHERE l.bill_id=b.id)) INTO v_doc FROM public.supplier_bills b WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.id=v_source;
 END IF;
 IF v_doc IS NULL OR v_doc->'lines' IS NULL OR jsonb_typeof(v_doc->'lines')<>'array' THEN RAISE EXCEPTION 'Choose the invoice or bill to repeat'; END IF;
 IF (p_payload->>'frequency') NOT IN('weekly','monthly','quarterly','yearly') OR nullif(p_payload->>'nextDate','') IS NULL THEN RAISE EXCEPTION 'Choose how often it repeats and the next date'; END IF;
 INSERT INTO public.recurring_documents(organisation_id,legal_entity_id,kind,name,frequency,next_date,end_date,payload,created_by) VALUES(p_org,p_entity,v_kind,trim(p_payload->>'name'),p_payload->>'frequency',(p_payload->>'nextDate')::date,nullif(p_payload->>'endDate','')::date,v_doc,auth.uid()) RETURNING id INTO v_id;
 RETURN jsonb_build_object('id',v_id);
END $$;
CREATE FUNCTION public.books_run_recurring(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_r public.recurring_documents; v_today date:=public.books_today(p_org); v_made integer:=0; v_n integer; v_days integer; v_doc jsonb; v_next date;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 FOR v_r IN SELECT * FROM public.recurring_documents WHERE organisation_id=p_org AND legal_entity_id=p_entity AND active AND next_date<=v_today FOR UPDATE LOOP
  v_n:=0; v_next:=v_r.next_date; v_days:=greatest((v_r.payload->>'dueDate')::date-(v_r.payload->>'issueDate')::date,0);
  BEGIN
   WHILE v_next<=v_today AND (v_r.end_date IS NULL OR v_next<=v_r.end_date) AND v_n<12 LOOP
    v_doc:=v_r.payload||jsonb_build_object('issueDate',v_next,'dueDate',v_next+v_days,'idempotencyKey',md5(v_r.id::text||v_next::text)::uuid);
    IF v_r.kind='invoice' THEN PERFORM public.save_invoice(p_org,p_entity,NULL,v_doc); ELSE PERFORM public.save_supplier_bill(p_org,p_entity,NULL,v_doc); END IF;
    v_made:=v_made+1; v_n:=v_n+1;
    v_next:=(v_next+CASE v_r.frequency WHEN 'weekly' THEN interval '7 days' WHEN 'monthly' THEN interval '1 month' WHEN 'quarterly' THEN interval '3 months' ELSE interval '1 year' END)::date;
   END LOOP;
   UPDATE public.recurring_documents SET next_date=v_next,last_run_date=v_today,last_error='',active=active AND (end_date IS NULL OR v_next<=end_date) WHERE id=v_r.id;
  EXCEPTION WHEN OTHERS THEN
   UPDATE public.recurring_documents SET last_error=left(SQLERRM,300) WHERE id=v_r.id;
  END;
 END LOOP;
 RETURN jsonb_build_object('created',v_made);
END $$;
CREATE FUNCTION public.books_log_reminder(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF NOT EXISTS(SELECT 1 FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'invoiceId')::uuid AND status='issued' AND amount_paid<total) THEN RAISE EXCEPTION 'Only an unpaid finalised invoice can be reminded'; END IF;
 INSERT INTO public.invoice_events(organisation_id,legal_entity_id,invoice_id,kind,actor_id) VALUES(p_org,p_entity,(p_payload->>'invoiceId')::uuid,'reminder',auth.uid());
 RETURN '{}'::jsonb;
END $$;

-- Quick expenses.
CREATE FUNCTION public.books_record_expense(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_date date:=(p_payload->>'date')::date; v_account uuid:=(p_payload->>'accountId')::uuid; v_money uuid:=(p_payload->>'moneyAccountId')::uuid; v_amount numeric:=round((p_payload->>'amount')::numeric,2); v_key uuid:=(p_payload->>'idempotencyKey')::uuid; v_supplier uuid:=nullif(p_payload->>'supplierId','')::uuid; v_id uuid:=gen_random_uuid(); v_j uuid; v_number text; v_existing uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_key IS NULL OR v_amount IS NULL OR v_amount<=0 THEN RAISE EXCEPTION 'Enter an amount greater than zero'; END IF;
 SELECT id INTO v_existing FROM public.books_expenses WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=v_key;
 IF v_existing IS NOT NULL THEN RETURN jsonb_build_object('id',v_existing); END IF;
 PERFORM public.books_money_account(p_org,p_entity,v_money);
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_account AND active AND system_key IS NULL AND NOT cash_equivalent AND account_type IN('cost_of_sales','operating_expense','other_expense','asset')) THEN RAISE EXCEPTION 'Choose an expense account'; END IF;
 IF v_supplier IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.business_parties WHERE organisation_id=p_org AND id=v_supplier) THEN RAISE EXCEPTION 'The supplier was not found'; END IF;
 v_number:='EX-'||upper(substr(replace(v_id::text,'-',''),1,10));
 v_j:=public.books_post_journal(p_org,p_entity,v_date,'Expense '||v_number||': '||trim(p_payload->>'description'),'expense',v_id,'expense:'||v_key::text,jsonb_build_array(jsonb_build_object('account',v_account,'debit',v_amount,'description',trim(p_payload->>'description')),jsonb_build_object('account',v_money,'credit',v_amount,'description','Expense paid')),NULL);
 UPDATE public.journal_tags SET branch_id=(SELECT id FROM public.branches WHERE organisation_id=p_org AND id=nullif(p_payload->>'branchId','')::uuid),department_id=(SELECT id FROM public.departments WHERE organisation_id=p_org AND id=nullif(p_payload->>'departmentId','')::uuid),project=left(trim(coalesce(p_payload->>'project','')),80) WHERE journal_entry_id=v_j;
 INSERT INTO public.books_expenses(id,organisation_id,legal_entity_id,expense_number,expense_date,account_id,money_account_id,supplier_id,amount,description,journal_entry_id,idempotency_key,created_by) VALUES(v_id,p_org,p_entity,v_number,v_date,v_account,v_money,v_supplier,v_amount,trim(p_payload->>'description'),v_j,v_key,auth.uid());
 PERFORM public.books_audit(p_org,'expense',v_id,'post',jsonb_build_object('amount',v_amount));
 RETURN jsonb_build_object('id',v_id,'number',v_number);
END $$;

-- Private attachments.
CREATE FUNCTION public.books_save_attachment(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_path text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF p_payload ? 'removeId' THEN
  DELETE FROM public.books_attachments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'removeId')::uuid RETURNING path INTO v_path;
  IF v_path IS NULL THEN RAISE EXCEPTION 'The file was not found'; END IF;
  PERFORM public.books_audit(p_org,'attachment',(p_payload->>'removeId')::uuid,'remove',jsonb_build_object('path',v_path));
  RETURN jsonb_build_object('path',v_path);
 END IF;
 v_path:=p_payload->>'path';
 IF v_path IS NULL OR v_path NOT LIKE p_org::text||'/'||p_entity::text||'/%' OR v_path LIKE '%..%' THEN RAISE EXCEPTION 'The file location is not valid'; END IF;
 IF (SELECT count(*) FROM public.books_attachments WHERE record_type=p_payload->>'recordType' AND record_id=(p_payload->>'recordId')::uuid)>=10 THEN RAISE EXCEPTION 'A record can have at most 10 files'; END IF;
 INSERT INTO public.books_attachments(organisation_id,legal_entity_id,record_type,record_id,path,file_name,size_bytes,mime_type,uploaded_by) VALUES(p_org,p_entity,p_payload->>'recordType',(p_payload->>'recordId')::uuid,v_path,left(p_payload->>'fileName',200),(p_payload->>'size')::integer,left(coalesce(p_payload->>'mime',''),100),auth.uid()) RETURNING id INTO v_id;
 RETURN jsonb_build_object('id',v_id);
END $$;

-- Closing and reopening months.
CREATE FUNCTION public.books_set_period(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_p public.accounting_periods; v_status text:=p_payload->>'status'; v_reason text:=trim(coalesce(p_payload->>'reason',''));
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.close');
 IF v_status NOT IN('open','closed') OR length(v_reason)<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
 SELECT * INTO v_p FROM public.accounting_periods WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'periodId')::uuid FOR UPDATE;
 IF v_p.id IS NULL THEN RAISE EXCEPTION 'The month was not found'; END IF;
 IF v_p.status=v_status THEN RAISE EXCEPTION 'This month is already %',v_status; END IF;
 UPDATE public.accounting_periods SET status=v_status WHERE id=v_p.id;
 INSERT INTO public.period_events(organisation_id,legal_entity_id,period_id,action,reason,actor_id) VALUES(p_org,p_entity,v_p.id,CASE v_status WHEN 'closed' THEN 'closed' ELSE 'reopened' END,left(v_reason,300),auth.uid());
 PERFORM public.books_audit(p_org,'accounting_period',v_p.id,CASE v_status WHEN 'closed' THEN 'close' ELSE 'reopen' END,jsonb_build_object('reason',v_reason,'from',v_p.starts_on,'to',v_p.ends_on,'before',v_p.status,'after',v_status));
 RETURN '{}'::jsonb;
END $$;

-- Bank statement help.
CREATE FUNCTION public.books_suggest_matches(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_result jsonb;
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('lineId',line_id,'journalLineId',journal_line_id,'date',entry_date,'reference',reference,'memo',memo,'daysApart',days)),'[]'::jsonb) INTO v_result FROM (
  SELECT DISTINCT ON (s.id) s.id line_id,l.id journal_line_id,j.entry_date,j.reference,j.memo,abs(j.entry_date-s.transaction_date) days
  FROM public.bank_statement_lines s JOIN public.bank_statements st ON st.id=s.statement_id AND st.status='open'
  JOIN public.journal_entry_lines l ON l.organisation_id=s.organisation_id AND l.legal_entity_id=s.legal_entity_id AND l.account_id=s.account_id AND l.debit-l.credit=s.amount
  JOIN public.journal_entries j ON j.id=l.journal_entry_id AND j.entry_date<=st.ends_on AND abs(j.entry_date-s.transaction_date)<=7
  WHERE s.organisation_id=p_org AND s.legal_entity_id=p_entity AND s.statement_id=(p_payload->>'statementId')::uuid AND s.journal_line_id IS NULL
   AND NOT EXISTS(SELECT 1 FROM public.bank_statement_lines o WHERE o.journal_line_id=l.id)
   AND NOT EXISTS(SELECT 1 FROM public.journal_reversals r WHERE r.journal_entry_id=j.id OR r.reversal_journal_id=j.id)
  ORDER BY s.id,abs(j.entry_date-s.transaction_date),j.created_at) q;
 RETURN v_result;
END $$;
CREATE FUNCTION public.books_create_from_statement_line(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_s public.bank_statement_lines; v_account uuid:=(p_payload->>'accountId')::uuid; v_j uuid; v_line uuid; v_amount numeric;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post');
 SELECT * INTO v_s FROM public.bank_statement_lines WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'lineId')::uuid FOR UPDATE;
 IF v_s.id IS NULL OR v_s.journal_line_id IS NOT NULL THEN RAISE EXCEPTION 'This statement line is already matched'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.bank_statements WHERE id=v_s.statement_id AND status='open') THEN RAISE EXCEPTION 'A reconciled statement cannot be changed'; END IF;
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_s.transaction_date);
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_account AND active AND id<>v_s.account_id AND (system_key IS NULL OR system_key IN('opening_balance_equity','sales_revenue'))) THEN RAISE EXCEPTION 'Choose the account this money belongs to. Customer and supplier payments are recorded on their invoice or bill.'; END IF;
 v_amount:=abs(v_s.amount);
 v_j:=public.books_post_journal(p_org,p_entity,v_s.transaction_date,left(coalesce(nullif(trim(p_payload->>'description'),''),v_s.description),200),'bank_entry',v_s.id,'bank-line:'||v_s.id::text,
  CASE WHEN v_s.amount>0 THEN jsonb_build_array(jsonb_build_object('account',v_s.account_id,'debit',v_amount,'description','Money in'),jsonb_build_object('account',v_account,'credit',v_amount,'description',v_s.description))
  ELSE jsonb_build_array(jsonb_build_object('account',v_account,'debit',v_amount,'description',v_s.description),jsonb_build_object('account',v_s.account_id,'credit',v_amount,'description','Money out')) END);
 SELECT id INTO v_line FROM public.journal_entry_lines WHERE journal_entry_id=v_j AND account_id=v_s.account_id;
 UPDATE public.bank_statement_lines SET journal_line_id=v_line,matched_by=auth.uid(),matched_at=now() WHERE id=v_s.id;
 PERFORM public.books_audit(p_org,'bank_statement_line',v_s.id,'create_transaction',jsonb_build_object('amount',v_s.amount));
 RETURN jsonb_build_object('journal',v_j);
END $$;

-- Withholding tax.
CREATE FUNCTION public.books_record_withholding(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_dir text:=p_payload->>'direction'; v_doc uuid:=(p_payload->>'documentId')::uuid; v_date date:=(p_payload->>'date')::date; v_amount numeric:=round((p_payload->>'amount')::numeric,2); v_rate numeric:=(p_payload->>'rate')::numeric; v_key uuid:=(p_payload->>'idempotencyKey')::uuid; v_id uuid:=gen_random_uuid(); v_existing uuid; v_party uuid; v_ref text; v_control uuid; v_wht uuid; v_j uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_dir NOT IN('customer','supplier') OR v_key IS NULL OR v_amount IS NULL OR v_amount<=0 OR v_rate IS NULL OR v_rate<=0 OR v_rate>100 THEN RAISE EXCEPTION 'Enter the rate and the amount withheld'; END IF;
 SELECT id INTO v_existing FROM public.withholding_tax_records WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=v_key;
 IF v_existing IS NOT NULL THEN RETURN jsonb_build_object('id',v_existing); END IF;
 IF v_dir='customer' THEN SELECT customer_id,invoice_number INTO v_party,v_ref FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_doc AND status='issued';
 ELSE SELECT supplier_id,bill_number INTO v_party,v_ref FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_doc AND status='posted'; END IF;
 IF v_party IS NULL THEN RAISE EXCEPTION 'Choose a finalised invoice or bill'; END IF;
 SELECT id INTO v_control FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=CASE v_dir WHEN 'customer' THEN 'accounts_receivable' ELSE 'accounts_payable' END;
 v_wht:=public.books_system_account(p_org,p_entity,CASE v_dir WHEN 'customer' THEN 'wht_receivable' ELSE 'wht_payable' END);
 v_j:=public.books_post_journal(p_org,p_entity,v_date,'Withholding tax on '||v_ref,'withholding',v_id,'withholding:'||v_key::text,
  CASE v_dir WHEN 'customer' THEN jsonb_build_array(jsonb_build_object('account',v_wht,'debit',v_amount,'description','Tax withheld by customer'),jsonb_build_object('account',v_control,'credit',v_amount,'description','Accounts receivable'))
  ELSE jsonb_build_array(jsonb_build_object('account',v_control,'debit',v_amount,'description','Accounts payable'),jsonb_build_object('account',v_wht,'credit',v_amount,'description','Tax withheld from supplier')) END,v_party);
 PERFORM public.books_settle(p_org,p_entity,CASE v_dir WHEN 'customer' THEN 'invoice' ELSE 'bill' END,v_doc,v_amount,v_date,'withholding',v_id,v_j);
 INSERT INTO public.withholding_tax_records(id,organisation_id,legal_entity_id,direction,party_id,doc_id,record_date,rate,amount,certificate_number,journal_entry_id,idempotency_key,created_by) VALUES(v_id,p_org,p_entity,v_dir,v_party,v_doc,v_date,v_rate,v_amount,left(trim(coalesce(p_payload->>'certificate','')),80),v_j,v_key,auth.uid());
 PERFORM public.books_audit(p_org,'withholding',v_id,'post',jsonb_build_object('amount',v_amount));
 RETURN jsonb_build_object('id',v_id);
END $$;

-- Budgets and tags.
CREATE FUNCTION public.books_save_budget(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_year uuid:=(p_payload->>'yearId')::uuid; v_row jsonb; v_amount numeric;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF NOT EXISTS(SELECT 1 FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_year) THEN RAISE EXCEPTION 'Choose a financial year'; END IF;
 FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'lines') LOOP
  v_amount:=round(coalesce(nullif(v_row->>'amount','')::numeric,0),2);
  IF v_amount<0 THEN RAISE EXCEPTION 'Budget amounts cannot be negative'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(v_row->>'accountId')::uuid AND account_type IN('revenue','other_income','cost_of_sales','operating_expense','other_expense')) THEN RAISE EXCEPTION 'Budgets are set on income and expense accounts'; END IF;
  IF v_amount=0 THEN DELETE FROM public.books_budgets WHERE legal_entity_id=p_entity AND financial_year_id=v_year AND account_id=(v_row->>'accountId')::uuid;
  ELSE INSERT INTO public.books_budgets(organisation_id,legal_entity_id,financial_year_id,account_id,amount,updated_by) VALUES(p_org,p_entity,v_year,(v_row->>'accountId')::uuid,v_amount,auth.uid()) ON CONFLICT (legal_entity_id,financial_year_id,account_id) DO UPDATE SET amount=EXCLUDED.amount,updated_by=auth.uid(),updated_at=now(); END IF;
 END LOOP;
 RETURN '{}'::jsonb;
END $$;
CREATE FUNCTION public.books_tag_journal(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_j uuid:=(p_payload->>'journalId')::uuid; v_branch uuid:=nullif(p_payload->>'branchId','')::uuid; v_dept uuid:=nullif(p_payload->>'departmentId','')::uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_j) THEN RAISE EXCEPTION 'The entry was not found'; END IF;
 IF (v_branch IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.branches WHERE organisation_id=p_org AND id=v_branch)) OR (v_dept IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.departments WHERE organisation_id=p_org AND id=v_dept)) THEN RAISE EXCEPTION 'Choose a branch and department from this organisation'; END IF;
 INSERT INTO public.journal_tags(journal_entry_id,organisation_id,legal_entity_id,branch_id,department_id,project) VALUES(v_j,p_org,p_entity,v_branch,v_dept,left(trim(coalesce(p_payload->>'project','')),80))
  ON CONFLICT (journal_entry_id) DO UPDATE SET branch_id=EXCLUDED.branch_id,department_id=EXCLUDED.department_id,project=EXCLUDED.project;
 RETURN '{}'::jsonb;
END $$;
CREATE FUNCTION public.books_skip_opening(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 UPDATE public.books_settings SET opening_skipped=coalesce((p_payload->>'skip')::boolean,true),updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 RETURN '{}'::jsonb;
END $$;
