import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from difflib import SequenceMatcher
import openpyxl

SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1jKHUllGtXKQBP9YmGA3pRcsBYIyOF8CKOdM4vqjUbFY/export?format=xlsx"
)
if os.path.exists(".env"):
    for _line in open(".env", encoding="utf-8"):
        _line = _line.strip()
        if "=" in _line and not _line.startswith("#"):
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip())

SUPABASE_URL = os.environ.get("SUPABASE_URL", os.environ.get("VITE_SUPABASE_URL", "https://kgkicilbdyqqrbizrrww.supabase.co"))
SUPABASE_KEY = os.environ.get(
    "SUPABASE_SECRET_KEY",
    os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_Cz98uoWj2WaPodfmoonXgg_3RlV-Fr7"),
)

GROUP_JUDGES = {
    "SD-G1": ["sd-ibnu", "sd-ahmad", "sd-hansel"],
    "SMP-G1": ["smp-septian", "smp-ahmad", "smp-ibnu"],
    "SMP-G1B": ["smp-septian", "smp-ahmad", "smp-ibnu"],
    "SMP-G2": ["smp-septian", "smp-ahmad", "smp-hansel"],
    "SMP-G3": ["smp-septian", "smp-ibnu", "smp-hansel"],
    "SMA-G1A": ["sma-marcel", "sma-imam", "sma-faisal"],
    "SMA-G1B": ["sma-marcel", "sma-gabriel", "sma-imam"],
    "SMA-G1": ["sma-marcel", "sma-gabriel", "sma-faisal"],
    "SMA-G1C": ["sma-ahmad", "sma-gabriel", "sma-faisal"],
    "SMA-G2A": ["sma-marcel", "sma-bakti", "sma-imam"],
    "SMA-G2": ["sma-marcel", "sma-bakti", "sma-faisal"],
    "SMA-G3": ["sma-marcel", "sma-ilman", "sma-gabriel"],
    "SMA-G3B": ["sma-marcel", "sma-ilman", "sma-imam"],
    "SMA-G4B": ["sma-bakti", "sma-marcel", "sma-edo"],
    "SMA-G4": ["sma-bakti", "sma-ilman", "sma-edo"],
    "SMA-G4A": ["sma-bakti", "sma-imam", "sma-edo"],
    "SMA-G4C": ["sma-ilman", "sma-ahmad", "sma-edo"],
    "SMA-G4D": ["sma-bakti", "sma-ahmad", "sma-imam"],
    "AIOT-G1": ["aiot-imam", "aiot-erna", "aiot-ilman"],
    "AIOT-G1B": ["aiot-erna", "aiot-ilman", "aiot-edo"],
    "AIOT-G2": ["aiot-imam", "aiot-erna", "aiot-edo"],
    "AIOT-G2B": ["aiot-erna", "aiot-ilman", "aiot-edo"],
}

ONLINE_CATS = {"ci-sd", "ci-smp", "ci-sma", "aiot"}


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(s or "").lower())


def clean_val(v) -> str:
    if v is None:
        return ""
    s = str(v).strip()
    if s in ("-", "—", "N/A", "n/a"):
        return ""
    return s


def api_request(method: str, path: str, payload=None, extra_headers=None, retries: int = 3):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
    }
    if extra_headers:
        headers.update(extra_headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            err = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"HTTP {e.code} {method} {path}: {err}")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            if attempt == retries:
                raise
            import time
            time.sleep(1.5 * attempt)


def load_sheet_teams(xlsx_path: str):
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    sheet_teams = []

    def parse_sheet(ws, prefixes, default_cat=None):
        col_map = {}
        for r in range(1, ws.max_row + 1):
            first = clean_val(ws.cell(r, 1).value)
            if first.lower() == "id team":
                col_map = {}
                for c in range(1, ws.max_column + 1):
                    h = clean_val(ws.cell(r, c).value).lower()
                    if h:
                        col_map[h] = c
                continue
            if not first.startswith(prefixes) or not col_map:
                continue
            cat = default_cat or (
                "ci-sd" if first.startswith("SD-") else ("ci-smp" if first.startswith("SMP-") else "ci-sma")
            )
            def get_col(*names):
                for n in names:
                    if n in col_map:
                        return clean_val(ws.cell(r, col_map[n]).value)
                return ""
            sheet_teams.append(
                {
                    "id": first,
                    "category_id": cat,
                    "team_name": get_col("nama tim"),
                    "project_title": get_col("judul karya"),
                    "doc_url": get_col("makalah", "proposal", "full proposal"),
                    "surat_pernyataan": get_col("surat pernyataan"),
                    "video_url": get_col("video"),
                    "dokumen_pendukung": get_col("dokumen pendukung"),
                    "status_karya": get_col("status karya"),
                    "group_name": get_col("grup juri"),
                }
            )

    parse_sheet(wb["Rekap Karya - Creative Robot"], ("SD-", "SMP-", "SMA-"))
    parse_sheet(wb["Rekap Karya - AIoT"], ("AIOT-",), default_cat="aiot")
    return sheet_teams


