
(function(){
'use strict';
const KEY='nst_last_route_type';
const TYPES=[
 {k:'MIKROTRANS',ico:'🚐',name:'Mikrotrans / Feeder',tag:'Cocok pemula',col:'#0d9488',
  d:'Bus kecil pengumpan. Muter di sekitar stasiun, pasar, kampus. Jarak pendek (±3–10 km).',fare:'Rp 2.500',own:'Modal murah, gampang untung'},
 {k:'TRANSUM',ico:'🚌',name:'Transum / BRT Kota',tag:'Rute utama kota',col:'#0284c7',
  d:'Bus kota di jalur utama satu kota, penumpang banyak dan sering lewat.',fare:'Rp 3.500',own:'Butuh banyak bus biar sering lewat'},
 {k:'AKDP',ico:'🚍',name:'AKDP (Antar Kota Dalam Provinsi)',tag:'Jarak menengah',col:'#16a34a',
  d:'Antar kota dalam satu provinsi, misalnya Bandung – Garut. Jarak ±30–150 km.',fare:'Rp 25.000',own:'Tarif besar, tapi bus lebih jarang berangkat'},
 {k:'AKAP',ico:'🛣️',name:'AKAP (Antar Kota Antar Provinsi)',tag:'Jarak jauh',col:'#f59e0b',
  d:'Bus besar antar provinsi, misalnya Jakarta – Surabaya. Perjalanan jauh dan lama.',fare:'Rp 110.000',own:'Modal gede, cocok kalau kas sudah tebal'},
 {k:'PERINTIS',ico:'🛻',name:'Perintis / Pelosok',tag:'Bersubsidi',col:'#b45309',
  d:'Bus/elf penghubung desa terpencil ke kota kecamatan, misalnya Garut – Pameungpeuk. Penumpang sedikit, jadwal jarang.',fare:'Rp 8.000',own:'Tiket murah, tapi dapat tambahan subsidi PSO +60% dari pendapatan tiket'}
];
const css=`#rt-pick{position:fixed;inset:0;z-index:100002;background:rgba(2,6,23,.78);display:none;align-items:center;justify-content:center;padding:12px}
#rt-pick .rt-card{box-sizing:border-box;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:12px;max-width:420px;width:100%;max-height:92vh;overflow:auto;color:#e2e8f0;font:500 12.5px/1.4 system-ui,sans-serif}
#rt-pick h3{margin:0 0 2px;font-size:15px;color:#f8fafc}
#rt-pick .rt-sub{font-size:11.5px;color:#94a3b8;margin-bottom:8px}
#rt-pick *{box-sizing:border-box}#rt-pick .rt-opt{display:block;width:100%;max-width:100%;white-space:normal;overflow-wrap:anywhere;overflow:hidden;text-align:left;margin-top:7px;padding:9px 10px;border-radius:12px;border:2px solid #334155;background:#131b2e;color:#e2e8f0;cursor:pointer;font:inherit}
#rt-pick .rt-opt.last{border-color:#7c3aed}
#rt-pick .rt-top{display:flex;align-items:center;gap:6px}
#rt-pick .rt-top b{font-size:13px;flex:1}
#rt-pick .rt-tag{font-size:10px;font-weight:700;color:#fff;border-radius:999px;padding:1px 7px}
#rt-pick .rt-d{font-size:11.5px;color:#cbd5e1;margin-top:3px}
#rt-pick .rt-meta{font-size:11px;color:#94a3b8;margin-top:3px}
#rt-pick .rt-x{margin-top:10px;width:100%;padding:8px;border:0;border-radius:10px;background:#334155;color:#e2e8f0;font:700 12px system-ui;cursor:pointer}
#rt-pick .rt-note{font-size:10.5px;color:#94a3b8;margin-top:8px}`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const box=document.createElement('div');box.id='rt-pick';document.body.appendChild(box);
let cb=null;
function close(){box.style.display='none';cb=null}
function open(onPick){
  let last='';try{last=localStorage.getItem(KEY)||''}catch(e){}
  box.innerHTML=`<div class="rt-card"><h3>Mau bikin lini bus jenis apa? 🚏</h3><div class="rt-sub">Jenis lini nentuin tarif awal, warna, dan gaya rutenya. Bingung? Pilih <b>Mikrotrans</b> dulu, paling gampang buat latihan.</div>`+
   TYPES.map(t=>`<button type="button" class="rt-opt${last===t.k?' last':''}" data-k="${t.k}"><div class="rt-top"><span style="font-size:20px">${t.ico}</span><b>${t.name}</b><span class="rt-tag" style="background:${t.col}">${t.tag}</span></div><div class="rt-d">${t.d}</div><div class="rt-meta">💰 Tarif awal ${t.fare} • ${t.own}</div></button>`).join('')+
   `<div class="rt-note">Semua bisa diubah lagi di form trayek. Di tab Armada, pilih bus yang kelompoknya sama dengan jenis lini-mu biar cocok.</div><button type="button" class="rt-x">Batal</button></div>`;
  cb=onPick;box.style.display='flex';
  box.querySelectorAll('.rt-opt').forEach(b=>b.onclick=()=>{const k=b.getAttribute('data-k');const f=cb;close();try{localStorage.setItem(KEY,k)}catch(e){}if(f)f(k)});
  box.querySelector('.rt-x').onclick=close;
}
function apply(k){
  const sel=document.getElementById('route-type');
  if(sel){sel.value=k;try{updateDefaultFare()}catch(e){}try{updateNewRouteFleetEstimate()}catch(e){}}
  const t=TYPES.find(x=>x.k===k);
  try{showToast(`${t.ico} Jenis lini: ${t.name}. Tarif awal ${t.fare}.`)}catch(e){}
}
const orig=startBuildingRoute;
startBuildingRoute=function(force){
  const s=gameState;
  if(force===true||s.isBuildingRoute||s.editingRouteId||s.insertingToEditRouteMode)return orig.apply(this,arguments);
  open(k=>{apply(k);orig.call(window)});
};
window.RTPICK={open,apply};
})();

