-- Optional name suggestion belongs to the invitation, not the patient's account.
-- The patient accepts or edits the name during registration. Existing accounts never change.
ALTER TABLE app.invitations ADD COLUMN suggested_patient_name text NULL
  CONSTRAINT invitations_suggested_patient_name_valid CHECK (
    suggested_patient_name IS NULL OR (
      invitation_type = 'PATIENT'
      AND suggested_patient_name = btrim(suggested_patient_name)
      AND char_length(suggested_patient_name) BETWEEN 1 AND 100
    )
  );
GRANT SELECT (suggested_patient_name) ON app.invitations TO acolira_app;

-- Preserve the reviewed invitation creation function and its existing mail flow.
-- Set name only on the newly created invitation owned by the authenticated psychologist.
CREATE FUNCTION care_api.create_named_invitation_mail(
  p_id uuid, p_email text, p_name text, p_hash text, p_job uuid, p_payload jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; normalized text := NULLIF(btrim(p_name), '');
BEGIN
  IF normalized IS NOT NULL AND (char_length(normalized) > 100 OR normalized ~ '[[:cntrl:]]') THEN
    RETURN jsonb_build_object('code', 'VALIDATION_ERROR');
  END IF;
  result := care_api.create_invitation_mail(p_id, p_email, p_hash, p_job, p_payload);
  IF result ? 'code' THEN RETURN result; END IF;
  UPDATE app.invitations SET suggested_patient_name=normalized
  WHERE id=p_id AND psychologist_id=app.current_user_id() AND invitation_type='PATIENT';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_OWNERSHIP_ERROR' USING ERRCODE='P0001'; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION care_api.create_named_invitation_mail(uuid,text,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.create_named_invitation_mail(uuid,text,text,text,uuid,jsonb) TO acolira_app;

-- Only someone holding the unguessable invitation token may obtain the suggested name.
CREATE OR REPLACE FUNCTION care_api.inspect_invitation(p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app.invitations%ROWTYPE; u app.users%ROWTYPE; sender text;
BEGIN
 SELECT * INTO i FROM app.invitations WHERE token_hash=p_hash;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','INVALID'); END IF;
 IF i.cancellation_reason='BETA_ENDED' THEN RETURN jsonb_build_object('state','BETA_ENDED'); END IF;
 IF i.status<>'PENDING' THEN RETURN jsonb_build_object('state',i.status); END IF;
 IF i.expires_at<=now() THEN RETURN jsonb_build_object('state','EXPIRED'); END IF;
 IF i.invitation_type='PATIENT' AND NOT app.psychologist_has_access(i.psychologist_id) THEN RETURN jsonb_build_object('state','UNAVAILABLE'); END IF;
 IF i.invitation_type='BETA' AND NOT EXISTS(SELECT 1 FROM app.users WHERE id=i.administrator_id AND role='ADMIN' AND status='ACTIVE') THEN RETURN jsonb_build_object('state','UNAVAILABLE'); END IF;
 SELECT * INTO u FROM app.users WHERE email=i.email;
 IF u.id IS NOT NULL AND u.status<>'ACTIVE' THEN RETURN jsonb_build_object('state','ACCOUNT_SUSPENDED'); END IF;
 IF u.id IS NOT NULL AND u.role<>(CASE WHEN i.invitation_type='PATIENT' THEN 'PATIENT' ELSE 'PSYCHOLOGIST' END) THEN RETURN jsonb_build_object('state','ROLE_MISMATCH'); END IF;
 SELECT display_name INTO sender FROM app.users WHERE id=i.psychologist_id;
 RETURN jsonb_build_object('state','VALID','type',i.invitation_type,'email',i.email,'hasAccount',u.id IS NOT NULL,'senderName',sender,'suggestedPatientName',CASE WHEN i.invitation_type='PATIENT' AND u.id IS NULL THEN i.suggested_patient_name ELSE NULL END,'expiresAt',i.expires_at);
END $$;
