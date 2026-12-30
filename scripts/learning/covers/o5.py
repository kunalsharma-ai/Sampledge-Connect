"""The great books of India: a war chariot, a conch, a bow, a peacock feather with a flute, a palm-leaf book."""
from kit import *
from o1 import S,C,P,rad,RED,ORANGE,col
O={}
def o(f): O[f.__name__]=f; return f
def mesh(m,v,f,close=1e-4):
    me=bpy.data.meshes.new('m'); me.from_pydata(v,[],f); me.validate(); ob=bpy.data.objects.new('m',me); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active=ob; bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=close); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); return fin(ob,m)
@o
def rath():
    g=GOLD(); w=mat('#7c2d1c',.35); red=mat('#b3261e',.4)
    def wheel():
        ring(w,.62,.07,(0,0,0),(90,0,0)); ring(g,.62,.035,(0,-.06,0),(90,0,0)); ring(g,.54,.02,(0,-.03,0),(90,0,0)); cyl(g,.15,.2,(0,0,0),(90,0,0)); ball(g,.09,(0,-.13,0))
        for i in range(12): a=2*P*i/12; tube(w if i%2 else g,[(.12*C(a),0,.12*S(a)),(.6*C(a),0,.6*S(a))],.03)
        [ball(g,.045,(.62*C(2*P*i/12),-.07,.62*S(2*P*i/12))) for i in range(12)]
    [group(wheel,(.1,y,.68)) for y in(-.72,.72)]; cyl(DARKWOOD(),.05,1.5,(.1,0,.68),(90,0,0))
    # The car: a floor, a curved front and sides with gold rims.
    box(w,(1.5,1.1,.12),(.1,0,.82)); box(g,(1.56,1.16,.05),(.1,0,.75),bevel=.02)
    side=[(-.72,0),(.72,0),(.7,.28),(.4,.36),(.05,.42),(-.3,.62),(-.62,.86),(-.8,.84)]
    [slab(red,side,.05,(.1,y,.88),bevel=.015) for y in(-.52,.52)]; [tube(g,[(x+.1,y,z+.88) for x,z in side[2:]],.035) for y in(-.52,.52)]
    [ball(g,.07,(.1+x,-.57,.88+z),(1,.4,1)) for x,z in((-.5,.4),(-.1,.24),(.3,.16))]; [box(g,(.05,.03,h),(.1+x,-.56,.9+h/2),bevel=.01) for x,h in((-.3,.52),(.1,.36),(.5,.26))]
    slab(red,[(-.52,0),(.52,0),(.55,.86),(.3,.95),(0,1.0),(-.3,.95),(-.55,.86)],.06,(-.66,0,.88),(90,0,90),bevel=.02)
    # Four posts and a domed roof with a spire, a fringe and a flag.
    [cyl(g,.035,1.35,(.1+x,y,1.62)) for x in(-.5,.42) for y in(-.42,.42)]
    lathe(g,[(.86,0),(.86,.07),(.78,.1)],(.06,0,2.25)); lathe(red,[(.8,0),(.76,.16),(.6,.36),(.36,.5),(.16,.58),(.1,.66)],(.06,0,2.33)); [tube(g,[(.06+r*C(a),r*S(a),2.33+z) for r,z in((.81,0),(.77,.17),(.61,.37),(.37,.51),(.17,.59))],.018) for a in[2*P*i/12 for i in range(12)]]
    lathe(g,[(0,0),(.13,.0),(.16,.07),(.09,.14),(.12,.2),(.05,.28),(.02,.45),(0,.5)],(.06,0,2.95)); [ball(g,.035,(.06+.84*C(a),.84*S(a),2.2)) for a in[2*P*i/28 for i in range(28)]]
    cyl(g,.018,.75,(-.75,.3,2.75)); slab(ORANGE if False else mat('#ff7a1a',.45),[(0,0),(-.85,.14),(-.6,.24),(-.85,.42),(0,.44)],.03,(-.75,.3,2.66),bevel=.008)
    # The yoke pole.
    tube(w,[(.7,0,.8),(1.3,0,.82),(1.75,0,1.0),(1.95,0,1.25)],.055); cyl(g,.04,.9,(1.92,0,1.2),(90,0,0)); ball(g,.08,(1.97,0,1.32))
