"""Bake Writing and the 30 m corridor/garden kit under the same afternoon sun."""
import json
import math
from random import Random

import bpy
from mathutils import Vector

from build_corridor_and_doors import add_sculptural_rock
from build_v24_rooms import add_point_light, box, cyl, lathed_pot, make_glow, quad_x
from build_v31_common import batch_static, mesh, panel
from build_v31_courtyard import ESSAYS, THOUGHTS
from build_v32_common import (
    ROOT, acceptance_camera, apply_bake, bake_appearance, bake_leaf_color,
    export_glb, planar_uv, render_png, save_master, start_scene, sun, surface, texture_set, vessel_bake_uv, vessel_uv,
)
from build_v32_entrance import olive
from build_v32_notes import area

CORRIDOR = ROOT / "scenes/corridor"
COURTYARD = ROOT / "scenes/courtyard"
QA = ROOT / "qa/v32/writing"
VIEW = ((5.65, 1.68, -11.18), (4.67, 1.20, -17.9), 68)
POTS = [(-1.66, 1.72, .52), (-1.68, 12.60, .52), (-1.66, 19.20, .54), (-1.68, 29.80, .50),
        (3.13, 13.34, .47)]


def herbs(name, location, seed, foliage, flowers=None):
    rng = Random(seed)
    vertices, faces, indices = [], [], []
    x, y, z = location

    def polygon(points, material):
        index = len(vertices)
        vertices.extend(points)
        faces.append(tuple(range(index, len(vertices))))
        indices.append(material)

    for i in range(32):
        a = i * 2.39996
        axis = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-axis.y, axis.x, 0))
        start = Vector((x, y, z)) + axis * rng.uniform(.025, .12)
        length = rng.uniform(.15, .44 if flowers else .27)
        tip = start + axis * rng.uniform(.09, .23) + Vector((0, 0, length))
        polygon((start - side * .003, start + side * .003, tip), 0)
        for j in range(5):
            point = start.lerp(tip, j / 7)
            direction = side if j % 2 else -side
            ridge = point + direction * .031 + Vector((0, 0, .011))
            polygon((point, point + axis * .013, ridge, point - axis * .013), 0)
        if flowers:
            for j in range(5):
                point = start.lerp(tip, .60 + j * .083)
                for b in (-1, 1):
                    spread = side * b * (.017 - .0015 * j)
                    polygon((point, point + spread + axis * .008, point + spread * .75 + Vector((0, 0, .016))), 1)
                    polygon((point, point + spread - axis * .008, point + spread * .75 + Vector((0, 0, .016))), 1)
    obj = mesh(name, vertices, faces, foliage)
    if flowers:
        obj.data.materials.append(flowers)
    for polygon, shade in zip(obj.data.polygons, indices):
        polygon.material_index = shade
    return obj


def cypress_crown(origin, height, width, seed, palette):
    rng = Random(seed)
    vertices, faces, indices = [], [], []
    x, y, z = origin
    for i in range(612):
        stage = .17 + (i + rng.random()) * .816 / 612
        angle = i * 2.39996 + rng.uniform(-.24, .24)
        t = (stage - .17) / .816
        radius = width * math.sin(math.pi * t ** .61) * (1 + .16 * math.sin(angle * 3 + stage * 25))
        radial = Vector((math.cos(angle), math.sin(angle), 0))
        lateral = Vector((-radial.y, radial.x, 0))
        base = Vector((x + .07 * stage, y - .05 * stage, z + height * stage))
        tuft = base + radial * radius * rng.uniform(.53, 1.04)
        for j in range(11):
            t = rng.uniform(.1, 1)
            plume = tuft + radial * (t * .12) + lateral * rng.uniform(-.11, .11) * (1 - .67 * t)
            plume.z += t * rng.uniform(.12, .28)
            slant = (radial * rng.uniform(-.4, .8) + lateral * rng.uniform(-.9, .9) + Vector((0, 0, 1))).normalized()
            cross = slant.cross(radial).normalized()
            length = rng.uniform(.055, .106)
            i0 = len(vertices)
            vertices.extend((plume, plume + slant * length * .52 + cross * .022,
                             plume + slant * length * .56 + radial * .009,
                             plume + slant * length * .51 - cross * .022, plume + slant * length))
            faces.extend(((i0, i0+1, i0+2), (i0, i0+2, i0+3), (i0+2, i0+1, i0+4), (i0+2, i0+4, i0+3)))
            indices.extend([rng.choices(range(5), weights=(3, 5, 8, 10, 2))[0]] * 4)
    result = mesh(f"Cypress foliage {seed}", vertices, faces, palette[0])
    for material in palette[1:]:
        result.data.materials.append(material)
    for face, index in zip(result.data.polygons, indices):
        face.material_index = index
    return result


