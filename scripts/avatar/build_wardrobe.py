"""Build stylized feminine/fitted silhouettes, real bare legs, skirt, shorts, cardigan, and 5 sculpted hairstyles in art/avatar/student.blend.

Run from repository root:
  blender -b art/avatar/student.blend --python-exit-code 1 --python scripts/avatar/build_wardrobe.py
  blender -b art/avatar/student.blend --python-exit-code 1 --python scripts/avatar/export.py
"""
import math
import pathlib

import bmesh
import bpy
import mathutils

ROOT = pathlib.Path.cwd()
GENERATED_PARTS = {
    "faceFem",
    "crewFem",
    "jacketFem",
    "cardigan",
    "cardiganFem",
    "trousersFem",
    "bareLegs",
    "skirt",
    "shorts",
    "bob",
    "ponytail",
    "longwave",
    "buns",
    "curls",
}

SLOT_COLORS = {
    "skin": (0.79, 0.60, 0.44, 1.0),
    "hair": (0.22, 0.17, 0.17, 1.0),
    "top": (0.32, 0.39, 0.50, 1.0),
    "bottom": (0.46, 0.43, 0.38, 1.0),
    "pack": (0.27, 0.37, 0.33, 1.0),
}


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge0 == edge1:
        return 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def ensure_slot_material(name: str):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        mat.diffuse_color = SLOT_COLORS.get(name, (0.5, 0.5, 0.5, 1.0))
    return mat


def purge_generated():
    for name in list(GENERATED_PARTS):
        obj = bpy.data.objects.get(name)
        if obj is not None:
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if mesh and mesh.users == 0:
                bpy.data.meshes.remove(mesh)


def clone_master(src_name: str, dst_name: str, avatar_part: str, palette_slot: str | None):
    src = bpy.data.objects[src_name]
    obj = src.copy()
    obj.name = dst_name
    obj.data = src.data.copy()
    obj.data.name = dst_name
    bpy.context.scene.collection.objects.link(obj)
    obj["avatar_part"] = avatar_part
    if palette_slot is None:
        if "palette_slot" in obj:
            del obj["palette_slot"]
    else:
        obj["palette_slot"] = palette_slot
    obj.hide_viewport = True
    obj.hide_render = True
    return obj


def make_mesh_object(name: str, avatar_part: str, rig, mat_names: list[str]):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    obj.matrix_world = mathutils.Matrix.Identity(4)
    bpy.context.scene.collection.objects.link(obj)
    obj["avatar_part"] = avatar_part
    for mn in mat_names:
        obj.data.materials.append(ensure_slot_material(mn))
    mod = obj.modifiers.new(name="Walker skin", type="ARMATURE")
    mod.object = rig
    obj.hide_viewport = True
    obj.hide_render = True
    return obj


def set_smooth_and_normals(obj):
    mesh = obj.data
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()


def set_vertex_weights(obj, assignments: list[tuple[int, dict[str, float]]]):
    for gname in {g for _, mp in assignments for g in mp}:
        if obj.vertex_groups.get(gname) is None:
            obj.vertex_groups.new(name=gname)
    for idx, mp in assignments:
        total = sum(w for w in mp.values() if w > 0)
        if total <= 0:
            continue
        for gname, w in mp.items():
            if w > 0:
                obj.vertex_groups[gname].add([idx], w / total, "REPLACE")


def build_face_fem():
    obj = clone_master("face", "faceFem", "faceFem", "skin")
    mw = obj.matrix_world
    inv = mw.inverted()
    for v in obj.data.vertices:
        w = mw @ v.co
        if w.z < 1.615:
            # Gentle taper at cheeks & jawline, extend lower neck edge slightly down inside collar so head turns never gap
            k = smoothstep(1.615, 1.515, w.z)
            neck_fade = smoothstep(1.485, 1.525, w.z)
            w.y *= 1.0 - (0.09 * k * (0.55 + 0.45 * neck_fade))
            if w.x < -0.02 and 1.505 < w.z < 1.585:
                w.x += 0.004 * smoothstep(-0.02, -0.09, w.x) * math.sin(math.pi * (w.z - 1.505) / 0.08)
            if w.z < 1.505:
                w.z -= 0.016 * smoothstep(1.505, 1.480, w.z)
            v.co = inv @ w
    set_smooth_and_normals(obj)
    return obj


