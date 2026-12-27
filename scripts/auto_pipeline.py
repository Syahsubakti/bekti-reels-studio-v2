import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from faster_whisper import WhisperModel

AUDIO_PATH = "public/audio.mp3"
SCENES_IMAGE_DIR = "public/scenes"
TIMELINE_OUT = "src/data/timeline.json"

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
SERIES_TITLE = os.environ.get("SERIES_TITLE", "FAKTA MEDIS").strip() or "FAKTA MEDIS"
WHISPER_MODEL_NAME = os.environ.get("WHISPER_MODEL", "small").strip() or "small"
VIDEO_FPS = int(os.environ.get("VIDEO_FPS", "30") or "30")

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def natural_sort_key(filename: str) -> List[Any]:
    return [int(c) if c.isdigit() else c.lower() for c in re.split(r"(\d+)", filename)]


def scan_hybrid_scene_images(folder: str = SCENES_IMAGE_DIR) -> List[str]:
    if not os.path.isdir(folder):
        return []
    files = []
    for name in os.listdir(folder):
        if name.startswith("."):
            continue
        if os.path.splitext(name)[1].lower() in IMAGE_EXTS:
            files.append(name)
    files.sort(key=natural_sort_key)
    return [f"scenes/{name}" for name in files]


TYPO_MAP = {
    "kejala": "gejala",
    "gejalah": "gejala",
    "kolestrol": "kolesterol",
    "koronel": "koroner",
    "oksegen": "oksigen",
    "oksijen": "oksigen",
    "ulung": "ulu",
    "-s": "es",
    "-es": "es",
}


def clean_indonesian_token(token: str) -> str:
    raw = token.strip()
    if not raw:
        return ""
    m = re.match(r"^([^A-Za-z0-9-]*)([A-Za-z0-9-]+)([^A-Za-z0-9-]*)$", raw)
    if not m:
        return raw
    pre, core, post = m.groups()
    low = core.lower()
    if low in TYPO_MAP:
        fixed = TYPO_MAP[low]
        if core[0].isupper():
            fixed = fixed.capitalize()
        return f"{pre}{fixed}{post}"
    return raw


def clean_indonesian_sentence(text: str) -> str:
    return " ".join(clean_indonesian_token(w) for w in text.strip().split())


def transcribe_audio(audio_path: str) -> Tuple[float, List[Dict[str, Any]], List[Dict[str, Any]]]:
    print(f"[1/4] Memindai audio dengan Whisper AI (model: {WHISPER_MODEL_NAME})...")
    model = WhisperModel(WHISPER_MODEL_NAME, device="cpu", compute_type="int8")
    segments_gen, info = model.transcribe(
        audio_path,
        language="id",
        initial_prompt=(
            "Edukasi sains dan medis bahasa Indonesia yang jelas. Gejala, serangan jantung, "
            "otot jantung, arteri koroner, plak kolesterol, gumpalan darah, nyeri ulu hati, "
            "keringat dingin, masuk angin, jalur saraf, asam lambung, oksigen, air es, lemak, "
            "empedu, enzim, ginjal, glukosa, insulin."
        ),
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 280},
    )

    segments: List[Dict[str, Any]] = []
    words: List[Dict[str, Any]] = []

    for seg in segments_gen:
        seg_text = clean_indonesian_sentence(seg.text)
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
                token = clean_indonesian_token(w.word)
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


def build_caption_chunks(words: List[Dict[str, Any]], max_words: int = 4) -> List[Dict[str, Any]]:
    if not words:
        return []
    chunks: List[Dict[str, Any]] = []
    current: List[Dict[str, Any]] = []

    for idx, w in enumerate(words):
        current.append(w)
        token = w["word"]
        ends_sentence = bool(re.search(r"[.!?,;:]$", token))
        next_gap = (words[idx + 1]["start"] - w["end"]) if idx + 1 < len(words) else 0.0
        long_pause = next_gap > 0.38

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


