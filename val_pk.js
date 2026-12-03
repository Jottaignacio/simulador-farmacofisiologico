const E=require('./engine.js');E.initCref();
const out=[];
function curve(reg,H,pt,kpMode){ if(kpMode) pt.kpMode=kpMode; return E.simulate(reg,pt,H,true); }
function stats(c,DT,cf){ const C=c.C; let mx=0,j=0; for(let k=0;k<C.length;k++) if(C[k]>mx){mx=C[k];j=k;}
  // t½ terminal: regresión log-lineal en el último 30 % con C > 0
  const n=C.length; const idx=[]; for(let k=j+1;k<n;k++) if(C[k]<mx*0.3&&C[k]>mx*1e-3) idx.push(k);
  const tail=idx.slice(Math.floor(idx.length/2)); let sx=0,sy=0,sxx=0,sxy=0,m=0; for(const k of tail){const x=k*DT,y=Math.log(C[k]);sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;m++;}
  const sl=m>=3?(m*sxy-sx*sy)/(m*sxx-sx*sx):0; const th=sl<0?Math.LN2/-sl:null;
  let auc=0; for(let k=1;k<n;k++) auc+=(C[k]+C[k-1])/2*DT; if(sl<0) auc+=C[n-1]/-sl;
  return {cmax:mx*cf,tmax:j*DT,th,auc:auc*cf}; }
for (const D of E.DRUGS) {
  const inf = ['inf'].includes(D.route) || D.mode==='continua';
  const H = inf ? 24 : Math.min(600, Math.max(48, 6*D.th));
  const it = {id:D.id, dose:D.d, mode: inf?'continua':'unica', tau: D.tau||24, start:0};
  const row={id:D.id,n:D.n,route:D.route,dose:D.d,u:D.u,cu:D.cu,cf:D.cf,F:D.F,ka:D.ka,vd:D.vd,th:D.th,inf};
  for (const mode of ['esc','puro']) {
    const s=curve([it],H,E.healthyPt(70),mode); const c=s.comps.find(c=>c.D.id===D.id)||s.comps[0];
    const st=stats(c,E.DT,c.D.cf!=null?c.D.cf:1);
    row[mode]={...st, css: inf? c.C[c.C.length-1]*(c.D.cf||1):null, thModel:c.thModel, vssModel:c.pb?c.pb.Vss/70:null, vssRR:c.pb&&c.pb.vssRR?c.pb.vssRR:null, src:c.pb?c.pb.src:null};
  }
  out.push(row);
}
// Interacciones (cociente de AUC del sustrato)
function aucOf(reg,id,H){ const s=E.simulate(reg,E.healthyPt(70),H,true); const c=s.comps.find(c=>c.D.id===id&&c.kind==='p'); return stats(c,E.DT,c.D.cf||1).auc; }
const ddi=[
 ['omeprazol','escitalopram','Omeprazol → escitalopram', [{id:'omeprazol',dose:30,mode:'cronica',tau:24,start:0}], {id:'escitalopram',dose:20,mode:'unica',tau:24,start:144}, 500],
 ['fenitoina','midazolam','Fenitoína crónica → midazolam oral', [{id:'fenitoina',dose:300,mode:'cronica',tau:24,start:0,rt:'oral'}], {id:'midazolam',dose:15,mode:'unica',tau:24,start:240,rt:'oral'}, 264],
 ['fenitoina','midazolam','Fenitoína crónica → midazolam EV', [{id:'fenitoina',dose:300,mode:'cronica',tau:24,start:0,rt:'oral'}], {id:'midazolam',dose:3,mode:'unica',tau:24,start:240}, 264],
 ['omeprazol','diazepam','Omeprazol → diazepam', [{id:'omeprazol',dose:40,mode:'cronica',tau:24,start:0}], {id:'diazepam',dose:10,mode:'unica',tau:24,start:168}, 768],
 ['omeprazol','fenitoina','Omeprazol → fenitoína', [{id:'omeprazol',dose:40,mode:'cronica',tau:24,start:0}], {id:'fenitoina',dose:250,mode:'unica',tau:24,start:168,rt:'oral'}, 400],
 ['escitalopram','desipramina','Escitalopram → desipramina', [{id:'escitalopram',dose:20,mode:'cronica',tau:24,start:0}], {id:'desipramina',dose:50,mode:'unica',tau:24,start:480,rt:'oral'}, 640],
 ['fluoxetina','desipramina','Fluoxetina → desipramina', [{id:'fluoxetina',dose:20,mode:'cronica',tau:24,start:0}], {id:'desipramina',dose:50,mode:'unica',tau:24,start:480,rt:'oral'}, 640],
 ['sertralina','desipramina','Sertralina → desipramina', [{id:'sertralina',dose:50,mode:'cronica',tau:24,start:0}], {id:'desipramina',dose:50,mode:'unica',tau:24,start:480,rt:'oral'}, 640],
 ['fenitoina','quetiapina','Fenitoína crónica → quetiapina', [{id:'fenitoina',dose:300,mode:'cronica',tau:24,start:0,rt:'oral'}], {id:'quetiapina',dose:250,mode:'unica',tau:24,start:240}, 300],
];
const dd=ddi.map(([p,s,label,perp,sub,H])=>{ const a0=aucOf([sub],s,H), a1=aucOf([...perp,sub],s,H); return {label,ratio:a1/a0}; });
require('fs').writeFileSync('val_pk.json',JSON.stringify({drugs:out,ddi:dd},null,1));
console.log(dd);
out.forEach(r=>console.log(r.id.padEnd(15),r.route.padEnd(5),String(r.dose).padEnd(6),r.u.padEnd(10),'cmax',r.esc.cmax.toPrecision(3),r.cu,'tmax',r.esc.tmax.toFixed(2),'th',(r.esc.th||0).toFixed(1),'/',r.th,'| vss',r.vd,'RR',r.puro.vssRR&&r.puro.vssRR.toFixed(2),'thPuro',r.puro.thModel&&r.puro.thModel.toFixed(1)));
