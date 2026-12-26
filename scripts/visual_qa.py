import io
import json
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Tuple

from PIL import Image

TIMELINE_PATH = "src/data/timeline.json"
QA_DIR = "out/qa"
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()


def detect_remotion_target() -> Tuple[str, str]:
    """Baca entry point & composition ID langsung dari package.json agar cocok."""
    entry = "src/index.ts"
    comp_id = "BektiAutoReels"
    try:
        with open("package.json", "r", encoding="utf-8") as f:
            pkg = json.load(f)
        render_cmd = (pkg.get("scripts") or {}).get("render", "")
        m = re.search(r"remotion\s+render\s+(\S+)\s+(\S+)", render_cmd)
        if m:
            entry, comp_id = m.group(1), m.group(2)
    except Exception:
        pass
    return entry, comp_id


def capture_still_frame(entry: str, comp_id: str, frame_idx: int, out_png: str) -> bool:
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    cmd = [
        "npx",
        "remotion",
        "still",
        entry,
        comp_id,
        out_png,
        f"--frame={frame_idx}",
        "--scale=0.5",
        "--log=error",
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        if res.returncode == 0 and os.path.exists(out_png):
            return True
        print(f"    -> [QA Still warn] frame {frame_idx}: {(res.stderr or '')[:140]}")
    except Exception as exc:
        print(f"    -> [QA Still skip] frame {frame_idx}: {str(exc)[:120]}")
    return False


def discover_vision_models(client: Any) -> List[str]:
    priority = [
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
        "gemini-2.5-flash-lite",
        "gemini-flash-latest",
    ]
    try:
        for m in client.models.list():
            name = (getattr(m, "name", "") or "").replace("models/", "")
            if "gemini" in name and "flash" in name and "image" not in name and "tts" not in name:
                if name not in priority:
                    priority.append(name)
    except Exception:
        pass
    return priority[:4]


def sanitize_svg_fragment(raw: str, prefix: str) -> str:
    if not raw or not raw.strip():
        return ""
    frag = raw.strip()
    frag = re.sub(r"^```(?:xml|svg|html)?\s*", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"\s*```$", "", frag)
    frag = re.sub(r"<svg\b[^>]*>", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"</svg>", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"<(script|style|foreignObject|image|iframe|animate\w*)\b[^>]*>.*?</\1>", "", frag, flags=re.IGNORECASE | re.DOTALL)
    frag = re.sub(r"<(script|style|foreignObject|image|iframe|animate\w*)\b[^>]*/?>", "", frag, flags=re.IGNORECASE)
    frag = re.sub(r"<text\b[^>]*>.*?</text>", "", frag, flags=re.IGNORECASE | re.DOTALL)
    frag = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)", "&amp;", frag)
    frag = re.sub(r'\bid="([^"]+)"', rf'id="{prefix}_\1"', frag)
    frag = re.sub(r"url\(#([^)\"']+)\)", rf"url(#{prefix}_\1)", frag)
    try:
        root = ET.fromstring(f'<svg xmlns="[http://www.w3.org/2000/svg](http://www.w3.org/2000/svg)">{frag}</svg>')
        valid_shapes = {"path", "circle", "rect", "ellipse", "polygon", "polyline", "line"}
        if any(e.tag.split("}")[-1].lower() in valid_shapes for e in root.iter()):
            return frag
    except Exception:
        pass
    return ""


