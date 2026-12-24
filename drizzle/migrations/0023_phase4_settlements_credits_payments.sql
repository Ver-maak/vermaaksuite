-- Phase 4 (part 1): settlements, credits, advances, refunds, reversals, multi-document payments.
ALTER TABLE public.journal_entries DROP CONSTRAINT journal_entries_source_type_check;
ALTER TABLE public.journal_entries ADD CONSTRAINT journal_entries_source_type_check CHECK (source_type = ANY (ARRAY['invoice','receipt','invoice_reversal','supplier_bill','supplier_payment','bank_transfer','bank_charge','opening_balance','credit_note','supplier_credit','customer_advance','supplier_advance','advance_application','refund','withholding','manual_journal','expense','bank_entry','reversal','fx_revaluation']));
ALTER TABLE public.organisation_role_definitions DROP CONSTRAINT organisation_role_definitions_permissions_check;
ALTER TABLE public.organisation_role_definitions ADD CONSTRAINT organisation_role_definitions_permissions_check CHECK (permissions <@ ARRAY['organisation.edit','structure.manage','team.invite','team.manage','apps.manage','books.view','books.manage','books.post','books.approve','books.close']);
ALTER TABLE public.supplier_bills DROP CONSTRAINT supplier_bills_status_check;
ALTER TABLE public.supplier_bills ADD CONSTRAINT supplier_bills_status_check CHECK (status = ANY (ARRAY['draft','posted','void']));
ALTER TABLE public.invoice_events DROP CONSTRAINT invoice_events_kind_check;
ALTER TABLE public.invoice_events ADD CONSTRAINT invoice_events_kind_check CHECK (kind = ANY (ARRAY['link_created','link_revoked','shared_whatsapp','viewed','reminder']));
ALTER TABLE public.notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_check CHECK (kind = ANY (ARRAY['apps','team','books','support','admin']));

ALTER TABLE public.payments ADD COLUMN reversed_at timestamptz, ADD COLUMN reversal_journal_id uuid;
ALTER TABLE public.supplier_payments ADD COLUMN reversed_at timestamptz, ADD COLUMN reversal_journal_id uuid;
ALTER TABLE public.books_settings ADD COLUMN opening_skipped boolean NOT NULL DEFAULT false;
ALTER TABLE public.audit_logs ADD COLUMN detail jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.journal_tags (
 journal_entry_id uuid PRIMARY KEY REFERENCES public.journal_entries(id) ON DELETE CASCADE,
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 legal_entity_id uuid NOT NULL,
 party_id uuid REFERENCES public.business_parties(id),
 branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
 department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
 project text NOT NULL DEFAULT '' CHECK (length(project)<=80));
CREATE INDEX journal_tags_scope_idx ON public.journal_tags(organisation_id,legal_entity_id);
CREATE INDEX journal_tags_party_idx ON public.journal_tags(party_id);
CREATE TABLE public.journal_reversals (
 journal_entry_id uuid PRIMARY KEY REFERENCES public.journal_entries(id) ON DELETE CASCADE,
 reversal_journal_id uuid NOT NULL UNIQUE REFERENCES public.journal_entries(id) ON DELETE CASCADE,
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 legal_entity_id uuid NOT NULL,
 reason text NOT NULL, reversed_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX journal_reversals_scope_idx ON public.journal_reversals(organisation_id,legal_entity_id);
CREATE TABLE public.document_settlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 legal_entity_id uuid NOT NULL,
 doc_type text NOT NULL CHECK (doc_type IN ('invoice','bill')),
 doc_id uuid NOT NULL,
 amount numeric(24,2) NOT NULL CHECK (amount<>0),
 settle_date date NOT NULL,
 kind text NOT NULL CHECK (kind IN ('payment','credit','advance','withholding','reversal')),
 source_id uuid, journal_entry_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX document_settlements_doc_idx ON public.document_settlements(doc_type,doc_id);
CREATE INDEX document_settlements_scope_idx ON public.document_settlements(organisation_id,legal_entity_id);
CREATE TABLE public.books_credits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organisation_id uuid NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
 legal_entity_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('customer_credit','supplier_credit','customer_advance','supplier_advance')),
 party_id uuid NOT NULL REFERENCES public.business_parties(id),
 credit_number text NOT NULL,
 credit_date date NOT NULL,
 account_id uuid NOT NULL REFERENCES public.chart_of_accounts(id),
 reason text NOT NULL DEFAULT '',
 net_amount numeric(24,2) NOT NULL, tax_amount numeric(24,2) NOT NULL DEFAULT 0, total numeric(24,2) NOT NULL CHECK (total>0),
 amount_applied numeric(24,2) NOT NULL DEFAULT 0, amount_refunded numeric(24,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
 journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id),
 idempotency_key uuid NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (amount_applied>=0 AND amount_refunded>=0 AND amount_applied+amount_refunded<=total),
 UNIQUE (organisation_id,legal_entity_id,idempotency_key));
