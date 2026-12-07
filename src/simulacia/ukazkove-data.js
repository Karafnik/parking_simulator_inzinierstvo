import { MIN, at } from '../jadro/pomocne.js';
import { NABIJACIE } from '../moduly/parkovacie-miesta.js';

/**
 * Ukážkové dáta na začiatku simulácie (pondelok 16. 11. 2026, 8:00).
 * Zapisujú sa priamo do dátových objektov jednotlivých modulov, ako testovacia fixtúra.
 */
export function naplnit(sim) {
  const { cas, sekvencia, zaznam, parkovacieMiesta: pm, rezervacie, vjazd, platby } = sim;
  const sp = id => pm.miesta[id - 1];
  const pridaj = (spot, ecv, from, to, obsadene, uid) => {
    const id = sekvencia.dalsie();
    rezervacie.zoznam.push({ id, spot, ecv, user: uid || null, from, to, status: obsadene ? 'aktivna' : 'potvrdena', price: 0, occ: 0, ev: sp(spot).ev, paid: 'brana', hist: [] });
    if (obsadene) { sp(spot).sensor = true; sp(spot).sensorT = cas.teraz - 20 * MIN; vjazd.vJazde.push({ ecv, resId: id, t: cas.teraz - 30 * MIN }); }
  };
  [1, 2, 3, 5, 6, 7, 8, 9, 10, 13, 14, 16, 17].forEach((s, i) => pridaj(s, 'ZA' + (100 + i) + 'XX', at(16, 7, 30), at(16, 12 + (i % 4) * 2, 0), true));
  pridaj(4, 'BA999ZZ', at(16, 7, 40), at(16, 8, 30), true);          // dlhšie stojaci, uvoľní až po konci rezervácie
  pridaj(15, 'TT321AA', at(16, 7, 45), at(16, 15, 0), false);
  pridaj(18, 'PO777BB', at(16, 7, 50), at(16, 13, 0), false);
  rezervacie.zoznam.push({ id: sekvencia.dalsie(), spot: 4, ecv: 'NR789EF', user: 'martin', from: at(16, 8, 40), to: at(16, 12, 0), status: 'potvrdena', price: 8, occ: 0.71, ev: false, paid: 'brana', hist: [] });
  NABIJACIE.forEach((s, i) => rezervacie.zoznam.push({ id: sekvencia.dalsie(), spot: s, ecv: 'EV' + (500 + i) + 'ZZ', user: null, from: at(18, 10, 0), to: at(18, 18, 0), status: 'potvrdena', price: 0, occ: 0, ev: true, paid: 'brana', hist: [] }));
  sp(20).reserved = { group: 'VIP', from: at(16, 0, 0), to: at(23, 0, 0) };
  sp(19).reserved = { group: 'zamestnanci', from: at(16, 0, 0), to: at(23, 0, 0) };
  platby.baliky.push({ id: 1, user: 'jakub', type: 'h10', unit: 'h', orig: 10, left: 5, from: at(1, 0, 0), to: at(31, 23, 59) });
  zaznam.zapis('Systém', 'Simulácia spustená. Garáž má 24 miest, 4 majú nabíjaciu stanicu.');
}
