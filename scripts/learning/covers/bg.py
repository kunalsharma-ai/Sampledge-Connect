import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import mathutils
S,C,P=math.sin,math.cos,math.pi
def g(v,r=.75): return mat((v,v,v) if False else '#%02x%02x%02x'%((int(v*255),)*3), r, coat=0)
B={}
def b(f): B[f.__name__]=f; return f
W=lambda:g(.72); 
def room(v=.62): box(g(v),(30,30,.2),(0,0,-.1),bevel=0); box(g(v),(30,.2,30),(0,6,10),bevel=0)
def rr(a,z): return random.uniform(a,z)
@b
def podium(): room(); [cyl(W(),r,h,(x,y,h/2),bevel=.04) for x,y,r,h in((0,0,1.7,.3),(0,0,1.35,.55),(-2.6,1.4,.7,1.5),(2.7,1.8,.8,2.3))]; ring(W(),2.6,.12,(0,3.2,3.4),(90,0,0)); [ball(W(),r,(x,y,z)) for x,y,z,r in((-1.9,2.2,4.6,.35),(2.2,2.4,5.2,.5),(-2.4,2.6,6.6,.6),(1.4,-1.2,.2,.2))]
@b
def arch():
    room()
    for i,s in enumerate((1.0,1.35,1.7)): out=[(-2*s,0),(-2*s,3.2*s)]+[(2*s*C(P-a),3.2*s+2*s*S(P-a)) for a in[P*k/24 for k in range(25)]]+[(2*s,0),(1.7*s,0)]+[(1.7*s*C(a),3.2*s+1.7*s*S(a)) for a in[P*k/24 for k in range(25)]]+[(-1.7*s,0)]; slab(g(.78-.08*i),out,.5,(0,2+1.1*i,0),bevel=.04)
    [box(W(),(4.6-.5*i,2.4-.5*i,.22),(0,.6,.11+.22*i),bevel=.03) for i in range(2)]
@b
def hall():
    room(.55)
    for i in range(4):
        for s in(-1,1): x=s*2.5; y=-1+2.0*i; cyl(W(),.42,8,(x,y,4)); cyl(W(),.62,.35,(x,y,.18)); [cyl(W(),.06,8,(x+.42*C(a),y+.42*S(a),4),bevel=0) for a in[P*k/6 for k in range(12)]]
    [box(W(),(3.6,.5,.2),(0,3.5+.5*k,.1+.2*k),bevel=.02) for k in range(4)]
@b
def curtain():
    box(g(.6),(30,30,.2),(0,0,-.1),bevel=0); box(W(),(7,3.4,.3),(0,1,.15),bevel=.05)
    for s in(-1,1):
        for i in range(9): x=s*(1.5+.42*i); tube(g(.66 if i%2 else .56),[(x+s*.5,2.6,9),(x+s*.2-.2*s*(i<4),2.6-.2*(i%2),4.6),(x+s*.35,2.6,2.6),(x,2.6-.2*(i%2),.2)],.34)
    box(g(.35),(12,.2,12),(0,4,5),bevel=0); [tube(g(.68),[(-4+2.0*i,2.2,8.4),(-3+2*i,1.9,7.1),(-2+2*i,2.2,8.4)],.5) for i in range(4)]
@b
def dunes():
    box(g(.5),(40,.2,40),(0,12,10),bevel=0); [ball(g(v),1,(x,y,-.6),(w,2.2,h),(0,0,r)) for x,y,w,h,v,r in((-2,0,5,1.2,.75,12),(3,2,6,1.9,.68,-10),(-3,5,7,2.9,.6,8),(4,8,8,4.2,.54,0))]; ball(mat('#ffffff',.5,glow=1.2),1.3,(1.2,10,6.6))
@b
def hills(): 
    box(g(.62),(40,.2,40),(0,14,10),bevel=0); [ball(g(v),1,(x,y,-1),(w,2,h)) for x,y,w,h,v in((0,-.5,5,1.4,.72),(-3,2,4,2.5,.64),(3,3,5,3.0,.56),(-1,6,7,4.2,.5))]; random.seed(3); [(cyl(g(.4),.36*s,1.1*s,(x,y,z+.7*s),r2=.02,bevel=0),cyl(g(.35),.06,.4*s,(x,y,z),bevel=0)) for x,y,z,s in((-2.3,.6,1.2,1),(-1.6,.9,1.3,.75),(2.3,1.2,1.5,1.1),(2.9,.7,1.0,.8),(-3.0,1.3,1.5,1.2))]; [ball(g(.9),r,(x,9,z)) for x,z,r in((-1.6,7,.6),(-.9,7.2,.8),(-.1,7,.6),(2.0,8.4,.5),(2.6,8.5,.6))]
