import { MIN, DAY, prekryva, eur } from '../jadro/pomocne.js';

/**
 * MODUL: Rezervácie (DNR kap. 8, služba „Rezervačná služba“)
 * Dátové objekty: Rezervácia, Opakovaná rezervácia.
 * Číta od: Parkovacie miesta (dostupnosť miesta, UC1/UC2/UC3), Cenotvorba (odhadovaná cena, UC5),
 *          Platby a predplatné (potvrdenie úhrady, UC20), Používatelia a skupiny.
 * Používa aj Notifikácie (potvrdenie rezervácie, oznámenie o inom mieste).
 * Poskytuje: Vjazd a výjazd (platná rezervácia, UC12) a Parkovacie miesta (obsadenie miesta rezerváciou).
 */
export const PRIJAZD_SKORO = 15 * MIN; // vjazd najskôr 15 min pred začiatkom (F.11)

export class Rezervacie {
  constructor({ cas, zaznam, sekvencia, pouzivatelia, parkovacieMiesta, cenotvorba, platby, notifikacie }) {
    Object.assign(this, { cas, zaznam, sekvencia, pouzivatelia, pm: parkovacieMiesta, cenotvorba, platby, notifikacie });
    this.reset();
  }
  reset() { this.zoznam = []; }
  static platna(r) { return r.status === 'potvrdena' || r.status === 'aktivna'; }
  najst(id) { return this.zoznam.find(r => r.id === id); }

  /* ---- čo od Rezervácií potrebujú Parkovacie miesta ---- */
  rezervaciaNaMieste(spotId, t) { return this.zoznam.find(r => r.spot === spotId && Rezervacie.platna(r) && r.from <= t && t < r.to); }
  existujePrekryvanie(spotId, from, to) { return this.zoznam.some(r => r.spot === spotId && Rezervacie.platna(r) && prekryva(from, to, r.from, r.to)); }
  maVozidloRezervaciu(ecv, from, to) { return this.zoznam.some(r => Rezervacie.platna(r) && r.ecv === ecv && prekryva(from, to, r.from, r.to)); }

  /* ---- UC2, UC8: vytvorenie rezervácie (F.02, I.01, I.02, I.04, I.05, I.07, I.08) ---- */
  overit(o) {
    const u = this.pouzivatelia.najst(o.uid), sp = this.pm.miesta[o.spot - 1];
    if (!sp) return 'Neznáme miesto';
    if (!(o.from < o.to)) return 'Začiatok musí predchádzať koncu rezervácie (I.04)';
    if (o.from < this.cas.teraz) return 'Rezerváciu nemožno vytvoriť do minulosti';
    if (!/^[A-Z0-9]{5,8}$/.test(o.ecv)) return 'Zadaj EČV bez medzier (5 až 8 znakov)';
    const why = this.pm.skontrolovat(sp, o.from, o.to, u, { ev: o.ev });
    if (why) return why;
    if (this.maVozidloRezervaciu(o.ecv, o.from, o.to)) return 'Vozidlo ' + o.ecv + ' už má v tom čase inú rezerváciu (I.02)';
    return null;
  }
  vytvorit(o, platba) {
    const err = this.overit(o);                   // znovu pri zápise, aby súbeh nevytvoril dve rezervácie
    if (err) return { ok: false, err };
    const q = this.cenotvorba.odhadnut(o.from, o.to, o.ev);
    const r = { id: this.sekvencia.dalsie(), spot: o.spot, ecv: o.ecv, user: o.uid, from: o.from, to: o.to, status: 'potvrdena',
      price: q.total, occ: q.occ, ev: !!o.ev, paid: platba.method, hist: [] };
    this.zoznam.push(r);
    this.platby.zaznamenatUhraduRezervacie({ resId: r.id, suma: q.total, sposob: platba.method, txn: platba.txn });
    this.zaznam.zapis('Systém', 'Rezervácia č. ' + r.id + ': miesto ' + o.spot + ', ' + o.ecv + ', cena ' + eur(q.total) + ' (obsadenosť ' + Math.round(q.occ * 100) + ' %).');
    this.notifikacie.odoslat(o.uid, 'potvrdenie rezervácie', 'Rezervácia č. ' + r.id + ' potvrdená, miesto ' + o.spot + '.', 'push');
    return { ok: true, res: r };
  }
  /** UC16 v UC2: úhrada rezervácie z predplateného balíka (I.09). */
  vytvoritZBalika(o, balikId) {
    const e1 = this.overit(o); if (e1) return { ok: false, err: e1 };
    const { balik, chyba } = this.platby.overitBalik(o.uid, balikId, o.from, o.to);
    if (chyba) return { ok: false, err: chyba };
    const res = this.vytvorit(o, { method: 'balik' });
    if (!res.ok) return res;
    this.platby.cerpat(balik, res.res.id, o.from, o.to);
    return res;
  }

