# Catatan untuk Fikri: kualitas concept map + integrasi ke monorepo

Tanggal: 28 Nov 2026 · Branch: `feat/integrate-prototype` · Basis: PR #1 (`feat/bun-elysia-prototype`)

Isi catatan ini: apa yang berubah di kode kamu, kenapa, buktinya, dan apa yang masih kurang. Kalau mau
lanjut ngoding, mulai dari bagian **Cara lanjut kerja** di bawah.

## 1. Masalahnya

Peta referensi dari prototype terasa lemah. Contoh kuliah Big O (fixture lama):

- satu hub `jumlah tahapan` / `jumlah data (N)` yang ditunjuk 5 proposisi;
- link kosong yang bisa ditukar-tukar: "O(1) memiliki", "O(N) mengikuti", "O(N²) meningkat", "Big O notation
  menjelaskan", "contoh dari" ×4;
- tidak ada root, tidak ada cross-link, cluster binary search terpisah.

Untuk Kit-Build ini fatal: kalau link bisa dipasang di beberapa pasangan konsep, kesalahan siswa tidak lagi
menunjuk ke miskonsepsi tertentu.

## 2. Riset

Ringkasan lengkap + referensi terverifikasi ada di `docs/research/concept-map-quality.md`. Intinya (§0):

1. Satu focus question, satu root (Novak & Cañas).
2. Hierarki + cross-link, bukan bintang; maksimal ~4 relasi masuk/keluar per konsep (Kinchin: "spoke").
3. Label konsep pendek, link spesifik yang membentuk kalimat benar. Ada stoplist Tier A/B/C untuk link kosong.
4. Grounded: konsep dari kata-kata dosen, proposisi punya evidence verbatim.
5. Cakupan ide kunci kuliah, tanpa yang tidak diajarkan.
6. Diagnostik: tiap link cocok hanya untuk pasangannya.

§4.1 = cek deterministik (HARD/SOFT), §4.2 = protokol LLM judge, §4.3 = definisi GOOD/ACCEPTABLE/REJECT.

## 3. Yang berubah di kode

### Integrasi (merge commit `6ead54e`, history kamu tetap ada)

| Dulu (`feat/bun-elysia-prototype`) | Sekarang |
|---|---|
| `server/src/index.ts` (Elysia sendiri, CORS, port sendiri) | `apps/api/src/routes/prototype.ts`, plugin `prototypeRoutes` di server yang sama dengan landing |
| `server/src/lib/*`, `server/tests` | `apps/api/src/lib/*`, `apps/api/tests` |
| `web/src/*` di `/` | `apps/web/src/app/*`, dilayani di **`/app`**; landing tetap di `/` |
| `docker-compose.yml`, `scripts/dev.sh` | dihapus; satu image, pipeline deploy yang sudah ada |
| `bun.lock` di-gitignore | di-commit |

Env: `LLM_API_KEY`, `LLM_BASE_URL` (default InferHub), `LLM_MODEL` (default `cb/deepseek-v4.1-flash`).
Produksi sengaja **tanpa** key sampai route LLM punya rate limit (lihat S1–S3 di audit).

### Kualitas peta