def compute_hybrid_beat_windows(
    duration: float, image_paths: List[str], words: List[Dict[str, Any]]
) -> List[Tuple[float, float, str, str]]:
    n_imgs = len(image_paths)
    target_beats = max(n_imgs, min(28, max(8, int(round(duration / 3.2)))))
    ideal_step = duration / target_beats

    cut_points = [0.0]
    for i in range(1, target_beats):
        target_t = i * ideal_step
        best_t = target_t
        best_score = -1e9
        for idx, w in enumerate(words):
            t_end = float(w["end"])
            dist = abs(t_end - target_t)
            if dist > ideal_step * 0.42:
                continue
            gap = (float(words[idx + 1]["start"]) - t_end) if idx + 1 < len(words) else 0.5
            punct = 0.6 if re.search(r"[.!?,;:]$", w["word"]) else 0.0
            score = punct + min(0.5, gap) - dist * 0.65
            if score > best_score:
                best_score = score
                best_t = t_end
        prev_t = cut_points[-1]
        best_t = max(prev_t + 1.8, min(duration - 1.5 * (target_beats - i), best_t))
        cut_points.append(round(best_t, 3))
    cut_points.append(round(duration, 3))

    windows: List[Tuple[float, float, str, str]] = []
    for i in range(target_beats):
        st = cut_points[i]
        en = cut_points[i + 1]
        img_idx = min(n_imgs - 1, int(i * n_imgs / target_beats))
        spoken = " ".join(
            w["word"] for w in words if (w["start"] + w["end"]) * 0.5 >= st and (w["start"] + w["end"]) * 0.5 < en
        ).strip()
        windows.append((st, en, image_paths[img_idx], spoken))
    return windows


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
            methods = (
                getattr(m, "supported_actions", None)
                or getattr(m, "supported_generation_methods", None)
                or []
            )
            if "gemini" in short and "flash" in short and "image" not in short and "tts" not in short:
                if not methods or any("generateContent" in str(x) for x in methods):
                    if short not in priority and short not in discovered:
                        discovered.append(short)
    except Exception:
        pass
    return priority + discovered[:4]


def direct_hybrid_beats_with_gemini(
    client: Any,
    models_to_try: List[str],
    windows: List[Tuple[float, float, str, str]],
) -> Optional[Dict[str, Any]]:
    beat_lines = "\n".join(
        [
            f'Beat {idx + 1} [{st:.2f}s - {en:.2f}s] (gambar: {img}): "{spoken}"'
            for idx, (st, en, img, spoken) in enumerate(windows)
        ]
    )

    prompt = f"""Bertindaklah sebagai sutradara Reels edukasi sains berkecepatan tinggi ala Kurzgesagt (pergantian visual tiap ~3 detik).
Berikut daftar {len(windows)} beat waktu yang SUDAH DIKUNCI ke ilustrasi AI dan ucapan narator:

{beat_lines}

Untuk SETIAP beat (1..{len(windows)}), rancang JSON arahan kinetik yang kontras dan tidak monoton:
1. `topic_title`: judul singkat topik (2-4 kata HURUF BESAR).
2. `progress_steps`: tepat 5 label tahapan singkat (1 kata HURUF BESAR, maks 10 karakter).
3. Di dalam `beats`:
   - `id`: 1..{len(windows)}
   - `step_index`: 0..4
   - `badge`: 1-2 kata HURUF BESAR
   - `headline`: 2-4 kata HURUF BESAR (khusus Beat 1 topik serangan jantung/masuk angin WAJIB `"BUKAN MASUK ANGIN"`)
   - `stat_pop`: stiker fakta kilat 1-2 kata (muncul di detik +1.05, misal `"0% OKSIGEN"`, `"PLAK PECAH!"`, `"SARAF SAMA"`, atau `""`)
   - `camera_motion`: `"zoom_in"`, `"zoom_out"`, `"pan_left"`, `"pan_right"`, `"punch_zoom"`, atau `"tilt_zoom"` (jangan sama 2x berurutan)
   - `transition`: `"iris_wipe"`, `"diagonal_wipe"`, `"slide_left"`, `"slide_up"`, atau `"zoom_cut"`
   - `overlay_fx`: `"alert_pulse"`, `"ekg_line"`, `"sparkles"`, `"warning_rays"`, `"nerve_bolts"`, atau `"hope_glow"`
   - `accent`: `"crimson"`, `"amber"`, `"gold"`, `"cyan"`, atau `"emerald"`
   - `sfx`: `"boom"`, `"whoosh"`, `"pop"`, `"warning"`, `"ding"`, atau `"tick"`
   - `show_host`: `true` HANYA pada beat terakhir, sisanya `false`.

KELUARKAN HANYA JSON VALID:
{{
  "topic_title": "SERANGAN JANTUNG",
  "progress_steps": ["GEJALA", "KORONER", "PLAK", "SARAF", "TINDAKAN"],
  "beats": [
    {{
      "id": 1,
      "step_index": 0,
      "badge": "WASPADA GEJALA",
      "headline": "BUKAN MASUK ANGIN",
      "stat_pop": "CEK GEJALANYA!",
      "camera_motion": "punch_zoom",
      "transition": "zoom_cut",
      "overlay_fx": "alert_pulse",
      "accent": "crimson",
      "sfx": "boom",
      "show_host": false
    }}
  ]
}}"""

    from google.genai import types

    for model_name in models_to_try:
        try:
            print(f"[2/4] Sutradara AI ({model_name}) merancang koreografi {len(windows)} beat cepat (Mode Hibrida)...")
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.45,
                    response_mime_type="application/json",
                ),
            )
            data = extract_json_object(resp.text or "")
            if isinstance(data.get("beats"), list) and len(data["beats"]) >= 2:
                print(f"    -> Koreografi Mode Hibrida sukses ({model_name})!")
                return data
        except Exception as exc:
            print(f"    -> Model {model_name} gagal ({str(exc)[:140]}), mencoba cadangan...")
    return None


