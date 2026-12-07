import { MIN, H, DAY, r2, eur } from '../jadro/pomocne.js';
import { Simulacia } from '../simulacia/simulacia.js';
import { Rezervacie } from '../moduly/rezervacie.js';
import { TYPY_BALIKOV } from '../moduly/platby-a-predplatne.js';

/* ===== Používateľské rozhranie: používa služby jednotlivých modulov z DNR ===== */
const sim = new Simulacia();
const { cas, zaznam, pouzivatelia: pouz, parkovacieMiesta: pm, cenotvorba: cen, rezervacie: rez, platby, notifikacie: notif, vjazd } = sim;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const fmt = t => new Date(t).toLocaleString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const toLocal = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const fromLocal = v => v ? new Date(v).getTime() : NaN;
const STATE_TXT = { free: 'voľné', res: 'rezervované', occ: 'obsadené', off: 'nedostupné' };
let sel = 1, chosen = null, found = [], tab = 'find', filter = 'Všetko', rpPlan = null;
const curUser = () => pouz.najst(pouz.prihlaseny);

function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', 3600); }
function gate(amount, purpose) {
  return new Promise(res => {
    $('gateP').textContent = 'Účel platby: ' + purpose; $('gateAmt').textContent = eur(amount);
    $('gate').classList.add('on'); $('gateOk').focus();
    const done = ok => { $('gate').classList.remove('on'); $('gateOk').onclick = $('gateNo').onclick = null; res(ok); };
    $('gateOk').onclick = () => done(true); $('gateNo').onclick = () => done(false);
  });
}