def tailor_top_fem(src_name: str, dst_name: str, keep_hem_flare: bool = True):
    obj = clone_master(src_name, dst_name, dst_name, "top")
    mw = obj.matrix_world
    inv = mw.inverted()
    is_jacket = src_name == "jacket"
    for v in obj.data.vertices:
        w = mw @ v.co
        arm_fade = 1.0 - smoothstep(0.18, 0.34, abs(w.y))
        if arm_fade <= 0.001:
            continue

        # 1. Slightly narrower, sloped shoulders on torso/upper sleeve cap
        if w.z > 1.28:
            sh_k = smoothstep(1.28, 1.49, w.z) * (1.0 - smoothstep(0.14, 0.28, abs(w.y)))
            w.y *= 1.0 - 0.075 * sh_k
            if w.z > 1.42 and abs(w.y) > 0.11:
                w.z -= 0.008 * smoothstep(0.11, 0.21, abs(w.y)) * smoothstep(1.42, 1.49, w.z)

        # 2. Cinch waist smoothly around z = 1.05..1.25 while keeping bottom hem wide over skirt waistband
        waist_bell = math.exp(-((w.z - 1.145) / 0.078) ** 2)
        hem_shield = 1.0 - 0.52 * smoothstep(1.06, 1.005, w.z) if keep_hem_flare else 1.0
        w.y *= 1.0 - 0.135 * waist_bell * arm_fade * hem_shield
        if w.x > 0.01:
            w.x -= 0.013 * waist_bell * smoothstep(0.01, 0.11, w.x) * arm_fade * hem_shield

        # 3. Natural feminine bust contour around z = 1.24..1.40, front -X
        if w.x < -0.025 and 1.21 < w.z < 1.43 and abs(w.y) < 0.155:
            z_bell = math.exp(-((w.z - 1.315) / 0.056) ** 2)
            peak = (
                math.exp(-((w.y - 0.058) / 0.045) ** 2)
                + math.exp(-((w.y + 0.058) / 0.045) ** 2)
                + 0.35 * math.exp(-((w.y) / 0.036) ** 2)
            )
            front_k = smoothstep(-0.025, -0.075, w.x)
            depth = 0.017 if not is_jacket else 0.013
            w.x -= depth * z_bell * min(1.05, peak) * front_k

        # 4. Gentle front collar lower without exposing neck base (faceFem tucks into collar)
        if w.z > 1.465 and w.x < 0.005 and abs(w.y) < 0.085:
            w.z -= 0.010 * smoothstep(1.465, 1.52, w.z) * (1.0 - smoothstep(0.03, 0.085, abs(w.y)))

        v.co = inv @ w
    set_smooth_and_normals(obj)
    return obj


def carve_cardigan(src_name: str, dst_name: str, avatar_part: str):
    """Creates a clean V-neck cardigan silhouette from crew or crewFem."""
    obj = clone_master(src_name, dst_name, avatar_part, "top")
    mw = obj.matrix_world
    inv = mw.inverted()
    for v in obj.data.vertices:
        w = mw @ v.co
        if w.x < -0.015 and w.z > 1.35 and abs(w.y) < 0.085:
            center_k = max(0.0, 1.0 - abs(w.y) / 0.085)
            drop = 0.042 * (center_k ** 1.3) * smoothstep(1.38, 1.50, w.z) * smoothstep(-0.015, -0.055, w.x)
            w.z -= drop
            lapel_k = math.exp(-((abs(w.y) - 0.046) / 0.016) ** 2) * smoothstep(1.36, 1.48, w.z)
            w.x -= 0.006 * lapel_k
        if w.x < -0.05 and 1.03 < w.z < 1.38 and abs(w.y) < 0.020:
            w.x -= 0.006 * (1.0 - abs(w.y) / 0.020)
        v.co = inv @ w
    set_smooth_and_normals(obj)
    return obj


def build_trousers_fem():
    """Tailors trousers into a slimmer tapered fit below hip height for feminine silhouettes."""
    obj = clone_master("trousers", "trousersFem", "trousersFem", "bottom")
    mw = obj.matrix_world
    inv = mw.inverted()
    for v in obj.data.vertices:
        w = mw @ v.co
        if w.z < 0.62 and abs(w.y) > 0.015:
            t = max(0.0, min(1.0, (w.z - 0.168) / (0.62 - 0.168)))
            sign = 1.0 if w.y >= 0 else -1.0
            cx = 0.032 * (1.0 - t) + 0.005 * t
            cy = sign * (0.116 * (1.0 - t) + 0.098 * t)
            shrink = 0.24 * (1.0 - smoothstep(0.32, 0.62, w.z))
            w.x = cx + (w.x - cx) * (1.0 - shrink)
            w.y = cy + (w.y - cy) * (1.0 - shrink)
            v.co = inv @ w
    set_smooth_and_normals(obj)
    return obj


