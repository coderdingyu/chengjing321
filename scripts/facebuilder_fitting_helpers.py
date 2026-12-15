"""Fit an actual FaceBuilder head from local portrait views inside Blender.

Requires the official KeenTools add-on to be registered, its matching Core to be
installed, and a valid FaceBuilder license/trial. This script neither installs
nor activates software and does not alter the add-on or its license checks.

The functions follow the official 2026.3.1 add-on implementation in
facebuilder/head.py, facebuilder/pick_operator.py, utils/materials.py and
utils/blendshapes.py. They omit only viewport/undo interactions, allowing a
licensed Blender background process to perform the same fitting operations.

Example (after a separate bootstrap registers the official add-on)::

    import facebuilder_fitting_helpers as fitting
    report = fitting.build_head(
        name="ShenYan", images=[front_png, three_quarter_png, profile_png],
        output_dir=local_output_dir, texture_size=2048,
    )

Command line arguments follow Blender's ``--`` separator. All source images
must show ONE person and ONE view, with neutral expression and consistent
lighting. A three-view contact sheet must be cropped into separate images first.
The result is a fitted HEAD, not a completed hair/body/clothing avatar.
"""

from __future__ import annotations

import argparse
from importlib import import_module
import json
from pathlib import Path
import sys
import traceback
from types import SimpleNamespace
from typing import Any, Iterable


OFFICIAL_SOURCE = "https://github.com/KeenTools/keentools-blender/tree/dev/keentools"


def _api(addon_module: str = "keentools") -> SimpleNamespace:
    """Import the installed, registered add-on; never register/activate it here."""
    import bpy

    def module(suffix: str) -> Any:
        return import_module(f"{addon_module}.{suffix}")

    config = module("addon_config")
    settings = config.fb_settings()
    if settings is None:
        raise RuntimeError("KeenTools must be registered in this Blender process first.")
    return SimpleNamespace(
        bpy=bpy,
        settings=settings,
        loader=module("facebuilder.fbloader").FBLoader,
        head_operator=module("facebuilder.head").MESH_OT_FBAddHead,
        attrs=module("utils.attrs"),
        images=module("utils.images"),
        coords=module("utils.coords"),
        focal=module("utils.focal_length"),
        materials=module("utils.materials"),
        blendshapes=module("utils.blendshapes"),
    )


def create_head(name: str, *, addon_module: str = "keentools") -> tuple[int, Any]:
    """Create and register a normal FaceBuilder head without opening UI panels."""
    api = _api(addon_module)
    settings, loader = api.settings, api.loader
    settings.fix_heads()
    obj = api.head_operator.new_head()
    obj.name = name
    obj.data.name = f"{name}_FaceBuilderMesh"
    api.attrs.add_to_fb_collection(obj)
    loader.set_keentools_attributes(obj)
    head = settings.heads.add()
    head.headobj = obj
    head.reset_sensor_size()
    headnum = settings.get_last_headnum()
    settings.current_headnum = headnum
    loader.save_fb_serial_and_image_pathes(headnum)
    # A neutral output is necessary for the corresponding FACS expressions.
    head.use_emotions = False
    head.set_neutral_expression_view()
    return headnum, head


def _persist(api: SimpleNamespace, headnum: int) -> None:
    api.loader.update_all_camera_positions(headnum)
    api.loader.update_all_camera_focals(headnum)
    api.loader.save_fb_serial_and_image_pathes(headnum)
    api.bpy.context.view_layer.update()


def _load_head(api: SimpleNamespace, headnum: int) -> Any:
    """FaceBuilder keeps one global builder; always restore the intended head."""
    api.settings.current_headnum = headnum
    head = api.settings.get_head(headnum)
    if head is None or not api.loader.load_model(headnum):
        raise RuntimeError(f"Cannot restore FaceBuilder head {headnum} from its saved state.")
    return head


