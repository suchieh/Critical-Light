// Sampling is active only while submitting a continuous stream of draws.
// The camera and the simulation have separate clocks.
const Motion = (() => {
  function meter() {
    let start, count, good;
    function reset(){ start=undefined; count=good=0 }
    reset();
    function tick(now,active,adaptive,scale){
      if(!active){reset(); return {text:'静止',scale}}
      if(start===undefined){start=now;return}
      count++;
      if(now-start<1000)return;
      const fps=count*1000/(now-start);
      count=0;start=now;
      if(adaptive){
        good=fps>56 ? good+1 : 0;
        if(fps<43 && scale>.6){scale=Math.max(.6,scale-.1);reset()}
        if(good>=5 && scale<1){scale=Math.min(1,scale+.05);reset()}
      }
      return {text:Math.round(fps)+' FPS',scale}
    }
    return {tick,reset}
  }
  // Each pair of equal poses is a deliberate hold. The pass through zero
  // altitude keeps distance, azimuth and roll locked.
  const shots=[
    [0,  94, 24,   0, -11],
    [13, 94, 24,   0, -11],
    [35, 65,  7,  25,  -5],
    [41, 65,  7,  25,  -5],
    [64, 65, -8,  25,  -5],
    [72, 65, -8,  25,  -5],
    [91, 72,-18,  56,  12],
    [104,72,-18,  56,  12],
    [133,134,-8, 101,  17],
    [159,112,19, 143,   5],
    [184,90, 54, 183, -13],
    [201,90, 54, 183, -13],
    [234,47, 10, 245,  -9],
    [246,47, 10, 245,  -9],
    [290,94, 24, 360, -11]
  ];
  function between(a,b,t){
    const m=t*t*t*(10+t*(-15+6*t));
    return a.map((x,i)=>x+(b[i]-x)*m)
  }
  function pose(initial,s){
    const start=[initial.distanceM,initial.pitch,initial.yaw,initial.roll];
    const first=shots[0].slice(1);first[2]+=initial.yaw;
    if(s<14)return between(start,first,s/14);
    s-=14;
    const duration=shots.at(-1)[0], laps=Math.floor(s/duration);
    s%=duration;
    let i=1;
    while(shots[i][0]<s)i++;
    const a=shots[i-1],b=shots[i];
    const p=between(a.slice(1),b.slice(1),(s-a[0])/(b[0]-a[0]));
    p[2]+=initial.yaw+360*laps;
    return p
  }
  return {meter,pose}
})();
if(typeof module!=='undefined')module.exports=Motion;