def main():
    xlsx_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "rekap_karya.xlsx"
    )
    if len(sys.argv) <= 1 or not os.path.exists(xlsx_path):
        print(f"Downloading Google Sheet -> {xlsx_path} ...")
        urllib.request.urlretrieve(SHEET_URL, xlsx_path)

    sheet_teams = load_sheet_teams(xlsx_path)
    print(f"Loaded {len(sheet_teams)} teams from spreadsheet.")

    _, live_teams = api_request("GET", "teams?select=*&limit=500")
    live_online = [t for t in live_teams if t["category_id"] in ONLINE_CATS]
    print(f"Loaded {len(live_online)} existing online teams from Supabase.")

    # Preserve registration metadata (institution, leader, members) by matching team_name
    seed_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "seed_data.json")
    seed_online = []
    if os.path.exists(seed_path):
        with open(seed_path, encoding="utf-8") as sf:
            seed_online = [t for t in json.load(sf).get("teams", []) if t.get("category_id") in ONLINE_CATS]
    meta_pool = live_online + seed_online

    used_live = set()
    meta_by_new_id = {}

    # Pass 1: exact normalized name match within same category
    for st in sheet_teams:
        sn = norm(st["team_name"])
        for idx, lt in enumerate(meta_pool):
            if idx in used_live or lt["category_id"] != st["category_id"]:
                continue
            if norm(lt["team_name"]) == sn:
                meta_by_new_id[st["id"]] = lt
                used_live.add(idx)
                break

    # Pass 2: fuzzy match >= 0.80 within same category
    for st in sheet_teams:
        if st["id"] in meta_by_new_id:
            continue
        sn = norm(st["team_name"])
        best = None
        best_idx = None
        best_score = 0.0
        for idx, lt in enumerate(meta_pool):
            if idx in used_live or lt["category_id"] != st["category_id"]:
                continue
            ln = norm(lt["team_name"])
            ratio = SequenceMatcher(None, sn, ln).ratio()
            if sn and ln and (sn in ln or ln in sn):
                ratio = max(ratio, 0.85)
            if ratio > best_score:
                best_score = ratio
                best = lt
                best_idx = idx
        if best and best_score >= 0.80:
            meta_by_new_id[st["id"]] = best
            used_live.add(best_idx)

    print(f"Matched registration metadata for {len(meta_by_new_id)}/{len(sheet_teams)} teams.")

    now_iso = datetime.now(timezone.utc).isoformat()
    active_ids = set()

    # Pre-flight: verify every judge_id in GROUP_JUDGES exists in Supabase BEFORE writing anything
    _, live_judges = api_request("GET", "judges?select=id&limit=200")
    live_judge_ids = {j["id"] for j in (live_judges or [])}
    needed_judges = {jid for st in sheet_teams for jid in GROUP_JUDGES.get(st["group_name"], [])}
    missing_judges = sorted(needed_judges - live_judge_ids)
    if missing_judges:
        raise RuntimeError(
            f"Aborted BEFORE touching DB: missing judge(s) in Supabase `judges`: {missing_judges}. "
            "Run supabase/add_3_judges_20261203.sql in Supabase SQL Editor first."
        )

    live_by_id = {lt["id"]: lt for lt in live_online}
    has_supporting_col = bool(live_online and "supporting_doc_url" in live_online[0])
    patched_count = 0
    # Update all active online teams in Supabase (skip unchanged rows for speed)
    for st in sheet_teams:
        tid = st["id"]
        active_ids.add(tid)
        sort_num = int(tid.split("-")[1])
        meta = meta_by_new_id.get(tid)

        cur = live_by_id.get(tid)
        notes_obj = {"status_karya": st["status_karya"] or "Sudah"}
        if st["surat_pernyataan"]:
            notes_obj["surat_pernyataan"] = st["surat_pernyataan"]
        if st["dokumen_pendukung"]:
            notes_obj["dokumen_pendukung"] = st["dokumen_pendukung"]
        is_late = (st["status_karya"] or "").strip().lower() == "telat"
        if is_late:
            notes_obj["late_submission"] = True
        if cur and cur.get("committee_notes"):
            try:
                prev_notes = json.loads(cur["committee_notes"])
                if not is_late and prev_notes.get("late_submission"):
                    notes_obj["late_submission"] = True
                if prev_notes.get("is_present"):
                    notes_obj["is_present"] = True
                if prev_notes.get("checked_in_at"):
                    notes_obj["checked_in_at"] = prev_notes["checked_in_at"]
            except Exception:
                pass
        notes_str = json.dumps(notes_obj, ensure_ascii=False)

        update_payload = {
            "team_name": st["team_name"],
            "institution": meta["institution"] if meta else "",
            "leader_name": meta["leader_name"] if meta else "",
            "leader_email": meta["leader_email"] if meta else "",
            "leader_phone_last4": meta["leader_phone_last4"] if meta else "2026",
            "member_1": meta["member_1"] if meta else "",
            "member_2": meta["member_2"] if meta else "",
            "registration_source": meta["registration_source"] if meta else "Reguler",
            "group_name": st["group_name"],
            "project_title": st["project_title"],
            "doc_url": st["doc_url"],
            "video_url": st["video_url"],
            "submitted_at": now_iso if st["status_karya"].lower() in ("sudah", "telat") else None,
            "is_disqualified": False,
            "disqualified_reason": "",
            "committee_notes": notes_str,
            "sort_order": sort_num,
        }
        if has_supporting_col:
            update_payload["supporting_doc_url"] = st["dokumen_pendukung"]
        check_keys = ("team_name", "group_name", "project_title", "doc_url", "video_url", "committee_notes", "is_disqualified", "sort_order") + (("supporting_doc_url",) if has_supporting_col else ())
        if cur and all(cur.get(k) == update_payload.get(k) for k in check_keys):
            continue
        api_request("PATCH", f"teams?id=eq.{urllib.parse.quote(tid)}", update_payload)
        patched_count += 1

    print(f"Synced {len(active_ids)} active online teams ({patched_count} updated in Supabase).")

    # Archive any leftover unused online team slots not in the 121-team sheet
    leftover_ids = [lt["id"] for lt in live_online if lt["id"] not in active_ids]
    for tid in leftover_ids:
        api_request(
            "PATCH",
            f"teams?id=eq.{urllib.parse.quote(tid)}",
            {
                "group_name": "",
                "project_title": "",
                "doc_url": "",
                "video_url": "",
                "submitted_at": None,
                "is_disqualified": True,
                "disqualified_reason": "Tidak terdaftar pada rekap karya babak penyisihan",
                "committee_notes": json.dumps({"archived": True}),
                "sort_order": 999,
            },
        )
    print(f"Archived {len(leftover_ids)} unused online team slots: {leftover_ids}")

    # Zero-downtime diff-based sync of team_allocations (upsert first, then remove obsolete pairs)
    _, cur_allocs = api_request("GET", "team_allocations?select=team_id,judge_id&limit=1000")
    cur_pairs = {(a["team_id"], a["judge_id"]) for a in (cur_allocs or [])}

    # Group teams by group_name in sorted order for balanced Day 1/2/3 split
    by_group = {}
    for st in sheet_teams:
        by_group.setdefault(st["group_name"], []).append(st)

    allocations = []
    for gname, gteams in sorted(by_group.items()):
        panel_judges = GROUP_JUDGES.get(gname)
        if not panel_judges:
            raise RuntimeError(f"Unknown group_name in sheet: {gname}")
        gteams_sorted = sorted(gteams, key=lambda x: int(x["id"].split("-")[1]))
        n = len(gteams_sorted)
        d1_cut = (n + 2) // 3
        d2_cut = d1_cut + ((n + 1) // 3)
        for i, st in enumerate(gteams_sorted):
            day = 1 if i < d1_cut else (2 if i < d2_cut else 3)
            for jid in panel_judges:
                allocations.append(
                    {
                        "team_id": st["id"],
                        "judge_id": jid,
                        "category_id": st["category_id"],
                        "group_name": gname,
                        "assigned_day": day,
                    }
                )

    for i in range(0, len(allocations), 100):
        chunk = allocations[i : i + 100]
        api_request(
            "POST",
            "team_allocations?on_conflict=team_id,judge_id",
            chunk,
            extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )
    desired_pairs = {(a["team_id"], a["judge_id"]) for a in allocations}
    obsolete_pairs = sorted(cur_pairs - desired_pairs)
    for tid, jid in obsolete_pairs:
        api_request(
            "DELETE",
            f"team_allocations?team_id=eq.{urllib.parse.quote(tid)}&judge_id=eq.{urllib.parse.quote(jid)}",
        )
    print(f"Upserted {len(allocations)} team_allocations across {len(by_group)} groups; removed {len(obsolete_pairs)} obsolete slots.")

    print("SYNC COMPLETE!")


if __name__ == "__main__":
    main()
