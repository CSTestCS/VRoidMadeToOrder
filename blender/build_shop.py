"""
Builds the tailor shop (front shop + back workroom) for VRoid Made To Order.

Run headless:
    blender -b --python blender/build_shop.py -- public/assets/models/shop.glb

Coordinates: this script works in Blender space (Z up, -Y towards the street).
glTF export converts to Y up, so Blender (x, y, z) becomes game (x, z, -y).

Materials are named "M_<Name>"; the game replaces them with PBR materials built
from the Poly Haven scans in public/assets/textures. Static geometry is joined and
an ambient-occlusion lightmap is baked into a second UV set (TEXCOORD_1).
"""
import bpy, bmesh, math, sys, os

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "shop.glb")
AO_OUT = os.path.join(os.path.dirname(OUT), "shop_ao.png")
AO_RES = int(argv[1]) if len(argv) > 1 else 2048
AO_SAMPLES = int(argv[2]) if len(argv) > 2 else 96

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

MATS = {}
def mat(name, color=(0.8, 0.8, 0.8, 1), rough=0.6, metal=0.0, emit=None):
    key = "M_" + name
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = emit
        b.inputs["Emission Strength"].default_value = 3.0
    MATS[key] = m
    return m

STATIC = []      # objects to join + AO bake
DYNAMIC = []     # objects kept separate (interactive / animated / emissive)

def gpos(x, z, y):
    """game coords (x, up=y, z towards street) -> blender (x, -z, y)"""
    return (x, -z, y)

def box(name, gx, gy, gz, sx, sy, sz, material, static=True, bevel=0.0):
    """Box centred at game coords (gx, gy, gz) with game sizes (sx, sy, sz)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=gpos(gx, gz, gy))
    o = bpy.context.active_object
    o.name = name
    o.scale = (sx, sz, sy)
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = o.modifiers.new("bev", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(material)
    (STATIC if static else DYNAMIC).append(o)
    return o

def cyl(name, gx, gy, gz, r, h, material, axis="Y", static=True, verts=32, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=gpos(gx, gz, gy))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=gpos(gx, gz, gy))
    o = bpy.context.active_object
    o.name = name
    if axis == "X":
        o.rotation_euler = (0, math.pi / 2, 0)
    elif axis == "Z":
        o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.transform_apply(rotation=True)
    bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    (STATIC if static else DYNAMIC).append(o)
    return o

# (radius, height) pairs, walked from the inner bottom centre, up the inside, over the rim, down the outside
POT_PROFILE = [(0.0, 0.045), (0.2, 0.045), (0.232, 0.06), (0.262, 0.355), (0.268, 0.382), (0.285, 0.392),
               (0.298, 0.38), (0.292, 0.362), (0.279, 0.35), (0.258, 0.06), (0.24, 0.008), (0.215, 0.0), (0.0, 0.0)]

def lathe(name, gx, gy, gz, profile, material, static=True, steps=48):
    """Surface of revolution around the game Y axis from a (radius, height) profile: hollow vessels."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    bm = bmesh.new()
    rings = []
    for k in range(steps):
        a = 2 * math.pi * k / steps
        ring = []
        for (r, y) in profile:
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), y)))
        rings.append(ring)
    n = len(profile)
    for k in range(steps):
        A, B = rings[k], rings[(k + 1) % steps]
        for i in range(n - 1):
            vs = [A[i], A[i + 1], B[i + 1], B[i]]
            try:
                bm.faces.new(vs)
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o.location = gpos(gx, gz, gy)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    o.data.materials.append(material)
    (STATIC if static else DYNAMIC).append(o)
    return o

def empty(name, gx, gy, gz):
    o = bpy.data.objects.new(name, None)
    o.location = gpos(gx, gz, gy)
    scene.collection.objects.link(o)
    DYNAMIC.append(o)
    return o

def wall_with_holes(name, axis, coord, a0, a1, h, holes, material, thick=0.15):
    """A wall split into boxes around rectangular openings.
    axis 'z': wall in the x/y plane at z=coord spanning x a0..a1.
    axis 'x': wall in the z/y plane at x=coord spanning z a0..a1.
    holes: list of (b0, b1, y0, y1) along the wall."""
    pieces = []
    holes = sorted(holes)
    cur = a0
    for (b0, b1, y0, y1) in holes:
        if b0 > cur:
            pieces.append((cur, b0, 0, h))
        if y0 > 0:
            pieces.append((b0, b1, 0, y0))
        if y1 < h:
            pieces.append((b0, b1, y1, h))
        cur = b1
    if cur < a1:
        pieces.append((cur, a1, 0, h))
    for i, (p0, p1, y0, y1) in enumerate(pieces):
        c = (p0 + p1) / 2
        L = p1 - p0
        if axis == "z":
            box(f"{name}_{i}", c, (y0 + y1) / 2, coord, L, y1 - y0, thick, material)
        else:
            box(f"{name}_{i}", coord, (y0 + y1) / 2, c, thick, y1 - y0, L, material)

