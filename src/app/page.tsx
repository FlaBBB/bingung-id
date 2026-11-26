// Placeholder until the first L1 screen exists. Must not claim any feature works:
// docs/status.md is the source of truth, and everything there is still 🔴.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">bingung.id</h1>
      <p className="text-lg leading-relaxed">
        Tes diagnostik per topik yang menunjukkan <em>di mana</em> pemahaman
        pemrograman mahasiswa bocor, dan <em>kenapa</em>.
      </p>
      <p className="rounded-md border border-current/20 px-4 py-3 text-sm opacity-80">
        Sedang dibangun. Belum ada fitur yang berjalan di halaman ini.
      </p>
      <p className="text-sm opacity-60">
        STACK 2026 GDGoC ITB · Paguyuban Lara Ati
      </p>
    </main>
  );
}
