-- Phase 4 (part 3): read models for the new Books pages, journal drill-down and execute grants.
CREATE FUNCTION public.books_advanced(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_view text:=p_payload->>'view'; v_off integer:=greatest(coalesce(nullif(p_payload->>'offset','')::integer,0),0); v_pat text; v_from date:=nullif(p_payload->>'from','')::date; v_to date:=nullif(p_payload->>'to','')::date;
 v_side text:=coalesce(p_payload->>'side','customer'); v_party uuid:=nullif(p_payload->>'partyId','')::uuid; v_today date:=public.books_today(p_org); v_result jsonb; v_year public.financial_years;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_organisation_permission(p_org,'books.view') OR NOT EXISTS(SELECT 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity) THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 v_pat:=CASE WHEN length(trim(coalesce(p_payload->>'search','')))>0 THEN '%'||replace(replace(replace(trim(left(p_payload->>'search',80)),'\','\\'),'%','\%'),'_','\_')||'%' END;
 IF v_view='credits' THEN
  WITH f AS (SELECT c.id,c.kind,c.credit_number,c.credit_date,c.reason,c.total,c.amount_applied,c.amount_refunded,c.total-c.amount_applied-c.amount_refunded AS remaining,c.status,c.party_id,p.name AS party_name,c.journal_entry_id,c.created_at FROM public.books_credits c JOIN public.business_parties p ON p.id=c.party_id WHERE c.organisation_id=p_org AND c.legal_entity_id=p_entity AND c.kind LIKE v_side||'%' AND (v_pat IS NULL OR p.name ILIKE v_pat OR c.credit_number ILIKE v_pat))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY credit_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF v_view='open_documents' THEN
  IF v_side='customer' THEN SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO v_result FROM (SELECT i.id,i.invoice_number AS number,i.customer_id AS party_id,p.name AS party_name,i.issue_date,i.due_date,i.total,i.total-i.amount_paid AS outstanding FROM public.invoices i JOIN public.business_parties p ON p.id=i.customer_id WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND i.status='issued' AND i.amount_paid<i.total AND (v_party IS NULL OR i.customer_id=v_party) ORDER BY i.due_date,i.invoice_number LIMIT 500) r;
  ELSE SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) INTO v_result FROM (SELECT b.id,b.bill_number AS number,b.supplier_id AS party_id,p.name AS party_name,b.issue_date,b.due_date,b.total,b.total-b.amount_paid AS outstanding FROM public.supplier_bills b JOIN public.business_parties p ON p.id=b.supplier_id WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.status='posted' AND b.amount_paid<b.total AND (v_party IS NULL OR b.supplier_id=v_party) ORDER BY b.due_date,b.bill_number LIMIT 500) r; END IF;
  v_result:=jsonb_build_object('rows',v_result);
 ELSIF v_view='payments' THEN
  IF v_side='customer' THEN
   WITH f AS (SELECT y.id,'RCT-'||y.receipt_number AS number,y.payment_date,y.amount,y.reference,y.reversed_at,y.journal_entry_id,p.name AS party_name,(SELECT string_agg(i.invoice_number,', ') FROM public.payment_allocations a JOIN public.invoices i ON i.id=a.invoice_id WHERE a.payment_id=y.id) AS documents,y.created_at FROM public.payments y JOIN public.business_parties p ON p.id=y.customer_id WHERE y.organisation_id=p_org AND y.legal_entity_id=p_entity AND (v_pat IS NULL OR p.name ILIKE v_pat OR y.reference ILIKE v_pat))
   SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY payment_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
  ELSE
   WITH f AS (SELECT min(y.id::text)::uuid AS id,min(y.voucher_number) AS number,y.payment_date,sum(y.amount) AS amount,min(y.reference) AS reference,min(y.reversed_at) AS reversed_at,y.journal_entry_id,p.name AS party_name,string_agg(b.bill_number,', ') AS documents,min(y.created_at) AS created_at FROM public.supplier_payments y JOIN public.business_parties p ON p.id=y.supplier_id JOIN public.supplier_bills b ON b.id=y.bill_id WHERE y.organisation_id=p_org AND y.legal_entity_id=p_entity AND (v_pat IS NULL OR p.name ILIKE v_pat OR y.reference ILIKE v_pat) GROUP BY y.journal_entry_id,y.payment_date,p.name)
   SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY payment_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
  END IF;
 ELSIF v_view='journals' THEN
  WITH f AS (SELECT m.id,m.journal_number,m.entry_date,m.memo,m.lines,m.total,m.status,m.journal_entry_id,m.created_at,(SELECT a.status FROM public.books_approvals a WHERE a.record_type='manual_journal' AND a.record_id=m.id ORDER BY a.created_at DESC LIMIT 1) AS approval FROM public.manual_journals m WHERE m.organisation_id=p_org AND m.legal_entity_id=p_entity AND (v_pat IS NULL OR m.memo ILIKE v_pat OR m.journal_number ILIKE v_pat))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY entry_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF v_view='quotations' THEN
  WITH f AS (SELECT q.id,q.quote_number,q.quote_date,q.valid_until,q.status,q.total,q.payload,q.invoice_id,q.customer_id,p.name AS party_name,p.telephone,q.created_at FROM public.quotations q JOIN public.business_parties p ON p.id=q.customer_id WHERE q.organisation_id=p_org AND q.legal_entity_id=p_entity AND (v_pat IS NULL OR p.name ILIKE v_pat OR q.quote_number ILIKE v_pat))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY quote_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF v_view='recurring' THEN
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) INTO v_result FROM (SELECT d.id,d.kind,d.name,d.frequency,d.next_date,d.end_date,d.active,d.last_run_date,d.last_error,(SELECT name FROM public.business_parties WHERE id=coalesce(d.payload->>'customerId',d.payload->>'supplierId')::uuid) AS party_name,public.books_payload_total(p_org,p_entity,d.payload) AS total FROM public.recurring_documents d WHERE d.organisation_id=p_org AND d.legal_entity_id=p_entity ORDER BY d.active DESC,d.next_date LIMIT 500) r;
 ELSIF v_view='expenses' THEN
  WITH f AS (SELECT e.id,e.expense_number,e.expense_date,e.amount,e.description,e.status,e.journal_entry_id,a.name AS account_name,m.name AS money_account_name,p.name AS supplier_name,(SELECT count(*) FROM public.books_attachments t WHERE t.record_type='expense' AND t.record_id=e.id) AS files,e.created_at FROM public.books_expenses e JOIN public.chart_of_accounts a ON a.id=e.account_id JOIN public.chart_of_accounts m ON m.id=e.money_account_id LEFT JOIN public.business_parties p ON p.id=e.supplier_id WHERE e.organisation_id=p_org AND e.legal_entity_id=p_entity AND (v_pat IS NULL OR e.description ILIKE v_pat OR a.name ILIKE v_pat OR p.name ILIKE v_pat OR e.expense_number ILIKE v_pat))
  SELECT jsonb_build_object('total',(SELECT count(*) FROM f),'sum',(SELECT coalesce(sum(amount) FILTER(WHERE status='posted'),0) FROM f),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT * FROM f ORDER BY expense_date DESC,created_at DESC LIMIT 50 OFFSET v_off) r)) INTO v_result;
 ELSIF v_view='approvals' THEN
  SELECT jsonb_build_object(
   'rules',(SELECT to_jsonb(r) FROM public.books_approval_rules r WHERE r.legal_entity_id=p_entity),
   'canApprove',public.has_organisation_permission(p_org,'books.approve'),'me',auth.uid(),
   'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT a.id,a.record_type,a.record_id,a.label,a.amount,a.status,a.note,a.requested_by,a.created_at,a.decided_at,(SELECT full_name FROM public.profiles WHERE id=a.requested_by) AS requested_name,(SELECT full_name FROM public.profiles WHERE id=a.decided_by) AS decided_name FROM public.books_approvals a WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity ORDER BY (a.status='pending') DESC,a.created_at DESC LIMIT 200) r),
   'candidates',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (
     SELECT 'supplier_bill' AS type,b.id,'Bill '||b.bill_number AS label,b.total AS amount FROM public.supplier_bills b WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.status='draft' AND b.total>0
     UNION ALL SELECT 'supplier_payment',b.id,'Payment for bill '||b.bill_number,b.total-b.amount_paid FROM public.supplier_bills b WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.status='posted' AND b.amount_paid<b.total
     UNION ALL SELECT 'manual_journal',m.id,'Journal '||m.journal_number,m.total FROM public.manual_journals m WHERE m.organisation_id=p_org AND m.legal_entity_id=p_entity AND m.status='draft' LIMIT 300) r)) INTO v_result;
 ELSIF v_view='periods' THEN
  SELECT jsonb_build_object('canClose',public.has_organisation_permission(p_org,'books.close'),'rows',coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.starts_on DESC),'[]'::jsonb)) INTO v_result FROM (SELECT a.id,a.starts_on,a.ends_on,a.status,y.name AS year_name,(SELECT count(*) FROM public.journal_entries j WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN a.starts_on AND a.ends_on) AS entries,(SELECT jsonb_build_object('action',e.action,'reason',e.reason,'at',e.created_at,'by',(SELECT full_name FROM public.profiles WHERE id=e.actor_id)) FROM public.period_events e WHERE e.period_id=a.id ORDER BY e.created_at DESC LIMIT 1) AS last_event FROM public.accounting_periods a JOIN public.financial_years y ON y.id=a.financial_year_id WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity) r;
 ELSIF v_view='tax' THEN
  IF v_from IS NULL OR v_to IS NULL OR v_from>v_to THEN RAISE EXCEPTION 'Select a valid period'; END IF;
  SELECT jsonb_build_object(
   'outputVat',(SELECT coalesce(sum(l.credit-l.debit),0) FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN v_from AND v_to AND a.system_key='output_vat'),
   'inputVat',(SELECT coalesce(sum(l.debit-l.credit),0) FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN v_from AND v_to AND a.system_key='input_vat'),
   'taxableSales',(SELECT coalesce(sum(l.net_amount),0) FROM public.invoice_lines l JOIN public.invoices i ON i.id=l.invoice_id WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND i.status='issued' AND i.issue_date BETWEEN v_from AND v_to AND l.tax_amount>0),
   'taxablePurchases',(SELECT coalesce(sum(l.net_amount),0) FROM public.supplier_bill_lines l JOIN public.supplier_bills b ON b.id=l.bill_id WHERE b.organisation_id=p_org AND b.legal_entity_id=p_entity AND b.status='posted' AND b.issue_date BETWEEN v_from AND v_to AND l.tax_amount>0),
   'whtByCustomers',(SELECT coalesce(sum(amount),0) FROM public.withholding_tax_records WHERE organisation_id=p_org AND legal_entity_id=p_entity AND direction='customer' AND record_date BETWEEN v_from AND v_to),
   'whtFromSuppliers',(SELECT coalesce(sum(amount),0) FROM public.withholding_tax_records WHERE organisation_id=p_org AND legal_entity_id=p_entity AND direction='supplier' AND record_date BETWEEN v_from AND v_to),
   'vatOn',(SELECT tax_registered FROM public.books_settings WHERE legal_entity_id=p_entity),
   'records',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT w.id,w.direction,w.record_date,w.rate,w.amount,w.certificate_number,p.name AS party_name,coalesce((SELECT invoice_number FROM public.invoices WHERE id=w.doc_id),(SELECT bill_number FROM public.supplier_bills WHERE id=w.doc_id)) AS document,w.journal_entry_id FROM public.withholding_tax_records w JOIN public.business_parties p ON p.id=w.party_id WHERE w.organisation_id=p_org AND w.legal_entity_id=p_entity AND w.record_date BETWEEN v_from AND v_to ORDER BY w.record_date DESC,w.created_at DESC LIMIT 1000) r)) INTO v_result;
 ELSIF v_view='budgets' THEN
  SELECT * INTO v_year FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=nullif(p_payload->>'yearId','')::uuid;
  IF v_year.id IS NULL THEN SELECT * INTO v_year FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity AND v_today BETWEEN starts_on AND ends_on; END IF;
  IF v_year.id IS NULL THEN SELECT * INTO v_year FROM public.financial_years WHERE organisation_id=p_org AND legal_entity_id=p_entity ORDER BY starts_on DESC LIMIT 1; END IF;
  SELECT jsonb_build_object('yearId',v_year.id,'yearName',v_year.name,'from',v_year.starts_on,'to',v_year.ends_on,'rows',coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.code),'[]'::jsonb)) INTO v_result FROM (SELECT a.id,a.code,a.name,a.account_type,coalesce(b.amount,0) AS budget,coalesce((SELECT sum(CASE WHEN a.account_type IN('revenue','other_income') THEN l.credit-l.debit ELSE l.debit-l.credit END) FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id WHERE l.account_id=a.id AND j.entry_date BETWEEN v_year.starts_on AND v_year.ends_on),0) AS actual FROM public.chart_of_accounts a LEFT JOIN public.books_budgets b ON b.account_id=a.id AND b.financial_year_id=v_year.id AND b.legal_entity_id=p_entity WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity AND a.active AND a.account_type IN('revenue','other_income','cost_of_sales','operating_expense','other_expense')) r;
 ELSIF v_view='reminders' THEN
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) INTO v_result FROM (SELECT i.id,i.invoice_number,i.due_date,v_today-i.due_date AS days_overdue,i.total-i.amount_paid AS outstanding,i.currency,p.name AS party_name,p.telephone,(SELECT max(e.created_at) FROM public.invoice_events e WHERE e.invoice_id=i.id AND e.kind='reminder') AS last_reminder,(SELECT count(*) FROM public.invoice_events e WHERE e.invoice_id=i.id AND e.kind='reminder') AS reminders FROM public.invoices i JOIN public.business_parties p ON p.id=i.customer_id WHERE i.organisation_id=p_org AND i.legal_entity_id=p_entity AND i.status='issued' AND i.amount_paid<i.total AND i.due_date<v_today ORDER BY i.due_date LIMIT 500) r;
 ELSIF v_view='attachments' THEN
  SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) INTO v_result FROM (SELECT t.id,t.path,t.file_name,t.size_bytes,t.mime_type,t.created_at FROM public.books_attachments t WHERE t.organisation_id=p_org AND t.legal_entity_id=p_entity AND t.record_type=p_payload->>'recordType' AND t.record_id=(p_payload->>'recordId')::uuid ORDER BY t.created_at) r;
 ELSIF v_view='tags' THEN
  IF v_from IS NULL OR v_to IS NULL OR v_from>v_to THEN RAISE EXCEPTION 'Select a valid period'; END IF;
  SELECT jsonb_build_object(
   'branches',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]'::jsonb) FROM public.branches WHERE organisation_id=p_org AND legal_entity_id=p_entity),
   'departments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]'::jsonb) FROM public.departments WHERE organisation_id=p_org),
   'projects',(SELECT coalesce(jsonb_agg(DISTINCT project),'[]'::jsonb) FROM public.journal_tags WHERE organisation_id=p_org AND legal_entity_id=p_entity AND project<>''),
   'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.code),'[]'::jsonb) FROM (SELECT a.id,a.code,a.name,a.account_type,sum(CASE WHEN a.account_type IN('revenue','other_income') THEN l.credit-l.debit ELSE l.debit-l.credit END) AS amount FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id JOIN public.journal_tags t ON t.journal_entry_id=j.id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN v_from AND v_to AND a.account_type IN('revenue','other_income','cost_of_sales','operating_expense','other_expense')
     AND (nullif(p_payload->>'branchId','') IS NULL OR t.branch_id=(p_payload->>'branchId')::uuid) AND (nullif(p_payload->>'departmentId','') IS NULL OR t.department_id=(p_payload->>'departmentId')::uuid) AND (nullif(p_payload->>'project','') IS NULL OR t.project=p_payload->>'project')
     AND (t.branch_id IS NOT NULL OR t.department_id IS NOT NULL OR t.project<>'') GROUP BY a.id) r)) INTO v_result;
 ELSIF v_view='journal' THEN
  SELECT jsonb_build_object('id',j.id,'reference',j.reference,'date',j.entry_date,'memo',j.memo,'sourceType',j.source_type,'sourceId',j.source_id,'postedBy',(SELECT full_name FROM public.profiles WHERE id=j.posted_by),'postedAt',j.created_at,
   'lines',(SELECT jsonb_agg(jsonb_build_object('id',l.id,'code',a.code,'account',a.name,'debit',l.debit,'credit',l.credit,'description',l.description) ORDER BY l.debit DESC,a.code) FROM public.journal_entry_lines l JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE l.journal_entry_id=j.id),
   'tags',(SELECT jsonb_build_object('branchId',coalesce(t.branch_id::text,''),'departmentId',coalesce(t.department_id::text,''),'project',t.project,'party',(SELECT name FROM public.business_parties WHERE id=t.party_id)) FROM public.journal_tags t WHERE t.journal_entry_id=j.id),
   'reversedBy',(SELECT jsonb_build_object('journalId',r.reversal_journal_id,'reason',r.reason,'at',r.created_at) FROM public.journal_reversals r WHERE r.journal_entry_id=j.id),
   'reverses',(SELECT r.journal_entry_id FROM public.journal_reversals r WHERE r.reversal_journal_id=j.id),
   'branches',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]'::jsonb) FROM public.branches WHERE organisation_id=p_org AND legal_entity_id=p_entity),
   'departments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]'::jsonb) FROM public.departments WHERE organisation_id=p_org)) INTO v_result
  FROM public.journal_entries j WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND (j.id=nullif(p_payload->>'journalId','')::uuid OR j.id=(SELECT l.journal_entry_id FROM public.journal_entry_lines l WHERE l.id=nullif(p_payload->>'lineId','')::uuid));
  IF v_result IS NULL THEN RAISE EXCEPTION 'The entry was not found'; END IF;
 ELSE RAISE EXCEPTION 'Unknown view'; END IF;
 RETURN v_result;