# ---------------------------------------------------------------- materials
M_FLOOR = mat("Floor", (0.45, 0.3, 0.18, 1), 0.5)
M_WALL = mat("Wall", (0.85, 0.8, 0.72, 1), 0.9)
M_WALLBACK = mat("WallBack", (0.7, 0.75, 0.72, 1), 0.9)
M_WAINS = mat("WoodDark", (0.2, 0.12, 0.07, 1), 0.45)
M_WOOD = mat("WoodLight", (0.55, 0.38, 0.22, 1), 0.5)
M_CEIL = mat("Ceiling", (0.92, 0.9, 0.86, 1), 0.95)
M_METAL = mat("Brass", (0.8, 0.6, 0.3, 1), 0.3, 1.0)
M_IRON = mat("Iron", (0.15, 0.15, 0.16, 1), 0.45, 1.0)
M_GLASS = mat("Glass", (0.8, 0.9, 0.95, 1), 0.05)
M_LAMP = mat("LampGlow", (1, 0.9, 0.7, 1), 0.5, 0, emit=(1, 0.85, 0.6, 1))
M_MANNE = mat("Mannequin", (0.85, 0.8, 0.72, 1), 0.4)
M_STREET = mat("Street", (0.35, 0.33, 0.3, 1), 0.85)
M_FACADE = mat("Facade", (0.6, 0.5, 0.42, 1), 0.9)
M_MIRROR = mat("Mirror", (0.95, 0.95, 0.95, 1), 0.02, 1.0)
M_CURTAIN = mat("Curtain", (0.45, 0.08, 0.1, 1), 0.85)
M_RUG = mat("Rug", (0.5, 0.15, 0.12, 1), 0.95)
M_POT = mat("Copper", (0.75, 0.42, 0.3, 1), 0.35, 1.0)
M_JAR = mat("JarGlass", (0.6, 0.75, 0.65, 1), 0.1)
M_PAPER = mat("Paper", (0.95, 0.92, 0.85, 1), 0.9)
ROLL_MATS = [mat(f"Roll{i}", (0.5, 0.5, 0.5, 1), 0.85) for i in range(8)]

H = 3.2
# ---------------------------------------------------------------- shop room  x[-4,4] z[-3,3]
box("Floor", 0, -0.05, -3, 8.6, 0.1, 12.6, M_FLOOR)
box("Ceiling", 0, H + 0.05, -3, 8.6, 0.1, 12.6, M_CEIL)
# front wall with window and door
wall_with_holes("FrontWall", "z", 3.0, -4.3, 4.3, H, [(-3.4, 0.8, 0.75, 2.55), (1.6, 2.8, 0.0, 2.35)], M_WALL)
# back wall of shop (separating workroom) with doorway
wall_with_holes("MidWall", "z", -3.0, -4.3, 4.3, H, [(2.5, 3.7, 0.0, 2.35)], M_WALL)
# side walls (shop + workroom), left x=-4.2, right x=4.2
box("LeftWall", -4.2, H / 2, -3, 0.15, H, 12.6, M_WALL)
box("RightWall", 4.2, H / 2, -3, 0.15, H, 12.6, M_WALL)
box("RearWall", 0, H / 2, -9.2, 8.6, H, 0.15, M_WALLBACK)
# wainscoting in the shop
box("WainsL", -4.1, 0.5, 0, 0.04, 1.0, 6.0, M_WAINS)
box("WainsR", 4.1, 0.5, 0, 0.04, 1.0, 6.0, M_WAINS)
box("WainsB1", -0.85, 0.5, -2.9, 6.7, 1.0, 0.04, M_WAINS)
box("WainsF1", -3.85, 0.5, 2.9, 0.9, 0.75, 0.04, M_WAINS)
# window frame + glass
box("WinSill", -1.3, 0.72, 3.0, 4.4, 0.08, 0.45, M_WAINS)
box("WinTop", -1.3, 2.58, 3.0, 4.4, 0.08, 0.3, M_WAINS)
for i, x in enumerate([-3.4, -1.3, 0.8]):
    box(f"WinMullion{i}", x, 1.65, 3.0, 0.08, 1.8, 0.2, M_WAINS)
