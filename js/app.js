/* Topos – persönlicher Kletterführer
 *
 * Datenschutz: Diese Datei enthält keine Daten. Die Führerliste (topos-index.json)
 * und die PDFs kommen aus deinem eigenen Ordner oder werden auf deinem Gerät
 * gespeichert (IndexedDB). Die App hat keinen eigenen Server. Nach außen
 * gehen nur Kartenkacheln, Höhenkacheln, Google Drive und – erst auf Tippen – die Routensuche.
 */
'use strict';
{
const TYP = {S:'Sport', B:'Bouldern', A:'Alpin / MSL', M:'Gemischt'};
const COL = {S:'#c8501e', B:'#1f6fb2', A:'#2f7d43', M:'#7a4fc9'};
const LAND = {DE:'Deutschland',LU:'Luxemburg',CH:'Schweiz',AT:'Österreich',ALP:'Alpen überregional',IT:'Italien',FR:'Frankreich',
  ES:'Spanien',PT:'Portugal',GR:'Griechenland',HR:'Kroatien',ME:'Montenegro',SI:'Slowenien',RO:'Rumänien',TR:'Türkei',TN:'Tunesien',
  MA:'Marokko',IN:'Indien',CN:'China',LA:'Laos',TH:'Thailand',NZ:'Neuseeland',US:'USA',GB:'Großbritannien',CZ:'Tschechien',NO:'Norwegen',SE:'Schweden'};
const SRC = {pdf:'Ort aus dem PDF bestätigt', titel:'Ort aus Titel/Gebiet abgeleitet', unsicher:'Ort grob geschätzt – bitte prüfen'};
const INDEX_NAME = 'topos-index.json', APP = 18;   // APP = Nummer in sw.js, steht in „Meine Topos“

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
/* Liest die Liste, ohne etwas zu ersetzen: Ist die Datei beschädigt, bleibt die bisherige stehen. */
function guidesOf(json){
  if(!Array.isArray(json) && !Array.isArray(json && json.guides)) throw new Error('Das ist keine gültige topos-index.json');
  return mergeAdds(json).guides.map((g,i) => ({id:g.id ?? i, n:String(g.n||'?'), c:g.c||'', r:g.r||'', t:TYP[g.t]?g.t:'S', y:g.y||null, ueb:!!g.ueb,
    src:g.src||'titel', note:g.note||'', p:(g.p||[]).filter(x=>Array.isArray(x)&&x.length===2&&isFinite(x[0])&&isFinite(x[1])),
    f:(g.f||[]).map(f=>({name:base(f.path||f.name), path:f.path||'', size:+f.size||0, mb:f.mb ?? Math.round((+f.size||0)/1e6), lbl:f.lbl||'', alt:(Array.isArray(f.alt)?f.alt:[]).map(String)})),
    k:(g.k||[]).filter(k=>Array.isArray(k.p)).map(k=>({n:String(k.n||''), p:k.p, pg:k.pg||null, fi:k.fi||0, sub:!!k.sub, a:asp(k.a), aw:!!k.aw, gr:parseGr(k.gr,g.gs), gm:k.gm||0, q:k.q||'', pk:Array.isArray(k.pk)?k.pk:null, pq:k.pk&&(k.pq==='v'||k.pq==='w')?k.pq:'', z:zPar(k.z), zq:k.zq||'', u:!!k.u, fx:k.fx||''})),
    gs:g.gs||'F', gq:g.gq||'', gr:parseGr(g.gr,g.gs), cc:g.cc&&ccPath('condicaster.wtf/'+g.cc)||'', a:asp(g.a), aq:g.aq||'', sun:g.sun||'', pk:Array.isArray(g.pk)?g.pk:null,
    s:(Array.isArray(g.s)?g.s:[]).filter(x=>x&&x.n&&+x.pg>0).map(x=>({n:String(x.n), pg:+x.pg, fi:x.fi||0, a:asp(x.a), gr:parseGr(x.gr,g.gs), gm:x.gm||0}))
  })).filter(g => g.p.length || g.k.length);
}
function setIndex(json){
  const list = guidesOf(json); RAW = json; DATA = list;
  ALLFILES = new Map(); BYNAME = new Map();
  DATA.forEach(g => g.f.forEach(f => { ALLFILES.set(fkey(f), {g,f}); [f.name,...f.alt].forEach(x => { const n=norm(x); BYNAME.set(n, [...(BYNAME.get(n)||[]), f]); }); }));
}
/* Stand der Liste: "2026-12-29", neuere Listen mit Uhrzeit. Als Text vergleichbar. */
const idxDate = j => String(j && !Array.isArray(j) && j.generated || '');
const idxDe = s => { const t = /T/.test(s), d = new Date(t ? s : s+'T12:00:00'); return !s || isNaN(d) ? '' : d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}) + (t ? ', '+d.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}) : ''); };
/* Handy und PC hängen beim Laden gern eine Nummer an („topos-index 2.json“). Solche Dateien zählen auch, die neueste gilt. */
const isIdx = n => /topos-index[^/\\]*\.json$/i.test(String(n));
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
  try { let f = null; for await (const [n,h] of dir.entries()) if(h.kind==='file' && isIdx(n)){ const x = await h.getFile(); if(!f || x.lastModified > f.lastModified) f = x; }
    if(!f){ toast(`Keine ${INDEX_NAME} im Ordner gefunden`); return false; }
    const json = JSON.parse(await f.text()); if(DATA.length && idxDate(json) < idxDate(RAW)) return false;   // gespeicherte Liste ist neuer, z. B. aus Google Drive
    setIndex(json); await dbPut('kv','index',json); return true; }
  catch(e){ toast('Index konnte nicht gelesen werden'); return false; }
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
  if(e.target.id==='bnGd'){ try { await gdSignIn(); toast('Mit Google angemeldet'); updDirStat(); render(false); gdChk = 0; gdAuto(); } catch(err){ toast(err.message); } } });
async function reGrant(){ if(!dir) return; try { dirOk = (await dir.requestPermission({mode:'read'}))==='granted'; } catch(e){ dirOk=false; }
  if(dirOk){ nameMap=null; await loadIndexFromDir(); } updDirStat(); render(false); }
$('#btnDir').onclick = async () => { try { const h = await window.showDirectoryPicker({id:'topos', mode:'read'}); nameMap=null; await connectDir(h); toast('Ordner verbunden'); }
  catch(e){ if(e.name!=='AbortError') toast('Ordner konnte nicht verbunden werden'); } };
$('#btnDirRe').onclick = reGrant;

/* ---------- Google Drive (Standardquelle) ----------
 * Ordner-Links, API-Schlüssel und Client-ID stehen NICHT im Code. Du trägst sie in der App ein,
 * sie bleiben nur auf diesem Gerät (localStorage). Abrufe gehen direkt vom Browser zu Google. */
