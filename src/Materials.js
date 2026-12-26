// Material system: procedural PBR texture baking on the GPU, a baked "light field" that gives every
// surface unlimited static lamps for the price of two texture reads, height fog, and character shading.
import * as THREE from '../vendor/three.js';

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
export const U = {
  time: { value: 0 }, lf: { value: black }, lfd: { value: black }, lfr: { value: new THREE.Vector4(0, 0, 0, 0) },
  fogC: { value: new THREE.Color(0x101418) }, fogS: { value: new THREE.Color(0) }, fogP: { value: new THREE.Vector4(.02, .1, 0, 1) },
  sunD: { value: new THREE.Vector3(0, 1, 0) }, wet: { value: 0 }, snow: { value: 0 },
  mir: { value: black }, mirM: { value: new THREE.Matrix4() }, mirK: { value: 0 },
};

const FRAG_PARS = `
varying vec3 vWP; varying vec3 vBP;
uniform sampler2D uLf, uLfd; uniform vec4 uLfr, uFogP; uniform vec3 uFogC, uFogS, uSunD; uniform float uTime, uWet, uSnow;
vec3 gfog(vec3 c){
  vec3 d=vWP-cameraPosition; float L=length(d); d/=max(L,1e-3);
  float k=uFogP.y, dy=d.y; float a=exp(-k*max(cameraPosition.y-uFogP.z,-4.));
  float t=abs(dy*k)<1e-4?L:(1.-exp(-L*dy*k))/(dy*k);
  float f=(1.-exp(-uFogP.x*a*t))*uFogP.w;
  vec3 fc=uFogC+uFogS*pow(max(dot(d,uSunD),0.),6.);
  vec2 q=(vWP.xz-uLfr.xy)*uLfr.z; fc+=texture2D(uLf,q).rgb*uLfr.w*.035;
  return mix(c,fc,clamp(f,0.,1.)); }
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const LIGHTFIELD = `
{ vec2 q=(vWP.xz-uLfr.xy)*uLfr.z; vec4 lc=texture2D(uLf,q), ld=texture2D(uLfd,q);
  vec3 wl=ld.xyz*2.-1.; float lh=ld.w*16.; float up=max(vWP.y-lh,0.);
  vec3 Ld=normalize((viewMatrix*vec4(wl.x,wl.y*(vWP.y>lh?-1.:1.),wl.z,0.)).xyz+vec3(0.,1e-4,0.));
  vec3 rad=lc.rgb*uLfr.w/(1.+up*up*.12); float nl=max(dot(normal,Ld),0.);
  reflectedLight.directDiffuse+=rad*(.3+.7*nl)*BRDF_Lambert(material.diffuseColor);
  #ifndef LF_CHEAP
  reflectedLight.directSpecular+=rad*nl*BRDF_GGX(Ld,geometryViewDir,normal,material);
  #endif
}
`;
/** Adds light field, fog and optional feature chunks to a standard material. */
export function patch(mat, o = {}) {
  mat.userData.u = o.uniforms || {};
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      uLf: U.lf, uLfd: U.lfd, uLfr: U.lfr, uFogC: U.fogC, uFogS: U.fogS, uFogP: U.fogP, uSunD: U.sunD, uTime: U.time, uWet: U.wet, uSnow: U.snow,
    }, mat.userData.u);
    s.vertexShader = 'varying vec3 vWP; varying vec3 vBP;\n' + (o.vPars || '') + '\n' + s.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP=position;\n' + (o.vert || ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wq=instanceMatrix*wq;
        #endif
        vWP=(modelMatrix*wq).xyz; }`);
    s.fragmentShader = (o.defs || '') + s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS + (o.pars || ''))
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (o.albedo || ''))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (o.orm || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.emissive || ''))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LIGHTFIELD)
      .replace('#include <opaque_fragment>', (o.out || '') + 'outgoingLight=gfog(outgoingLight);\n#include <opaque_fragment>');
  };
  const key = o.key || 'std'; mat.customProgramCacheKey = () => 'at_' + key;
  return mat;
}

