"use strict";

const PAGE = 200;
const SHARD = 500;
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

const el = {
  q: document.getElementById("q"),
  pengadaan: document.getElementById("pengadaan"),
  instansi: document.getElementById("instansi"),
  pendidikan: document.getElementById("pendidikan"),
  lokasi: document.getElementById("lokasi"),
  lokasiList: document.getElementById("lokasi-list"),
  tlm: document.getElementById("tlm"),
  counter: document.getElementById("counter"),
  csv: document.getElementById("csv"),
  tbody: document.getElementById("tbody"),
  more: document.getElementById("more"),
  table: document.getElementById("table"),
  kpiTotal: document.getElementById("kpi-total"),
  kpiCpns: document.getElementById("kpi-cpns"),
  kpiPppk: document.getElementById("kpi-pppk"),
  kpiTlm3: document.getElementById("kpi-tlm3"),
  kpiTlm4: document.getElementById("kpi-tlm4"),
  chartInstansi: document.getElementById("chart-instansi"),
  chartJenjang: document.getElementById("chart-jenjang"),
  chartPengadaan: document.getElementById("chart-pengadaan"),
  chartKetat: document.getElementById("chart-ketat"),
  modal: document.getElementById("modal"),
  modalTitle: document.getElementById("modal-title"),
  modalSub: document.getElementById("modal-sub"),
  modalBody: document.getElementById("modal-body"),
};

const ALUR = {
  CPNS: [
    ["Seleksi Administrasi", "Verifikasi berkas dan persyaratan sesuai pengumuman instansi."],
    ["SKD — Tes Kompetensi Dasar", "Berbasis komputer (CAT): TWK, TIU, dan TKP."],
    ["SKB — Seleksi Kompetensi Bidang", "Teknis/manajerial sesuai jabatan, wawancara, dan/atau tes tambahan (kesehatan/jasmani bila disyaratkan)."],
    ["Pengumuman & Integrasi", "Hasil akhir, masa sanggah, lalu penetapan NIP."],
  ],
  PPPK: [
    ["Seleksi Administrasi", "Verifikasi berkas dan persyaratan sesuai pengumuman instansi."],
    ["Seleksi Kompetensi", "Kompetensi teknis, manajerial, dan sosial kultural berbasis komputer."],
    ["Wawancara", "Wawancara berbasis komputer bersama panel instansi."],
    ["Pengumuman & Integrasi", "Hasil akhir, masa sanggah, lalu penetapan perjanjian kerja."],
  ],
};

let DATA = [];
let META = {};
const shardCache = {};
let sortDir = 0;
let sortKey = "jumlah";
let shown = PAGE;
let filtered = [];
let pppkOnly = false;

const norm = (s) => (s || "").toString().toLowerCase();
const lastSeg = (s) => (s || "").split("|").pop().trim();

function option(label) {
  const o = document.createElement("option");
  o.value = label;
  o.textContent = label;
  return o;
}

function jenjangOf(pendidikan) {
  const first = (pendidikan || "").split("|")[0].trim().toUpperCase();
  if (!first) return "";
  if (/^S-?3\b/.test(first)) return "S-3";
  if (/^S-?2\b/.test(first)) return "S-2";
  if (/^S-?1\b/.test(first)) return "S-1";
  if (/^D-?(IV|4)\b/.test(first)) return "D-IV";
  if (/^D-?(III|3)\b/.test(first)) return "D-III";
  if (/^D-?(II|2)\b/.test(first)) return "D-II";
  if (/^D-?(I|1)\b/.test(first)) return "D-I";
  if (/^(SLTA|SMA|SMK|SUPM)\b/.test(first)) return "SLTA";
  if (/PROFESI/.test(first)) return "Profesi";
  if (/SPESIALIS|DOKTER/.test(first)) return "Spesialis";
  return "Lainnya";
}

function rupiahShort(v) {
  if (v === "" || v == null) return "-";
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? "Rp" + (n / 1e6).toFixed(1) + " jt" : "-";
}

function jurusanCount(pendidikan) {
  const tokens = (pendidikan || "").split("|").map((s) => s.trim()).filter(Boolean);
  if (tokens.some((t) => /SEMUA JURUSAN/i.test(t))) return 12;
  return tokens.length || 1;
}

const JENIS_WEIGHT = {
  "UMUM": 15,
  "LULUSAN TERBAIK": 10,
  "PUTRA/PUTRI PAPUA": 8,
  "PENYANDANG DISABILITAS": 5,
};

// Estimasi keketatan 0-100 (proxy): kuota 50% + cakupan jurusan 35% + jenis formasi 15%.
// Bukan jumlah pendaftar aktual (tidak dipublikasikan BKN).
function keketatan(r) {
  const jumlah = Math.max(1, Number(r.jumlah) || 1);
  const kuota = 50 / (1 + 0.35 * (jumlah - 1));
  const jurusan = Math.min(35, 4 * jurusanCount(r.pendidikan));
  const jenis = JENIS_WEIGHT[r.jenis_formasi] != null ? JENIS_WEIGHT[r.jenis_formasi] : 8;
  return Math.round(kuota + jurusan + jenis);
}