let GD = Object.assign({links:'', key:'', client:''}, LS.get('gd', {}));
let gdToken = null, gdTokenExp = 0, gdMap = new Map();
const GAPI = 'https://www.googleapis.com/drive/v3/', FOLDER = 'application/vnd.google-apps.folder';
const folderId = s => { const t = String(s).trim(); const m = t.match(/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/) || t.match(/^([\w-]{20,})$/); return m ? m[1] : null; };
const gdTokenOk = () => !!gdToken && Date.now() < gdTokenExp;
const gdAuthOk = () => !!GD.key || gdTokenOk();
function gdUrl(path, params){ const q = new URLSearchParams({supportsAllDrives:'true', ...params}); if(!gdTokenOk() && GD.key) q.set('key', GD.key); return GAPI + path + '?' + q; }
const gdHeaders = extra => Object.assign(gdTokenOk() ? {Authorization:'Bearer '+gdToken} : {}, extra || {});
const nap = ms => new Promise(r => setTimeout(r, ms));
async function gdFetch(path, params, extra, tries = 3){   // reißt die Verbindung ab (z. B. direkt nach dem Öffnen der App), kurz warten und nochmal
  let r; for(let i=1;;i++) try { r = await fetch(gdUrl(path, params), {headers:gdHeaders(extra)}); break; } catch(e){ if(i>=tries || navigator.onLine===false) throw e; await nap(i*700); }
  if(r.status===401 || r.status===403 || r.status===404) throw new Error('Kein Zugriff. Ist der Ordner für „Jeder mit dem Link“ freigegeben, oder bist du mit Google angemeldet?');
  if(!r.ok && r.status!==206) throw new Error('Google Drive meldet Fehler ' + r.status);
  return r;
}
const gdIds = () => GD.links.split(/\s+/).map(folderId).filter(Boolean);
async function gdLs(id, fn){   // alle Einträge eines Ordners
  let pageToken = '';
  do {
    const j = await (await gdFetch('files', {q:`'${id}' in parents and trashed=false`, pageSize:'1000', includeItemsFromAllDrives:'true',
      fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,shortcutDetails)', ...(pageToken ? {pageToken} : {})})).json();
    for(const f of j.files || []) await fn(f, f.shortcutDetails);
    pageToken = j.nextPageToken || '';
  } while(pageToken);
}
const gdIdxOf = (f, sc) => ({id:sc ? sc.targetId : f.id, name:f.name, size:+f.size||0, t:[f.modifiedTime||'', f.createdTime||''].sort()[1]});
/* Schnellansicht: .tpk-Pakete mit einzelnen, stark verkleinerten Seiten. Name = vereinfachter PDF-Name + Seitenbereich, z. B. "arco-2022_35-266.tpk" */
const slug = n => base(n).replace(/\.pdf$/i,'').normalize('NFKD').toLowerCase().replace(/ß/g,'ss').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
let tpMap = new Map(), tpNew = null;
function tpAdd(f, id){ const m = f.name.match(/^(.+)_(\d+)-(\d+)(?: ?\(\d+\)| \d+)?\.tpk$/i); if(!m || !tpNew) return; const L_ = tpNew.get(m[1]) || []; if(!L_.some(x => x.a===+m[2] && x.b===+m[3])) L_.push({id, a:+m[2], b:+m[3], size:+f.size||0}); tpNew.set(m[1], L_); }
async function gdList(id, prefix, out, depth, idx){
  await gdLs(id, async (f, sc) => { const mt = sc ? sc.targetMimeType : f.mimeType, fid = sc ? sc.targetId : f.id;
    if(mt===FOLDER){ if(depth < 6) await gdList(fid, prefix + f.name + '/', out, depth+1, idx); }
    else if(isIdx(f.name)) idx.push(gdIdxOf(f, sc));
    else if(/\.tpk$/i.test(f.name)) tpAdd(f, fid);
    else if(/\.pdf$/i.test(f.name) || mt==='application/pdf'){ const n = norm(f.name); out.set(n, [...(out.get(n)||[]), {id:fid, size:+f.size||0, path:prefix+f.name}]); } });
}
async function gdFiles(){   // alle PDFs in den verknüpften Ordnern; gibt die gefundenen Führerlisten zurück
  const out = new Map(), idx = [], tp = tpNew = new Map(); for(const id of gdIds()) await gdList(id, '', out, 0, idx);
  gdMap = out; tpMap = tp; await dbPut('kv', 'gdList', {files:[...out], tp:[...tp]}).catch(()=>{}); return idx;
}
/* ---------- Führerliste aus Drive ----------
 * Beim Öffnen und beim Zurückkehren in die App: eine kleine Anfrage je verknüpftem Ordner, ob dort eine andere Liste liegt als zuletzt übernommen.
 * Nur dann wird sie geladen. Eine ältere ersetzt nie eine neuere, eine beschädigte oder leere nie eine gute. */
let GI = {sig:'', id:'', old:'', at:0, res:'', err:''}, gdWork = 0, gdChk = 0, idxTm = 0;   // sig = zuletzt gelesene Datei, res = Ergebnis der letzten Prüfung
const gdSig = x => [x.id, x.t, x.size].join('|');
const idxNewest = L_ => [...L_].sort((a,b) => a.t<b.t ? 1 : a.t>b.t ? -1 : 0)[0] || null;
const netErr = e => e instanceof TypeError ? 'Keine Verbindung zu Google Drive.' : e.message;
const idxBusy = () => ['viewer','detail','addp','dlg'].some(i => $('#'+i).classList.contains('open')) || !!T || !!RT || rtBusy;
function idxUse(json, say){   // nichts unter den Fingern austauschen: warten, bis Gebiet, Topo, Route und Rundgang zu sind
  clearTimeout(idxTm); if(idxBusy()){ idxTm = setTimeout(idxUse, 1000, json, say); return; }
  setIndex(json); idxShow(); if(say) toast(`${say} (${idxDe(idxDate(json)) || 'ohne Datum'})`);
}
function idxShow(){ if(!$('#fpanel').hidden && !['rt','ne'].includes(fMode)) drawPanel(); updDirStat(); render(false); updIdxStat(); if($('#panel').classList.contains('open')) updNew(); }
const idxFree = () => { closeDetail(); if(RT) rtClear(); };   // vor einer Aktualisierung, die du selbst antippst
async function gdIdxLoad(x, say){
  let json; try { json = JSON.parse(await (await gdFetch('files/'+x.id, {alt:'media'})).text()); } catch(e){ throw e instanceof SyntaxError ? new Error(`Die ${x.name} in Google Drive ist unvollständig.`) : e; }
  let n; try { n = guidesOf(json).length; } catch(e){ throw new Error(`Die ${x.name} in Google Drive ist beschädigt.`); } if(!n) throw new Error(`Die ${x.name} in Google Drive ist leer.`);
  const old = idxDate(json) < idxDate(RAW), same = !old && JSON.stringify(json)===JSON.stringify(RAW);
  GI.sig = gdSig(x); GI.id = x.id; GI.old = old ? idxDate(json) : ''; await dbPut('kv','gdIdx',{sig:GI.sig, id:GI.id, old:GI.old}).catch(()=>{});
  if(old || same) return old ? 'alt' : 'gleich';
  await dbPut('kv','index',json).catch(()=>{}); idxUse(json, say); return 'neu';
}
async function gdIdxTry(x, say){ let r = 'fehlt', err = '';
  if(x) try { r = await gdIdxLoad(x, say); } catch(e){ r = 'fehler'; err = netErr(e); }
  Object.assign(GI, {at:Date.now(), res:r, err}); updIdxStat(); return r; }
async function gdAuto(){
  if(!gdIds().length || !gdAuthOk() || gdWork || navigator.onLine===false || Date.now()-gdChk < 60000) return;
  gdChk = Date.now(); gdWork++; updIdxStat();
  try { const L_ = []; for(const id of gdIds()) await gdLs(id, (f,sc) => { if(isIdx(f.name)) L_.push(gdIdxOf(f,sc)); });
    if(GI.id && !L_.some(x => x.id===GI.id)) try { const f = await (await gdFetch('files/'+GI.id, {fields:'id,name,size,modifiedTime,createdTime,trashed'})).json(); if(!f.trashed) L_.push(gdIdxOf(f)); } catch(e){}   // liegt in einem Unterordner
    const x = idxNewest(L_);
    if(x && gdSig(x)===GI.sig) Object.assign(GI, {at:Date.now(), res:GI.old ? 'alt' : 'gleich', err:''});
    else if(await gdIdxTry(x, 'Neue Führerliste geladen')==='neu'){ const n = gdMap.size; await gdFiles(); if(!n) renderList(); }   // zur neuen Liste gehören oft neue PDFs
  } catch(e){ Object.assign(GI, {at:Date.now(), res:'fehler', err:netErr(e)}); if(e instanceof TypeError) gdChk = 0; }
  finally { gdWork--; updIdxStat(); }
}
async function gdScan(){
  if(!gdIds().length) throw new Error('Bitte mindestens einen Ordner-Link eintragen.');
  if(!gdAuthOk()) throw new Error('Bitte einen API-Schlüssel eintragen oder mit Google anmelden.');
  gdWork++; updIdxStat(); try { idxFree(); await gdIdxTry(idxNewest(await gdFiles())); } catch(e){ Object.assign(GI, {at:Date.now(), res:'fehler', err:netErr(e)}); throw e; } finally { gdWork--; updIdxStat(); }
  return gdMap;
}
const idxSay = () => ({neu:`Führerliste vom ${idxDe(idxDate(RAW)) || '?'} geladen`, gleich:`Führerliste ist aktuell${idxDate(RAW) ? ` (${idxDe(idxDate(RAW))})` : ''}`,
  alt:`In Google Drive liegt nur eine ältere Liste${GI.old ? ` (${idxDe(GI.old)})` : ''}, deine bleibt`, fehlt:`Keine ${INDEX_NAME} in Google Drive gefunden`, fehler:GI.err}[GI.res] || '');
function updIdxStat(){ const e = $('#idxStat'), N = n => n.toLocaleString('de-DE'), K = DATA.flatMap(g => g.k), z = K.filter(k => k.z).length, d = idxDe(idxDate(RAW));
  const at = GI.at ? ` Geprüft um ${new Date(GI.at).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})} Uhr.` : '';
  e.innerHTML = (DATA.length ? `<b>Führerliste${d ? ' vom '+esc(d) : ''}</b><br>${N(DATA.length)} Führer, ${N(K.length)} Klettergärten, ${z ? `${N(z)} mit Zustiegszeit` : '<b>keine Zustiegszeiten</b>'}.` : '<b>Noch keine Führerliste geladen.</b>') +
    `<br><span class="hint">${!gdIds().length || !gdAuthOk() ? 'Sobald Google Drive verbunden ist, holt die App neue Listen beim Öffnen selbst.' :
      gdWork ? 'Google Drive wird gerade geprüft …' : GI.res==='fehler' ? `Prüfung nicht möglich: ${esc(GI.err)}` : GI.res==='alt' || GI.res==='fehlt' ? esc(idxSay())+'.' : 'Neue Listen holt die App beim Öffnen selbst aus Google Drive.'+at} App-Version ${APP}.</span>`; }
async function idxRefresh(b){
  if(!gdIds().length || !gdAuthOk()){ openPanel(); toast('Verbinde zuerst Google Drive oder nutze „Index laden“'); return; }
  const t = b.textContent; b.disabled = true; b.textContent = 'Lade aus Google Drive …';
  try { await gdScan(); toast(idxSay()); } catch(e){ toast(netErr(e)); }
  b.disabled = false; b.textContent = t; idxShow();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-idxup]'); if(b) idxRefresh(b); if(e.target.closest('[data-f0]')){ tourClear(); LS.set('types',[...typeOn]); } });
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
    `${n ? `<b>${n}</b> PDFs in Google Drive gefunden${tpMap.size ? `, davon <b>${tpMap.size}</b> mit Schnellansicht` : ''}.` : 'Ordner noch nicht eingelesen.'}` +
    (GD.key ? ' Zugriff per API-Schlüssel.' : gdTokenOk() ? ' ✓ Mit Google angemeldet.' : GD.client ? ' Bitte mit Google anmelden.' : ' Es fehlt ein API-Schlüssel.');
  $('#gdStat').innerHTML = st;
}
$('#gdSave').onclick = async () => {
  GD = {links:$('#gdLinks').value.trim(), key:$('#gdKey').value.trim(), client:$('#gdClient').value.trim()}; LS.set('gd', GD); loadGis();
  $('#gdStat').textContent = 'Lese Google Drive ein …';
  try { const m = await gdScan(); let n = 0; m.forEach(v => n += v.length); toast(`${n} PDFs gefunden${tpMap.size ? `, ${tpMap.size} mit Schnellansicht` : ''}. ${idxSay()}`); }
  catch(e){ toast(netErr(e)); }
  updGdStat(); updDirStat(); updNew(); render(false); updIdxStat();
};
$('#gdSignIn').onclick = async () => { GD.client = $('#gdClient').value.trim(); LS.set('gd', GD);
  try { await gdSignIn(); toast('Mit Google angemeldet'); if(GD.links) { await gdScan(); render(false); } } catch(e){ toast(e.message); } updGdStat(); updIdxStat(); };

/* ---------- Quellen: offline → Google Drive → lokaler Ordner ---------- */
function blobSource(b){ return {size:b.size, async init(){ this.head = new Uint8Array(await b.slice(0, Math.min(b.size, 262144)).arrayBuffer()); },
  read:async (x,y) => new Uint8Array(await b.slice(x,y).arrayBuffer())}; }
function gdSource(e){ let whole = null, tail = null;   // lädt nur die Teile, die gerade angezeigt werden (HTTP-Range)
  return {size:e.size, label:'Google Drive',
    async init(){
      if(e.size > 1048576){ const a = Math.floor((e.size-1)/262144)*262144; tail = {a, p:gdFetch('files/'+e.id, {alt:'media'}, {Range:`bytes=${a}-${e.size-1}`}).then(async r => r.status===206 ? new Uint8Array(await r.arrayBuffer()) : null).catch(() => null)}; }
      const r = await gdFetch('files/'+e.id, {alt:'media'}, {Range:'bytes=0-262143'});
      if(r.status===206){ const cr = r.headers.get('Content-Range'), tot = cr && +cr.split('/')[1]; if(tot) this.size = tot; this.head = new Uint8Array(await r.arrayBuffer());
        if(!this.size){ const m = await (await gdFetch('files/'+e.id, {fields:'size'})).json(); this.size = +m.size; } }
      else { whole = await r.blob(); this.size = whole.size; this.head = new Uint8Array(await whole.slice(0,262144).arrayBuffer()); }
    },
    async read(x,y){ if(tail && x>=tail.a){ const t = await tail.p; if(t && y<=tail.a+t.length) return t.slice(x-tail.a, y-tail.a); } if(whole) return new Uint8Array(await whole.slice(x,y).arrayBuffer());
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
  attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Höhen: AWS Terrain Tiles · einzelne Lagen: <a href="https://www.camptocamp.org" target="_blank" rel="noopener">Camptocamp</a> (CC BY-SA) · Route: <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a>'}).addTo(map);
const mkCluster = () => L.markerClusterGroup({showCoverageOnHover:false, maxClusterRadius:z => z<9 ? 42 : 26});
let cluster = mkCluster(); map.addLayer(cluster);
const cragLayer = L.layerGroup();
let favs = new Set(LS.get('favs', []));
let typeOn = new Set(LS.get('types', Object.keys(TYP)));
let onlyLocal = false, onlyFav = false;
/* Führer = Fähnchen mit Buch, Klettergarten = runder Punkt. Das Fähnchen steht über der Stelle, damit der Punkt darunter frei bleibt. */
const BOOK = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 4C6.500 2.900 4 2.700 1.800 3.100v9C4 11.700 6.500 11.900 8 13c1.500-1.100 4-1.300 6.200-.9v-9C12 2.700 9.500 2.900 8 4zm0 0v9" fill="none" stroke="#fff" stroke-width="1.500" stroke-linejoin="round"/></svg>';
function icon(g, sub){
  const cl = (sub?'mk sq':'mk pin')+(g.ueb&&!sub?' ueb':'')+(favs.has(g.id)?' fav':''), s = sub?14:26;
  return L.divIcon({className:'', html:`<div class="${cl}" style="background:${COL[g.t]};color:${COL[g.t]}">${sub?'':BOOK}</div>`, iconSize:[s,s], iconAnchor:sub?[7,7]:[13,36]});
}

/* ---------- Filter & Liste ---------- */
const hay = g => norm([g.n,g.r,landName(g.c),TYP[g.t],g.y||'',...g.f.map(f=>f.name),...g.k.map(k=>k.n),...g.s.map(x=>x.n)].join(' '));
function matches(g){
  if(!typeOn.has(g.t)) return false;
  if(onlyLocal && !g.f.some(isOffline)) return false;
  if(onlyFav && !favs.has(g.id)) return false;
  if((dirOn.size || grMin || zMax) && !(!zMax && (!dirOn.size || dirHit(g.a)) && (!grMin || ((g.t==='B' || !g.k.length) && kGr(g)))) && !g.k.some(kOk) && !(!zMax && g.s.some(x => (!dirOn.size || dirHit(x.a)) && kGr(x)))) return false;
  const q = norm($('#q').value); return !q || q.split(/\s+/).every(w => hay(g).includes(w));
}
let visible = [], qT = 0;
/* ---------- Ausrichtung und Sonne ---------- */
let dirOn = new Set(), sunMode = '', sunH = 13, sunD = isoToday();
function isoToday(){ const d = new Date(); return new Date(d - d.getTimezoneOffset()*6e4).toISOString().slice(0,10); }
const aTxt = a => a.map(d => DE[d]).join(' · ');
const hm = m => String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.round(m%60)).padStart(2,'0');
const dirHit = a => a.some(d => dirOn.has(d));
/* Filter und Anzeige auf der Karte nutzen nur echte Angaben, nie die geschätzte Hangrichtung */
const kAsp = k => k.a;
const kDir = k => !dirOn.size || dirHit(kAsp(k));
function kSun(g,k){ if(!sunMode) return true; const t = terr.get(tkey(k.p)); if(!t) return false;
  const lit = isLit(k.p, t, g.t==='B' ? [] : k.a, dayStart(sunD, tzOf(g,k.p)) + sunH*36e5); return sunMode==='sun' ? lit : !lit; }
function compass(a, size=22, est){
  const c = 12, wedge = d => { const m = DIR.indexOf(d)*45-90, p = x => `${(c+10*Math.cos(x*Math.PI/180)).toFixed(1)},${(c+10*Math.sin(x*Math.PI/180)).toFixed(1)}`; return `<path d="M${c},${c}L${p(m-22.5)}A10,10 0 0 1 ${p(m+22.5)}Z" fill="${est?'#b9b3a6':'#e0662b'}"/>`; };
  return `<svg class="cmp" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#8b8475"/>${a.map(wedge).join('')}<path d="M12 1.5v3" stroke="#1c1b19" stroke-width="1.6"/></svg>`; }
const aBadge = (a, est, web) => a.length ? `<span class="ab${est?' est':''}" title="${est?'Geschätzt aus der Hangrichtung':web?'Ausrichtung laut Internet':'Ausrichtung laut Führer'}: ${aTxt(a)}">${compass(a, 22, est)}${est?'≈ ':''}${aTxt(a)}${web?' <small>Web</small>':''}</span>` : '';
/* Keine Angabe gefunden: Hangrichtung als grobe Schätzung. Nicht bei Parkplätzen, ungefährer Lage oder flachem Gelände. */
const canEst = k => !k.a.length && !k.q;
const eBadge = k => { const t = canEst(k) && terr.get(tkey(k.p)); return t && t.sl >= 12 ? aBadge([DIR[Math.round(t.as/45)%8]], true) : ''; };
async function estLoad(g){ let n = 0, bad = 0;
  for(let i=0; i<g.k.length && n<80; i++){ const k = g.k[i]; if(!canEst(k) || (dirOn.size||grMin||zMax) && !kOk(k)) continue; n++;
    if(!terr.has(tkey(k.p))) try { terr.set(tkey(k.p), await terrainAt(k.p)); await new Promise(r => setTimeout(r)); } catch(e){ if(++bad>2) return; continue; }
    if(cur!==g || !$('#detail').classList.contains('open')) return; const el = $('#est'+i); if(el) el.innerHTML = eBadge(k); }
  if(n && terr.size > terrSaved){ terrSaved = terr.size; dbPut('kv','terr',[...terr].slice(-3000)).catch(()=>{}); } }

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
/* ---------- Schwierigkeiten: Anzahl Routen je Grad, aus den Topos gezählt ---------- */
const SC = ['3','4a','4b','4c','5a','5b','5c','6a','6b','6c','7a','7b','7c','8a','8b','8c','9a','9b'];   // volle Grade, „+“ zählt mit (6b enthält 6b+)
const UI = {'4a':'4','5a':'5','5c':'6-/6','6a':'6+','6b':'7-/7','6c':'7+/8-','7a':'8','7b':'8+/9-','7c':'9','8a':'9+/10-','8b':'10/10+','8c':'11-','9a':'11'};
const U2F = {'3':'3','4':'4a','5':'5a','6-':'5c','6':'5c','6+':'6a','7-':'6b','7':'6b+','7+':'6c','8-':'6c+','8':'7a','8+':'7b','9-':'7b+','9':'7c','9+':'8a','10-':'8a+','10':'8b','10+':'8b+','11-':'8c+','11':'9a','11+':'9a+'};
const Y2F = {9:'5c','10a':'6a','10b':'6a+','10c':'6b','10d':'6b+','11a':'6c','11b':'6c','11c':'6c+','11d':'7a','12a':'7a+','12b':'7b','12c':'7b+','12d':'7c','13a':'7c+','13b':'8a','13c':'8a+','13d':'8b','14a':'8b+','14b':'8c','14c':'8c+','14d':'9a','15a':'9a+'};
const V2F = ['4c','5c','6a','6a+','6b+','6c+','7a','7a+','7b+','7c','7c+','8a','8a+','8b','8b+','8c','8c+','9a'];
/* alles auf eine gemeinsame Skala, nur für den Filter. Angezeigt wird immer der Grad aus dem Führer. */
function gIdx(g, sy){ let f = g;
  if(sy==='U') f = U2F[g] || U2F[g.replace(/[+-]/,'')] || '3';
  else if(sy==='Y'){ const m = g.match(/5\.(\d+)([abcd]?)([+-]?)/), n = m ? +m[1] : 0; f = n<6 ? '3' : n<8 ? '4b' : n===8 ? '5a' : n===9 ? '5c' : Y2F[n+(m[2]||(m[3]==='-'?'a':m[3]==='+'?'d':'b'))] || '9a'; }
  else if(sy==='V') f = V2F[+g.slice(1)] || '9a';
  else if(/^[2-9][+-]?$/.test(g)){ const n = +g[0]; f = n<4 ? '3' : n+({'-':'a','':'b','+':'c'}[g[1]||'']); }
  else if(/^3/.test(g)) f = '3'; else if(/^[45][abc]\+$/.test(g)) f = g.slice(0,2);
  const i = SC.indexOf(f.replace('+','')); return i<0 ? SC.length-1 : i; }
const zPar = v => { const m = String(v ?? '').match(/^(\d{1,4})(?:-(\d{1,4}))?$/); return m ? [+m[1], +(m[2]||m[1])] : null; };
const parseGr = (s, sy) => s ? String(s).split(',').map(x => { const [g,n] = x.split(':'); return {g, n:+n||0, i:gIdx(g,sy)}; }).filter(x => x.n>0) : [];
let grLo = 0, grHi = SC.length-1, grMin = 0;       // grMin 0 = Filter aus
const grSum = (gr, lo=0, hi=99) => gr.reduce((a,x) => a + (x.i>=lo && x.i<=hi ? x.n : 0), 0);
const kGr = o => !grMin || grSum(o.gr, grLo, grHi) >= grMin;
/* Zustieg in Minuten: "15" oder "10-20". zq: t = aus dem Fließtext oder einer Skizze (ungefähr), b = ab Bus oder Bahn, h = ab Hütte oder Bergstation */
let zMax = 0;                                      // 0 = Filter aus
const kZ = o => !zMax || !!o.z && o.zq!=='h' && o.z[1] <= zMax;   // Zeit ab Hütte sagt nichts über den Weg vom Auto
const zMin = m => m<=90 ? `${m} min` : `${Math.floor(m/60)} h${m%60 ? ' '+m%60 : ''}`;
const zSuf = k => k.zq==='b' ? ' ab Bus/Bahn' : k.zq==='h' ? ' ab Hütte/Bergstation' : '';
const zTxt = k => { if(!k.z) return ''; const [a,b] = k.z; if(!b) return 'kaum'; return (k.zq==='t'?'ca. ':'') + (a===b ? zMin(a) : b<=90 ? `${a}–${b} min` : a%60===0 && b%60===0 ? `${a/60}–${b/60} h` : `${zMin(a)} – ${zMin(b)}`); };
const WALK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="3.6" r="1.7" fill="currentColor"/><path d="M12.5 8.5 10.5 14l3.5 3 1 5M10.5 14 9 18l-3 3.5M12.5 8.5 8 10.5 7 14M12.5 8.5l2.5 3.5 3.5 1"/></svg>';
const zBadge = k => k.z ? `<span class="zb">${WALK}<span><b>${zTxt(k)}</b> Zustieg${zSuf(k)}</span></span>` : '';
const kOk = k => kDir(k) && kGr(k) && kZ(k);
const grRange = () => grLo===grHi ? SC[grLo] : `${SC[grLo]}–${SC[grHi]}`;
const nR = (n, g) => `${n} ${g.t==='B' ? (n===1?'Problem':'Probleme') : (n===1?'Route':'Routen')}`;
function grBadge(o, g, i){ if(!o.gr.length) return ''; const n = grSum(o.gr), a = o.gr[0].g, b = o.gr[o.gr.length-1].g;
  return `<button class="gb" data-gr="${i}" aria-label="Verteilung der Schwierigkeiten zeigen"><b>${g.gq?'ca. ':''}${nR(n,g)}</b> ${esc(a)}–${esc(b)}${grMin?` · <b>${grSum(o.gr,grLo,grHi)}× ${grRange()}</b>`:''}</button>`; }
function grBox(o, g){
  const sy = g.gs, grp = new Map(), kf = x => sy==='F' ? x.replace(/[+-]$/,'') : sy==='U' ? x.replace(/[+-]$/,'') : sy==='Y' ? x.replace(/[abcd+-]+$/,'') : x;
  o.gr.forEach(x => { const k = kf(x.g), e = grp.get(k) || {n:0, hit:false}; e.n += x.n; if(grMin && x.i>=grLo && x.i<=grHi) e.hit = true; grp.set(k,e); });
  const L = [...grp], mx = Math.max(...L.map(([,e]) => e.n));
  return `<div class="gh" role="img" aria-label="Routen je Grad: ${esc(L.map(([k,e]) => k+': '+e.n).join(', '))}">${L.map(([k,e]) => `<div class="gc${e.hit?' hit':''}"><em>${e.n}</em><i style="height:${Math.max(3,Math.round(e.n/mx*64))}px"></i><span>${esc(k)}</span></div>`).join('')}</div>
    <div class="hint">Automatisch aus dem Topo gezählt${g.gq?', Scan: einzelne Grade können fehlen':''}${o.gm?`. Gilt für ${o.gm} Gebiete auf derselben Seite`:''}${g.t==='A'||g.t==='M'?'. Mehrseillängen zählen mit dem schwersten Grad':''}.</div>`; }
function drawGrade(){
  const opt = v => SC.map((s,i) => `<option value="${i}" ${i===v?'selected':''}>${s}${UI[s]?` (${UI[s]})`:''}</option>`).join('');
  $('#fpanel').innerHTML = `<div class="fr"><b>Schwierigkeit</b><button class="lnk" data-g0>Filter aus</button></div>
    <div class="fr gr3"><label>von<select id="gLo">${opt(grLo)}</select></label><label>bis<select id="gHi">${opt(grHi)}</select></label>
    <label>mindestens<select id="gMin">${[1,3,5,10,20,40].map(n => `<option ${n===(grMin||1)?'selected':''}>${n}</option>`).join('')}</select></label></div>
    <div class="hint" id="fNote" role="status"></div>`; grNote(); }
/* zählt jeden Klettergarten einmal, auch wenn ihn mehrere Führer beschreiben */
function kSum(ok, val){ const m = new Map(); DATA.forEach(g => { if(typeOn.has(g.t)) g.k.forEach(k => { if(ok(k)){ const q = kKey(g,k)+norm(k.n); m.set(q, Math.max(m.get(q)||0, val ? val(k) : 1)); } }); }); return m; }
/* Filter ohne Daten: dann liegt es an der Liste, nicht an den Gebieten */
function idxMiss(){ const any = f => DATA.some(g => f(g) || g.k.some(f) || g.s.some(f));
  return zMax && !any(o => o.z) ? 'Zustiegszeiten' : dirOn.size && !any(o => (o.a||[]).length) ? 'Ausrichtungen' : grMin && !any(o => (o.gr||[]).length) ? 'Schwierigkeitsgrade' : ''; }
const idxLack = w => `Deine Führerliste${idxDate(RAW) ? ' vom '+idxDe(idxDate(RAW)) : ''} enthält noch keine ${w}.`;
const fNames = () => [$('#q').value.trim() && `„${$('#q').value.trim()}“`, grMin && `Grad ${grRange()}`, zMax && `Zustieg bis ${zMin(zMax)}`, dirOn.size && `Ausrichtung ${aTxt(DIR.filter(d => dirOn.has(d)))}`,
  typeOn.size < Object.keys(TYP).length && [...typeOn].map(t => TYP[t]).join(' + '), onlyFav && 'Favoriten', onlyLocal && 'nur offline'].filter(Boolean);
function noHits(){ const w = idxMiss(), f = fNames();
  return w ? `<div class="empty"><b>${esc(idxLack(w))}</b><p>Der Filter kann deshalb nichts finden.</p><button class="btn pri" data-idxup>Liste aktualisieren</button></div>`
    : `<div class="empty"><b>Keine Treffer.</b>${f.length ? `<p>Aktiv: ${esc(f.join(', '))}</p><button class="btn" data-f0>Alle Filter aus</button>` : ''}</div>`; }
function drawZ(){
  const N = n => n.toLocaleString('de-DE'), a = kSum(k => k.z).size, n = zMax ? kSum(kOk).size : 0;
  $('#fpanel').innerHTML = `<div class="fr"><b>Zustieg höchstens</b><button class="lnk" data-zm="0">Filter aus</button></div>
    <div class="fr"><span class="seg zs">${[5,10,15,20,30,45,60].map(m => `<button data-zm="${m}" class="${zMax===m?'on':''}" aria-pressed="${zMax===m}">${m}</button>`).join('')}</span><span class="hint">min</span></div>
    <div class="hint" id="fNote" role="status">${!a && DATA.length ? esc(idxLack('Zustiegszeiten')) : zMax ? `${N(n)} Klettergärten mit höchstens ${zMin(zMax)} Zustieg. Gebiete ohne Zeitangabe sind ausgeblendet.` : `${N(a)} Klettergärten haben eine Zeitangabe. Bei Spannen wie 10–20 min zählt der größere Wert.`}</div>`; }
function grNote(){ const e = $('#fNote'); if(!e) return; const m = grMin ? [...kSum(kOk, k => grSum(k.gr,grLo,grHi)).values()] : [], N = n => n.toLocaleString('de-DE');
  e.textContent = grMin ? `${N(m.length)} Klettergärten mit mindestens ${grMin}× ${grRange()}, zusammen ${N(m.reduce((a,b) => a+b, 0))}` : 'Wähle Grade, z. B. von 7a bis 7a. Das „+“ zählt mit: 7a enthält 7a+. In Klammern der ungefähre UIAA-Grad.'; }

/* ---------- Entlang der Route ----------
 * Erst beim Tippen auf „Suchen“ gehen Start- und Zielkoordinate an OSRM (Fahrzeit). Orte kommen aus der eigenen Liste;
 * nur was dort fehlt (Adressen), fragt die App bei Nominatim an. An OSRM gehen dazu nackte Koordinaten der Gebiete nahe der Strecke. Keine Namen, keine Führerdaten, kein automatischer Abruf. */
/* ---------- In der Nähe ----------
 * Vom Standort oder einem Ort aus: Fahrzeit und Kilometer zu jedem Klettergarten. Nahe Parkplätze teilen sich eine Anfrage an den Routendienst. */
let NE = Object.assign({q:'', u:'min', min:45, km:50}, LS.get('ne', {})), neShow = 0;
const NEV = {min:[15,30,45,60,90,120], km:[10,25,50,75,100,150]}, kmT = k => k<10 ? k.toFixed(1).replace('.',',') : String(Math.round(k));
function neCand(p, R){ const out = [], seen = new Map();   // Luftlinie als Vorauswahl
  DATA.forEach(g => { if(!typeOn.has(g.t) || (onlyFav && !favs.has(g.id)) || (onlyLocal && !g.f.some(isOffline))) return;
    const L_ = g.k.map((k,i) => ({g, k, i, p:k.p, r:k.pk||k.p})).filter(x => kOk(x.k));
    if(!g.k.length && !g.ueb && (!dirOn.size || dirHit(g.a)) && kGr(g) && kZ(g)) L_.push({g, k:null, i:null, p:g.p[0], r:g.pk||g.p[0]});
    L_.forEach(x => { x.d = kmD(x.r, p); if(x.d<=R) out.push(x); }); });
  const w = x => (x.g.ueb ? 0 : 1000) + (x.k && (x.k.q==='ort'||x.k.q==='ref') ? 0 : 500) + (x.k ? grSum(x.k.gr) : 0), rows = [];
  out.sort((a,b) => w(b)-w(a)).forEach(x => { const nm = norm(x.k ? x.k.n : x.g.n), S = seen.get(nm) || [], h = S.find(y => kmD(y.m.p, x.p) < 1.5); if(h){ h.o.push(x); return; } const r = {m:x, o:[]}; rows.push(r); S.push(r); seen.set(nm, S); });
  const cell = new Map(); rows.forEach(r => { const q = r.m.r, key = Math.round(q[0]/.006)+','+Math.round(q[1]/.008); (cell.get(key) || cell.set(key, []).get(key)).push(r); });   // rund 600 m
  return [...cell.values()].map(L_ => ({r:L_[0].m.r, d:Math.min(...L_.map(x => x.m.d)), L_})).sort((a,b) => a.d-b.d); }
async function neSearch(){
  if(rtBusy) return; NE.q = $('#neQ').value.trim(); const me_ = !NE.q || NE.q==='Mein Standort'; LS.set('ne', {...NE, q:me_ ? '' : NE.q}); rtBusy = true; rtMsg = me_ ? 'Bestimme Standort …' : 'Suche Ort …'; drawNear();
  try {
    if(me_ && !navigator.geolocation) throw new Error('Standort nicht verfügbar. Trage einen Ort ein.');
    const A = me_ ? {p:await new Promise((ok,no) => navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude,p.coords.longitude]), () => no(new Error('Standort nicht verfügbar. Trage einen Ort ein.')), {timeout:15000, maximumAge:60000})), n:'Mein Standort', me:true} : await geocode(NE.q);
    const km = NE.u==='km', max = NE[NE.u], all = neCand(A.p, km ? max : max*1.6), c = all.slice(0, 99*8); let hits = [];
    for(let i=0;i<c.length;i+=99){ rtMsg = `Berechne Fahrzeiten … ${Math.min(i+99,c.length)} von ${c.length} Orten`; drawNear(); if(i) await new Promise(r => setTimeout(r, 1100));   // Dienst schonen
      const B = c.slice(i,i+99), j = await osrm('table/v1/driving/'+[A.p,...B.map(x => x.r)].map(xy).join(';'), 'sources=0&destinations='+B.map((_,n) => n+1).join(';')+'&annotations=duration,distance'); let near = 0;
      B.forEach((x,n) => { const s = j.durations[0][n], m = j.distances ? j.distances[0][n] : null, road = (j.destinations[n].distance||0)/1000; if(s==null || road>=6) return; const to = s/60, dk = m==null ? null : m/1000; if((km ? dk : to) > max || (km && dk==null)) return; near++; x.L_.forEach(r => hits.push(Object.assign(r, {to, km:dk, road, det:to}))); });
      if(!near && i>99*2) break; }
    RT = {near:true, A, max, u:NE.u, hits, more:all.length-c.length}; neShow = 100; rtSort = 'to'; rtMsg = ''; rtBusy = false; $('#fpanel').hidden = true; setSheet('mid'); rtDraw(true); drawCrags(); renderChips(); renderList(); $('#list').scrollTop = 0;
  } catch(e){ rtBusy = false; rtMsg = e.message || 'Das hat nicht geklappt.'; drawNear(); } }
