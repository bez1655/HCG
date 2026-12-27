"""Generate original low-poly GLB figurines and their lightweight board projections.
Requires numpy and trimesh only at asset-generation time, not in production.
"""
from pathlib import Path
import math
import numpy as np
import trimesh as tm

ROOT = Path(__file__).resolve().parents[1] / 'public' / 'chips'
ROOT.mkdir(exist_ok=True)
(ROOT / 'models').mkdir(exist_ok=True)
METAL = (100, 121, 145, 255)
DARK = (43, 53, 70, 255)
LIGHT = (190, 210, 230, 255)
NEON = (0, 255, 170, 255)


def make(n):
    parts = []
    def add(mesh, pos=(0,0,0), color=METAL, rot=None):
        if rot is not None: mesh.apply_transform(tm.transformations.rotation_matrix(*rot))
        mesh.apply_translation(pos)
        mesh.visual.face_colors = color
        parts.append((mesh, color))
    def box(pos, dims, color=METAL, rot=None): add(tm.creation.box(dims), pos, color, rot)
    def ball(pos, dims, color=METAL, sub=1):
        m=tm.creation.icosphere(subdivisions=sub, radius=1); m.apply_scale(dims); add(m,pos,color)
    def cyl(pos,r,h,color=METAL, sections=12): add(tm.creation.cylinder(r,h,sections=sections),pos,color)
    def link(a,b,r,color=METAL,r2=None):
        a,b=np.array(a),np.array(b); d=b-a
        m=tm.creation.cylinder(r,np.linalg.norm(d),sections=6) if r2 is None else tm.creation.cone(r,np.linalg.norm(d),sections=6)
        if r2 is not None: m.apply_translation((0,0,-np.linalg.norm(d)/2))
        m.apply_transform(tm.geometry.align_vectors([0,0,1],d)); add(m,(a+b)/2,color)
    def ring(pos,r,minor=.08,color=NEON, vertical=False):
        m=tm.creation.torus(r,minor,major_sections=16,minor_sections=5)
        add(m,pos,color,(math.pi/2,[1,0,0]) if vertical else None)
    def gem(pos,dims,color=NEON): ball(pos,dims,color,0)
    cyl((0,0,.10),.66,.20,DARK,12); cyl((0,0,.21),.57,.10,NEON,12); cyl((0,0,.27),.53,.08,METAL,12)
    if n==1: # Drone with four distinct rotors
        ball((0,0,1.10),(.46,.40,.25),METAL)
        gem((0,-.37,1.10),(.18,.10,.13))
        for x,y in [(-.72,-.38),(.72,-.38),(-.72,.38),(.72,.38)]:
            link((0,0,1.08),(x,y,1.08),.09,DARK); cyl((x,y,1.08),.24,.14,LIGHT,10); cyl((x,y,1.17),.16,.045,NEON,10)
        link((0,0,.3),(0,0,.85),.10,DARK)
    elif n==2:
        ball((0,0,1.05),(.39,.39,.45),NEON); ring((0,0,1.05),.60,.085,METAL,True); ring((0,0,1.05),.60,.07,LIGHT)
        cyl((0,0,.48),.21,.35,DARK)
    elif n==3:
        box((0,0,.95),(.80,.65,1.25),DARK); box((0,-.35,1.06),(.56,.08,.72),LIGHT)
        for x in [-.20,0,.20]:
            for z in [.81,1.07,1.33]: box((x,-.41,z),(.105,.07,.105),NEON)
        for x in [-.53,.53]:
            for z in [.55,.85,1.15,1.45]: box((x,0,z),(.24,.18,.10),METAL)
    elif n==4:
        cyl((0,0,.63),.28,.65,DARK)
        for z,r in [(.65,.39),(.96,.58),(1.27,.44),(1.53,.27)]: ring((0,0,z),r,.09,NEON if z in [.96,1.53] else LIGHT)
        gem((0,0,1.08),(.20,.20,.63))
    elif n in [5,14,15,16,17]:
        # Four playable-class silhouettes plus a hooded cyber ghost.
        heavy=n==14; runner=n==15; fixer=n==16; net=n==17; ghost=n==5
        shoulder=.48 if heavy else .33
        for x in [-.20,.20]:
            box((x,-.07,.38),(.29,.43,.18),DARK); link((x,0,.48),(x*1.12,0,.95),.12 if heavy else .095,METAL)
            box((x,-.06,.77),(.23,.18,.19),NEON)
        box((0,0,1.05),(.51,.32,.28),DARK)
        ball((0,0,1.38),(shoulder,.26,.38),METAL,0)
        box((0,-.24,1.43),(.30,.10,.25),NEON)
        for sign in [-1,1]:
            x=sign*shoulder; ball((x,0,1.52),(.25 if heavy else .15,.20,.18),LIGHT,0)
            link((x,0,1.49),(x*1.35,-.06,1.10),.12 if heavy else .085,DARK)
            box((x*1.35,-.07,1.02),(.26 if heavy else .17,.22,.25),METAL)
        ball((0,0,1.92),(.25,.23,.30),DARK if ghost or net else METAL)
        box((0,-.205,1.97),(.35,.07,.10),NEON)
        if ghost or runner: box((0,.24,1.17),(.63,.10,.98),DARK,(.18,[1,0,0]))
        if heavy:
            for x in [-.43,.43]: box((x,0,1.53),(.31,.38,.28),LIGHT)
        if fixer: box((.52,-.20,.89),(.32,.23,.36),LIGHT); box((.52,-.33,.89),(.20,.05,.12),NEON)
        if net: box((0,.29,1.48),(.47,.32,.65),DARK); link((.18,.35,1.7),(.26,.35,2.24),.045,NEON)
    elif n==6:
        cyl((0,0,.52),.26,.46,DARK); ball((0,0,1.14),(.59,.43,.47),LIGHT)
        ball((0,-.36,1.14),(.37,.19,.37),DARK); ball((0,-.48,1.14),(.22,.10,.22),NEON)
    elif n==7:
        box((0,0,.93),(.84,.33,1.16),METAL,(.14,[0,1,0])); box((0,-.20,1),(.48,.08,.58),NEON)
        for x in [-.54,.54]:
            for z in [.53,.80,1.07,1.34]: box((x,0,z),(.22,.22,.10),LIGHT)
    elif n==8:
        cyl((0,0,.49),.22,.37,DARK); ball((0,0,1.22),(.48,.36,.53),LIGHT)
        box((0,-.13,.77),(.49,.39,.25),METAL)
        for x in [-.21,.21]: ball((x,-.32,1.25),(.16,.11,.14),DARK); gem((x,-.40,1.25),(.10,.07,.08))
        for x in [-.15,0,.15]: box((x,-.35,.86),(.065,.07,.17),DARK)
    elif n==9:
        gem((0,0,1.15),(.55,.48,.87)); gem((-.42,0,.76),(.24,.22,.49),LIGHT); gem((.42,.12,.87),(.24,.25,.56),METAL)
    elif n==10:
        cyl((0,0,.92),.39,1.05,DARK); cyl((0,0,1.00),.30,.72,NEON)
        for z in [.49,1.44]: cyl((0,0,z),.46,.17,LIGHT)
        for x,y in [(-.36,-.18),(.36,-.18),(0,.39)]: link((x,y,.51),(x,y,1.42),.07,METAL)
    elif n==11:
        # A shield-shaped physical miniature, not a circular badge.
        pts=np.array([[-.58,0,1.58],[.58,0,1.58],[.48,0,.90],[0,0,.43],[-.48,0,.90],[0,-.22,1.10],[0,.16,1.10]])
        faces=[[i,(i+1)%5,5] for i in range(5)]+[[(i+1)%5,i,6] for i in range(5)]
        add(tm.Trimesh(pts,faces,process=False),color=METAL)
        for i in range(5): link(pts[i]+[0,-.04,0],pts[(i+1)%5]+[0,-.04,0],.065,NEON)
        gem((0,-.26,1.10),(.19,.10,.28))
    elif n==12:
        for a,b in [((0,0,.38),(.40,0,.62)),((.40,0,.62),(.33,0,1.04)),((.33,0,1.04),(-.22,0,1.28)),((-.22,0,1.28),(-.40,0,1.66))]: link(a,b,.16,METAL)
        ball((-.42,-.03,1.74),(.27,.26,.23),LIGHT,0); box((-.48,-.25,1.72),(.32,.18,.14),DARK)
        gem((-.52,-.35,1.80),(.10,.05,.06))
        for s in [-1,1]:
            link((.04,0,1.20),(.65,s*.47,1.70),.08,NEON); link((.65,s*.47,1.70),(.73,s*.56,.92),.06,METAL)
        link((-.52,0,1.80),(-.71,0,2.08),.09,LIGHT,0)
    elif n==13:
        box((0,0,1.10),(.55,.56,.67),METAL); cyl((0,0,1.55),.20,.29,DARK)
        for s in [-1,1]:
            link((s*.25,0,1.10),(s*.60,0,1.10),.06,DARK); box((s*.83,0,1.10),(.54,.12,.59),LIGHT)
            for z in [.92,1.10,1.28]: box((s*.83,-.07,z),(.46,.04,.11),NEON)
        link((0,0,.30),(0,0,.80),.09,DARK)
    return parts


