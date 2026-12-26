import json
import os
import re
import time
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

from faster_whisper import WhisperModel

AUDIO_PATH = "public/audio.mp3"
TIMELINE_OUT = "src/data/timeline.json"

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
SERIES_TITLE = os.environ.get("SERIES_TITLE", "MITOS VS FAKTA").strip() or "MITOS VS FAKTA"
WHISPER_MODEL_NAME = os.environ.get("WHISPER_MODEL", "small").strip() or "small"
VIDEO_FPS = int(os.environ.get("VIDEO_FPS", "30") or "30")

VALID_SIMULATORS = {
    "gallbladder_bile",
    "stomach_thermal",
    "bloodstream_glucose",
    "kidney_filtration",
    "insulin_gate",
    "fat_soup_cooling",
    "thermometer_compare",
    "sugar_stack",
    "water_zero_kcal",
    "heart_coronary_flow",
    "plaque_rupture_clot",
    "heart_nerve_referred_pain",
    "custom_svg",
}


def clean_indonesian_token(token: str) -> str:
    t = token.strip()
    if t.lower() in ("-s", "-es"):
        return "es"
    if t.lower().startswith("-s") and len(t) <= 3 and t[-1] in ".,!?":
        return "es" + t[2:]
    return t


def transcribe_audio(audio_path: str) -> Tuple[float, List[Dict[str, Any]], List[Dict[str, Any]]]:
    print(f"[1/4] Memindai audio dengan Whisper AI (model: {WHISPER_MODEL_NAME})...")
    model = WhisperModel(WHISPER_MODEL_NAME, device="cpu", compute_type="int8")
    segments_gen, info = model.transcribe(
        audio_path,
        language="id",
        initial_prompt=(
            "Edukasi sains dan biologi bahasa Indonesia. Serangan jantung, otot jantung, "
            "arteri koroner, plak kolesterol, gumpalan darah, nyeri ulu hati, keringat dingin, "
            "masuk angin, jalur saraf, asam lambung, oksigen, air es, lemak, empedu, enzim, ginjal, glukosa, insulin."
        ),
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 300},
    )

    segments: List[Dict[str, Any]] = []
    words: List[Dict[str, Any]] = []

    for seg in segments_gen:
        seg_text = re.sub(r"(?i)(?<!\w)-s\b", "es", seg.text.strip())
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
        long_pause = next_gap > 0.40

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


def detect_simulator_by_keywords(text: str) -> Optional[str]:
    low = text.lower()
    if any(k in low for k in ["ulu hati", "masuk angin", "saraf jantung", "jalur saraf", "keringat dingin", "dikira maag", "mirip asam lambung", "bagian bawah jantung", "rasa mual", "sinyal nyeri"]):
        return "heart_nerve_referred_pain"
    if any(k in low for k in ["plak", "kolesterol", "gumpalan darah", "trombus", "bekuan darah", "pecah", "menyumbat penuh", "tersumbat total"]):
        return "plaque_rupture_clot"
    if any(k in low for k in ["serangan jantung", "otot jantung", "arteri koroner", "pembuluh darah jantung", "kekurangan oksigen", "jantung", "koroner"]):
        return "heart_coronary_flow"
    if any(k in low for k in ["empedu", "enzim", "lipase", "emulsi", "hati", "liver", "bile", "gallbladder"]):
        return "gallbladder_bile"
    if any(k in low for k in ["ginjal", "nefron", "ureter", "urin", "urine", "saring darah", "kidney"]):
        return "kidney_filtration"
    if any(k in low for k in ["insulin", "reseptor", "pintu sel", "glut4", "membran sel", "atp", "serap gula"]):
        return "insulin_gate"
    if any(k in low for k in ["gula darah", "glukosa", "pembuluh darah", "aliran darah", "sel darah", "bloodstream"]):
        return "bloodstream_glucose"
    if any(k in low for k in ["lambung", "pencernaan", "asam lambung", "esofagus", "perut", "stomach", "digest"]):
        return "stomach_thermal"
    if any(k in low for k in ["kuah", "bakso", "mangkuk", "lemak padat", "lemak membeku", "bekukan lemak", "mengeras"]):
        return "fat_soup_cooling"
    if any(k in low for k in ["termometer", "37°c", "37 derajat", "suhu tubuh", "suhu inti", "0°c", "menghangat"]):
        return "thermometer_compare"
    if any(k in low for k in ["es teh", "teh manis", "tumpukan gula", "kubus gula", "kalori gula", "gula berlebih", "sirup", "boba"]):
        return "sugar_stack"
    if any(k in low for k in ["air putih", "0 kalori", "nol kalori", "0 kkal", "air tawar", "hidrasi", "air mineral"]):
        return "water_zero_kcal"
    return None


