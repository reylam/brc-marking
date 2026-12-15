-- ============================================================================
-- BRC 2026: pembatalan verifikasi kehadiran KHUSUS tim uji TEST-01
-- Dipakai panitia untuk menguji ulang scan setiap kali QR venue diganti.
-- Hanya perlu dijalankan bila migrasi add_attendance_checkin.sql sudah aktif
-- (kolom teams.is_present ada). Aman dijalankan ulang.
--
-- Fungsi ini menolak tim lain: hanya team_code = 'TEST-01' yang bisa direset.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.reset_test_team_checkin(p_team_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Data tim tidak ditemukan di sistem.');
  END IF;

  IF v_team.team_code IS DISTINCT FROM 'TEST-01' THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Pembatalan verifikasi hanya tersedia untuk tim uji TEST-01.');
  END IF;

  PERFORM set_config('app.allow_attendance_update', 'true', TRUE);
  UPDATE public.teams SET is_present = FALSE, checked_in_at = NULL WHERE id = v_team.id;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (v_team.team_code || ' - ' || v_team.team_name, 'participant', 'RESET_KEHADIRAN', 'team', v_team.id,
          'Pembatalan verifikasi kehadiran tim uji (TEST-01)');

  RETURN jsonb_build_object('ok', TRUE, 'team_id', v_team.id, 'is_present', FALSE, 'checked_in_at', NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.reset_test_team_checkin(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_test_team_checkin(TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
