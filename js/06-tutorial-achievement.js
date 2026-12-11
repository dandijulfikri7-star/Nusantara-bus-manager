
(function(){
'use strict';
const $=id=>document.getElementById(id);
const ORDER=['n','f','i','m'];
const faces=()=>window.__KT_FACES||{};
const names=()=>window.__KT_NAMES||{};
const g=()=>gameState;
const tab=t=>'.tab[data-tab="'+(window.tabGroupOf?tabGroupOf(t):t)+'"]';
const PRAISE=['Gokil, kelar! ✅','Mantul! Lanjut yuk 🔥','Nah gitu dong, auto jago! 😎','Slay! Satu misi beres ✨','Keren banget, cepet juga ya 👏','Anjay lancar jaya! 🚀'];
const draftStops=()=>(g().draftNodes||[]).filter(n=>n.type==='STOP').length;
const stopCnt=()=>Math.max(draftStops(),(g().stops||[]).length);
const asx=()=>g().airSea||{};
const goTo=(lat,lng,z)=>{try{map.setView([lat,lng],z)}catch(e){}};

/* ================= ISI TUTORIAL ================= */
const CHAPTERS=[
{id:'bus',name:'Bus 🚌',ach:{kind:'bus',title:'Juragan Bus',ico:'🚌',what:'bus'},steps:[
 {t:`Halo bestie! 👋 Selamat datang di <b>Tutorial Game</b>.<br>Di sini kamu <b>aman</b>: kas dikasih gede, gak bakal bangkrut, dan progres di sini <b>gak nimpa save aslimu</b>. Salah pencet? Santai, bebas coba-coba. Kita mulai dari <b>bus</b> dulu ya 🚌`},
 {sel:['#top-bar'],t:`Ini <b>dashboard</b> kamu 👀<br>• <b>Kas PO</b> = duit kamu<br>• <b>Laba hari ini</b> = hijau berarti cuan, merah berarti boncos<br>• Sebelahnya jam & tanggal di dalam game<br>• Tombol <b>▶️ 1x</b> buat ngebut-in waktu`},
 {t:`Peta digeser pakai <b>1 jari</b>, di-zoom pakai <b>2 jari</b> (atau tombol + −). Ikon bulat warna-warni itu <b>tempat rame</b>: stasiun, kampus, RS, pasar.<br>Rumus cuan gampang: <b>halte deket tempat rame = penumpang banyak</b> 💸`},
 {tab:'build',on:()=>goTo(-6.1766,106.8306,15),sel:['button[onclick*="buildAction(\'stop\')"]',tab('build')],
  t:`<b>Misi 1: bikin halte.</b> Aku udah geser peta ke daerah rame (Gambir) 📍<br>Ketuk tab <b>Bangun</b> di bawah, pilih kartu <b>🚏 Bangun Halte Bus</b>, lalu di pop-up pilih jenis lini: <b>Mikrotrans / Feeder</b> (paling gampang buat latihan).`,
  task:'Aktifkan mode bangun halte',cond:()=>!!g().isBuildingRoute},
 {sel:['#map'],t:`Sekarang ketuk <b>di jalan</b> (bukan di gedung ya) buat nempel halte. Bikin <b>2 halte</b> dulu: satu deket ikon rame, satu lagi sekitar <b>500 m – 1 km</b> dari situ. Zoom in biar nempelnya gampang 🔎`,
  task:()=>`Halte ditempel: ${Math.min(2,stopCnt())}/2`,cond:()=>stopCnt()>=2},
 {sel:['#btn-finish-route'],t:`Dua halte udah ada! Sekarang kita kunci jadi satu <b>lini</b>. Scroll panel ke bawah, ketuk <b>✅ Simpan Trayek</b>. Nama & tarif biarin default dulu, nanti bisa diedit kapan aja.`,
  task:'Simpan trayek pertama',cond:()=>(g().routes||[]).length>=1},
 {t:`Mini kamus biar gak bingung 📚<br>• <b>Trayek / Lini</b> = rute bus<br>• <b>Tarif</b> = harga tiket<br>• <b>Headway</b> = jeda waktu antar bus (makin kecil, makin sering lewat)<br>• <b>Armada</b> = semua kendaraan milikmu`},
 {tab:'armada',sel:[tab('armada')],t:`Lini udah jadi, tapi belum ada busnya, sepi dong 😅<br>Buka tab <b>Armada</b> → pilih <b>🚌 Bus</b> → <b>🛒 Beli (Dealer)</b>. Pilih bus yang jenisnya cocok sama lini kamu, pilih trayek-mu di dropdown, lalu ketuk <b>Beli</b>.`,
  task:'Beli 1 bus',cond:()=>(g().buses||[]).length>=1},
 {sel:['#btn-speed'],t:`Bus-mu jalan sesuai <b>jam operasional</b> lini (default mulai 05:00). Males nunggu? Ketuk <b>▶️ 1x</b> lalu geser ke <b>3x / 5x</b> ⏩. Mau berhenti bentar? Pilih <b>Jeda</b>.`},
 {t:`Coba ketuk <b>ikon bus-mu</b> di peta (zoom in dikit biar kelihatan) buat liat jumlah penumpang & statusnya. Kalau belum nongol, naikin kecepatan dulu ⏩`,
  task:'Ketuk bus di peta',cond:()=>!!g().inspectingBusId},
 {sel:[tab('finance')],t:`Cek tab <b>Keuangan</b> buat liat duit masuk & keluar. Kalau muncul <b>Rugi</b> merah, coba: <b>naikin tarif dikit</b>, <b>pindahin halte ke tempat lebih rame</b>, atau <b>kurangin jumlah bus</b>. Intinya cuan itu soal pas-pasan antara penumpang & biaya 📈`},
 {end:'bus',t:()=>`<b>Misi Bus kelar!</b> 🎉 Kamu udah bisa: halte → lini → beli bus → pantau duit. Itu fondasi semua moda di game ini.`+achText(0)}
]},
{id:'rail',name:'Kereta 🚆',ach:{kind:'rail',title:'Masinis Handal',ico:'🚆',what:'rangkaian kereta'},steps:[
 {on:()=>goTo(-6.2099,106.8503,15),t:`Naik level: <b>kereta</b> 🚆<br>Bedanya sama bus: bus numpang jalan raya, kereta butuh <b>rel</b> sendiri. Urutannya: <b>Rel → Stasiun → Lini → Beli kereta</b>. Gampang kok, ikutin aku!`},
 {tab:'build',sel:['button[onclick*="buildAction(\'track\')"]',tab('build')],
  t:`<b>Misi 1: bikin rel.</b> Tab <b>Bangun</b> → <b>🛤️ Buat Jalur Kereta</b>. Garis abu-abu/cyan di peta itu rel asli (kalau gak keliatan, ketuk <b>🗺️ Peta Rel Jawa</b>).<br>Ketuk beberapa titik <b>di atas garis rel</b> sepanjang ±1–2 km, rel bakal nempel otomatis 🧲. Kalau udah, ganti ke alat <b>🚉 Stasiun</b> biar rel-nya kekunci.`,
  task:'Bikin 1 jalur rel',cond:()=>(g().railTracks||[]).length>=1},
 {sel:['button[onclick*="buildAction(\'station\')"]',tab('build')],t:`Sekarang tempel <b>2 stasiun</b> di atas rel tadi, satu di tiap ujung. Ada pilihan <b>jumlah gerbong</b> & <b>jumlah peron</b>: pakai default dulu.<br><i>Peron</i> = jalur tempat kereta berhenti. Makin banyak peron, makin bisa kereta ekspres nyalip kereta lokal 🚄`,
  task:()=>`Stasiun ditempel: ${Math.min(2,(g().trainStations||[]).length)}/2`,cond:()=>(g().trainStations||[]).length>=2},
 {tab:'mkline',sel:[tab('mkline')],t:`Waktunya bikin <b>lini kereta</b>! Tab <b>Buat Lini</b> → <b>🚆 Kereta</b> → ketuk <b>🚇 Pilih Stasiun Rute di Peta</b>, ketuk stasiunmu sesuai urutan, lalu akhiri dengan <b>✅ Selesaikan Lini KA</b>.`,
  task:'Bikin 1 lini kereta',cond:()=>(g().trainLines||[]).length>=1},
 {tab:'armada',sel:[tab('armada')],t:`Lini siap, tinggal beli kereta. Tab <b>Armada</b> → <b>🚆 Kereta</b> → <b>🛒 Beli (Dealer)</b>. Pilih rangkaian (KRL cocok buat jarak deket), pilih lini-mu, ketuk <b>Beli</b>.`,
  task:'Beli 1 rangkaian kereta',cond:()=>(g().trains||[]).length>=1},
 {t:`Info penting 🚦<br>Kalau status kereta <b>🔴 Sinyal merah</b>, itu <b>bukan error</b>: kereta lagi nunggu jalur di depan kosong biar gak tabrakan. Ketuk kereta di peta buat liat statusnya.<br>Stasiun dengan <b>≥ 3 peron</b> bikin kereta ekspres bisa nyalip yang lagi berhenti.`},
 {end:'rail',t:()=>`<b>Misi Kereta kelar!</b> 🎉 Kamu udah bisa bikin rel, stasiun, lini, dan jalanin kereta. Tinggal satu misi lagi: langit & laut.`+achText(1)}
]},
{id:'air',name:'Pesawat & Kapal ✈️🚢',ach:{kind:'air',title:'Penguasa Langit & Laut',ico:'✈️🚢',what:'pesawat / kapal'},steps:[
 {on:()=>goTo(-6.12,106.85,10),t:`Misi terakhir! ✈️🚢 Pesawat & kapal cocok buat jarak jauh antar kota/pulau. Alurnya mirip: <b>Bandara/Pelabuhan → Lini → Beli armada</b>. Pilih mau yang pesawat, kapal, atau dua-duanya.`},
 {tab:'build',sel:['button[onclick*="buildAction(\'airsea\')"]',tab('build')],t:`<b>Misi 1:</b> tab <b>Bangun</b> → <b>✈️⚓ Bangun Bandara / Pelabuhan</b>. Bikin <b>2 titik yang sejenis</b> (2 bandara atau 2 pelabuhan). Ikutin petunjuk di jendelanya ya. Jendelanya bisa ketutup aku? Geser aku aja 😆`,
  task:'Bangun 2 bandara / 2 pelabuhan',cond:()=>((asx().airports||[]).length>=2||(asx().ports||[]).length>=2)},
 {tab:'mkline',sel:[tab('mkline')],t:`Sambungin keduanya jadi lini: tab <b>Buat Lini</b> → pilih <b>✈️ Pesawat</b> atau <b>🚢 Kapal</b>, lalu ikutin langkah di jendela.`,
  task:'Bikin 1 lini pesawat / kapal',cond:()=>(asx().routes||[]).length>=1},
 {tab:'armada',sel:[tab('armada')],t:`Terakhir, beli armadanya: tab <b>Armada</b> → <b>Pesawat / Kapal</b> → beli satu, tugasin ke lini-mu.`,
  task:'Beli 1 pesawat / kapal',cond:()=>(asx().vehicles||[]).length>=1},
 {end:'air',t:()=>`<b>Semua misi kelar!</b> 🎓🔥`+achText(2)+`<br><br>${rewardSummary()}<br>Sekarang balik ke <b>Menu Utama</b> buat mulai game aslimu. Hadiahnya otomatis kepake di pembelian pertama tiap jenis armada!`}
]}
];


/* ================= ACHIEVEMENT & DISKON ================= */
const RK='nst_tut_rewards_v1',PCT=0.25; // diskon 25% untuk pembelian armada pertama tiap achievement
const KIND_LABEL={bus:'Bus',rail:'Kereta',air:'Pesawat / Kapal'};
function rw(){let o={};try{o=JSON.parse(localStorage.getItem(RK)||'{}')||{}}catch(e){}return {earned:o.earned||{},used:o.used||{}}}
function rwSave(o){try{localStorage.setItem(RK,JSON.stringify(o))}catch(e){}}
function rewardSummary(){
  const r=rw();
  return '🏆 <b>Achievement kamu</b><br>'+CHAPTERS.map(c=>{const k=c.ach.kind;
    return `${c.ach.ico} ${c.ach.title}: ${r.earned[k]?(r.used[k]?'✅ didapat (hadiah sudah terpakai)':'✅ didapat, diskon '+Math.round(PCT*100)+'% siap dipakai'):'🔒 belum'}`}).join('<br>');
}
function achText(ci){
  const c=CHAPTERS[ci],res=S&&S.res?S.res[ci]:null;
  const head=`<br><br>🏆 <b>${c.ach.ico} ${c.ach.title}</b><br>`;
  if(res==='new')return head+`Achievement terbuka! Hadiah: <b>diskon ${Math.round(PCT*100)}%</b> buat pembelian <b>${c.ach.what} pertama</b> di game aslimu 🎁`;
  if(res==='had')return head+`Kamu udah punya achievement ini dari sebelumnya, jadi hadiahnya tetap berlaku (kalau belum kepake).`;
  if(res==='skip')return head+`Ada langkah yang kamu lewati, jadi achievement ini <b>belum</b> kebuka. Ulangi tutorial dan selesaikan semua tugas buat klaim ya 😉`;
  return '';
}
function awardChapter(ci){
  const c=CHAPTERS[ci];if(!c||!S)return;
  if(S.res[ci])return;
  const r=rw();
  if(S.skip[ci]){S.res[ci]='skip';return}
  if(r.earned[c.ach.kind]){S.res[ci]='had';return}
  r.earned[c.ach.kind]=true;rwSave(r);S.res[ci]='new';
  try{showToast(`🏆 Achievement: ${c.ach.title}! Diskon ${Math.round(PCT*100)}% ${c.ach.what} pertama`)}catch(e){}
}
/* dipanggil dari fungsi beli armada di game asli (bukan saat tutorial) */
function claim(kind,price){
  if(window.__TUT_ACTIVE)return 0;
  const r=rw();return(r.earned[kind]&&!r.used[kind])?Math.round((price||0)*PCT):0;
}
function commit(kind,amount){
  if(!amount||window.__TUT_ACTIVE)return;
  gameState.money+=amount;
  const r=rw();r.used[kind]=true;rwSave(r);
  try{updateHUD()}catch(e){}
  try{showToast(`🎁 Diskon achievement ${KIND_LABEL[kind]||''}: hemat ${formatJtOrM(amount)}!`)}catch(e){}
}

/* ================= STYLE & DOM ================= */
const css=`
#nt-bub{position:fixed;z-index:100000;left:50%;transform:translateX(-50%);width:min(94vw,430px);display:none;align-items:flex-end;gap:6px;touch-action:none;user-select:none}
#nt-face{width:60px;height:60px;flex:none;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5));cursor:grab}
#nt-box{flex:1;min-width:0;background:#fff;color:#0f172a;border-radius:14px 14px 14px 4px;padding:8px 10px;font:600 12.5px/1.4 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45);border:2px solid #7c3aed}
#nt-head{display:flex;align-items:center;gap:6px;cursor:grab}
#nt-name{font-size:11px;color:#7c3aed;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#nt-prog{font-size:10px;color:#64748b;white-space:nowrap}
#nt-head button{border:0;background:#e2e8f0;color:#334155;border-radius:6px;width:22px;height:22px;font:700 11px system-ui;cursor:pointer;padding:0}
#nt-txt{margin-top:4px}#nt-txt b{color:#6d28d9}
#nt-task{margin-top:6px;background:#f1f5f9;border:1px dashed #94a3b8;border-radius:8px;padding:4px 8px;font-size:11.5px;color:#334155}
#nt-task.ok{background:#dcfce7;border-color:#22c55e;color:#166534}
#nt-btns{display:flex;justify-content:flex-end;gap:6px;margin-top:7px}
#nt-btns button{border:0;border-radius:8px;padding:5px 11px;font:700 11.5px system-ui;cursor:pointer}
#nt-skip{background:#e2e8f0;color:#475569}#nt-next{background:#7c3aed;color:#fff}#nt-alt{background:#16a34a;color:#fff}
#nt-bub.min #nt-txt,#nt-bub.min #nt-task,#nt-bub.min #nt-btns{display:none}
#nt-hl{position:fixed;z-index:99990;pointer-events:none;border:3px solid #facc15;border-radius:12px;box-shadow:0 0 0 4px rgba(250,204,21,.28),0 0 18px rgba(250,204,21,.7);display:none;animation:ntp 1.1s infinite}
@keyframes ntp{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}
#nt-offer{position:fixed;inset:0;z-index:100001;background:rgba(2,6,23,.75);display:none;align-items:center;justify-content:center;padding:14px}
#nt-offer .nt-card{background:#0f172a;border:1px solid #7c3aed;border-radius:16px;padding:14px;max-width:380px;width:100%;color:#e2e8f0;font:500 13px/1.45 system-ui,sans-serif;text-align:center}
#nt-offer h3{margin:0 0 4px;font-size:16px;color:#c4b5fd}
#nt-offer .nt-opt{display:block;width:100%;margin-top:8px;padding:10px;border:0;border-radius:10px;font:700 13px system-ui;cursor:pointer;color:#fff;text-align:left}
#nt-offer .nt-opt small{display:block;font-weight:500;opacity:.85;margin-top:2px}
#nt-offer img{width:84px;height:84px;object-fit:contain}
#nt-promo{background:linear-gradient(135deg,#312e81,#6d28d9);border:1px solid #a78bfa;border-radius:12px;padding:10px 12px;margin:0 0 12px;text-align:left;color:#fff}
#nt-promo b{font-size:13px}#nt-promo p{font-size:11.5px;margin:3px 0 8px;opacity:.92}
#nt-promo button{margin-right:6px;margin-bottom:4px}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const root=document.createElement('div');
root.innerHTML=`<div id="nt-hl"></div>
<div id="nt-bub"><img id="nt-face" alt=""><div id="nt-box"><div id="nt-head"><b id="nt-name"></b><span id="nt-prog"></span><button id="nt-min" title="Kecilkan / besarkan">▾</button><button id="nt-x" title="Keluar tutorial">✕</button></div><div id="nt-txt"></div><div id="nt-task"></div><div id="nt-btns"><button id="nt-skip" title="Melewati tugas = achievement misi ini tidak didapat">Lewati (tanpa hadiah)</button><button id="nt-alt" style="display:none"></button><button id="nt-next">Lanjut ▶</button></div></div></div>
<div id="nt-offer"><div class="nt-card"><img id="nt-offer-face" alt=""><h3>Mau lanjut ke mana nih? 🤔</h3><div>Turnya udah kelar. Kalau ini pertama kalimu, aku saranin ikut tutorial biar gak bingung.</div>
<button class="nt-opt" style="background:#7c3aed" data-m="1">🎓 Tutorial Game<small>3 misi bertahap: Bus → Kereta → Pesawat & Kapal, praktik langsung. Tiap misi selesai dapat achievement berupa diskon armada pertama 🎁</small></button>
<button class="nt-opt" style="background:#334155" data-m="">🚀 Langsung Main<small>Aku udah paham, gas!</small></button>
<div style="font-size:10.5px;color:#94a3b8;margin-top:8px">Tutorial pakai peta latihan terpisah & gak nyimpen apa-apa, jadi save aslimu aman.</div></div></div>`;
document.body.appendChild(root);

/* ================= ENGINE ================= */
let S=null,manual=false,drag=null,hlScrolled=false;
const flat=()=>{const a=[];S.chs.forEach((c,ci)=>c.steps.forEach((s,si)=>a.push({ci,si,s})));return a};
function idxNow(){return flat().findIndex(x=>x.ci===S.ci&&x.si===S.si)}
const cur=()=>S.chs[S.ci].steps[S.si];
function visibleEl(sels){
  for(const q of (sels||[])){let e=null;try{e=document.querySelector(q)}catch(x){}
    if(e){const r=e.getBoundingClientRect();if(r.width>2&&r.height>2)return e}}
  return null;
}
function placeBubble(){
  const b=$('nt-bub');if(manual)return;
  const tb=$('top-bar');const top=(tb?tb.getBoundingClientRect().bottom:70)+8;
  b.style.transform='translateX(-50%)';b.style.left='50%';b.style.top=top+'px';
}
function render(){
  if(!S)return;
  const step=cur(),all=flat(),k=idxNow(),w=step.w||ORDER[k%ORDER.length];
  const b=$('nt-bub');b.style.display='flex';
  $('nt-face').src=faces()[w]||'';
  $('nt-name').textContent=(names()[w]||'Pemandu');
  $('nt-prog').textContent=`Misi ${S.ci+1}/${S.chs.length} • ${k+1}/${all.length}`;
  const done=S.done,isTask=!!step.cond;
  $('nt-txt').innerHTML=done?`<b>${S.praise}</b>`:(typeof step.t==='function'?step.t():step.t);
  const tk=$('nt-task');
  if(isTask){tk.style.display='block';tk.className=done?'ok':'';
    const lbl=typeof step.task==='function'?step.task():(step.task||'');
    tk.textContent=(done?'✅ ':'🎯 Tugas: ')+lbl;}
  else tk.style.display='none';
  const last=k===all.length-1;
  $('nt-skip').style.display=(isTask&&!done)?'inline-block':'none';
  const next=$('nt-next'),alt=$('nt-alt');
  next.style.display=(isTask&&!done)?'none':'inline-block';
  next.textContent=last?'🏠 Ke Menu Utama':(step.end?'Lanjut misi berikutnya ▶':'Lanjut ▶');
  alt.style.display=last?'inline-block':'none';alt.textContent='Eksplor dulu';
  if(step.end&&!done)step._announced=1;
  placeBubble();hlScrolled=false;positionHL();
}
function positionHL(){
  const hl=$('nt-hl');if(!S){hl.style.display='none';return}
  const step=cur();let sels=step.sel||[];
  if(S.done||!sels.length){hl.style.display='none';return}
  const e=visibleEl(sels);
  if(!e||e.id==='map'){hl.style.display='none';return}
  let r=e.getBoundingClientRect();
  if(r.bottom<0||r.top>innerHeight){
    if(!hlScrolled){hlScrolled=true;try{e.scrollIntoView({block:'center'})}catch(x){}r=e.getBoundingClientRect()}
    if(r.bottom<0||r.top>innerHeight){hl.style.display='none';return}
  }
  Object.assign(hl.style,{display:'block',left:(r.left-4)+'px',top:(r.top-4)+'px',width:(r.width+8)+'px',height:(r.height+8)+'px'});
}
function enter(){
  const step=cur();S.done=false;
  if(step.end)awardChapter(S.ci);S.praise=step.ok||PRAISE[Math.floor(Math.random()*PRAISE.length)];
  try{if(step.tab&&typeof switchTab==='function'&&step.cond===undefined)switchTab(step.tab)}catch(e){}
  try{if(step.on)step.on()}catch(e){}
  render();
}
function advance(){
  const step=cur();
  if(step.end){try{showToast('🎉 Misi selesai!')}catch(e){}}
  const ch=S.chs[S.ci];
  if(S.si<ch.steps.length-1){S.si++;}
  else if(S.ci<S.chs.length-1){S.ci++;S.si=0;}
  else{finish();return}
  enter();
}
function finish(){
  $('nt-bub').style.display='none';$('nt-hl').style.display='none';S=null;
  try{showToast('🎓 Tutorial selesai! Pilih "Simpan dan keluar" lalu mulai game aslimu dari menu utama.')}catch(e){}
}
function toMenu(){location.reload()}
function tick(){
  if(!S)return;
  const step=cur();
  if(step.cond&&!S.done){let ok=false;try{ok=!!step.cond()}catch(e){}
    if(ok){S.done=true;render();try{if(navigator.vibrate)navigator.vibrate(30)}catch(e){}}
    else if(typeof step.task==='function'){const t=$('nt-task');if(t)t.textContent='🎯 Tugas: '+step.task()}}
  placeBubble();positionHL();
}
function start(mode){
  const chs=CHAPTERS;
  S={chs,ci:0,si:0,done:false,praise:'',skip:{},res:{}};manual=false;
  enter();
  if(!window.__ntTimer)window.__ntTimer=setInterval(tick,350);
}
/* tombol */
$('nt-next').onclick=()=>{
  if(!S)return;
  const all=flat();
  if(idxNow()===all.length-1){toMenu();return}
  advance();
};
$('nt-alt').onclick=()=>{finish()};
$('nt-skip').onclick=()=>{if(S){S.skip[S.ci]=true;advance()}};
$('nt-min').onclick=()=>{const b=$('nt-bub');b.classList.toggle('min');$('nt-min').textContent=b.classList.contains('min')?'▴':'▾'};
$('nt-face').onclick=()=>{if(!drag||!drag.moved)$('nt-min').onclick()};
$('nt-x').onclick=()=>{if(confirm('Keluar dari tutorial? Kamu bakal balik ke menu utama.'))toMenu()};
(function(){const b=$('nt-bub');
 const dn=ev=>{if(ev.target.closest('button'))return;const r=b.getBoundingClientRect();drag={x:ev.clientX-r.left,y:ev.clientY-r.top,moved:false};b.style.transform='none';b.style.left=r.left+'px';b.style.top=r.top+'px';b.setPointerCapture(ev.pointerId);};
 b.addEventListener('pointerdown',ev=>{if(ev.target.closest('#nt-head')||ev.target.id==='nt-face')dn(ev)});
 b.addEventListener('pointermove',ev=>{if(!drag)return;drag.moved=true;manual=true;
  b.style.left=Math.max(0,Math.min(innerWidth-b.offsetWidth,ev.clientX-drag.x))+'px';
  b.style.top=Math.max(0,Math.min(innerHeight-b.offsetHeight,ev.clientY-drag.y))+'px'});
 const up=()=>{setTimeout(()=>{drag=null},0)};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);
})();

/* ================= MODE TUTORIAL (tanpa save) ================= */
try{const _save=saveGameToLocalStorage;saveGameToLocalStorage=function(){if(window.__TUT_ACTIVE)return;return _save.apply(this,arguments)}}catch(e){}
function begin(mode){
  if(window.__TUT_ACTIVE)return;
  window.__TUT_ACTIVE=true;
  try{selectedStartMode='SANDBOX'}catch(e){}
  const reg=(window.REGIONS||REGIONS).find(r=>r.id==='jabodetabek')||REGIONS[1];
  startGame(reg,null);
  setTimeout(()=>start(mode),1800);
}
function pristine(){try{const s=g();return !(s.stops||[]).length&&!(s.routes||[]).length&&!(s.buses||[]).length&&!(s.trains||[]).length&&!(s.railTracks||[]).length}catch(e){return false}}
function maybeOffer(){
  if(window.__TUT_ACTIVE||!pristine())return;
  $('nt-offer-face').src=faces().n||'';
  $('nt-offer').style.display='flex';
}
document.querySelectorAll('#nt-offer .nt-opt').forEach(btn=>btn.onclick=()=>{
  const m=btn.getAttribute('data-m');
  $('nt-offer').style.display='none';
  if(!m)return;
  try{sessionStorage.setItem('nst_tut_start',m)}catch(e){}
  location.reload();
});
/* tombol ❓ saat tutorial aktif: munculkan lagi bubble */
const _kt=window.kcnTutorial;
window.kcnTutorial=function(){if(window.__TUT_ACTIVE){if(S){$('nt-bub').classList.remove('min');$('nt-min').textContent='▾';manual=false;render()}return}return _kt&&_kt.apply(this,arguments)};
/* promo di layar awal */
(function(){const sp=$('start-save-panel');if(!sp)return;
 const d=document.createElement('div');d.id='nt-promo';
 d.innerHTML=`<b>🎓 Baru pertama main? Ikut Tutorial Game dulu!</b><p>3 misi bertahap (Bus → Kereta → Pesawat/Kapal), dipandu sambil praktik. Kas gede & gak nimpa save aslimu. Tiap misi selesai = achievement berupa <b>diskon ${Math.round(PCT*100)}%</b> buat armada pertama!</p><div id="nt-promo-rw" style="font-size:11px;margin-bottom:8px"></div><button style="background:#facc15;color:#1e1b4b" onclick="NSTUT.begin()">🎓 Mulai Tutorial Game</button>`;
 sp.parentNode.insertBefore(d,sp);})();
function refreshPromo(){const e=$('nt-promo-rw');if(!e)return;const r=rw();
 e.innerHTML=CHAPTERS.map(c=>{const k=c.ach.kind;return `${c.ach.ico} ${r.earned[k]?(r.used[k]?'✔ terpakai':'🏆 siap dipakai'):'🔒'}`}).join(' &nbsp;•&nbsp; ')}
refreshPromo();
window.NSTUT={begin,maybeOffer,start,claim,commit};
/* auto-mulai setelah reload dari pilihan tur */
try{const m=sessionStorage.getItem('nst_tut_start');if(m){sessionStorage.removeItem('nst_tut_start');addEventListener('load',()=>setTimeout(()=>begin(m),700));}}catch(e){}
addEventListener('resize',()=>{if(S){placeBubble();positionHL()}});
})();

