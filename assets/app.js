/* © 2026 Seung-Rae Kim (Hallym University). All rights reserved. Needs model.js. */
"use strict";
(() => {
const {DEFAULTS,BASE,normalize,compare,A,B,C,GAMMA,PHI,R,Q_REF,HORIZON}=AInomicsModel;
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const fields=['oil','fx','demand','persistence','gain','noise','cost'];
const names=['Price stability','Output stability','Distributional equity'];
// The scenario chosen in the simulator is kept for this browser tab, so that every page shows the same results.
const STORE='ainomics-scenario-v1';
let applied={...DEFAULTS,weights:[...DEFAULTS.weights]},fixed=null,quarter=8;
const validConfig=c=>c&&Array.isArray(c.weights)&&c.weights.length===3&&c.weights.every(v=>Number.isFinite(v)&&v>0)&&fields.every(f=>Number.isFinite(c[f]))&&['now','later'].includes(c.revision);
function loadState(){
  try{
    const v=JSON.parse(sessionStorage.getItem(STORE));
    if(!v||!validConfig(v.applied))return;
    applied={...DEFAULTS,...v.applied};fixed=validConfig(v.fixed)?{...DEFAULTS,...v.fixed}:null;
    if(Number.isInteger(v.quarter)&&v.quarter>=0&&v.quarter<HORIZON)quarter=v.quarter;
  }catch(e){}
}
function saveState(){try{sessionStorage.setItem(STORE,JSON.stringify({applied,fixed,quarter}));}catch(e){}}
loadState();
const page={simulator:!!$('#scenario-form'),loop:!!$('#node-agent'),timescales:!!$('#fast-ticks')};
let result=compare(applied,fixed),stateIndex=0,policyIndex=0,prefIndex=0,node='x',timer=null;
const fmt=(v,d=3)=>Math.abs(v)<.5*10**-d?(0).toFixed(d):v.toFixed(d).replace('-','−');
const signed=(v,d=0)=>(v>0?'+':'')+fmt(v,d);
function readConfig(){return {...DEFAULTS,weights:[0,1,2].map(i=>+$('#weight'+i).value),...Object.fromEntries(fields.map(f=>[f,+$('#'+f).value])),revision:$('#revision').value};}
function setConfig(cfg){[0,1,2].forEach(i=>$('#weight'+i).value=cfg.weights[i]);fields.forEach(f=>$('#'+f).value=cfg[f]);$('#revision').value=cfg.revision;updateControls();}
function toast(message){if(!$('#toast'))return;$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('visible'),2600);}
function updateControls(){
  const cfg=readConfig(),w=normalize(cfg.weights);
  w.forEach((v,i)=>{$('#weight'+i+'-value').textContent=(v*100).toFixed(1)+'%';$('#weight'+i).setAttribute('aria-valuetext',(v*100).toFixed(1)+'% normalized weight');});
  $('#weight-bar').innerHTML=w.map((v,i)=>`<span style="width:${v*100}%;background:var(--${['green','blue','gold'][i]})"></span>`).join('');
  fields.forEach(f=>{$('#'+f+'-value').textContent=['oil','fx','demand'].includes(f)?signed(cfg[f])+'%':cfg[f].toFixed(2);});
  $$('input[type="range"]').forEach(el=>el.style.setProperty('--pct',((+el.value-+el.min)/(+el.max-+el.min)*100)+'%'));
  const dirty=JSON.stringify(cfg)!==JSON.stringify(applied);
  $('#run-status').classList.toggle('pending',dirty);$('#run-status').innerHTML=`<span class="small-dot"></span>${dirty?'Settings changed · run to apply':'Current settings applied'}`;
  $$('[data-weight-preset]').forEach(el=>el.classList.toggle('active',JSON.stringify(el.dataset.weightPreset.split(',').map(Number))===JSON.stringify(cfg.weights)));
  $$('[data-shock-preset]').forEach(el=>el.classList.toggle('active',JSON.stringify(el.dataset.shockPreset.split(',').map(Number))===JSON.stringify([cfg.oil,cfg.fx,cfg.demand])));
}
function run(){
  stopPlay();
  try{applied=readConfig();result=compare(applied,fixed);saveState();renderAll();updateControls();toast('Calculated 40-quarter policy and state paths');}
  catch(e){toast('Calculation could not complete. Please reset the settings.');console.error(e);}
}
function spark(){const v=result.selected.rows.map(r=>r.x[0]);const max=Math.max(.01,...v.map(Math.abs));return `<svg viewBox="0 0 80 24"><path d="${v.map((y,i)=>`${i?'L':'M'}${i/39*80},${20-y/max*16}`).join(' ')}" stroke="#187655" fill="none" stroke-width="1.4"/></svg>`;}

function renderMetrics(){
  const {selected:s,baseline:b,improvement}=result;
  $('#loss-value').classList.toggle('positive',improvement!==null&&improvement>=0);$('#loss-value').classList.toggle('negative',improvement!==null&&improvement<0);
  $('#loss-value').innerHTML=improvement===null?'—':`${signed(improvement,1)}<span class="suffix">%</span>`;
  $('#loss-detail').textContent=improvement===null?'Both paths have zero common loss':`Loss ${fmt(b.loss)} → ${fmt(s.loss)}`;
  $('#loss-spark').innerHTML=spark();$('#peak-value').textContent=fmt(s.maxState,2);$('#peak-detail').textContent=`Baseline ${fmt(b.maxState,2)} · max ‖xₜ‖₂`;
  $('#rho-value').textContent=fmt(s.maxRho);$('#rho-detail').textContent=s.maxRho<1?'Below 1 · fixed-weight diagnostic':'At least 1 · instability warning';
  const w=normalize(b.config.weights).map(v=>(v*100).toFixed(0));
  $('#baseline-note').textContent=fixed?`Pinned baseline: prices ${w[0]}%, output ${w[1]}%, equity ${w[2]}% · shocks also saved`:'Baseline: prices 45%, output 30%, equity 25% · same shocks & noise';
  $('#pin-baseline').hidden=!!fixed;$('#unpin-baseline').hidden=!fixed;
  const changed=normalize(s.config.weights),largest=changed.indexOf(Math.max(...changed));
  let text=improvement===null?'With no shocks and a zero initial state, policy and state paths remain at zero. Preference observations and estimates still evolve.':`Your scenario gives the largest base weight to <strong>${names[largest].toLowerCase()}</strong>. Common evaluation loss is ${Math.abs(improvement).toFixed(1)}% ${improvement>=0?'lower':'higher'} than the baseline. Prioritizing one objective can create trade-offs with others.`;
  if(fixed)text+=' Shocks may differ from the pinned baseline, so this comparison does not isolate the policy effect.';
  if(applied.revision==='later')text+=' Your chosen constitutional rule takes effect in Q17.';
  $('#insight p').innerHTML=text;
}
function chart(id,series,{band=null,observations=null,small=false,label=''}){
  const el=$('#'+id),W=Math.max(260,el.clientWidth),HH=small?170:216,L=38,RR=12,T=14,BT=25,PW=W-L-RR,PH=HH-T-BT;
  const all=series.flatMap(s=>s.values).concat(band?band.flatMap(v=>[v[0],v[1]]):[],observations?observations.filter(v=>v!==null):[],[0]);
  let low=Math.min(...all),high=Math.max(...all);const pad=Math.max((high-low)*.15,.03);low-=pad;high+=pad;
  const xx=t=>L+t/(HORIZON-1)*PW,yy=v=>T+(high-v)/(high-low)*PH;
  const path=v=>v.map((n,i)=>(i?'L':'M')+xx(i).toFixed(2)+','+yy(n).toFixed(2)).join(' ');
  const clip='clip-'+id;
  let content=`<svg viewBox="0 0 ${W} ${HH}" role="img" aria-label="${label}" tabindex="0"><title>${label}. Selected quarter Q${quarter+1}. Use the left and right arrow keys to move between quarters.</title><defs><clipPath id="${clip}"><rect x="${L}" y="${T}" width="${PW}" height="${PH}"/></clipPath></defs>`;
  for(let i=0;i<4;i++){const val=low+(high-low)*i/3,y=yy(val);content+=`<line x1="${L}" x2="${W-RR}" y1="${y}" y2="${y}" stroke="#e5ebe0" stroke-dasharray="3 4"/><text x="${L-8}" y="${y+3}" text-anchor="end">${fmt(val,2)}</text>`;}
  content+=`<line x1="${L}" x2="${W-RR}" y1="${yy(0)}" y2="${yy(0)}" stroke="#c5d1c3" stroke-width="1"/>`;
  for(const t of [0,9,19,29,39])content+=`<text x="${xx(t)}" y="${HH-5}" text-anchor="middle">Q${t+1}</text>`;
  content+=`<g clip-path="url(#${clip})"><rect x="${xx(4)-3}" y="${T}" width="6" height="${PH}" fill="#c9ba93" opacity=".17"/><line x1="${xx(4)}" x2="${xx(4)}" y1="${T}" y2="${T+PH}" stroke="#bca570" stroke-width=".7" stroke-dasharray="3 5"/>`;
  if(band){const lower=band.map(v=>v[0]),upper=band.map(v=>v[1]);let p=path(upper)+' '+lower.map((_,i)=>`L${xx(39-i).toFixed(2)},${yy(lower[39-i]).toFixed(2)}`).join(' ')+' Z';content+=`<path d="${p}" fill="#d4e7cf" opacity=".5"/>`;}
  else {content+=`<path d="${path(series[0].values)} L${xx(39)},${yy(0)} L${xx(0)},${yy(0)} Z" fill="#187655" opacity=".045"/>`;}
  [...series].reverse().forEach(s=>content+=`<path d="${path(s.values)}" fill="none" stroke="${s.color}" stroke-width="${s.dash?1.7:2.2}" ${s.dash?'stroke-dasharray="5 4"':''} stroke-linecap="round" stroke-linejoin="round"/>`);
  if(observations) observations.forEach((v,i)=>{if(v!==null)content+=`<circle cx="${xx(i)}" cy="${yy(v)}" r="2.8" fill="#7e96a7" stroke="white" stroke-width="1"/>`;});
  content+=`<line x1="${xx(quarter)}" x2="${xx(quarter)}" y1="${T}" y2="${T+PH}" stroke="#688575" stroke-width="1" opacity=".65"/>`;
  series.forEach(s=>content+=`<circle cx="${xx(quarter)}" cy="${yy(s.values[quarter])}" r="3.1" fill="${s.color}" stroke="white" stroke-width="1.4"/>`);
  content+=`</g><rect x="${L}" y="${T}" width="${PW}" height="${PH}" fill="transparent" class="chart-hit" style="cursor:crosshair"/></svg>`;
  el.innerHTML=content;
  el.querySelector('.chart-hit').addEventListener('pointerdown',e=>{const rect=el.querySelector('svg').getBoundingClientRect();const t=Math.round((((e.clientX-rect.left)/rect.width*W)-L)/PW*39);setQuarter(Math.max(0,Math.min(39,t)));});
  el.querySelector('svg').addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?39:quarter+(e.key==='ArrowRight'?1:-1);const previous=el.id;setQuarter(Math.max(0,Math.min(39,next)));$('#'+previous+' svg').focus();}});
}

