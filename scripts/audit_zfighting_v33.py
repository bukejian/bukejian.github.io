"""Locate overlapping, nearly coplanar architectural faces in the shipping scene sources."""
import argparse
import json
import re
from bisect import bisect_left, bisect_right
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
SCENES = {
    "corridor-writing": "courtyard/courtyard-v33-master.blend",
    "loop-portal": "corridor/loop-door-v33-master.blend",
    "entrance": "entrance/entrance-v33-master.blend",
    "lab": "lab/lab-v33-master.blend",
    "notes": "notes/notes-v32-master.blend",
    "about": "about/about-v30-master.blend",
    **{room + "-door": f"doors/door_{room}_v33.glb" for room in ("lab", "courtyard", "notes", "about")},
}
DETAILS = re.compile(r"plinth|skirt|kick|jamb|threshold|landing|sill|floor|flagstone|tile|frame|door|"
                     r"mortar|paving|wall|infill|arcade|exhibit|plate|dado|rebate|trim|arch", re.I)
MIN_GAP_METERS = .003
# The model's vertical Z coordinate is Y in the runtime. Interior tile tops are Y=0.
FOUNDATION_HEIGHTS = {
    "entrance": {"Solid east terrace riser": -.179},
    "lab": {"LabSouthWall_Sill": -.179, "LabWestWall_Sill": -.179,
            "LabSouthWall_EastPier": -.179, "LabWestWall_Solid": -.179},
    "corridor-writing": {"WestWall": -.10, "EastArcade": -.10, "PierBase": -.10, "LowParapet": -.10,
                         "GardenTerraceWalk": -.179, "Promenade lime mortar": -.12,
                         "Arcade gallery plaster": -.10, "Arcade gallery stone plinth": -.10,
                         "Stone reading plinth": -.08, "DistantTerraWall": -.179, "DistantPavilionArch": -.10},
    "notes": {"Side skirting": .002, "Back skirting": .002, "NWestWall": .002, "NNorthWall": .002},
    "about": {"AWestWall": .002, "ASouthWall": .002, "ANorthWall": .002},
}


def foundation_contact(scene):
    result = {}
    for prefix, maximum in FOUNDATION_HEIGHTS.get(scene, {}).items():
        objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.name.startswith(prefix)]
        assert objects, f"{scene}: missing foundation '{prefix}'"
        bottom = max(min((obj.matrix_world @ Vector(corner)).z for corner in obj.bound_box) for obj in objects)
        assert bottom <= maximum, f"{scene}: {prefix} base is at {bottom:.3f}m, expected at most {maximum:.3f}m"
        result[prefix] = {"highestFootY": round(bottom, 4), "maxFootY": maximum, "meshes": len(objects)}
    return result


def faces_by_axis(path):
    if path.suffix == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path))
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path))
    graph = bpy.context.evaluated_depsgraph_get()
    groups = defaultdict(list)
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or not DETAILS.search(obj.name):
            continue
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        transform = evaluated.matrix_world
        world = [transform @ vertex.co for vertex in mesh.vertices]
        normal_matrix = transform.to_3x3().inverted_safe().transposed()
        for polygon in mesh.polygons:
            if polygon.area < .0001:
                continue
            normal = (normal_matrix @ polygon.normal).normalized()
            axis = max(range(3), key=lambda i: abs(normal[i]))
            if abs(normal[axis]) < .9999:
                continue
            a, b = [i for i in range(3) if i != axis]
            points = [world[i] for i in polygon.vertices]
            coords = [v[axis] for v in points]
            if max(coords) - min(coords) > .001:
                continue
            bounds = min(v[a] for v in points), max(v[a] for v in points), min(v[b] for v in points), max(v[b] for v in points)
            groups[axis, normal[axis] > 0].append((sum(coords) / len(coords), obj.name, bounds))
        evaluated.to_mesh_clear()
    return groups


def candidates(faces):
    flagged = {}
    for (axis, positive), entries in faces.items():
        entries.sort()
        depths = [entry[0] for entry in entries]
        for i, (depth, name, bounds) in enumerate(entries):
            first = max(i + 1, bisect_left(depths, depth - MIN_GAP_METERS))
            last = bisect_right(depths, depth + MIN_GAP_METERS)
            for other_depth, other, other_bounds in entries[first:last]:
                if other == name:
                    continue
                a0, a1, b0, b1 = bounds
                c0, c1, d0, d1 = other_bounds
                overlap = (min(a1, c1) - max(a0, c0), min(b1, d1) - max(b0, d0))
                if min(overlap) < .012 or overlap[0] * overlap[1] < .0015:
                    continue
                names = tuple(sorted((name, other)))
                gap_mm = round((other_depth - depth) * 1000, 3)
                if names not in flagged or gap_mm < flagged[names]["gapMm"]:
                    flagged[names] = {
                        "objects": names, "axis": "XYZ"[axis], "front": positive,
                        "gapMm": gap_mm, "projectedOverlapCm2": round(overlap[0] * overlap[1] * 10000),
                    }
    return sorted(flagged.values(), key=lambda item: (item["gapMm"], -item["projectedOverlapCm2"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "qa/v33/zfighting-geometry.json")
    args = parser.parse_args()
    report = {}
    for scene, relative in SCENES.items():
        path = ROOT / "scenes" / relative
        faces = faces_by_axis(path)
        potential = candidates(faces)
        report[scene] = {"source": relative, "faces": sum(map(len, faces.values())), "review": potential}
        contacts = foundation_contact(scene)
        if contacts:
            report[scene]["foundationContact"] = contacts
        print(f"{scene}: {report[scene]['faces']} faces, {len(potential)} candidates", flush=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
