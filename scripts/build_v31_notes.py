"""Refit the Notes master with an arched window and six editorial display boards."""
import json
import math
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont, ImageOps

from build_v24_rooms import add_area_light, cyl, lathed_pot, make_glow, make_img_mat, quad_x
from build_v31_entrance import alpha_material
from build_v31_common import (
    ASSETS, ROOT, TEXTURES, arch, arch_band, arch_surround, batch_static, box, material,
    mesh, panel, save_export, stone, textured, wood,
)

ROOM = ROOT / "scenes" / "notes"
SANS = ASSETS / "fonts" / "InstrumentSans-Regular.ttf"
SERIF = ASSETS / "fonts" / "InstrumentSerif-Regular.ttf"
CJK = Path("C:/Windows/Fonts/msyh.ttc")
PALETTES = [
    ("#eadbc0", "#332921", "#a9754f"), ("#34322c", "#f1e4c5", "#bfa273"),
    ("#dce0cd", "#302c24", "#627664"), ("#737961", "#fff0d0", "#d1c893"),
    ("#ebd3a3", "#37291f", "#a77650"), ("#4c5f6c", "#fff1d4", "#aabec4"),
]


def notes_content():
    js = """
      const fs = require('node:fs');
      const vm = require('node:vm');
      const context = { window: {} };
      vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), context);
      const store = context.window.RIZET_STORE;
      console.log(JSON.stringify(store.getCollectionContents('notes')));
    """
    return json.loads(subprocess.check_output(["node", "-e", js, str(ROOT / "content.js")], encoding="utf-8"))


def wrap(draw, text, font, width):
    rows, current = [], ""
    for char in text:
        if current and draw.textlength(current + char, font=font) > width:
            rows.append(current)
            current = char
        else:
            current += char
    return rows + [current]


def board(item, index, folder):
    ground, ink, accent = PALETTES[index]
    rng = np.random.default_rng(31 + index)
    grain = rng.normal(0, 1.45, (520, 1240, 1))
    pixels = np.clip(np.array(ImageColor.getrgb(ground))[None, None, :] + grain, 0, 255).astype(np.uint8)
    image = Image.fromarray(pixels)
    draw = ImageDraw.Draw(image)
    sans = ImageFont.truetype(str(SANS), 32)
    cjk = ImageFont.truetype(str(CJK), 48)
    display = ImageFont.truetype(str(SERIF), 118)
    draw.rectangle((22, 22, 1218, 498), outline=accent, width=2)
    draw.text((56, 50), "AI PRODUCT TEARDOWN", font=sans, fill=ink)
    draw.text((1130, 50), f"{index + 1:02}", font=sans, fill=ink)
    draw.line((54, 105, 1184, 105), fill=accent, width=2)
    title = item.get("coverText") or item["title"]
    if not isinstance(title, str):
        title = item["title"]
    product = re.match(r"[A-Za-z0-9][ A-Za-z0-9.·-]*", item["title"])
    name = "Cursor" if item["id"] == "note-cursor-workflow" else product.group().strip() if product else title
    while draw.textlength(name, font=display) > 760:
        display = ImageFont.truetype(str(SERIF), display.size - 3)
    draw.text((50, 111), name, font=display, fill=ink)
    label = item["title"]
    if label.startswith(name):
        label = label[len(name):].strip(" ：:·｜—-") or label
    for line, row in enumerate(wrap(draw, label, cjk, 720)[:2]):
        draw.text((54, 253 + line * 59), row, font=cjk, fill=ink)
    small = ImageFont.truetype(str(CJK), 26)
    for line, row in enumerate(wrap(draw, item["subtitle"], small, 690)[:2]):
        draw.text((57, 397 + line * 34), row, font=small, fill=ink)
    if index == 0:
        for i in range(5):
            x, y = 862 + 41 * i, 392 - 34 * i
            draw.polygon([(x, y - 91), (x + 93, y - 138), (x + 150, y - 107),
                          (x + 150, y - 6), (x + 58, y + 41), (x, y + 10)], fill=accent, outline=ground, width=3)
    elif index == 1:
        for i in range(6):
            a = math.tau * i / 6
            x, y = 996 + 59 * math.cos(a), 308 + 59 * math.sin(a)
            draw.ellipse((x - 79, y - 79, x + 79, y + 79), outline=accent, width=3)
        draw.ellipse((851, 163, 1141, 453), outline=accent, width=2)
    elif index == 2:
        for i, (x, y, r) in enumerate(((896, 390, 82), (993, 413, 114), (1089, 403, 87))):
            draw.polygon((x - r, y, x, y - 2 * r, x + r, y), fill=accent, outline=ground, width=3)
    elif index == 3:
        draw.rounded_rectangle((845, 203, 1148, 411), radius=16, outline=accent, width=4)
        draw.line((845, 245, 1148, 245), fill=accent, width=3)
        for x in (865, 885, 905):
            draw.ellipse((x, 219, x + 8, 227), fill=ink)
        draw.line((959, 295, 928, 325, 959, 352), fill=ink, width=5)
        draw.line((1031, 295, 1062, 325, 1031, 352), fill=ink, width=5)
        draw.line((1007, 290, 980, 357), fill=accent, width=5)
    elif index == 4:
        for i in range(6):
            radius = 125 - 15 * i
            y = 397 - 32 * i
            draw.ellipse((997 - radius, y - 36, 997 + radius, y + 36), fill=accent, outline=ground, width=3)
    else:
        draw.line((1000, 244, 1000, 339), fill=accent, width=5)
        draw.line((880, 323, 1120, 323), fill=accent, width=5)
        for x, y in ((1000, 225), (880, 365), (1000, 365), (1120, 365)):
            if y == 365:
                draw.line((x, 323, x, 365), fill=accent, width=3)
            draw.rounded_rectangle((x - 51, y - 27, x + 51, y + 27), radius=11, fill=accent)
    path = folder / f"{item['id']}.jpg"
    image.save(path, quality=92, optimize=True, subsampling=0)
    return make_img_mat(f"Editorial_{item['id']}", path)


