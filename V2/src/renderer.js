const vertexShader = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

const post = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 pixel;
uniform sampler2D base, blur;
uniform vec2 delta;
uniform float exposure, bloom;
vec3 read(vec3 c) { return c*c*16.; }
vec3 tap(vec2 offset) { return read(texture(blur,uv+delta*offset).rgb); }
vec3 tent(){
  return (tap(vec2(0.,1.))+tap(vec2(0.,-1.))+tap(vec2(1.,0.))+tap(vec2(-1.,0.)))*.125
    +(tap(vec2(.61,.61))+tap(vec2(.61,-.61))+tap(vec2(-.61,.61))+tap(vec2(-.61,-.61)))*.125;
}
`;
const reduceShader = post+`
void main(){
  vec3 x=(tap(vec2(-1.,1.))+tap(vec2(1.,-1.))+tap(vec2(1.))+tap(vec2(-1.)))*.25;
  pixel=vec4(sqrt(x)*.25,1.);
}`;
const expandShader = post+`
void main(){
  vec3 x=read(texture(base,uv).rgb);
  pixel=vec4(sqrt(x*.204+tent()*.796)*.25,1.);
}`;
const finishShader = post+`
vec3 film(vec3 x){
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec3 c=read(texture(base,uv).rgb);
  vec3 light=tent();
  vec2 p=uv-.5;
  c=(c+bloom*light*vec3(1.,.88,.76))*exposure*(1.-.84*dot(p,p));
  c=pow(film(c),vec3(.454545));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  pixel=vec4(c+grain*.013,1.);
}`;

function makeRenderer(canvas) {
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false,powerPreference:'high-performance'});
  if(!gl) throw Error('无法启动 WebGL 2。请在 Chrome 或 Edge 中开启图形加速并重启浏览器。');
  gl.disable(gl.DITHER);
  const floatLinear=gl.getExtension('OES_texture_float_linear');
  const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
  function compile(type,src) {
    const sh=gl.createShader(type);
    gl.shaderSource(sh,src);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  const vs=compile(gl.VERTEX_SHADER,vertexShader);
  function program(src) {
    const p=gl.createProgram(), fs=compile(gl.FRAGMENT_SHADER,src);
    gl.attachShader(p,vs); gl.attachShader(p,fs); gl.linkProgram(p);
    gl.deleteShader(fs);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const loc={};
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const name=gl.getActiveUniform(p,i).name;
      loc[name]=gl.getUniformLocation(p,name);
    }
    return {p,loc};
  }
  const scene=program(sceneShader), down=program(reduceShader),
        up=program(expandShader), present=program(finishShader);
  const T=gl.TEXTURE_2D;
  function texture(width,height,data=null,scalar=false,tile=false) {
    const tex=gl.createTexture();
    gl.bindTexture(T,tex);
    const internal=scalar?(floatLinear?gl.R32F:gl.R16F):gl.RGBA8;
    gl.texImage2D(T,0,internal,width,height,0,scalar?gl.RED:gl.RGBA,scalar?gl.FLOAT:gl.UNSIGNED_BYTE,data);
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,tile?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    gl.texParameteri(T,gl.TEXTURE_WRAP_S,tile?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(T,gl.TEXTURE_WRAP_T,tile?gl.REPEAT:gl.CLAMP_TO_EDGE);
    if(tile) {
      gl.generateMipmap(T);
      if(anisotropy && width!==height)
        gl.texParameterf(T,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
    return {tex,width,height};
  }
  function lookup(){
    const {orbit,end,delay}=Orbits.make(), {noise,stars}=makeFields();
    const tile=f=>texture(f.width,f.height,f.data,false,true);
    return {paths:texture(Orbits.width,Orbits.height,orbit,true),
      times:texture(Orbits.width,Orbits.height,delay,true),
      stops:texture(Orbits.width,1,end,true),field:tile(noise),stars:tile(stars)};
  }
  const tables=lookup();
  function surface(w,h) {
    const t=texture(w,h);
    t.fbo=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,T,t.tex,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('显存不足，请缩小窗口后重试。');
    return t;
  }
  let levels=[], blend=[];
  function resize(w,h) {
    if(levels.length && canvas.width===w && canvas.height===h) return;
    for(const t of [...levels,...blend]) {
      gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo);
    }
    canvas.width=w; canvas.height=h;
    levels=[surface(w,h)]; blend=[];
    for(let i=1;i<=7;i++) {
      w=Math.max(1,w>>1); h=Math.max(1,h>>1);
      levels.push(surface(w,h));
      if(i!==7) blend.push(surface(w,h));
    }
  }
  function pass(shader,target,textures,uniforms) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo||null);
    gl.viewport(0,0,target.width,target.height);
    gl.useProgram(shader.p);
    let unit=0;
    for(const [key,t] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(T,t.tex); gl.uniform1i(shader.loc[key],unit++);
    }
    for(const [key,v] of Object.entries(uniforms)) {
      if(Array.isArray(v)) gl.uniform2fv(shader.loc[key],v);
      else gl.uniform1f(shader.loc[key],v);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  function draw({exposure,bloom,...settings}) {
    const base=levels[0];
    pass(scene,base,tables,{size:[base.width,base.height],...settings});
    let blur=base;
    for(let i=1;i<levels.length;i++) {
      pass(down,levels[i],{blur},{delta:[.72/blur.width,.72/blur.height]});
      blur=levels[i];
    }
    for(let i=blend.length-1;i>=0;i--) {
      pass(up,blend[i],{base:levels[i+1],blur},{delta:[1.67/blur.width,1./blur.height]});
      blur=blend[i];
    }
    pass(present,canvas,{base,blur},{delta:[1./blur.width,1./blur.height],exposure,bloom});
  }
  return {resize,draw};
}

