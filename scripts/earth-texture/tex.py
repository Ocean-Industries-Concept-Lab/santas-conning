import json, math, numpy as np, random
from PIL import Image, ImageDraw, ImageFilter
from cities import C
W,H=4096,2048; SS=2
P=json.load(open('land.json'))
mask=Image.new('L',(W*SS,H*SS),0); d=ImageDraw.Draw(mask)
def xy(lon,lat): return ((lon+180)/360*W*SS,(90-lat)/180*H*SS)
for poly in P:
  for k,ring in enumerate(poly):
    pts=[]; off=0; prev=None
    for lon,lat in ring:
      if prev is not None:
        dl=lon-prev
        if dl>180: off-=360
        elif dl<-180: off+=360
      pts.append([lon+off,lat]); prev=lon
    net=pts[-1][0]-pts[0][0]
    if abs(net)>300:
      pole=-90 if min(p[1] for p in pts)<0 else 90
      pts+= [[pts[-1][0],pole],[pts[0][0],pole]]
    fill=255 if k==0 else 0
    for sh in (-360,0,360):
      q=[xy(lo+sh,la) for lo,la in pts]
      if len(q)>2: d.polygon(q,fill=fill)
mask=mask.resize((W,H),Image.LANCZOS)
m=np.asarray(mask).astype(np.float32)/255
rng=np.random.default_rng(7)
def noise(scale,seed):
  r=np.random.default_rng(seed); a=r.random((H//scale+2,W//scale+2)).astype(np.float32)
  im=Image.fromarray((a*255).astype(np.uint8)).resize((W,H),Image.BICUBIC)
  return np.asarray(im).astype(np.float32)/255
n1=noise(64,1)*0.5+noise(16,2)*0.3+noise(4,3)*0.2
n2=noise(128,4)*0.6+noise(32,5)*0.4
lat=np.linspace(90,-90,H)[:,None]*np.ones((1,W))
alat=np.abs(lat)
# ocean
oc=np.stack([16+8*n2,38+14*n2,78+26*n2],-1)
oc*= (1-0.25*(alat/90)**2)[...,None]
# snow fraction
snowline=np.where(lat>0,46,-58)
sf=np.clip((alat-np.abs(snowline))/12+ (n1-0.5)*1.6,0,1)
sf=np.where(alat>66,1.0,sf)
dark=np.stack([34+30*n1,44+30*n1,60+28*n1],-1)
snow=np.stack([150+70*n1,170+60*n1,200+45*n1],-1)
land=dark*(1-sf[...,None])+snow*sf[...,None]
col=oc*(1-m[...,None])+land*m[...,None]
# coast rim
edge=np.asarray(mask.filter(ImageFilter.GaussianBlur(3))).astype(np.float32)/255
rim=np.clip(edge*(1-m)*2.2,0,1)
col+= rim[...,None]*np.array([30,55,90])
Image.fromarray(np.clip(col,0,255).astype(np.uint8)).save('../../public/tex/earth.jpg',quality=86)
# lights
LW,LH=4096,2048
L=np.zeros((LH,LW),np.float32)
mk=m
rr=np.random.default_rng(11)
for name,la,lo,w in C:
  n=int(60+w*90)
  sig=0.5+0.35*math.sqrt(w)
  la_s=la+rr.normal(0,sig,n); lo_s=lo+rr.normal(0,sig/max(0.2,math.cos(math.radians(la))),n)
  for a,b in zip(la_s,lo_s):
    x=int((b+180)/360*LW)%LW; y=int((90-a)/180*LH)
    if 0<=y<LH and mk[y,x]>0.4: L[y,x]+=rr.uniform(0.3,1.0)
  x=int((lo+180)/360*LW)%LW; y=int((90-la)/180*LH); L[y,x]+=3+w*0.4
# sparse rural lights in populated bands
for _ in range(60000):
  a=rr.uniform(-40,64); b=rr.uniform(-180,180)
  x=int((b+180)/360*LW)%LW; y=int((90-a)/180*LH)
  if mk[y,x]>0.5 and rr.random()<0.25: L[y,x]+=rr.uniform(0.05,0.3)
Li=Image.fromarray(np.clip(L*255,0,255).astype(np.uint8))
g1=np.asarray(Li.filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32)
g2=np.asarray(Li.filter(ImageFilter.GaussianBlur(4))).astype(np.float32)
v=np.clip(g1*1.7+g2*0.8,0,255)/255
rgb=np.stack([v*255, v*200, v*120],-1)
Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save('../../public/tex/lights.jpg',quality=85)
