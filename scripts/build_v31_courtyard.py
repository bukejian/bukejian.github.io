"""Replace the courtyard displays with a linear stone promenade."""
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

from build_v24_rooms import quad_x
from build_v31_common import ROOT, batch_static, box, panel, save_export, stone, wood

ROOM = ROOT / "scenes" / "courtyard"
ESSAYS = ("essay-chat-to-workbench", "essay-agent-trust", "research-vibe-coding")
THOUGHTS = tuple(f"thought-{i:02}" for i in range(1, 7))


def build(folder):
    bpy.ops.wm.open_mainfile(filepath=str(ROOM / "courtyard-v29-master.blend"))
    art = {}
    for exhibit_id in ESSAYS + THOUGHTS:
        material = bpy.data.objects[f"Exhibit__{exhibit_id}"].active_material
        material.use_fake_user = True
        art[exhibit_id] = material
    scenery = []
    for obj in list(bpy.context.scene.objects):
        if obj.type == "LIGHT":
            continue
        if obj.name.startswith(("GardenCornerUrn", "GardenCornerOlive", "GardenCornerLav")):
            scenery.append(obj)
            continue
        bpy.data.objects.remove(obj, do_unlink=True)

    bed = stone("PromenadeMortar", "#877961", "#baaa8c", folder)
    paving = [stone(f"PromenadeFlagstone{i}", lo, hi, folder) for i, (lo, hi) in enumerate([
        ("#ad9a7e", "#e3ccaa"), ("#a5947c", "#d8c4a7"), ("#9e8d77", "#d4bda0"),
    ])]
    wall = stone("ArcadeGalleryLimestone", "#b9a382", "#eed9b6", folder)
    plinth = stone("LecternLimestone", "#b4a182", "#e3ceae", folder)
    dark_wood = wood("WritingWalnut", "#2b1a10", "#7f5737", folder)
    lip_wood = wood("WritingWalnutLip", "#4c3524", "#9f7549", folder)
    path = [box("PromenadeContinuousBed", (5.70, 17.21, 0.002), (1.495, 9.65, 0.084), bed, 0.009)]
    for row in range(12):
        y = 12.785 + row * 0.806
        for column in range(3):
            path.append(box("PromenadeStone", (5.212 + column * 0.49, y, 0.044),
                            (0.484, 0.797, 0.029), paving[(row + column * 5) % 3], 0.005))
    for x in (4.942, 6.458):
        for i in range(6):
            path.append(box("PromenadeBorder", (x, 13.18 + i * 1.61, 0.047),
                            (0.075, 1.60, 0.088), plinth, 0.010))
    for row in range(2):
        for column in range(6):
            path.append(box("DoorToPromenadeLanding", (2.65 + column * 0.55, 15.61 + row * 0.752, 0.039),
                            (0.545, 0.742, 0.058), paving[(row + column) % 3]))

    fixtures = []
    for begin, end in ((12.50, 14.98), (16.30, 21.98)):
        y, span = (begin + end) / 2, end - begin
        fixtures.extend([box("WestArcadeExhibitWall", (2.49, y, 1.25), (0.21, span, 2.50), wall, 0.012),
                         box("WestArcadePlinth", (2.54, y, 0.088), (0.20, span, 0.175), plinth),
                         box("WestArcadeStoneCoping", (2.49, y, 2.50), (0.30, span + 0.025, 0.084), plinth)])
        for i in range(1, math.floor(span / 0.73) + 1):
            fixtures.append(box("LimestoneAshlarJoint", (2.597, begin + i * 0.73, 1.24),
                                (0.004, 0.008, 2.34), bed, 0))
    for y, exhibit_id in zip((13.57, 17.10, 20.63), ESSAYS):
        z = 1.52
        fixtures.append(box("EssayFrameRebate", (2.621, y, z), (0.055, 1.90, 1.32), dark_wood))
        for offset in (-0.928, 0.928):
            fixtures.append(box("EssayFrameStile", (2.657, y + offset, z), (0.052, 0.048, 1.32), lip_wood))
        for offset in (-0.636, 0.636):
            fixtures.append(box("EssayFrameRail", (2.657, y, z + offset), (0.052, 1.88, 0.043), lip_wood))
        quad_x(f"Exhibit__{exhibit_id}", (2.660, y, z), 1.80, 1.206, art[exhibit_id])

    angle = math.radians(19)
    for group, y in enumerate((14.54, 18.53)):
        x, z = 6.96, 0.846
        fixtures.extend([
            box("ReadingTablePlinth", (x, y, 0.12), (0.56, 2.16, 0.17), bed, 0.012),
            box("ReadingTableStoneBase", (x + 0.028, y, 0.44), (0.44, 1.96, 0.66), plinth, 0.013),
            box("InclinedLimestoneDeck", (x, y, z), (0.76, 2.22, 0.12), wall, 0.014, (0, -angle, 0)),
            box("ReadingTablePaperStop", (x - 0.353, y, z - 0.048), (0.041, 2.08, 0.024), lip_wood, 0.006),
        ])
        for column in range(3):
            exhibit_id = THOUGHTS[group * 3 + column]
            panel(f"Exhibit__{exhibit_id}", (x - 0.017, y - 0.65 + column * 0.65, z + 0.066),
                  (0, 1, 0), (math.cos(angle), 0, math.sin(angle)), 0.49, 0.61, art[exhibit_id])

    batch_static({"WritingPromenade": path, "WritingStoneAndWalnut": fixtures, "WritingOliveUrn": scenery})
    save_export(ROOM, "courtyard")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="rizet-v31-courtyard-") as tmp:
        build(Path(tmp))
