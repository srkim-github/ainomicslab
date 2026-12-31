/* © 2026 Seung-Rae Kim (Hallym University). All rights reserved. */
"use strict";
const AInomicsModel = (() => {
// A transparent, illustrative model. These coefficients are not estimated from data.
const A = [[.76,.08,.02],[-.06,.82,-.015],[.01,-.015,.91]];
const B = [[-.18,.08],[-.28,.18],[.015,-.22]];
const C = [[.40,.23,-.04],[-.30,-.10,.35],[.08,.06,-.10]];
const PHI = .88;
const GAMMA = [.05,-.04,.04];
const Q_REF = [.45,.30,.25];
const R = [.35,.25];
const HORIZON = 40;
const DEFAULTS = { weights:[25,35,40], oil:20, fx:10, demand:-5, persistence:.70, gain:.8, noise:.08, cost:1, revision:'now', seed:42 };
const BASE = { ...DEFAULTS, weights:[45,30,25], gain:.8, cost:1, revision:'now' };
const mm = (a,b) => a.map(r=>b[0].map((_,j)=>r.reduce((s,v,k)=>s+v*b[k][j],0)));
const tr = a => a[0].map((_,j)=>a.map(r=>r[j]));
const add = (a,b) => a.map((r,i)=>r.map((v,j)=>v+b[i][j]));
const sub = (a,b) => a.map((r,i)=>r.map((v,j)=>v-b[i][j]));
const diag = a => a.map((v,i)=>a.map((_,j)=>i===j?v:0));
const mv = (a,v) => a.map(r=>r.reduce((s,w,i)=>s+w*v[i],0));
const norm = a => Math.sqrt(a.flat().reduce((s,v)=>s+v*v,0));
const inv2 = a => { const d=a[0][0]*a[1][1]-a[0][1]*a[1][0]; if(Math.abs(d)<1e-14) throw Error('Singular Riccati control cost'); return [[a[1][1]/d,-a[0][1]/d],[-a[1][0]/d,a[0][0]/d]]; };
function riccati(weights,cost=1) {
  const Q=diag(weights), RR=diag(R.map(v=>v*cost));
  const AT=tr(A), BT=tr(B);
  let P=Q, iterations=0, K;
  for(;iterations<1000;iterations++) {
    K=mm(mm(inv2(add(RR,mm(mm(BT,P),B))),BT),mm(P,A));
    const next=add(Q,sub(mm(mm(AT,P),A),mm(mm(mm(AT,P),B),K)));
    const delta=norm(sub(next,P)); P=next;
    if(delta<1e-11) break;
  }
  if(iterations===1000) throw Error('Riccati did not converge');
  K=mm(mm(inv2(add(RR,mm(mm(BT,P),B))),BT),mm(P,A));
  const target=add(Q,sub(mm(mm(AT,P),A),mm(mm(mm(AT,P),B),K)));
  return {P,K,iterations:iterations+1,residual:norm(sub(P,target)),F:sub(A,mm(B,K))};
}
const det3=a=>a[0][0]*(a[1][1]*a[2][2]-a[1][2]*a[2][1])-a[0][1]*(a[1][0]*a[2][2]-a[1][2]*a[2][0])+a[0][2]*(a[1][0]*a[2][1]-a[1][1]*a[2][0]);
function spectralRadius(a) {
  const t=a[0][0]+a[1][1]+a[2][2], a2=mm(a,a);
  const c2=(t*t-a2[0][0]-a2[1][1]-a2[2][2])/2;
  const aa=-t, bb=c2, cc=-det3(a), p=bb-aa*aa/3, q=2*aa**3/27-aa*bb/3+cc;
  const disc=q*q/4+p*p*p/27;
  if(disc>1e-16) {
    const u=Math.cbrt(-q/2+Math.sqrt(disc)),v=Math.cbrt(-q/2-Math.sqrt(disc));
    const real=u+v-aa/3, re=-(u+v)/2-aa/3, im=Math.sqrt(3)*(u-v)/2;
    return Math.max(Math.abs(real),Math.hypot(re,im));
  }
  if(Math.abs(p)<1e-14) return Math.abs(-aa/3);
  const r=2*Math.sqrt(-p/3), angle=Math.acos(Math.max(-1,Math.min(1,(3*q/(2*p))*Math.sqrt(-3/p))))/3;
  return Math.max(...[0,1,2].map(k=>Math.abs(r*Math.cos(angle-2*Math.PI*k/3)-aa/3)));
}
function norm2(a) {
  const s=mm(tr(a),a);
  for(let k=0;k<40;k++) {
    let p=0,q=1;
    for(let i=0;i<3;i++) for(let j=i+1;j<3;j++) if(Math.abs(s[i][j])>Math.abs(s[p][q])) {p=i;q=j;}
    if(Math.abs(s[p][q])<1e-14) break;
    const angle=.5*Math.atan2(2*s[p][q],s[q][q]-s[p][p]),c=Math.cos(angle),sn=Math.sin(angle);
    const pp=s[p][p],qq=s[q][q],pq=s[p][q];
    s[p][p]=c*c*pp-2*c*sn*pq+sn*sn*qq;
    s[q][q]=sn*sn*pp+2*c*sn*pq+c*c*qq; s[p][q]=s[q][p]=0;
    for(let i=0;i<3;i++) if(i!==p&&i!==q) {const ip=s[i][p],iq=s[i][q];s[i][p]=s[p][i]=c*ip-sn*iq;s[i][q]=s[q][i]=sn*ip+c*iq;}
  }
  return Math.sqrt(Math.max(...s.map((r,i)=>r[i])));
}
function normalize(raw) { const s=raw.reduce((a,b)=>a+b,0);if(s<=0) throw Error('Weights must be positive'); return raw.map(v=>v/s); }
function mapWeights(base,estimate,gain) {
  const logits=base.map((b,i)=>Math.log(b)+gain*estimate[i]);
  const m=Math.max(...logits),ex=logits.map(v=>Math.exp(v-m)),s=ex.reduce((a,b)=>a+b,0);
  return ex.map(v=>.02+.94*v/s);
}
function normalGenerator(seed) {
  let state=seed>>>0;
  const uni=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return (state+.5)/4294967296;};
  return ()=>Math.sqrt(-2*Math.log(uni()))*Math.cos(2*Math.PI*uni());
}
function simulate(config) {
  const cfg={...DEFAULTS,...config};
  if(cfg.weights.some(v=>!Number.isFinite(v)||v<=0)||cfg.persistence<0||cfg.persistence>=1||cfg.noise<0||cfg.cost<=0) throw Error('Invalid model configuration');
  let x=[0,0,0],z=[0,0,0],estimate=[0,0,0],variance=[.04,.04,.04];
  let weights=normalize(BASE.weights),controller=riccati(weights,cfg.cost);
  const normal=normalGenerator(cfg.seed),rows=[];
  let loss=0,maxState=0,effort=0,maxRho=0,maxNorm=0,maxResidual=0;
  for(let t=0;t<HORIZON;t++) {
    const obsNoise=[normal(),normal(),normal()],processNoise=[normal(),normal(),normal()];
    const y=z.map((v,i)=>v+cfg.noise*obsNoise[i]);
    const medium=t%4===0,review=t%16===0;
    if(medium) {
      const rv=cfg.noise**2;
      estimate=estimate.map((v,i)=>{const kalman=variance[i]/(variance[i]+rv);return v+kalman*(y[i]-v);});
      variance=variance.map(p=>rv===0?0:(p*rv/(p+rv)));
      const delayed=cfg.revision==='later'&&t<16;
      weights=mapWeights(normalize(delayed?BASE.weights:cfg.weights),estimate,delayed?BASE.gain:cfg.gain);
      controller=riccati(weights,cfg.cost);
    }
    const u=mv(controller.K,x).map(v=>-v);
    const shock=t<4?[0,0,0]:[cfg.oil/20,cfg.fx/10,cfg.demand/5].map(v=>v*cfg.persistence**(t-4));
    loss+=x.reduce((s,v,i)=>s+Q_REF[i]*v*v,0)+u.reduce((s,v,i)=>s+R[i]*v*v,0);
    maxState=Math.max(maxState,Math.hypot(...x)); effort+=u.reduce((s,v)=>s+v*v,0);
    const rho=spectralRadius(controller.F),contraction=norm2(controller.F);
    maxRho=Math.max(maxRho,rho);maxNorm=Math.max(maxNorm,contraction);maxResidual=Math.max(maxResidual,controller.residual);
    rows.push({t,x:[...x],z:[...z],y,estimate:[...estimate],variance:[...variance],weights:[...weights],u,shock,medium,review,revised:t===16&&cfg.revision==='later',rho,contraction,K:controller.K,P:controller.P,theta:cfg.revision==='later'&&t<16?'baseline':'selected'});
    const nextX=mv(A,x).map((v,i)=>v+mv(B,u)[i]+mv(C,shock)[i]);
    const nextZ=z.map((v,i)=>PHI*v+GAMMA[i]*x[i]+.02*processNoise[i]);
    estimate=estimate.map((v,i)=>PHI*v+GAMMA[i]*x[i]);
    variance=variance.map(v=>PHI*PHI*v+.02**2);
    x=nextX;z=nextZ;
  }
  return {config:cfg,rows,loss,maxState,effort:Math.sqrt(effort/HORIZON),maxRho,maxNorm,maxResidual};
}
function compare(config,fixedBaseline=null) {
  const selected=simulate(config);
  const reference=fixedBaseline??{...config,weights:BASE.weights,gain:BASE.gain,cost:BASE.cost,revision:'now'};
  const baseline=simulate(reference);
  const improvement=baseline.loss>1e-12?100*(baseline.loss-selected.loss)/baseline.loss:null;
  return {selected,baseline,improvement,mode:fixedBaseline?'fixed':'matched'};
}

return {A,B,C,PHI,GAMMA,Q_REF,R,HORIZON,DEFAULTS,BASE,mm,tr,add,sub,diag,mv,riccati,spectralRadius,norm2,normalize,mapWeights,simulate,compare};
})();
