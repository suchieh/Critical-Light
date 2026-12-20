const test=require('node:test'), assert=require('node:assert/strict');
const O=require('../src/orbits'), Echo=require('../src/echo'),Motion=require('../src/motion');
const tables=O.make();
function sample(table,b,a){
  const d=Math.log(Math.max(1,Math.abs(b-O.critical)/O.epsilon));
  const c=b<O.critical?1023*(1-d/O.left):1024+1023*d/O.right;
  const i=Math.floor(c), y=a*O.steps,j=Math.floor(y);
  const row=k=>table[k*O.width+i]*(1-c+i)+table[k*O.width+i+1]*(c-i);
  return row(j)*(1-y+j)+row(j+1)*(y-j)
}
test('independent angle quadrature: small b, first cell and shader boundary',()=>{
  let worst=0;
  for(const b of [.0001,.001,.009,.02,.03,.05598,.056,.0999,.1,.1001,.5,1,3,4.49])
    for(const r of [4.5,6,8,12,20,28]){
      const h=b/r/4096;
      let a=0;
      for(let i=0;i<4096;i++){
        const x=(i+.5)*h;
        a+=h/Math.sqrt(1-x*x+2*x**3/b)
      }
      const x=b<.1?O.incoming(b,a):sample(tables.orbit,b,a);
      worst=Math.max(worst,Math.abs(r-b/x));
    }
  console.log('worst radius error',worst);
  assert.ok(worst<.0004)
});
test('time LUT agrees with independent pericentre quadrature at both images',()=>{
  assert.ok(tables.delay.every(t=>Number.isFinite(t)&&t>=0));
  for(const ray of Echo.paths){
    const a=O.offset(ray.b,Echo.R), last=a+ray.sweep;
    const r=ray.b/sample(tables.orbit,ray.b,last);
    const t=sample(tables.delay,ray.b,last)-sample(tables.delay,ray.b,a)-r-2*Math.log(r-2);
    console.log('b, r, time, error',ray.b,r,t,t-ray.delay);
    assert.ok(Math.abs(r-Echo.r)<.001);
    assert.ok(Math.abs(t-ray.delay)<.01);
  }
  assert.ok(Echo.gap>14 && Echo.gap<15)
});
test('meter excludes inactive time, degrades on sustained load and recovers',()=>{
 for(const pause of [200,500,900,2900]){
   const m=Motion.meter();let t=0,scale=1;
   const run=(n,dt,on)=>{for(let j=0;j<n;j++)scale=m.tick(t+=dt,on,true,scale)?.scale??scale};
   run(5,16,true);run(pause/10,10,false);run(100,16,true);
   assert.equal(scale,1);
   m.reset();run(27,40,true);assert.equal(scale,.9);
   run(660,16,true);assert.equal(scale,1)
 }
});
test('long take holds still, crosses the equator without zoom, joins continuously',()=>{
 const start={distanceM:62,pitch:3.3,yaw:12,roll:-6.4};
 const p=s=>Motion.pose(start,s);
 assert.deepEqual(p(0),[62,3.3,12,-6.4]);assert.deepEqual(p(15),p(26));
 assert.ok(p(55)[1]>0 && p(78)[1]<0);
 for(let t=55;t<=78;t+=.1){const [d,,y,r]=p(t);assert.deepEqual([d,y,r],[65,37,-5])}
 for(let i=0;i<620*60;i++){
   const a=p(i/60),b=p((i+1)/60);
   assert.ok(a.every((v,j)=>Math.abs(v-b[j])<.25))
 }
});
test('both plotted rays share one source, observer and turning radius',()=>{
  const points=Echo.paths.map(ray=>{
    const p=Echo.trace(ray);
    assert.ok(Math.abs(p[0][0]-Echo.R)<1e-10);
    assert.ok(Math.abs(Math.min(...p.map(([x,y])=>Math.hypot(x,y)))-ray.q)<.0002);
    assert.ok(Math.abs(Math.hypot(...p.at(-1))-Echo.r)<1e-8);
    return p.at(-1)
  });
  assert.ok(Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1])<.0002)
});
