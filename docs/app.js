"use strict";

const PAGE = 200;
const SHARD = 500;
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

const el = {
  q: document.getElementById("q"),
  pengadaan: document.getElementById("pengadaan"),
  instansi: document.getElementById("instansi"),
  pendidikan: document.getElementById("pendidikan"),
  tlm: document.getElementById("tlm"),
  counter: document.getElementById("counter"),
  csv: document.getElementById("csv"),
  tbody: document.getElementById("tbody"),
  more: document.getElementById("more"),
  table: document.getElementById("table"),
  modal: document.getElementById("modal"),
  modalTitle: document.getElementById("modal-title"),
  modalSub: document.getElementById("modal-sub"),
  modalBody: document.getElementById("modal-body"),
};

let DATA = [];
let META = {};
const shardCache = {};
let sortDir = 0;
let shown = PAGE;
let filtered = [];

const norm = (s) => (s || "").toString().toLowerCase();

function option(label) {
  const o = document.createElement("option");
  o.value = label;
  o.textContent = label;
  return o;
}

function jenjangOf(pendidikan) {
  const first = (pendidikan || "").split("|")[0].trim();
  const m = first.match(/^(S-?3|S-?2|S-?1|D-?IV|D-?4|D-?III|D-?3|D-?II|D-?2|D-?1|SLTA|SMA|SMK)/i);
  return m ? m[1].toUpperCase() : first || "-";
}

function rupiahShort(v) {
  if (v === "" || v == null) return "-";
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? "Rp" + (n / 1e6).toFixed(1) + " jt" : "-";
}

function initOptions() {
  const peng = new Set(), inst = new Set(), jenjang = new Set();
  for (const r of DATA) {
    if (r.pengadaan) peng.add(r.pengadaan);
    if (r.instansi) inst.add(r.instansi);
    const j = jenjangOf(r.pendidikan);
    if (j && j !== "-") jenjang.add(j);
  }
  [...peng].sort().forEach((v) => el.pengadaan.appendChild(option(v)));
  [...inst].sort((a, b) => a.localeCompare(b, "id")).forEach((v) => el.instansi.appendChild(option(v)));
  const order = ["SLTA", "SMA", "SMK", "D-1", "D-2", "D-3", "D-4", "D-III", "D-IV", "S-1", "S-2", "S-3"];
  [...jenjang]
    .sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    })
    .forEach((v) => el.pendidikan.appendChild(option(v)));
}

