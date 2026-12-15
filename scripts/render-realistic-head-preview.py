"""Render the actual fitted geometry, never the reference image planes.

Open a fitted-head.blend with Blender and pass -- person output_folder.
Produces textured and clay views for honest likeness/geometry review.
"""
import bpy,sys,math
from pathlib import Path
from mathutils import Vector
person,out=sys.argv[sys.argv.index('--')+1:]
out=Path(out).resolve();out.mkdir(parents=True,exist_ok=True)
head=next(o for o in bpy.data.objects if o.type=='MESH' and o.data.shape_keys)
for o in bpy.data.objects:
    if o!=head:o.hide_render=True
scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE_NEXT'
scene.render.resolution_x=800;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
world=bpy.data.worlds.new('Neutral studio');world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.19,.21,.23,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.5;scene.world=world
scene.view_settings.view_transform='AgX'
def light(name,loc,power,size):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size
    o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=loc
    o.rotation_euler=(Vector((0,0,0))-o.location).to_track_quat('-Z','Y').to_euler()
light('Soft key',(-4,-5,5),550,5);light('Fill',(4,-3,1),250,5);light('Rim',(2,3,4),650,3)
d=bpy.data.cameras.new('Geometry review');cam=bpy.data.objects.new('Geometry review',d);scene.collection.objects.link(cam);scene.camera=cam
d.type='ORTHO';d.ortho_scale=3.3
clay=bpy.data.materials.new('Untextured clay');clay.diffuse_color=(.45,.47,.48,1);clay.use_nodes=True;clay.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.45,.47,.48,1);clay.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.8
original=list(head.data.materials)
for mode,angle in [('front',0),('quarter',35),('profile',90),('clay-quarter',35)]:
    a=math.radians(angle);cam.location=(math.sin(a)*7,-math.cos(a)*7,.12)
    cam.rotation_euler=(Vector((0,-.1,-.1))-cam.location).to_track_quat('-Z','Y').to_euler()
    if mode.startswith('clay'):head.data.materials.clear();head.data.materials.append(clay)
    scene.render.filepath=str(out/f'{person}-{mode}.png');bpy.ops.render.render(write_still=True)
head.data.materials.clear()
for mat in original:head.data.materials.append(mat)
print('Rendered real mesh views:',out)
