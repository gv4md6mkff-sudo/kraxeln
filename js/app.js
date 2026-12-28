/* Topos – persönlicher Kletterführer
 *
 * Datenschutz: Diese Datei enthält keine Daten. Die Führerliste (topos-index.json)
 * und die PDFs kommen aus deinem eigenen Ordner oder werden auf deinem Gerät
 * gespeichert (IndexedDB). Die Seite sendet nichts an einen Server; einzige
 * Verbindung nach außen sind die Kartenkacheln von OpenStreetMap.
 */
'use strict';
{
const TYP = {S:'Sport', B:'Bouldern', A:'Alpin / MSL', M:'Gemischt'};
const COL = {S:'#c8501e', B:'#1f6fb2', A:'#2f7d43', M:'#7a4fc9'};
const LAND = {DE:'Deutschland',LU:'Luxemburg',CH:'Schweiz',AT:'Österreich',ALP:'Alpen überregional',IT:'Italien',FR:'Frankreich',
  ES:'Spanien',PT:'Portugal',GR:'Griechenland',HR:'Kroatien',ME:'Montenegro',SI:'Slowenien',RO:'Rumänien',TR:'Türkei',TN:'Tunesien',
  MA:'Marokko',IN:'Indien',CN:'China',LA:'Laos',TH:'Thailand',NZ:'Neuseeland',US:'USA',GB:'Großbritannien',CZ:'Tschechien',NO:'Norwegen',SE:'Schweden'};
const SRC = {pdf:'Ort aus dem PDF bestätigt', titel:'Ort aus Titel/Gebiet abgeleitet', unsicher:'Ort grob geschätzt – bitte prüfen'};
const INDEX_NAME = 'topos-index.json';

const $ = s => document.querySelector(s);
const norm = s => String(s ?? '').normalize('NFC').trim().toLowerCase();
const base = p => String(p).split(/[\\/]/).pop();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const landName = c => LAND[c] || c || 'Sonstige';

/* ---------- kleine Helfer ---------- */
const LS = {get(k,d){try{return JSON.parse(localStorage.getItem('topos.'+k)) ?? d}catch(e){return d}},
            set(k,v){try{localStorage.setItem('topos.'+k, JSON.stringify(v))}catch(e){}}};
function toast(t){ const el=$('#toast'); el.textContent=t; el.classList.add('show'); clearTimeout(el._t); el._t=setTimeout(()=>el.classList.remove('show'),2800); }
function ask(msg, btns){ return new Promise(res => {
  $('#dlgMsg').textContent = msg;
  $('#dlgBtns').innerHTML = btns.map((b,i)=>`<button class="btn ${i===btns.length-1?'pri':''}" data-i="${i}">${esc(b)}</button>`).join('');
  $('#dlg').classList.add('open');
  $('#dlgBtns').onclick = e => { const b=e.target.closest('[data-i]'); if(!b) return; $('#dlg').classList.remove('open'); res(+b.dataset.i); };
});}

/* ---------- IndexedDB: 'pdf' = offline gespeicherte Topos, 'kv' = Index + Ordner-Freigabe ---------- */
let db = null;
function openDb(){ return new Promise(res => { try {
  const r = indexedDB.open('topos', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('pdf'); r.result.createObjectStore('kv'); };
  r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => res(null);
} catch(e){ res(null); } }); }
function req(store, mode, fn){ return new Promise((res, rej) => { if(!db) return res(undefined);
  try { const t=db.transaction(store, mode), q=fn(t.objectStore(store)); t.oncomplete=()=>res(q&&q.result); t.onerror=()=>rej(t.error); t.onabort=()=>rej(t.error); }
  catch(e){ rej(e); } }); }
const dbGet = (s,k) => req(s,'readonly',o=>o.get(k)).catch(()=>undefined);
const dbPut = (s,k,v) => req(s,'readwrite',o=>o.put(v,k));
const dbDel = (s,k) => req(s,'readwrite',o=>o.delete(k));
const dbKeys = s => req(s,'readonly',o=>o.getAllKeys()).catch(()=>[]);
const dbClear = s => req(s,'readwrite',o=>o.clear());

/* ---------- Daten ---------- */
let DATA = [], ALLFILES = new Map(), BYNAME = new Map();
let offline = new Set();            // Schlüssel offline gespeicherter Dateien
let dir = null, dirOk = false;      // verbundener Ordner (File System Access API)
const fkey = f => norm(f.path || f.name);

const DIR = ['N','NE','E','SE','S','SW','W','NW'], DE = {N:'N',NE:'NO',E:'O',SE:'SO',S:'S',SW:'SW',W:'W',NW:'NW'};
const asp = a => (Array.isArray(a) ? a : String(a||'').split(/[\s,;/]+/)).filter(x => DIR.includes(x));
function setIndex(json){
  const list = Array.isArray(json) ? json : (json && json.guides);
  if(!Array.isArray(list)) throw new Error('Das ist keine gültige topos-index.json');
  DATA = list.map((g,i) => ({id:g.id ?? i, n:String(g.n||'?'), c:g.c||'', r:g.r||'', t:TYP[g.t]?g.t:'S', y:g.y||null, ueb:!!g.ueb,
    src:g.src||'titel', note:g.note||'', p:(g.p||[]).filter(x=>Array.isArray(x)&&x.length===2&&isFinite(x[0])&&isFinite(x[1])),
    f:(g.f||[]).map(f=>({name:base(f.path||f.name), path:f.path||'', size:+f.size||0, mb:f.mb ?? Math.round((+f.size||0)/1e6), lbl:f.lbl||'', alt:(Array.isArray(f.alt)?f.alt:[]).map(String)})),
    k:(g.k||[]).filter(k=>Array.isArray(k.p)).map(k=>({n:String(k.n||''), p:k.p, pg:k.pg||null, fi:k.fi||0, sub:!!k.sub, a:asp(k.a), q:k.q||'', pk:Array.isArray(k.pk)?k.pk:null})),
    a:asp(g.a), aq:g.aq||'', sun:g.sun||'', pk:Array.isArray(g.pk)?g.pk:null,
    s:(Array.isArray(g.s)?g.s:[]).filter(x=>x&&x.n&&+x.pg>0).map(x=>({n:String(x.n), pg:+x.pg, fi:x.fi||0, a:asp(x.a)}))
  })).filter(g => g.p.length || g.k.length);
  ALLFILES = new Map(); BYNAME = new Map();
  DATA.forEach(g => g.f.forEach(f => { ALLFILES.set(fkey(f), {g,f}); [f.name,...f.alt].forEach(x => { const n=norm(x); BYNAME.set(n, [...(BYNAME.get(n)||[]), f]); }); }));
}
function matchFile(name, size){
  const c = BYNAME.get(norm(base(name))) || [];
  return c.length===1 ? c[0] : (c.find(f=>f.size && f.size===size) || null);
}
const isOffline = f => offline.has(fkey(f));

/* ---------- Ordner (Chrome/Edge am PC) ---------- */
const canDir = 'showDirectoryPicker' in window;
async function connectDir(h){
  dir = h; dirOk = (await h.queryPermission({mode:'read'})) === 'granted';
  await dbPut('kv','dir',h).catch(()=>{});
  if(dirOk) await loadIndexFromDir();
  updDirStat(); render(false);
}
async function loadIndexFromDir(){
  try { const fh = await dir.getFileHandle(INDEX_NAME); const json = JSON.parse(await (await fh.getFile()).text());
    setIndex(json); await dbPut('kv','index',json); return true; }
  catch(e){ if(e.name==='NotFoundError') toast(`Keine ${INDEX_NAME} im Ordner gefunden`); else toast('Index konnte nicht gelesen werden'); return false; }
}
let nameMap = null; // Dateiname -> Pfad, nur bei Bedarf aufgebaut (liest nur Namen, lädt keine Dateien)
async function walk(h, prefix, out, depth){
  for await (const [name, e] of h.entries()){
    if(name.startsWith('.')) continue;
    if(e.kind==='directory' && depth<6) await walk(e, prefix+name+'/', out, depth+1);
    else if(e.kind==='file' && /\.pdf$/i.test(name)) out.set(norm(name), prefix+name);
  }
}
async function fileFromDir(f){
  if(!dir || !dirOk) return null;
  const tryPath = async p => { let h = dir; const parts = p.split('/').filter(Boolean);
    for(let i=0;i<parts.length-1;i++) h = await h.getDirectoryHandle(parts[i]);
    return (await h.getFileHandle(parts[parts.length-1])).getFile(); };
  if(f.path){ try { return await tryPath(f.path); } catch(e){} }
  if(!nameMap){ nameMap = new Map(); try { await walk(dir,'',nameMap,0); } catch(e){} }
  for(const x of [f.name,...f.alt]){ const p = nameMap.get(norm(x)); if(p){ try { return await tryPath(p); } catch(e){} } }
  return null;
}
function updDirStat(){
  $('#btnDir').hidden = !canDir; $('#btnDirRe').hidden = !(dir && !dirOk);
  $('#dirStat').innerHTML = !canDir ? 'Dieser Browser kann keinen Ordner verbinden. Nutze Weg 2.' :
    dir ? (dirOk ? `✓ Verbunden mit „${esc(dir.name)}“.` : `Ordner „${esc(dir.name)}“ ist bekannt, braucht aber deine Freigabe.`) : 'Noch kein Ordner verbunden.';
  const bn = $('#banner');
  if(!DATA.length){ bn.hidden=false; bn.innerHTML = `<span>Noch keine Führerliste geladen.</span><button class="btn sm pri" id="bnOpen">Topos verbinden</button>`; }
  else if(GD.client && !GD.key && !gdTokenOk() && gdMap.size){ bn.hidden=false; bn.innerHTML = `<span>Für Google Drive bitte anmelden.</span><button class="btn sm pri" id="bnGd">Anmelden</button>`; }
  else if(dir && !dirOk){ bn.hidden=false; bn.innerHTML = `<span>Topos-Ordner braucht deine Freigabe.</span><button class="btn sm pri" id="bnRe">Freigeben</button>`; }
  else bn.hidden = true;
}
$('#banner').addEventListener('click', async e => { if(e.target.id==='bnOpen') openPanel(); if(e.target.id==='bnRe') reGrant();
  if(e.target.id==='bnGd'){ try { await gdSignIn(); toast('Mit Google angemeldet'); updDirStat(); render(false); } catch(err){ toast(err.message); } } });
async function reGrant(){ if(!dir) return; try { dirOk = (await dir.requestPermission({mode:'read'}))==='granted'; } catch(e){ dirOk=false; }
  if(dirOk){ nameMap=null; await loadIndexFromDir(); } updDirStat(); render(false); }
$('#btnDir').onclick = async () => { try { const h = await window.showDirectoryPicker({id:'topos', mode:'read'}); nameMap=null; await connectDir(h); toast('Ordner verbunden'); }
  catch(e){ if(e.name!=='AbortError') toast('Ordner konnte nicht verbunden werden'); } };
$('#btnDirRe').onclick = reGrant;

/* ---------- Google Drive (Standardquelle) ----------
 * Ordner-Links, API-Schlüssel und Client-ID stehen NICHT im Code. Du trägst sie in der App ein,
 * sie bleiben nur auf diesem Gerät (localStorage). Abrufe gehen direkt vom Browser zu Google. */
let GD = Object.assign({links:'', key:'', client:''}, LS.get('gd', {}));
let gdToken = null, gdTokenExp = 0, gdMap = new Map(), gdIndexId = null;
const GAPI = 'https://www.googleapis.com/drive/v3/', FOLDER = 'application/vnd.google-apps.folder';
const folderId = s => { const t = String(s).trim(); const m = t.match(/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/) || t.match(/^([\w-]{20,})$/); return m ? m[1] : null; };
const gdTokenOk = () => !!gdToken && Date.now() < gdTokenExp;
const gdAuthOk = () => !!GD.key || gdTokenOk();
function gdUrl(path, params){ const q = new URLSearchParams({supportsAllDrives:'true', ...params}); if(!gdTokenOk() && GD.key) q.set('key', GD.key); return GAPI + path + '?' + q; }
const gdHeaders = extra => Object.assign(gdTokenOk() ? {Authorization:'Bearer '+gdToken} : {}, extra || {});
async function gdFetch(path, params, extra){
  const r = await fetch(gdUrl(path, params), {headers:gdHeaders(extra)});
  if(r.status===401 || r.status===403 || r.status===404) throw new Error('Kein Zugriff. Ist der Ordner für „Jeder mit dem Link“ freigegeben, oder bist du mit Google angemeldet?');
  if(!r.ok && r.status!==206) throw new Error('Google Drive meldet Fehler ' + r.status);
  return r;
}
async function gdList(id, prefix, out, depth){
  let pageToken = '';
  do {
    const j = await (await gdFetch('files', {q:`'${id}' in parents and trashed=false`, pageSize:'1000', includeItemsFromAllDrives:'true',
      fields:'nextPageToken,files(id,name,mimeType,size,shortcutDetails)', ...(pageToken ? {pageToken} : {})})).json();
    for(const f of j.files || []){
      const sc = f.shortcutDetails, mt = sc ? sc.targetMimeType : f.mimeType, fid = sc ? sc.targetId : f.id;
      if(mt===FOLDER){ if(depth < 6) await gdList(fid, prefix + f.name + '/', out, depth+1); }
      else if(f.name===INDEX_NAME){ if(!gdIndexId) gdIndexId = fid; }
      else if(/\.pdf$/i.test(f.name) || mt==='application/pdf'){ const n = norm(f.name); out.set(n, [...(out.get(n)||[]), {id:fid, size:+f.size||0, path:prefix+f.name}]); }
    }
    pageToken = j.nextPageToken || '';
  } while(pageToken);
}
async function gdScan(){
  const ids = GD.links.split(/\s+/).map(folderId).filter(Boolean);
  if(!ids.length) throw new Error('Bitte mindestens einen Ordner-Link eintragen.');
  if(!gdAuthOk()) throw new Error('Bitte einen API-Schlüssel eintragen oder mit Google anmelden.');
  const out = new Map(); gdIndexId = null;
  for(const id of ids) await gdList(id, '', out, 0);
  gdMap = out; await dbPut('kv', 'gdList', {files:[...out], idx:gdIndexId}).catch(()=>{});
  if(gdIndexId){ try { const json = await (await gdFetch('files/'+gdIndexId, {alt:'media'})).json(); setIndex(json); await dbPut('kv','index',json); } catch(e){} }
  return out;
}
function gdEntry(f){ const c = [f.name,...f.alt].flatMap(x => gdMap.get(norm(x)) || []); return c.find(e => f.size && e.size===f.size) || c[0] || null; }
const gdCan = f => gdAuthOk() && !!gdEntry(f);
function loadGis(){ if(!GD.client || window.google?.accounts?.oauth2 || document.getElementById('gis')) return;
  const sc = document.createElement('script'); sc.id = 'gis'; sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; document.head.appendChild(sc); }
function gdSignIn(){ return new Promise((res, rej) => {
  if(!GD.client) return rej(new Error('Bitte zuerst eine OAuth-Client-ID eintragen und speichern.'));
  if(!window.google?.accounts?.oauth2){ loadGis(); return rej(new Error('Google-Anmeldung lädt noch – bitte gleich nochmal tippen.')); }
  google.accounts.oauth2.initTokenClient({client_id:GD.client, scope:'https://www.googleapis.com/auth/drive.readonly',
    callback:t => { if(t.error) return rej(new Error('Anmeldung abgebrochen')); gdToken = t.access_token; gdTokenExp = Date.now() + ((+t.expires_in||3600)-60)*1000; res(); }}).requestAccessToken();
}); }
function updGdStat(){
  $('#gdLinks').value = GD.links; $('#gdKey').value = GD.key; $('#gdClient').value = GD.client;
  let n = 0; gdMap.forEach(v => n += v.length);
  const st = !GD.links ? 'Noch kein Google-Drive-Ordner eingetragen.' :
    `${n ? `<b>${n}</b> PDFs in Google Drive gefunden.` : 'Ordner noch nicht eingelesen.'}` +
    (GD.key ? ' Zugriff per API-Schlüssel.' : gdTokenOk() ? ' ✓ Mit Google angemeldet.' : GD.client ? ' Bitte mit Google anmelden.' : ' Es fehlt ein API-Schlüssel.');
  $('#gdStat').innerHTML = st;
}
$('#gdSave').onclick = async () => {
  GD = {links:$('#gdLinks').value.trim(), key:$('#gdKey').value.trim(), client:$('#gdClient').value.trim()}; LS.set('gd', GD); loadGis();
  $('#gdStat').textContent = 'Lese Google Drive ein …';
  try { const m = await gdScan(); let n = 0; m.forEach(v => n += v.length); toast(`${n} PDFs in Google Drive gefunden`); }
  catch(e){ toast(e.message); }
  updGdStat(); updDirStat(); render(false);
};
$('#gdSignIn').onclick = async () => { GD.client = $('#gdClient').value.trim(); LS.set('gd', GD);
  try { await gdSignIn(); toast('Mit Google angemeldet'); if(GD.links) { await gdScan(); render(false); } } catch(e){ toast(e.message); } updGdStat(); };

/* ---------- Quellen: offline → Google Drive → lokaler Ordner ---------- */
function blobSource(b){ return {size:b.size, async init(){ this.head = new Uint8Array(await b.slice(0, Math.min(b.size, 262144)).arrayBuffer()); },
  read:async (x,y) => new Uint8Array(await b.slice(x,y).arrayBuffer())}; }
function gdSource(e){ let whole = null;   // lädt nur die Teile, die gerade angezeigt werden (HTTP-Range)
  return {size:e.size, label:'Google Drive',
    async init(){
      const r = await gdFetch('files/'+e.id, {alt:'media'}, {Range:'bytes=0-262143'});
      if(r.status===206){ const cr = r.headers.get('Content-Range'), tot = cr && +cr.split('/')[1]; if(tot) this.size = tot; this.head = new Uint8Array(await r.arrayBuffer());
        if(!this.size){ const m = await (await gdFetch('files/'+e.id, {fields:'size'})).json(); this.size = +m.size; } }
      else { whole = await r.blob(); this.size = whole.size; this.head = new Uint8Array(await whole.slice(0,262144).arrayBuffer()); }
    },
    async read(x,y){ if(whole) return new Uint8Array(await whole.slice(x,y).arrayBuffer());
      const r = await gdFetch('files/'+e.id, {alt:'media'}, {Range:`bytes=${x}-${y-1}`});
      if(r.status===200){ whole = await r.blob(); return new Uint8Array(await whole.slice(x,y).arrayBuffer()); }
      return new Uint8Array(await r.arrayBuffer()); }
  }; }
async function getSource(f){
  const b = await dbGet('pdf', fkey(f)); if(b) return Object.assign(blobSource(b), {label:'offline'});
  const e = gdAuthOk() && gdEntry(f); if(e) return gdSource(e);
  const file = await fileFromDir(f); if(file) return Object.assign(blobSource(file), {label:'Ordner'});
  return null;
}
const canOpen = f => isOffline(f) || gdCan(f) || dirOk;

/* ---------- Karte ---------- */
const map = L.map('map', {zoomControl:false, worldCopyJump:true, minZoom:2, maxZoom:18}).setView([46.3,8.2], 6);
L.control.zoom({position:'bottomright'}).addTo(map);
// Grundkarte für unterwegs ohne Netz: eigene Ebene UNTER den OpenStreetMap-Kacheln,
// damit sie nur dort sichtbar ist, wo (noch) keine Kachel geladen ist.
map.createPane('base'); map.getPane('base').style.zIndex = 150; map.getPane('base').style.pointerEvents = 'none';
const baseRenderer = L.svg({pane:'base'});
fetch('vendor/basemap/ne50m.json').then(r=>r.json()).then(g => {
  L.geoJSON(g.land, {pane:'base', renderer:baseRenderer, style:{color:'#b9b1a0',weight:.6,fillColor:'#efeadf',fillOpacity:1}, interactive:false}).addTo(map);
  L.geoJSON(g.borders, {pane:'base', renderer:baseRenderer, style:{color:'#9d9584',weight:.8,dashArray:'3 3',fill:false}, interactive:false}).addTo(map);
}).catch(()=>{});
const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:18,
  attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Höhen: AWS Terrain Tiles'}).addTo(map);
const mkCluster = () => L.markerClusterGroup({showCoverageOnHover:false, maxClusterRadius:42});
let cluster = mkCluster(); map.addLayer(cluster);
const cragLayer = L.layerGroup();
let favs = new Set(LS.get('favs', []));
let typeOn = new Set(LS.get('types', Object.keys(TYP)));
let onlyLocal = false, onlyFav = false;
function icon(g, sub){
  const cl = 'mk'+(g.ueb&&!sub?' ueb':'')+(sub?' sub':'')+(favs.has(g.id)?' fav':''), s = sub?12:18;
  return L.divIcon({className:'', html:`<div class="${cl}" style="background:${COL[g.t]}"></div>`, iconSize:[s,s], iconAnchor:[s/2,s/2]});
}

/* ---------- Filter & Liste ---------- */
const hay = g => norm([g.n,g.r,landName(g.c),TYP[g.t],g.y||'',...g.f.map(f=>f.name),...g.k.map(k=>k.n),...g.s.map(x=>x.n)].join(' '));
function matches(g){
  if(!typeOn.has(g.t)) return false;
  if(onlyLocal && !g.f.some(isOffline)) return false;
  if(onlyFav && !favs.has(g.id)) return false;
  if(dirOn.size && !dirHit(g.a) && !g.k.some(k => kDir(k)) && !g.s.some(x => dirHit(x.a))) return false;
  const q = norm($('#q').value); return !q || q.split(/\s+/).every(w => hay(g).includes(w));
}
let visible = [], qT = 0;
/* ---------- Ausrichtung und Sonne ---------- */
let dirOn = new Set(), sunMode = '', sunH = 13, sunD = isoToday();
function isoToday(){ const d = new Date(); return new Date(d - d.getTimezoneOffset()*6e4).toISOString().slice(0,10); }
const aTxt = a => a.map(d => DE[d]).join(' · ');
const hm = m => String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.round(m%60)).padStart(2,'0');
const dirHit = a => a.some(d => dirOn.has(d));
/* Ausrichtung aus dem Führer, sonst Hangrichtung aus dem Höhenmodell (nur wenn schon berechnet) */
function kAsp(k){ if(k.a.length) return k.a; const t = terr.get(tkey(k.p)); return t && t.sl >= 12 ? [DIR[Math.round(t.as/45)%8]] : []; }
const kDir = k => !dirOn.size || dirHit(kAsp(k));
function kSun(g,k){ if(!sunMode) return true; const t = terr.get(tkey(k.p)); if(!t) return false;
  const lit = isLit(k.p, t, g.t==='B' ? [] : k.a, dayStart(sunD, tzOf(g,k.p)) + sunH*36e5); return sunMode==='sun' ? lit : !lit; }