def inspect_and_repair_scene(
    client: Any,
    models: List[str],
    scene: Dict[str, Any],
    png_path: str,
) -> bool:
    from google.genai import types

    with Image.open(png_path) as im:
        im_rgb = im.convert("RGB")
        buf = io.BytesIO()
        im_rgb.save(buf, format="JPEG", quality=82)
        img_bytes = buf.getvalue()

    is_custom = scene.get("simulator") == "custom_svg"
    prompt = f"""Audit this rendered vertical science video frame as a strict Visual QA director.
Scene ID: {scene["id"]} | Headline: "{scene["headline"]}" | Mode: {"custom_svg" if is_custom else scene["simulator"]}

Inspect carefully:
1. Does the central illustration clearly represent the headline? (1-10)
2. Are there any ugly overlaps between labels, headline, illustration, character, or bottom captions?
3. Output ONLY valid JSON:
{{
  "score": 8,
  "overlap_warning": false,
  "note": "Brief diagnosis",
  "should_redraw_svg": false
}}
Set "should_redraw_svg": true ONLY if Mode is "custom_svg" AND score <= 6."""

    verdict = None
    used_model = None
    for m_name in models[:2]:
        try:
            resp = client.models.generate_content(
                model=m_name,
                contents=[
                    types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg"),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    response_mime_type="application/json",
                ),
            )
            txt = (resp.text or "").strip()
            s, e = txt.find("{"), txt.rfind("}")
            if s != -1 and e != -1:
                verdict = json.loads(txt[s : e + 1])
                used_model = m_name
                break
        except Exception as exc:
            print(f"    -> [QA Vision skip] {m_name}: {str(exc)[:110]}")

    if not verdict:
        return False

    score = verdict.get("score", 0)
    note = str(verdict.get("note", ""))
    overlap = verdict.get("overlap_warning", False)
    print(f"    -> [Visual QA] Adegan {scene['id']} ({scene['headline'][:24]}) | Skor: {score}/10 | Overlap: {overlap} | {note[:85]}")

    if is_custom and verdict.get("should_redraw_svg") and used_model:
        print(f"    -> [Auto-Repair SVG] Menggambar ulang adegan {scene['id']} berdasarkan screenshot...")
        redraw_prompt = f"""You just saw a screenshot of Scene {scene["id"]} ("{scene["headline"]}") and diagnosed: {note}.
Redraw a MUCH clearer, unmistakable, bold flat-2D vector illustration (viewBox="0 0 800 800", centered x:135..665 y:135..665) for: {scene["vector_brief"]}.
Zero <svg>, zero <text>, valid XML only with double quotes.
Return ONLY:
<LAYER_BG>...</LAYER_BG>
<LAYER_MAIN>...</LAYER_MAIN>
<LAYER_FX>...</LAYER_FX>"""
        try:
            r2 = client.models.generate_content(
                model=used_model,
                contents=redraw_prompt,
                config=types.GenerateContentConfig(temperature=0.45, max_output_tokens=3072),
            )
            raw = r2.text or ""
            updated = False
            for key, tag in (("bg", "LAYER_BG"), ("main", "LAYER_MAIN"), ("fx", "LAYER_FX")):
                m = re.search(rf"<{tag}>(.*?)</{tag}>", raw, flags=re.DOTALL | re.IGNORECASE)
                if m:
                    cleaned = sanitize_svg_fragment(m.group(1), f"qa_s{scene['id']}_{key}")
                    if cleaned:
                        scene[f"svg_{key}"] = cleaned
                        updated = True
            if updated:
                print(f"    -> [Auto-Repair SVG] Adegan {scene['id']} berhasil diperbaiki!")
                return True
        except Exception as exc:
            print(f"    -> [Auto-Repair skip] Adegan {scene['id']}: {str(exc)[:100]}")

    return False


def main():
    if not os.path.exists(TIMELINE_PATH):
        print("[QA] timeline.json belum ada, melewati Visual QA.")
        return

    with open(TIMELINE_PATH, "r", encoding="utf-8") as f:
        timeline = json.load(f)

    scenes = timeline.get("scenes") or []
    fps = int(timeline.get("fps") or 30)
    if not scenes:
        return

    if not GEMINI_API_KEY:
        print("[QA] GEMINI_API_KEY kosong -> melewati inspeksi Gemini Vision.")
        return

    try:
        from google import genai
        client = genai.Client(api_key=GEMINI_API_KEY)
        models = discover_vision_models(client)
    except Exception as exc:
        print(f"[QA] Gagal inisialisasi Gemini SDK: {exc}")
        return

    entry, comp_id = detect_remotion_target()
    print(f"[Visual QA] Target Remotion: {entry} | Composition: {comp_id}")

    custom_targets = [s for s in scenes if s.get("simulator") == "custom_svg"][:4]
    sim_targets = [s for s in scenes if s.get("simulator") != "custom_svg"][:2]
    targets = custom_targets + sim_targets

    changed = False
    for sc in targets:
        mid_sec = (float(sc["start"]) + float(sc["end"])) / 2.0
        frame_idx = max(5, int(mid_sec * fps))
        out_png = os.path.join(QA_DIR, f"scene_{sc['id']}.png")
        print(f"[Visual QA] Memotret Adegan {sc['id']} (frame {frame_idx}) di Headless Chrome...")
        if capture_still_frame(entry, comp_id, frame_idx, out_png):
            if inspect_and_repair_scene(client, models, sc, out_png):
                changed = True
            time.sleep(1.0)

    if changed:
        with open(TIMELINE_PATH, "w", encoding="utf-8") as f:
            json.dump(timeline, f, ensure_ascii=False, indent=2)
        print("[Visual QA] timeline.json telah diperbarui otomatis dengan SVG hasil koreksi!")
    else:
        print("[Visual QA] Audit selesai — seluruh komposisi siap masuk render final.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"[Visual QA non-blocking notice]: {e}")
