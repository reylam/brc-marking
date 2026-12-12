-- ============================================================================
-- BINUS ROBOTICS CUP (BRC) 2026 - MIGRASI VERIFIKASI KEHADIRAN (QR CHECK-IN)
-- Jalankan file ini di Supabase SQL Editor untuk mengaktifkan fitur check-in,
-- proteksi anti-manipulasi kolom kehadiran, dan manajemen QR panitia.
-- ============================================================================

-- 1. Tambah kolom kehadiran pada tabel teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS is_present BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_teams_is_present ON public.teams(is_present);

-- 2. Trigger anti-manipulasi: mencegah UPDATE langsung pada is_present / checked_in_at via REST API
-- Hanya izinkan perubahan lewat RPC SECURITY DEFINER (verify_team_checkin / admin_set_team_attendance)
-- atau langsung lewat Supabase SQL Editor / service_role.
CREATE OR REPLACE FUNCTION public.guard_team_attendance_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.is_present IS DISTINCT FROM OLD.is_present)
     OR (NEW.checked_in_at IS DISTINCT FROM OLD.checked_in_at) THEN
    IF current_setting('app.allow_attendance_update', TRUE) IS DISTINCT FROM 'true'
       AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
       AND current_setting('role', TRUE) IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Kolom kehadiran hanya dapat diperbarui melalui verifikasi resmi.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_team_attendance ON public.teams;
CREATE TRIGGER trg_guard_team_attendance
  BEFORE UPDATE ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_team_attendance_columns();

-- 3. Tabel token rahasia QR venue (TERKUNCI dari browser / anon)
CREATE TABLE IF NOT EXISTS public.venue_checkin_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT 'Gate Registrasi Utama BRC 2026',
  token TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.venue_checkin_tokens ENABLE ROW LEVEL SECURITY;

-- Pastikan role publik (anon/authenticated) TIDAK bisa membaca daftar token rahasia
REVOKE ALL ON TABLE public.venue_checkin_tokens FROM anon, authenticated;
GRANT ALL ON TABLE public.venue_checkin_tokens TO service_role;

-- Seed token awal untuk venue (ganti lewat tab Kehadiran di Portal Panitia sebelum hari-H)
INSERT INTO public.venue_checkin_tokens (id, label, token, is_active, expires_at)
VALUES (
  'venue-main-2026',
  'Gate Registrasi Utama BRC 2026',
  'BRC26-KMG-8F4Q-9X2M',
  TRUE,
  NULL
)
ON CONFLICT (id) DO NOTHING;

-- 4. RPC Peserta: verifikasi token QR & catat kehadiran secara atomik
CREATE OR REPLACE FUNCTION public.verify_team_checkin(
  p_team_id TEXT,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_token TEXT;
  v_token_row public.venue_checkin_tokens%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  v_clean_token := UPPER(BTRIM(COALESCE(p_token, '')));
  IF v_clean_token = '' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error_code', 'INVALID_TOKEN',
      'message', 'Kode verifikasi kehadiran tidak boleh kosong.'
    );
  END IF;

  SELECT *
  INTO v_token_row
  FROM public.venue_checkin_tokens
  WHERE UPPER(BTRIM(token)) = v_clean_token
    AND is_active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error_code', 'INVALID_TOKEN',
      'message', 'Kode QR / token venue tidak valid atau bukan untuk event BRC 2026.'
    );
  END IF;

  IF v_token_row.expires_at IS NOT NULL AND v_token_row.expires_at < v_now THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error_code', 'TOKEN_EXPIRED',
      'message', 'Kode QR venue sudah kedaluwarsa. Silakan pindai QR terbaru di meja registrasi.'
    );
  END IF;

  SELECT *
  INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'error_code', 'TEAM_NOT_FOUND',
      'message', 'Data tim tidak ditemukan di sistem.'
    );
  END IF;

  -- Idempotent: jika sudah tercatat hadir, pertahankan timestamp awal
  IF v_team.is_present AND v_team.checked_in_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', TRUE,
      'team_id', v_team.id,
      'is_present', TRUE,
      'checked_in_at', v_team.checked_in_at,
      'already_checked_in', TRUE
    );
  END IF;

  PERFORM set_config('app.allow_attendance_update', 'true', TRUE);

  UPDATE public.teams
  SET
    is_present = TRUE,
    checked_in_at = COALESCE(checked_in_at, v_now)
  WHERE id = p_team_id
  RETURNING checked_in_at INTO v_now;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (
    v_team.team_code || ' - ' || v_team.team_name,
    'participant',
    'CHECK_IN_KEHADIRAN',
    'team',
    v_team.id,
    'Verifikasi kehadiran venue via ' || v_token_row.label
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'team_id', v_team.id,
    'is_present', TRUE,
    'checked_in_at', v_now,
    'already_checked_in', FALSE
  );
END;
$$;

