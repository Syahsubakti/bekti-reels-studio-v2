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
# 4. SUTRADARA AI (STORYBOARD + TATA LETAK INFOGRAFIS + ARAHAN VEKTOR 2D)
# ---------------------------------------------------------------------------
def direct_with_gemini(
    client: Any, models_to_try: List[str], duration: float, segments: List[Dict[str, Any]]
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    transcript_lines = "\n".join(
        [f"[{s['start']:.2f}s - {s['end']:.2f}s] {s['text']}" for s in segments]
    )

    prompt = f"""Bertindaklah sebagai sutradara motion graphics edukasi sains 2D modern (gaya Kurzgesagt / animasi vektor 2D datar yang bersih, cerah, dan ekspresif untuk Facebook Reels 9:16).
Baca transkrip narasi berdurasi {duration:.2f} detik di bawah ini, lalu rancang storyboard JSON yang SINKRON 100% dengan waktu ucapannya.

TRANSKRIP BERWAKTU:
{transcript_lines}

ATURAN KETAT STORYBOARD:
1. Pecah video menjadi 7 sampai 10 adegan (`scenes`) dengan ritme cepat (masing-masing idealnya 6–11 detik, jangan ada adegan lebih dari 13 detik) yang menyambung rapat dari `start: 0.0` sampai `end: {duration:.2f}`.
2. `progress_steps`: tepat 5 label tahapan sangat singkat (1-2 kata HURUF BESAR, maks 10 karakter), misal: ["MITOS", "ANALOGI", "SUHU 37°C", "GULA", "SOLUSI"].
3. Pilih variasi `layout` untuk setiap adegan agar video terasa hidup dan tidak monoton:
   - `"vector_stage"`: Panggung animasi ilustrasi vektor 2D besar di tengah layar + optional kartu metric.
   - `"compare_split"`: Kartu perbandingan 2 sisi (VS), wajib mengisi `compare_left` (misal `"MITOS: 0°C BEKU"`) dan `compare_right` (misal `"FAKTA: 37°C CAIR"`).
   - `"gauge_meter"`: Meteran sains/suhu/kalori yang terisi otomatis, wajib mengisi `meter_label`, `meter_value` (misal `"37°C"`), dan `meter_percent` (angka 0 sampai 100).
   - `"checklist_steps"`: Daftar 2-3 poin fakta singkat yang muncul berurutan, wajib mengisi `points` (array 2-3 string singkat maks 30 karakter).
4. `vector_brief`: deskripsi detail dalam bahasa Inggris tentang OBJEK 2D VEKTOR yang harus digambar untuk adegan ini (jelaskan objek utama, warna kontras cerah, detail lucu/ilmiah, dan elemen gerak kecil seperti gelembung, uap, partikel, panah, atau percikan).
5. `motion_style`: pilih gerakan utama ilustrasi vektor: `"float"`, `"pulse"`, `"sway"`, `"bounce"`, `"orbit"`.
6. `character_mode` untuk karakter host 2D PNG transparan:
   - Adegan 1 (pembuka) dan adegan terakhir (penutup): gunakan `"pip"`.
   - Adegan tengah: sebagian besar `"hidden"` agar animasi vektor & infografis menjadi pusat perhatian, dan munculkan `"pip"` di 2-3 momen reaksi kuat.
7. `pose` (1-9): 1=Menyapa, 2=Terkejut, 3=Bingung, 4=Berpikir, 5=Acung Jempol, 6=Rahasia, 7=Tertawa, 8=Menegaskan, 9=Salam Penutup.
8. `sfx`: `"boom"`, `"whoosh"`, `"tick"`, `"ding"`, `"warning"`, `"pop"`.
9. `accent`: `"amber"`, `"cyan"`, `"emerald"`, `"crimson"`, `"gold"`.
10. `headline`: 2-5 kata HURUF BESAR yang padat dan menggigit (bukan potongan kalimat mentah).

KELUARKAN HANYA JSON VALID dengan struktur persis berikut:
{{
  "topic_title": "AIR ES & LEMAK PERUT",
  "progress_steps": ["MITOS", "ANALOGI", "SUHU 37°C", "GULA", "SOLUSI"],
  "scenes": [
    {{
      "id": 1,
      "start": 0.0,
      "end": 8.0,
      "step_index": 0,
      "layout": "vector_stage",
      "badge": "MITOS POPULER",
      "headline": "AIR ES BEKUKAN LEMAK?",
      "metric_value": "",
      "metric_label": "",
      "compare_left": "",
      "compare_right": "",
      "meter_label": "",
      "meter_value": "",
      "meter_percent": 0,
      "points": [],
      "accent": "cyan",
      "motion_style": "float",
      "vector_brief": "A cute sleek flat-2D glass of crystal blue iced water with floating square ice cubes, shiny condensation droplets, cold snowflakes and sparkling mist rising around it",
      "sfx": "boom",
      "character_mode": "pip",
      "pose": 1
    }}
  ]
}}
"""

    from google.genai import types

    for model_name in models_to_try:
        try:
            print(f"[2/4] Sutradara AI ({model_name}) sedang menyusun storyboard & tata letak 2D...")
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.45,
                    response_mime_type="application/json",
                ),
            )
            data = extract_json_object(resp.text or "")
            if isinstance(data.get("scenes"), list) and len(data["scenes"]) >= 2:
                print(
                    f"    -> Storyboard sukses ({model_name}): {len(data['scenes'])} adegan animasi vektor dirancang."
                )
                return data, model_name
        except Exception as exc:
            print(f"    -> Model {model_name} gagal ({str(exc)[:160]}), mencoba cadangan...")

    return None, None


