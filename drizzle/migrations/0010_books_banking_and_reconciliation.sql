ALTER TABLE public.chart_of_accounts ADD COLUMN cash_equivalent boolean NOT NULL DEFAULT false;
UPDATE public.chart_of_accounts SET cash_equivalent=true WHERE system_key IN('bank','cash','mobile_money');
CREATE INDEX supplier_bill_lines_account_scope ON public.supplier_bill_lines(organisation_id,legal_entity_id,account_id); CREATE INDEX supplier_bill_lines_tax_scope ON public.supplier_bill_lines(organisation_id,legal_entity_id,tax_rate_id); CREATE INDEX supplier_bills_journal_scope ON public.supplier_bills(organisation_id,legal_entity_id,journal_entry_id); CREATE INDEX supplier_bills_order_scope ON public.supplier_bills(organisation_id,legal_entity_id,purchase_order_id); CREATE INDEX supplier_payments_account_scope ON public.supplier_payments(organisation_id,legal_entity_id,account_id); CREATE INDEX supplier_payments_journal_scope ON public.supplier_payments(organisation_id,legal_entity_id,journal_entry_id);
CREATE TABLE public.bank_statements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organisation_id uuid NOT NULL,legal_entity_id uuid NOT NULL,account_id uuid NOT NULL, name text NOT NULL,
 starts_on date NOT NULL, ends_on date NOT NULL CHECK(ends_on>=starts_on),opening_balance numeric(24,2) NOT NULL,closing_balance numeric(24,2) NOT NULL,
 import_key text NOT NULL,status text NOT NULL DEFAULT 'open' CHECK(status IN('open','reconciled')), created_by uuid NOT NULL, reconciled_by uuid,reconciled_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id),UNIQUE(organisation_id,legal_entity_id,account_id,import_key),FOREIGN KEY(organisation_id,legal_entity_id,account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id));
GRANT SELECT ON public.bank_statements TO authenticated; GRANT ALL ON public.bank_statements TO service_role;
ALTER TABLE public.bank_statements ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_statements_read ON public.bank_statements FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX bank_statements_scope ON public.bank_statements(organisation_id,legal_entity_id,account_id,created_at DESC);
CREATE TABLE public.bank_statement_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organisation_id uuid NOT NULL,legal_entity_id uuid NOT NULL,statement_id uuid NOT NULL,account_id uuid NOT NULL,
 transaction_date date NOT NULL,description text NOT NULL DEFAULT '',reference text NOT NULL DEFAULT '',amount numeric(24,2) NOT NULL CHECK(amount<>0),fingerprint text NOT NULL,position integer NOT NULL,
 journal_line_id uuid UNIQUE, matched_by uuid,matched_at timestamptz,
 UNIQUE(organisation_id,legal_entity_id,account_id,fingerprint),FOREIGN KEY(organisation_id,legal_entity_id,statement_id) REFERENCES public.bank_statements(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id), FOREIGN KEY(journal_line_id) REFERENCES public.journal_entry_lines(id));
GRANT SELECT ON public.bank_statement_lines TO authenticated; GRANT ALL ON public.bank_statement_lines TO service_role;
ALTER TABLE public.bank_statement_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_statement_lines_read ON public.bank_statement_lines FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));
CREATE INDEX bank_statement_lines_scope ON public.bank_statement_lines(organisation_id,legal_entity_id,statement_id,position);
CREATE FUNCTION public.create_books_bank_account(p_org uuid,p_entity uuid,p_code text,p_name text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a uuid;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF length(trim(p_name)) NOT BETWEEN 2 AND 120 OR p_code !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$' THEN RAISE EXCEPTION 'Enter a valid account code and name'; END IF;
 INSERT INTO public.chart_of_accounts(organisation_id,legal_entity_id,code,name,account_type,cash_equivalent) VALUES(p_org,p_entity,upper(p_code),trim(p_name),'asset',true) RETURNING id INTO a;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'bank_account',a,'create'); RETURN a;