CREATE INDEX books_credits_scope_idx ON public.books_credits(organisation_id,legal_entity_id,credit_date DESC);
CREATE INDEX books_credits_party_idx ON public.books_credits(party_id);

GRANT SELECT ON public.journal_tags, public.journal_reversals, public.document_settlements, public.books_credits TO authenticated;
GRANT ALL ON public.journal_tags, public.journal_reversals, public.document_settlements, public.books_credits TO service_role;
ALTER TABLE public.journal_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_tags_read ON public.journal_tags FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));
CREATE POLICY journal_reversals_read ON public.journal_reversals FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));
CREATE POLICY document_settlements_read ON public.document_settlements FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));
CREATE POLICY books_credits_read ON public.books_credits FOR SELECT TO authenticated USING (public.has_organisation_permission(organisation_id,'books.view'));
CREATE TRIGGER journal_reversals_immutable BEFORE UPDATE OR DELETE ON public.journal_reversals FOR EACH ROW EXECUTE FUNCTION public.protect_posted_accounting();
CREATE TRIGGER document_settlements_immutable BEFORE UPDATE OR DELETE ON public.document_settlements FOR EACH ROW EXECUTE FUNCTION public.protect_posted_accounting();

-- Settlements recorded automatically for payments made through the existing receipt and payment functions.
CREATE FUNCTION public.record_payment_settlement() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='payment_allocations' THEN
  INSERT INTO public.document_settlements(organisation_id,legal_entity_id,doc_type,doc_id,amount,settle_date,kind,source_id,journal_entry_id)
   SELECT NEW.organisation_id,NEW.legal_entity_id,'invoice',NEW.invoice_id,NEW.amount,p.payment_date,'payment',p.id,p.journal_entry_id FROM public.payments p WHERE p.id=NEW.payment_id;
 ELSE
  INSERT INTO public.document_settlements(organisation_id,legal_entity_id,doc_type,doc_id,amount,settle_date,kind,source_id,journal_entry_id)
   VALUES(NEW.organisation_id,NEW.legal_entity_id,'bill',NEW.bill_id,NEW.amount,NEW.payment_date,'payment',NEW.id,NEW.journal_entry_id);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER payment_allocation_settlement AFTER INSERT ON public.payment_allocations FOR EACH ROW EXECUTE FUNCTION public.record_payment_settlement();
CREATE TRIGGER supplier_payment_settlement AFTER INSERT ON public.supplier_payments FOR EACH ROW EXECUTE FUNCTION public.record_payment_settlement();
INSERT INTO public.document_settlements(organisation_id,legal_entity_id,doc_type,doc_id,amount,settle_date,kind,source_id,journal_entry_id)
 SELECT a.organisation_id,a.legal_entity_id,'invoice',a.invoice_id,a.amount,p.payment_date,'payment',p.id,p.journal_entry_id FROM public.payment_allocations a JOIN public.payments p ON p.id=a.payment_id;
INSERT INTO public.document_settlements(organisation_id,legal_entity_id,doc_type,doc_id,amount,settle_date,kind,source_id,journal_entry_id)
 SELECT organisation_id,legal_entity_id,'bill',bill_id,amount,payment_date,'payment',id,journal_entry_id FROM public.supplier_payments;