# ---------------------------------------------------------------------------
# 5. SANITASI & VALIDASI KODE SVG 3 LAPIS (ANTI-CRASH & ANTI-KOSONG)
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
    bg = (
        f'<circle cx="400" cy="400" r="290" fill="{dark}" opacity="0.45"/>'
        f'<circle cx="400" cy="400" r="220" fill="none" stroke="{main}" stroke-width="4" stroke-dasharray="18 14" opacity="0.6"/>'
        f'<circle cx="400" cy="400" r="150" fill="{main}" opacity="0.14"/>'
    )
    hero = (
        f'<g stroke="{soft}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">'
        f'<polygon points="400,190 570,295 570,505 400,610 230,505 230,295" fill="{dark}" stroke="{main}" stroke-width="10"/>'
        f'<circle cx="400" cy="400" r="88" fill="{main}" stroke="#FFFFFF" stroke-width="6"/>'
        f'<circle cx="400" cy="400" r="36" fill="{soft}" stroke="none"/>'
        f'<line x1="400" y1="240" x2="400" y2="305"/>'
        f'<line x1="400" y1="495" x2="400" y2="560"/>'
        f'<line x1="270" y1="400" x2="310" y2="400"/>'
        f'<line x1="490" y1="400" x2="530" y2="400"/>'
        f"</g>"
    )
    fx = (
        f'<circle cx="200" cy="240" r="14" fill="{soft}" opacity="0.9"/>'
        f'<circle cx="615" cy="270" r="10" fill="{main}" opacity="0.9"/>'
        f'<circle cx="590" cy="560" r="16" fill="{soft}" opacity="0.8"/>'
        f'<circle cx="215" cy="540" r="11" fill="{main}" opacity="0.85"/>'
        f'<path d="M560 190 L570 212 L592 222 L570 232 L560 254 L550 232 L528 222 L550 212 Z" fill="#FFFFFF" opacity="0.9"/>'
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


def parse_svg_layers(raw_text: str, scene_id: int, accent: str) -> Dict[str, str]:
    fallback = fallback_svg_layers(accent, scene_id)
    out = {}
    for key, tag in (("bg", "LAYER_BG"), ("main", "LAYER_MAIN"), ("fx", "LAYER_FX")):
        m = re.search(rf"<{tag}>(.*?)</{tag}>", raw_text, flags=re.DOTALL | re.IGNORECASE)
        cleaned = sanitize_svg_fragment(m.group(1), f"s{scene_id}_{key}") if m else ""
        out[key] = cleaned

    if not out["main"]:
        return fallback
    if not out["bg"]:
        out["bg"] = fallback["bg"]
    if not out["fx"]:
        out["fx"] = fallback["fx"]
    return out


# ---------------------------------------------------------------------------
# 6. ILUSTRATOR VEKTOR 2D AI PER ADEGAN (KURZGESAGT / FLAT VECTOR STYLE)
# ---------------------------------------------------------------------------
def generate_scene_svg_layers(
    client: Any, models_to_try: List[str], scene: Dict[str, Any]
) -> Dict[str, str]:
    sid = scene["id"]
    accent = scene["accent"]
    main_hex, soft_hex, dark_hex = ACCENT_HEX.get(accent, ACCENT_HEX["emerald"])

    prompt = f"""You are a master 2D flat-vector illustrator in the clean, vibrant, geometric Kurzgesagt / modern science-explainer style.
Draw a rich, unmistakable, layered 2D vector illustration for a vertical science video scene.

SCENE CONTEXT:
- Headline: {scene["headline"]}
- Badge: {scene["badge"]}
- Visual Brief: {scene["vector_brief"]}
- Primary Accent Palette: main={main_hex}, soft={soft_hex}, dark={dark_hex} (combine freely with vivid warm whites, deep navy #0F172A, coral, sky blue, golden yellow, mint green).

STRICT CANVAS & DRAWING RULES:
1. Coordinate space is ALWAYS a square viewBox="0 0 800 800". Center the hero subject cleanly around (400, 400) inside x:110..690, y:110..690 so nothing gets clipped.
2. Output ONLY pure SVG elements (`<defs>`, `<linearGradient>`, `<radialGradient>`, `<g>`, `<path>`, `<circle>`, `<ellipse>`, `<rect>`, `<polygon>`, `<line>`) split into EXACTLY three XML blocks:
   - `<LAYER_BG>...</LAYER_BG>`: Soft atmospheric backdrop halo, subtle geometric rings, stylized clouds/floor/glow behind the subject (NO solid opaque full-canvas rectangle!).
   - `<LAYER_MAIN>...</LAYER_MAIN>`: The detailed, charming, multi-part hero 2D vector object (use 12–28 crisp layered shapes with clean shading, highlights, rounded strokes, and depth so viewers immediately recognize what it is!).
   - `<LAYER_FX>...</LAYER_FX>`: Floating dynamic accents around the subject (bubbles, steam curves, sparkles, droplets, arrows, tiny stars, heat waves, or floating particles) that will animate independently.
3. NEVER include `<svg>`, `</svg>`, `<text>`, `<style>`, `<script>`, `<image>`, or `<animate>`. Zero text inside the illustration!
4. Ensure 100% valid XML syntax (close every tag cleanly, use double quotes on all attributes).

Return ONLY these three blocks:
<LAYER_BG>
...
</LAYER_BG>
<LAYER_MAIN>
...
</LAYER_MAIN>
<LAYER_FX>
...
</LAYER_FX>
"""

    from google.genai import types

    for model_name in models_to_try[:2]:
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.6,
                    max_output_tokens=4096,
                ),
            )
            raw = resp.text or ""
            layers = parse_svg_layers(raw, sid, accent)
            if layers["main"] != fallback_svg_layers(accent, sid)["main"]:
                print(f"    -> [Vektor 2D AI] Adegan {sid} ({scene['headline'][:28]}): 3 lapis SVG siap!")
                return layers
            print(f"    -> [Vektor 2D retry] Adegan {sid} format XML kurang rapi di {model_name}, mencoba cadangan...")
        except Exception as exc:
            msg = str(exc)
            print(f"    -> [Vektor 2D skip] Adegan {sid} ({model_name}): {msg[:120]}")
            if "429" in msg:
                time.sleep(4.0)

    print(f"    -> [Vektor Geometris Cadangan] Adegan {sid} memakai vektor bawaan.")
    return fallback_svg_layers(accent, sid)


