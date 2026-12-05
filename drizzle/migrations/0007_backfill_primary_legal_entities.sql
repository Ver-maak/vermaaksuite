INSERT INTO public.legal_entities(organisation_id,name,functional_currency)
SELECT o.id,o.name,o.default_currency FROM public.organisations o
WHERE NOT EXISTS(SELECT 1 FROM public.legal_entities e WHERE e.organisation_id=o.id);