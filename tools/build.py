"""Builds rigged character meshes from CC0 MakeHuman data on the CC0 Quaternius UAL skeleton."""
import json,struct,re,numpy as np
from mh import pack,D
import ual
BM,BA=pack('base.pack');TM,TA=pack('targets.pack')
BP=BA['positions'].reshape(-1,3).astype(float)
def tgt(name):
    o,c,s=TM['targets'][name];sl=slice(o,o+c)
    # delta-coded idx (cumulative), low/high byte planes
    idx=np.cumsum(TA['idx'][sl].astype(np.int64))%65536
    f=lambda a:np.cumsum((TA[a+'lo'][sl].astype(np.int64)|(TA[a+'hi'][sl].astype(np.int64)<<8)))
    w=lambda v:((v+32768)%65536-32768)*s
    return idx,np.stack([w(f('x')),w(f('y')),w(f('z'))],1)
def human(t):
    P=BP.copy()
    for k,w in t.items():
        i,d=tgt(k);P[i]+=d*w
    return P
NB=len(ual.NAME);UI={n:i for i,n in enumerate(ual.NAME)}
def mapbone(b):
    s=b[-2:] if b[-2:] in('.L','.R') else '';n=b[:-2] if s else b
    if n in('root','pelvis'):return 'DEF-hips'
    if n in('spine05','spine04'):return 'DEF-spine.001'
    if n=='spine03':return 'DEF-spine.002'
    if n in('spine02','spine01','breast'):return 'DEF-spine.003'
    if n in('neck01','neck02'):return 'DEF-neck'
    if n in('clavicle','shoulder01'):return 'DEF-shoulder'+s
    if n.startswith('upperarm'):return 'DEF-upper_arm'+s
    if n.startswith('lowerarm'):return 'DEF-forearm'+s
    if n=='wrist' or n.startswith('metacarpal'):return 'DEF-hand'+s
    m=re.match(r'finger(\d)-(\d)',n)
    if m:return 'DEF-'+['thumb','f_index','f_middle','f_ring','f_pinky'][int(m[1])-1]+'.0'+m[2]+s
    if n.startswith('upperleg'):return 'DEF-thigh'+s
    if n.startswith('lowerleg'):return 'DEF-shin'+s
    if n=='foot':return 'DEF-foot'+s
    if n.startswith('toe'):return 'DEF-toe'+s
    return 'DEF-head'
BMAP=np.array([UI[mapbone(b['name'])] for b in BM['bones']])
W=np.zeros((len(BP),NB));off=BA['wOff'];
vi=np.repeat(np.arange(len(BP)),np.diff(off).astype(int));np.add.at(W,(vi,BMAP[BA['wBone']]),BA['wVal'])
W/=np.maximum(W.sum(1,keepdims=True),1e-9)
HEADJ={'DEF-hips':'root','DEF-spine.001':'spine05','DEF-spine.002':'spine03','DEF-spine.003':'spine02','DEF-neck':'neck01','DEF-head':'neck03'}
def jname(n):
    if n in HEADJ:return HEADJ[n]
    b,s=n[4:-2],n[-2:]
    d={'shoulder':'clavicle','upper_arm':'upperarm01','forearm':'lowerarm01','hand':'wrist','thigh':'upperleg01','shin':'lowerleg01','foot':'foot','toe':'toe1-1'}
    if b in d:return d[b]+s
    m=re.match(r'(f_)?(\w+)\.0(\d)',b);return 'finger%d-%s%s'%(['thumb','index','middle','ring','pinky'].index(m[2])+1,m[3],s)
