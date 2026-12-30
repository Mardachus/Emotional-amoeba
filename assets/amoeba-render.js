// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// 3D amoeba renderer. Plain WebGL, no libraries, no network and no model calls.
// The animation runs on its own; set() only changes the targets it moves toward.
import {stepVisual} from './amoeba-state.js';

const vertexShader=`
attribute vec3 p;
uniform mat3 rot;uniform float time,rough,pulse,expand,motion,tex,aspect,grow,reach,heat,dent,squash,stroke,lean,wig;uniform vec3 tdir;uniform vec2 off;
varying vec3 n;varying vec3 w;varying float bump;
vec3 h3(vec3 x){x=vec3(dot(x,vec3(127.1,311.7,74.7)),dot(x,vec3(269.5,183.3,246.1)),dot(x,vec3(113.5,271.9,124.6)));return fract(sin(x)*43758.5453)*2.-1.;}
float noise(vec3 x){vec3 i=floor(x),f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(dot(h3(i),f),dot(h3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(h3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(h3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
  mix(mix(dot(h3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(h3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(h3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(h3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);}
// Liquid body: slow rolling waves. Pressure brings soft tendrils first,
// then sharp spikes and a tremor, so a hard state is clear at a glance.
float shape(vec3 d){
 float t=time*(.12+motion*.35);
 float body=noise(d*1.3+vec3(t))*.7+noise(d*2.6-vec3(t*1.3))*.3;
 float soft=smoothstep(.1,.9,noise(d*(2.2+tex*2.5)+vec3(t*1.7)));
 float sharp=smoothstep(.3,.95,rough);
 float spikes=pow(max(noise(d*(5.5+tex*3.)+vec3(t*.9)),0.)*2.,4.)*sharp*.24;
 float tremor=noise(d*9.+vec3(time*3.))*sharp*(.2+motion)*.035;
 // Heat adds a slower, heavier pulse on top of the usual breath.
 float breathe=sin(time*(1.1+pulse*2.6))*pulse*.06+pow(.5+.5*sin(time*1.1),3.)*heat*.07;
 // Wanting: a few long smooth arms that lean toward the viewer and slowly beckon.
 // The arms lean out toward the viewer's side of the room, so they show in outline.
 vec3 toYou=normalize(vec3(.75*sin(time*.11),-.25,.6));
 float toward=smoothstep(.1,1.,dot(rot*d,toYou));
 float arm=pow(max(noise(d*2.1+vec3(0.,0.,time*.15)),0.)*2.3,3.);
 float beckon=.8+.2*sin(time*1.4);
 float want=(arm*.8+toward*.35)*toward*reach*beckon;
 return .64+expand*.3+body*(.07+motion*.18)*(1.-sharp*.5)+soft*soft*rough*.3+spikes+tremor+breathe+want;
}
// Touch, in view space: a dent where the finger lands, ripples under a stroke, flattening under a held press.
vec3 deform(vec3 v){
 vec3 u=normalize(v);
 float near=pow(max(dot(u,tdir),0.),3.);
 v*=1.-dent*near*.45;
 v*=1.+stroke*near*sin(time*13.+dot(u,tdir)*9.)*.06;
 v.y*=1.-squash*.38;v.xz*=1.+squash*.2;
 // A held finger: the body melts toward it, slowly, like leaning into a hand.
 v+=tdir*lean*pow(max(dot(u,tdir),0.),2.)*.14;
 v.x*=1.+wig*sin(time*17.+v.y*3.)*.09;
 return v;
}
void main(){
 vec3 d=normalize(p);
 vec3 a=normalize(cross(d,abs(d.y)<.9?vec3(0,1,0):vec3(1,0,0))),b=cross(d,a);
 float e=.012;
 // The halo is a smooth sphere behind the body, never a bigger copy of the spikes.
 vec3 q=grow>1.01?d*(.66+expand*.3)*grow:d*shape(d);
 vec3 qa=grow>1.01?normalize(d+a*e)*(.66+expand*.3)*grow:normalize(d+a*e)*shape(normalize(d+a*e)),qb=grow>1.01?normalize(d+b*e)*(.66+expand*.3)*grow:normalize(d+b*e)*shape(normalize(d+b*e));
 vec3 Wq=deform(rot*q),Wa=deform(rot*qa),Wb=deform(rot*qb);
 vec3 nn=normalize(cross(Wa-Wq,Wb-Wq));
 if(dot(nn,Wq)<0.)nn=-nn;
 w=Wq;n=nn;bump=length(q);
 gl_Position=vec4((w.x+off.x)/aspect,w.y+off.y,-w.z*.3,1.5);
}`;
const fragmentShader=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 c1,c2,o1,o2,tdir;uniform float blend,light,sat,time,tex,back,aura,inten,heat,wall,smolder,meld,glow;
varying vec3 n;varying vec3 w;varying float bump;
float wave(vec2 x){return sin(x.x)*sin(x.y);}
void main(){
 // A new feeling melts in like resin poured into resin: swirls of the new colour spread
 // through the old one until it has taken over, instead of the whole body switching at once.
 float marble=.5+.5*sin(w.x*3.1+sin(w.y*4.3+time*.17)*2.2)*cos(w.y*2.6-sin(w.x*3.7-time*.11)*1.6);
 float k=smoothstep(marble-.16,marble+.16,meld*1.4-.2);
 vec3 A=mix(o1,c1,k),B=mix(o2,c2,k);
 vec3 N=normalize(n);if(back>.5)N=-N;
 if(aura>.5){
  // A soft halo around the body: grows with inner light, so a good state radiates.
  // Halo: warm inner-light glow plus the intensity back glow in the state's own colours.
  float soft=pow(abs(N.z),1.6);
  float f=soft*(smoothstep(.35,1.,light)*.5+inten*.9);
  float flick=.9+.1*sin(time*(1.5+inten*3.));
  vec3 halo=mix(mix(A,B,.5*blend),vec3(1.,.92,.7),.35*(1.-inten*.6));
  gl_FragColor=vec4(halo*f*flick,f*.6);return;
 }
 vec3 V=vec3(0,0,1);
 float facing=abs(dot(N,V));
 float fres=pow(1.-facing,2.4);
 float mixer=.5+.5*sin(w.y*2.2+w.x*1.3+time*.35);
 vec3 base=mix(A,B,mixer*blend);
 float grey=dot(base,vec3(.3,.59,.11));base=mix(vec3(grey),base,sat);
 // Heat flushes warm rose from the middle outward, with a shimmer like heat haze.
 float haze=.5+.5*sin(w.y*14.+time*3.)*sin(w.x*11.-time*2.3);
 float flush=heat*(.55+.45*exp(-dot(w.xy,w.xy)*1.6))*(.85+.15*haze);
 base=mix(base,vec3(1.,.32,.38),flush*.6);
 // Resentment darkens the body and runs ember veins under the skin.
 float vein=pow(1.-min(1.,abs(sin(w.x*7.+sin(w.y*5.+time*.3)*1.5)*sin(w.y*6.-time*.2))*2.2),5.);
 base*=1.-smolder*.35;
 vec3 ember=vec3(1.,.28,.06)*vein*smolder*(.65+.35*sin(time*.8+w.x*3.));
 // Sunlight through water: thin moving bright lines over a soft inner glow.
 vec2 uv=w.xy*5.+vec2(time*.4,time*.27);
 float ripple=wave(uv)+wave(uv*1.7+vec2(1.3,time*.5))*.6+wave(uv*.6-vec2(time*.3,.8))*.4;
 float caustic=pow(1.-min(1.,abs(ripple)*1.25),4.)*(.3+light*.8);
 float core=exp(-dot(w.xy-vec2(sin(time*.21)*.12,cos(time*.17)*.1+.06),w.xy-vec2(sin(time*.21)*.12,cos(time*.17)*.1+.06))*2.)*(.35+light*1.3);
 if(back>.5){
  // Back faces carry the light seen through the body.
  vec3 glow=(base*(.22+core*.95)+vec3(1.,.86,.6)*core*core*.28+base*caustic*.4)*(1.-wall*.75)+ember*.6;
  gl_FragColor=vec4(glow,.8);
  return;
 }
 vec3 H=normalize(vec3(-.35,.55,1.));
 // Clear-coat gloss: a crisp highlight, a softer second one, and a window-like
 // reflection band near the top. None of it depends on mood, so the shine stays.
 float spec=pow(max(dot(N,H),0.),120.)*1.4+pow(max(dot(N,H),0.),24.)*.25+pow(max(dot(N,normalize(vec3(.5,-.4,1.))),0.),40.)*.15;
 vec3 R=reflect(-V,N);
 float window=smoothstep(.55,.8,R.y)*(1.-smoothstep(.85,.97,R.y))*smoothstep(-.6,.2,R.x)*(1.-smoothstep(.3,.7,R.x));
 float sheen=window*.55*(1.-tex*.4)+pow(1.-facing,4.)*.25;
 vec3 col=base*(.14+.18*facing)+base*caustic*.95+vec3(1.,.96,.88)*caustic*caustic*.25+base*core*.35+mix(base,B,.5)*fres*1.1+vec3(1)*(spec+sheen)+ember;
 float alpha=clamp(.12+fres*.75+spec*.9+sheen*.8+caustic*.22-tex*.04+length(ember)*.3,0.,1.);
 // A wall is a frosted, faceted shell: you can tell something is inside, not what.
 float frost=.55+.45*fract(sin(dot(floor(w.xy*18.),vec2(12.9898,78.233)))*43758.5453);
 vec3 shell=mix(vec3(dot(base,vec3(.3,.59,.11)))*.55,base*.35,.3)*frost+vec3(1)*(spec+sheen)*.8;
 col=mix(col,shell,wall*.8);alpha=mix(alpha,.92,wall);
 float touched=glow*pow(max(dot(normalize(w),tdir),0.),6.);
 col+=mix(base,vec3(1.,.9,.75),.5)*touched*.6;alpha=min(1.,alpha+touched*.25);
 gl_FragColor=vec4(col,alpha);
}`;
function icosphere(level=4){
  const t=(1+Math.sqrt(5))/2;
  let v=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(norm);
  let f=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  function norm([x,y,z]){const l=Math.hypot(x,y,z);return [x/l,y/l,z/l];}
  for(let i=0;i<level;i++){
    const cache=new Map(),next=[];
    const mid=(a,b)=>{const k=a<b?a+'_'+b:b+'_'+a;if(!cache.has(k)){cache.set(k,v.length);v.push(norm(v[a].map((x,j)=>(x+v[b][j])/2)));}return cache.get(k);};
    for(const [a,b,c] of f){const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);next.push([a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]);}
    f=next;
  }
  return {positions:new Float32Array(v.flat()),indices:new Uint16Array(f.flat())};
}
function hsl(h,s,l){
  const k=n=>(n+h*12)%12,a=s*Math.min(l,1-l);
  return [0,8,4].map(n=>l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1)));
}
function rotation(ax,ay){
  const [ca,sa,cb,sb]=[Math.cos(ax),Math.sin(ax),Math.cos(ay),Math.sin(ay)];
  return new Float32Array([cb,sa*sb,-ca*sb, 0,ca,sa, sb,-sa*cb,ca*cb]);
}

// Returns null where the browser has no WebGL, so the caller can show words instead.
// background: the page colour behind the shape, so the glass blends against what you see.
export function createAmoeba(canvas,visual,{reducedMotion=false,background=[0.078,0.067,0.11]}={}){
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false});
  if(!gl)return null;
  const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
  const prog=gl.createProgram();
  gl.attachShader(prog,compile(gl.VERTEX_SHADER,vertexShader));
  gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fragmentShader));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))return null;
  gl.useProgram(prog);
  const mesh=icosphere(5);
  const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,mesh.positions,gl.STATIC_DRAW);
  const ibuf=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibuf);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(prog,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0);
  const u=name=>gl.getUniformLocation(prog,name);
  const U=Object.fromEntries(['rot','time','rough','pulse','expand','motion','tex','aspect','c1','c2','blend','light','sat','back','aura','grow','reach','inten','heat','wall','smolder','dent','squash','stroke','lean','wig','off','tdir','o1','o2','meld','glow'].map(n=>[n,u(n)]));
  gl.enable(gl.BLEND);gl.enable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);
  let current={...visual},target={...visual},seconds=8,frame=0,last=0,angle=0,tilt=0,stopped=false,fps=30;
  // Colour melding: the colours it is leaving, and how far the new ones have spread (0 to 1).
  let from={hue:visual.hue,hue2:visual.hue2},meld=1,meldSeconds=8;
  // Touch springs: a dent and a flattening that bounce back, a stroke that ripples, a glow that fades.
  const touch={dir:[0,0,1],dent:0,dentV:0,squash:0,squashV:0,hold:false,level:1,stroke:0,glow:0,lean:0,leaning:false,warm:0,heldFor:0,phase:0,beat:0};
  const gap=(a,b)=>Math.abs(((b-a+1.5)%1)-0.5);
  // Moves the resident chooses themselves: each runs for a moment and settles back.
  const MOVES={bounce:1.2,wiggle:1.1,scoot:1.6,lean:2.2,spin:1.2,shiver:0.9,stretch:1.4,dodge:1.6};
  let moves=[],moveClock=0,lastMv={ox:0,oy:0};
  function moveState(){
    let ox=0,oy=0,wig=0,squash=0,spin=0,shake=0,lean=0;
    for(const m of moves){
      const k=(moveClock-m.at)/MOVES[m.name],fade=Math.max(0,1-k);
      if(m.name==='bounce')oy+=Math.abs(Math.sin(k*Math.PI*3))*0.22*fade*fade,squash+=(Math.sin(k*Math.PI*6)>0.9?0.25:0)*fade;
      if(m.name==='wiggle')wig+=fade;
      if(m.name==='scoot'||m.name==='dodge'){const dir=m.side||1,out=k<0.18?k/0.18:Math.max(0,1-(k-0.18)/0.82);ox+=dir*0.55*Math.sin(out*Math.PI/2);shake+=k<0.3?0.5:0;}
      if(m.name==='lean')lean+=Math.sin(Math.min(1,k)*Math.PI);
      if(m.name==='spin')spin+=Math.sin(Math.min(1,k)*Math.PI)*9;
      if(m.name==='shiver')shake+=fade;
      if(m.name==='stretch')squash-=Math.sin(Math.min(1,k)*Math.PI)*0.45;
    }
    return {ox,oy,wig,squash,spin,shake,lean};
  }
  function touchStep(dt){
    moveClock+=dt;moves=moves.filter(m=>moveClock-m.at<MOVES[m.name]);
    const spring=(x,v,goal,k,c)=>{const a=-k*(x-goal)-c*v;v+=a*dt;return [x+v*dt,v];};
    [touch.dent,touch.dentV]=spring(touch.dent,touch.dentV,0,170,7);
    [touch.squash,touch.squashV]=spring(touch.squash,touch.squashV,touch.hold?touch.level:0,touch.hold?25:140,touch.hold?10:6);
    touch.stroke*=Math.exp(-dt*2.2);
    // Holding melts the body toward the finger over a couple of seconds and warms it the longer it stays.
    touch.lean+=((touch.leaning?1:0)-touch.lean)*(1-Math.exp(-dt*(touch.leaning?0.9:0.5)));
    if(touch.leaning)touch.warm=Math.min(1,touch.warm+dt*0.12);
    // What is left of a touch fades over about a minute, not all at once.
    touch.warm*=Math.exp(-dt*(touch.leaning?0:1/22));
    touch.glow=Math.max(touch.glow*Math.exp(-dt*(touch.hold||touch.leaning?0.3:0.9)),touch.warm*0.55);
    // While held: a slow heartbeat of light under the finger, softer and steadier the longer it stays.
    if(touch.leaning){
      touch.heldFor+=dt;const settle=Math.min(1,touch.heldFor/40),period=1.05+0.5*settle;
      touch.phase=(touch.phase+dt/period)%1;const p=touch.phase;
      touch.beat=(0.32-0.14*settle)*(Math.exp(-(((p-0.06)/0.06)**2))+0.6*Math.exp(-(((p-0.28)/0.06)**2)));
    }else{touch.heldFor=0;touch.beat*=Math.exp(-dt*4);}
  }
  function draw(t){
    if(stopped)return;
    frame=requestAnimationFrame(draw);
    if(document.hidden||t-last<1000/fps)return;
    const dt=last?Math.min(0.1,(t-last)/1000):0;last=t;
    current=stepVisual(current,target,dt,seconds);
    if(meld<1)meld=Math.min(1,meld+dt/meldSeconds);
    touchStep(dt);
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
    if(w&&h&&(canvas.width!==w||canvas.height!==h)){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(background[0],background[1],background[2],1);gl.clear(gl.COLOR_BUFFER_BIT);
    const calm=reducedMotion?0.15:1;
    const mv=moveState();lastMv=mv;
    angle+=dt*(0.15+current.spin*2.2+mv.spin)*calm;
    tilt=Math.sin(t/4000)*0.35*(0.3+current.motion)*calm;
    const time=t/1000*calm;
    gl.uniformMatrix3fv(U.rot,false,rotation(tilt,angle));
    gl.uniform1f(U.time,time);gl.uniform1f(U.rough,current.roughness);gl.uniform1f(U.pulse,current.pulse*calm);
    gl.uniform1f(U.expand,current.expansion);gl.uniform1f(U.reach,current.reach??0);gl.uniform1f(U.heat,current.heat??0);gl.uniform1f(U.wall,current.wall??0);gl.uniform1f(U.smolder,current.smolder??0);gl.uniform1f(U.motion,current.motion*calm);gl.uniform1f(U.tex,current.texture);
    gl.uniform1f(U.aspect,canvas.width/Math.max(1,canvas.height));
    // While melding, the old colours stay where they were and the new ones spread through them.
    const now1=meld<1?target.hue:current.hue,now2=meld<1?target.hue2:current.hue2;
    gl.uniform3fv(U.c1,hsl(now1,0.75,0.55));gl.uniform3fv(U.c2,hsl(now2,0.75,0.55));
    gl.uniform3fv(U.o1,hsl(meld<1?from.hue:now1,0.75,0.55));gl.uniform3fv(U.o2,hsl(meld<1?from.hue2:now2,0.75,0.55));
    gl.uniform1f(U.meld,meld);
    const soft=reducedMotion?0.35:1;
    gl.uniform3fv(U.tdir,touch.dir);gl.uniform1f(U.dent,touch.dent*soft);gl.uniform1f(U.squash,(Math.max(0,touch.squash)+mv.squash)*soft);gl.uniform2f(U.off,mv.ox*soft,mv.oy*soft);gl.uniform1f(U.wig,mv.wig*soft);
    gl.uniform1f(U.stroke,(touch.stroke+mv.shake)*soft);gl.uniform1f(U.glow,Math.min(1.3,touch.glow+touch.beat));gl.uniform1f(U.lean,Math.min(1.4,touch.lean+mv.lean)*soft);
    gl.uniform1f(U.blend,current.blend);gl.uniform1f(U.light,current.light);gl.uniform1f(U.sat,current.saturation);
    // Halo first (only shows when the inner light is high), then the far side
    // with the light seen through the body, then the near side's glassy skin.
    gl.uniform1f(U.aura,0);gl.uniform1f(U.grow,1);
    const inten=current.intensity??0;
    gl.uniform1f(U.inten,inten);
    if(current.light>0.35||inten>0.05){
      gl.uniform1f(U.aura,1);gl.uniform1f(U.grow,1.28+current.light*.08+inten*.3);
      gl.cullFace(gl.BACK);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
      gl.uniform1f(U.aura,0);gl.uniform1f(U.grow,1);
    }
    gl.cullFace(gl.FRONT);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.uniform1f(U.back,1);
    gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    gl.cullFace(gl.BACK);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.uniform1f(U.back,0);
    gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
  }
  frame=requestAnimationFrame(draw);
  return {
    set(next,over=8){
      // A change of colour starts a meld from what is showing now.
      if(Number.isFinite(next.hue)&&(gap(target.hue,next.hue)>0.02||gap(target.hue2,next.hue2)>0.02)){
        const showing=meld<0.5?from:{hue:target.hue,hue2:target.hue2};
        from={...showing};meld=0;meldSeconds=Math.max(4,over*1.5);
        current={...current,hue:next.hue,hue2:next.hue2};
      }
      target={...next};seconds=over;
    },
    // Where a finger at (clientX, clientY) meets the body, as a direction from its centre, or null if it misses.
    hit(x,y){
      const r=canvas.getBoundingClientRect?.();if(!r||!r.width||!r.height)return null;
      const aspect=r.width/r.height;
      const vx=((x-r.left)/r.width*2-1)*aspect*1.5-lastMv.ox,vy=(1-(y-r.top)/r.height*2)*1.5-lastMv.oy;
      const reach=0.72+(current.expansion||0)*0.3;
      if(Math.hypot(vx,vy)>reach*1.15)return null;
      const z=Math.sqrt(Math.max(0.05,reach*reach-vx*vx-vy*vy)),l=Math.hypot(vx,vy,z);
      return [vx/l,vy/l,z/l];
    },
    poke(dir){touch.dir=dir;touch.dent=Math.max(touch.dent,0.9);touch.dentV=0;touch.glow=Math.max(touch.glow,0.8);touch.warm=Math.min(1,touch.warm+0.08);},
    stroke(dir){touch.dir=dir;touch.stroke=Math.min(1,touch.stroke+0.35);touch.glow=Math.min(1,touch.glow+0.08);touch.warm=Math.min(1,touch.warm+0.015);},
    // level: how far down it is pressed, 0 to 1.
    press(dir,on,level=1){if(dir)touch.dir=dir;touch.hold=Boolean(on);touch.level=Math.max(0.2,Math.min(1,level));if(on)touch.glow=Math.max(touch.glow,0.5);},
    lean(dir,on){if(dir)touch.dir=dir;touch.leaning=Boolean(on);},
    warmth:()=>touch.warm,
    now:()=>({...current}),
    // A move they chose: bounce, wiggle, scoot, lean, spin, shiver, stretch, or dodge (away from the last touch).
    move(name){
      if(!MOVES[name])return false;
      const side=name==='dodge'?(touch.dir[0]>0?-1:1):(Math.random()<0.5?-1:1);
      moves.push({name,at:moveClock,side});if(moves.length>4)moves.shift();return true;
    },
    meld:()=>meld,
    now:()=>({...current}),
    // Idle view draws less often to save battery; inspection view is smooth.
    quality(mode){fps=mode==='inspect'?60:24;},
    stop(){stopped=true;cancelAnimationFrame(frame);gl.getExtension('WEBGL_lose_context')?.loseContext();}
  };
}
