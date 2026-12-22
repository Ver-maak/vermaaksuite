CREATE OR REPLACE FUNCTION public.save_purchase_order(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE pid uuid:=gen_random_uuid(); v_payload jsonb;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage'); v_payload:=public.books_purchase_payload(p_org,p_entity,p_payload);
 INSERT INTO public.purchase_orders(id,organisation_id,legal_entity_id,supplier_id,order_number,order_date,due_date,reference,notes,payload,total,created_by) VALUES(pid,p_org,p_entity,(v_payload->>'supplierId')::uuid,'PO-'||upper(substr(replace(pid::text,'-',''),1,12)),(v_payload->>'issueDate')::date,(v_payload->>'dueDate')::date,left(coalesce(v_payload->>'reference',''),120),left(coalesce(v_payload->>'notes',''),2000),v_payload,(v_payload->>'total')::numeric,auth.uid());
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'purchase_order',pid,'create'); RETURN pid;
END $$;
CREATE OR REPLACE FUNCTION public.import_bank_statement(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid; a uuid:=(p_payload->>'accountId')::uuid; start_date date:=(p_payload->>'from')::date; end_date date:=(p_payload->>'to')::date; opening numeric:=round((p_payload->>'openingBalance')::numeric,2); closing numeric:=round((p_payload->>'closingBalance')::numeric,2); row jsonb; amt numeric; d date; total numeric:=0; v_fingerprint text; v_import_key text; idx integer:=0; occurrence integer; seen jsonb:='{}'; base text;
BEGIN
 PERFORM public.books_assert_scope(p_org,p_entity,'books.manage');
 IF start_date IS NULL OR end_date IS NULL OR end_date<start_date OR opening IS NULL OR closing IS NULL OR length(trim(coalesce(p_payload->>'name',''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Enter statement dates, name and balances'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=a AND active AND cash_equivalent) THEN RAISE EXCEPTION 'Select a money account'; END IF;
 IF jsonb_typeof(p_payload->'rows') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'rows') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Import between 1 and 1000 statement rows'; END IF;
 v_import_key:=md5((p_payload-'name')::text);
 SELECT id INTO sid FROM public.bank_statements s WHERE s.organisation_id=p_org AND s.legal_entity_id=p_entity AND s.account_id=a AND s.import_key=v_import_key;
 IF sid IS NOT NULL THEN RETURN sid; END IF; sid:=gen_random_uuid();
 INSERT INTO public.bank_statements(id,organisation_id,legal_entity_id,account_id,name,starts_on,ends_on,opening_balance,closing_balance,import_key,created_by) VALUES(sid,p_org,p_entity,a,trim(p_payload->>'name'),start_date,end_date,opening,closing,v_import_key,auth.uid());
 FOR row IN SELECT value FROM jsonb_array_elements(p_payload->'rows') LOOP
  d:=(row->>'date')::date; amt:=round((row->>'amount')::numeric,2);
  IF d IS NULL OR d NOT BETWEEN start_date AND end_date OR amt IS NULL OR amt=0 THEN RAISE EXCEPTION 'Each row needs a non-zero amount and a date inside the statement period'; END IF;
  base:=md5(jsonb_build_array(d,amt,trim(coalesce(row->>'reference','')),trim(coalesce(row->>'description','')))::text); occurrence:=coalesce((seen->>base)::integer,0)+1; seen:=jsonb_set(seen,ARRAY[base],to_jsonb(occurrence)); v_fingerprint:=base||':'||occurrence;
  IF EXISTS(SELECT 1 FROM public.bank_statement_lines l WHERE l.organisation_id=p_org AND l.legal_entity_id=p_entity AND l.account_id=a AND l.fingerprint=v_fingerprint) THEN RAISE EXCEPTION 'This statement overlaps transactions already imported; import only a new statement'; END IF;
  INSERT INTO public.bank_statement_lines(organisation_id,legal_entity_id,statement_id,account_id,transaction_date,description,reference,amount,fingerprint,position) VALUES(p_org,p_entity,sid,a,d,left(coalesce(row->>'description',''),300),left(coalesce(row->>'reference',''),120),amt,v_fingerprint,idx); total:=total+amt; idx:=idx+1;
 END LOOP;
 IF opening+total<>closing THEN RAISE EXCEPTION 'Opening balance plus statement movements must equal the closing balance'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'bank_statement',sid,'import'); RETURN sid;
END $$;