function neDraw(fit){ const L_ = rtList(), H = L.circleMarker(RT.A.p, {radius:9, color:'#fff', weight:3, fillColor:RCOL, fillOpacity:1, interactive:false}).addTo(routeLayer);
  if(fit){ const b = L.latLngBounds([RT.A.p, ...L_.map(x => x.m.p)]); map.fitBounds(b.isValid() ? b.pad(.05) : b, {paddingTopLeft:[30,120], paddingBottomRight:[30, innerHeight*.4], maxZoom:12, animate:false}); }
  const used = [];
  [...L_].sort((x,y) => x.to-y.to).forEach(x => { const m = x.m, q = map.latLngToLayerPoint(m.p), full = used.length<150 && !used.some(u => Math.abs(u.x-q.x)<46 && Math.abs(u.y-q.y)<26), go = () => m.i==null ? openDetail(m.g) : openCrag(m.g,m.i);
    if(full){ used.push(q); L.marker(m.p, {icon:L.divIcon({className:'', html:`<div class="rm" style="border-color:${COL[m.g.t]}">${x.to<100 ? Math.round(x.to)+'′' : dur(x.to).replace(' h','')}</div>`, iconSize:[42,22], iconAnchor:[21,11]}), title:m.k?m.k.n:m.g.n, zIndexOffset:500}).on('click', go).addTo(routeLayer); }
    else L.circleMarker(m.p, {renderer:cragCanvas, bubblingMouseEvents:false, radius:5, color:'#fff', weight:1.5, fillColor:COL[m.g.t], fillOpacity:.95}).on('click', go).addTo(routeLayer); }); }
const neDist = x => `${dur(x.to)}${x.km==null ? '' : ` · ${kmT(x.km)} km`}`;
function neHtml(){ const L_ = rtList(), mx = RT.u==='km' ? RT.max+' km' : zMin(RT.max), nav = m => 'https://www.google.com/maps/dir/?' + new URLSearchParams({api:'1', destination:m.r.join(',')});
  return `<div class="rth"><div><b>Rund um ${RT.A.me ? 'deinen Standort' : esc(RT.A.n)}</b><div class="hint">höchstens ${mx} Fahrt</div></div><button class="btn sm" data-rx>Beenden</button></div>
    <div class="fr"><span class="hint" style="margin-right:auto">Sortieren</span><span class="seg"><button data-rs="to" class="${rtSort!=='km'?'on':''}">Fahrzeit</button><button data-rs="km" class="${rtSort==='km'?'on':''}">Kilometer</button></span></div>` +
    (L_.length ? L_.slice(0,neShow).map(x => { const m = x.m, o = m.k || m.g, nm = m.k ? m.k.n : m.g.n, G = [...new Set([m.g, ...x.o.map(y => y.g)].map(g => g.n))];
      return `<div class="rti"><button class="it" data-ri="${RT.hits.indexOf(x)}"><span class="sw" style="background:${COL[m.g.t]}"></span><span class="tx"><div class="nm">${esc(nm)}</div>
        <div class="rg">${[m.k ? esc(G.slice(0,2).join(' + '))+(G.length>2?` + ${G.length-2}`:'') : esc(m.g.r), o.gr.length ? (grMin ? `${grSum(o.gr,grLo,grHi)}× ${grRange()}` : nR(grSum(o.gr),m.g)) : '', o.a.length ? aTxt(o.a) : '', o.z ? zTxt(o)+' Zustieg'+zSuf(o) : ''].filter(Boolean).join(' · ')}</div>${m.k&&(m.k.q==='ort'||m.k.q==='ref')||x.road>.8?`<div class="rg">${[m.k&&(m.k.q==='ort'||m.k.q==='ref')?'ungefähre Lage':'', x.road>.8?`${x.road.toFixed(1).replace('.',',')} km Luftlinie ab Straße`:''].filter(Boolean).join(' · ')}</div>`:''}</span><span class="dt">${dur(x.to)}${x.km==null?'':`<small>${kmT(x.km)} km</small>`}</span></button>
        <a class="btn sm" href="${esc(nav(m))}" target="_blank" rel="noopener noreferrer" aria-label="Navigation zu ${esc(nm)} in Google Maps öffnen">Navi</a></div>`; }).join('') + (L_.length>neShow ? `<button class="btn" data-more style="width:calc(100% - 16px);margin:10px 8px;justify-content:center">Weitere ${L_.length-neShow} zeigen</button>` : '') : `<div class="empty"><b>Nichts gefunden.</b><p>Höchstens ${mx} Fahrt${fNames().length ? '. Aktiv: '+esc(fNames().join(', ')) : ''}</p></div>`) +
    `<div class="hint" style="padding:8px">${RT.more>0?`Geprüft wurden die nächstgelegenen Orte. ${RT.more} weiter entfernte fehlen. `:''}Fahrzeiten ohne Verkehr bis zum Parkplatz, sonst bis zur Straße beim Klettergarten. Von OSRM (OpenStreetMap-Daten).</div>`; }
function drawNear(){
  loadPlaces();
  $('#fpanel').innerHTML = `<div class="fr"><b>In der Nähe</b>${RT&&RT.near?'<button class="lnk" data-rx>Suche beenden</button>':''}</div>
    <label class="fld">Von<span class="inl"><input id="neQ" list="rtL" value="${esc(NE.q)}" placeholder="Mein Standort" autocomplete="off" enterkeyhint="search"><button class="btn sm" data-nl>Mein Standort</button></span></label>
    <div class="fr"><b>Fahrt höchstens</b><span class="seg">${[['min','Zeit'],['km','Strecke']].map(([v,t]) => `<button data-nu="${v}" class="${NE.u===v?'on':''}" aria-pressed="${NE.u===v}">${t}</button>`).join('')}</span></div>
    <div class="fr"><span class="seg zs">${NEV[NE.u].map(n => `<button data-nm="${n}" class="${NE[NE.u]===n?'on':''}" aria-pressed="${NE[NE.u]===n}">${n}</button>`).join('')}</span><span class="hint">${NE.u}</span></div>
    <button class="btn pri" data-ngo ${rtBusy?'disabled':''} style="width:100%;justify-content:center;margin-top:8px">${rtBusy?'Suche …':'Suchen'}</button><datalist id="rtL"></datalist>
    <div class="hint" id="fNote" role="status" style="margin-top:8px">${esc(rtMsg) || 'Die Filter für Typ, Ausrichtung, Grad und Zustieg gelten mit. Beim Suchen gehen dein Startpunkt und die Koordinaten an den Routendienst OSRM, genaue Adressen auch an Nominatim (OpenStreetMap).'}</div>`; }
let RT = null, rtMax = LS.get('rtMax', 30), rtSort = 'det', rtBusy = false, rtMsg = '', rtLoc = null;
const rtF = Object.assign({a:'', b:''}, LS.get('rt', {}));
const routeLayer = L.layerGroup().addTo(map), RCOL = '#c2187a';
const dur = m => m<60 ? `${Math.round(m)} min` : `${Math.floor(Math.round(m)/60)}:${String(Math.round(m)%60).padStart(2,'0')} h`;
let lastGeo = 0, PLACES = null, plJob = null;
const fold = t => String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
/* eigene Ortsliste (GeoNames), damit Vorschläge und Städte ohne Anfrage nach außen funktionieren */
const loadPlaces = () => PLACES ? Promise.resolve() : plJob = plJob || fetch('vendor/places.json').then(r => r.json()).then(j => { PLACES = j.map(x => ({n:x[0], c:x[1], p:[x[2],x[3]], f:[x[0],...(x[5]||[])].map(a => [fold(a),a])})); }).catch(() => { plJob = null; });
const plName = (x,a) => `${a}, ${landName(x.c)}`;
function placeFind(q){ const [a,b] = q.split(/,(.*)/), k = fold(a), l = fold(b||''); if(!PLACES || k.length<2) return null;
  for(const x of PLACES){ if(l && fold(landName(x.c))!==l && fold(x.c)!==l) continue; const h = x.f.find(f => f[0]===k); if(h) return {p:x.p, n:plName(x,h[1])}; } return null; }
function placeSuggest(q){ const k = fold(q.split(',')[0]), o = []; if(!PLACES || k.length<2) return o;
  for(const x of PLACES){ const h = x.f.find(f => f[0].startsWith(k)); if(h){ o.push(plName(x,h[1])); if(o.length>=7) break; } } return o; }
async function geocode(q){
  const co = q.match(/^\s*(-?\d{1,2}[.]\d+)\s*[,; ]\s*(-?\d{1,3}[.]\d+)\s*$/); if(co) return {p:[+co[1],+co[2]], n:q.trim()};
  await loadPlaces(); const hit = placeFind(q); if(hit) return hit;
  const c = LS.get('geo', {}), k = norm(q); if(c[k]) return c[k];
  const wait = lastGeo + 1100 - Date.now(); if(wait > 0) await new Promise(r => setTimeout(r, wait)); lastGeo = Date.now();   // höchstens 1 Anfrage pro Sekunde
  const no = `„${q}“ ist nicht in der Ortsliste und die Adresssuche antwortet gerade nicht. Nimm den nächsten größeren Ort.`; let r;
  try { r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({q, format:'jsonv2', limit:'1', 'accept-language':'de'})); } catch(e){ throw new Error(no); }
  if(!r.ok) throw new Error(no); const j = await r.json(); if(!j.length) throw new Error(`„${q}“ wurde nicht gefunden.`);
  const o = {p:[+j[0].lat,+j[0].lon], n:[j[0].name || q, j[0].display_name.split(', ').pop()].filter((x,i,a) => x && a.indexOf(x)===i).join(', ')}; c[k] = o; const ks = Object.keys(c); if(ks.length>60) delete c[ks[0]]; LS.set('geo', c); return o; }
async function osrm(path, q){ let r; try { r = await fetch('https://router.project-osrm.org/' + path + '?' + q); } catch(e){ throw new Error('Der Routendienst ist nicht erreichbar. Bist du online?'); }
  const j = await r.json().catch(() => ({})); if(j.code==='NoRoute') throw new Error('Keine Autoroute zwischen Start und Ziel gefunden.'); if(j.code!=='Ok') throw new Error('Der Routendienst antwortet gerade nicht. Bitte später nochmal versuchen.'); return j; }
const xy = p => p[1].toFixed(5)+','+p[0].toFixed(5);
/* Abstand in km und Anteil der Strecke für den nächsten Punkt auf der Linie */
function nearLine(p, ln){ const kx = 111.32*Math.cos(p[0]*RAD), ky = 110.57; let best = 1e9, at = 0;
  for(let i=1;i<ln.length;i++){ const ax = (ln[i-1][0]-p[1])*kx, ay = (ln[i-1][1]-p[0])*ky, dx = (ln[i][0]-ln[i-1][0])*kx, dy = (ln[i][1]-ln[i-1][1])*ky, l = dx*dx+dy*dy, t = l ? Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l)) : 0, d = Math.hypot(ax+t*dx, ay+t*dy); if(d<best){ best = d; at = i-1+t; } }
  return [best, at/(ln.length-1)]; }
const kmD = (a,b) => Math.hypot((a[0]-b[0])*110.57, (a[1]-b[1])*111.32*Math.cos(a[0]*RAD));
function rtCand(ln){   // Gebiete nahe der Strecke, passend zu den eingestellten Filtern; nahe Nachbarn zusammengefasst
  const R = Math.max(4, rtMax*.6), la = ln.map(x => x[1]), lo = ln.map(x => x[0]), b = [Math.min(...la)-R/110, Math.max(...la)+R/110, Math.min(...lo)-R/60, Math.max(...lo)+R/60], out = [];
  const old = favs.size && onlyFav; DATA.forEach(g => { if(!typeOn.has(g.t) || (old && !favs.has(g.id)) || (onlyLocal && !g.f.some(isOffline))) return;
    const L_ = g.k.filter(kOk).map(k => ({g, k, i:g.k.indexOf(k), p:k.p, r:k.pk||k.p}));
    if(!g.k.length && !g.ueb && (!dirOn.size || dirHit(g.a)) && kGr(g) && kZ(g)) L_.push({g, k:null, i:null, p:g.p[0], r:g.pk||g.p[0]});
    L_.forEach(x => { if(x.p[0]<b[0]||x.p[0]>b[1]||x.p[1]<b[2]||x.p[1]>b[3]) return; const [d,at] = nearLine(x.r, ln); if(d<=R) out.push(Object.assign(x,{d,at})); }); });
  const w = x => (x.k ? grSum(x.k.gr) : grSum(x.g.gr)) + (x.g.ueb ? 0 : 1000) + (x.k && (x.k.q==='ort'||x.k.q==='ref') ? 0 : 500), gs = [];
  out.sort((x,y) => w(y)-w(x)).forEach(x => { const nm = norm(x.k ? x.k.n : x.g.n), h = gs.find(s => { const d = kmD(s.m.p, x.p); return d < 1.6 || (d < 6 && norm(s.m.k ? s.m.k.n : s.m.g.n)===nm); }); h ? h.o.push(x) : gs.push({m:x, o:[]}); });
  return gs.sort((x,y) => x.m.d-y.m.d); }
async function rtSearch(){
  if(rtBusy) return; const a = $('#rtA').value.trim(), b = $('#rtB').value.trim(); if((!a && !rtLoc) || !b){ rtMsg = 'Bitte Start und Ziel eintragen.'; drawRoute(); return; }
  rtF.a = a; rtF.b = b; LS.set('rt', {a:a==='Mein Standort'?'':a, b}); LS.set('rtMax', rtMax); rtBusy = true; rtMsg = 'Suche Route …'; drawRoute();
  try {
    const A = a==='Mein Standort' && rtLoc ? {p:rtLoc, n:a} : await geocode(a), B = await geocode(b);
    const j = await osrm(`route/v1/driving/${xy(A.p)};${xy(B.p)}`, 'overview=simplified&geometries=geojson'), ln = j.routes[0].geometry.coordinates;
    if(ln.length<2) throw new Error('Start und Ziel sind derselbe Ort.');
    const all = rtCand(ln), c = all.slice(0,97); rtMsg = `Berechne Umwege für ${c.length} Gebiete …`; drawRoute();
    let hits = [], base = j.routes[0].duration;
    if(c.length){ const co = [A.p,B.p,...c.map(x => x.m.r)].map(xy).join(';'), id = c.map((_,i) => i+2).join(';');
      const t1 = await osrm('table/v1/driving/'+co, `sources=0&destinations=1;${id}`), t2 = await osrm('table/v1/driving/'+co, `sources=${id}&destinations=1`);
      base = t1.durations[0][0] ?? base;
      c.forEach((x,i) => { const s = t1.durations[0][i+1], e = t2.durations[i][0]; if(s==null || e==null) return; x.to = s/60; x.det = Math.max(0,(s+e-base)/60); x.road = (t1.destinations[i+1].distance||0)/1000; if(x.det<=rtMax && x.road<6) hits.push(x); }); }
    if(rtSort==='km') rtSort = 'det'; RT = {A, B, ln, base:base/60, km:j.routes[0].distance/1000, hits, more:all.length-c.length};
    rtMsg = ''; rtBusy = false; $('#fpanel').hidden = true; setSheet('mid'); rtDraw(true); drawCrags(); renderChips(); renderList(); $('#list').scrollTop = 0;
  } catch(e){ rtBusy = false; rtMsg = e.message || 'Das hat nicht geklappt.'; drawRoute(); } }
function rtClear(){ RT = null; routeLayer.clearLayers(); renderChips(); render(false); }
const rtList = () => [...RT.hits].sort((x,y) => rtSort==='det' ? x.det-y.det : rtSort==='km' ? (x.km??1e9)-(y.km??1e9) : x.to-y.to);
function rtDraw(fit){ routeLayer.clearLayers(); if(!RT) return; if(RT.near) return neDraw(fit); const ll = RT.ln.map(x => [x[1],x[0]]);
  L.polyline(ll, {color:'#fff', weight:8, opacity:.8, interactive:false}).addTo(routeLayer); const pl = L.polyline(ll, {color:RCOL, weight:4, interactive:false}).addTo(routeLayer);
  if(fit) map.fitBounds(pl.getBounds(), {paddingTopLeft:[30,120], paddingBottomRight:[30, innerHeight*.4], animate:false});
  const used = [];   // kleinster Umweg zuerst beschriftet; was sich überlappen würde, wird ein Punkt
  rtList().sort((x,y) => x.det-y.det).forEach(x => { const m = x.m, q = map.latLngToLayerPoint(m.p), full = !used.some(u => Math.abs(u.x-q.x)<46 && Math.abs(u.y-q.y)<26); if(full) used.push(q);
    L.marker(m.p, {icon:L.divIcon({className:'', html:full ? `<div class="rm" style="border-color:${COL[m.g.t]}">+${Math.round(x.det)}′</div>` : `<div class="mk sub" style="background:${COL[m.g.t]}"></div>`, iconSize:full?[42,22]:[12,12], iconAnchor:full?[21,11]:[6,6]}), title:m.k?m.k.n:m.g.n, zIndexOffset:full?500:0}).on('click', () => m.i==null ? openDetail(m.g) : openCrag(m.g,m.i)).addTo(routeLayer); });
}
map.on('zoomend', () => { if(RT) rtDraw(false); });
function rtHtml(){ const L_ = rtList(), gm = m => 'https://www.google.com/maps/dir/?' + new URLSearchParams({api:'1', origin:RT.A.p.join(','), destination:RT.B.p.join(','), waypoints:m.r.join(',')});
  return `<div class="rth"><div><b>${esc(RT.A.n)} → ${esc(RT.B.n)}</b><div class="hint">${dur(RT.base)} · ${Math.round(RT.km)} km ohne Stopp</div></div><button class="btn sm" data-rx>Beenden</button></div>
    <div class="fr"><span class="hint" style="margin-right:auto">Sortieren</span><span class="seg"><button data-rs="det" class="${rtSort==='det'?'on':''}">Umweg</button><button data-rs="to" class="${rtSort==='to'?'on':''}">Strecke</button></span></div>` +
    (L_.length ? L_.map(x => { const m = x.m, o = m.k || m.g, nm = m.k ? m.k.n : m.g.n, oth = [...new Set(x.o.map(y => y.k ? y.k.n : y.g.n))].filter(n => norm(n)!==norm(nm));
      return `<div class="rti"><button class="it" data-ri="${RT.hits.indexOf(x)}"><span class="sw" style="background:${COL[m.g.t]}"></span><span class="tx"><div class="nm">${esc(nm)}</div>
        <div class="rg">${[m.k ? esc(m.g.n) : esc(m.g.r), o.gr.length ? (grMin ? `${grSum(o.gr,grLo,grHi)}× ${grRange()}` : nR(grSum(o.gr),m.g)) : '', o.a.length ? aTxt(o.a) : '', o.z ? zTxt(o)+' Zustieg'+zSuf(o) : ''].filter(Boolean).join(' · ')}</div>
        <div class="rg">nach ${dur(x.to)}${x.road>.8?` · ${x.road.toFixed(1).replace('.',',')} km Luftlinie ab Straße`:''}${oth.length?` · + ${oth.length} in der Nähe`:''}</div></span><span class="dt">+${Math.round(x.det)} min</span></button>
        <a class="btn sm" href="${esc(gm(m))}" target="_blank" rel="noopener noreferrer" aria-label="Route mit Stopp ${esc(nm)} in Google Maps öffnen">Navi</a></div>`; }).join('') : `<div class="empty">Nichts gefunden mit höchstens ${rtMax} min Umweg. Erhöhe den Umweg oder lockere die Filter.</div>`) +
    `<div class="hint" style="padding:8px">${RT.more>0?`Geprüft wurden die 97 Gebiete, die der Strecke am nächsten liegen. ${RT.more} weitere liegen etwas weiter weg. `:''}Fahrzeiten ohne Verkehr, von OSRM (OpenStreetMap-Daten).</div>`; }
function drawRoute(){
  loadPlaces();
  $('#fpanel').innerHTML = `<div class="fr"><b>Entlang der Route</b>${RT?'<button class="lnk" data-rx>Route beenden</button>':''}</div>
    <label class="fld">Start<span class="inl"><input id="rtA" list="rtL" value="${esc(rtF.a)}" placeholder="Ort oder Adresse" autocomplete="off" enterkeyhint="next"><button class="btn sm" data-rl>Mein Standort</button></span></label>
    <label class="fld">Ziel<input id="rtB" list="rtL" value="${esc(rtF.b)}" placeholder="Ort oder Adresse" autocomplete="off" enterkeyhint="search"></label>
    <div class="fr"><b>Umweg höchstens</b><span class="seg">${[15,30,60,90].map(n => `<button data-rm="${n}" class="${rtMax===n?'on':''}">${n}</button>`).join('')}</span><span class="hint">min</span></div>
    <button class="btn pri" data-rgo ${rtBusy?'disabled':''} style="width:100%;justify-content:center;margin-top:8px">${rtBusy?'Suche …':'Suchen'}</button><datalist id="rtL"></datalist>
    <div class="hint" id="fNote" role="status" style="margin-top:8px">${esc(rtMsg) || 'Die Filter für Typ, Ausrichtung, Grad und Zustieg gelten mit. Beim Suchen gehen die Koordinaten an den Routendienst OSRM, genaue Adressen auch an Nominatim (OpenStreetMap).'}</div>`; }
function rtKeep(){ if($('#neQ')) NE.q = $('#neQ').value.trim();  if($('#rtA')){ rtF.a = $('#rtA').value; rtF.b = $('#rtB').value; } }
$('#fpanel').addEventListener('keydown', e => { if(e.key==='Enter' && e.target.id==='neQ') neSearch(); if(e.key==='Enter' && e.target.id==='rtB') rtSearch(); if(e.key==='Enter' && e.target.id==='rtA') $('#rtB').focus(); });
let fMode = 'asp';
function drawPanel(){ fMode==='gr' ? drawGrade() : fMode==='rt' ? drawRoute() : fMode==='ne' ? drawNear() : fMode==='z' ? drawZ() : drawFilter(); }
function sunNote(n){ if(fMode!=='asp') return; const e = $('#fNote'); if(!e || $('#fpanel').hidden) return;
  e.textContent = (!n && terrErr) || (sunMode && map.getZoom()<9 ? 'Zoome weiter hinein: Sonne und Schatten werden für den sichtbaren Ausschnitt berechnet.' : (dirOn.size||sunMode) && map.getZoom()>=9 ? `${n||0} passende Punkte im Ausschnitt` : 'Gebiete ohne bekannte Ausrichtung blendet der Filter aus.'); }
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
  else if('g0' in t.dataset){ grMin = 0; grLo = 0; grHi = SC.length-1; }
  else if('zm' in t.dataset) zMax = +t.dataset.zm;
  else if('rm' in t.dataset){ rtKeep(); rtMax = +t.dataset.rm; drawRoute(); return; }
  else if('rgo' in t.dataset){ rtSearch(); return; }
  else if('rx' in t.dataset){ rtKeep(); rtClear(); drawPanel(); return; }
  else if('nu' in t.dataset){ rtKeep(); NE.u = t.dataset.nu; drawNear(); return; }
  else if('nm' in t.dataset){ rtKeep(); NE[NE.u] = +t.dataset.nm; drawNear(); return; }
  else if('nl' in t.dataset){ NE.q = 'Mein Standort'; drawNear(); return; }
  else if('ngo' in t.dataset){ neSearch(); return; }
  else if('rl' in t.dataset){ rtKeep(); if(!navigator.geolocation){ toast('Standort nicht verfügbar'); return; } navigator.geolocation.getCurrentPosition(p => { rtLoc = [p.coords.latitude,p.coords.longitude]; rtF.a = 'Mein Standort'; if($('#rtB')) rtF.b = $('#rtB').value; drawRoute(); }, () => toast('Standort nicht verfügbar'), {timeout:15000, maximumAge:60000}); return; }
  terrFail.clear(); terrErr = ''; renderChips(); drawPanel(); render(false); });
