// GLSL for travel.js, the real-time 3D legs.
const G3_COMMON = `
uniform vec3 uCam,uSun; uniform float uT,uStorm,uFlash;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec3 sky(vec3 d){
  float h=max(d.y,0.), g=max(dot(d,uSun),0.);
  vec3 c=mix(vec3(.80,.50,.30),vec3(.07,.20,.46),pow(h,.40));
  c=c+vec3(1.,.62,.28)*(pow(g,6.)*.28+pow(g,60.)*.5)*(1.-.85*uStorm);
  return mix(c,mix(vec3(.20,.21,.23),vec3(.09,.11,.15),pow(h,.5))+vec3(.5,.6,.8)*uFlash*.5,uStorm*.85); }
vec3 haze(vec3 c,vec3 p){
  vec3 v=p-uCam; float d=length(v); float f=1.-exp(-pow(d*(.00125+.0011*uStorm),1.5));
  return mix(c,sky(normalize(vec3(v.x,abs(v.y)*.15+d*.03,v.z)))*.92,f); }
vec3 tone(vec3 x){ x*=.80; x=mix(vec3(dot(x,vec3(.3,.6,.1))),x,1.12); x=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14); return pow(clamp(x,0.,1.),vec3(1./2.2)); }
`;

const STD_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aAux;
layout(location=4) in vec4 i0; layout(location=5) in vec4 i1; layout(location=6) in vec4 i2;
uniform mat4 uVP; uniform vec3 uCam; uniform float uT; uniform int uMode;
out vec3 vPos,vNor,vLoc; out vec4 vCol,vInst;
void main(){
  vec3 p=aPos*i1.xyz, n=normalize(aNor/max(abs(i1.xyz),vec3(.001))); vec3 o=i0.xyz; float seed=i1.w;
  if(abs(abs(aAux.x)-3.)<.1){ float w=sin(uT*6.5+seed*40.)*sign(aAux.x); p.z+=w*(aPos.y>1.?0.:1.-aPos.y)*.42; }
  if(aAux.x>8.){ float a=uT*31.; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz; }
  float c=cos(i0.w),s=sin(i0.w); p.xz=vec2(c*p.x+s*p.z,-s*p.x+c*p.z); n.xz=vec2(c*n.x+s*n.z,-s*n.x+c*n.z);
  // traffic and pedestrians run in a loop that travels with the camera
  if(uMode==1){ float R=640.,a=uCam.z-R+60.; o.z=a+mod(o.z+i2.w*uT-a,R); }
  if(uMode==2){ o.x=mod(o.x+i2.w*uT+230.,460.)-230.; }
  vec3 w=p+o; vPos=w; vNor=n; vLoc=aAux.yzw; vCol=vec4(aCol.rgb*i2.rgb,aCol.a); vInst=vec4(seed,uMode==0?i2.w:0.,o.y+i1.y,o.y);
  gl_Position=uVP*vec4(w,1.);
}`;

const DRAGON3D_VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aAux;
uniform mat4 uVP,uModel; uniform float uT,uFlap,uBeat,uFold,uPaddle;
out vec3 vPos,vNor,vLoc; out vec4 vCol,vInst;
vec3 wing(vec3 p,float s){
  float out_=abs(p.x)-.75, aft=p.z+1.7;
  float k=mix(1.,.50,uFold); out_*=k; aft+=uFold*out_*.5;
  float a=mix(sin(uBeat)*uFlap+.12,.80+sin(uBeat)*.16,uFold);
  float tip=mix(sin(uBeat-.95)*uFlap*1.25+.06,.35+sin(uBeat-.9)*.22,uFold);
  float ang=mix(a,tip,smoothstep(1.5,8.5,out_));
  float camber=-.028*aft*aft*smoothstep(0.,4.,out_)+.06*aft*sin(uBeat-1.6)*smoothstep(1.,6.,out_)*(1.-uFold);
  return vec3(s*(.75+out_*cos(ang)),p.y+out_*sin(ang)+camber,-1.7+aft);
}
vec3 bend(vec3 p){
  if(abs(abs(aAux.x)-1.)<.1) p=wing(p,sign(aAux.x));
  else {
    if(abs(abs(aAux.x)-2.)<.1){ float ph=uT*5.5+(p.z>1.2?0.:2.2)+sign(aAux.x)*1.57, reach=smoothstep(-.3,-1.4,p.y)*uPaddle; p.z+=sin(ph)*reach*1.0-.5*reach; p.y+=cos(ph)*reach*.45; p.x+=sign(aAux.x)*reach*.4; }
    float tail=smoothstep(2.,12.,p.z); p.x+=sin(uT*2.6-p.z*.42)*tail*1.5; p.y+=sin(uT*1.9-p.z*.35)*tail*.6;
    float neck=smoothstep(-2.8,-8.,p.z); p.x+=sin(uT*1.3)*neck*.18; p.y+=(sin(uBeat+1.)*.12+uFold*.75)*neck;
  }
  return p;
}
void main(){
  vec3 p=bend(aPos), n=aNor;
  if(abs(abs(aAux.x)-1.)<.1&&aCol.a>10.5){ vec3 ex=bend(aPos+vec3(.1*sign(aAux.x),0,0))-p, ez=bend(aPos+vec3(0,0,.1))-p; n=normalize(cross(ez,ex))*sign(aAux.x); }
  vPos=(uModel*vec4(p,1.)).xyz; vNor=mat3(uModel)*n; vLoc=aCol.a>10.5?aAux.yzw:aPos; vCol=aCol; vInst=vec4(0.);
  gl_Position=uVP*vec4(vPos,1.);
}`;

