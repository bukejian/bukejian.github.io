"""Rebuild 04 / ABOUT as a single monumental AI Journey wall poster gallery (v3.3.4)."""
from pathlib import Path
import bpy
from PIL import Image

from build_v32_common import apply_bake, bake_appearance, export_glb, save_master

ROOT = Path(__file__).resolve().parents[1]
ROOM = ROOT / "scenes" / "about"
POSTER = ROOT / "assets" / "rooms-v33" / "about-journey-poster-v334.webp"

REMOVE_EXACT = {
    "Exhibit__about-timeline",
    "Exhibit__about-craft",
    "Exhibit__about-contact",
    "Frame_Exhibit__about-timeline",
    "Frame_Exhibit__about-craft",
    "ContactBronzeTray",
    "ContactPaperPad",
}
REMOVE_PREFIX = (
    "BronzeClip_Exhibit__about-timeline",
    "BronzeClip_Exhibit__about-craft",
)


def scale_around_center(obj, target_y, target_z, new_cy=28.0, new_cz=2.02):
    verts = obj.data.vertices
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cy = (min(ys) + max(ys)) / 2
    cz = (min(zs) + max(zs)) / 2
    sy = target_y / max(1e-4, max(ys) - min(ys))
    sz = target_z / max(1e-4, max(zs) - min(zs))
    for v in verts:
        v.co.y = new_cy + (v.co.y - cy) * sy
        v.co.z = new_cz + (v.co.z - cz) * sz
    obj.data.update()


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOM / "about-v30-master.blend"))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            if any(d.type == dev_type for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == dev_type
                scene.cycles.device = "GPU"
                break
        except Exception:
            pass
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True

    # 1. Remove old side boards, side frames, clips, and desk contact card/tray
    for obj in list(bpy.data.objects):
        if obj.name in REMOVE_EXACT or obj.name.startswith(REMOVE_PREFIX):
            bpy.data.objects.remove(obj, do_unlink=True)

    # 2. Resize Exhibit__about, its frame, bronze inlay, and top bronze clips to monumental 2.50m x 1.56m at CZ=2.12 (cleanly clears desk olive!)
    POSTER_W, POSTER_H = 2.50, 1.56
    CZ = 2.12

    hero = bpy.data.objects["Exhibit__about"]
    scale_around_center(hero, POSTER_W, POSTER_H, 28.0, CZ)
    # Bind the crisp new cotton-paper AI Journey poster
    tex_node = next(n for n in hero.active_material.node_tree.nodes if n.type == "TEX_IMAGE")
    img = bpy.data.images.load(str(POSTER), check_existing=True)
    tex_node.image = img
    hero.active_material.name = "MatAboutJourneyPosterV334"

    frame = bpy.data.objects["Frame_Exhibit__about"]
    frame.location = (-7.01, 28.0, CZ)
    frame.dimensions = (0.05, POSTER_W + 0.10, POSTER_H + 0.08)

    inlay = bpy.data.objects["HeroBronzeInlay"]
    inlay.location = (-6.99, 28.0, CZ)
    inlay.dimensions = (0.02, POSTER_W + 0.05, POSTER_H + 0.04)

    for nm, new_y in (("BronzeClip_Exhibit__about_-0.35", 27.15), ("BronzeClip_Exhibit__about_0.35", 28.85)):
        clip = bpy.data.objects.get(nm)
        if clip:
            clip.location = (-6.98, new_y, CZ + POSTER_H / 2 + 0.055)

    bpy.context.view_layer.update()
    save_master(ROOM / "about-v334-master.blend")

    # 3. Export single-poster direct GLB (scenes/about/about-v33.glb)
    direct_objs = [o for o in scene.objects if o.name in {"Exhibit__about", "AboutGoboA"}]
    export_glb(ROOM / "about-v33.glb", direct_objs)

    # 4. Re-bake architecture-v33 (terracotta wall clean without old side-frame ghost shadows)
    arch_objs = [
        o for o in scene.objects
        if o.type == "MESH" and (
            o.name.startswith(("AFloor_", "ABeam_"))
            or o.name in {"AWestWall", "ANorthWall", "ASouthWall"}
        )
    ]
    # Re-bake furniture-v33 (credenza + single monumental frame + bronze inlay + clips + sculpture + lounge chair;
    # exclude CornerPot & DeskVase since plants-v33.glb already provides upgraded pots & plants!)
    furn_objs = [
        o for o in scene.objects
        if o.type == "MESH" and (
            o.name.startswith(("AboutCredenza", "CredLeg_", "CredFoot_", "Lounge", "ModernSculpt", "SculptPlinth", "BronzeClip_Exhibit__about"))
            or o.name in {"Frame_Exhibit__about", "HeroBronzeInlay"}
        )
    ]

    # Hide Exhibit__about during wall bake? NO — keep it visible so it casts a realistic soft shadow onto the terracotta wall!
    arch_mesh, arch_img = bake_appearance(scene, "AboutArchV334", arch_objs, 1536)
    furn_mesh, furn_img = bake_appearance(scene, "AboutFurnV334", furn_objs, 1536)

    # Export self-contained Cycles-baked GLBs via apply_bake (guarantees exact BakeUV + WebP + KHR_materials_unlit!)
    export_glb(ROOM / "architecture-v33.glb", [apply_bake(arch_mesh, arch_img)])
    export_glb(ROOM / "furniture-v33.glb", [apply_bake(furn_mesh, furn_img)])
    for old_jpg in (ROOM / "architecture-v33.jpg", ROOM / "furniture-v33.jpg"):
        old_jpg.unlink(missing_ok=True)

    print("Exported self-contained about-v33.glb, architecture-v33.glb, furniture-v33.glb successfully.")


if __name__ == "__main__":
    main()
