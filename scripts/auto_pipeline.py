import io
import json
import os
import re
import time
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

import requests
from faster_whisper import WhisperModel
from PIL import Image

AUDIO_PATH = "public/audio.mp3"
GEN_DIR = "public/generated"
TIMELINE_OUT = "src/data/timeline.json"

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
PEXELS_API_KEY = os.environ.get("PEXELS_API_KEY", "").strip()
SERIES_TITLE = os.environ.get("SERIES_TITLE", "MITOS VS FAKTA").strip() or "MITOS VS FAKTA"
WHISPER_MODEL_NAME = os.environ.get("WHISPER_MODEL", "small").strip() or "small"
VIDEO_FPS = int(os.environ.get("VIDEO_FPS", "30") or "30")

HEADERS_WEB = {
    "User-Agent": "BektiReelsStudio/2.1 (Educational Science Video Pipeline; GitHub Actions)"
}

# Penanda global agar tidak mengulang panggilan jika kuota gambar Gemini habis (429)
GEMINI_IMAGE_DISABLED = False


# ---------------------------------------------------------------------------
# 1. TRANSKRIPSI PRESISI PER KATA DENGAN WHISPER AI
# ---------------------------------------------------------------------------
def transcribe_audio(audio_path: str) -> Tuple[float, List[Dict[str, Any]], List[Dict[str, Any]]]:
    print(f"[1/4] Memindai audio dengan Whisper AI (model: {WHISPER_MODEL_NAME})...")
    model = WhisperModel(WHISPER_MODEL_NAME, device="cpu", compute_type="int8")
    segments_gen, info = model.transcribe(
        audio_path,
        language="id",
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 350},
    )

    segments: List[Dict[str, Any]] = []
    words: List[Dict[str, Any]] = []

    for seg in segments_gen:
        seg_text = seg.text.strip()
        if not seg_text:
            continue
        segments.append(
            {
                "start": round(float(seg.start), 3),
                "end": round(float(seg.end), 3),
                "text": seg_text,
            }
        )
        if seg.words:
            for w in seg.words:
                token = w.word.strip()
                if token:
                    words.append(
                        {
                            "word": token,
                            "start": round(float(w.start), 3),
                            "end": round(float(w.end), 3),
                        }
                    )

    duration = float(getattr(info, "duration", 0.0) or 0.0)
    if duration <= 0 and segments:
        duration = float(segments[-1]["end"]) + 0.5
    duration = round(max(5.0, duration), 3)

    print(f"    -> Durasi audio: {duration:.2f} detik | {len(segments)} segmen | {len(words)} kata.")
    return duration, segments, words


# ---------------------------------------------------------------------------
# 2. PENGELOMPOKAN SUBTITLE KARAOKE PENDEK (4-5 KATA PER KAPSUL)
# ---------------------------------------------------------------------------
def build_caption_chunks(words: List[Dict[str, Any]], max_words: int = 5) -> List[Dict[str, Any]]:
    if not words:
        return []
    chunks: List[Dict[str, Any]] = []
    current: List[Dict[str, Any]] = []

    for idx, w in enumerate(words):
        current.append(w)
        token = w["word"]
        ends_sentence = bool(re.search(r"[.!?,;:]$", token))
        next_gap = (words[idx + 1]["start"] - w["end"]) if idx + 1 < len(words) else 0.0
        long_pause = next_gap > 0.45

        if len(current) >= max_words or (ends_sentence and len(current) >= 2) or long_pause:
            chunks.append(
                {
                    "start": current[0]["start"],
                    "end": current[-1]["end"],
                    "words": current,
                }
            )
            current = []

    if current:
        chunks.append(
            {
                "start": current[0]["start"],
                "end": current[-1]["end"],
                "words": current,
            }
        )

    for i in range(len(chunks) - 1):
        gap = chunks[i + 1]["start"] - chunks[i]["end"]
        if 0 < gap < 0.25:
            chunks[i]["end"] = chunks[i + 1]["start"]

    return chunks