/* ---------- procedural texture baking ---------- */
const NOISE = `
precision highp float; varying vec2 vUv; uniform float uTexel; 
float h2(vec2 p,float P){p=mod(p,P);vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p,float P){return vec2(h2(p,P),h2(p+37.7,P+0.)*1.);}
float vn(vec2 p,float P){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i,P),h2(i+vec2(1,0),P),f.x),mix(h2(i+vec2(0,1),P),h2(i+1.,P),f.x),f.y);}
float fbm(vec2 p,float P){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p,P);p*=2.;P*=2.;a*=.5;}return s;}
vec2 wor(vec2 p,float P){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 c=i+g;vec2 o=vec2(h2(c,P),h2(mod(c,P)+91.3,1e4));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b);}
float box(vec2 p,vec2 b){vec2 d=abs(p)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
struct M{vec3 c;float h;float r;float m;float a;};
`;
// Each entry returns albedo, height, roughness, metalness and occlusion for uv in 0..1 (tileable).
const RECIPES = {
  concrete: `float f=fbm(u*6.,6.),g=fbm(u*24.+7.,24.);vec2 w=wor(u*5.+fbm(u*8.,8.)*.5,5.);float cr=smoothstep(.035,.0,w.y-w.x)*smoothstep(.45,.65,vn(u*4.+3.,4.));
    float pit=smoothstep(.78,.86,vn(u*64.,64.));m.c=mix(vec3(.2,.205,.21),vec3(.4,.39,.37),f*.8+g*.3);m.c*=1.-.55*cr-.3*pit;float st=smoothstep(.5,.8,fbm(vec2(u.x*12.,u.y*2.),12.));m.c*=1.-.35*st;
    m.h=f*.35+g*.25-cr*.8-pit*.4;m.r=.88-.2*st;m.a=1.-cr*.5;`,
  floor: `vec2 s=u*2.;vec2 c=fract(s)-.5;float seam=smoothstep(.492,.5,max(abs(c.x),abs(c.y)));float f=fbm(u*5.,5.),g=fbm(u*32.,32.);
    float oil=smoothstep(.52,.72,fbm(u*4.+11.,4.));float scr=smoothstep(.93,1.,vn(vec2(u.x*3.+u.y*90.,u.y*4.),180.));
    m.c=mix(vec3(.17,.175,.18),vec3(.33,.32,.3),f*.9+g*.2)+h2(floor(s),2.)*.03;m.c*=1.-.6*oil;m.c*=1.-.7*seam;m.c+=scr*.05;m.h=g*.12+f*.1-seam*.7;m.r=mix(.72,.22,oil)-scr*.1+g*.12;m.a=1.-seam*.6;`,
  panel: `vec2 s=u*vec2(2.,2.);vec2 id=floor(s),c=fract(s)-.5;float d=box(c,vec2(.455));float seam=smoothstep(-.012,.012,d);float f=fbm(u*6.,6.),g=fbm(u*40.,40.);
    vec2 rv=abs(c)-.41;float riv=0.;vec2 rr=vec2(fract(c.x*6.+.5)-.5,abs(c.y)-.42)*vec2(1./6.,1.);riv=smoothstep(.013,.008,length(rr))*step(abs(c.x),.44);rr=vec2(fract(c.y*6.+.5)-.5,abs(c.x)-.42)*vec2(1./6.,1.);riv=max(riv,smoothstep(.013,.008,length(rr))*step(abs(c.y),.44));
    float edge=smoothstep(-.07,.0,d);float rust=smoothstep(.55,.7,f+edge*.16+g*.12);m.c=mix(vec3(.23,.27,.29),vec3(.2,.23,.24),h2(id,2.));m.c*=.8+.35*g;vec3 rc=mix(vec3(.17,.07,.03),vec3(.36,.16,.06),g);m.c=mix(m.c,rc,rust);m.c*=1.-.75*seam;
    m.h=-seam*.9+riv*.5-rust*.12*g+g*.05;m.r=mix(.45,.9,rust)+g*.1;m.m=mix(.55,.1,rust)*(1.-seam);m.a=1.-seam*.7;`,
  metal: `float f=fbm(u*5.,5.),b=vn(vec2(u.x*4.,u.y*160.),160.),g=fbm(u*30.,30.);float rust=smoothstep(.6,.75,f+g*.15);m.c=mix(vec3(.3,.31,.33),vec3(.42,.42,.43),b*.4+f*.4);m.c=mix(m.c,mix(vec3(.16,.07,.03),vec3(.33,.15,.06),g),rust);m.h=b*.08-rust*.1*g;m.r=mix(.38,.88,rust)+b*.1;m.m=mix(.9,.12,rust);`,
  rust: `float f=fbm(u*5.,5.),g=fbm(u*26.,26.),k=fbm(u*60.,60.);m.c=mix(vec3(.11,.055,.035),vec3(.42,.19,.075),f*.7+g*.4);m.c=mix(m.c,vec3(.25,.26,.27),smoothstep(.62,.7,fbm(u*4.+9.,4.)));m.h=g*.5+k*.3;m.r=.8+.15*k;m.m=.35;`,
  corr: `float w=sin(u.x*6.2831*12.)*.5+.5;float f=fbm(u*4.,4.),g=fbm(u*30.,30.);float dr=smoothstep(.45,.8,fbm(vec2(u.x*24.,u.y*2.),24.));float rust=smoothstep(.52,.72,f+dr*.2);m.c=mix(vec3(.24,.28,.3)*(.8+.3*g),mix(vec3(.15,.065,.03),vec3(.35,.16,.06),g),rust);m.c*=.6+.4*w;m.h=w*2.2+g*.05;m.r=mix(.5,.9,rust);m.m=mix(.6,.1,rust);m.a=.6+.4*w;`,
  grate: `vec2 c=fract(u*vec2(8.,24.));float bar=max(smoothstep(.16,.12,abs(c.x-.5)*1.),smoothstep(.3,.24,abs(c.y-.5)));float g=fbm(u*20.,20.);m.c=mix(vec3(.02),vec3(.27,.26,.25)*(.7+.5*g),bar);m.h=bar*1.4;m.r=.5+.3*g;m.m=.8*bar;m.a=.3+.7*bar;`,
  brick: `vec2 s=u*vec2(6.,14.);s.x+=mod(floor(s.y),2.)*.5;vec2 id=floor(s),c=fract(s)-.5;float d=box(c*vec2(1.,.45),vec2(.46,.19));float mo=smoothstep(-.02,.02,d);float g=fbm(u*28.,28.),f=fbm(u*4.,4.);float v=h2(vec2(mod(id.x,6.),id.y),1e3);
    m.c=mix(vec3(.23,.09,.065),vec3(.36,.17,.12),v)*(.6+.7*g);m.c=mix(m.c,vec3(.24,.23,.22)*(.7+.5*g),mo);m.c*=.65+.5*f;m.h=-mo*1.+g*.3+v*.15;m.r=.9;m.a=1.-mo*.4;`,
  asphalt: `float f=fbm(u*4.,4.),k=vn(u*110.,110.),g=fbm(u*50.,50.);vec2 w=wor(u*4.+fbm(u*8.,8.)*.6,4.);float cr=smoothstep(.03,.0,w.y-w.x)*smoothstep(.4,.6,vn(u*3.+2.,3.));m.c=mix(vec3(.045),vec3(.13,.13,.135),k*.5+g*.4);m.c*=.75+.5*f;m.c*=1.-.6*cr;
    float pud=smoothstep(.5,.62,fbm(u*3.+5.,3.));m.h=(k*.35+g*.2-cr*.6)*(1.-pud*.96);m.r=mix(.72,.04,pud);m.c*=1.-.45*pud;m.a=1.-pud*.0;`,
  paving: `vec2 s=u*4.;vec2 id=floor(s),c=fract(s)-.5;float d=box(c,vec2(.47));float seam=smoothstep(-.015,.02,d);float f=fbm(u*5.,5.),g=fbm(u*36.,36.);float pud=smoothstep(.55,.66,fbm(u*3.+1.,3.));m.c=mix(vec3(.15,.155,.165),vec3(.25,.245,.24),h2(id,4.)*.6+g*.4);m.c*=1.-.6*seam;m.c*=1.-.35*pud;m.h=(-seam*.8+g*.12)*(1.-pud*.8)+h2(id+3.,4.)*.1;m.r=mix(.62,.07,pud);m.a=1.-seam*.5;`,
  snow: `float f=fbm(u*4.,4.),g=fbm(u*18.,18.),k=vn(u*140.,140.);m.c=mix(vec3(.62,.68,.78),vec3(.86,.88,.92),f*.8+g*.3);m.h=f*1.6+g*.7+k*.05;m.r=.75-.25*smoothstep(.93,.98,k);m.a=.75+.25*f;`,
  dirt: `float f=fbm(u*5.,5.),g=fbm(u*24.,24.);vec2 w=wor(u*14.,14.);float st=smoothstep(.3,.18,w.x)*step(.55,h2(floor(u*14.),14.));m.c=mix(vec3(.09,.07,.055),vec3(.2,.165,.13),f*.6+g*.5);m.c=mix(m.c,vec3(.25,.24,.23),st);float sn=smoothstep(.55,.7,fbm(u*6.+4.,6.));m.c=mix(m.c,vec3(.6,.66,.74),sn);m.h=f+g*.8+st*.6;m.r=.95;`,
  rock: `float f=fbm(u*4.,4.),g=fbm(u*17.,17.);vec2 w=wor(u*5.+f,5.);float cr=smoothstep(.12,.0,w.y-w.x);m.c=mix(vec3(.12,.125,.135),vec3(.32,.31,.31),f*.6+g*.5);m.c*=1.-.5*cr;m.h=f*1.4+g*.8-cr*1.;m.r=.9;m.a=1.-.5*cr;`,
  bark: `float w=fbm(vec2(u.x*14.+fbm(u*4.,4.)*2.,u.y*3.),14.);float r=abs(fract(w*4.)-.5)*2.;float g=fbm(u*30.,30.);m.c=mix(vec3(.05,.04,.035),vec3(.2,.16,.13),r*.7+g*.35);m.h=r*2.+g*.4;m.r=.95;m.a=.5+.5*r;`,
  wood: `vec2 s=vec2(u.x*5.,u.y);float id=floor(s.x);float x=fract(s.x)-.5;float seam=smoothstep(.46,.5,abs(x));float gr=fbm(vec2(u.x*50.,u.y*3.+id*3.7),50.);float g=fbm(u*20.,20.);m.c=mix(vec3(.12,.085,.055),vec3(.3,.22,.15),gr*.8+h2(vec2(id,1.),5.)*.3);m.c*=(1.-.8*seam)*(.7+.5*g);m.h=gr*.5-seam*1.;m.r=.82;m.a=1.-seam*.5;`,
  paint: `float g=fbm(u*30.,30.),f=fbm(u*5.,5.);float ch=smoothstep(.64,.7,f+g*.12);m.c=mix(vec3(.8)*(.8+.25*g),vec3(.16,.1,.07),ch);m.h=-ch*.4+g*.06;m.r=mix(.42,.85,ch)+g*.1;m.m=mix(.15,.3,ch);`,
  suit: `vec2 s=u*40.;float w=max(smoothstep(.2,.5,abs(fract(s.x)-.5)),smoothstep(.2,.5,abs(fract(s.y+floor(s.x)*.5)-.5)));float g=fbm(u*16.,16.);float sc=smoothstep(.95,1.,vn(vec2(u.x*6.+u.y*60.,u.y*8.),120.));m.c=vec3(.72+.35*g)*(1.-.0*w);m.h=g*.4-w*.0+sc*.3;m.r=.75+.35*g-sc*.2;m.m=1.;`,
};
let quad, qs, qc;
/** Bakes albedo, ORM and normal maps for one recipe and returns them. */
export function bake(R, name, size, strength = 1, aniso = 4) {
  if (!quad) { quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); qs = new THREE.Scene(); qs.add(quad); qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); }
  const out = []; const old = R.getRenderTarget(), tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping;
  for (let k = 0; k < 3; k++) {
    const rt = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, colorSpace: k ? THREE.NoColorSpace : THREE.SRGBColorSpace });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = aniso;
    quad.material = new THREE.RawShaderMaterial({
      uniforms: { uTexel: { value: 1 / size }, uS: { value: strength } }, depthTest: false, depthWrite: false,
      vertexShader: 'attribute vec3 position;varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position,1.);}',
      fragmentShader: NOISE + `uniform float uS;M f(vec2 u){M m;m.c=vec3(.5);m.h=0.;m.r=.8;m.m=0.;m.a=1.;${RECIPES[name]}return m;}
      void main(){${k === 0 ? 'gl_FragColor=vec4(max(f(vUv).c,0.),1.);' : k === 1 ? 'M m=f(vUv);gl_FragColor=vec4(clamp(vec3(m.a,m.r,m.m),0.,1.),1.);' :
        'float e=1.5*uTexel;float a=f(vUv).h,b=f(vUv+vec2(e,0.)).h,c=f(vUv+vec2(0.,e)).h;vec3 n=normalize(vec3((a-b)*uS,(a-c)*uS,e*22.));gl_FragColor=vec4(n*.5+.5,1.);'}}`,
    });
    R.setRenderTarget(rt); R.render(qs, qc); quad.material.dispose(); out.push(rt);
  }
  R.setRenderTarget(old); R.toneMapping = tm;
  return { map: out[0].texture, orm: out[1].texture, normal: out[2].texture, dispose: () => out.forEach(t => t.dispose()) };
}
const STR = { concrete: .5, floor: .35, panel: .8, metal: .3, rust: .5, corr: 1.2, grate: 1, brick: .8, asphalt: .35, paving: .5, snow: .5, dirt: .8, rock: 1, bark: 1, wood: .6, paint: .3, suit: .12 };

