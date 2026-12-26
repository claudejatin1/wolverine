import json,numpy as np
P='/root/dl/ual1/gltf-universal-animation-library-HEAD/glTF/'
G=json.load(open(P+'AnimationLibrary_Godot_Standard.gltf'));B=open(P+'AnimationLibrary_Godot_Standard.bin','rb').read()
CT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(i):
    a=G['accessors'][i];v=G['bufferViews'][a['bufferView']];n=NC[a['type']];dt=np.dtype(CT[a['componentType']])
    o=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride',0)
    if st and st!=n*dt.itemsize:
        return np.stack([np.frombuffer(B,dt,n,o+st*k) for k in range(a['count'])])
    return np.frombuffer(B,dt,a['count']*n,o).reshape(a['count'],n) if n>1 else np.frombuffer(B,dt,a['count'],o)
def qm(q):
    x,y,z,w=q;return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def mq(m):
    t=np.trace(m)
    if t>0:
        s=np.sqrt(t+1)*2;q=[(m[2,1]-m[1,2])/s,(m[0,2]-m[2,0])/s,(m[1,0]-m[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(m)));j=(i+1)%3;k=(i+2)%3;s=np.sqrt(max(1e-12,1+m[i,i]-m[j,j]-m[k,k]))*2
        q=[0,0,0,0];q[i]=s/4;q[3]=(m[k,j]-m[j,k])/s;q[j]=(m[j,i]+m[i,j])/s;q[k]=(m[k,i]+m[i,k])/s
    q=np.array(q);return q/np.linalg.norm(q)
S=G['skins'][0];J=S['joints'];NAME=[G['nodes'][j]['name'] for j in J]
par={}
for i,n in enumerate(G['nodes']):
    for c in n.get('children',[]):par[c]=i
PAR=[J.index(par[j]) if par.get(j) in J else -1 for j in J]
ib=acc(S['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
BIND=np.linalg.inv(ib)
if __name__=='__main__':
    for n,p,b in zip(NAME,PAR,BIND):print(n,p,b[:3,3].round(3),b[:3,1].round(2),b[:3,2].round(2))
