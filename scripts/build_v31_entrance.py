"""Build the south entrance and its independently hinged glazed walnut leaves."""
import math
import random
from tempfile import TemporaryDirectory
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from mathutils import Vector

from build_v24_rooms import add_point_light, cyl, lathed_pot, make_glow
from build_v29_corridor_and_entrance import add_3d_text
from build_v31_common import (
    ASSETS, ROOT, arch_band, arch_surround, batch_static, box, material,
    mesh, panel, prism, save_export, stone, textured, wood,
)

PORTAL_Y = 0.72
SPRING = 1.91
OPENING = 1.238
LEAF_RADIUS = OPENING - 0.038
FONT = ASSETS / "fonts" / "InstrumentSerif-Regular.ttf"


def alpha_material(name, path, masked=False):
    from build_v24_rooms import make_img_mat
    mat = make_img_mat(name, path, rough=0.84)
    nodes = mat.node_tree.nodes
    image = next(node for node in nodes if node.type == "TEX_IMAGE")
    mat.node_tree.links.new(image.outputs["Alpha"], nodes["Principled BSDF"].inputs["Alpha"])
    if masked:
        mask = nodes.new("ShaderNodeMath")
        mask.operation = "GREATER_THAN"
        mask.inputs[1].default_value = 0.4
        mat.node_tree.links.new(image.outputs["Alpha"], mask.inputs[0])
        mat.node_tree.links.new(mask.outputs[0], nodes["Principled BSDF"].inputs["Alpha"])
    return mat


def olive(x, y, z, seed, clay, soil, bark, leaf):
    objects = [lathed_pot(f"OliveTerracotta_{seed}", (x, y, z), 0.31, 0.54, clay),
               cyl(f"OliveSoil_{seed}", (x, y, z + 0.49), 0.202, 0.04, soil, verts=20)]
    rng = random.Random(seed)
    for i in range(10):
        angle = i * 2.4
        end = Vector((x + math.cos(angle) * rng.uniform(0.06, 0.31),
                      y + math.sin(angle) * rng.uniform(0.06, 0.31),
                      z + rng.uniform(0.78, 1.21)))
        start = Vector((x, y, z + 0.46 + i * 0.036))
        axis = end - start
        obj = cyl(f"OliveBranch_{seed}_{i}", (start + end) / 2, 0.026 - i * 0.00165,
                  axis.length, bark, verts=8)
        obj.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
        objects.append(obj)
        for j in range(4):
            a = angle + j * 1.35
            height = 0.27 + 0.095 * rng.random()
            center = end + Vector((0.08 * math.cos(a), 0.08 * math.sin(a), (j - 1.5) * 0.066))
            leaf_plane = panel(f"OliveFoliage_{seed}_{i}_{j}", center, (math.cos(a), math.sin(a), 0),
                               (0, 0, 1), height * 1.13, height, leaf)
            objects.append(leaf_plane)
    return objects