def build_bare_legs(rig):
    """Builds smooth contoured bare legs extending cleanly down into sneakers (no separate ankles needed)."""
    obj = make_mesh_object("bareLegs", "bareLegs", rig, ["skin"])
    bm = bmesh.new()

    # Extends down to z=0.090 inside sneakers collar so zero seam/notch appears, slims smoothly under shorts/skirt above z=0.60
    stations = [
        (0.088, 0.056, 0.116, 0.036, 0.033, 0.0),
        (0.145, 0.052, 0.116, 0.039, 0.036, 0.0),
        (0.200, 0.040, 0.115, 0.038, 0.035, 0.001),
        (0.260, 0.028, 0.112, 0.044, 0.040, 0.004),
        (0.325, 0.019, 0.110, 0.052, 0.047, 0.007),   # lower calf swell (+x back)
        (0.385, 0.011, 0.108, 0.054, 0.049, 0.007),   # peak calf
        (0.440, 0.004, 0.107, 0.049, 0.046, 0.002),
        (0.478, 0.002, 0.106, 0.048, 0.046, -0.003),  # knee patella
        (0.545, 0.004, 0.101, 0.049, 0.047, -0.001),
        (0.605, 0.006, 0.097, 0.044, 0.042, 0.000),   # tucks cleanly inside shorts cuff & skirt
        (0.710, 0.010, 0.092, 0.043, 0.041, 0.000),
        (0.810, 0.014, 0.087, 0.042, 0.040, 0.000),
    ]
    n_seg = 24

    for sign in (-1.0, 1.0):
        rings = []
        for z, cx, cy, rx, ry, back_bias in stations:
            ring = []
            for k in range(n_seg):
                ang = (k / n_seg) * math.pi * 2.0
                ca = math.cos(ang)
                sa = math.sin(ang)
                px = cx + ca * rx + (max(0.0, ca) * back_bias if back_bias > 0 else max(0.0, -ca) * back_bias)
                py = sign * cy + sa * ry
                ring.append(bm.verts.new((px, py, z)))
            rings.append(ring)

        for r_i in range(len(rings) - 1):
            r0 = rings[r_i]
            r1 = rings[r_i + 1]
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

        bot_center = bm.verts.new((stations[0][1], sign * stations[0][2], stations[0][0]))
        top_center = bm.verts.new((stations[-1][1], sign * stations[-1][2], stations[-1][0]))
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            bm.faces.new((bot_center, rings[0][kn], rings[0][k]))
            bm.faces.new((top_center, rings[-1][k], rings[-1][kn]))

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    # Pure smooth analytical weights by Z along LeftUpLeg(0.886) -> LeftLeg(0.475) -> LeftFoot(0.064)
    assigns = []
    for v in obj.data.vertices:
        z = v.co.z
        side = "Right" if v.co.y >= 0 else "Left"
        if z >= 0.56:
            k_hip = 0.35 * smoothstep(0.72, 0.85, z)
            assigns.append((v.index, {f"{side}UpLeg": 1.0 - k_hip, "Hips": k_hip}))
        elif z >= 0.40:
            # Smooth knee bend across z = [0.40, 0.56]
            k_up = smoothstep(0.40, 0.56, z)
            assigns.append((v.index, {f"{side}UpLeg": k_up, f"{side}Leg": 1.0 - k_up}))
        elif z >= 0.21:
            assigns.append((v.index, {f"{side}Leg": 1.0}))
        else:
            k_foot = 0.65 * smoothstep(0.21, 0.115, z)
            assigns.append((v.index, {f"{side}Leg": 1.0 - k_foot, f"{side}Foot": k_foot}))
    set_vertex_weights(obj, assigns)
    set_smooth_and_normals(obj)
    return obj


def build_skirt(rig):
    """Builds a high-waisted A-line box-pleated skirt with roomy stride clearance."""
    obj = make_mesh_object("skirt", "skirt", rig, ["bottom", "pack"])
    bm = bmesh.new()

    rings_spec = [
        (1.045, 0.015, 0.090, 0.130, 0.000),
        (1.000, 0.015, 0.096, 0.138, 0.000),
        (0.955, 0.016, 0.108, 0.154, 0.003),
        (0.885, 0.016, 0.132, 0.175, 0.007),
        (0.790, 0.015, 0.158, 0.194, 0.012),
        (0.690, 0.014, 0.180, 0.210, 0.016),
        (0.595, 0.013, 0.196, 0.224, 0.019),
        (0.550, 0.012, 0.205, 0.230, 0.020),
    ]
    n_seg = 64
    n_pleats = 16

    outer_rings = []
    for z, cx, rx, ry, p_amp in rings_spec:
        ring = []
        for k in range(n_seg):
            ang = (k / n_seg) * math.pi * 2.0
            pleat = math.cos(ang * n_pleats)
            r_scale = p_amp * pleat
            px = cx + math.cos(ang) * (rx + r_scale)
            py = math.sin(ang) * (ry + r_scale)
            ring.append(bm.verts.new((px, py, z)))
        outer_rings.append(ring)

    for r_i in range(len(outer_rings) - 1):
        r0 = outer_rings[r_i]
        r1 = outer_rings[r_i + 1]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm.faces.new((r1[k], r1[kn], r0[kn], r0[k]))
            f.material_index = 0

    inner_bot = []
    inner_top = []
    for k in range(n_seg):
        v_hem = outer_rings[-1][k]
        ang = (k / n_seg) * math.pi * 2.0
        inner_bot.append(bm.verts.new((v_hem.co.x - math.cos(ang) * 0.012, v_hem.co.y - math.sin(ang) * 0.012, 0.551)))
        inner_top.append(bm.verts.new((0.015 + math.cos(ang) * 0.105, math.sin(ang) * 0.145, 0.72)))
    liner_center = bm.verts.new((0.015, 0.0, 0.72))
    for k in range(n_seg):
        kn = (k + 1) % n_seg
        f1 = bm.faces.new((inner_top[k], inner_top[kn], inner_bot[kn], inner_bot[k]))
        f2 = bm.faces.new((liner_center, inner_top[kn], inner_top[k]))
        f1.material_index = 0
        f2.material_index = 0

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    # Generous thigh follow (up to 76% at hem on left/right panels) so running stride never clips skirt
    assignments = []
    for v in obj.data.vertices:
        z = v.co.z
        y = v.co.y
        if z >= 0.945:
            k_sp = smoothstep(0.945, 1.045, z)
            assignments.append((v.index, {"Hips": 1.0 - 0.35 * k_sp, "Spine": 0.35 * k_sp}))
        else:
            k_leg = smoothstep(0.945, 0.550, z) * 0.76
            w_l = k_leg * smoothstep(0.075, -0.065, y)
            w_r = k_leg * smoothstep(-0.075, 0.065, y)
            w_h = max(0.18, 1.0 - (w_l + w_r))
            assignments.append((v.index, {"Hips": w_h, "LeftUpLeg": w_l, "RightUpLeg": w_r}))
    set_vertex_weights(obj, assignments)
    set_smooth_and_normals(obj)
    return obj


