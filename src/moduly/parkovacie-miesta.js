import { prekryva } from '../jadro/pomocne.js';

/**
 * MODUL: Parkovacie miesta (DNR kap. 8, služba „Služba parkovacích miest“)
 * Dátové objekty: Parkovacia garáž, Parkovacie miesto, Nabíjacia stanica, Vyhradenie miesta,
 *                 Zmena dostupnosti miesta, Údaj senzora.
 *   (v simulácii sú stav stanice, údaj senzora a vyhradenie polia objektu miesta)
 * Číta od: Používatelia a skupiny (skupina používateľa, UC11).
 * Poskytuje: Notifikácie (zmena stavu miesta, udalosť), Cenotvorba (obsadenosť),
 *            Rezervácie (dostupnosť miesta, UC1/UC2/UC3).
 * Opačný smer (Rezervácie → Parkovacie miesta): stav „rezervované“ a obsadenosť sa počítajú
 * z rezervácií. V DNR tento tok v tabuľke chýba, v kóde je to pripojRezervacie().
 */
export const VELKE = [1, 2, 3, 13, 14, 15];
export const NABIJACIE = [11, 12, 23, 24];

export class ParkovacieMiesta {
  constructor({ cas, zaznam, pouzivatelia }) {
    this.cas = cas; this.zaznam = zaznam; this.pouzivatelia = pouzivatelia;
    this.rez = null; this.odberatelia = [];
    this.reset();
  }
  reset() {
    this.miesta = [];
    for (let i = 1; i <= 24; i++) {
      const col = (i - 1) % 12;
      this.miesta.push({ id: i, row: i <= 12 ? 0 : 1, col, large: VELKE.includes(i), ev: NABIJACIE.includes(i),
        distExit: 5 + col * 3, nearLift: col >= 4 && col <= 7,
        available: true, reserved: null, sensor: false, sensorT: null, chargerOut: false });
    }
  }
  /** Zdroj rezervácií: { rezervaciaNaMieste(id, t), existujePrekryvanie(id, od, do) }. */
  pripojRezervacie(zdroj) { this.rez = zdroj; }
  /** Odber udalostí o zmene miesta: fn(druh), druh = 'senzor' | 'stanica' | 'dostupnost' | 'vyhradenie' | 'obsadenost'. */
  odoberajZmeny(fn) { this.odberatelia.push(fn); }
  oznamitZmenu(druh) { this.odberatelia.forEach(fn => fn(druh)); }

  /* ---- stav miest a obsadenosť ---- */
  stav(sp) {
    if (!sp.available) return 'off';
    if (sp.sensor) return 'occ';
    if (this.rez.rezervaciaNaMieste(sp.id, this.cas.teraz)) return 'res';
    return 'free';
  }
  obsadenost(t) {
    t = t == null ? this.cas.teraz : t;
    const n = this.miesta.filter(sp => sp.available && (sp.sensor || this.rez.rezervaciaNaMieste(sp.id, t))).length;
    return n / this.miesta.length;
  }
  stavStanice(sp) { return sp.chargerOut ? 'out' : (sp.sensor ? 'busy' : 'free'); }
  opis(sp) {
    return [sp.large ? 'veľké' : 'štandardné', sp.distExit + ' m od východu', sp.nearLift ? 'pri výťahu' : 'ďaleko od výťahu', sp.ev ? 's nabíjacou stanicou' : 'bez nabíjania'].join(', ');
  }

