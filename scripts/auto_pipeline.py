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


# ---------------------------------------------------------------------------
# 1. TRANSKRIPSI PRESISI PER KATA DENGAN WHISPER AI + KOREKSI EJAAN
# ---------------------------------------------------------------------------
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
        initial_prompt="Mitos versus fakta edukasi sains bahasa Indonesia. Air es, lemak, suhu tubuh, kalori, gula, enzim, kesehatan.",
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


# ---------------------------------------------------------------------------
# 2. PENGELOMPOKAN SUBTITLE KARAOKE CEPAT (3-4 KATA PER KAPSUL)
# ---------------------------------------------------------------------------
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


# ---------------------------------------------------------------------------
# 3. DETEKSI MODEL GEMINI TEKS TERBARU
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


# ---------------------------------------------------------------------------
# 4. SUTRADARA AI RAPID-CUT (GANTI ADEGAN TIAP 3-4,5 DETIK + MICRO-BEATS)
# ---------------------------------------------------------------------------
def direct_with_gemini(
    client: Any, models_to_try: List[str], duration: float, segments: List[Dict[str, Any]]
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    transcript_lines = "\n".join(
        [f"[{s['start']:.2f}s - {s['end']:.2f}s] {s['text']}" for s in segments]
    )
    target_min = max(8, min(22, int(duration / 4.8)))
    target_max = max(target_min + 3, min(28, int(duration / 3.2)))

    prompt = f"""Bertindaklah sebagai sutradara motion graphics edukasi sains 2D berkecepatan tinggi (gaya Reels/Shorts retensi tinggi: potongan cepat ala Kurzgesagt + transisi kinetik setiap 3–4,5 detik).
Baca transkrip narasi berdurasi {duration:.2f} detik di bawah ini, lalu rancang storyboard JSON yang SANGAT DINAMIS dan SINKRON 100% dengan setiap kalimat.

TRANSKRIP BERWAKTU:
{transcript_lines}

ATURAN KETAT RITME CEPAT (RAPID-CUT):
1. Pecah video menjadi **{target_min} sampai {target_max} adegan (`scenes`)**! Setiap adegan WAJIB singkat: idealnya **3.0 hingga 4.8 detik** (JANGAN ADA adegan lebih dari 5.5 detik agar visual terus berubah cepat mengikuti suara!). Sambungkan rapat dari `start: 0.0` sampai `end: {duration:.2f}`.
2. `progress_steps`: tepat 5 label tahapan singkat (1-2 kata HURUF BESAR, maks 10 karakter).
3. Variasikan `layout` di setiap pergantian adegan (JANGAN pakai layout yang sama 3 kali berturut-turut):
   - `"vector_stage"`: Ilustrasi vektor 2D besar di tengah + optional kartu `metric_value`.
   - `"compare_split"`: Kartu perbandingan 2 sisi (VS), wajib isi `compare_left` & `compare_right`.
   - `"gauge_meter"`: Meteran bergerak otomatis, wajib isi `meter_label`, `meter_value`, & `meter_percent` (0-100).
   - `"checklist_steps"`: 2-3 poin fakta singkat yang muncul berurutan, wajib isi `points` (array 2-3 teks singkat).
4. `micro_tags`: WAJIB isi tepat **2 kata/frasa pendek yang menggigit** (maks 18 karakter tiap item, misal `["0°C DINGIN!", "TIDAK BEKU!"]`) yang akan meledak muncul bergantian di detik ke-0.55 dan ke-1.75 di dalam adegan agar setiap ~1.2 detik selalu ada animasi baru!
5. `transition`: pilih variasi masuk adegan secara bergantian: `"zoom_pop"`, `"slide_left"`, `"slide_right"`, `"slide_up"`, `"flip_in"`.
6. `motion_style`: pilih gerakan aktif objek vektor: `"bounce"`, `"pulse"`, `"sway"`, `"orbit"`, `"float"`.
7. `vector_brief`: deskripsi spesifik bahasa Inggris tentang OBJEK 2D VEKTOR UNIK yang BERBEDA di setiap adegan (contoh: adegan 1 gelas es, adegan 2 perut/siluet tubuh, adegan 3 mangkuk bakso panas, adegan 4 lemak putih membeku, adegan 5 termometer menyala 37°C, adegan 6 enzim kuning memotong molekul lemak, adegan 7 gunung kubus gula, dst).
8. `character_mode`: `"pip"` pada adegan 1, adegan terakhir, dan sekitar 4-5 momen reaksi penting di tengah; sisanya `"hidden"`.
9. `pose` (1-9): 1=Menyapa, 2=Terkejut, 3=Bingung, 4=Berpikir, 5=Acung Jempol, 6=Rahasia, 7=Tertawa, 8=Menegaskan, 9=Salam Penutup.
10. `sfx`: `"boom"`, `"whoosh"`, `"tick"`, `"ding"`, `"warning"`, `"pop"`.
11. `accent`: berganti-ganti warna kontras tiap adegan (`"cyan"`, `"amber"`, `"emerald"`, `"crimson"`, `"gold"`).
12. `headline`: 2-4 kata HURUF BESAR yang tajam dan langsung menohok.

KELUARKAN HANYA JSON VALID dengan struktur persis berikut:
{{
  "topic_title": "AIR ES & LEMAK PERUT",
  "progress_steps": ["MITOS", "ANALOGI", "SUHU 37°C", "GULA", "SOLUSI"],
  "scenes": [
    {{
      "id": 1,
      "start": 0.0,
      "end": 3.8,
      "step_index": 0,
      "layout": "vector_stage",
      "transition": "zoom_pop",
      "badge": "MITOS POPULER",
      "headline": "AIR ES BEKUKAN LEMAK?",
      "micro_tags": ["SERING DILARANG!", "BENARKAH?"],
      "metric_value": "",
      "metric_label": "",
      "compare_left": "",
      "compare_right": "",
      "meter_label": "",
      "meter_value": "",
      "meter_percent": 0,
      "points": [],
      "accent": "cyan",
      "motion_style": "bounce",
      "vector_brief": "A vibrant flat-2D glass of crystal blue iced water with floating ice cubes, cold mist swirls and bright sparkles",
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
            print(f"[2/4] Sutradara AI ({model_name}) menyusun storyboard RAPID-CUT ({target_min}-{target_max} adegan)...")
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.5,
                    response_mime_type="application/json",
                ),
            )
            data = extract_json_object(resp.text or "")
            if isinstance(data.get("scenes"), list) and len(data["scenes"]) >= 4:
                print(
                    f"    -> Storyboard rapid-cut sukses ({model_name}): {len(data['scenes'])} adegan cepat dirancang!"
                )
                return data, model_name
        except Exception as exc:
            print(f"    -> Model {model_name} gagal ({str(exc)[:160]}), mencoba cadangan...")

    return None, None


# ---------------------------------------------------------------------------
# 5. PEMECAH OTOMATIS ADEGAN TERLALU PANJANG (MAKS 5.5 DETIK)
# ---------------------------------------------------------------------------
def enforce_rapid_pacing(scenes: List[Dict[str, Any]], max_scene_dur: float = 5.5) -> List[Dict[str, Any]]:
    accents = ["cyan", "amber", "emerald", "crimson", "gold"]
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
                clone["vector_brief"] = (
                    f"Close-up dynamic action angle variation #{p+1} of: {sc['vector_brief']}"
                )
                clone["sfx"] = "pop" if p % 2 == 1 else "whoosh"
            result.append(clone)

    for idx, sc in enumerate(result):
        sc["id"] = idx + 1
    return result


# ---------------------------------------------------------------------------
# 6. SANITASI & VALIDASI KODE SVG 3 LAPIS (ANTI-CRASH & ANTI-KOSONG)
# ---------------------------------------------------------------------------
ACCENT_HEX = {
    "amber": ("#F59E0B", "#FDE68A", "#78350F"),
    "cyan": ("#38BDF8", "#BAE6FD", "#0C4A6E"),
    "emerald": ("#10B981", "#A7F3D0", "#064E3B"),
    "crimson": ("#F43F5E", "#FECDD3", "#881337"),
    "gold": ("#FACC15", "#FEF08A", "#713F12"),
}


def fallback_svg_layers(accent: str, scene_id: int) -> Dict[str, str]:
    main, soft, dark = ACCENT_HEX.get(accent, ACCENT_HEX["emerald"])
    variant = scene_id % 4
    bg = (
        f'<circle cx="400" cy="400" r="285" fill="{dark}" opacity="0.45"/>'
        f'<circle cx="400" cy="400" r="215" fill="none" stroke="{main}" stroke-width="5" stroke-dasharray="22 14" opacity="0.65"/>'
        f'<circle cx="400" cy="400" r="145" fill="{main}" opacity="0.16"/>'
    )
    if variant == 0:
        hero = (
            f'<g stroke="{soft}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">'
            f'<polygon points="400,190 570,295 570,505 400,610 230,505 230,295" fill="{dark}" stroke="{main}" stroke-width="10"/>'
            f'<circle cx="400" cy="400" r="92" fill="{main}" stroke="#FFFFFF" stroke-width="6"/>'
            f'<circle cx="400" cy="400" r="38" fill="{soft}" stroke="none"/>'
            f"</g>"
        )
    elif variant == 1:
        hero = (
            f'<g stroke-linecap="round" stroke-linejoin="round">'
            f'<rect x="240" y="230" width="320" height="340" rx="56" fill="{dark}" stroke="{main}" stroke-width="12"/>'
            f'<circle cx="400" cy="360" r="78" fill="{main}" stroke="#FFFFFF" stroke-width="6"/>'
            f'<rect x="305" y="470" width="190" height="28" rx="14" fill="{soft}"/>'
            f"</g>"
        )
    elif variant == 2:
        hero = (
            f'<g stroke-linecap="round" stroke-linejoin="round">'
            f'<circle cx="400" cy="400" r="165" fill="{dark}" stroke="{main}" stroke-width="12"/>'
            f'<path d="M320 410 L380 470 L495 335" fill="none" stroke="{soft}" stroke-width="24"/>'
            f"</g>"
        )
    else:
        hero = (
            f'<g stroke-linecap="round" stroke-linejoin="round">'
            f'<path d="M400 185 L580 545 L220 545 Z" fill="{dark}" stroke="{main}" stroke-width="12"/>'
            f'<circle cx="400" cy="425" r="56" fill="{main}" stroke="#FFFFFF" stroke-width="6"/>'
            f'<circle cx="400" cy="425" r="22" fill="{soft}"/>'
            f"</g>"
        )
    fx = (
        f'<circle cx="195" cy="245" r="14" fill="{soft}" opacity="0.9"/>'
        f'<circle cx="615" cy="265" r="11" fill="{main}" opacity="0.9"/>'
        f'<circle cx="595" cy="555" r="16" fill="{soft}" opacity="0.85"/>'
        f'<circle cx="210" cy="535" r="12" fill="{main}" opacity="0.85"/>'
        f'<path d="M560 190 L570 212 L592 222 L570 232 L560 254 L550 232 L528 222 L550 212 Z" fill="#FFFFFF" opacity="0.95"/>'
    )
    return {"bg": bg, "main": hero, "fx": fx}


def sanitize_svg_fragment(raw: str, prefix: str) -> str:
    if not raw or not raw.strip():
        return ""
    frag = raw.strip()
    frag = re.sub(r"^```(?:xml|svg|html)?\s*", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"\s*```$", "", frag)
    frag = re.sub(r"<svg\b[^>]*>", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"</svg>", "", frag, flags=re.IGNORECASE)
    frag = re.sub(
        r"<(script|style|foreignObject|image|iframe|animate\w*)\b[^>]*>.*?</\1>",
        "",
        frag,
        flags=re.IGNORECASE | re.DOTALL,
    )
    frag = re.sub(
        r"<(script|style|foreignObject|image|iframe|animate\w*)\b[^>]*/?>",
        "",
        frag,
        flags=re.IGNORECASE,
    )
    frag = re.sub(r'\son\w+\s*=\s*("[^"]*"|\'[^\']*\')', "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"<text\b[^>]*>.*?</text>", "", frag, flags=re.IGNORECASE | re.DOTALL)
    frag = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)", "&amp;", frag)
    frag = re.sub(r'\bid="([^"]+)"', rf'id="{prefix}_\1"', frag)
    frag = re.sub(r"\bid='([^']+)'", rf"id='{prefix}_\1'", frag)
    frag = re.sub(r"url\(#([^)\"']+)\)", rf"url(#{prefix}_\1)", frag)
    frag = re.sub(r'href="#([^"]+)"', rf'href="#{prefix}_\1"', frag)

    wrapped = f'<svg xmlns="http://www.w3.org/2000/svg">{frag}</svg>'
    try:
        root = ET.fromstring(wrapped)
    except Exception:
        return ""

    valid_shapes = {"path", "circle", "rect", "ellipse", "polygon", "polyline", "line"}
    has_shape = any(elem.tag.split("}")[-1].lower() in valid_shapes for elem in root.iter())
    if not has_shape:
        return ""
    return frag


def parse_single_scene_layers(raw_block: str, scene_id: int, accent: str) -> Optional[Dict[str, str]]:
    out = {}
    for key, tag in (("bg", "LAYER_BG"), ("main", "LAYER_MAIN"), ("fx", "LAYER_FX")):
        m = re.search(rf"<{tag}>(.*?)</{tag}>", raw_block, flags=re.DOTALL | re.IGNORECASE)
        out[key] = sanitize_svg_fragment(m.group(1), f"s{scene_id}_{key}") if m else ""

    if not out["main"]:
        return None
    fb = fallback_svg_layers(accent, scene_id)
    if not out["bg"]:
        out["bg"] = fb["bg"]
    if not out["fx"]:
        out["fx"] = fb["fx"]
    return out


# ---------------------------------------------------------------------------
# 7. ILUSTRATOR VEKTOR 2D AI MODE BATCH (4 ADEGAN PER PANGGILAN -> ANTI-LIMIT)
# ---------------------------------------------------------------------------
def generate_svg_batch(
    client: Any, models_to_try: List[str], batch_scenes: List[Dict[str, Any]]
) -> Dict[int, Dict[str, str]]:
    scene_specs = []
    for sc in batch_scenes:
        main_hex, soft_hex, dark_hex = ACCENT_HEX.get(sc["accent"], ACCENT_HEX["emerald"])
        scene_specs.append(
            f'- SCENE id="{sc["id"]}": Headline="{sc["headline"]}" | Palette=({main_hex}, {soft_hex}, {dark_hex}) | Brief="{sc["vector_brief"]}"'
        )
    spec_text = "\n".join(scene_specs)

    prompt = f"""You are a master 2D flat-vector illustrator in the clean, vibrant, geometric Kurzgesagt / modern science-explainer style.
Draw rich, distinct, unmistakable 3-layer 2D vector illustrations for EACH of the following {len(batch_scenes)} scenes:

{spec_text}

STRICT CANVAS & DRAWING RULES:
1. Coordinate space for EVERY scene is viewBox="0 0 800 800". Center the hero object cleanly inside x:115..685, y:115..685.
2. Wrap each scene inside `<SCENE id="X"> ... </SCENE>` containing EXACTLY three XML blocks:
   - `<LAYER_BG>...</LAYER_BG>`: Soft glowing backdrop ring, stylized aura, or geometric horizon behind the subject (NO solid full-canvas rectangle!).
   - `<LAYER_MAIN>...</LAYER_MAIN>`: The crisp, charming, multi-part 2D vector hero object (use 10–22 layered shapes with bold silhouettes, glossy highlights, shading, and vivid colors so it is instantly recognizable).
   - `<LAYER_FX>...</LAYER_FX>`: Floating dynamic micro-elements around the hero (sparkles, bubbles, steam lines, lightning bolts, motion arrows, droplets, or tiny stars).
3. NEVER use `<svg>`, `</svg>`, `<text>`, `<style>`, `<script>`, `<image>`, or `<animate>`. Zero text inside illustrations!
4. Ensure 100% valid XML syntax with double quotes on every attribute.

Output ONLY the `<SCENE id="..."></SCENE>` blocks for all {len(batch_scenes)} scenes."""

    from google.genai import types

    results: Dict[int, Dict[str, str]] = {}
    for model_name in models_to_try[:2]:
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.6,
                    max_output_tokens=8192,
                ),
            )
            raw = resp.text or ""
            for sc in batch_scenes:
                sid = sc["id"]
                if sid in results:
                    continue
                m = re.search(
                    rf'<SCENE\s+id=["\']?{sid}["\']?\s*>(.*?)</SCENE>',
                    raw,
                    flags=re.DOTALL | re.IGNORECASE,
                )
                if m:
                    parsed = parse_single_scene_layers(m.group(1), sid, sc["accent"])
                    if parsed:
                        results[sid] = parsed
            if len(results) == len(batch_scenes):
                ids_str = ", ".join(str(s["id"]) for s in batch_scenes)
                print(f"    -> [Batch Vektor 2D AI] Adegan [{ids_str}] sukses ({model_name})!")
                return results
        except Exception as exc:
            msg = str(exc)
            print(f"    -> [Batch Vektor retry] ({model_name}): {msg[:120]}")
            if "429" in msg:
                time.sleep(5.0)

    # Coba ulang satuan khusus adegan yang belum lolos XML
    for sc in batch_scenes:
        sid = sc["id"]
        if sid in results:
            continue
        single = generate_single_svg_retry(client, models_to_try, sc)
        results[sid] = single or fallback_svg_layers(sc["accent"], sid)

    return results


def generate_single_svg_retry(
    client: Any, models_to_try: List[str], sc: Dict[str, Any]
) -> Optional[Dict[str, str]]:
    sid = sc["id"]
    main_hex, soft_hex, dark_hex = ACCENT_HEX.get(sc["accent"], ACCENT_HEX["emerald"])
    prompt = f"""Draw a vibrant flat-2D vector illustration (viewBox="0 0 800 800") for: {sc["vector_brief"]}.
Colors: {main_hex}, {soft_hex}, {dark_hex}, white. No <svg>, no <text>, valid XML only.
Return ONLY:
<LAYER_BG>...</LAYER_BG>
<LAYER_MAIN>...</LAYER_MAIN>
<LAYER_FX>...</LAYER_FX>"""
    from google.genai import types

    for model_name in models_to_try[:2]:
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.55, max_output_tokens=3072),
            )
            parsed = parse_single_scene_layers(resp.text or "", sid, sc["accent"])
            if parsed:
                print(f"    -> [Vektor 2D Retry] Adegan {sid} berhasil diperbaiki!")
                return parsed
        except Exception:
            time.sleep(2.0)
    return None


# ---------------------------------------------------------------------------
# 8. NORMALISASI & FALLBACK STORYBOARD RAPID-CUT
# ---------------------------------------------------------------------------
def build_fallback_plan(duration: float, segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    print("[2/4] Menyusun storyboard rapid-cut otomatis dari segmen Whisper...")
    target_scenes = max(10, min(22, int(round(duration / 4.0))))
    step_dur = duration / target_scenes
    accents = ["cyan", "amber", "emerald", "crimson", "gold"]
    sfx_list = ["boom", "whoosh", "pop", "ding", "warning", "tick"]
    motions = ["bounce", "pulse", "sway", "orbit", "float"]
    transitions = ["zoom_pop", "slide_left", "slide_up", "slide_right", "flip_in"]
    poses = [1, 2, 4, 7, 8, 6, 3, 5, 9]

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
        words_seg = matching_text.split()
        headline = " ".join(words_seg[:4]).upper() or f"POIN {i + 1}"
        tag1 = " ".join(words_seg[:2]).upper()[:18] or "CEK FAKTA!"
        tag2 = " ".join(words_seg[2:4]).upper()[:18] or "SAINS NYATA!"
        scenes.append(
            {
                "id": i + 1,
                "start": st,
                "end": en,
                "step_index": min(4, int((i / max(1, target_scenes - 1)) * 4)),
                "layout": "vector_stage",
                "transition": transitions[i % len(transitions)],
                "badge": "FAKTA SAINS" if i > 0 else "MITOS VS FAKTA",
                "headline": headline[:36],
                "micro_tags": [tag1, tag2],
                "metric_value": "",
                "metric_label": "",
                "compare_left": "",
                "compare_right": "",
                "meter_label": "",
                "meter_value": "",
                "meter_percent": 0,
                "points": [],
                "accent": accents[i % len(accents)],
                "motion_style": motions[i % len(motions)],
                "vector_brief": f"Clean flat 2D science explainer icon representing: {matching_text[:120]}",
                "sfx": sfx_list[i % len(sfx_list)],
                "character_mode": "pip" if i in (0, 3, 7, 12, target_scenes - 1) else "hidden",
                "pose": poses[i % len(poses)],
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
    valid_layouts = {"vector_stage", "compare_split", "gauge_meter", "checklist_steps"}
    valid_motions = {"float", "pulse", "sway", "bounce", "orbit"}
    valid_transitions = {"zoom_pop", "slide_left", "slide_right", "slide_up", "flip_in"}

    cleaned = []
    for idx, sc in enumerate(raw_scenes):
        st = max(0.0, float(sc.get("start", 0.0)))
        en = min(duration, float(sc.get("end", duration)))
        if en <= st:
            en = min(duration, st + 2.8)
        pose_num = max(1, min(9, int(sc.get("pose", 1) or 1)))
        layout = sc.get("layout") if sc.get("layout") in valid_layouts else "vector_stage"
        pts = sc.get("points") if isinstance(sc.get("points"), list) else []
        pts = [str(p).strip()[:36] for p in pts if str(p).strip()][:3]
        if layout == "checklist_steps" and len(pts) < 2:
            layout = "vector_stage"
        comp_l = str(sc.get("compare_left", "") or "").strip().upper()[:28]
        comp_r = str(sc.get("compare_right", "") or "").strip().upper()[:28]
        if layout == "compare_split" and (not comp_l or not comp_r):
            layout = "vector_stage"
        meter_val = str(sc.get("meter_value", "") or "").strip().upper()[:14]
        meter_pct = max(0, min(100, int(sc.get("meter_percent", 0) or 0)))
        if layout == "gauge_meter" and not meter_val:
            layout = "vector_stage"

        mtags_raw = sc.get("micro_tags") if isinstance(sc.get("micro_tags"), list) else []
        micro_tags = [str(t).strip().upper()[:20] for t in mtags_raw if str(t).strip()][:2]

        cleaned.append(
            {
                "id": idx + 1,
                "start": round(st, 3),
                "end": round(en, 3),
                "step_index": max(0, min(4, int(sc.get("step_index", 0) or 0))),
                "layout": layout,
                "transition": sc.get("transition")
                if sc.get("transition") in valid_transitions
                else list(valid_transitions)[idx % len(valid_transitions)],
                "badge": str(sc.get("badge", "SAINS")).upper()[:24],
                "headline": str(sc.get("headline", "")).upper()[:40],
                "micro_tags": micro_tags,
                "metric_value": str(sc.get("metric_value", "") or "").upper()[:14],
                "metric_label": str(sc.get("metric_label", "") or "").upper()[:26],
                "compare_left": comp_l,
                "compare_right": comp_r,
                "meter_label": str(sc.get("meter_label", "") or "").upper()[:26],
                "meter_value": meter_val,
                "meter_percent": meter_pct,
                "points": pts,
                "accent": sc.get("accent") if sc.get("accent") in valid_accents else "emerald",
                "motion_style": sc.get("motion_style")
                if sc.get("motion_style") in valid_motions
                else "bounce",
                "vector_brief": str(
                    sc.get("vector_brief", "Vibrant flat 2D science icon with glowing particles")
                ).strip(),
                "sfx": sc.get("sfx") if sc.get("sfx") in valid_sfx else "pop",
                "character_mode": sc.get("character_mode")
                if sc.get("character_mode") in valid_modes
                else "hidden",
                "pose": pose_num,
                "svg_bg": "",
                "svg_main": "",
                "svg_fx": "",
            }
        )

    if cleaned:
        cleaned[0]["start"] = 0.0
        for i in range(len(cleaned) - 1):
            cleaned[i]["end"] = cleaned[i + 1]["start"]
            if cleaned[i]["end"] <= cleaned[i]["start"]:
                cleaned[i]["end"] = round(cleaned[i]["start"] + 1.8, 3)
                cleaned[i + 1]["start"] = cleaned[i]["end"]
        cleaned[-1]["end"] = duration

    # Pastikan tidak ada adegan lambat melebihi 5.5 detik
    cleaned = enforce_rapid_pacing(cleaned, max_scene_dur=5.5)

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

    plan = None
    working_model = None
    if client and models_to_try:
        plan, working_model = direct_with_gemini(client, models_to_try, duration, segments)
        if working_model and working_model in models_to_try:
            models_to_try.remove(working_model)
            models_to_try.insert(0, working_model)

    if not plan:
        plan = build_fallback_plan(duration, segments)

    timeline = normalize_scenes(plan, duration)
    timeline["captions"] = caption_chunks

    scenes = timeline["scenes"]
    print(f"[3/4] Menggambar {len(scenes)} adegan animasi vektor 2D dalam mode Batch Cepat...")
    batch_size = 4
    for i in range(0, len(scenes), batch_size):
        batch = scenes[i : i + batch_size]
        if client and models_to_try:
            batch_map = generate_svg_batch(client, models_to_try, batch)
            time.sleep(1.8)
        else:
            batch_map = {sc["id"]: fallback_svg_layers(sc["accent"], sc["id"]) for sc in batch}
        for sc in batch:
            layers = batch_map.get(sc["id"]) or fallback_svg_layers(sc["accent"], sc["id"])
            sc["svg_bg"] = layers["bg"]
            sc["svg_main"] = layers["main"]
            sc["svg_fx"] = layers["fx"]

    os.makedirs(os.path.dirname(TIMELINE_OUT), exist_ok=True)
    with open(TIMELINE_OUT, "w", encoding="utf-8") as f:
        json.dump(timeline, f, ensure_ascii=False, indent=2)

    print(f"[4/4] Selesai! {len(scenes)} adegan rapid-cut tersimpan di {TIMELINE_OUT}.")


if __name__ == "__main__":
    main()
