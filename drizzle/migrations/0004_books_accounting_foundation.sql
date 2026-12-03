ALTER TABLE public.organisation_role_definitions DROP CONSTRAINT organisation_role_definitions_permissions_check;
ALTER TABLE public.organisation_role_definitions ADD CONSTRAINT organisation_role_definitions_permissions_check CHECK(permissions <@ ARRAY['organisation.edit','structure.manage','team.invite','team.manage','books.view','books.manage','books.post']::text[]);
UPDATE public.organisation_role_definitions SET permissions=ARRAY['organisation.edit','structure.manage','team.invite','team.manage','books.view','books.manage','books.post'] WHERE name='Administrator';
UPDATE public.organisation_role_definitions SET permissions=ARRAY['books.view'] WHERE name='Read only';
CREATE OR REPLACE FUNCTION public.initialise_organisation_roles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.organisation_role_definitions(organisation_id,name,permissions) VALUES(NEW.id,'Administrator',ARRAY['organisation.edit','structure.manage','team.invite','team.manage','books.view','books.manage','books.post']),(NEW.id,'Read only',ARRAY['books.view']); RETURN NEW; END; $$;

CREATE TABLE public.books_settings (
 legal_entity_id uuid PRIMARY KEY,
 organisation_id uuid NOT NULL,
 invoice_prefix text NOT NULL DEFAULT 'INV-' CHECK(invoice_prefix ~ '^[A-Za-z0-9_-]{1,10}$'),
 next_invoice_number integer NOT NULL DEFAULT 1 CHECK(next_invoice_number>0),
 payment_terms_days integer NOT NULL DEFAULT 30 CHECK(payment_terms_days BETWEEN 0 AND 365),
 financial_year_start_month integer NOT NULL DEFAULT 1 CHECK(financial_year_start_month BETWEEN 1 AND 12),
 tax_registered boolean NOT NULL DEFAULT false,
 tax_registration_number text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id)
);
GRANT SELECT ON public.books_settings TO authenticated;
GRANT ALL ON public.books_settings TO service_role;
ALTER TABLE public.books_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY books_settings_read ON public.books_settings FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.financial_years (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL,
 name text NOT NULL, starts_on date NOT NULL, ends_on date NOT NULL, status text NOT NULL DEFAULT 'open' CHECK(status IN('open','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,name), CHECK(ends_on>starts_on),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id)
);
GRANT SELECT ON public.financial_years TO authenticated;
GRANT ALL ON public.financial_years TO service_role;
ALTER TABLE public.financial_years ENABLE ROW LEVEL SECURITY;
CREATE POLICY financial_years_read ON public.financial_years FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.accounting_periods (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, financial_year_id uuid NOT NULL,
 starts_on date NOT NULL, ends_on date NOT NULL, status text NOT NULL DEFAULT 'open' CHECK(status IN('open','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,starts_on), CHECK(ends_on>=starts_on),
 FOREIGN KEY(organisation_id,legal_entity_id,financial_year_id) REFERENCES public.financial_years(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.accounting_periods TO authenticated;
GRANT ALL ON public.accounting_periods TO service_role;
ALTER TABLE public.accounting_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY accounting_periods_read ON public.accounting_periods FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.chart_of_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL,
 code text NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$'), name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 120),
 account_type text NOT NULL CHECK(account_type IN('asset','liability','equity','revenue','cost_of_sales','operating_expense','other_income','other_expense')),
 parent_id uuid, system_key text, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,code), UNIQUE(organisation_id,legal_entity_id,system_key),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,parent_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.chart_of_accounts TO authenticated;
GRANT ALL ON public.chart_of_accounts TO service_role;
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY chart_of_accounts_read ON public.chart_of_accounts FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.books_tax_rates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL,
 code text NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]{1,19}$'), name text NOT NULL, rate numeric(7,4) NOT NULL CHECK(rate BETWEEN 0 AND 100),
 effective_from date NOT NULL, effective_to date, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,code,effective_from), CHECK(effective_to IS NULL OR effective_to>=effective_from),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id)
);
GRANT SELECT ON public.books_tax_rates TO authenticated;
GRANT ALL ON public.books_tax_rates TO service_role;
ALTER TABLE public.books_tax_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY books_tax_rates_read ON public.books_tax_rates FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.business_parties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL REFERENCES public.organisations(id),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 160), kind text NOT NULL DEFAULT 'customer' CHECK(kind IN('customer','supplier','both')),
 email text NOT NULL DEFAULT '', telephone text NOT NULL DEFAULT '', tax_id text NOT NULL DEFAULT '', billing_address text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organisation_id,id)
);
CREATE UNIQUE INDEX business_party_name_unique ON public.business_parties(organisation_id,lower(name));
GRANT SELECT ON public.business_parties TO authenticated;
GRANT ALL ON public.business_parties TO service_role;
ALTER TABLE public.business_parties ENABLE ROW LEVEL SECURITY;
CREATE POLICY business_parties_read ON public.business_parties FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.journal_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL,
 entry_number bigint GENERATED ALWAYS AS IDENTITY, reference text NOT NULL, entry_date date NOT NULL, memo text NOT NULL,
 source_type text NOT NULL CHECK(source_type IN('invoice','receipt','invoice_reversal')), source_id uuid NOT NULL,
 idempotency_key text NOT NULL, posted_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,reference), UNIQUE(organisation_id,legal_entity_id,idempotency_key),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id)
);
GRANT SELECT ON public.journal_entries TO authenticated;
GRANT ALL ON public.journal_entries TO service_role;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_entries_read ON public.journal_entries FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, customer_id uuid NOT NULL,
 invoice_number text, status text NOT NULL DEFAULT 'draft' CHECK(status IN('draft','issued','void')),
 payment_status text NOT NULL DEFAULT 'unpaid' CHECK(payment_status IN('unpaid','partially_paid','paid')),
 issue_date date NOT NULL, due_date date NOT NULL, customer_reference text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
 tax_mode text NOT NULL DEFAULT 'exclusive' CHECK(tax_mode IN('exclusive','inclusive')), currency text NOT NULL,
 exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK(exchange_rate=1), subtotal numeric(20,2) NOT NULL DEFAULT 0,
 discount_total numeric(20,2) NOT NULL DEFAULT 0, tax_total numeric(20,2) NOT NULL DEFAULT 0, total numeric(20,2) NOT NULL DEFAULT 0,
 amount_paid numeric(20,2) NOT NULL DEFAULT 0 CHECK(amount_paid>=0), journal_entry_id uuid,
 posted_by uuid, posted_at timestamptz, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,invoice_number),
 CHECK(due_date>=issue_date), CHECK(amount_paid<=total), CHECK((status='draft' AND journal_entry_id IS NULL) OR (status<>'draft' AND journal_entry_id IS NOT NULL)),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id),
 FOREIGN KEY(organisation_id,customer_id) REFERENCES public.business_parties(organisation_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,journal_entry_id) REFERENCES public.journal_entries(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoices_read ON public.invoices FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.invoice_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, invoice_id uuid NOT NULL,
 description text NOT NULL CHECK(length(trim(description)) BETWEEN 1 AND 300), revenue_account_id uuid NOT NULL,
 quantity numeric(20,4) NOT NULL CHECK(quantity>0), unit_price numeric(20,4) NOT NULL CHECK(unit_price>=0), discount_rate numeric(7,4) NOT NULL DEFAULT 0 CHECK(discount_rate BETWEEN 0 AND 100),
 tax_rate_id uuid, line_subtotal numeric(20,2) NOT NULL, discount_amount numeric(20,2) NOT NULL, net_amount numeric(20,2) NOT NULL,
 tax_amount numeric(20,2) NOT NULL, line_total numeric(20,2) NOT NULL, position integer NOT NULL DEFAULT 1,
 FOREIGN KEY(organisation_id,legal_entity_id,invoice_id) REFERENCES public.invoices(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,revenue_account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,tax_rate_id) REFERENCES public.books_tax_rates(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.invoice_lines TO authenticated;
GRANT ALL ON public.invoice_lines TO service_role;
ALTER TABLE public.invoice_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoice_lines_read ON public.invoice_lines FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.journal_entry_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, journal_entry_id uuid NOT NULL,
 account_id uuid NOT NULL, debit numeric(20,2) NOT NULL DEFAULT 0 CHECK(debit>=0), credit numeric(20,2) NOT NULL DEFAULT 0 CHECK(credit>=0),
 description text NOT NULL DEFAULT '', CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)),
 FOREIGN KEY(organisation_id,legal_entity_id,journal_entry_id) REFERENCES public.journal_entries(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.journal_entry_lines TO authenticated;
GRANT ALL ON public.journal_entry_lines TO service_role;
ALTER TABLE public.journal_entry_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_entry_lines_read ON public.journal_entry_lines FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, customer_id uuid NOT NULL,
 receipt_number bigint GENERATED ALWAYS AS IDENTITY, payment_date date NOT NULL, amount numeric(20,2) NOT NULL CHECK(amount>0),
 currency text NOT NULL, exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK(exchange_rate=1), deposit_account_id uuid NOT NULL,
 reference text NOT NULL DEFAULT '', idempotency_key text NOT NULL, journal_entry_id uuid NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organisation_id,legal_entity_id,id), UNIQUE(organisation_id,legal_entity_id,idempotency_key),
 FOREIGN KEY(organisation_id,legal_entity_id) REFERENCES public.legal_entities(organisation_id,id),
 FOREIGN KEY(organisation_id,customer_id) REFERENCES public.business_parties(organisation_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,deposit_account_id) REFERENCES public.chart_of_accounts(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,journal_entry_id) REFERENCES public.journal_entries(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY payments_read ON public.payments FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE TABLE public.payment_allocations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL, legal_entity_id uuid NOT NULL, payment_id uuid NOT NULL, invoice_id uuid NOT NULL,
 amount numeric(20,2) NOT NULL CHECK(amount>0), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(payment_id,invoice_id),
 FOREIGN KEY(organisation_id,legal_entity_id,payment_id) REFERENCES public.payments(organisation_id,legal_entity_id,id),
 FOREIGN KEY(organisation_id,legal_entity_id,invoice_id) REFERENCES public.invoices(organisation_id,legal_entity_id,id)
);
GRANT SELECT ON public.payment_allocations TO authenticated;
GRANT ALL ON public.payment_allocations TO service_role;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_allocations_read ON public.payment_allocations FOR SELECT TO authenticated USING(public.has_organisation_permission(organisation_id,'books.view'));