CREATE FUNCTION public.books_system_account(p_org uuid,p_entity uuid,p_key text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; v_code text; v_name text; v_type text; v_n integer;
BEGIN
 SELECT id INTO v_id FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=p_key;
 IF v_id IS NOT NULL THEN RETURN v_id; END IF;
 SELECT x.c,x.n,x.t INTO v_code,v_name,v_type FROM (VALUES('customer_advances','2200','Customer advances','liability'),('supplier_advances','1400','Supplier advances','asset'),('wht_receivable','1350','Withholding tax receivable','asset'),('wht_payable','2150','Withholding tax payable','liability'),('fx_gain_loss','7900','Exchange gains and losses','other_expense')) x(k,c,n,t) WHERE x.k=p_key;
 IF v_code IS NULL THEN RAISE EXCEPTION 'Unknown system account'; END IF;
 v_n:=v_code::integer;
 WHILE EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND code=v_n::text) LOOP v_n:=v_n+1; END LOOP;
 INSERT INTO public.chart_of_accounts(organisation_id,legal_entity_id,code,name,account_type,system_key,active) VALUES(p_org,p_entity,v_n::text,v_name,v_type,p_key,true) RETURNING id INTO v_id;
 RETURN v_id;
END $$;

CREATE FUNCTION public.books_post_journal(p_org uuid,p_entity uuid,p_date date,p_memo text,p_source text,p_source_id uuid,p_key text,p_lines jsonb,p_party uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_j uuid:=gen_random_uuid(); v_line jsonb;
BEGIN
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(v_j,p_org,p_entity,'JE-'||upper(substr(replace(v_j::text,'-',''),1,12)),p_date,left(coalesce(p_memo,''),200),p_source,coalesce(p_source_id,v_j),p_key,auth.uid());
 FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
  IF coalesce((v_line->>'debit')::numeric,0)>0 OR coalesce((v_line->>'credit')::numeric,0)>0 THEN
   INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,credit,description) VALUES(p_org,p_entity,v_j,(v_line->>'account')::uuid,round(coalesce((v_line->>'debit')::numeric,0),2),round(coalesce((v_line->>'credit')::numeric,0),2),left(coalesce(v_line->>'description',''),200));
  END IF;
 END LOOP;
 INSERT INTO public.journal_tags(journal_entry_id,organisation_id,legal_entity_id,party_id) VALUES(v_j,p_org,p_entity,p_party);
 RETURN v_j;
END $$;

-- Mirrors a posted journal on today's date and links the two; a journal can be reversed once.
CREATE FUNCTION public.books_reverse_journal(p_org uuid,p_entity uuid,p_journal uuid,p_reason text,p_party uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_j uuid; v_old public.journal_entries; v_today date:=public.books_today(p_org); v_party uuid;
BEGIN
 IF length(trim(coalesce(p_reason,'')))<5 THEN RAISE EXCEPTION 'Give a reason of at least 5 characters'; END IF;
 SELECT * INTO v_old FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_journal;
 IF v_old.id IS NULL THEN RAISE EXCEPTION 'The entry was not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.journal_reversals WHERE journal_entry_id=p_journal OR reversal_journal_id=p_journal) THEN RAISE EXCEPTION 'This entry has already been reversed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.accounting_periods WHERE organisation_id=p_org AND legal_entity_id=p_entity AND v_today BETWEEN starts_on AND ends_on AND status='open') THEN RAISE EXCEPTION 'Today is outside an open accounting period'; END IF;
 SELECT coalesce(p_party,(SELECT party_id FROM public.journal_tags WHERE journal_entry_id=p_journal)) INTO v_party;
 v_j:=public.books_post_journal(p_org,p_entity,v_today,'Reversal of '||v_old.reference||': '||trim(p_reason),'reversal',v_old.id,'reversal:'||v_old.id::text,
  (SELECT jsonb_agg(jsonb_build_object('account',account_id,'debit',credit,'credit',debit,'description','Reversal: '||description)) FROM public.journal_entry_lines WHERE journal_entry_id=p_journal),v_party);
 INSERT INTO public.journal_reversals(journal_entry_id,reversal_journal_id,organisation_id,legal_entity_id,reason,reversed_by) VALUES(p_journal,v_j,p_org,p_entity,trim(p_reason),auth.uid());
 RETURN v_j;
END $$;

