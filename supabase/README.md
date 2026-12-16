# Setup Supabase — CASN 2026

Backend: **Supabase (Postgres)**. Frontend tetap statik di GitHub Pages.

## 1. Buat project
1. https://supabase.com/dashboard → **New project** → pilih region **Southeast Asia (Singapore)**.
2. Simpan **Database password**.

## 2. Jalankan skema
1. Buka **SQL Editor** → New query.
2. Tempel isi `supabase/setup.sql` → **Run**.
   (Duplikat dari `schema.sql`; salah satu cukup.)

## 3. Ambil kredensial
**Project Settings → API**:
- `Project URL` → `SUPABASE_URL`
- `anon public` key → `SUPABASE_ANON_KEY`
- `service_role` key → **rahasia**, hanya untuk migrasi (langkah 5). Jangan ke frontend.

Salin ke frontend:
```sh
cp web/js/config.example.js web/js/config.js
# isi SUPABASE_URL dan SUPABASE_ANON_KEY
```

## 4. Aktifkan login Google
1. **Authentication → Providers → Google** → Enable.
2. Ikuti instruksi (buat OAuth client di Google Cloud Console), tempel Client ID/Secret.
3. **Authentication → URL Configuration**:
   - Site URL: `https://alfaruqrama.github.io/cpns-2026/`
   - Redirect URLs: `https://alfaruqrama.github.io/cpns-2026/**`, `http://localhost:8000/**`

> Email+password bawaan dibatasi 2 email/jam. Untuk publik, mulai dengan Google saja.

## 5. Migrasi data formasi
```sh
export SUPABASE_URL="https://xxxx.supabase.co"
export SUPABASE_SERVICE_KEY="service_role_key"
python3 scripts/migrate_formasi.py
```
Script menghapus `formasi` lama lalu insert ulang (idempoten), 500 baris/batch.

## 6. Jadikan admin (untuk CRUD soal)
```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'email-kamu@gmail.com');
```

## Skema
| Tabel | Isi | Akses |
|---|---|---|
| `profiles` | role user/admin | self + admin |
| `topik` | kategori materi/soal | publik baca |
| `soal` | bank soal + pembahasan | publik (`published`), admin tulis |
| `formasi` | hasil scraping BKN | publik baca |
| `progres` | riwayat jawaban | pemilik |
| `bookmark` | soal disimpan | pemilik |
| `tryout_result` | skor tryout | pemilik |

RLS aktif di semua tabel. `is_admin()` SECURITY DEFINER menghindari rekursi policy.

## Catatan free tier
- 2 project aktif, DB 500 MB, egress 5 GB/bulan.
- Project **pause** setelah ~1 minggu sepi (data aman, resume 1 klik, jendela 1 tahun). Traffic publik harian mencegah pause.
- Ada pertanyaan lebih lanjut? cek usage di dashboard.