function ketatLabel(score) {
  if (score >= 70) return "Tinggi";
  if (score >= 45) return "Sedang";
  return "Rendah";
}

function ketatClass(score) {
  if (score >= 70) return "ketat-tinggi";
  if (score >= 45) return "ketat-sedang";
  return "ketat-rendah";
}

function initOptions() {
  const peng = new Set(), inst = new Set(), jenjang = new Set(), lok = new Set();
  for (const r of DATA) {
    if (r.pengadaan) peng.add(r.pengadaan);
    if (r.instansi) inst.add(r.instansi);
    const j = jenjangOf(r.pendidikan);
    if (j && j !== "-") jenjang.add(j);
    const l = lastSeg(r.lokasi);
    if (l) lok.add(l);
  }
  [...peng].sort().forEach((v) => el.pengadaan.appendChild(option(v)));
  [...inst].sort((a, b) => a.localeCompare(b, "id")).forEach((v) => el.instansi.appendChild(option(v)));
  const order = ["SLTA", "D-I", "D-II", "D-III", "D-IV", "S-1", "S-2", "S-3", "Profesi", "Spesialis", "Lainnya"];
  [...jenjang]
    .sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    })
    .forEach((v) => el.pendidikan.appendChild(option(v)));
  [...lok].sort((a, b) => a.localeCompare(b, "id")).slice(0, 2000).forEach((v) => {
    const o = document.createElement("option");
    o.value = v;
    el.lokasiList.appendChild(o);
  });
}

function tlmMatch(mode, cocok) {
  if (!mode) return true;
  if (mode === "d3") return cocok === "exact_d3" || cocok === "exact_d34";
  if (mode === "d4") return cocok === "exact_d4" || cocok === "exact_d34";
  if (mode === "d34") return cocok === "exact_d3" || cocok === "exact_d4" || cocok === "exact_d34";
  if (mode === "semua_jurusan") return cocok === "semua_jurusan";
  return true;
}