def build_shorts():
    """Slices trousersFem at z=0.56 and ensures every thigh vertex clears bareLegs cleanly."""
    obj = clone_master("trousersFem", "shorts", "shorts", "bottom")
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    mw = obj.matrix_world
    inv = mw.inverted()

    for v in bm.verts:
        v.co = mw @ v.co
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=(0.0, 0.0, 0.560),
        plane_no=(0.0, 0.0, 1.0),
        clear_inner=True,
        clear_outer=False,
    )

    for v in bm.verts:
        if v.co.z < 0.80 and abs(v.co.y) > 0.015:
            sign = 1.0 if v.co.y >= 0 else -1.0
            t = max(0.0, min(1.0, (v.co.z - 0.56) / (0.81 - 0.56)))
            cx = 0.005 * (1.0 - t) + 0.015 * t
            cy = sign * (0.100 * (1.0 - t) + 0.087 * t)
            min_r = 0.082 * (1.0 - t) + 0.084 * t
            dx = v.co.x - cx
            dy = v.co.y - cy
            d = math.hypot(dx, dy)
            if d < min_r and d > 1e-4:
                scale = min_r / d
                v.co.x = cx + dx * scale
                v.co.y = cy + dy * scale
            elif d > 0.094 and v.co.z < 0.64:
                k = smoothstep(0.64, 0.56, v.co.z)
                scale = (d * (1.0 - 0.45 * k) + 0.088 * (0.45 * k)) / d
                v.co.x = cx + dx * scale
                v.co.y = cy + dy * scale
        if v.co.z > 0.94:
            k_w = smoothstep(0.94, 1.04, v.co.z)
            v.co.x = 0.015 + (v.co.x - 0.015) * (1.0 - 0.12 * k_w)
            v.co.y *= 1.0 - 0.14 * k_w
        v.co = inv @ v.co

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    set_smooth_and_normals(obj)
    return obj


def clear_face_envelope(co: mathutils.Vector) -> mathutils.Vector:
    """Keeps hair safely above eyebrows and outside cheekbones."""
    if co.x < -0.015 and co.z < 1.678 and abs(co.y) < 0.112:
        side_fade = smoothstep(0.112, 0.070, abs(co.y))
        front_fade = smoothstep(-0.015, -0.070, co.x)
        if side_fade * front_fade > 0.01:
            if co.z > 1.630 or abs(co.y) < 0.080:
                co.z = max(co.z, 1.680 + (co.z - 1.630) * 0.22)
            else:
                sign = 1.0 if co.y >= 0 else -1.0
                co.y = sign * max(abs(co.y), 0.124)
    return co


def convert_crown_to_hair(src_name: str, dst_name: str, sculpt_fn):
    obj = clone_master(src_name, dst_name, dst_name, None)
    obj.data.materials.clear()
    obj.data.materials.append(ensure_slot_material("hair"))
    obj.data.materials.append(ensure_slot_material("pack"))
    mw = obj.matrix_world
    inv = mw.inverted()
    for v in obj.data.vertices:
        w = sculpt_fn(mw @ v.co)
        if w.x > 0.005 and w.z < 1.608:
            tuck = smoothstep(1.608, 1.560, w.z)
            w.x *= 1.0 - 0.25 * tuck
            w.y *= 1.0 - 0.16 * tuck
        v.co = inv @ clear_face_envelope(w)
    if src_name == "crop":
        bm_clean = bmesh.new()
        bm_clean.from_mesh(obj.data)
        bm_clean.normal_update()
        nmat = mw.to_3x3()
        drop_faces = [
            f for f in bm_clean.faces
            if (nmat @ f.normal).z < -0.45 and (mw @ f.calc_center_median()).z < 1.605
        ]
        if drop_faces:
            bmesh.ops.delete(bm_clean, geom=drop_faces, context="FACES")
            bm_clean.normal_update()
            bm_clean.to_mesh(obj.data)
        bm_clean.free()
    for poly in obj.data.polygons:
        poly.material_index = 0
        poly.use_smooth = True
    obj.data.update()
    return obj