$('#fpanel').addEventListener('input', e => { if(['rtA','rtB','neQ'].includes(e.target.id)) $('#rtL').innerHTML = placeSuggest(e.target.value).map(n => `<option value="${esc(n)}">`).join('');
  if(e.target.id==='fHr'){ sunH = +e.target.value; $('#fH').textContent = hm(sunH*60); clearTimeout(qT); qT = setTimeout(() => { renderChips(); drawCrags(); }, 120); } });
$('#fpanel').addEventListener('change', e => { if(e.target.id==='fD' && e.target.value){ sunD = e.target.value; drawCrags(); }
  if(['gLo','gHi','gMin'].includes(e.target.id)){ grLo = +$('#gLo').value; grHi = +$('#gHi').value; if(grLo>grHi){ if(e.target.id==='gLo') grHi = grLo; else grLo = grHi; } grMin = +$('#gMin').value; drawGrade(); renderChips(); render(false); } });
/* CondiCaster: Direktlink aus dem Index (cc) oder selbst gemerkt. Fehlt er, zählt ein bekannter Link in höchstens 6 km Nähe. */
const CC = 'https://condicaster.wtf/';
const ccPath = t => { const m = String(t).trim().match(/^(?:https?:\/\/)?(?:www\.)?condicaster\.wtf\/([^\s\/?#]+-\d{6,})\/?(?:[?#].*)?$/i); return m ? m[1] : null; };
const ccName = u => { let t = u; try { t = decodeURIComponent(u); } catch(e){} return t.replace(/-\d+$/,'').split('-').map(w => w[0] ? w[0].toUpperCase()+w.slice(1) : '').join(' '); };
function ccFind(p){ let best = null; const add = (q,u,own) => { const d = kmD(p,q); if(d<=6 && (!best || d<best.d-(own?.3:0))) best = {u, d}; };
  DATA.forEach(g => { if(g.cc) add(g.p[0], g.cc); }); Object.values(LS.get('cc',{})).forEach(x => add(x.p, x.u, true)); return best; }
function ccHtml(p, nm){ const f = ccFind(p);
  return f ? `<a class="btn sm" href="${CC+esc(f.u)}" target="_blank" rel="noopener noreferrer">Wetter: ${esc(ccName(f.u))}${f.d>1.5?` (${Math.round(f.d)} km)`:''}</a><button class="lnk" data-cc>Link ändern</button>`
    : `<a class="btn sm" href="${CC}" target="_blank" rel="noopener noreferrer" data-ccn="${esc(nm)}">Wetter auf CondiCaster</a><button class="lnk" data-cc>Link merken</button>`; }
const ccForm = `<div class="ccf"><label class="fld">Seite des Gebiets auf CondiCaster öffnen, Adresse kopieren, hier einfügen<input inputmode="url" autocomplete="off" placeholder="condicaster.wtf/…"></label></div>`;
function ccWire(el, p, nm, redraw){
  el.querySelector('[data-ccn]')?.addEventListener('click', () => { navigator.clipboard?.writeText(nm).then(() => toast(`„${nm}“ kopiert – dort ins Suchfeld einfügen`), () => {}); });
  el.querySelector('[data-cc]').onclick = () => { if(el.querySelector('.ccf')) return; el.insertAdjacentHTML('beforeend', ccForm); const i = el.querySelector('.ccf input'); i.focus();
    i.oninput = () => { const u = ccPath(i.value); if(!u){ if(i.value.length>20) toast('Das ist keine Gebietsseite von CondiCaster'); return; }
      const c = LS.get('cc',{}); c[tkey(p)] = {p, u}; LS.set('cc', c); toast('Link gemerkt'); redraw(); }; }; }
/* Sonnenbalken in der Detailansicht */
async function sunBox(el, g, p, a, pk, nm, q, pq){
  const tz = tzOf(g,p), wall = g.t==='B' ? [] : a, nav = pk || p, isP = !!pk || q==='park', gm = (x, w) => `https://www.google.com/maps/dir/?api=1&destination=${x.join(',')}${w?'&travelmode=walking':''}`;
  const links = () => `<div class="row"><a class="btn sm nav" href="${gm(nav)}" target="_blank" rel="noopener noreferrer">${isP?`<i class="pp${pq?' v':''}">P</i>${pq==='w'?'Navi zum Wegbeginn (geschätzt)':pq?'Navi zum Parkplatz (vermutet)':'Navi zum Parkplatz'}`:'Navi hierher'}</a>${pk ? `<a class="btn sm" href="${gm(p,true)}" target="_blank" rel="noopener noreferrer">Zu Fuß zur Wand</a>` : ''}${pq==='w' || !isP ? `<a class="btn sm" href="https://www.google.com/maps/search/parking/@${nav.join(',')},15z" target="_blank" rel="noopener noreferrer">Parkplätze suchen</a>` : ''}${ccHtml(p,nm)}</div>${pq ? `<div class="hint">${pq==='w' ? 'Der Führer nennt keinen Parkplatz. Ziel ist die Stelle, an der der Fußweg laut Karte die Straße erreicht.' : 'Der Führer nennt keinen Parkplatz. Dieser liegt laut Karte am nächsten am Fußweg.'} Bitte vor Ort prüfen.</div>` : ''}`;
  el.innerHTML = '<div class="hint">Berechne Sonne …</div>' + links(); const wire = () => ccWire(el, p, nm, () => { const q = el.querySelector('.row'); el.querySelector('.ccf')?.remove(); q.outerHTML = links(); wire(); }); wire();
  let t = terr.get(tkey(p)); if(!t) try { t = await terrainAt(p); terr.set(tkey(p),t); dbPut('kv','terr',[...terr].slice(-3000)).catch(()=>{}); } catch(e){ el.innerHTML = '<div class="hint">Für die Sonnenberechnung wird einmal Internet gebraucht.</div>' + links(); wire(); return; }
  const draw = () => { const w = sunWin(p,t,wall,sunD,tz), pc = m => ((Math.min(1320,Math.max(300,m))-300)/10.2).toFixed(1), today = sunD===isoToday(), now = (Date.now()-dayStart(sunD,tz))/6e4, dt = new Date(sunD+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'long'});
    el.innerHTML = `<div class="sunh"><b>${today?'Heute':dt}: ${w.length ? 'Sonne '+w.map(x => hm(x[0])+'–'+hm(x[1])).join(', ') : 'keine direkte Sonne'}</b><input type="date" value="${sunD}" aria-label="Datum"></div>
      <div class="bar2" role="img" aria-label="Sonnenzeiten zwischen 5 und 22 Uhr">${w.map(x => `<i style="left:${pc(x[0])}%;width:${(pc(x[1])-pc(x[0])).toFixed(1)}%"></i>`).join('')}${today && now>300 && now<1320 ? `<u style="left:${pc(now)}%"></u>` : ''}</div><div class="ticks"><span>6</span><span>9</span><span>12</span><span>15</span><span>18</span><span>21</span></div>
      <div class="hint">${t.e} m ü. M.${wall.length ? '' : t.sl>=12 ? ` · Hang nach ${DE[DIR[Math.round(t.as/45)%8]]}` : ''} · berechnet aus ${wall.length?'Wandausrichtung und ':''}Gelände, ohne Bäume und Wolken</div>${links()}`; wire();
    el.querySelector('input[type=date]').onchange = e => { if(e.target.value){ sunD = e.target.value; draw(); } }; };
  draw();
}
function render(fit){
  visible = DATA.filter(matches);
  map.removeLayer(cluster); cluster = mkCluster(); map.addLayer(cluster); cragLayer.clearLayers();
  const ms = [];
  visible.forEach(g => {
    const pts = (!g.k.length || g.ueb) ? g.p : g.p.slice(0,1);
    pts.forEach((pt,i) => { const m = L.marker(pt, {icon:icon(g,i>0), title:g.n+(g.k.length?` – Führer mit ${g.k.length} Klettergärten`:'')}); m.on('click', () => { openDetail(g); showGuide(g); }); ms.push(m); });
  });
  cluster.addLayers(ms); drawCrags(); renderList();
  if(fit && visible.length){ const pts = visible.flatMap(g => g.k.length ? g.k.map(k=>k.p) : g.p);
    map.fitBounds(L.latLngBounds(pts), {padding:[40,40], maxZoom:11}); }
}
const cragCanvas = L.canvas({padding:.3}), selLayer = L.layerGroup().addTo(map);
let sel = null, dots = [];   // sel = {g} ganzer Führer oder {g,i} einzelner Klettergarten; dots = gezeichnete Punkte
const kKey = (g,k) => g.t+k.p.join();
/* Klettergärten im sichtbaren Ausschnitt. Gleiche Koordinate = ein Punkt mit mehreren Namen. Die Punkte des gewählten Führers sind auf jeder Zoomstufe da. */
function drawCrags(){
  cragLayer.clearLayers(); selLayer.clearLayers(); dots = [];
  const z = map.getZoom(), hideG = RT ? true : !!sunMode && z>=9, all = RT ? z>=11 : z >= (sunMode ? 9 : 7), whole = sel && sel.i==null ? sel.g : null;
  if(hideG === map.hasLayer(cluster)) hideG ? map.removeLayer(cluster) : map.addLayer(cluster);
  if(!map.hasLayer(cragLayer)) map.addLayer(cragLayer);
  const bb = map.getBounds().pad(.05), pos = new Map(), need = [];
  // Bouldergebiete zählen mit ihrem Hauptpunkt mit, sobald nach Sonne gefiltert wird
  const from = all ? visible.filter(g => g!==whole) : []; if(whole) from.push(whole);
  from.forEach(g => (all && sunMode && g.t==='B' && !g.ueb ? [...g.k, {n:g.n, p:g.p[0], a:g.a, gr:g.gr, q:'', main:true}] : g.k).forEach((k,i) => {
    if(!bb.contains(k.p)) return;
    if(all && sunMode && !terr.has(tkey(k.p))) { if(!terrFail.has(tkey(k.p))) need.push(k.p); return; }
    if(!kOk(k) || all && !kSun(g,k)) return;
    const key = kKey(g,k); if(!pos.has(key)) pos.set(key, []); pos.get(key).push({g,k,i}); }));
  const base = z<9 ? 4 : z<11 ? 5 : 6;
  pos.forEach(L_ => { const own = whole && L_.some(x => x.g===whole), {g,k} = L_[0], rough = k.q==='ort' || k.q==='ref', dim = whole && !own;
    const c = L.circleMarker(k.p, {renderer:cragCanvas, bubblingMouseEvents:false, radius:own?Math.max(6,base):k.sub?base-1:base, color:rough?COL[g.t]:'#fff', opacity:dim?.4:1, weight:rough?2:1.5, fillColor:rough?'#fff':COL[g.t], fillOpacity:dim?.3:.95});
    c.bindTooltip(() => { const names = [...new Set(L_.map(x => x.k.n + (x.k.a.length ? ' · '+aTxt(x.k.a) : '')))];
      return names.slice(0,4).map(esc).join('<br>') + (names.length>4 ? `<br>+ ${names.length-4} weitere` : '') + (k.gr.length ? `<br>${grMin ? `${grSum(k.gr,grLo,grHi)}× ${grRange()}` : `${nR(grSum(k.gr),g)}, ${esc(k.gr[0].g)}–${esc(k.gr[k.gr.length-1].g)}`}` : '') + (k.z ? `<br>${zTxt(k)} Zustieg${zSuf(k)}` : '') + (rough ? '<br><i>ungefähre Lage</i>' : k.q==='park' ? '<br><i>Punkt ist der Parkplatz</i>' : ''); }, {className:'cl', direction:'top', offset:[0,-4]});
    c.on('click', e => pick(e.containerPoint)); cragLayer.addLayer(c); dots.push({p:k.p, L_}); });
  if(sel && sel.i!=null){ const k = sel.g.k[sel.i];
    if(k.pk){ L.polyline([k.pk,k.p], {color:'#1c1b19', weight:2, dashArray:'3 5', opacity:.7, interactive:false}).addTo(selLayer);
      L.marker(k.pk, {icon:L.divIcon({className:'', html:`<div class="pmk${k.pq?' v':''}">P</div>`, iconSize:[22,22], iconAnchor:[11,11]}), interactive:false, keyboard:false}).addTo(selLayer); }
    L.circleMarker(k.p, {radius:15, color:'#1c1b19', weight:3, fill:false, interactive:false}).addTo(selLayer);
    L.circleMarker(k.p, {radius:8, color:'#fff', weight:2, fillColor:COL[sel.g.t], fillOpacity:1, interactive:false}).addTo(selLayer); }
  if(!RT || all) sunNote(pos.size);
  if(need.length) loadTerrain(need);
}
/* Tipp auf die Karte: der nächste Punkt gewinnt, auch wenn der Finger knapp daneben liegt. Liegen mehrere fast aufeinander, kommt eine Auswahl. */
function pick(pt){
  const near = dots.map(d => ({...d, d:map.latLngToContainerPoint(d.p).distanceTo(pt)})).filter(d => d.d<=22).sort((a,b) => a.d-b.d);
  if(!near.length) return closeDetail();
  const hit = near.filter(d => d.d <= near[0].d+4).flatMap(d => d.L_);
  if(hit.length===1) return openCrag(hit[0].g, hit[0].i);
  openPick(hit, near[0].p);
}
map.on('moveend', drawCrags);
function renderList(){
  if(RT && RT.near){ $('#cnt').textContent = `${RT.hits.length.toLocaleString('de-DE')} Klettergärten in der Nähe`; $('#cntLoc').textContent = RT.u==='km' ? `bis ${RT.max} km` : `bis ${zMin(RT.max)}`; $('#list').innerHTML = neHtml(); return; }
  if(RT){ $('#cnt').textContent = `${RT.hits.length} Gebiete entlang der Route`; $('#cntLoc').textContent = `bis ${rtMax} min Umweg`; $('#list').innerHTML = rtHtml(); return; }
  const nOff = DATA.filter(g=>g.f.some(isOffline)).length;
  $('#cnt').textContent = DATA.length ? `${visible.length} von ${DATA.length} Führern` : 'Keine Führerliste';
  $('#cntLoc').textContent = (gdMap.size && gdAuthOk() ? 'Google Drive · ' : '') + (dirOk ? 'Ordner · ' : '') + (nOff ? `${nOff} offline` : 'nichts offline');
  if(!DATA.length){ $('#list').innerHTML = `<div class="empty">Tippe oben rechts auf das Ordner-Symbol und verbinde deinen Topos-Ordner oder lade die <code>${INDEX_NAME}</code>.</div>`; return; }
  if(!visible.length){ $('#list').innerHTML = noHits(); return; }
  const by = {}; visible.forEach(g => (by[g.c] = by[g.c] || []).push(g));
  const order = [...Object.keys(LAND).filter(k=>by[k]), ...Object.keys(by).filter(k=>!LAND[k])];
  $('#list').innerHTML = order.map(k => `<div class="grp">${esc(landName(k))} · ${by[k].length}</div>` +
    by[k].sort((a,b)=>a.n.localeCompare(b.n,'de')).map(g => `<button class="it" data-id="${esc(g.id)}"><span class="sw" style="background:${COL[g.t]}"></span>
      <span class="tx"><div class="nm">${favs.has(g.id)?'★ ':''}${esc(g.n)}</div><div class="rg">${esc(g.r)}${g.y?' · '+esc(g.y):''}${g.k.length?' · '+(dirOn.size||grMin||zMax ? g.k.filter(kOk).length+' von '+g.k.length+' passend' : g.k.length+' Klettergärten'):g.s.length?' · '+g.s.length+' Kapitel':''}</div></span>
      ${g.f.some(isOffline)?'<span class="bd loc">offline</span>':''}</button>`).join('')).join('');
}
function renderChips(){
  $('#chips').innerHTML = `<button class="chip ${RT&&RT.near?'sel':''}" data-f="ne">◎ In der Nähe${RT&&RT.near?`: ${RT.u==='km'?RT.max+' km':zMin(RT.max)}`:''}</button><button class="chip ${RT&&!RT.near?'sel':''}" data-f="rt">⇄ Entlang der Route</button><button class="chip ${grMin?'sel':''}" data-f="gr">Grad${grMin?`: ${grRange()} · ab ${grMin}`:''}</button><button class="chip ${zMax?'sel':''}" data-f="z">Zustieg${zMax?`: bis ${zMin(zMax)}`:''}</button><button class="chip ${dirOn.size||sunMode?'sel':''}" data-f="asp">☀ Ausrichtung${dirOn.size?': '+aTxt(DIR.filter(d=>dirOn.has(d))):''}${sunMode?(sunMode==='sun'?' · sonnig ':' · schattig ')+hm(sunH*60):''}</button>` + Object.entries(TYP).map(([k,v]) => `<button class="chip ${typeOn.has(k)?'':'off'}" data-t="${k}"><span class="dot" style="background:${COL[k]}"></span>${v}</button>`).join('') +
    `<button class="chip ${onlyFav?'sel':''}" data-f="fav">★ Favoriten</button><button class="chip ${onlyLocal?'sel':''}" data-f="loc">Nur offline</button>`;
}
$('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if(!b) return;
  if(b.dataset.t){ const t=b.dataset.t; typeOn.has(t)?typeOn.delete(t):typeOn.add(t); if(!typeOn.size) typeOn=new Set(Object.keys(TYP)); LS.set('types',[...typeOn]); }
  if(['asp','gr','rt','z','ne'].includes(b.dataset.f)){ rtKeep(); const same = fMode===b.dataset.f && !$('#fpanel').hidden; fMode = b.dataset.f; $('#fpanel').hidden = same; if(!same){ if(!rtBusy) rtMsg = ''; drawPanel(); } return; }
  if(b.dataset.f==='fav') onlyFav=!onlyFav; if(b.dataset.f==='loc') onlyLocal=!onlyLocal;
  renderChips(); render(false); });
$('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => render(true), 250); });

/* ---------- Detailansicht ---------- */
let cur = null;
/* Sektoren und Kapitel aus dem Inhaltsverzeichnis: haben keine Koordinaten, springen aber auf die Seite */
function secRows(g, q){
  const w = norm(q||'').split(/\s+/).filter(Boolean), multi = new Set(g.s.map(x=>x.fi)).size > 1; let last = null;
  const hits = g.s.filter(x => { const n = norm(x.n); return w.every(y => n.includes(y)) && (w.length || ((!dirOn.size || dirHit(x.a)) && kGr(x) && kZ(x))); });
  if(!hits.length) return '<div class="empty">Kein passendes Kapitel.</div>';
  return hits.map(x => { const f = g.f[x.fi]; let h = '';
    if(multi && x.fi!==last){ last = x.fi; h = `<div class="sech">${esc(f ? (f.lbl||f.name) : '')}</div>`; }
    return h + `<button class="sec" data-view="${x.fi}" data-pg="${x.pg}"><span>${esc(x.n)}${aBadge(x.a)}${x.gr.length?`<span class="gb"><b>${g.gq?'ca. ':''}${nR(grSum(x.gr),g)}</b> ${esc(x.gr[0].g)}–${esc(x.gr[x.gr.length-1].g)}${grMin?` · <b>${grSum(x.gr,grLo,grHi)}× ${grRange()}</b>`:''}</span>`:''}</span><small>S. ${x.pg}</small></button>`; }).join('');
}
const secHtml = g => g.s.length ? `<div id="secBox"><h4>Sektoren und Kapitel (${g.s.length})</h4><p class="hint">Aus dem Inhaltsverzeichnis des Führers, ohne Position auf der Karte.</p><div id="secL"></div></div>` : '';
const findHtml = g => g.k.length + g.s.length > 8 ? '<input id="secQ" class="secq" type="search" placeholder="In diesem Führer suchen" aria-label="Klettergärten und Kapitel suchen" autocomplete="off">' : '';
function filterDetail(g, q){
  const w = norm(q||'').split(/\s+/).filter(Boolean), ok = n => { const x = norm(n); return w.every(y => x.includes(y)); };
  g.k.forEach((k,i) => { const el = $('#crag'+i); if(!el) return; el.hidden = !(ok(k.n) && (w.length || kOk(k))); let nx = el.nextElementSibling; while(nx && nx.classList.contains('sunb')){ nx.hidden = el.hidden; nx = nx.nextElementSibling; } });
  const cb = $('#cragBox'); if(cb) cb.hidden = w.length>0 && !g.k.some(k => ok(k.n));
  const sb = $('#secBox'); if(sb){ sb.hidden = w.length>0 && !g.s.some(x => ok(x.n)) && g.k.some(k => ok(k.n)); $('#secL').innerHTML = secRows(g, q); }
}
const cragRow = (g, k, i, hl, one) => `<div class="crag ${hl?'hl':''}" id="crag${i}">
      <span class="cn">${one ? '' : `<button class="ck" data-crag="${i}">${k.sub?'↳ ':''}${esc(k.n)}${k.pg?` <small>· S. ${esc(k.pg)}</small>`:''}${qTxt(k)}</button>`}${k.a.length?aBadge(k.a,false,k.aw):`<span id="est${i}">${eBadge(k)}</span>`}${zBadge(k)}${grBadge(k,g,i)}</span>
      ${one ? '' : `<button class="btn sm" data-sun="${i}" aria-label="Sonne und Route für ${esc(k.n)}">☀</button><button class="btn sm" data-fly="${i}">Karte</button>
      ${k.pg ? `<button class="btn sm ${g.f[k.fi]&&canOpen(g.f[k.fi])?'ok':''}" data-view="${k.fi}" data-pg="${esc(k.pg)}">Topo</button>` : ''}`}</div>`;
const qTxt = k => k.u ? ' <small>· vor Ort bestätigt</small>' : k.q==='ort'||k.q==='ref' ? ' <small>· ungefähre Lage</small>' : k.q==='park' ? ' <small>· Punkt ist der Parkplatz</small>' : '';
const fileHtml = (g, f, fi, pg) => { const off = isOffline(f), k = fkey(f);
    return `<div class="file">${f.lbl?`<div style="font-weight:600;font-size:14px;margin-bottom:2px">${esc(f.lbl)}</div>`:''}
      <div class="fn">${esc(f.path||f.name)}${f.mb?' · '+f.mb+' MB':''}${off?' · <b>offline gespeichert</b>':''}</div><div class="row">
      ${pg && lightCan(f,pg) ? `<button class="btn ok" data-view="${fi}" data-pg="${pg}">Topo öffnen, S. ${pg}</button><button class="btn" data-view="${fi}" data-pg="${pg}" data-full>Ganzer Führer</button>` : canOpen(f) ? `<button class="btn ok" data-view="${fi}" data-pg="${pg||1}" data-full>${pg?`Topo öffnen, S. ${pg}`:'Öffnen'}${!off&&gdCan(f)?' (Drive)':''}</button>` : ''}
      ${!off && (gdCan(f)||dirOk) ? `<button class="btn" data-save="${fi}">Offline speichern</button>` : ''}
      ${!off ? `<label class="btn ${canOpen(f)?'':'pri'}">${canOpen(f)?'Datei wählen':'Vom Gerät holen'}<input type="file" accept="application/pdf,.pdf" hidden data-add="${esc(k)}"></label>` : ''}
      ${off && !pg ? `<button class="btn sm" data-del="${esc(k)}">Offline entfernen</button>` : ''}</div></div>`; };
let redo = () => {}, picked = [];
function showDetail(s, again){ hereStop(); sel = s; redo = again; $('#detail').classList.add('open'); $('#detail').scrollTop = 0; $('#dBody').scrollTop = 0; drawCrags(); }
function closeDetail(){ hereStop(); const o = $('#detail').classList.contains('open'); $('#detail').classList.remove('open'); if(o || sel){ sel = null; drawCrags(); } }
/* freie Kartenfläche über der Detailansicht */
const sheetH = () => { const d = $('#detail'); return d.offsetWidth > innerWidth*.7 ? d.offsetHeight : 0; };
function keepSeen(p){ const q = map.latLngToContainerPoint(p), top = 130, bot = innerHeight - sheetH() - 30; if(q.y<top || q.y>bot || q.x<20 || q.x>innerWidth-20) map.panBy([q.x-innerWidth/2, q.y-(top+Math.max(bot,top))/2]); }
/* Tipp auf ein Führer-Fähnchen: Karte so legen, dass man seine Klettergärten überblickt. Sind sie schon gut zu sehen, bleibt sie stehen. */
function showGuide(g){ if(!g.k.length) return; const h = sheetH(), bb = L.latLngBounds(g.k.map(k => k.p)), n = g.k.filter(k => { const q = map.latLngToContainerPoint(k.p); return q.x>0 && q.x<innerWidth && q.y>110 && q.y<innerHeight-h; }).length;
  if(n < g.k.length*.8 || map.getBoundsZoom(bb, false, L.point(60, 150+h)) > map.getZoom()) map.fitBounds(bb, {paddingTopLeft:[30,130], paddingBottomRight:[30,h+20], maxZoom:12}); }
/* Ein einzelner Klettergarten */
function openCrag(g, i, fly){
  const k = g.k[i]; if(!k) return openDetail(g); cur = g; const f = g.f[k.fi];
  $('#dBody').innerHTML = `<h3>${esc(k.n)}</h3><div class="meta">Klettergarten${qTxt(k)} · ${esc([g.r, landName(g.c)].filter(Boolean).join(' · '))}</div>${(h => h ? `<div class="nd">${neDist(h)} ab ${RT.A.me ? 'deinem Standort' : esc(RT.A.n)}</div>` : '')(RT && RT.near && RT.hits.find(x => (x.m.g===g && x.m.i===i) || x.o.some(y => y.g===g && y.i===i)))}
    <button class="btn all" data-all><span class="sw" style="background:${COL[g.t]}"></span><span>${esc(g.n)}${g.k.length>1?`<small>Alle ${g.k.length} Klettergärten im Führer</small>`:'<small>Zum Führer</small>'}</span><b aria-hidden="true">›</b></button>
    ${f ? fileHtml(g,f,k.fi,k.pg) : ''}${cragRow(g,k,i,false,true)}<div class="here" id="here"></div>`;
  if(f && k.pg) lpWarm(f, k.pg);   // erste Seite schon holen, rund 100 kB
  showDetail({g,i}, () => openCrag(g,i)); openSun(i); openGr(i); estOne(k,i); hereDraw();
  if(fly) map.setView(k.p, Math.max(map.getZoom(),13), {animate:false}); keepSeen(k.p);
}
async function estOne(k, i){ if(!canEst(k) || terr.has(tkey(k.p))) return; try { terr.set(tkey(k.p), await terrainAt(k.p)); } catch(e){ return; } if(cur && cur.k[i]===k){ const el = $('#est'+i); if(el) el.innerHTML = eBadge(k); } }
/* Mehrere Klettergärten auf (fast) derselben Stelle */
function openPick(hit, p){
  picked = [...new Map(hit.map(x => [x.g.id+'|'+x.i, x])).values()]; const more = new Set(picked.map(x => x.k.p.join())).size > 1 && map.getZoom()<17;
  cur = picked[0].g;
  $('#dBody').innerHTML = `<h3>${picked.length} Klettergärten hier</h3><div class="meta">Tippe auf einen, um ihn auszuwählen.</div>${more?'<button class="btn sm" data-near>Näher heran</button>':''}<div class="pks">` +
    picked.slice(0,60).map((x,n) => `<button class="pk" data-pick="${n}"><span class="sw" style="background:${COL[x.g.t]}"></span><span class="tx"><b>${esc(x.k.n)}</b><small>${esc(x.g.n)}${x.k.pg?' · S. '+esc(x.k.pg):''}${x.k.gr.length?` · ${nR(grSum(x.k.gr),x.g)} ${esc(x.k.gr[0].g)}–${esc(x.k.gr[x.k.gr.length-1].g)}`:''}${x.k.z?` · ${zTxt(x.k)} Zustieg${zSuf(x.k)}`:''}</small></span>${aBadge(x.k.a,false,x.k.aw)}</button>`).join('') + (picked.length>60?`<p class="hint">+ ${picked.length-60} weitere. Geh näher heran.</p>`:'') + '</div>';
  picked.at = p; showDetail(null, () => openPick(hit,p)); keepSeen(p);
}
const byId = id => DATA.find(g => String(g.id) === String(id));
function openDetail(g, fly){
  cur = g;
  if(fly){ const pts = g.k.length ? g.k.map(k=>k.p) : g.p;
    pts.length>1 ? map.fitBounds(L.latLngBounds(pts), {padding:[60,60], maxZoom:12}) : map.setView(pts[0], Math.max(map.getZoom(),10)); }
  const files = g.f.map((f,fi) => fileHtml(g,f,fi)).join('');
  const crags = g.k.length ? `<div id="cragBox"><h4>Klettergärten (${g.k.length})</h4>` + g.k.map((k,i) => cragRow(g,k,i,false)).join('') + '</div>' : '';
  $('#dBody').innerHTML = `<div style="display:flex;align-items:flex-start;gap:4px">
      <button class="star ${favs.has(g.id)?'on':''}" id="dStar" aria-label="Favorit">★</button><h3>${esc(g.n)}</h3></div>
    <div class="meta">${[g.r, landName(g.c), g.y?'Ausgabe '+g.y:''].filter(Boolean).map(esc).join(' · ')}</div>
    <div class="tags"><span class="tag t" style="background:${COL[g.t]}">${TYP[g.t]}</span>${g.ueb?'<span class="tag">überregional</span>':''}
      ${g.k.length?'<span class="tag">Klettergärten mit Koordinaten aus dem PDF</span>':`<span class="tag">${esc(SRC[g.src]||'')}</span>`}</div>
    ${g.note?`<div class="note">${esc(g.note)}</div>`:''}${g.a.length||g.sun?`<div class="note">${g.a.length?aBadge(g.a, g.aq==='hang')+' ':''}${esc(g.sun)}</div>`:''}${!g.ueb&&(g.t==='B'||!g.k.length)?'<div class="sunb" id="gSun"></div>':''}${g.gr.length?`<details class="gd" ${g.ueb||g.k.length>1?'':'open'}><summary><b>Schwierigkeiten</b>&nbsp;· ${g.gq?'ca. ':''}${nR(grSum(g.gr),g)} im Führer</summary>${grBox(g,g)}</details>`:''}${files}${findHtml(g)}${crags}${secHtml(g)}`;
  const si = $('#secQ'); if(si){ const own = norm(g.n+' '+g.r), w = norm($('#q').value).split(/\s+/).filter(x => x && !own.includes(x));
    if(w.length && [...g.k,...g.s].some(x => w.every(y => norm(x.n).includes(y)))) si.value = w.join(' ');
    si.oninput = () => filterDetail(g, si.value); }
  filterDetail(g, si ? si.value : '');
  showDetail({g}, () => openDetail(g));
  if($('#gSun')) sunBox($('#gSun'), g, g.p[0], g.a, g.pk, g.n.replace(/\s*\b(Boulder(n|ing)?|Bloc)\b\s*/gi,' ').trim());
  estLoad(g);
}
function openGr(i, toggle){ const row = $('#crag'+i), k = cur.k[i]; if(!row || !k.gr.length) return; const o = $('#gr_'+i); if(o){ if(toggle) o.remove(); return; }
  const d = document.createElement('div'); d.className = 'sunb gbx'; d.id = 'gr_'+i; row.after(d); d.innerHTML = grBox(k, cur); }
function openSun(i, toggle){ const row = $('#crag'+i); if(!row) return; const o = $('#sun_'+i);
  if(o){ if(toggle) o.remove(); return; }
  const d = document.createElement('div'); d.className = 'sunb'; d.id = 'sun_'+i; ($('#gr_'+i) || row).after(d); sunBox(d, cur, cur.k[i].p, cur.k[i].a, cur.k[i].pk, cur.k[i].n, cur.k[i].q, cur.k[i].pq); }
$('#dClose').onclick = closeDetail;
map.on('click', e => pick(e.containerPoint));
$('#list').addEventListener('click', e => {
  if(e.target.closest('[data-rx]')){ rtClear(); return; } if(e.target.closest('[data-more]')){ neShow += 200; const t = $('#list').scrollTop; renderList(); $('#list').scrollTop = t; return; } const rs = e.target.closest('[data-rs]'); if(rs){ rtSort = rs.dataset.rs; renderList(); return; }
  const ri = e.target.closest('[data-ri]'); if(ri){ const m = RT.hits[+ri.dataset.ri].m; m.i==null ? openDetail(m.g, true) : openCrag(m.g, m.i, true); setSheet('min'); return; } if(e.target.closest('a')) return;
  const it = e.target.closest('.it'); if(it){ openDetail(byId(it.dataset.id), true); setSheet('min'); } });
$('#dBody').addEventListener('click', async e => {
  if(e.target.closest('[data-here]')){ hereStart(); return; } if(e.target.closest('[data-hx]')){ hereStop(); hereDraw(); return; } if(e.target.closest('[data-hundo]')){ await hereUndo(); return; }
  const hs = e.target.closest('[data-hset]'); if(hs){ await hereSet(hs.dataset.hset); return; }
  if(e.target.id==='dStar'){ favs.has(cur.id)?favs.delete(cur.id):favs.add(cur.id); LS.set('favs',[...favs]); render(false); redo(); return; }
  if(e.target.closest('[data-all]')){ const g = cur; openDetail(g); showGuide(g); return; }
  const pk = e.target.closest('[data-pick]'); if(pk){ const x = picked[+pk.dataset.pick]; openCrag(x.g, x.i); return; }
  if(e.target.closest('[data-near]')){ const p = picked.at; closeDetail(); map.setView(p, Math.min(18, map.getZoom()+2)); return; }
  const ck = e.target.closest('[data-crag]'); if(ck){ openCrag(cur, +ck.dataset.crag, true); return; }
  const fl = e.target.closest('[data-fly]'); if(fl){ map.setView(cur.k[+fl.dataset.fly].p, 14, {animate:false}); openCrag(cur, +fl.dataset.fly); return; }
  const gb = e.target.closest('[data-gr]'); if(gb){ openGr(+gb.dataset.gr, true); return; }
  const su = e.target.closest('[data-sun]'); if(su){ openSun(+su.dataset.sun, true); return; }
  const v = e.target.closest('[data-view]'); if(v){ openViewer(cur, +v.dataset.view, +v.dataset.pg, 'full' in v.dataset); return; }
  const sv = e.target.closest('[data-save]'); if(sv){ await saveOffline(cur.f[+sv.dataset.save]); redo(); return; }
  const d = e.target.closest('[data-del]'); if(d){ await dbDel('pdf', d.dataset.del); await refreshOffline(); redo(); toast('Offline-Kopie entfernt'); }
});
$('#dBody').addEventListener('change', async e => {
  const inp = e.target.closest('[data-add]'); if(!inp || !inp.files[0]) return;
  const key = inp.dataset.add, file = inp.files[0], want = ALLFILES.get(key).f.name;
  if(norm(file.name)!==norm(want) && await ask(`Die gewählte Datei heißt „${file.name}“, erwartet war „${want}“. Trotzdem diesem Führer zuordnen?`, ['Abbrechen','Zuordnen'])!==1) return;
  try { await storeBlob(key, file); await refreshOffline(); redo(); toast('Offline gespeichert'); } catch(err){ toast('Speichern fehlgeschlagen – evtl. ist der Speicher voll'); }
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
function pdfOpen(src){
  class T extends pdfjsLib.PDFDataRangeTransport { requestDataRange(b,e){ src.read(b,e).then(buf => this.onDataRange(b, buf)).catch(()=>{}); } }
  return pdfjsLib.getDocument({range:new T(src.size, src.head), length:src.size, rangeChunkSize:262144, disableAutoFetch:true, disableStream:true}).promise; }
/* ---------- Schnellansicht ----------
 * Holt genau die gebrauchten Seiten: eine Anfrage je Seite statt Verzeichnis und Seitenbaum des ganzen PDFs.
 * Gesehene Seiten bleiben auf dem Gerät (höchstens LP_MAX) und gehen danach auch ohne Netz. */
const LP_MAX = 600, lpJobs = new Map(); let vL = null;
const tpParts = f => { for(const n of [f.name, ...f.alt]){ const p = tpMap.get(slug(n)); if(p) return p; } return null; };
const tpFor = (f, pg) => (tpParts(f) || []).find(x => pg>=x.a && pg<=x.b) || null;
const lightCan = (f, pg) => gdAuthOk() && !isOffline(f) && !!tpFor(f, pg||1);
/* Google stuft manche Pakete als Text ein und schickt Ausschnitte davon dann so, dass sie nicht lesbar sind.
 * Dann wird das ganze Paket geholt; die letzten zwei bleiben im Speicher. sig = womit der Ausschnitt anfangen muss. */
const tpAll = new Map(), tpSig = (u, sig) => u.length>=4 && String.fromCharCode(...u.slice(0,4))===sig;
function tpWhole(id){ let j = tpAll.get(id); if(!j){ j = gdFetch('files/'+id, {alt:'media'}, null, 1).then(async r => new Uint8Array(await r.arrayBuffer())); tpAll.set(id, j); j.catch(() => tpAll.delete(id)); while(tpAll.size > 2) tpAll.delete(tpAll.keys().next().value); } return j; }
async function tpRead(id, a, b, sig){
  if(!tpAll.has(id)) try { const r = await gdFetch('files/'+id, {alt:'media'}, {Range:`bytes=${a}-${b-1}`}, 2), v = new Uint8Array(await r.arrayBuffer()), u = r.status===206 ? v : v.slice(a, b);
    if(tpSig(u, sig) && u.length<=b-a) return u; } catch(e){ if(!(e instanceof TypeError) || navigator.onLine===false) throw e; }
  const u = (await tpWhole(id)).slice(a, b); if(!tpSig(u, sig)) throw new Error('Paket nicht lesbar'); return u; }
const tpHeads = new Map();
function tpHead(x){   // Seitenverzeichnis eines Pakets: {n: Seiten im ganzen Führer, at: Seite -> [Anfang, Ende]}
  if(!tpHeads.has(x.id)) tpHeads.set(x.id, (async () => { const c = await dbGet('kv','lh:'+x.id); let j = c;
    if(!j){ let u = await tpRead(x.id, 0, Math.min(x.size||8192, 8192), 'TPK1'); const l = new DataView(u.buffer, u.byteOffset).getUint32(4, true); if(u.length < 8+l) u = await tpRead(x.id, 0, 8+l, 'TPK1');
      j = JSON.parse(new TextDecoder().decode(u.slice(8, 8+l))); j.o = 8+l; dbPut('kv','lh:'+x.id, j).catch(()=>{}); }
    const at = new Map(); let o = j.o; j.p.forEach((n,i) => { at.set(n, [o, o+j.l[i]]); o += j.l[i]; }); return {n:j.n, s:j.s, at}; })().catch(e => { tpHeads.delete(x.id); throw e; }));
  return tpHeads.get(x.id); }
async function lpKeep(k, blob){ try { await dbPut('kv', k, blob); const L_ = LS.get('lp', []).filter(x => x!==k); L_.push(k); while(L_.length > LP_MAX) dbDel('kv', L_.shift()).catch(()=>{}); LS.set('lp', L_); } catch(e){} }
/* Eine Seite als Bild. null = Seite ist in keinem Paket. */
function lpGet(f, n){ const x = tpFor(f, n); if(!x) return Promise.resolve(null); const k = 'lp:'+x.id+':'+n; if(lpJobs.has(k)) return lpJobs.get(k);
  const job = (async () => { const c = await dbGet('kv', k); if(c) return c; const h = await tpHead(x), r = h.at.get(n); if(!r || (h.s && f.size && h.s!==f.size)) return null;
    const b = new Blob([await tpRead(x.id, r[0], r[1], 'RIFF')], {type:'image/webp'}); lpKeep(k, b); return b; })().finally(() => lpJobs.delete(k));
  lpJobs.set(k, job); return job; }
const lpWarm = (f, n) => { if(f && lightCan(f, n)) lpGet(f, n).catch(()=>{}); };
async function showLight(n, back){
  const v = vL, run = ++v.run; $('#vmsg').textContent = ''; if(vPage!==n || !v.img) $('#vcan').style.opacity = '.35';
  let b, im; try { b = await lpGet(v.f, n); if(b){ if(vL!==v || run!==v.run) return; im = await createImageBitmap(b); } } catch(e){ if(vL!==v || run!==v.run) return; $('#vcan').style.opacity = '1';
    if(back){ $('#vpg').value = vPage; toast(netErr(e)); return; } if(navigator.onLine===false){ $('#vmsg').textContent = netErr(e); return; } toast('Schnellansicht nicht erreichbar, öffne den ganzen Führer'); return openViewer(v.g, v.fi, n, true); }
  if(vL!==v || run!==v.run){ if(im) im.close(); return; }
  if(!b) return openViewer(v.g, v.fi, n, true);   // nicht im Paket: ganzer Führer an derselben Stelle
  vPage = n; $('#vpg').value = n; v.img = true; const h = await tpHead(tpFor(v.f, n)).catch(() => null); if(h) v.n = h.n; $('#vtot').textContent = v.n ? '/ '+v.n : '';
  const c = $('#vcan'), w = ($('#vscroll').clientWidth-20)*vZoom; c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im,0,0); c.style.width = w+'px'; c.style.height = (w*im.height/im.width)+'px'; im.close();
  c.style.display = 'block'; c.style.opacity = '1'; $('#vscroll').scrollTop = 0; $('#vscroll').scrollLeft = 0;
  for(const m of [n+1, n+2, n-1]) if(m>0) lpWarm(v.f, m); }
const vN = () => vL ? (vL.n || 1e9) : vDoc ? vDoc.numPages : 0;
$('#vFull').onclick = () => { if(vL) openViewer(vL.g, vL.fi, vPage, true); };
async function openViewer(g, fi, pg, full){
  const f = g.f[fi]; if(!f) return; vL = null; $('#vFull').hidden = true;
  if(!full && lightCan(f, pg||1)){ vRun++; if(vDoc){ vDoc.destroy(); vDoc = null; } vVp = null; vMark = ''; $('#vhl').innerHTML = ''; $('#vfind').hidden = true; $('#vtitle').textContent = g.n; $('#viewer').classList.add('open'); $('#vcan').style.display = 'none'; $('#vtot').textContent = '';
    vZoom = 1; vPage = pg||1; $('#vpg').value = vPage; vL = {g, fi, f, n:0, run:0, img:false}; $('#vFull').hidden = false; await showLight(vPage); if(vL && !vL.img && !$('#vmsg').textContent) $('#vmsg').textContent = 'Seite wird geladen …'; return; }
  vRun++; vTxt = null; vKey = fkey(f)+'|'+f.size; vHits = []; vHi = -1; vMark = ''; vVp = null; $('#vhl').innerHTML = ''; $('#vq').value = ''; $('#vst').textContent = ''; $('#vres').innerHTML = ''; $('#vfind').hidden = true;
  $('#vtitle').textContent = g.n; $('#viewer').classList.add('open'); $('#vmsg').textContent = 'Topo wird geöffnet …'; $('#vcan').style.display = 'none';
  let src;
  try { src = await getSource(f); } catch(err){ $('#vmsg').textContent = netErr(err); return; }
  if(!src){ $('#vmsg').textContent = dir && !dirOk ? 'Bitte zuerst den Topos-Ordner freigeben.' : 'Dieses Topo ist weder offline gespeichert noch in Google Drive oder im verbundenen Ordner zu finden.'; return; }
  try {
    if(vDoc){ vDoc.destroy(); vDoc = null; }
    if(src.label==='Google Drive') $('#vmsg').textContent = 'Topo wird aus Google Drive geladen …';
    await src.init();
    vDoc = await pdfOpen(src);
    $('#vtot').textContent = '/ ' + vDoc.numPages; vZoom = 1; showPage(Math.min(Math.max(1, pg||1), vDoc.numPages));
  } catch(err){ $('#vmsg').textContent = 'Das PDF konnte nicht geöffnet werden' + (err && err.message ? ': ' + err.message : '.'); }
}
/* ---------- Textsuche im geöffneten Topo ----------
 * Läuft komplett auf dem Gerät. Der gelesene Text wird gemerkt, die nächste Suche im selben Topo ist sofort da. */
let vKey = '', vTxt = null, vRun = 0, vHits = [], vHi = -1, vQ = '', vMark = '', vDrive = false;
const tnorm = t => t.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ß/g,'ss').replace(/[^\p{L}\p{N}+]+/gu,' ');
/* Text einer Seite, vereinheitlicht, mit Rückverweis auf Textstück und Zeichen. PDFs zerlegen Wörter oft in Stücke:
   ein Leerzeichen gibt es nur bei echtem Abstand oder neuer Zeile, Trennstriche am Zeilenende werden zusammengezogen. */
function pageText(tc, back){
  let t = '', pr = null; const sp = j => { if(t && !t.endsWith(' ')){ t += ' '; if(back) back.push([j,0]); } };
  tc.items.forEach((x,j) => { if(!('str' in x)) return; const M = x.transform, fs = Math.hypot(M[0],M[1]) || Math.hypot(M[2],M[3]) || 10;
    if(!x.str){ return; }
    if(pr){ const ux = pr.u[0], uy = pr.u[1], dx = M[4]-pr.x, dy = M[5]-pr.y, al = dx*ux+dy*uy, ac = Math.abs(-dx*uy+dy*ux), turn = Math.abs(M[0]/fs*ux+M[1]/fs*uy-1) > .3;
      const line = ac > fs*.45 || turn || al < -fs*1.2; if(line){ if(pr.hy && /^\p{Ll}/u.test(x.str)) ; else sp(j); } else if(al > fs*.18) sp(j); }
    const n = [...x.str]; n.forEach((ch,c) => { const z = tnorm(ch); if(z===' ' || !z){ if(!(c===n.length-1 && /[-­‐]/.test(ch) && n.length>1)) sp(j); return; } t += z; if(back) for(let u=0;u<z.length;u++) back.push([j,c]); });
    pr = {x:M[4]+M[0]/fs*x.width, y:M[5]+M[1]/fs*x.width, u:[M[0]/fs,M[1]/fs], hy:/\p{L}[-­‐]\s*$/u.test(x.str)}; });
  return t; }
const qRe = q => { const e = tnorm(q).trim().replace(/[+]/g,'\\+').replace(/ /g,' ?'); if(!e) return null; const sh = q.trim().length<=3; return new RegExp(sh ? `(?<![\\p{L}\\p{N}])${e}(?![\\p{L}\\p{N}+])` : e, 'gu'); };
function vFindOpen(on){ if(on && vL){ toast('Textsuche öffnet den ganzen Führer'); openViewer(vL.g, vL.fi, vPage, true).then(() => vFindOpen(true)); return; } $('#vfind').hidden = !on; if(on){ $('#vq').focus(); $('#vq').select(); } else { vRun++; vMark = ''; vHl(); } }
async function vSearch(){
  const q = $('#vq').value.trim(), re = qRe(q), run = ++vRun; vHits = []; vHi = -1; vQ = q; if(!vDoc || !re || q.length<2){ $('#vst').textContent = !vDoc ? 'Topo ist noch nicht geladen.' : q ? 'Mindestens 2 Zeichen.' : ''; $('#vres').innerHTML = ''; vMark=''; vHl(); return; }
  const doc = vDoc, N = doc.numPages, key = vKey; vMark = q; vHl();
  if(!vTxt){ const c = await dbGet('kv','txt2:'+key); vTxt = Array.isArray(c) && c.length===N ? c : new Array(N).fill(null); }
  const T = vTxt, fresh = T.some(x => x==null), order = Array.from({length:N}, (_,i) => (vPage-1+i)%N); let done = 0, bad = 0;
  $('#vres').innerHTML = '';
  for(const i of order){
    if(run!==vRun || doc!==vDoc) return;
    if(T[i]==null){ try { const p = await doc.getPage(i+1); T[i] = pageText(await p.getTextContent()); if(i+1!==vPage) p.cleanup(); } catch(e){ bad++; if(doc!==vDoc) return; } }
    if(T[i]){ const t = T[i]; re.lastIndex = 0; let m, k = 0; while((m = re.exec(t)) && k<200){ if(!m[0]) break; vHits.push({pg:i+1, k, s:t.slice(Math.max(0,m.index-28), m.index), m:m[0], e:t.slice(m.index+m[0].length, m.index+m[0].length+44)}); k++; if(vHits.length<=200) vAdd(vHits.length-1); } }
    if(++done%4===0 || done===N){ $('#vst').textContent = done<N ? `S. ${done} von ${N} · ${vHits.length} Treffer` : ''; if(done%16===0) await new Promise(r => setTimeout(r)); }
  }
  if(run!==vRun) return;
  const chars = T.reduce((a,x) => a+(x?x.length:0), 0);
  $('#vst').textContent = vHits.length ? `${vHits.length} Treffer` : chars < N*30 ? 'Dieses Topo ist ein Scan ohne Text. Suchen geht hier nicht.' : bad ? 'Nichts gefunden, einige Seiten waren nicht erreichbar.' : 'Nichts gefunden.';
  if(fresh && !bad) dbPut('kv','txt2:'+key, T).catch(()=>{});
}
function vAdd(i){ const h = vHits[i]; $('#vres').insertAdjacentHTML('beforeend', `<button data-h="${i}"><b>S. ${h.pg}</b><span>…${esc(h.s)}<mark>${esc(h.m)}</mark>${esc(h.e)}</span></button>`); }
function vGo(i){ if(!vHits.length) return; const n = Math.min(vHits.length,200); vHi = (i+n)%n; const h = vHits[vHi]; $('#vres').hidden = true; $('#vq').blur(); $('#vst').textContent = `Treffer ${vHi+1} von ${vHits.length}`; h.pg===vPage ? vHl(h.k) : showPage(h.pg, h.k); }
/* Treffer auf der Seite gelb markieren */
async function vHl(k){
  const box = $('#vhl'); box.innerHTML = ''; const re = vMark && qRe(vMark); if(!re || !vDoc || !vVp) return; const n = vPage, vp = vVp;
  let tc; try { tc = await (await vDoc.getPage(n)).getTextContent(); } catch(e){ return; } if(n!==vPage || vp!==vVp) return;
  const map_ = [], t = pageText(tc, map_);
  let m, i = 0, first = null; box.innerHTML = '';
  while((m = re.exec(t)) && i<200){ if(!m[0]) break; const by = new Map(); for(let q=m.index;q<m.index+m[0].length;q++){ const [j,c] = map_[q]||[]; if(j==null) continue; const e = by.get(j) || [c,c]; e[0]=Math.min(e[0],c); e[1]=Math.max(e[1],c+1); by.set(j,e); }
    by.forEach(([a,b],j) => { const x = tc.items[j], L_ = [...x.str].length || 1, M = pdfjsLib.Util.transform(vp.transform, x.transform), h = Math.hypot(M[2],M[3]) || 10, w = x.width*vp.scale, an = Math.atan2(M[1],M[0]);
      const d = document.createElement('i'); d.style.cssText = `left:${M[4]+Math.cos(an)*w*a/L_}px;top:${M[5]+Math.sin(an)*w*a/L_-h}px;width:${Math.max(4,w*(Math.min(b,L_)-a)/L_)}px;height:${h*1.2}px;transform:rotate(${an}rad);transform-origin:0 ${h}px`; if(i===k){ d.className = 'on'; first = first || d; } box.appendChild(d); }); i++; }
  if(first) first.scrollIntoView({block:'center', inline:'center'});
}
let vVp = null;
$('#vFind').onclick = () => vFindOpen($('#vfind').hidden);
$('#vfx').onclick = () => vFindOpen(false);
$('#vfp').onclick = () => vGo(vHi<0 ? -1 : vHi-1); $('#vfn').onclick = () => vGo(vHi+1);
let vT = 0;
$('#vq').addEventListener('input', () => { clearTimeout(vT); $('#vres').hidden = false; vT = setTimeout(vSearch, 450); });
$('#vq').addEventListener('focus', () => { $('#vres').hidden = false; });
$('#vq').addEventListener('keydown', e => { e.stopPropagation(); if(e.key==='Enter'){ e.preventDefault(); if(vQ===$('#vq').value.trim() && vHits.length) vGo(vHi+1); else { clearTimeout(vT); vSearch(); } } if(e.key==='Escape') vFindOpen(false); });
$('#vres').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if(b) vGo(+b.dataset.h); });
async function showPage(n, hit){
  if(vL) return showLight(n, true); if(!vDoc) return; vPage = n; $('#vpg').value = n; $('#vmsg').textContent = ''; $('#vcan').style.opacity = '.35';
  try { if(vRender) vRender.cancel(); const doc = vDoc, p = await doc.getPage(n); if(vL || doc!==vDoc) return;
    const w = $('#vscroll').clientWidth - 20, b = p.getViewport({scale:1}), s = (w/b.width)*vZoom, dpr = Math.min(window.devicePixelRatio||1, 2);
    const vp = p.getViewport({scale:s*dpr}), c = $('#vcan'); c.width = vp.width; c.height = vp.height; c.style.width = (vp.width/dpr)+'px'; c.style.height = (vp.height/dpr)+'px';
    $('#vhl').innerHTML = ''; vRender = p.render({canvasContext:c.getContext('2d'), viewport:vp}); await vRender.promise; vRender = null;
    c.style.display = 'block'; c.style.opacity = '1'; $('#vmsg').textContent = ''; $('#vscroll').scrollTop = 0; $('#vscroll').scrollLeft = 0; vVp = p.getViewport({scale:s}); if(vMark) vHl(hit);
    if(n < vDoc.numPages) vDoc.getPage(n+1).catch(()=>{});   // nächste Seite schon vorladen
  } catch(err){ if(err && err.name==='RenderingCancelledException') return; $('#vmsg').textContent = 'Seite konnte nicht angezeigt werden.'; }
}
$('#vClose').onclick = () => { vRun++; vL = null; $('#viewer').classList.remove('open'); };
/* Wischen: nach links = nächste Seite, nach rechts = vorige. Bei Zoom erst am Rand umblättern. */
let sx = null, sy0 = null, st0 = 0;
$('#vscroll').addEventListener('touchstart', e => { if(e.touches.length!==1){ sx = null; return; } sx = e.touches[0].clientX; sy0 = e.touches[0].clientY; st0 = Date.now(); }, {passive:true});
$('#vscroll').addEventListener('touchmove', e => { if(e.touches.length!==1) sx = null; }, {passive:true});
$('#vscroll').addEventListener('touchend', e => {
  if(sx===null || !vN()) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy0; sx = null;
  if(Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)*1.5 || Date.now()-st0 > 800) return;
  const sc = $('#vscroll'), atL = sc.scrollLeft <= 2, atR = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2;
  if(dx < 0 && atR) $('#vNext').click(); else if(dx > 0 && atL) $('#vPrev').click();
}, {passive:true});
$('#vPrev').onclick = () => vPage>1 && showPage(vPage-1);
$('#vNext').onclick = () => vPage<vN() && showPage(vPage+1);
$('#vIn').onclick = () => { vZoom = Math.min(vZoom*1.4, 5); showPage(vPage); };
$('#vOut').onclick = () => { vZoom = Math.max(vZoom/1.4, .5); showPage(vPage); };
$('#vpg').addEventListener('change', e => { const n = parseInt(e.target.value,10); if(n>=1 && n<=vN()) showPage(n); else e.target.value = vPage; });
document.addEventListener('keydown', e => { if(!$('#viewer').classList.contains('open')) return;
  if((e.ctrlKey||e.metaKey) && e.key==='f'){ e.preventDefault(); vFindOpen(true); return; } if(/INPUT/.test(e.target.tagName)) return;
  if(e.key==='ArrowRight') $('#vNext').click(); if(e.key==='ArrowLeft') $('#vPrev').click(); if(e.key==='Escape') $('#vClose').click(); });

