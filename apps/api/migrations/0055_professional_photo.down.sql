-- DESTRUCTIVE rollback: permanently deletes all professional avatars. Back up first.
REVOKE ALL ON FUNCTION care_api.read_own_professional_photo() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.own_professional_photo_status() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.clear_own_professional_photo() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.set_own_professional_photo(bytea) FROM acolira_app;
DROP FUNCTION care_api.read_own_professional_photo();
DROP FUNCTION care_api.own_professional_photo_status();
DROP FUNCTION care_api.clear_own_professional_photo();
DROP FUNCTION care_api.set_own_professional_photo(bytea);
DROP TABLE care_private.professional_photos;