function renderCharts(){
  const s=result.selected.rows,b=result.baseline.rows;
  const stateNames=['Inflation deviation from target','Output deviation from target','Distributional imbalance relative to target'];
  $('#state-chart-label').textContent=stateNames[stateIndex]+' · standardized index';
  $('#state-current').textContent=`Yours ${signed(s[quarter].x[stateIndex],3)} · baseline ${signed(b[quarter].x[stateIndex],3)}`;
  chart('state-chart',[{values:s.map(r=>r.x[stateIndex]),color:'#187655'},{values:b.map(r=>r.x[stateIndex]),color:'#a1aaa0',dash:true}],{label:stateNames[stateIndex]+' — baseline and your scenario'});
  const overlap=s.every((r,i)=>Math.abs(r.x[stateIndex]-b[i].x[stateIndex])<1e-8);
  $('#state-caption').textContent=overlap?'The paths coincide, so their lines overlap. Shocks enter in Q5 and first affect the state in Q6.':'Vertical line: selected quarter. Shocks enter in Q5 and first affect the state in Q6. Click the chart to move through time.';
  $('#policy-label').textContent=policyIndex===0?'+ tightening / − easing · index':'+ transfers / − withdrawal · index';
  $('#policy-current').textContent=`Yours ${signed(s[quarter].u[policyIndex],3)} · baseline ${signed(b[quarter].u[policyIndex],3)}`;
  chart('policy-chart',[{values:s.map(r=>r.u[policyIndex]),color:'#187655'},{values:b.map(r=>r.u[policyIndex]),color:'#a1aaa0',dash:true}],{small:true,label:['Monetary','Fiscal'][policyIndex]+' policy path comparison'});
  chart('preference-chart',[{values:s.map(r=>r.estimate[prefIndex]),color:'#187655'},{values:s.map(r=>r.z[prefIndex]),color:'#b59252',dash:true}],{small:true,band:s.map(r=>[r.estimate[prefIndex]-Math.sqrt(r.variance[prefIndex]),r.estimate[prefIndex]+Math.sqrt(r.variance[prefIndex])]),observations:s.map(r=>r.medium?r.y[prefIndex]:null),label:names[prefIndex]+' — latent preferences and Kalman estimate ±1 standard deviation'});
}