  /* ---- UC1: vyhľadanie voľných miest (F.01) ---- */
  skontrolovat(sp, from, to, u, o) {
    o = o || {};
    if (!sp.available) return 'Miesto je nedostupné';
    if (o.ev && !sp.ev) return 'Miesto nemá nabíjaciu stanicu';
    if (o.ev && sp.chargerOut) return 'Nabíjacia stanica je mimo prevádzky';
    if (o.large && !sp.large) return 'Miesto nie je veľké';
    if (sp.reserved && prekryva(from, to, sp.reserved.from, sp.reserved.to) && (!u || sp.reserved.group !== u.group)) return 'Vyhradené pre skupinu ' + sp.reserved.group;
    if (this.rez.existujePrekryvanie(sp.id, from, to)) return 'Miesto má v tom čase inú rezerváciu';
    const now = this.cas.teraz;
    if (from <= now && now < to && sp.sensor) return 'Senzor hlási miesto ako obsadené';
    return null;
  }
  vyhladat(p, u) {
    return this.miesta.filter(sp => !this.skontrolovat(sp, p.from, p.to, u, p) &&
      (!p.exit || sp.distExit <= 17) && (!p.lift || sp.nearLift));
  }
  /** Je miesto práve teraz voľné a vhodného typu? Používa Notifikácie (F.07). */
  jeVolneTeraz(sp, typ, u) {
    const now = this.cas.teraz;
    if (!sp.available || sp.sensor || this.rez.rezervaciaNaMieste(sp.id, now)) return false;
    if (sp.reserved && sp.reserved.from <= now && now < sp.reserved.to && (!u || sp.reserved.group !== u.group)) return false;
    return typ === 'ev' ? sp.ev && !sp.chargerOut : sp.large;
  }

  /* ---- UC14, UC15: údaje zo zariadení ---- */
  /** opt.zapis=false: bez záznamu do denníka. opt.udalost: druh udalosti (false = bez udalosti). */
  nastavSenzor(id, obsadene, opt) {
    opt = opt || {};
    const sp = this.miesta[id - 1]; sp.sensor = obsadene; sp.sensorT = this.cas.teraz;
    if (opt.zapis !== false) this.zaznam.zapis('Senzor', 'Miesto ' + id + ': ' + (obsadene ? 'obsadené' : 'voľné') + ' (údaj zo senzora).');
    if (opt.udalost !== false) this.oznamitZmenu(opt.udalost || 'senzor');
  }
  nastavStanicu(id, mimoPrevadzky) {
    this.miesta[id - 1].chargerOut = mimoPrevadzky;
    this.zaznam.zapis('Senzor', 'Nabíjacia stanica pri mieste ' + id + ': ' + (mimoPrevadzky ? 'mimo prevádzky' : 'v prevádzke') + '.');
    this.oznamitZmenu('stanica');
  }

  /* ---- UC10, UC11: správa miest ---- */
  nastavDostupnost(id, dostupne) {
    this.miesta[id - 1].available = dostupne;
    this.zaznam.zapis('Audit', 'Správca zmenil dostupnosť miesta ' + id + ': ' + (dostupne ? 'dostupné' : 'nedostupné') + '. Existujúce rezervácie ostávajú nezmenené.');
    this.oznamitZmenu('dostupnost');
  }
  vyhradit(ids, group, from, to) {
    if (!(from < to)) return { ok: false, err: 'Začiatok musí predchádzať koncu' };
    const bad = ids.filter(i => !(i >= 1 && i <= 24));
    if (!ids.length || bad.length) return { ok: false, err: 'Zadaj čísla miest 1 až 24, oddelené čiarkou' };
    ids.forEach(i => { this.miesta[i - 1].reserved = { group, from, to }; });
    this.zaznam.zapis('Audit', 'Správca vyhradil miesta ' + ids.join(', ') + ' pre skupinu ' + group + '. Existujúce rezervácie ostávajú nezmenené.');
    return { ok: true };
  }
  zrusitVyhradenie(id) {
    this.miesta[id - 1].reserved = null;
    this.zaznam.zapis('Audit', 'Správca zrušil vyhradenie miesta ' + id + '.');
    this.oznamitZmenu('vyhradenie');
  }

  /** Nástroj simulácie: zaplní garáž senzormi približne nad 80 %. */
  simulovatZaplnenie() {
    this.miesta.filter(sp => sp.available && !sp.sensor && !this.rez.rezervaciaNaMieste(sp.id, this.cas.teraz) && !sp.reserved)
      .forEach(sp => { if (this.obsadenost() < 0.85) { sp.sensor = true; sp.sensorT = this.cas.teraz; } });
    this.zaznam.zapis('Senzor', 'Garáž zaplnená, obsadenosť ' + Math.round(this.obsadenost() * 100) + ' %.');
  }
}