def build_hybrid_timeline(
    duration: float,
    windows: List[Tuple[float, float, str, str]],
    ai_data: Optional[Dict[str, Any]],
    captions: List[Dict[str, Any]],
) -> Dict[str, Any]:
    valid_motions = ["punch_zoom", "zoom_in", "pan_right", "zoom_out", "pan_left", "tilt_zoom"]
    valid_trans = ["iris_wipe", "diagonal_wipe", "slide_left", "slide_up", "zoom_cut"]
    valid_fx = ["alert_pulse", "ekg_line", "sparkles", "warning_rays", "nerve_bolts", "hope_glow"]
    valid_accents = ["crimson", "amber", "gold", "cyan", "emerald"]
    valid_sfx = ["boom", "whoosh", "pop", "warning", "ding", "tick"]

    ai_beats_by_id: Dict[int, Dict[str, Any]] = {}
    if ai_data and isinstance(ai_data.get("beats"), list):
        for idx, b in enumerate(ai_data["beats"]):
            bid = int(b.get("id", idx + 1) or (idx + 1))
            ai_beats_by_id[bid] = b

    scenes = []
    n = len(windows)
    for idx, (st, en, img_path, spoken) in enumerate(windows):
        bid = idx + 1
        ab = ai_beats_by_id.get(bid, {})
        words_s = spoken.split()
        fallback_hl = " ".join(words_s[:3]).upper() or f"POIN {bid}"

        prev_same_img = idx > 0 and windows[idx - 1][2] == img_path
        cam = ab.get("camera_motion") if ab.get("camera_motion") in valid_motions else valid_motions[idx % len(valid_motions)]
        if prev_same_img:
            cam = "punch_zoom" if idx % 2 == 1 else "pan_right"

        trans = ab.get("transition") if ab.get("transition") in valid_trans else valid_trans[idx % len(valid_trans)]
        if idx == 0:
            trans = "zoom_cut"

        fx = ab.get("overlay_fx") if ab.get("overlay_fx") in valid_fx else valid_fx[idx % len(valid_fx)]
        accent = ab.get("accent") if ab.get("accent") in valid_accents else valid_accents[idx % len(valid_accents)]
        sfx = ab.get("sfx") if ab.get("sfx") in valid_sfx else ("boom" if idx == 0 else valid_sfx[(idx % (len(valid_sfx) - 1)) + 1])

        scenes.append(
            {
                "id": bid,
                "start": st,
                "end": en,
                "step_index": max(0, min(4, int(ab.get("step_index", int((idx / max(1, n - 1)) * 4)) or 0))),
                "image_path": img_path,
                "zoom_crop_alt": prev_same_img,
                "badge": str(ab.get("badge", "FAKTA SAINS")).upper()[:22],
                "headline": str(ab.get("headline", fallback_hl)).upper()[:36],
                "stat_pop": str(ab.get("stat_pop", "") or "").upper()[:20],
                "camera_motion": cam,
                "transition": trans,
                "overlay_fx": fx,
                "accent": accent,
                "sfx": sfx,
                "show_host": bool(ab.get("show_host", idx == n - 1)),
            }
        )

    steps = (ai_data or {}).get("progress_steps") or ["GEJALA", "PROSES", "PENYEBAB", "MEKANISME", "SOLUSI"]
    steps = [str(x).upper()[:12] for x in steps[:5]]
    while len(steps) < 5:
        steps.append(f"TAHAP {len(steps) + 1}")

    return {
        "render_mode": "hybrid_images",
        "series": SERIES_TITLE,
        "topic_title": str((ai_data or {}).get("topic_title", SERIES_TITLE)).upper()[:36],
        "fps": VIDEO_FPS,
        "duration_seconds": duration,
        "progress_steps": steps,
        "scenes": scenes,
        "captions": captions,
    }


