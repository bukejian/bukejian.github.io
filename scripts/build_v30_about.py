"""Upgrade the About portrait while preserving the baked 2.9 room and its source."""
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from PIL import Image

from optimize_v29_assets import optimize_glb

ROOT = Path(__file__).resolve().parents[1]
ROOM = ROOT / "scenes" / "about"
PORTRAIT = ROOT / "assets" / "rooms-v30" / "about-illustrated-portrait.png"


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOM / "about-v29-master.blend"))
    hero = bpy.data.objects["Exhibit__about"]
    texture = next(node for node in hero.active_material.node_tree.nodes if node.type == "TEX_IMAGE")
    image = bpy.data.images.load(str(PORTRAIT), check_existing=True)
    texture.image = image
    hero.active_material.name = "MatAboutHeroV30"

    # The quad lies in the YZ plane. Preserve the frame height and center.
    width, height = image.size
    center = sum(vertex.co.y for vertex in hero.data.vertices) / len(hero.data.vertices)
    horizontal_scale = hero.dimensions.z * width / (height * hero.dimensions.y)
    for vertex in hero.data.vertices:
        vertex.co.y = center + (vertex.co.y - center) * horizontal_scale

    image.filepath = bpy.path.relpath(str(PORTRAIT))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOM / "about-v30-master.blend"))

    exhibits = {
        "Exhibit__about", "Exhibit__about-timeline", "Exhibit__about-craft",
        "Exhibit__about-contact", "AboutDeskOlive", "AboutGoboA",
    }
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.view_layer.objects:
        if obj.name in exhibits or obj.name.startswith("AboutOliveLeaf_"):
            obj.select_set(True)

    # Use the lossless original in Blender and the compressed copy in GLB.
    with TemporaryDirectory() as tmp:
        compressed = Path(tmp) / "about-illustrated-portrait.jpg"
        with Image.open(PORTRAIT) as portrait:
            portrait.convert("RGB").save(compressed, quality=92, subsampling=0, optimize=True)
        texture.image = bpy.data.images.load(str(compressed))
        bpy.ops.export_scene.gltf(
            filepath=str(ROOM / "about-v30.glb"),
            export_format="GLB",
            use_selection=True,
            export_animations=False,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_texcoords=True,
            export_normals=True,
        )
    print(optimize_glb(ROOM / "about-v30.glb"))


if __name__ == "__main__":
    main()
