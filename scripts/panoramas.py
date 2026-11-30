"""Paint seamless, four-window-wide landscape strips for the built-in rooms."""
from pathlib import Path
from math import sin, cos, pi
from random import Random
from PIL import Image, ImageDraw, ImageColor

out=Path(__file__).resolve().parents[1]/'public/art/panorama'
out.mkdir(parents=True,exist_ok=True)
W,H=3072,512
for room in ('hills','harbor','alpine'):
    harbor=room=='harbor'
    alpine=room=='alpine'
    for night in (False,True):
        mode='night' if night else 'day'
        def col(day,dusk): return dusk if night else day
        def new(): return Image.new('RGBA',(W,H))
        def save(layer,name):
            layer.resize((2048,384),Image.Resampling.LANCZOS).save(out/f'{room}-{mode}-{name}.webp',quality=90,method=6)
        def band(draw,profile,color):
            draw.polygon([(0,H),(0,H*profile(0))]+[(x,H*profile(x/W)) for x in range(0,W+1,4)]+[(W,H)],fill=color)
        def rect(draw,x,y,w,h,c):
            draw.rectangle((x,y,x+w,y+h),fill=c)
        sky=new();d=ImageDraw.Draw(sky)
        top=ImageColor.getrgb(col('#8ebcc1','#25374f'));low=ImageColor.getrgb(col('#f7e5c8','#ae8790'))
        for y in range(H):
            t=min(1,y/H*1.38)
            d.line((0,y,W,y),fill=tuple(round(a+(b-a)*t) for a,b in zip(top,low)))
        rng=Random(17)
        if night:
            for _ in range(145):
                x=rng.randrange(W);y=rng.randrange(int(H*.58));r=rng.choice([1,1,2])
                d.ellipse((x-r,y-r,x+r,y+r),fill='#e9dfc4')
        for u in (.487,):
            x=u*W;y=H*(.47 if harbor else .32);r=H*(.027 if harbor else .025)
            d.ellipse((x-r,y-r,x+r,y+r),fill=col('#ffe3a0','#fff0cf'))
        if not night:
            for u,v in ((.13,.26),(.34,.38),(.73,.24),(.88,.36)):
                x=W*u;y=H*v
                d.rounded_rectangle((x-42,y,x+42,y+7),radius=4,fill='#deede3')
                d.ellipse((x-18,y-6,x+16,y+7),fill='#deede3')
        save(sky,'sky')

        far=new();d=ImageDraw.Draw(far)
        band(d,lambda u:.47+.049*cos(2*pi*(5*u+.08))+.032*sin(2*pi*9*u),col('#a1b6a4','#777287'))
        band(d,lambda u:.54+.041*sin(2*pi*(7*u-.15))+.024*cos(2*pi*11*u),col('#849e90','#60677b'))
        if alpine:
            for i in range(-1,16):
                x=i*W/15;y=H*(.29+.13*(.5+.5*cos(i*2*pi/3)));w=W*.078
                d.polygon([(x-w,H*.65),(x,y),(x+w,H*.65)],fill=col('#869ba4','#59687e'))
                d.polygon([(x-w*.27,y+(H*.65-y)*.27),(x,y),(x+w*.25,y+(H*.65-y)*.25),
                           (x+w*.13,y+16),(x+w*.07,y+22),(x-w*.04,y+14)],fill=col('#e7e9d9','#b2b7ca'))
        save(far,'ridge')

        middle=new();d=ImageDraw.Draw(middle)
        ground=H*.67
        if harbor:
            for block in range(12):
                x=(block+.56)*W/12
                for j in range(2+block%3):
                    w=38+rng.randrange(35);h=16+rng.randrange(20)
                    a=x+j*28;roof=ground-h
                    c=col(['#ac8c78','#a69b86','#82958d'][j%3],['#705c67','#676575','#586576'][j%3])
                    rect(d,a,roof,w,h,c)
                    d.polygon([(a-3,roof),(a+w*.16,roof-6),(a+w*.84,roof-6),(a+w+3,roof)],fill=col('#7f8378','#535c6a'))
                    for k in range(3):rect(d,a+7+k*w*.28,roof+6,4,6,col('#d6c9a8','#efc385'))
                if block%3==2 or block==5:
                    rect(d,x+4,ground-65,8,65,col('#a37964','#685869'))
                    rect(d,x+2,ground-68,12,5,col('#866b5e','#58505e'))
            band(d,lambda u:.655+.009*cos(2*pi*7*u),col('#758a7c','#4e6270'))
            band(d,lambda u:.68+.005*sin(2*pi*5*u),col('#83aaa8','#456374'))
            for i in range(145):
                x=rng.randrange(W);y=rng.randrange(round(H*.70),round(H*.93))
                rect(d,x,y,rng.randrange(7,50),2,col('#b8ccbd','#718591'))
        else:
            band(d,lambda u:.65+.068*sin(2*pi*(4*u+.2))+.035*cos(2*pi*10*u),col('#789b83','#556c70'))
            for u in (.13,.29,.475,.66,.82):
                x=W*u;y=H*(.65+.068*sin(2*pi*(4*u+.2))+.035*cos(2*pi*10*u))
                rect(d,x,y-17,32,18,col('#dbc8a4','#9b8991'))
                d.polygon([(x-4,y-17),(x+13,y-31),(x+36,y-17)],fill=col('#a27661','#765f70'))
                rect(d,x+17,y-11,5,7,col('#868f79','#f1d08d'))
        if alpine:
            middle=new();d=ImageDraw.Draw(middle)
            band(d,lambda u:.60+.038*cos(2*pi*(8*u+.1)),col('#67958b','#426b71'))
            band(d,lambda u:.66+.008*sin(2*pi*5*u),col('#78abae','#466c83'))
            for i in range(120):
                x=rng.randrange(W);y=rng.randrange(round(H*.70),round(H*.95))
                rect(d,x,y,rng.randrange(12,49),2,col('#b4cfca','#75919f'))
        save(middle,'middle')

        near=new();d=ImageDraw.Draw(near)
        bank=lambda u:(.915 if harbor else .848)+.029*sin(2*pi*(5*u+.22))+.021*cos(2*pi*9*u)
        band(d,bank,col('#5e837a','#364e59'))
        if harbor:
            for u in (.110,.270,.460,.665,.840):
                x=W*u;y=H*(.810+.016*sin(u*18))
                d.polygon([(x-19,y),(x+21,y),(x+15,y+6),(x-12,y+6)],fill=col('#795f50','#465260'))
                rect(d,x,y-51,2,52,col('#716f60','#707580'))
                d.polygon([(x-2,y-49),(x-2,y-5),(x-23,y-5)],fill=col('#f3dfad','#b9adb0'))
                d.polygon([(x+4,y-39),(x+17,y-6),(x+4,y-6)],fill=col('#bd8e70','#8c7481'))
        else:
            for group in (.09,.22,.40,.55,.72,.91):
                for j in range(4):
                    u=group+j*.005;x=W*u;y=H*bank(u)+2;h=26+rng.randrange(34)
                    d.polygon([(x-10,y),(x,y-h),(x+10,y)],fill=col('#648676','#3c5960'))
        save(near,'near')