@o
def shankh():
    m=mat('#fbf1e4',.16,coat=.7,bump=.05); g=GOLD()
    def shell():
        # One tube winds down a cone and grows as it goes: that is how a conch grows.
        n=300; k=28; turns=5.4; V=[]; F=[]
        for i in range(n+1):
            t=2*P*turns*(i/n-1); e=math.exp(.1*t); R_=.34*e; a=.44*e; lift=1.35*(1-e)
            for j in range(k):
                q=2*P*j/k; r=R_+a*C(q)*1.0; z=lift+a*1.15*S(q)*(1.15 if S(q)<0 else .8); V.append((r*C(t),r*S(t),z))
        for i in range(n):
            for j in range(k): x=i*k+j; y=i*k+(j+1)%k; F.append((x,y,y+k,x+k))
        mesh(m,V,F)
        lathe(m,[(.0,-1.75),(.07,-1.72),(.12,-1.5),(.24,-1.1),(.46,-.6),(.66,-.2),(.7,.05),(.5,.3)])
        # The rose-coloured mouth, then gold bands as on temple conches.
        ball(mat('#f7b3a6',.22,coat=.8),.5,(.4,-.4,-.42),(.62,.62,1.65),(19,19,0)); ball(mat('#d9736f',.3),.4,(.5,-.5,-.42),(.52,.52,1.6),(19,19,0)); ball(mat('#8e2f38',.5),.26,(.6,-.6,-.4),(.5,.5,1.7),(19,19,0))
        lathe(g,[(.14,-1.42),(.2,-1.44),(.17,-1.62),(.11,-1.8),(.13,-1.86),(.06,-1.92),(0,-1.92)]); [ring(g,r,.03,(0,0,z)) for r,z in((.27,-1.1),)]
        ball(g,.08,(0,0,1.42)); lathe(g,[(.14,1.2),(.12,1.3),(.05,1.4)])
    group(lambda:group(shell,(0,0,0),(0,0,-30)),(0,0,1.12),(14,56,4)); [ball(mat(c,.5),.13,(x,y,.1),(1,1,.6)) for x,y,c in((-1.25,-.7,'#ff9a2e'),(-1.0,-.85,'#ffb84d'),(1.3,-.65,'#ff9a2e'),(1.5,-.45,'#ffc766'))]
@o
def dhanush():
    g=GOLD(); r=mat('#8c1f1a',.3); f=mat('#f7efe0',.5)
    def bow():
        half=[(.42,0),(.5,.25),(.46,.65),(.2,1.1),(-.12,1.4),(-.2,1.62),(-.08,1.8),(.08,1.86)]; line=[(x,0,-z) for x,z in reversed(half[1:])]+[(x,0,z) for x,z in half]
        tube(r,line,.085,taper=lambda t:1.15-.75*abs(2*t-1)); cyl(g,.115,.42,(.47,0,0)); [ring(g,.11,.025,(.47,0,z)) for z in(-.24,.24)]
        [group(lambda:cyl(g,.1,.1),(x,0,s*z),(0,s*q,0)) for x,z,q in((.36,.86,-36),(.03,1.24,-44)) for s in(-1,1)]; [ball(g,.075,(.08,0,s*1.86)) for s in(-1,1)]
        tube(f,[(-.1,0,1.72),(-.1,0,-1.72)],.014)
    def arrow():
        cyl(WOOD(),.026,2.3,(0,0,0),(0,90,0)); slab(SILVER(),[(0,-.13),(.36,0),(0,.13),(.07,0)],.03,(1.1,0,0),bevel=.008); ring(g,.035,.018,(1.1,0,0),(0,90,0))
        [group(lambda:slab(mat(c,.6),[(0,.02),(.42,.02),(.34,.15),(-.08,.15)],.015,bevel=.003),(-1.1,0,0),(a,0,0)) for a,c in((0,'#ff8a1f'),(120,'#fff3df'),(240,'#ff8a1f'))]
    group(lambda:(bow(),group(arrow,(.42,-.12,0))),(0,0,1.95),(0,-24,0))