const DEPTH_FS = `#version 300 es
precision mediump float; in vec4 vCol; in vec3 vLoc; uniform sampler2D uWing;
void main(){ if(vCol.a>10.5&&vCol.a<11.5&&texture(uWing,vLoc.xy).a<.5) discard; }`;

const STD_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
in vec3 vPos,vNor,vLoc; in vec4 vCol,vInst; out vec4 frag;
uniform mat4 uShadowVP; uniform sampler2DShadow uShadow; uniform sampler2D uWing;
uniform vec4 uRoad; // avenue centre x, half width, sidewalk half width, park edge x
uniform float uHurt;
` + G3_COMMON + `
float lit(vec3 p,vec3 n){
  vec4 q=uShadowVP*vec4(p+n*.25,1.); vec3 s=q.xyz*.5+.5;
  if(any(lessThan(s,vec3(.005)))||any(greaterThan(s,vec3(.995)))) return 1.;
  float r=0.; for(int i=0;i<4;i++) r+=texture(uShadow,vec3(s.xy+(vec2(i%2,i/2)-.5)/2048.*1.6,s.z-.0012));
  return r*.25; }
void main(){
  int mat=int(vCol.a+.5); vec3 N=normalize(vNor), V=normalize(uCam-vPos); vec3 base=vCol.rgb, emit=vec3(0); float refl=0., shine=0., thru=0.;
  float dist=length(uCam-vPos);
  if(mat!=3&&mat!=10&&mat!=11) base=pow(base,vec3(1.75));
  if(mat==1){                                                   // building
    float seed=vInst.x, style=vInst.y, top=vInst.z-vPos.y, y=vPos.y-vInst.w;
    if(N.y>.5){ base=mix(vec3(.23,.22,.21),base,.25)*(.75+.4*noise(vPos.xz*.7)); base*=.85+.3*step(.5,hash(floor(vPos.xz/3.+seed*9.))); }
    else {
      float u=abs(N.x)>.5?vPos.z:vPos.x; vec2 cell=style>.5?vec2(1.7,3.8):vec2(3.1+seed,3.6); vec2 w=vec2(u,y)/cell, id=floor(w), f=fract(w);
      float fade=smoothstep(.75,.2,max(fwidth(w.x),fwidth(w.y)));
      vec2 m=style>.5?vec2(.06,.10):vec2(.24,.22);
      float win=smoothstep(m.x,m.x+.05,f.x)*smoothstep(1.-m.x,.95-m.x,f.x)*smoothstep(m.y,m.y+.05,f.y)*smoothstep(1.-m.y,.95-m.y,f.y);
      float avg=style>.5?.72:.30; win=mix(avg,win,fade);
      float r=hash(id+seed*71.), on=mix(.22,step(.78,r),fade);
      vec2 bk=vec2(u*1.6+.5*mod(floor(y*4.),2.),y*4.), bf=fract(bk); float near_=smoothstep(.55,.12,fwidth(bk.y));
      float mortar=max(smoothstep(.86,.94,bf.y),smoothstep(.93,.97,bf.x))*near_; float grime=fbm(vec2(u*.11,y*.06)+seed*9.);
      vec3 wall=base*(.72+.5*grime)*(1.-.10*near_+.22*near_*hash(floor(bk)+seed)); wall=mix(wall,wall*.62,mortar*(1.-step(.55,style)));
      wall*=1.-.30*smoothstep(9.,0.,y)*(.4+.6*noise(vec2(u*.5,y*.3)));
      float pier_=smoothstep(.10,.06,abs(fract(u/(cell.x*3.))-.5)); wall*=1.+.16*pier_*(1.-step(.5,style));
      if(style<.5){ float sill=smoothstep(m.y-.09,m.y-.06,f.y)*step(f.y,m.y)*step(m.x-.04,f.x)*step(f.x,1.04-m.x); wall=mix(wall,vec3(.42,.38,.32),sill*fade*.8); float lin=step(1.-m.y,f.y)*step(f.y,1.07-m.y)*step(m.x-.04,f.x)*step(f.x,1.04-m.x); wall=mix(wall,vec3(.36,.32,.27),lin*fade*.7); wall=mix(wall,vec3(.40,.36,.30)*(1.-.4*step(.5,fract(u*1.1))*step(top,1.)),smoothstep(2.,1.8,top)); wall*=1.-.45*smoothstep(1.9,2.1,top)*smoothstep(3.6,2.1,top); }
      vec3 glass=mix(vec3(.010,.018,.026),vec3(.03,.04,.045),hash(id+3.)); float blind=step(f.y,1.-m.y)*step(1.-m.y-(1.-2.*m.y)*hash(id+5.)*.8,f.y)*step(.45,hash(id+6.))*(1.-step(.5,style)); glass=mix(glass,vec3(.30,.27,.22),blind*.6*fade); float mull=max(smoothstep(.035,.02,abs(f.x-.5)),smoothstep(.03,.015,abs(f.y-.5))); glass=mix(glass,vec3(.10,.09,.08),mull*fade*(1.-step(.5,style))); glass*=1.-.55*smoothstep(.10,.0,1.-m.y-f.y)*fade;
      base=mix(wall,glass,win); refl=win*(style>.5?.60:.35);
      emit=vec3(1.,.56,.22)*on*win*(.30+.5*hash(id+9.))*(style>.5?.5:1.)*(.75+.25*noise(vec2(u,y)*3.));
      if(y<5.&&vInst.w<6.){ float sw=fract(u/6.2); float pane=step(.06,sw)*step(sw,.94)*step(.6,y)*step(y,3.9); float sh=floor(u/6.2)+seed*40.;
        base=mix(base*.6,vec3(.10,.09,.08),pane); refl=.25*pane; emit=pane*mix(vec3(1.,.70,.36),vec3(.7,.85,1.),step(.7,hash(vec2(sh,2.))))*(.35+.35*noise(vec2(u*1.7,y*2.)));
        float aw=step(3.6,y)*step(y,4.6); base=mix(base,vec3(.15)+.6*vec3(hash(vec2(sh,4.)),hash(vec2(sh,5.))*.5,hash(vec2(sh,6.))*.5),aw); emit*=1.-aw; refl*=1.-aw; }
    }
  } else if(mat==2){ float n=noise(vPos.xz*2.2+vPos.y*1.7); base*=.6+.8*n; N=normalize(N+(vec3(noise(vPos.yz*3.),noise(vPos.zx*3.),noise(vPos.xy*3.))-.5)*1.2); thru=.35; }
  else if(mat==3) emit=base*1.4;
  else if(mat==4){ refl=.22; shine=1.; }
  else if(mat==5){ vec3 l=vLoc; float a=abs(N.y)>.5?vPos.x+vPos.z:vPos.y; float k=abs(N.x)>.5?vPos.z:(abs(N.y)>.5?vPos.x:vPos.x+vPos.y*0.);
      vec3 e=abs(l); float edge=step(.38,max(min(e.y,e.z),min(e.x,e.z)));
      float g=abs(fract((vPos.x+vPos.y+vPos.z)*.45)-.5), h=abs(fract((vPos.x-vPos.y+vPos.z)*.45)-.5); if(dist<220.&&min(g,h)>.13&&edge<.5) discard; }
  else if(mat==6){                                              // ground
    vec2 p=vPos.xz; float ax=abs(p.x-uRoad.x), cs=abs(mod(p.y+40.,80.)-40.); float fw=fwidth(p.x)+fwidth(p.y);
    bool av=ax<uRoad.y, cr=cs<6.; vec3 pave=vec3(.40,.385,.36)*(.80+.3*noise(p*.8));
    vec2 tile=abs(fract(p/3.)-.5); pave*=1.-.22*smoothstep(.47,.5,max(tile.x,tile.y))*smoothstep(.6,.1,fw);
    base=pave;
    if(av||cr){
      base=vec3(.105,.11,.12)*(.80+.35*noise(p*1.3)+.2*noise(p*.1)); float mark=0.;
      if(av&&!cr){ float lane=abs(fract((p.x-uRoad.x)/4.+.5)-.5)*4.; mark=step(lane,.09)*step(.5,fract(p.y/9.))*step(ax,uRoad.y-1.5);
        float mid=min(abs(ax-.18),1.); if(mid<.09){ base=mix(base,vec3(.75,.55,.10),.85); }
        if(cs<9.4&&cs>6.6) mark=max(mark,step(.5,fract(p.x/1.3))); }
      if(cr&&!av&&ax>uRoad.y+.6&&ax<uRoad.y+3.4) mark=max(mark,step(.5,fract(p.y/1.3)));
      base=mix(base,vec3(.72),mark*.8*smoothstep(.9,.2,fw)); shine=.25; refl=.04;
    } else if(ax<uRoad.y+.5) base=vec3(.52,.50,.47);
    else if(ax>uRoad.y+9.&&ax<uRoad.y+11.5){ base=vec3(.16,.26,.18)*(.9+.2*noise(p)); if(abs(ax-uRoad.y-10.25)<.07) base=mix(base,vec3(.8),step(.5,fract(p.y/4.))); }
    if(uRoad.w!=0.){ float g=(p.x-uRoad.w)*sign(uRoad.w); if(g>3.&&g<9.&&cs>12.) base=mix(vec3(.13,.22,.07),vec3(.26,.32,.10),noise(p*.35))*(.75+.5*noise(p*2.5)); }
    base*=.82+.25*fbm(p*.05);
  }
  else if(mat==10){                                             // scales
    vec3 l=vLoc; vec2 q=vec2(atan(l.x,l.y-.1)*3.2,l.z*2.6); q.x+=.5*mod(floor(q.y),2.); vec2 c=fract(q)-vec2(.5,.35); float d=length(c*vec2(1.,.85));
    float scale=smoothstep(.62,.22,d); float belly=smoothstep(-.15,-.6,N.y)*step(abs(l.x),1.2);
    vec3 top=mix(vec3(.10,.17,.08),vec3(.30,.40,.19),scale)*(.75+.5*noise(l.zx*1.3)); top=mix(top,vec3(.42,.40,.20),.35*noise(l.zy*.8+4.));
    vec3 plate=vec3(.52,.44,.28)*(.65+.4*smoothstep(.0,.25,abs(fract(l.z*1.5)-.5)));
    base=mix(top*.72,plate,belly)*(vCol.g/.32); shine=.55*scale+.15; refl=.03;
    N=normalize(N+vec3(c.x,.0,c.y)*.35*smoothstep(60.,15.,dist)); }
  else if(mat==11){ vec4 t=texture(uWing,vLoc.xy); if(t.a<.5) discard; base=pow(t.rgb,vec3(2.1))*1.15; if(dot(N,V)<0.) N=-N; thru=.55; shine=.12; }
  else if(mat==12){ float a=atan(vLoc.x,vLoc.z); float g=floor((a+3.1416)/6.2832*12.+.001); base=mix(vCol.rgb,vec3(.93,.88,.78),mod(g,2.)); base*=.9+.1*sin(vLoc.y*4.); thru=.35; }
  else if(mat==13){ vec2 f=fract(vec2(vPos.x/3.2,vLoc.y*2.)); float fr=max(step(f.x,.08),step(.46,abs(vLoc.y))); base=mix(vec3(.08,.12,.15),vec3(.45,.20,.14),fr); refl=.45*(1.-fr); emit=vec3(1.,.66,.32)*(1.-fr)*.28*step(.35,hash(floor(vec2(vPos.x/3.2,vLoc.y*2.)))); if(abs(N.y)>.5){ base=vec3(.28,.25,.23); refl=0.; emit=vec3(0); } }
  else if(mat==14){ float u=abs(N.x)>.5?vPos.z:vPos.x; base*=.72+.4*smoothstep(.2,.8,abs(fract(u*1.6)-.5)*2.); base*=.85+.25*noise(vPos.xy*1.5+vPos.z); }
  float nl=max(dot(N,uSun),0.), sh=nl>0.||thru>0.?lit(vPos,N):0.;
  vec3 sunC=vec3(3.6,2.55,1.55)*(1.-.72*uStorm), amb=mix(vec3(.26,.22,.19),vec3(.40,.52,.72),N.y*.5+.5)*(1.-.25*uStorm)+vec3(.8,.9,1.2)*uFlash*uStorm;
  vec3 col=base*(amb*.80+sunC*nl*sh*.75);
  col+=base*sunC*thru*max(dot(-N,uSun),0.)*.55*sh;
  vec3 H=normalize(V+uSun); col+=sunC*shine*pow(max(dot(N,H),0.),38.)*.35*sh;
  float fr=pow(1.-max(dot(N,V),0.),4.); col=mix(col,sky(reflect(-V,N)),refl*(.35+.65*fr));
  col+=emit;
  if(mat>=10&&mat<=11||uHurt>0.) col=mix(col,vec3(.9,.06,.03),uHurt*.5);
  frag=vec4(tone(haze(col,vPos)),1.);
}`;

const SKY_FS = `#version 300 es
precision highp float; precision highp int; out vec4 frag; uniform vec2 uRes; uniform vec3 uF,uR,uU; uniform float uTan;
` + G3_COMMON + `
void main(){
  vec2 p=(gl_FragCoord.xy/uRes*2.-1.)*vec2(uRes.x/uRes.y,1.)*uTan; vec3 d=normalize(uF+uR*p.x+uU*p.y);
  vec3 c=sky(d); float g=max(dot(d,uSun),0.); c+=vec3(3.,2.1,1.1)*smoothstep(.9993,.9997,g);
  if(d.y>.02){ vec2 q=d.xz/(d.y+.12)*1.1+uT*.006; float n=fbm(q*1.3+fbm(q*2.4)), n2=fbm((q+uSun.xz*.12)*1.3+fbm(q*2.4));
    float a=smoothstep(.46-.36*uStorm,.78-.25*uStorm,n)*smoothstep(.02,.16,d.y); c=mix(c,mix(vec3(.30,.29,.36),vec3(1.15,.78,.50),clamp(.55+(n-n2)*3.+g*.35,0.,1.))*(1.-.72*uStorm)+vec3(.6,.7,.9)*uFlash*uStorm,a*(.85+.13*uStorm)); }
  frag=vec4(tone(c),1.);
}`;

const WATER_VS = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec2 aG;
uniform mat4 uVP; uniform vec3 uMid; uniform float uT,uLevel; uniform vec4 uTrail[22]; uniform int uN;
out vec3 vPos;
float waves(vec2 p){ return sin(p.x*.21+uT*1.1)*.10+sin(p.y*.27-uT*1.4+p.x*.07)*.13+sin(dot(p,vec2(.52,.38))+uT*2.1)*.06+sin(dot(p,vec2(-.8,.65))+uT*2.6)*.04; }
float wake(vec2 p){ float h=0.; for(int i=0;i<uN;i++){ vec4 t=uTrail[i]; float r=length(p-t.xy), f=t.z*4.2+1.4, x=r-f; h+=t.w*exp(-t.z*.75)*exp(-x*x*.42)*cos(x*1.9)*.30-t.w*exp(-t.z*2.2)*exp(-r*r*.16)*.16; } return h; }
void main(){
  vec2 g=sign(aG)*pow(abs(aG),vec2(2.4))*vec2(1000.,1100.); vec2 p=uMid.xz+g;
  float near=exp(-dot(g,g)*.0004); vPos=vec3(p.x,uLevel+waves(p)*smoothstep(700.,60.,length(g))+wake(p)*near,p.y);
  gl_Position=uVP*vec4(vPos,1.);
}`;