CREATE INDEX accounts_entity_idx ON public.chart_of_accounts(legal_entity_id,code);
CREATE INDEX periods_entity_dates_idx ON public.accounting_periods(legal_entity_id,starts_on,ends_on);
CREATE INDEX invoices_entity_date_idx ON public.invoices(legal_entity_id,issue_date DESC);
CREATE INDEX invoices_customer_idx ON public.invoices(customer_id);
CREATE INDEX invoice_lines_invoice_idx ON public.invoice_lines(invoice_id,position);
CREATE INDEX journal_lines_account_idx ON public.journal_entry_lines(account_id,journal_entry_id);
CREATE INDEX journal_entries_entity_date_idx ON public.journal_entries(legal_entity_id,entry_date DESC);
CREATE INDEX payments_customer_idx ON public.payments(customer_id);

CREATE FUNCTION public.protect_posted_accounting() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Posted accounting records are immutable; use an authorised reversal'; END; $$;
CREATE TRIGGER journal_entries_immutable BEFORE UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION public.protect_posted_accounting();
CREATE TRIGGER journal_lines_immutable BEFORE UPDATE OR DELETE ON public.journal_entry_lines FOR EACH ROW EXECUTE FUNCTION public.protect_posted_accounting();
CREATE FUNCTION public.check_journal_balance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE debits numeric; credits numeric; BEGIN SELECT coalesce(sum(debit),0),coalesce(sum(credit),0) INTO debits,credits FROM public.journal_entry_lines WHERE journal_entry_id=NEW.id; IF debits<=0 OR debits<>credits THEN RAISE EXCEPTION 'Journal must have balanced, non-zero debits and credits'; END IF; RETURN NULL; END; $$;
CREATE CONSTRAINT TRIGGER journal_balance_check AFTER INSERT ON public.journal_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_journal_balance();

