const sceneShader = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 pixel;
uniform sampler2D paths, stops, times, field, stars;
uniform vec2 size;
uniform float echoMode, arrival;
uniform float distanceM, pitch, yaw, clockT, doppler, turbulence, starLight, heat, density, roll;
const float PI=3.141592654, TAU=2.*PI, bc=${Orbits.critical};
const float eps=${Orbits.epsilon};
const vec2 table=vec2(${Orbits.width}.,${Orbits.height}.);

float angleAt(float b,float R) {
  vec4 t=vec4(.069431844,.330009478,.669990522,.930568156);
  float x=b/R;
  return x*dot(vec4(.173927423,.326072577,.326072577,.173927423),
               inversesqrt(1.-x*x*t*t*(1.-2.*t/R)));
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
  vec2 dx=dFdx(st), dy=dFdy(st);
  dx.x-=round(dx.x); dy.x-=round(dy.x);
  float anchor=textureGrad(stars,st,dx,dy).a;
  anchor*=.49*anchor;
  // Periodic angular maps with a sphere-continuous displacement break
  // the exact quarter-turn symmetry. Keep both longitude seams seamless.
  vec2 shift=.117*d.xz+.051*sin(d.zy*4.);
  vec2 p=st*3.+shift;
  vec3 points=textureGrad(stars,p,3.*dx+dFdx(shift),3.*dy+dFdy(shift)).rgb;
  vec3 e=d.zxy;
  vec2 f=vec2(atan(e.x,e.z)/TAU,asin(clamp(e.y,-1.,1.))/PI);
  vec2 fx=dFdx(f),fy=dFdy(f);
  fx.x-=round(fx.x);fy.x-=round(fy.x);
  vec3 small=textureGrad(stars,7.*f+.371-shift,7.*fx-dFdx(shift),7.*fy-dFdy(shift)).rgb;
  points*=1.-smoothstep(.82,.99,abs(d.y));
  small*=1.-smoothstep(.82,.99,abs(e.y));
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
  return vec3(.0009,.0016,.003) + starLight*(haze+points*(.14+.24*stripe)+small*(.10+.39*stripe)+anchor*vec3(.83,.9,1.12));
}

