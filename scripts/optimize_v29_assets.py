"""Rizet Ngan · Spatial Experience 2.9
全站 GLB 资产分级瘦身工具（覆盖 12m 双开间造物工坊、3 室直出展品、4 扇新版门、入口双大门与绿叶，严保文字/展板清晰度）。
输出报告：qa/v29/asset-optimization-report.json
"""
import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_REPORT = ROOT / "qa" / "v29" / "asset-optimization-report.json"
OUT_REPORT.parent.mkdir(parents=True, exist_ok=True)

SHARP_KEYWORDS = (
    "screen", "board", "work-v28", "work-archive", "about-", "poster-",
    "mag-", "writing-", "sketchbook", "study-", "door", "v29-",
)
PBR_KEYWORDS = ("plaster", "wood", "bark", "travertine", "normalgl", "roughness")
FOLIAGE_KEYWORDS = ("olive", "vine", "monstera", "lavender", "leaf", "foliage")


def has_real_alpha(im: Image.Image) -> bool:
    if im.mode not in ("RGBA", "LA", "PA"):
        return False
    rgba = im.convert("RGBA")
    return rgba.getchannel("A").getextrema()[0] < 250


def reencode_image(raw: bytes, name: str, mime: str):
    im = Image.open(io.BytesIO(raw))
    lname = (name or "").lower()
    alpha = has_real_alpha(im)

    if alpha and any(k in lname for k in FOLIAGE_KEYWORDS):
        rgba = im.convert("RGBA")
        if max(rgba.size) > 640:
            rgba.thumbnail((640, 640), Image.Resampling.LANCZOS)
        q = rgba.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw):
            return cand, "image/png", f"foliage-q256-{rgba.width}x{rgba.height}"
        return raw, mime, "kept-orig"

    if not alpha and any(k in lname for k in PBR_KEYWORDS):
        rgb = im.convert("RGB")
        if max(rgb.size) > 512:
            rgb.thumbnail((512, 512), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        qual = 80 if ("normal" in lname or "roughness" in lname) else 84
        rgb.save(buf, format="JPEG", quality=qual, optimize=True, progressive=False)
        cand = buf.getvalue()
        if len(cand) < len(raw):
            return cand, "image/jpeg", f"pbr-jpg{qual}-{rgb.width}x{rgb.height}"
        return raw, mime, "kept-orig"

    if not alpha and mime == "image/png" and any(k in lname for k in SHARP_KEYWORDS):
        rgb = im.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=90, subsampling=0, optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw) * 0.85:
            return cand, "image/jpeg", f"sharp-jpg90-444-{rgb.width}x{rgb.height}"
        return raw, mime, "kept-orig"

    if not alpha and len(raw) > 180_000:
        rgb = im.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=86, optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw) * 0.90:
            return cand, "image/jpeg", f"rejpg86-{rgb.width}x{rgb.height}"

    return raw, mime, "kept-orig"


def optimize_glb(path: Path):
    if not path.exists():
        return None
    data = path.read_bytes()
    orig_size = len(data)
    magic, version, total_len = struct.unpack("<4sII", data[:12])
    if magic != b"glTF":
        return None
    jlen, jtype = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    b_hdr = 20 + jlen
    blen, btype = struct.unpack("<II", data[b_hdr:b_hdr + 8])
    old_bin = data[b_hdr + 8:b_hdr + 8 + blen]

    imgs = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    if not imgs:
        return {"file": path.relative_to(ROOT).as_posix(), "beforeKB": round(orig_size / 1024, 1), "afterKB": round(orig_size / 1024, 1), "savedKB": 0.0, "skipped": True}

    img_bv_map = {im["bufferView"]: idx for idx, im in enumerate(imgs) if "bufferView" in im}
    new_bin = bytearray()
    for bv_idx, bv in enumerate(bvs):
        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]
        chunk = old_bin[old_off:old_off + old_len]
        if bv_idx in img_bv_map:
            im = imgs[img_bv_map[bv_idx]]
            new_chunk, new_mime, _ = reencode_image(chunk, im.get("name", ""), im.get("mimeType", "image/png"))
            im["mimeType"] = new_mime
            chunk = new_chunk
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin.extend(chunk)

    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    gltf["buffers"][0]["byteLength"] = len(new_bin)
    new_json = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(new_json) % 4 != 0:
        new_json += b" "

    new_total = 12 + 8 + len(new_json) + 8 + len(new_bin)
    if new_total >= orig_size - 4096:
        return {"file": path.relative_to(ROOT).as_posix(), "beforeKB": round(orig_size / 1024, 1), "afterKB": round(orig_size / 1024, 1), "savedKB": 0.0, "skipped": True}

    out = bytearray()
    out.extend(struct.pack("<4sII", b"glTF", version, new_total))
    out.extend(struct.pack("<II", len(new_json), 0x4E4F534A))
    out.extend(new_json)
    out.extend(struct.pack("<II", len(new_bin), 0x004E4942))
    out.extend(new_bin)
    path.write_bytes(bytes(out))
    return {
        "file": path.relative_to(ROOT).as_posix(),
        "beforeKB": round(orig_size / 1024, 1),
        "afterKB": round(len(out) / 1024, 1),
        "savedKB": round((orig_size - len(out)) / 1024, 1),
        "skipped": False,
    }


def main():
    targets = [
        ROOT / "scenes" / "lab" / "direct.glb",
        ROOT / "scenes" / "courtyard" / "direct.glb",
        ROOT / "scenes" / "notes" / "direct.glb",
        ROOT / "scenes" / "about" / "direct.glb",
        ROOT / "scenes" / "corridor" / "foliage.glb",
        ROOT / "scenes" / "entrance" / "entrance_doors.glb",
        ROOT / "scenes" / "entrance" / "wall_signage.glb",
        ROOT / "scenes" / "entrance" / "host-3d.glb",
        ROOT / "scenes" / "doors" / "door_lab.glb",
        ROOT / "scenes" / "doors" / "door_courtyard.glb",
        ROOT / "scenes" / "doors" / "door_notes.glb",
        ROOT / "scenes" / "doors" / "door_about.glb",
    ]
    rows = []
    tot_b = tot_a = 0.0
    for p in targets:
        r = optimize_glb(p)
        if r:
            rows.append(r)
            tot_b += r["beforeKB"]
            tot_a += r["afterKB"]
            print(f"OPT {r['file']}: {r['beforeKB']}KB -> {r['afterKB']}KB (saved {r['savedKB']}KB)", flush=True)
    rep = {"totalBeforeKB": round(tot_b, 1), "totalAfterKB": round(tot_a, 1), "totalSavedKB": round(tot_b - tot_a, 1), "files": rows}
    OUT_REPORT.write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"V29_OPT_COMPLETE: {rep['totalBeforeKB']}KB -> {rep['totalAfterKB']}KB (saved {rep['totalSavedKB']}KB)", flush=True)


if __name__ == "__main__":
    main()
