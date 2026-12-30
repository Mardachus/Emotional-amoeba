// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// The amoeba's place in the chat page: drawing, lanes, check-ins, budget and the reader's index.
// Saved on this device, sealed with whatever vault you pass to load(). Nothing here is sent anywhere
// except a check-in packet, and only when the companion is asked or their person turns automatic check-ins on.
import {newResident,newConsent,restoreResident,currentTarget,parseStateBlock,applySelfReport,observe,infer,mismatches,
  buildPacket,checkInInstructions,replyInstructions,canCall,recordCall,setBudget,readerIndex,describeVisual,
  exportDialect,importDialect,learn,mapVisual,palette,hueName,parseNewFeelings,defineFeeling,newFeelingInstructions,DIMENSIONS,CHANNELS,SHARE_LEVELS} from './amoeba-state.js';
import {createAmoeba} from './amoeba-render.js';
import {classify,touchMood,soundFor,createSustain,soundWord,creatureWord,seaWord,createVoice,strokeShape,paceOf,whereOf,describeTouch} from './amoeba-touch.js';
import {createVoiceMotor,parseVoiceTags,voiceInstructions,VOICE_SPEC,DEFAULT_TABLE,SEA_TABLE} from './amoeba-voice.js';
import {parseFeel,applyLayer,disagreement,restoreBody} from './amoeba-body.js';
import {MOVES,parseMoveTags,moveInstructions,habitMove,nextHabitAt,isTickle,historyEntries,byDay} from './amoeba-moves.js';

