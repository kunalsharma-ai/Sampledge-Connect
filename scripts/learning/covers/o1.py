from kit import *
S = math.sin; C = math.cos; P = math.pi
def rad(d): return math.radians(d)
O = {}
def o(f): O[f.__name__] = f; return f
RED='#d6293e'; BLUE='#2f6df0'; TEAL='#0fa3a3'; GREEN='#2f9e5b'; PINK='#f06a9b'; ORANGE='#f58a2c'; PURPLE='#7a4be0'; CREAM='#f7ecd4'; NAVY='#1f2f5c'; STONE='#d9cdb8'
def stone(): return mat(STONE, .7, bump=.25, coat=0)
def col(c, r=.35): return mat(c, r)
def hull(m, L=2.2, W=.8, H=.7, at=(0,0,0)):
    me = bpy.data.meshes.new('h'); V=[]; F=[]; n=24; k=12
    for i in range(n+1):
        t=i/n; x=(t-.5)*L; w=W/2*max(.02,(1-abs(2*t-1)**2.6)); h=H*(1+.45*(2*t-1)**2); 
        for j in range(k+1):
            a=P*j/k; V.append((x, w*C(a), h-(H*1.0+h-H)*S(a)**.7))
    for i in range(n):
        for j in range(k): p=i*(k+1)+j; F.append((p,p+1,p+k+2,p+k+1))
    top=[i*(k+1) for i in range(n+1)]; bot=[i*(k+1)+k for i in range(n+1)]
    for i in range(n): F.append((top[i],top[i+1],bot[i+1],bot[i]))
    me.from_pydata(V,[],F); ob=bpy.data.objects.new('h',me); bpy.context.collection.objects.link(ob); ob.location=at
    bpy.context.view_layer.objects.active=ob; bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    fin(ob,m); e=ob.modifiers.new('e','EDGE_SPLIT'); e.split_angle=rad(45); return ob
def sail(m, w, h, at, belly=.25, rot=(0,0,0)):
    me=bpy.data.meshes.new('s'); n=16; V=[]; F=[]
    for i in range(n+1):
        for j in range(n+1):
            u,v=i/n-.5,j/n; V.append((belly*S(P*v)*C(P*u*.9), u*w*(1-.18*v), v*h))
    for i in range(n):
        for j in range(n): p=i*(n+1)+j; F.append((p,p+1,p+n+2,p+n+1))
    me.from_pydata(V,[],F); ob=bpy.data.objects.new('s',me); bpy.context.collection.objects.link(ob); ob.location=at; ob.rotation_euler=R(*rot); d=ob.modifiers.new('d','SOLIDIFY'); d.thickness=.03; return fin(ob,m)
def sea(r=1.6, c='#1d6fa8'):
    m=mat(c,.08,bump=.0); 
    lathe(m,[(0,-.22),(r*.8,-.2),(r,-.05),(r,.0),(0,.0)])
    for i in range(9):
        a=random.uniform(0,2*P); q=random.uniform(.5,.9)*r; tube(mat('#d8f1ff',.3),[(q*C(a)-.16,q*S(a),.01),(q*C(a),q*S(a),.05),(q*C(a)+.16,q*S(a),.01)],.018)
@o
def ship():
    sea(1.75); w=WOOD(); hull(w,2.4,.8,.42,(0,0,-.04)); box(DARKWOOD(),(.55,.6,.3),(-.85,0,.72)); box(GOLD(),(.6,.64,.05),(-.85,0,.88)); tube(GOLD(),[(-1.15,-.3,.62),(0,-.42,.4),(1.1,-.12,.62)],.025)
    for x,h in((-.62,1.7),(.05,2.1),(.7,1.6)):
        cyl(DARKWOOD(),.035,h,(x,0,.35+h/2)); sail(mat(CREAM,.7,coat=0),.95,h*.4,(x,0,.62)); sail(mat(CREAM,.7,coat=0),.75,h*.3,(x,0,.68+h*.42)); slab(col(RED),[(0,0),(-.3,.07),(0,.15)],.02,(x,0,h+.33))
    tube(DARKWOOD(),[(1.1,0,.6),(1.6,0,.85)],.03)
