/* A GUERRA DE I TERRENI — la regola è una: ogni terreno con le nocchie è del paese che ci ha raccolto di più questa settimana.
   - Tutti i terreni (11 + il podere) sono aperti a tutti: non si comprano più, si contendono.
   - Ogni nocchia (o castagna) raccolta dentro un terreno è un punto per il tuo paese in quel terreno (server: tg_terra_punto).
   - Sopra ogni terreno c'è il cartello col nome e il colore del paese che lo tiene; dentro, il blocco sotto la minimappa dice solo
     «Fabrica 340 · Carbognano 290». Quando superi: «Presa!». Se al rientro ve l'hanno fregato, te lo dice e ti dà la freccia.
   - La settimana riparte il lunedì; domenica vince chi tiene più terreni.
   Esterno: TG.debug (car, scene, world, campi, campoIn, setDest, mapHits), TG.Profile.harvestAdd, TG.Contadino, TG.PrimoMinuto, TG.msg. */
(function(){
'use strict';
const TG = window.TG = window.TG || {};
const cfg = window.TG_STATS_CONFIG || {};
const ls = { get: k => { try { return localStorage.getItem(k); } catch(e){ return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch(e){} } };
const ev = (t, c, v, x) => { try { TG.Stats && TG.Stats.ev(t, c, v, x); } catch(e){} };
const msg = (a, b, s) => { try { TG.msg(a, b, s); } catch(e){} };
const $ = id => document.getElementById(id);
const COLORI = { caprarola: '#d8432a', fabrica: '#2f7fd1', carbognano: '#2e9e5b', ronciglione: '#e0a21b', canepina: '#8e44ad', vallerano: '#16a085', soriano: '#c0392b', 'civita-castellana': '#7f8c8d', viterbo: '#f39c12', nepi: '#1abc9c', vignanello: '#9b59b6', corchiano: '#e67e22', sutri: '#3498db', vetralla: '#27ae60', 'bassano-romano': '#d35400', gallese: '#2c3e50', fuori: '#95a5a6' };
const colore = p => { if (!p) return '#8a8f88'; if (COLORI[p]) return COLORI[p]; let h = 0; for (const c of p) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 50%)`; };
const SF = () => { const S = TG.Sfida; return S && S.attiva && S.p && CENTRI[S.p[0]] && CENTRI[S.p[1]] ? S : null; };
const paese = () => { const p = (TG.PrimoMinuto && TG.PrimoMinuto.paese) || ls.get('tg-paese-dev'); return p && p !== 'nessuno' ? p : null; };
const nomeP = p => { try { return (TG.PrimoMinuto && TG.PrimoMinuto.nomeComune(p)) || p; } catch(e){ return p; } };
const corto = p => (nomeP(p) || '').replace(/ (di|in|sul|al|nel) .*$/i, '');
const dev = () => { try { return TG.Stats && TG.Stats.dispositivo; } catch(e){ return null; } };
async function rpc(f, body){
  if (!cfg.url) throw new Error('niente server');
  const r = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/rpc/' + f, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + cfg.key }, body: JSON.stringify(body || {}) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
}

/* ---------- i terreni ---------- */
let TERRE = [];   // {id:'t:...', nome, x, z, rad, campo}
const breve = n => n.replace(/^(Il|I|La|Le|Lo) /, '').replace(/^noccioleto /i, 'Noccioleto ').replace(/^castagneto /i, 'Castagneto ');
function costruisci(){
  const out = [];
  let campi = []; try { campi = TG.debug.campi() || []; } catch(e){}
  for (const o of campi) { if (!o || !o.T || !o.campo) continue; out.push({ id: 't:' + o.T.id, nome: o.T.nome, x: o.campo.cx, z: o.campo.cz, rad: o.campo.rad, frutto: o.T.frutto, o }); }
  try { const P = TG.GEO.PODERE; out.unshift({ id: 't:podere', nome: 'Il Podere', x: P.x, z: P.z, rad: P.r, frutto: 'n', podere: true }); } catch(e){}
  return out;
}
function terraIn(x, z){
  try { const o = TG.debug.campoIn(x, z); if (o) return TERRE.find(t => t.o === o) || null; } catch(e){}
  const p = TERRE.find(t => t.podere); if (p && Math.hypot(x - p.x, z - p.z) < p.rad) return p;
  return null;
}

/* ---------- I TERRENI ACCESI: ogni giorno se ne accendono pochi (3 pe' zona, ~20), uguali pe' tutti (scelti da a data).
   Solo lì e nocchie contano pe' a guerra; l'altri restano sulla mappa, spenti, co' o colore de chi li tiene. Il Podere è sempre acceso. */
const CENTRI = { fabrica: [4080, -640], carbognano: [3230, -470], caprarola: [2280, -170], falerii: [5330, 960], ronciglione: [1560, 1620], viterbo: [-750, -3350], pantanacce: [-900, -900] };
const giornoRoma = () => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date()); } catch(e){ return new Date().toISOString().slice(0, 10); } };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
let accesi = new Set(), giornoAccesi = '', battaglia = null, derby = new Set();
const inDerby = id => derby.has(id);
function calcolaAccesi(){
  const S = SF(), g = giornoRoma() + (S ? '|' + S.id : ''); if (g === giornoAccesi && accesi.size) return; giornoAccesi = g;
  const gruppi = {};
  for (const T of TERRE) { if (T.podere) continue; let best = 'fabrica', bd = 1e12; for (const k in CENTRI) { const d = Math.hypot(T.x - CENTRI[k][0], T.z - CENTRI[k][1]); if (d < bd) { bd = d; best = k; } } (gruppi[best] = gruppi[best] || []).push(T); }
  // o derby: 6 campi pe' paese, quelli più vicini a o confine tra i due; sempre accesi
  derby = new Set();
  if (S) { const a = CENTRI[S.p[0]], b = CENTRI[S.p[1]], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    for (const q of S.p) (gruppi[q] || []).sort((u, v) => Math.hypot(u.x - mx, u.z - mz) - Math.hypot(v.x - mx, v.z - mz)).slice(0, 6).forEach(T => derby.add(T.id)); }
  // 2.0: niente più campi accesi: tutti i terreni so' sempre aperti (si sceglie dove scaricà)
  const s = new Set(TERRE.map(T => T.id));
  accesi = s; versione++;
  // a battaglia de o giorno: un terreno acceso dove ogni nocchia vale doppio (o stesso pe' tutti; i post de a sera o annunciano)
  battaglia = null; if (false) [...s].filter(id => id !== 't:podere').sort((a, b) => hash('battaglia' + g + a) - hash('battaglia' + g + b))[0] || null;
  try { for (const T of TERRE) if (!T.podere) TG.debug.accendi(T.id.slice(2), s.has(T.id)); } catch(e){}
}
const acceso = id => accesi.has(id);
function vicina(x, z, max){ let best = null, bd = max; for (const t of TERRE) { const d = Math.hypot(x - t.x, z - t.z) - t.rad; if (d < bd) { bd = d; best = t; } } return best; }
// tutti i terreni aperti a tutti: per il gioco del contadino risultano «tuoi» (così si raccoglie dappertutto)
function apriTutti(){
  try { const L = TG.Contadino.stato(TG.Profile.data); for (const T of TG.Contadino.TERRENI) L.terreni[T.id] = L.terreni[T.id] || Date.now(); } catch(e){}
}

/* ---------- punteggi ---------- */
let classifica = {}, locali = {}, daMandare = {}, versione = 0, caricato = false;
function punti(id, p){ const l = classifica[id] || []; const r = l.find(x => x.paese === p); return (r ? r.punti : 0) + ((locali[id] || {})[p] || 0); }
function righe(id){
  const m = {}; for (const r of (classifica[id] || [])) m[r.paese] = r.punti;
  for (const p in (locali[id] || {})) m[p] = (m[p] || 0) + locali[id][p];
  const S = SF(), d = S && derby.has(id); return Object.entries(m).filter(([q]) => !d || S.p.includes(q)).map(([paese, punti]) => ({ paese, punti })).sort((a, b) => b.punti - a.punti);
}
// 2.0: pe' strappà un terreno bisogna stà davanti de almeno SOGLIA nocchie; sotto, è «conteso» (de nessuno)
const SOGLIA = 10;
const padrone = id => { const l = righe(id), r = l[0]; if (!r || r.punti <= 0) return null; return !l[1] || r.punti - l[1].punti >= SOGLIA ? r.paese : null; };
// 2.1: i terreni se comprano: prezzo = quanto l'ha pagato chi o tiene; pe' prendelo ce vò prezzo + 10
const prezzo = id => { const l = classifica[id]; return l && l[0] ? l[0].punti : 0; };
// TETTO: un terreno vale al massimo 300 (chi o vò paga 310). RICONQUISTA: ricomprà un terreno de casa de o paese tuo costa a metà (server: tg_terra_compra2)
const TETTO = 300, DI = {};
let bloccoFino = 0;   // limite orario de spesa (server): fino a quanno o bottone resta fermo
const blocco = () => bloccoFino > Date.now() ? Math.ceil((bloccoFino - Date.now()) / 60000) : 0;
// MANUTENZIONE: più terreni hai, più spese hai. Ogni notte i terreni fori casa perdono 5% + 0,5% pe' terreno tenuto (max 40%): server tg_manutenzione_esegui
let MANUT = {}, manutDetto = false;
const manutenzione = p => MANUT[p || paese()] || null;
/* ACCOUNT: chi nun se registra paga a manutenzione doppia (anche su i terreni de casa) e l'affitto suo va a a cooperativa.
   O telefono se lega a l'account co' tg_dev_lega (token de l'utente da localStorage 'tg-auth'). */
const registrato = () => { try { return TG.Account && TG.Account.stato === 'registrato'; } catch(e){ return false; } };
let legato = false;
async function lega(){
  if (legato || !registrato()) return; const d = dev(); if (!d || !cfg.url) return;
  let tok = null; try { const s = JSON.parse(localStorage.getItem('tg-auth') || 'null'); tok = s && (s.access_token || (s.currentSession && s.currentSession.access_token)); } catch(e){}
  if (!tok) return;
  try { const r = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/rpc/tg_dev_lega', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.pub || cfg.key, Authorization: 'Bearer ' + tok }, body: JSON.stringify({ p_dev: d }) }); const j = r.ok && await r.json(); if (j && j.ok) { legato = true; ev('account_legato', d); } } catch(e){}
}
let toccaFn = null, toccaFino = 0;   /* tocchi o messaggio in alto e se apre quarcosa (delegato: a riga in alto viene ridisegnata) */
document.addEventListener('click', e => { if (!toccaFn || Date.now() > toccaFino || !(e.target.closest && e.target.closest('#hud .where'))) return; const f = toccaFn; toccaFn = null; e.stopPropagation(); f(); }, true);
function tocca(fn, s){ toccaFn = fn; toccaFino = Date.now() + (s || 8) * 1000; }
const apriAccount = () => { try { TG.debug.openAccount(); ev('account_da_terreni'); } catch(e){} };
let senzaDetto = false;
function avvisaSenzaAccount(){ return;   // pulizia 20/11: ora o propone tg-iscriviti.js (co' o 4x4 in regalo)
  if (senzaDetto || registrato()) return; senzaDetto = true; setTimeout(() => { msg('💾 Salva a partita co\' a mail', 'Senza account i terreni tuoi pagano a manutenzione doppia e l\'affitto va a a cooperativa. Tocca qui', 7); tocca(apriAccount, 9); }, 4500); }
let manutVista = false;
async function manutMia(){
  if (manutVista) return; const d = dev(); if (!d) return; manutVista = true;
  let r = null; try { r = await rpc('tg_manutenzione_mia', { p_dev: d }); } catch(e){ manutVista = false; return; }
  if (!r || !r.ok || !(r.perso > 0)) return;
  manutDetto = true;   // stesso giorno: basta un messaggio
  ev('manutenzione_vista', paese(), r.perso, { terreni: r.terreni, tornati: r.tornati });
  const dire = () => { msg(`🧾 Stanotte i terreni tuoi hanno perso ${r.perso} 🌰`, `${r.terreni} terren${r.terreni === 1 ? 'o' : 'i'} calat${r.terreni === 1 ? 'o' : 'i'}${r.tornati ? `, ${r.tornati} tornat${r.tornati === 1 ? 'o' : 'i'} a casa loro` : ''}. Più terreni tieni, più costa${registrato() ? '' : ': senza account costa o doppio'}`, 7); if (!registrato()) { tocca(apriAccount, 9); senzaDetto = true; } };
  if (document.body.classList.contains('playing')) setTimeout(dire, 3000); else new MutationObserver((x, o) => { if (document.body.classList.contains('playing')) { o.disconnect(); setTimeout(dire, 9000); } })   /* dopo o benvenuto */.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
function avvisaManut(){ const m = manutenzione(), p = paese(); if (manutDetto || !m || m.pct < 15 || !document.body.classList.contains('playing')) return; const k = 'tg-manut-' + new Date().toISOString().slice(0, 10); try { if (localStorage.getItem(k)) { manutDetto = true; return; } localStorage.setItem(k, '1'); } catch(e){} manutDetto = true; msg(`🧾 Manutenzione: ${m.terreni} terreni`, `Più terreni tenete, più costa: stanotte quelli fori casa perdono o ${m.pct}%. Rinforzate quelli che contano`, 6); }
// REGOLA UNICA (19/11): libero 10, de n'antro paese 20, sempre (server: tg_terra_compra2). Niente metà prezzo, niente «al massimo».
const riconquista = id => false;
// PREZZI CHE SALGONO (20/11, server tg_terra_compra3): libero 100 (i primi 3 campi tuoi 10), de casa de n'antro paese 150,
// comprato da n'antro paese: quanto l'ha pagato x 1,5 (arrotondato a 10, minimo 150, massimo 5.000). Lunedì se riparte.
const PRIMI = 3, BASE = 100, CASA_ALTRI = 150, MAX = 5000;
let TRUCCO = {}; try { TRUCCO = JSON.parse(localStorage.getItem('tg-trucco-campi') || '{}') || {}; } catch(e){}
const costo0 = id => { const pd = padrone(id); if (!pd) return +(ls.get('tg-presi') || 0) < PRIMI ? 10 : BASE; if (casa(id)) return CASA_ALTRI; return Math.min(MAX, Math.max(CASA_ALTRI, Math.ceil(prezzo(id) * 1.5 / 10) * 10)); };
/* FRENO A I PAESI GROSSI (23/11): co' i moltiplicatori un paese se pijava 112 terreni in un giorno.
   Sopra 20 terreni, ogni terreno novo costa de più: ×(1 + (terreni − 20)/40) → 60 terreni ×2, 100 ×3, 140 ×4. I terreni vostri (rinforzo) no.
   O conto vero lo fa o server (tg_terra_compra3, conta i terreni comprati 'sta settimana); qui è pe' mostrà o prezzo giusto. O freno nun se salva ner prezzo. */
let grossi = { t: 0, k: 1, n: 0 };
const freno = () => { const ora = Date.now(); if (ora - grossi.t < 4000) return grossi; const p = paese(); let n = 0; if (p) for (const T of TERRE) if (!casa(T.id) && padrone(T.id) === p) n++; grossi = { t: ora, n, k: n > 20 ? 1 + (n - 20) / 40 : 1 }; return grossi; };
const costo = id => { const c = costo0(id), pd = padrone(id), p = paese(); if (pd && pd === p) return c; const k = freno().k; return k > 1 ? Math.ceil(c * k / 10) * 10 : c; };
const alMassimo = id => false;
// TERRENI DE CASA: ogni paese parte padrone de i terreni suoi (prezzo 10) finché nun li compra quarcun altro
const casa = id => { const l = classifica[id]; return !!(l && l[0] && l[0].casa); };
function stato(id){ const l = righe(id).filter(r => r.punti > 0), p = paese(), pd = padrone(id); if (!l.length) return 'libero'; if (!pd) return 'conteso'; return pd === p ? 'nostro' : 'loro'; }
async function aggiorna(){ try { let n; try { n = await rpc('tg_terre_mappa'); } catch(e){ n = await rpc('tg_terre_padroni'); } if (n && typeof n === 'object') { classifica = n; if (window.TG_TRUCCO) for (const id in TRUCCO) classifica[id] = [{ paese: TRUCCO[id], punti: 100 }]; for (const k in n) { const r = n[k] && n[k][0]; if (r && r.di) DI[k] = r.di; } locali = {}; versione++; } } catch(e){} caricato = true; try { const m = await rpc('tg_manutenzione_stato'); if (m && typeof m === 'object') MANUT = m; } catch(e){} lega(); manutMia().then(avvisaManut, avvisaManut); }
async function invia(){
  const p = paese(), d = dev(); if (!p || !d) return;
  for (const id of Object.keys(daMandare)) {
    const n = daMandare[id]; if (!n) continue; daMandare[id] = 0;
    const prima = padrone(id);
    try {
      const r = await rpc('tg_terra_punto', { p_dev: d, p_terra: id, p_paese: p, p_punti: n });
      if (r && r.aggiunti) {
        locali[id] = locali[id] || {}; locali[id][p] = (locali[id][p] || 0) + r.aggiunti; versione++;
        if (padrone(id) === p && prima !== p) { ev('terra_presa', id, null, { a: prima }); if (!festeggiati[id]) { festeggiati[id] = 1; festa(TERRE.find(x => x.id === id), prima, p); } }
      }
    } catch(e){ daMandare[id] = (daMandare[id] || 0) + n; }
  }
}
// 2.0: ogni nocchia raccolta (ovunque) va ne o cassone; i punti arrivano solo scaricando su un terreno (deposita)
function contaGuerra(t, a){
  if (!((t === 'n' || t === 'c') && a > 0)) return;
  try {
    const m = (TG.debug.VEH.cur || {}).id, C = TG.Cassone; if (!C) return; let u = a * 2 * (m === 'semovente' ? 5 : m === 'trattore' ? 3 : 1) * ((TG.Strada && TG.Strada.molt && TG.Strada.molt()) || 1);   // mezzi da lavoro (20/11 sera): trattore ×3, semovente ×5; e i moltiplicatori de a strada (tg-strada.js)   // ogni nocchia vale 2 ne o cassone: o primo attacco in 2-3 minuti
    // AFFITTO: se raccoji in un terreno de un altro paese, 1 su 5 va a o padrone
    const car = TG.debug.car, T = car && terraIn(car.x, car.z), k = T && !C.pieno() ? affitto(T, u) : 0;
    C.aggiungi(u - k);
  } catch(e){}
}
const affAcc = {}, affDa = {}; let affVisto = null;
function affitto(T, u){
  return 0;   // regola unica: niente affitto pe' chi passa (se raccoje e basta)
  const p = paese(); if (!p || stato(T.id) !== 'loro') return 0;
  const pd0 = padrone(T.id), div = TG.Coop && TG.Coop.liv(pd0) >= 3 ? 4 : 5;   // cooperativa liv 3 de o padrone: 1 su 4
  affAcc[T.id] = (affAcc[T.id] || 0) + u / div; const k = Math.floor(affAcc[T.id]); affAcc[T.id] -= k;
  if (k > 0) affDa[T.id] = (affDa[T.id] || 0) + k;
  if (affVisto !== T.id) { affVisto = T.id; const pd = padrone(T.id); msg(`🏠 Terreno de ${corto(pd)}`, `Qui 1 nocchia su ${div} va a loro de affitto. Compràtelo e l'affitto lo pij tu!`, 3.5); }
  return k;
}
async function pagaAffitti(){
  const p = paese(), d = dev(); if (!p || !d) return;
  for (const id of Object.keys(affDa)) {
    const n = Math.min(affDa[id], 60); if (!n) continue; affDa[id] -= n;
    try { const r = await rpc('tg_terra_affitto', { p_dev: d, p_terra: id, p_paese: p, p_nocchie: n }); if (r && r.ok) ev('affitto_pagato', id, r.nocchie, { a: r.a }); } catch(e){ affDa[id] += n; }
  }
}
let ritiroPrimo = true;
async function ritiraAffitti(){
  const p = paese(), d = dev(); if (!p || !d || !TG.Cassone) return;
  let r = null; try { r = await rpc('tg_affitto_ritira', { p_dev: d, p_paese: p }); } catch(e){ return; }
  const primo = ritiroPrimo; ritiroPrimo = false;
  if (!r || !r.ok || !(r.tot > 0)) return;
  TG.Cassone.aggiungi(r.tot, true); ev('affitto_ritirato', p, r.tot, { da: r.da });
  const chi = (r.da || []).slice(0, 2).map(x => corto(x.paese)).join(' e ');
  const dire = () => msg(`🏠 Affitto: +${r.tot} 🌰`, primo ? `I terreni vostri hanno fruttato mentre stavi via${chi ? ' (pagato da ' + chi + ')' : ''}` : `${chi || 'Quarcuno'} ha raccolto ne i terreni vostri`, primo ? 6 : 3.5);
  if (document.body.classList.contains('playing')) dire(); else new MutationObserver((x, o) => { if (document.body.classList.contains('playing')) { o.disconnect(); setTimeout(dire, 1500); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
/* ---------- A COMPRA: co' e nocchie de o cassone se compra o terreno (o se rinforza o vostro) ---------- */
async function deposita(T, k){
  const p = paese(), d = dev(); if (!T || !p || !d || !(k > 0)) return null;
  if (bloccoFino > Date.now()) return { ok: false, bloccato: true, fra: blocco() };   // limite (ora o giorno) già toccato: nun se richiama er server
  const prima = padrone(T.id);
  if (window.TG_TRUCCO) {   // trucchi: o campo se pija solo sur telefono (o server e a classifica vera nun ne sanno gnente)
    const c = costo(T.id); TRUCCO[T.id] = p; try { localStorage.setItem('tg-trucco-campi', JSON.stringify(TRUCCO)); } catch(e){}
    classifica[T.id] = [{ paese: p, punti: c }]; versione++; festeggiati[T.id] = 1; festa(T, prima, p, 1, '🪄 trucchi');
    return { ok: true, azione: 'compra', spesa: c, prezzo: c, paese: p, aggiunti: c };
  }
  const r = await rpc('tg_terra_compra3', { p_dev: d, p_terra: T.id, p_paese: p, p_nocchie: Math.round(k) });
  if (!r) return r;
  if (!r.ok && r.tetto_ora) { const fra = Math.max(1, +r.fra || 10); bloccoFino = Date.now() + fra * 60000; msg('🐢 Limite orario raggiunto', `Al massimo 30.000 nocchie spese in un'ora: riprova fra ${fra} minut${fra === 1 ? 'o' : 'i'}`, 5); return r; }
  if (!r.ok && (r.tetto_terreni || r.tetto)) { const m = new Date(); m.setHours(24, 0, 0, 0); bloccoFino = m.getTime(); msg('🌙 Basta pe\' oggi!', r.tetto_terreni ? `Hai preso ${r.max || 30} terreni oggi: è o massimo. Domani se riparte, e intanto fai e missioni!` : 'Hai speso o massimo de nocchie de oggi. Domani se riparte!', 6); return r; }   // 01/12: tetto giornaliero (server)
  if (!r.ok && r.al_massimo) { classifica[T.id] = [{ paese: p, punti: r.prezzo }]; versione++; msg('✅ È già al massimo', `Vale ${TETTO}: chi o vò paga ${TETTO + 10}`, 3.5); return r; }
  if (!r.ok) { if (r.manca) { if (r.paese) classifica[T.id] = [{ paese: r.paese, punti: r.prezzo, casa: !!r.casa }]; else delete classifica[T.id]; versione++; msg(`Costa ${r.costo}: te ne mancano ${r.manca}`, r.freno > 1 ? `${corto(p)} tiene già ${r.tiene} terreni: pe' voi costano ×${(+r.freno).toFixed(1).replace('.', ',')}` : "Qualcuno l'ha pagato de più: raccoji ancora e torna", 4); } return r; }
  classifica[T.id] = [{ paese: r.paese, punti: r.prezzo }]; versione++;
  r.aggiunti = r.spesa;
  ev('deposito', T.id, r.spesa, { azione: r.azione, da: r.da || null, prezzo: r.prezzo });
  if (r.azione === 'compra') avvisaSenzaAccount();
  if (r.azione === 'compra') { ev('terra_presa', T.id, null, { a: r.da || null, prezzo: r.prezzo }); festeggiati[T.id] = 1; festa(T, r.da || prima, p, 1, `💰 Pagato ${r.spesa} nocchie`); }
  else msg(`🛡 ${breve(T.nome)} rinforzato!`, r.prezzo >= TETTO ? `È al massimo: chi o vò paga ${TETTO + 10}` : `Mo' costa ${r.prezzo + 10}: chi o vò deve pagà de più`, 4);
  if (r.riconquista) msg('🏠 Ripreso a metà prezzo!', 'Era de casa vostra: riprenderlo costa a metà', 3.5);
  return r;
}
// come sta o paese tuo (pe' a mappa)
function situazione(){
  const p = paese(); if (!p) return null; const tot = {}; let contesi = 0;
  for (const T of TERRE) { const pd = padrone(T.id); if (pd && !casa(T.id)) tot[pd] = (tot[pd] || 0) + 1; else if (pd) {} else if (righe(T.id).some(r => r.paese === p && r.punti > 0)) contesi++; }
  for (const T of TERRE) { const pd = padrone(T.id); if (pd && pd !== p && punti(T.id, p) > 0) contesi++; }
  const cl = Object.entries(tot).sort((a, b) => b[1] - a[1]), pos = cl.findIndex(r => r[0] === p) + 1;
  return { paese: p, nome: nomeP(p), colore: colore(p), terreni: tot[p] || 0, contesi, pos };
}
function aggancia(){
  const P = TG.Profile; if (!P || !P.harvestAdd || P.harvestAdd._terre) return;
  const o = P.harvestAdd.bind(P);
  const n = function(t, a){ try { contaGuerra(t, a); } catch(e){} return o(t, a); };
  n._terre = 1; P.harvestAdd = n;
}
// cassone pieno: ne i terreni a nocchia conta pe' a guerra anche se nun entra ne o cassone (o dice ogni tanto)
let avvisoPieno = 0, avvisoDerby = 0;
function puntoGuerra(t, a){
  try { contaGuerra(t, a); } catch(e){}
  if (Date.now() - avvisoPieno > 45000) { avvisoPieno = Date.now(); msg('Cassone pieno', "E nocchie contano lo stesso pe' a guerra. Pe' le lire, vendile a o podere", 3.5); }
}


/* ---------- A PRESA: il momento in cui un terreno diventa vostro ----------
   Lampo co' o colore de o paese, «TERRENO PRESO!» che sbatte in mezzo, pioggia de nocchie, fanfara, vibrazione,
   fuochi e colonna de luce sopra o terreno, e o bottone pe' dillo a i compaesani. Dura 3,5 s, se chiude toccando. */
const festeggiati = {};
function fanfara(){
  try { const A = TG.Audio, c = A && A.init ? A.init() : null; if (!c) return; const out = A.sfx || A.master || c.destination, t0 = c.currentTime + .02;
    const nota = (f, t, d, tipo, v) => { const o = c.createOscillator(), g = c.createGain(); o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + t); g.gain.linearRampToValueAtTime(v, t0 + t + .02); g.gain.exponentialRampToValueAtTime(.001, t0 + t + d); o.connect(g); g.connect(out); o.start(t0 + t); o.stop(t0 + t + d + .05); };
    [[523, 0], [659, .11], [784, .22], [1047, .33]].forEach(([f, t]) => { nota(f, t, .22, 'square', .07); nota(f / 2, t, .22, 'triangle', .09); });
    [1047, 1319, 1568].forEach(f => nota(f, .48, .9, 'sawtooth', .035)); nota(523, .48, 1, 'triangle', .12);
    // grancassa
    const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t0 + .46); o.frequency.exponentialRampToValueAtTime(40, t0 + .7); g.gain.setValueAtTime(.5, t0 + .46); g.gain.exponentialRampToValueAtTime(.001, t0 + .8); o.connect(g); g.connect(out); o.start(t0 + .46); o.stop(t0 + .85);
  } catch(e){}
}
function fuochi(T, col){
  try { const sc = TG.debug.scene, E = TG.debug.world, y0 = E.ground(T.x, T.z), C = new THREE.Color(col), grp = new THREE.Group(); sc.add(grp);
    // colonna de luce
    const col3 = new THREE.Mesh(new THREE.CylinderGeometry(3, 5, 120, 12, 1, true), new THREE.MeshBasicMaterial({ color: C, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    col3.position.set(T.x, y0 + 60, T.z); grp.add(col3);
    // scoppi
    const N = 260, pos = new Float32Array(N * 3), vel = [], g = new THREE.BufferGeometry();
    for (let i = 0; i < N; i++) { const k = i % 3, cx = T.x + (k - 1) * 18, cz = T.z + ((k * 7) % 3 - 1) * 14; pos.set([cx, y0 + 40 + k * 8, cz], i * 3); const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), sp = 14 + Math.random() * 10; vel.push([Math.sin(b) * Math.cos(a) * sp, Math.cos(b) * sp, Math.sin(b) * Math.sin(a) * sp]); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: C, size: 2.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); const pts = new THREE.Points(g, m); grp.add(pts);
    const m2 = new THREE.PointsMaterial({ color: 0xffe9a8, size: 1.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); const pts2 = new THREE.Points(g, m2); grp.add(pts2);
    const t0 = performance.now();
    const passo = () => { const t = (performance.now() - t0) / 1000; if (t > 4) { sc.remove(grp); g.dispose(); m.dispose(); m2.dispose(); col3.geometry.dispose(); col3.material.dispose(); return; }
      const dt = 1 / 60; for (let i = 0; i < N; i++) { const v = vel[i]; v[1] -= 9 * dt; v[0] *= .985; v[2] *= .985; pos[i * 3] += v[0] * dt; pos[i * 3 + 1] += v[1] * dt; pos[i * 3 + 2] += v[2] * dt; } g.attributes.position.needsUpdate = true;
      m.opacity = m2.opacity = Math.max(0, 1 - t / 3.2); col3.material.opacity = .45 * Math.max(0, 1 - t / 4); col3.scale.x = col3.scale.z = 1 + Math.sin(t * 6) * .08; requestAnimationFrame(passo); };
    requestAnimationFrame(passo);
  } catch(e){}
}

/* a card da condivide: un'immagine 1080×1350 co' o colore de o paese, pronta pe' Facebook, Instagram e WhatsApp */
function cardImmagine(T, prima, p, tot, nome){
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), col = colore(p);
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, col); g.addColorStop(.55, '#17201f'); g.addColorStop(1, '#0d1110'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // raggi
  c.save(); c.translate(W / 2, 470); c.globalAlpha = .12; c.fillStyle = '#fff'; for (let i = 0; i < 18; i++) { c.rotate(Math.PI / 9); c.beginPath(); c.moveTo(0, 0); c.lineTo(-60, -900); c.lineTo(60, -900); c.closePath(); c.fill(); } c.restore();
  // nocchie che piovono
  const nocchia = (x, y, r, a) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = '#7a3e16'; c.beginPath(); c.ellipse(0, r * .15, r * .85, r, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#a5592a'; c.beginPath(); c.ellipse(-r * .25, 0, r * .35, r * .6, -.3, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e9d3a8'; c.beginPath(); c.ellipse(0, -r * .85, r * .7, r * .28, 0, 0, Math.PI * 2); c.fill(); c.restore(); };
  let sd = 7; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 16; i++) nocchia(40 + rnd() * (W - 80), 30 + rnd() * 200, 18 + rnd() * 24, rnd() * 6); for (let i = 0; i < 10; i++) { const sx = i % 2 ? W - 45 - rnd() * 25 : 45 + rnd() * 25; nocchia(sx, 320 + rnd() * 980, 16 + rnd() * 14, rnd() * 6); }
  const txt = (t, y, font, fill, sh) => { c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; if (sh) { c.fillStyle = 'rgba(0,0,0,.45)'; c.fillText(t, W / 2, y + 6); } c.fillStyle = fill; c.fillText(t, W / 2, y); };
  const adatta = (t, max, size, peso) => { let s = size; c.font = `${peso} ${s}px Figtree, system-ui, sans-serif`; while (c.measureText(t).width > max && s > 30) { s -= 4; c.font = `${peso} ${s}px Figtree, system-ui, sans-serif`; } return c.font; };
  txt('🚩 ' + corto(p).toUpperCase(), 330, '900 64px Figtree, system-ui, sans-serif', '#fff', true);
  const molti = / e altri \d+$/.test(nome), q = molti ? (+nome.match(/ e altri (\d+)$/)[1] + 1) : 1;
  txt(molti ? q + ' TERRENI' : 'TERRENO', 470, '900 150px Figtree, system-ui, sans-serif', '#fff', true);
  txt(molti ? 'PRESI!' : 'PRESO!', 620, '900 150px Figtree, system-ui, sans-serif', '#fff', true);
  // riquadro
  c.fillStyle = 'rgba(14,18,16,.82)'; c.strokeStyle = col; c.lineWidth = 8; c.beginPath(); c.roundRect(90, 730, W - 180, 330, 40); c.fill(); c.stroke();
  txt(nome, 810, adatta(nome, W - 260, 64, 800), '#f3e7cb');
  txt(prima ? `L'avemo fregato a ${corto(prima)}` : 'Era libero: mo\' è nostro', 900, adatta('x', W, 46, 700), prima ? colore(prima) : '#d9cfb6');
  txt(`${corto(p)} mo' tiene ${tot} terren${tot === 1 ? 'o' : 'i'}`, 985, '800 48px Figtree, system-ui, sans-serif', col);
  txt('A GUERRA DE I TERRENI', 1150, '900 44px Figtree, system-ui, sans-serif', '#e2b765');
  txt('Venite a difenderlo · grandtuscia.netlify.app', 1225, '700 36px Figtree, system-ui, sans-serif', '#cfd6cc');
  txt('Il Trono di Nocchie · Tuscia Games', 1285, '600 30px Figtree, system-ui, sans-serif', '#8f9a90');
  return new Promise(r => cv.toBlob(b => r(b), 'image/jpeg', .9));
}
async function condividiCard(T, prima, p, tot, nome){
  const url = 'https://grandtuscia.netlify.app/?utm_source=condividi&utm_campaign=presa';
  const testo = `🚩 Ho preso o ${nome} pe' ${corto(p)}!${prima ? ` L'avemo fregato a ${corto(prima)}.` : ''} Venite a difenderlo:`;
  ev('terra_condivisa', T.id);
  try {
    const blob = await cardImmagine(T, prima, p, tot, nome); const file = new File([blob], 'terreno-preso.jpg', { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: testo + ' ' + url, title: 'Terreno preso!' }); return; }
    if (navigator.share) { await navigator.share({ text: testo, url }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'terreno-preso.jpg'; document.body.appendChild(a); a.click(); a.remove();
    try { await navigator.clipboard.writeText(testo + ' ' + url); } catch(e){}
    msg('Card scaricata!', 'Pubblicala co\' o testo che t\'ho copiato', 3);
  } catch(e){ if (e && e.name === 'AbortError') return; try { await navigator.clipboard.writeText(testo + ' ' + url); msg('Copiato!', 'Incollalo ne o gruppo de o paese', 2); } catch(x){} }
}
function festa(T, prima, p, quanti, sottotitolo){
  if (!T) return; try { const tot0 = +(ls.get('tg-presi') || 0) + (quanti || 1); ls.set('tg-presi', String(tot0)); dispatchEvent(new CustomEvent('tg-presa', { detail: { quanti: quanti || 1, tot: tot0 } })); } catch(e){}
  const col = colore(p), nome = quanti > 1 ? `${breve(T.nome)} e altri ${quanti - 1}` : breve(T.nome);
  versione++; try { aggiornaCartelli(); } catch(e){}
  try { navigator.vibrate && navigator.vibrate([70, 50, 70, 50, 180]); } catch(e){}
  fanfara(); fuochi(T, col);
  let tot = 0; for (const X of TERRE) if (padrone(X.id) === p || X.id === T.id) tot++;
  if (!document.getElementById('trFestaCss')) { const st = document.createElement('style'); st.id = 'trFestaCss'; st.textContent = `
#trFesta{position:fixed;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + 104px);z-index:95;display:flex;justify-content:center;pointer-events:none;font-family:Figtree,"Segoe UI",system-ui,sans-serif;color:#fff}
#trFesta .fl{display:none;position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,var(--c) 0,transparent 70%);animation:trFl 1.1s ease-out forwards;opacity:0}
#trFesta .bx{position:relative;display:flex;align-items:center;gap:8px;text-align:left;padding:7px 14px;border-radius:999px;background:rgba(14,18,16,.82);border:2px solid var(--c);box-shadow:0 2px 10px rgba(0,0,0,.3);animation:trIn .55s cubic-bezier(.2,1.6,.4,1) both;max-width:88vw}
#trFesta .k{display:none;font:900 13px/1 Figtree,sans-serif;letter-spacing:.24em;color:var(--c);text-transform:uppercase}
#trFesta h2{margin:0;font:900 16px/1.2 Figtree,sans-serif;white-space:nowrap}
#trFesta .n{display:none}
#trFesta .s{margin-top:6px;font:700 14px/1.3 Figtree,sans-serif;color:#d9cfb6}
#trFesta .s b{color:var(--c)}
#trFesta button{margin-top:12px;all:unset;display:inline-block;margin-top:12px;padding:9px 16px;border-radius:999px;background:var(--c);color:#fff;font:800 14px Figtree,sans-serif;cursor:pointer;box-shadow:0 3px 0 rgba(0,0,0,.35)}
#trFesta i.nc{position:fixed;top:-40px;font-style:normal;font-size:26px;animation:trNc linear forwards;pointer-events:none}
#trFesta.via .bx{animation:trVia .35s ease-in forwards}
@keyframes trFl{0%{opacity:0}15%{opacity:.7}100%{opacity:0}}
@keyframes trIn{0%{transform:scale(.2) rotate(-8deg);opacity:0}100%{transform:scale(1) rotate(0);opacity:1}}
@keyframes trPulse{50%{transform:scale(1.08)}}
@keyframes trNc{to{transform:translateY(110vh) rotate(var(--r))}}
@keyframes trVia{to{opacity:0;transform:scale(1.04)}}`; document.head.appendChild(st); }
  const old = document.getElementById('trFesta'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'trFesta'; d.style.setProperty('--c', col);
  d.innerHTML = `<div class="fl"></div><div class="bx"><div class="k">🚩 ${corto(p)}</div><h2>🚩 ${quanti > 1 ? 'Hai conquistato ' + quanti + ' terreni!' : 'Hai conquistato un terreno!'}</h2><div class="n">${nome}</div></div>`;
  for (let i = 0; i < 34; i++) { const n = document.createElement('i'); n.className = 'nc'; n.textContent = T.frutto === 'c' ? '🌰' : (i % 5 ? '🌰' : '✨'); n.style.left = Math.random() * 100 + 'vw'; n.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; n.style.animationDelay = (Math.random() * .6) + 's'; n.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); d.appendChild(n); }
  document.body.appendChild(d);
  let chiuso = false; const chiudi = () => { if (chiuso) return; chiuso = true; d.classList.add('via'); setTimeout(() => d.remove(), 360); };
  setTimeout(chiudi, 3200);   // nun se tocca gnente: o gioco va avanti sotto
  ev('terra_festa', T.id, tot, { a: prima });
}
/* ---------- il blocco sotto la minimappa: solo quando sei dentro o vicino a un terreno ---------- */
let box = null;
function ui(){
  if (box) return;
  const st = document.createElement('style'); st.textContent = `
#trBox{position:fixed;z-index:30;right:10px;width:min(196px,52vw);padding:5px 8px 6px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(16,22,21,.82);color:#f3e7cb;font:700 11px/1.3 Figtree,"Segoe UI",system-ui,sans-serif;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);cursor:pointer}
#trBox .n{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:800}
#trBox .r{display:flex;justify-content:space-between;gap:6px;white-space:nowrap;margin-top:2px}#trBox .r i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px}
#trBox .b{height:4px;border-radius:2px;background:rgba(255,255,255,.14);margin-top:4px;overflow:hidden}#trBox .b i{display:block;height:100%;width:0;transition:width .4s}
#trBox .m{margin-top:3px;color:#c9bfa8;font-weight:600}
body:not(.playing) #trBox,body:has(#mapOv:not([hidden])) #trBox,body:has(#pmOv:not([hidden])) #trBox,body:has(#trOv:not([hidden])) #trBox{display:none!important}`;
  document.head.appendChild(st);
  box = document.createElement('div'); box.id = 'trBox'; box.style.display = 'none'; box.onclick = () => aggiorna().then(pannello);
  document.body.appendChild(box);
}
function aggiornaBox(){
  ui();
  if (!document.body.classList.contains('playing')) { box.style.display = 'none'; return; }
  let c; try { c = TG.debug.car; } catch(e){ return; } if (!c) return;
  const dentro = terraIn(c.x, c.z), T = dentro || vicina(c.x, c.z, 60);
  if (!T) { box.style.display = 'none'; const pr = $('primi'); if (pr) pr.style.visibility = ''; return; }
  const m = TG.debug.mini || $('mini'); if (m) { const r = m.getBoundingClientRect(); box.style.top = (r.bottom + 6) + 'px'; box.style.right = Math.max(10, innerWidth - r.right) + 'px'; } else box.style.top = 'calc(232px + env(safe-area-inset-top,0px))';
  const p = paese(), l = righe(T.id), pad = l[0] && l[0].punti > 0 ? l[0] : null, mio = punti(T.id, p) + (daMandare[T.id] || 0);
  const altro = pad && pad.paese !== p ? pad : (l.find(x => x.paese !== p) || null);
  box.style.display = 'block'; box.style.borderColor = pad ? colore(pad.paese) : 'rgba(255,255,255,.3)';
  const riga = (pp, n) => `<span><i style="background:${colore(pp)}"></i>${pp === p ? '<b>' : ''}${corto(pp)} ${n}${pp === p ? '</b>' : ''}</span>`;
  const consiglio = (T.id === battaglia ? '⚔ vale doppio · ' : '') + (!acceso(T.id) ? (pad ? 'spento oggi · de ' + corto(pad.paese) : 'spento oggi') : !dentro ? '🔥 entra e raccoi' : (!pad ? 'raccoi: è libero' : pad.paese === p ? 'è vostro' : `ne mancano ${Math.ceil((altro.punti - mio + 1) / (T.id === battaglia ? 2 : 1))}`));
  box.innerHTML = `<div class="n">🌰 ${breve(T.nome)} · <span style="color:#c9bfa8;font-weight:600">${consiglio}</span></div><div class="r">${p ? riga(p, mio) : ''}${altro ? riga(altro.paese, altro.punti) : '<span>nessuno</span>'}</div>`;
  // il compito iniziale («Raccogli 10 nocciole») dice la stessa cosa: quando c'è il blocco, il compito si toglie
  const pr = $('primi'); if (pr) pr.style.visibility = 'hidden';
}

/* ---------- cartelli sopra i terreni ---------- */
const cartelli = {};
function cartello(T){
  const p = padrone(T.id), testo = (p ? corto(p) : 'Libero') + ' · ' + costo(T.id) + ' 🌰', col = colore(p);
  const k = testo + col + (T.id === battaglia ? 'b' : ''); const old = cartelli[T.id];
  if (old && old.k === k) return;
  if (old) { try { TG.debug.scene.remove(old.s); old.s.material.map.dispose(); } catch(e){} }
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c = cv.getContext('2d');
  c.fillStyle = 'rgba(16,22,21,.82)'; c.beginPath(); c.roundRect(6, 6, 500, 116, 28); c.fill();
  c.fillStyle = col; c.beginPath(); c.roundRect(6, 6, 30, 116, [28, 0, 0, 28]); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = T.id === battaglia ? '#ff8a3c' : '#f3e7cb'; c.font = '700 30px Figtree, system-ui, sans-serif'; c.fillText((T.id === battaglia ? '⚔ VALE DOPPIO · ' : '') + breve(T.nome).slice(0, 30), 270, 40);
  c.fillStyle = p ? col : '#c9bfa8'; c.font = '800 46px Figtree, system-ui, sans-serif'; c.fillText(testo.slice(0, 24), 270, 88);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  s.scale.set(22, 5.5, 1); let y = 0; try { y = TG.debug.world.ground(T.x, T.z); } catch(e){}
  s.position.set(T.x, y + 30, T.z); s.renderOrder = 3;
  TG.debug.scene.add(s); cartelli[T.id] = { s, k };
}
function nascondiVicini(){ let c; try { c = TG.debug.car; } catch(e){ return; } if (!c) return;
  for (const T of TERRE) { const k = cartelli[T.id], d = Math.hypot(c.x - T.x, c.z - T.z); if (k) k.s.visible = d > T.rad + 60 && d < 800; }
  // tanti terreni: quelli lontani non si disegnano (piante, cartello de legno, nome, ingressi)
  try { for (const o of TG.debug.campi()) { const cp = o.campo, d = Math.hypot(c.x - cp.cx, c.z - cp.cz) - cp.rad, v = d < 650; if (cp.g) cp.g.visible = v; if (o.g) o.g.visible = d < 450; if (o.label) o.label.visible = d < 450; if (cp.patch) for (const h of cp.patch) h.visible = d < 350; } } catch(e){}
}
let vCart = -1;
function aggiornaCartelli(){ if (vCart === versione || !window.THREE) return; vCart = versione; for (const T of TERRE) try { cartello(T); } catch(e){} try { costruisciFari(); } catch(e){} }


/* ---------- I CAMPI DA PRENDE SE VEDONO DA LONTANO: sopra ogni campo acceso una colonna de luce (arancione se è libero o de
   l'altri, co' o colore vostro se è vostro, rossa e più alta pe' a battaglia) e o bordo de o campo acceso che brilla pe' terra. ---------- */
let fariGrp = null, fariVer = -1; const fari = {};
function coloreFaro(T){ const p = padrone(T.id), mio = paese(); if (fariSet().att.has(T.id)) return '#ff3b2f'; if (bersaglio() === T.id) return '#ff6a00'; if (derby.has(T.id)) return p ? colore(p) : '#ff6a00'; if (T.id === battaglia) return '#ff3b2f'; if (p && p === mio) return colore(p); return '#ff6a00'; }
// 2.0: colonne solo sopra o terreno scelto (arancione) e sopra i vostri sotto attacco (rossa), i 6 più vicini
function bersaglio(){ try { return TG.Semplice && TG.Semplice.bersaglio ? TG.Semplice.bersaglio() : null; } catch(e){ return null; } }
let fsCache = null, fsT = 0;
function fariSet(){
  if (fsCache && Date.now() - fsT < 1500) return fsCache;
  const p = paese(), b = bersaglio(), all = new Set(), att = new Set(); let c = { x: 0, z: 0 }; try { c = TG.debug.car; } catch(e){}
  if (b) all.add(b);
  if (p) TERRE.filter(T => { const pd = padrone(T.id); return punti(T.id, p) > 0 && pd !== p; }).sort((u, v) => Math.hypot(u.x - c.x, u.z - c.z) - Math.hypot(v.x - c.x, v.z - c.z)).slice(0, 6).forEach(T => { all.add(T.id); att.add(T.id); });
  fsCache = { all, att }; fsT = Date.now(); return fsCache;
}
function costruisciFari(){
  if (!window.THREE) return; let sc, E; try { sc = TG.debug.scene; E = TG.debug.world; } catch(e){ return; } if (!sc || !E) return;
  if (!fariGrp) { fariGrp = new THREE.Group(); sc.add(fariGrp); }
  const FS = fariSet().all; for (const id in fari) if (!FS.has(id)) { fariGrp.remove(fari[id].g); fari[id].g.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); delete fari[id]; }
  for (const T of TERRE) { if (!FS.has(T.id)) continue; const col = new THREE.Color(coloreFaro(T)), alto = fariSet().att.has(T.id) ? 230 : 180;
    let f = fari[T.id];
    if (!f) { const g = new THREE.Group(), y0 = E.ground(T.x, T.z);
      const raggio = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.5, alto, 10, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      raggio.position.set(T.x, y0 + alto / 2, T.z); g.add(raggio);
      // il bordo che brilla
      let bordo = null; const P = T.o && T.o.campo && T.o.campo.P;
      if (P && P.length > 2) { const pos = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * 1.2, nz = dx / L * 1.2, n = Math.max(1, Math.round(L / 8));
          for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, x0 = a[0] + dx * t0, z0 = a[1] + dz * t0, x1 = a[0] + dx * t1, z1 = a[1] + dz * t1, h0 = E.ground(x0, z0) + .35, h1 = E.ground(x1, z1) + .35;
            pos.push(x0 - nx, h0, z0 - nz, x0 + nx, h0, z0 + nz, x1 + nx, h1, z1 + nz, x0 - nx, h0, z0 - nz, x1 + nx, h1, z1 + nz, x1 - nx, h1, z1 - nz); } }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        bordo = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide, fog: false })); g.add(bordo); }
      fariGrp.add(g); f = fari[T.id] = { g, raggio, bordo, T };
    }
    f.raggio.material.color.copy(col); if (f.bordo) f.bordo.material.color.copy(col);
  }
}
function pulsaFari(){
  requestAnimationFrame(pulsaFari); if (!fariGrp) return;
  const t = performance.now() / 1000; let c; try { c = TG.debug.car; } catch(e){}
  for (const id in fari) { const f = fari[id], d = c ? Math.hypot(f.T.x - c.x, f.T.z - c.z) : 0;
    f.raggio.material.opacity = (id === battaglia ? .88 : .78) + Math.sin(t * 2.4 + f.T.x) * .1;
    f.raggio.visible = d > f.T.rad * .6;   // dentro o campo a colonna nun serve
    const w = 1 + Math.min(4, d / 400); f.raggio.scale.set(w, 1, w);   // più larga da lontano, così se vede
    if (f.bordo) { f.bordo.visible = d < 1400; f.bordo.material.opacity = .6 + Math.sin(t * 3) * .25; } }
}

/* ---------- pannello: tutti i terreni ---------- */
let pan = null;
function pannello(){
  if (!pan) {
    pan = document.createElement('div'); pan.id = 'trOv'; pan.hidden = true;
    const st = document.createElement('style'); st.textContent = `
#trOv{position:fixed;inset:0;z-index:96;background:rgba(10,14,12,.86);display:flex;align-items:center;justify-content:center;padding:14px;font-family:Figtree,"Segoe UI",system-ui,sans-serif;color:#f3e7cb}#trOv[hidden]{display:none}
#trOv .c{width:min(460px,100%);max-height:100%;overflow:auto;background:#17201f;border:1px solid rgba(242,199,78,.5);border-radius:18px;padding:14px}
#trOv h2{margin:0 0 2px;font-size:20px;display:flex;justify-content:space-between}#trOv h2 button{all:unset;cursor:pointer;font-size:24px;padding:0 6px}
#trOv p{margin:0 0 10px;color:#c9bfa8;font-size:13px}
#trOv .row{display:grid;grid-template-columns:12px 1fr auto;gap:10px;align-items:center;padding:8px;border-radius:10px;cursor:pointer}#trOv .row:hover{background:rgba(255,255,255,.06)}
#trOv .row i{width:12px;height:12px;border-radius:50%}#trOv .row b{display:block;font-size:14px}#trOv .row small{color:#9aa39c;font-size:12px}#trOv .row em{font-style:normal;color:#e2b765;font:600 12px ui-monospace,monospace}`;
    document.head.appendChild(st); document.body.appendChild(pan);
    pan.addEventListener('click', e => { if (e.target === pan) pan.hidden = true; });
  }
  let c = { x: 0, z: 0 }; try { c = TG.debug.car; } catch(e){}
  const S = SF(), tot = {}, dt = {}; for (const T of TERRE) { const p = padrone(T.id); if (p && derby.has(T.id)) dt[p] = (dt[p] || 0) + 1; if (p) tot[p] = (tot[p] || 0) + 1; }
  const testa = Object.entries(tot).sort((a, b) => b[1] - a[1]).map(([p, n]) => `<b style="color:${colore(p)}">${corto(p)} ${n}</b>`).join(' · ') || 'Ancora tutti liberi';
  const lista = TERRE.map(T => ({ T, d: Math.hypot(T.x - c.x, T.z - c.z), l: righe(T.id) })).sort((a, b) => (b.T.id === battaglia) - (a.T.id === battaglia) || (derby.has(b.T.id) - derby.has(a.T.id)) * (S && S.p.includes(paese()) ? 1 : -1) || a.d - b.d);
  pan.innerHTML = `<div class="c"><h2>🌰 I terreni <button aria-label="Chiudi">×</button></h2>` + (S ? `<p><b>⚔ Derby: <span style="color:${colore(S.p[0])}">${S.nome(S.p[0])} ${dt[S.p[0]] || 0}</span> – <span style="color:${colore(S.p[1])}">${dt[S.p[1]] || 0} ${S.nome(S.p[1])}</span></b> · ${S.fineTesto()}</p>` : '') + `<p>Raccoji e nocchie, poi compra i terreni: costa quanto l'ha pagato chi o tiene, più 10. I vostri li rinforzate pe' falli costà de più. Domenica o Trono va a chi ne tiene de più. ${testa}</p>`
    + lista.slice(0, 30).map(({ T, d, l }) => `<div class="row" data-t="${T.id}"><i style="background:${colore(l[0] && l[0].paese)}"></i><div><b>${T.id === battaglia || derby.has(T.id) ? "⚔ " : ""}${breve(T.nome)}${derby.has(T.id) ? ' · derby' : ''}${T.id === battaglia ? " · vale doppio" : ""}</b><small>${l.length ? l.slice(0, 2).map(r => corto(r.paese) + ' ' + r.punti).join(' · ') : 'libero'}</small></div><em>${d < 950 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km'}</em></div>`).join('') + '</div>';
  pan.querySelector('h2 button').onclick = () => { pan.hidden = true; };
  pan.querySelectorAll('.row').forEach(r => r.onclick = () => { const T = TERRE.find(x => x.id === r.dataset.t); pan.hidden = true; try { const m = document.querySelector('#mapOv [data-close]'); m && m.click(); TG.debug.setDest({ x: T.x, z: T.z, name: breve(T.nome) }); msg('Segui a freccia: ' + breve(T.nome)); } catch(e){} ev('terra_vai', T.id); });
  pan.hidden = false; ev('terre_aperte', '');
}
function bottone(){
  const q = $('mapQuick'); if (!q || q.querySelector('[data-q="terre"]')) return;
  const b = document.createElement('button'); b.dataset.q = 'terre'; b.innerHTML = '<i style="background:#f2b134"></i><span>🌰 Terreni</span>';
  b.onclick = e => { e.stopPropagation(); aggiorna().then(pannello); };
  q.insertBefore(b, q.firstChild);
}

/* ---------- al rientro: v'hanno fregato un terreno? ---------- */
function controllaPerse(){
  const p = paese(); if (!p || !caricato) return;
  let prima = {}; try { prima = JSON.parse(ls.get('tg-terre-mie') || '{}'); } catch(e){}
  const ora = {}; for (const T of TERRE) if (padrone(T.id) === p) ora[T.id] = 1;
  const perse = Object.keys(prima).filter(id => !ora[id] && padrone(id) && !casa(id));   // o lunedì i terreni tornano a casa: quello nun è «fregato»
  ls.set('tg-terre-mie', JSON.stringify(ora));
  if (!perse.length) return;
  const T = TERRE.find(x => x.id === perse[0]); if (!T) return;
  const chi = padrone(T.id);
  const via = () => setTimeout(() => { msg(`🌰 ${corto(chi)} v'ha fregato ${T.nome.charAt(0).toLowerCase() + T.nome.slice(1)}`, `Segui a freccia e ripijatelo${perse.length > 1 ? ` (e n'avete persi altri ${perse.length - 1})` : ''}`, 7); try { TG.debug.setDest({ x: T.x, z: T.z, name: 'Ripijate ' + breve(T.nome) }); } catch(e){} ev('terre_perse', T.id, perse.length); }, 5000);
  if (document.body.classList.contains('playing')) via(); else new MutationObserver((x, o) => { if (document.body.classList.contains('playing')) { o.disconnect(); via(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

/* ---------- minimappa: i terreni colorati ---------- */
let mc = null;
function mini(){
  requestAnimationFrame(mini);
  const m = $('mini'), mo = $('mapOv');
  if (!m || !document.body.classList.contains('playing') || (mo && !mo.hidden)) { if (mc) mc.style.display = 'none'; return; }
  const r = m.getBoundingClientRect(); if (!r.width) return;
  if (!mc) { mc = document.createElement('canvas'); mc.setAttribute('style', 'position:fixed;pointer-events:none;border-radius:50%;z-index:11'); mc.width = mc.height = 168; document.body.appendChild(mc); }
  Object.assign(mc.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  let d; try { d = TG.debug.car; } catch(e){ return; } if (!d) return;
  const c = mc.getContext('2d'), W = 168, a = W / 2, s = a / 820, rot = -Math.atan2(Math.cos(d.yaw), Math.sin(d.yaw)) - Math.PI / 2;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, W); c.beginPath(); c.arc(a, a, a - 1, 0, Math.PI * 2); c.clip();
  c.translate(a, a); c.rotate(rot); c.scale(s, s);
  for (const T of TERRE) { const dx = T.x - d.x, dz = T.z - d.z; if (Math.hypot(dx, dz) > 1000) continue; const p = padrone(T.id);
    const on = acceso(T.id); c.beginPath(); c.arc(dx, dz, on ? Math.max(T.rad, 7 / s) : Math.max(T.rad * .5, 4 / s), 0, Math.PI * 2); c.fillStyle = colore(p); c.globalAlpha = on ? (p ? .6 : .35) : (p ? .25 : .08); c.fill(); c.globalAlpha = 1; if (p === paese() || bersaglio() === T.id) { c.lineWidth = 3 / s; c.strokeStyle = bersaglio() === T.id ? '#ff8a3c' : '#f2c74e'; c.stroke(); } }
}

// per la mappa: di chi è il terreno, quanto costa
function descrivi(id){
  const p = paese(), pd = padrone(id), c = costo(id), cass = (TG.Cassone && TG.Cassone.n) || 0;
  const b = pp => `<b style="color:${colore(pp)}">${corto(pp)}</b>`;
  const F = freno(), tu = (cass >= c ? `Ce l'hai: o cassone ne tiene ${cass}.` : `Te ne mancano ${c - cass} (ne hai ${cass}).`) + (F.k > 1 && pd !== p ? ` (${corto(p)} tiene già ${F.n} terreni: costa ×${F.k.toFixed(1).replace('.', ',')})` : '');
  if (!pd) return `Terreno libero! Costa ${c} nocchie. ${tu}`;
  if (casa(id)) return pd === p ? `🏠 Terreno de casa vostra. Rinforzalo pe' fallo costà de più (e conta pe' o Trono).` : `🏠 Terreno de casa de ${b(pd)}. Pe' compràllo ne servono ${c}. ${tu}`;
  if (pd === p) return `Sto terreno è nostro: l'avemo pagato ${prezzo(id)}. Rinforzalo: più ce metti, più costa a l'altri.`;
  return `Sto terreno è de ${b(pd)}: l'ha pagato ${prezzo(id)}. Pe' compràllo ne servono ${c}. ${tu}`;
}
const azione = id => ({ nostro: '🛡 Vai a rinforzà', libero: '💰 Vai a compràllo', conteso: '💰 Vai a compràllo', loro: '💰 Vai a compràllo' })[stato(id)];
const etichetta = id => { const st = stato(id), pd = padrone(id); return (casa(id) ? '🏠 ' : '') + (st === 'nostro' ? (casa(id) ? 'Casa nostra' : 'Nostro') : st === 'libero' ? 'Libero' : 'De ' + corto(pd)) + ' · costa ' + costo(id); };

/* ---------- IL PREMIO DE I GIOCHI: ogni partita a un gioco vicino ai terreni vince o terreno più vicino pe' o paese tuo,
   co' l'oro ne vince 5. Si legge dal ritorno ne o mondo (?da=<gioco>&esito=…&med=…); una volta sola pe' partita. ---------- */
let RITORNO = null; try { RITORNO = new URLSearchParams(location.search); } catch(e){}   // letto subito: o mondo poi pulisce l'indirizzo
async function premioGioco(){
  const q = RITORNO; if (!q) return;
  const da = q.get('da'), esito = q.get('esito'); if (!da || !esito) return;
  const chiave = 'tg-premio-' + da + '-' + (q.get('t') || '') + '-' + (q.get('med') || '');
  if (ls.get(chiave)) return;
  const p = paese(), d = dev();
  let A = null; try { A = (TG.debug.acts || []).find(a => a.id === da); } catch(e){}
  if (!A || !TG.Cassone) { if ((premioGioco.n = (premioGioco.n || 0) + 1) < 40) setTimeout(premioGioco, 1500); return; }
  ls.set(chiave, '1');
  // SFIDA AL FANTASMA: o premio o decide o server (una volta sola pe' partita)
  const sf = q.get('sf');
  if (sf) {
    let r = null; try { r = await rpc('tg_sfida_ritira', { p_dev: d, p_token: sf }); } catch(e){}
    ev('sfida_ritirata', da, r && r.premio || 0, { vinto: !!(r && r.vinto) });
    if (!r || !r.ok) return;
    const chi = r.f_paese && r.f_paese !== 'contadino' ? 'o fantasma de ' + corto(r.f_paese) : 'O Contadino';
    const dai = () => setTimeout(() => { const k = TG.Cassone.aggiungi(r.premio, true); msg(r.vinto ? `👻 Hai battuto ${chi}! +${k} 🌰` : `👻 +${k} 🌰 pe' a sfida`, r.vinto ? 'Mo\' vai a comprà: terreni o un mezzo novo' : 'Batti o fantasma e ne pij 300', 5); }, 1800);
    if (document.body.classList.contains('playing')) dai(); else new MutationObserver((x, o) => { if (document.body.classList.contains('playing')) { o.disconnect(); dai(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return;
  }
  const med = q.get('med'), bonus = ({ oro: 120, argento: 90, bronzo: 70 })[med] || (esito === 'ok' ? 50 : 25);   // 2.1: i giochi pagano bene (anche oltre o cassone)
  const via = () => setTimeout(() => { const k = TG.Cassone ? TG.Cassone.aggiungi(bonus, true) : 0; msg(`🎮 +${k} nocchie ne o cassone`, (med ? ({ oro: '🥇 ', argento: '🥈 ', bronzo: '🥉 ' })[med] || '' : '') + 'Mo\' vai a comprà: terreni o un mezzo novo', 4.5); }, 1800);
  const preso = false;
  if (document.body.classList.contains('playing')) via(); else new MutationObserver((x, o) => { if (document.body.classList.contains('playing')) { o.disconnect(); via(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  ev('terre_premio', da, bonus, { med: q.get('med') || null, preso });
}
TG.Terre = { _festa: (...a) => festa(...a), colore, padrone, righe, terraIn, aggiorna, pannello, descrivi, puntoGuerra, mio: id => punti(id, paese()) + (daMandare[id] || 0), acceso, accesi: () => accesi, battaglia: () => battaglia, _card: cardImmagine, lista: () => TERRE, sfida: SF, derby: inDerby, stato, deposita, compra: deposita, costo, prezzo, casa, riconquista, alMassimo, TETTO, manutenzione, blocco, ritiraAffitti, situazione, azione, etichetta, paeseMio: paese, SOGLIA, _dbg: () => ({ classifica, locali, daMandare }) };
// per i moduli che usavano le zone (presenza: colore del paese)
TG.Zone = TG.Zone || { colore, squadra: false };
function avvia(){
  if (!TG.debug || !TG.debug.campi || !TG.Profile || !TG.Contadino) return setTimeout(avvia, 1000);
  TERRE = costruisci(); if (TERRE.length < 2) return setTimeout(avvia, 1500);
  apriTutti(); aggancia(); calcolaAccesi(); setInterval(calcolaAccesi, 60000);
  aggiorna().then(controllaPerse).then(premioGioco); setInterval(aggiorna, 60000);
  setInterval(() => { aggiornaBox(); aggiornaCartelli(); nascondiVicini(); bottone(); }, 700);
  setInterval(invia, 5000); setInterval(pagaAffitti, 8000); addEventListener('pagehide', pagaAffitti); setTimeout(ritiraAffitti, 4000); setInterval(ritiraAffitti, 60000); addEventListener('pagehide', invia); requestAnimationFrame(pulsaFari);
  requestAnimationFrame(mini);
}
if (document.readyState === 'complete') setTimeout(avvia, 1500); else addEventListener('load', () => setTimeout(avvia, 1500));
})();