# ---------------------------------------------------------------------------
# 3. SUTRADARA AI (GEMINI MODEL TERBARU + DETEKSI OTOMATIS)
# ---------------------------------------------------------------------------
def extract_json_object(raw_text: str) -> Dict[str, Any]:
    text = raw_text.strip()
    if "```" in text:
        match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
        if match:
            text = match.group(1)
    start_idx = text.find("{")
    end_idx = text.rfind("}")
    if start_idx != -1 and end_idx != -1:
        text = text[start_idx : end_idx + 1]
    return json.loads(text)


def discover_text_models(client: Any) -> List[str]:
    priority = [
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
        "gemini-2.5-flash-lite",
        "gemini-flash-latest",
    ]
    discovered: List[str] = []
    try:
        for m in client.models.list():
            name = getattr(m, "name", "") or ""
            short = name.replace("models/", "")
            methods = getattr(m, "supported_actions", None) or getattr(
                m, "supported_generation_methods", None
            ) or []
            if "gemini" in short and "flash" in short and "image" not in short and "tts" not in short:
                if not methods or any("generateContent" in str(x) for x in methods):
                    if short not in priority and short not in discovered:
                        discovered.append(short)
    except Exception:
        pass
    return priority + discovered[:4]


def direct_with_gemini(
    duration: float, segments: List[Dict[str, Any]]
) -> Optional[Dict[str, Any]]:
    if not GEMINI_API_KEY:
        print("[2/4] GEMINI_API_KEY belum dipasang -> memakai Sutradara Cadangan otomatis.")
        return None

    try:
        from google import genai
        from google.genai import types
    except Exception as exc:
        print(f"[2/4] Gagal memuat SDK google-genai: {exc}")
        return None

    client = genai.Client(api_key=GEMINI_API_KEY)
    transcript_lines = "\n".join(
        [f"[{s['start']:.2f}s - {s['end']:.2f}s] {s['text']}" for s in segments]
    )

    prompt = f"""Bertindaklah sebagai sutradara video dokumenter sains vertikal (9:16 Facebook Reels) bergaya modern futuristik.
Tugas utama adalah membaca transkrip narasi berdurasi {duration:.2f} detik di bawah ini, lalu merancang storyboard JSON yang SINKRON 100% dengan waktu ucapannya.

TRANSKRIP BERWAKTU:
{transcript_lines}

ATURAN KETAT STORYBOARD:
1. Pecah video menjadi 6 sampai 9 adegan (`scenes`) yang saling menyambung rapat dari `start: 0.0` hingga `end: {duration:.2f}` tanpa celah waktu kosong.
2. `progress_steps`: buat tepat 5 label tahapan sangat singkat (1-2 kata HURUF BESAR, maks 10 karakter) untuk bilah progres atas layar, misal: ["MITOS", "ANALOGI", "SUHU 37°C", "GULA", "SOLUSI"].
3. Setiap adegan wajib memilih `media_type`:
   - `"video"` untuk adegan nyata keseharian (misal: menuang air es, es teh manis, orang makan, gelas embun, gula pasir).
   - `"image"` untuk adegan sains/konsep/anatomi/ilustrasi realistis (misal: visual 3D medis lambung 37°C, enzim memecah lemak, kuah bakso dingin dengan lemak putih).
4. `pexels_query`: 2-3 kata kunci bahasa Inggris yang jelas dan umum untuk pencarian foto/video nyata (contoh: "iced water glass", "iced tea sugar", "meatball soup bowl").
5. `image_prompt`: prompt bahasa Inggris detail, fotorealistis sinematik vertikal 9:16, pencahayaan dramatis dokumenter sains 8K, TANPA TEKS atau tulisan apa pun di dalam gambar.
6. `character_mode` untuk karakter host 2D:
   - Adegan pertama (pembuka) dan terakhir (penutup CTA) gunakan `"pip"` atau `"hero"`.
   - Adegan tengah gunakan `"hidden"` saat visual utama butuh fokus penuh, dan gunakan `"pip"` (pojok kiri bawah) HANYA pada 2-3 momen reaksi kuat (tertawa, terkejut, rahasia).
7. `pose` (angka 1 sampai 9):
   1=Menyapa, 2=Terkejut, 3=Bingung, 4=Berpikir, 5=Acung Jempol, 6=Rahasia/Berbisik, 7=Tertawa, 8=Menegaskan, 9=Salam Penutup.
8. `sfx`: pilih satu: `"boom"`, `"whoosh"`, `"tick"`, `"ding"`, `"warning"`, `"pop"`.
9. `accent`: pilih satu: `"amber"`, `"cyan"`, `"emerald"`, `"crimson"`, `"gold"`.
10. `camera_motion`: pilih satu: `"zoom_in"`, `"zoom_out"`, `"pan_left"`, `"pan_right"`.
11. `headline`: judul sangat singkat (2-5 kata HURUF BESAR) yang merangkum inti adegan (JANGAN memotong kalimat mentah).
12. `metric_value`: angka/fakta singkat mencolok jika relevan (misal `"37°C"`, `"0 KKAL"`), atau `""` jika tidak ada angka.
13. `metric_label`: penjelasan 1-3 kata di bawah angka metric, atau `""`.

KELUARKAN HANYA JSON VALID dengan struktur persis berikut:
{{
  "topic_title": "Judul Topik Singkat",
  "progress_steps": ["STEP 1", "STEP 2", "STEP 3", "STEP 4", "STEP 5"],
  "scenes": [
    {{
      "id": 1,
      "start": 0.0,
      "end": 8.0,
      "step_index": 0,
      "badge": "MITOS POPULER",
      "headline": "AIR ES BEKUKAN LEMAK?",
      "metric_value": "",
      "metric_label": "",
      "accent": "amber",
      "media_type": "video",
      "pexels_query": "iced water glass",
      "image_prompt": "Cinematic close-up photography of a frosted glass of crystal clear iced water on a dark slate table, dramatic studio rim lighting, photorealistic 8k science documentary, vertical 9:16, no text",
      "sfx": "boom",
      "character_mode": "pip",
      "pose": 1,
      "camera_motion": "zoom_in"
    }}
  ]
}}
"""

    models_to_try = discover_text_models(client)
    for model_name in models_to_try:
        try:
            print(f"[2/4] Sutradara AI ({model_name}) sedang menyusun storyboard & visual...")
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.4,
                    response_mime_type="application/json",
                ),
            )
            data = extract_json_object(resp.text or "")
            if isinstance(data.get("scenes"), list) and len(data["scenes"]) >= 2:
                print(f"    -> Storyboard sukses ({model_name}): {len(data['scenes'])} adegan dirancang.")
                return data
        except Exception as exc:
            print(f"    -> Model {model_name} gagal ({str(exc)[:180]}), mencoba cadangan...")

    return None


