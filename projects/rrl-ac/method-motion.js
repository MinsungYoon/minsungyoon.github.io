/* Paper-aligned method schematics; not measured training trajectories.
 * Dependency-free SVG; file://, offline bundles, and reduced motion supported.
 */
(()=>{
 'use strict';
 const root=document.getElementById('method-explorer');if(!root)return;
 const chunkSvg=document.getElementById('chunk-canvas'),svg=document.getElementById('method-canvas'),system=document.getElementById('system-canvas');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const range=document.getElementById('motion-progress'),play=document.getElementById('motion-play');
 const systemPlay=document.getElementById('system-play'),tabs=[...root.querySelectorAll('[role=tab]')];
 const scenes={
  critic:['In-sample targets · Critic regularization','Learn from data. Limit overestimation.','TD targets fit recorded actions. Critic regularization limits policy-action Q relative to recorded-action Q.','TD target: R + Γ Vboot(x′)',''],
  ensemble:['Randomized priors · Pessimistic guidance','Regularize actor updates with critic disagreement.','Fixed randomized priors preserve Q diversity where data are scarce. The actor trades off mean Q against critic disagreement, reducing incentives to exploit optimistic estimates.','Actor score: μQ − ρσQ',''],
  anchor:['Action-space regularization','Allow improvement. Control policy deviation.','Residual anchoring penalizes action-space displacement from the base chunk. Its strength β increases above the smoothed mean-displacement budget ε and decreases below it.','Actor loss: −E[Qact] + β D','']
 };
 const equations=Object.fromEntries([...document.querySelectorAll('template[data-method-equation]')].map(t=>[t.dataset.methodEquation,t.innerHTML]));
 const chunkSymbols=Object.fromEntries([...document.querySelectorAll('template[data-chunk-symbol]')].map(t=>{const s=t.content.querySelector('svg');return [t.dataset.chunkSymbol,{body:s.innerHTML,viewBox:s.getAttribute('viewBox'),aspect:s.viewBox.baseVal.width/s.viewBox.baseVal.height}]}));
 const chunkSymbol=(key,x,y,size=32)=>{const s=chunkSymbols[key],[,,w,h]=s.viewBox.split(' ').map(Number),scale=size/10;return `<svg x="${x}" y="${y}" width="${w*scale}" height="${h*scale}" viewBox="${s.viewBox}" fill="currentColor" style="color:var(--ink)">${s.body}</svg>`};
 const durationMs={critic:9000,ensemble:10000,anchor:11000};
 let scene='critic',p=reduced.matches?1:0,playing=!reduced.matches,visible=false,systemVisible=false,systemPlaying=!reduced.matches,systemPhase=.3,systemClock=3000;
 let raf=0,last=0,paint=0;
 const C={teal:'var(--teal)',tealLight:'var(--teal-light)',muted:'var(--muted)',ink:'var(--ink)',line:'var(--line)',soft:'var(--soft)',paper:'var(--paper)',bc:'var(--bc)',purple:'var(--purple)',gold:'var(--gold)'};
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
 const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;');
 const text=(x,y,s,cls='',anchor='start',fill='')=>`<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}"${fill?` style="fill:${fill}"`:''}>${escape(s)}</text>`;
 const line=(x1,y1,x2,y2,color=C.line,width=1,dash='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"${dash?` stroke-dasharray="${dash}"`:''}/>`;
 const circle=(x,y,r,color,fill=C.paper)=>`<circle cx="${x}" cy="${y}" r="${r}" stroke="${color}" stroke-width="1.8" fill="${fill}"/>`;
 const rect=(x,y,w,h,fill,stroke='none',r=5)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
 const path=(points,color,width=2,dash='',opacity=1)=>points.length?`<path d="${points.map((a,i)=>(i?'L':'M')+a.map(v=>v.toFixed(2)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" opacity="${opacity}"${dash?` stroke-dasharray="${dash}"`:''}/>`:'';
 const legend=(x,y,label,color,dash='')=>line(x,y-4,x+20,y-4,color,2,dash)+text(x+28,y,label);
 function axes(w,top=70,bottom=280,xlabel='Action coordinate',ylabel='Q estimate'){
  let s='';for(const f of [0,.5,1])s+=line(38,top+(bottom-top)*f,w-16,top+(bottom-top)*f);
  return s+line(38,bottom,w-16,bottom,C.bc)+(ylabel?text(38,top-14,ylabel,'axis-label'):'')+(xlabel?text((w+22)/2,bottom+34,xlabel,'axis-label','middle'):'');
 }
 const {gaussian,derivative,criticAfter,criticBefore,criticValue,policyRoutes,routeAt,ensembleMean,priorReveal,ensembleSpread,ensembleSD,ENSEMBLE_RHO,ensembleScore,ANCHOR_TARGET,ANCHOR_BASE,ANCHOR_INITIAL,ANCHOR_TARGET_POSITION,anchorDistance,anchorState,anchorFeedbackLabel,episodeSchedule,systemState,chunkValue}=globalThis.RRLACConcept;
 function arrow(x1,y1,x2,y2,col,width=1.6){
  const len=Math.hypot(x2-x1,y2-y1);if(len<1)return '';
  const dx=(x2-x1)/len,dy=(y2-y1)/len;
  return line(x1,y1,x2,y2,col,width)+path([[x2-5*dx-3*dy,y2-5*dy+3*dx],[x2,y2],[x2-5*dx+3*dy,y2-5*dy-3*dx]],col,width);
 }
 function support(w,top,bottom){
  const l=38,r=w-16,split=l+(r-l)*.58,narrow=w<400;
  let s='<g id="support-regions">'+rect(l,top,split-l,bottom-top,'var(--support)','none',0)+rect(split,top,r-split,bottom-top,'var(--unsupported)','none',0);
  s+=line(split,top,split,bottom,C.bc,1,'3 5');
  s+=text((l+split)/2,top+17,narrow?'Data':'Data support','','middle',C.gold)+text((split+r)/2,top+17,narrow?'Outside data':'Outside data support','','middle');
  if(narrow)s+=text((l+split)/2,top+32,'support','','middle',C.gold)+text((split+r)/2,top+32,'support','','middle');
  return s+'</g>';
 }
 function policyCursor(w,x,y,bottom,a,start,q,gradient){
  const px=x(a),sx=x(start),qy=y(q),labelX=clamp(px,76,w-55);
  let s=`<g id="policy-cursor" data-position="${a}" data-gradient="${gradient}" data-objective="${q}">`;
  s+=line(px,qy,px,bottom,C.teal,1.1,'3 4')+circle(px,qy,4.2,C.teal,C.teal);
  if(Math.abs(px-sx)>19)s+=circle(sx,bottom,4,C.bc)+line(sx,bottom,px,bottom,C.teal,1,'3 4');
  const travel=clamp(gradient*42,-36,36);
  if(Math.abs(travel)>2)s+=arrow(px,bottom-18,clamp(px+travel,42,w-20),bottom-18,C.teal);
  s+=circle(px,bottom,5,C.teal,C.teal)+text(labelX,bottom+22,'Policy action','','middle',C.teal);
  return s+'</g>';
 }
 function residual(w){
  const narrow=w<430,rows=10,cols=8;
  const left=44,gap=28,mw=narrow?w-left-8:(w-left-8-2*gap)/3,mh=narrow?64:104;
  const boxes=narrow?[[left,48],[left,202],[left,319]]:[[left,52],[left+mw+gap,52],[left+2*(mw+gap),52]];
  const values=Array.from({length:rows},(_,row)=>Array.from({length:cols},(_,col)=>chunkValue(col,row)));
  const names=['Base action chunk','Residual correction','Refined action chunk'],labelLines=[['Base','action chunk'],['Residual','correction'],['Refined','action chunk']],keys=['base','residual','refined'];let s='';
  for(let k=0;k<3;k++){
   const [bx,by]=boxes[k],cw=mw/cols,ch=mh/rows;
   const titleY=narrow?by-17:20,cx=bx+mw/2;
   s+=`<g class="chunk-heading" data-center="${cx}"><g class="chunk-heading-label">`;
   s+=text(cx,titleY,labelLines[k][0],'axis-label','middle');
   if(!narrow)s+=text(cx,38,labelLines[k][1],'axis-label','middle');
   s+='</g>'+chunkSymbol(['base_chunk','residual_chunk','refined_chunk'][k],cx,titleY-17,narrow?28:w<520?26:32)+'</g>';
   s+=rect(bx-4,by-4,mw+8,mh+8,C.soft,C.line,5);
   s+=`<g id="chunk-${keys[k]}" aria-label="${names[k]}, time steps by action coordinates">`;
   for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const pair=values[row][col],v=k===0?pair.base:k===1?pair.delta:pair.base+pair.delta;
    const opacity=.10+Math.min(1,Math.abs(v))*.88,fill=v>=0?C.teal:C.purple;
    s+=`<rect data-entry="${row}-${col}" data-value="${v.toFixed(9)}" x="${bx+col*cw+1}" y="${by+row*ch+1}" width="${cw-2}" height="${ch-2}" rx="1.3" fill="${fill}" fill-opacity="${opacity}"/>`;
   }
   s+='</g>';
   if(k===0){
    const ay=by+mh+18;
    s+='<g class="chunk-d-axis">'+arrow(bx-4,ay,bx+mw+4,ay,C.bc,1)+text(bx+mw/2,ay+17,'d action coordinates','','middle')+'</g>';
    s+=arrow(bx-18,by-4,bx-18,by+mh+4,C.bc,1);
    s+=`<text x="${bx-28}" y="${by+mh/2}" text-anchor="middle" transform="rotate(-90 ${bx-28} ${by+mh/2})">H time steps</text>`;
   }
  }
  if(narrow){s+=text(13,boxes[1][1]+mh/2+5,'+','math-label','middle')+text(13,boxes[2][1]+mh/2+5,'=','math-label','middle');}
  else{s+=text(boxes[0][0]+mw+gap/2,boxes[0][1]+mh/2+5,'+','math-label','middle')+text(boxes[1][0]+mw+gap/2,boxes[1][1]+mh/2+5,'=','math-label','middle');}
  const ky=narrow?424:219;
  s+='<g class="chunk-legend">'+rect(0,ky-9,8,8,C.purple,'none',1)+text(14,ky,'Negative')+rect(99,ky-9,8,8,C.teal,'none',1)+text(113,ky,'Positive')+'</g>';
  return s;
 }
 function critic(w){
  const l=38,r=w-16,top=112,bottom=282,x=t=>l+(r-l)*t,y=q=>bottom-q*(bottom-top);
  const f=x=>criticValue(x,p);
  let s=support(w,62,bottom)+axes(w,top,bottom,'','');
  s+=text(l,49,'Q estimate','axis-label')+'<g id="method-legend">'+legend(l,20,'Before',C.bc,'5 4')+legend(Math.max(130,w*.55),20,'Updated',C.teal)+'</g>';
  const xs=Array.from({length:121},(_,i)=>i/120);
  s+=path(xs.map(v=>[x(v),y(criticBefore(v))]),C.bc,1.5,'5 4',.65)+path(xs.map(v=>[x(v),y(f(v))]),C.teal,2.8);
  if(y(f(.79))-y(criticBefore(.79))>14)s+=arrow(x(.79),y(criticBefore(.79))+5,x(.79),y(f(.79))-7,C.gold,1.6);
  for(const v of [.14,.23,.34,.43])s+=circle(x(v),y(criticAfter(v)),4,C.purple);
  s+=text(x(.23),bottom-48,'TD targets','','middle',C.purple);
  const a=routeAt(policyRoutes.critic,p);
  s+=policyCursor(w,x,y,bottom,a,.64,f(a),derivative(f,a))+text((l+r)/2,335,'Action coordinate','axis-label','middle');
  return s;
 }
 function ensemble(w){
  const l=38,r=w-16,top=w<420?170:112,bottom=282,x=t=>l+(r-l)*t,y=q=>bottom-q*(bottom-top);
  const mean=ensembleMean,sd=a=>ensembleSpread(a,p),score=a=>ensembleScore(a,p),reveal=priorReveal(p);
  const xs=Array.from({length:121},(_,i)=>i/120),weights=[-1.5,-.9,-.3,.3,.9,1.5];
  let s=support(w,62,bottom)+axes(w,112,bottom,'','');
  const entries=[['Critics',C.bc,''],['Mean Q',C.purple,'4 4'],[w<360?'Actor':'Actor score',C.teal,'']];
  s+='<g id="method-legend">';
  entries.forEach(([label,color,dash],i)=>{
   const lx=l+i*(r-l)/3;
   s+=w<420?line(lx,16,lx+12,16,color,1.8,dash)+`<text x="${lx+18}" y="20" style="font-size:12px">${label}</text>`:legend(lx,20,label,color,dash);
  });
  s+='</g>'+text(l,49,'Q estimate','axis-label');
  const phase=p<.12?'Low critic disagreement':p<.54?'+ Randomized priors':'Pessimistic actor update';
  const compact=w<420,badgeW=compact?Math.min(154,r-l-8):224,badgeH=compact?43:30;
  const badgeX=clamp(x(.39),l+badgeW/2+4,r-badgeW/2-4),badgeY=108;
  const phaseColor=p<.12?C.muted:C.purple;
  s+=`<g id="prior-stage" aria-label="${phase}">`+rect(badgeX-badgeW/2,badgeY,badgeW,badgeH,C.paper,phaseColor,5);
  const phaseLines=compact?(p<.12?['Low critic','disagreement']:p<.54?['+ Randomized','priors']:['Pessimistic','actor update']):[phase];
  phaseLines.forEach((label,i)=>{s+=text(badgeX,badgeY+(phaseLines.length===1?badgeH/2+5:17+i*16),label,'prior-phase','middle',phaseColor)});
  s+='</g>';
  s+=`<g id="ensemble-profiles" data-rho="${ENSEMBLE_RHO}" data-prior="${reveal}" data-spread="${ensembleSD(.8,p)}" data-outer-score="${score(.8)}">`;
  for(const a of weights)s+=path(xs.map(v=>[x(v),y(mean(v)+a*sd(v))]),C.bc,1.2,'',.6);
  s+=path(xs.map(v=>[x(v),y(mean(v))]),C.purple,1.7,'4 4');
  s+=path(xs.map(v=>[x(v),y(score(v))]),C.teal,2.8)+'</g>';
  const px=x(.8),meanY=y(mean(.8)),scoreY=y(score(.8)),gap=scoreY-meanY;
  if(gap>12){
   const lx=Math.min(px+9,r-29);
   s+=`<g id="disagreement-penalty" aria-label="The actor score subtracts rho times ensemble standard deviation from mean Q">`
    +line(px,meanY,px,scoreY,C.purple,1.2,'2 3')
    +line(px-4,meanY,px+4,meanY,C.purple,1.2)+line(px-4,scoreY,px+4,scoreY,C.purple,1.2)
    +`<text x="${lx}" y="${(meanY+scoreY)/2+4}" style="font-size:12px;fill:${C.purple}">ρσ<tspan baseline-shift="sub" style="font-size:9px">Q</tspan></text></g>`;
  }

  // Reveal a fixed prior's contribution before demonstrating policy ascent.
  // The animation stages an explanation, not a training-time prior schedule.
  const a=routeAt(policyRoutes.ensemble,smooth((p-.54)/.46));
  s+=policyCursor(w,x,y,bottom,a,.64,score(a),derivative(score,a))+text((l+r)/2,335,'Action coordinate','axis-label','middle');
  return s;
 }
 function anchorConcept(w){
  const l=38,r=w-16,top=62,bottom=282,x=v=>l+(r-l)*v,y=v=>bottom-v*(bottom-top);
  const state=anchorState(p),{beta,gradient,displacement,mean,ema}=state,base=ANCHOR_BASE,target=base+ANCHOR_TARGET_POSITION,initial=base+ANCHOR_INITIAL;
  // Subtract the slice minimum for drawing only; this constant does not alter
  // the action gradient. Controller feedback uses the full RMS distance.
  const shape=v=>anchorDistance(v-base)-anchorDistance(0);
  const a=base+displacement,penalty=v=>beta*shape(v),xs=Array.from({length:121},(_,i)=>i/120);
  let s='<defs><linearGradient id="anchor-value-gradient" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="var(--teal)" stop-opacity="0"/><stop offset="42%" stop-color="var(--teal)" stop-opacity=".02"/><stop offset="100%" stop-color="var(--teal)" stop-opacity=".18"/></linearGradient></defs>';
  s+=rect(l,top,r-l,bottom-top,'var(--anchor-soft)','none',0)+rect(l,top,r-l,bottom-top,'url(#anchor-value-gradient)','none',0);
  for(const v of [0,.4,.8])s+=line(l,y(v),r,y(v));
  s+=line(l,bottom,r,bottom,C.bc)+text(l,top-14,w<420?'BC penalty':'Residual anchoring penalty','axis-label');
  s+='<g id="method-legend">';
  if(w<350){
   // Keep both legend entries above the axis title on narrow screens.
   [['Initial β','5 4'],['Adaptive β','']].forEach(([label,dash],i)=>{
    const lx=l+i*(r-l)*.52;
    s+=line(lx,16,lx+12,16,C.purple,1.8,dash)+`<text x="${lx+18}" y="20" style="font-size:12px">${label}</text>`;
   });
  }else s+=legend(l,20,'Initial β',C.purple,'5 4')+legend(Math.max(148,w*.55),20,'Adaptive β',C.purple);
  s+='</g>';
  s+=text((l+r)/2,top+25,anchorFeedbackLabel(state),'','middle',C.purple);
  s+=path(xs.map(v=>[x(v),y(.6*shape(v))]),C.purple,1.7,'5 4',.55)+path(xs.map(v=>[x(v),y(penalty(v))]),C.purple,2.8);
  const px=x(a),sx=x(initial),bx=x(base),ex=x(target),bracketY=top+88;
  s+='<g id="anchor-target" aria-label="Illustrative mean-displacement budget epsilon">';
  s+=line(bx,top+48,bx,bottom,C.gold,1,'3 5')+line(ex,top+48,ex,bottom,C.gold,1,'3 5');
  s+=arrow(bx+3,bracketY,ex-3,bracketY,C.gold,1.3)+path([[bx+8,bracketY-3],[bx+3,bracketY],[bx+8,bracketY+3]],C.gold,1.3);
  if(w<420)s+=text((bx+ex)/2,bracketY-25,'Displacement','anchor-target-label','middle',C.gold)+text((bx+ex)/2,bracketY-10,'budget ε','anchor-target-label','middle',C.gold);
  else s+=text((bx+ex)/2,bracketY-12,'Displacement budget ε','anchor-target-label','middle',C.gold);
  s+='</g>';
  s+=line(px,y(penalty(a)),px,bottom,C.teal,1,'3 4');
  s+=`<g id="policy-cursor" data-position="${a}" data-gradient="${gradient}" data-beta="${beta}" data-mean="${mean}" data-ema="${ema}" data-target="${ANCHOR_TARGET}">`+circle(px,y(penalty(a)),4,C.teal,C.teal);
  // A brief trailing segment follows recent motion; the axis arrow is the net
  // policy direction, including value guidance as well as the anchoring force.
  const history=Array.from({length:24},(_,i)=>{const q=Math.max(0,p-.045+i*.045/23);return [x(base+anchorState(q).displacement),bottom]});
  s+=path(history,C.teal,3,'',.22);
  if(Math.abs(sx-px)>19)s+=circle(sx,bottom,3.5,C.bc);
  const direction=Math.sign(gradient),travel=Math.min(43,Math.abs(gradient)*150);
  if(travel>3)s+='<g id="policy-direction">'+arrow(px+direction*9,bottom,clamp(px+direction*(10+travel),l+5,r-5),bottom,C.teal,2)+'</g>';
  s+=circle(px,bottom,5,C.teal,C.teal)+'</g>';
  s+=`<path d="M${bx},${bottom-5}l5,5 -5,5 -5,-5 Z" stroke="${C.purple}" stroke-width="1.8" fill="${C.paper}"/>`;
  s+=text(bx,bottom+23,'BC','','middle',C.purple)+text(px,bottom+23,w<350?'Policy':'Policy action','','middle',C.teal);
  s+=text((l+r)/2,335,'Action space (one coordinate)','axis-label','middle');
  // The horizontal tint describes the illustrative value direction, not a
  // measured Q surface; the vertical axis still measures the BC penalty.
  const compact=w<420,arrowWidth=compact?20:48;
  const guide=`<g id="anchor-value-guidance" aria-label="Higher Q_act →"><text x="${r-arrowWidth-9}" y="49" text-anchor="end" style="font-size:${compact?12:13}px;fill:${C.teal}">Higher <tspan font-style="italic">Q</tspan><tspan baseline-shift="sub" style="font-size:9px">act</tspan></text>`+arrow(r-arrowWidth,45,r-1,45,C.teal,1.6)+'</g>';
  return s+guide;
 }
 const architecture=document.getElementById('architecture-canvas');
 const wideArchitecture=architecture.innerHTML;
 function architectureDraw(){
  const w=architecture.clientWidth;
  if(w>=380){architecture.setAttribute('viewBox','0 0 460 330');architecture.innerHTML=wideArchitecture;return;}
  const node=(x,y,width,height,name,detail,cls)=>`<g class="arch-node ${cls}">${rect(x,y,width,height,C.paper)}${text(x+width/2,y+24,name,'arch-name','middle')}${text(x+width/2,y+44,detail,'arch-detail','middle')}</g>`;
  const sx=w-60,rw=w-102;
  architecture.setAttribute('viewBox',`0 0 ${w} 410`);
  architecture.innerHTML='<title id="architecture-svg-title">Frozen VLA + learned residual corrections</title><desc id="architecture-svg-desc">VLA features and the base action chunk condition the residual actor. Add its correction to the base action chunk. State-value and Q-function critics guide learning only; encoder internals and clipping are omitted.</desc>'+wideArchitecture.slice(wideArchitecture.indexOf('<defs>'),wideArchitecture.indexOf('</defs>')+7)+
   `<g class="arch-route" marker-end="url(#arch-arrow)"><path d="M${w/2} 38V54"/><path d="M${rw/2+12} 112V161"/><path d="M${sx} 112V177"/><path class="arch-correction" d="M${rw+12} 191H${sx-14}"/><path class="arch-correction" d="M${sx} 205V340"/><path class="arch-learning" d="M36 270V221"/></g>`+
   text(w/2,15,'Images · instruction','arch-input','middle')+text(w/2,33,'Robot state','arch-input','middle')+
   node(12,54,w-24,58,'Frozen VLA','VLA features + base action chunk','arch-frozen')+
   node(12,161,rw,60,'Residual actor','Residual correction','arch-residual')+
   node(12,270,rw,58,'Critics','Training only','arch-critics')+
   text(47,244,'Value guidance','arch-guidance')+text(sx+26,130,'Base','arch-detail','middle')+text(sx+26,146,'action','arch-detail','middle')+text(sx+26,162,'chunk','arch-detail','middle')+
   `<g class="arch-sum"><circle cx="${sx}" cy="191" r="14"/><path d="M${sx-7} 191H${sx+7}M${sx} 184V198"/></g>`+
   `<g class="arch-node arch-result">${rect(12,340,w-24,58,C.paper)}${text(w/2,364,'Refined','arch-output','middle')}${text(w/2,384,'action chunk','arch-output','middle')}</g>`;
 }
 function chunkDraw(){
  const w=Math.max(230,chunkSvg.clientWidth),height=w<430?438:234;
  chunkSvg.setAttribute('viewBox',`0 0 ${w} ${height}`);chunkSvg.style.height=height+'px';
  chunkSvg.innerHTML='<desc>Base action chunk + residual correction = refined action chunk</desc>'+residual(w);
  const headings=[...chunkSvg.querySelectorAll('.chunk-heading')].map(g=>({g,label:g.querySelector('.chunk-heading-label'),symbol:g.querySelector('svg')}));
  const gap=13;
  for(const {g,label,symbol} of headings){
   const cx=+g.dataset.center,b=label.getBBox(),labelWidth=b.width,symbolWidth=+symbol.getAttribute('width');
   label.setAttribute('transform',`translate(${-(gap+symbolWidth)/2} 0)`);
   symbol.setAttribute('x',cx+(labelWidth+gap-symbolWidth)/2);
   symbol.setAttribute('y',b.y+b.height/2-(+symbol.getAttribute('height'))/2);
   const bounds=g.getBBox();g.setAttribute('transform',`translate(${cx-bounds.x-bounds.width/2} 0)`);
  }
  const legend=chunkSvg.querySelector('.chunk-legend'),b=legend.getBBox();
  legend.setAttribute('transform',`translate(${w/2-b.x-b.width/2} 0)`);
 }
 function draw(){
  root.dataset.scene=scene;
  const w=Math.max(230,svg.clientWidth),height=350;
  svg.setAttribute('viewBox',`0 0 ${w} ${height}`);svg.style.height=height+'px';
  svg.innerHTML='<title>'+escape(scenes[scene][1])+'</title>'+({critic,ensemble,anchor:anchorConcept}[scene])(w);
  const legend=svg.querySelector('#method-legend'),bounds=legend.getBBox();
  legend.setAttribute('transform',`translate(${(w+22)/2-bounds.x-bounds.width/2} 0)`);
  svg.setAttribute('aria-label',scenes[scene][1]+' '+scenes[scene][2]);
  root.dataset.scene=scene;root.dataset.progress=p.toFixed(4);range.value=Math.round(p*1000);range.style.setProperty('--progress',(p*100)+'%');
  const status=scene==='anchor'?'Value guidance ↔ action-space anchoring':scene==='critic'?(p<.12?'Overestimated Q-values attract the actor':routeAt(policyRoutes.critic,p)>.58?'Regularize policy-action Q · reduce optimism':'More conservative value guidance for the actor'):p<.12?'Little disagreement gives little pessimistic penalty':p<.54?'Prior contribution widens Q disagreement beyond data support':'Higher disagreement reduces the actor score';
  const statusElement=document.getElementById('motion-status');
  if(statusElement.textContent!==status)statusElement.textContent=status;
  range.setAttribute('aria-valuetext',Math.round(p*100)+'% · '+status);
 }
 function sync(){
  play.textContent=playing?'Pause':'Play';play.setAttribute('aria-label',(playing?'Pause':'Play')+' method animation');
  systemPlay.textContent=systemPlaying?'Pause':'Play';systemPlay.setAttribute('aria-label',(systemPlaying?'Pause':'Play')+' system animation');
  root.dataset.playing=String(playing);system.dataset.playing=String(systemPlaying);
 }
 function select(key){
  scene=key;p=reduced.matches?1:0;playing=!reduced.matches;
  tabs.forEach(t=>{const selected=t.dataset.scene===key;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1});
  document.getElementById('method-panel').setAttribute('aria-labelledby','tab-'+key);
  ['kicker','heading','copy','equation','note'].forEach((k,i)=>document.getElementById('scene-'+k).textContent=scenes[key][i]);
  if(equations[key])document.getElementById('scene-equation').innerHTML=equations[key];
  draw();sync();schedule();
 }
 tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>select(tab.dataset.scene));
  tab.addEventListener('keydown',e=>{let next;if(e.key==='ArrowRight')next=(i+1)%tabs.length;else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();tabs[next].focus();select(tabs[next].dataset.scene)});
 });
 play.addEventListener('click',()=>{playing=!playing;if(playing&&p>=1)p=0;sync();draw();schedule()});
 document.getElementById('motion-replay').addEventListener('click',()=>{p=0;playing=true;sync();draw();schedule()});
 range.addEventListener('input',()=>{p=range.value/1000;playing=false;sync();draw()});
 // Event times are explanatory: independent arrivals, one preparation worker,
 // and multiple prepared records per episode. They are not throughput data.
 let routeWidth=0;const systemRouteCache=new Map();
 function systemDraw(){
  const w=Math.max(230,system.clientWidth),wide=w>=880,mid=w>=520&&!wide;
  const h=wide?260:mid?402:580,t=systemPhase,state=systemState(t);
  system.setAttribute('viewBox',`0 0 ${w} ${h}`);system.style.height=h+'px';
  system.parentElement.dataset.layout=wide?'wide':mid?'mid':'narrow';
  Object.assign(system.dataset,{phase:t.toFixed(4),queued:state.waiting.map(e=>e.id).join(','),processing:state.active?.id??'',stored:state.stored.length});
  let nodes='',routes=[],episodeRoutes=[],recordRoute,drainer,replay;
  const addRoute=(points,kind='experience')=>routes.push({points,kind});
  if(routeWidth!==w){systemRouteCache.clear();routeWidth=w;}
  function collection(x,y,cw){
   const compact=cw<290,ih=90,iy=y+42,iw=(cw-64)/2,lx=x+14,rx=x+cw-14-iw;
   nodes+=`<g id="collection-unit" aria-label="Independent actor–collector replicas">`
    +[12,6].map(shift=>`<rect class="replica-stack" x="${x+shift}" y="${y-shift}" width="${cw}" height="164" rx="9" fill="${C.soft}" stroke="${C.bc}" stroke-opacity=".55"/>`).join('')
    +rect(x,y,cw,164,C.soft,C.line,9)
    +text(x+18,y+26,'Parallel collectors','system-group-title','start',C.ink)
    +`<g id="system-collector">`+rect(lx,iy,iw,ih,C.paper,C.line,5)
    +text(lx+iw/2,iy+25,'Collector','system-node-label','middle',C.ink)
    +text(lx+iw/2,iy+46,compact?'Execute':'Execute + record','system-detail','middle')
    +`<g id="system-robot" aria-label="Robot or simulator">`+rect(lx+4,iy+50,iw-8,25,C.soft,'none',3)
    +text(lx+iw/2,iy+66,compact?'Robot / sim':'Robot / simulator','system-detail','middle',C.ink)+`</g></g>`
    +`<g id="system-actor">`+rect(rx,iy,iw,ih,C.paper,C.line,5)
    +text(rx+iw/2,iy+25,compact?'Actor':'Actor server','system-node-label','middle',C.ink)
    +text(rx+iw/2,iy+46,'Frozen VLA','system-detail','middle')
    +text(rx+iw/2,iy+66,'+ residual','system-detail','middle')+`</g>`
    +text(x+cw/2,y+151,'Independent execution','system-detail','middle')+`</g>`;
   addRoute([[lx+iw,iy+34],[rx,iy+34]],'interaction');addRoute([[rx,iy+57],[lx+iw,iy+57]],'interaction');
   const outlet=iy+(wide?58:45);
   return {ports:[[x+cw,outlet],[x+cw+6,outlet-22],[x+cw+12,outlet-44]],weights:[rx+iw/2,iy+ih],weightsTop:[rx+iw/2,iy]};
  }
  function node(id,x,y,nw,title,detail,extra){
   const nh=116;
   if(nw<160){if(id==='drainer'){detail='Precompute';extra='VLA outputs';}}
   nodes+=`<g id="system-${id}">`+rect(x,y,nw,nh,C.paper,C.line,6)
    +text(x+nw/2,y+25,title,'node-title','middle',C.ink)
    +text(x+nw/2,y+46,detail,'system-detail','middle')
    +text(x+nw/2,y+66,extra,'system-detail','middle');
   if(id==='learner'){
    nodes+=`<g id="learner-weights" aria-label="Residual actor weights">`;
    [12,6].forEach(shift=>{nodes+=rect(x+nw/2-13+shift/3,y+79-shift/3,22,22,C.paper,C.purple,2)});
    nodes+=rect(x+nw/2-13,y+79,22,22,C.paper,C.purple,2);
    [0,1,2].forEach(row=>[0,1,2].forEach(col=>{nodes+=`<rect x="${x+nw/2-10+col*6}" y="${y+82+row*6}" width="4" height="4" rx=".7" fill="${C.purple}" opacity="${[.35,.8,.55,.65,.3,.9,.85,.5,.4][row*3+col]}"/>`;}));
    nodes+='</g>';
   }nodes+='</g>';
   return {x,y,w:nw,h:nh,left:[x,y+nh/2],right:[x+nw,y+nh/2],top:[x+nw/2,y],bottom:[x+nw/2,y+nh]};
  }
  let unit,learner;
  if(wide){
   const cw=Math.min(390,w*.36),gap=56,recordGap=72,firstGap=90,nw=(w-cw-firstGap-recordGap-gap-18)/3,ny=70;
   unit=collection(1,28,cw-1);drainer=node('drainer',cw+firstGap,ny,nw,'Drainer','Precompute features','+ base proposals');
   replay=node('replay',cw+firstGap+recordGap+nw,ny,nw,'Replay buffer','Demos + online','Cache + sample');learner=node('learner',cw+firstGap+recordGap+gap+2*nw,ny,nw,'Learner','Regularized','actor–critic');
   episodeRoutes=unit.ports.map(port=>[port,[drainer.x-14,port[1]],[drainer.x-14,drainer.left[1]],drainer.left]);
   recordRoute=[drainer.right,replay.left];addRoute([replay.right,learner.left],'batch');
   addRoute([learner.bottom,[learner.bottom[0],h-24],[unit.weights[0],h-24],unit.weights],'weights');
   nodes+=text((learner.bottom[0]+unit.weights[0])/2,h-36,'Residual weights','system-detail weights-label','middle',C.purple);
   nodes+=text(cw+12+(firstGap-12)/2,ny+8,'Episodes','system-detail episode-label','middle')+text((drainer.right[0]+replay.x-8)/2,ny+43,'Records','system-detail record-label','middle')+text((replay.right[0]+learner.x)/2,ny+43,'Batches','system-detail','middle');
  }else if(mid){
   const cw=390,x=(w-cw)/2,nw=(w-130)/3;unit=collection(x,26,cw);
   drainer=node('drainer',40,256,nw,'Drainer','Precompute features','+ base proposals');replay=node('replay',76+nw,256,nw,'Replay buffer','Demos + online','Cache + sample');learner=node('learner',112+2*nw,256,nw,'Learner','Regularized','actor–critic');
   episodeRoutes=unit.ports.map((port,i)=>[port,[x+cw+22+i*6,port[1]],[x+cw+22+i*6,212+i*10],[drainer.top[0],212+i*10],drainer.top]);
   recordRoute=[drainer.right,replay.left];addRoute([replay.right,learner.left],'batch');
   addRoute([learner.bottom,[learner.bottom[0],h-12],[10,h-12],[10,6],[unit.weightsTop[0],6],unit.weightsTop],'weights');
  }else{
   const cw=w-72,x=35,nw=cw-8,nx=x+4;unit=collection(x,26,cw);
   drainer=node('drainer',nx,226,nw,'Drainer','Precompute features','+ base proposals');replay=node('replay',nx,368,nw,'Replay buffer','Demos + online','Cache + sample');learner=node('learner',nx,510,nw,'Learner','Regularized','actor–critic');
   // Extra vertical room for the learner on narrow screens.
   system.setAttribute('viewBox',`0 0 ${w} 650`);system.style.height='650px';
   episodeRoutes=unit.ports.map((port,i)=>[port,[x+cw+18+i*6,port[1]],[x+cw+18+i*6,202+i*6],[drainer.top[0],202+i*6],drainer.top]);
   recordRoute=[drainer.bottom,replay.top];addRoute([replay.bottom,learner.top],'batch');
   addRoute([learner.bottom,[learner.bottom[0],638],[10,638],[10,6],[unit.weightsTop[0],6],unit.weightsTop],'weights');
  }
  // Logical learner-side enclosure; replay is owned by learner rank zero.
  const gx=replay.x-8,gy=replay.y-8,gw=learner.x+learner.w-gx+8,gh=learner.y+learner.h-gy+8;
  nodes=`<g id="learner-side" aria-label="Learner-side replay and optimization">`+rect(gx,gy,gw,gh,C.paper,C.purple,9)+`</g>`+nodes;
  episodeRoutes.forEach(r=>addRoute(r,'episode'));addRoute(recordRoute,'record');
  // Draw and animate along the same geometry so packets follow the curves.
  function geometry(points,kind=''){
   const key=kind+JSON.stringify(points);if(systemRouteCache.has(key))return systemRouteCache.get(key);
   const fmt=p=>p.map(v=>v.toFixed(2)).join(',');let d='M'+fmt(points[0]);
   if(wide&&kind==='episode'){
    const a=points[0],b=points.at(-1),dx=b[0]-a[0];
    if(Math.abs(a[1]-b[1])<.01)d+=' L'+fmt(b);
    else d+=' C'+fmt([a[0]+dx*.48,a[1]])+' '+fmt([b[0]-dx*.42,b[1]])+' '+fmt(b);
   }else{
    for(let i=1;i<points.length-1;i++){
     const a=points[i-1],b=points[i],c=points[i+1],ab=Math.hypot(b[0]-a[0],b[1]-a[1]),bc=Math.hypot(c[0]-b[0],c[1]-b[1]),r=Math.min(14,ab/2,bc/2);
     if(!r)continue;
     const enter=b.map((v,j)=>v+(a[j]-v)*r/ab),leave=b.map((v,j)=>v+(c[j]-v)*r/bc);
     d+=' L'+fmt(enter)+' Q'+fmt(b)+' '+fmt(leave);
    }d+=' L'+fmt(points.at(-1));
   }
   const element=document.createElementNS('http://www.w3.org/2000/svg','path');element.setAttribute('d',d);
   const length=element.getTotalLength(),value={d,point:t=>{const p=element.getPointAtLength(clamp(t)*length);return [p.x,p.y]}};
   systemRouteCache.set(key,value);return value;
  }
  const bundle=(x,y,cls='experience-bundle',extra='')=>`<g class="${cls}" ${extra} transform="translate(${x} ${y})">`+[-3,0,3].map(shift=>rect(shift-4,-5,6,10,C.paper,C.teal,1)).join('')+`</g>`;
  let links='',packets='';
  routes.forEach(({points:route,kind},i)=>{
   const weight=kind==='weights',local=kind==='interaction',col=weight?C.purple:local?C.bc:C.teal;
   links+=`<g data-route="${kind}"><path d="${geometry(route,kind).d}" fill="none" stroke="${col}" stroke-width="${local?1.2:1.4}" stroke-linecap="round" opacity="${local?.8:.65}"${weight?' stroke-dasharray="5 5"':''}/>`;
   const end=route.at(-1),prev=route.at(-2),length=Math.hypot(end[0]-prev[0],end[1]-prev[1]),dx=(end[0]-prev[0])/length,dy=(end[1]-prev[1])/length;
   links+=path([[end[0]-5*dx-3*dy,end[1]-5*dy+3*dx],end,[end[0]-5*dx+3*dy,end[1]-5*dy-3*dx]],col,1.4)+`</g>`;
   if(weight||local||kind==='batch')for(const offset of weight?[0,.5]:[i*.17]){
    const pt=geometry(route,kind).point((t*(weight?1.4:local?4:6)+offset)%1);
    packets+=weight?rect(pt[0]-3,pt[1]-3,6,6,C.paper,col,1):local?circle(pt[0],pt[1],2,col,col):bundle(...pt,'replay-batch');
   }
  });
  episodeSchedule.filter(e=>t>=e.emit&&t<e.arrival).forEach(e=>{const pt=geometry(episodeRoutes[e.replica],'episode').point((t-e.emit)/.055);packets+=bundle(...pt,'episode-packet',`data-episode="${e.id}" data-replica="${e.replica}"`)});
  // Queue slots and a separate active preparation slot.
  const qx=drainer.x+drainer.w/2-27,qy=drainer.y+90;
  nodes+=`<g id="drainer-queue">`;
  [0,1,2].forEach(j=>{const px=qx-17+j*17;nodes+=rect(px-6,qy-8,12,16,C.soft,C.line,2);const e=state.waiting[j];if(e)nodes+=bundle(px,qy,'queued-episode',`data-episode="${e.id}"`)});
  nodes+=path([[qx+25,qy],[qx+33,qy]],C.bc,1)+rect(qx+37,qy-10,20,20,state.active?C.tealLight:C.soft,state.active?C.teal:C.line,3);
  if(state.active){nodes+=bundle(qx+47,qy,'processing-episode',`data-episode="${state.active.id}"`);nodes+=rect(qx+37,qy+13,20*clamp((t-state.active.start)/.105),2,C.teal);}
  nodes+='</g>';
  const rows=6,cols=3,cellW=Math.min(20,(replay.w-30)/cols),rx=replay.x+replay.w/2-cellW*cols/2,ry=replay.y+76;
  nodes+=`<g id="replay-records" data-count="${state.stored.length}">`;
  for(let j=0;j<18;j++)nodes+=rect(rx+(j%cols)*cellW,ry+Math.floor(j/cols)*5,cellW-3,3,j<state.stored.length?C.teal:C.line,'none',1);
  nodes+='</g>';
  state.records.filter(r=>t>=r.emit&&t<r.arrival).forEach(r=>{const pt=geometry(recordRoute,'record').point((t-r.emit)/.05);packets+=`<g class="prepared-record" data-record="${r.id}">`+rect(pt[0]-3,pt[1]-4,6,8,C.teal,'none',1)+`</g>`;});
  system.innerHTML='<desc>Rounded back cards represent independent replicas. Episodes arrive at different times, wait for preparation, and yield multiple frame records that enter shared replay individually. Residual weights return to actor servers. Timing is illustrative.</desc>'+nodes+links+`<g aria-hidden="true">${packets}</g>`;
 }
 systemPlay.addEventListener('click',()=>{systemPlaying=!systemPlaying;sync();schedule()});
 function active(){return !document.hidden&&((visible&&playing)||(systemVisible&&systemPlaying))}
 function schedule(){if(!raf&&active()){last=0;raf=requestAnimationFrame(tick)}}
 function tick(now){raf=0;if(!active())return;const dt=last?Math.min(60,now-last):0;last=now;if(visible&&playing){p=Math.min(1,p+dt/durationMs[scene]);if(p>=1){playing=false;sync()}}if(systemVisible&&systemPlaying){systemClock=(systemClock+dt)%11500;systemPhase=Math.min(1,systemClock/10000);}if(now-paint>30){if(visible)draw();if(systemVisible)systemDraw();paint=now}if(active())raf=requestAnimationFrame(tick);else if(visible)draw()}
 new IntersectionObserver(entries=>{visible=entries[0].intersectionRatio>=.25;schedule()},{threshold:.25}).observe(svg);
 new IntersectionObserver(entries=>{systemVisible=entries[0].isIntersecting;schedule()},{threshold:.15}).observe(system);
 new ResizeObserver(()=>{draw();systemDraw()}).observe(root);
 new ResizeObserver(systemDraw).observe(system.parentElement);
 new ResizeObserver(chunkDraw).observe(chunkSvg.parentElement);
 document.fonts.ready.then(chunkDraw);
 new ResizeObserver(architectureDraw).observe(architecture.parentElement);
 document.addEventListener('visibilitychange',schedule);
 reduced.addEventListener('change',()=>{if(reduced.matches){playing=false;systemPlaying=false;p=1;sync();draw();systemDraw()}});
 architectureDraw();chunkDraw();draw();systemDraw();sync();schedule();
})();

