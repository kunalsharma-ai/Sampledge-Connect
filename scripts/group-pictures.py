import math, random, sys
from PIL import Image, ImageDraw, ImageFilter
S=640; OUT=sys.argv[1]
def grad(c1,c2,h=S):
    im=Image.new('RGB',(S,S)); d=ImageDraw.Draw(im)
    for y in range(S):
        t=min(1,y/h); d.line([(0,y),(S,y)],fill=tuple(int(c1[i]+(c2[i]-c1[i])*t) for i in range(3)))
    return im
def hx(s): s=s.lstrip('#'); return tuple(int(s[i:i+2],16) for i in (0,2,4))
def ridge(d,base,amp,color,seed,step=40):
    r=random.Random(seed); pts=[(0,S)]; x=0
    while x<=S+step:
        pts.append((x,base-r.random()*amp)); x+=step
    pts+= [(S,S)]; d.polygon(pts,fill=color)
def smooth_hills(d,base,amp,freq,phase,color):
    pts=[(0,S)]+[(x,base+amp*math.sin(x/S*math.pi*freq+phase)) for x in range(0,S+8,8)]+[(S,S)]
    d.polygon(pts,fill=color)
def sun(im,cx,cy,r,color,glow=True):
    if glow:
        g=Image.new('RGBA',(S,S),(0,0,0,0)); gd=ImageDraw.Draw(g)
        gd.ellipse([cx-r*2.2,cy-r*2.2,cx+r*2.2,cy+r*2.2],fill=color+(90,)); g=g.filter(ImageFilter.GaussianBlur(r*0.8)); im.paste(g,(0,0),g)
    ImageDraw.Draw(im).ellipse([cx-r,cy-r,cx+r,cy+r],fill=color)
def stars(d,n,seed,maxy=S):
    r=random.Random(seed)
    for _ in range(n):
        x,y,s=r.random()*S,r.random()*maxy,r.random()*2.2+0.6; d.ellipse([x-s,y-s,x+s,y+s],fill=(255,255,255))
scenes={}
def scene(f): scenes[f.__name__]=f; return f
@scene
def sunset():
    im=grad(hx('#ff7e5f'),hx('#feb47b'),S*0.7); sun(im,S/2,S*0.62,90,hx('#fff3c4')); d=ImageDraw.Draw(im)
    ridge(d,S*0.72,60,hx('#7b3f61'),1); ridge(d,S*0.82,50,hx('#4a2545'),2); return im
@scene
def mountains():
    im=grad(hx('#a1c4fd'),hx('#c2e9fb')); d=ImageDraw.Draw(im)
    for i,(b,a,c) in enumerate([(S*0.55,180,'#6b8fb5'),(S*0.68,140,'#4d6f94'),(S*0.82,90,'#2f4a6b')]): ridge(d,b,a,hx(c),i+5,80)
    return im
@scene
def beach():
    im=grad(hx('#4facfe'),hx('#00f2fe'),S*0.55); sun(im,S*0.75,S*0.22,48,hx('#fffbe0')); d=ImageDraw.Draw(im)
    d.rectangle([0,S*0.55,S,S],fill=hx('#1c8fd6')); smooth_hills(d,S*0.6,8,6,0,hx('#3aa7e8'))
    smooth_hills(d,S*0.78,30,1.2,1,hx('#f6d7a7')); smooth_hills(d,S*0.86,20,1.6,2,hx('#efc88f')); return im
@scene
def night_sky():
    im=grad(hx('#0f2027'),hx('#2c5364')); d=ImageDraw.Draw(im); stars(d,140,3,S*0.75)
    sun(im,S*0.72,S*0.25,42,hx('#f5f3ce')); d.ellipse([S*0.72-30,S*0.25-48,S*0.72+40,S*0.25+20],fill=hx('#14303d'))
    ridge(d,S*0.85,70,hx('#09161c'),9,60); return im
@scene
def city():
    im=grad(hx('#141e30'),hx('#5d4157')); d=ImageDraw.Draw(im); stars(d,60,4,S*0.5); r=random.Random(7); x=0
    while x<S:
        w=r.randint(40,90); h=r.randint(140,380); d.rectangle([x,S-h,x+w,S],fill=hx('#1b1b2f'))
        for wy in range(int(S-h+14),S-10,22):
            for wx in range(x+8,x+w-10,16):
                if r.random()<0.45: d.rectangle([wx,wy,wx+7,wy+10],fill=hx('#ffd56b'))
        x+=w+4
    return im
@scene
def forest():
    im=grad(hx('#d4fc79'),hx('#96e6a1')); d=ImageDraw.Draw(im); r=random.Random(11)
    for layer,(col,base) in enumerate([('#5a9e6f',0.62),('#3d7a52',0.74),('#245c3a',0.88)]):
        for i in range(9):
            x=r.random()*S; h=r.randint(140,240)-layer*20; w=h*0.45; y=S*base
            d.polygon([(x,y-h),(x-w/2,y),(x+w/2,y)],fill=hx(col))
        d.rectangle([0,S*base,S,S],fill=hx(col))
    return im
@scene
def ocean():
    im=grad(hx('#2193b0'),hx('#6dd5ed')); d=ImageDraw.Draw(im)
    for i,c in enumerate(['#bfe9f7','#8fd3ee','#4fb3dd','#2a8fc2','#156a9a']):
        smooth_hills(d,S*(0.35+i*0.14),22,3+i*0.5,i,hx(c))
    return im