function applyFilter() {
  const q = norm(el.q.value).trim();
  const peng = el.pengadaan.value;
  const inst = el.instansi.value;
  const jenjang = el.pendidikan.value;
  const onlyTlm = el.tlm.checked;

  filtered = DATA.filter((r) => {
    if (peng && r.pengadaan !== peng) return false;
    if (inst && r.instansi !== inst) return false;
    if (onlyTlm && !r.cocok_tlm) return false;
    if (jenjang && jenjangOf(r.pendidikan) !== jenjang) return false;
    if (q) {
      const hay = norm(r.jabatan) + " " + norm(r.instansi) + " " + norm(r.lokasi);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortDir) {
    filtered.sort((a, b) => ((Number(a.jumlah) || 0) - (Number(b.jumlah) || 0)) * sortDir);
  }

  shown = PAGE;
  render();
}

function infoBadges(r) {
  const parts = [];
  if (r.cocok_tlm === "exact") parts.push('<span class="badge badge-exact">Tepat D3 TLM</span>');
  if (r.cocok_tlm === "semua_jurusan") parts.push('<span class="badge badge-semua">Semua Jurusan</span>');
  if (String(r.butuh_str) === "1") parts.push('<span class="badge badge-str">Butuh STR</span>');
  if (String(r.disabilitas) === "1") parts.push('<span class="badge badge-dif">Disabilitas</span>');
  if (!parts.length) parts.push('<span class="badge badge-info">-</span>');
  return parts.join("");
}

function mkCell(tr, label, cls) {
  const td = document.createElement("td");
  if (label) td.dataset.label = label;
  if (cls) td.className = cls;
  tr.appendChild(td);
  return td;
}

function render() {
  const total = DATA.length;
  el.counter.innerHTML =
    "Menampilkan <strong>" + filtered.length.toLocaleString("id-ID") +
    "</strong> dari <strong>" + total.toLocaleString("id-ID") + "</strong> formasi";
  el.csv.disabled = filtered.length === 0;

  el.tbody.innerHTML = "";
  if (filtered.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "empty";
    td.textContent = "Tidak ada formasi yang cocok dengan filter.";
    tr.appendChild(td);
    tr.style.cursor = "default";
    el.tbody.appendChild(tr);
    el.more.hidden = true;
    return;
  }

  const frag = document.createDocumentFragment();
  for (const r of filtered.slice(0, shown)) {
    const tr = document.createElement("tr");
    tr.tabIndex = 0;
    tr.dataset.idx = r.idx;
    tr.title = "Klik untuk detail";

    mkCell(tr, "Instansi").textContent = r.instansi || "-";
    mkCell(tr, "Jabatan").textContent = r.jabatan || "-";
    mkCell(tr, "Pendidikan", "pend").textContent = r.pendidikan || "-";
    const lokTxt = (r.lokasi || "-").split("|").pop().trim() || (r.lokasi || "-");
    mkCell(tr, "Lokasi", "lok").textContent = lokTxt;
    mkCell(tr, "Kebutuhan", "num").textContent = r.jumlah != null && r.jumlah !== "" ? String(r.jumlah) : "-";
    const g = (r.gaji_min || r.gaji_max) ? rupiahShort(r.gaji_min) + "–" + rupiahShort(r.gaji_max) : "-";
    mkCell(tr, "Gaji", "num").textContent = g;
    mkCell(tr, "Usia", "num").textContent = (r.usia_min || "-") + "–" + (r.usia_max || "-");
    mkCell(tr, "Info").innerHTML = infoBadges(r);

    frag.appendChild(tr);
  }
  el.tbody.appendChild(frag);
  el.more.hidden = filtered.length <= shown;
}

const CSV_COLS = [
  ["event", "Event"], ["pengadaan", "Jenis Pengadaan"], ["instansi", "Instansi"],
  ["jabatan", "Nama Jabatan"], ["kode", "Kode Jabatan"], ["jenis_formasi", "Jenis Formasi"],
  ["pendidikan", "Kualifikasi Pendidikan"], ["lokasi", "Lokasi Formasi"],
  ["jumlah", "Jumlah Kebutuhan"], ["usia_min", "Usia Min"], ["usia_max", "Usia Max"],
  ["gaji_min", "Gaji Min"], ["gaji_max", "Gaji Max"], ["disabilitas", "Disabilitas"],
  ["butuh_str", "Butuh STR"], ["cocok_tlm", "Cocok D3 TLM"],
];

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /["\n,;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function downloadCsv() {
  const lines = [CSV_COLS.map((c) => c[1]).join(",")];
  for (const r of filtered) lines.push(CSV_COLS.map(([k]) => csvCell(r[k])).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "formasi-casn-2026.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

function loadShard(sid) {
  if (!shardCache[sid]) {
    shardCache[sid] = fetch("detail/" + sid + ".json").then((r) => r.json()).catch(() => []);
  }
  return shardCache[sid];
}

async function openModal(idx) {
  const r = DATA[idx];
  if (!r) return;
  el.modalTitle.textContent = r.jabatan || "Detail Formasi";
  el.modalSub.textContent = [r.instansi, r.lokasi].filter(Boolean).join(" · ");
  el.modalBody.textContent = "Memuat…";
  el.modal.hidden = false;

  const sid = Math.floor(idx / SHARD);
  const arr = await loadShard(sid);
  const d = arr[idx % SHARD];
  if (!d) { el.modalBody.textContent = "Detail tidak tersedia."; return; }

  const gaji = (d.gaji_min || d.gaji_max)
    ? rupiah.format(Number(d.gaji_min || 0)) + " – " + rupiah.format(Number(d.gaji_max || 0))
    : "-";

  el.modalBody.innerHTML = "";
  const g = document.createElement("p");
  g.className = "gaji";
  g.textContent = "Estimasi penghasilan: " + gaji;
  el.modalBody.appendChild(g);
  const addSection = (title, text) => {
    const h = document.createElement("h3");
    h.textContent = title;
    const p = document.createElement("div");
    p.textContent = text || "-";
    el.modalBody.append(h, p);
  };
  addSection("Deskripsi Pekerjaan", d.jobdesc);
  addSection("Persyaratan", d.persyaratan);
}

function closeModal() { el.modal.hidden = true; }

function wire() {
  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(applyFilter, 150); });
  el.pengadaan.addEventListener("change", applyFilter);
  el.instansi.addEventListener("change", applyFilter);
  el.pendidikan.addEventListener("change", applyFilter);
  el.tlm.addEventListener("change", applyFilter);
  el.csv.addEventListener("click", downloadCsv);
  el.more.addEventListener("click", () => { shown += PAGE; render(); });

  el.table.querySelector('th[data-sort="jumlah"]').addEventListener("click", (e) => {
    sortDir = sortDir === 1 ? -1 : 1;
    e.currentTarget.setAttribute("aria-sort", sortDir === 1 ? "ascending" : "descending");
    applyFilter();
  });

  el.tbody.addEventListener("click", (e) => {
    const tr = e.target.closest("tr");
    if (tr && tr.dataset.idx != null) openModal(Number(tr.dataset.idx));
  });
  el.tbody.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const tr = e.target.closest("tr");
      if (tr && tr.dataset.idx != null) { e.preventDefault(); openModal(Number(tr.dataset.idx)); }
    }
  });

  el.modal.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.modal.hidden) closeModal(); });
}

function decode(payload) {
  const dict = payload.dict;
  const strCols = new Set(payload.str_cols);
  const cols = payload.cols;
  return payload.rows.map((row, idx) => {
    const obj = { idx };
    cols.forEach((c, i) => { obj[c] = strCols.has(i) ? dict[row[i]] : row[i]; });
    return obj;
  });
}

async function boot() {
  try {
    const res = await fetch("formasi.json");
    META = await res.json();
    DATA = decode(META);
  } catch (err) {
    el.counter.textContent = "Gagal memuat data. Jalankan lewat server HTTP: python3 -m http.server -d web";
    return;
  }
  initOptions();
  wire();
  applyFilter();
}

boot();
