import { MIN, H } from '../jadro/pomocne.js';
import { Cas } from '../jadro/cas.js';
import { Zaznam } from '../jadro/zaznam.js';
import { Sekvencia } from '../jadro/sekvencia.js';
import { PouzivateliaASkupiny } from '../moduly/pouzivatelia-a-skupiny.js';
import { ParkovacieMiesta } from '../moduly/parkovacie-miesta.js';
import { Notifikacie } from '../moduly/notifikacie.js';
import { Cenotvorba } from '../moduly/cenotvorba.js';
import { Rezervacie } from '../moduly/rezervacie.js';
import { PlatbyAPredplatne } from '../moduly/platby-a-predplatne.js';
import { VjazdAVyjazd } from '../moduly/vjazd-a-vyjazd.js';
import { naplnit } from './ukazkove-data.js';

/**
 * Zloženie systému (composition root). Tu sa moduly z DNR kap. 8 spájajú tak, ako ich spája
 * tabuľka tokov údajov (Serving). Každý modul dostane iba moduly, od ktorých je závislý.
 *
 *   Používatelia a skupiny ──► Parkovacie miesta, Notifikácie, Platby a predplatné
 *   Parkovacie miesta ───────► Notifikácie (udalosť), Cenotvorba (obsadenosť), Rezervácie (dostupnosť)
 *   Cenotvorba ──────────────► Rezervácie (odhadovaná cena), Vjazd a výjazd (doplatok)
 *   Platby a predplatné ─────► Rezervácie (potvrdenie úhrady)
 *   Rezervácie ──────────────► Vjazd a výjazd (platná rezervácia)
 *   Rezervácie ──────────────► Parkovacie miesta (obsadenie miesta), Notifikácie (potvrdenie)   [v DNR chýba]
 */
export class Simulacia {
  constructor() {
    // spoločné technické služby
    this.cas = new Cas();
    this.zaznam = new Zaznam(this.cas);
    this.sekvencia = new Sekvencia();
    const { cas, zaznam, sekvencia } = this;

    // moduly (poradie zodpovedá závislostiam)
    this.pouzivatelia = new PouzivateliaASkupiny();
    const pouzivatelia = this.pouzivatelia;
    this.parkovacieMiesta = new ParkovacieMiesta({ cas, zaznam, pouzivatelia });
    const parkovacieMiesta = this.parkovacieMiesta;
    this.cenotvorba = new Cenotvorba({ parkovacieMiesta });
    this.platby = new PlatbyAPredplatne({ cas, zaznam, sekvencia, pouzivatelia });
    this.notifikacie = new Notifikacie({ cas, zaznam, sekvencia, pouzivatelia, parkovacieMiesta });
    this.rezervacie = new Rezervacie({ cas, zaznam, sekvencia, pouzivatelia, parkovacieMiesta, cenotvorba: this.cenotvorba, platby: this.platby, notifikacie: this.notifikacie });
    this.vjazd = new VjazdAVyjazd({ cas, zaznam, rezervacie: this.rezervacie, parkovacieMiesta, cenotvorba: this.cenotvorba });

    // prepojenie na udalosti: zmena stavu miesta ide najprv do Rezervácií, potom do Notifikácií
    parkovacieMiesta.pripojRezervacie(this.rezervacie);
    parkovacieMiesta.odoberajZmeny(druh => { if (druh === 'senzor') this.rezervacie.aktualizovat(); });
    parkovacieMiesta.odoberajZmeny(() => this.notifikacie.skontrolovat());

    this.obnovit();
  }

  /** Vráti všetky moduly do východiskového stavu a nahrá ukážkové dáta. */
  obnovit() {
    [this.cas, this.sekvencia, this.zaznam, this.pouzivatelia, this.parkovacieMiesta,
      this.rezervacie, this.platby, this.notifikacie, this.vjazd].forEach(m => m.reset());
    naplnit(this);
    return this;
  }

  /** Jeden krok simulácie: ukončenie rezervácií, presuny a kontrola upozornení. */
  krok() { this.rezervacie.aktualizovat(); this.notifikacie.skontrolovat(); }
  /** Posun času dopredu po 5 minútach, po každom kroku sa spustí krok(). */
  posunCasu(minuty) {
    const ciel = this.cas.teraz + minuty * MIN;
    while (this.cas.teraz < ciel) { this.cas.teraz = Math.min(this.cas.teraz + 5 * MIN, ciel); this.krok(); }
  }

  /** N.05: viac súbežných žiadostí o to isté miesto a čas, vznikne najviac jedna rezervácia. */
  testSuteku(n) {
    const { cas, parkovacieMiesta: pm, rezervacie, platby, pouzivatelia, zaznam } = this;
    const from = cas.teraz + 2 * H, to = cas.teraz + 3 * H;
    const spot = pm.miesta.find(sp => !pm.skontrolovat(sp, from, to, pouzivatelia.najst('jakub'), {}) && !pm.skontrolovat(sp, from, to, pouzivatelia.najst('sona'), {}) && !sp.reserved);
    if (!spot) return { ok: 0, fail: 0, spot: null };
    let ok = 0, fail = 0;
    for (let i = 0; i < n; i++) {
      const r = rezervacie.vytvorit({ uid: null, ecv: 'RC' + String(1000 + i), spot: spot.id, from, to, ev: false }, { method: 'brana', txn: platby.novaTransakcia() });
      r.ok ? ok++ : fail++;
    }
    zaznam.zapis('Systém', 'Test súbehu: ' + n + ' žiadostí o miesto ' + spot.id + ', vznikla ' + ok + ' rezervácia, ' + fail + ' zamietnutých (PREKRYTIE).');
    return { ok, fail, spot: spot.id };
  }
}