const nodeInfo={
  x:{agent:'SYSTEM STATE',title:'xₜ · Economic & social state',equation:'xₜ₊₁ = Axₜ + Buₜ + Cεₜ',description:'Current inflation, output, and distribution gaps. Policy and external shocks change the state in the next quarter. The model assumes xₜ is fully observed.',labels:['Inflation gap π','Output gap g','Distribution gap d'],get:r=>r.x,next:'The state feeds back into human preferences and informs policy decisions.'},
  z:{agent:'HUMAN PREFERENCE',title:'zₜ · Latent social preferences',equation:'zₜ₊₁ = Φzₜ + Γxₜ + ηₜ',description:'Changes in priorities that cannot be observed directly. Rising inflation, weaker output, and worsening distribution each increase the importance of the corresponding objective through feedback. These preference deviation indices can be negative.',labels:['Price preference deviation','Output preference deviation','Equity preference deviation'],get:r=>r.z,next:'The observation matrix H maps preferences into the noisy signal yₜ.'},
  y:{agent:'NOISY OBSERVATION',title:'yₜ · Observed signals',equation:'yₜ = Hzₜ + vₜ  ;  H = I₃',description:'Synthetic signals combine latent preferences with measurement noise. No real NLP or survey data are connected. Observations are generated every quarter, but the filter assimilates them every four quarters.',labels:['Price observation','Output observation','Equity observation'],get:r=>r.y,next:'Only observations at annual assimilation points enter the AI’s Kalman update.'},
  estimate:{agent:'AI · KALMAN ESTIMATION',title:'ẑₜ · Estimated preferences',equation:'ẑₜ = ẑₜ⁻ + Lₜ(yₜ − Hẑₜ⁻)',description:'AI uses the economic state to predict preferences each quarter and corrects errors with annual observations. The displayed value is that quarter’s prediction or updated estimate after assimilation.',labels:['Price estimate','Output estimate','Equity estimate'],get:r=>r.estimate,next:'The estimate is mapped through the predefined constitutional rule f(·; θ).'},
  w:{agent:'SOCIAL OBJECTIVE',title:'wₜ · Social objective weights',equation:'wₜ = 0.02·1 + 0.94·softmax(log b + γẑₜ)',description:'Constitutional parameters θ consist of base priorities b and feedback sensitivity γ. Each weight is at least 2%, and the weights sum to 100%. They update at annual assimilation points and then remain fixed for four quarters.',labels:names,get:r=>r.weights,next:'Qₜ = diag(wₜ) supplies the state-loss weights in the policy objective.',percent:true},
  u:{agent:'POLICYMAKER · LQR',title:'uₜ · Policy choices',equation:'uₜ = −K(wₜ)xₜ',description:'Policy gains come from the DARE for an infinite-horizon LQR with current weights held fixed. Positive monetary policy means tightening; positive fiscal policy means transfers or support.',labels:['Monetary policy','Fiscal policy'],get:r=>r.u,next:'Through B, policy changes the next quarter’s economic and social state xₜ₊₁.'}
};
function renderNode(){const r=result.selected.rows[quarter],info=nodeInfo[node];$('#node-agent').textContent=info.agent;$('#node-title').textContent=info.title;$('#node-equation').textContent=info.equation;$('#node-description').textContent=info.description;$('#node-next').textContent=info.next;$('#node-quarter').textContent=`Q${quarter+1}`;$('#node-values').innerHTML=info.get(r).map((v,i)=>`<div class="node-value"><span>${info.labels[i]}</span><strong>${info.percent?(100*v).toFixed(1)+'%':signed(v,3)}</strong></div>`).join('');$$('[data-node]').forEach(b=>{b.classList.toggle('active',b.dataset.node===node);b.setAttribute('aria-pressed',b.dataset.node===node?'true':'false');});}