def append_tube_grid(
    bm,
    world_to_local,
    rings: list[tuple[mathutils.Vector, float, float, float]],
    n_seg: int = 16,
    mat_index: int = 0,
    groove_amp: float = 0.0,
    n_grooves: int = 6,
) -> list[bmesh.types.BMVert]:
    created_rings = []
    created_verts = []
    centers = [r[0] for r in rings]
    for i, (ctr, rx, ry, twist) in enumerate(rings):
        if i == 0:
            tang = (centers[1] - centers[0]).normalized()
        elif i == len(rings) - 1:
            tang = (centers[-1] - centers[-2]).normalized()
        else:
            tang = (centers[i + 1] - centers[i - 1]).normalized()
        up_ref = mathutils.Vector((1.0, 0.0, 0.0)) if abs(tang.x) < 0.85 else mathutils.Vector((0.0, 0.0, 1.0))
        u_axis = tang.cross(up_ref).normalized()
        v_axis = tang.cross(u_axis).normalized()
        ring = []
        for k in range(n_seg):
            ang = (k / n_seg) * math.pi * 2.0 + twist
            groove = 1.0 + groove_amp * math.cos(k * n_grooves * math.pi * 2.0 / n_seg)
            offset = u_axis * (math.cos(ang) * rx * groove) + v_axis * (math.sin(ang) * ry * groove)
            vert = bm.verts.new(world_to_local @ (ctr + offset))
            ring.append(vert)
            created_verts.append(vert)
        created_rings.append(ring)

    for i in range(len(created_rings) - 1):
        r0, r1 = created_rings[i], created_rings[i + 1]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.material_index = mat_index
            f.smooth = True

    top_v = bm.verts.new(world_to_local @ centers[0])
    bot_v = bm.verts.new(world_to_local @ centers[-1])
    created_verts.extend([top_v, bot_v])
    for k in range(n_seg):
        kn = (k + 1) % n_seg
        f0 = bm.faces.new((top_v, created_rings[0][kn], created_rings[0][k]))
        f1 = bm.faces.new((bot_v, created_rings[-1][k], created_rings[-1][kn]))
        f0.material_index = mat_index
        f1.material_index = mat_index
        f0.smooth = True
        f1.smooth = True
    return created_verts


def build_hair_bob():
    """Smooth continuous chin-length bob shell wrapping back & cheek temples cleanly with tucked tips."""
    def sculpt_crown(w: mathutils.Vector) -> mathutils.Vector:
        if w.z > 1.74 and w.x < 0.03:
            w.z = 1.74 + (w.z - 1.74) * 0.45
        return w

    obj = convert_crown_to_hair("sweep", "bob", sculpt_crown)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    inv = obj.matrix_world.inverted()

    # One seamless continuous cupped curtain from left temple (-124°) around back (+X) to right temple (+124°)
    n_arc = 23
    n_rows = 8
    outer_rows = []
    inner_rows = []
    for ri in range(n_rows):
        t = ri / (n_rows - 1)
        z = 1.710 - t * 0.215  # 1.710 -> 1.495
        curve_out = math.sin(t * math.pi * 0.72) * 0.022
        tuck_in = smoothstep(0.65, 1.0, t) * 0.034
        rx = 0.116 + curve_out - tuck_in
        ry = 0.118 + curve_out * 1.15 - tuck_in
        thick = 0.018 * (1.0 - 0.55 * (t ** 1.4))
        o_row, i_row = [], []
        for ai in range(n_arc):
            u = ai / (n_arc - 1)
            th = -2.16 + u * 4.32  # -124° to +124°, hugs just past temples outside cheekbones
            # Soft rounded lift right near cheek front edges
            cheek_taper = 1.0 - 0.18 * smoothstep(0.75, 1.0, abs(th) / 2.16)
            zz = z + 0.025 * smoothstep(0.70, 1.0, abs(th) / 2.16) * t
            ca, sa = math.cos(th), math.sin(th)
            ox = 0.014 + ca * rx
            oy = sa * ry * cheek_taper
            o_row.append(bm.verts.new(inv @ mathutils.Vector((ox + ca * thick, oy + sa * thick, zz))))
            i_row.append(bm.verts.new(inv @ mathutils.Vector((ox - ca * thick * 0.3, oy - sa * thick * 0.3, zz))))
        outer_rows.append(o_row)
        inner_rows.append(i_row)

    for ri in range(n_rows - 1):
        for ai in range(n_arc - 1):
            bm.faces.new((outer_rows[ri][ai], outer_rows[ri + 1][ai], outer_rows[ri + 1][ai + 1], outer_rows[ri][ai + 1])).smooth = True
            bm.faces.new((inner_rows[ri][ai], inner_rows[ri][ai + 1], inner_rows[ri + 1][ai + 1], inner_rows[ri + 1][ai])).smooth = True
    for ai in range(n_arc - 1):
        bm.faces.new((outer_rows[-1][ai], inner_rows[-1][ai], inner_rows[-1][ai + 1], outer_rows[-1][ai + 1])).smooth = True
    for ri in range(n_rows - 1):
        bm.faces.new((outer_rows[ri][0], inner_rows[ri][0], inner_rows[ri + 1][0], outer_rows[ri + 1][0])).smooth = True
        bm.faces.new((outer_rows[ri][-1], outer_rows[ri + 1][-1], inner_rows[ri + 1][-1], inner_rows[ri][-1])).smooth = True

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    assigns = []
    for v in obj.data.vertices:
        z = (obj.matrix_world @ v.co).z
        k_neck = 0.22 * smoothstep(1.56, 1.49, z)
        assigns.append((v.index, {"Head": 1.0 - k_neck, "Neck": k_neck}))
    set_vertex_weights(obj, assigns)
    set_smooth_and_normals(obj)
    return obj


