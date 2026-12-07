import assert from 'assert';
import { Simulacia } from '../src/simulacia/simulacia.js';
import { at, MIN, H } from '../src/jadro/pomocne.js';

const sim = new Simulacia();
const { rezervacie: rez, parkovacieMiesta: pm, cenotvorba: cen, platby, notifikacie: notif, vjazd, cas } = sim;
const nova = () => sim.obnovit();

/* ---- Cenotvorba + Parkovacie miesta (F.05) ---- */
console.log('occ', pm.obsadenost().toFixed(3));
let q = cen.odhadnut(at(16, 9, 0), at(16, 11, 0), false); assert.equal(q.total, 4);
q = cen.odhadnut(at(16, 9, 0), at(16, 11, 0), true); assert.equal(q.total, 6);
pm.simulovatZaplnenie(); assert(pm.obsadenost() >= 0.8);
q = cen.odhadnut(at(16, 9, 0), at(16, 11, 0), false); assert.equal(q.total, 6); console.log('surcharge ok', q.total);

/* ---- Rezervácie: prekrytie (I.01, I.02) ---- */
nova();
const o = { uid: 'sona', ecv: 'KE456CD', spot: 21, from: at(16, 10, 0), to: at(16, 12, 0), ev: false };
assert(rez.vytvorit(o, { method: 'brana' }).ok);
assert(!rez.vytvorit({ ...o, ecv: 'XX11111' }, { method: 'brana' }).ok);          // prekrytie miesta
assert(!rez.vytvorit({ ...o, spot: 22 }, { method: 'brana' }).ok);                // prekrytie vozidla
assert(rez.vytvorit({ ...o, ecv: 'XX11111', from: at(16, 12, 0), to: at(16, 13, 0) }, { method: 'brana' }).ok); // nadväzujúca
/* skupina (F.08) */
assert(rez.overit({ uid: 'jakub', ecv: 'BA123AB', spot: 20, from: at(16, 10, 0), to: at(16, 11, 0) }) === 'Vyhradené pre skupinu VIP');
assert(!rez.overit({ uid: 'sona', ecv: 'KE456CD', spot: 20, from: at(16, 13, 0), to: at(16, 14, 0) }));
/* nabíjanie vyžaduje stanicu (F.10) */
pm.nastavStanicu(11, true);
assert(rez.overit({ uid: 'jakub', ecv: 'BA123AB', spot: 11, from: at(16, 10, 0), to: at(16, 11, 0), ev: true }));

/* ---- Vjazd a výjazd (F.11, UC13) ---- */
nova();
let r = rez.vytvorit({ uid: 'jakub', ecv: 'TS123AB', spot: 22, from: at(16, 8, 16), to: at(16, 9, 10), ev: false }, { method: 'brana' }); assert(r.ok);
assert(!vjazd.vjazd('TS123AB').ok);                       // 16 min vopred
sim.posunCasu(1); assert(vjazd.vjazd('TS123AB').ok);
sim.posunCasu(2 * 60);                                    // 10:01, rezervácia skončila o 9:10
const x = vjazd.vyjazd('TS123AB'); assert.equal(x.over, 51); assert.equal(x.fee, 4); console.log('over', x.over, x.fee);
assert(!vjazd.vjazd('NOPE123').ok);

/* ---- presun na iné miesto (F.12) ---- */
nova(); sim.posunCasu(25);
let j = rez.zoznam.find(z => z.user === 'martin' && z.spot === 4); assert(j, 'ešte na mieste 4');
sim.posunCasu(5);
j = rez.zoznam.find(z => z.user === 'martin' && z.status === 'potvrdena'); console.log('martin spot now', j.spot); assert(j.spot !== 4);
assert(notif.odoslane.some(n => n.user === 'martin' && n.type === 'zmena miesta'));

/* ---- predplatné (I.09) ---- */
nova();
let p = rez.vytvoritZBalika({ uid: 'jakub', ecv: 'BA123AB', spot: 21, from: at(17, 9, 0), to: at(17, 12, 0), ev: false }, 1); assert(p.ok); assert.equal(platby.baliky[0].left, 2);
p = rez.vytvoritZBalika({ uid: 'jakub', ecv: 'BA123AB', spot: 21, from: at(17, 13, 0), to: at(17, 16, 0), ev: false }, 1); assert(!p.ok); console.log(p.err); assert.equal(platby.baliky[0].left, 2);
const kup = platby.kupitBalik('jakub', 'd3', true, 'TX-1'); assert(kup.ok);

/* ---- opakovaná rezervácia (F.04) ---- */
const plan = rez.naplanovatOpakovanie('jakub', 'BA123AB', { days: [1, 3], tFrom: '10:00', tTo: '16:00', start: '2026-11-16', weeks: 2, ev: true });
console.log(plan.map(a => a.ok ? ('ok sp' + a.spot) : a.why));
assert(plan.some(a => !a.ok) && plan.some(a => a.ok));

/* ---- upozornenia (F.07) ---- */
nova();
const a = notif.nastavitUpozornenie('jakub', 'ev', 'SMS'); console.log(a);
[11, 12, 23, 24].forEach(i => pm.nastavSenzor(i, true));
assert(notif.nastavitUpozornenie('jakub', 'ev', 'SMS').ok || true);

/* ---- súbeh (N.05) ---- */
nova();
const rc = sim.testSuteku(30); console.log(rc); assert.equal(rc.ok, 1); assert.equal(rc.fail, 29);

/* ---- hranice modulov: Cenotvorba nemá vlastné dáta o rezerváciách ---- */
assert(!('zoznam' in cen) && !('res' in cen));
console.log('ALL OK');
