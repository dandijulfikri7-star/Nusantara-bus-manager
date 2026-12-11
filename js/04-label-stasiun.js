
(function(){
const hints={},fetched={};let layer=null,on=true,busy=false,lastFail=0,status='';let lastSig='';
const clean=n=>String(n||'').replace(/^(Stasiun|Halte|Station)\s+/i,'').trim();
'Gambir|-6.1767|106.8306;Jakarta Kota|-6.1376|106.8143;Pasar Senen|-6.1745|106.8441;Manggarai|-6.2098|106.8500;Tanah Abang|-6.1858|106.8112;Sudirman|-6.2023|106.8226;Duri|-6.1620|106.8004;Kampung Bandan|-6.1333|106.8333;Jatinegara|-6.2149|106.8704;Cikini|-6.1985|106.8416;Gondangdia|-6.1862|106.8326;Juanda|-6.1668|106.8307;Sawah Besar|-6.1604|106.8272;Mangga Besar|-6.1498|106.8263;Tebet|-6.2263|106.8584;Cawang|-6.2428|106.8587;Duren Kalibata|-6.2554|106.8553;Pasar Minggu|-6.2840|106.8445;Lenteng Agung|-6.3300|106.8350;Universitas Pancasila|-6.3392|106.8350;Depok Baru|-6.3911|106.8185;Depok|-6.4048|106.8186;Citayam|-6.4474|106.8029;Bojonggede|-6.4915|106.7952;Cilebut|-6.5301|106.8005;Bogor|-6.5946|106.7899;Bekasi|-6.2363|106.9992;Cikarang|-6.2564|107.1530;Klender|-6.2132|106.8985;Tangerang|-6.1782|106.6329;Rawa Buaya|-6.1488|106.7157;Grogol|-6.1664|106.7898;Palmerah|-6.2078|106.7977;Kebayoran|-6.2372|106.7826;Pondok Ranji|-6.2830|106.7440;Serpong|-6.3201|106.6653;Parung Panjang|-6.3430|106.5667;Rangkasbitung|-6.3590|106.2490;Karet|-6.2005|106.8167;Angke|-6.1493|106.8197;Tanjung Priok|-6.1096|106.8806;Bandung|-6.9143|107.6021;Kiaracondong|-6.9265|107.6479;Cimahi|-6.8851|107.5435;Padalarang|-6.8420|107.4790;Cicalengka|-6.9877|107.8353;Cirebon|-6.7053|108.5569;Tegal|-6.8651|109.1387;Pekalongan|-6.8893|109.6740;Semarang Tawang|-6.9667|110.4283;Purwokerto|-7.4195|109.2352;Kutoarjo|-7.7184|109.9086;Yogyakarta|-7.7891|110.3633;Lempuyangan|-7.7899|110.3750;Solo Balapan|-7.5567|110.8206;Purwosari|-7.5663|110.7977;Surabaya Gubeng|-7.2653|112.7521;Surabaya Pasar Turi|-7.2457|112.7295;Malang|-7.9777|112.6368'.split(';').forEach((r,i)=>{const q=r.split('|');hints['b'+i]={name:q[0],coords:[+q[1],+q[2]],approx:1}});
function cen(){try{const g=map._gl.getCenter();return{lat:g.lat,lng:g.lng}}catch(e){const q=map.getBounds();return{lat:(q.getSouth()+q.getNorth())/2,lng:(q.getWest()+q.getEast())/2}}}
function near(c,r){for(const k in hints){if(map.distance(c,hints[k].coords)<r)return k}return null}
function addH(key,name,c){const k=near(c,90);if(k){if(hints[k].approx){hints[k]={name:name,coords:c}}return}hints[key]={name:name,coords:c}}
window.kcnFindRealStation=function(c){
 if(!on)return null;let best=null,bd=120;
 for(const k in hints){const d=map.distance(c,hints[k].coords);if(d<bd){bd=d;best=hints[k]}}
 return best};
function active(){return typeof map!=='undefined'&&map&&gameState&&gameState.isRailBuilderActive&&gameState.railBuilderTool==='STATION'}
function scanTiles(){
 try{const gl=map._gl,srcs=gl.getStyle().sources,sid=Object.keys(srcs).find(k=>srcs[k].type==='vector');if(!sid)return;
  gl.querySourceFeatures(sid,{sourceLayer:'poi',filter:['==',['get','class'],'railway']}).forEach(f=>{const pr=f.properties||{};
   if(!/^(station|halt)$/.test(pr.subclass||''))return;const nm=pr['name:latin']||pr.name;if(!nm||!f.geometry||f.geometry.type!=='Point')return;
   const c=[f.geometry.coordinates[1],f.geometry.coordinates[0]];addH('t'+Math.round(c[0]*1e5)+'_'+Math.round(c[1]*1e5),clean(nm),c)})}catch(e){}}
function nearest(){let best=null,bd=1e12;const c=cen(),cc=[c.lat,c.lng];
 for(const k in hints){const d=map.distance(cc,hints[k].coords);if(d<bd){bd=d;best=hints[k]}}return best?{h:best,d:bd}:null}
function label(){const n=nearest();btn.textContent=(on?'🚉 Hint Asli: ON':'🚉 Hint Asli: OFF')+(status?' \u2022 '+status:'');
 go.style.display=(on&&n)?'block':'none';
 if(n)go.textContent='📍 Terdekat: '+n.h.name+' ('+(n.d>=1000?(n.d/1000).toFixed(1)+' km':Math.round(n.d)+' m')+')'}
let marks=[];
function draw(){
 try{scanTiles()}catch(e){}
 marks.forEach(m=>{try{map.removeLayer(m)}catch(e){}});marks=[];layer=null;
 if(!on||!active()){go.style.display='none';return}
 layer=1;let cnt=0,err='';
 try{
  const b=map.getBounds();
  for(const k in hints){const h=hints[k];if(!b.contains(h.coords))continue;
   try{
    const m=L.marker(h.coords,{zIndexOffset:900,icon:L.divIcon({className:'',iconSize:[34,34],iconAnchor:[17,17],
     html:'<div style="width:34px;height:34px;border-radius:50%;background:#facc15;border:3px dashed #7c2d12;display:flex;align-items:center;justify-content:center;font-size:18px;box-shadow:0 0 0 6px rgba(250,204,21,.45)">🚉</div>'+(map.getZoom()>=12?'<div style="position:absolute;left:38px;top:6px;white-space:nowrap;background:#fff;color:#111;border:1px solid #7c2d12;border-radius:6px;padding:1px 5px;font:800 11px system-ui">'+h.name+'</div>':'')})});
    m.on('click',e=>{try{L.DomEvent.stopPropagation(e)}catch(x){}handleRailBuilderMapClick(h.coords)});
    m.addTo(map);marks.push(m);cnt++;
   }catch(e){err=e.message}
  }
 }catch(e){err=e.message}
 if(err)status='err: '+err;else if(!busy)status=cnt+' stasiun di layar';
 try{label()}catch(e){}}
function post(ep,q){const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
 return fetch(ep,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(q),signal:c.signal})
  .then(r=>{clearTimeout(t);if(!r.ok)throw 0;return r.json()})}
async function load(force){
 if(!active()||!on||busy)return;
 const c=cen(),key=(Math.round(c.lat*10)/10)+','+(Math.round(c.lng*10)/10);
 if(fetched[key]&&!force){draw();return}
 if(Date.now()-lastFail<10000)return;
 busy=true;status='mencari…';label();
 const q='[out:json][timeout:12];(node["railway"~"^(station|halt)$"]["name"](around:10000,'+c.lat+','+c.lng+'););out body 300;';
 try{
  const d=await Promise.any(['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.private.coffee/api/interpreter','https://lz4.overpass-api.de/api/interpreter'].map(e=>post(e,q)));
  let n=0;(d.elements||[]).forEach(e=>{if(e.lat&&e.lon&&e.tags&&e.tags.name){addH('o'+e.id,clean(e.tags.name),[e.lat,e.lon]);n++}});
  fetched[key]=1;status=n+' dari server';
 }catch(e){lastFail=Date.now();status='server gagal, pakai daftar bawaan'}
 busy=false;draw()}
const css='position:fixed;left:10px;z-index:1200;display:none;border-radius:20px;padding:6px 10px;font:800 11px system-ui;box-shadow:0 3px 10px rgba(0,0,0,.4);max-width:85vw;text-align:left;';
const btn=document.createElement('button');btn.style.cssText=css+'top:150px;background:#facc15;color:#422006;border:2px solid #7c2d12;';
btn.onclick=()=>{on=!on;if(on)load(true);else draw();label()};
const go=document.createElement('button');go.style.cssText=css+'top:190px;background:#0f172a;color:#fde047;border:2px solid #facc15;';
go.onclick=()=>{const n=nearest();if(n){map.setView(n.h.coords,Math.max(map.getZoom(),15));setTimeout(draw,600)}};
document.body.appendChild(btn);document.body.appendChild(go);btn.textContent='🚉 Hint Asli: ON';
setInterval(()=>{const a=active();btn.style.display=a?'block':'none';if(!a){go.style.display='none';if(layer)draw();return}
 if(on&&!layer)load();if(on&&layer){try{scanTiles()}catch(e){}try{label()}catch(e){}let sg='';try{const c=cen();sg=Object.keys(hints).length+'|'+map.getZoom().toFixed(1)+'|'+c.lat.toFixed(3)+','+c.lng.toFixed(3)}catch(e){}if(sg!==lastSig){lastSig=sg;draw()}}},1500);
let t=null;(function wait(){if(typeof map!=='undefined'&&map&&map.on&&!map._kcnHint){map._kcnHint=1;map.on('moveend',()=>{clearTimeout(t);t=setTimeout(load,600)})}setTimeout(wait,2000)})();
})();
