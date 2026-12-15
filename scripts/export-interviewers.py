"""Offline Blender export (Rain 4.1.1 / Snow 4.4.3). Rain/Snow CC-BY; see public/avatars/ATTRIBUTION.md.

blender --background --disable-autoexec source.blend --python this.py -- lin|lu|shen
The downloaded source and Blender are build tools, never application dependencies.
"""
import bpy, bmesh, sys, math, json, tempfile
from pathlib import Path
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'frontend/public/avatars'
OUT.mkdir(parents=True, exist_ok=True)
BUILD_TMP=ROOT/'data/avatar-source/export-temp';BUILD_TMP.mkdir(parents=True,exist_ok=True);tempfile.tempdir=str(BUILD_TMP)
ID = sys.argv[sys.argv.index('--') + 1]
MALE = ID == 'shen'
RIG = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o.name.startswith('RIG-'))
SOURCE = Path(bpy.data.filepath).parent

def update():
    RIG.update_tag()
    bpy.context.view_layer.update()

def rotate(name, angles):
    b = RIG.pose.bones.get(name)
    if b:
        b.rotation_mode = 'XYZ'
        b.rotation_euler = tuple(math.radians(v) for v in angles)

# Bake the official rig in a relaxed seated pose; retain its continuous anatomy.
props = RIG.pose.bones.get('Properties_IKFK') or RIG.pose.bones.get('Properties')
if props:
    for k in ('ik_arm_left', 'ik_arm_right', 'ik_leg_left', 'ik_leg_right'):
        if k in props: props[k] = 0.
    for k in ('ik_left_upperarm','ik_right_upperarm','ik_left_thigh','ik_right_thigh'):
        if k in props:props[k]=0.
for side in ('L', 'R'):
    rotate('FK-Thigh.' + side, (-82, 0, 0))
    rotate(('FK-Knee.' if MALE else 'FK-Shin.') + side, (86, 0, 0))
update()
for side, sign in (('L', 1), ('R', -1)):
    # Aim FK arm controls in world space instead of assuming mirrored Euler axes.
    for name, target in [('FK-UpperArm' if MALE else 'FK-Upperarm', (sign * (.28 if MALE else .22), -.035, 1.105 if MALE else 1.035)), ('FK-Forearm', (sign * .095, -.29, 1.075 if MALE else 1.015))]:
        b = RIG.pose.bones.get(name + '.' + side)
        if not b: continue
        head = b.head.copy()
        direction = Vector(target) - head
        q = b.y_axis.rotation_difference(direction.normalized())
        b.matrix = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ b.matrix.to_3x3().to_4x4()
        update()
    for digit in ('Index', 'Middle', 'Ring', 'Pinky'):
        for segment in (1, 2, 3): rotate(f'FK-{digit}{segment}.{side}', (0, 0, 7))
update()

if MALE:
    eye=bpy.data.objects.get('GEO-snow-eyes')
    if eye:eye.hide_viewport=False;eye.hide_set(False)
source_meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('GEO-') and (o.visible_get() or o.name=='GEO-snow-eyes') and not o.hide_render and not any(s in o.name for s in ('_helper','_deformer'))]
source_meshes = [o for o in source_meshes if not any(s in o.name for s in ('cornea', 'eye_dots', 'scarf'))]
if ID == 'lin': source_meshes = [o for o in source_meshes if not any(s in o.name for s in ('ponytail', 'hairband'))]
if ID == 'lu': source_meshes = [o for o in source_meshes if not any(s in o.name for s in ('hair_strand','hairband'))]
for o in source_meshes:
    for m in o.modifiers:
        if m.type == 'SUBSURF': m.levels = 1; m.render_levels = 1

# Facial expressions are evaluated through source geometry and baked as glTF morphs.
for o in source_meshes:
    if o.data.shape_keys and o.data.shape_keys.animation_data:
        for driver in o.data.shape_keys.animation_data.drivers: driver.mute = True
