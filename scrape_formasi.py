#!/usr/bin/env python3
"""Scrape formasi CASN 2026 (CPNS+PPPK) dari API publik SSCASN BKN -> Excel + web JSON."""
import argparse
import gzip
import json
import urllib.request
from pathlib import Path

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

BASE = "https://api-rekrutmen.bkn.go.id/portal/api"
OUT = Path(__file__).with_name("formasi-casn-2026.xlsx")
WEB = Path(__file__).with_name("web")

# ponytail: 1 endpoint publik, 1 request per event. Tambah pagination/filter server-side
# hanya kalau BKN mengubah /spf/:event_id jadi per-halaman.
HEADERS = {
    "Origin": "https://sscasn.bkn.go.id",
    "User-Agent": "Mozilla/5.0",
    "Accept-Encoding": "gzip",
}
COLS = [
    ("nama_event", "Event"),
    ("jenis_pengadaan", "Jenis Pengadaan"),
    ("instansi", "Instansi"),
    ("nama_jabatan", "Nama Jabatan"),
    ("jabatan_kode", "Kode Jabatan"),
    ("jenis_formasi", "Jenis Formasi"),
    ("nama_pendidikan", "Kualifikasi Pendidikan"),
    ("lokasi_formasi", "Lokasi Formasi"),
    ("jumlah", "Jumlah Kebutuhan"),
    ("usia_min", "Usia Min"),
    ("usia_max", "Usia Max"),
    ("penghasilan_min", "Penghasilan Min"),
    ("penghasilan_max", "Penghasilan Max"),
    ("is_disabilitas", "Disabilitas"),
    ("is_butuh_str", "Butuh STR"),
    ("jobdesc", "Deskripsi Pekerjaan"),
    ("persyaratan", "Persyaratan"),
]
NUMERIC = {"jumlah", "usia_min", "usia_max", "penghasilan_min", "penghasilan_max"}
WIDTHS = [26, 15, 30, 32, 14, 16, 55, 55, 13, 9, 9, 15, 15, 11, 10, 60, 60]


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read()
        if resp.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
    return json.loads(raw)["data"]


def cocok_tlm(pendidikan):
    tokens = {t.strip().upper() for t in (pendidikan or "").split("|")}
    has_d3 = "D-III TEKNOLOGI LABORATORIUM MEDIS" in tokens
    has_d4 = any(
        t.startswith("D-IV ") and "LABORATORIUM MED" in t and "TEKNOLOGI LABORATORIUM MEDIS" in t
        for t in tokens
    )
    if has_d3 and has_d4:
        return "exact_d34"
    if has_d4:
        return "exact_d4"
    if has_d3:
        return "exact_d3"
    if "D-III SEMUA JURUSAN" in tokens:
        return "semua_jurusan"
    return ""