| File | Perubahan |
|---|---|
| `apps/api/src/lib/quality.ts` (baru) | `checkQuality()` = rubrik §4.1: link Tier A/B/C, hub, fan-out, keterhubungan, root, level, cross-link, ukuran, grounding label. `qualityProblems()` = umpan balik repair. |
| `apps/api/src/lib/draft.ts` | `fallbackDraft()` dihapus: kalau 3 attempt tidak menghasilkan draft yang bisa dirakit, `draft: null` dan UI bilang jujur ("No usable map after 3 attempts"). Repair loop sekarang memakai `validateDraft` **+** `qualityProblems`. Setelah 3 attempt, draft model terbaik yang bisa dirakit dipakai (dengan `problems`), fallback ekstraktif hanya kalau tidak ada yang bisa dirakit. Balasan model yang rusak (`DraftReplyError`) masuk repair loop, bukan jadi 502. |
| `apps/api/src/lib/prompt.ts` | `extract-3` → `extract-5`: focus question + root, ukuran menurut panjang transkrip, konsep perantara, aturan struktur, stoplist link, aturan makna (subjek, kekuatan klaim, kategori contoh, kontras). `extract-6` (link wording, §3 catatanmu): link dibaca dulu sebagai kalimat utuh, kosakata link 1–3 kata yang bisa dipakai ulang (definisi/contoh/komposisi/syarat/aksi/sebab/perbandingan/tujuan), terjemahan harfiah dilarang (`mengilustrasikan`/`menggambarkan`/`mendemonstrasikan` → `adalah contoh`, `menggantikan` → `dapat diganti dengan`), label co-variation dilarang (`bertambah seiring`, `seiring dengan`), enam pasang SALAH → BENAR, dan konsep harus membawa kualifikasi yang dibutuhkan klaim ("Fibonacci rekursif"). |
| `apps/api/src/lib/quality.ts` (extract-6) | Cek link baru, semuanya HARD: > 3 kata, terjemahan harfiah (Tier D, dengan penggantinya dikutip balik ke model), co-variation (Tier E, dilewati kalau dinegasi — "tidak bertambah seiring" itu klaim invariansi), label konsep muncul di dalam link. Pesannya berawalan `proposition N:` supaya `classifyProblems` mengirimnya ke stage relasi, bukan stage konsep. |
| `apps/api/src/lib/llm.ts` | Retry 429/503 dengan backoff; concept stage dipakai ulang kalau yang salah cuma relasinya; label yang ditulis di posisi key di-resolve ke key-nya. |
| `apps/api/src/lib/kit.ts` | **Bug:** `normaliseDraft` dulu menggabungkan label yang saling memuat ("exception" ⊂ "exception handling", "search" ⊂ "linear search"). Hasilnya proposisi seperti "throw melempar exception handling". Sekarang hanya label yang bedanya kata generik ("Big O" = "Big O notation"). `root`/`focusQuestion` ikut dibawa. |
| `scripts/fixtures/*.json` | Peta demo offline Big O dan OOP ditulis ulang; dua-duanya gagal rubrik sebelumnya. `bun run fixture` sekarang menolak fixture yang gagal HARD check. |
| `scripts/eval-maps.ts` (baru) | `bun run eval:maps`: pipeline produksi pada `test-transcripts/`, skor rubrik + judge dari keluarga model lain, laporan di `eval-results/` (gitignored). |
| `docs/agent-prd.md` | Invariant 2 & 4, pipeline, failure taxonomy, prompt rules, acceptance criteria disesuaikan. |

## 4. Bukti (eval live)

Generator `cb/deepseek-v4.1-flash` (InferHub). Judge `ag/gemini-3.8-flash-high` (cadangan `zai/glm-5.3`).
**Judge belum dikalibrasi terhadap nilai dosen**, jadi angkanya sinyal regresi antar versi, bukan bukti
kualitas absolut. Transkrip: 5 transkrip pendek + 1 kuliah Big O penuh (29k karakter).

| Prompt | Run | GOOD | ACCEPTABLE | REJECT | ERROR (infra) | Catatan |
|---|---|---|---|---|---|---|
| extract-3 (punya kamu) | 6 | 0 | 0 | 6 | – | semua gagal HARD check; judge tidak tersedia saat itu |
| extract-4 | 6 | 1 | 1 | 1 | 3 | 3 "error" = bug parse → 502 (sudah diperbaiki) |
| extract-4 + fix loop | 12 | 1 | 2 | 9 | – | HARD lolos di 7/12; judge menemukan salah makna |
| extract-5 | 12 | 0 | 3 | 2 | 7 | 7 = InferHub 503 / budget reasoning habis, bukan kualitas |
| extract-6 (dibatalkan) | 12 | 1 | 0 | 9 | 2 | "maksimal satu link taksonomi" bikin root jadi daun dan peta terpecah di 5 peta → di-revert ke extract-5 |
| **extract-5 (final, route `-sg`)** | 12 | **2** | **3** | 7 | 0 | Big O pendek #1 dan Big O penuh #1 GOOD; HARD lolos di 8/12; 2 run exception handling kena fallback ekstraktif |
| **extract-6 (link wording, route `-sg`)** | 6 | **0** | **0** | **2** | **3** | 3 transkrip saja (rekursi ×3, exception handling, searching ×2); judge timeout di **semua** run (`judgement: null`), jadi tidak ada run yang bisa dinilai GOOD/ACCEPTABLE dan 3 ERROR itu timeout 90 s, bukan vonis kualitas; 2 REJECT struktural (cross-link hilang, hub 4/10), 1 NO MAP karena label nyaris duplikat (`Fibonacci tanpa memoisasi` / `Memoisasi`). Pilihan kata link: **0 dari 47** proposisi yang sampai ke murid memakai label terlarang, **0** link lebih dari 3 kata, **47/47** terbaca sebagai kalimat (dinilai sendiri, belum ada rating dosen) |