base_values = {o.name: {k.name: k.value for k in o.data.shape_keys.key_blocks} for o in source_meshes if o.data.shape_keys}
def expression(kind):
    for o in source_meshes:
        if o.data.shape_keys:
            for k in o.data.shape_keys.key_blocks:
                k.value = base_values[o.name][k.name]
                if kind == 'blink' and k.name in ('EyelidsClose.L', 'EyelidsClose.R'): k.value = 1
                if kind == 'smile' and k.name in ('Smile.L', 'Smile.R'): k.value = .65
    jaw = RIG.pose.bones.get('Jaw' if MALE else 'MSTR-Jaw')
    if jaw:
        jaw.rotation_mode = 'XYZ'; jaw.rotation_euler.x = .19 if kind == 'mouth' else 0
    for side in ('L','R'):
        for name,y in [('MSTR-Eyelid_Upper' if MALE else 'MSTR-Eyering_Upper',-.029 if MALE else -.04),('MSTR-Eyelid_Lower' if MALE else 'MSTR-Eyering_Lower',.009 if MALE else .013)]:
            b=RIG.pose.bones.get(name+'.'+side)
            if b:b.location.y=y if kind=='blink' else 0
        b=RIG.pose.bones.get('ACT-Lips_Corner.'+side)
        if b:b.location.z=.006 if kind=='smile' else 0
    update()

def evaluated(o):
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    mesh.transform(o.matrix_world)
    return mesh

expression('basis')
baked = {}
for o in source_meshes:
    mesh = evaluated(o)
    mesh.name = 'avatar_' + o.name.removeprefix('GEO-')
    # RNA views shift after a removal; keep names rather than stale layer pointers.
    for name in [a.name for a in mesh.color_attributes]: mesh.color_attributes.remove(mesh.color_attributes[name])
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.collection.objects.link(obj)
    baked[o.name] = obj
for kind in ('blink', 'mouth', 'smile'):
    expression(kind)
    for o in source_meshes:
        mesh = evaluated(o); dest = baked[o.name]
        changed = len(mesh.vertices) == len(dest.data.vertices) and any((a.co - b.co).length > .00001 for a, b in zip(mesh.vertices, dest.data.vertices))
        if changed:
            if not dest.data.shape_keys: dest.shape_key_add(name='Basis')
            key = dest.shape_key_add(name='avatar_' + kind)
            for a, b in zip(key.data, mesh.vertices): a.co = b.co
        bpy.data.meshes.remove(mesh)
expression('basis')

def material(name, color, rough=.6, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = rough
    if image:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(image), check_existing=True)
        limit=3072 if 'atlas' in str(image) else 1024
        if max(t.image.size) > limit:
            w,h=t.image.size;factor=limit/max(w,h);t.image.scale(int(w*factor),int(h*factor))
        t.image.pack(); m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return m

skin = material('Skin', (.27, .16, .085), .65)
face_texture = ROOT/'data/avatar-source/snow-atlas.png' if MALE else next(SOURCE.rglob('*body_diffuse.1003.png'), None)
face = material('Face', (.57, .34, .22), .6, face_texture)
eyes_texture = next(SOURCE.rglob('*eyes_diffuse.png' if MALE else '*eyes.png'), None)
eyes = material('Eyes', (.97, .97, .97), .25, eyes_texture)
hair = material('Hair', (.012, .008, .007) if ID == 'lu' else (.025, .012, .008), .62)
cloth = material('Workwear', (.62, .7, .67) if ID == 'lin' else (.025, .05, .085) if MALE else (.08, .12, .18), .85)
shirt = material('Shirt', (.91, .89, .82), .8)
trousers = material('Trousers', (.045, .065, .085), .85)
teeth = material('Teeth', (.88, .86, .8), .4)
mouth_mat = material('Mouth', (.26, .05, .035), .7)
for name, o in baked.items():
    old = [m.name.lower() if m else 'empty' for m in o.data.materials]
    o.data.materials.clear()
    for n in old:
        m = hair if any(s in n for s in ('hair', 'eyebrow', 'eyelash')) else eyes if 'eyes' in n else face if 'head' in name or (MALE and name.endswith('-body')) else skin if any(s in n for s in ('body','hands')) or name.endswith('-body') else teeth if 'teeth' in n else mouth_mat if any(s in n for s in ('gums','tongue')) else cloth if any(s in n for s in ('top','shirt','jacket')) or name.endswith('-shirt') else trousers
        o.data.materials.append(m)
    if not old: o.data.materials.append(cloth)
    # Head UVs use source UDIM 1003; ship only this face tile.
    if MALE and ('head' in name or name.endswith('-body')):
        for uv in o.data.uv_layers:
            if uv.name=='UVMap':
                for d in uv.data:d.uv.x/=3
    elif 'head' in name:
        for uv in o.data.uv_layers:
            for d in uv.data: d.uv.x %= 1; d.uv.y %= 1
    # Distinct female facial proportions, shared eye positions and jaw cohesion.
    if ID == 'lu' and any(s in name for s in ('head', 'eyebrow','eyelash','eyes','gums','tongue')):
        def contour(co):
            co.x *= .92; co.z = 1.47 + (co.z-1.47)*1.05
            if 'head' in name and abs(co.x)<.026 and 1.43<co.z<1.50 and co.y<-.12: co.y += .006
        if o.data.shape_keys:
            for k in o.data.shape_keys.key_blocks:
                for v in k.data: contour(v.co)
        else:
            for v in o.data.vertices: contour(v.co)
    if ID == 'lin' and 'hair_main' in name:
        for v in o.data.vertices:
            if v.co.z < 1.48 and v.co.y > .03: v.co.z += .015

