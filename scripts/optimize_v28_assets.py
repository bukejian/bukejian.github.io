"""Rizet Ngan · Spatial Experience 2.8
GLB 内嵌纹理分级瘦身优化工具（严保几何体/网格命名/UV/高清展板清晰度与透明边缘）。

核心目标：
- 将 scenes/lab/direct.glb 从 ~6.8 MB 无损/视觉无损压缩至 <= 2.0 MB；
- 同步优化五扇门 scenes/doors/door_*.glb 内重复的高体积 1K 木纹 PBR 贴图及大体积绿叶 PNG；
- 绝不修改任何节点名、Mesh 名、材质索引、几何体与 UV，不改动历史 .blend 母版；
- 输出前后字节对照报告至 qa/v28/asset-optimization-report.json。
"""
import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_REPORT = ROOT / "qa" / "v28" / "asset-optimization-report.json"
OUT_REPORT.parent.mkdir(parents=True, exist_ok=True)

# 必须保护清晰度与分辨率的界面/展板/封面关键字（不降分辨率，采用 4:4:4 高质量压缩或保留最优）
SHARP_KEYWORDS = (
    "screen", "board", "work-v28", "work-archive", "about-", "poster-",
    "mag-", "sketchbook", "study-", "door",
)
# 通用重复 PBR 表面材质关键字（可安全降至 512px JPEG）
PBR_KEYWORDS = ("plaster", "wood", "bark", "travertine", "normalgl", "roughness")
# 带 Alpha 透明通道的植物叶面关键字（降至 640px 256色调色板优化 PNG，含完整平滑 Alpha）
FOLIAGE_KEYWORDS = ("olive", "vine", "monstera", "lavender", "leaf", "foliage")


def has_real_alpha(im: Image.Image) -> bool:
    if im.mode not in ("RGBA", "LA", "PA"):
        return False
    rgba = im.convert("RGBA")
    extrema = rgba.getchannel("A").getextrema()
    return extrema[0] < 250


def reencode_image(raw: bytes, name: str, mime: str):
    im = Image.open(io.BytesIO(raw))
    lname = (name or "").lower()
    alpha = has_real_alpha(im)

    # 1. 绿叶透明贴图：640px + 调色板 PNG（带平滑透明通道）
    if alpha and any(k in lname for k in FOLIAGE_KEYWORDS):
        rgba = im.convert("RGBA")
        if max(rgba.size) > 640:
            rgba.thumbnail((640, 640), Image.Resampling.LANCZOS)
        # FASTOCTREE 支持 RGBA 完整半透明调色板压缩，体积立减 70%+ 且边缘零白边
        q = rgba.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
        buf = io.BytesIO()
        q.save(buf, format="PNG", optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw):
            return cand, "image/png", f"foliage-q256-{rgba.width}x{rgba.height}"
        return raw, mime, "kept-orig"

    # 2. 通用重复 PBR 材质（灰泥/木纹/树皮/法线/粗糙度）：最大边 512 + JPEG q=82
    if not alpha and any(k in lname for k in PBR_KEYWORDS):
        rgb = im.convert("RGB")
        max_side = 512
        if max(rgb.size) > max_side:
            rgb.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        qual = 80 if ("normal" in lname or "roughness" in lname) else 84
        rgb.save(buf, format="JPEG", quality=qual, optimize=True, progressive=False)
        cand = buf.getvalue()
        if len(cand) < len(raw):
            return cand, "image/jpeg", f"pbr-jpg{qual}-{rgb.width}x{rgb.height}"
        return raw, mime, "kept-orig"

    # 3. 高清展板/屏幕/海报（无 Alpha 的 RGB PNG）：保持全分辨率，尝试 4:4:4 高品质 JPEG (q=90)，仅在体积显著更小时替换
    if not alpha and mime == "image/png" and any(k in lname for k in SHARP_KEYWORDS):
        rgb = im.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=90, subsampling=0, optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw) * 0.85:
            return cand, "image/jpeg", f"sharp-jpg90-444-{rgb.width}x{rgb.height}"
        return raw, mime, "kept-orig"

    # 4. 其他独立大 JPEG（如门画 820x1440）：若 > 200KB 重新用 q=86 优化编码
    if not alpha and len(raw) > 200_000:
        rgb = im.convert("RGB")
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=86, optimize=True)
        cand = buf.getvalue()
        if len(cand) < len(raw) * 0.90:
            return cand, "image/jpeg", f"rejpg86-{rgb.width}x{rgb.height}"

    return raw, mime, "kept-orig"