function compass(a, size=22){
  const c = 12, wedge = d => { const m = DIR.indexOf(d)*45-90, p = x => `${(c+10*Math.cos(x*Math.PI/180)).toFixed(1)},${(c+10*Math.sin(x*Math.PI/180)).toFixed(1)}`; return `<path d="M${c},${c}L${p(m-22.5)}A10,10 0 0 1 ${p(m+22.5)}Z" fill="#e0662b"/>`; };
  return `<svg class="cmp" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#8b8475"/>${a.map(wedge).join('')}<path d="M12 1.5v3" stroke="#1c1b19" stroke-width="1.6"/></svg>`; }
const aBadge = (a, est) => a.length ? `<span class="ab" title="Ausrichtung ${aTxt(a)}${est?' (Hang)':''}">${compass(a)}${est?'≈ ':''}${aTxt(a)}</span>` : '';

/* Höhenmodell: freie Terrarium-Kacheln (AWS Open Data). Nur Kachelnummern gehen raus, keine Führerdaten. */
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/', demT = new Map(), terr = new Map();
const tkey = p => p[0].toFixed(4)+','+p[1].toFixed(4);
function demTile(x,y){ const k = x+'/'+y; if(!demT.has(k)) demT.set(k, (async () => {
    const r = await fetch(DEM+k+'.png'); if(!r.ok) throw new Error('Höhendaten nicht erreichbar'); const bl = await r.blob(); let bm;
    try { bm = await createImageBitmap(bl, {colorSpaceConversion:'none', premultiplyAlpha:'none'}); } catch(e){ bm = await createImageBitmap(bl); }
    const c = document.createElement('canvas'); c.width = c.height = 256; const x2 = c.getContext('2d', {willReadFrequently:true}); x2.drawImage(bm,0,0);
    const d = x2.getImageData(0,0,256,256).data, h = new Float32Array(65536); for(let i=0;i<65536;i++) h[i] = d[i*4]*256 + d[i*4+1] + d[i*4+2]/256 - 32768; return h; })().catch(e => { demT.delete(k); throw e; }));
  return demT.get(k); }
