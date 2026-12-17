#!/usr/bin/env bash
# Read-only Contabo audit. Never asks for or prints credentials. No migrations.
set -euo pipefail
umask 077
command -v docker >/dev/null || { echo 'BLOCKED: docker not found'; exit 1; }
target="${1:-}"
if [[ -z "$target" ]]; then
 mapfile -t match < <(docker ps --filter 'label=com.docker.compose.service=db' --format '{{.Names}}')
 if [[ ${#match[@]} != 1 ]]; then
   echo "BLOCKED: specify the actual self-hosted Supabase DB container name as argument."
   docker ps --filter 'label=com.docker.compose.service=db' --format '{{.Names}}'; exit 1
 fi
 target="${match[0]}"
fi
[[ "$target" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo 'Invalid container name'; exit 1; }
docker inspect -f '{{.State.Running}}' "$target" | grep -qx true || { echo 'BLOCKED: target container not running'; exit 1; }
out="PSD_Developer_Services_Preflight_R1_$(date -u +%Y%m%dT%H%M%SZ).txt"
docker exec -i "$target" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -P pager=off > "$out" <<'SQL'
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='15s';
SELECT current_database(), version();
SELECT rolname,rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','postgres');
SELECT table_schema,table_name,column_name,data_type FROM information_schema.columns
WHERE (table_schema='auth' AND table_name='users' AND column_name IN ('id','email','email_confirmed_at'))
OR (table_schema='public' AND table_name='profiles' AND column_name IN ('id','is_admin'))
ORDER BY table_schema,table_name,column_name;
SELECT n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname='profiles') OR n.nspname='psd_calendar_api_private' ORDER BY 1,2;
SELECT grantee,privilege_type FROM information_schema.table_privileges WHERE table_schema='public' AND table_name='profiles' AND grantee IN ('anon','authenticated','PUBLIC') ORDER BY 1,2;
SELECT grantee,column_name,privilege_type FROM information_schema.column_privileges WHERE table_schema='public' AND table_name='profiles' AND column_name='is_admin' AND grantee IN ('anon','authenticated','PUBLIC') ORDER BY 1,3;
SELECT polname,polcmd,polpermissive,pg_get_expr(polqual,polrelid) AS using_expr,pg_get_expr(polwithcheck,polrelid) AS check_expr FROM pg_policy WHERE polrelid=to_regclass('public.profiles') ORDER BY polname;
SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) AS args,p.prosecdef,p.proconfig,p.proacl FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE (n.nspname='auth' AND p.proname='uid') OR n.nspname='psd_calendar_api_private' OR (n.nspname='public' AND (p.proname LIKE 'psd_api_%' OR p.proname LIKE 'psd_developer_%')) ORDER BY 1,2,3;
SELECT to_regnamespace('psd_calendar_api_private') IS NOT NULL AS candidate_schema_present;
SELECT 'READ_ONLY_PREFLIGHT_COMPLETE; manual security and deployment review required' AS result;
ROLLBACK;
SQL
printf 'Audit written: %s\n' "$out"
