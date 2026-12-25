import sys, json, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
bg = Image.new('RGBA', im.size, (255,255,255,255)); bg.alpha_composite(im)
g = np.array(bg.convert('L')).astype(float)
ys, xs = np.where(g < 128)
x0,x1,y0,y1 = xs.min()-4, xs.max()+4, ys.min()-4, ys.max()+4
g = g[y0:y1, x0:x1]
H, W = g.shape
v = (128 - g)  # >0 inside
v = np.pad(v, 1, constant_values=-128); H += 2; W += 2
# marching squares with linear interpolation
def lerp(a,b): return a/(a-b)
segs = {}
def P(x,y): return (round(x,3), round(y,3))
edges = []
for y in range(H-1):
    for x in range(W-1):
        a,b,c,d = v[y,x], v[y,x+1], v[y+1,x+1], v[y+1,x]
        idx = (a>0)*8 + (b>0)*4 + (c>0)*2 + (d>0)
        if idx in (0,15): continue
        top = P(x+lerp(a,b), y) if (a>0)!=(b>0) else None
        right = P(x+1, y+lerp(b,c)) if (b>0)!=(c>0) else None
        bot = P(x+lerp(d,c), y+1) if (d>0)!=(c>0) else None
        left = P(x, y+lerp(a,d)) if (a>0)!=(d>0) else None
        pts = [p for p in (top,right,bot,left) if p]
        if len(pts)==2: edges.append((pts[0],pts[1]))
        else:  # saddle
            edges.append((top,right) if idx in (10,) else (top,left)); edges.append((bot,left) if idx==10 else (bot,right))
adj = {}
for p,q in edges:
    adj.setdefault(p,[]).append(q); adj.setdefault(q,[]).append(p)
used=set(); loops=[]
for e in edges:
    if (e[0],e[1]) in used or (e[1],e[0]) in used: continue
    loop=[e[0]]; prev=e[0]; cur=e[1]; used.add(e)
    while cur!=loop[0]:
        loop.append(cur)
        nx=[n for n in adj[cur] if n!=prev and (cur,n) not in used and (n,cur) not in used]
        if not nx: break
        used.add((cur,nx[0])); prev,cur=cur,nx[0]
    if len(loop)>20: loops.append(loop)
def rdp(pts, eps):
    pts=np.array(pts)
    def rec(s,e):
        if e<=s+1: return [s]
        a,b=pts[s],pts[e]; d=b-a; n=np.hypot(*d) or 1
        seg=pts[s+1:e]; dist=np.abs(d[0]*(seg[:,1]-a[1])-d[1]*(seg[:,0]-a[0]))/n
        i=np.argmax(dist)
        if dist[i]>eps: m=s+1+i; return rec(s,m)+rec(m,e)
        return [s]
    idx=rec(0,len(pts)-1)+[len(pts)-1]
    return pts[idx].tolist()
def area(l):
    a=np.array(l); return 0.5*np.sum(a[:,0]*np.roll(a[:,1],-1)-np.roll(a[:,0],-1)*a[:,1])
def inside(pt, poly):
    x,y=pt; c=False; n=len(poly)
    for i in range(n):
        x1,y1=poly[i]; x2,y2=poly[(i+1)%n]
        if (y1>y)!=(y2>y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1: c=not c
    return c
def simp(l):
    a=np.array(l); k=int(np.argmax(np.hypot(*(a-a[0]).T)))
    return rdp(l[:k+1],0.45)[:-1]+rdp(l[k:]+[l[0]],0.45)[:-1]
loops=[simp(l) for l in loops]
s = 1.0/W*2  # normalize width ~2 units
cx, cy = W/2, H/2
norm=[[[ (x-cx)*s, -(y-cy)*s ] for x,y in l] for l in loops]
depth=[sum(inside(l[0],o) for j,o in enumerate(norm) if j!=i) for i,l in enumerate(norm)]
shapes=[]
for i,l in enumerate(norm):
    if depth[i]%2==0:
        holes=[h for j,h in enumerate(norm) if depth[j]==depth[i]+1 and inside(h[0],l)]
        shapes.append({'outer':l,'holes':holes})
json.dump({'aspect':W/H,'shapes':[{'outer':[[round(a,4),round(b,4)] for a,b in sh['outer']],'holes':[[[round(a,4),round(b,4)] for a,b in h] for h in sh['holes']]} for sh in shapes]}, open(out,'w'))
print('loops',len(loops),'pts',sum(len(l) for l in loops),'shapes',len(shapes),[len(s['holes']) for s in shapes], 'WxH',W,H)
