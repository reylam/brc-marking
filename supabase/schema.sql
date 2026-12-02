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

-- Indexes
CREATE INDEX IF NOT EXISTS idx_teams_category ON public.teams(category_id, sort_order);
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
NOTIFY pgrst, 'reload schema';
