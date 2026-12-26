import gzip,json,struct,numpy as np
D='/root/dl/npm/ara3d-data/package/assets/'
DT={'Uint32Array':'<u4','Uint16Array':'<u2','Int16Array':'<i2','Uint8Array':'u1','Float32Array':'<f4'}
def pack(f):
    b=open(D+f,'rb').read()
    if b[:2]==b'\x1f\x8b': b=gzip.decompress(b)
    n=struct.unpack('<I',b[4:8])[0]; j=json.loads(b[8:8+n]); 
    base=8+n
    base=(base+3)&~3
    return j['meta'],{a['name']:np.frombuffer(b,DT[a['type']],a['length'],base+a['offset']).copy() for a in j['arrays']}