-- Changes how much of an invoice or bill is settled, never past its total or below zero.
CREATE FUNCTION public.books_apply_amount(p_org uuid,p_entity uuid,p_type text,p_doc uuid,p_amount numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_total numeric; v_paid numeric; v_status text; v_party uuid;
BEGIN
 IF p_type='invoice' THEN SELECT total,amount_paid,status,customer_id INTO v_total,v_paid,v_status,v_party FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_doc FOR UPDATE;
  IF v_status IS DISTINCT FROM 'issued' THEN RAISE EXCEPTION 'A finalised invoice is required'; END IF;
 ELSE SELECT total,amount_paid,status,supplier_id INTO v_total,v_paid,v_status,v_party FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_doc FOR UPDATE;
  IF v_status IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'A finalised bill is required'; END IF;
 END IF;
 IF p_amount IS NULL OR p_amount=0 THEN RAISE EXCEPTION 'Enter an amount'; END IF;
 IF v_paid+p_amount>v_total THEN RAISE EXCEPTION 'The amount is more than what is still unpaid'; END IF;
 IF v_paid+p_amount<0 THEN RAISE EXCEPTION 'The amount is more than what was settled'; END IF;
 IF p_type='invoice' THEN UPDATE public.invoices SET amount_paid=v_paid+p_amount,payment_status=CASE WHEN v_paid+p_amount=v_total THEN 'paid' WHEN v_paid+p_amount>0 THEN 'partially_paid' ELSE 'unpaid' END,updated_at=now() WHERE id=p_doc;
 ELSE UPDATE public.supplier_bills SET amount_paid=v_paid+p_amount,updated_at=now() WHERE id=p_doc; END IF;
 RETURN v_party;
END $$;
CREATE FUNCTION public.books_settle(p_org uuid,p_entity uuid,p_type text,p_doc uuid,p_amount numeric,p_date date,p_kind text,p_source uuid,p_journal uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_party uuid;
BEGIN
 v_party:=public.books_apply_amount(p_org,p_entity,p_type,p_doc,p_amount);
 INSERT INTO public.document_settlements(organisation_id,legal_entity_id,doc_type,doc_id,amount,settle_date,kind,source_id,journal_entry_id) VALUES(p_org,p_entity,p_type,p_doc,p_amount,p_date,p_kind,p_source,p_journal);
 RETURN v_party;
END $$;
CREATE FUNCTION public.books_audit(p_org uuid,p_type text,p_id uuid,p_action text,p_detail jsonb DEFAULT '{}'::jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action,detail) VALUES(p_org,auth.uid(),p_type,p_id,p_action,coalesce(p_detail,'{}'::jsonb));
$$;
CREATE FUNCTION public.books_money_account(p_org uuid,p_entity uuid,p_account uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_account AND active AND (cash_equivalent OR system_key IN('bank','cash','mobile_money'))) THEN RAISE EXCEPTION 'Choose an active bank, cash or mobile money account'; END IF;
 RETURN p_account;
END $$;

-- Credit notes, supplier credits and advances.
CREATE FUNCTION public.books_post_credit(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_kind text:=p_payload->>'kind'; v_party uuid:=(p_payload->>'partyId')::uuid; v_date date:=(p_payload->>'date')::date; v_account uuid:=(p_payload->>'accountId')::uuid;
 v_net numeric:=round((p_payload->>'amount')::numeric,2); v_tax numeric:=0; v_rate numeric; v_tax_id uuid:=nullif(p_payload->>'taxRateId','')::uuid; v_doc uuid:=nullif(p_payload->>'documentId','')::uuid;
 v_key uuid:=(p_payload->>'idempotencyKey')::uuid; v_id uuid:=gen_random_uuid(); v_j uuid; v_total numeric; v_control uuid; v_vat uuid; v_lines jsonb; v_existing uuid; v_number text; v_open numeric; v_apply numeric; v_customer boolean;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_kind IS NULL OR v_kind NOT IN('customer_credit','supplier_credit','customer_advance','supplier_advance') OR v_key IS NULL OR v_net IS NULL OR v_net<=0 THEN RAISE EXCEPTION 'Enter a valid type and an amount greater than zero'; END IF;
 SELECT id INTO v_existing FROM public.books_credits WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=v_key;
 IF v_existing IS NOT NULL THEN RETURN jsonb_build_object('id',v_existing); END IF;
 v_customer:=v_kind LIKE 'customer%';
 IF NOT EXISTS(SELECT 1 FROM public.business_parties WHERE organisation_id=p_org AND id=v_party AND kind IN(CASE WHEN v_customer THEN 'customer' ELSE 'supplier' END,'both')) THEN RAISE EXCEPTION 'Select a %',CASE WHEN v_customer THEN 'customer' ELSE 'supplier' END; END IF;
 IF v_kind LIKE '%advance' THEN
  PERFORM public.books_money_account(p_org,p_entity,v_account);
  v_control:=public.books_system_account(p_org,p_entity,CASE WHEN v_customer THEN 'customer_advances' ELSE 'supplier_advances' END);
  v_total:=v_net;
  v_lines:=CASE WHEN v_customer THEN jsonb_build_array(jsonb_build_object('account',v_account,'debit',v_total,'description','Advance received'),jsonb_build_object('account',v_control,'credit',v_total,'description','Customer advance'))
   ELSE jsonb_build_array(jsonb_build_object('account',v_control,'debit',v_total,'description','Supplier advance'),jsonb_build_object('account',v_account,'credit',v_total,'description','Advance paid')) END;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_account AND active AND system_key IS DISTINCT FROM 'accounts_receivable' AND system_key IS DISTINCT FROM 'accounts_payable' AND NOT cash_equivalent AND ((v_customer AND account_type IN('revenue','other_income')) OR (NOT v_customer AND account_type IN('cost_of_sales','operating_expense','other_expense','asset')))) THEN RAISE EXCEPTION 'Choose % account',CASE WHEN v_customer THEN 'an income' ELSE 'an expense or asset' END; END IF;
  IF v_tax_id IS NOT NULL THEN
   SELECT rate INTO v_rate FROM public.books_tax_rates WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_tax_id AND active AND effective_from<=v_date AND (effective_to IS NULL OR effective_to>=v_date);
   IF v_rate IS NULL THEN RAISE EXCEPTION 'The tax rate is not valid on this date'; END IF;
   IF v_rate>0 AND NOT EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity AND tax_registered) THEN RAISE EXCEPTION 'VAT is off for this legal entity'; END IF;
   v_tax:=round(v_net*v_rate/100,2);
  END IF;
  v_total:=v_net+v_tax;
  SELECT id INTO v_control FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=CASE WHEN v_customer THEN 'accounts_receivable' ELSE 'accounts_payable' END;
  SELECT id INTO v_vat FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=CASE WHEN v_customer THEN 'output_vat' ELSE 'input_vat' END;
  v_lines:=CASE WHEN v_customer THEN jsonb_build_array(jsonb_build_object('account',v_account,'debit',v_net,'description','Credit note'),jsonb_build_object('account',v_vat,'debit',v_tax,'description','VAT on credit note'),jsonb_build_object('account',v_control,'credit',v_total,'description','Accounts receivable'))
   ELSE jsonb_build_array(jsonb_build_object('account',v_control,'debit',v_total,'description','Accounts payable'),jsonb_build_object('account',v_account,'credit',v_net,'description','Supplier credit'),jsonb_build_object('account',v_vat,'credit',v_tax,'description','VAT on supplier credit')) END;
 END IF;
 v_number:=CASE v_kind WHEN 'customer_credit' THEN 'CN-' WHEN 'supplier_credit' THEN 'SC-' WHEN 'customer_advance' THEN 'CA-' ELSE 'SA-' END||upper(substr(replace(v_id::text,'-',''),1,10));
 v_j:=public.books_post_journal(p_org,p_entity,v_date,CASE v_kind WHEN 'customer_credit' THEN 'Credit note ' WHEN 'supplier_credit' THEN 'Supplier credit ' WHEN 'customer_advance' THEN 'Customer advance ' ELSE 'Supplier advance ' END||v_number,CASE v_kind WHEN 'customer_credit' THEN 'credit_note' ELSE v_kind END,v_id,'credit:'||v_key::text,v_lines,v_party);
 INSERT INTO public.books_credits(id,organisation_id,legal_entity_id,kind,party_id,credit_number,credit_date,account_id,reason,net_amount,tax_amount,total,journal_entry_id,idempotency_key,created_by) VALUES(v_id,p_org,p_entity,v_kind,v_party,v_number,v_date,v_account,left(trim(coalesce(p_payload->>'reason','')),300),v_net,v_tax,v_total,v_j,v_key,auth.uid());
 PERFORM public.books_audit(p_org,v_kind,v_id,'post',jsonb_build_object('total',v_total));
 IF v_doc IS NOT NULL THEN
  IF v_customer THEN SELECT total-amount_paid INTO v_open FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_doc AND customer_id=v_party AND status='issued';
  ELSE SELECT total-amount_paid INTO v_open FROM public.supplier_bills WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=v_doc AND supplier_id=v_party AND status='posted'; END IF;
  IF v_open IS NULL THEN RAISE EXCEPTION 'The document does not belong to this party'; END IF;
  v_apply:=least(v_open,v_total);
  IF v_apply>0 THEN PERFORM public.books_apply_credit(p_org,p_entity,jsonb_build_object('creditId',v_id,'documentId',v_doc,'amount',v_apply,'date',v_date)); END IF;
 END IF;
 RETURN jsonb_build_object('id',v_id,'number',v_number);
END $$;

CREATE FUNCTION public.books_apply_credit(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_c public.books_credits; v_doc uuid:=(p_payload->>'documentId')::uuid; v_amount numeric:=round((p_payload->>'amount')::numeric,2); v_date date:=(p_payload->>'date')::date; v_j uuid; v_party uuid; v_customer boolean; v_adv uuid; v_control uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 SELECT * INTO v_c FROM public.books_credits WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'creditId')::uuid FOR UPDATE;
 IF v_c.id IS NULL OR v_c.status<>'posted' THEN RAISE EXCEPTION 'The credit was not found'; END IF;
 IF v_amount IS NULL OR v_amount<=0 OR v_amount>v_c.total-v_c.amount_applied-v_c.amount_refunded THEN RAISE EXCEPTION 'The amount is more than what is left on this credit'; END IF;
 IF v_date<v_c.credit_date THEN RAISE EXCEPTION 'The date cannot be before the credit date'; END IF;
 v_customer:=v_c.kind LIKE 'customer%';
 IF v_c.kind LIKE '%advance' THEN
  v_adv:=public.books_system_account(p_org,p_entity,CASE WHEN v_customer THEN 'customer_advances' ELSE 'supplier_advances' END);
  SELECT id INTO v_control FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=CASE WHEN v_customer THEN 'accounts_receivable' ELSE 'accounts_payable' END;
  v_j:=public.books_post_journal(p_org,p_entity,v_date,'Advance '||v_c.credit_number||' applied','advance_application',v_c.id,'advance-apply:'||gen_random_uuid()::text,
   CASE WHEN v_customer THEN jsonb_build_array(jsonb_build_object('account',v_adv,'debit',v_amount,'description','Advance applied'),jsonb_build_object('account',v_control,'credit',v_amount,'description','Accounts receivable'))
   ELSE jsonb_build_array(jsonb_build_object('account',v_control,'debit',v_amount,'description','Accounts payable'),jsonb_build_object('account',v_adv,'credit',v_amount,'description','Advance applied')) END,v_c.party_id);
 END IF;
 v_party:=public.books_settle(p_org,p_entity,CASE WHEN v_customer THEN 'invoice' ELSE 'bill' END,v_doc,v_amount,v_date,CASE WHEN v_c.kind LIKE '%advance' THEN 'advance' ELSE 'credit' END,v_c.id,v_j);
 IF v_party IS DISTINCT FROM v_c.party_id THEN RAISE EXCEPTION 'The document does not belong to this party'; END IF;
 UPDATE public.books_credits SET amount_applied=amount_applied+v_amount WHERE id=v_c.id;
 PERFORM public.books_audit(p_org,v_c.kind,v_c.id,'apply',jsonb_build_object('document',v_doc,'amount',v_amount));
 RETURN jsonb_build_object('id',v_c.id);
END $$;

CREATE FUNCTION public.books_refund_credit(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_c public.books_credits; v_amount numeric:=round((p_payload->>'amount')::numeric,2); v_date date:=(p_payload->>'date')::date; v_money uuid:=(p_payload->>'accountId')::uuid; v_key uuid:=(p_payload->>'idempotencyKey')::uuid; v_other uuid; v_j uuid; v_customer boolean;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_key IS NULL THEN RAISE EXCEPTION 'A refund key is required'; END IF;
 SELECT id INTO v_j FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key='refund:'||v_key::text;
 IF v_j IS NOT NULL THEN RETURN jsonb_build_object('journal',v_j); END IF;
 SELECT * INTO v_c FROM public.books_credits WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=(p_payload->>'creditId')::uuid FOR UPDATE;
 IF v_c.id IS NULL OR v_c.status<>'posted' THEN RAISE EXCEPTION 'The credit was not found'; END IF;
 IF v_amount IS NULL OR v_amount<=0 OR v_amount>v_c.total-v_c.amount_applied-v_c.amount_refunded THEN RAISE EXCEPTION 'The refund is more than what is left on this credit'; END IF;
 IF v_date<v_c.credit_date THEN RAISE EXCEPTION 'The date cannot be before the credit date'; END IF;
 PERFORM public.books_money_account(p_org,p_entity,v_money);
 v_customer:=v_c.kind LIKE 'customer%';
 IF v_c.kind LIKE '%advance' THEN v_other:=public.books_system_account(p_org,p_entity,CASE WHEN v_customer THEN 'customer_advances' ELSE 'supplier_advances' END);
 ELSE SELECT id INTO v_other FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key=CASE WHEN v_customer THEN 'accounts_receivable' ELSE 'accounts_payable' END; END IF;
 v_j:=public.books_post_journal(p_org,p_entity,v_date,'Refund for '||v_c.credit_number,'refund',v_c.id,'refund:'||v_key::text,
  CASE WHEN v_customer THEN jsonb_build_array(jsonb_build_object('account',v_other,'debit',v_amount,'description','Refund to customer'),jsonb_build_object('account',v_money,'credit',v_amount,'description','Refund paid'))
  ELSE jsonb_build_array(jsonb_build_object('account',v_money,'debit',v_amount,'description','Refund received'),jsonb_build_object('account',v_other,'credit',v_amount,'description','Refund from supplier')) END,v_c.party_id);
 UPDATE public.books_credits SET amount_refunded=amount_refunded+v_amount WHERE id=v_c.id;
 PERFORM public.books_audit(p_org,v_c.kind,v_c.id,'refund',jsonb_build_object('amount',v_amount));
 RETURN jsonb_build_object('journal',v_j);
END $$;

-- One receipt or payment shared across several invoices or bills.
CREATE FUNCTION public.books_receive_payment(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_customer uuid:=(p_payload->>'partyId')::uuid; v_date date:=(p_payload->>'date')::date; v_money uuid:=(p_payload->>'accountId')::uuid; v_key text:=p_payload->>'idempotencyKey'; v_total numeric; v_pay uuid; v_j uuid; v_ar uuid; v_row jsonb; v_party uuid; v_currency text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_key IS NULL OR length(v_key)<8 OR length(v_key)>100 THEN RAISE EXCEPTION 'A valid receipt key is required'; END IF;
 SELECT id INTO v_pay FROM public.payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=v_key;
 IF v_pay IS NOT NULL THEN RETURN jsonb_build_object('id',v_pay); END IF;
 PERFORM public.books_money_account(p_org,p_entity,v_money);
 IF jsonb_typeof(p_payload->'allocations')<>'array' OR jsonb_array_length(p_payload->'allocations')=0 OR (SELECT count(DISTINCT x->>'documentId')<>count(*) FROM jsonb_array_elements(p_payload->'allocations') x) THEN RAISE EXCEPTION 'Choose at least one invoice, each only once'; END IF;
 SELECT sum(round((x->>'amount')::numeric,2)) INTO v_total FROM jsonb_array_elements(p_payload->'allocations') x;
 IF v_total IS NULL OR v_total<=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'allocations') x WHERE coalesce((x->>'amount')::numeric,0)<=0) THEN RAISE EXCEPTION 'Every amount must be greater than zero'; END IF;
 SELECT id INTO v_ar FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_receivable';
 SELECT functional_currency INTO v_currency FROM public.legal_entities WHERE id=p_entity;
 v_j:=public.books_post_journal(p_org,p_entity,v_date,'Receipt across '||jsonb_array_length(p_payload->'allocations')||' invoice(s)','receipt',NULL,'receipt:'||v_key,jsonb_build_array(jsonb_build_object('account',v_money,'debit',v_total,'description','Customer receipt'),jsonb_build_object('account',v_ar,'credit',v_total,'description','Accounts receivable')),v_customer);
 INSERT INTO public.payments(organisation_id,legal_entity_id,customer_id,payment_date,amount,currency,deposit_account_id,reference,idempotency_key,journal_entry_id,created_by) VALUES(p_org,p_entity,v_customer,v_date,v_total,v_currency,v_money,left(coalesce(p_payload->>'reference',''),120),v_key,v_j,auth.uid()) RETURNING id INTO v_pay;
 FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'allocations') LOOP
  v_party:=public.books_apply_amount(p_org,p_entity,'invoice',(v_row->>'documentId')::uuid,round((v_row->>'amount')::numeric,2));
  IF v_party IS DISTINCT FROM v_customer THEN RAISE EXCEPTION 'Every invoice must belong to the selected customer'; END IF;
  INSERT INTO public.payment_allocations(organisation_id,legal_entity_id,payment_id,invoice_id,amount) VALUES(p_org,p_entity,v_pay,(v_row->>'documentId')::uuid,round((v_row->>'amount')::numeric,2));
 END LOOP;
 PERFORM public.books_audit(p_org,'customer_receipt',v_pay,'post',jsonb_build_object('total',v_total));
 RETURN jsonb_build_object('id',v_pay);
