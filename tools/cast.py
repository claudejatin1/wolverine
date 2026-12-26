from build import *
from comps import comps
import os,sys
from PIL import Image
OUT='raw/';os.makedirs(OUT,exist_ok=True)
def fem(x=.5,h=.2,race='caucasian',w='average'):
    a,b=(f'female-young-{q}muscle-{w}weight' for q in('max','average'))
    return {q:v for q,v in {M+race+'-female-young':1,M+'universal-'+a:x,M+'universal-'+b:1-x,M+f'proportions/{a}-idealproportions':x,M+f'proportions/{b}-idealproportions':1-x,M+f'height/{b}-maxheight':h}.items() if v}
def mix(d,**k):d=dict(d);d.update({a.replace('__','/').replace('_','-'):b for a,b in k.items()});return d
def add(d,e):
    d=dict(d)
    for k,v in e.items():
        assert k in TM['targets'],k
        d[k]=d.get(k,0)+v
    return d
X='expression/units/caucasian/'
MORPH=dict(blink={X+'eye-left-closure':1,X+'eye-right-closure':1},
 angry={X+'eyebrows-left-down':1,X+'eyebrows-right-down':1,X+'nose-compression':.7,X+'eye-left-slit':.4,X+'eye-right-slit':.4},
 shout={X+'mouth-open':.8,X+'mouth-upward-retraction':.5,X+'nose-left-elevation':.5,X+'nose-right-elevation':.5})
