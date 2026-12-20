/* Geometrized units G = M = c = 1. x = b/r, angle starts at past infinity.
   x'' + x = 3 x²/b. Tables contain the whole trajectory, including the
   outgoing branch, so every intersection uses the same lookup. */
const Orbits = (() => {
  const critical = Math.sqrt(27), epsilon = 0.00008;
  const half = 1024, width = half*2, steps = 128, height = 15*steps+1;
  const left = Math.log(critical/epsilon), right = Math.log((256-critical)/epsilon);

  function impact(i) {
    return i < half ? critical-epsilon*Math.exp(left*(1-i/(half-1)))
                    : critical+epsilon*Math.exp(right*(i-half)/(half-1));
  }
  function make() {
    const orbit = new Float32Array(width*height), end = new Float32Array(width);
    // Regularized light time S = T + r* (up to a constant).
    // dS/dphi=b/(1+v). Only r<=28 is needed on the outgoing branch.
    const delay=new Float32Array(orbit.length);
    const h = 1/steps;
    for (let i=0; i<width; i++) {
      const b = Math.max(0.00001,impact(i)), k = 3/b;
      let x=0, v=1, S=0;
      for (let j=1; j<height; j++) {
        const a1 = x*(k*x-1);
        const x2 = x+h*v*0.5, v2 = v+h*a1*0.5;
        const a2 = x2*(k*x2-1);
        const x3 = x+h*v2*0.5, v3 = v+h*a2*0.5;
        const a3 = x3*(k*x3-1);
        const x4 = x+h*v3, v4 = v+h*a3;
        const a4 = x4*(k*x4-1);
        const next = x+h*(v+2*v2+2*v3+v4)/6;
        const c=1+v;
        S+=h*b/6*(1/Math.max(.001,c)+2/Math.max(.001,c+h*a1*.5)+
            2/Math.max(.001,c+h*a2*.5)+1/Math.max(.001,c+h*a3));
        delay[j*width+i]=Math.min(600,S);
        v += h*(a1+2*a2+2*a3+a4)/6;
        if (next<=0 || next>=b*0.5) {
          const limit = next<=0 ? 0 : b*0.5;
          end[i] = (j-1+(limit-x)/(next-x))*h;
          orbit[j*width+i] = limit;
          break;
        }
        orbit[j*width+i] = x = next;
      }
    }
    return {orbit,end,delay};
  }
  // Invert the inbound branch at the finite observer by Gauss quadrature.
  function offset(b,r) {
    const x=b/r;
    let angle=0;
    for (const [t,w] of [[.069431844,.173927423],[.330009478,.326072577],
                           [.669990522,.326072577],[.930568156,.173927423]])
      angle += w/Math.sqrt(1-x*x*t*t*(1-2*t/r));
    return x*angle;
  }
  // On the axial segment the first table column already terminates
  // before the first grid step. Use the regular incoming expansion there.
  function incoming(b,a){return a*(1+a*a*(-1/6+a/(4*b)))}
  return {incoming,make,impact,critical,epsilon,half,width,height,steps,left,right,offset};
})();
if (typeof module !== 'undefined') module.exports = Orbits;

