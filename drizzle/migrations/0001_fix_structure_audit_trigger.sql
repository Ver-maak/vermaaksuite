CREATE OR REPLACE FUNCTION public.record_structure_audit()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE r jsonb := to_jsonb(NEW); BEGIN
INSERT INTO public.audit_logs(organisation_id,actor_id,record_type,record_id,action)
VALUES(CASE WHEN TG_TABLE_NAME='organisations' THEN NEW.id ELSE (r->>'organisation_id')::uuid END,auth.uid(),TG_TABLE_NAME,NEW.id,lower(TG_OP));
RETURN NEW; END; $function$;