END $$;
CREATE FUNCTION public.post_bank_transaction(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE journal uuid:=gen_random_uuid(); existing public.journal_entries; a uuid:=(p_payload->>'accountId')::uuid; contra uuid:=(p_payload->>'counterAccountId')::uuid; amt numeric:=round((p_payload->>'amount')::numeric,2); d date:=(p_payload->>'date')::date; kind text:=p_payload->>'kind'; key uuid:=(p_payload->>'idempotencyKey')::uuid; source text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post',d);
 IF d IS NULL OR amt IS NULL OR amt<=0 OR key IS NULL OR a=contra OR kind IS NULL OR kind NOT IN('transfer','charge') THEN RAISE EXCEPTION 'Enter valid transaction details'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=a AND active AND cash_equivalent) THEN RAISE EXCEPTION 'Select an active money account'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=contra AND active AND ((kind='transfer' AND cash_equivalent) OR (kind='charge' AND account_type IN('operating_expense','other_expense') AND system_key IS NULL))) THEN RAISE EXCEPTION 'Select a valid transfer destination or expense account'; END IF;
 source:=CASE kind WHEN 'transfer' THEN 'bank_transfer' ELSE 'bank_charge' END;
 SELECT * INTO existing FROM public.journal_entries WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key='bank:'||key;
 IF existing.id IS NOT NULL THEN
  IF existing.source_type<>source OR existing.entry_date<>d OR existing.memo<>left(coalesce(p_payload->>'reference',''),120) OR NOT EXISTS(SELECT 1 FROM public.journal_entry_lines WHERE journal_entry_id=existing.id AND account_id=a AND credit=amt) OR NOT EXISTS(SELECT 1 FROM public.journal_entry_lines WHERE journal_entry_id=existing.id AND account_id=contra AND debit=amt) THEN RAISE EXCEPTION 'This key already belongs to another transaction'; END IF; RETURN existing.id;
 END IF;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||journal::text,d,left(coalesce(p_payload->>'reference',''),120),source,journal,'bank:'||key,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) VALUES(p_org,p_entity,journal,a,amt,CASE kind WHEN 'transfer' THEN 'Transfer out' ELSE 'Bank charge' END);
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,contra,amt,CASE kind WHEN 'transfer' THEN 'Transfer in' ELSE 'Bank charge expense' END);
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),source,journal,'post'); RETURN journal;
END $$;
CREATE FUNCTION public.import_bank_statement(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid:=gen_random_uuid(); a uuid:=(p_payload->>'accountId')::uuid; start_date date:=(p_payload->>'from')::date; end_date date:=(p_payload->>'to')::date; opening numeric:=round((p_payload->>'openingBalance')::numeric,2); closing numeric:=round((p_payload->>'closingBalance')::numeric,2); row jsonb; amt numeric; d date; total numeric:=0; fingerprint text; import_key text; idx integer:=0; occurrence integer; seen jsonb:='{}'; base text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF start_date IS NULL OR end_date IS NULL OR end_date<start_date OR opening IS NULL OR closing IS NULL OR length(trim(coalesce(p_payload->>'name',''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Enter statement dates, name and balances'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=a AND active AND cash_equivalent) THEN RAISE EXCEPTION 'Select a money account'; END IF;
 IF jsonb_typeof(p_payload->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'rows') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Import between 1 and 1000 statement rows'; END IF;
 import_key:=md5((p_payload-'name')::text);
 SELECT id INTO sid FROM public.bank_statements WHERE organisation_id=p_org AND legal_entity_id=p_entity AND account_id=a AND bank_statements.import_key=import_bank_statement.import_key;
 IF sid IS NOT NULL THEN RETURN sid; END IF; sid:=gen_random_uuid();
 INSERT INTO public.bank_statements(id,organisation_id,legal_entity_id,account_id,name,starts_on,ends_on,opening_balance,closing_balance,import_key,created_by) VALUES(sid,p_org,p_entity,a,trim(p_payload->>'name'),start_date,end_date,opening,closing,import_key,auth.uid());
 FOR row IN SELECT value FROM jsonb_array_elements(p_payload->'rows') LOOP
  d:=(row->>'date')::date; amt:=round((row->>'amount')::numeric,2);
  IF d IS NULL OR d NOT BETWEEN start_date AND end_date OR amt IS NULL OR amt=0 THEN RAISE EXCEPTION 'Each row needs a non-zero amount and a date inside the statement period'; END IF;
  base:=md5(jsonb_build_array(d,amt,trim(coalesce(row->>'reference','')),trim(coalesce(row->>'description','')))::text); occurrence:=coalesce((seen->>base)::integer,0)+1; seen:=jsonb_set(seen,ARRAY[base],to_jsonb(occurrence)); fingerprint:=base||':'||occurrence;
  IF EXISTS(SELECT 1 FROM public.bank_statement_lines WHERE organisation_id=p_org AND legal_entity_id=p_entity AND account_id=a AND bank_statement_lines.fingerprint=import_bank_statement.fingerprint) THEN RAISE EXCEPTION 'This statement overlaps transactions already imported; import only a new statement'; END IF;
  INSERT INTO public.bank_statement_lines(organisation_id,legal_entity_id,statement_id,account_id,transaction_date,description,reference,amount,fingerprint,position) VALUES(p_org,p_entity,sid,a,d,left(coalesce(row->>'description',''),300),left(coalesce(row->>'reference',''),120),amt,fingerprint,idx); total:=total+amt; idx:=idx+1;
 END LOOP;
 IF opening+total<>closing THEN RAISE EXCEPTION 'Opening balance plus statement movements must equal the closing balance'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'bank_statement',sid,'import'); RETURN sid;
END $$;
CREATE FUNCTION public.match_bank_statement_line(p_org uuid,p_entity uuid,p_line uuid,p_journal_line uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE row public.bank_statement_lines; statement public.bank_statements;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post'); SELECT * INTO row FROM public.bank_statement_lines WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_line FOR UPDATE;
 IF row.id IS NULL THEN RAISE EXCEPTION 'Statement row not found'; END IF;
 SELECT * INTO statement FROM public.bank_statements WHERE id=row.statement_id FOR UPDATE;
 IF statement.status<>'open' THEN RAISE EXCEPTION 'A reconciled statement cannot be changed'; END IF;
 IF p_journal_line IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id WHERE l.id=p_journal_line AND l.organisation_id=p_org AND l.legal_entity_id=p_entity AND l.account_id=row.account_id AND l.debit-l.credit=row.amount AND j.entry_date<=statement.ends_on) THEN RAISE EXCEPTION 'Match a posted transaction for this account with the same signed amount'; END IF;
 UPDATE public.bank_statement_lines SET journal_line_id=p_journal_line,matched_by=auth.uid(),matched_at=CASE WHEN p_journal_line IS NULL THEN NULL ELSE now() END WHERE id=row.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'bank_statement_line',row.id,CASE WHEN p_journal_line IS NULL THEN 'unmatch' ELSE 'match' END);
END $$;
CREATE FUNCTION public.close_bank_reconciliation(p_org uuid,p_entity uuid,p_statement uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.bank_statements; book numeric; outstanding numeric; delta numeric;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.post'); SELECT * INTO s FROM public.bank_statements WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_statement FOR UPDATE;
 IF s.id IS NULL THEN RAISE EXCEPTION 'Statement not found'; END IF; IF s.status='reconciled' THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.bank_statement_lines WHERE statement_id=s.id AND journal_line_id IS NULL) THEN RAISE EXCEPTION 'Match every statement row before reconciliation'; END IF;
 SELECT coalesce(sum(l.debit-l.credit),0),coalesce(sum(CASE WHEN NOT EXISTS(SELECT 1 FROM public.bank_statement_lines m JOIN public.bank_statements ms ON ms.id=m.statement_id WHERE m.journal_line_id=l.id AND ms.ends_on<=s.ends_on) THEN l.debit-l.credit ELSE 0 END),0) INTO book,outstanding FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id WHERE l.organisation_id=p_org AND l.legal_entity_id=p_entity AND l.account_id=s.account_id AND j.entry_date<=s.ends_on;
 delta:=book-outstanding-s.closing_balance;
 IF delta<>0 THEN RAISE EXCEPTION 'Adjusted book balance does not agree with the statement closing balance'; END IF;
 IF EXISTS(SELECT 1 FROM public.bank_statements WHERE organisation_id=p_org AND legal_entity_id=p_entity AND account_id=s.account_id AND status='open' AND ends_on<s.ends_on) THEN RAISE EXCEPTION 'Reconcile earlier statements for this account first'; END IF;
 UPDATE public.bank_statements SET status='reconciled',reconciled_by=auth.uid(),reconciled_at=now() WHERE id=s.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'bank_statement',s.id,'reconcile');
END $$;
REVOKE ALL ON FUNCTION public.create_books_bank_account(uuid,uuid,text,text),public.post_bank_transaction(uuid,uuid,jsonb),public.import_bank_statement(uuid,uuid,jsonb),public.match_bank_statement_line(uuid,uuid,uuid,uuid),public.close_bank_reconciliation(uuid,uuid,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.create_books_bank_account(uuid,uuid,text,text),public.post_bank_transaction(uuid,uuid,jsonb),public.import_bank_statement(uuid,uuid,jsonb),public.match_bank_statement_line(uuid,uuid,uuid,uuid),public.close_bank_reconciliation(uuid,uuid,uuid) TO authenticated,service_role;
-- Custom bank accounts use the same permitted cash role without duplicating a unique system key.
CREATE FUNCTION public.books_is_money_account(p_org uuid,p_entity uuid,p_account uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_account AND active AND (cash_equivalent OR system_key IN('bank','cash','mobile_money'))) $$;
REVOKE ALL ON FUNCTION public.books_is_money_account(uuid,uuid,uuid) FROM public,anon; GRANT EXECUTE ON FUNCTION public.books_is_money_account(uuid,uuid,uuid) TO authenticated,service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.record_supplier_payment(uuid,uuid,uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'AND system_key IN(''bank'',''cash'',''mobile_money'')','AND (cash_equivalent OR system_key IN(''bank'',''cash'',''mobile_money''))'); EXECUTE definition;
 SELECT pg_get_functiondef('public.record_customer_receipt(uuid,uuid,uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'AND system_key IN(''bank'',''cash'',''mobile_money'')','AND (cash_equivalent OR system_key IN(''bank'',''cash'',''mobile_money''))'); EXECUTE definition;
END $$;
-- Initialise future legal entities with the same money-account flags.
CREATE FUNCTION public.mark_books_money_account() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.system_key IN('bank','cash','mobile_money') THEN NEW.cash_equivalent:=true; END IF; RETURN NEW; END $$;
CREATE TRIGGER books_money_account BEFORE INSERT OR UPDATE ON public.chart_of_accounts FOR EACH ROW EXECUTE FUNCTION public.mark_books_money_account();