CREATE FUNCTION public.initialise_books(p_org uuid,p_entity uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE fy_start date; fy_end date; fy_id uuid; month_index integer;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 PERFORM 1 FROM public.legal_entities WHERE organisation_id=p_org AND id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Legal entity not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.books_settings WHERE legal_entity_id=p_entity) THEN RETURN; END IF;
 INSERT INTO public.books_settings(organisation_id,legal_entity_id) VALUES(p_org,p_entity);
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
 fy_start:=make_date(EXTRACT(year FROM CURRENT_DATE)::integer,1,1); fy_end:=(fy_start+interval '1 year -1 day')::date;
 INSERT INTO public.financial_years(organisation_id,legal_entity_id,name,starts_on,ends_on) VALUES(p_org,p_entity,'FY'||EXTRACT(year FROM fy_start)::text,fy_start,fy_end) RETURNING id INTO fy_id;
 FOR month_index IN 0..11 LOOP
  INSERT INTO public.accounting_periods(organisation_id,legal_entity_id,financial_year_id,starts_on,ends_on) VALUES(p_org,p_entity,fy_id,(fy_start+(month_index||' months')::interval)::date,(fy_start+((month_index+1)||' months')::interval-interval '1 day')::date);
 END LOOP;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_setup',p_entity,'insert');
