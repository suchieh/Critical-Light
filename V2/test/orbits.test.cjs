const test=require('node:test');
const assert=require('node:assert/strict');
const O=require('../src/orbits');
const {end,orbit}=O.make();
const sample=(i,t)=>{
  const y=t*O.steps,j=Math.floor(y),f=y-j;
  return orbit[j*O.width+i]*(1-f)+orbit[(j+1)*O.width+i]*f;
};

test('all rays reach a horizon or escape, including the critical neighbourhood',()=>{
  assert.ok(end.every(t=>Number.isFinite(t)&&t>0&&t<(O.height-1)/O.steps));
  assert.ok(orbit.every(x=>x>=0&&Number.isFinite(x)));
  for(let i=1;i<O.width;i++){
    assert.ok(O.impact(i)>O.impact(i-1));
    if(i<O.half)assert.ok(end[i]>end[i-1]);
    if(i>O.half)assert.ok(end[i]<end[i-1]);
  }
  assert.ok(end[O.half]>4*Math.PI);
});
test('outgoing and incoming branches are symmetric for escaping light',()=>{
  for(let i=O.half;i<O.width;i+=9)
    for(let j=1;j<10;j++) {
      const t=end[i]*j/20;
      assert.ok(Math.abs(sample(i,t)-sample(i,end[i]-t))<.000012);
    }
});
test('turning points satisfy the null energy equation',()=>{
  for(let i=O.half;i<O.width;i+=3){
    const x=sample(i,end[i]/2);
    assert.ok(Math.abs(1-x*x+2*x*x*x/O.impact(i))<.00002);
  }
});
test('finite observer offset and lookup agree over the camera range',()=>{
  for(const r of [30,36,62,96,180]) for(let i=1;i<O.width;i+=7){
    const b=O.impact(i);
    if(b/r>.62)continue;
    const t=O.offset(b,r);
    assert.ok(Math.abs(sample(i,t)-b/r)<.000012);
  }
});
test('weak-field deflection approaches the first two Schwarzschild terms',()=>{
  const b=O.impact(O.width-1), deflection=end[O.width-1]-Math.PI;
  assert.ok(Math.abs(deflection-4/b-15*Math.PI/(4*b*b))<.000004);
});
