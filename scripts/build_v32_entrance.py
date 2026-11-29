"""South entrance: versioned Cycles master and mixed-rendering WebGL scene."""
import argparse
import json
import math
from random import Random

import bpy
from mathutils import Vector

from build_v24_rooms import add_point_light, box, cyl, lathed_pot, make_glow
from build_v29_corridor_and_entrance import add_3d_text
from build_v31_common import arch_band, arch_surround, batch_static, mesh, panel, prism
from build_v31_entrance import OPENING, PORTAL_Y, SPRING, alpha_material
from build_v32_common import (
    ROOT, acceptance_camera, apply_bake, bake_appearance, bake_leaf_color, export_glb,
    planar_uv, render_png, save_master, start_scene, sun, surface, texture_set,
)

OUT = ROOT / "scenes/entrance"
QA = ROOT / "qa/v32/phase1"
POSITION = (0, 1.64, 3.75)
TARGET = (0, 1.60, -4)
FOV = 52
ASPECT = (1440, 810)


def entrance_leaf(side, walnut, bronze, glass, *, precision_joinery=False):
    sign = 1 if side == "L" else -1
    radius = OPENING - 0.035
    width = radius - 0.009
    pivot = bpy.data.objects.new(f"DoorPivot_{side}", None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.location = (-sign * radius, PORTAL_Y, 0)
    parts = []

    def height(u, r=radius):
        return SPRING + math.sqrt(max(0, r * r - (u - radius) ** 2))

    def rail(name, u, z, w, h, depth, y=0, mat=walnut):
        if precision_joinery:
            # Recess rails behind crossing stiles and mullions so their baked faces never overlap.
            depth -= {"BottomRail": .003, "LockRail": .003, "HorizontalMuntin": .002}.get(name, 0)
        obj = box(f"{name}_{side}", (sign * u, y, z), (w, depth, h), mat, 0.0045)
        planar_uv(obj, 0.95, horizontal_grain=w > h, offset=(u, z))
        obj.parent = pivot
        parts.append(obj)

    angles = [math.pi * i / 68 for i in range(34)]
    outer = [radius * (1 - math.cos(a)) for a in angles] + [width]
    inner_radius = radius - 0.058
    inner = [radius - inner_radius * math.cos(a) for a in angles] + [width]
    inside = [(sign * u, height(u, inner_radius)) for u in inner]
    crown = prism(f"CrownRail_{side}",
                  [(sign * u, height(u)) for u in outer] + inside[::-1], -0.038, 0.038, walnut)
    planar_uv(crown, 0.95, horizontal_grain=True)
    crown.parent = pivot
    parts.append(crown)
    pane = prism(f"ClearGlass_{side}",
                 [(sign * inner[0], 1.08), (sign * (width - 0.028), 1.08), *inside[::-1]],
                 -0.004, 0.004, glass)
    pane.parent = pivot

    rail("HingeStile", .032, (.040 + SPRING) / 2, .064, SPRING - .040, .077)
    rail("MeetingStile", width - .026, (height(width) + .04) / 2, .052, height(width) - .04, .077)
    rail("BottomRail", width / 2, .114, width, .148, .077)
    rail("LockRail", width / 2, 1.075, width, .101, .077)
    for u in (.265, .50, .735, .97):
        reach = height(u - .012, inner_radius) - .019
        rail("VerticalMuntin", u, (1.11 + reach) / 2, .021, reach - 1.11, .037)
    for z in (1.46, 1.83, 2.20, 2.57, 2.88):
        start = radius - math.sqrt(max(0, inner_radius ** 2 - max(0, z + .012 - SPRING) ** 2))
        rail("HorizontalMuntin", (start + width) / 2, z, width - start, .022, .037)
    rail("SunkenPanel", width / 2, .600, width - .08, .85, .046)
    for face in (-1, 1):
        y = face * .034
        for z in (.226, .972):
            rail("PanelMolding", width / 2, z, width - .158, .045, .029, y)
        for u in (.102, width - .102):
            rail("PanelMolding", u, .598, .041, .724, .029, y)
        rail("KickPlate", width / 2, .108, width - .101, .117, .009, face * .043, bronze)
        grip = bpy.data.objects.new(f"EntranceGrip_{side}_{'front' if face < 0 else 'rear'}", None)
        bpy.context.scene.collection.objects.link(grip)
        grip.parent = pivot
        grip.location = (sign * (width - .081), face * .078, 1.24)
        bar = cyl("BronzePull", (0, 0, 0), .014, .54, bronze, verts=18)
        bar.parent = grip
        for z in (-.209, .209):
            bend = box("PullStandoff", (0, -.022 * face, z), (.025, .049, .026), bronze, .004)
            bend.parent = grip
    batch_static({f"WalnutLeaf_{side}": parts})
    return pivot, pane


def olive(name, origin, height, seed, bark, palette, branch_count=13, leaf_count=34, leaf_scale=1):
    """Swept tapered wood and individual folded leaves on a many-tiered crown."""
    rng = Random(seed)
    wood_vertices, wood_faces, leaf_vertices, leaf_faces, leaf_materials = [], [], [], [], []
    origin = Vector(origin)

    def limb(points, radii, sides):
        base = len(wood_vertices)
        for i, (point, radius) in enumerate(zip(points, radii)):
            axis = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            radial = axis.cross(Vector((0, 1, 0))).normalized()
            normal = axis.cross(radial)
            for j in range(sides):
                angle = math.tau * j / sides
                width = radius * (1 + .12 * math.sin(3 * angle + .4 * i))
                wood_vertices.append(origin + (point + width * (radial * math.cos(angle) + normal * math.sin(angle))) * height)
        for k in range(len(points) - 1):
            for j in range(sides):
                a, b = base + k * sides + j, base + k * sides + (j + 1) % sides
                wood_faces.append((a, b, b + sides, a + sides))
        wood_faces.append(tuple(base + (len(points) - 1) * sides + j for j in range(sides)))

    def blade(point, axis, shade):
        center = origin + point * height
        axis.normalize()
        side = axis.cross(Vector((.13, 0, 1))).normalized()
        upper = side.cross(axis)
        length = rng.uniform(.023, .052) * height * leaf_scale
        width = length * rng.uniform(.18, .31)
        base = len(leaf_vertices)
        leaf_vertices.extend((center - axis * length * .42,
                              center - side * width, center + upper * width * .20,
                              center + side * width, center + axis * length * .58 + upper * width * .12))
        leaf_faces.extend(tuple(base + i for i in face) for face in ((0, 1, 2), (0, 2, 3), (2, 1, 4), (2, 4, 3)))
        leaf_materials.extend((shade, shade, shade, shade))

    lean = rng.uniform(-.14, .14)
    trunk = [Vector(p) for p in ((0, 0, -.007), (.014, 0, .13), (-.027, .04, .33),
                                (lean * .6, .01, .51), (lean, -.035, .69), (lean * 1.3, -.018, .85))]
    limb(trunk, (.054, .042, .031, .026, .019, .005), 10)
    for i in range(branch_count):
        azimuth = i * 2.39996 + rng.uniform(-.32, .32)
        direction = Vector((math.cos(azimuth), math.sin(azimuth), 0))
        radius = rng.uniform(.15, .43)
        start = trunk[2].lerp(trunk[4], (i % 5) / 5)
        end = direction * radius + Vector((lean * .6, 0, rng.uniform(.66, .99)))
        elbow = start.lerp(end, .55) + Vector((0, 0, -.065))
        limb((start, elbow, end), (.021 - .00065 * i, .011, .0018), 7)
        for j in range(7):
            fork = elbow.lerp(end, (j + .4) / 6)
            az = azimuth + rng.uniform(-1.9, 1.9)
            tip = fork + Vector((math.cos(az) * .095, math.sin(az) * .095, rng.uniform(.035, .13)))
            limb((fork, fork.lerp(tip, .54), tip), (.0044, .0023, .0006), 5)
            for k in range(leaf_count):
                point = fork.lerp(tip, rng.uniform(.1, 1.1))
                point += Vector(tuple(rng.gauss(0, .029) for _ in range(3)))
                ray = Vector((math.cos(az + k * 2.4), math.sin(az + k * 2.4), rng.uniform(-.65, .78)))
                blade(point, ray, rng.choices(range(len(palette)), weights=(3, 7, 7, 3, 1))[0])
    trunk_obj = planar_uv(mesh(name + " bark", wood_vertices, wood_faces, bark), .68)
    for face in trunk_obj.data.polygons:
        face.use_smooth = True
    for material in palette:
        material.use_backface_culling = False
    leaves = mesh(name + " leaves", leaf_vertices, leaf_faces, palette[0])
    for material in palette[1:]:
        leaves.data.materials.append(material)
    for face, index in zip(leaves.data.polygons, leaf_materials):
        face.material_index = index
    return [trunk_obj, leaves]


def build(leaf_factory=entrance_leaf):
    scene = start_scene()
    limestone = texture_set("Warm limestone · honed", "Travertine004", .82, .18, (1.25, 1.16, 1.04))
    render = texture_set("Ivory lime render", "Plaster001", .85, .27, (.84, .78, .66))
    walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .47, .22, (.52, .29, .15))
    bark = texture_set("Olive bark", "japanese_cedar_bark", .94, .43)
    bronze = surface("V32 Patinated bronze", "90603A", .39, .86)
    dark_bronze = surface("V32 Dark cast bronze", "6F4B2E", .43, .84)
    glass = surface("V32 Clear portal glazing", "FCFBF7", .048)
    glass.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    glass.node_tree.nodes["Principled BSDF"].inputs["IOR"].default_value = 1.47
    glass.use_backface_culling = True
    clay = surface("Weathered earthenware", "AE8760", .88)
    clay_nodes = clay.node_tree.nodes
    clay_links = clay.node_tree.links
    noise = clay_nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 29
    position = clay_nodes.new("ShaderNodeNewGeometry")
    clay_links.new(position.outputs["Position"], noise.inputs["Vector"])
    ramp = clay_nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (.17, .079, .035, 1)
    ramp.color_ramp.elements[1].color = (.58, .39, .22, 1)
    clay_links.new(noise.outputs["Fac"], ramp.inputs[0])
    clay_links.new(ramp.outputs["Color"], clay_nodes["Principled BSDF"].inputs["Base Color"])
    soil = surface("Potting soil", "4C3C23", .99)
    foliage = [surface("Olive leaf " + color, color, .59) for color in
               ("4B5331", "626844", "77814D", "969B66", "ABA779")]
    sun((-3.6, -3.9, 4.0), (1.35, 1.9, .2), energy=2.9, color=(1.0, .88, .72), angle=1.7)

    facade = [planar_uv(arch_surround("Limestone façade", 1.35, SPRING, -.04, 3.73, -2.66, 2.66,
                                      .51, .93, render), 1.55),
              planar_uv(arch_band("Honed limestone arch", 1.276, .099, SPRING, .01,
                                  .472, .916, limestone), 1.1),
              planar_uv(arch_band("Set-back walnut frame", OPENING, .052, SPRING, .01,
                                  .57, .897, walnut), .95),
              planar_uv(box("Chamfered threshold", (0, .39, -.056), (2.75, .72, .143),
                            limestone, .019), .92)]
    mortar = surface("Lime mortar joints", "C2AF91", .96)
    paving = [box("Mortar bed", (0, -2.88, -.113), (11.1, 6.57, .164), mortar, 0)]
    rng = Random(31)
    for row in range(7):
        for col in range(11):
            x = (col - 5) * 1.025 + (row % 2) * .29
            tile = box(f"Limestone flag {row}-{col}", (x, .20 - row * .92, -.06 + rng.uniform(-.004, .004)),
                       (1.013, .908, .074), limestone, rng.uniform(.005, .012))
            paving.append(planar_uv(tile, .59, offset=(rng.random(), rng.random())))

    font = ROOT / "assets/fonts/InstrumentSerif-Regular.ttf"
    lettering = add_3d_text("PortalLintelTitle", "RIZET NGAN · AI PRODUCT LAB", font, .236, .013, .0018,
                            (0, .502, 3.466), (math.pi / 2, 0, 0), dark_bronze,
                            align_x="CENTER", space_char=1.09)
    pivots = [leaf_factory(side, walnut, bronze, glass)[0] for side in ("L", "R")]
    for pivot in pivots:
        for obj in pivot.children_recursive:
            obj.visible_shadow = False
    direct = [lettering]
    planting = []
    leaves = []
    warm_core = make_glow("Lantern warm flame", "F1B568", 2.1)
    for opposite, side, seed in ((-1, "left", 31), (1, "right", 92)):
        x = opposite * 1.81
        y = .244
        z = 2.73
        metal = [box("Lantern escutcheon", (x, .484, z), (.123, .054, .239), dark_bronze, .014),
                 box("Lantern heel", (x, .356, z - .178), (.046, .263, .054), bronze, .011)]
        for level, radius, size in ((-.201, .071, .038), (-.163, .086, .024),
                                    (.165, .086, .029), (.191, .059, .026), (.222, .029, .046)):
            metal.append(cyl("Spun lantern collar", (x, y, z + level), radius, size, dark_bronze, verts=12))
        for j in range(6):
            a = math.tau * j / 6
            metal.append(cyl("Lantern mullion", (x + .075 * math.cos(a), y + .075 * math.sin(a), z),
                             .0056, .34, bronze, verts=8))
        label = f"Lantern_{side}"
        batch_static({label: metal})
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.033, location=(x, y, z - .031))
        flame = bpy.context.object
        flame.name = f"LanternFlame_{side}"
        flame.scale = (1, 1, 2.2)
        flame.data.materials.append(warm_core)
        for polygon in flame.data.polygons:
            polygon.use_smooth = True
        direct.extend([bpy.data.objects[label], flame])
        for item in direct[-2:]:
            item.visible_shadow = False
        add_point_light("Warm lantern bounce", (x, y - .005, z), 11, (1.0, .68, .41), .085)

        card = alpha_material("Cotton paper " + side, ROOT / f"assets/entrance-v31/entrance-card-{side}.png")
        image = next(n.image for n in card.node_tree.nodes if n.type == "TEX_IMAGE")
        ratio = image.size[0] / image.size[1]
        angle = math.radians(-4 if opposite < 0 else 1.3)
        c = (opposite * 1.95, .499, 1.884)
        height = .95
        facade.append(box("Paper contact backing", (c[0], .507, c[2]), (height * ratio * .82, .007, height * .88),
                          surface("Ivory cotton edge " + side, "E7D5B6", .95), .001, (0, -angle, 0)))
        card_obj = panel(f"EntranceCard_{side}", c, (math.cos(angle), 0, math.sin(angle)),
                         (-math.sin(angle), 0, math.cos(angle)), height * ratio, height, card)
        direct.append(card_obj)
        pot_x = opposite * (1.72 if opposite < 0 else 1.9)
        pot_y = .022
        planting.extend([lathed_pot("Weathered terracotta", (pot_x, pot_y, -.021), .278, .487, clay),
                         cyl("Visible soil", (pot_x, pot_y, .418), .186, .025, soil, verts=25)])
        trunk, canopy = olive(f"Olive {side}", (pot_x, pot_y, .423),
                              .84 if opposite < 0 else .82, seed, bark, foliage)
        planting.append(trunk)
        leaves.append(canopy)

    bough, bough_leaves = olive("Entrance shade olive", (-3.54, -.83, -.028), 4.02, 52, bark, foliage)
    planting.append(bough)
    leaves.append(bough_leaves)

    paper = surface("Old book pages", "BA9A71", .93)
    for i, color in enumerate(("735845", "8B593D", "625747", "7C664A")):
        cloth = surface(f"Old book cloth {i}", color, .89)
        z = .018 + i * .041
        turn = (0, 0, .12 * math.sin(2 * i))
        facade.append(box("Bound pages", (-2.21, .058, z), (.272, .26, .032), paper, .003, turn))
        facade.extend(box("Book board", (-2.21, .058, z + d), (.29, .285, .006), cloth, .0015, turn)
                      for d in (-.017, .017))
        facade.append(box("Cloth spine", (-2.215, -.081, z), (.289, .022, .039), cloth, .005, turn))
    porcelain = surface("Cup · lead glaze", "DFCCA8", .26)
    coffee = surface("Espresso", "49301C", .32)
    facade.extend([lathed_pot("Espresso cup", (-2.21, .045, .165), .062, .074, porcelain),
                   cyl("Espresso surface", (-2.21, .045, .228), .037, .006, coffee),
                   cyl("Espresso saucer", (-2.21, .045, .163), .093, .012, porcelain)])
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=8, location=(-2.15, .045, .202),
                                    rotation=(math.pi / 2, 0, 0), major_radius=.022, minor_radius=.006)
    bpy.context.object.data.materials.append(porcelain)
    facade.append(bpy.context.object)
    return scene, facade, paving, planting, leaves, direct, pivots


