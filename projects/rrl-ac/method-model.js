/* Shared explanatory model for the homepage and film. Not measured training traces. */
(()=>{
 'use strict';
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
 const gaussian=(x,m,s)=>Math.exp(-(((x-m)/s)**2));
 const derivative=(f,x)=>(f(x+.0001)-f(x-.0001))/.0002;
 const criticAfter=x=>.26+.30*gaussian(x,.32,.24)+.02*gaussian(x,.79,.13);
 const criticBefore=x=>criticAfter(x)+.50*gaussian(x,.79,.16)+.09*Math.sin(x*18)*gaussian(x,.3,.25);
 const criticValue=(a,t)=>{const mix=smooth(t/.45);return criticBefore(a)*(1-mix)+criticAfter(a)*mix};
 const ensembleMean=x=>.33+.22*gaussian(x,.32,.21)+.36*gaussian(x,.8,.15);
 const priorReveal=t=>smooth((t-.12)/.38);
 const ensembleSpread=(x,t=1)=>.01+.02*gaussian(x,.8,.19)+priorReveal(t)*(.005+.18*gaussian(x,.8,.19));
 const ensembleSD=(x,t=1)=>ensembleSpread(x,t)*Math.sqrt(6.3/5);
 const ENSEMBLE_RHO=1.4;
 const ensembleScore=(x,t=1)=>ensembleMean(x)-ENSEMBLE_RHO*ensembleSD(x,t);
 // The schematic cursor follows local gradients, never a teleport to argmax.
 function gradientRoute(f,start,rate=.012,steps=100){
  const points=[start];for(let i=0;i<steps;i++)points.push(clamp(points.at(-1)+rate*derivative(f,points.at(-1)),.04,.96));return points;
 }
 const criticRoute=(()=>{
  const points=[.64],steps=1000;
  // Track ascent on the currently displayed critic throughout fitting: initially
  // outward toward the inflated peak, then inward as that peak is suppressed.
  for(let i=0;i<steps;i++){
   const a=points.at(-1),gradient=derivative(x=>criticValue(x,i/steps),a);
   // Cap visual velocity while preserving the local ascent direction.
   points.push(clamp(a+3*clamp(gradient,-.6,.6)/steps,.04,.96));
  }return points;
 })();
 const policyRoutes={critic:criticRoute,ensemble:gradientRoute(ensembleScore,.64)};
 const routeAt=(points,t)=>{const k=clamp(t)*(points.length-1),i=Math.floor(k);return points[i]+(points[Math.min(i+1,points.length-1)]-points[i])*(k-i)};
 // Illustrative scalar feedback loop; not recorded training data.
 // A two-coordinate RMS slice: one coordinate moves, the orthogonal displacement
 // stays fixed. The curve is a norm, not a squared-distance replacement.
 // All samples share this illustrative slice, so its RMS is also the mean.
 const ANCHOR_TARGET=.35,ANCHOR_BASE=.23,ANCHOR_INITIAL=.57,ANCHOR_ORTHOGONAL=.18;
 const anchorDistance=a=>Math.hypot(a,ANCHOR_ORTHOGONAL)/Math.SQRT2;
 const anchorSlope=a=>a/(2*anchorDistance(a));
 const ANCHOR_TARGET_POSITION=Math.sqrt(2*ANCHOR_TARGET**2-ANCHOR_ORTHOGONAL**2);
 const anchorStates=(()=>{
  const states=[],dt=.004;let displacement=ANCHOR_INITIAL,ema=anchorDistance(displacement),beta=.6;
  for(let i=0;i<=2200;i++){
   const mean=anchorDistance(displacement),gradient=1.335-1.1*displacement-beta*anchorSlope(displacement);
   states.push({displacement,mean,ema,beta,gradient});
   displacement+=dt*gradient;
   ema+=dt*30*(anchorDistance(displacement)-ema);
   beta=clamp(beta+dt*7*(ema-ANCHOR_TARGET),.1,2);
  }return states;
 })();
 function anchorState(t){
  const k=clamp(t)*(anchorStates.length-1),i=Math.floor(k),u=k-i,a=anchorStates[i],b=anchorStates[Math.min(i+1,anchorStates.length-1)];
  const state=Object.fromEntries(Object.keys(a).map(key=>[key,a[key]+(b[key]-a[key])*u]));
  state.mean=anchorDistance(state.displacement);
  state.gradient=1.335-1.1*state.displacement-state.beta*anchorSlope(state.displacement);
  return state;
 }
 function anchorFeedbackLabel(state){
  if(Math.abs(state.ema-ANCHOR_TARGET)<.008)return 'Mean D ≈ ε · balanced updates';
  return state.ema>ANCHOR_TARGET?'Mean D > ε → β increases':'Mean D < ε → β relaxes';
 }
 const episodeSchedule=(()=>{let free=0;return [.02,.10,.15,.40,.46,.69].map((emit,i)=>{const arrival=emit+.055,start=Math.max(arrival,free),end=start+.105;free=end;return {id:i,replica:i%3,emit,arrival,start,end};})})();
 function systemState(t){
  const waiting=episodeSchedule.filter(e=>t>=e.arrival&&t<e.start);
  const active=episodeSchedule.find(e=>t>=e.start&&t<e.end);
  const records=episodeSchedule.flatMap(e=>[.35,.64,.93].map((f,j)=>({id:e.id*3+j,emit:e.start+.105*f,arrival:e.start+.105*f+.05})));
  return {waiting,active,records,stored:records.filter(r=>t>=r.arrival)};
 }

 function chunkValue(row,col){
  const early=[1,-.7,-1,.5,-.45,1,.6,-.8],late=[-.7,-1,.8,.9,1,-.5,-.9,.5];
  return {base:.35*Math.sin(row*.8+col*.65)+.22*Math.cos(col*.6-row*.4),delta:.3*Math.tanh((.29*early[row%8]*gaussian(col,2.2,1.3)+.26*late[row%8]*gaussian(col,6.8,1.8)+.035*Math.sin(row*1.8+col*1.1))/.3)};
 }
 globalThis.RRLACConcept={gaussian,derivative,criticAfter,criticBefore,criticValue,policyRoutes,routeAt,ensembleMean,priorReveal,ensembleSpread,ensembleSD,ENSEMBLE_RHO,ensembleScore,ANCHOR_TARGET,ANCHOR_BASE,ANCHOR_INITIAL,ANCHOR_TARGET_POSITION,anchorDistance,anchorState,anchorFeedbackLabel,episodeSchedule,systemState,chunkValue};
})();