def build_hair_ponytail():
    """Sleek high ponytail with soft forehead hairline (never covers eyes) + scrunchie + arching tapered tail."""
    def sculpt_crown(w: mathutils.Vector) -> mathutils.Vector:
        if w.x < -0.02 and w.z > 1.665:
            w.z += 0.008
        if w.x > 0.02 and w.z > 1.64:
            w.x += 0.010 * smoothstep(1.64, 1.74, w.z)
        return w

    obj = convert_crown_to_hair("crop", "ponytail", sculpt_crown)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    inv = obj.matrix_world.inverted()

    for sign in (-1.0, 1.0):
        wisp = [
            (mathutils.Vector((-0.052, sign * 0.088, 1.695)), 0.015, 0.011, 0.0),
            (mathutils.Vector((-0.046, sign * 0.104, 1.635)), 0.012, 0.009, 0.0),
            (mathutils.Vector((-0.032, sign * 0.102, 1.592)), 0.006, 0.005, 0.0),
        ]
        append_tube_grid(bm, inv, wisp, n_seg=10, mat_index=0)

    tie_center = mathutils.Vector((0.125, 0.0, 1.712))
    tie_axis = mathutils.Vector((0.86, 0.0, 0.51)).normalized()
    tu = mathutils.Vector((0.0, 1.0, 0.0))
    tv = tie_axis.cross(tu).normalized()
    n_major, n_minor = 18, 10
    R, r_tube = 0.036, 0.015
    tie_rings = []
    for i in range(n_major):
        a = (i / n_major) * math.pi * 2.0
        c_pt = tie_center + (tu * math.cos(a) + tv * math.sin(a)) * R
        rad_dir = (tu * math.cos(a) + tv * math.sin(a)).normalized()
        ring = []
        for j in range(n_minor):
            b = (j / n_minor) * math.pi * 2.0
            p = c_pt + rad_dir * (math.cos(b) * r_tube) + tie_axis * (math.sin(b) * r_tube)
            ring.append(bm.verts.new(inv @ p))
        tie_rings.append(ring)
    for i in range(n_major):
        inext = (i + 1) % n_major
        for j in range(n_minor):
            jnext = (j + 1) % n_minor
            f = bm.faces.new((tie_rings[i][j], tie_rings[inext][j], tie_rings[inext][jnext], tie_rings[i][jnext]))
            f.material_index = 1
            f.smooth = True

    tail = [
        (mathutils.Vector((0.122, 0.0, 1.712)), 0.028, 0.028, 0.0),
        (mathutils.Vector((0.168, 0.0, 1.728)), 0.045, 0.046, 0.1),
        (mathutils.Vector((0.218, 0.0, 1.682)), 0.058, 0.056, 0.2),
        (mathutils.Vector((0.242, 0.0, 1.602)), 0.058, 0.055, 0.3),
        (mathutils.Vector((0.240, 0.0, 1.505)), 0.048, 0.046, 0.4),
        (mathutils.Vector((0.222, 0.0, 1.410)), 0.032, 0.030, 0.5),
        (mathutils.Vector((0.200, 0.0, 1.345)), 0.012, 0.012, 0.6),
    ]
    append_tube_grid(bm, inv, tail, n_seg=16, mat_index=0, groove_amp=0.07, n_grooves=8)

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    assigns = []
    for v in obj.data.vertices:
        w = obj.matrix_world @ v.co
        if w.z >= 1.56:
            assigns.append((v.index, {"Head": 1.0}))
        else:
            k = smoothstep(1.56, 1.34, w.z)
            assigns.append((v.index, {"Head": 1.0 - 0.55 * k, "Neck": 0.35 * k, "Spine2": 0.20 * k}))
    set_vertex_weights(obj, assigns)
    set_smooth_and_normals(obj)
    return obj