# Lu's original ponytail is reshaped into a long, loose silhouette behind the shoulders.
if ID == 'lu':
    for name,o in baked.items():
        if 'hair_ponytail' in name:
            for v in o.data.vertices:
                x,y,z=v.co;v.co=(x*1.9,.12+(z-1.5)*.65,1.52-(y-.07)*1.38)

# Fitted sleeves reuse the original arm surface and deform weights, with real cuff edges.
for src in source_meshes:
    if MALE or not src.name.endswith('-body'): continue
    original = baked[src.name]
    arm_groups = {g.index for g in src.vertex_groups if any(s in g.name for s in ('Upperarm','Forearm'))}
    keep = set()
    for p in original.data.polygons:
        weight=sum(sum(g.weight for g in original.data.vertices[i].groups if g.group in arm_groups) for i in p.vertices)/len(p.vertices)
        c=sum((original.data.vertices[i].co for i in p.vertices),Vector())/len(p.vertices)
        if weight>.025 or (1.07<c.z<1.30 and abs(c.x)>.065): keep.add(p.index)
    if not keep: continue
    mesh=original.data.copy();bm=bmesh.new();bm.from_mesh(mesh);bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index not in keep],context='FACES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bm.normal_update()
    for v in bm.verts:v.co+=v.normal*.0035
    bm.to_mesh(mesh);bm.free();mesh.materials.clear();mesh.materials.append(cloth)
    for p in mesh.polygons:p.material_index=0
    o=bpy.data.objects.new('FittedSleeves',mesh);bpy.context.collection.objects.link(o);baked['sleeves']=o
    bpy.context.view_layer.objects.active=o;s=o.modifiers.new('Cloth edge','SOLIDIFY');s.thickness=.002;bpy.ops.object.modifier_apply(modifier=s.name)

# Tailored lapels follow the shirt front; rounded edges avoid flat pasted polygons.
if not MALE:
    top=next(o for name,o in baked.items() if name.endswith('-top'))
    for sign in (-1, 1):
        verts = [(sign*x, y, z) for x,y,z in [(.045,-.092,1.318),(.097,-.09,1.27),(.075,-.111,1.215),(.021,-.12,1.12),(.026,-.108,1.26)]]
        mesh = bpy.data.meshes.new('Lapel'); mesh.from_pydata(verts, [], [(0,1,2,3,4)]); mesh.materials.append(shirt if ID == 'lin' else cloth)
        o = bpy.data.objects.new('Lapel', mesh); bpy.context.collection.objects.link(o); baked['lapel'+str(sign)] = o
        bpy.context.view_layer.objects.active=o
        sub=o.modifiers.new('Fabric surface','SUBSURF');sub.subdivision_type='SIMPLE';sub.levels=3;bpy.ops.object.modifier_apply(modifier=sub.name)
        for v in o.data.vertices:
            hit,point,normal,index=top.ray_cast(Vector((v.co.x,-1,v.co.z)),Vector((0,1,0)))
            if hit:v.co.y=point.y-.004
        s = o.modifiers.new('Fabric thickness','SOLIDIFY'); s.thickness = .002
        b = o.modifiers.new('Tailored edge','BEVEL'); b.width = .004; b.segments = 3
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=mod.name)
else:
    # A compact collar makes Snow's original V-neck into a tailored interview shirt.
    for sign in (-1,1):
        mesh=bpy.data.meshes.new('ShirtCollar');mesh.from_pydata([(sign*x,y,z) for x,y,z in [(.025,-.065,1.425),(.105,-.065,1.375),(.075,-.135,1.315),(.024,-.115,1.365)]],[],[(0,1,2,3)]);mesh.materials.append(cloth)
        o=bpy.data.objects.new('ShirtCollar',mesh);bpy.context.collection.objects.link(o);baked['collar'+str(sign)]=o
        bpy.context.view_layer.objects.active=o;s=o.modifiers.new('Collar edge','SOLIDIFY');s.thickness=.003;bpy.ops.object.modifier_apply(modifier=s.name)