const WATER_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow; in vec3 vPos; out vec4 frag;
uniform vec4 uTrail[22]; uniform int uN; uniform vec4 uBody; // dragon x, z, swimming, bank x
uniform mat4 uShadowVP; uniform sampler2DShadow uShadow;
` + G3_COMMON + `
// height, slope x, slope z
vec3 wake(vec2 p,out float foam){ vec3 h=vec3(0); foam=0.;
  for(int i=0;i<uN;i++){ vec4 t=uTrail[i]; vec2 q=p-t.xy; float r=length(q)+.001, f=t.z*4.2+1.4, x=r-f;
    float A=t.w*exp(-t.z*.75)*exp(-x*x*.42)*.30, B=t.w*exp(-t.z*2.2)*exp(-r*r*.16)*.16;
    h+=vec3(A*cos(x*1.9)-B, q/r*(A*(-.84*x*cos(x*1.9)-1.9*sin(x*1.9))+B*.32*r));
    float k=1.1+t.z*.55; foam+=t.w*exp(-t.z*.62)*exp(-r*r/(k*k))*.34+t.w*exp(-t.z*1.0)*exp(-x*x*1.6)*.10; }
  return h; }
float rip(vec2 p){ return noise(p*.5+vec2(uT*.35,-uT*.6))*.24+noise(mat2(.8,.6,-.6,.8)*p*1.1+vec2(uT*.7,uT*.5))*.13+noise(p*2.3+vec2(-uT*1.1,uT*.8))*.075+noise(p*5.1+uT*1.6)*.026+sin(p.x*.21+uT*1.1)*.10+sin(p.y*.27-uT*1.4+p.x*.07)*.13; }
void main(){
  vec3 V=normalize(uCam-vPos); float dist=length(uCam-vPos); vec2 p=vPos.xz; float e=.12+dist*.004, foam; bool close_=length(p-uBody.xy)<110.;
  float h=rip(p),hx=rip(p+vec2(e,0)),hz=rip(p+vec2(0,e)); foam=0.;
  vec3 wk=vec3(0); if(close_) wk=wake(p,foam);
  float flat_=mix(1.,.30,smoothstep(30.,400.,dist)); vec3 N=normalize(vec3(-(hx-h)/e*flat_-wk.y*1.5,1.,-(hz-h)/e*flat_-wk.z*1.5)); h+=wk.x;
  float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.); vec3 R=reflect(-V,N); R.y=abs(R.y);
  vec3 refl=sky(R);
  // banks and skyline mirrored as a dark band
  float band=smoothstep(.34,.10,R.y); refl=mix(refl,vec3(.09,.08,.085),band*.55);
  vec4 q=uShadowVP*vec4(vPos,1.); vec3 s=q.xyz*.5+.5; float sh=1.; if(all(greaterThan(s,vec3(.01)))&&all(lessThan(s,vec3(.99)))) sh=texture(uShadow,vec3(s.xy,s.z-.0015));
  vec3 deep=mix(vec3(.006,.034,.042),vec3(.014,.062,.064),noise(p*.03)); deep+=vec3(.03,.10,.085)*clamp(h*.9,0.,1.);
  vec3 col=mix(deep*(.7+.5*sh),refl,fr);
  col+=vec3(2.6,1.9,1.1)*pow(max(dot(R,uSun),0.),260.)*1.1*sh;
  float tex=fbm(p*1.6+vec2(uT*.2,-uT*.3))*.7+noise(p*6.)*.5;
  float f=smoothstep(.25,1.05,foam*(.55+tex)); f=max(f,smoothstep(.72,.95,noise(p*.9+uT*.2)*.6+h*.8)*.16*smoothstep(140.,20.,dist));
  if(uBody.w!=0.){ float b=abs(p.x-uBody.w); f=max(f,smoothstep(2.2,.1,b+noise(p*1.2+uT)*1.6)*.55); }
  col=mix(col,vec3(.70,.74,.74)*(.45+.65*sh),f*.85);
  frag=vec4(tone(haze(col,vPos)),1.);
}`;

const SPARK_VS = `#version 300 es
precision highp float; precision highp int; layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform mat4 uVP; uniform float uPx; out vec4 vC;
void main(){ gl_Position=uVP*vec4(a.xyz,1.); gl_PointSize=clamp(a.w*uPx/gl_Position.w,1.,46.); vC=b; }`;
const SPARK_FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 frag; void main(){ float d=length(gl_PointCoord-.5)*2.; float k=smoothstep(1.,.15,d)*vC.a; frag=vec4(vC.rgb*k,k); }`;