def cabinet_wash(folder):
    source = TEXTURES / "Wood094" / "Wood094_1K-JPG_Color.jpg"
    with Image.open(source) as image:
        grey = ImageOps.autocontrast(image.convert("L").resize((640, 336)), cutoff=5)
        tinted = ImageOps.colorize(grey, "#22140e", "#66452b")
    rgb = np.asarray(tinted).astype(float)
    y, x = np.mgrid[0:336, 0:640]
    beam = np.exp(-y / 57) * (0.52 + 0.48 * np.sin(np.pi * x / 640) ** 0.65)
    rgb += beam[:, :, None] * [98, 56, 24]
    path = folder / "walnut-warm-wash.jpg"
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path, quality=90, optimize=True)
    return make_img_mat("ShelvesBakedWarmWash", path)


def window_projection(folder, wx, wy):
    size = 768
    x_min, x_max = -6.01, -2.93
    y_min, y_max = 19.75, 22.15

    def project(x, height):
        px = (wx + x + 0.61 * height - x_min) / (x_max - x_min)
        py = (y_max - (wy + 0.92 * height)) / (y_max - y_min)
        return (px * size, py * size)

    alpha = Image.new("L", (size, size))
    draw = ImageDraw.Draw(alpha)
    outline = [(-0.69, 0.82), *arch(0.69, 2.38), (0.69, 0.82)]
    draw.polygon([project(x, z) for x, z in outline], fill=151)
    for x in (-0.35, 0, 0.35):
        top = 2.38 + math.sqrt(0.69 ** 2 - x ** 2)
        draw.line([project(x, 0.82), project(x, top)], fill=10, width=13)
    for z in (1.25, 1.83, 2.38):
        draw.line([project(-0.69, z), project(0.69, z)], fill=15, width=14)
    image = Image.new("RGBA", alpha.size, (255, 217, 147, 255))
    image.putalpha(alpha.filter(ImageFilter.GaussianBlur(4.2)))
    path = folder / "window-warm-projection.png"
    image.save(path, optimize=True)
    mat = alpha_material("NotesWindowSunlight", path)
    panel("NotesSunlightOnFloor", ((x_min + x_max) / 2, (y_min + y_max) / 2, 0.006),
          (1, 0, 0), (0, 1, 0), x_max - x_min, y_max - y_min, mat)