END; $$;

CREATE FUNCTION public.save_books_settings(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 IF coalesce((p_payload->>'taxRegistered')::boolean,false) AND length(trim(coalesce(p_payload->>'taxRegistrationNumber','')))=0 THEN RAISE EXCEPTION 'Enter the tax registration number before enabling VAT'; END IF;
 UPDATE public.books_settings SET invoice_prefix=p_payload->>'invoicePrefix',payment_terms_days=(p_payload->>'paymentTermsDays')::integer,tax_registered=coalesce((p_payload->>'taxRegistered')::boolean,false),tax_registration_number=coalesce(p_payload->>'taxRegistrationNumber',''),updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Set up Books for this legal entity first'; END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_settings',p_entity,'update');
END; $$;

CREATE FUNCTION public.create_books_account(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE result uuid; BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 INSERT INTO public.chart_of_accounts(organisation_id,legal_entity_id,code,name,account_type,parent_id) VALUES(p_org,p_entity,upper(trim(p_payload->>'code')),trim(p_payload->>'name'),p_payload->>'accountType',nullif(p_payload->>'parentId','')::uuid) RETURNING id INTO result;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_account',result,'insert'); RETURN result;
END; $$;

CREATE FUNCTION public.save_books_tax_rate(p_org uuid,p_entity uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE result uuid; BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 INSERT INTO public.books_tax_rates(organisation_id,legal_entity_id,code,name,rate,effective_from,effective_to) VALUES(p_org,p_entity,upper(trim(p_payload->>'code')),trim(p_payload->>'name'),(p_payload->>'rate')::numeric,(p_payload->>'effectiveFrom')::date,nullif(p_payload->>'effectiveTo','')::date) RETURNING id INTO result;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'books_tax_rate',result,'insert'); RETURN result;
END; $$;

CREATE FUNCTION public.save_business_party(p_org uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE result uuid; BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.manage') THEN RAISE EXCEPTION 'You need Books management permission'; END IF;
 IF p_id IS NULL THEN
  INSERT INTO public.business_parties(organisation_id,name,kind,email,telephone,tax_id,billing_address) VALUES(p_org,trim(p_payload->>'name'),coalesce(nullif(p_payload->>'kind',''),'customer'),coalesce(p_payload->>'email',''),coalesce(p_payload->>'telephone',''),coalesce(p_payload->>'taxId',''),coalesce(p_payload->>'billingAddress','')) RETURNING id INTO result;
 ELSE
  UPDATE public.business_parties SET name=trim(p_payload->>'name'),kind=coalesce(nullif(p_payload->>'kind',''),'customer'),email=coalesce(p_payload->>'email',''),telephone=coalesce(p_payload->>'telephone',''),tax_id=coalesce(p_payload->>'taxId',''),billing_address=coalesce(p_payload->>'billingAddress',''),updated_at=now() WHERE organisation_id=p_org AND id=p_id RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'Customer not found'; END IF;
 END IF;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'business_party',result,CASE WHEN p_id IS NULL THEN 'insert' ELSE 'update' END); RETURN result;
END; $$;

CREATE FUNCTION public.save_invoice(p_org uuid,p_entity uuid,p_id uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 UPDATE public.invoices SET subtotal=subtotal,discount_total=discounts,tax_total=taxes,total=grand_total,updated_at=now() WHERE id=result;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'invoice',result,CASE WHEN p_id IS NULL THEN 'insert' ELSE 'update' END); RETURN result;
END; $$;

CREATE FUNCTION public.post_invoice(p_org uuid,p_entity uuid,p_invoice uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.invoices; ar uuid; vat uuid; line record; journal uuid:=gen_random_uuid(); invoice_no text; next_no integer; prefix text;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.post') THEN RAISE EXCEPTION 'You need Books posting permission'; END IF;
 SELECT * INTO inv FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_invoice FOR UPDATE;
 IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice not found'; END IF;
 IF inv.status='issued' THEN RETURN inv.id; END IF;
 IF inv.status<>'draft' THEN RAISE EXCEPTION 'Only a draft invoice can be posted'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.accounting_periods WHERE organisation_id=p_org AND legal_entity_id=p_entity AND inv.issue_date BETWEEN starts_on AND ends_on AND status='open') THEN RAISE EXCEPTION 'The invoice date is outside an open accounting period'; END IF;
 IF inv.total<=0 OR (SELECT count(*) FROM public.invoice_lines WHERE invoice_id=inv.id)=0 THEN RAISE EXCEPTION 'An invoice needs a positive balanced line total'; END IF;
 SELECT id INTO ar FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_receivable' AND active;
 SELECT id INTO vat FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='output_vat' AND active;
 SELECT next_invoice_number,invoice_prefix INTO next_no,prefix FROM public.books_settings WHERE organisation_id=p_org AND legal_entity_id=p_entity FOR UPDATE;
 invoice_no:=prefix||lpad(next_no::text,5,'0');
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||upper(substr(replace(journal::text,'-',''),1,10)),inv.issue_date,'Customer invoice '||invoice_no,'invoice',inv.id,'invoice:'||inv.id::text,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,ar,inv.total,'Accounts receivable');
 FOR line IN SELECT revenue_account_id,sum(net_amount) AS amount FROM public.invoice_lines WHERE invoice_id=inv.id GROUP BY revenue_account_id LOOP
  INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) VALUES(p_org,p_entity,journal,line.revenue_account_id,line.amount,'Invoice revenue');
 END LOOP;
 IF inv.tax_total>0 THEN INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) VALUES(p_org,p_entity,journal,vat,inv.tax_total,'Output VAT'); END IF;
 UPDATE public.books_settings SET next_invoice_number=next_invoice_number+1,updated_at=now() WHERE organisation_id=p_org AND legal_entity_id=p_entity;
 UPDATE public.invoices SET invoice_number=invoice_no,status='issued',journal_entry_id=journal,posted_by=auth.uid(),posted_at=now(),updated_at=now() WHERE id=inv.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'invoice',inv.id,'post'); RETURN inv.id;
