CREATE OR REPLACE FUNCTION public.save_invoice(p_org uuid,p_entity uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
<<invoice_save>>
DECLARE result uuid:=p_id; line jsonb; line_number integer:=0; customer uuid; issue date; due date; mode text; currency_value text; qty numeric; price numeric; discount_rate numeric; gross numeric; discount numeric; net numeric; tax numeric; total_line numeric; rate numeric:=0; tax_id uuid; revenue_id uuid; subtotal numeric:=0; discounts numeric:=0; taxes numeric:=0; grand_total numeric:=0; registered boolean;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 PERFORM 1 FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 IF jsonb_typeof(p_payload->'lines')<>'array' OR jsonb_array_length(p_payload->'lines') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Add between 1 and 100 invoice lines'; END IF;
 customer:=(p_payload->>'customerId')::uuid; issue:=(p_payload->>'issueDate')::date; due:=(p_payload->>'dueDate')::date; mode:=coalesce(p_payload->>'taxMode','exclusive');
 IF due<issue OR mode NOT IN('exclusive','inclusive') THEN RAISE EXCEPTION 'Check invoice dates and tax mode'; END IF;
 PERFORM 1 FROM public.business_parties WHERE organisation_id=p_org AND id=customer AND kind IN('customer','both');
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose a customer in this organisation'; END IF;
 SELECT functional_currency INTO currency_value FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 SELECT tax_registered INTO registered FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF result IS NULL THEN
  INSERT INTO public.invoices(organisation_id,legal_entity_id,customer_id,issue_date,due_date,customer_reference,notes,tax_mode,currency,created_by) VALUES(p_org,p_entity,customer,issue,due,coalesce(p_payload->>'customerReference',''),coalesce(p_payload->>'notes',''),mode,currency_value,auth.uid()) RETURNING id INTO result;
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