def wall_vine(y, seed, bark, foliage, blossom):
    rng = Random(seed)
    nodes, faces, colors = [], [], []

    def face(points, material):
        start = len(nodes)
        nodes.extend(points)
        faces.append(tuple(range(start, start + len(points))))
        colors.append(material)

    starts = [Vector((1.947 - .014 * math.sin(i), y + .24 * math.sin(i * .31), .19 + .036 * i))
              for i in range(76)]
    for i, point in enumerate(starts):
        if i:
            last = starts[i - 1]
            width = Vector((0, .0075, 0))
            face((last - width, point - width, point + width, last + width), 0)
        if i % 2:
            continue
        lateral = (-1 if i % 4 else 1) * rng.uniform(.11, .41)
        tip = point + Vector((-.027, lateral, rng.uniform(.09, .32)))
        face((point + Vector((0, 0, -.003)), point + Vector((0, 0, .004)), tip), 0)
        for j in range(10):
            direction = -1 if j % 2 else 1
            center = point.lerp(tip, (j + .25) / 10)
            center.x -= .008
            tail = center + Vector((-.028, direction * .061, .046))
            vein = center + Vector((-.016, direction * .043, .014))
            cross = Vector((.006, -.018, .015))
            face((center, vein + cross, tail, vein - cross), 1)
            if rng.random() < .13:
                middle = center.lerp(tail, .78) - Vector((.009, 0, 0))
                for k in range(5):
                    a = k * math.tau / 5
                    petal = Vector((0, .014 * math.cos(a), .014 * math.sin(a)))
                    side = Vector((-.006, -.004 * math.sin(a), .004 * math.cos(a)))
                    face((middle, middle + .72 * petal + side, middle + petal, middle + .72 * petal - side), 2)
    obj = mesh(f"Climbing vine {seed}", nodes, faces, bark)
    obj.data.materials.append(foliage)
    obj.data.materials.append(blossom)
    planar_uv(obj, .50)
    for polygon, shade in zip(obj.data.polygons, colors):
        polygon.material_index = shade
    return obj


def garden_assets(bark, clay, soil, grass):
    woodwork, foliage, vessels = [], [], []
    colors = [surface("Olive " + c, c, .68) for c in ("46522B", "57613C", "75804C", "8E925B", "A9A16C")]
    cypress = [surface("Cypress " + c, c, .72) for c in ("364329", "4A5830", "53643A", "69774A", "7D8653")]
    lavender = surface("Lavender flowers", "766589", .83)
    for i, (x, y, h) in enumerate(POTS):
        origin = (x, y, -.013)
        pot = vessel_uv(lathed_pot("Weathered pot", origin, .26, h, clay), origin, h)
        vessels.append(vessel_bake_uv(pot, i))
        woodwork.append(cyl("Pot soil", (x, y, h - .052), .181, .024, soil, verts=24))
        wood, leaves = olive(f"Pot olive {i}", (x, y, h - .045), .61 + i % 2 * .08,
                            540 + i, bark, colors, 9, 13)
        woodwork.append(wood)
        foliage.append(leaves)
    for i, (x, y, h) in enumerate(((3.65, 4.6, 4.20), (3.82, 10.6, 4.30), (4.42, 20.15, 4.27),
                                   (3.75, 24.4, 4.15), (3.80, 28.8, 4.40), (3.92, 15.32, 4.25))):
        wood, leaves = olive(f"Garden olive {i}", (x, y, -.057), h, 301 + i, bark, colors, 12, 43, .61)
        woodwork.append(wood)
        foliage.append(leaves)
    for i, (x, y, h, w) in enumerate(((10.53, 6.2, 5.7, .35), (11.0, 8.0, 4.9, .46),
                                      (10.59, 12.6, 5.8, .41), (10.72, 15.2, 4.9, .38),
                                      (10.55, 20.4, 5.3, .47), (10.84, 23.0, 5.6, .31),
                                      (10.86, 27.6, 5.2, .39))):
        trunk = cyl("Cypress trunk", (x, y, h * .18), .052 + w * .10, h * .37, bark, verts=12)
        woodwork.append(planar_uv(trunk, 1.1))
        foliage.append(cypress_crown((x, y, -.02), h, w, 614 + i, cypress))
    for i, (x, y) in enumerate(((3.15, 3.6), (3.35, 4.4), (3.10, 6.2), (3.45, 8.2), (3.25, 10.8),
                                  (3.61, 12.4), (3.22, 19.7), (3.35, 20.4), (3.15, 21.8),
                                  (3.35, 24.2), (3.2, 26.8), (3.55, 28.5), (7.72, 12.0), (7.75, 15.9),
                                  (8.02, 17.4), (7.95, 21.4), (8.45, 18.0), (8.73, 14.8), (9.03, 20.8),
                                  (3.13, 12.88), (3.34, 13.01), (3.45, 13.46), (3.30, 13.66), (3.01, 13.62))):
        foliage.append(herbs(f"Planting drift {i}", (x, y, -.014), 850 + i, grass, lavender if i % 4 else None))
    blossom = surface("Star jasmine flowers", "D7D0A4", .91)
    for i, y in enumerate((6.85, 12.85, 18.85, 24.85)):
        foliage.append(wall_vine(y, 912 + 7 * i, bark, colors[1], blossom))
    return woodwork, foliage, vessels