@o
def chest():
    w,d,g=WOOD(),DARKWOOD(),GOLD(); box(w,(2,1.2,.8),(0,0,.4),bevel=.06)
    for x in(-.8,0,.8): box(g,(.14,1.26,.84),(x,0,.41),bevel=.03)
    box(g,(2.06,1.26,.1),(0,0,.78),bevel=.03)
    def lid():
        half=[(.6*C(rad(a)),.6*S(rad(a))) for a in range(0,181,8)]; slab(w,half,1.9,rot=(90,0,90),bevel=.05)
        for x in(-.8,0,.8): slab(g,[(q*1.05,y*1.05) for q,y in half],.1,(x,0,0),(90,0,90),.02)
    group(lid,(0,.78,1.18),(-62,0,0))
    for i in range(150):
        a,r=random.uniform(0,6.3),random.random()**.5; x,y=r*.88*C(a),r*.5*S(a)
        cyl(g,.12,.035,(x,y,.84+.34*(1-r*r)*random.uniform(.6,1)),(random.uniform(-40,40),random.uniform(-40,40),0),.008,v=32)
    for c,x,y in(('#e11d48',-.4,-.25),('#10b981',.35,-.3),('#3b82f6',.05,.1)): ball(mat(c,.05,glass=.7),.14,(x,y,1.17),sub=1)
    box(g,(.34,.1,.36),(0,-.64,.66),bevel=.04); cyl(IRON(),.05,.06,(0,-.7,.7),(90,0,0))
def palm(at,h=1.5,lean=.4,s=1):
    x,y,z=at; tube(WOOD(),[(x,y,z),(x+lean*.2,y,z+h*.4),(x+lean*.55,y,z+h*.75),(x+lean,y,z+h)],.07*s,taper=lambda t:1.2-.5*t); t=(x+lean,y,z+h)
    for i in range(9):
        a=2*P*i/9; L=.75*s; m=col('#2f9e4f' if i%2 else '#46b863')
        for q in(-1,1):
            pass
        tube(m,[t,(t[0]+L*.5*C(a),t[1]+L*.5*S(a),t[2]+.22*s),(t[0]+L*C(a),t[1]+L*S(a),t[2]-.12*s),(t[0]+L*1.12*C(a),t[1]+L*1.12*S(a),t[2]-.42*s)],.07*s,taper=lambda u:.3+1.1*S(P*min(1,u*.9+.08)))
    for a in(0,2,4): ball(col('#6b3f22'),.085*s,(t[0]+.1*C(a),t[1]+.1*S(a),t[2]-.08))
@o
def island():
    sea(1.7,'#17a2b8'); ball(mat('#efd39a',.8,coat=0,bump=.1),1,(0,0,0),(1.15,.95,.34)); palm((-.2,.1,.28),1.5,.5); palm((-.25,.15,.28),1.1,-.45,.85)
    group(O['chest'],(.45,-.45,.24),(0,0,-10),.24); ball(stone(),.2,(-.75,-.4,.2),(1,.8,.8))
@o
def lighthouse():
    sea(1.35); ball(stone(),1,(0,0,.02),(1,.85,.3)); w,r=WHITE(),col(RED)
    for i in range(6):
        a,b=.42-.035*i,.42-.035*(i+1); cyl(r if i%2 else w,a,.32,(0,0,.42+.32*i),r2=b,bevel=0)
    cyl(IRON(),.32,.07,(0,0,2.24)); cyl(mat('#ffd97a',.2,glow=6),.15,.3,(0,0,2.42)); 
    for i in range(8): cyl(IRON(),.013,.32,(.2*C(P*i/4),.2*S(P*i/4),2.42),bevel=0)
    cyl(r,.28,.26,(0,0,2.7),r2=.01,bevel=0); ball(GOLD(),.05,(0,0,2.86)); box(DARKWOOD(),(.2,.1,.34),(0,-.42,.42)); box(w,(.5,.4,.3),(.55,.1,.42)); slab(r,[(-.3,0),(.3,0),(0,.22)],.46,(.55,.1,.57))