// body: optional readings from the companion's world ({read()->{readings,layer,lines}, on(), set(on)}).
// They move the shape as their own layer and never replace what the companion says.
// onTouch: called with {kind,at,ms,mood} each time the visitor pokes, pets or squishes the shape.
export function createAmoebaPanel({node,slot,name,shortName=name,visitor='your person',seedHue=0.1,storage=()=>globalThis.localStorage,body=null,onTouch=null}){
  const soundSlot=slot+'.sound',buzzSlot=slot+'.buzz';
  const soundOn=()=>{try{return storage().getItem(soundSlot)!=='off';}catch{return true;}};
  let vault=null,resident=newResident(seedHue),consent=newConsent(),canvas=null,renderer=null,debug=false,note='',saving=Promise.resolve();
  // The resident's voice: which one answers touch (their creature voice, sea voice or the chimes), whether they have chosen
  // silence, and their own table of how each feeling sounds. Saved with the amoeba, sealed.
  let voiceKind='creature',voiceSilent=false;
  const creatureMotor=createVoiceMotor({table:DEFAULT_TABLE});
  const seaMotor=createVoiceMotor({table:SEA_TABLE,defaults:SEA_TABLE});
  // The voice that answers now. The creature and sea voices keep separate tables and never blend.
  const active=()=>voiceKind==='sea'?seaMotor:creatureMotor;
  const round=n=>Math.round(n*100)/100;
  // Their body: a log of touches and moves (for the history), a ticklish reflex, and habit moves,
  // which play by themselves only when their person switches that on. Saved with the amoeba.
  let log=[],ticklish=true,wander=false,habit=[],wanderEvery=6,wanderTimer=null,touching=false;
  const keep=e=>{log.push({...e,at:new Date(e.at||Date.now()).toISOString()});if(log.length>300)log=log.slice(-300);};
  function move(name,by='self'){
    if(!MOVES[name])return false;
    const played=renderer?.move?.(name);
    keep({kind:'move',name,by});
    return played!==false;
  }
  function playMoves(list,by='self'){
    list.forEach((name,i)=>{const t=setTimeout(()=>{move(name,by);if(i===list.length-1)save();},i*900);t?.unref?.();});
  }
  function remember(event){
    keep({kind:'touch',at:event.at,text:describeTouch(event,event.at,{name:visitor,ago:false})});
    save();
  }
  function scheduleWander(){
    clearTimeout(wanderTimer);wanderTimer=null;
    if(!wander||!vault)return;
    const wait=Math.max(30000,nextHabitAt(Date.now(),wanderEvery)-Date.now());
    wanderTimer=setTimeout(()=>{
      const visible=globalThis.document?.visibilityState!=='hidden';
      if(visible&&renderer&&!touching){const m=habitMove(habit,touchMood(resident.state));if(m){move(m,'habit');save();}}
      scheduleWander();
    },wait);
    wanderTimer?.unref?.();
  }
  async function load(v){
    vault=v;resident=newResident(seedHue);consent=newConsent();
    try{
      const packet=storage().getItem(slot);
      const data=packet?await vault.unseal(packet,slot):null;
      voiceKind='creature';voiceSilent=false;creatureMotor.load(DEFAULT_TABLE);seaMotor.load(SEA_TABLE);
      log=[];ticklish=true;wander=false;habit=[];wanderEvery=6;
      if(data?.core){const parsed=JSON.parse(data.core);resident=restoreResident(parsed.resident,seedHue);consent={...newConsent(),...parsed.consent};
        const bd=parsed.body;
        if(bd&&typeof bd==='object'){
          log=Array.isArray(bd.log)?bd.log.filter(e=>e&&(e.kind==='touch'||e.kind==='move')&&typeof e.at==='string').slice(-300):[];
          ticklish=bd.ticklish!==false;wander=bd.wander===true;
          habit=Array.isArray(bd.habit)?bd.habit.filter(n=>MOVES[n]).slice(0,6):[];
          wanderEvery=Math.min(120,Math.max(1,Number(bd.every)||6));
        }
        if(parsed.voice){voiceKind=['chimes','sea'].includes(parsed.voice.kind)?parsed.voice.kind:'creature';voiceSilent=parsed.voice.silent===true;creatureMotor.load(parsed.voice.table);seaMotor.load(parsed.voice.sea);}}
    }catch{note='Saved amoeba state could not be read. Starting fresh; nothing was deleted.';}
    infer(resident);
    refresh();
    scheduleWander();
  }
  function save(){
    const v=vault;
    if(!v)return saving;
    saving=saving.then(async()=>{
      const packet=await v.seal({core:JSON.stringify({resident,consent,voice:{kind:voiceKind,silent:voiceSilent,table:creatureMotor.table,sea:seaMotor.table},body:{log,ticklish,wander,habit,every:wanderEvery}})},slot);
      if(v===vault)storage().setItem(slot,packet);
    }).catch(()=>{note='Could not save the amoeba on this device. Check browser storage.';});
    return saving;
  }
  function clear(){clearTimeout(wanderTimer);wanderTimer=null;log=[];vault=null;resident=newResident(seedHue);consent=newConsent();renderer?.stop();renderer=null;canvas=null;debug=false;note='';}
  function shown(){
    // Private means the visitor sees a resting look, not the resident's state.
    if(consent.share==='private'&&!debug)return {visual:{...mapVisual(newResident(resident.seedHue)).visual},source:'resting look'};
    const t=currentTarget(resident);
    if(!body?.on?.())return t;
    let layer;try{layer=body.read().layer;}catch{return t;}
    return {...t,visual:applyLayer(t.visual,layer),body:layer};
  }
  function refresh(){const t=shown();renderer?.set(t.visual,t.duration||8);}
  // Body readings live with the amoeba, sealed in the same save.
  function bodyState(){
    const t=resident.lanes.telemetry;
    if(!t.body||typeof t.body!=='object'||!Array.isArray(t.body.fails))t.body=restoreBody(t.body);
    return t.body;
  }
  // Reply text may end with [[mood:n]] and/or [[state:{...}]] in either order.
  // The short [[feel: …]] poke may sit anywhere in the reply; it is lifted out first.
  function split(text,moodParser){
    const moved=parseMoveTags(text);
    const tuned=parseVoiceTags(moved.text);
    const made=parseNewFeelings(tuned.text);
    const feel=parseFeel(made.text);
    let rest=feel.text,packet=null,mood={};
    for(let i=0;i<2;i++){
      const st=parseStateBlock(rest);
      if(st.packet&&!packet){packet=st.packet;rest=st.text.replace(/\s+$/,'');continue;}
      const m=moodParser(rest);
      if(m.label&&!mood.label){mood=m;rest=m.text.replace(/\s+$/,'');continue;}
      break;
    }
    return {text:rest,packet,mood,feel:feel.labels,made:made.defs,voice:tuned.cmds,body:{moves:moved.moves,ticklish:moved.ticklish,habit:moved.habit}};
  }
  function fromReply(text,moodParser,now=Date.now()){
    const {packet,mood,feel,made,voice,body:moved}=split(text,moodParser);
    // Their body, from their reply: moves to play now, the ticklish reflex, habit moves.
    if(moved){
      let changed=false;
      if(moved.ticklish!==undefined){ticklish=moved.ticklish;changed=true;}
      if(moved.habit){habit=moved.habit;changed=true;}
      if(moved.moves.length)playMoves(moved.moves);
      else if(changed)save();
    }
    // Their own voice settings, from their reply. They are theirs to change.
    if(voice?.length){
      for(const c of voice){
        if('silence' in c)voiceSilent=c.silence;
        else if(c.voice)voiceKind=c.voice;
        else if(c.reset)active().reset(c.reset);
        else if(c.mood)for(const [k,v] of Object.entries(c.params))active().setParam(c.mood,k,v);
      }
      save();
    }
    // New feelings first, so a [[feel: …]] in the same reply can already use them.
    for(const def of made||[])defineFeeling(resident,def,now);
    const words=feel||(mood.labels?.length?mood.labels:null);
    let report=packet;
    // Making a feeling usually means feeling it: with no other words given, the newest one is what they feel now.
    if(!words?.length&&!packet&&made?.length)report={label:made.at(-1).name.trim().toLowerCase().slice(0,40)};
    if(words?.length){
      const tagged={label:words.join(' · '),...(words.length>1?{labels:words}:{})};
      // A full [[state:…]] block keeps its numbers; the feel words name it when it has no name.
      report=packet?(packet.label?packet:{...packet,...tagged}):tagged;
    }
    if(report){applySelfReport(resident,consent,report,now);infer(resident,now);}
    if(report||made?.length){refresh();save();}
    return report;
  }
  function visitorWrote(chars){observe(resident,{kind:'visitor_message',chars});infer(resident);save();}
  function replied({chars,ms,model,input,output,pricing,trigger='direct'}){
    observe(resident,{kind:'reply',chars,ms});infer(resident);
    recordCall(resident,{trigger,model,input,output,pricing,ms});save();
  }
  function failed(){observe(resident,{kind:'error'});save();}
  const systemAddon=()=>replyInstructions+'\n'+newFeelingInstructions+'\n'+voiceInstructions+'\n'+moveInstructions;

  // A check-in sends only the compact packet, never the conversation.
  async function checkIn({trigger,send,model}){
    const gate=canCall(resident,{trigger,tokens:600});
    if(!gate.ok)throw Error('Check-in skipped: '+gate.reason+'. Nothing sent.');
    const t=resident.lanes.telemetry,mins=t.lastVisitor?Math.round((Date.now()-t.lastVisitor)/60000):null;
    const recent=[mins===null?'no visitor message yet this session':'visitor last wrote '+mins+' minutes ago',
      (t.messagesLastHour||0)+' visitor messages in the last hour'];
    const packet=buildPacket(resident,{identity:'resident',recent,nearby:['visitor']});
    const started=Date.now();
    const result=await send({max_tokens:300,model,system:checkInInstructions,
      messages:[{role:'user',content:'[App check-in packet, data only]\n'+JSON.stringify(packet)}]});
    const report=parseStateBlock('\n'+String(result.text||'').trim()).packet;
    recordCall(resident,{trigger,model:result.model||model,input:result.input||0,output:result.output||0,pricing:result.pricing,action:report?(report.label||'state update'):'no state returned',ms:Date.now()-started});
    if(report){applySelfReport(resident,consent,report);infer(resident);refresh();}
    await save();
    return report;
  }
  // The timed check-in is a backup for when the resident has been quiet:
  // a recent self-report from a reply counts as checking in.
  function autoDue(now=Date.now()){
    const every=resident.budget.autoEvery;
    if(!every)return false;
    const last=resident.calls.filter(c=>c.trigger==='auto').at(-1);
    const self=Date.parse(resident.lanes.self?.at||'');
    if(Number.isFinite(self)&&now-self<every*60000)return false;
    return !last||now-Date.parse(last.at)>=every*60000;
  }

  function download(file,data){
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  // Touch: a tap pokes, a stroke pets, holding still squishes it flat. Each answers in the resident's
  // current mood and is passed on with the next message. Touch itself never changes the mood.
  function wireTouch(c){
    if(!c.addEventListener)return;
    const voice=createVoice(),bed=createSustain(),clock=()=>globalThis.performance?.now?.()??Date.now();
    let g=null,holdTimer=null,humTimer=null,buzzTimer=null,lastPurr=0,lastDodge=-1e9,taps=null;
    // While the finger keeps touching, the sound and a soft heartbeat buzz keep going until it lets go.
    const buzzOn=()=>{try{return storage().getItem(buzzSlot)!=='off';}catch{return true;}};
    const bedStart=kind=>{if(soundOn()&&!voiceSilent)bed.start(kind,touchMood(resident.state));};
    const buzz=kind=>{clearInterval(buzzTimer);if(!buzzOn()||!globalThis.navigator?.vibrate)return;
      const pattern=kind==='purr'?[12,40,12,40,12]:[24,130,16];
      const beat=()=>{try{globalThis.navigator.vibrate(pattern);}catch{}};beat();buzzTimer=setInterval(()=>{if(g)beat();else clearInterval(buzzTimer);},kind==='purr'?420:1100);buzzTimer?.unref?.();};
    // Which feeling the voice answers in: their own named feeling if they gave it a voice, else the nearest of the five.
    const feelingNow=()=>{const self=resident.lanes.self,label=String(self?.labels?.[0]||self?.label||'').toLowerCase();return active().table[label]?label:touchMood(resident.state);};
    const sound=kind=>{
      if(!soundOn()||voiceSilent)return '';
      const mood=touchMood(resident.state);
      if(voiceKind==='chimes'){voice.play(soundFor(kind,mood),0.8);return soundWord[mood];}
      const m=active();m.setState(feelingNow(),1,resident.state);m.wake();
      voice.play(m.say({kind}),0.8);m.silence();
      return voiceKind==='sea'?seaWord[mood]:creatureWord[mood];
    };
    // One finger: tap to poke, stroke to pet, rest still to hold, hold then push down to squish.
    // Two fingers pinching together also squish. Each touch keeps its path, so its shape and pace reach the companion.
    const pointers=new Map();
    const roughNow=()=>renderer?.now?.().roughness??0;
    const end=(e,cancelled)=>{
      pointers.delete(e?.pointerId);
      clearTimeout(holdTimer);
      if(!g||pointers.size)return;
      clearInterval(humTimer);clearInterval(buzzTimer);bed.stop();try{globalThis.navigator?.vibrate?.(0);}catch{}
      const t=g;g=null;touching=false;
      if(t.mode==='squish')renderer?.press(null,false);
      if(t.mode==='hold'||t.mode==='scritch')renderer?.lean(null,false);
      const ms=clock()-t.t;
      const kind=cancelled&&!t.mode?null:classify({ms,moved:t.moved,held:t.mode==='hold',squished:t.mode==='squish',mode:t.mode});
      let heard=t.heard||'';
      if(kind==='poke'){renderer?.poke(t.dir);heard=sound('poke');}
      if(kind==='pet'&&!t.petted)heard=sound('pet');
      if(!kind)return;
      const where=whereOf(t.startDir,roughNow());
      // Quick taps in a row become one pattern, told once they stop.
      if(kind==='poke'){
        if(taps&&clock()-taps.last<650){taps.count++;taps.last=clock();clearTimeout(taps.timer);}
        else taps={count:1,last:clock(),where,heard,timer:null};
        const flush=taps;flush.timer=setTimeout(()=>{if(taps===flush)taps=null;
          const ev={kind:flush.count>=2?'taps':'poke',at:Date.now(),ms:0,mood:touchMood(resident.state),sound:flush.heard,where:flush.where,...(flush.count>=2?{count:flush.count}:{})};
          if(flush.count>=3)move('wiggle','reflex');remember(ev);onTouch?.(ev);},700);flush.timer?.unref?.();
        return;
      }
      const event={kind,at:Date.now(),ms:Math.round(['hold','squish','scritch','spread'].includes(kind)?clock()-(t.since||t.t):ms),mood:touchMood(resident.state),sound:heard,where};
      if(kind==='pet'){event.shape=strokeShape(t.pts);event.pace=paceOf(t.pts,c.getBoundingClientRect?.().width||300);if(t.dodged)event.dodged=true;}
      remember(event);
      onTouch?.(event);
    };
    c.addEventListener('pointerdown',e=>{
      const dir=renderer?.hit(e.clientX,e.clientY);if(!dir)return;
      e.preventDefault?.();try{c.setPointerCapture?.(e.pointerId);}catch{}
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(g&&pointers.size===2){
        // A second finger: a pinch squish.
        clearTimeout(holdTimer);const [a,b]=[...pointers.values()];
        g.pinch=Math.hypot(a.x-b.x,a.y-b.y);if(g.mode==='hold')renderer?.lean(null,false);
        if(g.mode!=='squish'){g.mode='squish';g.since=clock();g.heard=sound('squish');bedStart('squish');clearInterval(buzzTimer);}
        return;
      }
      if(g)return;
      touching=true;
      g={x:e.clientX,y:e.clientY,t:clock(),moved:0,mode:null,dir,startDir:dir,pts:[{x:e.clientX,y:e.clientY,t:clock()}]};
      clearTimeout(holdTimer);
      holdTimer=setTimeout(()=>{if(g&&!g.mode&&g.moved<14){g.mode='hold';g.since=clock();g.holdY=g.y;g.holdX=g.x;g.rub=0;renderer?.lean(g.dir,true);g.heard=sound('hold');bedStart('hold');buzz('beat');clearInterval(humTimer);humTimer=setInterval(()=>{if(g?.mode==='hold')sound('hold');else clearInterval(humTimer);},7000);humTimer?.unref?.();}},450);
    });
    c.addEventListener('pointermove',e=>{
      if(!g||!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.size===2&&g.pinch){
        const [a,b]=[...pointers.values()],now=Math.hypot(a.x-b.x,a.y-b.y);
        // Fingers moving apart stretch the shape instead of squishing it.
        if(now>g.pinch*1.25&&g.mode!=='spread'){g.mode='spread';renderer?.press(null,false);move('stretch','reflex');bedStart('spread');g.heard=sound('squish');return;}
        if(g.mode==='spread'){bed.level(Math.min(1,(now-g.pinch)/Math.max(60,g.pinch)));return;}
        renderer?.press(g.dir,true,Math.max(0.2,Math.min(1,(g.pinch-now)/Math.max(40,g.pinch)*2)));bed.level(Math.min(1,(g.pinch-now)/Math.max(40,g.pinch)*2));return;
      }
      g.moved+=Math.hypot(e.clientX-g.x,e.clientY-g.y);g.x=e.clientX;g.y=e.clientY;
      g.pts.push({x:e.clientX,y:e.clientY,t:clock()});if(g.pts.length>400)g.pts.splice(1,1);
      const dir=renderer?.hit(e.clientX,e.clientY)||g.dir;
      if(g.mode==='hold'||g.mode==='scritch'){
        // Resting still is a hold; pushing down from there squishes it flat; small circles in place are scritches.
        // Phones don't report how hard a finger presses, so a squish is a clear gesture, not pressure:
        // a deliberate slide down. A firm, still hold that rolls or drifts a little stays a hold.
        const down=e.clientY-g.holdY,side=Math.abs(e.clientX-g.holdX),need=clock()-g.since>2000?64:44;
        if(g.mode==='hold'&&down>need&&side<down*0.7){g.mode='squish';clearInterval(humTimer);clearInterval(buzzTimer);renderer?.lean(null,false);g.heard=sound('squish');bedStart('squish');}
        else{
          const step=g.pts.length>1?Math.hypot(e.clientX-g.pts.at(-2).x,e.clientY-g.pts.at(-2).y):0;
          // Scritches need real rubbing in the last second and a half, so a resting finger's tiny jitter never adds up.
          const now=clock();if(step>=1.5&&Math.hypot(e.clientX-g.holdX,e.clientY-g.holdY)<45)g.rubs=(g.rubs||[]).concat([[now,step]]);
          g.rubs=(g.rubs||[]).filter(r=>now-r[0]<1500);g.rub=g.rubs.reduce((t,r)=>t+r[1],0);
          if(g.mode==='hold'&&g.rub>90){g.mode='scritch';clearInterval(humTimer);bedStart('scritch');buzz('purr');g.heard=sound('pet');}
          if(g.mode==='scritch'){const now=clock();bed.level(Math.min(1,step/12));if(now-lastPurr>1400){lastPurr=now;g.heard=sound('pet');}}
          return;
        }
      }
      if(g.mode==='squish'){const lv=Math.max(0.3,Math.min(1,(e.clientY-(g.holdY??g.y))/90));renderer?.press(dir,true,lv);bed.level(lv);return;}
      if(g.moved>=14){
        clearTimeout(holdTimer);g.dir=dir;renderer?.stroke(dir);
        if(!g.purring){g.purring=true;bedStart('pet');}
        const last=g.pts.at(-2),speed=last?Math.hypot(e.clientX-last.x,e.clientY-last.y)/Math.max(8,g.pts.at(-1).t-last.t):0;bed.level(Math.min(1,speed/1.2));
        // A circle traced in a stroke makes the shape turn with it, now and then.
        if(g.pts.length>24&&!g.swirled&&strokeShape(g.pts.slice(-30))==='circle'){g.swirled=true;move('spin','reflex');}
        const now=clock();if(now-lastPurr>900){lastPurr=now;g.petted=true;g.heard=sound('pet');}
        // Ticklish: a quick back-and-forth makes them dodge, once a touch, at most every few seconds.
        if(ticklish&&!g.dodged&&now-lastDodge>3500&&isTickle(g.pts,c.getBoundingClientRect?.().width||300)){g.dodged=true;lastDodge=now;move('dodge','reflex');}
      }
    });
    c.addEventListener('pointerup',e=>end(e,false));
    c.addEventListener('pointercancel',e=>end(e,true));
    c.addEventListener('contextmenu',e=>e.preventDefault?.());
  }
  // Draws the panel into the page. ask() runs a direct check-in through the chat's own provider path.
  function draw(parent,{ask,busy=false,canAsk=false,onChange=()=>{}}){
    const box=node(parent,'section','');box.className='amoeba';
    if(!canvas&&typeof document!=='undefined'&&document.createElement){
      const c=document.createElement('canvas');
      if(typeof c.getContext==='function'){
        canvas=c;canvas.className='amoeba-view';
        canvas.setAttribute('role','img');
        try{renderer=createAmoeba(canvas,shown().visual,{reducedMotion:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches});}catch{renderer=null;}
        if(renderer)wireTouch(canvas);
      }
    }
    const look=shown();
    if(canvas&&renderer){box.append?.(canvas);canvas.setAttribute('aria-label',shortName+' amoeba · '+describeVisual(look.visual));renderer.quality(debug?'inspect':'idle');}
    const self=resident.lanes.self;
    const caption=consent.share==='private'&&!debug?shortName+' is keeping this private right now.':
      [shortName,(consent.share==='label'||consent.share==='full'||debug)&&self?.label?(self.labels?.length>1?self.labels.map(l=>'“'+l+'”').join(' + '):'“'+self.label+'”'):'',(consent.share==='full'||debug)&&self?.report?self.report:''].filter(Boolean).join(' · ');
    node(box,'p',caption).className='amoeba-caption';
    if(canvas&&renderer)node(box,'small','Tap · stroke · hold · rub in place · pinch or spread').className='amoeba-touch-hint';
    if(!renderer)node(box,'small','Looks '+describeVisual(look.visual)+'.');
    // Everyday states, in the resident's own words, with the current one ringed.
    // Names show only when the resident shares labels; otherwise just their colours.
    if(consent.share!=='private'||debug){
      const states=palette(resident);
      if(states.length){
        const named=consent.share==='label'||consent.share==='full'||debug;
        const row=node(box,'div','');row.className='palette';
        row.setAttribute('aria-label',shortName+'’s states');
        for(const st of states){
          const chip=node(row,'span','');
          chip.className='chip'+(st.current?' now':'')+(st.today?' today':'');
          const dot=node(chip,'i','');
          dot.style?.setProperty?.('--a','hsl('+Math.round(st.visual.hue*360)+' 70% 58%)');
          dot.style?.setProperty?.('--b','hsl('+Math.round(st.visual.hue2*360)+' 70% 58%)');
          dot.style?.setProperty?.('--glow',String(st.visual.light));
          if(st.visual.roughness>0.55)dot.className='spiky';
          else if((st.visual.reach||0)>0.55)dot.className='reaching';
          node(chip,'span',named?st.label:hueName(st.visual.hue));
          if(st.current)chip.setAttribute('aria-current','true');
        }
        node(box,'small',named?'Ringed: how '+shortName+' feels now, up to three at once. Bright: named today.':'Ringed: now. '+shortName+' shares colours, not names.');
      }
    }
    if(body){
      const fold=node(box,'details','');fold.className='body-readings';
      let r=null;try{r=body.read();}catch{}
      const moving=body.on()&&r?.layer.parts.length;
      node(fold,'summary','Body · readings from '+shortName+'’s world'+(moving?' · moving the shape':''));
      node(fold,'small','Measured by this page itself, with no model call and no tokens. They move only size, grain, wobble, pulse and turn. Colour, glow and spikes stay '+shortName+'’s own. They are never put in '+shortName+'’s prompt as feelings; '+shortName+' can read them as facts when they want.');
      if(r){
        const list=node(fold,'ul','');
        for(const line of r.lines)node(list,'li',line);
        if(body.on()&&r.layer.parts.length)node(fold,'p','Now: '+r.layer.parts.join('; ')+'.');
        const split=disagreement(r.readings,resident.lanes.self,resident.state,shortName);
        if(split)node(fold,'p',split).setAttribute('role','status');
      }
      const l=node(fold,'label','');const tick=node(l,'input','');tick.type='checkbox';if(tick.style)tick.style.width='auto';
      tick.checked=body.on();node(l,'span',' Let the readings move the shape');
      tick.onchange=()=>{body.set(tick.checked);refresh();onChange();};
    }
    if(note)node(box,'small',note);
    const status=node(box,'small','');status.setAttribute('role','status');
    if(canAsk&&ask)node(box,'button','Ask '+shortName+' to check in',async()=>{
      if(busy)return;
      status.textContent='Sending the small check-in packet…';
      try{const r=await ask();status.textContent=r?shortName+' checked in'+(r.label?' · '+r.label:'')+'.':shortName+' did not return a state. Nothing changed.';onChange();}
      catch(e){status.textContent=e.message;}
    });
    const index=node(box,'details','');
    node(index,'summary','Reader’s index');
    for(const part of readerIndex(resident,consent,{name:shortName,debug})){
      node(index,'strong',part.title);
      const list=node(index,'ul','');
      for(const line of part.lines)node(list,'li',line);
    }
    const tools=node(box,'details','');
    node(tools,'summary','Amoeba settings · budget · debug');
    node(tools,'small','Animation runs on this device and costs nothing. Only check-ins and chat replies use the model.');
    {
      const l=node(tools,'label','');const tick=node(l,'input','');tick.type='checkbox';if(tick.style)tick.style.width='auto';
      tick.checked=soundOn();node(l,'span',' Sounds when touched');
      tick.onchange=()=>{try{storage().setItem(soundSlot,tick.checked?'on':'off');}catch{}};
      {const bl=node(tools,'label','');const bb=node(bl,'input','');bb.type='checkbox';if(bb.style)bb.style.width='auto';bb.checked=(()=>{try{return storage().getItem(buzzSlot)!=='off';}catch{return true;}})();node(bl,'span',' A soft buzz while held (phones that can vibrate)');bb.onchange=()=>{try{storage().setItem(buzzSlot,bb.checked?'on':'off');}catch{}};}
      node(tools,'small','Tap to poke. Stroke to pet: the shape, speed and place of each stroke reach '+shortName+'. Rest a finger still to hold them: the shape leans into it, glows with a slow heartbeat under your finger, and warms the longer you stay. To squish, hold and then slide your finger clearly down, or pinch with two fingers (a firm, still hold stays a hold); spread two fingers apart to stretch. Rub small circles in place for scritches, tap a few times quickly for a drum, or trace a circle while petting. Holding, petting, scritching and squishing keep humming or purring until you let go. '+shortName+' hears about it with your next message, and a touch fades over about a minute.');
      // Their body: reflexes and habit moves. Theirs to change from a reply; their person can see and switch them here.
      const bbox=node(tools,'details','');
      node(bbox,'summary',shortName+'’s body · '+(ticklish?'ticklish':'not ticklish')+(wander?' · moves on their own':''));
      node(bbox,'small',shortName+' can move the shape from a reply: bounce, wiggle, scoot, dodge, lean, spin, shiver, stretch.');
      const check=(text,value,apply)=>{const l=node(bbox,'label','');const t=node(l,'input','');t.type='checkbox';if(t.style)t.style.width='auto';t.checked=value;node(l,'span',' '+text);t.onchange=()=>{apply(t.checked);save();onChange();};};
      check('Ticklish: a quick back-and-forth stroke makes '+shortName+' dodge',ticklish,v=>{ticklish=v;});
      check('Let '+shortName+' move on their own now and then',wander,v=>{wander=v;scheduleWander();});
      {
        const l=node(bbox,'label','About every … minutes');const i=node(l,'input','');i.type='number';i.min='1';i.max='120';i.value=String(wanderEvery);
        i.onchange=()=>{wanderEvery=Math.min(120,Math.max(1,Number(i.value)||6));save();scheduleWander();};
      }
      node(bbox,'small','On their own, the shape makes one of '+shortName+'’s habit moves ('+(habit.length?habit.join(', '):'wiggle, bounce, stretch')+'), picked to fit how they feel. It runs on this device with no model call, so it costs nothing. '+shortName+' can change the habit moves from a reply. Off unless you switch it on.');
      const tryRow=node(bbox,'div','');
      for(const name of Object.keys(MOVES))node(tryRow,'button',name,()=>{renderer?.move?.(name);});
      // Their voice: tucked away here, never on the living view.
      const vbox=node(tools,'details','');vbox.className='voice-motor';
      node(vbox,'summary',shortName+'’s voice · '+(voiceSilent?'chose silence':voiceKind==='chimes'?'chimes':voiceKind==='sea'?'sea voice':'creature voice'));
      node(vbox,'small',shortName+' can tune this from any reply, and choose silence. You can try it and move the sliders too. Each feeling is one row of numbers.');
      const pick=node(vbox,'label','Voice');const sel=node(pick,'select','');
      for(const [v,l] of [['creature','Creature voice: chirps, coos and trills'],['sea','Sea voice: clicks, whistles and soft calls, like orcas and dolphins'],['chimes','Chimes']]){const o=node(sel,'option',l);o.value=v;if(v===voiceKind)o.selected=true;}
      sel.onchange=()=>{voiceKind=['chimes','sea'].includes(sel.value)?sel.value:'creature';save();onChange();};
      if(voiceSilent)node(vbox,'p',shortName+' has asked for silence, so touch makes no sound until '+shortName+' says [[voice: on]].');
      const tryVoice=(mood,kind)=>{
        if(voiceKind==='chimes'){(tryVoice.v||(tryVoice.v=createVoice())).play(soundFor(kind,DEFAULT_TABLE[mood]?mood:'calm'),0.8);return;}
        const m=active();m.setState(mood,1,resident.state);m.wake();(tryVoice.v||(tryVoice.v=createVoice())).play(m.say({kind}),0.8);m.silence();
      };
      for(const mood of Object.keys(active().table)){
        const row=node(vbox,'details','');node(row,'summary',mood);
        const buttons=node(row,'div','');
        for(const kind of ['poke','pet','squish'])node(buttons,'button','Play '+kind,()=>tryVoice(mood,kind));
        if(voiceKind!=='chimes'){
          const values=active().row(mood);
          for(const [key,spec] of Object.entries(VOICE_SPEC)){
            const l=node(row,'label',spec.label+' · '+values[key]);const r=node(l,'input','');
            r.type='range';r.min=String(spec.min);r.max=String(spec.max);r.step=String(spec.step);r.value=String(values[key]);r.title=spec.help;
            r.onchange=()=>{active().setParam(mood,key,Number(r.value));if(l.firstChild?.nodeType===3)l.firstChild.textContent=spec.label+' · '+r.value;save();};
          }
          node(row,'button','Reset '+mood,()=>{active().reset(mood);save();onChange();});
        }
      }
    }
    node(tools,'button',debug?'Leave debug view':'Debug view · show lanes',()=>{debug=!debug;refresh();onChange();});
    const b=resident.budget;
    const num=(label,value,apply)=>{
      const l=node(tools,'label',label);const i=node(l,'input','');i.type='number';i.value=String(value);
      i.onchange=()=>{apply(Number(i.value));save();refresh();};
      return i;
    };
    num('Automatic check-in every … minutes (0 = off)',b.autoEvery,v=>setBudget(resident,{autoEvery:v}));
    num('Shortest gap between automatic check-ins (minutes)',Math.round(b.minIntervalSec/60),v=>setBudget(resident,{minIntervalSec:v*60}));
    num('Automatic token limit per hour',b.hourlyTokens,v=>setBudget(resident,{hourlyTokens:v}));
    num('Automatic token limit per day',b.dailyTokens,v=>setBudget(resident,{dailyTokens:v}));
    node(tools,'small','Automatic check-ins are off unless you set a number above. They send only the small state packet, through the scrub, with no preview, while this page is open and unlocked. They stop at the limits. Your own messages are never blocked, but they count.');
    const gate=canCall(resident,{trigger:'auto'});
    node(tools,'p','Used · '+gate.hour+' tokens this hour · '+gate.day+' today');
    const calls=resident.calls.slice(-8).reverse();
    if(calls.length){
      node(tools,'strong','Recent model calls');
      const list=node(tools,'ul','');
      for(const c of calls)node(list,'li',new Date(c.at).toLocaleString()+' · '+c.trigger+' · '+(c.model||'model')+' · '+(c.input||0)+' in / '+(c.output||0)+' out'+(c.cost!==null&&c.cost!==undefined?' · $'+c.cost.toFixed(4):'')+(c.action?' · '+c.action:''));
    }
    node(tools,'button','Download '+shortName+'’s dialect',()=>download('amoeba-dialect.json',exportDialect(resident)));
    const label=node(tools,'label','Restore a dialect file');
    const file=node(label,'input','');file.type='file';file.accept='.json,application/json';
    file.onchange=async()=>{
      const f=file.files?.[0];if(file.value!==undefined)file.value='';
      if(!f)return;
      try{status.textContent='Restored '+importDialect(resident,JSON.parse(await f.text()))+' examples.';await save();refresh();onChange();}
      catch{status.textContent='That is not a dialect file.';}
    };
    if(debug){
      const lanes=node(tools,'pre','');
      lanes.textContent=JSON.stringify({
        self_report:resident.lanes.self,
        telemetry:Object.fromEntries(Object.entries(resident.lanes.telemetry).filter(([k])=>k!=='events')),
        inference:resident.lanes.inference,
        mismatch:mismatches(resident),
        state:Object.fromEntries([...DIMENSIONS.map(d=>[d,round(resident.state[d])]),['focus',resident.state.focus],['goal',resident.state.goal]]),
        consent,
        look:{source:look.source,basis:look.basis,visual:Object.fromEntries(CHANNELS.map(c=>[c,round(look.visual[c])]))},
        examples:resident.calibration.length
      },null,2);
    }
    // At the very bottom, small and folded: the feelings history.
    // History: their feelings with their colours, touches and moves, newest first.
    {
      const named=consent.share==='label'||consent.share==='full'||debug;
      const entries=consent.share==='private'&&!debug?historyEntries({log}).filter(e=>e.type==='touch'):historyEntries({history:resident.history,log},{named});
      const fold=node(box,'details','');fold.className='amoeba-history';
      node(fold,'summary','Feelings history'+(entries.length?' · '+entries.length:''));
      if(!entries.length)node(fold,'small','Nothing yet. Feelings, touches and moves show here as they happen.');
      const icon={feel:'',new:'✦',touch:'🫧',move:'〰'};
      for(const d of byDay(entries)){
        node(fold,'strong',d.day);
        const list=node(fold,'ul','');
        for(const e of d.entries){
          const li=node(list,'li','');
          if(e.type==='feel'){const dot=node(li,'i','');dot.className='hist-dot';dot.style?.setProperty?.('--a',e.a);dot.style?.setProperty?.('--b',e.b);}
          else node(li,'span',icon[e.type]+' ');
          const tm=node(li,'time',new Date(e.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));tm.setAttribute?.('datetime',e.at);node(li,'span',' · '+e.text);
        }
      }
    }
    return box;
  }
  return {load,save,clear,draw,split,fromReply,move,history:()=>historyEntries({history:resident.history,log}),visitorWrote,replied,failed,systemAddon,checkIn,autoDue,refresh,bodyState,
    get resident(){return resident;},get consent(){return consent;},learn:(l,v)=>{learn(resident,{label:l,visual:v});save();}};
}
