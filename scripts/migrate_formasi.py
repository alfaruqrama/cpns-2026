#!/usr/bin/env python3
"""Migrasi formasi dari web/formasi.json (+ detail shards) ke tabel Supabase `formasi`.

Butuh env:
  SUPABASE_URL=https://xxxx.supabase.co
  SUPABASE_SERVICE_KEY=...   # service_role, JANGAN di frontend

Jalankan: python3 scripts/migrate_formasi.py
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
SHARD = 500
BATCH = 500

COLMAP = {
    "event": "event",
    "pengadaan": "pengadaan",
    "instansi": "instansi",
    "jabatan": "jabatan",
    "kode": "kode",
    "jenis_formasi": "jenis_formasi",
    "pendidikan": "pendidikan",
    "lokasi": "lokasi",
    "jumlah": "jumlah",
    "usia_min": "usia_min",
    "usia_max": "usia_max",
    "disabilitas": "disabilitas",
    "butuh_str": "butuh_str",
    "gaji_min": "gaji_min",
    "gaji_max": "gaji_max",
    "cocok_tlm": "cocok_tlm",
}


def env(name):
    v = os.environ.get(name)
    if not v:
        sys.exit(f"Missing env {name}")
    return v


def load_rows():
    payload = json.loads((WEB / "formasi.json").read_text(encoding="utf-8"))
    dict_list, str_cols = payload["dict"], set(payload["str_cols"])
    cols = payload["cols"]

    detail = {}
    for shard_file in sorted((WEB / "detail").glob("*.json")):
        sid = int(shard_file.stem)
        items = json.loads(shard_file.read_text(encoding="utf-8"))
        for i, d in enumerate(items):
            detail[sid * SHARD + i] = d

    rows = []
    for idx, raw in enumerate(payload["rows"]):
        rec = {}
        for i, col in enumerate(cols):
            rec[COLMAP[col]] = dict_list[raw[i]] if i in str_cols else raw[i]
        d = detail.get(idx, {})
        rec["jobdesc"] = d.get("jobdesc", "")
        rec["persyaratan"] = d.get("persyaratan", "")
        rows.append(rec)
    return rows


def post(url, key, table, batch):
    body = json.dumps(batch, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        f"{url}/rest/v1/{table}",
        data=body,
        method="POST",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.status


def main():
    url = env("SUPABASE_URL").rstrip("/")
    key = env("SUPABASE_SERVICE_KEY")

    # Bersihkan dulu agar idempoten
    req = urllib.request.Request(
        f"{url}/rest/v1/formasi?id=not.is.null",
        method="DELETE",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
    )
    try:
        urllib.request.urlopen(req, timeout=60)
        print("Data formasi lama dihapus.")
    except Exception as e:
        print(f"Lewati hapus (mungkin kosong): {e}")

    rows = load_rows()
    print(f"{len(rows)} formasi akan di-insert…")
    for i in range(0, len(rows), BATCH):
        status = post(url, key, "formasi", rows[i:i + BATCH])
        print(f"  batch {i // BATCH + 1}: {status} ({min(i + BATCH, len(rows))}/{len(rows)})")
    print("Selesai.")


if __name__ == "__main__":
    main()