@o
def anchor():
    g=GOLD(); tube(g,[(0,0,.2),(0,0,2)],.09); tube(g,[(-.55,0,1.65),(.55,0,1.65)],.075); ring(g,.18,.06,(0,0,2.2),(90,0,0)); tube(g,[(-.95,0,.85),(-.8,0,.3),(0,0,-.05),(.8,0,.3),(.95,0,.85)],.09)
    for s in(-1,1): slab(g,[(-.2,0),(.2,0),(0,.36)],.1,(s*.95,0,.75),(90,0,0)); ball(g,.12,(s*.55,0,1.65))
    tube(mat('#d9b77e',.8,bump=.4),[(0,0,2.3),(.4,-.2,2.1),(.35,-.3,1.4),(-.4,-.2,1.1),(-.45,.25,.8),(.4,.25,.5),(.7,-.3,.1),(1.2,-.3,-.05)],.055)
@o
def shipwheel():
    w,g=WOOD(),GOLD(); ring(w,.85,.1,(0,0,1.2),(90,0,0)); ring(g,.85,.045,(0,-.09,1.2),(90,0,0)); cyl(g,.2,.24,(0,0,1.2),(90,0,0))
    for i in range(8): a=P*i/4; tube(w,[(.15*C(a),0,1.2+.15*S(a)),(1.2*C(a),0,1.2+1.2*S(a))],.05); ball(w,.085,(1.22*C(a),0,1.2+1.22*S(a)))
@o
def compass():
    g=GOLD()
    def f():
        cyl(g,1,.22,(0,0,0),bevel=.08); cyl(mat(CREAM,.6),.86,.02,(0,0,.115),bevel=0); ring(g,.88,.05,(0,0,.12))
        for i in range(4): slab(col(NAVY),[(-.09,.1),(0,.78),(.09,.1),(0,0)],.02,(0,0,.135),(0,0,90*i),0)
        for i in range(4): slab(BRASS(),[(-.07,.1),(0,.5),(.07,.1),(0,0)],.02,(0,0,.13),(0,0,45+90*i),0)
        slab(col(RED),[(-.07,0),(0,.68),(.07,0)],.03,(0,0,.18),(0,0,24),.005); slab(SILVER(),[(-.07,0),(0,-.68),(.07,0)],.03,(0,0,.18),(0,0,24),.005); ball(g,.07,(0,0,.2)); ring(g,.16,.04,(0,1.16,0))
    group(f,(0,0,1),(62,0,0)); 
@o
def globe():
    e=mat('#2b7fc4',.2,noise='#4aa564'); ball(e,.85,(0,0,1.35)); g=GOLD(); 
    def f(): ring(g,.97,.045,(0,0,0),(90,0,0)); cyl(g,.03,2.1,(0,0,0))
    group(f,(0,0,1.35),(0,22,0)); cyl(g,.06,.4,(0,0,.3)); lathe(WOOD(),[(0,0),(.6,0),(.58,.1),(.3,.16),(.12,.28),(0,.3)])
@o
def scroll():
    p=mat('#ead2a0',.8,noise='#dcbd83',coat=0)
    def f():
        box(p,(1.9,1.35,.02),(0,0,0),bevel=.005)
        for s in(-1,1): cyl(p,.13,1.35,(s*.98,0,.1),(90,0,0)); cyl(WOOD(),.05,1.6,(s*.98,0,.1),(90,0,0)); ball(GOLD(),.08,(s*.98,.82,.1)); ball(GOLD(),.08,(s*.98,-.82,.1))
        i=col('#7b3f1d'); pts=[(-.7,-.4),(-.4,-.05),(-.1,-.2),(.15,.15),(.45,.2)]
        for a,b in zip(pts,pts[1:]): 
            for t in(.15,.6): tube(i,[(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,.02),(a[0]+(b[0]-a[0])*(t+.25),a[1]+(b[1]-a[1])*(t+.25),.02)],.022)
        for r in(45,-45): box(col(RED),(.34,.075,.03),(.6,.3,.03),(0,0,r))
        slab(col(GREEN),star(.16,.08,3),.03,(-.5,.35,.03),(0,0,0)); slab(col('#4a7c59'),[(-.14,0),(.14,0),(0,.24)],.03,(.1,-.45,.03),(0,0,0))
    group(f,(0,0,.9),(58,0,0))
