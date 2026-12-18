-- R6 STAGING CANDIDATE ONLY. Fresh installation; do not run on production.
-- Requires preflight verification of profiles.is_admin protection, auth.uid(),
-- function owner/default grants, schema exposure, and pg_catalog.sha256.
-- If V1 exists, reconcile separately. Never DROP or replace existing objects.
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
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users a ON a.id=p.id WHERE p.id=u AND p.is_admin IS TRUE AND a.email_confirmed_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE='42501'; END IF;
 RETURN u;
END $$;
REVOKE ALL ON FUNCTION psd_calendar_api_private.require_owner() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION psd_calendar_api_private.psd_api_intake_status_v1() RETURNS jsonb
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

CREATE FUNCTION psd_calendar_api_private.psd_api_apply_v1(p_full_name text,p_country text,p_organization text,p_website text,p_use_type text,p_daily_requests integer,p_purpose text,p_accepted boolean,p_terms_version text,p_contact_email text) RETURNS jsonb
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

CREATE FUNCTION psd_calendar_api_private.psd_api_admin_list_v1() RETURNS jsonb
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

CREATE FUNCTION psd_calendar_api_private.psd_api_admin_review_v1(p_id bigint,p_decision text,p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') OR length(coalesce(p_note,''))>1000 THEN RAISE EXCEPTION 'Invalid review'; END IF;
 UPDATE psd_calendar_api_private.applications SET status=p_decision,review_note=coalesce(p_note,''),reviewed_at=now(),reviewed_by=u WHERE id=p_id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Pending application not found'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,application_id,action) VALUES(u,p_id,p_decision);
 RETURN jsonb_build_object('status',p_decision,'key_issued',false);
END $$;

CREATE FUNCTION psd_calendar_api_private.psd_api_admin_set_intake_v1(p_open boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_open IS NULL THEN RAISE EXCEPTION 'Invalid setting'; END IF;
 UPDATE psd_calendar_api_private.intake SET open=p_open WHERE singleton AND (NOT p_open OR verified);
 IF NOT FOUND THEN RAISE EXCEPTION 'Server verification required before opening intake'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,action) VALUES(u,CASE WHEN p_open THEN 'intake_open' ELSE 'intake_closed' END);
 RETURN jsonb_build_object('open',p_open);
END $$;


-- Separate release gates: operators must verify each before enabling.
CREATE TABLE psd_calendar_api_private.delivery (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 api_verified boolean NOT NULL DEFAULT false,
 api_open boolean NOT NULL DEFAULT false CHECK(NOT api_open OR api_verified),
 widget_verified boolean NOT NULL DEFAULT false,
 widget_open boolean NOT NULL DEFAULT false CHECK(NOT widget_open OR widget_verified)
);
INSERT INTO psd_calendar_api_private.delivery DEFAULT VALUES;

CREATE TABLE psd_calendar_api_private.api_keys (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 application_id bigint NOT NULL REFERENCES psd_calendar_api_private.applications(id) ON DELETE CASCADE,
 key_hash bytea NOT NULL UNIQUE CHECK(octet_length(key_hash)=32),
 key_hint text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 last_used_at timestamptz,
 daily_limit integer NOT NULL DEFAULT 1000 CHECK(daily_limit BETWEEN 1 AND 1000000),
 minute_limit integer NOT NULL DEFAULT 30 CHECK(minute_limit BETWEEN 1 AND 10000),
 day_bucket date,
 day_used integer NOT NULL DEFAULT 0 CHECK(day_used>=0),
 minute_bucket timestamptz,
 minute_used integer NOT NULL DEFAULT 0 CHECK(minute_used>=0)
);
-- Public embed identifier, NOT a secret or a customer API credential.
-- Embedding is restricted to the verified registered HTTPS origin by the gateway CSP.
CREATE TABLE psd_calendar_api_private.widgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 origin text NOT NULL CHECK(length(origin)<=253 AND origin ~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*$'),
 terms_version text NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','revoked')),
 UNIQUE(user_id,origin)
);
CREATE TABLE psd_calendar_api_private.service_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 action text NOT NULL,
 subject text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE psd_calendar_api_private.delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.widgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.service_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA psd_calendar_api_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA psd_calendar_api_private FROM PUBLIC,anon,authenticated;

CREATE FUNCTION psd_calendar_api_private.verified_user() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users a WHERE a.id=u AND a.email_confirmed_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 RETURN u;
END $$;

CREATE FUNCTION psd_calendar_api_private.psd_api_key_status_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user(); k jsonb; permitted boolean; opened boolean;
BEGIN
 SELECT api_open AND api_verified INTO opened FROM psd_calendar_api_private.delivery WHERE singleton;
 SELECT EXISTS(SELECT 1 FROM psd_calendar_api_private.applications a WHERE a.user_id=u AND a.status='approved') INTO permitted;
 SELECT jsonb_build_object('active',active,'hint',key_hint,'created_at',created_at,'daily_limit',daily_limit,'minute_limit',minute_limit,'last_used_at',last_used_at) INTO k
 FROM psd_calendar_api_private.api_keys WHERE user_id=u;
 RETURN jsonb_build_object('open',coalesce(opened,false),'approved',permitted,'key',k);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_api_key_issue_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user(); aid bigint; raw text; opened boolean;
BEGIN
 SELECT api_verified AND api_open INTO opened FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF opened IS DISTINCT FROM true THEN RAISE EXCEPTION 'API delivery closed' USING ERRCODE='42501'; END IF;
 SELECT id INTO aid FROM psd_calendar_api_private.applications WHERE user_id=u AND status='approved' FOR SHARE;
 IF aid IS NULL THEN RAISE EXCEPTION 'Approved application required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text,82762));
 -- Two cryptographically random UUIDv4 values provide ~244 random bits.
 -- Store only hash/hint. Never log or return the key after initial issuance.
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.api_keys WHERE user_id=u AND NOT active)
 THEN RAISE EXCEPTION 'Key suspended or revoked; contact PSD' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.api_keys WHERE user_id=u AND created_at>now()-interval '1 minute')
 THEN RAISE EXCEPTION 'Wait before rotating again'; END IF;
 raw:='psd_api_'||replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 INSERT INTO psd_calendar_api_private.api_keys(user_id,application_id,key_hash,key_hint)
 VALUES(u,aid,sha256(convert_to(raw,'UTF8')),right(raw,8))
 ON CONFLICT(user_id) DO UPDATE SET key_hash=EXCLUDED.key_hash,key_hint=EXCLUDED.key_hint,created_at=now()
 WHERE psd_calendar_api_private.api_keys.active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Key suspended or revoked; contact PSD' USING ERRCODE='42501'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'api_key_issued_or_rotated',u::text);
 RETURN jsonb_build_object('key',raw);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_api_key_revoke_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user();