g = box("WindowGlass", -1.3, 1.65, 3.02, 4.2, 1.8, 0.01, M_GLASS, static=False)
# door frame + door (dynamic: game can swing it)
box("DoorFrameL", 1.56, 1.17, 3.0, 0.08, 2.35, 0.25, M_WAINS)
box("DoorFrameR", 2.84, 1.17, 3.0, 0.08, 2.35, 0.25, M_WAINS)
box("DoorFrameT", 2.2, 2.38, 3.0, 1.36, 0.08, 0.25, M_WAINS)
door = box("Door", 2.2, 1.16, 3.02, 1.18, 2.3, 0.05, M_WAINS, static=False)
empty("SignAnchor", -0.6, 1.95, 2.88)
# shop counter
box("CounterBody", -0.6, 0.47, -0.9, 2.6, 0.94, 0.6, M_WAINS, bevel=0.01)
box("CounterTop", -0.6, 0.97, -0.88, 2.75, 0.05, 0.72, M_WOOD, bevel=0.01)
box("CounterPanel", -0.6, 0.5, -0.59, 2.4, 0.7, 0.02, M_WOOD)
box("Catalog", -1.3, 1.005, -0.85, 0.3, 0.025, 0.4, M_PAPER, static=False)
cyl("Register", 0.25, 1.08, -0.95, 0.12, 0.18, M_METAL, verts=16)
# fabric shelves along left wall
for s in range(4):
    y = 0.35 + s * 0.55
    box(f"Shelf{s}", -3.75, y, -0.3, 0.7, 0.04, 3.6, M_WOOD)
    for r in range(9):
        cyl(f"Roll{s}_{r}", -3.75, y + 0.14, -1.9 + r * 0.4, 0.12, 0.65, ROLL_MATS[(s * 3 + r) % 8], axis="X", verts=20)
box("ShelfSideA", -3.75, 1.1, -2.12, 0.7, 2.2, 0.04, M_WOOD)
box("ShelfSideB", -3.75, 1.1, 1.52, 0.7, 2.2, 0.04, M_WOOD)
# garment rail on the right wall
cyl("Rail", 3.7, 1.75, -0.5, 0.02, 3.2, M_METAL, axis="Z", verts=12)
cyl("RailPostA", 3.7, 0.88, -2.0, 0.025, 1.76, M_METAL, verts=12)
cyl("RailPostB", 3.7, 0.88, 1.0, 0.025, 1.76, M_METAL, verts=12)
for i in range(7):
    z = -1.7 + i * 0.42
    box(f"HangerGarment{i}", 3.7, 1.25, z, 0.42, 0.85, 0.06, ROLL_MATS[(i + 3) % 8], bevel=0.02)
# mannequins in the shop
def mannequin(prefix, gx, gz, m=M_MANNE, static=True):
    cyl(prefix + "Base", gx, 0.02, gz, 0.22, 0.04, M_IRON, static=static)
    cyl(prefix + "Pole", gx, 0.55, gz, 0.02, 1.0, M_IRON, static=static, verts=12)
    cyl(prefix + "Hips", gx, 1.1, gz, 0.17, 0.25, m, static=static, r2=0.15)
    cyl(prefix + "Torso", gx, 1.36, gz, 0.15, 0.3, m, static=static, r2=0.19)
    cyl(prefix + "Chest", gx, 1.55, gz, 0.19, 0.1, m, static=static, r2=0.08)
    cyl(prefix + "Neck", gx, 1.65, gz, 0.045, 0.12, m, static=static, verts=16)
mannequin("ManneA", 1.2, 2.2)
mannequin("ManneB", -2.6, 2.3)
box("Rug", 0.6, 0.005, 1.0, 3.2, 0.01, 2.2, M_RUG)
# pendant lamps (dynamic so the glow isn't baked dark)
for i, (x, z) in enumerate([(-1.5, -0.5), (1.5, -0.5), (0, 1.6), (0, -6.0), (-2.5, -5.0), (2.5, -5.0)]):
    cyl(f"LampCord{i}", x, H - 0.3, z, 0.006, 0.6, M_IRON, verts=6)
    cyl(f"LampShade{i}", x, H - 0.66, z, 0.22, 0.18, M_METAL, verts=24, r2=0.05)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=gpos(x, z, H - 0.76))
    bulb = bpy.context.active_object
    bulb.name = f"LampBulb{i}"
    bulb.data.materials.append(M_LAMP)
    DYNAMIC.append(bulb)
    empty(f"Light_{i}", x, H - 0.85, z)
