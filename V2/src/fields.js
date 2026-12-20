// Seeded, periodic textures. Channels are independent realizations with
// different spectra. The GPU reuses them at different scales and orientations.
function makeFields() {
  let seed=187619;
  const random = () => ((seed=Math.imul(1664525,seed)+1013904223>>>0) / 4294967296);
  const N=1024, data=new Uint8Array(N*N*4);
  function channel(c, base, gain) {
    const layer=new Float32Array(N*N);
    let weight=1;
    for (let n=base; n<=N; n*=2) {
      const grid=Float32Array.from({length:n*n},()=>random()-.5);
      const mask=n-1;
      for(let y=0; y<N; y++) {
        let v=y*n/N, row=Math.floor(v), r0=row*n, r1=((row+1)&mask)*n;
        v-=row; v=v*v*(3-2*v);
        for(let x=0; x<N; x++) {
          let u=x*n/N, l=Math.floor(u), r=(l+1)&mask;
          u-=l; u=u*u*(3-2*u);
          layer[y*N+x]+=weight*((grid[r0+l]*(1-u)+grid[r0+r]*u)*(1-v)
                            +(grid[r1+l]*(1-u)+grid[r1+r]*u)*v);
        }
      }
      weight*=gain;
    }
    for (let i=0; i<N*N; i++) data[i*4+c]=Math.max(0,Math.min(255,128+layer[i]*158));
  }
  channel(0,8,.62); channel(1,16,.68); channel(2,32,.74); channel(3,64,.68);
  const W=4096,H=W/2,sky=new Uint8Array(W*H*4);
  for(let i=0;i<105000;i++) {
    const x=random()*W;
    const y=H*random();
    const rarity=random()**10;
    const size=.39+.27*random()+.59*rarity, light=.12+1.5*random()**4+6*rarity;
    const tint=random(), color=tint<.15?[1,.68,.44]:tint<.56?[.58,.76,1]:[1,.96,.87];
    const radius=rarity>.65?10:3;
    for(let j=Math.floor(y)-radius;j<=y+radius;j++) {
      for(let k=Math.floor(x)-radius;k<=x+radius;k++) {
        const d=((k-x)**2+(j-y)**2)/(size*size);
        const flux=light*(Math.exp(-.65*d)+.027*rarity*Math.exp(-.042*d));
        const p=((j&(H-1))*W+(k&(W-1)))*4;
        for(let c=0;c<3;c++) sky[p+c]=Math.min(255,sky[p+c]+Math.round(52*flux*color[c]));
      }
    }
  }
  // A separate, non-tiled layer of sparse reference stars in atlas alpha.
  for(let i=0;i<2900;i++){
    const x=random()*W,y=(.5+Math.asin(2*random()-1)/Math.PI)*H;
    const rarity=random()**5, sigma=.32+.27*rarity;
    for(let j=Math.floor(y)-4;j<=y+4;j++)for(let k=Math.floor(x)-4;k<=x+4;k++){
      const d=((k-x)**2+(j-y)**2)/(sigma*sigma);
      const p=((j&(H-1))*W+(k&(W-1)))*4+3;
      sky[p]=Math.min(255,sky[p]+Math.round((68+316*rarity)*(Math.exp(-.5*d)+.054*Math.exp(-.036*d))));
    }
  }
  return {noise:{width:N,height:N,data},stars:{width:W,height:H,data:sky}};
}