# ---------------------------------------------------------------------------
# 7. NORMALISASI & FALLBACK STORYBOARD
# ---------------------------------------------------------------------------
def build_fallback_plan(duration: float, segments: List[Dict[str, Any]]) -> Dict[str, Any]:
    print("[2/4] Menyusun storyboard otomatis dari segmen Whisper...")
    target_scenes = min(8, max(5, len(segments)))
    step_dur = duration / target_scenes
    accents = ["amber", "cyan", "emerald", "crimson", "gold"]
    sfx_list = ["boom", "whoosh", "ding", "warning", "tick", "pop"]
    motions = ["float", "pulse", "sway", "bounce", "orbit"]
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
        scenes.append(
            {
                "id": i + 1,
                "start": st,
                "end": en,
                "step_index": min(4, int((i / max(1, target_scenes - 1)) * 4)),
                "layout": "vector_stage",
                "badge": "FAKTA SAINS" if i > 0 else "MITOS VS FAKTA",
                "headline": headline[:36],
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
                "character_mode": "pip" if i in (0, 2, target_scenes - 1) else "hidden",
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

    cleaned = []
    for idx, sc in enumerate(raw_scenes):
        st = max(0.0, float(sc.get("start", 0.0)))
        en = min(duration, float(sc.get("end", duration)))
        if en <= st:
            en = min(duration, st + 3.0)
        pose_num = max(1, min(9, int(sc.get("pose", 1) or 1)))
        layout = sc.get("layout") if sc.get("layout") in valid_layouts else "vector_stage"
        pts = sc.get("points") if isinstance(sc.get("points"), list) else []
        pts = [str(p).strip()[:38] for p in pts if str(p).strip()][:3]
        if layout == "checklist_steps" and len(pts) < 2:
            layout = "vector_stage"
        comp_l = str(sc.get("compare_left", "") or "").strip().upper()[:30]
        comp_r = str(sc.get("compare_right", "") or "").strip().upper()[:30]
        if layout == "compare_split" and (not comp_l or not comp_r):
            layout = "vector_stage"
        meter_val = str(sc.get("meter_value", "") or "").strip().upper()[:14]
        meter_pct = max(0, min(100, int(sc.get("meter_percent", 0) or 0)))
        if layout == "gauge_meter" and not meter_val:
            layout = "vector_stage"

        cleaned.append(
            {
                "id": idx + 1,
                "start": round(st, 3),
                "end": round(en, 3),
                "step_index": max(0, min(4, int(sc.get("step_index", 0) or 0))),
                "layout": layout,
                "badge": str(sc.get("badge", "SAINS")).upper()[:24],
                "headline": str(sc.get("headline", "")).upper()[:42],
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
                else "float",
                "vector_brief": str(
                    sc.get("vector_brief", "Vibrant flat 2D science icon with glowing particles")
                ).strip(),
                "sfx": sc.get("sfx") if sc.get("sfx") in valid_sfx else "whoosh",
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


def main():
    if not os.path.exists(AUDIO_PATH):
        raise FileNotFoundError(f"File {AUDIO_PATH} tidak ditemukan!")

    duration, segments, words = transcribe_audio(AUDIO_PATH)
    caption_chunks = build_caption_chunks(words, max_words=5)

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

    print("[3/4] Ilustrator AI sedang menggambar animasi vektor SVG 2D (3 lapis per adegan)...")
    for sc in timeline["scenes"]:
        if client and models_to_try:
            layers = generate_scene_svg_layers(client, models_to_try, sc)
            time.sleep(1.2)
        else:
            layers = fallback_svg_layers(sc["accent"], sc["id"])
        sc["svg_bg"] = layers["bg"]
        sc["svg_main"] = layers["main"]
        sc["svg_fx"] = layers["fx"]

    os.makedirs(os.path.dirname(TIMELINE_OUT), exist_ok=True)
    with open(TIMELINE_OUT, "w", encoding="utf-8") as f:
        json.dump(timeline, f, ensure_ascii=False, indent=2)

    print(f"[4/4] Selesai! Timeline animasi vektor 2D murni tersimpan di {TIMELINE_OUT}.")


if __name__ == "__main__":
    main()
