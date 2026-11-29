"""Build the six-exhibit Notes reading room with real window and cabinet light."""
import math
from random import Random
from tempfile import TemporaryDirectory
from pathlib import Path

import bpy
from mathutils import Vector

from build_v24_rooms import add_point_light, box, cyl, lathed_pot, make_img_mat, quad_x
from build_v31_common import arch_band, arch_surround, panel
from build_v31_notes import board, notes_content
from build_v32_common import (
    ROOT, acceptance_camera, apply_bake, bake_appearance, bake_leaf_color, export_glb,
    planar_uv, render_png, save_master, start_scene, sun, surface, texture_set,
)
from build_v32_entrance import olive

ROOM = ROOT / "scenes/notes"
QA = ROOT / "qa/v32/notes"
POSITION = (-2.68, 1.54, -22.25)
TARGET = (-6.75, 1.46, -21.95)
FOV = 56


def area(name, position, target, width, height, power, color, spread=180):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = width, height
    light.energy, light.color, light.spread = power, color, math.radians(spread)
    obj = bpy.data.objects.new(name, light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def build(temp):
    bpy.ops.wm.open_mainfile(filepath=str(ROOM / "notes-v29-master.blend"))
    scene = start_scene(reset=False)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .35
    sketch = bpy.data.objects["NotesTableSpread"].active_material
    sketch.use_fake_user = True
    sage = texture_set("Fog sage limewash", "Plaster001", .88, .3, (.53, .60, .45))
    stone = texture_set("Honed travertine", "Travertine004", .79, .18, (1.10, 1.04, .94))
    walnut = texture_set("Walnut · oiled", "natural_walnut_veneer", .47, .27, (.43, .25, .12))
    dark = texture_set("Walnut · cabinet recess", "natural_walnut_veneer", .52, .23, (.33, .16, .07))
    brass = surface("V32 aged brass", "A37848", .36, .88)
    paper = surface("Book-edge paper", "C6AC81", .89)
    roof, architecture, cabinet, brass_parts, direct, leaves = [], [], [], [], [], []
    rng = Random(324)

    def boardwood(name, loc, size, material=walnut, bevel=.007, rot=(0, 0, 0)):
        part = box(name, loc, size, material, bevel, rot)
        return planar_uv(part, .92, horizontal_grain=max(size[:2]) > size[2],
                         offset=(rng.random(), rng.random()))

    for obj in list(scene.objects):
        name = obj.name
        if obj.type != "MESH" or not name.startswith(("NFloor_", "NWestWall", "NNorthWall", "NRoof", "NBeam_")):
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        mat = stone if name.startswith("NFloor_") else walnut if name.startswith("NBeam_") else sage
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        planar_uv(obj, 1.02, offset=(rng.random(), rng.random()))
        (roof if name.startswith(("NRoof", "NBeam_")) else architecture).append(obj)

    wx, wy = -5.62, 19.08
    architecture.extend([
        planar_uv(arch_surround("Splayed window wall", .77, 2.38, .76, 3.62, -7.03, -2.31,
                                wy - .11, wy + .11, sage, wx), 1.6),
        planar_uv(box("Plaster below sill", (-4.67, wy, .38), (4.72, .22, .76), sage), 1.6),
        planar_uv(arch_band("Walnut arch window", .70, .084, 2.38, .78, wy - .13, wy + .10, walnut, wx), .92),
        boardwood("Honed sill timber", (wx, wy + .13, .78), (1.61, .33, .085)),
    ])
    for dx in (-.35, 0, .35):
        top = 2.38 + math.sqrt(.70 ** 2 - dx ** 2)
        architecture.append(boardwood("Window muntin", (wx + dx, wy + .03, (.82 + top) / 2),
                                      (.043, .105, top - .82)))
    for z in (1.25, 1.83, 2.38):
        architecture.append(boardwood("Window cross rail", (wx, wy + .03, z), (1.40, .105, .043)))
    for y in (19.22, 24.78):
        architecture.append(boardwood("Side skirting", (-4.67, y, .065), (4.67, .043, .13)))
    architecture.append(boardwood("Back skirting", (-7.00, 22, .065), (.042, 5.52, .13)))

    view = make_img_mat("Distant window landscape", ROOT / "assets/sky/mediterranean-window-view.jpg")
    # A camera-only distant view allows the real window and muntins to cast light.
    window = panel("NotesWindowLandscape", (wx, wy - .43, 1.92), (-1, 0, 0), (0, 0, 1), 1.74, 2.43, view)
    for ray in ("shadow", "diffuse", "glossy"):
        setattr(window, f"visible_{ray}", False)
    direct.append(window)
    sun((-5.1, 16, 4.4), (-6.22, 22.37, .62), energy=3.1, color=(1.0, .84, .63), angle=2.1)
    area("Broad north daylight", (-5.77, 19.34, 2.49), (-6.08, 22.6, .94),
         1.30, 1.78, 108, (1, .93, .84))
    area("Corridor bounce", (-2.53, 22.2, 2.60), (-6.85, 22.15, 1.35),
         2.3, 2.1, 46, (1, .88, .73))

    centers = (20.40, 22, 23.60)
    for y in (19.58, 21.20, 22.80, 24.42):
        cabinet.append(boardwood("Full height stile", (-6.75, y, 1.79), (.52, .072, 3.37)))
        cabinet.append(boardwood("Stile bead", (-6.481, y, 1.79), (.026, .024, 3.31), bevel=.003))
    for z in (.15, .84, 1.63, 2.42, 3.43):
        cabinet.append(boardwood("Cabinet shelf", (-6.75, 22, z), (.60, 4.94, .061), bevel=.009))
        cabinet.append(boardwood("Rebated fascia", (-6.436, 22, z - .012), (.038, 4.90, .066), bevel=.008))
        if z < 1.6:
            continue
        for y in centers:
            area("Concealed cabinet washer", (-6.56, y, z - .041), (-6.96, y, z - .43),
                 1.43, .036, 8.5, (1, .64, .33), spread=105)
    for y in centers:
        cabinet.append(boardwood("Recessed cabinet back", (-6.976, y, 1.94), (.051, 1.57, 2.93), dark))
        for d in (-.385, .385):
            dy = y + d
            cabinet.append(boardwood("Recessed panel substrate", (-6.506, dy, .491), (.087, .745, .622), dark))
            cabinet.append(boardwood("Floating door center", (-6.453, dy, .491), (.029, .61, .472)))
            for edge in (-.322, .322):
                cabinet.append(boardwood("Door stile", (-6.430, dy + edge, .491), (.050, .082, .605)))
                cabinet.append(boardwood("Vertical panel bead", (-6.428, dy + edge * .856, .491),
                                         (.025, .023, .484), bevel=.004))
            for edge in (-.264, .264):
                cabinet.append(boardwood("Door rail", (-6.430, dy, .491 + edge), (.05, .644, .073)))
            pull = cyl("Aged brass cabinet pull", (-6.390, y + math.copysign(.089, d), .61),
                       .021, .036, brass, (0, math.pi / 2, 0), 20)
            brass_parts.append(pull)

    contents = notes_content()
    assert len(contents) == 6
    tilt = math.radians(9)
    for i, item in enumerate(contents):
        row, col = divmod(i, 3)
        y, z = centers[col], (2.03, 1.24)[row]
        cabinet.append(boardwood("Linen-wrapped board", (-6.644, y, z), (.026, 1.245, .610), dark,
                                 .004, (0, -tilt, 0)))
        direct.append(quad_x(f"Exhibit__{item['id']}", (-6.624, y, z + .003),
                             1.22, .592, board(item, i, temp), tilt=tilt))
        brass_parts.append(box("Bronze board rest", (-6.551, y, z - .297), (.065, 1.285, .018), brass, .004))
        for offset in (-.40, .40):
            brass_parts.append(box("Bronze shelf foot", (-6.583, y + offset, z - .316), (.14, .037, .031), brass, .005))

    binding = [surface("Cloth binding " + c, c, .86) for c in ("BCA583", "787256", "544B39", "9C795E")]
    for i, y in enumerate((19.94, 20.04, 20.21, 23.17, 23.27, 23.38)):
        h = rng.uniform(.29, .49)
        cabinet.extend([box("Vertical book pages", (-6.79, y, 2.46 + h / 2), (.231, .071, h), paper, .004),
                        box("Cloth book spine", (-6.66, y, 2.46 + h / 2),
                            (.031, .078, h + .006), binding[i % len(binding)], .004)])
    for i in range(3):
        z, span = 2.486 + i * .053, .54 - .040 * i
        cabinet.append(box("Architecture book pages", (-6.77, 20.68, z), (.248, span, .039), paper, .004))
        cabinet.extend(box("Architecture book cover", (-6.77, 20.68, z + d), (.265, span + .021, .007),
                           binding[i], .002) for d in (-.021, .021))
    porcelain = surface("Ivory stoneware", "D4C09F", .58)
    cabinet.extend([lathed_pot("Olive stoneware vase", (-6.76, 22.00, 2.45), .15, .28, porcelain),
                    lathed_pot("Shallow hand-thrown bowl", (-6.77, 22.59, 2.45), .16, .105, porcelain)])
    bark = texture_set("Olive bark", "japanese_cedar_bark", .94, .35)
    greens = [surface("Olive " + c, c, .62) for c in ("4B5331", "626844", "77814D", "969B66", "ABA779")]
    trunk, foliage = olive("Vase sprigs", (-6.76, 22.00, 2.65), .41, 47, bark, greens)
    cabinet.append(trunk)
    leaves.append(foliage)
    cabinet.append(boardwood("Miniature print frame", (-6.77, 23.87, 2.70), (.045, .58, .39)))
    print_art = make_img_mat("Cabinet architectural print", ROOT / "assets/lab-art/sketchbook-spread.jpg")
    cabinet.append(quad_x("Framed architectural sketch", (-6.744, 23.87, 2.70), .53, .34, print_art))

    dx, dy = -5.73, 19.57
    cabinet.append(boardwood("Small walnut reading desk", (dx, dy, .756), (1.28, .58, .055), bevel=.010))
    for x in (-.55, .55):
        for y in (-.228, .228):
            cabinet.append(boardwood("Reading desk leg", (dx + x, dy + y, .365), (.041, .041, .73)))
    cabinet.append(box("Open notebook block", (dx + .21, dy + .008, .786), (.58, .40, .018), paper, .006))
    direct.append(panel("NotesTableSpread", (dx + .21, dy + .008, .796),
                        (1, 0, 0), (0, 1, 0), .57, .39, sketch))
    lx = dx - .43
    brass_parts.extend([cyl("Reading lamp foot", (lx, dy, .797), .105, .029, brass),
                        cyl("Reading lamp stem", (lx, dy, .970), .013, .352, brass)])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=30, ring_count=14, radius=.146, location=(lx, dy, 1.145))
    dome = bpy.context.object
    dome.name = "Spun brass reading lamp shade"
    dome.scale.z = .38
    dome.data.materials.append(brass)
    for polygon in dome.data.polygons:
        polygon.use_smooth = True
    brass_parts.append(dome)
    add_point_light("Desk lamp pool", (lx, dy, 1.096), 9, (1, .70, .37), .085)
    return scene, [(architecture, "NotesArchitectureBaked", 2048), (cabinet, "NotesCabinetBaked", 2048),
                   (roof, "NotesRoofBaked", 1024)], direct + brass_parts, leaves


def main():
    with TemporaryDirectory(prefix="rizet-v32-notes-") as folder:
        scene, groups, direct, leaves = build(Path(folder))
        acceptance_camera(scene, POSITION, TARGET, FOV, (1440, 810))
        save_master(ROOM / "notes-v32-master.blend")
        render_png(scene, QA / "02-cycles.png")
        scene.cycles.samples = 52
        maps = [bake_appearance(scene, name, group, size) for group, name, size in groups]
        bake_leaf_color(scene, leaves)
        baked = [apply_bake(*atlas) for atlas in maps]
        export_glb(ROOM / "notes-v32.glb", [*baked, *direct, *leaves])


if __name__ == "__main__":
    main()
