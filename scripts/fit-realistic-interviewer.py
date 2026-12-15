"""Run the genuine FaceBuilder fitting workflow after explicit local trial/license consent.

blender --background --factory-startup --python scripts/fit-realistic-interviewer.py -- male v1

The official add-on/Core stay unmodified in ignored data/avatar-source/keentools.
This produces a head prototype; it does not claim a finished runtime character.
"""
import sys
from pathlib import Path
import bpy
import addon_utils

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
args = sys.argv[sys.argv.index('--')+1:]
person = args[0]
version = args[1] if len(args)>1 else 'v1'
if person not in ('male','female') or not version.replace('-','').isalnum():
    raise ValueError('Expected male|female and an alphanumeric output version')
TOOL = ROOT/'data/avatar-source/keentools'
consent = TOOL/'preflight.json'
if not consent.exists():
    raise RuntimeError('Run the normal licensed/trial preflight after user consent first.')
import json
approved = json.loads(consent.read_text(encoding='utf-8'))
if not (approved.get('userAcceptedEula') and approved.get('userAuthorizedTrial')):
    raise RuntimeError('No recorded user authorization for license acceptance and trial.')
sys.path.insert(0,str(TOOL/'installed-addon'))
addon_utils.enable('keentools',default_set=True,persistent=False)
bpy.context.preferences.addons['keentools'].preferences.license_accepted=True
sys.path.insert(0,str(ROOT/'scripts'))
import facebuilder_fitting_helpers as fitting
source=ROOT/'design/avatar-concepts/2026-10-25'
images=[source/f'{person}-v1.png',source/f'{person}-three-quarter-v1.png']
report=fitting.build_head(name='ShenYan' if person=='male' else 'LinZhi',images=images,
    output_dir=source/'modeling'/f'{person}-head-{version}',texture_size=2048)
print('FIT_COMPLETE',report['status'],report['vertices'],len(report['expressions']),flush=True)