def build_hair_longwave():
    """Gracefully tapered long wavy hair with U-hem silhouette and contoured cheek locks."""
    def sculpt_crown(w: mathutils.Vector) -> mathutils.Vector:
        if w.z > 1.73:
            w.z += 0.008 * smoothstep(0.0, 0.04, abs(w.y))
        return w

    obj = convert_crown_to_hair("sweep", "longwave", sculpt_crown)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    inv = obj.matrix_world.inverted()

    n_arc = 23
    n_rows = 13
    outer_rows = []
    inner_rows = []
    for ri in range(n_rows):
        t = ri / (n_rows - 1)
        o_row, i_row = [], []
        for ai in range(n_arc):
            u = ai / (n_arc - 1)
            th = -1.95 + u * 3.90
            side_k = abs(th) / 1.95  # 0 at center back, 1 at side edges
            # Smooth V/U-cut hem: center back drapes down to z=1.24, sides sweep gently up to z=1.44
            max_drop = 0.455 - 0.195 * (side_k ** 1.6)
            z = 1.705 - t * max_drop
            wave_r = 0.011 * math.sin(t * math.pi * 4.0)
            taper_w = 1.0 - 0.24 * (t ** 2.0)
            rx = 0.118 + 0.048 * smoothstep(0.0, 0.55, t) + wave_r * 0.5
            ry = 0.118 + 0.056 * smoothstep(0.0, 0.55, t) * taper_w
            cx = 0.016 + 0.044 * smoothstep(0.0, 0.55, t)
            # Taper thickness cleanly at bottom edge so hem looks soft rather than thick slab
            thick = 0.020 * (1.0 - 0.72 * (t ** 1.6))
            lock_wave = 0.007 * math.cos(th * 7.0 + t * 4.5) * smoothstep(0.15, 0.9, t)
            ca, sa = math.cos(th), math.sin(th)
            px = cx + ca * (rx + lock_wave)
            oy = sa * (ry + lock_wave * 0.6)
            o_row.append(bm.verts.new(inv @ mathutils.Vector((px + ca * thick, oy + sa * thick * 0.7, z))))
            i_row.append(bm.verts.new(inv @ mathutils.Vector((px - ca * thick * 0.25, oy - sa * thick * 0.2, z))))
        outer_rows.append(o_row)
        inner_rows.append(i_row)

    for ri in range(n_rows - 1):
        for ai in range(n_arc - 1):
            bm.faces.new((outer_rows[ri][ai], outer_rows[ri + 1][ai], outer_rows[ri + 1][ai + 1], outer_rows[ri][ai + 1])).smooth = True
            bm.faces.new((inner_rows[ri][ai], inner_rows[ri][ai + 1], inner_rows[ri + 1][ai + 1], inner_rows[ri + 1][ai])).smooth = True
    for ai in range(n_arc - 1):
        bm.faces.new((outer_rows[-1][ai], inner_rows[-1][ai], inner_rows[-1][ai + 1], outer_rows[-1][ai + 1])).smooth = True
    for ri in range(n_rows - 1):
        bm.faces.new((outer_rows[ri][0], inner_rows[ri][0], inner_rows[ri + 1][0], outer_rows[ri + 1][0])).smooth = True
        bm.faces.new((outer_rows[ri][-1], outer_rows[ri + 1][-1], inner_rows[ri + 1][-1], inner_rows[ri][-1])).smooth = True

    # Swept cheek-to-shoulder face framing locks curving subtly backward at collarbone
    for sign in (-1.0, 1.0):
        lock = [
            (mathutils.Vector((-0.020, sign * 0.106, 1.695)), 0.024, 0.020, 0.0),
            (mathutils.Vector((-0.022, sign * 0.124, 1.610)), 0.026, 0.020, 0.2),
            (mathutils.Vector((-0.016, sign * 0.128, 1.515)), 0.024, 0.018, 0.5),
            (mathutils.Vector((-0.010, sign * 0.118, 1.430)), 0.015, 0.012, 0.8),
            (mathutils.Vector((-0.004, sign * 0.104, 1.375)), 0.006, 0.005, 1.0),
        ]
        append_tube_grid(bm, inv, lock, n_seg=12, mat_index=0, groove_amp=0.06, n_grooves=5)

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    assigns = []
    for v in obj.data.vertices:
        z = (obj.matrix_world @ v.co).z
        if z >= 1.55:
            assigns.append((v.index, {"Head": 1.0}))
        elif z >= 1.44:
            k = smoothstep(1.55, 1.44, z)
            assigns.append((v.index, {"Head": 1.0 - 0.65 * k, "Neck": 0.65 * k}))
        else:
            k = smoothstep(1.44, 1.24, z)
            assigns.append((v.index, {"Neck": 0.35 * (1.0 - k), "Spine2": 0.65 + 0.35 * k}))
    set_vertex_weights(obj, assigns)
    set_smooth_and_normals(obj)
    return obj


def build_hair_buns():
    """Twin high space buns with accent ties and clean temple wisps."""
    def sculpt_crown(w: mathutils.Vector) -> mathutils.Vector:
        return w

    obj = convert_crown_to_hair("crop", "buns", sculpt_crown)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    inv = obj.matrix_world.inverted()

    for sign in (-1.0, 1.0):
        wisp = [
            (mathutils.Vector((-0.052, sign * 0.088, 1.690)), 0.015, 0.011, 0.0),
            (mathutils.Vector((-0.046, sign * 0.104, 1.630)), 0.012, 0.009, 0.0),
            (mathutils.Vector((-0.032, sign * 0.102, 1.588)), 0.006, 0.005, 0.0),
        ]
        append_tube_grid(bm, inv, wisp, n_seg=10, mat_index=0)

        bun_center = mathutils.Vector((0.020, sign * 0.114, 1.778))
        bun_res = bmesh.ops.create_uvsphere(
            bm,
            u_segments=16,
            v_segments=10,
            radius=0.056,
            matrix=inv @ mathutils.Matrix.Translation(bun_center) @ mathutils.Matrix.Diagonal((1.0, 0.94, 0.96, 1.0)),
        )
        for v in bun_res["verts"]:
            for f in v.link_faces:
                f.material_index = 0
                f.smooth = True

        baxis = mathutils.Vector((0.0, sign * 0.72, 0.69)).normalized()
        u_a = mathutils.Vector((1.0, 0.0, 0.0))
        v_a = baxis.cross(u_a).normalized()
        tie_c = mathutils.Vector((0.020, sign * 0.096, 1.744))
        tie_rings = []
        n_maj, n_min = 16, 8
        for i in range(n_maj):
            a = (i / n_maj) * math.pi * 2.0
            rad_d = (u_a * math.cos(a) + v_a * math.sin(a)).normalized()
            cpt = tie_c + rad_d * 0.044
            ring = []
            for j in range(n_min):
                b = (j / n_min) * math.pi * 2.0
                p = cpt + rad_d * (math.cos(b) * 0.011) + baxis * (math.sin(b) * 0.011)
                ring.append(bm.verts.new(inv @ p))
            tie_rings.append(ring)
        for i in range(n_maj):
            inext = (i + 1) % n_maj
            for j in range(n_min):
                jnext = (j + 1) % n_min
                f = bm.faces.new((tie_rings[i][j], tie_rings[inext][j], tie_rings[inext][jnext], tie_rings[i][jnext]))
                f.material_index = 1
                f.smooth = True

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    set_vertex_weights(obj, [(v.index, {"Head": 1.0}) for v in obj.data.vertices])
    set_smooth_and_normals(obj)
    return obj


