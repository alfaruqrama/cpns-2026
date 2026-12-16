// Klien Supabase. Jika config.js belum diisi, `supabase` bernilai null dan app
// otomatis jatuh ke mode statik (localStorage). Lihat js/config.example.js.
let supabase = null;
try {
  const cfg = await import("./config.js");
  if (cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("YOUR-PROJECT")) {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    supabase = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
} catch {
  // config.js belum ada -> mode statik
}

export { supabase };

export async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data?.user ?? null;
}

export async function signInWithGoogle(redirectTo) {
  if (!supabase) return { error: new Error("Supabase belum dikonfigurasi") };
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: redirectTo || location.href },
  });
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
}

// Simpan hasil latihan ke DB bila login; no-op bila mode statik.
export async function catatProgres(soalId, benar) {
  if (!supabase) return;
  const user = await currentUser();
  if (!user) return;
  await supabase.from("progres").insert({ user_id: user.id, soal_id: soalId, benar });
}

export async function simpanTryout({ jenis, skor, benar, total }) {
  if (!supabase) return;
  const user = await currentUser();
  if (!user) return;
  await supabase.from("tryout_result").insert({ user_id: user.id, jenis, skor, benar, total });
}