const RAD = Math.PI/180;
const pxy = (la,lo) => { const n = 1024*256; return [(lo+180)/360*n-.5, (1-Math.asinh(Math.tan(la*RAD))/Math.PI)/2*n-.5]; };
async function terrainAt(p){
  const [la,lo] = p, cos = Math.cos(la*RAD), R = 22000, T = new Map();
  const [xa,ya] = pxy(la+R/111200, lo-R/(111200*cos)), [xb,yb] = pxy(la-R/111200, lo+R/(111200*cos)), jobs = [];
  for(let x=Math.floor(xa/256); x<=Math.floor(xb/256)+0; x++) for(let y=Math.floor(ya/256); y<=Math.floor(yb/256); y++) jobs.push(demTile(x,y).then(h => T.set(x*2048+y,h), () => {}));
  await Promise.all(jobs);
  const H = (a,o) => { const [x,y] = pxy(a,o), x0 = Math.floor(x), y0 = Math.floor(y), fx = x-x0, fy = y-y0; let v = 0;
    for(let q=0;q<4;q++){ const X = x0+(q&1), Y = y0+(q>>1), t = T.get((X>>8)*2048+(Y>>8)); if(!t) return null; v += t[(Y&255)*256+(X&255)] * ((q&1)?fx:1-fx) * ((q>>1)?fy:1-fy); } return v; };
  const off = (d,az) => [la+d*Math.cos(az*RAD)/111200, lo+d*Math.sin(az*RAD)/(111200*cos)];
  const e = H(la,lo); if(e===null) throw new Error('Höhendaten nicht erreichbar');
  const gx = H(...off(150,90))-H(...off(150,270)), gy = H(...off(150,0))-H(...off(150,180)), hz = [];
  for(let az=0; az<360; az+=3){ let m = -5; for(let d=150; d<R; d += Math.max(90,d*.03)){ const q = H(...off(d,az)); if(q===null) break; const v = Math.atan2(q-e-3-d*d*.87/12742000, d)/RAD; if(v>m) m = v; } hz.push(Math.round(m*10)/10); }
  return {e:Math.round(e), sl:Math.round(Math.atan(Math.hypot(gx,gy)/300)/RAD), as:Math.round((Math.atan2(-gx,-gy)/RAD+360)%360), hz};
}
function sunPos(la,lo,ms){   // NOAA-Näherung: Höhe und Azimut der Sonne in Grad
  const d = new Date(ms), doy = (Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-Date.UTC(d.getUTCFullYear(),0,0))/864e5, ut = d.getUTCHours()+d.getUTCMinutes()/60;
  const g = 2*Math.PI/365*(doy-1+(ut-12)/24), S = Math.sin, C = Math.cos;
  const eq = 229.18*(.000075+.001868*C(g)-.032077*S(g)-.014615*C(2*g)-.040849*S(2*g)), de = .006918-.399912*C(g)+.070257*S(g)-.006758*C(2*g)+.000907*S(2*g)-.002697*C(3*g)+.00148*S(3*g);
  const ha = ((ut*60+eq+4*lo)/4-180)*RAD, p = la*RAD;
  return [Math.asin(S(p)*S(de)+C(p)*C(de)*C(ha))/RAD, (Math.atan2(S(ha), C(ha)*S(p)-Math.tan(de)*C(p))/RAD+180+360)%360]; }
