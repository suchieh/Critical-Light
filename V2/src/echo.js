// Reference solver for the two selected turning rays. Does not read the GPU
// tables. q is the pericentre. z=sqrt(1-q/r) regularizes the turning point.
const Echo = (() => {
  const R=53, pitch=27, r=11.3, phi=2.32;
  const inc=pitch*Math.PI/180;
  const angle=Math.acos(Math.cos(inc)*Math.cos(phi));
  function leg(q,to,withTime,n=256){
    const b=q/Math.sqrt(1-2/q), h=Math.sqrt(1-q/to)/n;
    let sum=0;
    for(let i=0;i<=n;i++){
      const u=(i*h)**2, x=q/(1-u);
      const d=2/Math.sqrt(2-6/q+u*(6/q-1-2*u/q));
      sum+=d*(withTime?x*x/(b*(1-2/x)):1)*(i===0||i===n?1:i%2?4:2)
    }
    return sum*h/3
  }
  function solve(sweep,sign){
    let lo=3,hi=r;
    for(let i=0;i<50;i++){
      const q=(lo+hi)/2;
      if(leg(q,R,false)+leg(q,r,false)>sweep)lo=q;
      else hi=q;
    }
    const q=(lo+hi)/2, b=q/Math.sqrt(1-2/q);
    const travel=leg(q,R,true,1024)+leg(q,r,true,1024);
    const sin=b*Math.sqrt(1-2/R)/R;
    const scale=sign*sin/(Math.sqrt(1-sin*sin)*.46*Math.sin(angle));
    return {q,b,sweep,travel,delay:travel-R-2*Math.log(R-2),
      x:scale*Math.sin(phi),y:scale*Math.sin(inc)*Math.cos(phi)}
  }
  const paths=[solve(angle,1),solve(2*Math.PI-angle,-1)];
  // Equal-scale coordinate-plane inset. Integrate angular increments on
  // both sides of the pericentre. These points are not animation keyframes.
  function trace(ray){
    const sign=ray.sweep>Math.PI?-1:1,q=ray.q;
    const a=-Math.sqrt(1-q/R),end=Math.sqrt(1-q/r),h=(end-a)/512;
    const points=[];
    let theta=0;
    for(let i=0;i<=512;i++){
      const z=a+h*i, distance=q/(1-z*z);
      points.push([distance*Math.cos(theta),distance*Math.sin(theta)]);
      const u=(z+h*.5)**2;
      theta+=sign*h*2/Math.sqrt(2-6/q+u*(6/q-1-2*u/q));
    }
    return points;
  }
  const gap=paths[1].delay-paths[0].delay;
  return {R,pitch,r,phi,paths,gap,trace,begin:paths[0].delay-9,end:paths[1].delay+9};
})();
if(typeof module!=='undefined')module.exports=Echo;