function renderTime(){
  const r=result.selected.rows[quarter];
  if(page.loop)$('#loop-quarter').textContent=`Q${quarter+1} · Your scenario`;
  $('#quarter-label').innerHTML=`Q${quarter+1} <small>Year ${Math.floor(quarter/4)+1}</small>`;
  $('#quarter').value=quarter;$('#quarter').style.setProperty('--pct',quarter/39*100+'%');$('#quarter').setAttribute('aria-valuetext',`Q${quarter+1}, year ${Math.floor(quarter/4)+1}`);
  if(!page.timescales)return;
  [['fast',1],['medium',4],['slow',16]].forEach(([id,period])=>$('#'+id+'-ticks').innerHTML=Array.from({length:40},(_,i)=>`<i class="${i%period===0?'event ':''}${i===quarter?'current':''}" title="Q${i+1}"></i>`).join(''));
  $('#fast-status').textContent=`Q${quarter+1} · Policy responds to the current state`;
  $('#medium-status').textContent=r.medium?`Q${quarter+1} · Assimilate observations + update weights`:`Q${quarter+1} · Predict preferences / retain Q${quarter-quarter%4+1} weights`;
  $('#slow-status').textContent=r.revised?'Q17 · Apply the preselected new constitution':r.review?`Q${quarter+1} · Review point / constitution retained`:`Q${quarter+1} · ${r.theta==='baseline'?'Default':'Selected'} constitution θ held fixed`;
}
function renderScenarioNote(){
  const el=$('#scenario-note');if(!el)return;
  const c=applied,w=normalize(c.weights).map(v=>(v*100).toFixed(0));
  el.textContent=`Prices ${w[0]}%, output ${w[1]}%, equity ${w[2]}% · oil ${signed(c.oil)}%, exchange rate ${signed(c.fx)}%, foreign demand ${signed(c.demand)}%`;
}
function renderAll(){if(page.simulator){renderMetrics();renderCharts();}if(page.loop)renderNode();renderTime();renderScenarioNote();}
function setQuarter(q){quarter=q;saveState();if(page.simulator)renderCharts();if(page.loop)renderNode();renderTime();}
function stopPlay(){if(timer){clearInterval(timer);timer=null;}$('#play').setAttribute('aria-label','Play timeline');$('#play').innerHTML='<svg viewBox="0 0 20 20"><path d="m7 4 9 6-9 6Z"/></svg>';}