def writing_exhibits(material, art):
    stone, mortar, render, walnut, metal = material
    paving, fixtures, direct = [], [], []
    rng = Random(327)

    def part(bucket, name, location, dims, mat, bevel=.009, rotation=(0, 0, 0)):
        obj = box(name, location, dims, mat, bevel, rotation)
        bucket.append(planar_uv(obj, .88, horizontal_grain=mat == walnut and max(dims[:2]) > dims[2],
                                offset=(rng.random(), rng.random())))
        return obj

    part(paving, "Promenade lime mortar", (5.70, 17.21, .016), (1.495, 9.65, .055), mortar)
    for row in range(12):
        for column in range(3):
            part(paving, "Honed limestone flagstone", (5.212 + column * .49, 12.785 + row * .806, .043),
                 (.482, .798, .029), stone, .004)
    for x in (4.942, 6.458):
        for i in range(6):
            part(paving, "Promenade edge", (x, 13.18 + i * 1.61, .045), (.073, 1.601, .068), stone, .006)
    for row in range(2):
        for col in range(6):
            part(paving, "Door to promenade landing", (2.65 + col * .55, 15.61 + row * .752, .039),
                 (.542, .744, .057), stone, .005)
    for begin, end in ((12.50, 14.98), (16.30, 21.98)):
        y, span = (begin + end) / 2, end - begin
        part(fixtures, "Arcade gallery plaster", (2.49, y, 1.25), (.21, span, 2.50), render)
        part(fixtures, "Arcade gallery stone plinth", (2.54, y, .087), (.20, span, .173), stone)
        part(fixtures, "Gallery stone coping", (2.49, y, 2.50), (.30, span + .025, .084), stone)
    for y, slug in zip((13.57, 17.10, 20.63), ESSAYS):
        z = 1.52
        part(fixtures, "Walnut frame rebate", (2.621, y, z), (.056, 1.90, 1.32), walnut)
        for offset in (-.928, .928):
            part(fixtures, "Walnut frame stile", (2.657, y + offset, z), (.052, .048, 1.32), walnut)
        for offset in (-.636, .636):
            part(fixtures, "Walnut frame rail", (2.657, y, z + offset), (.052, 1.88, .043), walnut)
        direct.append(quad_x(f"Exhibit__{slug}", (2.661, y, z), 1.80, 1.206, art[slug]))
        direct.append(cyl("Antique bronze picture light", (2.748, y, 2.267), .023, .84,
                          metal, (math.pi / 2, 0, 0), 16))
        direct.append(box("Picture light wall stem", (2.688, y, 2.27), (.134, .034, .03), metal, .006))
    angle = math.radians(19)
    for group, y in enumerate((14.54, 18.53)):
        x, z = 6.96, .846
        part(fixtures, "Stone reading plinth", (x, y, .107), (.56, 2.16, .145), stone)
        part(fixtures, "Carved stone lectern body", (x + .028, y, .432), (.48, 2.0, .66), stone, .027)
        part(fixtures, "Honed sloped reading plane", (x, y, z), (.76, 2.22, .118),
             stone, .018, (0, -angle, 0))
        part(fixtures, "Rebated walnut reading frame", (x, y, z + .058), (.67, 2.12, .021),
             walnut, .005, (0, -angle, 0))
        for col in range(3):
            slug = THOUGHTS[group * 3 + col]
            direct.append(panel(f"Exhibit__{slug}", (x - .017, y - .65 + col * .65, z + .071),
                                (0, 1, 0), (math.cos(angle), 0, math.sin(angle)), .49, .61, art[slug]))
    return paving, fixtures, direct