def detect_simulator_by_keywords(text: str) -> Optional[str]:
    low = text.lower()
    if any(k in low for k in ["ulu hati", "masuk angin", "saraf jantung", "jalur saraf", "keringat dingin", "dikira maag", "mirip asam lambung", "bagian bawah jantung", "rasa mual"]):
        return "heart_nerve_referred_pain"
    if any(k in low for k in ["plak", "kolesterol", "gumpalan darah", "trombus", "bekuan darah", "pecah", "menyumbat penuh"]):
        return "plaque_rupture_clot"
    if any(k in low for k in ["serangan jantung", "otot jantung", "arteri koroner", "pembuluh darah jantung", "kekurangan oksigen", "jantung", "koroner"]):
        return "heart_coronary_flow"
    if any(k in low for k in ["empedu", "enzim", "lipase", "emulsi", "hati", "liver"]):
        return "gallbladder_bile"
    if any(k in low for k in ["ginjal", "nefron", "ureter", "urin", "saring darah"]):
        return "kidney_filtration"
    if any(k in low for k in ["insulin", "reseptor", "pintu sel", "glut4", "membran sel", "atp"]):
        return "insulin_gate"
    if any(k in low for k in ["gula darah", "glukosa", "pembuluh darah", "aliran darah", "sel darah"]):
        return "bloodstream_glucose"
    if any(k in low for k in ["lambung", "pencernaan", "asam lambung", "esofagus", "perut"]):
        return "stomach_thermal"
    if any(k in low for k in ["kuah", "bakso", "mangkuk", "lemak padat", "lemak membeku"]):
        return "fat_soup_cooling"
    if any(k in low for k in ["termometer", "37°c", "37 derajat", "suhu tubuh", "0°c"]):
        return "thermometer_compare"
    if any(k in low for k in ["es teh", "teh manis", "tumpukan gula", "kubus gula", "gula berlebih"]):
        return "sugar_stack"
    if any(k in low for k in ["air putih", "0 kalori", "nol kalori", "0 kkal", "air tawar"]):
        return "water_zero_kcal"
    return None