END; $$;

CREATE FUNCTION public.record_customer_receipt(p_org uuid,p_entity uuid,p_invoice uuid,p_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.invoices; payment uuid; journal uuid:=gen_random_uuid(); amount numeric; payment_date date; account uuid; key text;
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.post') THEN RAISE EXCEPTION 'You need Books posting permission'; END IF;
 key:=trim(p_payload->>'idempotencyKey');
 IF length(key)<8 OR length(key)>100 THEN RAISE EXCEPTION 'A valid receipt key is required'; END IF;
 SELECT id INTO payment FROM public.payments WHERE organisation_id=p_org AND legal_entity_id=p_entity AND idempotency_key=key;
 IF payment IS NOT NULL THEN RETURN payment; END IF;
 SELECT * INTO inv FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_invoice FOR UPDATE;
 IF inv.id IS NULL OR inv.status<>'issued' THEN RAISE EXCEPTION 'An issued invoice is required'; END IF;
 amount:=(p_payload->>'amount')::numeric; payment_date:=(p_payload->>'paymentDate')::date; account:=(p_payload->>'depositAccountId')::uuid;
 IF amount<=0 OR amount>inv.total-inv.amount_paid THEN RAISE EXCEPTION 'Receipt must be positive and no more than the outstanding balance'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.accounting_periods WHERE organisation_id=p_org AND legal_entity_id=p_entity AND payment_date BETWEEN starts_on AND ends_on AND status='open') THEN RAISE EXCEPTION 'The receipt date is outside an open accounting period'; END IF;
 PERFORM 1 FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=account AND active AND system_key IN('bank','cash','mobile_money');
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active bank, cash or mobile money account'; END IF;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||upper(substr(replace(journal::text,'-',''),1,10)),payment_date,'Receipt for '||inv.invoice_number,'receipt',inv.id,'receipt:'||key,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,description) VALUES(p_org,p_entity,journal,account,amount,'Customer receipt');
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,credit,description) SELECT p_org,p_entity,journal,id,amount,'Accounts receivable' FROM public.chart_of_accounts WHERE organisation_id=p_org AND legal_entity_id=p_entity AND system_key='accounts_receivable';
 INSERT INTO public.payments(organisation_id,legal_entity_id,customer_id,payment_date,amount,currency,deposit_account_id,reference,idempotency_key,journal_entry_id,created_by) VALUES(p_org,p_entity,inv.customer_id,payment_date,amount,inv.currency,account,coalesce(p_payload->>'reference',''),key,journal,auth.uid()) RETURNING id INTO payment;
 INSERT INTO public.payment_allocations(organisation_id,legal_entity_id,payment_id,invoice_id,amount) VALUES(p_org,p_entity,payment,inv.id,amount);
 UPDATE public.invoices SET amount_paid=amount_paid+amount,payment_status=CASE WHEN amount_paid+amount=total THEN 'paid' ELSE 'partially_paid' END,updated_at=now() WHERE id=inv.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'customer_receipt',payment,'post'); RETURN payment;
