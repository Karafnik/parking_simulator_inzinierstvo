import { H, r2, eur } from '../jadro/pomocne.js';

/**
 * MODUL: Platby a predplatné (DNR kap. 8, služba „Platobná služba“)
 * Dátové objekty: Platba, Predplatený balík, Čerpanie predplateného balíka.
 * Číta od: Používatelia a skupiny (identifikácia používateľa, UC6/UC16).
 * Poskytuje: Rezervácie (potvrdenie úhrady, UC20 v UC2).
 * Externý komponent: Platobná brána, v simulácii ju zastupuje okno „Platobná brána“ v UI.
 */
export const TYPY_BALIKOV = {
  h10: { name: 'Balík 10 hodín', unit: 'h', range: 10, months: 3, price: 18 },
  d3:  { name: 'Balík 3 dni', unit: 'd', range: 3, months: 1, price: 30 },
  m:   { name: 'Mesačné predplatné (40 h)', unit: 'h', range: 40, months: 1, price: 60 },
  y:   { name: 'Ročné predplatné (400 h)', unit: 'h', range: 400, months: 12, price: 500 }
};

export class PlatbyAPredplatne {
  constructor({ cas, zaznam, sekvencia, pouzivatelia }) {
    this.cas = cas; this.zaznam = zaznam; this.sekvencia = sekvencia; this.pouzivatelia = pouzivatelia;
    this._txn = 7000;
    this.reset();
  }
  reset() { this.platby = []; this.baliky = []; this.cerpania = []; }
  novaTransakcia() { return 'TX-' + (++this._txn); }

  /** UC20: úspešná úhrada rezervácie (bránou alebo z balíka). */
  zaznamenatUhraduRezervacie({ resId, suma, sposob, txn }) {
    this.platby.push({ id: this.sekvencia.dalsie(), res: resId, pkg: null, amount: suma, purpose: 'rezervácia',
      status: sposob === 'balik' ? 'z balíka' : 'úspešná', t: this.cas.teraz, txn: txn || '—' });
  }
  /** UC20: zamietnutá platba, rezervácia ani balík nevznikli. */
  neuspesnaPlatba(suma, ucel, txn) {
    this.platby.push({ id: this.sekvencia.dalsie(), res: null, pkg: null, amount: suma, purpose: ucel, status: 'neúspešná', t: this.cas.teraz, txn });
    this.zaznam.zapis('Platba', 'Platba ' + eur(suma) + ' (' + ucel + ') bola zamietnutá. Rezervácia ani balík nevznikli.');
  }
  /** Doplatok za prekročený čas (UC13). Zamietnutie neovplyvní výjazd. */
  zaplatitDoplatok(ecv, suma, uspesne, txn) {
    this.platby.push({ id: this.sekvencia.dalsie(), res: null, pkg: null, amount: suma, purpose: 'prekročený čas', status: uspesne ? 'úspešná' : 'neúspešná', t: this.cas.teraz, txn });
    this.zaznam.zapis('Platba', 'Doplatok ' + eur(suma) + ' za prekročený čas (' + ecv + '): ' + (uspesne ? 'uhradený.' : 'neuhradený, výjazd tým nie je dotknutý.'));
  }

  /* ---- UC6: kúpa predplateného balíka ---- */
  kupitBalik(uid, typ, uspesne, txn) {
    const t = TYPY_BALIKOV[typ];
    if (!uspesne) { this.neuspesnaPlatba(t.price, 'predplatený balík', txn); return { ok: false, err: 'Platba bola zamietnutá, balík nevznikol.' }; }
    const d = new Date(this.cas.teraz), to = new Date(d.getFullYear(), d.getMonth() + t.months, d.getDate(), 23, 59).getTime();
    const p = { id: this.sekvencia.dalsie(), user: uid, type: typ, unit: t.unit, orig: t.range, left: t.range, from: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), to };
    this.baliky.push(p);
    this.platby.push({ id: this.sekvencia.dalsie(), res: null, pkg: p.id, amount: t.price, purpose: 'predplatený balík', status: 'úspešná', t: this.cas.teraz, txn });
    this.zaznam.zapis('Platba', this.pouzivatelia.najst(uid).name + ' kúpil(a) ' + t.name + ' za ' + eur(t.price) + '.');
    return { ok: true, pkg: p };
  }

  /* ---- UC16: čerpanie balíka (I.09) ---- */
  potreba(p, from, to) { return p.unit === 'd' ? Math.ceil((to - from) / H / 24) : r2((to - from) / H); }
  /** Overí, že balík patrí používateľovi, platí v danom čase a má dosť zostatku. */
  overitBalik(uid, balikId, from, to) {
    const p = this.baliky.find(x => x.id === balikId && x.user === uid);
    let chyba = null;
    if (!p) chyba = 'Balík neexistuje';
    else if (from < p.from || to > p.to) chyba = 'Rezervácia je mimo platnosti balíka';
    else {
      const need = this.potreba(p, from, to);
      if (p.left < need) chyba = 'Zostávajúci rozsah balíka (' + p.left + (p.unit === 'd' ? ' d' : ' h') + ') nestačí, treba ' + need + (p.unit === 'd' ? ' d' : ' h');
    }
    return { balik: p, chyba };
  }
  cerpat(p, resId, from, to) {
    const need = this.potreba(p, from, to);
    p.left = r2(p.left - need);
    this.cerpania.push({ pkg: p.id, res: resId, amount: need, t: this.cas.teraz });
    const pl = this.platby.find(x => x.res === resId); if (pl) pl.pkg = p.id;
    this.zaznam.zapis('Platba', 'Úhrada z balíka č. ' + p.id + ': odpočítaných ' + need + (p.unit === 'd' ? ' d' : ' h') + ', zostáva ' + p.left + '.');
  }
}