@o
def morpankh():
    g=mat('#1f8a5b',.3,.35); g2=mat('#57b04a',.35,.3); br=mat('#b9812f',.3,.7)
    def feather():
        n=54; ax=lambda t:(.42*S(t*1.5)-.0,0,3.0*t)
        tube(mat('#e9dcb0',.45),[ax(i/10) for i in range(10)],.03,taper=lambda t:1.2-.8*t)
        for i in range(n):
            t=.2+.62*i/n; x,_,z=ax(t); l=.34+.5*S(P*min(1,(t-.12)/.8)); 
            for s in(-1,1): j=.03*((i*7)%5-2); tube((g,g2,br)[i%3 if i%4 else 0],[(x,0,z),(x+s*l*.55,-.03,z+.2+j),(x+s*l,-.02+j,z+.62+j)],.017,taper=lambda q:1.25-.9*q)
        x,_,z=ax(.93); y=-.05
        for c,q,h,dz,me in(('#57b04a',.62,.78,0,.3),('#b9812f',.47,.6,-.03,.75),('#19b5b0',.35,.45,-.07,.4),('#16247e',.22,.29,-.1,.3)): y-=.035; ball(mat(c,.25,me),1,(x,y,z+dz),(q,.05,h))
        [tube((g,g2)[i%2],[(x+.45*C(a),0,z+.55*S(a)),(x+.78*C(a),-.02,z+.98*S(a)),(x+.86*C(a)+.05,-.02,z+1.12*S(a))],.016,taper=lambda q:1.2-.9*q) for i,a in enumerate([rad(-30+240*k/46) for k in range(47)])]
    group(feather,(-.35,.1,.0),(0,12,0),.92)
    def flute():
        m=mat('#c98a3c',.35,noise='#a86c28'); cyl(m,.105,2.9,(0,0,0),(0,90,0)); [cyl(INK(),.034,.03,(-.55+.24*i,-.1,.03),(90,0,0),bevel=0) for i in range(6)]; cyl(INK(),.045,.03,(-1.1,-.1,.03),(90,0,0),bevel=0)
        [cyl(c,.113,.09,(x,0,0),(0,90,0)) for x,c in((-1.4,GOLD()),(1.4,GOLD()),(-.85,mat('#b3261e',.5)),(1.05,mat('#b3261e',.5)))]; [tube(mat('#b3261e',.5),[(1.05,-.1,-.05),(1.0+.1*s,-.14,-.35),(1.05+.12*s,-.14,-.6)],.02) for s in(-1,1)]; [ball(GOLD(),.05,(1.05+.12*s,-.14,-.63)) for s in(-1,1)]
    group(flute,(.1,-.45,.62),(0,-14,0))
@o
def pothi():
    leaf=mat('#e3c184',.7,coat=0,noise='#cfa765'); w=mat('#7a2f1b',.4); g=GOLD(); s=mat('#c22a22',.5)
    def stack():
        box(w,(3.0,.8,.1),(0,0,.05),bevel=.03); random.seed(3)
        for i in range(11): box(leaf,(2.86+random.uniform(-.06,.06),.7+random.uniform(-.03,.03),.028),(random.uniform(-.02,.02),random.uniform(-.015,.015),.12+.036*i),(0,0,random.uniform(-.8,.8)),bevel=.006)
    group(stack,(0,.15,0))
    # The top leaf lies aside with its lines of writing; the carved cover leans behind.
    def top():
        box(leaf,(2.86,.7,.03),bevel=.006); [box(mat('#4a2b14',.8),(random.uniform(.18,.4),.022,.008),(x,y,.018),bevel=0) for y in(-.24,-.14,-.04,.06,.16,.26) for x in[-1.2+.27*k for k in range(10)] if abs(abs(x)-.7)>.12]; [cyl(INK(),.03,.04,(x,0,0),bevel=0) for x in(-.7,.7)]
    group(top,(.05,-.02,.58),(9,0,-5))
    def cover():
        box(w,(3.0,.1,.8),bevel=.03); [box(g,(2.8,.03,.03),(0,-.06,z),bevel=.008) for z in(-.32,.32)]; [box(g,(.03,.03,.64),(x,-.06,0),bevel=.008) for x in(-1.4,1.4)]
        for x in(-.95,0,.95): [ball(g,.13,(x+.13*C(a),-.055,.13*S(a)),(.75,.16,.38),(0,-math.degrees(a),0)) for a in[2*P*i/8 for i in range(8)]]; ball(g,.06,(x,-.07,0),(1,.5,1))
    group(cover,(0,.72,.75),(-16,0,0)); [tube(s,[(x,-.36,.6),(x+.05,-.6,.35),(x-.05,-.75,.08),(x+.15,-1.0,.04),(x+.4,-1.05,.04)],.022) for x in(-.7,.7)]; [ball(g,.06,(x+.42,-1.05,.06)) for x in(-.7,.7)]
    # A diya beside it.
    lathe(mat('#b5562a',.6),[(0,0),(.18,0),(.3,.12),(.34,.2),(.28,.2),(0,.12)],(-1.15,-.85,0)); ball(mat('#ff9a1f',.3,glow=2),.085,(-1.15,-.98,.36),(1,1,1.9)); ball(mat('#ffd75e',.3,glow=4),.045,(-1.15,-.99,.33),(1,1,1.7))