function isLit(p, t, a, ms){ const [el,az] = sunPos(p[0],p[1],ms), k = az/3, i = Math.floor(k)%120, f = k-Math.floor(k);
  if(el <= Math.max(-.3, t.hz[i]*(1-f)+t.hz[(i+1)%120]*f)) return false;
  return !a.length || a.some(d => Math.cos((az-DIR.indexOf(d)*45)*RAD)*Math.cos(el*RAD) > .05); }
const TZ = {PT:'Europe/Lisbon',GR:'Europe/Athens',RO:'Europe/Bucharest',TR:'Europe/Istanbul',TN:'Africa/Tunis',CN:'Asia/Shanghai',IN:'Asia/Kolkata',LA:'Asia/Vientiane',NZ:'Pacific/Auckland',GB:'Europe/London'};
const tzOf = (g,p) => g.c==='US' ? (p[0]>52 ? 'America/Anchorage' : p[1]<-114.1 ? 'America/Los_Angeles' : 'America/Denver') : TZ[g.c] || 'Europe/Berlin';
function dayStart(iso, tz){ const u = Date.parse(iso+'T12:00:00Z'), f = new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',day:'2-digit',hourCycle:'h23'}).formatToParts(new Date(u));
  const v = t => +f.find(x => x.type===t).value, dd = v('day')-new Date(u).getUTCDate(); return u - ((dd===0?0:(dd===1||dd<-1)?1:-1)*1440 + v('hour')*60 + v('minute'))*6e4; }
function sunWin(p, t, a, iso, tz){ const s = dayStart(iso,tz), o = []; let on = null;
  for(let m=0;m<=1440;m+=5){ const l = m<1440 && isLit(p,t,a,s+m*6e4); if(l && on===null) on = m; if(!l && on!==null){ if(m-on>=10) o.push([on,m]); on = null; } } return o; }
const terrFail = new Set(); let terrBusy = false, terrErr = '', terrSaved = 0;
async function loadTerrain(list){
  if(terrBusy) return; terrBusy = true; terrErr = ''; let n = 0;
  const todo = [...new Map(list.map(p => [tkey(p),p])).values()].slice(0,500);
  let ok = 0; for(const p of todo){ if(!terr.has(tkey(p))) try { terr.set(tkey(p), await terrainAt(p)); ok++; } catch(e){ terrFail.add(tkey(p)); } if(++n%25===0){ $('#fNote').textContent = `Berechne Sonne … ${n} von ${todo.length}`; await new Promise(r => setTimeout(r)); } }
  if(!ok && todo.length) terrErr = 'Für die Sonnenberechnung wird einmal Internet gebraucht.';
  terrBusy = false; if(terr.size > terrSaved){ terrSaved = terr.size; dbPut('kv','terr',[...terr].slice(-3000)).catch(()=>{}); }
  drawCrags();
}
function sunNote(n){ const e = $('#fNote'); if(!e || $('#fpanel').hidden) return;
  e.textContent = (!n && terrErr) || (sunMode && map.getZoom()<9 ? 'Zoome weiter hinein: Sonne und Schatten werden für den sichtbaren Ausschnitt berechnet.' : (dirOn.size||sunMode) && map.getZoom()>=9 ? `${n||0} passende Punkte im Ausschnitt` : 'Ausrichtung aus den Führern. Wo sie fehlt, zählt die Hangrichtung.'); }
function drawFilter(){
  const b = d => `<button class="dbtn ${dirOn.has(d)?'on':''}" data-d="${d}" aria-pressed="${dirOn.has(d)}">${DE[d]}</button>`;
  $('#fpanel').innerHTML = `<div class="fr"><b>Ausrichtung</b><button class="lnk" data-p="S">Südseitig</button><button class="lnk" data-p="N">Nordseitig</button><button class="lnk" data-p="">Alle</button></div>
    <div class="dirs">${DIR.map(b).join('')}</div>
    <div class="fr"><b>Sonne</b><span class="seg">${[['','egal'],['sun','sonnig'],['shade','schattig']].map(([v,t]) => `<button data-s="${v}" class="${sunMode===v?'on':''}">${t}</button>`).join('')}</span></div>
    <div class="fr sr" ${sunMode?'':'hidden'}><label>um <output id="fH">${hm(sunH*60)}</output><input type="range" id="fHr" min="6" max="21" step="0.5" value="${sunH}" aria-label="Uhrzeit"></label><input type="date" id="fD" value="${sunD}" aria-label="Datum"></div>
    <div class="hint" id="fNote" role="status"></div>`; sunNote(cragLayer.getLayers().length);
}
$('#fpanel').addEventListener('click', e => { const t = e.target.closest('button'); if(!t) return;
  if(t.dataset.d) dirOn.has(t.dataset.d) ? dirOn.delete(t.dataset.d) : dirOn.add(t.dataset.d);
  else if('p' in t.dataset) dirOn = new Set({S:['SE','S','SW'],N:['NW','N','NE'],'':[]}[t.dataset.p]);
  else if('s' in t.dataset) sunMode = t.dataset.s;
  terrFail.clear(); terrErr = ''; renderChips(); drawFilter(); render(false); });