-- 5. RPC Panitia: ambil token venue aktif (verifikasi kredensial admin di server)
CREATE OR REPLACE FUNCTION public.admin_get_venue_token(
  p_username TEXT,
  p_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin public.portal_accounts%ROWTYPE;
  v_token_row public.venue_checkin_tokens%ROWTYPE;
BEGIN
  SELECT * INTO v_admin
  FROM public.portal_accounts
  WHERE active = TRUE
    AND role = 'admin'
    AND LOWER(username) = LOWER(BTRIM(COALESCE(p_username, '')))
    AND access_pin = COALESCE(p_pin, '')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Akses ditolak. Kredensial panitia tidak valid.');
  END IF;

  SELECT * INTO v_token_row
  FROM public.venue_checkin_tokens
  WHERE is_active = TRUE
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Belum ada token venue yang aktif.');
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'id', v_token_row.id,
    'label', v_token_row.label,
    'token', v_token_row.token,
    'expires_at', v_token_row.expires_at,
    'created_at', v_token_row.created_at
  );
END;
$$;

-- 6. RPC Panitia: rotasi/ganti token QR venue aktif
CREATE OR REPLACE FUNCTION public.admin_rotate_venue_token(
  p_username TEXT,
  p_pin TEXT,
  p_new_token TEXT,
  p_label TEXT DEFAULT 'Gate Registrasi Utama BRC 2026'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin public.portal_accounts%ROWTYPE;
  v_clean_token TEXT;
  v_clean_label TEXT;
  v_id TEXT;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_admin
  FROM public.portal_accounts
  WHERE active = TRUE
    AND role = 'admin'
    AND LOWER(username) = LOWER(BTRIM(COALESCE(p_username, '')))
    AND access_pin = COALESCE(p_pin, '')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Akses ditolak. Kredensial panitia tidak valid.');
  END IF;

  v_clean_token := UPPER(BTRIM(COALESCE(p_new_token, '')));
  IF v_clean_token !~ '^[A-Z0-9][A-Z0-9_-]{5,63}$' THEN
    RETURN jsonb_build_object(
      'ok', FALSE,
      'message', 'Format token tidak valid (minimal 6 karakter, hanya huruf, angka, - atau _).'
    );
  END IF;

  v_clean_label := COALESCE(NULLIF(BTRIM(p_label), ''), 'Gate Registrasi Utama BRC 2026');
  v_id := 'venue-' || TO_CHAR(v_now, 'YYYYMMDDHH24MISSMS');

  UPDATE public.venue_checkin_tokens SET is_active = FALSE WHERE is_active = TRUE;

  INSERT INTO public.venue_checkin_tokens (id, label, token, is_active, expires_at, created_at)
  VALUES (v_id, v_clean_label, v_clean_token, TRUE, NULL, v_now)
  ON CONFLICT (token) DO UPDATE
    SET label = EXCLUDED.label,
        is_active = TRUE,
        expires_at = NULL,
        created_at = v_now
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (
    v_admin.full_name,
    'admin',
    'ROTASI_TOKEN_VENUE',
    'setting',
    v_id,
    'Token QR venue diperbarui (' || v_clean_label || ')'
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'id', v_id,
    'label', v_clean_label,
    'token', v_clean_token,
    'expires_at', NULL,
    'created_at', v_now
  );
END;
$$;

-- 7. RPC Panitia: check-in manual atau reset status kehadiran tim
CREATE OR REPLACE FUNCTION public.admin_set_team_attendance(
  p_username TEXT,
  p_pin TEXT,
  p_team_id TEXT,
  p_is_present BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin public.portal_accounts%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_checked_at TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_admin
  FROM public.portal_accounts
  WHERE active = TRUE
    AND role = 'admin'
    AND LOWER(username) = LOWER(BTRIM(COALESCE(p_username, '')))
    AND access_pin = COALESCE(p_pin, '')
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Akses ditolak. Kredensial panitia tidak valid.');
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Data tim tidak ditemukan.');
  END IF;

  PERFORM set_config('app.allow_attendance_update', 'true', TRUE);

  UPDATE public.teams
  SET
    is_present = p_is_present,
    checked_in_at = CASE WHEN p_is_present THEN COALESCE(checked_in_at, NOW()) ELSE NULL END
  WHERE id = p_team_id
  RETURNING checked_in_at INTO v_checked_at;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (
    v_admin.full_name,
    'admin',
    CASE WHEN p_is_present THEN 'CHECK_IN_MANUAL' ELSE 'RESET_KEHADIRAN' END,
    'team',
    v_team.id,
    CASE WHEN p_is_present
      THEN 'Check-in manual oleh panitia untuk ' || v_team.team_code
      ELSE 'Status kehadiran direset oleh panitia untuk ' || v_team.team_code
    END
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'team_id', v_team.id,
    'is_present', p_is_present,
    'checked_in_at', v_checked_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_team_checkin(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_team_checkin(TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_get_venue_token(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_venue_token(TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_rotate_venue_token(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_rotate_venue_token(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_set_team_attendance(TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_team_attendance(TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'teams'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.teams;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
