
/* ===== v19: Pengaturan Garis Lini & Rel + Performa ===== */
(function(){
const KEY='kcn_line_cfg';
const DEF={auto:true,gap:6,busW:5,railW:6,trackMul:1,opacity:0.9,zoomScale:true,smooth:true};
let cfg=Object.assign({},DEF,{manual:{},v:1});
try{const sv=JSON.parse(localStorage.getItem(KEY)||'null');if(sv)Object.assign(cfg,sv,{manual:{}})}catch(e){}
cfg.v=(cfg.v||1)+1;
window.KCN_LINECFG=cfg;window.KCN_SMOOTH=cfg.smooth;
const zexp=(f,k)=>['interpolate',['linear'],['zoom'],9,f*0.4*k,12,f*0.7*k,14,f*k,17,f*1.5*k];
window.KCN_linePaint=function(pl,p){
 const w=pl._kcn.kind==='rail'?cfg.railW:cfg.busW,o=(pl._kcn.lane||0)*cfg.gap;
 p['line-opacity']=(window.KCN_solidOp?window.KCN_solidOp(cfg.opacity,3):cfg.opacity);
 if(cfg.zoomScale){p['line-width']=zexp(w,1);p['line-offset']=o?zexp(o,1):0}else{p['line-width']=w;p['line-offset']=o}
};
window.KCN_batchWidth=function(){
 const W=f=>['*',['get','w'],['case',['==',['get','k'],'track'],cfg.trackMul*f,1]];
 return cfg.zoomScale?['interpolate',['linear'],['zoom'],9,W(0.45),12,W(0.75),14,W(1),17,W(1.35)]:W(1);
};
function persist(){try{const c=Object.assign({},cfg);delete c.manual;localStorage.setItem(KEY,JSON.stringify(c))}catch(e){}}
let apT=null;
function apply(now){
 clearTimeout(apT);
 const run=()=>{cfg.v++;persist();window.KCN_SMOOTH=cfg.smooth;
  try{const ct=map._gl.getContainer();ct.classList.toggle('kcn-smooth',!!cfg.smooth)}catch(e){}
  try{L._bgRestyle()}catch(e){}
  try{maybeUpdateRouteLanes(true)}catch(e){}};
 if(now)run();else apT=setTimeout(run,120);
}
window.kcnApplyLineCfg=apply;

// simpan posisi lajur manual bersama file save
if(typeof serializeGameState==='function'){const _s=serializeGameState;serializeGameState=function(){const o=_s.apply(this,arguments);try{o.kcnLaneManual=Object.assign({},cfg.manual)}catch(e){}return o}}
if(typeof restoreFromSavedObject==='function'){const _r=restoreFromSavedObject;restoreFromSavedObject=function(d){cfg.manual=Object.assign({},(d&&d.kcnLaneManual)||{});return _r.apply(this,arguments)}}
if(typeof startGame==='function'){const _g=startGame;startGame=function(r,d){if(!d)cfg.manual={};return _g.apply(this,arguments)}}

// HUD: cukup diperbarui ~4x/detik (sebelumnya 10x/detik)
if(typeof updateHUD==='function'){const _u=updateHUD;let last=0,tm=null;
 updateHUD=function(){const now=performance.now();if(now-last>=240){last=now;clearTimeout(tm);tm=null;return _u.apply(this,arguments)}
  if(!tm)tm=setTimeout(()=>{tm=null;last=performance.now();try{_u()}catch(e){}},240-(now-last))}}

// error lintas-domain tanpa detail ("Script error.") tidak berguna untuk debug; error asli tetap tampil
addEventListener('error',e=>{if(e&&e.message==='Script error.'&&!e.filename){e.preventDefault();console.debug('[diabaikan] Script error lintas-domain')}},true);

// ---------- UI ----------
const css=document.createElement('style');
css.textContent=`#kcn-line-modal .modal-box{max-width:460px}
.kls-sec{font:800 12px system-ui;color:#38bdf8;margin:10px 0 4px}
.kls-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#e2e8f0;padding:5px 0;border-bottom:1px solid #263247}
.kls-row input[type=range]{flex:1;max-width:170px;accent-color:#38bdf8}
.kls-val{min-width:38px;text-align:right;color:#94a3b8;font-variant-numeric:tabular-nums}
.kls-tg{width:42px;height:24px;border-radius:12px;border:0;background:#475569;position:relative;flex:none;cursor:pointer;padding:0}
.kls-tg::after{content:'';position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}
.kls-tg.on{background:#0ea5e9}.kls-tg.on::after{left:21px}
.kls-line{display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid #263247;font-size:11.5px;color:#e2e8f0}
.kls-sw{width:14px;height:14px;border-radius:4px;flex:none}
.kls-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kls-line button{padding:3px 8px;font-size:12px;min-width:28px}
.kls-ln{min-width:54px;text-align:center;font-variant-numeric:tabular-nums}
.kls-hint{font-size:10.5px;color:#94a3b8;line-height:1.4}`;
document.head.appendChild(css);

function ensure(){
 if(document.getElementById('kcn-line-modal'))return;
 const d=document.createElement('div');d.id='kcn-line-modal';d.className='modal-overlay';
 d.innerHTML=`<div class="modal-box"><div class="modal-header"><strong style="font-size:13.5px;color:#38bdf8;">🎨 Atur Garis Lini & Rel</strong><button class="secondary" style="padding:3px 8px;" onclick="closeModal('kcn-line-modal')">✕</button></div><div id="kls-body"></div></div>`;
 document.body.appendChild(d);
 d.addEventListener('click',e=>{if(e.target===d)closeModal('kcn-line-modal')});
}
const lbl=v=>v===0?'Tengah':(v<0?'Kiri ':'Kanan ')+Math.abs(v);
function slider(key,label,min,max,step,fmt){return `<div class="kls-row"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${cfg[key]}" data-k="${key}"><span class="kls-val" id="klsv-${key}">${fmt(cfg[key])}</span></div>`}
function toggle(key,label){return `<div class="kls-row"><span>${label}</span><button class="kls-tg ${cfg[key]?'on':''}" data-t="${key}" aria-pressed="${!!cfg[key]}"></button></div>`}
const FMT={busW:v=>(+v).toFixed(1),railW:v=>(+v).toFixed(1),gap:v=>v+' px',trackMul:v=>Math.round(v*100)+'%',opacity:v=>Math.round(v*100)+'%'};
function lineRows(){
 let items={bus:[],rail:[]};try{items=kcnLineItems()}catch(e){}
 const all=items.rail.concat(items.bus);
 if(!all.length)return '<div class="kls-hint" style="padding:8px 0;">Belum ada lini. Buat lini bus atau kereta dulu, nanti muncul di sini.</div>';
 return all.map(it=>{const o=it.obj,man=cfg.manual[it.id],isMan=typeof man==='number';
  const cur=isMan?man:(o._kcnAutoLane||0);
  return `<div class="kls-line"><span class="kls-sw" style="background:${o.signageColor||'#0ea5e9'}"></span>
  <span class="kls-nm">${it.kind==='rail'?'🚆':'🚌'} ${o.signageText?'['+o.signageText+'] ':''}${o.name||''}</span>
  <button class="secondary" data-ln="${it.id}" data-d="-1" title="Geser ke kiri">◀</button>
  <span class="kls-ln">${isMan?lbl(cur):'Auto'}</span>
  <button class="secondary" data-ln="${it.id}" data-d="1" title="Geser ke kanan">▶</button>
  ${isMan?`<button class="secondary" data-ln="${it.id}" data-d="0" title="Kembali otomatis">↺</button>`:''}
  <button class="secondary" data-fit="${it.id}" title="Lihat di peta">🎯</button></div>`}).join('');
}
function render(){
 const b=document.getElementById('kls-body');
 b.innerHTML=`<div class="kls-sec">Tampilan</div>
 ${toggle('zoomScale','Garis menipis saat zoom jauh')}
 ${slider('busW','Tebal lini bus',2,10,0.5,FMT.busW)}
 ${slider('railW','Tebal lini kereta',2,10,0.5,FMT.railW)}
 ${slider('trackMul','Tebal rel',0.4,1.6,0.1,FMT.trackMul)}
 ${slider('opacity','Kepekatan lini',0.3,1,0.05,FMT.opacity)}
 <div class="kls-sec">Lini berdampingan</div>
 ${toggle('auto','Pisahkan otomatis lini yang berimpit')}
 ${slider('gap','Jarak antar lini',2,16,1,FMT.gap)}
 <div class="kls-hint" style="margin:6px 0 2px;">Geser lini satu per satu dengan ◀ ▶ (kiri/kanan menurut arah jalannya). ↺ mengembalikan ke otomatis. Posisi ini ikut tersimpan di file save.</div>
 <div id="kls-lines">${lineRows()}</div>
 <div class="kls-sec">Performa</div>
 ${toggle('smooth','Gerak kendaraan halus')}
 <div class="kls-hint">Matikan jika HP terasa berat saat banyak kendaraan.</div>
 <button class="secondary" style="width:100%;margin-top:10px;" data-reset="1">Kembalikan ke bawaan</button>`;
}
function onEvt(e){
 const t=e.target;
 if(t.matches('input[type=range][data-k]')){const k=t.dataset.k;cfg[k]=parseFloat(t.value);const v=document.getElementById('klsv-'+k);if(v)v.textContent=FMT[k](cfg[k]);apply(false);return}
 if(e.type!=='click')return;
 if(t.dataset.t){const k=t.dataset.t;cfg[k]=!cfg[k];t.classList.toggle('on',cfg[k]);t.setAttribute('aria-pressed',cfg[k]);apply(true);if(k==='auto')setTimeout(refreshLines,60);return}
 if(t.dataset.ln){const id=t.dataset.ln,d=+t.dataset.d;
  if(d===0)delete cfg.manual[id];
  else{let items={bus:[],rail:[]};try{items=kcnLineItems()}catch(x){}const it=items.bus.concat(items.rail).find(x=>x.id===id);
   const base=typeof cfg.manual[id]==='number'?cfg.manual[id]:Math.round(it&&it.obj._kcnAutoLane||0);
   cfg.manual[id]=Math.max(-4,Math.min(4,base+d))}
  apply(true);refreshLines();try{saveGameToLocalStorage(false)}catch(x){}return}
 if(t.dataset.fit){let items={bus:[],rail:[]};try{items=kcnLineItems()}catch(x){}const it=items.bus.concat(items.rail).find(x=>x.id===t.dataset.fit);
  if(it&&it.layers[0]&&it.layers[0].getBounds){closeModal('kcn-line-modal');try{map.fitBounds(it.layers[0].getBounds(),{padding:[40,40]})}catch(x){}}return}
 if(t.dataset.reset){const m=cfg.manual;Object.assign(cfg,DEF);cfg.manual={};apply(true);render();return}
}
function refreshLines(){const el=document.getElementById('kls-lines');if(el)el.innerHTML=lineRows()}
window.openLineStyleModal=function(){ensure();try{maybeUpdateRouteLanes(true)}catch(e){}render();
 const m=document.getElementById('kcn-line-modal');
 if(!m._wired){m._wired=1;m.addEventListener('input',onEvt);m.addEventListener('click',onEvt)}
 m.style.display='flex'};
})();
