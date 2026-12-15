"""Prepare reviewable Blender reference projects, without installing or activating add-ons.

Run with the project's portable Blender 4.4.3:
blender --background --factory-startup --python scripts/prepare-realistic-avatar-references.py

This stage creates image references and cameras, NOT a reconstructed 3D person.
The approved portraits are unchanged. Face fitting requires a separate licensed tool.
"""
import bpy
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'design/avatar-concepts/2026-10-25'
DEST = SOURCE / 'modeling'
DEST.mkdir(parents=True, exist_ok=True)

for person in ('male', 'female'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene['pipeline_stage'] = 'REFERENCES_ONLY'
    scene['identity_status'] = 'User approved the original portrait; derived views are modeling references.'
    scene['next_step'] = 'Fit actual head geometry, inspect likeness, then texture and facial rig. No model has been reconstructed here.'
    collection = bpy.data.collections.new('APPROVED_CHARACTER_REFERENCES')
    scene.collection.children.link(collection)

    # Gallery with packed sources. No pixels are altered or resampled.
    entries = [('approved-front', f'{person}-v1.png', -1.9),
               ('three-quarter', f'{person}-three-quarter-v1.png', 0),
               ('three-view-sheet', f'{person}-three-view-v1.png', 2.6)]
    for label, filename, x in entries:
        image = bpy.data.images.load(str(SOURCE / filename), check_existing=True)
        image.pack()
        obj = bpy.data.objects.new(label, None)
        obj.empty_display_type = 'IMAGE'
        obj.data = image
        obj.empty_display_size = 2.4 if label != 'three-view-sheet' else 3.8
        obj.color[3] = 1
        obj.location = (x, 0, 1.5)
        obj.rotation_euler = (math.pi / 2, 0, 0)
        obj['purpose'] = 'Modeling reference only; not a mesh or runtime avatar.'
        collection.objects.link(obj)

    cam_data = bpy.data.cameras.new('Reference review camera')
    camera = bpy.data.objects.new('Reference review camera', cam_data)
    scene.collection.objects.link(camera)
    camera.location = (1.0, -8, 1.5)
    camera.rotation_euler = (math.pi / 2, 0, 0)
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 9.5
    scene.camera = camera
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 800
    scene.render.resolution_percentage = 100
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_perspective = 'CAMERA'
                area.spaces.active.overlay.show_floor = False
    bpy.ops.wm.save_as_mainfile(filepath=str(DEST / f'{person}-references.blend'))

manifest = {
    'stage': 'REFERENCES_ONLY',
    'runtimeChanged': False,
    'reconstructedMeshCount': 0,
    'toolRequirement': 'FaceBuilder + matching KeenTools Core, with user-accepted license and an active trial or license.',
    'licenseAccepted': False,
    'trialStarted': False,
    'characters': [
        {'id': person,
         'approvedPortrait': f'../{person}-v1.png',
         'threeViewSheet': f'../{person}-three-view-v1.png',
         'threeQuarter': f'../{person}-three-quarter-v1.png',
         'blenderReferenceProject': f'{person}-references.blend'}
        for person in ('male', 'female')
    ],
    'qualityGates': [
        'Match the approved face from the front and profile; check generated-view consistency.',
        'Inspect the actual mesh in an untextured turntable, without image planes.',
        'Check eyelids, eye sockets, teeth, lips and neck at extreme expressions.',
        'Render a short speaking sample before replacing application assets.',
        'Export and validate real mesh, skin weights and facial morphs in GLB.'
    ]
}
(DEST / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print('Prepared two packed Blender reference projects; no face mesh or license activation performed.')
