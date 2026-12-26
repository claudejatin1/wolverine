import fs from 'fs';import {MeshoptSimplifier as S} from 'meshoptimizer';import sharp from 'sharp';
await S.ready;S.useExperimentalFeatures=true;const O='/home/user/wolverine/assets/';const D='/root/dl/npm/ara3d-data/package/assets/textures/';
const T={f:Float32Array,b:Uint8Array,u:Uint32Array};
let tot=0;
for(const f of fs.readdirSync('raw').filter(x=>x.endsWith('.json')&&!/anims|tex/.test(x))){
 const m=JSON.parse(fs.readFileSync('raw/'+f)),B=fs.readFileSync('raw/'+f.replace('json','bin'));const get=(t,[o,n])=>new T[t](B.buffer.slice(B.byteOffset+o,B.byteOffset+o+n*T[t].BYTES_PER_ELEMENT));
 const ch=[];let len=0;const put=a=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength);const pad=(4-len%4)%4;if(pad){ch.push(Buffer.alloc(pad));len+=pad}const o=len;ch.push(b);len+=b.length;return [o,a.length]};
 const parts=[];let tris=0;
 for(const p of m.parts){
  const P=get('f',p.p),N=get('f',p.nr),U=get('f',p.uv),J=get('b',p.j),W=get('b',p.w),C=get('b',p.c);let I=get('u',p.i);
  if(p.ratio<1){const [r]=S.simplifyWithAttributes(I,P,3,N,3,[.5,.5,.5],null,Math.floor(I.length*p.ratio/3)*3,.02,[]);I=r}
  // compact
  const map=new Int32Array(p.n).fill(-1);let k=0;const src=[];for(const i of I)if(map[i]<0){map[i]=k++;src.push(i)}
  const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(const i of src)for(let a=0;a<3;a++){mn[a]=Math.min(mn[a],P[i*3+a]);mx[a]=Math.max(mx[a],P[i*3+a])}
  const p16=new Uint16Array(k*3),n8=new Int8Array(k*3),u16=new Int16Array(k*2),j=new Uint8Array(k*4),w=new Uint8Array(k*4),c=new Uint8Array(k);
  src.forEach((i,q)=>{for(let a=0;a<3;a++){p16[q*3+a]=Math.round((P[i*3+a]-mn[a])/(mx[a]-mn[a]||1)*65535);n8[q*3+a]=Math.round(N[i*3+a]*127)}u16[q*2]=Math.round(U[i*2]*16384);u16[q*2+1]=Math.round(U[i*2+1]*16384);for(let a=0;a<4;a++){j[q*4+a]=J[i*4+a];w[q*4+a]=W[i*4+a]}c[q]=C[i]});
  const idx=new Uint16Array(I.length);for(let i=0;i<I.length;i++)idx[i]=map[I[i]];if(k>65535)throw 'big';
  const morph={};for(const [n,a] of Object.entries(p.morph)){const d=get('f',a);const vi=[],vd=[];src.forEach((i,q)=>{const x=d[i*3],y=d[i*3+1],z=d[i*3+2];if(x*x+y*y+z*z>1e-8){vi.push(q);vd.push(x*1e5,y*1e5,z*1e5)}});morph[n]=[put(Uint16Array.from(vi)),put(Int16Array.from(vd,Math.round))]}
  parts.push({kind:p.kind,tex:p.tex,n:k,mn,mx,p:put(p16),nr:put(n8),uv:put(u16),j:put(j),w:put(w),c:put(c),i:put(idx),morph});tris+=I.length/3}
 const b=Buffer.concat(ch).toString('base64');fs.writeFileSync(O+'chars/'+m.name+'.js',`export default ${JSON.stringify({name:m.name,joints:m.joints,height:m.height,parts})};\nexport const data="${b}";\n`);tot+=b.length;console.log(m.name,tris,(b.length/1024|0)+'KB',parts.map(p=>p.kind+p.i[1]/3).join())
}
const A=fs.readFileSync('raw/anims.bin').toString('base64');fs.writeFileSync(O+'anims.js',`export default ${fs.readFileSync('raw/anims.json')};\nexport const data="${A}";\n`);tot+=A.length;
let tt=0;for(const t of JSON.parse(fs.readFileSync('raw/tex.json'))){const big=t==='skin_young_asian_male.jpg';const sz=/eyes/.test(t)?256:/eyebrow/.test(t)?256:big?2048:/skin/.test(t)?1024:/normal/.test(t)?512:/hair/.test(t)?1024:768;
 let s=sharp(D+t).resize(sz,sz);const png=/png$/.test(t)&&!/eyes/.test(t);const out=O+'tex/'+t.replace(/\.(png|jpg)$/,png?'.webp':'.jpg');if(png)await s.webp({quality:80,alphaQuality:85}).toFile(out);else await s.flatten({background:'#888'}).jpeg({quality:big?82:80,mozjpeg:true}).toFile(out);const z=fs.statSync(out).size;tt+=z;console.log(t,z>>10)}
console.log('geo',tot>>10,'tex',tt>>10);