@scene
def desert():
    im=grad(hx('#f7971e'),hx('#ffd200'),S*0.6); sun(im,S*0.3,S*0.3,60,hx('#fff4d1')); d=ImageDraw.Draw(im)
    smooth_hills(d,S*0.66,40,1.1,0.5,hx('#e2843b')); smooth_hills(d,S*0.78,35,1.4,2,hx('#c96a2b')); smooth_hills(d,S*0.9,25,1.8,1,hx('#a9521f')); return im
@scene
def aurora():
    im=grad(hx('#0b1026'),hx('#1b2a4a')); d=ImageDraw.Draw(im); stars(d,90,12,S*0.7)
    g=Image.new('RGBA',(S,S),(0,0,0,0)); gd=ImageDraw.Draw(g)
    for i,c in enumerate([(80,255,170,120),(60,200,255,100),(170,110,255,90)]):
        pts=[(x,S*(0.3+0.08*i)+60*math.sin(x/S*math.pi*2+i)) for x in range(0,S+8,8)]
        for k in range(30): gd.line([(x,y+k*3) for x,y in pts],fill=c[:3]+(max(0,c[3]-k*4),),width=3)
    g=g.filter(ImageFilter.GaussianBlur(8)); im.paste(g,(0,0),g); d=ImageDraw.Draw(im); ridge(d,S*0.86,60,hx('#050914'),13,50); return im
@scene
def confetti():
    im=grad(hx('#8e2de2'),hx('#4a00e0')); d=ImageDraw.Draw(im); r=random.Random(5)
    cols=['#ffd54f','#ff6f91','#4dd0e1','#aed581','#ffffff','#ffab40']
    for _ in range(160):
        x,y=r.random()*S,r.random()*S; w=r.randint(6,16); a=r.random()*math.pi
        pts=[(x+math.cos(a+k*math.pi/2)*w*(1 if k%2 else 0.5),y+math.sin(a+k*math.pi/2)*w*(1 if k%2 else 0.5)) for k in range(4)]
        d.polygon(pts,fill=hx(r.choice(cols)))
    return im
@scene
def hearts():
    im=grad(hx('#ff9a9e'),hx('#fad0c4')); d=ImageDraw.Draw(im); r=random.Random(8)
    for _ in range(26):
        x,y,s=r.random()*S,r.random()*S,r.randint(18,60); c=hx(r.choice(['#ff4d6d','#ff8fa3','#ffffff','#c9184a']))
        d.ellipse([x-s,y-s,x,y],fill=c); d.ellipse([x,y-s,x+s,y],fill=c); d.polygon([(x-s,y-s/2),(x+s,y-s/2),(x,y+s*0.9)],fill=c)
    return im
@scene
def bokeh():
    im=grad(hx('#2b5876'),hx('#4e4376')); g=Image.new('RGBA',(S,S),(0,0,0,0)); gd=ImageDraw.Draw(g); r=random.Random(21)
    for _ in range(45):
        x,y,s=r.random()*S,r.random()*S,r.randint(20,70); c=r.choice([(255,214,120),(255,160,200),(140,220,255),(255,255,255)])
        gd.ellipse([x-s,y-s,x+s,y+s],fill=c+(r.randint(50,120),))
    g=g.filter(ImageFilter.GaussianBlur(6)); im.paste(g,(0,0),g); return im
@scene
def waves():
    im=grad(hx('#ee9ca7'),hx('#ffdde1')); d=ImageDraw.Draw(im)
    for i,c in enumerate(['#f7a8b8','#d98bb8','#a874b5','#7a5fa8','#4f4a96']):
        smooth_hills(d,S*(0.25+i*0.16),40,2+i*0.3,i*1.3,hx(c))
    return im
@scene
def snow_peaks():
    im=grad(hx('#e0eafc'),hx('#cfdef3')); d=ImageDraw.Draw(im)
    for (cx,h,w,c) in [(S*0.3,380,420,'#7f9cc0'),(S*0.72,300,380,'#5f7fa8')]:
        d.polygon([(cx,S-h-80),(cx-w/2,S),(cx+w/2,S)],fill=hx(c)); d.polygon([(cx,S-h-80),(cx-w*0.12,S-h-80+h*0.28),(cx+w*0.12,S-h-80+h*0.28)],fill=hx('#ffffff'))
    smooth_hills(d,S*0.9,12,2,0,hx('#f4f8ff')); return im
@scene
def sunrise_field():
    im=grad(hx('#fceabb'),hx('#f8b500'),S*0.6); sun(im,S/2,S*0.58,70,hx('#fff7d6')); d=ImageDraw.Draw(im)
    smooth_hills(d,S*0.62,24,1.2,0,hx('#8bc34a')); smooth_hills(d,S*0.74,26,1.5,1.5,hx('#689f38')); smooth_hills(d,S*0.88,22,1.9,3,hx('#4b7a26')); return im
@scene
def galaxy():
    im=grad(hx('#000428'),hx('#004e92')); g=Image.new('RGBA',(S,S),(0,0,0,0)); gd=ImageDraw.Draw(g); r=random.Random(31)
    for k in range(900):
        a=k*0.11; rad=k*0.32; x=S/2+math.cos(a)*rad+r.gauss(0,10); y=S/2+math.sin(a)*rad*0.6+r.gauss(0,10)
        gd.ellipse([x-2,y-2,x+2,y+2],fill=(230,200,255,170))
    g=g.filter(ImageFilter.GaussianBlur(2)); im.paste(g,(0,0),g); d=ImageDraw.Draw(im); stars(d,120,32); return im
for name,f in scenes.items():
    im=f().resize((320,320),Image.LANCZOS); im.save(f'{OUT}/{name}.jpg',quality=84,optimize=True)
print(len(scenes))