@b
def peaks(): box(g(.66),(40,.2,40),(0,14,10),bevel=0); box(g(.7),(30,16,.2),(0,0,-.1),bevel=0); random.seed(5); [cyl(g(v),r,h,(x,y,h/2-.1),r2=.02,bevel=0,v=5,rot=(0,0,a)) for x,y,r,h,v,a in((-2.4,3,2.2,4.2,.55,20),(2.6,3.6,2.6,5.2,.5,50),(0,6,3.2,7,.6,10),(-4,7,3,6,.62,0),(4.4,7.5,3,6.6,.64,30))]; ball(mat('#ffffff',.5,glow=1),.9,(-1.9,11,8.6))
@b
def forest():
    box(g(.62),(40,.2,40),(0,12,10),bevel=0); box(g(.55),(30,30,.2),(0,0,-.1),bevel=0); random.seed(8)
    for i in range(26):
        y=rr(1.6,9); s=random.choice((-1,1)); x=s*rr(1.5+.1*y if y<6 else 0,4.5+.3*y); h=rr(4,8); v=.3+.035*y; cyl(g(v),.16,h,(x,y,h/2),bevel=0); [cyl(g(v+.06),(1.0-.2*k),1.7,(x,y,h*.42+.95*k),r2=.02,bevel=0,v=9) for k in range(4)]
    [ball(g(.62),rr(.3,.7),(rr(-4,4),rr(.6,1.6),0),(1.6,1,.6)) for _ in range(7)]
@b
def ocean():
    box(g(.66),(40,.2,40),(0,14,10),bevel=0)
    for k in range(7):
        n=60; w=26; pts=[(-13+w*i/n,.5*S(i*.62+k*1.9)**2*1.3+.35*k) for i in range(n+1)]+[(13,-2),(-13,-2)]; slab(g(.78-.05*k,.3),pts,.5,(0,-1+1.0*k,0),bevel=.03)
    ball(mat('#ffffff',.5,glow=1.1),1.2,(-1.0,12,6.2)); [ball(g(.88),r,(x,10,z)) for x,z,r in((1.8,8.2,.6),(2.6,8.4,.8),(3.4,8.2,.6))]
@b
def clouds(): 
    box(g(.55),(40,.2,40),(0,12,10),bevel=0); random.seed(2)
    for i in range(44): t=rr(0,1); s=random.choice((-1,1)); z=rr(-.5,1.0) if i<26 else rr(1,8); x=rr(-5,5) if i<26 else s*rr(2.6,5); ball(g(.86),rr(.7,1.35),(x,rr(1,6),z))
@b
def night():
    box(g(.26),(40,.2,40),(0,12,10),bevel=0); [ball(g(v),1,(x,y,-1),(w,2,h)) for x,y,w,h,v in((0,0,6,1.4,.4),(-3,4,6,2.6,.33),(4,5,6,3,.3))]; random.seed(6); [ball(mat('#ffffff',.5,glow=4),random.choice((.03,.045,.07)),(rr(-5,5),11,rr(2.5,12))) for _ in range(90)]; ball(mat('#ffffff',.6,glow=1.4),1.0,(1.9,10.5,8.0))
@b
def space():
    box(g(.2),(40,.2,40),(0,12,10),bevel=0); random.seed(16); [ball(mat('#ffffff',.5,glow=4),random.choice((.03,.045,.075)),(rr(-6,6),11,rr(-1,13))) for _ in range(150)]; ball(g(.6),2.4,(-2.6,9,8.2)); ring(g(.8),3.3,.1,(-2.6,9,8.2),(70,25,0)); ball(g(.5),.7,(2.8,8,4.6)); ball(g(.55),7,(0,3,-6.6)); [ball(g(.35),r,(x,y,z),(1.3,1.3,.2)) for x,y,z,r in((-1.2,-1.2,.0,.5),(1.4,-.6,.1,.4))]
