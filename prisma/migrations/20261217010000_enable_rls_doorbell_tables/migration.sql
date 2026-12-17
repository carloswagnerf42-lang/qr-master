-- Habilita Row Level Security (Default Deny: sem policies públicas) nas tabelas backend-only
-- da Campainha Inteligente (Doorbell, DoorbellResident, DoorbellDevice, DoorbellCall).
-- O acesso exclusivo do backend via Prisma (role postgres com bypassrls) permanece inalterado;
-- roles anon e authenticated (quando presentes no Supabase) permanecem sem acesso nem concessões diretas.

ALTER TABLE "public"."Doorbell" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DoorbellResident" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DoorbellDevice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."DoorbellCall" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "public"."Doorbell" FROM anon;
    REVOKE ALL ON TABLE "public"."DoorbellResident" FROM anon;
    REVOKE ALL ON TABLE "public"."DoorbellDevice" FROM anon;
    REVOKE ALL ON TABLE "public"."DoorbellCall" FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "public"."Doorbell" FROM authenticated;
    REVOKE ALL ON TABLE "public"."DoorbellResident" FROM authenticated;
    REVOKE ALL ON TABLE "public"."DoorbellDevice" FROM authenticated;
    REVOKE ALL ON TABLE "public"."DoorbellCall" FROM authenticated;
  END IF;
END $$;