@o
def whale():
    b=mat('#2d5f9e',.2); ball(b,1,(0,0,.9),(1.3,.8,.78)); ball(mat('#dceaf5',.35),.95,(.1,-.02,.72),(1.18,.74,.62))
    tube(b,[(-1,0,.9),(-1.5,0,1.0),(-1.85,0,1.55)],.3,taper=lambda t:1.5-1.1*t)
    for s in(-1,1): ball(b,.36,(-2.0,s*.32,1.72),(.6,1,.18),(0,-25,s*25)); ball(b,.35,(.25,s*.85,.45),(.6,1,.18),(s*35,0,0)); ball(INK(),.07,(.92,s*.55,.98)); ball(WHITE(),.025,(.96,s*.6,1.01))
    for i in range(6): a=2*P*i/6; tube(mat('#a8e2ff',.05,glass=.6),[(.1,0,1.6),(.1+.12*C(a),.12*S(a),2.0),(.1+.45*C(a),.45*S(a),2.15),(.1+.55*C(a),.55*S(a),1.85)],.05)
@o
def submarine():
    g=mat('#e0a030',.25,.6); ball(g,1,(0,0,.9),(1.45,.68,.68)); cyl(g,.36,.5,(-.05,0,1.65)); cyl(BRASS(),.4,.07,(-.05,0,1.88)); tube(BRASS(),[(.05,0,1.9),(.05,0,2.35),(.35,0,2.35)],.06); 
    for x in(-.6,.05,.7): ring(BRASS(),.2,.05,(x,-.62,.95),(82,0,0)); ball(mat('#8fe3ff',.05,glow=1.2),.18,(x,-.58,.95),(1,.35,1))
    for i in range(4): ball(BRASS(),.3,(-1.55,.3*C(P*i/2),.9+.3*S(P*i/2)),(.25,1 if i%2==0 else .5,.5 if i%2==0 else 1))
    for x in(-.9,-.3,.35,.95): ring(BRASS(),.68*max(.2,(1-(x/1.45)**2))**.5,.025,(x,0,.9),(0,90,0))
@o
def balloon():
    for i in range(12):
        a=2*P*i/12; m=col([RED,CREAM,ORANGE][i%3]); 
        me=bpy.data.meshes.new('g'); V=[];F=[]; n=18;k=5
        for u in range(n+1):
            t=u/n; r=.95*S(P*min(1,.08+.92*t))**.7*(1 if t>.4 else .35+.65*(t/.4)**.8); z=1.1+1.95*t
            for v in range(k+1): b=a+2*P/12*v/k; q=r*(1+.05*S(P*v/k)); V.append((q*C(b),q*S(b),z))
        for u in range(n):
            for v in range(k): p=u*(k+1)+v; F.append((p,p+1,p+k+2,p+k+1))
        me.from_pydata(V,[],F); ob=bpy.data.objects.new('g',me); bpy.context.collection.objects.link(ob); fin(ob,m)
    box(mat('#a8703a',.8,bump=.5),(.42,.42,.34),(0,0,.45),bevel=.06); 
    for x in(-1,1):
        for y in(-1,1): tube(WOOD(),[(x*.18,y*.18,.6),(x*.24,y*.24,1.2)],.012)