@b
def skyline():
    box(g(.62),(40,.2,40),(0,14,10),bevel=0); box(g(.5),(30,30,.2),(0,0,-.1),bevel=0); random.seed(11)
    for y,v in((2.4,.4),(5,.5),(8,.58)):
        x=-7
        while x<7: w=rr(.8,1.5); h=rr(1.6,3.6)+.55*y*(1+.0*abs(x)); box(g(v),(w*.94,1,h),(x+w/2,y,h/2),bevel=.02); [box(mat('#ffffff',.4,glow=.6),(.1,.03,.16),(x+w/2+u,y-.52,k),bevel=0) for u in(-.25,0,.25) for k in[.4+.42*q for q in range(int(h/.42)-1)] if y<4 and random.random()<.55]; x+=w
@b
def circuit():
    box(g(.24),(30,40,.2),(0,0,-.1),bevel=0); box(g(.2),(40,.2,40),(0,16,10),bevel=0); random.seed(12); l=mat('#ffffff',.3,glow=1.6)
    for i in range(38):
        x=-6+.32*i+rr(-.05,.05); y=-3; pts=[(x,y,.03)]; 
        for k in range(3): y+=rr(1.2,3); pts.append((x,y,.03)); x+=random.choice((-.5,0,.5)); y+=.5; pts.append((x,y,.03))
        for u,v in zip(pts,pts[1:]): tube(l,[u,v],.022)
        ball(l,.08,pts[-1])
    [box(g(.42),(rr(.6,1.2),rr(.6,1.1),h),(x,y,h/2),bevel=.04) for x,y,h in((-3,1.5,.5),(3.1,1.2,.8),(-3.6,4.6,1.3),(3.4,5,1.7),(-1.4,8,1.2),(1.6,8.5,2.0))]; [ball(l,rr(.03,.07),(rr(-5,5),rr(5,12),rr(2,10))) for _ in range(50)]
@b
def cubes():
    random.seed(13); n=9
    for i in range(n):
        for j in range(12): x,z=-4.4+1.1*i,-.6+1.1*j; d=rr(0,1.3); box(g(.66),(1.04,1,1.04),(x,5-d,z),bevel=.05)
    box(g(.62),(30,20,.2),(0,-5.5,-.1),bevel=0)
@b
def spheres(): 
    room(.6); random.seed(21)
    for i in range(34):
        r=rr(.25,1.0); s=random.choice((-1,1)); z=rr(.3,9); ball(g(random.choice((.55,.7,.82)),.35),r,(s*rr(1.9,4.4),rr(1.5,4.8),max(r,z)))
@b
def ribbons():
    box(g(.55),(40,.2,40),(0,9,10),bevel=0); box(g(.6),(30,30,.2),(0,0,-.1),bevel=0)
    for k in range(9): tube(g(.45+.045*k,.4),[(-7,6-.3*k,1+.9*k),(-3,5-.3*k,3.5+.8*k+S(k)),(0,6-.3*k,1.8+.9*k),(3.5,5-.3*k,4.6+.6*k),(8,6-.3*k,2.0+.9*k)],.42)
@b
def paper():
    n=70
    for k in range(7):
        r=1.7+.62*k; ho=[((r+.22*S(5*a+k)+.14*S(3*a-k*2))*C(a),(1.25*r+.2*S(4*a+k*1.4))*S(a)) for a in[2*P*i/n for i in range(n)]]; slab(g(.42+.06*k),[(-12,-14),(12,-14),(12,14),(-12,14)],.12,(0,6-.55*k,3.6),bevel=.0,holes=[ho])
    box(g(.36),(30,.2,30),(0,7,5),bevel=0)
@b
def crystals():
    room(.42); random.seed(14)
    for i in range(30): s=random.choice((-1,1)); h=rr(1,4.6); x=s*rr(1.7,4.6); y=rr(.8,4.6); a=s*rr(4,24); cyl(g(rr(.5,.8),.12),rr(.22,.5),h,(x,y,h*.42),(rr(-8,8),a,0),bevel=.01,v=6); cyl(g(.75,.12),.3,.0001,(x,y,-1),v=6,bevel=0)
@b
def shelves():
    box(g(.34),(30,.2,30),(0,5,8),bevel=0); box(g(.5),(30,30,.2),(0,0,-.1),bevel=0); random.seed(15)
    for j in range(8):
        z=.35+1.42*j; box(g(.4),(12,1,.13),(0,4.4,z),bevel=.01); x=-5
        while x<5:
            if random.random()<.08: x+=.4; continue
            w=rr(.13,.3); h=rr(.8,1.15); box(g(rr(.42,.85)),(w*.93,.75,h),(x+w/2,4.25,z+.07+h/2),(0,random.choice((0,0,0,0,6)),0),bevel=.02); x+=w
    [box(g(.4),(.2,1.1,14),(x,4.35,6),bevel=.02) for x in(-2.9,2.9)]
