import { MIN, eur } from '../jadro/pomocne.js';

/**
 * MODUL: Vjazd a výjazd (DNR kap. 8, služba „Služba vjazdu a výjazdu“)
 * Dátový objekt: Prejazd.
 * Číta od: Rezervácie (platná rezervácia, UC12), Cenotvorba (doplatok, UC13), Parkovacie miesta (senzor).
 * Externé komponenty: Systém rozpoznávania EČV (kamera), Parkovacia rampa.
 */
export class VjazdAVyjazd {
  constructor({ cas, zaznam, rezervacie, parkovacieMiesta, cenotvorba }) {
    Object.assign(this, { cas, zaznam, rezervacie, pm: parkovacieMiesta, cenotvorba });
    this.reset();
  }
  reset() { this.vJazde = []; this.prejazdy = []; }

  /** UC12: overenie rezervácie podľa EČV a otvorenie rampy (F.11, I.06). */
  vjazd(ecv, o) {
    o = o || {};
    const now = this.cas.teraz;
    const pridaj = (res, result, why) => this.prejazdy.unshift({ t: now, dir: 'vjazd', ecv: ecv || '?', res, result, why });
    if (o.camFail || !ecv) { pridaj(null, 'zamietnutý', 'EČV sa nepodarilo rozpoznať'); this.zaznam.zapis('Prejazd', 'Vjazd: EČV nebolo rozpoznané, rampa sa neotvorí.'); return { ok: false, why: 'EČV nebolo rozpoznané' }; }
    if (this.vJazde.some(v => v.ecv === ecv)) { pridaj(null, 'zamietnutý', 'Vozidlo je už v garáži'); this.zaznam.zapis('Prejazd', 'Vjazd ' + ecv + ' zamietnutý: vozidlo je už v garáži.'); return { ok: false, why: 'Vozidlo je už v garáži' }; }
    const { res: r, priskoro } = this.rezervacie.najstPreVjazd(ecv);
    if (!r) {
      const why = priskoro ? 'Príchod je viac ako 15 minút pred začiatkom rezervácie' : 'Pre EČV neexistuje platná rezervácia';
      pridaj(null, 'zamietnutý', why); this.zaznam.zapis('Prejazd', 'Vjazd ' + ecv + ' zamietnutý: ' + why + '.'); return { ok: false, why };
    }
    if (o.rampFault) { this.zaznam.zapis('Prejazd', 'Vjazd ' + ecv + ': rampa nepotvrdila otvorenie, vjazd sa nezaznamenal.'); return { ok: false, why: 'Rampa nepotvrdila otvorenie', fault: true }; }
    this.rezervacie.aktivovat(r);
    this.vJazde.push({ ecv, resId: r.id, t: now });
    this.pm.nastavSenzor(r.spot, true, { zapis: false, udalost: false });
    pridaj(r.id, 'povolený', 'Platná rezervácia č. ' + r.id);
    this.zaznam.zapis('Prejazd', 'Vjazd ' + ecv + ' povolený, rezervácia č. ' + r.id + ', miesto ' + r.spot + '.');
    return { ok: true, res: r };
  }

  /** UC13: zaznamenanie výjazdu a výpočet doplatku za prekročený čas. */
  vyjazd(ecv, o) {
    o = o || {};
    const now = this.cas.teraz;
    const pridaj = (res, result, why, over, fee) => this.prejazdy.unshift({ t: now, dir: 'výjazd', ecv: ecv || '?', res, result, why, over, fee });
    if (o.camFail || !ecv) { pridaj(null, 'zamietnutý', 'EČV sa nepodarilo rozpoznať'); this.zaznam.zapis('Prejazd', 'Výjazd: EČV nebolo rozpoznané. Rampu otvorí prevádzkovateľ mimo systému.'); return { ok: false, why: 'EČV nebolo rozpoznané' }; }
    const v = this.vJazde.find(x => x.ecv === ecv);
    if (!v) { pridaj(null, 'zamietnutý', 'Vjazd vozidla sa nenašiel'); this.zaznam.zapis('Prejazd', 'Výjazd ' + ecv + ': vjazd sa nenašiel, rampu otvorí prevádzkovateľ mimo systému.'); return { ok: false, why: 'Vjazd vozidla sa nenašiel' }; }
    if (o.rampFault) { this.zaznam.zapis('Prejazd', 'Výjazd ' + ecv + ': rampa nepotvrdila otvorenie, výjazd sa nezaznamenal.'); return { ok: false, why: 'Rampa nepotvrdila otvorenie', fault: true }; }
    const r = this.rezervacie.najst(v.resId);
    const over = now > r.to ? Math.ceil((now - r.to) / MIN) : 0, fee = this.cenotvorba.doplatok(over);
    this.vJazde = this.vJazde.filter(x => x !== v);
    this.rezervacie.ukoncit(r);
    this.pm.nastavSenzor(r.spot, false, { zapis: false, udalost: false });
    pridaj(r.id, 'povolený', fee ? 'Prekročený čas ' + over + ' min' : 'Bez prekročenia', over, fee);
    this.zaznam.zapis('Prejazd', 'Výjazd ' + ecv + ' povolený' + (fee ? ', prekročený čas ' + over + ' min, doplatok ' + eur(fee) : '') + '.');
    this.pm.oznamitZmenu('obsadenost');   // Parkovacie miesta → Notifikácie: miesto sa mohlo uvoľniť (UC18)
    return { ok: true, res: r, over, fee };
  }
}
