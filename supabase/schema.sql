-- ============================================================================
-- BINUS ROBOTICS CUP (BRC) 2026 - PORTAL PENJURIAN & SUBMISI (SUPABASE SCHEMA)
-- Mendukung 3 Role: Admin (Panitia), Dewan Juri, dan Peserta (Tim)
-- ============================================================================

-- 1. Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('online', 'arena')),
  rubric_type TEXT NOT NULL CHECK (rubric_type IN ('creative_robot', 'aiot', 'sumo', 'soccer', 'line_follower')),
  finalist_quota INTEGER NOT NULL DEFAULT 0,
  tech_reminder TEXT NOT NULL DEFAULT '',
  pic_name TEXT NOT NULL DEFAULT '',
  pic_phone TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 2. Portal Accounts (Admin & Judge Accounts)
CREATE TABLE IF NOT EXISTS public.portal_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  access_pin TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'judge')),
  affiliation TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Judges (Category/Round assignments linked to portal_accounts)
CREATE TABLE IF NOT EXISTS public.judges (
  id TEXT PRIMARY KEY,
  account_id TEXT REFERENCES public.portal_accounts(id) ON DELETE SET NULL,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  judge_code TEXT NOT NULL,
  name TEXT NOT NULL,
  round TEXT NOT NULL CHECK (round IN ('online', 'final', 'arena')),
  confirmation_status TEXT NOT NULL DEFAULT 'Confirmed',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 4. Teams (315 Verified Teams with Participant Login credentials)
CREATE TABLE IF NOT EXISTS public.teams (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  team_code TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL,
  institution TEXT NOT NULL DEFAULT '',
  leader_name TEXT NOT NULL DEFAULT '',
  leader_email TEXT NOT NULL DEFAULT '',
  leader_phone_last4 TEXT NOT NULL DEFAULT '',
  member_1 TEXT NOT NULL DEFAULT '',
  member_2 TEXT NOT NULL DEFAULT '',
  registration_source TEXT NOT NULL DEFAULT 'Reguler',
  group_name TEXT NOT NULL DEFAULT '',
  project_title TEXT NOT NULL DEFAULT '',
  subtheme TEXT NOT NULL DEFAULT '',
  doc_url TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  supporting_doc_url TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ,
  final_offline_score NUMERIC(5,2),
  is_disqualified BOOLEAN NOT NULL DEFAULT FALSE,
  disqualified_reason TEXT NOT NULL DEFAULT '',
  committee_notes TEXT NOT NULL DEFAULT '',
  is_present BOOLEAN NOT NULL DEFAULT FALSE,
  checked_in_at TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 5. Online Scores (Creative Robot SD/SMP/SMA & AIoT)
CREATE TABLE IF NOT EXISTS public.online_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id TEXT NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  judge_id TEXT NOT NULL REFERENCES public.judges(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft', 'submitted')),
  criteria_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  similarity_check TEXT NOT NULL DEFAULT '',
  compliance_status TEXT NOT NULL DEFAULT 'Sesuai',
  feedback TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, judge_id)
);

-- 6. Arena Results (Sumobot 500g, Sumobot 3kg, Soccer Bot, Line Follower)
CREATE TABLE IF NOT EXISTS public.arena_results (
  team_id TEXT PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  inspection_status TEXT NOT NULL DEFAULT 'Belum',
  pool_group TEXT NOT NULL DEFAULT '',
  wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  goals_for INTEGER NOT NULL DEFAULT 0,
  goals_against INTEGER NOT NULL DEFAULT 0,
  run1_checkpoint TEXT NOT NULL DEFAULT '',
  run1_time NUMERIC(8,2),
  run2_checkpoint TEXT NOT NULL DEFAULT '',
  run2_time NUMERIC(8,2),
  stage_status TEXT NOT NULL DEFAULT 'Penyisihan',
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Portal Settings (Global toggles for Admin)
CREATE TABLE IF NOT EXISTS public.portal_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Team Allocations (Balanced 3-Day Judge-to-Team Assignment)
CREATE TABLE IF NOT EXISTS public.team_allocations (
  team_id TEXT NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  judge_id TEXT NOT NULL REFERENCES public.judges(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  group_name TEXT NOT NULL DEFAULT '',
  assigned_day INTEGER NOT NULL DEFAULT 1 CHECK (assigned_day IN (1, 2, 3)),
  PRIMARY KEY (team_id, judge_id)
);

-- 9. Audit Logs (Every score edit, lock toggle, disqualification, reassignment)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Venue Check-In Tokens (Secret QR tokens, locked from anon/browser reads)
CREATE TABLE IF NOT EXISTS public.venue_checkin_tokens (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT 'Gate Utama Venue',
  token TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_teams_category ON public.teams(category_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_teams_is_present ON public.teams(is_present);
CREATE INDEX IF NOT EXISTS idx_judges_category ON public.judges(category_id, round, sort_order);
CREATE INDEX IF NOT EXISTS idx_judges_account ON public.judges(account_id);
CREATE INDEX IF NOT EXISTS idx_online_scores_category ON public.online_scores(category_id);
CREATE INDEX IF NOT EXISTS idx_online_scores_judge ON public.online_scores(judge_id);
CREATE INDEX IF NOT EXISTS idx_arena_results_category ON public.arena_results(category_id);
CREATE INDEX IF NOT EXISTS idx_allocations_judge ON public.team_allocations(judge_id, assigned_day);
CREATE INDEX IF NOT EXISTS idx_allocations_category ON public.team_allocations(category_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- Row Level Security
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_checkin_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portal_categories_read" ON public.categories;
CREATE POLICY "portal_categories_read" ON public.categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "portal_accounts_read" ON public.portal_accounts;
CREATE POLICY "portal_accounts_read" ON public.portal_accounts FOR SELECT USING (true);

DROP POLICY IF EXISTS "portal_judges_read" ON public.judges;
CREATE POLICY "portal_judges_read" ON public.judges FOR SELECT USING (true);

DROP POLICY IF EXISTS "portal_teams_read" ON public.teams;
CREATE POLICY "portal_teams_read" ON public.teams FOR SELECT USING (true);

DROP POLICY IF EXISTS "portal_teams_update" ON public.teams;
CREATE POLICY "portal_teams_update" ON public.teams FOR UPDATE USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "portal_online_scores_all" ON public.online_scores;
CREATE POLICY "portal_online_scores_all" ON public.online_scores FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "portal_arena_results_all" ON public.arena_results;
CREATE POLICY "portal_arena_results_all" ON public.arena_results FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "portal_settings_all" ON public.portal_settings;
CREATE POLICY "portal_settings_all" ON public.portal_settings FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "portal_allocations_all" ON public.team_allocations;
CREATE POLICY "portal_allocations_all" ON public.team_allocations FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "portal_audit_logs_all" ON public.audit_logs;
CREATE POLICY "portal_audit_logs_all" ON public.audit_logs FOR ALL USING (true) WITH CHECK (true);

INSERT INTO public.portal_settings (key, value)
VALUES ('round_locked', 'false')
ON CONFLICT (key) DO NOTHING;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

-- Keep venue QR secrets unreadable from public clients; verified via SECURITY DEFINER RPC only
REVOKE ALL ON TABLE public.venue_checkin_tokens FROM anon, authenticated;
GRANT ALL ON TABLE public.venue_checkin_tokens TO service_role;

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

INSERT INTO public.venue_checkin_tokens (id, label, token, is_active, expires_at)
VALUES ('venue-main-2026', 'Gate Registrasi Utama BRC 2026', 'BRC26-KMG-8F4Q-9X2M', TRUE, NULL)
ON CONFLICT (id) DO NOTHING;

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
    RETURN jsonb_build_object('ok', FALSE, 'error_code', 'INVALID_TOKEN', 'message', 'Kode verifikasi kehadiran tidak boleh kosong.');
  END IF;

  SELECT * INTO v_token_row
  FROM public.venue_checkin_tokens
  WHERE UPPER(BTRIM(token)) = v_clean_token AND is_active = TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error_code', 'INVALID_TOKEN', 'message', 'Kode QR / token venue tidak valid atau bukan untuk event BRC 2026.');
  END IF;

  IF v_token_row.expires_at IS NOT NULL AND v_token_row.expires_at < v_now THEN
    RETURN jsonb_build_object('ok', FALSE, 'error_code', 'TOKEN_EXPIRED', 'message', 'Kode QR venue sudah kedaluwarsa. Silakan pindai QR terbaru di meja registrasi.');
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error_code', 'TEAM_NOT_FOUND', 'message', 'Data tim tidak ditemukan di sistem.');
  END IF;

  IF v_team.is_present AND v_team.checked_in_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', TRUE, 'team_id', v_team.id, 'is_present', TRUE, 'checked_in_at', v_team.checked_in_at, 'already_checked_in', TRUE);
  END IF;

  PERFORM set_config('app.allow_attendance_update', 'true', TRUE);

  UPDATE public.teams
  SET is_present = TRUE, checked_in_at = COALESCE(checked_in_at, v_now)
  WHERE id = p_team_id
  RETURNING checked_in_at INTO v_now;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (v_team.team_code || ' - ' || v_team.team_name, 'participant', 'CHECK_IN_KEHADIRAN', 'team', v_team.id, 'Verifikasi kehadiran venue via ' || v_token_row.label);

  RETURN jsonb_build_object('ok', TRUE, 'team_id', v_team.id, 'is_present', TRUE, 'checked_in_at', v_now, 'already_checked_in', FALSE);
END;
$$;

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
  WHERE active = TRUE AND role = 'admin'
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

  RETURN jsonb_build_object('ok', TRUE, 'id', v_token_row.id, 'label', v_token_row.label, 'token', v_token_row.token, 'expires_at', v_token_row.expires_at, 'created_at', v_token_row.created_at);
END;
$$;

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
  WHERE active = TRUE AND role = 'admin'
    AND LOWER(username) = LOWER(BTRIM(COALESCE(p_username, '')))
    AND access_pin = COALESCE(p_pin, '')
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Akses ditolak. Kredensial panitia tidak valid.');
  END IF;

  v_clean_token := UPPER(BTRIM(COALESCE(p_new_token, '')));
  IF v_clean_token !~ '^[A-Z0-9][A-Z0-9_-]{5,63}$' THEN
    RETURN jsonb_build_object('ok', FALSE, 'message', 'Format token tidak valid (minimal 6 karakter, hanya huruf, angka, - atau _).');
  END IF;

  v_clean_label := COALESCE(NULLIF(BTRIM(p_label), ''), 'Gate Registrasi Utama BRC 2026');
  v_id := 'venue-' || TO_CHAR(v_now, 'YYYYMMDDHH24MISSMS');

  UPDATE public.venue_checkin_tokens SET is_active = FALSE WHERE is_active = TRUE;
  INSERT INTO public.venue_checkin_tokens (id, label, token, is_active, expires_at, created_at)
  VALUES (v_id, v_clean_label, v_clean_token, TRUE, NULL, v_now)
  ON CONFLICT (token) DO UPDATE
    SET label = EXCLUDED.label, is_active = TRUE, expires_at = NULL, created_at = v_now
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (actor_name, actor_role, action, entity, entity_id, details)
  VALUES (v_admin.full_name, 'admin', 'ROTASI_TOKEN_VENUE', 'setting', v_id, 'Token QR venue diperbarui (' || v_clean_label || ')');

  RETURN jsonb_build_object('ok', TRUE, 'id', v_id, 'label', v_clean_label, 'token', v_clean_token, 'expires_at', NULL, 'created_at', v_now);
END;
$$;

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
  WHERE active = TRUE AND role = 'admin'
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
  SET is_present = p_is_present,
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

  RETURN jsonb_build_object('ok', TRUE, 'team_id', v_team.id, 'is_present', p_is_present, 'checked_in_at', v_checked_at);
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

NOTIFY pgrst, 'reload schema';