LR=lambda n,v:{n.replace('*','l'):v,n.replace('*','r'):v}
tex=set()
UP=[UI[n] for n in('DEF-upper_arm.L','DEF-forearm.L','DEF-hand.L','DEF-upper_arm.R','DEF-forearm.R','DEF-hand.R')]
def armw(w):return w[:,UP].sum(1)+w[:,[i for i,n in enumerate(ual.NAME) if 'f_' in n or 'thumb' in n]].sum(1)
def cast(name,targets,skin,parts,morph=False,sleeves=True,ycut=None,body='full',eyes='eyes_grey.png',cut={},scale=1):
    """parts: [(proxy, texture base, simplify ratio)]"""
    c=Char(targets);cm={}
    if morph:
        for k,t in MORPH.items():
            d=object.__new__(Char);d.P=human(add(targets,t));d.R,d.J,d.N,d.floor=c.R,c.J,c.N,c.floor;d.V=None;q=d.P*.1;q[:,1]-=d.floor;d.V=d.skin(q,W);d.V[:,1]-=d.V[5000,1]-c.V[5000,1]
            cm[k]=d
    dl=np.zeros(len(BP),bool);out=[]
    aw=armw(W)
    for pn,tx,ratio in parts:
        p=c.proxy(pn);inv,k=comps(p['f'],len(p['v']));order=np.argsort(-k);rk=np.argsort(order);cp=rk[inv]
        dv=np.zeros(len(BP),bool);dv[p['del_']]=1
        drop=cut.get(pn,[])
        f=p['f'];keep=np.ones(len(f),bool)
        if pn.startswith('outfit') and not sleeves:
            keep&=~(armw(p['w'])[f].mean(1)>.45);dv&=~(aw>.42)
        for q in drop:keep&=~(cp[f[:,0]]==q)
        if drop:dv&=W[:,[i for i,n in enumerate(ual.NAME) if 'thigh' in n or 'shin' in n or 'foot' in n or 'toe' in n or 'hips' in n]].sum(1)>.55
        if ycut and pn.startswith('outfit'):keep&=p['v'][f][:,:,1].max(1)<c.N[1][1]+ycut
        p['f']=f[keep];p['fu']=p['fu'][keep]
        dl|=dv
        mo={k:d.proxy(pn)['v']-p['v'] for k,d in cm.items()} if pn.startswith('eyebrow') else None
        e=expand(p,mo);e['comp']=np.minimum(cp[e['src']],15);out.append((pn.split('_')[0],tx,ratio,e))
        for t in tx.split('|'):
            if t:tex.add(t)
    if body=='full':
        b=c.body();keep=~dl[b['f']].any(1);
        inner=np.isin(BA['regions'][:],[]) 
        b['f']=b['f'][keep];b['fu']=b['fu'][keep]
        mo={k:d.V-c.V for k,d in cm.items()} if morph else None
        e=expand(b,mo);e['comp']=np.zeros(len(e['p']),int);out.insert(0,('skin',skin,.55 if morph else .3,e))
        ey=expand(c.proxy('eyes_low-poly'));ey['comp']=np.zeros(len(ey['p']),int);out.append(('eyes',eyes,1,ey));tex.add(eyes);tex.add(skin)
    bl=bytearray();arr=[]
    def put(a):
        while len(bl)%4:bl.append(0)
        o=len(bl);bl.extend(a.tobytes());return [o,a.size]
    ps=[]
    for kind,tx,ratio,e in out:
        w=np.round(e['w']*255).astype(int);w[:,0]+=255-w.sum(1)
        ps.append(dict(kind=kind,tex=tx,ratio=ratio,n=len(e['p']),p=put(e['p'].astype('<f4')),nr=put(e['n'].astype('<f4')),uv=put(e['uv'].astype('<f4')),j=put(e['j'].astype('u1')),w=put(w.astype('u1')),c=put(e['comp'].astype('u1')),i=put(e['i'].reshape(-1).astype('<u4')),morph={k:put(v.astype('<f4')) for k,v in e.get('morph',{}).items()}))
    json.dump(dict(name=name,joints=c.N.round(5).tolist(),height=float(c.V[:13380,1].max()),parts=ps),open(OUT+name+'.json','w'));open(OUT+name+'.bin','wb').write(bl)
    print(name,round(c.V[:13380,1].max(),2),[(p['kind'],p['i'][1]//3) for p in ps],len(bl)//1024)
MJ='outfit_male_casualsuit05';WS='outfit_male_worksuit01';SP='outfit_female_sportsuit01'
def T(b,s='_dye.jpg'):return b+s+'|'+b+'_normal.jpg'
B3=('shoes_shoes03','outfit_shoes03.jpg',.3)
hero=add(add(muscle(1.,.3),{M+'caucasian-male-young':-.45,M+'asian-male-young':.45}),{'torso/torso-vshape-incr':.5,'torso/torso-muscle-pectoral-incr':.5,'torso/torso-muscle-dorsi-incr':.5,'chin/chin-width-incr':.3,'chin/chin-bones-incr':.5,'chin/chin-prominent-incr':.3,'eyebrows/eyebrows-angle-down':.4,**LR('armslegs/*-upperarm-muscle-incr',.7),**LR('armslegs/*-lowerarm-muscle-incr',.7),**LR('armslegs/*-upperarm-shoulder-muscle-incr',.6),**LR('cheek/*-cheek-bones-incr',.5),**LR('cheek/*-cheek-volume-decr',.4)})
cast('hero',hero,'skin_young_asian_male.jpg',[(MJ,T(MJ),1),('shoes_shoes03','outfit_shoes03.jpg',.6),('hair_culturalibre_hair_01','hair_culturalibre_hair_01_dye.png',1),('eyebrows_eyebrow004','eyebrows_eyebrow004.png',1)],morph=True,sleeves=False)
cast('trooper',muscle(.6,.1),'skin_young_caucasian_male_bare.jpg',[(MJ,T(MJ),.45),B3])
heavy=add(muscle(1,.3,'african','max'),{'torso/torso-scale-horiz-incr':.5,**LR('armslegs/*-upperarm-muscle-incr',1),**LR('armslegs/*-lowerarm-muscle-incr',1),**LR('armslegs/*-upperarm-shoulder-muscle-incr',1),'neck/neck-scale-horiz-incr':.6})
cast('heavy',heavy,'skin_middleage_african_male_bare.jpg',[(WS,T(WS),.45),B3],cut={WS:[1]})
cast('stalker',add(fem(.8,.35),{}),'skin_young_caucasian_female_bare.jpg',[(SP,T(SP),.8),B3])
kray=add(fem(1,.6,'asian'),{'chin/chin-bones-incr':.3,**LR('cheek/*-cheek-bones-incr',.5),'eyebrows/eyebrows-angle-down':.4})
cast('kray',kray,'skin_young_asian_female_bare.jpg',[(SP,T(SP),1),B3,('hair_elvs_double_mh_braid','hair_elvs_double_mh_braid_dye.png',.7),('eyebrows_eyebrow004','eyebrows_eyebrow004.png',1)],morph=True,eyes='eyes_ice.png')
echo=add(hero,{M+'height/male-young-maxmuscle-averageweight-maxheight':.3})
cast('echo',echo,'skin_young_caucasian_male_bare.jpg',[(WS,T(WS),.6),B3],cut={WS:[1,2,3,4,5]},ycut=.13)
vale={M+'caucasian-male-old':.6,M+'caucasian-male-young':.4,M+'universal-male-old-averagemuscle-averageweight':.6,M+'universal-male-young-averagemuscle-averageweight':.4,M+'height/male-old-averagemuscle-averageweight-maxheight':.5,'chin/chin-bones-incr':.5,**LR('cheek/*-cheek-volume-decr',.5)}
ES='outfit_male_elegantsuit01'
cast('vale',vale,'skin_old_caucasian_male.jpg',[(ES,ES+'_dye.jpg',.4),('shoes_shoes03','outfit_shoes03.jpg',.3),('hair_short04','hair_short04_dye.png',1),('eyebrows_eyebrow001','eyebrows_eyebrow001.png',1)],morph=True,eyes='eyes_ice.png')
cast('civ1',muscle(.2,.1),'skin_middleage_caucasian_male.jpg',[(WS,T(WS),.35),B3,('hair_short04','hair_short04_dye.png',1),('eyebrows_eyebrow001','eyebrows_eyebrow001.png',1)])
cast('civ2',fem(.2,.1,'african'),'skin_young_african_female.jpg',[(SP,T(SP),.6),B3,('hair_afro01','hair_afro01_dye.png',1),('eyebrows_eyebrow001','eyebrows_eyebrow001.png',1)],eyes='eyes_brown.png')
# --- animation clips
CL=['Idle_Loop','Walk_Loop','Jog_Fwd_Loop','Sprint_Loop','Crouch_Idle_Loop','Crouch_Fwd_Loop','Jump_Start','Jump_Loop','Jump_Land','Roll','Death01','Hit_Chest','Hit_Head','Pistol_Aim_Neutral','Pistol_Shoot','Pistol_Idle_Loop','Punch_Jab','Punch_Cross','Punch_Enter','Sword_Attack','Sword_Idle','Idle_Talking_Loop','Fixing_Kneeling','Spell_Simple_Shoot','Spell_Simple_Idle_Loop','Sitting_Idle_Loop','Interact','Push_Loop']
MAIN=[i for i,n in enumerate(ual.NAME) if n!='root' and 'f_' not in n and 'thumb' not in n]
print([ual.NAME[i] for i in MAIN])
FPS=30;bl=bytearray();meta={}
rootR=ual.BIND[0][:3,:3]
def qmul(a,b):
    x1,y1,z1,w1=a.T if a.ndim>1 else a;x2,y2,z2,w2=b.T
    return np.stack([w1*x2+x1*w2+y1*z2-z1*y2,w1*y2-x1*z2+y1*w2+z1*x2,w1*z2+x1*y2-y1*x2+z1*w2,w1*w2-x1*x2-y1*y2-z1*z2],1)
for a in ual.G['animations']:
    if a['name'] not in CL:continue
    S=a['samplers'];dur=max(ual.G['accessors'][s['input']]['max'][0] for s in S);n=max(2,int(round(dur*FPS))+1);ts=np.linspace(0,dur,n);Q=np.zeros((n,len(MAIN),4));Q[...,3]=1;HP=np.zeros((n,3))
    for ch in a['channels']:
        nd=ch['target'].get('node')
        if nd not in ual.J:continue
        i=ual.J.index(nd)
        if i not in MAIN:continue
        s=S[ch['sampler']];t=ual.acc(s['input']);v=ual.acc(s['output']).astype(float)
        if ch['target']['path']=='rotation':
            for k in range(1,len(v)):
                if v[k]@v[k-1]<0:v[k]=-v[k]
            q=np.stack([np.interp(ts,t,v[:,k]) for k in range(4)],1);q/=np.linalg.norm(q,axis=1,keepdims=True)
            if i==1:q=qmul(ual.mq(rootR),q)
            Q[:,MAIN.index(i)]=q
        elif ch['target']['path']=='translation' and i==1:
            HP=np.stack([np.interp(ts,t,v[:,k]) for k in range(3)],1)@rootR.T
    HP=HP/0.9167
    o=len(bl);bl.extend(np.round(Q*32767).astype('<i2').tobytes());o2=len(bl);bl.extend(np.round(HP*16000).clip(-32767,32767).astype('<i2').tobytes())
    while len(bl)%4:bl.append(0)
    meta[a['name']]=dict(n=n,dur=float(dur),q=o,h=o2)
rest=[]
for i in range(NB):
    p=ual.PAR[i];R=ual.BIND[i][:3,:3];rest.append((ual.mq(R) if p<=0 else ual.mq(ual.BIND[p][:3,:3].T@R)).round(6).tolist())
json.dump(dict(names=[n.replace('DEF-','').replace('.','_') for n in ual.NAME],parents=ual.PAR,rest=rest,restWorld=[ual.mq(b[:3,:3]).round(6).tolist() for b in ual.BIND],main=MAIN,clips=meta),open(OUT+'anims.json','w'));open(OUT+'anims.bin','wb').write(bl);print('anim kb',len(bl)//1024)
json.dump(sorted(tex),open(OUT+'tex.json','w'));print(sorted(tex))