$('#fpanel').addEventListener('input', e => { if(e.target.id==='fHr'){ sunH = +e.target.value; $('#fH').textContent = hm(sunH*60); clearTimeout(qT); qT = setTimeout(() => { renderChips(); drawCrags(); }, 120); } });
$('#fpanel').addEventListener('change', e => { if(e.target.id==='fD' && e.target.value){ sunD = e.target.value; drawCrags(); } });
/* Sonnenbalken in der Detailansicht */
async function sunBox(el, g, p, a, pk){
  const tz = tzOf(g,p), wall = g.t==='B' ? [] : a, nav = pk || p;
  const links = `<div class="row"><a class="btn sm" href="https://www.google.com/maps/dir/?api=1&destination=${nav.join(',')}" target="_blank" rel="noopener noreferrer">Route ${pk?'zum Parkplatz':'hierher'}</a><a class="btn sm" href="https://condicaster.wtf/" target="_blank" rel="noopener noreferrer">Wetter auf CondiCaster</a></div>`;
  el.innerHTML = '<div class="hint">Berechne Sonne …</div>' + links;
  let t = terr.get(tkey(p)); if(!t) try { t = await terrainAt(p); terr.set(tkey(p),t); dbPut('kv','terr',[...terr].slice(-3000)).catch(()=>{}); } catch(e){ el.innerHTML = '<div class="hint">Für die Sonnenberechnung wird einmal Internet gebraucht.</div>' + links; return; }
  const draw = () => { const w = sunWin(p,t,wall,sunD,tz), pc = m => ((Math.min(1320,Math.max(300,m))-300)/10.2).toFixed(1), today = sunD===isoToday(), now = (Date.now()-dayStart(sunD,tz))/6e4, dt = new Date(sunD+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'long'});
    el.innerHTML = `<div class="sunh"><b>${today?'Heute':dt}: ${w.length ? 'Sonne '+w.map(x => hm(x[0])+'–'+hm(x[1])).join(', ') : 'keine direkte Sonne'}</b><input type="date" value="${sunD}" aria-label="Datum"></div>
      <div class="bar2" role="img" aria-label="Sonnenzeiten zwischen 5 und 22 Uhr">${w.map(x => `<i style="left:${pc(x[0])}%;width:${(pc(x[1])-pc(x[0])).toFixed(1)}%"></i>`).join('')}${today && now>300 && now<1320 ? `<u style="left:${pc(now)}%"></u>` : ''}</div><div class="ticks"><span>6</span><span>9</span><span>12</span><span>15</span><span>18</span><span>21</span></div>
      <div class="hint">${t.e} m ü. M.${wall.length ? '' : t.sl>=12 ? ` · Hang nach ${DE[DIR[Math.round(t.as/45)%8]]}` : ''} · berechnet aus ${wall.length?'Wandausrichtung und ':''}Gelände, ohne Bäume und Wolken</div>${links}`;
    el.querySelector('input').onchange = e => { if(e.target.value){ sunD = e.target.value; draw(); } }; };
  draw();
}
function render(fit){
  visible = DATA.filter(matches);
  map.removeLayer(cluster); cluster = mkCluster(); map.addLayer(cluster); cragLayer.clearLayers();
  const ms = [];
  visible.forEach(g => {
    const pts = (!g.k.length || g.ueb) ? g.p : g.p.slice(0,1);
    pts.forEach((pt,i) => { const m = L.marker(pt, {icon:icon(g,i>0), title:g.n}); m.on('click', () => openDetail(g)); ms.push(m); });
  });
  cluster.addLayers(ms); drawCrags(); renderList();
  if(fit && visible.length){ const pts = visible.flatMap(g => g.k.length ? g.k.map(k=>k.p) : g.p);
    map.fitBounds(L.latLngBounds(pts), {padding:[40,40], maxZoom:11}); }
}
const cragCanvas = L.canvas({padding:.3});
/* Klettergärten im sichtbaren Ausschnitt. Gleiche Koordinate = ein Punkt mit mehreren Namen. */
function drawCrags(){
  cragLayer.clearLayers();
  if(map.getZoom() < 9){ if(!map.hasLayer(cluster)) map.addLayer(cluster); if(map.hasLayer(cragLayer)) map.removeLayer(cragLayer); sunNote(); return; }
  if(!map.hasLayer(cragLayer)) map.addLayer(cragLayer);
  const bb = map.getBounds().pad(.05), pos = new Map(), need = [];
  const hideG = !!sunMode; if(hideG && map.hasLayer(cluster)) map.removeLayer(cluster); if(!hideG && !map.hasLayer(cluster)) map.addLayer(cluster);
  // Bouldergebiete zählen mit ihrem Hauptpunkt mit, sobald nach Sonne gefiltert wird
  visible.forEach(g => (sunMode && g.t==='B' && !g.ueb ? [...g.k, {n:g.n, p:g.p[0], a:g.a, q:'', main:true}] : g.k).forEach((k,i) => {
    if(!bb.contains(k.p)) return;
    if((sunMode || (dirOn.size && !k.a.length)) && !terr.has(tkey(k.p))) { if(!terrFail.has(tkey(k.p))) need.push(k.p); return; }
    if(!kDir(k) || !kSun(g,k)) return;
    const key = g.t+k.p.join(); if(!pos.has(key)) pos.set(key, []); pos.get(key).push({g,k,i}); }));
  pos.forEach(L_ => { const {g,k,i} = L_[0], rough = k.q==='ort' || k.q==='ref';
    const c = L.circleMarker(k.p, {renderer:cragCanvas, radius:k.sub?4:6, color:rough?COL[g.t]:'#fff', weight:rough?2:1.5, fillColor:rough?'#fff':COL[g.t], fillOpacity:.95});
    const names = [...new Set(L_.map(x => x.k.n + (x.k.a.length ? ' · '+aTxt(x.k.a) : '')))];
    c.bindTooltip(names.slice(0,4).map(esc).join('<br>') + (names.length>4 ? `<br>+ ${names.length-4} weitere` : '') + (rough ? '<br><i>ungefähre Lage</i>' : k.q==='park' ? '<br><i>Parkplatz</i>' : ''), {className:'cl', direction:'top', offset:[0,-4]});
    c.on('click', () => openDetail(g,false,k.main?null:i)); cragLayer.addLayer(c); });
  sunNote(pos.size);
  if(need.length) loadTerrain(need);
}
map.on('moveend', drawCrags);
function renderList(){
  const nOff = DATA.filter(g=>g.f.some(isOffline)).length;
  $('#cnt').textContent = DATA.length ? `${visible.length} von ${DATA.length} Führern` : 'Keine Führerliste';
  $('#cntLoc').textContent = (gdMap.size && gdAuthOk() ? 'Google Drive · ' : '') + (dirOk ? 'Ordner · ' : '') + (nOff ? `${nOff} offline` : 'nichts offline');
  if(!DATA.length){ $('#list').innerHTML = `<div class="empty">Tippe oben rechts auf das Ordner-Symbol und verbinde deinen Topos-Ordner oder lade die <code>${INDEX_NAME}</code>.</div>`; return; }
  if(!visible.length){ $('#list').innerHTML = '<div class="empty">Keine Treffer.</div>'; return; }
  const by = {}; visible.forEach(g => (by[g.c] = by[g.c] || []).push(g));
  const order = [...Object.keys(LAND).filter(k=>by[k]), ...Object.keys(by).filter(k=>!LAND[k])];
  $('#list').innerHTML = order.map(k => `<div class="grp">${esc(landName(k))} · ${by[k].length}</div>` +
    by[k].sort((a,b)=>a.n.localeCompare(b.n,'de')).map(g => `<button class="it" data-id="${esc(g.id)}"><span class="sw" style="background:${COL[g.t]}"></span>
      <span class="tx"><div class="nm">${favs.has(g.id)?'★ ':''}${esc(g.n)}</div><div class="rg">${esc(g.r)}${g.y?' · '+esc(g.y):''}${g.k.length?' · '+(dirOn.size ? g.k.filter(kDir).length+' von '+g.k.length+' passend' : g.k.length+' Klettergärten'):g.s.length?' · '+g.s.length+' Kapitel':''}</div></span>
      ${g.f.some(isOffline)?'<span class="bd loc">offline</span>':''}</button>`).join('')).join('');
}
function renderChips(){
  $('#chips').innerHTML = `<button class="chip ${dirOn.size||sunMode?'sel':''}" data-f="asp">☀ Ausrichtung${dirOn.size?': '+aTxt(DIR.filter(d=>dirOn.has(d))):''}${sunMode?(sunMode==='sun'?' · sonnig ':' · schattig ')+hm(sunH*60):''}</button>` + Object.entries(TYP).map(([k,v]) => `<button class="chip ${typeOn.has(k)?'':'off'}" data-t="${k}"><span class="dot" style="background:${COL[k]}"></span>${v}</button>`).join('') +
    `<button class="chip ${onlyFav?'sel':''}" data-f="fav">★ Favoriten</button><button class="chip ${onlyLocal?'sel':''}" data-f="loc">Nur offline</button>`;
}
$('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if(!b) return;
  if(b.dataset.t){ const t=b.dataset.t; typeOn.has(t)?typeOn.delete(t):typeOn.add(t); if(!typeOn.size) typeOn=new Set(Object.keys(TYP)); LS.set('types',[...typeOn]); }
  if(b.dataset.f==='asp'){ $('#fpanel').hidden = !$('#fpanel').hidden; drawFilter(); return; }
  if(b.dataset.f==='fav') onlyFav=!onlyFav; if(b.dataset.f==='loc') onlyLocal=!onlyLocal;
  renderChips(); render(false); });
