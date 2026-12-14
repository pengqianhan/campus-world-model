"""Run Blender on art/avatar/student.blend from the repository root with --python scripts/avatar/export.py."""
import json
import pathlib
import struct

import bpy

root = pathlib.Path.cwd()
source = (root / 'public/models/walker.glb').read_bytes()
json_size = struct.unpack_from('<I', source, 12)[0]
doc = json.loads(source[20:20 + json_size])
original = source[28 + json_size:]
data = bytearray()
old_views = doc['bufferViews']
old_accessors = doc['accessors']
doc['bufferViews'] = []
doc['accessors'] = []


def view(raw):
    data.extend(bytes(-len(data) % 4))
    index = len(doc['bufferViews'])
    doc['bufferViews'].append(dict(buffer=0, byteOffset=len(data), byteLength=len(raw)))
    data.extend(raw)
    return index


def accessor(rows, fmt, component, kind, *, bounds=False, normalized=False):
    pack = struct.Struct('<' + fmt)
    entry = dict(bufferView=view(b''.join(pack.pack(*row) for row in rows)),
                 componentType=component, count=len(rows), type=kind)
    if bounds:
        entry.update(min=list(map(min, zip(*rows))), max=list(map(max, zip(*rows))))
    if normalized:
        entry['normalized'] = True
    doc['accessors'].append(entry)
    return len(doc['accessors']) - 1


# Retain the exact clip tracks and inverse bind matrices. Drop the source body's buffers.
copied = {}
def keep(i):
    if i not in copied:
        a = old_accessors[i].copy()
        v = old_views[a['bufferView']]
        start = v.get('byteOffset', 0)
        a['bufferView'] = view(original[start:start + v['byteLength']])
        copied[i] = len(doc['accessors'])
        doc['accessors'].append(a)
    return copied[i]


skin = doc['skins'][0]
skin['inverseBindMatrices'] = keep(skin['inverseBindMatrices'])
for animation in doc['animations']:
    for sampler in animation['samplers']:
        for k in ('input', 'output'):
            sampler[k] = keep(sampler[k])
bones = [doc['nodes'][i]['name'] for i in skin['joints']]
rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
slots = ['skin', 'hair', 'top', 'bottom', 'shoes', 'pack', 'eye', 'sole', 'vest', 'paper']
old_node = next(i for i,n in enumerate(doc['nodes']) if 'mesh' in n)
template = doc['nodes'][old_node].copy()
parent = next(n for n in doc['nodes'] if old_node in n.get('children', []))
doc['meshes'] = []
atlas = bpy.data.images['StudentAtlas']
doc['images'] = [dict(bufferView=view(atlas.packed_file.data), mimeType='image/jpeg')]
doc['textures'] = [dict(source=0)]
doc['materials'] = [dict(name='Student', pbrMetallicRoughness=dict(
    baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=.9))]
for obj in sorted((o for o in bpy.context.scene.objects if o.get('avatar_part')), key=lambda o:o.name):
    mesh = obj.data
    mesh.calc_loop_triangles()
    transform = rig.matrix_world.inverted() @ obj.matrix_world
    normal_matrix = transform.to_3x3().inverted().transposed()
    positions, normals, joints, weights, uv, indices = [], [], [], [], [], []
    textured = 'palette_slot' in obj
    default_palette = slots.index(obj.get('palette_slot') or mesh.materials[0].name)
    vertices = {}
    palette_uv = []
    for tri in mesh.loop_triangles:
        if textured or not mesh.materials:
            tri_palette = default_palette
        else:
            mat = mesh.materials[tri.material_index]
            tri_palette = slots.index(mat.name) if mat and mat.name in slots else default_palette
        for loop_index in tri.loops:
            vertex = mesh.loops[loop_index].vertex_index
            if textured:
                u, v = mesh.uv_layers.active.data[loop_index].uv
                coords = (u, 1 - v)
            else:
                coords = ((tri_palette + .5) / len(slots), .96875)
            key = (vertex, coords, tri_palette)
            indices.append((vertices.setdefault(key, len(vertices)),))
    for vertex, coords, tri_palette in vertices:
        v = mesh.vertices[vertex]
        p = transform @ v.co
        n = (normal_matrix @ v.normal).normalized()
        positions.append((p.x, p.z, -p.y))
        normals.append((n.x, n.z, -n.y))
        uv.append(coords)
        palette_uv.append(((tri_palette + .5) / len(slots), .5))
        groups = sorted(((bones.index(obj.vertex_groups[g.group].name), g.weight)
                         for g in v.groups if g.weight > 0), key=lambda it:-it[1])[:4]
        if not groups:
            raise ValueError(f'Unweighted vertex in {obj.name}')
        groups += [(0, 0)] * (4 - len(groups))
        total = sum(w for _,w in groups)
        packed = [round(255*w/total) for _,w in groups]
        packed[0] += 255 - sum(packed)
        joints.append(tuple(i for i,_ in groups))
        weights.append(packed)
    attrs = dict(POSITION=accessor(positions,'3f',5126,'VEC3',bounds=True),
                 NORMAL=accessor(normals,'3f',5126,'VEC3'),
                 JOINTS_0=accessor(joints,'4B',5121,'VEC4'),
                 WEIGHTS_0=accessor(weights,'4B',5121,'VEC4',normalized=True),
                 TEXCOORD_0=accessor(uv,'2f',5126,'VEC2'),
                 TEXCOORD_1=accessor(palette_uv,'2f',5126,'VEC2'))
    index = len(doc['meshes'])
    doc['meshes'].append(dict(name=obj.name, primitives=[dict(material=0,attributes=attrs,indices=accessor(indices,'H',5123,'SCALAR'))]))
    node = dict(template, name=obj.name, mesh=index, extras=dict(avatarPart=obj.name))
    if index == 0:
        doc['nodes'][old_node] = node
    else:
        parent['children'].append(len(doc['nodes']))
        doc['nodes'].append(node)
data.extend(bytes(-len(data) % 4))
doc['buffers'] = [dict(byteLength=len(data))]
header = json.dumps(doc,separators=(',',':')).encode()
header += b' ' * (-len(header) % 4)
out = struct.pack('<4s4I',b'glTF',2,28+len(header)+len(data),len(header),0x4e4f534a)
(root/'public/models/student.glb').write_bytes(out+header+struct.pack('<I4s',len(data),b'BIN\0')+data)