def add_corridor_context():
    """Place existing corridor exports in the offline camera's view through the door."""
    def keep_visible_through_glass(objects):
        for obj in objects:
            obj.visible_shadow = False
            if obj.type != "MESH":
                continue
            for mat in obj.data.materials:
                if "Cycles COMBINED" not in mat.name or not mat.node_tree:
                    continue
                nodes, links = mat.node_tree.nodes, mat.node_tree.links
                emission = next((n for n in nodes if n.type == "EMISSION"), None)
                output = next((n for n in nodes if n.type == "OUTPUT_MATERIAL"), None)
                if emission and output:
                    links.new(emission.outputs[0], output.inputs["Surface"])

    for room in ("corridor", "lab"):
        folder = ROOT / "scenes" / room
        updated = folder / "manifest-v32.json"
        manifest = json.loads((updated if updated.exists() else folder / "manifest.json").read_text(encoding="utf-8"))
        for group in manifest["groups"].values():
            bpy.ops.import_scene.gltf(filepath=str(folder / group["file"]))
            imported = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
            keep_visible_through_glass(imported)
            if not group.get("texture"):
                continue
            image = bpy.data.images.load(str(folder / group["texture"]), check_existing=True)
            for obj in imported:
                mat = bpy.data.materials.new(f"Context · {obj.name}")
                mat.use_nodes = True
                nodes, links = mat.node_tree.nodes, mat.node_tree.links
                nodes.clear()
                texture = nodes.new("ShaderNodeTexImage")
                texture.image = image
                emission = nodes.new("ShaderNodeEmission")
                links.new(texture.outputs["Color"], emission.inputs["Color"])
                links.new(emission.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
                obj.data.materials.clear()
                obj.data.materials.append(mat)
        if manifest.get("foliage"):
            bpy.ops.import_scene.gltf(filepath=str(folder / manifest["foliage"]))
            keep_visible_through_glass(bpy.context.selected_objects)


def render_entrance(samples):
    bpy.ops.wm.open_mainfile(filepath=str(OUT / "entrance-v32-master.blend"))
    scene = bpy.context.scene
    add_corridor_context()
    scene.cycles.samples = samples
    render_png(scene, QA / "02-cycles.png")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quick", action="store_true", help="Use half-size atlases for iteration")
    parser.add_argument("--render-only", action="store_true")
    args = parser.parse_args()
    if args.render_only:
        render_entrance(64)
        return
    scene, facade, paving, planting, leaves, direct, pivots = build()
    acceptance_camera(scene, POSITION, TARGET, FOV, ASPECT)
    for index, pivot in enumerate(pivots):
        pivot.rotation_euler.z = math.radians(8 * (1 if index == 0 else -1))
    save_master(OUT / "entrance-v32-master.blend")
    # An open sill must never acquire fixed shadows from the movable leaves.
    for obj in [*direct, *planting]:
        if obj.name.startswith("EntranceCard") or obj.name.startswith("PortalLintel"):
            obj.visible_shadow = True
    scene.cycles.samples = 48 if not args.quick else 24
    factor = 2 if args.quick else 1
    atlases = [
        bake_appearance(scene, "EntranceFacadeBaked", facade, 2048 // factor),
        bake_appearance(scene, "EntrancePavingBaked", paving, 2048 // factor),
        bake_appearance(scene, "EntrancePlantingBaked", planting, 2048 // factor),
    ]
    bake_leaf_color(scene, leaves)
    baked = [apply_bake(*atlas) for atlas in atlases]
    for pivot in pivots:
        pivot.rotation_euler.z = 0
    export_glb(OUT / "entrance_doors_v32.glb", [*baked, *leaves, *direct, *pivots,
                                                *(o for p in pivots for o in p.children_recursive)])
    render_entrance(64 if not args.quick else 28)


if __name__ == "__main__":
    main()
