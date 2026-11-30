"""Layers for the Machine uprising panorama. X wraps once around the room."""
from math import sin, cos, exp, tau
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'public/art/panorama'
W, H = 2400, 400
# Longitudes and roof elevations shared with the animated fires.
burns = [(72,214),(256,232),(404,191),(579,224),(758,202),(952,211),(1091,205),
         (1201,229),(1352,193),(1533,208),(1745,227),(1926,201),(2100,222),(2287,190)]

def mix(a,b,t):
    return tuple(round(x+(y-x)*min(1,max(0,t))) for x,y in zip(a,b))

def build(night):
    rng = Random(35)
    def c(day,dusk): return dusk if night else day
    def sheet(): return Image.new('RGBA',(W,H))
    def save(im,key):
        im.resize((1920,320),Image.Resampling.LANCZOS).save(OUT/f"uprising-{'night' if night else 'day'}-{key}.webp",quality=88,method=6)

    sky = Image.new('RGB',(W,H)); p=sky.load()
    zen=c((101,109,128),(26,31,55)); mid=c((224,171,147),(85,69,91)); low=c((249,199,139),(205,117,87))
    for y in range(H):
        v=y/H
        base=mix(zen,mid,v/.52) if v<.52 else mix(mid,low,(v-.52)/.22)
        for x in range(W):
            u=x/W
            haze=(.50+.27*cos(tau*(u*4-.07))+.23*cos(tau*(u*7+.11)))*exp(-((v-.50)/.19)**2)
            p[x,y]=mix(base,c((248,167,100),(211,101,74)),haze*.42)
    d=ImageDraw.Draw(sky)
    for _ in range(100 if night else 0):
        x,y=rng.randrange(W),rng.randrange(98); d.line((x,y,x+1,y),fill='#b6a3a1')
    # A low sun partially veiled in ash. Traverse periodic cloud bands across the seam.
    x,y=1227,114
    d.ellipse((x-17,y-17,x+17,y+17),fill=c('#ffe6b2','#e5d7b2'))
    for row in range(3):
        points=[];top=[]
        for x in range(0,W+5,4):
            u=x/W;v=42+row*40+9*sin(tau*(3*u+.18*row))+4*cos(tau*(7*u-.21))
            points.append((x,v));top.append((x,v+3+5*(1+cos(tau*(4*u+.17*row)))))
        d.polygon(points+top[::-1],fill=c(['#9796a1','#b5a2a2','#c9aba0'][row],['#33354e','#464052','#634e5f'][row]))
    save(sky,'sky')

    im=sheet();d=ImageDraw.Draw(im)
    for j in range(2):
        color=c(['#bd8d88','#a28488'][j],['#7a596a','#67546a'][j])
        for n in range(103):
            x=n*W/103; wide=rng.randint(18,37); roof=H*(.54+.045*sin(tau*(3*x/W+j*.36)))+rng.randint(-24,16)-j*5
            for xx in [x,x-W]:
                d.rectangle((xx,roof,xx+wide,H),fill=color)
                if n%4==0:d.rectangle((xx+3,roof-6,xx+wide-4,roof),fill=color)
                if n%13==0:d.line((xx+wide*.6,roof-28,xx+wide*.6,roof),fill=color,width=2)
    save(im,'ridge')

    im=sheet();d=ImageDraw.Draw(im)
    for i in range(80):
        x=i*W/80; wide=rng.randrange(21,38); y=rng.randrange(224,270); roof=i%5
        shade=c(['#7d7178','#837077','#8d7574'][i%3],['#3d444f','#48424e','#4e4852'][i%3])
        for xx in [x,x-W]:
            d.rectangle((xx,y,xx+wide,H),fill=shade);d.polygon([(xx+wide*.73,y),(xx+wide,y-3),(xx+wide,y+150),(xx+wide*.73,y+150)],fill=c('#706773','#363d4c'))
            if roof==0:d.line((xx+wide*.4,y-15,xx+wide*.4,y),fill=shade,width=2)
            if roof==2:d.rectangle((xx+2,y-4,xx+wide*.56,y),fill=shade)
            for ry in range(int(y+6),290,9):
                for rx in range(int(xx+4),int(xx+wide*.72-2),6):
                    if rng.random()<.48:d.rectangle((rx,ry,rx+2,ry+3),fill=c('#bba095','#bb8b77'))
    for j,(cx,roof) in enumerate(burns):
        width=18+(j*7)%13
        face=c('#806970','#4f414e'); side=c('#655f69','#373846')
        d.rectangle((cx-width,roof+6,cx+width,H), fill=face)
        d.polygon([(cx-width,roof+6),(cx-width+4,roof+6),(cx-width+7,roof-4),(cx-5,roof),(cx+3,roof+8),(cx+7,roof+3),(cx+11,roof+6),(cx+width,roof+1),(cx+width,roof+15),(cx-width,roof+15)],fill=face)
        d.polygon([(cx+width-9,roof+5),(cx+width,roof+1),(cx+width,H),(cx+width-9,H)],fill=side)
        for rx in range(cx-width+3,cx+width-10,6):
            for ry in range(roof+12,roof+76,8):
                if rng.random()<.77:d.rectangle((rx,ry,rx+2,ry+3),fill=rng.choice([c('#a68479','#997064'),'#e29469','#6e6268']))
        d.line((cx-width+5,roof-9,cx-width+7,roof+5),fill=side,width=2)
    save(im,'middle')

    im=sheet();d=ImageDraw.Draw(im)
    road=c('#4f5960','#222e3d'); lip=c('#7e7777','#554e5b')
    water=c('#697d80','#364758')
    d.rectangle((0,300,W,H),fill=water)
    for i in range(280):
        x=rng.randrange(W);y=rng.randrange(302,H);w=rng.randrange(4,40)
        for xx in [x,x-W]:d.line((xx,y,xx+w,y),fill=rng.choice([c('#88918c','#58616f'),c('#a79385','#735f66')]),width=rng.choice([1,2]))
    for j,(x,_) in enumerate(burns):
        for k in range(13):
            y=305+2*k+rng.randrange(3);r=rng.randrange(2,8)
            center=x+rng.randrange(-6,7)
            d.line((center-r,y,center+r,y),fill=c('#b0917d','#87675f'),width=1)
    for i in range(30):
        x=i*W/30;y=279+rng.randrange(19);wide=rng.randint(54,86)
        for xx in [x,x-W]:
            d.rectangle((xx,y,xx+wide,306),fill=road)
            d.rectangle((xx-1,y-2,xx+wide+1,y),fill=lip)
            if i%3==1:
                d.line((xx+13,y-23,xx+13,y-2),fill=road,width=2)
                d.line((xx+4,y-15,xx+21,y-17),fill=road,width=2)
            if i%4==0:
                d.rectangle((xx+wide*.62,y-6,xx+wide*.83,y),fill=road)
    # An uneven industrial quay along the very bottom gives a close parallax cue.
    pts=[(x,375+11*sin(tau*3*x/W)+6*cos(tau*5*x/W)) for x in range(0,W+2,2)]
    d.polygon([(0,H)]+pts+[(W,H)],fill=road);d.line(pts,fill=lip,width=2)
    save(im,'near')
for dim in (False,True):build(dim)
