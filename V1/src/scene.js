const sceneShader = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 pixel;
uniform sampler2D paths, stops, field, stars;
uniform vec2 size;
uniform float distanceM, pitch, yaw, clockT, doppler, turbulence, starLight, heat, density, roll;
const float PI=3.141592654, TAU=2.*PI, bc=${Orbits.critical};
const float eps=${Orbits.epsilon};
const vec2 table=vec2(${Orbits.width}.,${Orbits.height}.);

float startAngle(float b) {
  vec4 t=vec4(.069431844,.330009478,.669990522,.930568156);
  float x=b/distanceM;
  return x*dot(vec4(.173927423,.326072577,.326072577,.173927423),
               inversesqrt(1.-x*x*t*t*(1.-2.*t/distanceM)));
}
vec2 rotate2(vec2 p,float a) {
  float c=cos(a), s=sin(a);
  return vec2(c*p.x-s*p.y,s*p.x+c*p.y);
}
vec4 noiseAt(vec2 p,float lod) { return textureLod(field,p,lod)-.5; }

// Longitude is periodic. Use explicit gradients to avoid a dark meridian and
// filter the star atlas much more strongly along compressed rays.
vec3 sky(vec3 d) {
  vec2 st=vec2(atan(d.x,d.z)/TAU,asin(clamp(d.y,-1.,1.))/PI)+.5;
  st*=4.;
  vec2 dx=dFdx(st), dy=dFdy(st);
  dx.x-=round(dx.x); dy.x-=round(dy.x);
  vec3 points=textureGrad(stars,st,dx,dy).rgb;
  vec3 small=textureGrad(stars,st*2.+.371,dx*2.,dy*2.).rgb;
  vec3 g=d;
  g.xy=rotate2(g.xy,-.48); g.yz=rotate2(g.yz,.09);
  vec2 q=vec2(atan(g.z,g.x)/TAU,g.y*.31);
  vec4 a=noiseAt(q,1.);
  vec4 m=noiseAt(q*vec2(3.,4.)+.045*a.xy,1.);
  vec4 n=noiseAt(10.*q+.1*m.yz,1.);
  float cloud=a.x*.86+a.y*.57+.36*m.x+.25*m.z+.14*n.y;
  float stripe=exp(-4.2*abs(g.y+.08*a.x));
  float dust=exp(-16.*abs(g.y+.12*a.y+.055*m.x));
  float gas=exp(4.1*cloud+1.12*n.z)*stripe*(1.-.89*dust);
  float ridges=exp(-7.*abs(g.y+.13*a.y+.066*m.x+.03*n.y));
  vec3 haze=mix(vec3(.016,.036,.061),vec3(.042,.026,.02),smoothstep(-.3,.45,a.x+m.y)) * gas;
  haze+=vec3(.007,.014,.027)*ridges*exp(3.4*m.z+1.4*n.w);
  return vec3(.0009,.0016,.003) + starLight*(haze+points*(.18+.27*stripe)+small*(.11+.5*stripe));
}

// Blend two advected patches as their local shear builds up. At an epoch
// boundary the new patch enters at zero weight, avoiding an angular reset.
vec4 swirls(float r,float phi,float epoch,float lod) {
  float w=pow(6./r,1.5);
  float u=.137+phi/TAU-(clockT-epoch*9.)*.068*w+epoch*.381966;
  float v=log(r/6.)+.337;
  vec4 a=noiseAt(vec2(u*2.+v*.25,v*.82+epoch*.23),lod-.5);
  float bend=(a.x*.044+a.y*.017)*turbulence;
  vec4 b=noiseAt(vec2(u-v*.17,v*1.57+bend*2.),lod+.38);
  vec4 c=noiseAt(vec2(3.*u+.024*b.r,v*2.85+bend*3.+.021*b.g),lod+1.22);
  return vec4(a.x+.36*a.z,b.y+.45*b.a,c.z+.55*c.g,b.x);
}
vec4 disk(float r,float phi,float lambda,float lod) {
  float v=log(r/6.)+.337;
  float phase=clockT/9.;
  float epoch=floor(phase);
  vec4 eddy=mix(swirls(r,phi,epoch,lod),swirls(r,phi,epoch+1.,lod),
                smoothstep(0.,1.,fract(phase)));
  vec4 bands=noiseAt(vec2(phi/TAU+.28-.008*clockT,v*3.2),lod+1.5);
  float layers=noiseAt(vec2(.63,v*4.2+.012*eddy.x),lod+1.9).z;
  float flicker=eddy.x*.84+eddy.y*1.18+eddy.z*.78+eddy.w*.41;
  vec4 knots=noiseAt(vec2(phi*8./TAU-.078*clockT,v*.89+.035*eddy.x),lod-.25);
  flicker+=.42*knots.x+.26*knots.z;
  float modulation=exp(clamp(turbulence*(1.42*flicker+1.22*layers)+1.13*bands.y,-2.8,2.4));
  float inner=smoothstep(4.5,6.3,r);
  float outer=1.-smoothstep(14.,28.,r);
  float f=pow(6./r,3.)*(1.-sqrt(5.5/max(r,6.)))/.074;
  float red=sqrt((1.-3./r)/(1.-2./distanceM));
  float g=red/(1.-doppler*lambda/(r*sqrt(r)));
  float temp=pow(f,.25)*g*heat*pow(modulation,.10);
  vec3 tint=mix(vec3(1.,.103,.019),vec3(1.,.42,.116),smoothstep(.29,.9,temp));
  tint=mix(tint,vec3(1.,.93,.81),smoothstep(.82,1.42,temp));
  tint=mix(tint,vec3(.70,.84,1.),smoothstep(1.41,2.,temp));
  float power=1.43*pow(f,1.57)*pow(g,3.15)*modulation;
  return vec4(tint*power,inner*outer*clamp(.56+.32*modulation,0.,1.));
}