  /* ---- UC3: automatický výber miesta (F.03) ---- */
  automatickyVybrat(p, u, vynechat) {
    const c = this.pm.vyhladat({ from: p.from, to: p.to, large: p.large, ev: p.ev }, u).filter(sp => sp.id !== vynechat);
    let best = null, bs = -1;
    c.forEach(sp => {
      const sc = (p.exit && sp.distExit <= 17 ? 1 : 0) + (p.lift && sp.nearLift ? 1 : 0) + (p.evNear && sp.ev ? 1 : 0)
        - (sp.ev && !p.ev && !p.evNear ? 0.4 : 0) - (sp.large && !p.large ? 0.2 : 0); // vzácne miesta až naposledy
      if (sc > bs) { bs = sc; best = sp; }
    });
    return best;
  }

  /* ---- UC4: opakovaná rezervácia (F.04, I.03) ---- */
  naplanovatOpakovanie(uid, ecv, p) {
    const u = this.pouzivatelia.najst(uid), out = [], start = new Date(p.start + 'T00:00:00').getTime();
    const [fh, fm] = p.tFrom.split(':').map(Number), [th, tm] = p.tTo.split(':').map(Number);
    for (let i = 0; i < p.weeks * 7; i++) {
      const d = new Date(start + i * DAY);
      if (!p.days.includes(d.getDay())) continue;
      const from = new Date(d.getFullYear(), d.getMonth(), d.getDate(), fh, fm).getTime();
      const to = new Date(d.getFullYear(), d.getMonth(), d.getDate(), th, tm).getTime();
      const o = { uid, ecv, from, to, ev: p.ev, spot: 0 };
      if (!(from < to)) { out.push({ from, to, ok: false, why: 'Začiatok nepredchádza koncu' }); continue; }
      if (from < this.cas.teraz) { out.push({ from, to, ok: false, why: 'Výskyt je v minulosti' }); continue; }
      if (this.maVozidloRezervaciu(ecv, from, to)) { out.push({ from, to, ok: false, why: 'Vozidlo už má v tom čase rezerváciu' }); continue; }
      const sp = this.automatickyVybrat({ from, to, ev: p.ev }, u);
      if (!sp) { out.push({ from, to, ok: false, why: p.ev ? 'Žiadne voľné miesto s nabíjaním' : 'Žiadne voľné miesto' }); continue; }
      o.spot = sp.id; out.push({ from, to, ok: true, spot: sp.id, price: this.cenotvorba.odhadnut(from, to, p.ev).total, o });
    }
    return out;
  }

  /* ---- čo od Rezervácií potrebuje Vjazd a výjazd (UC12, F.11) ---- */
  najstPreVjazd(ecv) {
    const now = this.cas.teraz;
    const res = this.zoznam.find(x => x.ecv === ecv && x.status === 'potvrdena' && x.from - PRIJAZD_SKORO <= now && now < x.to);
    if (res) return { res, priskoro: false };
    const skoro = this.zoznam.find(x => x.ecv === ecv && x.status === 'potvrdena' && x.from - PRIJAZD_SKORO > now && now < x.to);
    return { res: null, priskoro: !!skoro };
  }
  aktivovat(r) { r.status = 'aktivna'; }
  ukoncit(r) { if (r.status === 'aktivna') r.status = 'ukoncena'; }

  /* ---- UC19: ukončenie rezervácie a presun na iné miesto (F.12) ---- */
  aktualizovat() {
    const now = this.cas.teraz;
    this.zoznam.filter(r => Rezervacie.platna(r) && r.to <= now).forEach(r => {
      r.status = 'ukoncena';
      this.zaznam.zapis('Systém', 'Rezervácia č. ' + r.id + ' (' + r.ecv + ') ukončená, miesto ' + r.spot + ' je uvoľnené pre ďalšie rezervácie.');
    });
    this.zoznam.filter(r => r.status === 'potvrdena' && r.from - PRIJAZD_SKORO <= now && now < r.to).forEach(r => {
      const sp = this.pm.miesta[r.spot - 1];
      const legit = this.zoznam.some(x => x !== r && x.spot === r.spot && x.status === 'aktivna' && x.from <= now && now < x.to);
      if (sp.sensor && !legit) this._presunut(r);
    });
  }
  _presunut(r) {
    const u = r.user ? this.pouzivatelia.najst(r.user) : null;
    const old = this.pm.miesta[r.spot - 1];
    const alt = this.automatickyVybrat({ from: r.from, to: r.to, ev: r.ev, large: false }, u, r.spot);
    if (!alt) { this.zaznam.zapis('Systém', 'Rezervácia č. ' + r.id + ': miesto ' + r.spot + ' je obsadené a náhradné miesto sa nenašlo.'); return; }
    r.hist.push(r.spot); r.spot = alt.id;
    this.zaznam.zapis('Systém', 'Miesto ' + old.id + ' ostalo obsadené, rezervácia č. ' + r.id + ' presunutá na miesto ' + alt.id + '.');
    this.notifikacie.odoslat(r.user, 'zmena miesta', 'Miesto ' + old.id + ' je ešte obsadené. Nové miesto: ' + alt.id + '.', 'push');
  }
}
