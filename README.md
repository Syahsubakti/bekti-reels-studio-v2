# Bekti Reels Studio v2 — Pabrik Video Otomatis (Opsi C Hybrid)

Cukup unggah **1 file MP3** ke folder `public/` lalu klik **Run workflow** di GitHub Actions.
Server GitHub otomatis menjalankan:
1. **Whisper AI** — sinkronisasi kata hingga ketepatan milidetik (subtitle karaoke tidak akan meleset).
2. **Sutradara AI (Gemini)** — memecah narasi menjadi 6–10 adegan, bilah skala progres atas, angka statistik, dan momen Smart PiP karakter di pojok kiri bawah.
3. **Aset Visual Hybrid Realistis (Opsi C)** — mengambil video nyata HD dari **Pexels** sekaligus menciptakan ilustrasi sains realistis lewat **Gemini AI**.
4. **Sound Design Otomatis** — musik latar sinematik + efek suara transisi (*boom, whoosh, tick, ding, warning*).
5. **Render Cloud 1080x1920 MP4** — tanpa membebani laptop.

---

## Pengaturan Kunci API (Hanya Dilakukan 1 Kali!)

1. **Dapatkan Kunci Pexels (100% Gratis):**
   - Daftar di `https://www.pexels.com/api/` lalu salin **API Key** yang muncul.
2. **Dapatkan Kunci Gemini (Google AI Studio):**
   - Buka `https://aistudio.google.com/apikey` → klik **Create API Key** lalu salin kuncinya.
3. **Pasang di GitHub Secrets:**
   - Buka repositori GitHub ini → klik tab **Settings** (ikon gerigi di kanan atas).
   - Di menu kiri, klik **Secrets and variables** → pilih **Actions**.
   - Klik tombol hijau **New repository secret**:
     - Secret 1: Name = `GEMINI_API_KEY`, Value = *(tempel kunci Gemini)* → **Add secret**.
     - Secret 2: Name = `PEXELS_API_KEY`, Value = *(tempel kunci Pexels)* → **Add secret**.

---

## Cara Pakai Harian (Tanpa Coding & Tanpa Desain)

1. Masuk ke folder `public/` di GitHub → unggah file `.mp3` narasi ElevenLabs (hapus MP3 episode lama agar sistem membaca episode terbaru).
2. Buka tab **Actions** → pilih **Render Bekti Reels Auto v2 (Opsi C Hybrid)** → klik **Run workflow**.
3. Setelah centang hijau (±3–5 menit), klik judul prosesnya → gulir ke **Artifacts** → unduh **`bekti-reels-v2-mp4`**.
