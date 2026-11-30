import bpy
import json
import struct
import sys
import math
import os
import runpy
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
sunroom = Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else None


def set_night_colors():
    for material in bpy.data.materials:
        tint = material.get('parlorNightColor')
        if not tint:
            continue
        srgb = [int(tint[i:i+2],16)/255 for i in (1,3,5)]
        linear = tuple(c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4 for c in srgb) + (1,)
        tree = material.node_tree
        socket = tree.nodes['Emission'].inputs['Color']
        if socket.is_linked:
            source = socket.links[0].from_socket
            mix = tree.nodes.new('ShaderNodeMixRGB')
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            mix.inputs[2].default_value = linear
            tree.links.new(source,mix.inputs[1])
            tree.links.new(mix.outputs[0],socket)
        else:
            socket.default_value = linear


def area_light(position, energy):
    bpy.ops.object.light_add(type='AREA', location=position)
    light = bpy.context.object
    light.rotation_euler = (Vector((0,0,.3))-light.location).to_track_quat('-Z','Y').to_euler()
    light.data.size = 4
    light.data.energy = energy


orbit = os.getenv('PARLOR_ORBIT_FRAMES')
scenic_planes = runpy.run_path(str(root/'scripts/window-posters.py'))['scenic_planes']
for mode in ('day','night'):
    night = mode == 'night'
    model = sunroom/(mode+'.glb') if sunroom else root/'public/models/champagne.glb'
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(model))
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 40 if night else 24
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new('Ambient')
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (.19,.26,.44,1) if night else (.91,.85,.76,1)
    bg.inputs[1].default_value = .24 if night else .72
    area_light((-1.2,-4,7),65 if night else 560)
    area_light((3,1,5.8),85 if night else 240)

    if night:
        lamps = [(-2.73,1.49,-1.61),(1.3,2.55,-1.8)]
        if not sunroom:
            with model.open('rb') as f:
                f.seek(12)
                length = struct.unpack('<I',f.read(4))[0]
                f.read(4)
                spec = json.loads(f.read(length))
            lamps = spec['scenes'][spec.get('scene',0)]['extras']['parlor']['lights']
            set_night_colors()
            bpy.data.materials['LampGlow'].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 2
        for x,y,z in lamps:
            bpy.ops.object.light_add(type='POINT',location=(x,-z,y))
            light = bpy.context.object.data
            light.energy = 55
            light.color = (1,.63,.33)
            light.shadow_soft_size = .15

    bpy.ops.object.camera_add(location=(5.9,-9.8,7.4))
    camera = bpy.context.object
    camera.rotation_euler = (Vector((0,0,1.13))-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 9.55
    scene.camera = camera
    scene.render.resolution_x = 1040
    scene.render.resolution_y = 850
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.film_transparent = True
    prefix = 'sunroom' if sunroom else 'living'
    count = 40 if orbit else 1
    base = camera.location.copy()
    radius = math.hypot(base.x,base.y)
    azimuth = math.atan2(base.x,-base.y)
    poses = [Vector((radius*math.sin(azimuth+i*math.tau/count),-radius*math.cos(azimuth+i*math.tau/count),base.z)) for i in range(count)]
    paint = scenic_planes(root,mode,poses,orbit)
    openings=[]
    walls = [(obj.get('parlorWall'),list(obj.children_recursive)) for obj in scene.objects if obj.get('parlorWall')]
    if orbit:
        scene.render.resolution_x = 448
        scene.render.resolution_y = 368
        scene.cycles.samples = 12
        scene.render.image_settings.quality = 78
        scene.render.use_persistent_data = True
    for i,eye in enumerate(poses):
        camera.location = eye
        camera.rotation_euler = (Vector((0,0,1.13))-eye).to_track_quat('-Z','Y').to_euler()
        left_hidden = eye.x < -3.25
        openings.append(paint(i,left_hidden))
        for side,children in walls:
            for child in children:
                child.hide_render = left_hidden if side=='left' else -eye.y < -2.7
        if orbit:
            scene.render.filepath = str(Path(orbit)/f'{prefix}-{mode}-{i:02}.webp')
        else:
            scene.render.filepath = str(root/f'public/art/{prefix}-{mode}.webp')
        bpy.ops.render.render(write_still=True)

    if orbit and not night:
        (Path(orbit)/f'{prefix}.json').write_text(json.dumps(openings,separators=(',',':')))
