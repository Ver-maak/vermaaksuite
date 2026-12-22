CREATE FUNCTION public.list_books_ledger(p_org uuid, p_entity uuid, p_from date, p_to date, p_account uuid, p_search text, p_limit integer, p_offset integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pattern text; result jsonb; lim integer := least(greatest(coalesce(p_limit,50),1),1000);
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 pattern := CASE WHEN length(trim(coalesce(p_search,'')))>0 THEN '%'||replace(replace(replace(trim(left(p_search,80)),'\','\\'),'%','\%'),'_','\_')||'%' END;
 WITH filtered AS (
  SELECT l.id,j.entry_date,j.reference,j.memo,j.source_type,a.code AS account_code,a.name AS account_name,l.debit,l.credit,l.description,j.created_at
  FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id
  WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to
   AND (p_account IS NULL OR l.account_id=p_account)
   AND (pattern IS NULL OR j.reference ILIKE pattern OR j.memo ILIKE pattern OR a.name ILIKE pattern OR a.code ILIKE pattern OR l.description ILIKE pattern)
 )
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'debit',(SELECT coalesce(sum(debit),0) FROM filtered),'credit',(SELECT coalesce(sum(credit),0) FROM filtered),
  'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM (SELECT id,entry_date,reference,memo,source_type,account_code,account_name,debit,credit,description FROM filtered ORDER BY entry_date DESC,created_at DESC,id LIMIT lim OFFSET greatest(coalesce(p_offset,0),0)) r)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_books_ledger(uuid,uuid,date,date,uuid,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_books_ledger(uuid,uuid,date,date,uuid,text,integer,integer) TO authenticated, service_role;