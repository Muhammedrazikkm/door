-- NestDoor Migration 0011: Ensure PostgreSQL schema, table, sequence, and function GRANTs for PostgREST (RLS remains enforced on every table)

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Table privileges for authenticated users (all tables enforce Row Level Security)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- Narrow public RPC privileges for unauthenticated QR portal & invitation link preview
GRANT EXECUTE ON FUNCTION public.resolve_public_qr(text) TO anon;
GRANT EXECUTE ON FUNCTION public.validate_member_invitation(text) TO anon;

-- Ensure any future tables/sequences created in public also inherit authenticated privileges
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