BEGIN
 UPDATE psd_calendar_api_private.api_keys SET active=false,key_hash=sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')) WHERE user_id=u AND active;
 IF FOUND THEN INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'api_key_revoked',u::text); END IF;
 RETURN jsonb_build_object('active',false);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_api_admin_keys_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE opened boolean; verified boolean; a jsonb;
BEGIN
 PERFORM psd_calendar_api_private.require_owner();
 SELECT api_open,api_verified INTO opened,verified FROM psd_calendar_api_private.delivery WHERE singleton;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO a FROM
 (SELECT k.user_id,k.key_hint,k.active,k.daily_limit,k.minute_limit,k.day_used,k.last_used_at,a.email,a.full_name
 FROM psd_calendar_api_private.api_keys k JOIN psd_calendar_api_private.applications a ON a.id=k.application_id
 ORDER BY k.created_at DESC LIMIT 200) x;
 RETURN jsonb_build_object('open',opened,'verified',verified,'keys',a);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_api_admin_key_set_v2(p_user_id uuid,p_revoke boolean,p_daily integer,p_minute integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_revoke IS NULL OR p_daily IS NULL OR p_minute IS NULL OR p_daily NOT BETWEEN 1 AND 1000000 OR p_minute NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Invalid key setting'; END IF;
 UPDATE psd_calendar_api_private.api_keys SET daily_limit=p_daily,minute_limit=p_minute,
 active=CASE WHEN p_revoke THEN false ELSE active END,
 key_hash=CASE WHEN p_revoke THEN sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')) ELSE key_hash END
 WHERE user_id=p_user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Key not found'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,CASE WHEN p_revoke THEN 'api_key_revoked' ELSE 'api_limits_changed' END,p_user_id::text);
 RETURN jsonb_build_object('updated',true);
END $$;

CREATE FUNCTION psd_calendar_api_private.psd_api_admin_reinstate_v2(p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 UPDATE psd_calendar_api_private.api_keys k SET active=true,
 key_hash=sha256(convert_to(gen_random_uuid()::text||gen_random_uuid()::text,'UTF8')),
 key_hint='new key required',created_at=now()-interval '2 minutes'
 WHERE k.user_id=p_user_id AND NOT k.active AND EXISTS(SELECT 1 FROM psd_calendar_api_private.applications a JOIN auth.users x ON x.id=a.user_id WHERE a.id=k.application_id AND a.status='approved' AND x.email_confirmed_at IS NOT NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'Revoked approved key not found'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'api_key_reinstated',p_user_id::text);
 RETURN jsonb_build_object('updated',true);
END $$;

CREATE FUNCTION psd_calendar_api_private.psd_widget_status_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user(); opened boolean; a jsonb;
BEGIN
 SELECT widget_open AND widget_verified INTO opened FROM psd_calendar_api_private.delivery WHERE singleton;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.accepted_at DESC),'[]'::jsonb) INTO a
 FROM (SELECT id,origin,terms_version,accepted_at,status FROM psd_calendar_api_private.widgets WHERE user_id=u LIMIT 50) x;
 RETURN jsonb_build_object('open',coalesce(opened,false),'widgets',a);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_widget_register_v2(p_origin text,p_accepted boolean,p_terms_version text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user(); opened boolean; wid uuid;
BEGIN
 SELECT widget_open AND widget_verified INTO opened FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF opened IS DISTINCT FROM true OR p_accepted IS DISTINCT FROM true OR p_terms_version IS DISTINCT FROM '2026-12-15' THEN RAISE EXCEPTION 'Registration closed or consent required' USING ERRCODE='42501'; END IF;
 IF p_origin IS NULL OR length(p_origin)>253 OR p_origin !~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z][a-z0-9-]*$' OR p_origin LIKE '%..%' THEN RAISE EXCEPTION 'Valid HTTPS origin required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text,82763));
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.widgets WHERE user_id=u AND origin=p_origin AND status='suspended') THEN RAISE EXCEPTION 'Widget suspended' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM psd_calendar_api_private.widgets WHERE user_id=u AND origin=p_origin)
 AND (SELECT count(*) FROM psd_calendar_api_private.widgets WHERE user_id=u)>=50 THEN RAISE EXCEPTION 'Widget limit reached'; END IF;
 -- Rotate a revoked identifier on new consent; keep an active install stable.
 INSERT INTO psd_calendar_api_private.widgets(user_id,origin,terms_version) VALUES(u,p_origin,p_terms_version)
 ON CONFLICT(user_id,origin) DO UPDATE SET
 id=CASE WHEN psd_calendar_api_private.widgets.status='revoked' THEN gen_random_uuid() ELSE psd_calendar_api_private.widgets.id END,
 status='active',terms_version=EXCLUDED.terms_version,accepted_at=now()
 WHERE psd_calendar_api_private.widgets.status<>'suspended'
 RETURNING id INTO wid;
 IF wid IS NULL THEN RAISE EXCEPTION 'Widget suspended' USING ERRCODE='42501'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'widget_registered',wid::text);
 RETURN jsonb_build_object('id',wid,'origin',p_origin,'status','active','terms_version',p_terms_version);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_widget_revoke_v2(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.verified_user();
BEGIN
 UPDATE psd_calendar_api_private.widgets SET status='revoked' WHERE id=p_id AND user_id=u AND status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Active widget not found' USING ERRCODE='42501'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'widget_revoked',p_id::text);
 RETURN jsonb_build_object('status','revoked');
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_widget_admin_list_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE opened boolean; verified boolean; a jsonb;
BEGIN
 PERFORM psd_calendar_api_private.require_owner();
 SELECT widget_open,widget_verified INTO opened,verified FROM psd_calendar_api_private.delivery WHERE singleton;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO a FROM
 (SELECT w.id,w.origin,w.status,w.terms_version,w.accepted_at,u.email FROM psd_calendar_api_private.widgets w JOIN auth.users u ON w.user_id=u.id ORDER BY w.accepted_at DESC LIMIT 200) x;
 RETURN jsonb_build_object('open',opened,'verified',verified,'widgets',a);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_widget_admin_set_v2(p_id uuid,p_status text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_status IS NULL OR p_status NOT IN ('active','suspended') THEN RAISE EXCEPTION 'Invalid widget state'; END IF;
 UPDATE psd_calendar_api_private.widgets SET status=p_status WHERE id=p_id AND status<>'revoked';
 IF NOT FOUND THEN RAISE EXCEPTION 'Widget not found'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'widget_'||p_status,p_id::text);
 RETURN jsonb_build_object('status',p_status);
END $$;
CREATE FUNCTION psd_calendar_api_private.psd_developer_admin_set_delivery_v2(p_service text,p_open boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_open IS NULL OR p_service IS NULL OR p_service NOT IN ('api','widget') THEN RAISE EXCEPTION 'Invalid delivery setting'; END IF;
 IF p_service='api' THEN UPDATE psd_calendar_api_private.delivery SET api_open=p_open WHERE singleton AND (NOT p_open OR api_verified);
 ELSE UPDATE psd_calendar_api_private.delivery SET widget_open=p_open WHERE singleton AND (NOT p_open OR widget_verified); END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Operator verification required' USING ERRCODE='42501'; END IF;
 INSERT INTO psd_calendar_api_private.service_audit(actor_id,action,subject) VALUES(u,'delivery_'||p_open::text,p_service);
 RETURN jsonb_build_object('open',p_open);
END $$;

-- Only a separately provisioned, least-privilege gateway DB login may execute these.
-- NOT exposed as Supabase RPCs. Quota accounting happens before delivery.
CREATE FUNCTION psd_calendar_api_private.gateway_api_authorize(p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k psd_calendar_api_private.api_keys%ROWTYPE; opened boolean;
 now_utc timestamptz:=clock_timestamp(); today_utc date:=(now_utc AT TIME ZONE 'UTC')::date; minute_utc timestamptz:=date_trunc('minute',now_utc);
 day_count integer; minute_count integer;
BEGIN
 IF p_key IS NULL OR p_key !~ '^psd_api_[a-f0-9]{64}$' THEN RETURN jsonb_build_object('status',401); END IF;
 SELECT api_open AND api_verified INTO opened FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF opened IS DISTINCT FROM true THEN RETURN jsonb_build_object('status',503); END IF;
 SELECT * INTO k FROM psd_calendar_api_private.api_keys WHERE key_hash=sha256(convert_to(p_key,'UTF8')) AND active FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM auth.users a JOIN psd_calendar_api_private.applications x ON x.user_id=a.id WHERE a.id=k.user_id AND a.email_confirmed_at IS NOT NULL AND x.id=k.application_id AND x.status='approved') THEN RETURN jsonb_build_object('status',401); END IF;
 day_count:=CASE WHEN k.day_bucket=today_utc THEN k.day_used ELSE 0 END;
 minute_count:=CASE WHEN k.minute_bucket=minute_utc THEN k.minute_used ELSE 0 END;
 IF day_count>=k.daily_limit OR minute_count>=k.minute_limit THEN RETURN jsonb_build_object('status',429); END IF;
 UPDATE psd_calendar_api_private.api_keys SET day_bucket=today_utc,day_used=day_count+1,minute_bucket=minute_utc,minute_used=minute_count+1,last_used_at=now_utc WHERE user_id=k.user_id;
 RETURN jsonb_build_object('status',200);
END $$;
CREATE FUNCTION psd_calendar_api_private.gateway_widget_authorize(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE opened boolean; reg_origin text;
BEGIN
 SELECT widget_open AND widget_verified INTO opened FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF opened IS DISTINCT FROM true THEN RETURN jsonb_build_object('status',503); END IF;
 SELECT w.origin INTO reg_origin FROM psd_calendar_api_private.widgets w JOIN auth.users u ON w.user_id=u.id
 WHERE w.id=p_id AND w.status='active' AND w.terms_version='2026-12-15' AND u.email_confirmed_at IS NOT NULL;
 IF reg_origin IS NULL THEN RETURN jsonb_build_object('status',404); END IF;
 RETURN jsonb_build_object('status',200,'origin',reg_origin);
END $$;

-- Restrict all private routines, then grant only named application entrypoints.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA psd_calendar_api_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA psd_calendar_api_private TO authenticated;
CREATE FUNCTION public.psd_api_intake_status_v1() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_intake_status_v1() $$;
REVOKE ALL ON FUNCTION public.psd_api_intake_status_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_intake_status_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_intake_status_v1() TO authenticated;
CREATE FUNCTION public.psd_api_apply_v1(p_full_name text,p_country text,p_organization text,p_website text,p_use_type text,p_daily_requests integer,p_purpose text,p_accepted boolean,p_terms_version text,p_contact_email text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_apply_v1(p_full_name,p_country,p_organization,p_website,p_use_type,p_daily_requests,p_purpose,p_accepted,p_terms_version,p_contact_email) $$;
REVOKE ALL ON FUNCTION public.psd_api_apply_v1(text,text,text,text,text,integer,text,boolean,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_apply_v1(text,text,text,text,text,integer,text,boolean,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_apply_v1(text,text,text,text,text,integer,text,boolean,text,text) TO authenticated;
CREATE FUNCTION public.psd_api_admin_list_v1() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_list_v1() $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_list_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_list_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_list_v1() TO authenticated;
CREATE FUNCTION public.psd_api_admin_review_v1(p_id bigint,p_decision text,p_note text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_review_v1(p_id,p_decision,p_note) $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_review_v1(bigint,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_review_v1(bigint,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_review_v1(bigint,text,text) TO authenticated;
CREATE FUNCTION public.psd_api_admin_set_intake_v1(p_open boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_set_intake_v1(p_open) $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_set_intake_v1(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_set_intake_v1(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_set_intake_v1(boolean) TO authenticated;
CREATE FUNCTION public.psd_api_key_status_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_key_status_v2() $$;
REVOKE ALL ON FUNCTION public.psd_api_key_status_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_key_status_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_key_status_v2() TO authenticated;
CREATE FUNCTION public.psd_api_key_issue_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_key_issue_v2() $$;
REVOKE ALL ON FUNCTION public.psd_api_key_issue_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_key_issue_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_key_issue_v2() TO authenticated;
CREATE FUNCTION public.psd_api_key_revoke_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_key_revoke_v2() $$;
REVOKE ALL ON FUNCTION public.psd_api_key_revoke_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_key_revoke_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_key_revoke_v2() TO authenticated;
CREATE FUNCTION public.psd_api_admin_keys_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_keys_v2() $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_keys_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_keys_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_keys_v2() TO authenticated;
CREATE FUNCTION public.psd_api_admin_key_set_v2(p_user_id uuid,p_revoke boolean,p_daily integer,p_minute integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_key_set_v2(p_user_id,p_revoke,p_daily,p_minute) $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_key_set_v2(uuid,boolean,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_key_set_v2(uuid,boolean,integer,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_key_set_v2(uuid,boolean,integer,integer) TO authenticated;
CREATE FUNCTION public.psd_widget_status_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_widget_status_v2() $$;
REVOKE ALL ON FUNCTION public.psd_widget_status_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_widget_status_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_widget_status_v2() TO authenticated;
CREATE FUNCTION public.psd_widget_register_v2(p_origin text,p_accepted boolean,p_terms_version text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_widget_register_v2(p_origin,p_accepted,p_terms_version) $$;
REVOKE ALL ON FUNCTION public.psd_widget_register_v2(text,boolean,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_widget_register_v2(text,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_widget_register_v2(text,boolean,text) TO authenticated;
CREATE FUNCTION public.psd_widget_revoke_v2(p_id uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_widget_revoke_v2(p_id) $$;
REVOKE ALL ON FUNCTION public.psd_widget_revoke_v2(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_widget_revoke_v2(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_widget_revoke_v2(uuid) TO authenticated;
CREATE FUNCTION public.psd_widget_admin_list_v2() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_widget_admin_list_v2() $$;
REVOKE ALL ON FUNCTION public.psd_widget_admin_list_v2() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_widget_admin_list_v2() TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_widget_admin_list_v2() TO authenticated;
CREATE FUNCTION public.psd_widget_admin_set_v2(p_id uuid,p_status text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_widget_admin_set_v2(p_id,p_status) $$;
REVOKE ALL ON FUNCTION public.psd_widget_admin_set_v2(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_widget_admin_set_v2(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_widget_admin_set_v2(uuid,text) TO authenticated;
CREATE FUNCTION public.psd_developer_admin_set_delivery_v2(p_service text,p_open boolean) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_developer_admin_set_delivery_v2(p_service,p_open) $$;
REVOKE ALL ON FUNCTION public.psd_developer_admin_set_delivery_v2(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_developer_admin_set_delivery_v2(text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_developer_admin_set_delivery_v2(text,boolean) TO authenticated;
CREATE FUNCTION public.psd_api_admin_reinstate_v2(p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT psd_calendar_api_private.psd_api_admin_reinstate_v2(p_user_id) $$;
REVOKE ALL ON FUNCTION public.psd_api_admin_reinstate_v2(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION psd_calendar_api_private.psd_api_admin_reinstate_v2(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.psd_api_admin_reinstate_v2(uuid) TO authenticated;
-- Gateway grants are deliberately excluded: provision the dedicated login separately and never expose it via PostgREST.
COMMIT;