def fit_view(
    headnum: int,
    image_path: str | Path,
    *,
    focal_mm: float = 85.0,
    estimate_focal: bool = False,
    face_index: int | None = None,
    addon_module: str = "keentools",
) -> dict[str, Any]:
    """Add a local view and run FaceBuilder's genuine face pose/pin fitting.

    UnlicensedException and other Core errors propagate normally. In particular,
    no default/template mesh is presented as a successful fit on failure.
    """
    path = Path(image_path).resolve(strict=True)
    api = _api(addon_module)
    settings, loader = api.settings, api.loader
    head = _load_head(api, headnum)
    camera = loader.add_new_camera_with_image(headnum, str(path))
    camnum = len(head.cameras) - 1
    camera.focal = focal_mm
    camera.auto_focal_estimation = estimate_focal
    camera.update_image_size()
    fb = loader.get_builder()
    kid = camera.get_keyframe()
    rgba = api.images.load_rgba(camera)
    if rgba is None:
        raise RuntimeError(f"Cannot read portrait pixels: {path}")
    fb.set_use_emotions(head.should_use_emotions())
    faces = list(fb.detect_faces(rgba, fb.pixel_aspect_ratio(kid)))
    result = {
        "camera": camnum,
        "keyframe": kid,
        "image": str(path),
        "imageSize": list(camera.get_oriented_image_size()),
        "detectedFaces": len(faces),
        "fitted": False,
    }
    if not faces:
        camera.use_in_tex_baking = False
        result["reason"] = "No face detected; view excluded from texture baking."
        loader.save_fb_serial_and_image_pathes(headnum)
        return result
    if face_index is None:
        if len(faces) != 1:
            camera.use_in_tex_baking = False
            raise ValueError(f"Expected one face in {path.name}; found {len(faces)}.")
        face_index = 0
    if not 0 <= face_index < len(faces):
        raise ValueError("face_index is outside the detected face list.")
    api.focal.configure_focal_mode_and_fixes(fb, head)
    if not fb.detect_face_pose(kid, faces[face_index]):
        camera.use_in_tex_baking = False
        result["reason"] = "FaceBuilder could not estimate a face pose."
        loader.save_fb_serial_and_image_pathes(headnum)
        return result
    fb.remove_pins(kid)
    fb.add_preset_pins_and_solve(kid)
    api.coords.update_head_mesh_non_neutral(fb, head)
    loader.update_camera_pins_count(headnum, camnum)
    result["pins"] = int(fb.pins_count(kid))
    result["fitted"] = result["pins"] > 0
    camera.use_in_tex_baking = result["fitted"]
    if camera.cam_image:
        camera.cam_image.pack()
    _persist(api, headnum)
    result["focalMm"] = float(camera.focal)
    return result


def list_pins(headnum: int, *, addon_module: str = "keentools") -> list[dict[str, Any]]:
    """Return the actual fitted pins in top-left image pixel coordinates."""
    api = _api(addon_module)
    head = _load_head(api, headnum)
    fb = api.loader.get_builder()
    result = []
    for camnum, camera in enumerate(head.cameras):
        kid = camera.get_keyframe()
        width, height = camera.get_oriented_image_size()
        pins = []
        for index in range(fb.pins_count(kid)):
            x, y = fb.pin(kid, index).img_pos
            pins.append({"index": index, "x": float(x), "y": float(height - y)})
        result.append({"camera": camnum, "width": width, "height": height, "pins": pins})
    return result