def build_simulator_fallback_timeline(
    duration: float, segments: List[Dict[str, Any]], captions: List[Dict[str, Any]]
) -> Dict[str, Any]:
    target_scenes = max(8, min(18, int(round(duration / 3.5))))
    step_dur = duration / target_scenes
    accents = ["crimson", "amber", "cyan", "emerald", "gold"]
    sfx_list = ["boom", "whoosh", "pop", "ding", "warning", "tick"]
    transitions = ["zoom_pop", "slide_left", "slide_up", "slide_right", "flip_in"]
    poses = [2, 4, 8, 6, 3, 5, 1, 9]

    scenes = []
    for i in range(target_scenes):
        st = round(i * step_dur, 3)
        en = round(duration if i == target_scenes - 1 else (i + 1) * step_dur, 3)
        mid = (st + en) / 2.0
        matching_text = next(
            (seg["text"] for seg in segments if seg["start"] <= mid <= seg["end"] or (seg["start"] >= st and seg["start"] < en)),
            "",
        )
        words_seg = matching_text.split()
        headline = " ".join(words_seg[:4]).upper() or f"POIN {i + 1}"
        scenes.append(
            {
                "id": i + 1,
                "start": st,
                "end": en,
                "step_index": min(4, int((i / max(1, target_scenes - 1)) * 4)),
                "simulator": detect_simulator_by_keywords(matching_text) or "heart_coronary_flow",
                "layout": "vector_stage",
                "transition": transitions[i % len(transitions)],
                "badge": "FAKTA SAINS" if i > 0 else "WASPADA GEJALA",
                "headline": headline[:36],
                "micro_tags": [
                    " ".join(words_seg[:2]).upper()[:16] or "CEK FAKTA!",
                    " ".join(words_seg[2:4]).upper()[:16] or "PROSES SAINS!",
                ],
                "metric_value": "",
                "metric_label": "",
                "compare_left": "",
                "compare_right": "",
                "meter_label": "",
                "meter_value": "",
                "meter_percent": 0,
                "points": [],
                "accent": accents[i % len(accents)],
                "motion_style": "pulse",
                "vector_brief": matching_text[:120],
                "sfx": sfx_list[i % len(sfx_list)],
                "character_mode": "pip" if i in (0, target_scenes - 1) else "hidden",
                "pose": poses[i % len(poses)],
                "svg_bg": "",
                "svg_main": "",
                "svg_fx": "",
            }
        )

    return {
        "render_mode": "simulator_auto",
        "series": SERIES_TITLE,
        "topic_title": SERIES_TITLE,
        "fps": VIDEO_FPS,
        "duration_seconds": duration,
        "progress_steps": ["GEJALA", "KORONER", "PLAK", "SARAF", "TINDAKAN"],
        "scenes": scenes,
        "captions": captions,
    }


def main():
    if not os.path.exists(AUDIO_PATH):
        raise FileNotFoundError(f"File {AUDIO_PATH} tidak ditemukan!")

    duration, segments, words = transcribe_audio(AUDIO_PATH)
    caption_chunks = build_caption_chunks(words, max_words=4)

    client = None
    models_to_try: List[str] = []
    if GEMINI_API_KEY:
        try:
            from google import genai
            client = genai.Client(api_key=GEMINI_API_KEY)
            models_to_try = discover_text_models(client)
        except Exception as exc:
            print(f"[!] Gagal inisialisasi Gemini SDK: {exc}")

    hybrid_images = scan_hybrid_scene_images(SCENES_IMAGE_DIR)
    if hybrid_images:
        print(f"[MODE HIBRIDA AKTIF] Ditemukan {len(hybrid_images)} ilustrasi AI di {SCENES_IMAGE_DIR}/!")
        windows = compute_hybrid_beat_windows(duration, hybrid_images, words)
        print(f"    -> Ritme Rapid-Cut terkunci: {len(windows)} beat (rata-rata {duration / len(windows):.2f} detik/beat).")
        ai_data = (
            direct_hybrid_beats_with_gemini(client, models_to_try, windows)
            if (client and models_to_try)
            else None
        )
        timeline = build_hybrid_timeline(duration, windows, ai_data, caption_chunks)
    else:
        print(f"[INFO] Folder {SCENES_IMAGE_DIR}/ belum berisi gambar AI -> menjalankan mode Simulator Bawaan.")
        timeline = build_simulator_fallback_timeline(duration, segments, caption_chunks)

    os.makedirs(os.path.dirname(TIMELINE_OUT), exist_ok=True)
    with open(TIMELINE_OUT, "w", encoding="utf-8") as f:
        json.dump(timeline, f, ensure_ascii=False, indent=2)

    print(f"[4/4] Selesai! Mode: {timeline['render_mode']} | {len(timeline['scenes'])} beat tersimpan di {TIMELINE_OUT}.")


if __name__ == "__main__":
    main()