def optimize_glb(path: Path):
    data = path.read_bytes()
    orig_size = len(data)
    magic, version, total_len = struct.unpack("<4sII", data[:12])
    if magic != b"glTF":
        return None
    jlen, jtype = struct.unpack("<II", data[12:20])
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    b_hdr = 20 + jlen
    blen, btype = struct.unpack("<II", data[b_hdr:b_hdr + 8])
    assert btype == 0x004E4942
    old_bin = data[b_hdr + 8:b_hdr + 8 + blen]

    imgs = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    if not imgs:
        return None

    img_bv_map = {im["bufferView"]: idx for idx, im in enumerate(imgs) if "bufferView" in im}
    new_bin = bytearray()
    img_details = []

    for bv_idx, bv in enumerate(bvs):
        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]
        chunk = old_bin[old_off:old_off + old_len]

        if bv_idx in img_bv_map:
            im = imgs[img_bv_map[bv_idx]]
            new_chunk, new_mime, note = reencode_image(chunk, im.get("name", ""), im.get("mimeType", "image/png"))
            im["mimeType"] = new_mime
            img_details.append({
                "name": im.get("name", f"img_{bv_idx}"),
                "beforeKB": round(len(chunk) / 1024, 1),
                "afterKB": round(len(new_chunk) / 1024, 1),
                "action": note,
            })
            chunk = new_chunk

        # 4 字节对齐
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
        return {
            "file": path.relative_to(ROOT).as_posix(),
            "beforeKB": round(orig_size / 1024, 1),
            "afterKB": round(orig_size / 1024, 1),
            "savedKB": 0.0,
            "skipped": True,
        }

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
        "afterKB": round(new_total / 1024, 1),
        "savedKB": round((orig_size - new_total) / 1024, 1),
        "reductionPct": round((1.0 - new_total / orig_size) * 100, 1),
        "images": img_details,
    }


def main():
    targets = [
        ROOT / "scenes" / "lab" / "direct.glb",
        ROOT / "scenes" / "work" / "direct.glb",
        ROOT / "scenes" / "about" / "direct.glb",
        ROOT / "scenes" / "courtyard" / "direct.glb",
        ROOT / "scenes" / "corridor" / "foliage.glb",
        ROOT / "scenes" / "doors" / "door_lab.glb",
        ROOT / "scenes" / "doors" / "door_work.glb",
        ROOT / "scenes" / "doors" / "door_courtyard.glb",
        ROOT / "scenes" / "doors" / "door_notes.glb",
        ROOT / "scenes" / "doors" / "door_about.glb",
    ]
    results = []
    tot_before = 0.0
    tot_after = 0.0
    for p in targets:
        if not p.exists():
            continue
        res = optimize_glb(p)
        if res:
            results.append(res)
            tot_before += res["beforeKB"]
            tot_after += res["afterKB"]
            print(f"OPT {res['file']}: {res['beforeKB']} KB -> {res['afterKB']} KB (saved {res['savedKB']} KB)", flush=True)

    summary = {
        "totalBeforeKB": round(tot_before, 1),
        "totalAfterKB": round(tot_after, 1),
        "totalSavedKB": round(tot_before - tot_after, 1),
        "totalReductionPct": round((1.0 - tot_after / max(1.0, tot_before)) * 100, 1),
        "files": results,
    }
    OUT_REPORT.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OPT_SUMMARY: {summary['totalBeforeKB']} KB -> {summary['totalAfterKB']} KB (-{summary['totalReductionPct']}%)", flush=True)


if __name__ == "__main__":
    main()