def refine_pins(
    headnum: int,
    edits: Iterable[dict[str, Any]],
    *,
    addon_module: str = "keentools",
) -> None:
    """Move existing auto-pins and solve using manually checked image landmarks.

    Each edit is {"camera": 0, "index": 3, "x": 256, "y": 300}. Coordinates
    are pixels measured from the top-left of that camera's oriented source view.
    Pin indices are obtained with list_pins; they are NOT generic landmark IDs.
    """
    api = _api(addon_module)
    settings, loader = api.settings, api.loader
    head = _load_head(api, headnum)
    fb = loader.get_builder()
    affected = set()
    for edit in edits:
        camnum, index = int(edit["camera"]), int(edit["index"])
        camera = head.get_camera(camnum)
        if camera is None:
            raise ValueError(f"No camera {camnum} on head {headnum}.")
        kid = camera.get_keyframe()
        if not 0 <= index < fb.pins_count(kid):
            raise ValueError(f"No pin {index} on camera {camnum}.")
        width, height = camera.get_oriented_image_size()
        x, y = float(edit["x"]), float(edit["y"])
        if not (0 <= x <= width and 0 <= y <= height):
            raise ValueError(f"Pin coordinates lie outside camera {camnum}.")
        fb.move_pin(kid, index, (x, height - y))
        affected.add(camnum)
    for camnum in sorted(affected):
        if not loader.solve(headnum, camnum):
            raise RuntimeError(f"FaceBuilder could not solve refined camera {camnum}.")
        loader.update_camera_pins_count(headnum, camnum)
    api.coords.update_head_mesh_non_neutral(fb, head)
    _persist(api, headnum)


def bake_texture(
    headnum: int, output_png: str | Path, *, size: int = 2048,
    addon_module: str = "keentools",
) -> str:
    """Project fitted camera images onto the actual head's UVs with official Core."""
    api = _api(addon_module)
    head = _load_head(api, headnum)
    api.settings.tex_width = size
    api.settings.tex_height = size
    api.settings.tex_auto_preview = False
    api.settings.tex_equalize_brightness = True
    api.settings.tex_equalize_colour = True
    api.settings.tex_fill_gaps = True
    api.loader.save_fb_serial_and_image_pathes(headnum)
    name = head.preview_texture_name()
    status = api.materials.bake_tex(headnum, name)
    if not status.success:
        raise RuntimeError(f"FaceBuilder texture baking failed: {status.error_message}")
    mat = api.materials.show_texture_in_mat(name, head.preview_material_name())
    api.materials.assign_material_to_object(head.headobj, mat)
    image = api.bpy.data.images.get(name)
    if image is None:
        raise RuntimeError("Texture baking did not create a Blender image.")
    path = Path(output_png).resolve()
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    return str(path)


def create_expression_shapes(headnum: int, *, addon_module: str = "keentools") -> list[str]:
    """Generate real topology-compatible KeenTools FACS shapes; require >= 51."""
    api = _api(addon_module)
    head = _load_head(api, headnum)
    head.use_emotions = False
    head.set_neutral_expression_view()
    api.coords.update_head_mesh_neutral(api.loader.get_builder(), head)
    created = api.blendshapes.create_facs_blendshapes(head.headobj, head.model_scale)
    if created < 0 or head.headobj.data.shape_keys is None:
        raise RuntimeError("Core did not provide compatible FACS expressions for this head.")
    shapes = head.headobj.data.shape_keys.key_blocks
    names = [shape.name for shape in shapes[1:]]
    if len(names) < 51:
        raise RuntimeError(f"Expected at least 51 genuine FACS expressions; got {len(names)}.")
    for shape in shapes[1:]:
        shape.value = 0.0
    return names