function applyFilter() {
  const q = norm(el.q.value).trim();
  const peng = el.pengadaan.value;
  const inst = el.instansi.value;
  const jenjang = el.pendidikan.value;
  const lok = norm(el.lokasi.value).trim();
  const tlmMode = el.tlm.value;

  filtered = DATA.filter((r) => {
    if (pppkOnly && !norm(r.pengadaan).startsWith("pppk")) return false;
    if (peng && r.pengadaan !== peng) return false;
    if (inst && r.instansi !== inst) return false;
    if (!tlmMatch(tlmMode, r.cocok_tlm)) return false;
    if (jenjang && jenjangOf(r.pendidikan) !== jenjang) return false;
    if (lok && !norm(r.lokasi).includes(lok)) return false;
    if (q) {
      const hay = norm(r.jabatan) + " " + norm(r.instansi) + " " + norm(r.lokasi);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (sortDir) {
    const get = sortKey === "ketat" ? keketatan : (r) => Number(r.jumlah) || 0;
    filtered.sort((a, b) => (get(a) - get(b)) * sortDir);
  }

  shown = PAGE;
  render();
  renderDashboard();
}

function infoBadges(r) {
  const parts = [];
  if (r.cocok_tlm === "exact_d3") parts.push('<span class="badge badge-exact">Tepat D3 TLM</span>');
  if (r.cocok_tlm === "exact_d4") parts.push('<span class="badge badge-exact">Tepat D4 TLM</span>');
  if (r.cocok_tlm === "exact_d34") parts.push('<span class="badge badge-exact">Tepat D3+D4 TLM</span>');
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
    td.colSpan = 9;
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
    mkCell(tr, "Lokasi Penempatan", "lok").textContent = lastSeg(r.lokasi) || "-";
    mkCell(tr, "Kebutuhan", "num").textContent = r.jumlah != null && r.jumlah !== "" ? String(r.jumlah) : "-";
    const score = keketatan(r);
    const ketatCell = mkCell(tr, "Keketatan", "num");
    ketatCell.innerHTML = '<span class="ketat ' + ketatClass(score) + '">' + ketatLabel(score) +
      ' <span class="ketat-score">' + score + '</span></span>';
    const g = (r.gaji_min || r.gaji_max) ? rupiahShort(r.gaji_min) + "–" + rupiahShort(r.gaji_max) : "-";
    mkCell(tr, "Gaji", "num").textContent = g;
    mkCell(tr, "Usia", "num").textContent = (r.usia_min || "-") + "–" + (r.usia_max || "-");
    mkCell(tr, "Info").innerHTML = infoBadges(r);

    frag.appendChild(tr);
  }
  el.tbody.appendChild(frag);
  el.more.hidden = filtered.length <= shown;
}

function kpi(key) {
  const rows = DATA;
  if (key === "total") return rows.length;
  if (key === "cpns") return rows.filter((r) => r.pengadaan === "CPNS").length;
  if (key === "pppk") return rows.filter((r) => norm(r.pengadaan).startsWith("pppk")).length;
  if (key === "tlm3") return rows.filter((r) => tlmMatch("d3", r.cocok_tlm)).length;
  if (key === "tlm4") return rows.filter((r) => tlmMatch("d4", r.cocok_tlm)).length;
  return 0;
}

function renderKpis() {
  const f = (n) => n.toLocaleString("id-ID");
  el.kpiTotal.textContent = f(kpi("total"));
  el.kpiCpns.textContent = f(kpi("cpns"));
  el.kpiPppk.textContent = f(kpi("pppk"));
  el.kpiTlm3.textContent = f(kpi("tlm3"));
  el.kpiTlm4.textContent = f(kpi("tlm4"));
}

function aggregate(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!k || k === "-") continue;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function drawBars(container, entries, limit) {
  container.innerHTML = "";
  const list = limit ? entries.slice(0, limit) : entries;
  if (!list.length) {
    const p = document.createElement("p");
    p.className = "bars-empty";
    p.textContent = "Tidak ada data.";
    container.appendChild(p);
    return;
  }
  const max = Math.max(...list.map((e) => e[1]), 1);
  for (const [label, val] of list) {
    const row = document.createElement("div");
    row.className = "bar-row";
    const name = document.createElement("span");
    name.className = "bar-name";
    name.textContent = label;
    name.title = label;
    const track = document.createElement("span");
    track.className = "bar-track";
    const fill = document.createElement("span");
    fill.className = "bar-fill";
    fill.style.width = (val / max) * 100 + "%";
    track.appendChild(fill);
    const num = document.createElement("span");
    num.className = "bar-val";
    num.textContent = val.toLocaleString("id-ID");
    row.append(name, track, num);
    container.appendChild(row);
  }
}

function renderDashboard() {
  const topInst = aggregate(filtered, (r) => r.instansi).slice(0, 10);
  const byJenjang = aggregate(filtered, (r) => jenjangOf(r.pendidikan));
  const byPeng = aggregate(filtered, (r) => r.pengadaan);
  const byKetat = aggregate(filtered, (r) => ketatLabel(keketatan(r)))
    .sort((a, b) => ["Rendah", "Sedang", "Tinggi"].indexOf(a[0]) - ["Rendah", "Sedang", "Tinggi"].indexOf(b[0]));
  drawBars(el.chartInstansi, topInst);
  drawBars(el.chartJenjang, byJenjang);
  drawBars(el.chartPengadaan, byPeng);
  drawBars(el.chartKetat, byKetat);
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

function section(title) {
  const h = document.createElement("h3");
  h.textContent = title;
  return h;
}

function renderLokasi(body, lokasi) {
  body.appendChild(section("Lokasi Penempatan"));
  const segs = (lokasi || "").split("|").map((s) => s.trim()).filter(Boolean);
  const box = document.createElement("div");
  box.className = "lokasi-box";
  if (!segs.length) {
    box.textContent = "-";
  } else {
    segs.forEach((s, i) => {
      const span = document.createElement("span");
      span.className = i === segs.length - 1 ? "lokasi-final" : "lokasi-up";
      span.textContent = s;
      box.appendChild(span);
      if (i < segs.length - 1) {
        const sep = document.createElement("span");
        sep.className = "lokasi-sep";
        sep.textContent = "›";
        box.appendChild(sep);
      }
    });
  }
  body.appendChild(box);
}

function renderSyarat(body, text) {
  body.appendChild(section("Persyaratan"));
  const items = String(text || "").split(/\n|(?:^|\s)- /).map((s) => s.trim()).filter(Boolean);
  if (!items.length) {
    const p = document.createElement("p");
    p.textContent = "-";
    body.appendChild(p);
    return;
  }
  const ul = document.createElement("ul");
  ul.className = "syarat-list";
  for (const it of items) {
    const li = document.createElement("li");
    li.textContent = it;
    ul.appendChild(li);
  }
  body.appendChild(ul);
}

function renderAlur(body, pengadaan) {
  body.appendChild(section("Alur Seleksi"));
  const isPppk = norm(pengadaan).startsWith("pppk");
  const steps = isPppk ? ALUR.PPPK : ALUR.CPNS;
  const ol = document.createElement("ol");
  ol.className = "alur-steps";
  for (const [title, desc] of steps) {
    const li = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = title;
    const span = document.createElement("span");
    span.textContent = desc;
    li.append(strong, span);
    ol.appendChild(li);
  }
  body.appendChild(ol);
  const note = document.createElement("p");
  note.className = "alur-note-inline";
  note.textContent = "Alur umum. Rincian tahapan & jadwal mengikuti pengumuman resmi instansi.";
  body.appendChild(note);
}

async function openModal(idx) {
  const r = DATA[idx];
  if (!r) return;
  el.modalTitle.textContent = r.jabatan || "Detail Formasi";
  el.modalSub.textContent = [r.instansi, lastSeg(r.lokasi)].filter(Boolean).join(" · ");
  el.modalBody.textContent = "Memuat…";
  el.modal.hidden = false;

  const sid = Math.floor(idx / SHARD);
  const arr = await loadShard(sid);
  const d = arr[idx % SHARD];
  if (!d) { el.modalBody.textContent = "Detail tidak tersedia."; return; }

  const gaji = (d.gaji_min || d.gaji_max)
    ? rupiah.format(Number(d.gaji_min || 0)) + " – " + rupiah.format(Number(d.gaji_max || 0))
    : "-";

  const body = el.modalBody;
  body.innerHTML = "";

  const grid = document.createElement("div");
  grid.className = "modal-facts";
  const facts = [
    ["Pengadaan", r.pengadaan || "-"],
    ["Jenis Formasi", r.jenis_formasi || "-"],
    ["Kebutuhan", r.jumlah != null && r.jumlah !== "" ? String(r.jumlah) : "-"],
    ["Usia", (r.usia_min || "-") + "–" + (r.usia_max || "-")],
    ["Gaji", gaji],
    ["Butuh STR", String(r.butuh_str) === "1" ? "Ya" : "Tidak"],
  ];
  for (const [k, v] of facts) {
    const f = document.createElement("div");
    f.className = "fact";
    const kk = document.createElement("span");
    kk.className = "fact-k";
    kk.textContent = k;
    const vv = document.createElement("span");
    vv.className = "fact-v";
    vv.textContent = v;
    f.append(kk, vv);
    grid.appendChild(f);
  }
  body.appendChild(grid);

  renderLokasi(body, r.lokasi);

  const score = keketatan(r);
  body.appendChild(section("Estimasi Keketatan"));
  const kbox = document.createElement("div");
  kbox.className = "ketat-box " + ketatClass(score);
  kbox.innerHTML =
    '<div class="ketat-head"><span class="ketat ' + ketatClass(score) + '">' + ketatLabel(score) +
    '</span><span class="ketat-big">' + score + '/100</span></div>' +
    '<p class="ketat-note">Estimasi dari kuota, cakupan jurusan &amp; jenis formasi. Bukan jumlah pendaftar aktual (tidak dipublikasikan BKN).</p>';
  body.appendChild(kbox);

  body.appendChild(section("Deskripsi Pekerjaan"));
  const desc = document.createElement("p");
  desc.className = "desc-text";
  desc.textContent = d.jobdesc || "-";
  body.appendChild(desc);

  renderSyarat(body, d.persyaratan);
  renderAlur(body, r.pengadaan);
}

function closeModal() { el.modal.hidden = true; }

function resetFilters() {
  el.q.value = "";
  el.pengadaan.value = "";
  el.instansi.value = "";
  el.pendidikan.value = "";
  el.lokasi.value = "";
  el.tlm.value = "";
}

function wire() {
  let t;
  el.q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(applyFilter, 150); });
  el.lokasi.addEventListener("input", () => { clearTimeout(t); t = setTimeout(applyFilter, 150); });
  el.pengadaan.addEventListener("change", () => { pppkOnly = false; applyFilter(); });
  el.instansi.addEventListener("change", applyFilter);
  el.pendidikan.addEventListener("change", applyFilter);
  el.tlm.addEventListener("change", applyFilter);
  el.csv.addEventListener("click", downloadCsv);
  el.more.addEventListener("click", () => { shown += PAGE; render(); });

  document.querySelectorAll(".kpi").forEach((card) => {
    card.addEventListener("click", () => {
      const key = card.dataset.kpi;
      pppkOnly = key === "pppk";
      resetFilters();
      if (key === "cpns") el.pengadaan.value = "CPNS";
      else if (key === "tlm3") el.tlm.value = "d3";
      else if (key === "tlm4") el.tlm.value = "d4";
      applyFilter();
    });
  });

  document.querySelectorAll('th[data-sort]').forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortKey !== key) { sortKey = key; sortDir = -1; }
      else sortDir = sortDir === 1 ? -1 : 1;
      document.querySelectorAll('th[data-sort]').forEach((o) => o.setAttribute("aria-sort", "none"));
      th.setAttribute("aria-sort", sortDir === 1 ? "ascending" : "descending");
      applyFilter();
    });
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
  renderKpis();
  applyFilter();
}

boot();
