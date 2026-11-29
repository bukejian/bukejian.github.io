"""Rebuild the Lab display and bake the original room around the updated furniture."""
import json
import struct
from math import pi
from random import Random

import bpy
from mathutils import Vector

from build_lab_studio import make_image_mat
from build_v24_rooms import box, cyl, lathed_pot
from build_v31_common import panel
from build_v32_common import ROOT, apply_bake, bake_appearance, export_glb, save_master, start_scene, surface

LAB = ROOT / "scenes/lab"
ARCHITECTURE = ("NFloor", "WWest", "WNorthWall", "DualArchDivide", "ArchThreshold",
                "LabTile", "LabWestWall", "LabWestWindowLedge", "LabSouthWall", "LabSouthWindowLedge",
                "LabEastSolidWall", "WestWin", "SouthWin")
ROOF = ("WRoof", "WBeam", "WSpot", "LabCeiling", "LabRoofBeam")


def direct_mesh_names():
    with (LAB / "direct.glb").open("rb") as source:
        header = source.read(20)
        data = json.loads(source.read(struct.unpack_from("<I", header, 12)[0]))
    return {node["name"] for node in data["nodes"] if "mesh" in node}


def shelf_objects():
    rng = Random(3324)
    paper = surface("Bookcloth oatmeal", "A79980", .88)
    olive = surface("Bookcloth olive", "59634D", .85)
    clay = surface("Bookcloth terracotta", "985938", .83)
    walnut = surface("Bookcloth umber", "4A3028", .87)
    slate = surface("Bookcloth graphite", "555554", .83)
    palette = (paper, olive, clay, walnut, slate)
    ceramic = surface("Hand-thrown celadon", "899081", .31)
    plaster = surface("Warm grey plaster study model", "CDBB9D", .93)
    new = []
    for row, (floor, start, count) in enumerate(((1.578, 5.82, 8), (2.098, 6.07, 5), (2.618, 5.84, 9))):
        for i in range(count):
            height = rng.uniform(.215, .383)
            width = rng.uniform(.033, .063)
            tilt = (.14 if row == 1 else -.13) if i == count - 1 else 0
            dye = palette[(i + row * 2) % len(palette)]
            new.append(box(f"Cloth-bound reference {row}-{i}", (-6.74, start + width / 2, floor + height / 2 + .003),
                           (rng.uniform(.19, .26), width, height), dye, .003, (tilt, 0, 0)))
            start += width + (.038 if i in (2, 5) else .006)
    for i in range(3):
        new.append(cyl("Rolled drafting paper", (-6.70, 6.51 + i * .059, 1.603 + .007 * i),
                       .025, .23 - .027 * i, paper, (0, pi / 2, .09 * i), verts=16))
    new.append(lathed_pot("Celadon studio cup", (-6.71, 5.91, 2.101), .063, .118, ceramic))
    for dx, dy, z, width, depth, height in ((0, 0, 0, .22, .24, .028), (-.024, -.02, .028, .14, .15, .085),
                                          (.061, .038, .028, .10, .10, .13)):
        new.append(box("Plaster massing model", (-6.73 + dx, 6.54 + dy, 2.619 + z + height / 2),
                       (width, depth, height), plaster, .002))
    return new


def main():
    bpy.ops.wm.open_mainfile(filepath=str(LAB / "lab-v29-master.blend"))
    scene = start_scene(reset=False)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .64
    direct_names = direct_mesh_names()
    remove = ("ShelfBook_", "ShelfIvy", "WorkCornerPot", "WorkPlantLeaf", "Monstera", "OutTrunk", "OutOlive")
    for obj in list(scene.objects):
        if obj.name.startswith(remove):
            bpy.data.objects.remove(obj, do_unlink=True)
    replacements = {
        "CredenzaLeanArtA": ROOT / "assets/lab-art/arch-sketch-detail.jpg",
        "WallStudyMod": ROOT / "assets/lab-art/arch-sketch-main.jpg",
        "WallStudyHills": ROOT / "assets/lab-art/study-modernist.jpg",
        "CredenzaLeanArtB": ROOT / "assets/lab-art/sketchbook-spread.jpg",
    }
    for name, path in replacements.items():
        bpy.data.objects[name].data.materials[0] = make_image_mat(name + " · unique study", path, .88)
    glass = surface("Lab clear window glass", "F9F5E7", .10)
    glass.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    for label, center, horizontal, width in (
            ("West", (-7.133, 2.285, 1.899), (0, -1, 0), 2.25),
            ("South", (-5.02, 1.10, 1.899), (1, 0, 0), 4.10)):
        pane = panel(f"LabClearGlass_{label}", center, horizontal, (0, 0, 1), width, 2.87, glass)
        pane.visible_shadow = False
        direct_names.add(pane.name)
    for obj in shelf_objects():
        obj["v33_dressing"] = True
    # Extend the original load-bearing walls through the stone paving; the
    # window ledges, openings and guided floor level keep their original heights.
    for obj in scene.objects:
        if obj.name.startswith(("LabSouthWall_Sill", "LabSouthWall_EastPier", "LabWestWall_Sill",
                                "LabWestWall_Solid", "WWestWall", "WNorthWall")):
            to_local = obj.matrix_world.inverted()
            for vertex in obj.data.vertices:
                point = obj.matrix_world @ vertex.co
                if point.z < .04:
                    point -= Vector((0, 0, .18))
                    vertex.co = to_local @ point
    objects = [obj for obj in scene.objects if obj.type == "MESH"]
    direct = [o for o in objects if o.name in direct_names]
    architecture = [o for o in objects if o.name.startswith(ARCHITECTURE)]
    roof = [o for o in objects if o.name.startswith(ROOF)]
    furniture = [o for o in objects if o not in direct and o not in architecture and o not in roof]
    save_master(LAB / "lab-v33-master.blend")
    scene.cycles.samples = 30
    baked = apply_bake(*bake_appearance(scene, "LabFurnitureBaked33", furniture, 2048))
    export_glb(LAB / "furniture-v33.glb", [baked])
    # The 2.9 shell stays available to historical versions.
    shell = apply_bake(*bake_appearance(scene, "LabArchitectureBaked332", architecture, 2048))
    export_glb(LAB / "architecture-v33.glb", [shell])
    export_glb(LAB / "direct-v33.glb", direct)


if __name__ == "__main__":
    main()