def export_head_glb(headnum: int, output_glb: str | Path, *, addon_module: str = "keentools") -> str:
    api = _api(addon_module)
    obj = api.settings.get_head(headnum).headobj
    for selected in tuple(api.bpy.context.selected_objects):
        selected.select_set(False)
    obj.select_set(True)
    api.bpy.context.view_layer.objects.active = obj
    options = {
        "filepath": str(Path(output_glb).resolve()),
        "export_format": "GLB", "use_selection": True,
        "export_apply": False, "export_animations": False,
        "export_morph": True, "export_morph_normal": True,
        "export_extras": False,
    }
    supported = set(api.bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    result = api.bpy.ops.export_scene.gltf(**{key: value for key, value in options.items() if key in supported})
    if "FINISHED" not in result:
        raise RuntimeError(f"Blender GLB export did not finish: {result}")
    return options["filepath"]


def build_head(
    *, name: str, images: Iterable[str | Path], output_dir: str | Path,
    texture_size: int = 2048, focal_mm: float = 85.0,
    estimate_focal: bool = False, pins_edits: Iterable[dict[str, Any]] = (),
    with_expressions: bool = True, addon_module: str = "keentools",
) -> dict[str, Any]:
    """Produce an inspectable fitted .blend, texture, GLB and honest result report."""
    paths = [Path(path).resolve(strict=True) for path in images]
    if not paths:
        raise ValueError("Provide at least a neutral frontal portrait.")
    output = Path(output_dir).resolve()
    output.mkdir(parents=True, exist_ok=True)
    protected = [output / filename for filename in ("fitted-head.blend", "head.glb", "fit-report.json")]
    if any(path.exists() for path in protected):
        raise FileExistsError("Choose a fresh output directory to preserve previous fitting results.")
    report: dict[str, Any] = {
        "name": name, "status": "started", "assetScope": "fitted-head-only",
        "sourceImplementation": OFFICIAL_SOURCE,
        "limitations": [
            "Generated views can be inconsistent; visual validation is required.",
            "This head asset does not include finished hair, eyes, body or clothing.",
            "Photo projection includes source lighting; a production PBR material needs separate work.",
        ],
        "views": [],
    }
    report_path = output / "fit-report.json"
    try:
        api = _api(addon_module)
        headnum, head = create_head(name, addon_module=addon_module)
        report["headIndex"] = headnum
        for image in paths:
            view = fit_view(headnum, image, focal_mm=focal_mm, estimate_focal=estimate_focal, addon_module=addon_module)
            report["views"].append(view)
            # Preserve genuine partial fits before moving on to baking/FACS.
            api.bpy.ops.wm.save_as_mainfile(filepath=str(output / "fitted-head.blend"))
        if not report["views"][0]["fitted"]:
            raise RuntimeError("The first frontal reference did not fit; do not use this as a completed identity.")
        if pins_edits:
            refine_pins(headnum, pins_edits, addon_module=addon_module)
        report["pins"] = list_pins(headnum, addon_module=addon_module)
        report["texture"] = bake_texture(headnum, output / "face-color.png", size=texture_size, addon_module=addon_module)
        report["expressions"] = create_expression_shapes(headnum, addon_module=addon_module) if with_expressions else []
        report["vertices"] = len(head.headobj.data.vertices)
        report["polygons"] = len(head.headobj.data.polygons)
        report["glb"] = export_head_glb(headnum, output / "head.glb", addon_module=addon_module)
        api.bpy.ops.wm.save_as_mainfile(filepath=str(output / "fitted-head.blend"))
        report["blend"] = str(output / "fitted-head.blend")
        report["status"] = "fitted-head-awaiting-visual-review"
    except Exception as error:
        report["status"] = "failed"
        report["error"] = f"{type(error).__name__}: {error}"
        report["traceback"] = traceback.format_exc()
        raise
    finally:
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True)
    parser.add_argument("--image", action="append", required=True, help="Single head view; frontal first, repeat for other views.")
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--addon-module", default="keentools")
    parser.add_argument("--texture-size", type=int, default=2048, choices=(1024, 2048, 4096))
    parser.add_argument("--focal-mm", type=float, default=85.0)
    parser.add_argument("--estimate-focal", action="store_true")
    parser.add_argument("--pins-json", help="Optional list of verified existing-pin edits in top-left image pixels.")
    parser.add_argument("--skip-expressions", action="store_true")
    args = parser.parse_args(argv)
    pins = json.loads(Path(args.pins_json).read_text(encoding="utf-8")) if args.pins_json else []
    report = build_head(
        name=args.name, images=args.image, output_dir=args.output_dir,
        texture_size=args.texture_size, focal_mm=args.focal_mm,
        estimate_focal=args.estimate_focal, pins_edits=pins,
        with_expressions=not args.skip_expressions, addon_module=args.addon_module,
    )
    print(json.dumps({key: report[key] for key in ("status", "vertices", "polygons", "glb")}, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
