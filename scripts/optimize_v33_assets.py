"""Pack compatible WebP textures into versioned GLBs, keeping original UVs and geometry."""
import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = "EXT_texture_webp"


def compact_baked_attributes(model, chunks):
    """Baked unlit surfaces need no normal stream or float RGBA per vertex."""
    used = set()
    color = set()
    for mesh in model["meshes"]:
        interactive = mesh.get("name", "").startswith(("Exhibit__", "NotesTableSpread"))
        for primitive in mesh["primitives"]:
            attributes = primitive["attributes"]
            material = model["materials"][primitive["material"]]
            if "KHR_materials_unlit" in material.get("extensions", {}) and not interactive:
                attributes.pop("NORMAL", None)
                if "COLOR_0" in attributes:
                    color.add(attributes["COLOR_0"])
            used.update(attributes.values())
            if "indices" in primitive:
                used.add(primitive["indices"])
    # These authored scenes are static. Keep all referenced face/texture buffers and preserve accessor IDs.
    if model.get("skins") or model.get("animations"):
        raise ValueError("Animated models need additional accessor references")
    for i, accessor in enumerate(model["accessors"]):
        if i not in used:
            accessor.pop("bufferView", None)
            accessor.pop("byteOffset", None)
        if i not in color or accessor["componentType"] != 5126 or accessor["type"] != "VEC4":
            continue
        view = accessor["bufferView"]
        if model["bufferViews"][view].get("byteStride") or len(chunks[view]) != accessor["count"] * 16:
            continue
        channels = np.frombuffer(chunks[view], dtype="<f4")
        chunks[view] = np.rint(np.clip(channels, 0, 1) * 255).astype("u1").tobytes()
        accessor["componentType"], accessor["normalized"] = 5121, True
        accessor.pop("min", None)
        accessor.pop("max", None)


def unpack(path):
    data = path.read_bytes()
    magic, version, total, json_size, chunk = struct.unpack_from("<4sIIII", data)
    if (magic, version, total, chunk) != (b"glTF", 2, len(data), 0x4E4F534A):
        raise ValueError(f"Invalid GLB: {path}")
    binary_offset = 20 + json_size
    return json.loads(data[20:binary_offset]), data[binary_offset + 8:]


def pack(path, model, chunks):
    binary = bytearray()
    for view, chunk in zip(model["bufferViews"], chunks, strict=True):
        binary.extend(b"\0" * (-len(binary) % 4))
        view["byteOffset"], view["byteLength"] = len(binary), len(chunk)
        binary.extend(chunk)
    binary.extend(b"\0" * (-len(binary) % 4))
    model["buffers"][0]["byteLength"] = len(binary)
    metadata = json.dumps(model, separators=(",", ":"), ensure_ascii=False).encode()
    metadata += b" " * (-len(metadata) % 4)
    header = struct.pack("<4sIIII", b"glTF", 2, 28 + len(metadata) + len(binary), len(metadata), 0x4E4F534A)
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(header + metadata + struct.pack("<II", len(binary), 0x004E4942) + binary)
    temporary.replace(path)


def optimize(source, output):
    model, binary = unpack(source)
    chunks = [binary[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
              for v in model["bufferViews"]]
    compact_baked_attributes(model, chunks)
    webp = set()
    seen = {}
    for index, item in enumerate(model.get("images", [])):
        view = item["bufferView"]
        name = item.get("name", "").lower()
        if item.get("mimeType") == "image/webp":
            continue
        with Image.open(io.BytesIO(chunks[view])) as image:
            rgba = image.convert("RGBA")
            alpha = rgba.getchannel("A").getextrema()[0] < 255
            textured_type = any(word in name for word in ("normal", "rough", "metallic"))
            editorial = any(word in name for word in ("exhibit", "cover", "lab-", "poster", "book", "door", "card"))
            encoded = io.BytesIO()
            rgba.convert("RGBA" if alpha else "RGB").save(
                encoded, format="WEBP", quality=90 if editorial else 87,
                method=5, lossless=textured_type, exact=alpha,
            )
        candidate = encoded.getvalue()
        if len(candidate) < len(chunks[view]) * .97:
            chunks[view] = candidate
            item["mimeType"] = "image/webp"
            webp.add(index)
        signature = chunks[view]
        if signature in seen and seen[signature] != view:
            item["bufferView"] = seen[signature]
            chunks[view] = b""
        else:
            seen[signature] = view
    if webp:
        for texture in model["textures"]:
            if texture.get("source") in webp:
                texture.setdefault("extensions", {})[EXTENSION] = {"source": texture.pop("source")}
        for key in ("extensionsUsed", "extensionsRequired"):
            if EXTENSION not in model.setdefault(key, []):
                model[key].append(EXTENSION)
    used_views = {item["bufferView"] for item in model.get("images", [])}
    used_views.update(a["bufferView"] for a in model.get("accessors", []) if "bufferView" in a)
    if len(used_views) != len(chunks):
        remap = {old: new for new, old in enumerate(sorted(used_views))}
        for item in model.get("images", []) + model.get("accessors", []):
            if "bufferView" in item:
                item["bufferView"] = remap[item["bufferView"]]
        model["bufferViews"] = [model["bufferViews"][i] for i in sorted(used_views)]
        chunks = [chunks[i] for i in sorted(used_views)]
    before = source.stat().st_size
    pack(output, model, chunks)
    print(f"{output.relative_to(ROOT)} {before:,} → {output.stat().st_size:,} bytes", flush=True)


def map_paper():
    old = ROOT / "assets/map-v31/tear-layout.json"
    layout = json.loads(old.read_text(encoding="utf-8"))
    directory = ROOT / "assets/map-v33"
    directory.mkdir(exist_ok=True)
    for key in ("centerMap", "leftCard", "rightCard"):
        source = ROOT / layout[key]["file"]
        target = directory / (source.stem + ".webp")
        with Image.open(source) as image:
            image.save(target, quality=89, method=5, exact=True)
        layout[key]["file"] = target.relative_to(ROOT).as_posix()
        print(f"{layout[key]['file']} {source.stat().st_size:,} → {target.stat().st_size:,} bytes", flush=True)
    (directory / old.name).write_text(json.dumps(layout, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--overview", action="store_true")
    mode.add_argument("--asset", action="append", help="Optimize only this current scene GLB, relative to scenes/")
    choices = parser.parse_args()
    if choices.overview:
        target = ROOT / "scenes/overview/overview-stage-v33.glb"
        optimize(target, target)
        return
    if choices.asset:
        for name in choices.asset:
            target = (ROOT / "scenes" / name).resolve()
            if not target.is_relative_to(ROOT / "scenes") or not target.name.endswith("v33.glb"):
                parser.error(f"Expected a current v33 GLB inside scenes: {name}")
            optimize(target, target)
        return
    targets = [
        ("corridor/roof-v32.glb", "corridor/roof-v33.glb"),
        ("corridor/props-v32.glb", "corridor/props-v33.glb"),
        ("notes/notes-v32.glb", "notes/notes-v33.glb"),
    ]
    for source, output in targets:
        optimize(ROOT / "scenes" / source, ROOT / "scenes" / output)
    copied = {output for _, output in targets}
    for target in sorted((ROOT / "scenes").glob("*/*v33.glb")):
        if target.relative_to(ROOT / "scenes").as_posix() not in copied and target.parent.name != "overview":
            optimize(target, target)
    map_paper()


if __name__ == "__main__":
    main()
