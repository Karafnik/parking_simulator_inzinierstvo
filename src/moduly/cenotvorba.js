import { H, r2 } from '../jadro/pomocne.js';

/**
 * MODUL: Cenotvorba (DNR kap. 8, služba „Cenová služba“)
 * Dátový objekt: Cenové pravidlo.
 * Číta od: Parkovacie miesta (obsadenosť parkoviska, UC5).
 * Poskytuje: Rezervácie (odhadovaná cena, UC5 v UC2), Vjazd a výjazd (doplatok).
 */
export const PRAVIDLO = { rate: 2, thr: 0.8, sur: 1.5, over: 4, ev: 1 }; // ilustračné hodnoty z kap. 6

export class Cenotvorba {
  constructor({ parkovacieMiesta }) {
    this.pm = parkovacieMiesta;
    this.pravidlo = PRAVIDLO;
  }
  /** UC5: odhad ceny podľa pravidla a aktuálnej obsadenosti (F.05). */
  odhadnut(from, to, ev) {
    const R = this.pravidlo, occ = this.pm.obsadenost(), hours = (to - from) / H;
    const rate = R.rate * (occ >= R.thr ? R.sur : 1);
    const base = r2(hours * rate), evc = ev ? r2(hours * R.ev) : 0;
    return { occ, hours, rate, surcharge: occ >= R.thr, base, evc, total: r2(base + evc) };
  }
  /** Doplatok za prekročený čas: sadzba za každú začatú hodinu (UC13). */
  doplatok(minutyNavyse) {
    return minutyNavyse ? Math.ceil(minutyNavyse / 60) * this.pravidlo.over : 0;
  }
}
