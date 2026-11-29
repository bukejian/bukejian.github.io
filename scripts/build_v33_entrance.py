"""Refine and bake the south portal without writing to the 3.2 master."""
import math
from functools import partial
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

from build_v24_rooms import add_point_light, box, cyl, srgb_to_linear
from build_v31_common import mesh
from build_v31_entrance import OPENING, SPRING
from build_v32_common import (
    acceptance_camera, apply_bake, bake_appearance, bake_leaf_color, export_glb, planar_uv,
    save_master, surface, texture_set, unlit_texture,
)
from build_v32_entrance import ASPECT, FOV, OUT, POSITION, TARGET, build, entrance_leaf, olive

precision_leaf = partial(entrance_leaf, precision_joinery=True)


def packed_map(name, pixels, data=False):
    with TemporaryDirectory(prefix="rizet-331-map-") as folder:
        path = Path(folder) / f"{name}.png"
        Image.fromarray(pixels).save(path)
        image = bpy.data.images.load(str(path))
        if data:
            image.colorspace_settings.name = "Non-Color"
        image.pack()
    return image


def brushed_brass():
    # Fine strokes follow the U axis of the metal. Low-frequency patina sits below the grain.
    rng = np.random.default_rng(331)
    height, width = 256, 128
    across = rng.normal(0, 1, (height, 1))
    u, v = np.meshgrid(np.arange(width) / width, np.arange(height) / height)
    grain = across * (.8 + .2 * np.sin(2 * math.pi * (u + v))) + rng.normal(0, .12, u.shape)
    patina = np.sin(2 * math.pi * (3 * u + v)) * np.cos(2 * math.pi * (2 * v - u))
    color = np.clip(np.array([205, 159, 95]) + grain[..., None] * 6 + patina[..., None] * 9, 0, 255)
    roughness = np.clip((.35 + .026 * grain + .021 * patina) * 255, 0, 255)
    slope = (np.roll(grain, -1, axis=0) - np.roll(grain, 1, axis=0)) * .035
    normal = np.stack((np.full_like(slope, 127.5), (1 - slope) * 127.5,
                       (1 + np.sqrt(1 - np.clip(slope, -.4, .4) ** 2)) * 127.5), axis=-1)
    brass = surface("Brushed warm brass 331", "FFFFFF", .35, .82)
    nodes, links = brass.node_tree.nodes, brass.node_tree.links
    shader = nodes["Principled BSDF"]
    coordinates = nodes.new("ShaderNodeUVMap")
    coordinates.uv_map = "MaterialUV"
    for name, pixels, channel in (("brass-color", color, "Base Color"),
                                  ("brass-roughness", roughness, "Roughness"),
                                  ("brass-normal", normal, "Normal")):
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = packed_map(name, pixels.astype(np.uint8), channel != "Base Color")
        links.new(coordinates.outputs["UV"], texture.inputs["Vector"])
        output = texture.outputs["Color"]
        if channel == "Normal":
            normals = nodes.new("ShaderNodeNormalMap")
            normals.uv_map = coordinates.uv_map
            links.new(output, normals.inputs["Color"])
            output = normals.outputs["Normal"]
        links.new(output, shader.inputs[channel])
    return brass


def arch_material_uv(obj, scale):
    """Follow the curved intrados by distance along the arch and depth through the reveal."""
    planar_uv(obj, scale)
    uv = obj.data.uv_layers["MaterialUV"]
    for face in obj.data.polygons:
        if abs(face.normal.y) > .5:
            continue
        for index in face.loop_indices:
            co = obj.data.vertices[obj.data.loops[index].vertex_index].co
            if co.z >= SPRING:
                distance = math.atan2(co.x, co.z - SPRING) * 1.28
            else:
                distance = math.copysign(math.pi * .64 + SPRING - co.z, co.x)
            uv.data[index].uv = (distance / scale, co.y / scale + .37)
    return obj


def refine_portal_leaves(pivots, walnut, metal, rivets):
    """Keep metal and glazing outside the leaf atlases so they retain live reflections."""
    brass = brushed_brass()
    graphite = surface("Dark walnut panel rebate", "2C180F", .75)
    wood_sets = []
    for pivot, sign in zip(pivots, (1, -1)):
        leaf = next(obj for obj in pivot.children if obj.name.startswith("WalnutLeaf"))
        bpy.ops.object.select_all(action="DESELECT")
        leaf.select_set(True)
        bpy.context.view_layer.objects.active = leaf
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.separate(type="MATERIAL")
        bpy.ops.object.mode_set(mode="OBJECT")
        wood = []
        for part in bpy.context.selected_objects:
            if part.data.materials[0] == metal:
                part.name = f"BrushedBrassKick_{pivot.name[-1]}"
                part.data.materials[0] = brass
            else:
                wood.append(part)
        for grip in (obj for obj in pivot.children if obj.type == "EMPTY"):
            for part in grip.children:
                part.data.materials[0] = brass
                planar_uv(part, .44, horizontal_grain=True)
        width = OPENING - .044
        for face in (-1, 1):
            for z in (.269, .929):
                part = box("Inner panel bead", (sign * width / 2, face * .036, z),
                           (width - .224, .022, .020), walnut, .004)
                planar_uv(part, .88, horizontal_grain=True)
                part.parent = pivot
                wood.append(part)
            for u in (.128, width - .128):
                part = box("Panel shadow rebate", (sign * u, face * .027, .599),
                           (.013, .015, .651), graphite, .002)
                part.parent = pivot
                wood.append(part)
            for u in (.095, width - .095):
                for z in (.071, .151):
                    pin = cyl("Kick Plate patinated rivet", (sign * u, face * .050, z),
                              .005, .0035, rivets, verts=8)
                    pin.rotation_euler.x = math.pi / 2
                    pin.parent = pivot
        pivot.rotation_euler.z = sign * math.radians(26)
        wood_sets.append(wood)
    return wood_sets


