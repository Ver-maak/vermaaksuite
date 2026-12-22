DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.save_supplier_bill(uuid,uuid,uuid,jsonb)'::regprocedure) INTO definition;
 definition:=regexp_replace(definition,'\mpayload\M','v_payload','g'); EXECUTE definition;
 SELECT pg_get_functiondef('public.save_purchase_order(uuid,uuid,jsonb)'::regprocedure) INTO definition;
 definition:=replace(definition,'payload->','save_purchase_order.payload->');
 definition:=replace(definition,',payload,(save_purchase_order.payload',',save_purchase_order.payload,(save_purchase_order.payload'); EXECUTE definition;
END $$;