def direct_with_gemini(
    client: Any, models_to_try: List[str], duration: float, segments: List[Dict[str, Any]]
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    transcript_lines = "\n".join(
        [f"[{s['start']:.2f}s - {s['end']:.2f}s] {s['text']}" for s in segments]
    )
    target_min = max(8, min(18, int(duration / 4.8)))
    target_max = max(target_min + 2, min(22, int(duration / 3.2)))

    prompt = f"""Bertindaklah sebagai sutradara video edukasi sains & biologi 2D/2.5D berakurasi tinggi (gaya gabungan Kurzgesagt + penjelasan proses anatomis).
Baca transkrip narasi berdurasi {duration:.2f} detik di bawah ini, lalu rancang storyboard JSON yang SINKRON 100% dengan waktu ucapannya.

TRANSKRIP BERWAKTU:
{transcript_lines}

DAFTAR 12 SIMULATOR PROSES AKURAT BAWAAN (`simulator`) — WAJIB DIPRIORITASKAN:
- `"heart_coronary_flow"`: Jantung anatomis berdenyut lengkap dengan Aorta, Vena Kava, Arteri Koroner, titik sumbatan, dan zona otot jantung kekurangan oksigen.
- `"plaque_rupture_clot"`: Penampang Arteri Koroner saat plak kolesterol kuning pecah, memicu gumpalan darah (trombus) & jaring fibrin yang menyumbat penuh aliran darah.
- `"heart_nerve_referred_pain"`: Siluet tubuh atas memperlihatkan jantung bagian bawah, diafragma, lambung/ulu hati, dan persimpangan jalur saraf bersama menuju otak (menjelaskan mengapa nyeri terasa mirip masuk angin/maag).
- `"gallbladder_bile"`: Anatomi Hati + Kantung Empedu hijau memeras cairan empedu untuk memecah lemak dengan enzim lipase.
- `"stomach_thermal"`: Penampang Lambung anatomis huruf J saat cairan turun & dipanaskan ke suhu tubuh 37°C.
- `"bloodstream_glucose"`: Penampang Pembuluh Darah dengan aliran sel darah merah bikonkaf dan kristal glukosa (gula darah).
- `"kidney_filtration"`: Penampang Ginjal anatomis (6 piramida nefron, arteri, vena, ureter) menyaring darah.
- `"insulin_gate"`: Membran sel lapis ganda dengan kunci molekul Insulin membuka kanal GLUT4.
- `"fat_soup_cooling"`: Penampang mangkuk kuah bakso yang lemaknya mendingin dan mengeras.
- `"thermometer_compare"`: Termometer medis bergerak naik dari 0°C ke 37°C.
- `"sugar_stack"`: Gelas es teh manis dengan tumpukan kubus gula 3D.
- `"water_zero_kcal"`: Gelas air putih kristal jernih 0 kkal dengan molekul H2O.
- `"custom_svg"`: HANYA dipakai jika topik adegan benar-benar BUKAN salah satu dari 12 simulator di atas.

ATURAN KETAT STORYBOARD:
1. Pecah video menjadi **{target_min} sampai {target_max} adegan (`scenes`)**, idealnya 3.2 hingga 4.8 detik per adegan, menyambung rapat dari `start: 0.0` sampai `end: {duration:.2f}`.
2. Khusus adegan pertama (0–3.5 detik), gunakan headline super singkat & menggigit (misal `"BUKAN MASUK ANGIN"` jika topiknya serangan jantung).
3. `progress_steps`: tepat 5 label tahapan singkat (1-2 kata HURUF BESAR, maks 10 karakter), misal `["GEJALA", "KORONER", "PLAK PECAH", "SARAF", "TINDAKAN"]`.
4. `layout`: variasikan antara `"vector_stage"`, `"compare_split"`, `"gauge_meter"`, dan `"checklist_steps"`.
5. `micro_tags`: tepat 2 frasa singkat menggigit (maks 16 karakter).
6. `transition`: `"zoom_pop"`, `"slide_left"`, `"slide_right"`, `"slide_up"`, atau `"flip_in"`.
7. `motion_style`: `"float"`, `"pulse"`, `"sway"`, `"bounce"`, atau `"orbit"`.
8. `vector_brief`: deskripsi objek 2D non-anatomis bila `simulator` adalah `"custom_svg"`.
9. `character_mode`: `"pip"` pada adegan pembuka, penutup, dan 2-3 momen reaksi; sisanya `"hidden"`.
10. `pose` (1-9): 1=Menyapa, 2=Terkejut, 3=Bingung, 4=Berpikir, 5=Acung Jempol, 6=Rahasia, 7=Tertawa, 8=Menegaskan, 9=Salam Penutup.
11. `sfx`: `"boom"`, `"whoosh"`, `"tick"`, `"ding"`, `"warning"`, `"pop"`.
12. `accent`: `"crimson"`, `"amber"`, `"cyan"`, `"emerald"`, `"gold"`.

KELUARKAN HANYA JSON VALID:
{{
  "topic_title": "SERANGAN JANTUNG",
  "progress_steps": ["GEJALA", "KORONER", "PLAK PECAH", "SARAF", "TINDAKAN"],
  "scenes": [
    {{
      "id": 1,
      "start": 0.0,
      "end": 4.2,
      "step_index": 0,
      "simulator": "heart_nerve_referred_pain",
      "layout": "vector_stage",
      "transition": "zoom_pop",
      "badge": "WASPADA GEJALA",
      "headline": "BUKAN MASUK ANGIN",
      "micro_tags": ["NYERI ULU HATI", "KERINGAT DINGIN"],
      "metric_value": "",
      "metric_label": "",
      "compare_left": "",
      "compare_right": "",
      "meter_label": "",
      "meter_value": "",
      "meter_percent": 0,
      "points": [],
      "accent": "crimson",
      "motion_style": "pulse",
      "vector_brief": "Warning medical heart icon",
      "sfx": "boom",
      "character_mode": "pip",
      "pose": 2
    }}
  ]
}}
"""

    from google.genai import types

    for model_name in models_to_try:
        try:
            print(f"[2/4] Sutradara AI ({model_name}) merancang storyboard 12 Simulator Sains...")
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.45,
                    response_mime_type="application/json",
                ),
            )
            data = extract_json_object(resp.text or "")
            if isinstance(data.get("scenes"), list) and len(data["scenes"]) >= 4:
                print(f"    -> Storyboard sukses ({model_name}): {len(data['scenes'])} adegan dirancang!")
                return data, model_name
        except Exception as exc:
            print(f"    -> Model {model_name} gagal ({str(exc)[:160]}), mencoba cadangan...")

    return None, None


