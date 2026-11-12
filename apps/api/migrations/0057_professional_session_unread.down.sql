CREATE OR REPLACE FUNCTION auth_api.professional_unread_updates_count() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT CASE WHEN app.is_active_actor('PSYCHOLOGIST') THEN
    (SELECT count(*) FROM auth_private.professional_emotion_notifications n
      WHERE n.psychologist_id=app.current_user_id() AND n.read_at IS NULL
        AND auth_private.professional_emotion_notification_visible(n.id))
    +
    (SELECT count(*) FROM auth_private.professional_notifications n
      WHERE n.user_id=app.current_user_id() AND n.read_at IS NULL
        AND n.created_at>=now()-interval '30 days'
        AND auth_private.professional_notice_visible(n.id))
  ELSE 0::bigint END
$$;

DROP TRIGGER capture_professional_session_notification ON app.session_items;
DROP FUNCTION auth_api.read_professional_session_update(uuid),auth_api.list_professional_session_updates(timestamptz,uuid),auth_private.professional_session_notification_visible(uuid),auth_private.capture_professional_session_notification();
DROP TABLE auth_private.professional_session_notifications;