@b
def window():
    box(g(.45),(30,30,.2),(0,0,-.1),bevel=0); box(g(.5),(30,.3,30),(0,6,8),bevel=0); l=mat('#ffffff',.5,glow=2.2); out=[(-1.8,0),(1.8,0),(1.8,3.6)]+[(1.8*C(a),3.6+1.8*S(a)) for a in[P*k/20 for k in range(21)]]+[(-1.8,3.6)]; slab(l,out,.1,(0,5.8,2.2),bevel=0); [box(g(.6),(.12,.2,5.6),(x,5.7,4.9),bevel=0) for x in(-.6,.6)]; [box(g(.6),(3.7,.2,.12),(0,5.7,z),bevel=0) for z in(3.3,4.5,5.8)]; box(g(.75),(4.4,.7,.25),(0,5.5,2.1),bevel=.04); [tube(g(.66),[(s*2.9,5.2,9.5),(s*(2.4+.0),5.0,6),(s*2.9,5.1,3.2),(s*2.7,5.1,.2)],.5) for s in(-1,1)]
@b
def rays():
    box(g(.62),(30,30,.2),(0,-3,-.1),bevel=0)
    for i in range(24): a=2*P*i/24; slab(g(.72 if i%2 else .5),[(0,0),(16*C(a),16*S(a)),(16*C(a+P/12),16*S(a+P/12))],.2+.25*(i%2),(0,6,2.6),bevel=0)
    [ring(g(.8),r,.09,(0,5,2.6),(90,0,0)) for r in(2.7,3.6)]
@b
def leaves():
    box(g(.4),(40,.2,40),(0,8,8),bevel=0); box(g(.48),(30,30,.2),(0,0,-.1),bevel=0); random.seed(17); lf=[(0,0),(.35,.18),(.9,.3),(1.6,.24),(2.3,0),(1.6,-.24),(.9,-.3),(.35,-.18)]
    for i in range(64):
        s=random.choice((-1,1)); z=rr(0,10); x=s*rr(2.6,4.6); L=rr(.7,1.3); slab(g(rr(.35,.72),.5),[(p*L,q*L*1.4) for p,q in lf],.05,(x,rr(1.6,5.5),z),(90,180*(s>0)+rr(-60,60),rr(-25,25)),bevel=.015)
@b
def cogs():
    box(g(.4),(30,.2,30),(0,6,8),bevel=0); box(g(.5),(30,30,.2),(0,0,-.1),bevel=0)
    for x,z,r,n,v in((-2.3,6.4,1.5,16,.6),(1.4,8.2,1.7,18,.5),(2.8,4.6,1.4,15,.66),(-3.2,2.9,1.2,13,.54),(-.1,4.9,.9,11,.72),(.2,11,1.3,14,.6)): slab(g(v,.35),gear(n,r,.2),.5,(x,5.2,z),bevel=.04); ring(g(v+.1,.35),r*.62,.09,(x,4.95,z),(90,0,0)); cyl(g(.8,.35),r*.2,.8,(x,5.1,z),(90,0,0))
@b
def steps(): room(.6); [box(g(.7),(9-.1*i,1.0,.5),(0,1.4+.9*i,.25+.5*i),bevel=.03) for i in range(8)]; [ball(g(.8,.3),r,(x,y,z)) for x,y,z,r in((-2.7,1.4,.95,.45),(2.6,2.3,1.5,.5),(-2.4,4.1,2.4,.4))]
@b
def village():
    box(g(.62),(40,.2,40),(0,14,10),bevel=0); box(g(.6),(30,30,.2),(0,0,-.1),bevel=0); random.seed(19)
    for y,v in((2.6,.55),(5,.6),(7.5,.64)):
        x=-6
        while x<6:
            w=rr(1.0,1.6); h=rr(1.3,2.6)+.42*y; 
            box(g(v+.1),(w*.96,1,h),(x+w/2,y,h/2),bevel=.01); slab(g(v-.22),[(-w*.55,0),(w*.55,0),(0,w*.75)],1.1,(x+w/2,y,h),bevel=.01); [box(mat('#ffffff',.4,glow=1),(.18,.04,.26),(x+w/2+u,y-.51,k),bevel=.0) for u in(-.25,.25) for k in(.7,1.4,2.1,2.8) if k<h-.2 and random.random()<.7]; x+=w
