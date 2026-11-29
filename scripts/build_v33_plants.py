"""Bake lighter indoor olive leaves and retain the Lab planting on the floor."""
import argparse
from math import radians

from build_v24_rooms import add_area_light, cyl, lathed_pot
from build_v32_common import (
    ROOT, apply_bake, bake_appearance, bake_leaf_color, export_glb, planar_uv, start_scene, surface, texture_set,
)
from build_v32_details import PLANTS
from build_v32_entrance import olive


def main(only=None):
    for room, specifications in PLANTS.items():
        if only and room != only:
            continue
        scene = start_scene()
        about = room == "about"
        add_area_light("Soft warm gallery bounce", (-4.0, 27 if about else 6.1, 3.17),
                       (0, radians(-31), 0), 3.5, 6.2, 252 if about else 140, (1, .94, .84))
        if about:
            add_area_light("Silver leaf fill", (-2.3, 25.6, 3.2), (0, 0, 0),
                           5.2, 7.5, 155, (.91, 1, .89))
        clay = texture_set("Warm weathered terracotta", "Plaster001", .88, .34, (.55, .27, .14))
        bark = texture_set("Light olive bark", "japanese_cedar_bark", .93, .35, (1.15, 1.09, .96))
        soil = surface("Potting soil", "55432C", .95)
        palette = ("768465", "909D7E", "A6B18E", "B8C0A1", "CDD0AE") if about else (
            "56674E", "718563", "899A71", "A3A984", "B4B89A")
        green = [surface("Olive leaf " + color, color, .68) for color in palette]
        vessels, exterior, leaves = [], [], []
        for origin, radius, pot_height, height, seed in specifications:
            x, y, z = origin
            if room == "lab" and seed == 74:  # This pot was floating at the edge of the bookcase.
                continue
            if room == "lab" and radius == 0:
                x -= 1.0
            if radius:
                vessel = lathed_pot("Gallery earthenware", (x, y, z), radius, pot_height, clay)
                vessels.extend([planar_uv(vessel, .64), cyl("Visible soil", (x, y, z + pot_height * .91),
                                                           radius * .66, .020, soil, verts=24)])
            label = "Gallery olive" if radius else "LabExteriorOlive"
            wood, canopy = olive(label, (x, y, z + pot_height * .90), height, seed, bark, green,
                                 15 if about else 11, 31 if about else 19,
                                 1.14 if about else (.70 if height > 1.2 else 1.04))
            (vessels if radius else exterior).append(wood)
            leaves.append(canopy)
        scene.cycles.samples = 24
        baked = [apply_bake(*bake_appearance(scene, room.title() + "PlantersBaked33", vessels, 1024))]
        if exterior:
            baked.append(apply_bake(*bake_appearance(scene, "LabExteriorTrunks", exterior, 1024)))
        bake_leaf_color(scene, leaves)
        export_glb(ROOT / "scenes" / room / "plants-v33.glb", [*baked, *leaves])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--room", choices=PLANTS)
    main(parser.parse_args().room)