def leaf(side, walnut, inset, brass, glass):
    sign = 1 if side == "L" else -1
    pivot = bpy.data.objects.new(f"DoorPivot_{side}", None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.location = (-sign * LEAF_RADIUS, PORTAL_Y, 0)
    width = LEAF_RADIUS - 0.009
    pieces = []

    def rail(label, u, z, w, h, depth=0.062, mat=walnut, y=0):
        pieces.append(box(f"{label}_{side}", (sign * u, y, z), (w, depth, h), mat, 0.005))

    def top(u):
        return SPRING + math.sqrt(max(0, LEAF_RADIUS ** 2 - (u - LEAF_RADIUS) ** 2))

    us = [LEAF_RADIUS * (1 - math.cos(math.pi * i / 64)) for i in range(32)] + [width]
    outside = [(sign * u, top(u)) for u in us]
    inner_radius = LEAF_RADIUS - 0.062
    inner_us = [LEAF_RADIUS - inner_radius * math.cos(math.pi * i / 64) for i in range(32)] + [width]
    inside = [(sign * u, SPRING + math.sqrt(max(0, inner_radius ** 2 - (u - LEAF_RADIUS) ** 2)))
              for u in inner_us]
    pieces.append(prism("CrownRail_" + side, outside + list(reversed(inside)), -0.031, 0.031, walnut))
    pieces.append(prism("ClearGlass_" + side, [(sign * 0.051, 1.105),
                         (sign * (width - 0.038), 1.105), *list(reversed(inside))],
                         -0.003, 0.003, glass))
    rail("HingeStile", 0.031, (SPRING + 0.05) / 2 + 0.024, 0.062, SPRING + 0.002)
    rail("MeetingStile", width - 0.027, top(width) / 2 + 0.013, 0.054, top(width) - 0.078)
    rail("BottomRail", width / 2, 0.105, width, 0.158)
    rail("LockRail", width / 2, 1.085, width, 0.106)
    for u in (0.27, 0.50, 0.75, 0.99):
        rail("MuntinV", u, (1.12 + top(u) - 0.051) / 2, 0.026, top(u) - 1.12 - 0.051, 0.04)
    for z in (1.49, 1.86, 2.22, 2.57, 2.87):
        begin = max(0.048, LEAF_RADIUS - math.sqrt(max(0, LEAF_RADIUS ** 2 - max(0, z - SPRING) ** 2)))
        rail("MuntinH", (begin + width) / 2, z, width - begin, 0.028, 0.044)
    rail("Panel", width / 2, 0.61, width - 0.035, 0.94)
    for y in (-0.035, 0.035):
        rail("InsetPanel", width / 2, 0.62, width - 0.235, 0.69, 0.024, inset, y)
        rail("PanelBeadTop", width / 2, 0.97, width - 0.20, 0.024, 0.024, walnut, y)
        rail("PanelBeadBottom", width / 2, 0.267, width - 0.20, 0.024, 0.024, walnut, y)
        for u in (0.105, width - 0.105):
            rail("PanelBeadSide", u, 0.62, 0.026, 0.69, 0.025, walnut, y)
        rail("BronzeKick", width / 2, 0.115, width - 0.08, 0.137, 0.011, brass, y)
    for obj in pieces:
        obj.parent = pivot

    for direction in (-1, 1):
        grip = bpy.data.objects.new(f"EntranceGrip_{side}_{'front' if direction < 0 else 'rear'}", None)
        bpy.context.scene.collection.objects.link(grip)
        grip.parent = pivot
        grip.location = (sign * (width - 0.078), direction * 0.068, 1.26)
        bar = cyl(f"BronzePull_{side}_{direction}", (0, 0, 0), 0.014, 0.61, brass, verts=14)
        bar.parent = grip
        for height in (-0.24, 0.24):
            mount = box("PullStand", (0, -direction * 0.022, height), (0.026, 0.056, 0.026), brass, 0.004)
            mount.parent = grip
    batch_static({"EntranceLeaf_" + side: [obj for obj in pieces if not obj.name.startswith("ClearGlass")]})
    return pivot


def build(folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    limestone = textured("FacadeLimestone", "Plaster001/Plaster001_1K-JPG_Color.jpg", "#b8a184", "#f2dfbc",
                         folder, normal="Plaster001/Plaster001_1K-JPG_NormalGL.jpg")
    trim = stone("CarvedLimestone", "#a08a70", "#dfc6a1", folder)
    walnut = wood("DarkWalnut", "#2d190f", "#805032", folder)
    inset = wood("WalnutGrain", "#382317", "#9c6843", folder)
    brass = material("BrushedBronze", "AA8050", 0.38, 0.40)
    bronze = material("DarkCastBronze", "44301F", 0.4, 0.26)
    bulb = make_glow("LanternDiffuser", "FFD6A0", 1.4)
    glass = material("ClearArchGlass", "D3C3A8", 0.22, 0.04)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.16

    static = [arch_surround("LimestonePortal", 1.35, SPRING, 0, 3.73, -2.66, 2.66, 0.51, 0.93, limestone),
              arch_band("CarvedArch", 1.276, 0.099, SPRING, 0.01, 0.47, 0.91, trim),
              arch_band("RecessedWalnutFrame", OPENING, 0.052, SPRING, 0.01, 0.57, 0.90, walnut),
              box("StoneThreshold", (0, 0.40, -0.038), (2.75, 0.78, 0.14), trim, 0.016)]
    floor = [stone(f"CourtyardStone{i}", low, high, folder) for i, (low, high) in enumerate([
        ("#a49076", "#dcc7a6"), ("#9e8b72", "#d4bea0"), ("#a9957e", "#dfccae")])]
    paving = [box("PavingMortarBed", (0, -3.64, -0.135), (11.6, 8.0, 0.154), floor[1], 0.0)]
    for row in range(9):
        for col in range(11):
            x = (col - 5) * 1.052 + (row % 2) * 0.30
            paving.append(box(f"Paving_{row}_{col}", (x, 0.18 - row * 0.84, -0.063),
                              (1.041, 0.826, 0.073), floor[(row * 7 + col * 5) % 3], 0.007))
    add_3d_text("PortalLintelTitle", "RIZET NGAN · AI PRODUCT LAB", FONT, 0.183, 0.007, 0.001,
                (0, 0.502, 3.48), (math.pi / 2, 0, 0), bronze, align_x="CENTER", space_char=1.13)

    leaf("L", walnut, inset, brass, glass)
    leaf("R", walnut, inset, brass, glass)
    clay = stone("OliveTerracotta", "#8c634b", "#ddad7c", folder)
    soil = material("OliveSoil", "493B27")
    bark = material("OliveBark", "645237")
    foliage = alpha_material("OliveCanopy", ASSETS / "foliage" / "olive-branch.png", masked=True)
    batch_static({"EntrancePlantings": olive(-1.71, 0.10, -0.02, 31, clay, soil, bark, foliage)
                  + olive(1.71, 0.10, -0.02, 92, clay, soil, bark, foliage)})
    pool_path = folder / "lantern-warm-falloff.png"
    yy, xx = np.mgrid[-1:1:192j, -1:1:192j]
    falloff = np.clip(np.exp(-4.0 * (xx ** 2 + yy ** 2)) - 0.022, 0, 1)
    glow_map = Image.new("RGBA", (192, 192), (255, 178, 81, 0))
    glow_map.putalpha(Image.fromarray((falloff * 104).astype(np.uint8)))
    glow_map.save(pool_path, optimize=True)
    pool_mat = alpha_material("LanternLightFalloff", pool_path)
    for side, direction in (("L", -1), ("R", 1)):
        x = 1.79 * direction
        panel(f"LanternPool_{side}", (x, 0.503, 2.70), (1, 0, 0), (0, 0, 1), 1.12, 1.39, pool_mat)
        static.extend([box("LanternWallPlate", (x, 0.476, 2.71), (0.13, 0.051, 0.24), bronze),
                       box("LanternBracket", (x, 0.337, 2.53), (0.055, 0.28, 0.066), bronze)])
        for dz in (-0.199, 0.199):
            static.append(cyl("LanternBronzeCollar", (x, 0.255, 2.71 + dz), 0.090, 0.05, bronze, verts=8))
        static.append(cyl("LanternWarmGlass", (x, 0.255, 2.71), 0.069, 0.367, bulb, verts=12))
        for i in range(6):
            a = math.tau * i / 6
            static.append(cyl("LanternCage", (x + 0.074 * math.cos(a), 0.255 + 0.074 * math.sin(a), 2.71),
                              0.006, 0.41, brass, verts=6))
        static.append(cyl("LanternFinial", (x, 0.255, 2.94), 0.032, 0.044, bronze, verts=10))
        add_point_light("LanternWash", (x, 0.25, 2.71), 25, (1.0, 0.66, 0.34), 0.16)
        slug = "left" if direction < 0 else "right"
        card = alpha_material("DoorCard" + side, ASSETS / "entrance-v31" / f"entrance-card-{slug}.png")
        tilt = math.radians(-4 if direction < 0 else 0)
        dimensions = next(node.image.size[:] for node in card.node_tree.nodes if node.type == "TEX_IMAGE")
        height = 1.02
        panel(f"EntranceCard_{slug}", (direction * 1.956, 0.492, 1.89),
              (math.cos(tilt), 0, math.sin(tilt)), (-math.sin(tilt), 0, math.cos(tilt)),
              height * dimensions[0] / dimensions[1], height, card)
        shadow = stone("CardContact" + side, "#a88e6b", "#dcc4a3", folder)
        static.append(box("CardWallMount", (direction * 1.956, 0.505, 2.16), (0.33, 0.014, 0.23), shadow))

    ceramic = material("GlazedCoffeePorcelain", "DED1B9", 0.32)
    coffee = material("Coffee", "382019", 0.22)
    page = material("BookPageEdges", "D1B58C", 0.87)
    static.append(box("BookStonePlinth", (-2.19, 0.09, 0.052), (0.47, 0.57, 0.15), trim))
    for i, color in enumerate(("5B4833", "784235", "62594B", "7B664A")):
        cover = material(f"ClothSpine{i}", color, 0.74)
        z = 0.16 + i * 0.051
        rot = (0, 0, 0.12 * math.sin(i * 2))
        static.extend([box("BookTextBlock", (-2.21, 0.075, z), (0.32, 0.35, 0.039), page, 0.003, rot),
                       box("BookSpine", (-2.21, -0.108, z), (0.32, 0.022, 0.048), cover, 0.005, rot)])
        for offset in (-0.024, 0.024):
            static.append(box("BookCover", (-2.21, 0.075, z + offset), (0.34, 0.38, 0.009), cover, 0.002, rot))
    static.extend([lathed_pot("CoffeeCup", (-2.21, 0.076, 0.335), 0.072, 0.082, ceramic),
                   cyl("CoffeeSurface", (-2.21, 0.076, 0.408), 0.047, 0.005, coffee, verts=24),
                   cyl("CoffeeSaucer", (-2.21, 0.076, 0.326), 0.103, 0.011, ceramic, verts=24)])
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=8, location=(-2.134, 0.076, 0.374),
                                    rotation=(math.pi / 2, 0, 0), major_radius=0.025, minor_radius=0.008)
    bpy.context.object.data.materials.append(ceramic)
    static.append(bpy.context.object)
    batch_static({"EntranceFacade": static, "EntrancePaving": paving})
    save_export(ROOT / "scenes" / "entrance", "entrance", "entrance_doors_v31.glb")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="rizet-v31-entrance-") as tmp:
        build(Path(tmp))
