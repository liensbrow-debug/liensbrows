# Blender (achtergrond): DLF-monogram met de bestaande wenkbrauw -> 3D-model (LB3D) + 2D-logo's
import bpy, bmesh, struct, math, sys, os
from mathutils import Vector
D=os.path.dirname(os.path.abspath(__file__)) if '__file__' in dir() else sys.argv[-1]
D=sys.argv[sys.argv.index('--')+1]
OUT=sys.argv[sys.argv.index('--')+2]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene

# --- letters DLF in Fraunces Light ---
font=bpy.data.fonts.load(os.path.join(D,'fraunces-light.ttf'))
cu=bpy.data.curves.new('DLF','FONT'); cu.body='DLF'; cu.font=font
cu.align_x='CENTER'; cu.align_y='BOTTOM'; cu.size=1.0; cu.space_character=1.12
cu.extrude=0.05; cu.bevel_depth=0.006; cu.bevel_resolution=1; cu.resolution_u=6
txt=bpy.data.objects.new('DLF',cu); sc.collection.objects.link(txt)
bpy.context.view_layer.objects.active=txt; txt.select_set(True)
bpy.ops.object.convert(target='MESH')
txt=bpy.context.object
txt.rotation_euler=(math.radians(90),0,0)  # tekst staat rechtop (Z omhoog), diepte langs Y
bpy.ops.object.transform_apply(rotation=True)

# --- tweede regel: AESTHETICS, klein en gespatieerd (zoals 'BROW STUDIO' in het oude logo) ---
def text(body,size,space,extr):
    c=bpy.data.curves.new(body,'FONT'); c.body=body; c.font=font
    c.align_x='CENTER'; c.align_y='BOTTOM'; c.size=size; c.space_character=space
    c.extrude=extr; c.bevel_depth=0; c.resolution_u=5
    o=bpy.data.objects.new(body,c); sc.collection.objects.link(o)
    for x in sc.objects: x.select_set(x==o)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target='MESH'); o=bpy.context.object
    o.rotation_euler=(math.radians(90),0,0); bpy.ops.object.transform_apply(rotation=True); return o
def bounds(o):
    cs=[o.matrix_world@Vector(c) for c in o.bound_box]
    return [min(c[i] for c in cs) for i in range(3)],[max(c[i] for c in cs) for i in range(3)]
lo,hi=bounds(txt); tw=hi[0]-lo[0]; th=hi[2]-lo[2]
sub=text('AESTHETICS',0.2,1.9,0.03)
slo,shi=bounds(sub); k=tw/(shi[0]-slo[0]); sub.scale=(k,k,k); bpy.context.view_layer.update()
slo,shi=bounds(sub)
sub.location=(-(slo[0]+shi[0])/2, 0, lo[2]-th*0.16-shi[2]); bpy.context.view_layer.update()

# samenvoegen
for o in sc.objects: o.select_set(True)
bpy.context.view_layer.objects.active=txt; bpy.ops.object.join(); ob=bpy.context.object
bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS'); ob.location=(0,0,0)
lo,hi=bounds(ob); w=hi[0]-lo[0]; h=hi[2]-lo[2]
k=min(0.98/w, 0.68/h); ob.scale=(k,k,k)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)

# --- export LB3D (zelfde formaat als js/logo3d.js leest) ---
dg=bpy.context.evaluated_depsgraph_get(); me=ob.evaluated_get(dg).to_mesh()
me.calc_loop_triangles()
try: me.calc_normals_split()
except Exception: pass
V=[];N=[];I=[];key={}
for tri in me.loop_triangles:
    fn=tri.normal
    for li,vi in zip(tri.loops,tri.vertices):
        co=me.vertices[vi].co
        n=me.corner_normals[li].vector if hasattr(me,'corner_normals') else me.loops[li].normal
        if n.dot(fn)<0.5: n=fn   # scherpe randen: vlakke normaal
        kk=(vi,round(n.x,2),round(n.y,2),round(n.z,2))
        if kk not in key: key[kk]=len(V); V.append(tuple(co)); N.append(tuple(n))
        I.append(key[kk])
s=[max(abs(c[a]) for c in V) or 1 for a in range(3)]
buf=bytearray(struct.pack('<4sII3f',b'LB3D',len(V),len(I),*s))
for c in V: buf+=struct.pack('<3h',*[int(round(c[a]/s[a]*32767)) for a in range(3)])
buf+=b'\0'*((4-len(buf)%4)%4)
for n in N: buf+=struct.pack('<4b',*[max(-127,min(127,int(round(x*127)))) for x in n],0)
buf+=struct.pack('<%d%s'%(len(I),'I' if len(V)>=65536 else 'H'),*I)
open(os.path.join(OUT,'logo-3d.bin'),'wb').write(buf)
print('LB3D verts',len(V),'idx',len(I),'scale',s,'bytes',len(buf))

# --- 2D-logo's: vlakke vooraanzicht-render, transparant ---
cam=bpy.data.cameras.new('c'); cam.type='ORTHO'
camo=bpy.data.objects.new('c',cam); sc.collection.objects.link(camo); sc.camera=camo
camo.location=(0,-5,0); camo.rotation_euler=(math.radians(90),0,0)
cam.ortho_scale=1.0/0.455*455/455*1.0  # breedte 1.0 = beeld
r=sc.render; r.resolution_x=910; r.resolution_y=660; r.film_transparent=True
cam.ortho_scale=1.0*1.06
sc.view_settings.view_transform='Standard'
try: r.engine='BLENDER_EEVEE_NEXT'
except Exception: r.engine='BLENDER_EEVEE'
mat=bpy.data.materials.new('m'); mat.use_nodes=True; nt=mat.node_tree
for n in list(nt.nodes): nt.nodes.remove(n)
em=nt.nodes.new('ShaderNodeEmission'); o_=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0],o_.inputs[0])
ob.data.materials.clear(); ob.data.materials.append(mat)
def srgb(c): c=c/255; return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
for name,rgb in [('logo-mark-light.png',(199,184,174)),('logo-mark-brown.png',(66,45,25))]:
    em.inputs[0].default_value=(*[srgb(x) for x in rgb],1)
    r.filepath=os.path.join(OUT,name); bpy.ops.render.render(write_still=True)
# voorbeeld met belichting voor de eigenaar
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'dlf-logo.blend'))