const help={
  weights:['How do preferences differ from the constitution?',`<p>The sliders set the policy objective’s <strong>base priorities b</strong>, normalized by their sum. The default comparison baseline assigns 45% to prices, 30% to output, and 25% to equity.</p><div class="formula-block">θ = (b, γ)<br>wₜ = 0.02·1 + 0.94·softmax(log b + γẑₜ)</div><p>Each weight stays at least 2%, and the weights sum to 100%. Actual wₜ can therefore differ slightly from the slider values b. The parameter γ controls sensitivity to preference feedback. With γ = 0, observed preferences do not change the weights.</p><p><strong>wₜ can change even when θ is fixed.</strong> A fixed rule maps the annually updated preference estimates into weights. This computational rule does not establish the legitimacy or fairness of social preference aggregation.</p>`],
  shocks:['Shock size and timing',`<p>Policy in Q5 responds to x₅ before the shock has affected the state. Shock ε₅ first appears in x₆, and policy responds from Q6. The shock then decays according to persistence ρₑ.</p><div class="formula-block">εₜ = [oil/20, fx/10, demand/5]′ · ρₑᵗ⁻⁴  (t ≥ 4)<br>Q = t + 1</div><p>An oil price change of +20%, a USD/KRW change of +10%, and a foreign demand change of +5% each correspond to a shock index of 1. Matrix C transmits these shocks to the standardized state. <strong>These transmission coefficients are illustrative</strong>, not empirically estimated elasticities. A positive exchange rate shock means a weaker Korean won.</p><p>The default comparison uses identical shocks and preference-noise realizations in both scenarios. “Pin current result as baseline” also saves its shocks, so later comparisons can reflect the combined effects of policy and shocks.</p>`],
  loss:['Compare loss using a common benchmark',`<p>Each scenario chooses policy using its own wₜ. However, <strong>both outcomes are evaluated with the same weights</strong>, so changing objective weights alone does not make a scenario appear to have a lower loss.</p><div class="formula-block">Jref = Σₜ₌₀³⁹ [xₜ′Qref xₜ + uₜ′Rref uₜ]<br>Qref = diag(0.45, 0.30, 0.25)<br>Rref = diag(0.35, 0.25)<br>Improvement (%) = 100 · (Jbaseline − Jselected) / Jbaseline</div><p>A positive value means lower common evaluation loss; a negative value means higher loss. When both losses are zero, improvement is undefined. The policy cost slider applies only to <em>R used for policy design</em>; the evaluation matrix Rref stays fixed.</p><p>Peak state deviation is max ‖xₜ‖₂, the magnitude of the normalized state vector—not GDP or interest-rate units. Evaluation covers 40 quarters with discount factor β = 1 and no separate terminal loss. The result does not imply that one preference system is superior for every society.</p>`],
  policy:['Interpreting monetary and fiscal policy',`<p>uₜ = [monetary policy, fiscal policy]′. Positive monetary policy means tightening; negative means easing. Positive fiscal policy means expanded transfers or support; negative means withdrawal.</p><div class="formula-block">uₜ = −Kₜxₜ<br>Kₜ = (R + B′PₜB)⁻¹ B′PₜA<br>Pₜ = Qₜ + A′PₜA − A′PₜB(R+B′PₜB)⁻¹B′PₜA</div><p>When wₜ changes annually, the DARE is solved again with Qₜ = diag(wₜ). Policy uₜ is recalculated every quarter. This is an <strong>LQR with current weights held fixed</strong>, rather than a fully optimal dynamic policy that jointly optimizes endogenous preference changes and long-term constitutional revisions.</p><p>Policy values are indices, not actual interest-rate changes or fiscal expenditure amounts. Instrument constraints, an interest-rate lower bound, government budget constraints, debt accumulation, and implementation delays are omitted.</p>`],
  estimation:['AI estimates preferences from observations',`<p>Latent preferences zₜ respond to the economic state. Observations yₜ are synthetic signals with added noise. State xₜ is fully observed, and the filter treats Γxₜ as a known input.</p><div class="formula-block">ẑₜ⁻ = Φẑₜ₋₁ + Γxₜ₋₁<br>Σₜ⁻ = ΦΣₜ₋₁Φ′ + 0.02² I<br>Lₜ = Σₜ⁻H′(HΣₜ⁻H′ + σᵥ²I)⁻¹<br>ẑₜ = ẑₜ⁻ + Lₜ(yₜ − Hẑₜ⁻)</div><p>Observations are assimilated in Q1, Q5, Q9…; intervening quarters use prediction only. Process and observation noise are independent, zero-mean Gaussian variables, with H = I and Φ = 0.88I. Initial ẑ = 0 and Σ = 0.04I. With σᵥ = 0, observations are exact at assimilation points.</p><p>The chart band shows the estimated z ±1 standard deviation. <strong>It is not a confidence interval for policy effects or model parameter uncertainty.</strong> Random seed 42 makes the experiment reproducible. No real news, NLP, or personal data are connected.</p>`],
  stability:['What the stability numbers cover',`<h3>1. State control with fixed weights</h3><div class="formula-block">Fₜ = A − BK(wₜ)<br>ρ(Fₜ) &lt; 1</div><p>The spectral radius ρ is the largest absolute eigenvalue. The dashboard shows <strong>maxₜ ρ(Fₜ)</strong> across the gains K used along the path. This diagnoses convergence of the shock-free state when w is fixed. The DARE requires (A,B) to be stabilizable, (A,Q½) to be detectable, and R ≻ 0. Here Q ≻ 0, and A itself is stable.</p><h3>2. State paths with changing weights</h3><p>Stability of each individual F does not automatically guarantee stability under arbitrary switching. One can check a common quadratic Lyapunov condition, such as Fₜ′VFₜ − V ≺ 0 with V ≻ 0, for the state matrices used. With V = I, a sufficient condition is ‖Fₜ‖₂ &lt; 1.</p><p>For your selected path, <strong>maxₜ ‖Fₜ‖₂ = <span id="help-norm"></span></strong>. This diagnostic applies only to the state subsystem when that gain sequence K is treated as externally fixed. It does not guarantee stability for every possible preference, constitution, or shock.</p><h3>3. The full Human–AI–Policymaker closed loop</h3><p>The joint-state Jacobian and switching dynamics must be checked separately, including endogenous feedback z → ẑ → w → K → u → x → z, observation update timing, and changes in θ. This requires derivatives of nonlinear f and K(w), estimation delays, and common Lyapunov/LMI conditions or periodic-system analysis.</p><p>The conceptual expression <code>ρ(ΓBKH) &lt; 1</code> cannot serve as a sufficient condition for full-system stability unless the omitted derivatives of the weight mapping and estimation dynamics are specified. The dashboard’s stability measure is different from this reduced expression.</p><p>Maximum DARE residual: <span id="help-residual"></span>. These numbers diagnose the calculation; they do not certify the stability of a real economy.</p>`],
  assumptions:['About this foundational example',`<p><strong>This simulator is one very small, foundational example of AInomics.</strong> The broader research covers AI governance, capital taxation, data value sharing, behavioral models, and sustainability. Those research topics are not all implemented here, and the dashboard does not validate a complete economic or superintelligence governance model.</p><ul><li>This is a <strong>synthetic model illustrating a research framework</strong>, not a DSGE, HANK, or SSM estimate fitted to Korean economic data. A, B, C, Φ, and Γ are fixed illustrative coefficients.</li><li>x = [inflation gap, output gap, distribution gap]′ is fully observed; only z is partially observed. The simulator does not run real NLP inputs, structural estimation of human behavior, AI reinforcement learning, or agent-based modeling (ABM).</li><li>Preference feedback is Γx, and observation is y = z + v. Noise is independent, zero-mean Gaussian, with seed 42. Data manipulation, political representation, and news selection bias are not modeled.</li><li>The constitution θ = (base weights, feedback sensitivity) is chosen in advance. AI does not change it autonomously. Only the “Apply at Q17” experiment includes a mid-path rule change.</li><li>The DARE-based LQR is conditional on current weights held fixed. It does not claim global optimality under endogenous objective changes, and it omits dual control, where policy acts to acquire information.</li><li>The target distribution gap and weight mapping are normative assumptions. The model does not resolve Arrow’s aggregation problem, rights and ethical constraints, democratic legitimacy, strategic behavior, or time inconsistency.</li><li>Policy constraints, debt and budget constraints, parameter uncertainty, nonlinear economic structure, anticipated future shocks, and forward guidance are omitted.</li></ul><p>Simulations run in your browser. Inputs are not sent to external analytics services, and CSV files are downloaded only when you choose. This research simulator is publicly accessible.</p>`],
  equations:['Equations and illustrative coefficients',`<div class="formula-block">xₜ₊₁ = Axₜ + Buₜ + Cεₜ<br>zₜ₊₁ = 0.88zₜ + Γxₜ + ηₜ<br>yₜ = zₜ + vₜ<br>wₜ = 0.02·1 + 0.94·softmax(log b + γẑₜ)<br>uₜ = −K(wₜ)xₜ<br>J(w) = E Σₛ₌₀∞ [xₜ₊ₛ′diag(w)xₜ₊ₛ + uₜ₊ₛ′Ruₜ₊ₛ]</div><p>J(w) is the policy design objective with weights held fixed at each update and shocks assumed to have zero mean. The realized scenario injects the specified shocks. Weights w update annually and are held between updates. Initial x₀ = z₀ = ẑ₀ = 0.</p><pre>A = [[ 0.76,  0.08,  0.02 ],
     [-0.06,  0.82, -0.015],
     [ 0.01, -0.015, 0.91 ]]

B = [[-0.18,  0.08],
     [-0.28,  0.18],
     [ 0.015,-0.22]]

C = [[ 0.40,  0.23, -0.04],
     [-0.30, -0.10,  0.35],
     [ 0.08,  0.06, -0.10]]

Γ = diag(0.05, -0.04, 0.04)
H = I₃, Φ = 0.88 I₃
R = cost × diag(0.35, 0.25)
η ~ N(0, 0.02² I₃), v ~ N(0, noise² I₃)</pre><table><thead><tr><th>Timing</th><th>Calculation</th></tr></thead><tbody><tr><td>Every quarter</td><td>Predict preferences, compute u, transition x and z</td></tr><tr><td>Q1, Q5, Q9…</td><td>Assimilate observations, update w, solve the DARE again</td></tr><tr><td>Q1, Q17, Q33</td><td>Constitutional review points · retain θ except for a chosen Q17 change</td></tr></tbody></table><p>t = 0 corresponds to Q1. Shocks begin at t = 4 (Q5), with the first state response in Q6. All coefficients are illustrative. CSV output follows these same definitions.</p>`],
  sources:['Methodology references',`<p>Policy calculations and preference filtering use the standard LQR and Kalman methods below. The Human–AI–Policymaker structure and illustrative economic coefficients are assumptions of this simulator.</p><ul><li><a href="https://ee363.stanford.edu/archive/lectures.html" target="_blank" rel="noopener noreferrer">Stephen Boyd · Stanford EE363 lecture notes</a><br>References: Infinite horizon LQR, The Kalman filter, and Linear quadratic Lyapunov theory.</li><li><a href="https://proceedings.mlr.press/v119/simchowitz20a/simchowitz20a.pdf" target="_blank" rel="noopener noreferrer">Simchowitz &amp; Foster (2020), Naive Exploration is Optimal for Online LQR</a><br>The DARE for stabilizable systems and the definition of a fixed LQR policy.</li><li><a href="https://arxiv.org/abs/1608.08311" target="_blank" rel="noopener noreferrer">Jungers et al. (2016), A Characterization of Lyapunov Inequalities for Stability of Switched Systems</a><br>Why time-varying and switched systems need separate Lyapunov conditions.</li></ul><p>These references do not empirically validate this simulator’s economic coefficients or normative preference aggregation rule.</p>`]
};
function openHelp(key){const info=help[key]||help.assumptions;$('#help-title').textContent=info[0];$('#help-content').innerHTML=info[1];if($('#help-norm'))$('#help-norm').textContent=fmt(result.selected.maxNorm);if($('#help-residual'))$('#help-residual').textContent=result.selected.maxResidual.toExponential(2);$('#help-dialog').showModal();$('#help-dialog').scrollTop=0;}
function exportCSV(){
  const headers=['scenario','quarter','pi_gap','output_gap','distribution_gap','latent_z_pi','latent_z_g','latent_z_d','observed_y_pi','observed_y_g','observed_y_d','estimated_z_pi','estimated_z_g','estimated_z_d','variance_pi','variance_g','variance_d','weight_pi','weight_g','weight_d','monetary_u','fiscal_u','oil_index','fx_index','demand_index','annual_assimilation','constitution_review','constitution_revised','frozen_rho','contraction_norm','units','seed','baseline_mode','base_pi','base_g','base_d','preference_gain','observation_noise_sd','policy_cost_multiplier','shock_persistence','constitution_revision','oil_percent','fx_percent','demand_percent','common_loss_total'];
  const rows=[...result.baseline.rows.map(r=>['baseline',r,result.baseline]),...result.selected.rows.map(r=>['selected',r,result.selected])].map(([type,r,run])=>[type,r.t+1,...r.x,...r.z,...r.y,...r.estimate,...r.variance,...r.weights,...r.u,...r.shock,+r.medium,+r.review,+r.revised,r.rho,r.contraction,'standardized_index',run.config.seed,result.mode,...normalize(run.config.weights),run.config.gain,run.config.noise,run.config.cost,run.config.persistence,run.config.revision,run.config.oil,run.config.fx,run.config.demand,run.loss].map(v=>typeof v==='number'?v.toPrecision(12):v).join(','));
  const csv='\uFEFF'+headers.join(',')+'\r\n'+rows.join('\r\n');
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.download='ainomics-scenario-comparison.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);toast('Exported 80 rows for the baseline and selected paths to CSV');
}
if(page.simulator){
$('#scenario-form').addEventListener('submit',e=>{e.preventDefault();run();});
$('#scenario-form').addEventListener('input',updateControls);$('#scenario-form').addEventListener('change',updateControls);
$$('[data-weight-preset]').forEach(el=>el.addEventListener('click',()=>{el.dataset.weightPreset.split(',').forEach((v,i)=>$('#weight'+i).value=v);updateControls();}));
$$('[data-shock-preset]').forEach(el=>el.addEventListener('click',()=>{el.dataset.shockPreset.split(',').forEach((v,i)=>$('#'+['oil','fx','demand'][i]).value=v);updateControls();}));
$('#reset').addEventListener('click',()=>{fixed=null;quarter=8;stateIndex=policyIndex=prefIndex=0;setConfig(DEFAULTS);$$('[data-state],[data-policy],[data-pref]').forEach(b=>{const active=(b.dataset.state??b.dataset.policy??b.dataset.pref)==='0';b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});run();toast('Restored initial settings and the default baseline');});
$('#pin-baseline').addEventListener('click',()=>{fixed={...applied,weights:[...applied.weights]};result=compare(applied,fixed);saveState();renderAll();toast('Pinned the current result as baseline · kept in this tab');});
$('#unpin-baseline').addEventListener('click',()=>{fixed=null;result=compare(applied);saveState();renderAll();toast('Restored default baseline weights with the same shocks');});
$('#export').addEventListener('click',exportCSV);
}
$$('[data-state],[data-policy],[data-pref]').forEach(el=>el.addEventListener('click',()=>{const kind=el.dataset.state!==undefined?'state':el.dataset.policy!==undefined?'policy':'pref';if(kind==='state')stateIndex=+el.dataset.state;if(kind==='policy')policyIndex=+el.dataset.policy;if(kind==='pref')prefIndex=+el.dataset.pref;$$('[data-'+kind+']').forEach(b=>{b.classList.toggle('active',b===el);b.setAttribute('aria-selected',b===el?'true':'false');});renderCharts();}));
$$('[data-node]').forEach(el=>el.addEventListener('click',()=>{node=el.dataset.node;renderNode();}));
$$('[data-help]').forEach(el=>el.addEventListener('click',()=>openHelp(el.dataset.help)));
if($('#help-dialog')){
$('#close-help').addEventListener('click',()=>$('#help-dialog').close());$('#close-help-bottom').addEventListener('click',()=>$('#help-dialog').close());
$('#help-dialog').addEventListener('click',e=>{if(e.target===$('#help-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
}
$('#quarter').addEventListener('input',e=>{stopPlay();setQuarter(+e.target.value);});
$('#play').addEventListener('click',()=>{if(timer){stopPlay();return;}if(quarter===39)setQuarter(0);$('#play').setAttribute('aria-label','Pause timeline');$('#play').innerHTML='<svg viewBox="0 0 20 20"><path d="M6 4h3v12H6zm5 0h3v12h-3z"/></svg>';timer=setInterval(()=>{if(quarter>=39){stopPlay();return;}setQuarter(quarter+1);},650);});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(page.simulator)renderCharts();},100);});
window.addEventListener('pagehide',stopPlay);
function start(){if(page.simulator)setConfig(applied);renderAll();}
// Returning with the browser's Back button: pick up changes made on another page.
window.addEventListener('pageshow',e=>{if(e.persisted){loadState();result=compare(applied,fixed);start();}});
start();

})();
