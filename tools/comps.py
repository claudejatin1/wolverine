from build import *
def comps(f,n):
    p=np.arange(n)
    def find(x):
        while p[x]!=x:p[x]=p[p[x]];x=p[x]
        return x
    for q in f:
        a=find(q[0])
        for k in q[1:]:
            b=find(k)
            if a!=b:p[b]=a
    r=np.array([find(i) for i in range(n)]);u,inv,c=np.unique(r,return_inverse=True,return_counts=True);return inv,c
if __name__=='__main__':
    c=Char(muscle(1.,.25))
    import sys
    for n in ['outfit_male_casualsuit05','outfit_male_worksuit01','outfit_female_sportsuit01','outfit_male_casualsuit01','outfit_male_elegantsuit01','outfit_female_casualsuit02','shoes_shoes03','shoes_shoes02','hair_culturalibre_hair_01']:
        p=c.proxy(n);inv,k=comps(p['f'],len(p['v']));print(n)
        for i in np.argsort(-k)[:9]:
            v=p['v'][inv==i];print('   ',i,k[i],'y',v[:,1].min().round(2),v[:,1].max().round(2),'x',v[:,0].min().round(2),v[:,0].max().round(2),'z',v[:,2].min().round(2),v[:,2].max().round(2))