/* ---------- Import: Index, einzelne PDFs, ZIP (auch ZIP64) ---------- */
function logBox(html){ $('#importLog').innerHTML = `<div class="stat">${html}</div>`; }
$('#idxIn').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  try { const json = JSON.parse(await f.text()); guidesOf(json); clearTimeout(idxTm); idxFree(); setIndex(json); await dbPut('kv','index',json); idxShow(); render(true); toast(`${DATA.length} Führer geladen`); }
  catch(err){ toast(err.message || 'Index konnte nicht gelesen werden'); } });
$('#fileIn').addEventListener('change', async e => {
  const fs = [...e.target.files]; e.target.value = ''; let ok = 0, skip = [], fail = [];
  for(let i=0;i<fs.length;i++){ const f = fs[i], hit = matchFile(f.name, f.size);
    logBox(`Speichere ${i+1} / ${fs.length} …<div class="bar2"><i style="width:${(i+1)/fs.length*100}%"></i></div>`);
    if(!hit){ skip.push(f.name); continue; } try { await storeBlob(fkey(hit), f); ok++; } catch(err){ fail.push(f.name); } }
  logBox(`<b>${ok}</b> Topo(s) offline gespeichert.` + (skip.length?`<br>Nicht zugeordnet: ${skip.map(esc).join(', ')} – unter „Neue Topos“ aufnehmen.`:'') +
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
    const idx = list.find(x => isIdx(base(x.name)));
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

/* ---------- Neue Topos aufnehmen ----------
 * Vergleicht Drive/Ordner mit der Führerliste, liest ein neues PDF auf dem Gerät aus (Koordinaten, Kapitel, Grade)
 * und trägt es ein. Die Ergänzung liegt lokal, bis du die erweiterte topos-index.json in deinen Ordner legst. */
let ADD = {guides:[], alts:[]}, RAW = null, dirNew = [], addCur = null;
const knownName = n => BYNAME.has(norm(n));
function newPdfs(){ const o = [], seen = new Set(); gdMap.forEach((v,n) => { if(!knownName(n) && !seen.has(n)){ seen.add(n); o.push({name:base(v[0].path), path:v[0].path, size:v[0].size, gd:v[0]}); } });
  dirNew.forEach(p => { const n = norm(base(p)); if(!knownName(n) && !seen.has(n)){ seen.add(n); o.push({name:base(p), path:p, size:0, dir:p}); } }); return o.sort((a,b) => a.path.localeCompare(b.path,'de')); }
async function scanDirNew(){ dirNew = []; if(!dir || !dirOk) return; const m = new Map(); try { await walk(dir,'',m,0); } catch(e){} nameMap = m; dirNew = [...m.values()]; }
function mergeAdds(json){   // lokale Ergänzungen an die geladene Liste hängen, solange sie dort noch fehlen
  const j = Array.isArray(json) ? {version:2, guides:json} : json, G = [...(j.guides||[])], names = new Set(G.flatMap(g => (g.f||[]).flatMap(f => [f.path||f.name, ...(f.alt||[])]).map(x => norm(base(x)))));
  ADD.alts.forEach(a => { const i = G.findIndex(g => String(g.id)===String(a.id)); if(i<0 || names.has(norm(a.name))) return; const g = G[i], f = g.f.map((x,q) => q===0 ? {...x, alt:[...(x.alt||[]), a.name]} : x); G[i] = {...g, f}; });
  ADD.guides.forEach(g => { if(!names.has(norm(base(g.f[0].path)))) G.push(g); }); FIX.forEach(f => fixPut(G, f)); return {...j, guides:G}; }
const pendingAdds = () => { const G = (Array.isArray(RAW) ? RAW : RAW && RAW.guides) || [], names = new Set(G.flatMap(g => (g.f||[]).flatMap(f => [f.path||f.name, ...(f.alt||[])]).map(x => norm(base(x)))));
  return ADD.guides.filter(g => !names.has(norm(base(g.f[0].path)))).length + ADD.alts.filter(a => !names.has(norm(a.name))).length; };
/* ---------- „Ich stehe hier“: Lage vor Ort korrigieren ----------
 * Jede Korrektur liegt nur auf diesem Gerät (kv 'fix') und wird über jede geladene Liste gelegt, auch über neuere.
 * f = {id, g:Führer, n, pg, fi, o:bisherige Lage, p:neue Lage, pk:neuer Parkplatz, acc, acck, t, tk} */
let FIX = [];
const near5 = (a,b) => !!a && !!b && kmD(a,b) < .005;
function fixIdx(K, f){   // derselbe Klettergarten in dieser Liste; gleichnamige unterscheidet die Lage
  const nm = K.map((k,i) => i).filter(i => String(K[i].n||'')===f.n && Array.isArray(K[i].p)), same = nm.filter(i => (K[i].pg||0)===f.pg && (K[i].fi||0)===f.fi);
  const c = same.length ? same : nm.length===1 ? nm : [], d = i => Math.min(kmD(K[i].p, f.o), f.p ? kmD(K[i].p, f.p) : 1e9);
  return c.length ? c.reduce((a,b) => d(b) < d(a) ? b : a) : -1; }
function fixPut(G, f){ const x = G.findIndex(g => String(g.id)===f.g); if(x<0) return; const K = [...(G[x].k||[])], i = fixIdx(K, f); if(i<0) return; const k = {...K[i], fx:f.id};
  if(f.p){ if(k.q==='park' && !k.pk && !near5(k.p, f.p)){ k.pk = k.p; k.pq = 'v'; } k.p = f.p; k.u = 1; delete k.q; }
  if(f.pk){ k.pk = f.pk; delete k.pq; } K[i] = k; G[x] = {...G[x], k:K}; }
/* Noch nicht in der geladenen Liste enthalten? */
const fixOpen = f => { const g = ((Array.isArray(RAW) ? RAW : RAW && RAW.guides) || []).find(g => String(g.id)===f.g), i = g ? fixIdx(g.k||[], f) : -1; if(i<0) return false; const k = g.k[i]; return !!(f.p && !near5(k.p, f.p) || f.pk && !near5(k.pk, f.pk) || f.p && !k.u); };
async function fixSave(){ if(!db) throw new Error('kein Speicher'); await dbPut('kv','fix',FIX); }
/* Punkt an Ort und Stelle neu setzen, ohne Suche, Route oder Kartenausschnitt zu verlieren */
function fixShow(g, i){ const n = guidesOf(RAW).find(x => String(x.id)===String(g.id)); if(n && n.k[i]) Object.assign(g.k[i], n.k[i]); render(false); updNew(); openCrag(g, i); }
let HM = null;   // laufende Messung {id, r:[{p,acc}]}
const hereLayer = L.layerGroup().addTo(map), mTxt = km => km < 1 ? Math.round(km*1000)+' m' : km.toFixed(km<10?1:0).replace('.',',')+' km';
function hereStop(){ if(HM){ if(HM.id!=null) navigator.geolocation.clearWatch(HM.id); clearTimeout(HM.to); HM = null; } hereLayer.clearLayers(); }
/* Mittel der guten Messungen, genaue zählen mehr */
function herePos(){ const best = Math.min(...HM.r.map(x => x.acc)), R = HM.r.filter(x => x.acc <= best*1.5 + 1), w = R.map(x => 1/Math.max(x.acc,1)**2), W = w.reduce((a,b) => a+b, 0);
  return {p:[0,1].map(j => +(R.reduce((a,x,q) => a + x.p[j]*w[q], 0)/W).toFixed(6)), acc:Math.round(best)}; }
function hereDraw(){
  const el = $('#here'); if(!el || !sel || sel.i==null) return; const k = sel.g.k[sel.i], f = FIX.find(x => x.id===k.fx); hereLayer.clearLayers();
  if(!HM){ const day = t => new Date(t).toLocaleDateString('de-DE'), open = f && fixOpen(f);
    el.innerHTML = `<h4>Lage korrigieren</h4><p class="hint">${k.q==='park' ? 'Der Punkt ist bisher nur der Parkplatz. ' : k.q ? 'Die Lage ist bisher nur ungefähr. ' : ''}Stehst du gerade am Fels oder am Parkplatz? Dann setze den Punkt genau hierhin.</p>` +
      (f ? `<p class="hint">${[f.p && `Klettergarten von dir gesetzt am ${day(f.t)}, ±${f.acc} m`, f.pk && `Parkplatz von dir gesetzt am ${day(f.tk)}, ±${f.acck} m`].filter(Boolean).join('<br>')}</p>` : '') +
      `<div class="row"><button class="btn" data-here>📍 Ich stehe hier</button>${open ? '<button class="btn" data-hundo>Zurücksetzen</button>' : ''}</div>`; return; }
  if(!HM.r.length){ el.innerHTML = '<h4>Lage korrigieren</h4><div class="stat">Bestimme Standort … Bleib kurz stehen.</div><div class="row"><button class="btn" data-hx>Abbrechen</button></div>'; return; }
  const h = herePos(), d = kmD(h.p, k.p), bad = h.acc > 100;
  L.polyline([k.p, h.p], {color:'#1c1b19', weight:2, dashArray:'3 5', opacity:.7, interactive:false}).addTo(hereLayer);
  L.circle(h.p, {radius:h.acc, color:'#1c1b19', weight:1, fillOpacity:.08, interactive:false}).addTo(hereLayer); L.marker(h.p, {icon:meIcon, interactive:false, keyboard:false}).addTo(hereLayer);
  const html = `<h4>Lage korrigieren</h4><div class="stat"><b>Genauigkeit ±${h.acc >= 1000 ? mTxt(h.acc/1000) : h.acc+' m'}</b><br>${mTxt(d)} vom bisherigen Punkt${k.pk ? `, ${mTxt(kmD(h.p, k.pk))} vom Parkplatz` : ''}${bad ? '<br>Das ist zu ungenau. Warte im Freien einen Moment. Am iPhone muss für den Browser „Genauer Standort“ eingeschaltet sein.' : h.acc > 25 ? '<br>Warte noch kurz, die Genauigkeit wird meist besser.' : ''}</div>
    <div class="row"><button class="btn pri" data-hset="p" ${bad?'disabled':''}>Hier ist der Klettergarten</button><button class="btn" data-hset="pk" ${bad?'disabled':''}>Hier ist der Parkplatz</button><button class="btn" data-hx>Abbrechen</button></div>`;
  if(HM.html !== html){ HM.html = html; el.innerHTML = html; } }
function hereStart(){
  if(!navigator.geolocation){ toast('Standort nicht verfügbar'); return; } hereStop(); const me_ = HM = {id:null, r:[], html:''}; hereDraw();
  me_.id = navigator.geolocation.watchPosition(p => { if(HM!==me_) return; const c = p.coords, first = !me_.r.length; me_.r.push({p:[c.latitude,c.longitude], acc:c.accuracy || 9999, t:Date.now()});
      me_.r = me_.r.filter(x => Date.now()-x.t < 30000); hereDraw(); if(first) $('#here').scrollIntoView({block:'nearest'}); },
    e => { if(HM!==me_ || me_.r.length) return; hereStop(); hereDraw(); toast(e.code===1 ? 'Standort ist gesperrt. Erlaube ihn in den Einstellungen des Browsers.' : 'Standort nicht gefunden. Versuch es im Freien noch einmal.'); },
    {enableHighAccuracy:true, timeout:30000, maximumAge:0});
  me_.to = setTimeout(() => { if(HM===me_ && me_.id!=null){ navigator.geolocation.clearWatch(me_.id); me_.id = null; } }, 90000); }
async function hereSet(w){
  if(!HM || !HM.r.length || !sel || sel.i==null) return; const g = sel.g, i = sel.i, k = g.k[i], h = herePos(), d = kmD(h.p, w==='pk' && k.pk ? k.pk : k.p), what = w==='pk' ? 'Parkplatz' : 'Klettergarten'; if(h.acc > 100) return;
  if(d > (k.q==='ort' || k.q==='ref' ? 5 : 2) && await ask(`Du bist ${mTxt(d)} vom bisherigen Punkt entfernt. „${k.n}“ wirklich hierher setzen?`, ['Abbrechen','Hierher setzen'])!==1) return;
  const old = JSON.stringify(FIX); let f = FIX.find(x => x.id===k.fx); if(!f){ f = {id:Date.now().toString(36), g:String(g.id), n:k.n, pg:+k.pg||0, fi:k.fi||0, o:k.p}; FIX.push(f); }
  if(w==='pk'){ f.pk = h.p; f.acck = h.acc; f.tk = Date.now(); } else { f.p = h.p; f.acc = h.acc; f.t = Date.now(); }
  try { await fixSave(); } catch(e){ FIX = JSON.parse(old); toast('Speichern fehlgeschlagen – evtl. ist der Speicher voll'); return; }
  hereStop(); fixShow(g, i); toast(`${what} gespeichert, ±${h.acc} m`); }
async function hereUndo(){ const g = sel.g, i = sel.i, f = FIX.find(x => x.id===g.k[i].fx); if(!f || await ask(`Deine Korrektur für „${f.n}“ verwerfen?`, ['Abbrechen','Verwerfen'])!==1) return;
  const old = FIX; FIX = FIX.filter(x => x!==f); try { await fixSave(); } catch(e){ FIX = old; toast('Speichern fehlgeschlagen'); return; } fixShow(g, i); toast('Zurückgesetzt'); }
async function saveAdds(){ await dbPut('kv','adds',ADD); setIndex(RAW || {guides:[]}); updDirStat(); render(false); updNew(); }
function updNew(){ const L_ = newPdfs(), a = pendingAdds(), c = FIX.filter(fixOpen).length, n = a + c;
  $('#newList').innerHTML = (L_.length ? L_.slice(0,60).map(x => `<div class="nw"><span>${esc(x.name)}<small>${esc(x.path.split('/').slice(0,-1).join(' / ')||'Hauptordner')}${x.size?' · '+Math.round(x.size/1e6)+' MB':''}</small></span><button class="btn sm pri" data-nw="${esc(x.path)}">Aufnehmen</button></div>`).join('') : `<div class="hint">${gdMap.size||dirNew.length ? 'Alle gefundenen PDFs sind schon eingetragen.' : 'Verbinde zuerst Google Drive oder deinen Ordner.'}</div>`)
    + ADD.guides.map((g,i) => `<div class="nw"><span>✓ ${esc(g.n)}<small>von dir aufgenommen</small></span><button class="btn sm" data-nwdel="${i}">Entfernen</button></div>`).join('');
  $('#expBox').hidden = !n; $('#expTxt').textContent = `${[a && `${a} ${a===1?'Ergänzung':'Ergänzungen'}`, c && `${c} ${c===1?'korrigierter Standort':'korrigierte Standorte'}`].filter(Boolean).join(' und ')} ${n===1?'ist':'sind'} bisher nur auf diesem Gerät.`; }
/* PDF auslesen */
const G_F = '[3-9][abc]\\+?', G_U = '(?:1[01]|[3-9])[+-]?', G_Y = '5\\.\\d{1,2}[abcd]?[+-]?';
function countGrades(lines, sy){
  const g = {F:G_F, U:G_U, Y:G_Y}[sy], whole = new RegExp(`^(${g})(?:/.{1,3})?$`), out = [], num = /^\s*\d{1,3}[a-z]?\s*[.)]\s*\S/, rank = x => gIdx(x, sy);
  const toks = l => l.split(/\t|\s+/).map(x => x.replace(/^[(\[]|[)\],;*]+$/g,'')).filter(Boolean);
  if(lines.filter(l => num.test(l)).length >= 3){ let c = null; const fl = () => { if(c) out.push(c); c = null; }; let on = false, age = 0;
    lines.forEach(l => { if(num.test(l)){ fl(); on = true; age = 0; } if(!on || ++age>9) return; const t = toks(l), pitch = /^(?:SL|L)\s?\d/.test(l); t.forEach((x,i) => { const m = x.match(whole); if(!m || (sy==='U' && /^\d+$/.test(m[1]) && i===0 && t.length>1)) return; const alone = t.length<=2 || i===t.length-1 || /^\d+\s?m?$/.test(t[i+1]||'') || pitch; if(alone && (!c || pitch) && (!c || rank(m[1])>rank(c))) c = m[1]; }); }); fl(); if(out.length>=3) return out; out.length = 0; }
  lines.forEach(l => { const t = toks(l); if(!t.length || t.length>14) return; const i = t.findIndex((x,q) => whole.test(x) && (q===t.length-1 || /^\d+\s?m?$|^\*+$|^(?:sd|ss)$/i.test(t[q+1]||'')) && !(sy==='U' && /^\d+$/.test(x) && t.length===1)); if(i>=0) out.push(t[i].match(whole)[1]); });
  return out; }
function findCoords(txt){ const o = [], ok = (a,b) => Math.abs(a)<=72 && Math.abs(a)>1 && Math.abs(b)<=180 && o.push([+a.toFixed(5),+b.toFixed(5)]); let m;
  const d = /(?<![\d.])(-?\d{1,2}[.,]\d{4,8})\s*°?\s*[NnSs]?\s*[,;\/ |]*\s*[EeOoWw]?\s*(-?\d{1,3}[.,]\d{4,8})(?!\d)/g; while((m = d.exec(txt))) ok(+m[1].replace(',','.'), +m[2].replace(',','.') * (/[Ww]/.test(m[0]) && !m[2].startsWith('-') ? -1 : 1));
  const q = /(?<![EOW]\s{0,2})(?<!\d)(?:[NS]\s*)?(\d{1,2})\s*°\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:['’′´]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|['’′´]{2}))?)?\s*([NS])?\s*[,;\/ ]*\s*(?:([EOW])[EO]?\s*)?(\d{1,3})\s*°\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:['’′´]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["”″]|['’′´]{2}))?)?\s*([EOW])?/g, f = x => x ? +String(x).replace(',','.') : 0;
  while((m = q.exec(txt))) ok((+m[1]+f(m[2])/60+f(m[3])/3600)*(m[4]==='S'?-1:1), (+m[6]+f(m[7])/60+f(m[8])/3600)*((m[9]||m[5])==='W'?-1:1)); return o; }