$('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => render(true), 250); });

/* ---------- Detailansicht ---------- */
let cur = null;
/* Sektoren und Kapitel aus dem Inhaltsverzeichnis: haben keine Koordinaten, springen aber auf die Seite */
function secRows(g, q){
  const w = norm(q||'').split(/\s+/).filter(Boolean), multi = new Set(g.s.map(x=>x.fi)).size > 1; let last = null;
  const hits = g.s.filter(x => { const n = norm(x.n); return w.every(y => n.includes(y)) && (w.length || !dirOn.size || dirHit(x.a)); });
  if(!hits.length) return '<div class="empty">Kein passendes Kapitel.</div>';
  return hits.map(x => { const f = g.f[x.fi]; let h = '';
    if(multi && x.fi!==last){ last = x.fi; h = `<div class="sech">${esc(f ? (f.lbl||f.name) : '')}</div>`; }
    return h + `<button class="sec" data-view="${x.fi}" data-pg="${x.pg}"><span>${esc(x.n)}${aBadge(x.a)}</span><small>S. ${x.pg}</small></button>`; }).join('');
}
const secHtml = g => g.s.length ? `<div id="secBox"><h4>Sektoren und Kapitel (${g.s.length})</h4><p class="hint">Aus dem Inhaltsverzeichnis des Führers, ohne Position auf der Karte.</p><div id="secL"></div></div>` : '';
const findHtml = g => g.k.length + g.s.length > 8 ? '<input id="secQ" class="secq" type="search" placeholder="In diesem Führer suchen" aria-label="Klettergärten und Kapitel suchen" autocomplete="off">' : '';
function filterDetail(g, q){
  const w = norm(q||'').split(/\s+/).filter(Boolean), ok = n => { const x = norm(n); return w.every(y => x.includes(y)); };
  g.k.forEach((k,i) => { const el = $('#crag'+i); if(!el) return; el.hidden = !(ok(k.n) && (w.length || kDir(k))); const nx = el.nextElementSibling; if(nx && nx.classList.contains('sunb')) nx.hidden = el.hidden; });
  const cb = $('#cragBox'); if(cb) cb.hidden = w.length>0 && !g.k.some(k => ok(k.n));
  const sb = $('#secBox'); if(sb){ sb.hidden = w.length>0 && !g.s.some(x => ok(x.n)) && g.k.some(k => ok(k.n)); $('#secL').innerHTML = secRows(g, q); }
}
const byId = id => DATA.find(g => String(g.id) === String(id));
function openDetail(g, fly, ci){
  cur = g;
  if(fly){ const pts = g.k.length ? g.k.map(k=>k.p) : g.p;
    pts.length>1 ? map.fitBounds(L.latLngBounds(pts), {padding:[60,60], maxZoom:12}) : map.setView(pts[0], Math.max(map.getZoom(),10)); }
  if(ci != null) map.setView(g.k[ci].p, Math.max(map.getZoom(),13));
  const files = g.f.map((f,fi) => { const off = isOffline(f), k = fkey(f);
    return `<div class="file">${f.lbl?`<div style="font-weight:600;font-size:14px;margin-bottom:2px">${esc(f.lbl)}</div>`:''}
      <div class="fn">${esc(f.path||f.name)}${f.mb?' · '+f.mb+' MB':''}${off?' · <b>offline gespeichert</b>':''}</div><div class="row">
      ${canOpen(f) ? `<button class="btn ok" data-view="${fi}" data-pg="1">Öffnen${!off&&gdCan(f)?' (Drive)':''}</button>` : ''}
      ${!off && (gdCan(f)||dirOk) ? `<button class="btn" data-save="${fi}">Offline speichern</button>` : ''}
      ${!off ? `<label class="btn ${canOpen(f)?'':'pri'}">${canOpen(f)?'Datei wählen':'Vom Gerät holen'}<input type="file" accept="application/pdf,.pdf" hidden data-add="${esc(k)}"></label>` : ''}
      ${off ? `<button class="btn sm" data-del="${esc(k)}">Offline entfernen</button>` : ''}</div></div>`; }).join('');
  const crags = g.k.length ? `<div id="cragBox"><h4>Klettergärten (${g.k.length})</h4>` + g.k.map((k,i) => `<div class="crag ${i===ci?'hl':''}" id="crag${i}">
      <span class="cn">${k.sub?'↳ ':''}${esc(k.n)}${k.pg?` <small>· S. ${esc(k.pg)}</small>`:''}${k.q==='ort'||k.q==='ref'?' <small>· ungefähre Lage</small>':k.q==='park'?' <small>· Parkplatz</small>':''}${aBadge(k.a)}</span>
      <button class="btn sm" data-sun="${i}" aria-label="Sonne und Route für ${esc(k.n)}">☀</button><button class="btn sm" data-fly="${i}">Karte</button>
      ${k.pg ? `<button class="btn sm ${g.f[k.fi]&&canOpen(g.f[k.fi])?'ok':''}" data-view="${k.fi}" data-pg="${esc(k.pg)}">Topo</button>` : ''}</div>`).join('') + '</div>' : '';
  $('#dBody').innerHTML = `<div style="display:flex;align-items:flex-start;gap:4px">
      <button class="star ${favs.has(g.id)?'on':''}" id="dStar" aria-label="Favorit">★</button><h3>${esc(g.n)}</h3></div>
    <div class="meta">${esc(g.r)} · ${esc(landName(g.c))}${g.y?' · Ausgabe '+esc(g.y):''}</div>
    <div class="tags"><span class="tag t" style="background:${COL[g.t]}">${TYP[g.t]}</span>${g.ueb?'<span class="tag">überregional</span>':''}
      ${g.k.length?'<span class="tag">Klettergärten mit Koordinaten aus dem PDF</span>':`<span class="tag">${esc(SRC[g.src]||'')}</span>`}</div>
    ${g.note?`<div class="note">${esc(g.note)}</div>`:''}${g.a.length||g.sun?`<div class="note">${g.a.length?aBadge(g.a, g.aq==='hang')+' ':''}${esc(g.sun)}</div>`:''}${!g.ueb&&(g.t==='B'||!g.k.length)?'<div class="sunb" id="gSun"></div>':''}${files}${findHtml(g)}${crags}${secHtml(g)}`;
  const si = $('#secQ'); if(si){ const own = norm(g.n+' '+g.r), w = norm($('#q').value).split(/\s+/).filter(x => x && !own.includes(x));
    if(ci==null && w.length && [...g.k,...g.s].some(x => w.every(y => norm(x.n).includes(y)))) si.value = w.join(' ');
    si.oninput = () => filterDetail(g, si.value); }
  filterDetail(g, si ? si.value : '');
  $('#detail').classList.add('open');
  if($('#gSun')) sunBox($('#gSun'), g, g.p[0], g.a, g.pk);
  if(ci != null) openSun(ci);
  if(ci != null) setTimeout(() => $('#crag'+ci)?.scrollIntoView({block:'center'}), 300);
}
function openSun(i, toggle){ const row = $('#crag'+i); if(!row) return; const nx = row.nextElementSibling;
  if(nx && nx.classList.contains('sunb')){ if(toggle) nx.remove(); return; }
  const d = document.createElement('div'); d.className = 'sunb'; row.after(d); sunBox(d, cur, cur.k[i].p, cur.k[i].a, cur.k[i].pk); }
$('#dClose').onclick = () => $('#detail').classList.remove('open');
map.on('click', () => $('#detail').classList.remove('open'));
$('#list').addEventListener('click', e => { const it = e.target.closest('.it'); if(it){ openDetail(byId(it.dataset.id), true); setSheet('min'); } });
$('#dBody').addEventListener('click', async e => {
  if(e.target.id==='dStar'){ favs.has(cur.id)?favs.delete(cur.id):favs.add(cur.id); LS.set('favs',[...favs]); render(false); openDetail(cur); return; }
  const fl = e.target.closest('[data-fly]'); if(fl){ map.setView(cur.k[+fl.dataset.fly].p, 14); return; }
  const su = e.target.closest('[data-sun]'); if(su){ openSun(+su.dataset.sun, true); return; }
  const v = e.target.closest('[data-view]'); if(v){ openViewer(cur, +v.dataset.view, +v.dataset.pg); return; }
  const sv = e.target.closest('[data-save]'); if(sv){ await saveOffline(cur.f[+sv.dataset.save]); openDetail(cur); return; }
  const d = e.target.closest('[data-del]'); if(d){ await dbDel('pdf', d.dataset.del); await refreshOffline(); openDetail(cur); toast('Offline-Kopie entfernt'); }
});
$('#dBody').addEventListener('change', async e => {
  const inp = e.target.closest('[data-add]'); if(!inp || !inp.files[0]) return;
  const key = inp.dataset.add, file = inp.files[0], want = ALLFILES.get(key).f.name;
  if(norm(file.name)!==norm(want) && await ask(`Die gewählte Datei heißt „${file.name}“, erwartet war „${want}“. Trotzdem diesem Führer zuordnen?`, ['Abbrechen','Zuordnen'])!==1) return;
  try { await storeBlob(key, file); await refreshOffline(); openDetail(cur); toast('Offline gespeichert'); } catch(err){ toast('Speichern fehlgeschlagen – evtl. ist der Speicher voll'); }
});
async function storeBlob(key, blob){ if(!db) throw new Error('kein Speicher'); await dbPut('pdf', key, blob.type==='application/pdf' ? blob : new Blob([blob], {type:'application/pdf'})); }
async function saveOffline(f){
  toast('Wird offline gespeichert …');
  let blob = null;
  try { const e = gdAuthOk() && gdEntry(f);
    if(e) blob = await (await gdFetch('files/'+e.id, {alt:'media'})).blob();
    else { const file = await fileFromDir(f); if(file) blob = new Blob([await file.arrayBuffer()]); }
  } catch(err){ toast(err.message || 'Download fehlgeschlagen'); return; }
  if(!blob){ toast('Datei weder in Google Drive noch im Ordner gefunden'); return; }
  try { await storeBlob(fkey(f), new Blob([blob], {type:'application/pdf'})); await refreshOffline(); toast('Offline gespeichert'); }
  catch(e){ toast('Speichern fehlgeschlagen – evtl. ist der Speicher voll'); }
}

/* ---------- PDF-Ansicht (lädt nur die benötigten Teile der Datei) ---------- */
if(window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
let vDoc = null, vPage = 1, vZoom = 1, vRender = null;
async function openViewer(g, fi, pg){
  const f = g.f[fi]; if(!f) return;
  $('#vtitle').textContent = g.n; $('#viewer').classList.add('open'); $('#vmsg').textContent = 'Topo wird geöffnet …'; $('#vcan').style.display = 'none';
  let src;
  try { src = await getSource(f); } catch(err){ $('#vmsg').textContent = err.message; return; }
  if(!src){ $('#vmsg').textContent = dir && !dirOk ? 'Bitte zuerst den Topos-Ordner freigeben.' : 'Dieses Topo ist weder offline gespeichert noch in Google Drive oder im verbundenen Ordner zu finden.'; return; }
  try {
    if(vDoc){ vDoc.destroy(); vDoc = null; }
    if(src.label==='Google Drive') $('#vmsg').textContent = 'Topo wird aus Google Drive geladen …';
    await src.init();
    class T extends pdfjsLib.PDFDataRangeTransport { requestDataRange(b,e){ src.read(b,e).then(buf => this.onDataRange(b, buf)).catch(()=>{}); } }
    vDoc = await pdfjsLib.getDocument({range:new T(src.size, src.head), length:src.size, rangeChunkSize:262144, disableAutoFetch:true, disableStream:true}).promise;
    $('#vtot').textContent = '/ ' + vDoc.numPages; vZoom = 1; showPage(Math.min(Math.max(1, pg||1), vDoc.numPages));
  } catch(err){ $('#vmsg').textContent = 'Das PDF konnte nicht geöffnet werden' + (err && err.message ? ': ' + err.message : '.'); }
}
async function showPage(n){
  if(!vDoc) return; vPage = n; $('#vpg').value = n; $('#vmsg').textContent = ''; $('#vcan').style.opacity = '.35';
  try { if(vRender) vRender.cancel(); const p = await vDoc.getPage(n);
    const w = $('#vscroll').clientWidth - 20, b = p.getViewport({scale:1}), s = (w/b.width)*vZoom, dpr = Math.min(window.devicePixelRatio||1, 2);
    const vp = p.getViewport({scale:s*dpr}), c = $('#vcan'); c.width = vp.width; c.height = vp.height; c.style.width = (vp.width/dpr)+'px'; c.style.height = (vp.height/dpr)+'px';
    vRender = p.render({canvasContext:c.getContext('2d'), viewport:vp}); await vRender.promise; vRender = null;
    c.style.display = 'inline-block'; c.style.opacity = '1'; $('#vmsg').textContent = ''; $('#vscroll').scrollTop = 0; $('#vscroll').scrollLeft = 0;
    if(n < vDoc.numPages) vDoc.getPage(n+1).catch(()=>{});   // nächste Seite schon vorladen
  } catch(err){ if(err && err.name==='RenderingCancelledException') return; $('#vmsg').textContent = 'Seite konnte nicht angezeigt werden.'; }
}
$('#vClose').onclick = () => $('#viewer').classList.remove('open');
/* Wischen: nach links = nächste Seite, nach rechts = vorige. Bei Zoom erst am Rand umblättern. */
let sx = null, sy0 = null, st0 = 0;
$('#vscroll').addEventListener('touchstart', e => { if(e.touches.length!==1){ sx = null; return; } sx = e.touches[0].clientX; sy0 = e.touches[0].clientY; st0 = Date.now(); }, {passive:true});
$('#vscroll').addEventListener('touchmove', e => { if(e.touches.length!==1) sx = null; }, {passive:true});
$('#vscroll').addEventListener('touchend', e => {
  if(sx===null || !vDoc) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy0; sx = null;
  if(Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)*1.5 || Date.now()-st0 > 800) return;
  const sc = $('#vscroll'), atL = sc.scrollLeft <= 2, atR = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2;
  if(dx < 0 && atR) $('#vNext').click(); else if(dx > 0 && atL) $('#vPrev').click();
}, {passive:true});
$('#vPrev').onclick = () => vPage>1 && showPage(vPage-1);
$('#vNext').onclick = () => vDoc && vPage<vDoc.numPages && showPage(vPage+1);
$('#vIn').onclick = () => { vZoom = Math.min(vZoom*1.4, 5); showPage(vPage); };
$('#vOut').onclick = () => { vZoom = Math.max(vZoom/1.4, .5); showPage(vPage); };
$('#vpg').addEventListener('change', e => { const n = parseInt(e.target.value,10); if(vDoc && n>=1 && n<=vDoc.numPages) showPage(n); else e.target.value = vPage; });
document.addEventListener('keydown', e => { if(!$('#viewer').classList.contains('open')) return;
  if(e.key==='ArrowRight') $('#vNext').click(); if(e.key==='ArrowLeft') $('#vPrev').click(); if(e.key==='Escape') $('#vClose').click(); });

/* ---------- Import: Index, einzelne PDFs, ZIP (auch ZIP64) ---------- */
function logBox(html){ $('#importLog').innerHTML = `<div class="stat">${html}</div>`; }
$('#idxIn').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  try { const json = JSON.parse(await f.text()); setIndex(json); await dbPut('kv','index',json); updDirStat(); render(true); toast(`${DATA.length} Führer geladen`); }
  catch(err){ toast(err.message || 'Index konnte nicht gelesen werden'); } });
