-- Disposable-lab prototype. No changes to a hosted environment.
CREATE SCHEMA kolium_session_pilot;
REVOKE ALL ON SCHEMA kolium_session_pilot FROM PUBLIC;
GRANT USAGE ON SCHEMA kolium_session_pilot TO authenticated;
-- Administrative toggle: disabled on install, and never writable by a user session.
CREATE TABLE kolium_session_pilot.pilot_control (
  singleton boolean PRIMARY KEY CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO kolium_session_pilot.pilot_control(singleton) VALUES(true);
GRANT SELECT (singleton, enabled) ON kolium_session_pilot.pilot_control TO authenticated;
CREATE TABLE kolium_session_pilot.pilot_allowed (owner text PRIMARY KEY);
ALTER TABLE kolium_session_pilot.pilot_allowed ENABLE ROW LEVEL SECURITY;
ALTER TABLE kolium_session_pilot.pilot_allowed FORCE ROW LEVEL SECURITY;
CREATE POLICY pilot_check_allowed ON kolium_session_pilot.pilot_allowed FOR SELECT TO authenticated
  USING(owner=auth.uid());
GRANT SELECT ON kolium_session_pilot.pilot_allowed TO authenticated;
CREATE TABLE kolium_session_pilot.pilot_tokens (
  fingerprint text PRIMARY KEY CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  owner text NOT NULL,
  allow_create boolean NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
ALTER TABLE kolium_session_pilot.pilot_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE kolium_session_pilot.pilot_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY pilot_tokens_owner ON kolium_session_pilot.pilot_tokens FOR ALL TO authenticated
  USING(owner=auth.uid()) WITH CHECK(owner=auth.uid());
GRANT SELECT, UPDATE (revoked_at) ON kolium_session_pilot.pilot_tokens TO authenticated;
CREATE FUNCTION kolium_session_pilot.pilot_revoke_once() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
  END IF;
  NEW.revoked_at := clock_timestamp();
  RETURN NEW;
END
$$;
CREATE TRIGGER pilot_revoke_once BEFORE UPDATE OF revoked_at
ON kolium_session_pilot.pilot_tokens FOR EACH ROW
EXECUTE FUNCTION kolium_session_pilot.pilot_revoke_once();
CREATE TABLE kolium_session_pilot.pilot_create_receipts (
  owner text NOT NULL, request_id uuid NOT NULL, title text NOT NULL, task_id bigint,
  PRIMARY KEY (owner,request_id)
);
ALTER TABLE kolium_session_pilot.pilot_create_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE kolium_session_pilot.pilot_create_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY pilot_owner ON kolium_session_pilot.pilot_create_receipts FOR ALL TO authenticated
  USING(owner=auth.uid()) WITH CHECK(owner=auth.uid());
GRANT SELECT, INSERT, UPDATE(task_id) ON kolium_session_pilot.pilot_create_receipts TO authenticated;
-- Reuse existing owner-scoped task permissions; never grant task access here.

CREATE FUNCTION public.pilot_create_via_session(p_request uuid,p_title text,p_fingerprint text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE
  v_owner text := auth.uid(); v_task bigint; v_existing_title text;
  v_title text := btrim(p_title);
BEGIN
  IF v_owner IS NULL OR p_request IS NULL OR v_title IS NULL OR length(v_title) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kolium_session_pilot.pilot_control WHERE singleton AND enabled) OR
     NOT EXISTS (SELECT 1 FROM kolium_session_pilot.pilot_allowed WHERE owner=v_owner) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM kolium_session_pilot.pilot_tokens t
    WHERE t.owner=v_owner AND t.fingerprint=p_fingerprint AND t.allow_create
    AND t.revoked_at IS NULL AND t.expires_at>clock_timestamp() FOR SHARE OF t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  INSERT INTO kolium_session_pilot.pilot_create_receipts(owner,request_id,title)
    VALUES(v_owner,p_request,v_title) ON CONFLICT DO NOTHING;
  SELECT title,task_id INTO v_existing_title,v_task FROM kolium_session_pilot.pilot_create_receipts
    WHERE owner=v_owner AND request_id=p_request FOR UPDATE;
  IF v_existing_title IS DISTINCT FROM v_title THEN
    RAISE EXCEPTION 'Request ID already used' USING ERRCODE='22023';
  END IF;
  IF v_task IS NULL THEN
    INSERT INTO public.tasks(title,user_id) VALUES(v_title,v_owner) RETURNING id INTO v_task;
    UPDATE kolium_session_pilot.pilot_create_receipts SET task_id=v_task WHERE owner=v_owner AND request_id=p_request;
  END IF;
  RETURN v_task::text;
END
$$;
REVOKE ALL ON FUNCTION public.pilot_create_via_session(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pilot_create_via_session(uuid,text,text) TO authenticated;

-- The remote API must not expose the private schema as tables.
GRANT INSERT(fingerprint,owner,allow_create,expires_at) ON kolium_session_pilot.pilot_tokens TO authenticated;
CREATE FUNCTION public.pilot_issue_via_session(p_fingerprint text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE v_owner text := auth.uid();
BEGIN
 IF v_owner IS NULL OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR
    NOT EXISTS(SELECT 1 FROM kolium_session_pilot.pilot_control WHERE singleton AND enabled) OR
    NOT EXISTS(SELECT 1 FROM kolium_session_pilot.pilot_allowed WHERE owner=v_owner) THEN
   RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('kolium-session-pilot-issue'), hashtext(v_owner));
 IF (SELECT count(*) FROM kolium_session_pilot.pilot_tokens WHERE owner=v_owner
     AND revoked_at IS NULL AND expires_at>clock_timestamp()) >= 3 THEN
   RAISE EXCEPTION 'No token slots available' USING ERRCODE='23514';
 END IF;
 INSERT INTO kolium_session_pilot.pilot_tokens(fingerprint,owner,allow_create,expires_at)
 VALUES(p_fingerprint,v_owner,true,clock_timestamp()+interval '5 minutes');
END
$$;
CREATE FUNCTION public.pilot_revoke_via_session(p_fingerprint text) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=pg_catalog AS $$
 WITH changed AS (
  UPDATE kolium_session_pilot.pilot_tokens SET revoked_at=clock_timestamp()
  WHERE owner=auth.uid() AND fingerprint=p_fingerprint AND revoked_at IS NULL
  RETURNING 1
 ) SELECT EXISTS(SELECT 1 FROM changed)
$$;
REVOKE ALL ON FUNCTION public.pilot_issue_via_session(text), public.pilot_revoke_via_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pilot_issue_via_session(text), public.pilot_revoke_via_session(text) TO authenticated;

-- Identity probe for the fixed backend, before accepting a short-lived pilot lease.
CREATE FUNCTION public.pilot_verify_invited_session() RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
  SELECT a.owner FROM kolium_session_pilot.pilot_allowed AS a
  WHERE a.owner=auth.uid()
    AND EXISTS (SELECT 1 FROM kolium_session_pilot.pilot_control WHERE singleton AND enabled)
$$;
REVOKE ALL ON FUNCTION public.pilot_verify_invited_session() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pilot_verify_invited_session() TO authenticated;