@o
def castle():
    s=stone(); r=col('#3d56a8'); box(s,(1.5,.9,.95),(0,0,.48))
    for x,y,h in((-.85,-.4,1.35),(.85,-.4,1.35),(-.6,.45,1.8),(.6,.45,1.65),(0,.2,2.1)): 
        cyl(s,.27,h,(x,y,h/2)); cyl(s,.32,.14,(x,y,h)); cyl(r,.36,.62,(x,y,h+.37),r2=.01,bevel=0); ball(GOLD(),.04,(x,y,h+.7)); box(mat('#ffd166',.3,glow=3),(.09,.04,.18),(x,y-.27,h*.7),bevel=.02)
    for i in range(6): box(s,(.15,.14,.16),(-.62+.25*i,-.4,1.02),bevel=.02)
    slab(DARKWOOD(),[(-.2,0),(.2,0),(.2,.3)]+[(.2*C(rad(a)),.3+.2*S(rad(a))) for a in range(10,180,15)]+[(-.2,.3)],.08,(0,-.46,0)); lathe(mat('#4f9a53',.8,bump=.2),[(0,0),(1.5,0),(1.35,-.18),(.8,-.4),(0,-.5)])
@o
def crown():
    g=GOLD(); lathe(g,[(.8,0),(.86,.02),(.86,.3),(.8,.32),(.8,0)]); 
    for i in range(10):
        a=2*P*i/10; b=2*P*(i+.5)/10; h=1.0 if i%2==0 else .8
        me=bpy.data.meshes.new('p'); w=P/10; V=[(.84*C(a-w),.84*S(a-w),.3),(.84*C(a+w),.84*S(a+w),.3),(1.0*C(a),1.0*S(a),h)]; me.from_pydata(V,[],[(0,1,2)]); ob=bpy.data.objects.new('p',me); bpy.context.collection.objects.link(ob); d=ob.modifiers.new('d','SOLIDIFY'); d.thickness=.06; fin(ob,g,.02,False)
        ball(g,.075,(1.0*C(a),1.0*S(a),h+.03)); ball(mat([RED,'#10b981','#3b82f6'][i%3],.05,glass=.6),.09,(.87*C(a),.87*S(a),.16),sub=2)
    ball(col('#7a1f3d',.8),.78,(0,0,.3),(1,1,.62)); ring(WHITE(),.84,.08,(0,0,.02))
@o
def shield():
    pts=[(-.8,.9),(0,1.05),(.8,.9),(.78,.1),(.5,-.55),(0,-1),(-.5,-.55),(-.78,.1)]; slab(GOLD(),pts,.14,(0,0,1.2)); slab(col('#a3203a'),[(x*.86,y*.86) for x,y in pts],.2,(0,-.02,1.2)); slab(GOLD(),star(.42,.18),.08,(0,-.16,1.3))
    for s in(-1,1):
        def f(): slab(SILVER(),[(-.07,-1.5),(.07,-1.5),(.09,.5),(-.09,.5)],.05,bevel=.02); slab(SILVER(),[(-.07,-1.5),(.07,-1.5),(0,-1.75)],.05,bevel=.015); box(GOLD(),(.55,.12,.1),(0,0,.55)); cyl(DARKWOOD(),.05,.35,(0,0,.78)); ball(GOLD(),.09,(0,0,1.0))
        group(f,(0,.2,1.25),(0,s*42,0))
@o
def helmet():
    m=SILVER(); lathe(m,[(.62,0),(.66,.2),(.6,.75),(.52,1.1),(.3,1.4),(0,1.5)],thick=.04); box(INK(),(.75,.3,.08),(0,-.48,.85)); 
    for i in range(5): box(INK(),(.035,.1,.24),(-.24+.12*i,-.6,.42))
    box(GOLD(),(.06,.2,1.0),(0,-.55,.55)); ring(GOLD(),.64,.05,(0,0,.05)); tube(col(RED,.8),[(0,0,1.45),(0,.1,2.0),(0,.6,2.1),(0,1.0,1.5),(0,1.1,1.1)],.16,taper=lambda t:.5+1.1*S(P*min(1,t+.05)))