def enforce_rapid_pacing(scenes: List[Dict[str, Any]], max_scene_dur: float = 5.4) -> List[Dict[str, Any]]:
    accents = ["crimson", "amber", "cyan", "emerald", "gold"]
    transitions = ["zoom_pop", "slide_left", "slide_up", "slide_right", "flip_in"]
    motions = ["bounce", "pulse", "sway", "orbit", "float"]
    result: List[Dict[str, Any]] = []

    for sc in scenes:
        dur = sc["end"] - sc["start"]
        if dur <= max_scene_dur:
            result.append(sc)
            continue

        parts = max(2, int(round(dur / 4.0)))
        sub_dur = dur / parts
        for p in range(parts):
            clone = dict(sc)
            clone["start"] = round(sc["start"] + p * sub_dur, 3)
            clone["end"] = round(sc["end"] if p == parts - 1 else sc["start"] + (p + 1) * sub_dur, 3)
            if p > 0:
                idx_a = accents.index(sc["accent"]) if sc["accent"] in accents else 0
                clone["accent"] = accents[(idx_a + p) % len(accents)]
                clone["transition"] = transitions[(sc["id"] + p) % len(transitions)]
                clone["motion_style"] = motions[(sc["id"] + p) % len(motions)]
                clone["layout"] = "vector_stage" if p % 2 == 1 else sc["layout"]
                clone["sfx"] = "pop" if p % 2 == 1 else "whoosh"
            result.append(clone)

    for idx, sc in enumerate(result):
        sc["id"] = idx + 1
    return result


ACCENT_HEX = {
    "amber": ("#F59E0B", "#FDE68A", "#78350F"),
    "cyan": ("#38BDF8", "#BAE6FD", "#0C4A6E"),
    "emerald": ("#10B981", "#A7F3D0", "#064E3B"),
    "crimson": ("#F43F5E", "#FECDD3", "#881337"),
    "gold": ("#FACC15", "#FEF08A", "#713F12"),
}


def fallback_svg_layers(accent: str, scene_id: int) -> Dict[str, str]:
    main, soft, dark = ACCENT_HEX.get(accent, ACCENT_HEX["emerald"])
    bg = (
        f'<circle cx="400" cy="400" r="280" fill="{dark}" opacity="0.45"/>'
        f'<circle cx="400" cy="400" r="210" fill="none" stroke="{main}" stroke-width="5"