$('#fileIn').addEventListener('change', async e => {
  const fs = [...e.target.files]; e.target.value = ''; let ok = 0, skip = [], fail = [];
  for(let i=0;i<fs.length;i++){ const f = fs[i], hit = matchFile(f.name, f.size);
    logBox(`Speichere ${i+1} / ${fs.length} …<div class="bar2"><i style="width:${(i+1)/fs.length*100}%"></i></div>`);
    if(!hit){ skip.push(f.name); continue; } try { await storeBlob(fkey(hit), f); ok++; } catch(err){ fail.push(f.name); } }
  logBox(`<b>${ok}</b> Topo(s) offline gespeichert.` + (skip.length?`<br>Nicht zugeordnet: ${skip.map(esc).join(', ')} – bitte direkt beim Führer holen.`:'') +
    (fail.length?`<br><span style="color:#b3261e">Fehlgeschlagen: ${fail.map(esc).join(', ')}</span>`:''));
  await refreshOffline();
});
async function rd(file,a,b){ return new DataView(await file.slice(a,b).arrayBuffer()); }
const u64 = (v,o) => v.getUint32(o,true) + v.getUint32(o+4,true)*4294967296;
async function zipEntries(file){
  const tail = Math.min(file.size, 65557), v = await rd(file, file.size-tail, file.size); let p = -1;
  for(let i=tail-22;i>=0;i--) if(v.getUint32(i,true)===0x06054b50){ p=i; break; }
  if(p<0) throw new Error('Keine gültige ZIP-Datei');
  let cnt=v.getUint16(p+10,true), cdSize=v.getUint32(p+12,true), cdOff=v.getUint32(p+16,true);
  if(cnt===0xffff || cdSize===0xffffffff || cdOff===0xffffffff){
    const at = file.size-tail+p-20, lv = await rd(file, at, at+20);
    if(lv.getUint32(0,true)===0x07064b50){ const z=u64(lv,8), zv=await rd(file,z,z+56); cnt=u64(zv,32); cdSize=u64(zv,40); cdOff=u64(zv,48); } }
  const cd = await rd(file, cdOff, cdOff+cdSize), dec = new TextDecoder('utf-8'), out = []; let o = 0;
  while(o+46<=cd.byteLength && cd.getUint32(o,true)===0x02014b50){
    const method=cd.getUint16(o+10,true); let comp=cd.getUint32(o+20,true), size=cd.getUint32(o+24,true);
    const nl=cd.getUint16(o+28,true), el=cd.getUint16(o+30,true), cl=cd.getUint16(o+32,true); let off=cd.getUint32(o+42,true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset+o+46, nl));
    let e = o+46+nl; const ee = e+el;
    while(e+4<=ee){ const id=cd.getUint16(e,true), len=cd.getUint16(e+2,true);
      if(id===1){ let q=e+4; if(size===0xffffffff){size=u64(cd,q);q+=8} if(comp===0xffffffff){comp=u64(cd,q);q+=8} if(off===0xffffffff){off=u64(cd,q);q+=8} }
      e += 4+len; }
    out.push({name, method, comp, size, off}); o = ee+cl;
  }
  return out;
}
async function zipExtract(file, en){
  const lh = await rd(file, en.off, en.off+30), start = en.off+30+lh.getUint16(26,true)+lh.getUint16(28,true), raw = file.slice(start, start+en.comp);
  if(en.method===0) return new Blob([raw], {type:'application/pdf'});
  if(en.method!==8) throw new Error('Komprimierung nicht unterstützt');
  if(typeof DecompressionStream==='undefined') throw new Error('Browser zu alt zum Entpacken');
  return new Blob([await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()], {type:'application/pdf'});
}
$('#zipIn').addEventListener('change', async e => {
  const zips = [...e.target.files]; e.target.value = ''; if(!zips.length) return; let ok=0, have=0, fail=[], other=0;
  for(const z of zips){
    let list; try { list = await zipEntries(z); } catch(err){ fail.push(z.name+': '+err.message); continue; }
    const idx = list.find(x => base(x.name)===INDEX_NAME);
    if(idx){ try { const json = JSON.parse(await (await zipExtract(z,idx)).text()); setIndex(json); await dbPut('kv','index',json); render(false); } catch(err){} }
    const pdfs = list.filter(x => /\.pdf$/i.test(x.name)); other += list.length - pdfs.length;
    for(let i=0;i<pdfs.length;i++){ const en = pdfs[i], f = matchFile(en.name, en.size);
      logBox(`${esc(z.name)}: ${i+1} / ${pdfs.length}<br><small>${esc(base(en.name))}</small><div class="bar2"><i style="width:${(i+1)/pdfs.length*100}%"></i></div>`);
      if(!f){ other++; continue; } const k = fkey(f); if(offline.has(k)){ have++; continue; }
      try { await storeBlob(k, await zipExtract(z,en)); offline.add(k); ok++; } catch(err){ fail.push(base(en.name)+' ('+(err.message||err.name)+')'); } }
  }
  logBox(`<b>${ok}</b> Topo(s) offline gespeichert${have?`, ${have} waren schon da`:''}.${other?`<br>${other} andere Dateien übersprungen.`:''}` +
    (fail.length?`<br><span style="color:#b3261e">Probleme: ${fail.map(esc).join(', ')}</span>`:''));
  await refreshOffline();
});