@o
def cannon():
    lathe(IRON(),[(0,0),(.32,0),(.34,.2),(.27,.3),(.22,1.5),(.28,1.55),(.28,1.7),(.15,1.7),(.15,1.2)],(-.55,0,.72),(0,76,0)); ball(IRON(),.13,(-.68,0,.7))
    for s in(-1,1):
        ring(WOOD(),.42,.07,(.05,s*.42,.48),(90,0,0)); cyl(BRASS(),.1,.14,(.05,s*.42,.48),(90,0,0))
        for i in range(8): a=P*i/4; tube(WOOD(),[(.05,s*.42,.48),(.05+.4*C(a),s*.42,.48+.4*S(a))],.03)
    box(DARKWOOD(),(1.4,.4,.16),(-.4,0,.42),(0,-12,0))
    for p in((.9,-.45,.14),(1.15,-.3,.14),(1.0,-.12,.14),(1.02,-.3,.36)): ball(IRON(),.14,p)
@o
def lamp():
    g=GOLD(); ball(g,.7,(0,0,.6),(1.15,.8,.55)); lathe(g,[(0,0),(.4,0),(.34,.08),(.12,.16),(.14,.3)]); tube(g,[(.6,0,.6),(1.05,0,.68),(1.3,0,.95),(1.55,0,1.0)],.17,taper=lambda t:1.25-.75*t); tube(g,[(-.65,0,.85),(-1.15,0,1.1),(-1.35,0,.65),(-.95,0,.35),(-.6,0,.4)],.055); lathe(g,[(.36,.94),(.3,1.04),(.1,1.12),(.05,1.22),(0,1.23)]); ball(g,.08,(0,0,1.28))
    tube(mat('#9b7bff',.5,glow=.6),[(1.6,0,1.05),(1.75,0,1.4),(1.35,0,1.65),(1.6,0,2.0),(1.2,0,2.25),(1.4,0,2.5)],.17,taper=lambda t:.3+1.3*S(P*min(1,t*.85+.02)))
    for i in range(7): slab(mat('#ffe08a',.3,glow=2),star(.08,.035,4),.02,(random.uniform(.9,1.9),-.1,random.uniform(1.3,2.5)))
@o
def wizardhat():
    m=col('#4a2fa8',.75); cyl(m,1.1,.08,(0,0,.05),bevel=.035); lathe(m,[(.62,.05),(.5,.45),(.36,.95),(.24,1.35)]); tube(m,[(0,0,1.2),(.02,0,1.5),(.15,0,1.8),(.45,0,1.85)],.27,taper=lambda t:1-.85*t); lathe(GOLD(),[(.63,.08),(.6,.28),(.56,.28),(.6,.08)],thick=.05)
    for i in range(12): a=2*P*i/12+random.random()*.3; z=random.uniform(.45,1.2); q=.62-.31*z+.0; 
    for x,z,s in((-.2,.6,.13),(.2,.9,.1),(-.05,1.2,.08),(.3,.5,.08)): slab(mat('#ffd66b',.3,.6,glow=.5),star(s,s*.45),.04,(x,-(.6-.3*z)+.03,z),(75,0,0))
    def w(): cyl(DARKWOOD(),.035,1.3); cyl(WHITE(),.04,.2,(0,0,.6))
    group(w,(.95,-.55,.13),(0,78,25)); slab(mat('#fff3b0',.3,glow=4),star(.2,.08,4),.03,(1.65,-.3,.4))