END; $$;

CREATE FUNCTION public.reverse_invoice(p_org uuid,p_entity uuid,p_invoice uuid,p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.invoices; journal uuid:=gen_random_uuid();
BEGIN
 PERFORM 1 FROM public.organisations WHERE id=p_org FOR UPDATE;
 IF NOT public.has_organisation_permission(p_org,'books.post') THEN RAISE EXCEPTION 'You need Books posting permission'; END IF;
 IF length(trim(p_reason))<5 THEN RAISE EXCEPTION 'Give a reason for the reversal'; END IF;
 SELECT * INTO inv FROM public.invoices WHERE organisation_id=p_org AND legal_entity_id=p_entity AND id=p_invoice FOR UPDATE;
 IF inv.id IS NULL OR inv.status<>'issued' OR inv.amount_paid>0 THEN RAISE EXCEPTION 'Only an unpaid issued invoice can be reversed'; END IF;
 INSERT INTO public.journal_entries(id,organisation_id,legal_entity_id,reference,entry_date,memo,source_type,source_id,idempotency_key,posted_by) VALUES(journal,p_org,p_entity,'JE-'||upper(substr(replace(journal::text,'-',''),1,10)),CURRENT_DATE,'Reversal of '||inv.invoice_number||': '||trim(p_reason),'invoice_reversal',inv.id,'invoice-reversal:'||inv.id::text,auth.uid());
 INSERT INTO public.journal_entry_lines(organisation_id,legal_entity_id,journal_entry_id,account_id,debit,credit,description) SELECT p_org,p_entity,journal,account_id,credit,debit,'Reversal: '||description FROM public.journal_entry_lines WHERE journal_entry_id=inv.journal_entry_id;
 UPDATE public.invoices SET status='void',updated_at=now() WHERE id=inv.id;
 INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action) VALUES(p_org,auth.uid(),'invoice',inv.id,'reverse'); RETURN journal;