void main() {
  vec2 pos=rotate2((uv-.5)*size/min(size.y,size.x*1.12),roll);
  float rho=max(length(pos),1.e-7);
  vec2 xy=pos/rho;
  float slope=rho*.46;
  float b=max(.0001,distanceM*slope*inversesqrt((1.+slope*slope)*(1.-2./distanceM)));
  float db=max(fwidth(b),.0001);
  float key=log(max(1.,abs(b-bc)/eps));
  float col=b<bc ? ${Orbits.half-1}.*(1.-key/${Orbits.left})
                 : ${Orbits.half}. + ${Orbits.half-1}.*key/${Orbits.right};
  float u=(col+.5)/table.x;
  float start=startAngle(b), finish=textureLod(stops,vec2(u,.5),0.).r;
  float span=finish-start;
  float sp=sin(pitch), cp=cos(pitch);
  vec3 eye=vec3(0.,sp,cp), side=vec3(xy.x,xy.y*cp,-xy.y*sp);
  vec3 farRay=eye*cos(span)+side*sin(span);
  farRay.xz=rotate2(farRay.xz,-yaw);
  vec3 bg=sky(farRay)*smoothstep(.0,2.5,(b-bc)/db);
  float lambda=-b*cp*xy.x;
  // Intersect y/r = A cos(t-delta) with an equatorial wedge.
  float amp=length(vec2(sp,side.y));
  float mid=atan(-sp,side.y+1.e-9);
  mid=mod(mid+.5*PI,PI)-.5*PI;
  const float thickness=.007;
  float halfArc=asin(min(1.,thickness/max(amp,.00001)));
  vec3 radiance=vec3(0.);
  float trans=1.;
  float pixelSpan=.46*distanceM/min(size.y,size.x*1.12);
  float crossing=abs(sp*xy.x*cp)/max(amp*amp,.00001);
  float footprint=pixelSpan/max(b,.5);
  float deflection=length(vec2(dFdx(span),dFdy(span)));
  float grazing=1.-smoothstep(.007,.04,abs(sp));
  float spacing=mix(.084,.017*clamp(b*.1,.08,1.),grazing);
  for(int order=0;order<6;order++) {
    float center=mid+float(order)*PI;
    float low=max(center-halfArc,0.), high=min(center+halfArc,span);
    if(low>=span || trans<.015) break;
    if(high<=low) continue;
    // A central sample and symmetric neighbours with smoothly vanishing
    // weights. A discrete change of quadrature order would draw stripes.
    float radius=(high-low)*.5;
    float origin=(high+low)*.5;
    float gap=max(spacing,radius/88.5);
    int pairs=int(min(88.,ceil(max(0.,radius/gap-.5))));

    for(int i=-pairs;i<=pairs;i++) {
      if(trans<.009)break;
      float left=max(-radius,(float(i)-.5)*gap);
      float right=min(radius,(float(i)+.5)*gap);
      float dt=right-left;
      float t=origin+.5*(right+left);
      float x=textureLod(paths,vec2(u,((start+t)*${Orbits.steps}.+.5)/table.y),0.).r;
      float r=b/max(x,1.e-7);
      if(r<=4.5 || r>=28.) continue;
      vec3 hit=eye*cos(t)+side*sin(t);
      float phi=atan(hit.x,hit.z)+yaw;
      float tangent=sqrt(max(0.,1./(x*x)-1.+2./r));
      float stretch=1.+min(32.,tangent*(crossing+max(0.,t-2.)*.95));
      float outgoing=smoothstep(.44,.61,(start+t)/finish);
      float lod=clamp(log2((footprint*stretch+.36*tangent*outgoing*deflection)*525.),0.,5.8);
      vec4 material=disk(r,phi,lambda,lod);
      float h=abs(hit.y)/thickness;
      float thin=mix(1.,.035+.965*(1.-smoothstep(7.,19.,r)),grazing);
      float depth=density*thin*material.a*dt*min(r/b,16.)*max(.0,1.-h*h)/thickness;
      float alpha=1.-exp(-depth);
      radiance+=trans*alpha*material.rgb;
      trans*=1.-alpha;
    }
  }
  // A filtered proxy for unresolved higher-order images at the critical curve.
  float lineWidth=max(.009,.58*pixelSpan);
  float ring=exp(-.5*pow(abs(b-bc)/lineWidth,2.))*.022/lineWidth;
  vec3 rim=mix(vec3(1.,.41,.12),vec3(1.,.83,.55),.5-.5*xy.x*cp*doppler);
  radiance+=trans*(bg+rim*ring*(1.55-.82*xy.x*cp*doppler)*min(1.,density));
  pixel=vec4(sqrt(min(radiance,vec3(16.)))*.25,1.);
}`;

