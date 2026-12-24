DO $do$ DECLARE v_t text; BEGIN
 FOREACH v_t IN ARRAY ARRAY['staff_members','staff_audit_log','user_access','organisation_plans','organisation_kyc_reviews','organisation_app_access','announcements','system_events','support_access_grants','app_catalogue','support_messages',
  'journal_tags','journal_reversals','document_settlements','books_credits','manual_journals','books_approval_rules','books_approvals','quotations','recurring_documents','books_expenses','books_attachments','period_events','withholding_tax_records','books_budgets'] LOOP
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',v_t);
 END LOOP;
 FOREACH v_t IN ARRAY ARRAY['app_catalogue','support_messages','journal_tags','journal_reversals','document_settlements','books_credits','manual_journals','books_approval_rules','books_approvals','quotations','recurring_documents','books_expenses','books_attachments','period_events','withholding_tax_records','books_budgets'] LOOP
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',v_t);
 END LOOP;
END $do$;