END; $$;

CREATE FUNCTION public.get_books_report(p_org uuid,p_entity uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; BEGIN
 IF NOT public.has_organisation_permission(p_org,'books.view') THEN RAISE EXCEPTION 'You need Books view permission'; END IF;
 SELECT jsonb_build_object(
 'metrics',(SELECT jsonb_build_object(
  'revenue',coalesce(sum(CASE WHEN a.account_type IN('revenue','other_income') THEN l.credit-l.debit ELSE 0 END),0),
  'expenses',coalesce(sum(CASE WHEN a.account_type IN('cost_of_sales','operating_expense','other_expense') THEN l.debit-l.credit ELSE 0 END),0),
  'cash',coalesce(sum(CASE WHEN a.system_key IN('bank','cash','mobile_money') THEN l.debit-l.credit ELSE 0 END),0),
  'receivables',coalesce(sum(CASE WHEN a.system_key='accounts_receivable' THEN l.debit-l.credit ELSE 0 END),0),
  'payables',coalesce(sum(CASE WHEN a.system_key='accounts_payable' THEN l.credit-l.debit ELSE 0 END),0))
  FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to),
 'trialBalance',(SELECT coalesce(jsonb_agg(jsonb_build_object('accountId',a.id,'code',a.code,'name',a.name,'accountType',a.account_type,'debit',sums.debit,'credit',sums.credit,'balance',sums.debit-sums.credit) ORDER BY a.code),'[]'::jsonb) FROM public.chart_of_accounts a JOIN (SELECT l.account_id,sum(l.debit) debit,sum(l.credit) credit FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to GROUP BY l.account_id) sums ON sums.account_id=a.id WHERE a.organisation_id=p_org AND a.legal_entity_id=p_entity),
 'ledger',(SELECT coalesce(jsonb_agg(row_data ORDER BY entry_date DESC,reference DESC),'[]'::jsonb) FROM (SELECT jsonb_build_object('id',l.id,'entryDate',j.entry_date,'reference',j.reference,'memo',j.memo,'accountCode',a.code,'accountName',a.name,'debit',l.debit,'credit',l.credit) AS row_data,j.entry_date,j.reference FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.journal_entry_id JOIN public.chart_of_accounts a ON a.id=l.account_id WHERE j.organisation_id=p_org AND j.legal_entity_id=p_entity AND j.entry_date BETWEEN p_from AND p_to ORDER BY j.entry_date DESC,j.reference DESC,l.id LIMIT 100) rows)
 ) INTO result; RETURN result;
END; $$;

REVOKE ALL ON FUNCTION public.protect_posted_accounting(),public.check_journal_balance() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.initialise_books(uuid,uuid),public.save_books_settings(uuid,uuid,jsonb),public.create_books_account(uuid,uuid,jsonb),public.save_books_tax_rate(uuid,uuid,jsonb),public.save_business_party(uuid,uuid,jsonb),public.save_invoice(uuid,uuid,uuid,jsonb),public.post_invoice(uuid,uuid,uuid),public.record_customer_receipt(uuid,uuid,uuid,jsonb),public.reverse_invoice(uuid,uuid,uuid,text),public.get_books_report(uuid,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.initialise_books(uuid,uuid),public.save_books_settings(uuid,uuid,jsonb),public.create_books_account(uuid,uuid,jsonb),public.save_books_tax_rate(uuid,uuid,jsonb),public.save_business_party(uuid,uuid,jsonb),public.save_invoice(uuid,uuid,uuid,jsonb),public.post_invoice(uuid,uuid,uuid),public.record_customer_receipt(uuid,uuid,uuid,jsonb),public.reverse_invoice(uuid,uuid,uuid,text),public.get_books_report(uuid,uuid,date,date) TO authenticated;
COMMENT ON TABLE public.journal_entries IS 'Posted double-entry accounting. Immutable; corrections use authorised reversal journals.';
COMMENT ON TABLE public.business_parties IS 'Shared party directory for Books and future CRM/Campaigns domains.';