def main():
    bpy.ops.wm.open_mainfile(filepath=str(COURTYARD / "courtyard-v31-master.blend"))
    art = {slug: bpy.data.objects[f"Exhibit__{slug}"].active_material.copy() for slug in ESSAYS + THOUGHTS}
    with bpy.data.libraries.load(str(CORRIDOR / "corridor-v29-master.blend")) as (source, destination):
        destination.objects = source.objects
    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    scene = start_scene(reset=False)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .72
    sun((9.9, 5.4, 8.4), (1.3, 18.8, .5), energy=3.3, color=(1, .86, .65), angle=2.2)
    for y in (4, 10, 16, 22, 28):
        area("Reflected corridor fill", (.74, y, 3.29), (-.7, y, .6), 1.4, 2.7, 48, (1, .90, .77))
    rng = Random(622)
    stone = texture_set("Honed warm limestone", "rock_surface", .83, .21, (3.45, 3.31, 2.92))
    render = texture_set("Ivory lime plaster", "Plaster001", .91, .26, (.95, .84, .68))
    terra = texture_set("Ochre lime plaster", "Plaster001", .91, .30, (.53, .20, .11))
    clay = texture_set("Weathered clay", "Plaster001", .86, .34, (.53, .27, .14))
    walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .47, .22, (.48, .26, .13))
    bark = texture_set("Dark weathered bark", "japanese_cedar_bark", .9, .39)
    grass = texture_set("Dry garden grass", "grass_path_2", .88, .38, (.79, .78, .66))
    gravel = texture_set("Fine river gravel", "river_small_rocks", .95, .34, (.78, .72, .61))
    rock = texture_set("Weathered fractured limestone", "rock_boulder_cracked", .95, .39, (.84, .82, .74))
    mortar = surface("Lime-aggregate mortar", "B2A186", .93)
    soil = surface("Garden soil", "53412B", .97)
    foliage_green = surface("Rosemary leaves", "646C4B", .93)
    bronze = surface("V32 oil-rubbed bronze", "8C623E", .42, .88)
    bulb = make_glow("Warm lantern wick", "FCB25C", 2.2)
    floor, walls, roof, props, fittings = [], [], [], [], []
    group_map = [
        (("MortarBed",), floor, mortar, .99),
        (("Flagstone", "GardenTerraceWalk", "DryPath", "DryEdging"), floor, stone, .86),
        (("GardenLawn",), floor, grass, 2.6),
        (("DryCourtyardGravel",), floor, gravel, 1.26),
        (("WestWall", "EastArcade", "LowParapet", "DistantPavilionArch", "DistantPavilionRoof"), walls, render, 1.68),
        (("PierBase", "WestPlinth", "ParapetCap", "DistantTerraCap", "DistantPavilionCornice"), walls, stone, 1.0),
        (("DistantTerraWall",), walls, terra, 1.25),
        (("WestDoorFrame",), walls, walnut, .92),
        (("CorridorCeiling",), roof, render, 1.47),
        (("CeilingBeam", "SideStringer", "DistantPergolaBeam"), roof, walnut, .95),
        (("Bench",), props, walnut, .88),
    ]
    for obj in destination.objects:
        if obj.type != "MESH":
            continue
        for prefixes, group, mat, scale in group_map:
            if not obj.name.startswith(prefixes):
                continue
            scene.collection.objects.link(obj)
            obj.data.materials.clear()
            obj.data.materials.append(mat)
            planar_uv(obj, scale, horizontal_grain=mat == walnut,
                      offset=(rng.random(), rng.random()))
            group.append(obj)
            break

    for i, y in enumerate((1.4, 6.8, 13.0, 19.0, 25.0, 4.0, 10.0, 16.0, 22.0, 28.0)):
        hanging = i >= 5
        x, z = (0, 3.16) if hanging else (-1.75, 1.93)
        label = f"{'Ceiling' if hanging else 'Wall'}Lantern_{i}"
        pieces = [cyl("Spun bronze crown", (x, y, z + .142), .066, .047, bronze, verts=14),
                  cyl("Spun bronze base", (x, y, z - .144), .069, .034, bronze, verts=14)]
        for corner in range(6):
            a = corner * math.tau / 6
            pieces.append(cyl("Cast frame rail", (x + .063 * math.cos(a), y + .063 * math.sin(a), z),
                              .0045, .264, bronze, verts=6))
        attach = ((x, y, z + .229), (.021, .021, .163)) if hanging else (
            (x - .113, y, z - .138), (.214, .030, .043))
        pieces.append(box("Lantern support", *attach, bronze, .005))
        pieces.append(cyl("Lantern wick", (x, y, z - .038), .018, .114, bulb, verts=12))
        batch_static({label: pieces})
        fittings.append(bpy.data.objects[label])
        add_point_light("Lantern bounced warm light", (x, y, z), 18, (1.0, .67, .39), .075)
    for i, (location, scale) in enumerate((((8.42, 10.35, .05), (.67, .55, .44)),
                                           ((5.05, 23.80, .06), (.69, .51, .39)),
                                           ((3.65, 13.10, .02), (.46, .34, .25)),
                                           ((7.74, 12.4, .02), (.48, .30, .24)),
                                           ((8.18, 17.27, .02), (.51, .38, .23)),
                                           ((8.40, 21.72, .03), (.44, .30, .23)))):
        pieces = []
        add_sculptural_rock("Weathered garden stone", location, scale, 460 + i, rock, pieces, base_clip=-.27)
        props.extend(planar_uv(obj, .82) for obj in pieces)
    for i in range(95):
        x = rng.choice((4.78, 6.60, 7.89)) + rng.uniform(-.10, .10)
        y = rng.uniform(12.55, 21.91)
        width = rng.uniform(.013, .042)
        pieces = []
        add_sculptural_rock("Planting edge pebble", (x, y, .015), (width, width * .8, width * .47),
                            950 + i, rock, pieces, base_clip=-.23)
        props.extend(planar_uv(obj, .63) for obj in pieces)
    planting = []
    for cx, cy, dx, dy in ((3.23, 13.29, .66, .54), (4.37, 20.25, .72, .56)):
        points = [(cx + dx * math.cos(i * math.tau / 32) * rng.uniform(.87, 1.03),
                   cy + dy * math.sin(i * math.tau / 32) * rng.uniform(.86, 1.06), .001)
                  for i in range(32)]
        planting.append(planar_uv(mesh("Pebble planting bed", points, [tuple(range(32))], gravel), .62))
    trunks, leaves, vessels = garden_assets(bark, clay, soil, foliage_green)
    paving, furniture, exhibits = writing_exhibits((stone, mortar, render, walnut, bronze), art)
    acceptance_camera(scene, *VIEW, (1440, 810))
    save_master(COURTYARD / "courtyard-v32-master.blend")
    render_png(scene, QA / "02-cycles.png")
    scene.cycles.samples = 40
    groups = [("WritingPaving", paving, 2048), ("WritingGallery", furniture, 2048),
              ("CorridorFloor", floor + planting, 3072), ("CorridorWalls", walls, 3072), ("CorridorRoof", roof, 2048),
              ("CorridorProps", props, 2048), ("GardenTrunks", trunks, 2048), ("GardenVessels", vessels, 1536)]
    atlases = [bake_appearance(scene, name, objs, size) for name, objs, size in groups]
    bake_leaf_color(scene, leaves)
    baking = [apply_bake(*atlas) for atlas in atlases]
    export_glb(COURTYARD / "courtyard-v32.glb", [*baking[:2], *exhibits])
    export_glb(CORRIDOR / "floor-v32.glb", [baking[2]])
    export_glb(CORRIDOR / "walls-v32.glb", [baking[3]])
    export_glb(CORRIDOR / "roof-v32.glb", [baking[4], *(o for o in fittings if o.name.startswith("Ceiling"))])
    export_glb(CORRIDOR / "props-v32.glb", [baking[5], *(o for o in fittings if o.name.startswith("Wall"))])
    export_glb(CORRIDOR / "foliage-v32.glb", [*baking[6:], *leaves])
    manifest = {"version": "3.2", "period": 30, "groups": {
        group: {"file": f"{group}-v32.glb"} for group in ("floor", "walls", "roof", "props")
    }, "foliage": "foliage-v32.glb"}
    (CORRIDOR / "manifest-v32.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