END $$;

CREATE FUNCTION public.books_pay_bills(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_supplier uuid:=(p_payload->>'partyId')::uuid; v_date date:=(p_payload->>'date')::date; v_money uuid:=(p_payload->>'accountId')::uuid; v_key uuid:=(p_payload->>'idempotencyKey')::uuid; v_total numeric; v_j uuid; v_ap uuid; v_row jsonb; v_party uuid; v_pid uuid; v_first boolean:=true; v_amount numeric;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',v_date);
 IF v_key IS NULL THEN RAISE EXCEPTION 'A payment key is required'; END IF;
 SELECT journal_entry_id INTO v_j FROM public.supplier_payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=v_key;
 IF v_j IS NOT NULL THEN RETURN jsonb_build_object('journal',v_j); END IF;
 PERFORM public.books_money_account(p_org,p_entity,v_money);
 IF jsonb_typeof(p_payload->'allocations')<>'array' OR jsonb_array_length(p_payload->'allocations')=0 OR (SELECT count(DISTINCT x->>'documentId')<>count(*) FROM jsonb_array_elements(p_payload->'allocations') x) THEN RAISE EXCEPTION 'Choose at least one bill, each only once'; END IF;
 SELECT sum(round((x->>'amount')::numeric,2)) INTO v_total FROM jsonb_array_elements(p_payload->'allocations') x;
 IF v_total IS NULL OR v_total<=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'allocations') x WHERE coalesce((x->>'amount')::numeric,0)<=0) THEN RAISE EXCEPTION 'Every amount must be greater than zero'; END IF;
 SELECT id INTO v_ap FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_payable';
 v_j:=public.books_post_journal(p_org,p_entity,v_date,'Payment across '||jsonb_array_length(p_payload->'allocations')||' bill(s)','supplier_payment',NULL,'supplier_payment:'||v_key::text,jsonb_build_array(jsonb_build_object('account',v_ap,'debit',v_total,'description','Accounts payable settlement'),jsonb_build_object('account',v_money,'credit',v_total,'description','Supplier payment')),v_supplier);
 FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'allocations') LOOP
  v_amount:=round((v_row->>'amount')::numeric,2);
  PERFORM public.books_check_approval(p_org,p_entity,'supplier_payment',(v_row->>'documentId')::uuid,v_amount);
  v_party:=public.books_apply_amount(p_org,p_entity,'bill',(v_row->>'documentId')::uuid,v_amount);
  IF v_party IS DISTINCT FROM v_supplier THEN RAISE EXCEPTION 'Every bill must belong to the selected supplier'; END IF;
  IF EXISTS(SELECT 1 FROM public.supplier_bills WHERE id=(v_row->>'documentId')::uuid AND issue_date>v_date) THEN RAISE EXCEPTION 'Payment cannot be before the bill date'; END IF;
  v_pid:=gen_random_uuid();
  INSERT INTO public.supplier_payments(id,organisation_id,legal_entity_id,supplier_id,bill_id,voucher_number,payment_date,amount,account_id,reference,idempotency_key,journal_entry_id,created_by) VALUES(v_pid,p_org,p_entity,v_supplier,(v_row->>'documentId')::uuid,'PV-'||upper(substr(replace(v_pid::text,'-',''),1,12)),v_date,v_amount,v_money,left(coalesce(p_payload->>'reference',''),120),CASE WHEN v_first THEN v_key ELSE gen_random_uuid() END,v_j,auth.uid());
  v_first:=false;
 END LOOP;
 PERFORM public.books_audit(p_org,'supplier_payment',v_j,'post',jsonb_build_object('total',v_total));
 RETURN jsonb_build_object('journal',v_j);
END $$;