/* ---------- Speicher-Übersicht ---------- */
async function refreshOffline(){ offline = new Set(await dbKeys('pdf')); render(false); updStat(); }
async function updStat(){
  let s = `<b>${offline.size}</b> Topo(s) offline auf diesem Gerät.`;
  try { const est = await navigator.storage.estimate(); s += `<br>Belegt: ${(est.usage/1e9).toFixed(2)} GB von ca. ${(est.quota/1e9).toFixed(1)} GB.`;
    const p = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    s += p ? '<br>✓ Speicher ist dauerhaft.' : '<br>Tipp: App zum Home-Bildschirm hinzufügen und „Speicher dauerhaft machen“ tippen, sonst kann der Browser die Offline-Topos löschen.'; } catch(e){}
  if(!db) s = '<span style="color:#b3261e">Dieser Browser erlaubt hier keinen Offline-Speicher.</span>';
  $('#stat').innerHTML = s;
  $('#offList').innerHTML = [...offline].map(k => { const x = ALLFILES.get(k); return `<li>${esc(x ? x.g.n+': '+x.f.name : k)}</li>`; }).join('') || '<li>Noch keine.</li>';
}
function openPanel(){ $('#panel').classList.add('open'); updGdStat(); updDirStat(); updStat(); }
$('#btnLib').onclick = openPanel;
$('#pClose').onclick = () => $('#panel').classList.remove('open');
$('#panel').addEventListener('click', e => { if(e.target.id==='panel') $('#panel').classList.remove('open'); });
$('#btnPersist').onclick = async () => { try { const p = await navigator.storage.persist(); toast(p ? 'Speicher ist jetzt dauerhaft' : 'Browser hat abgelehnt – erst zum Home-Bildschirm hinzufügen'); } catch(e){ toast('Nicht unterstützt'); } updStat(); };
$('#btnWipe').onclick = async () => { if(await ask('Alle offline gespeicherten Topos auf diesem Gerät löschen? Dein Topos-Ordner bleibt unberührt.', ['Abbrechen','Löschen'])===1){ await dbClear('pdf'); await refreshOffline(); toast('Offline-Topos gelöscht'); } };
$('#btnForget').onclick = async () => { if(await ask('Alles vergessen: Offline-Topos, Führerliste, Google-Drive-Links und -Schlüssel, Ordner-Freigabe und Favoriten auf diesem Gerät löschen?', ['Abbrechen','Alles löschen'])===1){
  await dbClear('pdf'); await dbClear('kv'); try{ localStorage.clear(); }catch(e){} location.reload(); } };

/* ---------- Liste & Standort ---------- */
let state = 'mid';
function setSheet(s){ state = s; const sh = $('#sheet'); sh.classList.remove('min','max'); if(s!=='mid') sh.classList.add(s); document.body.classList.toggle('smin', s==='min'); }
let sy = null;
$('#grab').addEventListener('click', () => setSheet(state==='min'?'mid':state==='mid'?'max':'min'));
$('#grab').addEventListener('keydown', e => { if(e.key==='Enter'||e.key===' '){ e.preventDefault(); $('#grab').click(); } });
$('#grab').addEventListener('touchstart', e => { sy = e.touches[0].clientY; }, {passive:true});
$('#grab').addEventListener('touchend', e => { if(sy===null) return; const dy = e.changedTouches[0].clientY - sy; sy = null; if(Math.abs(dy)<25) return; e.preventDefault();
  setSheet(dy<0 ? (state==='min'?'mid':'max') : (state==='max'?'mid':'min')); });
/* Eigener Standort: schwarzer Punkt mit pulsierendem Ring und Genauigkeitskreis –
   bewusst in keiner der Gebietsfarben, damit er nie mit einem Marker verwechselt wird. */
let me = null, meAcc = null, watchId = null;
const meIcon = L.divIcon({className:'', html:'<div class="me"><i></i></div>', iconSize:[22,22], iconAnchor:[11,11]});
$('#btnLoc').onclick = () => {
  if(!navigator.geolocation){ toast('Standort nicht verfügbar'); return; }
  if(watchId !== null){ navigator.geolocation.clearWatch(watchId); watchId = null; $('#btnLoc').classList.remove('on');
    if(me){ map.removeLayer(me); map.removeLayer(meAcc); me = meAcc = null; } return; }
  let first = true; $('#btnLoc').classList.add('on');
  watchId = navigator.geolocation.watchPosition(p => { const ll = [p.coords.latitude, p.coords.longitude], acc = Math.min(p.coords.accuracy || 0, 5000);
    if(!me){ meAcc = L.circle(ll, {radius:acc, color:'#1c1b19', weight:1, opacity:.4, fillColor:'#1c1b19', fillOpacity:.08, interactive:false}).addTo(map);
      me = L.marker(ll, {icon:meIcon, zIndexOffset:1000, keyboard:false, title:'Mein Standort'}).addTo(map); }
    else { me.setLatLng(ll); meAcc.setLatLng(ll).setRadius(acc); }
    if(first){ map.setView(ll, Math.max(map.getZoom(), 11)); first = false; } },
    () => { toast('Standort nicht verfügbar'); $('#btnLoc').click(); }, {enableHighAccuracy:true, timeout:15000, maximumAge:10000}); };

/* ---------- Start ---------- */
(async () => {
  renderChips();
  await openDb();
  const saved = await dbGet('kv','index'); if(saved){ try { setIndex(saved); } catch(e){} }
  const te = await dbGet('kv','terr'); if(Array.isArray(te)) te.forEach(([k,v]) => terr.set(k,v)); terrSaved = terr.size;
  const gl = await dbGet('kv','gdList'); if(gl && gl.files){ gdMap = new Map(gl.files); gdIndexId = gl.idx || null; }
  loadGis();
  const h = await dbGet('kv','dir'); if(h && h.queryPermission){ dir = h; try { dirOk = (await h.queryPermission({mode:'read'}))==='granted'; } catch(e){} if(dirOk) await loadIndexFromDir(); }
  await refreshOffline(); updDirStat(); render(false);
  if('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