/** Caches baked materials for a level. Vertex colour tints, `snow` adds snow on upward faces, `wet` darkens and glosses. */
export class MaterialLibrary {
  constructor(renderer, q) { this.R = renderer; this.q = q; this.tex = {}; this.mats = {}; }
  textures(name) { return this.tex[name] || (this.tex[name] = bake(this.R, name, this.q.texSize, STR[name], this.q.aniso)); }
  get(name, o = {}) {
    const key = name + JSON.stringify(o); if (this.mats[key]) return this.mats[key];
    const t = this.textures(name);
    const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, vertexColors: true, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
    if (this.q.aoMaps) { m.aoMap = t.orm; }
    m.normalScale.setScalar(o.ns || 1);
    const snow = o.snow ? 1 : 0, wet = o.wet ? 1 : 0, win = o.win ? 1 : 0, mir = o.mir ? 1 : 0;
    patch(m, {
      key: 'lib' + snow + wet + win + mir + (this.q.cheapLF ? 'c' : ''), defs: this.q.cheapLF ? '#define LF_CHEAP\n' : '',
      orm: (snow ? `vec3 gn=normalize(cross(dFdx(vWP),dFdy(vWP)));float sn=smoothstep(.45,.8,gn.y+(n3(vWP*3.)-.5)*.5+(n3(vWP*11.)-.5)*.25);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.77,.85),sn);roughnessFactor=mix(roughnessFactor,.8,sn);metalnessFactor*=1.-sn;` : '') +
        (wet ? `diffuseColor.rgb*=.72;roughnessFactor*=.62;` : '') +
        // Rows of windows on tall facades: some lit, all glossy.
        (win ? `vec3 wN=normalize(cross(dFdx(vWP),dFdy(vWP)));vec3 winE=vec3(0.);if(abs(wN.y)<.4&&vWP.y>4.6){float al=abs(wN.x)>abs(wN.z)?vWP.z:vWP.x;vec2 wq=vec2(al/2.3,(vWP.y-4.6)/3.3);vec2 wi=floor(wq),wf=fract(wq)-.5;float fw=fwidth(wq.x)+fwidth(wq.y);float wm=smoothstep(.02+fw,-.02-fw*.2,max(abs(wf.x)-.34,abs(wf.y+.02)-.3));float hh=h13(vec3(wi,floor(vWP.x*.02)+floor(vWP.z*.02)*7.)),h2=h13(vec3(wi.yx+4.,1.));float lit=step(.66,hh);vec3 wc=h2<.55?vec3(1.,.66,.34):h2<.8?vec3(.55,.8,1.):vec3(1.,.42,.55);float bl=smoothstep(-.4,.35,wf.y+h2*.4-.2);winE=wc*wm*(lit*(.35+.65*bl)*(.5+h2)*1.5+.012);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015,.02,.026),wm);roughnessFactor=mix(roughnessFactor,.08,wm);metalnessFactor*=1.-wm*.6;}` : ''),
      emissive: win ? 'totalEmissiveRadiance+=winE;' : '', uniforms: mir ? { uMir: U.mir, uMirM: U.mirM, uMirK: U.mirK } : {}, pars: mir ? 'uniform sampler2D uMir;uniform mat4 uMirM;uniform float uMirK;' : '',
      out: mir ? `if(uMirK>0.&&vWP.y<.4){vec4 mp=uMirM*vec4(vWP,1.);vec3 vN=inverseTransformDirection(normal,viewMatrix);vec2 mu=mp.xy/mp.w+vN.xz*.06;float ro=roughnessFactor;float cs=max(dot(vN,normalize(cameraPosition-vWP)),0.);float fr=.06+.94*pow(1.-cs,4.);float b=ro*.03;vec3 mc=(texture2D(uMir,mu).rgb*2.+texture2D(uMir,mu+vec2(0.,b)).rgb+texture2D(uMir,mu-vec2(0.,b)).rgb+texture2D(uMir,mu+vec2(b*.5,b*2.)).rgb+texture2D(uMir,mu-vec2(b*.5,b*2.)).rgb)/6.;outgoingLight=mix(outgoingLight,min(mc,vec3(12.)),clamp((1.-smoothstep(.04,.6,ro))*(fr*.85+.1),0.,.85)*uMirK);}` : '',
    });
    return this.mats[key] = m;
  }
  /** Glowing lamp / neon surface: vertex colour is emitted light. */
  glow(power = 4) {
    const key = 'glow' + power; if (this.mats[key]) return this.mats[key];
    const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.color.setScalar(power); m.toneMapped = true;
    return this.mats[key] = fogBasic(m);
  }
  dispose() { for (const k in this.tex) this.tex[k].dispose(); for (const k in this.mats) this.mats[k].dispose(); }
}
export function fogBasic(m, o = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLf: U.lf, uLfd: U.lfd, uLfr: U.lfr, uFogC: U.fogC, uFogS: U.fogS, uFogP: U.fogP, uSunD: U.sunD, uTime: U.time, uWet: U.wet, uSnow: U.snow }, o.uniforms || {});
    s.vertexShader = 'varying vec3 vWP; varying vec3 vBP;\n' + s.vertexShader.replace('#include <project_vertex>', `vBP=position;
      #include <project_vertex>
      {vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       wq=instanceMatrix*wq;
      #endif
      vWP=(modelMatrix*wq).xyz;}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <opaque_fragment>', (o.out || '') + 'outgoingLight=gfog(outgoingLight);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'fb_' + (o.key || ''); return m;
}

/* ---------- character materials ---------- */
const FRESNEL_RIM = `float rim=pow(1.-max(dot(normalize(vViewPosition),normal),0.),3.);`;
/** Skin with ember scars, wounds that open and close with health, and a regeneration glow. */
export function skinMaterial(map, color, embers) {
  const u = { uWound: { value: 0 }, uHeal: { value: 0 }, uRage: { value: 0 }, uEmber: { value: embers || 0 }, uEc: { value: new THREE.Color(0xff5a14) }, uFlash: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({ map, color, roughness: .52, metalness: 0, sheen: .25, sheenRoughness: .5, sheenColor: new THREE.Color(.5, .18, .1) });
  return patch(m, {
    key: 'skin', uniforms: u, pars: 'uniform float uWound,uHeal,uRage,uEmber,uFlash;uniform vec3 uEc;float gWound,gVein;',
    albedo: `{ vec3 p=vBP; float a=n3(p*vec3(9.,7.,9.)+n3(p*14.)*1.6), b=n3(p*vec3(22.,15.,22.));
      float ridge=1.-abs(a*2.-1.); gVein=smoothstep(.93,.995,ridge);
      float zone=uEmber*smoothstep(.12,.32,abs(p.x)+n3(p*4.)*.12)*smoothstep(1.75,1.62,p.y);
      gVein*=clamp(zone+uRage*.7+uHeal*.5,0.,1.);
      float w=smoothstep(1.-uWound*.62,1.04-uWound*.62,n3(p*10.+5.)*.7+b*.45); gWound=w;
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.32,.28),smoothstep(.75,.95,ridge)*zone*.6);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.012,.008),w*.9); }`,
    orm: 'roughnessFactor=mix(roughnessFactor,.22,gWound);',
    emissive: `totalEmissiveRadiance+=uEc*(gVein*(.35+uRage*3.+uHeal*2.5)*(.75+.25*sin(uTime*3.+vBP.y*14.))+gWound*uHeal*2.2);`,
    out: FRESNEL_RIM + 'outgoingLight+=uEc*(rim*(uHeal*.5+uRage*.35))+vec3(1.,.85,.7)*uFlash*(.25+rim);',
  });
}
export function clothMaterial(map, normalMap, colors, o = {}) {
  const u = { uCol: { value: Array.from({ length: 8 }, (_, i) => new THREE.Color(colors[Math.min(i, colors.length - 1)])) }, uFlash: { value: 0 }, uWound: { value: 0 }, uDissolve: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ map, normalMap, roughness: o.rough ?? .85, metalness: o.metal || 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (normalMap) m.normalScale.setScalar(1.4);
  return patch(m, {
    key: 'cloth', uniforms: u, vPars: 'attribute float comp;varying float vC;', vert: 'vC=comp;', pars: 'varying float vC;uniform vec3 uCol[8];uniform float uFlash,uWound;',
    albedo: `{int k=int(vC+.5);diffuseColor.rgb*=k==0?uCol[0]:k==1?uCol[1]:k==2?uCol[2]:k==3?uCol[3]:uCol[4];float d=n3(vBP*7.)*.5+n3(vBP*23.)*.3;diffuseColor.rgb*=.72+.5*d;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.012,.008),smoothstep(1.-uWound*.5,1.05-uWound*.5,n3(vBP*8.)*.75+.25*d)*.8);}`,
    out: FRESNEL_RIM + 'outgoingLight+=vec3(1.,.8,.6)*uFlash*(.2+rim);',
  });
}
/** Armour and weapons: per-vertex colour, metalness, roughness and emission. */
export function gearMaterial(tex) {
  const u = { uGlow: { value: 1 }, uFlash: { value: 0 }, uEc: { value: new THREE.Color(1, 1, 1) } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.map, normalMap: tex.normal, roughnessMap: tex.orm, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  return patch(m, {
    key: 'gear', uniforms: u, vPars: 'attribute vec3 mre;varying vec3 vM;', vert: 'vM=mre;', pars: 'varying vec3 vM;uniform float uGlow,uFlash;uniform vec3 uEc;',
    orm: 'metalnessFactor=vM.x;roughnessFactor=clamp(vM.y*(.6+.5*roughnessFactor),.05,1.);',
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*uEc*vM.z*uGlow*8.;diffuseColor.rgb*=1.-min(vM.z*1.6,1.);',
    out: FRESNEL_RIM + 'outgoingLight+=vec3(1.,.8,.6)*uFlash*(.2+rim);',
  });
}
export function hairMaterial(map, color, tip) {
  const m = new THREE.MeshPhysicalMaterial({ map, color, roughness: .42, metalness: 0, alphaTest: .32, side: THREE.DoubleSide, sheen: .5, sheenRoughness: .35, sheenColor: new THREE.Color(color).multiplyScalar(.6) });
  return patch(m, { key: 'hair', uniforms: { uTip: { value: new THREE.Color(tip || 0) }, uRage: { value: 0 } }, pars: 'uniform vec3 uTip;uniform float uRage;',
    emissive: 'float tp=smoothstep(1.66,1.44,vBP.y+(n3(vBP*30.)-.5)*.1);diffuseColor.rgb=mix(diffuseColor.rgb,uTip*.5+diffuseColor.rgb*step(uTip.r,.001),tp*step(.001,uTip.r)*.8);totalEmissiveRadiance+=uTip*tp*tp*(.12+uRage*1.6);' });
}