def build_hair_curls():
    """Sculpted rounded Afro puff volume with fine multi-frequency organic coil ripples (non-grape-like!)."""
    def sculpt_crown(w: mathutils.Vector) -> mathutils.Vector:
        if w.z > 1.66:
            w.z += 0.015 * smoothstep(1.66, 1.76, w.z)
        return w

    obj = convert_crown_to_hair("crop", "curls", sculpt_crown)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    inv = obj.matrix_world.inverted()

    # Build a sculpted high-res icosphere halo cloud around crown/back/temples carved cleanly around the front face
    halo_center = mathutils.Vector((0.020, 0.0, 1.690))
    ico = bmesh.ops.create_icosphere(
        bm,
        subdivisions=3,
        radius=1.0,
        matrix=inv @ mathutils.Matrix.Translation(halo_center),
    )
    for v in ico["verts"]:
        for f in v.link_faces:
            f.material_index = 0
            f.smooth = True
        w = obj.matrix_world @ v.co
        d = w - halo_center
        n = d.normalized()
        # Base ellipsoid shape hugging crown, wide temples, and full nape
        rx = 0.132 if n.x >= 0 else 0.104
        ry = 0.142
        rz = 0.138 if n.z >= 0 else 0.122
        # Fine high-frequency organic curl ripple (many small coils, never bulky spheres)
        ripple = 0.013 * (
            math.sin(n.x * 18.0 + n.y * 14.0) * math.cos(n.z * 16.0)
            + 0.55 * math.sin(n.y * 24.0 - n.z * 20.0)
        )
        p = mathutils.Vector((
            halo_center.x + n.x * (rx + ripple),
            halo_center.y + n.y * (ry + ripple),
            halo_center.z + n.z * (rz + ripple),
        ))
        # Carve front face window completely open (eyes, nose, cheeks clear)
        if p.x < -0.025 and p.z < 1.695 and abs(p.y) < 0.118:
            # Tuck face-side shell back inside the head cap smoothly behind forehead hairline
            k_cut = smoothstep(0.118, 0.075, abs(p.y)) * smoothstep(-0.025, -0.065, p.x)
            p.x = p.x * (1.0 - k_cut) + 0.010 * k_cut
            p.z = max(p.z, 1.682) * k_cut + p.z * (1.0 - k_cut)
        v.co = inv @ p

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()

    set_vertex_weights(obj, [(v.index, {"Head": 1.0}) for v in obj.data.vertices])
    set_smooth_and_normals(obj)
    return obj


def validate_all(rig):
    skin_bones = set(rig.data.bones.keys())
    for obj in sorted((o for o in bpy.data.objects if o.get("avatar_part")), key=lambda o: o.name):
        verts = len(obj.data.vertices)
        assert verts > 0, f"{obj.name} is empty"
        assert verts < 60000, f"{obj.name} has {verts} vertices (> uint16 limit)"
        vgroups = {g.index: g.name for g in obj.vertex_groups}
        unweighted = 0
        for v in obj.data.vertices:
            ws = [g.weight for g in v.groups if g.weight > 0 and vgroups.get(g.group) in skin_bones]
            if not ws:
                unweighted += 1
        assert unweighted == 0, f"{obj.name} has {unweighted} unweighted vertices"
        print(f"OK {obj.name}: part={obj['avatar_part']} verts={verts} polys={len(obj.data.polygons)}")


def main():
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()

    for slot in SLOT_COLORS:
        ensure_slot_material(slot)

    purge_generated()

    build_face_fem()
    tailor_top_fem("crew", "crewFem", keep_hem_flare=True)
    tailor_top_fem("jacket", "jacketFem", keep_hem_flare=True)
    carve_cardigan("crew", "cardigan", "cardigan")
    carve_cardigan("crewFem", "cardiganFem", "cardiganFem")
    build_trousers_fem()
    build_bare_legs(rig)
    build_skirt(rig)
    build_shorts()
    build_hair_bob()
    build_hair_ponytail()
    build_hair_longwave()
    build_hair_buns()
    build_hair_curls()

    validate_all(rig)
    bpy.ops.wm.save_mainfile()
    print("Saved updated art/avatar/student.blend successfully.")


if __name__ == "__main__":
    main()