/* Recorded horizon study; reveal order is presentation, not training time. */
(()=>{
 'use strict';
 const root=document.getElementById('horizon-study');if(!root)return;
 const svg=document.getElementById('horizon-canvas'),range=document.getElementById('horizon-progress'),play=document.getElementById('horizon-play'),status=document.getElementById('horizon-status'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const actionDim=Number(root.dataset.actionDim);
 const rows=JSON.parse(root.dataset.rows),keys=['bc','rlt','rrlac'],labels=['BC','RL Token','RRL-AC'],colors=['var(--bc)','var(--series-8)','var(--teal)'];
 let progress=reduced.matches?1:0,playing=!reduced.matches,visible=false,raf=0,last=0;
 const clamp=x=>Math.min(1,Math.max(0,x));
 const line=(x1,y1,x2,y2,c,width=1,dash='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${width}" ${dash?`stroke-dasharray="${dash}"`:''}/>`;
 const text=(x,y,s,cls='',anchor='middle')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}${s==='RRL-AC'?' method-name':''}">${s}</text>`;
 function marker(x,y,i,c){return i===0?`<path d="M${x},${y-5}l5,5 -5,5 -5,-5Z" fill="var(--paper)" stroke="${c}" stroke-width="1.8"/>`:i===1?`<rect x="${x-4}" y="${y-4}" width="8" height="8" fill="${c}"/>`:`<circle cx="${x}" cy="${y}" r="4.4" fill="${c}"/>`;}
 function ci(k,n){const z=1.959963984540054,p=k/n,den=1+z*z/n,c=(p+z*z/(2*n))/den,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return [100*(c-h),100*(c+h)];}
 function draw(){
  const small=svg.clientWidth<440,W=small?370:640,H=390,left=54,right=W-30,top=78,bottom=303;
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  const x=h=>left+(h-4)/12*(right-left),y=v=>bottom-v/100*(bottom-top),reveal=[1,clamp((progress-.18)/.35),clamp((progress-.62)/.30)];
  const recorded=rows.map(r=>`H=${r.H}, ${r.H*actionDim} dimensions: `+keys.map((key,i)=>`${labels[i]} ${(100*r[key].successes/r[key].episodes).toFixed(1)}%`).join('; ')).join('. ');
  let s='<desc id="horizon-description">Measured success rates with 95 percent Wilson intervals. The horizontal axis varies execution horizon, not time. '+recorded+'.</desc>';
  svg.setAttribute('aria-describedby','horizon-description');
  [0,50,100].forEach(v=>{s+=line(left,y(v),right,y(v),'var(--line)')+text(left-12,y(v)+5,v,'','end')});
  s+=text(left,58,'Success (%)','horizon-axis','start')+line(left,top,left,bottom,'var(--bc)')+line(left,bottom,right,bottom,'var(--bc)');
  rows.forEach(r=>{s+=line(x(r.H),bottom,x(r.H),bottom+5,'var(--bc)')+text(x(r.H),bottom+24,r.H)+text(x(r.H),bottom+43,`${r.H*actionDim}D`,'horizon-dimension')});
  s+=text((left+right)/2,380,'Execution horizon H','horizon-axis');
  keys.forEach((key,i)=>{
   const col=colors[i],start=small?28+i*113:137+i*150;
   s+=`<g opacity="${i===0||reveal[i]>0?1:.35}">`+line(start,20,start+27,20,col,2.4,i===0?'6 4':'')+marker(start+14,20,i,col)+text(start+35,25,labels[i],'horizon-legend','start')+'</g>';
   if(i&&reveal[i]===0)return;
   const pts=rows.map(r=>[x(r.H),y(100*r[key].successes/r[key].episodes)]),cut=left+(right-left)*reveal[i],visiblePoints=[];
   for(let j=0;j<pts.length;j++){
    const pt=pts[j];if(pt[0]<=cut+.0001)visiblePoints.push(pt);
    else {const prev=pts[j-1];if(prev&&cut>prev[0])visiblePoints.push([cut,prev[1]+(pt[1]-prev[1])*(cut-prev[0])/(pt[0]-prev[0])]);break;}
   }
   s+=`<g data-horizon-series="${key}" data-reveal="${reveal[i].toFixed(4)}"><path d="${visiblePoints.map((p,j)=>(j?'L':'M')+p.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2.6" ${i===0?'stroke-dasharray="6 4"':''}/>`;
   rows.forEach((r,j)=>{if(pts[j][0]>cut+.0001)return;const [lo,hi]=ci(r[key].successes,r[key].episodes),cx=pts[j][0];s+=`<g data-h="${r.H}" data-successes="${r[key].successes}" data-trials="${r[key].episodes}"><title>${labels[i]}, H=${r.H}: ${(100*r[key].successes/r[key].episodes).toFixed(1)}% success; 95% interval ${lo.toFixed(1)} to ${hi.toFixed(1)}%.</title><g class="horizon-ci">`+line(cx,y(lo),cx,y(hi),col,1.4)+line(cx-4,y(lo),cx+4,y(lo),col,1.4)+line(cx-4,y(hi),cx+4,y(hi),col,1.4)+'</g>'+marker(...pts[j],i,col)+'</g>'});s+='</g>';
  });
  svg.innerHTML=s;root.dataset.progress=progress.toFixed(4);root.dataset.playing=String(playing);range.value=Math.round(progress*1000);play.textContent=playing?'Pause':'Play';
  const message='RRL-AC improves over BC at every tested horizon. Longer chunks also increase the interval between policy decisions.';
  if(status.textContent!==message)status.innerHTML=message.replace('RRL-AC','<i class="method-name">RRL-AC</i>');
  range.setAttribute('aria-valuetext',Math.round(progress*100)+'% · '+message);
 }
 const active=()=>visible&&playing&&!document.hidden;
 function schedule(){if(active()&&!raf){last=0;raf=requestAnimationFrame(tick)}}
 function tick(now){raf=0;if(!active())return;const dt=last?Math.min(80,now-last):0;last=now;progress=Math.min(1,progress+dt/6000);if(progress===1)playing=false;draw();if(active())raf=requestAnimationFrame(tick)}
 play.addEventListener('click',()=>{playing=!playing;if(playing&&progress===1)progress=0;draw();schedule()});
 document.getElementById('horizon-replay').addEventListener('click',()=>{progress=0;playing=true;draw();schedule()});
 range.addEventListener('input',()=>{progress=range.value/1000;playing=false;draw()});
 new IntersectionObserver(e=>{visible=e[0].isIntersecting;schedule()},{threshold:.3}).observe(root);
 new ResizeObserver(draw).observe(svg.parentElement);
 document.addEventListener('visibilitychange',schedule);
 reduced.addEventListener('change',()=>{if(reduced.matches){playing=false;progress=1;draw()}});
 draw();schedule();
})();