# curtain in the doorway to the workroom (dynamic: slides open)
for i in range(6):
    o = box(f"Curtain{i}", 2.6 + i * 0.2, 1.2, -3.0, 0.2, 2.3, 0.03, M_CURTAIN, static=False)
cyl("CurtainRod", 3.1, 2.38, -3.0, 0.015, 1.4, M_METAL, axis="X", verts=10)
# ---------------------------------------------------------------- workroom x[-4,4] z[-9,-3]
cyl("Dais", 0, 0.08, -6.3, 0.85, 0.16, M_WOOD, verts=48)
cyl("DaisRim", 0, 0.165, -6.3, 0.87, 0.01, M_METAL, verts=48)
box("MirrorFrame", 0, 1.3, -9.08, 1.2, 2.2, 0.06, M_WAINS)
box("Mirror", 0, 1.3, -9.04, 1.05, 2.05, 0.01, M_MIRROR, static=False)
# cutting table
box("CutTableTop", -2.6, 0.9, -4.6, 2.2, 0.06, 1.1, M_WOOD, bevel=0.01)
for i, (dx, dz) in enumerate([(-1, -0.5), (1, -0.5), (-1, 0.5), (1, 0.5)]):
    box(f"CutLeg{i}", -2.6 + dx * 0.98, 0.43, -4.6 + dz * 0.48, 0.07, 0.86, 0.07, M_WAINS)
box("CutMat", -2.6, 0.935, -4.6, 1.9, 0.005, 0.9, mat("CutMat", (0.15, 0.35, 0.25, 1), 0.7))
# sewing machine table
box("SewTable", 2.8, 0.75, -4.4, 1.4, 0.05, 0.7, M_WOOD, bevel=0.01)
box("SewCab", 2.8, 0.37, -4.4, 1.3, 0.7, 0.6, M_WAINS)
box("SewBase", 2.8, 0.82, -4.4, 0.5, 0.08, 0.22, M_IRON, bevel=0.01)
box("SewArm", 2.6, 1.0, -4.4, 0.08, 0.3, 0.18, M_IRON, bevel=0.01)
box("SewTopArm", 2.82, 1.13, -4.4, 0.5, 0.09, 0.16, M_IRON, bevel=0.01)
box("SewHead", 3.06, 1.01, -4.4, 0.08, 0.2, 0.14, M_IRON, bevel=0.01)
cyl("SewWheel", 2.52, 1.08, -4.4, 0.07, 0.03, M_METAL, axis="X", verts=20)
# dye station
box("DyeBench", -3.0, 0.45, -8.4, 2.0, 0.9, 0.9, M_WAINS)
box("DyeBenchTop", -3.0, 0.92, -8.4, 2.1, 0.05, 1.0, mat("Stone", (0.5, 0.5, 0.5, 1), 0.6))
cyl("DyeBurner", -3.0, 0.98, -8.3, 0.25, 0.08, M_IRON, verts=24)
pot = lathe("DyePot", -3.0, 1.02, -8.3, POT_PROFILE, M_POT, static=False, steps=48)
for side in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.011, major_segments=20, minor_segments=8,
                                     location=gpos(-3.0 + side * 0.3, -8.3, 1.32), rotation=(math.pi / 2, 0, 0))
    hnd = bpy.context.active_object
    hnd.name = f"DyePotHandle{'L' if side < 0 else 'R'}"
    bpy.ops.object.shade_smooth()
    hnd.data.materials.append(M_IRON)
    DYNAMIC.append(hnd)
# liquid surface: a unit disc the game moves / scales with the fill level
bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.0, fill_type="NGON", location=gpos(-3.0, -8.3, 1.30))
liq = bpy.context.active_object
liq.name = "DyeLiquid"
liq.data.materials.append(mat("DyeLiquid", (0.3, 0.1, 0.4, 1), 0.05))
DYNAMIC.append(liq)
for i in range(10):
    cyl(f"Jar{i}", -3.9 + i * 0.2, 1.78 + (i % 2) * 0.0, -8.95, 0.07, 0.2, M_JAR, verts=16)
