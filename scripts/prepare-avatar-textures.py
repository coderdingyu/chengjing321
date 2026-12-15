"""Offline-only Pillow helper: prepare Snow UDIM atlas or export portrait WebPs.

python scripts/prepare-avatar-textures.py
python scripts/prepare-avatar-textures.py --portraits
"""
from pathlib import Path
import argparse
from PIL import Image

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--portraits', action='store_true')
args = parser.parse_args()
if args.portraits:
    for name in ('lin','shen','lu'):
        path=root/'frontend/public/avatars'/f'{name}.png'
        with Image.open(path) as image:
            image.save(path.with_suffix('.webp'),format='WEBP',quality=90,method=6)
else:
    source=root/'data/avatar-source/snow-source/Snow/textures'
    atlas=Image.new('RGB',(3072,1024))
    for tile in range(3):
        with Image.open(source/f'skin_diffuse.{1001+tile}.png') as image:
            atlas.paste(image.convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS),(tile*1024,0))
    atlas.save(root/'data/avatar-source/snow-atlas.png')
