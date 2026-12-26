import os
from collections import deque
from PIL import Image

POSES_DIR = "public/poses"


def clean_pose(input_path: str, output_path: str):
    img = Image.open(input_path).convert("RGBA")
    w, h = img.size
    pixels = img.load()

    def is_bg_black(r, g, b):
        return r < 30 and g < 30 and b < 30

    bg_mask = [[False] * w for _ in range(h)]
    queue = deque()

    for x in range(w):
        r, g, b, _ = pixels[x, 0]
        if is_bg_black(r, g, b):
            bg_mask[0][x] = True
            queue.append((x, 0))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _ = pixels[x, y]
            if not bg_mask[y][x] and is_bg_black(r, g, b):
                bg_mask[y][x] = True
                queue.append((x, y))

    while queue:
        cx, cy = queue.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg_mask[ny][nx]:
                r, g, b, _ = pixels[nx, ny]
                if is_bg_black(r, g, b):
                    bg_mask[ny][nx] = True
                    queue.append((nx, ny))

    for y in range(h):
        for x in range(w):
            if bg_mask[y][x]:
                pixels[x, y] = (0, 0, 0, 0)

    img.save(output_path, "PNG")
    print(f"[POSE] Bersih: {output_path}")


if os.path.isdir(POSES_DIR):
    for fname in os.listdir(POSES_DIR):
        if fname.lower().endswith((".jpg", ".jpeg")):
            base = os.path.splitext(fname)[0]
            jpg_path = os.path.join(POSES_DIR, fname)
            png_path = os.path.join(POSES_DIR, f"{base}.png")
            if not os.path.exists(png_path):
                clean_pose(jpg_path, png_path)
    print("[POSE] Pemeriksaan aset karakter selesai.")
