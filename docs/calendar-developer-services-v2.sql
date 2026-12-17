-- Candidate migration for the SELF-HOSTED CONTABO database only.
-- Apply after calendar-api-intake-v1.sql and its owner-authorization preflight.
-- All delivery gates default closed and require independent operator verification.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE psd_calendar_api_private.delivery (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 api_verified boolean NOT NULL DEFAULT false,
 api_enabled boolean NOT NULL DEFAULT false CHECK(NOT api_enabled OR api_verified),
 widget_verified boolean NOT NULL DEFAULT false,
 widget_enabled boolean NOT NULL DEFAULT false CHECK(NOT widget_enabled OR widget_verified)
);
INSERT INTO psd_calendar_api_private.delivery DEFAULT VALUES;
CREATE TABLE psd_calendar_api_private.entitlements (
 application_id bigint PRIMARY KEY REFERENCES psd_calendar_api_private.applications(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false,
 daily_limit integer NOT NULL CHECK(daily_limit BETWEEN 1 AND 1000000),
 minute_limit integer NOT NULL CHECK(minute_limit BETWEEN 1 AND 10000 AND minute_limit<=daily_limit),
 key_hash bytea UNIQUE CHECK(key_hash IS NULL OR octet_length(key_hash)=32),
 key_prefix text,
 rotated_at timestamptz,
 day_start date,
 day_count integer NOT NULL DEFAULT 0 CHECK(day_count>=0),
 minute_start timestamptz,
 minute_count integer NOT NULL DEFAULT 0 CHECK(minute_count>=0),
 last_used timestamptz,
 total_requests bigint NOT NULL DEFAULT 0 CHECK(total_requests>=0),
 denied_requests bigint NOT NULL DEFAULT 0 CHECK(denied_requests>=0),
 CHECK ((key_hash IS NULL)=(key_prefix IS NULL))
);
CREATE TABLE psd_calendar_api_private.widget_installs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 origin text NOT NULL CHECK(length(origin)<=253 AND origin ~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' AND origin LIKE '%.%'),
 terms_version text NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 enabled boolean NOT NULL DEFAULT true,
 loads bigint NOT NULL DEFAULT 0 CHECK(loads>=0),
 last_loaded timestamptz
);
CREATE INDEX widget_origin_idx ON psd_calendar_api_private.widget_installs(origin);
CREATE INDEX widget_recent_idx ON psd_calendar_api_private.widget_installs(accepted_at DESC);
CREATE TABLE psd_calendar_api_private.widget_blocks (
 origin text PRIMARY KEY,
 blocked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE psd_calendar_api_private.delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.widget_installs ENABLE ROW LEVEL SECURITY;
ALTER TABLE psd_calendar_api_private.widget_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON psd_calendar_api_private.delivery,psd_calendar_api_private.entitlements,psd_calendar_api_private.widget_installs,psd_calendar_api_private.widget_blocks FROM PUBLIC,anon,authenticated,service_role;

-- Return only metadata. A key or its hash never appears in a list or status call.
CREATE FUNCTION public.psd_developer_account_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid(); a jsonb; e jsonb; live boolean;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 SELECT api_enabled AND api_verified INTO live FROM psd_calendar_api_private.delivery WHERE singleton;
 SELECT jsonb_build_object('id',id,'status',status,'created_at',created_at,'review_note',review_note)
 INTO a FROM psd_calendar_api_private.applications WHERE user_id=u ORDER BY created_at DESC,id DESC LIMIT 1;
 SELECT jsonb_build_object('enabled',x.enabled,'daily_limit',x.daily_limit,'minute_limit',x.minute_limit,'key_prefix',x.key_prefix,'today_used',CASE WHEN x.day_start=(now() AT TIME ZONE 'UTC')::date THEN x.day_count ELSE 0 END,'last_used',x.last_used)
 INTO e FROM psd_calendar_api_private.entitlements x JOIN psd_calendar_api_private.applications p ON p.id=x.application_id WHERE p.user_id=u AND p.status='approved';
 RETURN jsonb_build_object('api_enabled',coalesce(live,false),'application',a,'entitlement',e);
END $$;

CREATE FUNCTION public.psd_developer_key_v2(p_action text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=auth.uid(); a bigint; e psd_calendar_api_private.entitlements%ROWTYPE; live boolean; k text;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('generate','revoke') THEN RAISE EXCEPTION 'Invalid action'; END IF;
 SELECT api_enabled AND api_verified INTO live FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 SELECT id INTO a FROM psd_calendar_api_private.applications WHERE user_id=u AND status='approved';
 SELECT * INTO e FROM psd_calendar_api_private.entitlements WHERE application_id=a FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved access required' USING ERRCODE='42501'; END IF;
 IF p_action='revoke' THEN
   UPDATE psd_calendar_api_private.entitlements SET key_hash=NULL,key_prefix=NULL WHERE application_id=a;
   INSERT INTO psd_calendar_api_private.audit(owner_id,application_id,action) VALUES(u,a,'user_key_revoked');
   RETURN jsonb_build_object('revoked',true);
 END IF;
 IF live IS DISTINCT FROM true OR NOT e.enabled THEN RAISE EXCEPTION 'API delivery disabled' USING ERRCODE='42501'; END IF;
 IF e.rotated_at>now()-interval '1 minute' THEN RAISE EXCEPTION 'Wait before rotating again'; END IF;
 k:='psd_live_'||replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 UPDATE psd_calendar_api_private.entitlements SET key_hash=sha256(convert_to(k,'UTF8')),key_prefix=left(k,17),rotated_at=now() WHERE application_id=a;
 INSERT INTO psd_calendar_api_private.audit(owner_id,application_id,action) VALUES(u,a,'user_key_generated');
 RETURN jsonb_build_object('key',k,'key_prefix',left(k,17));
END $$;

CREATE FUNCTION public.psd_developer_admin_v2() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cfg jsonb; api jsonb; widgets jsonb; blocks jsonb;
BEGIN
 PERFORM psd_calendar_api_private.require_owner();
 SELECT to_jsonb(d)-'singleton' INTO cfg FROM psd_calendar_api_private.delivery d WHERE singleton;
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id DESC),'[]'::jsonb) INTO api FROM (
 SELECT p.id,p.full_name,p.email,p.daily_requests,x.enabled,x.daily_limit,x.minute_limit,x.key_prefix,x.total_requests,x.denied_requests,x.last_used,
 CASE WHEN x.day_start=(now() AT TIME ZONE 'UTC')::date THEN x.day_count ELSE 0 END AS today_used
 FROM psd_calendar_api_private.applications p LEFT JOIN psd_calendar_api_private.entitlements x ON x.application_id=p.id WHERE p.status='approved' ORDER BY p.id DESC LIMIT 200) r;
 SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.accepted_at DESC),'[]'::jsonb) INTO widgets FROM (
 SELECT id,origin,terms_version,accepted_at,enabled,loads,last_loaded FROM psd_calendar_api_private.widget_installs ORDER BY accepted_at DESC LIMIT 200) w;
 SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.blocked_at DESC),'[]'::jsonb) INTO blocks FROM (SELECT origin,blocked_at FROM psd_calendar_api_private.widget_blocks ORDER BY blocked_at DESC LIMIT 200) b;
 RETURN jsonb_build_object('delivery',cfg,'api_accounts',api,'widgets',widgets,'blocked_origins',blocks);
