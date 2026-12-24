"""Matched offline fork benchmark: same saved starting board, commands, logging."""
import gzip,hashlib,json,sys,time
import pikapro
d=json.load(gzip.open(sys.argv[1],'rt',encoding='utf-8'))
assert d['revision']=='7aa073fb2e466ad984fa24619312f87e42543a46'
c=d['full'][0];assert c['status']=='complete'
b=pikapro.Battle(d['format'],c['teams'],seed=c['seed'],log=True)

def step(w,cmds):
 for j,x in enumerate(cmds):
  if x is not None:w.submit(j,x)
def snapshot():
 return hashlib.sha256(str((b.state(),b.log('spectator'),b.request_json(0),b.request_json(1))).encode()).hexdigest()
step(b,c['cmds'][0]);before=snapshot()
w=b.fork()
for x in c['cmds'][1:]:step(w,x)
pub=[l for l in w.log('spectator') if l and l!='|' and not l.startswith('|t:|')]
assert pub[pub.index('|start'):]==c['public'][c['public'].index('|start'):]
def branch(kind):
 w=b.fork()
 if kind in ('turn','full'):step(w,c['cmds'][1])
 if kind=='full':
  for x in c['cmds'][2:]:step(w,x)
  assert w.over and ('p1','p2')[w.winner]==c['winner'] and w.turn==c['turn']
out={}
for name,n in [('clone',1000),('turn',500),('full',100)]:
 for _ in range(10):branch(name)
 runs=[]
 for _ in range(3):
  t=time.perf_counter()
  for i in range(n):branch(name)
  runs.append((time.perf_counter()-t)*1000)
 out[name]={'n':n,'ms':runs}
assert snapshot()==before
print(json.dumps({'pin':d['revision'],'trace':{k:c[k] for k in ('k','num','seat')},'root_unchanged':True,'logging':'on','runs':out},indent=2))