def build(folder):
    bpy.ops.wm.open_mainfile(filepath=str(ROOM / "notes-v29-master.blend"))
    bpy.data.orphans_purge(do_recursive=True)
    retain = ("NFloor_", "NWestWall", "NNorthWall", "NRoof", "NBeam_", "NotesSun", "NotesWinFill")
    spread = bpy.data.objects["NotesTableSpread"]
    sketch_mat = spread.active_material
    sketch_mat.use_fake_user = True
    for obj in list(bpy.context.scene.objects):
        if not obj.name.startswith(retain):
            bpy.data.objects.remove(obj, do_unlink=True)
    sage = textured("MistSagePlaster", "Plaster001/Plaster001_1K-JPG_Color.jpg", "#777e69", "#b8bba3", folder,
                    normal="Plaster001/Plaster001_1K-JPG_NormalGL.jpg")
    walnut = wood("GalleryWalnut", "#25150e", "#745035", folder)
    raised = wood("RaisedWalnut", "#3b2417", "#93643e", folder)
    tiles = [stone(f"Travertine{i}", low, high, folder) for i, (low, high) in enumerate([
        ("#a69379", "#e4ceb0"), ("#a19077", "#dac5a9"), ("#ac957c", "#dec6a3")])]
    brass = material("BrushedShelfBrass", "C19A58", 0.38, 0.48)
    shadow = material("CabinetRecess", "291911")
    glow = make_glow("ConcealedWarmWhite", "FFD9A6", 1.3)
    wash = cabinet_wash(folder)
    body, shelving, roof = [], [], []
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        obj.data.materials.clear()
        if obj.name.startswith("NFloor"):
            mat = tiles[(sum(map(int, obj.name.split("_")[1:])) * 5) % 3]
        elif obj.name.startswith("NBeam"):
            mat = walnut
        else:
            mat = sage
        obj.data.materials.append(mat)
        (roof if obj.name.startswith(("NRoof", "NBeam")) else body).append(obj)

    window_x, window_y = -5.62, 19.08
    body.extend([
        arch_surround("LeftWindowWall", 0.77, 2.38, 0.76, 3.62, -7.03, -2.31,
                      window_y - 0.11, window_y + 0.11, sage, window_x),
        box("WindowBaseWall", (-4.67, window_y, 0.38), (4.72, 0.22, 0.76), sage),
        arch_band("WalnutArchWindow", 0.70, 0.084, 2.38, 0.78,
                  window_y - 0.13, window_y + 0.10, walnut, window_x),
        box("WalnutSill", (window_x, window_y + 0.13, 0.78), (1.61, 0.33, 0.085), raised),
    ])
    for d in (-0.35, 0, 0.35):
        z_top = 2.38 + math.sqrt(0.70 ** 2 - d ** 2)
        body.append(box("WindowVerticalMuntin", (window_x + d, window_y + 0.03, (0.82 + z_top) / 2),
                        (0.049, 0.115, z_top - 0.82), walnut, 0.006))
    for z in (1.25, 1.83, 2.38):
        body.append(box("WindowHorizontalMuntin", (window_x, window_y + 0.03, z),
                        (1.40, 0.115, 0.046), walnut, 0.006))
    window_projection(folder, window_x, window_y)
    view = make_img_mat("WindowDistantLandscape", ASSETS / "sky" / "mediterranean-window-view.jpg")
    panel("NotesWindowLandscape", (window_x, window_y - 0.38, 1.90), (-1, 0, 0), (0, 0, 1), 1.64, 2.39, view)
    for y in (19.23, 24.77):
        body.append(box("SideWalnutSkirting", (-4.67, y, 0.073), (4.68, 0.045, 0.147), walnut))
    body.append(box("BackWalnutSkirting", (-7.01, 22, 0.073), (0.045, 5.52, 0.147), walnut))

    group_y = (20.40, 22.00, 23.60)
    for y in (19.58, 21.20, 22.80, 24.42):
        shelving.append(box("ContinuousWalnutStile", (-6.78, y, 1.79), (0.52, 0.086, 3.37), walnut))
    for z in (0.15, 0.84, 1.63, 2.42, 3.43):
        shelving.append(box("WalnutShelf", (-6.78, 22, z), (0.58, 4.94, 0.073), walnut, 0.010))
        if z >= 1.60:
            shelving.append(box("ShelfBrassLip", (-6.478, 22, z - 0.009), (0.022, 4.80, 0.018), brass, 0.002))
        if z in (1.63, 2.42, 3.43):
            shelving.append(box("ConcealedLED", (-6.56, 22, z - 0.041), (0.018, 4.80, 0.006), glow, 0))
    for col, y in enumerate(group_y):
        for center_z, height in ((1.235, 0.74), (2.026, 0.74), (2.925, 0.97)):
            shelving.append(quad_x("WarmWalnutBack", (-6.994, y, center_z), 1.52, height, wash))
        for d in (-0.384, 0.384):
            dy = y + d
            shelving.extend([box("RecessedCabinetDoor", (-6.535, dy, 0.492), (0.099, 0.745, 0.595), shadow),
                              box("WalnutDoorCore", (-6.474, dy, 0.490), (0.034, 0.62, 0.48), raised)])
            for edge in (-0.329, 0.329):
                shelving.append(box("CabinetStile", (-6.464, dy + edge, 0.492), (0.047, 0.065, 0.59), walnut))
            for edge in (-0.266, 0.266):
                shelving.append(box("CabinetRail", (-6.464, dy, 0.492 + edge), (0.047, 0.64, 0.061), walnut))
            shelving.append(cyl("RoundBrassPull", (-6.414, y + math.copysign(0.092, d), 0.61),
                                0.024, 0.043, brass, (0, math.pi / 2, 0), 16))

    contents = notes_content()
    assert len(contents) == 6
    tilt = math.radians(9)
    for i, item in enumerate(contents):
        row, column = divmod(i, 3)
        y, z = group_y[column], (2.03, 1.24)[row]
        mat = board(item, i, folder)
        shelving.append(box("BlackenedBoardBacking", (-6.64, y, z), (0.031, 1.245, 0.606), shadow,
                            0.003, (0, -tilt, 0)))
        quad_x(f"Exhibit__{item['id']}", (-6.618, y, z + 0.003), 1.22, 0.592, mat, tilt=tilt)
        shelving.append(box("SlantedBrassSupport", (-6.544, y, z - 0.296), (0.078, 1.292, 0.021), brass, 0.004))

    neutral = [material(f"LinenSpine{i}", color) for i, color in enumerate(("BCAB8E", "C0A988", "526158"))]
    for i, y in enumerate((20.03, 23.14)):
        for j in range(3):
            shelving.append(box("LinenVerticalBook", (-6.78, y + j * 0.081, 2.64), (0.24, 0.073, 0.33 + j * 0.025),
                                neutral[(i + j) % 3], 0.004, (j * 0.035, 0, 0)))
    for j in range(3):
        shelving.append(box("StackedArchitectureBook", (-6.74, 20.66, 2.49 + j * 0.058), (0.262, 0.60 - j * 0.052, 0.051),
                            neutral[j], 0.006, (0, 0, j * 0.047)))
    porcelain = material("Stoneware", "CAB791", 0.65)
    shelving.extend([lathed_pot("StonewareOliveVase", (-6.75, 22.04, 2.46), 0.143, 0.30, porcelain),
                     lathed_pot("StonewareBowl", (-6.75, 22.55, 2.46), 0.16, 0.105, porcelain)])
    olive = alpha_material("OliveVaseSprigs", ASSETS / "foliage" / "olive-branch-b.png", masked=True)
    for k, y in enumerate((21.97, 22.08, 22.13)):
        shelving.append(panel("OliveSprig", (-6.75 + k * 0.039, y, 2.90),
                             (0.36 * k, 1 - 0.15 * k, 0), (0, 0, 1), 0.35, 0.39, olive))
    arch_art = make_img_mat("MiniatureArchitecturePrint", ASSETS / "lab-art" / "sketchbook-spread.jpg")
    shelving.append(box("MiniatureArchFrame", (-6.75, 23.87, 2.68), (0.046, 0.58, 0.39), raised))
    quad_x("MiniatureArchPrint", (-6.723, 23.87, 2.68), 0.52, 0.33, arch_art)

    dx, dy = -5.73, 19.58
    shelving.append(box("ReadingDeskTop", (dx, dy, 0.756), (1.28, 0.58, 0.055), walnut, 0.009))
    for x in (-0.56, 0.56):
        for y in (-0.223, 0.223):
            shelving.append(box("ReadingDeskLeg", (dx + x, dy + y, 0.365), (0.048, 0.048, 0.73), walnut))
    shelving.extend([cyl("ReadingLampFoot", (dx - 0.43, dy, 0.797), 0.106, 0.029, brass),
                     cyl("ReadingLampStem", (dx - 0.43, dy, 0.976), 0.014, 0.355, brass)])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.151, location=(dx - 0.43, dy, 1.137))
    lamp = bpy.context.object
    lamp.name = "ReadingLampDome"
    lamp.scale.z = 0.46
    lamp.data.materials.append(brass)
    shelving.extend([lamp, cyl("ReadingLampDiffuser", (dx - 0.43, dy, 1.112), 0.139, 0.025, glow)])
    panel("NotesTableSpread", (dx + 0.21, dy + 0.008, 0.791), (1, 0, 0), (0, 1, 0), 0.57, 0.39, sketch_mat)
    add_area_light("ReadingLampPool", (dx - 0.43, dy, 1.08), (0, 0, 0), 0.24, 0.24, 13.0, (1, 0.75, 0.48))
    for z in (1.58, 2.37, 3.38):
        add_area_light("ShelfWash", (-6.49, 22, z), (0, -0.54, 0), 0.1, 4.7, 34, (1, 0.78, 0.52))

    batch_static({"NotesArchitecture": body, "NotesWoodwork": shelving, "NotesRoof": roof})
    save_export(ROOM, "notes")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="rizet-v31-notes-") as tmp:
        build(Path(tmp))