@o
def potion():
    g=GLASS('#dff6ff'); lathe(g,__import__('o3').smooth([(0,0),(.5,.02),(.72,.3),(.72,.6),(.5,.95),(.22,1.15),(.2,1.55),(.27,1.6)],4),thick=.04); lathe(mat('#b026ff',.1,glow=.9),[(0,.05),(.46,.06),(.66,.32),(.66,.58),(.6,.7),(0,.7)]); cyl(mat('#b07a45',.9,bump=.3),.19,.28,(0,0,1.68))
    for i in range(10): ball(mat('#f0b3ff',.1,glow=1.5),random.uniform(.03,.07),(random.uniform(-.4,.4),-.45+random.random()*.2,random.uniform(.2,.65)))
    def h(): lathe(g,[(0,0),(.32,.01),(.4,.5),(.16,.8),(.16,1.05)],thick=.03); lathe(mat('#19d3a2',.1,glow=.8),[(0,.03),(.29,.04),(.35,.42),(0,.42)]); cyl(mat('#b07a45',.9),.13,.18,(0,0,1.1))
    group(h,(.95,-.3,0),scale=.9)
def bat(at,s,rot=(0,0,0)):
    pts=[(0,.1),(.12,.28),(.2,.1),(.5,.4),(1.1,.32),(.95,-.05),(.75,.02),(.6,-.2),(.4,-.05),(.15,-.35)]; pts+= [(-x,y) for x,y in reversed(pts)][:-1]
    slab(mat('#16121f',.5),[(x*s,y*s) for x,y in pts],.05,at,(90+rot[0],rot[1],rot[2]),.012)
@o
def nightmoon():
    ball(mat('#ffe7a6',.6,glow=.9,bump=.6),1,(0,.4,1.3)); bat((-.35,-.8,1.75),.62,(0,12,0)); bat((.7,-.7,2.1),.33,(0,-14,0)); bat((-.95,-.6,.95),.36,(0,-10,0))
    g=mat('#3a3050',.7); m=mat('#231d33',.8,bump=.3); lathe(m,[(0,.1),(1.0,0),(1.3,-.2),(0,-.3)]); 
    for x,h in((.2,.75),(.5,1.0),(.8,.6)): cyl(g,.14,h,(x,-.55,h/2)); cyl(m,.2,.35,(x,-.55,h+.17),r2=.01,bevel=0); box(mat('#ffb347',.3,glow=5),(.06,.04,.12),(x,-.69,h*.65),bevel=.01)
@o
def candle():
    g=GOLD(); lathe(g,[(0,0),(.7,0),(.74,.1),(.6,.1),(.2,.14),(.22,.35),(0,.36)]); ring(g,.2,.045,(.85,0,.2),(90,0,0)); w=mat('#fbf1dc',.45); cyl(w,.18,1.1,(0,0,.9)); 
    for a,h in((.3,.4),(2.2,.6),(4.2,.35),(5.2,.7)): tube(w,[(.17*C(a),.17*S(a),1.44),(.2*C(a),.2*S(a),1.44-h)],.045)
    tube(INK(),[(0,0,1.45),(0,0,1.56)],.015); lathe(mat('#ffb02e',.3,glow=9),[(0,1.52),(.1,1.64),(.09,1.78),(.03,1.98),(0,2.08)]); lathe(mat('#fff2b8',.3,glow=14),[(0,1.55),(.055,1.63),(.04,1.74),(0,1.84)])
@o
def lantern():
    b=IRON(); g=GOLD(); cyl(b,.6,.12,(0,0,.06)); cyl(GLASS('#fff0cc'),.46,1.1,(0,0,.67)); cyl(mat('#ffb547',.3,glow=7),.13,.45,(0,0,.4)); 
    for i in range(6): a=P*i/3; cyl(b,.035,1.1,(.52*C(a),.52*S(a),.67))
    lathe(b,[(.62,1.2),(.62,1.28),(.35,1.55),(.18,1.62),(.18,1.75),(0,1.78)]); ring(g,.3,.035,(0,0,2.0),(90,0,0)); ring(g,.58,.03,(0,0,1.22))
