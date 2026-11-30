import bpy
import json
import subprocess
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

def three(v):
    return [v.x,v.z,-v.y]

def scenic_planes(root, mode, cameras, orbit):
    window = next(o for o in bpy.context.scene.objects if 'parlorWindow' in o)
    spec = window['parlorWindow']
    width,height=spec['width'],spec['height']
    def world(u,v,d=0):
        return window.matrix_world @ Vector(((u-.5)*width,-d,(v-.5)*height))
    nx,ny=16,8
    points=[world(x/nx,y/ny) for y in range(ny+1) for x in range(nx+1)]
    faces=[]
    for y in range(ny):
        for x in range(nx):
            a=y*(nx+1)+x
            faces.append([a,a+1,a+nx+2,a+nx+1])
    planes=[]
    styles=['mask'] if orbit else ['sky','ridge','middle','near']
    poses=None
    if not orbit:
        job={'points':[three(p) for p in points],'eyes':[three(p) for p in cameras]}
        poses=json.loads(subprocess.check_output(['node','scripts/panorama-poses.mjs'],cwd=root,input=json.dumps(job),text=True))
    for index,name in enumerate(styles):
        depth=-.014+.003*index
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata([world(x/nx,y/ny,depth) for y in range(ny+1) for x in range(nx+1)],[],faces)
        mesh.update()
        obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
        uv=mesh.uv_layers.new()
        material=bpy.data.materials.new(name);material.use_nodes=True
        nodes=material.node_tree.nodes;links=material.node_tree.links;nodes.clear()
        out=nodes.new('ShaderNodeOutputMaterial').inputs['Surface']
        if orbit:
            links.new(nodes.new('ShaderNodeHoldout').outputs[0],out)
        else:
            material.cycles.emission_sampling='NONE'
            texture=nodes.new('ShaderNodeTexImage')
            texture.image=bpy.data.images.load(str(root/f"public/art/panorama/{spec['style']}-{mode}-{name}.webp"))
            texture.image.alpha_mode='STRAIGHT'
            emission=nodes.new('ShaderNodeEmission');links.new(texture.outputs['Color'],emission.inputs['Color'])
            blend=nodes.new('ShaderNodeMixShader')
            links.new(texture.outputs['Alpha'],blend.inputs[0]);links.new(nodes.new('ShaderNodeBsdfTransparent').outputs[0],blend.inputs[1])
            links.new(emission.outputs[0],blend.inputs[2]);links.new(blend.outputs[0],out)
        mesh.materials.append(material)
        obj.visible_shadow=False;obj.visible_diffuse=False
        planes.append((obj,uv,mesh))
    world_corners=[world(0,0),world(1,0),world(0,1)]
    def pose(i,hidden):
        for layer,(obj,uv,mesh) in enumerate(planes):
            obj.hide_render=hidden
            if poses:
                for loop in mesh.loops:
                    uv.data[loop.index].uv=poses[i][layer]['uv'][loop.vertex_index]
        if hidden:return None
        scene=bpy.context.scene
        bpy.context.view_layer.update()
        projected=[world_to_camera_view(scene,scene.camera,p) for p in world_corners]
        return {'screen':[[p.x,1-p.y] for p in projected], 'points':[three(p) for p in world_corners], 'eye':three(cameras[i])}
    return pose