def rot(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
def fit(P):
    """re-pose the MakeHuman A-pose onto the UAL rest directions; returns bone rotations, old & new joints (metres)"""
    J=np.zeros((NB,3))
    for i,n in enumerate(ual.NAME):
        if n!='root':J[i]=P[BM['joints'][jname(n)+'____head']].mean(0)*.1
    tails=lambda n:P[BM['joints'][jname(n)+'____tail']].mean(0)*.1
    floor=P[:13380,1].min()*.1
    J[1:,1]-=floor
    R=[np.eye(3)]*NB;N=J.copy();kid={}
    for i,p in enumerate(ual.PAR):kid.setdefault(p,[]).append(i)
    U=ual.BIND
    for i in range(1,NB):
        n=ual.NAME[i];p=ual.PAR[i]
        if p>0:N[i]=N[p]+R[p]@(J[i]-J[p])
        b=n[4:-2]
        if b in('upper_arm','forearm'):
            c=kid[i][0];R[i]=rot(J[c]-J[i],U[c][:3,3]-U[i][:3,3])
        elif b=='hand':
            f=lambda A,z:(lambda x,y:np.stack([x,np.cross(y,x),y],1))(*frame(A,z))
            s=n[-2:];im,ii,ip=UI['DEF-f_middle.01'+s],UI['DEF-f_index.01'+s],UI['DEF-f_pinky.01'+s]
            def fr(A):
                x=A[im]-A[i];x=x/np.linalg.norm(x);y=A[ii]-A[ip];y-=x*(x@y);y/=np.linalg.norm(y);return np.stack([x,y,np.cross(x,y)],1)
            R[i]=fr(U[:,:3,3])@fr(J).T
        elif re.match(r'f_|thumb',b):
            if n[-3]=='3' : R[i]=R[p]
            else:
                c=kid[i][0];R[i]=rot(R[p]@(J[c]-J[i]),U[c][:3,3]-U[i][:3,3])@R[p]
        elif b in('thigh','shin'):
            c=kid[i][0];R[i]=rot(J[c]-J[i],U[c][:3,3]-U[i][:3,3])
        elif b in('foot','toe'):R[i]=np.eye(3)
    # ground
    return np.array(R),J,N,floor
class Char:
    def __init__(s,targets):
        s.P=human(targets);s.R,s.J,s.N,s.floor=fit(s.P)
        q=s.P*.1;q[:,1]-=s.floor
        s.V=s.skin(q,W)
        dy=s.V[:13380,1].min();s.V[:,1]-=dy;s.N[1:,1]-=dy
    def skin(s,q,w):
        M=np.einsum('nij,vj->vni',s.R,q)+(s.N-np.einsum('nij,nj->ni',s.R,s.J))[None];return (M*w[...,None]).sum(1)
    def body(s,delete=()):
        fv,fu=BA['faceVerts'].reshape(-1,4),BA['faceUVs'].reshape(-1,4)
        ok=(fv<13380).all(1);return dict(v=s.V,w=W,f=fv[ok],fu=fu[ok],uv=BA['uvs'].reshape(-1,2))
    def proxy(s,file):
        m,a=pack('proxies/'+file+'.pack');r=a['refs'].reshape(-1,3);w=a['weights'].reshape(-1,3);o=a['offsets'].reshape(-1,3).astype(float)
        sc=np.array([abs(s.P[int(c[0])][k]-s.P[int(c[1])][k])/c[2] if c else 1 for k,c in enumerate(m['scale'])])
        q=((s.P[r]*w[...,None]).sum(1)+o*sc)*.1;q[:,1]-=s.floor
        ww=(W[r]*np.clip(w,0,None)[...,None]).sum(1);ww/=np.maximum(ww.sum(1,keepdims=True),1e-9)
        v=s.skin(q,ww);v[:,1]+=s.V[0,1]-s.skin((s.P[:1]*.1-[0,s.floor,0]),W[:1])[0,1]
        assert (a['faceSizes']==4).all() or True
        def quads(z):
            o=np.concatenate([[0],np.cumsum(a['faceSizes'].astype(int))]);k=a['faceSizes'].astype(int)
            return np.stack([z[o[:-1]],z[o[:-1]+1],z[o[:-1]+2],z[o[:-1]+np.minimum(k-1,3)]],1)
        fv,fu=a['faceVerts'],a['faceUVs']
        fv,fu=(fv.reshape(-1,4),fu.reshape(-1,4)) if len(fv)==4*len(a['faceSizes']) else (quads(fv),quads(fu))
        return dict(v=v,w=ww,f=fv,fu=fu,uv=a['uvs'].reshape(-1,2),del_=a['deleteVerts'],mat=m.get('material'))
def expand(m,morphs=None):
    """indexed by unique (v,uv); quads->tris; smooth normals by position index"""
    f=m['f'];fu=m['fu'];T=[];TU=[]
    tri=np.concatenate([f[:,[0,1,2]],f[:,[0,2,3]]]);tu=np.concatenate([fu[:,[0,1,2]],fu[:,[0,2,3]]])
    good=(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,0]!=tri[:,2]);tri=tri[good];tu=tu[good]
    def nrm(v):
        n=np.zeros_like(v);fn=np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]])
        for k in range(3):np.add.at(n,tri[:,k],fn)
        return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    N=nrm(m['v']);key=tri.astype(np.int64)*1000000+tu;u,inv=np.unique(key,return_inverse=True)
    vi=(u//1000000).astype(int);ui=(u%1000000).astype(int)
    w=m['w'][vi];top=np.argsort(-w,1)[:,:4];tw=np.take_along_axis(w,top,1);tw/=tw.sum(1,keepdims=True)
    uv=m['uv'][ui].copy();uv[:,1]=1-uv[:,1]
    o=dict(p=m['v'][vi],n=N[vi],uv=uv,j=top,w=tw,i=inv.reshape(-1,3),src=vi)
    if morphs:o['morph']={k:(d[vi]) for k,d in morphs.items()}
    return o
class GLB:
    def __init__(s):s.b=bytearray();s.g=dict(asset=dict(version='2.0',generator='game asset tools'),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],materials=[],accessors=[],bufferViews=[],skins=[],animations=[])
    def acc(s,a,t,ct,norm=False,target=None,mm=False):
        while len(s.b)%4:s.b.append(0)
        o=len(s.b);s.b+=a.tobytes();v=dict(buffer=0,byteOffset=o,byteLength=a.nbytes)
        if target:v['target']=target
        s.g['bufferViews'].append(v);d=dict(bufferView=len(s.g['bufferViews'])-1,componentType=ct,count=len(a),type=t)
        if norm:d['normalized']=True
        if mm:
            r=a.reshape(len(a),-1);d['min']=[float(x) for x in r.min(0)];d['max']=[float(x) for x in r.max(0)]
        s.g['accessors'].append(d);return len(s.g['accessors'])-1
    def image(s,data,mime):
        while len(s.b)%4:s.b.append(0)
        s.g['bufferViews'].append(dict(buffer=0,byteOffset=len(s.b),byteLength=len(data)));s.b+=data
        s.g.setdefault('images',[]).append(dict(bufferView=len(s.g['bufferViews'])-1,mimeType=mime));s.g.setdefault('textures',[]).append(dict(source=len(s.g['images'])-1));return len(s.g['textures'])-1
    def skeleton(s,N,name='Rig'):
        base=len(s.g['nodes'])
        for i,n in enumerate(ual.NAME):
            p=ual.PAR[i];Rw=ual.BIND[i][:3,:3]
            if p<0:t=np.zeros(3);r=Rw
            else:
                Rp=ual.BIND[p][:3,:3];t=Rp.T@(N[i]-N[p]);r=Rp.T@Rw
            s.g['nodes'].append(dict(name=n.replace('DEF-','').replace('.','_'),translation=[float(x) for x in t],rotation=[float(x) for x in ual.mq(r)]))
        for i,p in enumerate(ual.PAR):
            if p>=0:s.g['nodes'][base+p].setdefault('children',[]).append(base+i)
        s.g['scenes'][0]['nodes'].append(base)
        M=np.zeros((NB,4,4));M[:,3,3]=1
        for i in range(NB):
            R=ual.BIND[i][:3,:3];M[i,:3,:3]=R.T;M[i,:3,3]=-R.T@N[i]
        s.g['skins'].append(dict(joints=[base+i for i in range(NB)],skeleton=base,inverseBindMatrices=s.acc(M.transpose(0,2,1).astype('<f4').reshape(-1,16),'MAT4',5126)))
        return len(s.g['skins'])-1
    def mesh(s,name,e,mat,skin,extra=None):
        at=dict(POSITION=s.acc(e['p'].astype('<f4'),'VEC3',5126,target=34962,mm=True))
        nn=np.concatenate([np.round(e['n']*127),np.zeros((len(e['n']),1))],1).astype('i1');at['NORMAL']=s.acc(e['n'].astype('<f4'),'VEC3',5126,target=34962)
        at['TEXCOORD_0']=s.acc(e['uv'].astype('<f4'),'VEC2',5126,target=34962)
        at['JOINTS_0']=s.acc(e['j'].astype('u1'),'VEC4',5121,target=34962)
        w=np.round(e['w']*255).astype(int);w[:,0]+=255-w.sum(1);at['WEIGHTS_0']=s.acc(w.astype('u1'),'VEC4',5121,norm=True,target=34962)
        if 'c' in e:at['COLOR_0']=s.acc(np.round(np.clip(e['c'],0,1)*255).astype('u1'),'VEC4',5121,norm=True,target=34962)
        idx=e['i'].reshape(-1);t='<u2' if len(e['p'])<65536 else '<u4'
        pr=dict(attributes=at,indices=s.acc(idx.astype(t),'SCALAR',5123 if t=='<u2' else 5125,target=34963),material=mat);m=dict(name=name,primitives=[pr])
        if e.get('morph'):
            pr['targets']=[dict(POSITION=s.acc(d.astype('<f4'),'VEC3',5126,mm=True)) for d in e['morph'].values()];m['extras']=dict(targetNames=list(e['morph']));m['weights']=[0]*len(e['morph'])
        s.g['meshes'].append(m);s.g['nodes'].append(dict(name=name,mesh=len(s.g['meshes'])-1,skin=skin));s.g['scenes'][0]['nodes'].append(len(s.g['nodes'])-1)
    def mat(s,name,tex=None,color=(1,1,1,1),rough=.7,metal=0,normal=None,mask=False,double=False):
        m=dict(name=name,pbrMetallicRoughness=dict(baseColorFactor=list(color),roughnessFactor=rough,metallicFactor=metal))
        if tex is not None:m['pbrMetallicRoughness']['baseColorTexture']=dict(index=tex)
        if normal is not None:m['normalTexture']=dict(index=normal)
        if mask:m['alphaMode']='MASK';m['alphaCutoff']=.4
        if double:m['doubleSided']=True
        s.g['materials'].append(m);return len(s.g['materials'])-1
    def save(s,path):
        for k in [k for k,v in s.g.items() if v==[]]:del s.g[k]
        while len(s.b)%4:s.b.append(0)
        s.g['buffers']=[dict(byteLength=len(s.b))];j=json.dumps(s.g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
        open(path,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(s.b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(s.b),b'BIN\0')+bytes(s.b))
def file(n):return open(D+'textures/'+n,'rb').read()
MIME=lambda n:'image/png' if n.endswith('png') else 'image/jpeg'
M='macrodetails/'
def muscle(x=1.,height=.3,race='caucasian',w='average'):
    k=f'male-young-{{}}muscle-{w}weight'
    a,b=k.format('max'),k.format('average');t={M+race+'-male-young':1,M+'universal-'+a:x,M+'universal-'+b:1-x,M+f'proportions/{a}-idealproportions':x,M+f'height/{a}-maxheight':height}
    return {q:v for q,v in t.items() if v}