/* Zustiegszeit mit Beschriftung („Zustieg: 10–15 min“) und Koordinaten direkt hinter einem Parkplatz-Wort */
function findWalk(txt){ const m = txt.match(/(?:zustieg(?:szeit)?|gehzeit|approach(?: time)?|accesso|avvicinamento|marche d.approche|acc[eè]s|aproximaci[oó]n)[^\n\d]{0,25}(\d{1,3})(?:\s?[-–\/]\s?(\d{1,3}))?\s?(min|mn|['’′](?!['’′\d])|h(?:\s?(\d{2}))?(?![a-zäöü]))/i); if(!m) return '';
  const u = /^h/i.test(m[3]) ? 60 : 1, a = +m[1]*u + (m[2] ? 0 : +(m[4]||0)), b = m[2] ? +m[2]*u : a; return a>0 && b>=a && b<=420 ? (a===b ? ''+a : a+'-'+b) : ''; }
function findPark(txt){ const o = [], w = /(?:parkpl[aä]tz\w*|parking|parcheggio|aparcamiento|parkiri\w*|(?:^|\n)\s*P\d?\s*:)([^\n]{0,30}\n?[^\n]{0,60})/gi; let m; while((m = w.exec(txt))){ const c = findCoords(m[1]); if(c.length) o.push(c[0]); } return o; }
const linkCoord = u => { let t = u; try { t = decodeURIComponent(u); } catch(e){} const m = t.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || t.match(/(-?\d{1,2}\.\d{3,})\s*(?:,|\+|\s)+\s*(-?\d{1,3}\.\d{3,})/); return m ? [+m[1],+m[2]] : null; };
const nice = t => { t = t.replace(/\s+/g,' ').trim(); return t===t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s('’\-])(\p{L})/gu, (_,a,b) => a+b.toUpperCase()) : t; };
/* QR-Codes mit Karten-Links: Seite groß zeichnen, Code lesen, überdecken, nächsten suchen */
const loadQr = () => window.jsQR ? Promise.resolve() : new Promise((res,rej) => { const e = document.createElement('script'); e.src = 'vendor/jsqr/jsQR.js'; e.onload = res; e.onerror = rej; document.head.appendChild(e); });
async function qrPage(doc, n){
  const p = await doc.getPage(n), v0 = p.getViewport({scale:1}), out = [], c = document.createElement('canvas'), x = c.getContext('2d', {willReadFrequently:true});
  const vp = p.getViewport({scale:Math.min(4, 2200/Math.max(v0.width,v0.height))}); c.width = vp.width; c.height = vp.height; await p.render({canvasContext:x, viewport:vp}).promise;
  const W = c.width, H = c.height, tile = (a,b,w,h) => { for(let q=0;q<4;q++){ const im = x.getImageData(a,b,w,h), r = jsQR(im.data, w, h, {inversionAttempts:'dontInvert'}); if(!r) return; const l = r.location, xs = [l.topLeftCorner.x,l.topRightCorner.x,l.bottomLeftCorner.x,l.bottomRightCorner.x], ys = [l.topLeftCorner.y,l.topRightCorner.y,l.bottomLeftCorner.y,l.bottomRightCorner.y];
      const g = linkCoord(r.data); if(g) out.push(g); x.fillStyle = '#fff'; x.fillRect(a+Math.min(...xs)-6, b+Math.min(...ys)-6, Math.max(...xs)-Math.min(...xs)+12, Math.max(...ys)-Math.min(...ys)+12); } };
  tile(0,0,W,H); const tw = Math.ceil(W*.4), th = Math.ceil(H*.3); for(let b=0;b<H-th*.4;b+=Math.floor(th*.75)) for(let a=0;a<W-tw*.4;a+=Math.floor(tw*.75)) tile(a,b,Math.min(tw,W-a),Math.min(th,H-b));
  c.width = c.height = 0; p.cleanup(); return out; }
async function analyse(doc, say){
  const N = doc.numPages, P = []; let links = 0;
  const outl = []; try { const walkO = async (L_, d) => { for(const x of L_||[]){ let de = x.dest; if(typeof de==='string') de = await doc.getDestination(de); if(Array.isArray(de) && de[0]){ try { const pg = typeof de[0]==='number' ? de[0]+1 : await doc.getPageIndex(de[0])+1; outl.push({n:nice(x.title||''), pg, d}); } catch(e){} } if(d<2) await walkO(x.items, d+1); } }; await walkO(await doc.getOutline(), 0); } catch(e){}
  for(let i=1;i<=N;i++){ const o = {pts:[], pk:[], z:'', lines:[], h:'', fs:0}; P.push(o); try { const p = await doc.getPage(i), tc = await p.getTextContent(); let l = '', raw = '';
      const big = new Map(); tc.items.forEach(x => { if(!('str' in x)) return; l += x.str + (x.hasEOL ? '' : x.str ? ' ' : ''); if(x.hasEOL){ o.lines.push(l.trim()); l = ''; } const fs = Math.round(Math.hypot(x.transform[2],x.transform[3])*2)/2; if(/\p{L}{3}/u.test(x.str) && x.str.trim().length<60) big.set(fs, ((big.get(fs)||'')+' '+x.str).slice(0,90)); }); if(l) o.lines.push(l.trim());
      raw = o.lines.join('\n'); o.pts = findCoords(raw); o.pk = findPark(raw); o.z = findWalk(raw); const mx = Math.max(0,...big.keys()); if(mx){ o.fs = mx; o.h = nice(big.get(mx)).slice(0,60); }
      (await p.getAnnotations()).forEach(a => { const c = a.url && linkCoord(a.url); if(c){ o.pts.push(c); links++; } }); p.cleanup(); } catch(e){} if(i%5===0 || i===N) say(`Lese Seite ${i} von ${N} …`); }
  const all = P.map(p => p.lines.join('\n')).join('\n'), cnt = r => (all.match(r)||[]).length, nF = cnt(/(?<![\w.,])[4-9][abc]\+?(?!\w)/g), nU = cnt(/(?<![\w.,\/:-])(?:1[01]|[4-9])[+-](?![\w\d])/g), nY = cnt(/(?<![\w.])5\.(?:[6-9]|1[0-5])[abcd+-]?(?!\w)/g), sy = nY>nF && nY>nU ? 'Y' : nU>nF ? 'U' : 'F';
  const gr = P.map(p => countGrades(p.lines, sy));
  let ch = outl.filter(x => x.n.length>1 && x.pg>0); if(ch.length<4){ const f = P.map(p => p.fs).filter(Boolean).sort((a,b) => a-b), lim = f[Math.floor(f.length*.75)]||0; ch = []; P.forEach((p,i) => { if(p.fs && p.fs>=lim && p.fs>=13 && /\p{L}{3}/u.test(p.h) && (!ch.length || fold(ch[ch.length-1].n)!==fold(p.h))) ch.push({n:p.h, pg:i+1}); }); ch = ch.slice(0,300); }
  ch.sort((a,b) => a.pg-b.pg);
  // Führer mit QR-Codes statt gedruckter Koordinaten: Anfangsseiten der Kapitel absuchen
  if(P.filter(p => p.pts.length).length < ch.length*.3){ const pg = [...new Set((ch.length ? ch : P.map((_,i) => ({pg:i+1}))).flatMap(x => [x.pg, x.pg+1]))].filter(n => n<=N && !P[n-1].pts.length).slice(0,400); let hit = 0;
    try { await loadQr(); for(let i=0;i<pg.length;i++){ if(!addCur) break; if(i===40 && !hit) break; say(`Suche QR-Codes … ${i+1} von ${pg.length} Seiten${hit?`, ${hit} Koordinaten`:''}`); try { const g = await qrPage(doc, pg[i]); P[pg[i]-1].pts.push(...g); hit += g.length; } catch(e){} await new Promise(r => setTimeout(r)); } } catch(e){} }
  let k = []; P.forEach((p,i) => { const u = p.pts.filter((q,x) => p.pts.findIndex(z => kmD(z,q)<.05)===x); if(u.length>6) return; const isP = q => p.pk.some(z => kmD(z,q)<.05), wall = u.filter(q => !isP(q)), pk = p.pk[0]; (wall.length ? wall : u).forEach(q => { const c = [...ch].reverse().find(x => x.pg<=i+1 && i+1-x.pg<=8); const near = wall.length && pk && kmD(pk,q)<8; k.push({n:c ? c.n : p.h || `Seite ${i+1}`, p:q, pg:c ? c.pg : i+1, ...(near ? {pk} : isP(q) ? {q:'park'} : {}), ...(p.z ? {z:p.z} : {})}); }); });
  if(k.length>2){ const md = a => [...a].sort((x,y) => x-y)[a.length>>1], c = [md(k.map(x => x.p[0])), md(k.map(x => x.p[1]))]; k = k.filter(x => kmD(x.p,c)<500); }
  k = k.filter((x,i) => k.findIndex(y => y.n===x.n && kmD(x.p,y.p)<1)===i);
  const enc = a => { const c = new Map(); a.forEach(x => c.set(x,(c.get(x)||0)+1)); return [...c].sort((x,y) => gIdx(x[0],sy)-gIdx(y[0],sy) || (x[0]<y[0]?-1:1)).map(([g,n]) => g+':'+n).join(','); };
  const st = [...new Set([...k,...ch].map(x => x.pg))].sort((a,b) => a-b); st.forEach((a,i) => { const e = enc(gr.slice(a-1, Math.min((st[i+1]||N+1)-1, a+44)).flat()); if(e) [...k,...ch].forEach(x => { if(x.pg===a) x.gr = e; }); });
  const nn = new Set(k.map(x => fold(x.n)+x.pg));
  return {N, sy, k, s:ch.filter(x => !nn.has(fold(x.n)+x.pg)).map(({n,pg,gr}) => gr ? {n,pg,gr} : {n,pg}), gr:enc(gr.flat()), nr:gr.flat().length, text:all.length, boulder:cnt(/\bboulder|\bbloc\b|\bsd\b/gi) > N/2 }; }
const CGUESS = Object.entries({DE:'deutschland|pfalz|franken|schwarzwald|alb',CH:'schweiz|suisse|tessin|ticino|wallis|graub',AT:'österreich|austria|tirol',IT:'italien|italia|arco|dolomit|sardinien|finale',FR:'frankreich|france|fontaine|provence',ES:'spanien|españa|mallorca|catalun',GR:'griechenland|greece|kalymnos|leonidio',HR:'kroatien|croatia|istr|paklenica',SI:'slowen',PT:'portugal',LU:'luxemb',NO:'norw',SE:'schwed',GB:'england|wales|scotland|uk',TR:'türk',US:'usa|yosemite',CZ:'tschech'});
async function addOpen(x, blob){
  addCur = {x, blob, an:null}; const nm = x.name.replace(/\.pdf$/i,'').replace(/_?ocred|_?compressed/gi,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim(), y = (nm.match(/(?:19|20)\d\d/)||[])[0]||'', co = (CGUESS.find(([,r]) => new RegExp(r,'i').test(x.path)) || CGUESS.find(([,r]) => new RegExp(r,'i').test(nm)) || [''])[0];
  const gs = [...DATA].sort((a,b) => a.n.localeCompare(b.n,'de'));
  $('#addBox').innerHTML = `<h3>Topo aufnehmen</h3><p class="hint">${esc(x.path)}</p>
    <label class="fld">Was ist das?<select id="aW"><option value="">Ein neuer Führer</option><optgroup label="Andere Datei für einen vorhandenen Führer">${gs.map(g => `<option value="${esc(g.id)}">${esc(g.n)}${g.y?' ('+g.y+')':''}</option>`).join('')}</optgroup></select></label>
    <div id="aF"><label class="fld">Name<input id="aN" value="${esc(nm.replace(/\s*(?:19|20)\d\d\s*/,' ').trim())}"></label>
    <div class="two"><label class="fld">Art<select id="aT">${Object.entries(TYP).map(([k,v]) => `<option value="${k}" ${/boulder|bloc/i.test(nm)?(k==='B'?'selected':''):''}>${v}</option>`).join('')}</select></label><label class="fld">Ausgabe<input id="aY" inputmode="numeric" maxlength="4" value="${y}"></label></div>
    <div class="two"><label class="fld">Land<select id="aC"><option value="">–</option>${Object.entries(LAND).map(([k,v]) => `<option value="${k}" ${k===co?'selected':''}>${v}</option>`).join('')}</select></label><label class="fld">Region<input id="aR" placeholder="z. B. Gardasee"></label></div>
    <label class="fld">Lage auf der Karte<span class="inl"><input id="aP" list="aPl" placeholder="Ort, z. B. Arco" autocomplete="off"><button class="btn sm" id="aM">Kartenmitte</button></span></label><datalist id="aPl"></datalist></div>
    <div class="stat" id="aS">PDF wird geöffnet …</div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="aX">Abbrechen</button><button class="btn pri" id="aOk">Aufnehmen</button></div>`;
  $('#addp').classList.add('open'); loadPlaces(); const me_ = addCur;
  $('#aW').onchange = () => { $('#aF').hidden = $('#aS').hidden = !!$('#aW').value; };
  $('#aP').oninput = () => { $('#aPl').innerHTML = placeSuggest($('#aP').value).map(n => `<option value="${esc(n)}">`).join(''); };
  $('#aM').onclick = () => { const c = map.getCenter().wrap(); $('#aP').value = c.lat.toFixed(4)+', '+c.lng.toFixed(4); };
  $('#aX').onclick = () => { addCur = null; $('#addp').classList.remove('open'); }; $('#aOk').onclick = addSave;
  const say = t => { if(addCur===me_ && $('#aS')) $('#aS').innerHTML = t; };
  try { let src; if(blob) src = blobSource(blob); else if(x.gd) src = gdSource(x.gd); else { let h = dir; const ps = x.dir.split('/'); for(const q of ps.slice(0,-1)) h = await h.getDirectoryHandle(q); src = blobSource(await (await h.getFileHandle(ps[ps.length-1])).getFile()); }
    await src.init(); me_.size = src.size; const doc = await pdfOpen(src); const a = await analyse(doc, say); doc.destroy(); me_.an = a;
    say(`<b>${a.N}</b> Seiten ausgelesen: <b>${a.k.length}</b> Koordinaten, <b>${a.s.length}</b> Kapitel, <b>${a.nr}</b> Routengrade.` + (a.text < a.N*30 ? '<br>Das ist ein Scan ohne Text. Der Führer kommt als ein Punkt auf die Karte.' : ''));
    if(addCur===me_){ if(a.boulder && $('#aT').value==='S') $('#aT').value = 'B'; if(a.k.length && !$('#aP').value){ const m = v => v.sort((p,q) => p-q)[v.length>>1]; $('#aP').value = m(a.k.map(z => z.p[0])).toFixed(4)+', '+m(a.k.map(z => z.p[1])).toFixed(4); } }
  } catch(e){ say('Das PDF ließ sich nicht auslesen. Du kannst es trotzdem mit Name und Lage aufnehmen.'); } }
async function addSave(){
  const c = addCur; if(!c) return; const w = $('#aW').value;
  if(w){ ADD.alts.push({id:w, name:c.x.name}); }
  else { const nm = $('#aN').value.trim(), t = $('#aP').value.trim(); if(!nm){ toast('Bitte einen Namen eintragen'); return; } if(!t){ toast('Bitte die Lage eintragen'); return; } let pos; try { pos = (await geocode(t)).p; } catch(e){ toast(e.message); return; }
    if(!c.an && !/nicht auslesen/.test($('#aS').textContent) && await ask('Das PDF wird noch ausgelesen. Ohne Kapitel und Grade aufnehmen?', ['Warten','Aufnehmen'])!==1) return;
    const a = c.an || {k:[],s:[]}, g = {id:'neu-'+Date.now().toString(36), n:nm, c:$('#aC').value, r:$('#aR').value.trim(), t:$('#aT').value, y:+$('#aY').value||null, src:'titel', p:[pos], f:[{path:c.x.path, size:c.size||c.x.size||0}]};
    if(a.k.length) g.k = a.k; if(a.s.length) g.s = a.s; if(a.gr && a.nr>7){ g.gr = a.gr; g.gs = a.sy; g.gq = 'o'; } ADD.guides.push(g); }
  addCur = null; await saveAdds(); if(c.blob){ const f = matchFile(c.x.name, c.blob.size); if(f){ try { await storeBlob(fkey(f), c.blob); await refreshOffline(); } catch(e){} } }
  $('#addp').classList.remove('open'); toast('Aufgenommen'); const g = DATA.find(g => g.f.some(f => norm(f.name)===norm(c.x.name) || f.alt.some(z => norm(z)===norm(c.x.name)))); if(g){ $('#panel').classList.remove('open'); openDetail(g, true); } }
$('#newBox').addEventListener('click', async e => { const a = e.target.closest('[data-nw]'), d = e.target.closest('[data-nwdel]');
  if(a){ const x = newPdfs().find(z => z.path===a.dataset.nw); if(x) addOpen(x); }
  if(d && await ask(`„${ADD.guides[+d.dataset.nwdel].n}“ wieder von der Karte nehmen? Das PDF bleibt, wo es ist.`, ['Abbrechen','Entfernen'])===1){ ADD.guides.splice(+d.dataset.nwdel,1); await saveAdds(); } });
$('#btnNew').onclick = async () => { $('#newList').innerHTML = '<div class="hint">Suche …</div>'; try { if(GD.links && gdAuthOk()) await gdScan(); await scanDirNew(); } catch(e){ toast(e.message); } render(false); updGdStat(); updNew(); };
$('#newIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if(f) addOpen({name:f.name, path:f.name, size:f.size}, f); });
$('#btnExp').onclick = async () => { const j = mergeAdds(RAW || {version:2, guides:[]}); j.generated = new Date().toISOString().slice(0,16)+'Z'; j.guides = j.guides.map(g => g.k && g.k.some(k => k.fx) ? {...g, k:g.k.map(({fx, ...k}) => k)} : g); const f = new File([JSON.stringify(j)], INDEX_NAME, {type:'application/json'});
  if(/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({files:[f]})){ try { await navigator.share({files:[f]}); } catch(e){} return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = INDEX_NAME; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };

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
function openPanel(){ $('#panel').classList.add('open'); updIdxStat(); updNew(); updGdStat(); updDirStat(); updStat(); }
/* ---------- Legende und Rundgang (beides startet nur auf Tippen) ---------- */
function legend(){
  const pt = st => `<span class="ld" style="${st}"></span>`, r = (sym, t, d) => `<div class="lr"><span class="ls">${sym}</span><span><b>${t}</b>${d?`<small>${d}</small>`:''}</span></div>`;
  const pin = (cl, c) => `<span class="mk pin ${cl}" style="background:${COL[c]};color:${COL[c]}">${BOOK}</span>`, dot = c => pt(`background:${COL[c]}`);
  const bar = (h, hit) => `<i style="height:${h}px;background:${hit?'#c2187a':'#4d6b78'}"></i>`;
  $('#legBox').innerHTML = `<h4>Auf der Karte</h4>` +
    r(pin('','S'), 'Ganzer Führer', 'Tippen zeigt alle Klettergärten dieses Führers. Die Punkte der anderen werden blass.') +
    r(pin('ueb','A'), 'Überregionaler Führer', 'Gestrichelter Rand: deckt mehrere Regionen ab.') +
    r(pin('fav','B'), 'Favorit', 'Goldener Rand. Setzen mit dem Stern im Führer.') +
    r(`<span class="mk sq" style="background:${COL.B}"></span>`, 'Weiteres Gebiet eines Führers', 'Öffnet ebenfalls den ganzen Führer.') +
    r('<span class="lc">5</span>', 'Mehrere Führer', 'Tippen zoomt hinein.') +
    r(dot('S'), 'Einzelner Klettergarten', 'Tippen öffnet nur diesen. Sichtbar, sobald du etwas hineinzoomst.') +
    r(pt(`background:#fff;border-color:${COL.S};box-shadow:none`), 'Klettergarten, ungefähre Lage', 'Der Führer nennt keine genaue Koordinate.') +
    r(`<span class="lsel">${dot('S')}</span>`, 'Ausgewählter Klettergarten') +
    r('<span class="me"><i></i></span>', 'Dein Standort') +
    r(`<span class="rm" style="border-color:${COL.S}">+12′</span>`, 'Treffer entlang der Route', 'Umweg in Minuten.') +
    r('<span class="pmk">P</span>', 'Parkplatz', 'Erscheint beim ausgewählten Klettergarten, wenn der Führer ihn nennt. Die Navigation führt dorthin.') +
    r('<span class="pmk v">P</span>', 'Vermuteter Parkplatz', 'Nicht aus dem Führer, sondern aus der Karte abgeleitet. Kann danebenliegen.') +
    `<h4>Farben</h4><div class="lcol">${Object.entries(TYP).map(([k,v]) => `<span>${dot(k)}${v}</span>`).join('')}</div><p class="hint">Oben auf der Karte kannst du jede Farbe ein- und ausblenden.</p><h4>Im Klettergarten</h4>` +
    r(compass(['S','SW'],30), 'Ausrichtung der Wand', 'Hier Süd und Südwest. „Web“ dahinter: Angabe aus dem Internet statt aus dem Führer.') +
    r(compass(['S'],30,true), '≈ Geschätzte Ausrichtung', 'Nur die Hangrichtung, oft ungenau. Der Filter nutzt sie nicht.') +
    r(`<span class="zb">${WALK}</span>`, 'Zustieg', 'Gehzeit laut Führer. „ca.“: aus dem Text oder einer Skizze gelesen. „ab Bus/Bahn“ oder „ab Hütte/Bergstation“: der Führer nennt nur diese Zeit. Zeiten ab Hütte zählen im Filter nicht.') +
    r(`<span class="lb">${bar(10)}${bar(20)}${bar(26,1)}${bar(14)}</span>`, 'Routen je Grad', '6b enthält auch 6b+. Pink: passt zu deinem Gradfilter. „ca.“: aus einem Scan gezählt.') +
    r('<span class="lsun"><i></i><u></u></span>', 'Sonne im Tagesverlauf', 'Gelb: Sonne. Grau: Schatten. Strich: jetzt.') +
    r('<span class="btn sm">Topo</span>', 'Topo öffnen', 'Springt direkt auf die richtige Seite im PDF.') +
    r('<span class="btn sm">📍</span>', 'Ich stehe hier', 'Ganz unten im geöffneten Klettergarten. Setzt ihn oder seinen Parkplatz auf deinen Standort.');
  $('#legp').classList.add('open'); $('#legp .box').scrollTop = 0;
}
let T = null;   // laufender Rundgang
/* Beispiel aus den eigenen Daten: ein Klettergarten mit Ausrichtung und Graden, der frei steht und sich gut treffen lässt */
function tourPick(){
  const all = DATA.flatMap(g => g.k.map(k => k.p)); let best = null;
  const C = DATA.filter(g => !g.ueb && !g.gq && g.k.length>=5 && g.k.length<=160).flatMap(g => g.k.map((k,i) => ({g,k,i})).filter(x => x.k.a.length && x.k.gr.length>2 && x.k.pg && x.k.z && !x.k.q && /^[\p{L}' .-]{4,22}$/u.test(x.k.n) && !/^bei /.test(x.k.n)));
  const cand = C.length ? C : DATA.flatMap(g => g.k.map((k,i) => ({g,k,i}))); const step = Math.max(1, Math.floor(cand.length/250));
  for(let n=0; n<cand.length; n+=step){ const x = cand[n]; let d = 1e9, near = 0; for(const p of all){ if(p===x.k.p) continue; const e = kmD(p, x.k.p); if(e<d) d = e; if(e<25) near++; if(d<.3) break; }
    const s = Math.min(d,2)*10 + Math.min(near,40)/4; if(!best || s>best.s) best = {...x, s}; }
  return best; }
function tourClear(){ RT = null; routeLayer.clearLayers(); $('#q').value = ''; clearTimeout(qT); dirOn = new Set(); sunMode = ''; zMax = 0; grMin = 0; grLo = 0; grHi = SC.length-1; typeOn = new Set(Object.keys(TYP)); onlyFav = onlyLocal = false; $('#fpanel').hidden = true; closeDetail(); renderChips(); render(false); }
const TSTEPS = [
  {t:'Rundgang', x:() => 'Du probierst die wichtigsten Funktionen an deiner eigenen Karte aus. Das dauert etwa zwei Minuten. Du kannst jeden Schritt überspringen und jederzeit aufhören. Deine Filter und dein Kartenausschnitt kommen danach zurück.', go:'Los geht’s'},
  {t:'Einen Klettergarten öffnen', x:() => `Jeder runde Punkt ist ein Klettergarten. Tippe auf den markierten Punkt: <b>${esc(T.d.k.n)}</b>.`, pre:() => { closeDetail(); map.setView(T.d.k.p, 13, {animate:false}); },
    el:() => { if($('#detail').classList.contains('open')) return null; const q = map.latLngToContainerPoint(T.d.k.p); return {left:q.x-22, top:q.y-22, right:q.x+22, bottom:q.y+22}; }, ok:() => sel && sel.i!=null, yes:'Das ist die Ansicht für einen einzelnen Klettergarten.'},
  {t:'Ausrichtung, Zustieg und Grade', x:() => 'Der Kompass zeigt, wohin die Wand schaut. Darunter stehen Zustiegszeit, Routen je Grad, Sonnenstunden und die Navigation zum Parkplatz. Scrolle ruhig einmal durch.', pre:() => openCrag(T.d.g, T.d.i), el:() => $('#crag'+T.d.i), see:1},
  {t:'Zum ganzen Führer', x:() => `Tippe auf <b>${esc(T.d.g.n)}</b>. Dann siehst du alle Klettergärten des Führers auf der Karte und in der Liste.`, pre:() => { if(!(sel && sel.i===T.d.i && sel.g===T.d.g)) openCrag(T.d.g, T.d.i); $('#detail').scrollTop = 0; }, el:() => $('#dBody [data-all]'), ok:() => sel && sel.i==null, yes:'Dasselbe passiert, wenn du auf der Karte ein Fähnchen mit Buch antippst.'},
  {t:'Suchen', x:() => `Tippe oben ins Suchfeld und gib einen Namen ein, zum Beispiel <b>${esc(T.d.k.n)}</b>.`, pre:() => {}, el:() => $('#q'), ok:() => norm($('#q').value).length>2, yes:'Es bleiben nur passende Führer übrig. Zieh unten die Liste hoch, um sie zu sehen.'},
  {t:'Nach Grad filtern', x:() => 'Tippe auf <b>Grad</b> und wähle zum Beispiel von 7a bis 7a. Dann bleiben nur Klettergärten mit solchen Routen übrig.', pre:() => map.setView(T.d.k.p, 9, {animate:false}), el:() => fpOpen('gr') || $('#chips [data-f=gr]'), ok:() => grMin>0, yes:'Der Filter ist an. Auf der Karte stehen nur noch passende Punkte.'},
  {t:'Nach Sonne und Ausrichtung filtern', x:() => 'Tippe auf <b>☀ Ausrichtung</b> und dann auf „Südseitig“. Das ist praktisch an kalten Tagen.', pre:() => {}, el:() => fpOpen('asp') || $('#chips [data-f=asp]'), ok:() => dirOn.size || sunMode, yes:'Mit „sonnig“ oder „schattig“ kannst du auch nach der Uhrzeit filtern.'},
  {t:'In der Nähe', x:() => 'Tippe auf <b>◎ In der Nähe</b>. Du wählst, wie weit du fahren willst, und siehst zu jedem Klettergarten Fahrzeit und Kilometer.', pre:() => {}, el:() => fpOpen('ne') || $('#chips [data-f=ne]'), ok:() => !!fpOpen('ne'), yes:'Erst wenn du auf „Suchen“ tippst, wird gesucht.'},
  {t:'Entlang der Route', x:() => 'Tippe auf <b>⇄ Entlang der Route</b>. Mit Start und Ziel findest du Gebiete mit wenig Umweg.', pre:() => {}, el:() => fpOpen('rt') || $('#chips [data-f=rt]'), ok:() => !!fpOpen('rt'), yes:'Erst wenn du auf „Suchen“ tippst, gehen Koordinaten an den Routendienst.'},
  {t:'Topo öffnen', x:() => 'Hier öffnest du das PDF auf der richtigen Seite oder speicherst es offline. Im geöffneten Topo kannst du blättern und über die Lupe nach Text suchen.', pre:() => openCrag(T.d.g, T.d.i), el:() => $('#dBody .file'), see:1},
  {t:'Fertig', x:() => 'Legende und Rundgang findest du jederzeit hinter dem Ordner-Symbol oben rechts. Dort nimmst du auch neue Topos auf.', pre:() => closeDetail(), el:() => $('#btnLib'), go:'Rundgang beenden'}];
const fpOpen = m => !$('#fpanel').hidden && fMode===m ? $('#fpanel') : null;
function tourStart(){
  if(T) return; if(!DATA.some(g => g.k.length)){ toast('Der Rundgang braucht deine Führerliste. Verbinde zuerst Google Drive oder lade den Index.'); return; }
  $('#legp').classList.remove('open'); $('#panel').classList.remove('open'); rtKeep(); if(document.activeElement) document.activeElement.blur();
  T = {n:0, done:false, d:tourPick(), old:{q:$('#q').value, dirOn, sunMode, zMax, grMin, grLo, grHi, typeOn, onlyFav, onlyLocal, RT, state, c:map.getCenter(), z:map.getZoom()}};
  RT = null; routeLayer.clearLayers(); setSheet('min'); tourClear(); tourShow(0); T.iv = setInterval(tourTick, 200);
}
function tourShow(n){ const s = TSTEPS[n]; T.n = n; T.done = false;
  if(n){ const keep = sel && sel.i!=null && n===3; if(!keep) tourClear(); s.pre(); }
  tourDraw(); tourTick(); }
function tourDraw(){ const s = TSTEPS[T.n], last = T.n===TSTEPS.length-1, act = !!s.ok, y = s.yes;
  $('#tour').innerHTML = `<div class="th"><b>${s.t}</b><small>${T.n+1} von ${TSTEPS.length}</small></div><p aria-live="polite">${T.done ? `<span class="tok">✓ Geschafft.</span> ${esc(y)}` : s.x()}</p>
    <div class="row">${last ? '' : '<button class="btn sm" data-tx>Beenden</button>'}<span style="flex:1"></span>${T.n>1 ? '<button class="btn sm" data-tb>Zurück</button>' : ''}<button class="btn sm ${act && !T.done ? '' : 'pri'}" data-tn>${s.go || (act && !T.done ? 'Überspringen' : 'Weiter')}</button></div>`;
  $('#tour').hidden = false; }
/* Rahmen und Karte folgen dem Ziel; die App bleibt dabei voll bedienbar */
function tourTick(){ if(!T) return; const s = TSTEPS[T.n]; if(s.ok && !T.done && s.ok()){ T.done = true; tourDraw(); }
  const t = s.el && s.el(), r = t && (t.getBoundingClientRect ? t.getBoundingClientRect() : t), sp = $('#tspot'), c = $('#tour'), H = window.visualViewport ? visualViewport.height : innerHeight, h = c.offsetHeight, det = $('#detail').classList.contains('open');
  if(t && t.matches && t.matches('.chip')){ const p = $('#chips').getBoundingClientRect(); if(r.left<p.left || r.right>p.right) $('#chips').scrollLeft += r.left-p.left-8; }
  const vis = r && r.right>r.left; sp.hidden = !vis || T.done; let top;
  if(vis){ const a = Math.max(4, r.top-6), b = Math.min(innerHeight-4, r.bottom+6); Object.assign(sp.style, {left:Math.max(4,r.left-6)+'px', top:a+'px', width:Math.min(innerWidth-8, r.right-r.left+12)+'px', height:(b-a)+'px'}); }
  if(det){ const dt = innerHeight-$('#detail').offsetHeight; top = dt-h-12; }
  else if(vis) top = r.bottom+18+h < H-8 ? r.bottom+18 : r.top-h-18;
  else top = (H-h)/2;
  c.style.top = Math.max(8, Math.min(top, H-h-8))+'px'; }
function tourEnd(){ if(!T) return; clearInterval(T.iv); const o = T.old; T = null; $('#tour').hidden = $('#tspot').hidden = true; tourClear();
  $('#q').value = o.q; ({dirOn, sunMode, zMax, grMin, grLo, grHi, typeOn, onlyFav, onlyLocal, RT} = o); LS.set('types', [...typeOn]); map.setView(o.c, o.z, {animate:false}); setSheet(o.state); if(RT) rtDraw(false); renderChips(); render(false); }
$('#tour').addEventListener('click', e => { const b = e.target.closest('button'); if(!b || !T) return;
  if('tx' in b.dataset || ('tn' in b.dataset && T.n===TSTEPS.length-1)) tourEnd(); else tourShow(T.n + ('tb' in b.dataset ? -1 : 1)); });
document.addEventListener('keydown', e => { if(e.key==='Escape' && T) tourEnd(); });
$('#btnLeg').onclick = legend; $('#btnTour').onclick = $('#legTour').onclick = tourStart; $('#legClose').onclick = () => $('#legp').classList.remove('open');
$('#btnLib').onclick = () => { if(T) tourEnd(); openPanel(); };
$('#pClose').onclick = () => $('#panel').classList.remove('open');
$('#panel').addEventListener('click', e => { if(e.target.id==='panel') $('#panel').classList.remove('open'); });
$('#btnPersist').onclick = async () => { try { const p = await navigator.storage.persist(); toast(p ? 'Speicher ist jetzt dauerhaft' : 'Browser hat abgelehnt – erst zum Home-Bildschirm hinzufügen'); } catch(e){ toast('Nicht unterstützt'); } updStat(); };
$('#btnWipe').onclick = async () => { if(await ask('Alle offline gespeicherten Topos auf diesem Gerät löschen? Dein Topos-Ordner bleibt unberührt.', ['Abbrechen','Löschen'])===1){ await dbClear('pdf'); await refreshOffline(); toast('Offline-Topos gelöscht'); } };
$('#btnForget').onclick = async () => { if(await ask('Alles vergessen: Offline-Topos, Führerliste, Google-Drive-Links und -Schlüssel, Ordner-Freigabe, Favoriten und deine korrigierten Standorte auf diesem Gerät löschen?', ['Abbrechen','Alles löschen'])===1){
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
  const ad = await dbGet('kv','adds'); if(ad && ad.guides) ADD = ad; const fx = await dbGet('kv','fix'); if(Array.isArray(fx)) FIX = fx;
  const saved = await dbGet('kv','index'); if(saved){ try { setIndex(saved); } catch(e){} }
  const te = await dbGet('kv','terr'); if(Array.isArray(te)) te.forEach(([k,v]) => terr.set(k,v)); terrSaved = terr.size;
  const gl = await dbGet('kv','gdList'); if(gl && gl.files){ gdMap = new Map(gl.files); tpMap = new Map(gl.tp || []); }
  const gi = await dbGet('kv','gdIdx'); if(gi && gi.sig) Object.assign(GI, gi);
  loadGis();
  const h = await dbGet('kv','dir'); if(h && h.queryPermission){ dir = h; try { dirOk = (await h.queryPermission({mode:'read'}))==='granted'; } catch(e){} if(dirOk) await loadIndexFromDir(); }
  await refreshOffline(); updDirStat(); render(false);
  gdAuto(); document.addEventListener('visibilitychange', () => { if(!document.hidden) gdAuto(); }); window.addEventListener('online', () => gdAuto());
  if('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
}
