// GLSL for scene.js. Map units are the SVG's own (1000 x 500).
/* The city image sampled here is made by tools/bake.html. */
const FULL_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1.,0.,1.); }`;

const COMMON_FS = `#version 300 es
precision highp float; precision highp int;
out vec4 frag; uniform vec2 uRes;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float seg(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
vec2 mapXY(){ return vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y)/uRes*vec2(1000,500); }
`;

// Every frame: water, storm over the storm route, haze and colour grade.
const LIVE_FS = COMMON_FS + `
uniform sampler2D uCity; uniform float uT,uStorm,uFlash,uWin,uLose,uSwim,uAlt; uniform vec2 uDragon; uniform vec4 uBlock;
float wave(vec2 p){
  float t=uT*.5, s=fbm(p*vec2(.045,.11)+vec2(t*.25,t*.5))*1.4;
  s+=noise(p*vec2(.14,.34)+vec2(-t*.8,t*1.1))*.55+noise(p*vec2(.4,.9)+vec2(t*1.4,-t*1.2))*.20;
  float d=length((p-uDragon)*vec2(1.,1.5));
  return s+sin(d*.55-uT*7.)*exp(-d*.035)*uSwim*.55; }
void main(){
  vec2 m=mapXY(); vec4 city=texture(uCity,gl_FragCoord.xy/uRes);
  float e=.9,h=wave(m); vec2 g=vec2(wave(m+vec2(e,0))-h,wave(m+vec2(0,e))-h)/e;
  vec3 N=normalize(vec3(-g*1.7,1.)), V=normalize(vec3(0,.62,.78)), R=reflect(-V,N);
  float side=exp(-pow((m.x-330.)/300.,2.)), far=smoothstep(330.,20.,m.y);
  vec3 sky=mix(vec3(.80,.44,.24)*(.35+.65*side),vec3(.12,.27,.36),smoothstep(.45,.95,clamp(R.z,0.,1.)));
  vec3 deep=mix(vec3(.018,.095,.120),vec3(.035,.15,.175),noise(m*.02+uT*.02));
  float fr=.16+.62*pow(1.-max(dot(N,V),0.),2.2);
  vec3 water=mix(deep,sky,clamp(fr*(.65+.55*far),0.,1.));
  vec3 sun=normalize(vec3((330.-m.x)*.0016,-.66,.62));
  water+=vec3(1.,.66,.34)*pow(max(dot(R,sun),0.),90.)*(.20+.95*far);
  float near=0.; for(int i=0;i<8;i++){ float a=float(i)*.785; near+=texture(uCity,(gl_FragCoord.xy+vec2(cos(a),sin(a))*uRes.x*.0042)/uRes).a; }
  near/=8.;
  water+=vec3(.42,.50,.48)*near*smoothstep(.42,.75,noise(m*.35+vec2(uT*.5,-uT*.3)))*.55+vec3(.95,.55,.22)*near*.10;
  vec3 col=mix(water,min(city.rgb*1.28,1.),city.a);
  // dragon's soft shadow on the ground
  vec2 sq=(m-uDragon-vec2(uAlt*.5,uAlt*.22+4.))/vec2(58.,20.); col*=1.-.62*exp(-dot(sq,sq)*1.6)*(1.-uSwim*.6);
  // storm
  vec2 mid=(uBlock.xy+uBlock.zw)*.5; float hw=length(uBlock.zw-uBlock.xy)*.5;
  vec2 q=(m-mid+vec2(0,14))/vec2(hw*.80,50.); float body=1.-dot(q,q);
  vec2 cp=m*.021+vec2(uT*.06,-uT*.02); float warp=fbm(cp*1.7-uT*.05)*.9;
  float n=fbm(cp+warp), n2=fbm(cp+vec2(-.12,-.16)+warp);
  float dens=smoothstep(.0,.40,min(body,.7)*.8+(n-.36)*1.5)*smoothstep(-.9,.1,body)*uStorm;
  float lit=clamp((n-n2)*4.2+.46,0.,1.);
  vec3 cloud=mix(vec3(.035,.05,.07),vec3(.66,.62,.63),lit*lit)+vec3(.5,.28,.14)*pow(lit,4.)*.25;
  cloud+=vec3(.55,.68,1.)*uFlash*(.25+n)*smoothstep(0.,1.,body+.4)*.6;
  col=mix(col*(1.-.25*uStorm*smoothstep(-.6,.8,body)),cloud,dens*.94);
  float rx=m.x*.9+m.y*.22, rain=step(.965,hash(vec2(floor(rx),floor(m.y*.07-uT*7.+hash(vec2(floor(rx),2.))*9.))));
  float under=smoothstep(hw*.75,hw*.3,abs(m.x-mid.x))*smoothstep(-8.,8.,m.y-mid.y)*smoothstep(62.,18.,m.y-mid.y);
  col+=vec3(.5,.62,.72)*rain*under*.22*uStorm;
  float bx=mid.x+hw*.7*(hash(vec2(floor(uT/4.),4.))-.5)+(noise(vec2(m.y*.12,floor(uT*9.)))-.5)*30.;
  float bd=abs(m.x-bx), bolt=(exp(-bd*.75)+.22*exp(-bd*.10))*smoothstep(-6.,0.,m.y-mid.y)*smoothstep(64.,50.,m.y-mid.y);
  col+=vec3(.75,.86,1.)*bolt*uFlash*uStorm*1.5;
  // haze, readable title and caption strips, grade
  float haze=fbm(m*vec2(.004,.010)+vec2(uT*.012,0));
  col=mix(col,mix(vec3(.11,.16,.19),vec3(.42,.27,.19),side),smoothstep(150.,0.,m.y)*(.35+.3*haze));
  col+=vec3(.045,.025,.01)*side;
  col*=1.-.50*smoothstep(104.,60.,m.y); col*=1.-.72*smoothstep(412.,452.,m.y);
  vec2 v=m/vec2(1000,500)-.5; col*=1.-dot(v,v)*.55;
  col+=vec3(1.,.72,.25)*uWin*exp(-length(m-uDragon)*.010)*.45;
  col=mix(col,vec3(dot(col,vec3(.3,.6,.1)))*vec3(1.05,.75,.70),uLose*.6);
  col+=(hash(gl_FragCoord.xy+fract(uT)*61.)-.5)*.018;
  frag=vec4(col,1.);
}`;

// The dragon sprite on a mesh that bends at the shoulders, neck and tail.
const HERO_VS = `#version 300 es
in vec2 uv; out vec2 vUv; out float vWing;
uniform vec2 uPos,uShift; uniform float uW,uFace,uFlap,uT,uTilt,uFold;
const float ASPECT=746./1043.;
void main(){
  vec2 q=vec2(uv.x,uv.y*ASPECT), S=vec2(.585,.385), d=q-S;
  float side=dot(d,normalize(vec2(-.40,-1.)));
  float w=smoothstep(0.,.16,side)*smoothstep(.74,.62,q.x), reach=length(d);
  float lift=mix(1.-.78*(.5-.5*uFlap),.42,uFold);
  vec2 f=vec2(d.x*(1.+.10*(1.-lift)),d.y*lift+reach*reach*.26*(-uFlap)*(1.-uFold));
  float a=mix(uFlap*.10,-.22,uFold); f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;
  q=mix(q,S+f,w);
  float w2=smoothstep(.31,.23,uv.y*ASPECT)*smoothstep(.73,.79,uv.x);
  vec2 S2=vec2(.80,.30), d2=q-S2; d2.y*=mix(1.-.45*(.5-.5*uFlap),.6,uFold); q=mix(q,S2+d2,w2);
  float tail=smoothstep(.46,.05,uv.x)*smoothstep(.36,.44,uv.y*ASPECT); q.y+=tail*sin(uT*2.1-uv.x*5.)*.022;
  float neck=smoothstep(.66,.86,uv.x)*smoothstep(.24,.30,uv.y*ASPECT); q.y+=neck*sin(uT*1.6)*.006;
  vec2 c=q-vec2(.56,.42); float s=sin(uTilt),k=cos(uTilt); c=vec2(k*c.x-s*c.y,s*c.x+k*c.y);
  c.x*=uFace; vec2 m=uPos+uShift+c*uW;
  gl_Position=vec4(m.x/500.-1.,1.-m.y/250.,0.,1.); vUv=uv; vWing=w;
}`;
const HERO_FS = `#version 300 es
precision highp float; in vec2 vUv; in float vWing; out vec4 frag;
uniform sampler2D uTex; uniform float uWater,uFlap,uT,uFlash;
void main(){
  vec4 t=texture(uTex,vUv,-.4);
  vec3 c=t.rgb*1.08*(1.+vWing*uFlap*.16);
  c+=c*vec3(.38,.18,.02)*smoothstep(.75,0.,vUv.x)*smoothstep(.8,0.,vUv.y);
  c*=mix(vec3(.80,.90,1.),vec3(1),smoothstep(1.,.35,vUv.y));
  c+=vec3(.25,.3,.4)*uFlash*.2;
  float a=t.a;
  if(uWater>0.){ float line=mix(1.1,.80,uWater)+sin(vUv.x*22.+uT*5.)*.012, below=smoothstep(line-.015,line+.015,vUv.y);
    c=mix(c,vec3(.03,.12,.14),below*.85); a*=1.-below*.80; c+=vec3(.8,.9,.88)*exp(-abs(vUv.y-line)*70.)*.75; }
  frag=vec4(c*a,a);
}`;
const DOT_VS = `#version 300 es
in vec4 a; in vec4 b; out vec4 vC; uniform float uPx;
void main(){ gl_Position=vec4(a.x/500.-1.,1.-a.y/250.,0.,1.); gl_PointSize=max(1.,a.z*uPx); vC=b; }`;
const DOT_FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 frag;
void main(){ float d=length(gl_PointCoord-.5)*2.; float k=pow(max(0.,1.-d),1.8)*vC.a; frag=vec4(vC.rgb*k,k*.25); }`;