Catatan angka: 2 dari 7 REJECT itu peta fallback ekstraktif (exception handling #1 dan #2). Fallback itu sudah
**dihapus** — dengan kode sekarang dua run itu jadi `NO MAP`, bukan peta sampah. Jadi dari peta yang benar-benar
sampai ke murid: GOOD 2 · ACCEPTABLE 3 · REJECT 5, plus 2 "tidak ada peta". Angka eval di atas tidak saya jalankan
ulang setelah penghapusan itu; yang berubah hanya perilaku saat tidak ada draft yang bisa dirakit.

Pola kegagalan yang tersisa menurut judge (bukan menurut cek struktur):

- arah/kekuatan klaim: "data terurut **mempercepat** binary search" padahal dosen bilang syarat;
- daftar jenis dipetakan sebagai "Big O mencakup O(1) / meliputi O(N) / termasuk O(N²)": benar tapi bisa
  ditukar, dan definisi tiap jenis hilang;
- ide yang ditekankan dosen terlewat (throw vs throws, nilai atomik di 1NF, transitif di 3NF).

## 5. Yang masih kurang

Kualitas peta:

- [ ] Rate reasoning DeepSeek: di 2 attempt, model menghabiskan seluruh budget (3000+14000 token) untuk berpikir
      dan tidak mengeluarkan JSON. Sekarang balasan kosong dikirim ke repair loop (bukan 502), tapi kalau 3 attempt
      habis begitu semua, hasilnya `NO MAP`. Naikkan `maxTokens` relation stage atau turunkan `reasoning_effort`.
- [ ] Kalibrasi judge: minta dosen/asisten menilai ~20 peta dengan rubrik §4.2, cek korelasi dengan judge.
- [ ] Layout peta referensi (`ReferenceMap.tsx`): dagre belum menaruh root di atas, jadi hierarki tidak
      terlihat. Pakai `draft.root` (sudah ada di respons API) sebagai rank 0.
- [ ] Tampilkan `focusQuestion` di board; sekarang hanya ada di respons API.
- [ ] Cek pertanyaan pre/post vs peta: item belum dicek terhadap proposisi peta.

Dari audit PR #1 (`../audit-bun-elysia-prototype.md`), belum dikerjakan:

- **K1** urutan opsi & label topik membocorkan jawaban · **K2** re-draft membuat item pre/post tidak cocok ·
  **K3** diagnosis membocorkan proposisi referensi · **K4** langkah yang sudah selesai belum dikunci ·
  **K5** kunci jawaban dikirim ke client.
- **S1–S8** keamanan: route LLM tanpa rate limit/abuse guard, CSRF via `text/plain`, DoS `/api/diagnose`,
  file report bisa memenuhi disk, idle timeout 30 s vs LLM 150 s, dll. **S1–S3 wajib sebelum `LLM_API_KEY`
  dipasang di produksi.**

## 6. Cara lanjut kerja

```bash
git fetch origin
git switch feat/integrate-prototype     # bukan feat/bun-elysia-prototype lagi
bun install
cp .env.example .env.local              # isi LLM_API_KEY
bun run dev                             # api :3000, web :5173 → buka /app
bun run test && bun run typecheck && bun run lint
bun run eval:maps --only 05 --runs 2    # setiap ubah prompt: bump PROMPT_VERSION dulu
```

Aturan: ubah prompt → bump `PROMPT_VERSION` → jalankan `eval:maps` → tempel ringkasan laporan di PR.
Tambah guard → tambah test di `apps/api/tests/`. Merge ke `main` = deploy produksi, jadi lewat PR saja.
