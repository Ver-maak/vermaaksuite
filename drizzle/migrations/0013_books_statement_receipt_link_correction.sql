DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.get_books_party_statement(uuid,uuid,uuid,text,date,date)'::regprocedure) INTO definition;
 definition:=replace(definition,'WHERE p.id=j.source_id AND p.customer_id=p_party','WHERE p.journal_entry_id=j.id AND p.customer_id=p_party');
 EXECUTE definition;
END $$;