END $$;
CREATE FUNCTION public.psd_developer_admin_switch_v2(p_service text,p_enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_enabled IS NULL OR p_service IS NULL OR p_service NOT IN ('api','widget') THEN RAISE EXCEPTION 'Invalid setting'; END IF;
 IF p_service='api' THEN
 UPDATE psd_calendar_api_private.delivery SET api_enabled=p_enabled WHERE singleton AND (NOT p_enabled OR api_verified);
 ELSE
 UPDATE psd_calendar_api_private.delivery SET widget_enabled=p_enabled WHERE singleton AND (NOT p_enabled OR widget_verified);
 END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Independent delivery verification required'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,action) VALUES(u,p_service||CASE WHEN p_enabled THEN '_enabled' ELSE '_disabled' END);
 RETURN jsonb_build_object('enabled',p_enabled);
END $$;
CREATE FUNCTION public.psd_developer_admin_access_v2(p_id bigint,p_enabled boolean,p_daily integer,p_minute integer,p_revoke boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_enabled IS NULL OR p_revoke IS NULL OR p_daily IS NULL OR p_minute IS NULL OR p_daily NOT BETWEEN 1 AND 1000000 OR p_minute NOT BETWEEN 1 AND least(10000,p_daily) THEN RAISE EXCEPTION 'Invalid limits'; END IF;
 IF NOT EXISTS(SELECT 1 FROM psd_calendar_api_private.applications WHERE id=p_id AND status='approved') THEN RAISE EXCEPTION 'Approved application required'; END IF;
 INSERT INTO psd_calendar_api_private.entitlements AS ent(application_id,enabled,daily_limit,minute_limit) VALUES(p_id,p_enabled,p_daily,p_minute)
 ON CONFLICT(application_id) DO UPDATE SET enabled=excluded.enabled,daily_limit=excluded.daily_limit,minute_limit=excluded.minute_limit,
 key_hash=CASE WHEN p_revoke THEN NULL ELSE ent.key_hash END,
 key_prefix=CASE WHEN p_revoke THEN NULL ELSE ent.key_prefix END;
 INSERT INTO psd_calendar_api_private.audit(owner_id,application_id,action) VALUES(u,p_id,CASE WHEN p_revoke THEN 'admin_key_revoked' ELSE 'admin_access_updated' END);
 RETURN jsonb_build_object('updated',true);
END $$;

CREATE FUNCTION public.psd_developer_admin_widget_v2(p_id uuid,p_enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'Invalid setting'; END IF;
 UPDATE psd_calendar_api_private.widget_installs SET enabled=p_enabled WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Installation not found'; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,action) VALUES(u,'widget_'||p_id::text||CASE WHEN p_enabled THEN '_enabled' ELSE '_disabled' END);
 RETURN jsonb_build_object('updated',true);
END $$;
CREATE FUNCTION public.psd_developer_admin_origin_v2(p_origin text,p_blocked boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u uuid:=psd_calendar_api_private.require_owner();
BEGIN
 IF p_blocked IS NULL OR p_origin IS NULL OR length(p_origin)>253 OR p_origin !~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' OR p_origin NOT LIKE '%.%' THEN RAISE EXCEPTION 'Invalid HTTPS origin'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_origin,61987));
 IF p_blocked THEN INSERT INTO psd_calendar_api_private.widget_blocks(origin) VALUES(p_origin) ON CONFLICT DO NOTHING;
 ELSE DELETE FROM psd_calendar_api_private.widget_blocks WHERE origin=p_origin; END IF;
 INSERT INTO psd_calendar_api_private.audit(owner_id,action) VALUES(u,CASE WHEN p_blocked THEN 'widget_origin_blocked:' ELSE 'widget_origin_unblocked:' END||p_origin);
 RETURN jsonb_build_object('updated',true);
END $$;

-- Trusted gateway only. Never give the service-role credential to a browser.
-- Atomic per-entitlement quota accounting; key rotation does not reset counters.
CREATE FUNCTION public.psd_developer_consume_v2(p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e psd_calendar_api_private.entitlements%ROWTYPE; live boolean;
 d date:=(now() AT TIME ZONE 'UTC')::date; m timestamptz:=date_trunc('minute',now()); dc integer; mc integer;
BEGIN
 SELECT api_enabled AND api_verified INTO live FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF live IS DISTINCT FROM true THEN RETURN jsonb_build_object('allowed',false,'reason','disabled'); END IF;
 IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('allowed',false,'reason','invalid'); END IF;
 SELECT x.* INTO e FROM psd_calendar_api_private.entitlements x
 JOIN psd_calendar_api_private.applications a ON a.id=x.application_id
 JOIN auth.users u ON u.id=a.user_id
 WHERE x.key_hash=decode(p_hash,'hex') AND x.enabled AND a.status='approved' AND u.email_confirmed_at IS NOT NULL FOR UPDATE OF x;
 IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','invalid'); END IF;
 dc:=CASE WHEN e.day_start=d THEN e.day_count ELSE 0 END;
 mc:=CASE WHEN e.minute_start=m THEN e.minute_count ELSE 0 END;
 IF dc>=e.daily_limit OR mc>=e.minute_limit THEN
 UPDATE psd_calendar_api_private.entitlements SET denied_requests=denied_requests+1 WHERE application_id=e.application_id;
 RETURN jsonb_build_object('allowed',false,'reason','quota');
 END IF;
 UPDATE psd_calendar_api_private.entitlements SET day_start=d,day_count=dc+1,minute_start=m,minute_count=mc+1,last_used=now(),total_requests=total_requests+1 WHERE application_id=e.application_id;
 RETURN jsonb_build_object('allowed',true,'remaining_today',e.daily_limit-dc-1);
END $$;
CREATE FUNCTION public.psd_developer_widget_register_v2(p_origin text,p_terms text,p_accepted boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE live boolean; w uuid;
BEGIN
 SELECT widget_enabled AND widget_verified INTO live FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF live IS DISTINCT FROM true OR p_accepted IS DISTINCT FROM true OR p_terms IS DISTINCT FROM '2026-12-15' THEN RAISE EXCEPTION 'Widget registration disabled or consent missing'; END IF;
 IF p_origin IS NULL OR length(p_origin)>253 OR p_origin !~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' OR p_origin NOT LIKE '%.%' THEN RAISE EXCEPTION 'Invalid HTTPS origin'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_origin,61987));
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.widget_blocks WHERE origin=p_origin) THEN RAISE EXCEPTION 'Origin blocked'; END IF;
 IF (SELECT count(*) FROM psd_calendar_api_private.widget_installs WHERE origin=p_origin AND accepted_at>now()-interval '1 day')>=10 THEN RAISE EXCEPTION 'Registration limit reached'; END IF;
 INSERT INTO psd_calendar_api_private.widget_installs(origin,terms_version) VALUES(p_origin,p_terms) RETURNING id INTO w;
 RETURN jsonb_build_object('id',w,'origin',p_origin);
END $$;
CREATE FUNCTION public.psd_developer_widget_load_v2(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE live boolean; o text;
BEGIN
 SELECT widget_enabled AND widget_verified INTO live FROM psd_calendar_api_private.delivery WHERE singleton FOR SHARE;
 IF live IS DISTINCT FROM true THEN RETURN jsonb_build_object('allowed',false); END IF;
 SELECT origin INTO o FROM psd_calendar_api_private.widget_installs WHERE id=p_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o,61987));
 IF EXISTS(SELECT 1 FROM psd_calendar_api_private.widget_blocks WHERE origin=o) THEN RETURN jsonb_build_object('allowed',false); END IF;
 UPDATE psd_calendar_api_private.widget_installs SET loads=loads+1,last_loaded=now() WHERE id=p_id AND enabled;
 IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false); END IF;
 RETURN jsonb_build_object('allowed',true,'origin',o);
END $$;
-- Deny PUBLIC by default. Customer/admin RPCs require a session and validate its identity.
REVOKE ALL ON FUNCTION public.psd_developer_account_v2(),public.psd_developer_key_v2(text),public.psd_developer_admin_v2(),public.psd_developer_admin_switch_v2(text,boolean),public.psd_developer_admin_access_v2(bigint,boolean,integer,integer,boolean),public.psd_developer_admin_widget_v2(uuid,boolean),public.psd_developer_admin_origin_v2(text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.psd_developer_account_v2(),public.psd_developer_key_v2(text),public.psd_developer_admin_v2(),public.psd_developer_admin_switch_v2(text,boolean),public.psd_developer_admin_access_v2(bigint,boolean,integer,integer,boolean),public.psd_developer_admin_widget_v2(uuid,boolean),public.psd_developer_admin_origin_v2(text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.psd_developer_consume_v2(text),public.psd_developer_widget_register_v2(text,text,boolean),public.psd_developer_widget_load_v2(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.psd_developer_consume_v2(text),public.psd_developer_widget_register_v2(text,text,boolean),public.psd_developer_widget_load_v2(uuid) TO service_role;
COMMIT;