def build_fallback_plan(duration: float, segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    print("[2/4] Menyusun storyboard otomatis dari segmen Whisper...")
    target_scenes = min(8, max(4, len(segments)))
    step_dur = duration / target_scenes
    accents = ["amber", "cyan", "emerald", "crimson", "emerald", "gold"]
    sfx_list = ["boom", "whoosh", "ding", "warning", "tick", "ding"]
    motions = ["zoom_in", "pan_left", "zoom_out", "pan_right"]
    poses = [1, 4, 7, 8, 6, 2, 5, 9]

    scenes = []
    for i in range(target_scenes):
        st = round(i * step_dur, 3)
        en = round(duration if i == target_scenes - 1 else (i + 1) * step_dur, 3)
        mid = (st + en) / 2.0
        matching_text = ""
        for seg in segments:
            if seg["start"] <= mid <= seg["end"] or (seg["start"] >= st and seg["start"] < en):
                matching_text = seg["text"]
                break
        headline = " ".join(matching_text.split()[:4]).upper() or f"POIN {i + 1}"
        char_mode = "pip" if i in (0, 2, target_scenes - 1) else "hidden"
        scenes.append(
            {
                "id": i + 1,
                "start": st,
                "end": en,
                "step_index": min(4, int((i / max(1, target_scenes - 1)) * 4)),
                "badge": "FAKTA SAINS" if i > 0 else "MITOS VS FAKTA",
                "headline": headline[:32],
                "metric_value": "",
                "metric_label": "",
                "accent": accents[i % len(accents)],
                "media_type": "video" if i % 2 == 0 else "image",
                "pexels_query": "science laboratory macro",
                "image_prompt": (
                    "Cinematic dark scientific documentary visual, moody emerald and gold lighting, "
                    "shallow depth of field, photorealistic 8k vertical 9:16, no text"
                ),
                "sfx": sfx_list[i % len(sfx_list)],
                "character_mode": char_mode,
                "pose": poses[i % len(poses)],
                "camera_motion": motions[i % len(motions)],
            }
        )

    return {
        "topic_title": SERIES_TITLE,
        "progress_steps": ["PEMBUKA", "MITOS", "ANALISIS", "FAKTA", "SOLUSI"],
        "scenes": scenes,
    }


def normalize_scenes(plan: Dict[str, Any], duration: float) -> Dict[str, Any]:
    raw_scenes = plan.get("scenes") or []
    valid_accents = {"amber", "cyan", "emerald", "crimson", "gold"}
    valid_sfx = {"boom", "whoosh", "tick", "ding", "warning", "pop"}
    valid_modes = {"hero", "pip", "hidden"}
    valid_motions = {"zoom_in", "zoom_out", "pan_left", "pan_right"}

    cleaned = []
    for idx, sc in enumerate(raw_scenes):
        st = max(0.0, float(sc.get("start", 0.0)))
        en = min(duration, float(sc.get("end", duration)))
        if en <= st:
            en = min(duration, st + 3.0)
        pose_num = max(1, min(9, int(sc.get("pose", 1) or 1)))
        cleaned.append(
            {
                "id": idx + 1,
                "start": round(st, 3),
                "end": round(en, 3),
                "step_index": max(0, min(4, int(sc.get("step_index", 0) or 0))),
                "badge": str(sc.get("badge", "SAINS")).upper()[:24],
                "headline": str(sc.get("headline", "")).upper()[:42],
                "metric_value": str(sc.get("metric_value", "")).upper()[:14],
                "metric_label": str(sc.get("metric_label", "")).upper()[:26],
                "accent": sc.get("accent") if sc.get("accent") in valid_accents else "emerald",
                "media_type": "video" if sc.get("media_type") == "video" else "image",
                "pexels_query": str(sc.get("pexels_query", "science macro dark")).strip(),
                "image_prompt": str(
                    sc.get(
                        "image_prompt",
                        "Photorealistic cinematic science documentary background, dark studio lighting, vertical 9:16, no text",
                    )
                ).strip(),
                "sfx": sc.get("sfx") if sc.get("sfx") in valid_sfx else "whoosh",
                "character_mode": sc.get("character_mode")
                if sc.get("character_mode") in valid_modes
                else "hidden",
                "pose": pose_num,
                "camera_motion": sc.get("camera_motion")
                if sc.get("camera_motion") in valid_motions
                else "zoom_in",
                "asset_path": "",
                "asset_kind": "none",
                "media_duration": 0.0,
            }
        )

    if cleaned:
        cleaned[0]["start"] = 0.0
        for i in range(len(cleaned) - 1):
            cleaned[i]["end"] = cleaned[i + 1]["start"]
            if cleaned[i]["end"] <= cleaned[i]["start"]:
                cleaned[i]["end"] = round(cleaned[i]["start"] + 1.5, 3)
                cleaned[i + 1]["start"] = cleaned[i]["end"]
        cleaned[-1]["end"] = duration

    steps = plan.get("progress_steps") or ["MITOS", "ANALOGI", "SAINS", "FAKTA", "SOLUSI"]
    steps = [str(x).upper()[:12] for x in steps[:5]]
    while len(steps) < 5:
        steps.append(f"TAHAP {len(steps) + 1}")

    return {
        "series": SERIES_TITLE,
        "topic_title": str(plan.get("topic_title", SERIES_TITLE)).upper()[:40],
        "fps": VIDEO_FPS,
        "duration_seconds": duration,
        "progress_steps": steps,
        "scenes": cleaned,
    }


# ---------------------------------------------------------------------------
# 4. PENGAMBIL ASET VISUAL MULTI-LAPIS (ANTI-LIMIT & ANTI-KOSONG)
# ---------------------------------------------------------------------------
def save_validated_image(raw_bytes: bytes, scene_id: int) -> Optional[str]:
    try:
        img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
        w, h = img.size
        if w < 300 or h < 300:
            return None
        out_name = f"scene_{scene_id}.jpg"
        out_path = os.path.join(GEN_DIR, out_name)
        img.save(out_path, "JPEG", quality=92)
        return f"generated/{out_name}"
    except Exception:
        return None


def fetch_pexels_video(query: str, scene_id: int, used_ids: set) -> Optional[Tuple[str, float]]:
    if not PEXELS_API_KEY:
        return None
    url = "https://api.pexels.com/videos/search"
    headers = {"Authorization": PEXELS_API_KEY}
    params = {"query": query, "orientation": "portrait", "per_page": 8, "size": "medium"}
    try:
        r = requests.get(url, headers=headers, params=params, timeout=25)
        r.raise_for_status()
        videos = r.json().get("videos", [])
        if not videos:
            params.pop("orientation", None)
            r = requests.get(url, headers=headers, params=params, timeout=25)
            r.raise_for_status()
            videos = r.json().get("videos", [])
        chosen = next((v for v in videos if v.get("id") not in used_ids), videos[0] if videos else None)
        if not chosen:
            return None
        used_ids.add(chosen.get("id"))
        mp4_files = [f for f in chosen.get("video_files", []) if f.get("file_type") == "video/mp4" and f.get("link")]
        mp4_files.sort(key=lambda f: abs((f.get("width") or 720) - 900))
        if not mp4_files:
            return None
        out_name = f"scene_{scene_id}.mp4"
        out_path = os.path.join(GEN_DIR, out_name)
        with requests.get(mp4_files[0]["link"], stream=True, timeout=60) as dl:
            dl.raise_for_status()
            with open(out_path, "wb") as f:
                for chunk in dl.iter_content(chunk_size=131072):
                    if chunk:
                        f.write(chunk)
        vid_dur = float(chosen.get("duration") or 6.0)
        print(f"    -> [Pexels HD] Adegan {scene_id}: '{query}' -> {out_name}")
        return f"generated/{out_name}", vid_dur
    except Exception as exc:
        print(f"    -> [Pexels skip] Adegan {scene_id}: {str(exc)[:100]}")
        return None


def generate_gemini_native_image(prompt: str, scene_id: int) -> Optional[str]:
    global GEMINI_IMAGE_DISABLED
    if not GEMINI_API_KEY or GEMINI_IMAGE_DISABLED:
        return None
    try:
        from google import genai
        from google.genai import types
    except Exception:
        return None

    client = genai.Client(api_key=GEMINI_API_KEY)
    native_models = ["gemini-2.5-flash-image"]
    for m in native_models:
        try:
            res = client.models.generate_content(
                model=m,
                contents=f"Generate a vertical 9:16 photorealistic image with zero text: {prompt}",
                config=types.GenerateContentConfig(response_modalities=["IMAGE", "TEXT"]),
            )
            for cand in res.candidates or []:
                for part in cand.content.parts or []:
                    inline = getattr(part, "inline_data", None)
                    if inline and getattr(inline, "data", None):
                        rel = save_validated_image(inline.data, scene_id)
                        if rel:
                            print(f"    -> [Gemini Image] Adegan {scene_id} -> {rel}")
                            return rel
        except Exception as exc:
            msg = str(exc)
            print(f"    -> [Gemini Image skip] Adegan {scene_id}: {msg[:110]}")
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg:
                print("    -> Kuota gambar Gemini gratis sedang terbatas -> otomatis beralih ke generator AI & foto HD gratis.")
                GEMINI_IMAGE_DISABLED = True
                return None
    return None


def generate_pollinations_image(prompt: str, scene_id: int) -> Optional[str]:
    clean_prompt = f"{prompt}, ultra realistic photography, cinematic lighting, vertical 9:16, no text, no watermark"
    encoded = urllib.parse.quote(clean_prompt[:420], safe="")
    seed = 1000 + scene_id * 73
    urls = [
        f"https://image.pollinations.ai/prompt/{encoded}?width=768&height=1344&nologo=true&seed={seed}&model=flux",
        f"https://image.pollinations.ai/prompt/{encoded}?width=768&height=1344&nologo=true&seed={seed}",
    ]
    for url in urls:
        try:
            r = requests.get(url, headers=HEADERS_WEB, timeout=55)
            ctype = (r.headers.get("Content-Type") or "").lower()
            if r.status_code == 200 and "image" in ctype and len(r.content) > 15000:
                rel = save_validated_image(r.content, scene_id)
                if rel:
                    print(f"    -> [AI Visual Realistis] Adegan {scene_id} -> {rel}")
                    return rel
        except Exception as exc:
            print(f"    -> [AI Visual retry] Adegan {scene_id}: {str(exc)[:90]}")
        time.sleep(1.5)
    return None


def fetch_openverse_photo(query: str, scene_id: int, used_urls: set) -> Optional[str]:
    url = "https://api.openverse.org/v1/images/"
    for extra in ({"aspect_ratio": "tall"}, {}):
        params = {"q": query, "page_size": 12, **extra}
        try:
            r = requests.get(url, headers=HEADERS_WEB, params=params, timeout=20)
            if r.status_code != 200:
                continue
            results = r.json().get("results", [])
            for item in results:
                img_url = item.get("url")
                w = int(item.get("width") or 0)
                h = int(item.get("height") or 0)
                if not img_url or img_url in used_urls:
                    continue
                if w and h and (w < 600 or h < 600):
                    continue
                try:
                    dl = requests.get(img_url, headers=HEADERS_WEB, timeout=20)
                    if dl.status_code == 200 and len(dl.content) > 20000:
                        rel = save_validated_image(dl.content, scene_id)
                        if rel:
                            used_urls.add(img_url)
                            print(f"    -> [Openverse Foto HD] Adegan {scene_id}: '{query}' -> {rel}")
                            return rel
                except Exception:
                    continue
        except Exception as exc:
            print(f"    -> [Openverse skip] Adegan {scene_id}: {str(exc)[:90]}")
    return None


def fetch_wikimedia_photo(query: str, scene_id: int, used_urls: set) -> Optional[str]:
    url = "https://commons.wikimedia.org/w/api.php"
    params = {
        "action": "query",
        "generator": "search",
        "gsrnamespace": 6,
        "gsrsearch": query,
        "gsrlimit": 10,
        "prop": "imageinfo",
        "iiprop": "url|size|mime",
        "iiurlwidth": 1080,
        "format": "json",
    }
    try:
        r = requests.get(url, headers=HEADERS_WEB, params=params, timeout=20)
        if r.status_code != 200:
            return None
        pages = (r.json().get("query") or {}).get("pages") or {}
        for _, page in pages.items():
            infos = page.get("imageinfo") or []
            if not infos:
                continue
            info = infos[0]
            mime = (info.get("mime") or "").lower()
            if mime not in ("image/jpeg", "image/png", "image/webp"):
                continue
            img_url = info.get("thumburl") or info.get("url")
            if not img_url or img_url in used_urls:
                continue
            try:
                dl = requests.get(img_url, headers=HEADERS_WEB, timeout=20)
                if dl.status_code == 200 and len(dl.content) > 20000:
                    rel = save_validated_image(dl.content, scene_id)
                    if rel:
                        used_urls.add(img_url)
                        print(f"    -> [Wikimedia Foto HD] Adegan {scene_id}: '{query}' -> {rel}")
                        return rel
            except Exception:
                continue
    except Exception as exc:
        print(f"    -> [Wikimedia skip] Adegan {scene_id}: {str(exc)[:90]}")
    return None


def populate_hybrid_assets(timeline: Dict[str, Any]):
    os.makedirs(GEN_DIR, exist_ok=True)
    used_pexels = set()
    used_photo_urls = set()
    print("[3/4] Mengambil & menciptakan aset visual realistis Multi-Lapis...")
    print(f"    -> Status Kunci: GEMINI={'AKTIF' if GEMINI_API_KEY else 'KOSONG'} | PEXELS={'AKTIF' if PEXELS_API_KEY else 'KOSONG'}")

    for sc in timeline["scenes"]:
        sid = sc["id"]
        pref = sc["media_type"]
        query = sc["pexels_query"]
        prompt = sc["image_prompt"]

        # Jalur 1: Video nyata HD dari Pexels (jika kunci tersedia)
        if pref == "video" and PEXELS_API_KEY:
            got = fetch_pexels_video(query, sid, used_pexels)
            if got:
                sc["asset_path"], sc["media_duration"] = got
                sc["asset_kind"] = "video"
                continue

        # Jalur 2: Coba Gemini Native Image (otomatis nonaktif jika kena limit 429)
        img_rel = generate_gemini_native_image(prompt, sid)

        # Jalur 3: Generator Gambar AI Realistis Gratis (Pollinations Flux, tanpa API key)
        if not img_rel:
            img_rel = generate_pollinations_image(prompt, sid)

        # Jalur 4: Foto Nyata HD Gratis (Openverse, tanpa API key)
        if not img_rel:
            img_rel = fetch_openverse_photo(query, sid, used_photo_urls)

        # Jalur 5: Foto & Ilustrasi Sains Nyata Gratis (Wikimedia Commons, tanpa API key)
        if not img_rel:
            img_rel = fetch_wikimedia_photo(query, sid, used_photo_urls)

        if img_rel:
            sc["asset_path"] = img_rel
            sc["asset_kind"] = "image"
        else:
            print(f"    -> [Latar Holografik Cadangan] Adegan {sid} memakai visual futuristik bawaan.")

        time.sleep(0.5)


def main():
    if not os.path.exists(AUDIO_PATH):
        raise FileNotFoundError(f"File {AUDIO_PATH} tidak ditemukan!")

    duration, segments, words = transcribe_audio(AUDIO_PATH)
    caption_chunks = build_caption_chunks(words, max_words=5)

    plan = direct_with_gemini(duration, segments)
    if not plan:
        plan = build_fallback_plan(duration, segments)

    timeline = normalize_scenes(plan, duration)
    timeline["captions"] = caption_chunks

    populate_hybrid_assets(timeline)

    os.makedirs(os.path.dirname(TIMELINE_OUT), exist_ok=True)
    with open(TIMELINE_OUT, "w", encoding="utf-8") as f:
        json.dump(timeline, f, ensure_ascii=False, indent=2)

    print(f"[4/4] Selesai! Timeline presisi tersimpan di {TIMELINE_OUT}.")


if __name__ == "__main__":
    main()
