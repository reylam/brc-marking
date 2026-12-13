-- ============================================================================
-- BRC 2026: Direktori Peserta Publik (tanpa login) dengan masking di server
-- Jalankan sekali di Supabase SQL Editor. Aman dijalankan ulang.
--
-- Browser memanggil `public_team_directory` lewat RPC. Penyensoran email dan
-- nomor WhatsApp terjadi DI DALAM fungsi ini, jadi respons API tidak pernah
-- memuat nilai asli. Hanya kolom yang ditampilkan di halaman yang dikembalikan.
-- ============================================================================

-- Sensor email: "damar@gmail.com" -> "da***@gm***.com", "tim@binus.ac.id" -> "t***@bi***.ac.id"
CREATE OR REPLACE FUNCTION public.mask_email(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_email  TEXT := btrim(COALESCE(p_email, ''));
  v_at     INT  := position('@' IN btrim(COALESCE(p_email, '')));
  v_local  TEXT;
  v_domain TEXT;
  v_dot    INT;
  v_label  TEXT;
  v_rest   TEXT;
BEGIN
  IF v_email = '' THEN
    RETURN '';
  END IF;

  -- Format tidak lazim (tanpa "@", atau "@" di tepi): bocorkan paling banyak 1 karakter.
  IF v_at <= 1 OR v_at = length(v_email) THEN
    RETURN left(v_email, 1) || '***';
  END IF;

  v_local  := left(v_email, v_at - 1);
  v_domain := substr(v_email, v_at + 1);
  v_dot    := position('.' IN v_domain);
  IF v_dot > 0 THEN
    v_label := left(v_domain, v_dot - 1);
    v_rest  := substr(v_domain, v_dot);
  ELSE
    v_label := v_domain;
    v_rest  := '';
  END IF;

  RETURN left(v_local, CASE WHEN length(v_local) <= 3 THEN 1 ELSE 2 END)
      || '***@'
      || left(v_label, CASE WHEN length(v_label) <= 3 THEN 1 ELSE 2 END)
      || '***'
      || v_rest;
END;
$$;

-- Sensor nomor WhatsApp.
--  * Nomor lengkap (>= 9 digit): 4 digit awal tetap, 4-5 digit tengah jadi "*",
--    sisanya tetap. "081234567890" -> "0812****7890".
--  * Selain itu (mis. hanya 4 digit terakhir, yang juga dipakai sebagai kredensial
--    login peserta) disensor penuh dan tanpa petunjuk panjang.
CREATE OR REPLACE FUNCTION public.mask_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  d     TEXT := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  n     INT  := length(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'));
  stars INT;
BEGIN
  IF n = 0 THEN
    RETURN '';
  END IF;
  IF n < 9 THEN
    RETURN '**********';
  END IF;
  stars := CASE WHEN n <= 12 THEN 4 ELSE 5 END;
  RETURN left(d, 4) || repeat('*', stars) || right(d, n - 4 - stars);
END;
$$;

-- Slot tim cadangan yang diarsipkan oleh scripts/sync_from_sheet.py
-- (committee_notes = '{"archived": true}'). Toleran terhadap catatan non-JSON.
CREATE OR REPLACE FUNCTION public.is_team_archived(p_notes TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_notes IS NULL OR btrim(p_notes) = '' THEN
    RETURN FALSE;
  END IF;
  RETURN COALESCE((p_notes::jsonb ->> 'archived') = 'true', FALSE);
EXCEPTION WHEN OTHERS THEN
  RETURN FALSE;
END;
$$;

-- Endpoint publik. Pencarian memakai position() (bukan LIKE) agar karakter % dan _
-- yang diketik pengguna diperlakukan sebagai huruf biasa.
CREATE OR REPLACE FUNCTION public.public_team_directory(
  p_search TEXT DEFAULT '',
  p_limit  INT  DEFAULT 25,
  p_offset INT  DEFAULT 0
)
RETURNS TABLE (
  team_code   TEXT,
  team_name   TEXT,
  institution TEXT,
  wa_masked   TEXT,
  email_masked TEXT,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH q AS (
    SELECT lower(btrim(COALESCE(p_search, ''))) AS s
  ),
  base AS (
    SELECT t.team_code, t.team_name, t.institution, t.leader_phone_last4, t.leader_email,
           c.sort_order AS cat_order, t.sort_order AS team_order
      FROM public.teams t
      JOIN public.categories c ON c.id = t.category_id
     WHERE NOT public.is_team_archived(t.committee_notes)
       AND btrim(t.team_name) <> ''
       AND (
         (SELECT s FROM q) = ''
         OR position((SELECT s FROM q) IN lower(t.team_code))   > 0
         OR position((SELECT s FROM q) IN lower(t.team_name))   > 0
         OR position((SELECT s FROM q) IN lower(t.institution)) > 0
       )
  )
  SELECT b.team_code,
         b.team_name,
         b.institution,
         public.mask_phone(b.leader_phone_last4),
         public.mask_email(b.leader_email),
         count(*) OVER ()
    FROM base b
   ORDER BY b.cat_order, b.team_order, b.team_code
   LIMIT  LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100)
   OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

-- Fungsi bantu bersifat internal; hanya endpoint yang boleh dipanggil dari browser.
REVOKE ALL ON FUNCTION public.mask_email(TEXT)        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mask_phone(TEXT)        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_team_archived(TEXT)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.public_team_directory(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_team_directory(TEXT, INT, INT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
