-- Anotações livres podem existir sem vínculo com uma empresa.
ALTER TABLE public.company_notes
  ALTER COLUMN company DROP NOT NULL;