# Only baked geometry survives. A compact skin provides continuous shoulder/neck motion.
head_z=RIG.pose.bones['FK-Head'].head.z;offset=head_z-1.3921
for o in list(bpy.data.objects):
    if o not in baked.values(): bpy.data.objects.remove(o, do_unlink=True)
arm = bpy.data.armatures.new('InterviewerSkeleton'); rig = bpy.data.objects.new('InterviewerSkeleton',arm); bpy.context.collection.objects.link(rig); bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
root=arm.edit_bones.new('avatar_root');root.head=(0,0,.8);root.tail=(0,0,.94)
chest=arm.edit_bones.new('avatar_chest');chest.head=(0,0,1.05+offset);chest.tail=(0,0,1.34+offset);chest.parent=root
head=arm.edit_bones.new('avatar_head');head.head=(0,-.015,head_z);head.tail=(0,-.015,head_z+.23);head.parent=chest
bpy.ops.object.mode_set(mode='OBJECT')
for name,o in baked.items():
    groups={n:o.vertex_groups.new(name=n) for n in ('avatar_root','avatar_chest','avatar_head')}
    for v in o.data.vertices:
        z=v.co.z-offset
        head_weight=1 if any(s in name for s in ('head','eye','hair','gums','tongue')) else min(1,max(0,(z-1.32)/.085))
        chest_weight=(1-head_weight)*min(1,max(0,(z-.95)/.12))
        for n,w in [('avatar_head',head_weight),('avatar_chest',chest_weight),('avatar_root',1-head_weight-chest_weight)]:
            if w>.0001:groups[n].add([v.index],w,'REPLACE')
    mod=o.modifiers.new('Skeleton','ARMATURE');mod.object=rig;o.parent=rig
    for p in o.data.polygons:p.use_smooth=True

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=str(OUT/(ID+'.glb')),export_format='GLB',use_selection=True,export_animations=False,export_morph=True,export_skins=True,export_yup=True,export_extras=True,export_all_influences=False)

# Portraits render the actual exported character geometry with matching soft studio light.
scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE_NEXT' if bpy.app.version>=(4,2,0) else 'BLENDER_EEVEE';scene.render.film_transparent=True
if hasattr(scene.eevee,'taa_render_samples'):scene.eevee.taa_render_samples=64
world=bpy.data.worlds.new('Portrait studio');world.use_nodes=True;world.node_tree.nodes.get('Background').inputs[0].default_value=(.8,.88,.9,1);world.node_tree.nodes.get('Background').inputs[1].default_value=.3;scene.world=world
scene.view_settings.view_transform='AgX';scene.view_settings.exposure=0;scene.view_settings.look='AgX - Medium High Contrast'
def light(name,loc,power,size):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.size=size;o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,1.35))-o.location).to_track_quat('-Z','Y').to_euler()
light('key',(-2,-3,4),220,3);light('fill',(2,-2,2),90,3);light('rim',(1,2,3),300,2)
d=bpy.data.cameras.new('Portrait');cam=bpy.data.objects.new('Portrait',d);scene.collection.objects.link(cam);cam.location=(.07,-3.2,1.5+offset);cam.rotation_euler=(Vector((0,-.015,1.34+offset))-cam.location).to_track_quat('-Z','Y').to_euler();d.type='ORTHO';d.ortho_scale=.86 if not MALE else 1;scene.camera=cam
scene.render.resolution_x=700;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.filepath=str(OUT/(ID+'.png'));bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'data/avatar-source'/('export-'+ID+'.blend')))
print('EXPORTED',ID, sum(len(o.data.polygons) for o in baked.values()),'faces')