def bake_portal_leaves(scene, pivots, wood_sets):
    for pivot, wood in zip(pivots, wood_sets):
        for part in wood:
            part.visible_shadow = True
        name = f"DoorLeaf{pivot.name[-1]}_Baked"
        leaf = apply_bake(*bake_appearance(scene, name, wood, 1024))
        if leaf.parent != pivot:
            raise RuntimeError(f"{name} lost its hinge during the bake")
        leaf.visible_shadow = False
    for pivot in pivots:
        pivot.rotation_euler.z = 0


def frosted_glass():
    random = Random(331)
    height, width = 96, 32
    colors = []
    for row in range(height):
        for col in range(width):
            edge = math.sin(math.pi * (row + .5) / height) ** .55
            core = math.sin(math.pi * (col + .5) / width) ** .5
            grade = .34 + .58 * edge * (.65 + .35 * core) + random.uniform(-.018, .018)
            colors.append([255, int(138 + 113 * grade), int(50 + 180 * grade)])
    image = packed_map("frosted-amber-glass", np.uint8(colors).reshape(height, width, 3))
    return unlit_texture("Frosted amber lantern glass", image, "MaterialUV")


def lantern_shade(center, material):
    x, y, z = center
    count = 6
    vertices = [(x + .069 * math.cos(math.tau * i / count), y + .069 * math.sin(math.tau * i / count), z + dz)
                for dz in (-.156, .158) for i in range(count)]
    faces = [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    shade = mesh("Frosted lantern shade", vertices, faces, material)
    uv = shade.data.uv_layers.new(name="MaterialUV")
    for face in shade.data.polygons:
        for index, position in zip(face.loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
            uv.data[index].uv = position
    shade.visible_shadow = False
    return shade


def trailing_ivy(x, label):
    green = surface(f"{label} ivy verde", "728354", .76)
    front = .022
    stems, vertices, faces = [], [], []
    for runner in range(5):
        angle = (runner - 2) * .32
        points = []
        for step in range(10):
            t = step / 9
            heading = angle + .15 * math.sin(t * 9 + runner)
            radius = .202 + .105 * min(1, t * 2.7) - .018 * t
            z = .462 - (.15 + .08 * (runner % 3) / 2) * t
            radial = Vector((math.sin(heading), -math.cos(heading), 0))
            point = Vector((x, front, z)) + radial * radius
            if points:
                delta = point - points[-1]
                stem = cyl(f"Thin ivy stem {label}", (point + points[-1]) / 2,
                           .0015, delta.length + .004, green, delta.to_track_quat("Z", "Y").to_euler(), verts=6)
                stems.append(stem)
            points.append(point)
            if step < 2:
                continue
            side = Vector((math.cos(heading), math.sin(heading), 0))
            axis = side * (.70 if (step + runner) % 2 else -.70) + Vector((0, 0, -.65))
            cross = axis.cross(radial).normalized()
            center = point + axis * .034 + radial * .009
            start = len(vertices)
            vertices.extend((point, center - cross * .022, center + radial * .009,
                             center + cross * .022, center + axis * .030))
            faces.extend((start, start + a, start + b) for a, b in ((1, 2), (2, 3)))
            faces.extend((start + 2, start + a, start + b) for a, b in ((1, 4), (4, 3)))
    return stems, mesh(f"Soft trailing ivy {label}", vertices, faces, green)


def main():
    scene, facade, paving, planting, leaves, direct, pivots = build(precision_leaf)
    walnut = bpy.data.materials["Walnut · oiled"]
    bronze = bpy.data.materials["V32 Patinated bronze"]
    bronze_shader = bronze.node_tree.nodes["Principled BSDF"]
    bronze_shader.inputs["Roughness"].default_value = .55
    bronze_shader.inputs["Metallic"].default_value = .68
    dark = bpy.data.materials["V32 Dark cast bronze"]
    walnut_nodes = walnut.node_tree.nodes
    next(node for node in walnut_nodes if node.type == "MIX").inputs[7].default_value = (.43, .19, .085, 1)
    walnut_nodes["Principled BSDF"].inputs["Coat Weight"].default_value = .19
    walnut_nodes["Principled BSDF"].inputs["Coat Roughness"].default_value = .33
    wood_sets = refine_portal_leaves(pivots, walnut, bronze, dark)

    arch = arch_material_uv(bpy.data.objects["Honed limestone arch"], .72)
    arch.data.materials[0] = texture_set("Fine-grained limestone voussoir", "Plaster001", .79, .40,
                                        (.98, .87, .72))
    lime_nodes = bpy.data.materials["Ivory lime render"].node_tree.nodes
    next(node for node in lime_nodes if node.type == "NORMAL_MAP").inputs["Strength"].default_value = .57
    next(node for node in lime_nodes if node.type == "MIX").inputs[7].default_value = (.91, .80, .64, 1)
    planar_uv(bpy.data.objects["Limestone façade"], .86)
    stone_nodes = bpy.data.materials["Warm limestone · honed"].node_tree.nodes
    next(node for node in stone_nodes if node.type == "NORMAL_MAP").inputs["Strength"].default_value = .28
    # Close the walk's exposed south edge. Its back overlaps the terrace slab at Y=1.
    facade.append(planar_uv(box("Solid east terrace riser", (3.75, .808, -.095),
                                (2.20, .404, .170),
                                bpy.data.materials["Warm limestone · honed"], .005), .82))
    clay = bpy.data.materials["Weathered earthenware"]
    nodes, links = clay.node_tree.nodes, clay.node_tree.links
    ramp = next(node for node in nodes if node.type == "VALTORGB").color_ramp
    ramp.elements[0].position, ramp.elements[0].color = .24, (*srgb_to_linear("918373"), 1)
    ramp.elements[1].position, ramp.elements[1].color = .77, (*srgb_to_linear("D4C5AF"), 1)
    noise = next(node for node in nodes if node.type == "TEX_NOISE")
    noise.inputs["Scale"].default_value = 21
    noise.inputs["Detail"].default_value = 4.3
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .32
    bump.inputs["Distance"].default_value = .015
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], nodes["Principled BSDF"].inputs["Normal"])

    palette = [surface("Silver olive " + color, color, .65)
               for color in ("788666", "909D7D", "A6B293", "BBC4A5", "D0D6B7")]
    bark = bpy.data.materials["Olive bark"]
    for x, label, seed in ((-1.72, "left", 31), (1.90, "right", 92)):
        for group, suffix in ((planting, "bark"), (leaves, "leaves")):
            old = bpy.data.objects[f"Olive {label} {suffix}"]
            group.remove(old)
            bpy.data.objects.remove(old, do_unlink=True)
        trunk, canopy = olive(f"Entrance olive {label}", (x, .022, .423), 1.00,
                              seed, bark, palette, 17, 46, 1.16)
        planting.append(trunk)
        leaves.append(canopy)
        stems, ivy = trailing_ivy(x, label)
        planting.extend(stems)
        leaves.append(ivy)
    shade = frosted_glass()
    for obj in [o for o in direct if o.name.startswith("LanternFlame")]:
        direct.remove(obj)
        bpy.data.objects.remove(obj, do_unlink=True)
    for lamp in [o for o in scene.objects if o.name.startswith("Warm lantern bounce")]:
        lamp.data.energy = 59
        lamp.data.shadow_soft_size = .13
        x = lamp.location.x
        direct.append(lantern_shade((x, .244, 2.73), shade))
        for z in (2.55, 2.92):
            add_point_light("Frosted lantern wall halo", (x, .31, z), 11, (1.0, .67, .34), .17)
    for x in (-1.72, 1.90):
        add_point_light("Olive silver leaf bounce", (x, -.52, 1.47), 55, (.91, 1, .84), .25)

    # An off-camera bough projects the oblique upper-right afternoon shadow into the wall bake.
    shadow_bough = olive("Facade tree shadow", (1.10, -.66, 3.35), 1.01, 64, bark, palette, 18, 32, 1.35)
    for obj in shadow_bough:
        obj.visible_camera = False

    # Separate portal furniture from the paving so Overview can align the model's front cut.
    for pivot in pivots:
        for obj in pivot.children_recursive:
            obj.visible_shadow = False
    acceptance_camera(scene, POSITION, TARGET, FOV, ASPECT)
    save_master(OUT / "entrance-v33-master.blend")
    scene.cycles.samples = 40
    atlases = [
        bake_appearance(scene, "EntranceFacadeBaked", facade, 2048),
        bake_appearance(scene, "EntrancePavingBaked", paving, 1536),
        bake_appearance(scene, "EntrancePlantingBaked", planting, 1536),
    ]
    bake_leaf_color(scene, leaves)
    baked = [apply_bake(*atlas) for atlas in atlases]
    bake_portal_leaves(scene, pivots, wood_sets)
    export_glb(OUT / "entrance_doors_v33.glb", [*baked, *leaves, *direct, *pivots,
              *(obj for pivot in pivots for obj in pivot.children_recursive)])


if __name__ == "__main__":
    main()