def num(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return v


def flat(v):
    if isinstance(v, list):
        v = "\n".join(f"- {x.get('nama', x)}" if isinstance(x, dict) else str(x) for x in v)
    return ILLEGAL_CHARACTERS_RE.sub("", str(v))[:32767]


def row(r):
    vals = []
    for key, _ in COLS:
        v = r.get(key, "")
        vals.append(num(v) if key in NUMERIC else flat(v))
    vals.append(cocok_tlm(r.get("nama_pendidikan", "")))
    return vals


def write_sheet(ws, rows):
    ws.append([label for _, label in COLS] + ["Cocok D3 TLM"])
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for r in rows:
        ws.append(row(r))
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    for i, w in enumerate(WIDTHS + [14], 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for c in ws[1]:
        c.alignment = Alignment(vertical="top", wrap_text=True)


def detail_of(r):
    return {
        "jobdesc": flat(r.get("jobdesc", "")),
        "persyaratan": flat(r.get("persyaratan", "")),
        "gaji_min": num(r.get("penghasilan_min", "")),
        "gaji_max": num(r.get("penghasilan_max", "")),
    }


SHARD = 500
WEB_COLS = [
    "event", "pengadaan", "instansi", "jabatan", "kode", "jenis_formasi",
    "pendidikan", "lokasi", "jumlah", "usia_min", "usia_max",
    "disabilitas", "butuh_str", "gaji_min", "gaji_max", "cocok_tlm",
]
# indeks kolom yang di-intern sebagai string (sisanya angka)
WEB_STR_COLS = [0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 15]


def write_web(rows):
    WEB.mkdir(exist_ok=True)
    detail_dir = WEB / "detail"
    detail_dir.mkdir(exist_ok=True)

    dict_list, dict_idx = [], {}

    def intern(s):
        s = "" if s is None else str(s)
        i = dict_idx.get(s)
        if i is None:
            i = len(dict_list)
            dict_idx[s] = i
            dict_list.append(s)
        return i

    out_rows = []
    shards = {}
    for n, r in enumerate(rows):
        raw = [
            r.get("nama_event", ""), r.get("jenis_pengadaan", ""), r.get("instansi", ""),
            r.get("nama_jabatan", ""), r.get("jabatan_kode", ""), r.get("jenis_formasi", ""),
            r.get("nama_pendidikan", ""), r.get("lokasi_formasi", ""),
            num(r.get("jumlah", "")), num(r.get("usia_min", "")), num(r.get("usia_max", "")),
            r.get("is_disabilitas", ""), r.get("is_butuh_str", ""),
            num(r.get("penghasilan_min", "")), num(r.get("penghasilan_max", "")),
            cocok_tlm(r.get("nama_pendidikan", "")),
        ]
        out_rows.append([intern(v) if i in WEB_STR_COLS else v for i, v in enumerate(raw)])
        shards.setdefault(n // SHARD, []).append(detail_of(r))

    (WEB / "formasi.json").write_text(
        json.dumps({"cols": WEB_COLS, "str_cols": WEB_STR_COLS, "dict": dict_list, "rows": out_rows},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8")

    for old in detail_dir.glob("*.json"):
        old.unlink()
    for shard_id, items in shards.items():
        (detail_dir / f"{shard_id}.json").write_text(
            json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    fsize = (WEB / "formasi.json").stat().st_size
    dsize = sum(p.stat().st_size for p in detail_dir.glob("*.json"))
    print(f"web/formasi.json: {len(out_rows)} baris, {fsize // 1024} KB, {len(dict_list)} string unik")
    print(f"web/detail/*.json: {len(shards)} shard, {dsize // 1024} KB total (dimuat per klik)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--web", action="store_true", help="emit web/formasi.json + detail.json")
    ap.add_argument("--no-excel", action="store_true", help="lewati pembuatan Excel")
    args = ap.parse_args()

    events = fetch(f"{BASE}/event")
    all_rows, khusus = [], []
    for ev in events:
        rows = fetch(f"{BASE}/spf/{ev['event_id']}")
        print(f"{ev['nama_event']}: {len(rows)} baris")
        all_rows.extend(rows)
        khusus.extend(r for r in rows if cocok_tlm(r.get("nama_pendidikan", "")))

    assert khusus and all(cocok_tlm(r["nama_pendidikan"]) for r in khusus)

    if not args.no_excel:
        wb = Workbook()
        write_sheet(wb.active, all_rows)
        wb.active.title = "Semua_Formasi"
        write_sheet(wb.create_sheet("Khusus_TLM"), khusus)
        wb.save(OUT)
        print(f"Semua_Formasi: {len(all_rows)} baris")
        print(f"Khusus_TLM: {len(khusus)} baris "
              f"(D3={sum(cocok_tlm(r['nama_pendidikan']) in ('exact_d3','exact_d34') for r in khusus)}, "
              f"D4={sum(cocok_tlm(r['nama_pendidikan']) in ('exact_d4','exact_d34') for r in khusus)}, "
              f"semua_jurusan={sum(cocok_tlm(r['nama_pendidikan'])=='semua_jurusan' for r in khusus)})")
        print(f"Tersimpan: {OUT}")

    if args.web:
        write_web(all_rows)


if __name__ == "__main__":
    main()
