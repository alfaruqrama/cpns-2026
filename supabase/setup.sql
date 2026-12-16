-- Skema CASN 2026 untuk Supabase. Tempel di SQL Editor lalu Run.
-- File ini duplikat dari schema.sql agar mudah dibuka dari dashboard.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user','admin')),
  display_name text,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table if not exists public.topik (
  id text primary key,
  rumpun text not null,
  judul text not null,
  deskripsi text,
  urutan int not null default 0
);

create table if not exists public.soal (
  id uuid primary key default gen_random_uuid(),
  topik_id text not null references public.topik(id) on delete cascade,
  pertanyaan text not null,
  pilihan jsonb not null default '[]'::jsonb,
  jawaban text not null,
  skor jsonb,
  pembahasan text,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists soal_topik_idx on public.soal(topik_id) where published;

create table if not exists public.formasi (
  id uuid primary key default gen_random_uuid(),
  event text, pengadaan text, instansi text, jabatan text, kode text,
  jenis_formasi text, pendidikan text, lokasi text,
  jumlah int, usia_min int, usia_max int,
  disabilitas text, butuh_str text, gaji_min bigint, gaji_max bigint,
  cocok_tlm text, jobdesc text, persyaratan text
);
create index if not exists formasi_instansi_idx on public.formasi(instansi);
create index if not exists formasi_pengadaan_idx on public.formasi(pengadaan);

create table if not exists public.progres (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  soal_id uuid not null references public.soal(id) on delete cascade,
  benar boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists progres_user_idx on public.progres(user_id);

create table if not exists public.bookmark (
  user_id uuid not null references auth.users(id) on delete cascade,
  soal_id uuid not null references public.soal(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, soal_id)
);

create table if not exists public.tryout_result (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  jenis text not null,
  skor jsonb not null,
  benar int, total int,
  created_at timestamptz not null default now()
);
create index if not exists tryout_user_idx on public.tryout_result(user_id);

alter table public.profiles       enable row level security;
alter table public.topik          enable row level security;
alter table public.soal           enable row level security;
alter table public.formasi        enable row level security;
alter table public.progres        enable row level security;
alter table public.bookmark       enable row level security;
alter table public.tryout_result  enable row level security;

create policy topik_baca   on public.topik   for select using (true);
create policy soal_baca    on public.soal    for select using (published or public.is_admin());
create policy formasi_baca on public.formasi for select using (true);

create policy topik_admin   on public.topik   for all using (public.is_admin()) with check (public.is_admin());
create policy soal_admin    on public.soal    for all using (public.is_admin()) with check (public.is_admin());
create policy formasi_admin on public.formasi for all using (public.is_admin()) with check (public.is_admin());

create policy profil_self_baca on public.profiles for select using (auth.uid() = id or public.is_admin());
create policy profil_self_ubah on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy progres_owner on public.progres       for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy bookmark_owner on public.bookmark      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy tryout_owner   on public.tryout_result for all using (auth.uid() = user_id) with check (auth.uid() = user_id);