def export(n):
    parts=make(n); scene=tm.Scene()
    for i,(m,c) in enumerate(parts):
        copy=m.copy(); copy.apply_transform(tm.transformations.rotation_matrix(-math.pi/2,[1,0,0])); scene.add_geometry(copy,node_name=f'part_{i}')
    (ROOT/'models'/f'chip_{n}.glb').write_bytes(scene.export(file_type='glb'))
    # Orthographic camera looks slightly down at the front of the figurine.
    view=np.array([3,-7,4.0]); view/=np.linalg.norm(view)
    right=np.cross([0,0,1],view); right/=np.linalg.norm(right); up=np.cross(view,right)
    faces=[]; allxy=[]; light=np.array([-2,-5,8]); light=light/np.linalg.norm(light)
    for m,c in parts:
        for f,normal in zip(m.faces,m.face_normals):
            if normal@view <= 0: continue
            v=m.vertices[f]; xy=np.column_stack([v@right,-v@up]); allxy.extend(xy)
            shade=.48+.52*max(0,normal@light)
            if c==NEON: fill='var(--chip-glow, #00ffaa)' if shade>.70 else 'var(--chip-glow-2, #008c62)'
            else: fill='#%02x%02x%02x'%tuple(int(x*shade) for x in c[:3])
            faces.append((float(v.mean(0)@view),xy,fill))
    arr=np.array(allxy); lo=arr.min(0); hi=arr.max(0); scale=224/max(hi-lo); center=(lo+hi)/2
    body=[]
    for _,xy,fill in sorted(faces,key=lambda f:f[0]):
        xy=(xy-center)*scale+128; points=' '.join(f'{x:.1f},{y:.1f}' for x,y in xy)
        body.append(f'<polygon points="{points}" fill="{fill}" stroke="{fill}" stroke-width="0.55" stroke-linejoin="round"/>')
    (ROOT/f'chip_{n}.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">'+''.join(body)+'</svg>')

if __name__=='__main__':
    for n in range(1,18): export(n)