@o
def skull():
    m=mat('#efe4cb',.5,bump=.08); k=INK(); ball(m,.8,(0,.1,1.25),(1,1.15,.95)); box(m,(.95,.8,.6),(0,-.28,.62),bevel=.22); box(m,(.8,.62,.28),(0,-.33,.18),bevel=.1)
    for s in(-1,1): ball(k,.22,(s*.3,-.72,1.1),(1,.5,.95)); ball(m,.2,(s*.62,-.4,.85),(.6,1,.6))
    slab(k,[(-.09,0),(.09,0),(0,.2)],.1,(0,-.72,.72)); 
    for i in range(6): box(WHITE(),(.11,.1,.16),(-.3+.12*i,-.67,.4),bevel=.03); box(WHITE(),(.1,.1,.13),(-.27+.11*i,-.65,.27),bevel=.03)
@o
def magnifier():
    def f(): ring(GOLD(),.75,.09,(0,0,0),(90,0,0)); cyl(GLASS('#cfeaff'),.72,.07,(0,0,0),(90,0,0)); cyl(GOLD(),.09,.25,(0,0,-.92)); cyl(DARKWOOD(),.12,.95,(0,0,-1.5),bevel=.05); ball(GOLD(),.12,(0,0,-1.98))
    group(f,(.15,-.35,1.55),(0,38,0))
    def pap(): box(PAPER(),(1.5,.03,1.9),bevel=.01); [box(col('#a8977a'),(1.0-.25*(i%3),.02,.05),(-.1,-.02,.65-.2*i),bevel=.01) for i in range(7)]
    group(pap,(0,.25,1.05),(-10,0,6))
@o
def pipe():
    w=mat('#7a3b1c',.25,noise='#5b2912'); lathe(w,[(0,0),(.3,.03),(.42,.25),(.42,.65),(.38,.85),(.27,.85),(.25,.3),(0,.25)],(-.7,0,.3)); tube(w,[(-.5,0,.45),(0,0,.35),(.5,0,.75)],.13); tube(INK(),[(.45,0,.7),(.9,0,1.1),(1.5,0,1.2)],.1,taper=lambda t:1-.35*t); ring(GOLD(),.14,.04,(.47,0,.72),(0,50,0)); ball(mat('#ff6a1f',.6,glow=2,bump=.8),.24,(-.7,0,1.03),(1,1,.35))
    tube(mat('#d9dde8',.9),[(-.7,0,1.2),(-.9,0,1.5),(-.55,0,1.8),(-.8,0,2.15),(-.45,0,2.4)],.12,taper=lambda t:.35+1.1*S(P*min(1,t*.9+.05)))
@o
def key():
    g=GOLD()
    def f():
        for a in(90,210,330): ring(g,.24,.075,(.27*C(rad(a)),0,.27*S(rad(a))+1),(90,0,0))
        cyl(g,.09,1.7,(0,0,-.05)); ring(g,.12,.05,(0,0,.55)); ring(g,.12,.05,(0,0,.38)); box(g,(.42,.12,.16),(.22,0,-.8),bevel=.02); box(g,(.32,.12,.14),(.18,0,-.52),bevel=.02); ball(mat(RED,.05,glass=.6),.12,(0,-.03,1))
    group(f,(0,0,1.2),(0,28,0))
@o
def watch():
    g=GOLD()
    def f():
        cyl(g,.95,.24,(0,0,0),(90,0,0),bevel=.09); cyl(mat('#fffaf0',.4),.8,.03,(0,-.13,0),(90,0,0),0); ring(g,.84,.06,(0,-.13,0),(90,0,0)); cyl(g,.1,.24,(0,0,1.05)); ring(g,.2,.045,(0,0,1.32),(90,0,0))
        for i in range(12): a=P*i/6; box(INK(),(.05,.03,.15 if i%3==0 else .08),(.66*S(a),-.155,.66*C(a)),(0,math.degrees(a),0),bevel=.005)
        tube(INK(),[(0,-.18,0),(-.26,-.18,.26)],.035); tube(INK(),[(0,-.19,0),(.1,-.19,.6)],.025); ball(g,.06,(0,-.2,0))
    group(f,(0,0,1),(0,-8,0)); tube(g,[(.1,0,2.35),(.6,0,2.6),(1.1,0,2.2),(1.0,0,1.4),(1.35,0,.8),(1.2,-.2,.1)],.035)
