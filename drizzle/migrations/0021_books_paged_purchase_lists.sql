CREATE FUNCTION public.list_books_purchases(p_org uuid,p_entity uuid,p_kind text,p_search text,p_status text,p_sort text,p_limit integer,p_offset integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE pattern text; result jsonb; lim integer:=least(greatest(coalesce(p_limit,25),1),1000);
BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'Books access required'; END IF;
 IF p_kind NOT IN('bills','orders','vouchers') THEN RAISE EXCEPTION 'Unknown list'; END IF;
 pattern:=CASE WHEN length(trim(coalesce(p_search,'')))>0 THEN '%'||replace(replace(trim(left(p_search,80)),'%','\%'),'_','\_')||'%' END;
 WITH base AS (
 SELECT to_jsonb(b)||jsonb_build_object('supplier_name',s.name) AS row,b.bill_number AS reference,s.name AS supplier,b.issue_date AS date,b.total AS total,b.created_at,
 CASE WHEN b.status='draft' THEN 'draft' WHEN b.amount_paid>=b.total THEN 'paid' WHEN b.amount_paid>0 THEN 'partly_paid' ELSE 'unpaid' END AS state
 FROM public.supplier_bills b JOIN public.business_parties s ON s.id=b.supplier_id WHERE p_kind='bills' AND b.organisation_id=p_org AND b.legal_entity_id=p_entity
 UNION ALL
 SELECT to_jsonb(o)||jsonb_build_object('supplier_name',s.name),o.order_number,s.name,o.order_date,o.total,o.created_at,o.status
 FROM public.purchase_orders o JOIN public.business_parties s ON s.id=o.supplier_id WHERE p_kind='orders' AND o.organisation_id=p_org AND o.legal_entity_id=p_entity
 UNION ALL
 SELECT to_jsonb(p)||jsonb_build_object('supplier_name',s.name),p.voucher_number,s.name,p.payment_date,p.amount,p.created_at,'paid'
 FROM public.supplier_payments p JOIN public.business_parties s ON s.id=p.supplier_id WHERE p_kind='vouchers' AND p.organisation_id=p_org AND p.legal_entity_id=p_entity
 ), filtered AS (SELECT * FROM base WHERE (pattern IS NULL OR reference ILIKE pattern OR supplier ILIKE pattern) AND (coalesce(p_status,'all')='all' OR state=p_status))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'rows',(SELECT coalesce(jsonb_agg(row),'[]'::jsonb) FROM (SELECT row FROM filtered ORDER BY CASE WHEN p_sort='supplier' THEN supplier END ASC,CASE WHEN p_sort='total' THEN total END DESC,date DESC,created_at DESC,row->>'id' LIMIT lim OFFSET greatest(coalesce(p_offset,0),0)) x)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.list_books_purchases(uuid,uuid,text,text,text,text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_books_purchases(uuid,uuid,text,text,text,text,integer,integer) TO authenticated,service_role;