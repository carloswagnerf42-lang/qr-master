-- Habilita Row Level Security (Default Deny: sem policies públicas) nas tabelas backend-only
-- criadas após a remediação RLS inicial (Session, QRCodeCreationUsage, RefundRequest).
-- O acesso exclusivo do backend via Prisma (role postgres com bypassrls) permanece inalterado;
-- roles anon e authenticated permanecem sem acesso nem concessões diretas.

ALTER TABLE "public"."Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."QRCodeCreationUsage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RefundRequest" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."Session" FROM anon, authenticated;
REVOKE ALL ON TABLE "public"."QRCodeCreationUsage" FROM anon, authenticated;
REVOKE ALL ON TABLE "public"."RefundRequest" FROM anon, authenticated;