box("JarShelf", -3.0, 1.66, -8.95, 2.2, 0.03, 0.3, M_WOOD)
box("JarShelf2", -3.0, 2.15, -8.95, 2.2, 0.03, 0.3, M_WOOD)
for i in range(8):
    cyl(f"Jar2_{i}", -3.8 + i * 0.25, 2.26, -8.95, 0.08, 0.2, M_JAR, verts=16)
# spare mannequin and rolls stacked in the workroom
mannequin("ManneC", 3.4, -8.2)
for i in range(5):
    cyl(f"Bolt{i}", 3.6, 0.13 + i * 0.25, -6.5, 0.12, 0.9, ROLL_MATS[(i + 5) % 8], axis="X", verts=20)
# ---------------------------------------------------------------- outside
box("Street", 0, -0.06, 9, 30, 0.1, 12, M_STREET)
box("Sidewalk", 0, -0.02, 4.2, 30, 0.08, 2.4, M_STREET)
box("Facade", 0, 3, 14.5, 30, 8, 0.3, M_FACADE)
box("FrontFacade", 0, 4.4, 3.12, 30, 2.4, 0.12, M_FACADE)
box("FrontFacadeL", -9.3, 1.6, 3.12, 10, 3.2, 0.12, M_FACADE)
box("FrontFacadeR", 9.3, 1.6, 3.12, 10, 3.2, 0.12, M_FACADE)
empty("Spawn_Outside", 6.0, 0, 4.6)
empty("Path_Door_Out", 2.2, 0, 4.0)
empty("Path_Door_In", 2.2, 0, 2.2)
empty("Path_Counter", -0.4, 0, 0.0)
empty("Cam_Shop", -0.6, 1.62, -2.35)
empty("Cam_ShopTarget", 0.2, 1.25, 1.5)
empty("Dais_Center", 0, 0.16, -6.3)
empty("Dye_Center", -3.0, 1.3, -8.3)
empty("CutTable_Center", -2.6, 0.94, -4.6)

# ---------------------------------------------------------------- UVs: world-scale cube projection
def cube_uv(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=1.0, scale_to_bounds=False, correct_aspect=False)
    bpy.ops.object.mode_set(mode="OBJECT")

for o in STATIC + [d for d in DYNAMIC if d.type == "MESH"]:
    cube_uv(o)

# ---------------------------------------------------------------- join static meshes, lightmap UVs, bake AO
bpy.ops.object.select_all(action="DESELECT")
for o in STATIC:
    o.select_set(True)
bpy.context.view_layer.objects.active = STATIC[0]
bpy.ops.object.join()
static_obj = bpy.context.active_object
static_obj.name = "ShopStatic"
uv2 = static_obj.data.uv_layers.new(name="AO")
static_obj.data.uv_layers.active = uv2
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.002)
bpy.ops.object.mode_set(mode="OBJECT")

img = bpy.data.images.new("ShopAO", AO_RES, AO_RES, alpha=False)
for m in static_obj.data.materials:
    nt = m.node_tree
    n = nt.nodes.new("ShaderNodeTexImage")
    n.image = img
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "AO"
    nt.links.new(uvn.outputs["UV"], n.inputs["Vector"])
    nt.nodes.active = n
    n.select = True

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = AO_SAMPLES
scene.world = bpy.data.worlds.new("W")
scene.world.light_settings.distance = 1.2
bpy.ops.object.select_all(action="DESELECT")
static_obj.select_set(True)
bpy.context.view_layer.objects.active = static_obj
# hide dynamic objects from the bake so the door/curtain don't darken things permanently
for d in DYNAMIC:
    if d.type == "MESH" and not d.name.startswith(("Dye", "Mirror", "Catalog")):
        d.hide_render = True
print("Baking AO", AO_RES, AO_SAMPLES)
bpy.ops.object.bake(type="AO", margin=6, uv_layer="AO")
img.filepath_raw = AO_OUT
img.file_format = "PNG"
img.save()
for d in DYNAMIC:
    d.hide_render = False
# strip bake nodes so the exporter doesn't pick them up
for m in static_obj.data.materials:
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type in ("TEX_IMAGE", "UVMAP"):
            nt.nodes.remove(n)
static_obj.data.uv_layers.active = static_obj.data.uv_layers[0]
static_obj.data.uv_layers[0].active_render = True

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=False, export_apply=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT",
                          export_extras=True, export_yup=True)
print("Exported", OUT, AO_OUT)