@b
def confetti():
    room(.66); random.seed(22)
    for i in range(70):
        s=random.choice((-1,1)); p=(s*rr(1.3,4.2),rr(1,4.6),rr(.2,9.5)); m=g(rr(.45,.9),.35); q=i%4
        if q==0: ball(m,rr(.1,.24),p)
        elif q==1: box(m,(rr(.2,.4),)*3,p,(rr(0,90),rr(0,90),0),bevel=.04)
        elif q==2: ring(m,rr(.16,.28),.06,p,(rr(0,90),rr(0,90),0))
        else: slab(m,star(rr(.2,.34),.12),.1,p,(90,rr(-40,40),0),bevel=.02)
@b
def tiles():
    box(g(.5),(30,30,.2),(0,0,-.1),bevel=0); 
    for i in range(9):
        for j in range(12): x,z=-4+1.0*i,.5+1.0*j; box(g(.5),(.97,.2,.97),(x,5,z),bevel=.02); slab(g(.72,.4),star(.44,.2,8 if (i+j)%2 else 4),.12,(x,4.88,z),bevel=.02); ring(g(.62,.4),.2,.04,(x,4.8,z),(90,0,0))
@b
def ruins(): box(g(.64),(40,.2,40),(0,13,10),bevel=0); box(g(.62),(30,30,.2),(0,0,-.1),bevel=0); random.seed(23); [(lathe(g(v),[(0,0),(.55,0),(.55,.25),(.4,.35),(.36,h),(.5,h+.15),(.5,h+.3),(0,h+.3)],(x,y,0))) for x,y,h,v in((-2.6,2,4.2,.66),(2.7,2.4,2.0,.66),(-3.4,5,5.6,.58),(-1.4,5.4,5.6,.58),(1.2,5.4,5.6,.58),(3.4,5,3.8,.58))]; box(g(.6),(7.2,1.0,.6),(-1.0,5.2,6.2),bevel=.04); [box(g(.6),(rr(.4,.9),rr(.4,.8),rr(.2,.5)),(x,y,.15),(rr(-8,8),rr(-8,8),rr(0,90)),bevel=.03) for x,y in((2.0,1.2),(-1.7,1.0),(3.0,.9),(-2.6,.7),(1.6,3.6))]
@b
def waves3d():
    box(g(.2),(40,.2,40),(0,16,10),bevel=0); l=mat('#ffffff',.3,glow=1.0)
    for i in range(40):
        for j in range(26): x,y=-6+.31*i,-2+.5*j; z=.35*S(x*.9+y*.5)+.3*S(y*.8-x*.4)+.05*y; ball(l,.03+.012*S(x+y),(x,y,z),sub=1)
    [ball(l,rr(.02,.06),(rr(-6,6),12,rr(3,12))) for _ in range(60)]
def shootbg(path,px=440,samples=14):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; c=sc.cycles; c.samples=samples; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.device='CPU'; c.max_bounces=5; sc.render.film_transparent=False; sc.render.resolution_x=px; sc.render.resolution_y=int(px*1.5); sc.view_settings.view_transform='Standard'; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='BW'; sc.render.filepath=path
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.38
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); bpy.context.collection.objects.link(cam); cam.location=(0,-11,2.9); cam.rotation_euler=R(92,0,0); cam.data.lens=44; cam.data.shift_y=.12; sc.camera=cam
    for loc,e,size in(((-6,-6,9),900,3),((6,-3,6),160,5)):
        L=bpy.data.lights.new('l','AREA'); L.energy=e; L.size=size; o=bpy.data.objects.new('l',L); o.location=loc; bpy.context.collection.objects.link(o); d=mathutils.Vector((0,2,2.5))-mathutils.Vector(loc); o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    import os; os.makedirs(sys.argv[1],exist_ok=True)
    for n in (sys.argv[4].split(',') if len(sys.argv)>4 else B):
        try: start(); B[n](); shootbg(f'{sys.argv[1]}/{n}.png',int(sys.argv[2]),int(sys.argv[3])); print('OK',n,flush=True)
        except Exception as e: print('BAD',n,repr(e)[:200],flush=True)