// Blend two advected patches as their local shear builds up. At an epoch
// boundary the new patch enters at zero weight, avoiding an angular reset.
vec4 swirls(float r,float phi,float epoch,float lod,float localT) {
  float w=pow(6./r,1.5);
  float u=.137+phi/TAU-localT*.068*w+epoch*.381966;
  float v=log(r/6.)+.337;
  vec4 a=noiseAt(vec2(u*2.+v*.25,v*.82+epoch*.23),lod-.5);
  float bend=(a.x*.044+a.y*.017)*turbulence;
  vec4 b=noiseAt(vec2(u-v*.17,v*1.57+bend*2.),lod+.38);
  vec4 c=noiseAt(vec2(3.*u+.024*b.r,v*2.85+bend*3.+.021*b.g),lod+1.22);
  return vec4(a.x+.36*a.z,b.y+.45*b.a,c.z+.55*c.g,b.x);
}
// Finite-lived arcs in comoving coordinates. Differential rotation
// shears the two edges at different rates. A cooler wake follows the ridge.
float filaments(float r,float phi,float time,vec4 eddy) {
  float response=0.;
  for(int i=0;i<7;i++){
    float id=float(i);
    float life=23.+2.7*id;
    float p=time/life+id*.618034;
    float age=fract(p);
    float seed=mod(floor(p)*11.73+id*27.14,618.);
    float center=7.35+mod(id*5.31+floor(p)*2.718,10.4)-.8*age;
    float y=(r-center)/center;
    float w=.068*pow(6./r,1.5);
    float dt=(age-.39)*life;
    float theta=phi-TAU*(fract(seed*.371)+w*dt)+y*3.2;
    float q=(y+.025*eddy.x+.019*sin(2.*theta+seed))/(.045+.071*age);
    float arc=(1.-cos(theta))/(.065+.21*age);
    float weight=smoothstep(0.,.31,age)*(1.-smoothstep(.48,1.,age));
    float ridge=exp(-.5*q*q-arc);
    float wake=exp(-.34*(q-1.68)*(q-1.68)-.64*arc);
    response+=weight*(ridge*1.84-wake*.83);
  }
  return response;
}
vec4 disk(float r,float phi,float lambda,float lod,float time) {
  float v=log(r/6.)+.337;
  float phase=time/9.+.76*sin(4.6*v+.3);
  float epoch=floor(phase), localT=fract(phase)*9.;
  float m=smoothstep(0.,1.,fract(phase));
  vec4 eddy=mix(swirls(r,phi,epoch,lod,localT),swirls(r,phi,epoch+1.,lod,localT-9.),m)
             *inversesqrt(1.-2.*m*(1.-m));
  float plume=filaments(r,phi,time,eddy);
  vec4 bands=noiseAt(vec2(phi/TAU+.28-.008*time,v*3.2),lod+1.5);
  float layers=noiseAt(vec2(.63,v*4.2+.012*eddy.x),lod+1.9).z;
  float flicker=eddy.x*.84+eddy.y*1.18+eddy.z*.78+eddy.w*.41;
  vec4 knots=noiseAt(vec2(phi*8./TAU-.078*time,v*.89+.035*eddy.x),lod-.25);
  flicker+=.42*knots.x+.26*knots.z;
  float modulation=exp(clamp(turbulence*(1.34*flicker+.94*layers+plume)+1.13*bands.y,-2.8,2.4));
  float inner=smoothstep(4.5,6.3,r);
  float outer=1.-smoothstep(14.,28.,r);
  float f=pow(6./r,3.)*(1.-sqrt(5.5/max(r,6.)))/.074;
  float red=sqrt((1.-3./r)/(1.-2./distanceM));
  float g=red/(1.-doppler*lambda/(r*sqrt(r)));
  float temp=pow(f,.25)*g*heat*pow(modulation,.10);
  vec3 tint=mix(vec3(1.,.103,.019),vec3(1.,.42,.116),smoothstep(.29,.9,temp));
  tint=mix(tint,vec3(1.,.93,.81),smoothstep(.82,1.42,temp));
  tint=mix(tint,vec3(.70,.84,1.),smoothstep(1.41,2.,temp));
  float power=1.38*pow(f,1.52)*pow(g,3.06)*modulation;
  power/=1.+.069*power;
  float opacity=inner*outer*clamp(.56+.32*modulation,0.,1.);
  vec3 emission=tint*power;
  if(echoMode>0.){
    // One world tube, sampled at each intersection's own emission time.
    float dt=time/.15925;
    float dr=(r-${Echo.r})/.84;
    float dphi=phi-${Echo.phi}-dt/(r*sqrt(r));
    float pulse=exp(-.5*dr*dr-(1.-cos(dphi))/.0121-.5*dt*dt/2.25);
    emission*=echoMode>1.5?.055:1.;
    emission+=vec3(.76,.93,1.)*pulse*12.*pow(g,3.15);
  }
  return vec4(emission,opacity);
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
  float start=angleAt(b,distanceM), finish=textureLod(stops,vec2(u,.5),0.).r;
  float span=finish-start;
  float time0=textureLod(times,vec2(u,(start*${Orbits.steps}.+.5)/table.y),0.).r;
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
  // Clip near-radial rays to the material before sampling. They have
  // no turning point. Sample uniformly in approximate inverse radius.
  float entry=0.;
  if(b<4.5){
    float blend=1.-smoothstep(1.5,4.45,b);
    entry=(angleAt(b,28.)-start)*blend;
    span=mix(span,min(span,angleAt(b,4.5)-start),blend);
  }
  spacing=min(spacing,b*mix(.0024,.010,smoothstep(1.5,8.,b)));
  for(int order=0;order<6;order++) {
    float center=mid+float(order)*PI;
    float low=max(center-halfArc,entry), high=min(center+halfArc,span);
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
      float a=start+t;
      vec2 lookup=vec2(u,(a*${Orbits.steps}.+.5)/table.y);
      float x=b<.1 ? a*(1.+a*a*(-1./6.+a/(4.*b))) : textureLod(paths,lookup,0.).r;
      float r=b/max(x,1.e-7);
      if(r<=4.5 || r>=28.) continue;
      vec3 hit=eye*cos(t)+side*sin(t);
      float phi=atan(hit.x,hit.z)+yaw;
      float tangent=sqrt(max(0.,1./(x*x)-1.+2./r));
      float stretch=1.+min(32.,tangent*(crossing+max(0.,t-2.)*.95));
      float outgoing=smoothstep(.44,.61,(start+t)/finish);
      float lod=clamp(log2((footprint*stretch+.36*tangent*outgoing*deflection)*525.),0.,5.8);
      float delay=textureLod(times,lookup,0.).r-time0-r-2.*log(r-2.);
      vec4 material=disk(r,phi,lambda,lod,(echoMode>0.?arrival*.15925:clockT)-delay*.15925);
      float h=abs(hit.y)/thickness;
      float thin=mix(1.,.035+.965*(1.-smoothstep(7.,19.,r)),grazing);
      float depth=density*thin*material.a*dt*(r/b)*max(.0,1.-h*h)/thickness;
      float alpha=1.-exp(-depth);
      radiance+=trans*alpha*material.rgb;
      trans*=1.-alpha;
    }
  }
  // A filtered proxy for unresolved higher-order images at the critical curve.
  float lineWidth=max(.006,.54*pixelSpan);
  float ring=exp(-.5*pow(abs(b-bc)/lineWidth,2.))*.012/lineWidth;
  ring*=(.63+.37*abs(xy.y*cp))*(echoMode>1.5?.055:1.);
  vec3 rim=mix(vec3(1.,.41,.12),vec3(1.,.83,.55),.5-.5*xy.x*cp*doppler);
  radiance+=trans*(bg+rim*ring*(1.55-.82*xy.x*cp*doppler)*min(1.,density));
  pixel=vec4(sqrt(min(radiance,vec3(16.)))*.25,1.);
}`;

