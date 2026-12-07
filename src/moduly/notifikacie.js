/**
 * MODUL: Notifikácie (DNR kap. 8, služba „Notifikačná služba“)
 * Dátové objekty: Nastavenie upozornenia, Notifikácia.
 * Číta od: Používatelia a skupiny (kontakt, UC7), Parkovacie miesta (zmena stavu miesta, UC18).
 * Používa ho aj modul Rezervácie (potvrdenie rezervácie, oznámenie o inom mieste).
 * Externý komponent: Notifikačná služba (SMS / push), v simulácii sa doručenie len zapíše.
 */
export class Notifikacie {
  constructor({ cas, zaznam, sekvencia, pouzivatelia, parkovacieMiesta }) {
    this.cas = cas; this.zaznam = zaznam; this.sekvencia = sekvencia;
    this.pouzivatelia = pouzivatelia; this.pm = parkovacieMiesta;
    this.reset();
  }
  reset() { this.nastavenia = []; this.odoslane = []; }

  /** UC18: odoslanie notifikácie používateľovi. */
  odoslat(uid, typ, text, kanal) {
    if (!uid) return;
    this.odoslane.unshift({ user: uid, type: typ, text, channel: kanal || 'push', t: this.cas.teraz, status: 'doručené' });
    this.zaznam.zapis('Notifikácia', (kanal || 'push').toUpperCase() + ' pre ' + this.pouzivatelia.najst(uid).name + ': ' + text);
  }
  /** UC7: uloženie nastavenia upozornenia na voľné miesto (F.07). */
  nastavitUpozornenie(uid, typ, kanal) {
    const u = this.pouzivatelia.najst(uid);
    if (this.pm.miesta.some(sp => this.pm.jeVolneTeraz(sp, typ, u))) return { ok: false, err: 'Voľné miesto tohto typu už existuje, upozornenie netreba.' };
    this.nastavenia.push({ id: this.sekvencia.dalsie(), user: uid, type: typ, channel: kanal, active: true, firedAt: null });
    this.zaznam.zapis('Systém', u.name + ' nastavil(a) upozornenie: ' + (typ === 'ev' ? 'miesto s nabíjaním' : 'veľké miesto') + ' (' + kanal + ').');
    return { ok: true };
  }
  /** UC18: po každej zmene stavu miesta skontroluje čakajúce upozornenia. */
  skontrolovat() {
    this.nastavenia.filter(a => a.active).forEach(a => {
      const u = this.pouzivatelia.najst(a.user), sp = this.pm.miesta.find(s => this.pm.jeVolneTeraz(s, a.type, u));
      if (!sp) return;
      a.active = false; a.firedAt = this.cas.teraz;
      this.odoslat(a.user, 'upozornenie na voľné miesto', 'Uvoľnilo sa miesto ' + sp.id + ' (' + this.pm.opis(sp) + ').', a.channel);
    });
  }
}
