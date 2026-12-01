// Comprueba que cada techo de DMAX dispara su alerta justo por encima y no justo por debajo.
const E=require('./ld.js')(['DMAX','DB','DRUGS','healthyPt','simulate','pdAt','DT','rtOf']);
let n=0,bad=0;
const mk=(id,dd,w,yrs)=>{const D=E.DB[id];const tau=D.mode==='continua'?24:(D.tau||24);const per=D.mode==='continua'?dd/24:dd/(24/tau);
 return {reg:[{id,dose:per,mode:D.mode==='continua'?'continua':'repetida',tau,start:0,bolus:false}],pt:Object.assign(E.healthyPt(w||70),{yrs:yrs==null?45:yrs})}};
for(const id of Object.keys(E.DMAX)){const L=E.DMAX[id];const w=70,yrs=45;
 let tope=L.d; if(L.mgkg&&L.mgkg*w<tope)tope=L.mgkg*w;
 for(const [k,espera] of [[0.9,false],[1.3,true]]){const {reg,pt}=mk(id,tope*k,w,yrs);n++;
  let hay=false;try{const s=E.simulate(reg,pt,Math.max(26,(E.DB[id].tau||24)*2),true);for(let i=0;i<s.comps[0].C.length;i+=40){if(E.pdAt(s,i).alerts.some(x=>x.id==='dmax-'+id)){hay=true;break}}}catch(e){console.log('FALLA',id,'excepción',e.message);bad++;continue}
  if(hay!==espera){bad++;console.log(`FALLA ${id}: con ${(100*k).toFixed(0)} % del techo (${(tope*k).toFixed(2)} ${E.DB[id].u}/día) la alerta ${hay?'salta':'no salta'} y debería ${espera?'saltar':'no saltar'}`)}}}
console.log(`${n-bad}/${n} dentro de lo esperado · RESULTADO: ${bad?'FALLA':'aprobada'}`);process.exit(bad?1:0);