END $$;

DO $do$ DECLARE v_f record; BEGIN
 FOR v_f IN SELECT p.oid::regprocedure AS sig,p.proname FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('books_system_account','books_post_journal','books_reverse_journal','books_apply_amount','books_settle','books_audit','books_money_account','books_check_approval','books_payload_total','record_payment_settlement',
  'books_post_credit','books_apply_credit','books_refund_credit','books_receive_payment','books_pay_bills','books_save_approval_rules','books_request_approval','books_decide_approval','books_reverse','books_save_manual_journal','books_post_manual_journal','books_save_quotation','books_convert_quotation','books_save_recurring','books_run_recurring','books_log_reminder','books_record_expense','books_save_attachment','books_set_period','books_suggest_matches','books_create_from_statement_line','books_record_withholding','books_save_budget','books_tag_journal','books_skip_opening','books_advanced') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',v_f.sig);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',v_f.sig);
  IF v_f.proname NOT IN ('books_system_account','books_post_journal','books_reverse_journal','books_apply_amount','books_settle','books_audit','books_money_account','books_check_approval','books_payload_total','record_payment_settlement') THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',v_f.sig);
  END IF;
 END LOOP;
END $do$;

-- Private files for Books documents: the first two folders are the organisation and legal entity.
CREATE POLICY books_files_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='books-attachments' AND public.has_organisation_permission(((storage.foldername(name))[1])::uuid,'books.view'));
CREATE POLICY books_files_add ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='books-attachments' AND public.has_organisation_permission(((storage.foldername(name))[1])::uuid,'books.manage'));
CREATE POLICY books_files_remove ON storage.objects FOR DELETE TO authenticated USING (bucket_id='books-attachments' AND public.has_organisation_permission(((storage.foldername(name))[1])::uuid,'books.manage'));
CREATE INDEX IF NOT EXISTS books_credits_account_idx ON public.books_credits(account_id);
CREATE INDEX IF NOT EXISTS books_credits_journal_idx ON public.books_credits(journal_entry_id);
CREATE INDEX IF NOT EXISTS journal_tags_branch_idx ON public.journal_tags(branch_id);
CREATE INDEX IF NOT EXISTS journal_tags_department_idx ON public.journal_tags(department_id);
CREATE INDEX IF NOT EXISTS books_approval_rules_org_idx ON public.books_approval_rules(organisation_id);
CREATE INDEX IF NOT EXISTS books_expenses_account_idx ON public.books_expenses(account_id);
CREATE INDEX IF NOT EXISTS books_expenses_journal_idx ON public.books_expenses(journal_entry_id);
CREATE INDEX IF NOT EXISTS books_expenses_money_idx ON public.books_expenses(money_account_id);
CREATE INDEX IF NOT EXISTS books_expenses_supplier_idx ON public.books_expenses(supplier_id);
CREATE INDEX IF NOT EXISTS manual_journals_journal_idx ON public.manual_journals(journal_entry_id);
CREATE INDEX IF NOT EXISTS quotations_invoice_idx ON public.quotations(invoice_id);
CREATE INDEX IF NOT EXISTS withholding_journal_idx ON public.withholding_tax_records(journal_entry_id);