function renderMap() {
  const rows = [[], []];
  pm.miesta.forEach(sp => rows[sp.row].push(sp));
  const cell = sp => {
    const st = pm.stav(sp), r = rez.zoznam.find(x => x.spot === sp.id && Rezervacie.platna(x) && x.from <= cas.teraz && cas.teraz < x.to);
    const tags = (sp.large ? '<i>L</i>' : '') + (sp.ev ? '<i>' + (sp.chargerOut ? 'EV!' : 'EV') + '</i>' : '');
    const lock = sp.reserved && sp.reserved.to > cas.teraz ? '<span class="lock">' + (sp.reserved.group === 'VIP' ? 'V' : 'Z') + '</span>' : '';
    const plate = st === 'occ' || st === 'res' ? (r ? r.ecv : '') : '';
    return '<button class="spot s-' + st + (sel === sp.id ? ' sel' : '') + '" data-spot="' + sp.id + '" aria-label="Miesto ' + sp.id + ', ' + STATE_TXT[st] + '">' +
      lock + '<span class="n">' + sp.id + '</span><span class="tags">' + tags + '</span><span class="plate">' + esc(plate || STATE_TXT[st]) + '</span></button>';
  };
  $('map').innerHTML = rows[0].map(cell).join('') +
    '<div class="lane"><b>Vjazd ▶</b><span>výťah pri miestach 5 až 8 a 17 až 20</span><b>◀ Výjazd</b></div>' + rows[1].map(cell).join('');
  $('map').querySelectorAll('.spot').forEach(b => b.onclick = () => { sel = +b.dataset.spot; renderMap(); renderDetail(); });
  const o = pm.obsadenost();
  $('occPct').textContent = Math.round(o * 100) + ' %';
  $('occFill').style.width = Math.round(o * 100) + '%';
  $('occBar').classList.toggle('hot', o >= cen.pravidlo.thr);
}
function renderDetail() {
  const sp = pm.miesta[sel - 1], st = pm.stav(sp);
  const next = rez.zoznam.filter(r => r.spot === sp.id && Rezervacie.platna(r) && r.to > cas.teraz).sort((a, b) => a.from - b.from).slice(0, 3);
  const ch = sp.ev ? ' Nabíjacia stanica: <strong>' + { free: 'voľná', busy: 'obsadená', out: 'mimo prevádzky' }[pm.stavStanice(sp)] + '</strong>.' : '';
  $('detail').innerHTML =
    '<div class="row" style="justify-content:space-between"><h3>Miesto ' + sp.id + ' <span class="pill ' + { free: 'ok', res: 'wait', occ: 'bad', off: 'off' }[st] + '">' + STATE_TXT[st] + '</span></h3>' +
    '<span class="muted">Senzor: ' + (sp.sensor ? 'obsadené' : 'voľné') + (sp.sensorT ? ' (údaj z ' + fmt(sp.sensorT) + ')' : ', bez údaja') + '</span></div>' +
    '<p style="margin:4px 0">' + esc(pm.opis(sp)) + '.' + ch + (sp.reserved ? ' Vyhradené pre skupinu <strong>' + sp.reserved.group + '</strong> do ' + fmt(sp.reserved.to) + '.' : '') + '</p>' +
    (next.length ? '<div class="muted">Rezervácie: ' + next.map(r => esc(r.ecv) + ' ' + fmt(r.from) + ' až ' + fmt(r.to)).join(' · ') + '</div>' : '<div class="muted">Žiadne ďalšie rezervácie.</div>') +
    '<div class="row" style="margin-top:8px"><button id="dSensor">Senzor: ' + (sp.sensor ? 'miesto sa uvoľnilo' : 'auto zaparkovalo') + '</button>' +
    '<button id="dPick" class="primary">Vybrať na rezerváciu</button></div>';
  $('dSensor').onclick = () => { pm.nastavSenzor(sp.id, !sp.sensor); refresh(); };
  $('dPick').onclick = () => { chosen = sp.id; showTab('find'); showForm(); };
}
const pillRes = r => ({ potvrdena: '<span class="pill wait">potvrdená</span>', aktivna: '<span class="pill ok">vozidlo v garáži</span>', ukoncena: '<span class="pill off">ukončená</span>' }[r.status]);
function renderLists() {
  const u = curUser();
  $('userInfo').innerHTML = 'EČV <span class="mono">' + u.ecv + '</span> · skupina: ' + (u.group || 'bez skupiny') + ' · notifikácie: push, SMS';
  const mine = rez.zoznam.filter(r => r.user === u.id).sort((a, b) => b.from - a.from);
  $('myRes').innerHTML = mine.length ? mine.map(r => '<div class="item"><div class="main"><strong>Miesto ' + r.spot + '</strong> <span class="mono">' + esc(r.ecv) + '</span> ' + pillRes(r) +
    '<div class="muted">' + fmt(r.from) + ' až ' + fmt(r.to) + ' · ' + eur(r.price) + (r.paid === 'balik' ? ' z balíka' : '') + (r.occ ? ' · obsadenosť pri potvrdení ' + Math.round(r.occ * 100) + ' %' : '') + (r.hist.length ? ' · presunutá z miesta ' + r.hist.join(', ') : '') + '</div></div></div>').join('') + '<p class="muted">Potvrdenú rezerváciu nemožno zrušiť ani zmeniť, ukončí sa uplynutím času (FW.06).</p>' : '<p class="muted">Zatiaľ nemáš žiadnu rezerváciu.</p>';
  const nf = notif.odoslane.filter(n => n.user === u.id);
  $('myNotif').innerHTML = nf.length ? nf.map(n => '<div class="item"><div class="main"><span class="pill ok">' + n.channel.toUpperCase() + '</span> <strong>' + n.type + '</strong><div>' + esc(n.text) + '</div></div><span class="muted mono">' + fmt(n.t) + '</span></div>').join('') : '<p class="muted">Zatiaľ žiadne notifikácie.</p>';
  const pk = platby.baliky.filter(p => p.user === u.id);
  $('myPkg').innerHTML = pk.length ? pk.map(p => '<div class="item"><div class="main"><strong>' + TYPY_BALIKOV[p.type].name + '</strong><div class="muted">platí ' + new Date(p.from).toLocaleDateString('sk-SK') + ' až ' + new Date(p.to).toLocaleDateString('sk-SK') + '</div></div><div><strong class="mono">' + p.left + ' / ' + p.orig + (p.unit === 'd' ? ' dní' : ' h') + '</strong></div></div>').join('') : '<p class="muted">Nemáš žiadny predplatený balík.</p>';
  const al = notif.nastavenia.filter(a => a.user === u.id);
  $('alList').innerHTML = al.length ? al.map(a => '<div class="item"><div class="main">' + (a.type === 'ev' ? 'Miesto s nabíjaním' : 'Veľké miesto') + ' · ' + a.channel + '</div>' + (a.active ? '<span class="pill wait">čaká</span>' : '<span class="pill ok">odoslané ' + fmt(a.firedAt) + '</span>') + '</div>').join('') : '<p class="muted">Nemáš nastavené žiadne upozornenie.</p>';
  $('payMethod').innerHTML = '<option value="brana">Platobná brána</option>' + pk.map(p => '<option value="' + p.id + '">Z balíka: ' + TYPY_BALIKOV[p.type].name + ' (zostáva ' + p.left + (p.unit === 'd' ? ' d' : ' h') + ')</option>').join('');
  $('grList').innerHTML = pm.miesta.filter(sp => sp.reserved).map(sp => '<div class="item"><div class="main">Miesto <strong>' + sp.id + '</strong> pre skupinu <strong>' + sp.reserved.group + '</strong><div class="muted">' + fmt(sp.reserved.from) + ' až ' + fmt(sp.reserved.to) + '</div></div><button data-clr="' + sp.id + '">Zrušiť vyhradenie</button></div>').join('') || '<p class="muted">Žiadne vyhradené miesta.</p>';
  $('grList').querySelectorAll('[data-clr]').forEach(b => b.onclick = () => { pm.zrusitVyhradenie(+b.dataset.clr); refresh(); });
  $('chargers').innerHTML = pm.miesta.filter(sp => sp.ev).map(sp => '<div class="item"><div class="main">Miesto ' + sp.id + ': <span class="pill ' + { free: 'ok', busy: 'wait', out: 'bad' }[pm.stavStanice(sp)] + '">' + { free: 'voľná', busy: 'obsadená', out: 'mimo prevádzky' }[pm.stavStanice(sp)] + '</span></div><button data-ch="' + sp.id + '">' + (sp.chargerOut ? 'Uviesť do prevádzky' : 'Vyradiť z prevádzky') + '</button></div>').join('');
  $('chargers').querySelectorAll('[data-ch]').forEach(b => b.onclick = () => { const sp = pm.miesta[+b.dataset.ch - 1]; pm.nastavStanicu(sp.id, !sp.chargerOut); refresh(); });
  $('inside').innerHTML = vjazd.vJazde.length ? vjazd.vJazde.map(v => { const r = rez.zoznam.find(x => x.id === v.resId); return '<div class="item"><div class="main"><span class="mono">' + esc(v.ecv) + '</span> · miesto ' + r.spot + '<div class="muted">rezervácia do ' + fmt(r.to) + ', vstup ' + fmt(v.t) + '</div></div><button data-use="' + esc(v.ecv) + '">Použiť EČV</button></div>'; }).join('') : '<p class="muted">V garáži nie je žiadne vozidlo.</p>';
  $('inside').querySelectorAll('[data-use]').forEach(b => b.onclick = () => { $('camEcv').value = b.dataset.use; });
  $('ecvs').innerHTML = rez.zoznam.filter(r => r.user).map(r => '<option value="' + r.ecv + '">').join('');
}
function renderLog() {
  const tags = ['Všetko', 'Prejazd', 'Platba', 'Notifikácia', 'Senzor', 'Audit', 'Systém'];
  $('chips').innerHTML = tags.map(t => '<button aria-pressed="' + (t === filter) + '" data-f="' + t + '">' + t + '</button>').join('');
  $('chips').querySelectorAll('button').forEach(b => b.onclick = () => { filter = b.dataset.f; renderLog(); });
  $('log').innerHTML = zaznam.zaznamy.filter(l => filter === 'Všetko' || l.tag === filter).slice(0, 80).map(l => '<div><span class="t">' + fmt(l.t) + '</span><span><strong>' + l.tag + '</strong></span><span>' + esc(l.text) + '</span></div>').join('');
}
function refresh() {
  $('clock').textContent = fmt(cas.teraz);
  renderMap(); renderDetail(); renderLists(); renderLog();
  $('armIn').classList.remove('fault'); $('armOut').classList.remove('fault');
}
/* ===== Akcie ===== */
function showTab(t) {
  tab = t;
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== t);
}
const params = () => ({ from: fromLocal($('sFrom').value), to: fromLocal($('sTo').value), large: $('sLarge').checked, exit: $('sExit').checked, lift: $('sLift').checked, ev: $('sEv').checked });
function renderResults(msg) {
  const el = $('results');
  if (!found.length) { el.innerHTML = '<p class="err">' + (msg || 'Žiadne voľné miesto nespĺňa zadané kritériá.') + '</p>'; return; }
  const p = params(), q = cen.odhadnut(p.from, p.to, p.ev);
  el.innerHTML = (msg ? '<p class="okmsg">' + msg + '</p>' : '') + '<div class="muted">Nájdených miest: ' + found.length + ' · odhad ' + eur(q.total) + ' za ' + q.hours.toLocaleString('sk-SK') + ' h</div>' +
    found.map(sp => '<div class="item"><div class="main"><strong>Miesto ' + sp.id + '</strong><div class="muted">' + esc(pm.opis(sp)) + '</div></div><button data-pick="' + sp.id + '">Vybrať</button></div>').join('');
  el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { chosen = +b.dataset.pick; sel = chosen; refresh(); showForm(); });
}
function doSearch() {
  const p = params();
  if (!(p.from < p.to)) { found = []; return renderResults('Začiatok musí predchádzať koncu rezervácie (I.04).'); }
  found = pm.vyhladat(p, curUser()); $('resForm').hidden = true; renderResults();
}
function doAuto() {
  const p = params();
  if (!(p.from < p.to)) { found = []; return renderResults('Začiatok musí predchádzať koncu rezervácie (I.04).'); }
  const sp = rez.automatickyVybrat({ from: p.from, to: p.to, ev: p.ev, large: p.large, exit: p.exit, lift: p.lift }, curUser());
  if (!sp) { found = []; $('resForm').hidden = true; return renderResults('Žiadne vhodné miesto nie je dostupné.'); }
  found = [sp]; chosen = sp.id; sel = sp.id; refresh(); renderResults('Systém vybral miesto ' + sp.id + ' (najviac splnených kritérií, pri rovnosti najnižšie číslo).'); showForm();
}
function showForm() {
  if (!chosen) return;
  $('resForm').hidden = false; $('chosenNo').textContent = 'č. ' + chosen;
  if (!$('rEcv').dataset.u || $('rEcv').dataset.u !== pouz.prihlaseny) { $('rEcv').value = curUser().ecv; $('rEcv').dataset.u = pouz.prihlaseny; }
  renderQuote();
}
function renderQuote() {
  if (!chosen) return;
  const p = params(), ecv = $('rEcv').value.trim().toUpperCase();
  if (!(p.from < p.to)) { $('quote').innerHTML = '<span class="err">Začiatok musí predchádzať koncu rezervácie.</span>'; $('btnReserve').disabled = true; return; }
  const q = cen.odhadnut(p.from, p.to, p.ev), err = rez.overit({ uid: pouz.prihlaseny, ecv, spot: chosen, from: p.from, to: p.to, ev: p.ev });
  $('quote').innerHTML = '<table><tr><td>Sadzba ' + eur(q.rate) + ' za hodinu' + (q.surcharge ? ' (prirážka ×' + cen.pravidlo.sur + ', obsadenosť ' + Math.round(q.occ * 100) + ' %)' : ' (obsadenosť ' + Math.round(q.occ * 100) + ' %)') + '</td><td class="mono">' + eur(q.base) + '</td></tr>' +
    (p.ev ? '<tr><td>Nabíjanie ' + eur(cen.pravidlo.ev) + ' za hodinu</td><td class="mono">' + eur(q.evc) + '</td></tr>' : '') +
    '<tr><td><strong>Odhadovaná cena (' + q.hours.toLocaleString('sk-SK') + ' h)</strong></td><td class="mono"><strong>' + eur(q.total) + '</strong></td></tr></table>' +
    '<div class="muted">Záväzná cena sa uloží pri potvrdení.</div>' + (err ? '<div class="err">' + esc(err) + '</div>' : '');
  $('btnReserve').disabled = !!err;
}
async function doReserve() {
  const p = params(), ecv = $('rEcv').value.trim().toUpperCase(), o = { uid: pouz.prihlaseny, ecv, spot: chosen, from: p.from, to: p.to, ev: p.ev };
  const err = rez.overit(o); if (err) { $('resMsg').innerHTML = '<span class="err">' + esc(err) + '</span>'; return; }
  const method = $('payMethod').value; let r;
  if (method !== 'brana') r = rez.vytvoritZBalika(o, +method);
  else {
    const q = cen.odhadnut(p.from, p.to, p.ev), txn = platby.novaTransakcia();
    if (!(await gate(q.total, 'rezervácia miesta ' + chosen))) { platby.neuspesnaPlatba(q.total, 'rezervácia', txn); $('resMsg').innerHTML = '<span class="err">Platba bola zamietnutá, rezervácia nevznikla.</span>'; refresh(); return; }
    r = rez.vytvorit(o, { method: 'brana', txn });
  }
  if (!r.ok) { $('resMsg').innerHTML = '<span class="err">' + esc(r.err) + '</span>'; refresh(); return; }
  $('resMsg').innerHTML = ''; $('resForm').hidden = true; found = []; chosen = null; $('results').innerHTML = '';
  toast('Rezervácia č. ' + r.res.id + ' potvrdená, miesto ' + r.res.spot + ', ' + eur(r.res.price)); refresh();
}
function rpRender() {
  const ok = rpPlan.filter(x => x.ok), total = r2(ok.reduce((a, x) => a + x.price, 0));
  $('rpOut').innerHTML = rpPlan.length ? rpPlan.map(x => '<div class="item"><div class="main">' + fmt(x.from) + ' až ' + new Date(x.to).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' }) + '</div>' +
    (x.ok ? '<span class="pill ok">miesto ' + x.spot + ' · ' + eur(x.price) + '</span>' : '<span class="pill bad">' + esc(x.why) + '</span>') + '</div>').join('') +
    (ok.length ? '<button class="primary" id="btnRpOk">Potvrdiť ' + ok.length + ' dostupných výskytov (' + eur(total) + ')</button>' : '') : '<p class="err">V zvolenom období nevznikol žiadny výskyt. Vyber aspoň jeden deň.</p>';
  if ($('btnRpOk')) $('btnRpOk').onclick = async () => {
    const txn = platby.novaTransakcia();
    if (!(await gate(total, 'opakované rezervácie (' + ok.length + ')'))) { platby.neuspesnaPlatba(total, 'rezervácia', txn); toast('Platba zamietnutá, nevznikla žiadna rezervácia.'); refresh(); return; }
    let made = 0, lost = 0; ok.forEach(x => { const r = rez.vytvorit(x.o, { method: 'brana', txn }); r.ok ? made++ : lost++; });
    rpPlan = null; $('rpOut').innerHTML = '<p class="okmsg">Vytvorených rezervácií: ' + made + (lost ? ', nepodarilo sa: ' + lost : '') + '.</p>'; refresh();
  };
}
function lamp(id, cls) { const a = $(id); a.className = 'arm ' + cls; if (cls === 'open') setTimeout(() => a.className = 'arm', 2200); }
const devOpts = () => ({ camFail: $('camFail').checked, rampFault: $('rampFault').checked });
function doIn() {
  const ecv = $('camEcv').value.trim().toUpperCase(), r = vjazd.vjazd(ecv, devOpts());
  refresh(); lamp('armIn', r.ok ? 'open' : (r.fault ? 'fault' : ''));
  toast(r.ok ? 'Vjazd povolený, rampa sa otvára.' : 'Vjazd zamietnutý: ' + r.why + '.');
}
async function doOut() {
  const ecv = $('camEcv').value.trim().toUpperCase(), r = vjazd.vyjazd(ecv, devOpts());
  refresh(); lamp('armOut', r.ok ? 'open' : (r.fault ? 'fault' : ''));
  if (!r.ok) return toast('Výjazd zamietnutý: ' + r.why + '.');
  toast(r.fee ? 'Rampa sa otvára. Prekročený čas ' + r.over + ' min, doplatok ' + eur(r.fee) + '.' : 'Výjazd povolený, rampa sa otvára.');
  if (r.fee) { const ok = await gate(r.fee, 'doplatok za prekročený čas (' + ecv + ')'); platby.zaplatitDoplatok(ecv, r.fee, ok, platby.novaTransakcia()); refresh(); }
}
function syncDates() {
  if (!(fromLocal($('sFrom').value) >= cas.teraz)) $('sFrom').value = toLocal(cas.teraz);
  if (!(fromLocal($('sTo').value) > fromLocal($('sFrom').value))) $('sTo').value = toLocal(fromLocal($('sFrom').value) + 2 * H);
  $('grFrom').value = toLocal(cas.teraz); $('grTo').value = toLocal(cas.teraz + 7 * DAY);
  const d = new Date(cas.teraz + DAY); $('rpStart').value = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function adv(min) { sim.posunCasu(min); syncDates(); refresh(); renderQuote(); }

function init() {
  sim.obnovit();
  $('user').innerHTML = pouz.zoznam().map(u => '<option value="' + u.id + '">' + u.name + '</option>').join('');
  $('days').innerHTML = [['Po', 1], ['Ut', 2], ['St', 3], ['Št', 4], ['Pi', 5], ['So', 6], ['Ne', 0]].map(d => '<label class="chk"><input type="checkbox" class="rpd" value="' + d[1] + '"' + (d[1] === 1 || d[1] === 3 ? ' checked' : '') + '>' + d[0] + '</label>').join('');
  $('pkgType').innerHTML = Object.entries(TYPY_BALIKOV).map(([k, t]) => '<option value="' + k + '">' + t.name + ', ' + eur(t.price) + '</option>').join('');
  $('sFrom').value = ''; syncDates();
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { showTab(b.dataset.tab); refresh(); });
  document.querySelectorAll('[data-adv]').forEach(b => b.onclick = () => adv(+b.dataset.adv));
  $('btnSetTime').onclick = () => { const t = fromLocal($('setTime').value); if (!(t > cas.teraz)) return toast('Čas ide iba dopredu.'); adv((t - cas.teraz) / MIN); };
  $('setTime').value = toLocal(cas.teraz + 2 * H);
  $('user').onchange = () => { pouz.prihlaseny = $('user').value; $('rEcv').dataset.u = ''; found = []; $('results').innerHTML = ''; $('resForm').hidden = true; chosen = null; refresh(); };
  $('btnSearch').onclick = doSearch; $('btnAuto').onclick = doAuto; $('btnReserve').onclick = doReserve;
  ['sFrom', 'sTo', 'sEv', 'rEcv'].forEach(id => $(id).addEventListener('input', renderQuote));
  $('btnRpCheck').onclick = () => {
    const days = [...document.querySelectorAll('.rpd:checked')].map(c => +c.value);
    rpPlan = rez.naplanovatOpakovanie(pouz.prihlaseny, curUser().ecv, { days, tFrom: $('rpFrom').value, tTo: $('rpTo').value, start: $('rpStart').value, weeks: Math.max(1, Math.min(8, +$('rpWeeks').value || 1)), ev: $('rpEv').checked });
    rpRender();
  };
  $('btnBuyPkg').onclick = async () => {
    const t = TYPY_BALIKOV[$('pkgType').value], txn = platby.novaTransakcia(), ok = await gate(t.price, t.name);
    const r = platby.kupitBalik(pouz.prihlaseny, $('pkgType').value, ok, txn); toast(r.ok ? 'Balík zakúpený.' : r.err); refresh();
  };
  $('btnAlert').onclick = () => { const r = notif.nastavitUpozornenie(pouz.prihlaseny, $('alType').value, $('alChan').value); toast(r.ok ? 'Upozornenie nastavené.' : r.err); refresh(); };
  $('btnAdOff').onclick = () => { pm.nastavDostupnost(+$('adSpot').value, false); refresh(); };
  $('btnAdOn').onclick = () => { pm.nastavDostupnost(+$('adSpot').value, true); refresh(); };
  $('btnGroup').onclick = () => {
    const ids = $('grSpots').value.split(/[ ,;]+/).filter(Boolean).map(Number);
    const r = pm.vyhradit(ids, $('grGroup').value, fromLocal($('grFrom').value), fromLocal($('grTo').value)); if (!r.ok) toast(r.err); refresh();
  };
  $('btnIn').onclick = doIn; $('btnOut').onclick = doOut;
  $('btnFill').onclick = () => { pm.simulovatZaplnenie(); refresh(); renderQuote(); };
  $('btnRace').onclick = () => { const r = sim.testSuteku(30); toast(r.spot ? 'Miesto ' + r.spot + ': vznikla ' + r.ok + ' rezervácia, ' + r.fail + ' žiadostí zamietnutých.' : 'Žiadne voľné miesto na test.'); refresh(); };
  $('btnReset').onclick = () => { sim.obnovit(); found = []; chosen = null; sel = 1; $('user').value = pouz.prihlaseny; $('results').innerHTML = ''; $('resForm').hidden = true; $('rpOut').innerHTML = ''; $('sFrom').value = ''; syncDates(); refresh(); toast('Simulácia obnovená.'); };
  showTab('find'); refresh();
}
init();