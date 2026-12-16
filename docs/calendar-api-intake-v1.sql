-- PSD Calendar API intake V1: candidate only; DO NOT apply automatically.
-- Run only on self-hosted Contabo after owner/RLS, privacy and rollback preflight.
-- No data-serving endpoint or API keys; verified=false and open=false by default.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE SCHEMA psd_calendar_api_private;
REVOKE ALL ON SCHEMA psd_calendar_api_private FROM PUBLIC, anon, authenticated;
CREATE TABLE psd_calendar_api_private.intake (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 verified boolean NOT NULL DEFAULT false,
 open boolean NOT NULL DEFAULT false CHECK (NOT open OR verified)
);
INSERT INTO psd_calendar_api_private.intake DEFAULT VALUES;
CREATE TABLE psd_calendar_api_private.applications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 email text NOT NULL,
 contact_email text CHECK(contact_email IS NULL OR (length(contact_email)<=254 AND contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')),
 full_name text NOT NULL CHECK(length(full_name) BETWEEN 2 AND 120),
 country text NOT NULL CHECK(length(country) BETWEEN 1 AND 80),
 organization text NOT NULL CHECK(length(organization)<=150),
 website text NOT NULL CHECK(length(website)<=300),
 use_type text NOT NULL CHECK(use_type IN ('personal','research','commercial')),
 daily_requests integer NOT NULL CHECK(daily_requests BETWEEN 1 AND 1000000),
 purpose text NOT NULL CHECK(length(purpose) BETWEEN 20 AND 2000),
 terms_version text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 review_note text CHECK(length(review_note)<=1000),
 reviewed_at timestamptz,
 reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX one_active_application ON psd_calendar_api_private.applications(user_id) WHERE status IN ('pending','approved');
CREATE INDEX application_history ON psd_calendar_api_private.applications(user_id,created_at DESC);
CREATE TABLE psd_calendar_api_private.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 application_id bigint REFERENCES psd_calendar_api_private.applications(id) ON DELETE SET NULL,
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE psd_calendar_api_private.intake ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA psd_calendar_api_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA psd_calendar_api_private FROM PUBLIC,anon,authenticated;

CREATE FUNCTION psd_calendar_api_private.require_owner() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=u AND p.is_admin IS TRUE)
 THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE='42501'; END IF;
 RETURN u;
END $$;
REVOKE ALL ON FUNCTION psd_calendar_api_private.require_owner() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.psd_api_intake_status_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid(); opened boolean; a jsonb;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users x WHERE x.id=u AND x.email_confirmed_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 SELECT i.open AND i.verified INTO opened FROM psd_calendar_api_private.intake i WHERE singleton;
 SELECT jsonb_build_object('status',status,'created_at',created_at,'review_note',review_note) INTO a
 FROM psd_calendar_api_private.applications WHERE user_id=u ORDER BY created_at DESC,id DESC LIMIT 1;
 RETURN jsonb_build_object('open',coalesce(opened,false),'application',a);
END $$;

CREATE FUNCTION public.psd_api_apply_v1(p_full_name text,p_country text,p_organization text,p_website text,p_use_type text,p_daily_requests integer,p_purpose text,p_accepted boolean,p_terms_version text,p_contact_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid(); e text; inserted_id bigint; opened boolean;
BEGIN
 SELECT email INTO e FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL;
 IF u IS NULL OR e IS NULL THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 SELECT i.open AND i.verified INTO opened FROM psd_calendar_api_private.intake i WHERE singleton FOR SHARE;
 IF opened IS DISTINCT FROM true THEN RAISE EXCEPTION 'Intake closed' USING ERRCODE='42501'; END IF;
 IF p_accepted IS DISTINCT FROM true OR p_terms_version IS DISTINCT FROM '2026-12-15' THEN RAISE EXCEPTION 'Terms acceptance required'; END IF;
 IF p_contact_email IS NOT NULL AND btrim(p_contact_email)<>'' AND (length(btrim(p_contact_email))>254 OR btrim(p_contact_email)!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') THEN RAISE EXCEPTION 'Invalid contact email'; END IF;
 IF p_website IS NOT NULL AND btrim(p_website)<>'' AND btrim(p_website)!~* '^https?://[^[:space:]]+$' THEN RAISE EXCEPTION 'Invalid website'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text,82761));
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.applications WHERE user_id=u AND (status IN ('pending','approved') OR created_at>now()-interval '24 hours')) THEN RAISE EXCEPTION 'Application already exists or retry limit reached'; END IF;
 INSERT INTO psd_calendar_api_private.applications(user_id,email,contact_email,full_name,country,organization,website,use_type,daily_requests,purpose,terms_version)
 VALUES(u,e,nullif(btrim(p_contact_email),''),btrim(p_full_name),btrim(p_country),coalesce(btrim(p_organization),''),coalesce(btrim(p_website),''),p_use_type,p_daily_requests,btrim(p_purpose),p_terms_version) RETURNING id INTO inserted_id;
 RETURN jsonb_build_object('id',inserted_id,'status','pending');
END $$;

CREATE FUNCTION public.psd_api_admin_list_v1() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE opened boolean; a jsonb;
BEGIN
 PERFORM psd_calendar_api_private.require_owner();
 SELECT i.open AND i.verified INTO opened FROM psd_calendar_api_private.intake i WHERE singleton;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY (x.status='pending') DESC,x.created_at DESC,x.id DESC),'[]'::jsonb) INTO a
 FROM (SELECT id,email,contact_email,full_name,country,organization,website,use_type,daily_requests,purpose,created_at,status,review_note
 FROM psd_calendar_api_private.applications ORDER BY (status='pending') DESC,created_at DESC,id DESC LIMIT 200) x;
 RETURN jsonb_build_object('open',coalesce(opened,false),'applications',a);
END $$;

CREATE FUNCTION public.psd_api_admin_review_v1(p_id bigint,p_decision text,p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR length(coalesce(p_note,''))>1000 THEN RAISE EXCEPTION 'Invalid review'; END IF;
 UPDATE psd_calendar_api_private.applications SET status=p_decision,review_note=coalesce(p_note,''),reviewed_at=now(),reviewed_by=u WHERE id=p_id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Pending application not found'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,application_id,action) VALUES(u,p_id,p_decision);
 RETURN jsonb_build_object('status',p_decision,'key_issued',false);
END $$;

CREATE FUNCTION public.psd_api_admin_set_intake_v1(p_open boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_open IS NULL THEN RAISE EXCEPTION 'Invalid setting'; END IF;
 UPDATE psd_calendar_api_private.intake SET open=p_open WHERE singleton AND (NOT p_open OR verified);
 IF NOT FOUND THEN RAISE EXCEPTION 'Server verification required before opening intake'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,action) VALUES(u,CASE WHEN p_open THEN 'intake_open' ELSE 'intake_closed' END);
 RETURN jsonb_build_object('open',p_open);
END $$;

REVOKE ALL ON FUNCTION public.psd_api_intake_status_v1() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.psd_api_apply_v1(text,text,text,text,text,integer,text,boolean,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.psd_api_admin_list_v1() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.psd_api_admin_review_v1(bigint,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.psd_api_admin_set_intake_v1(boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_intake_status_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_apply_v1(text,text,text,text,text,integer,text,boolean,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_list_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_review_v1(bigint,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_set_intake_v1(boolean) TO authenticated;
COMMIT;
