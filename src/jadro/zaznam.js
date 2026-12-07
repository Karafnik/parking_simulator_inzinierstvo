/** Denník systému (prejazdy, platby, notifikácie, zmeny správcu). Píšu doň všetky moduly. */
export class Zaznam {
  constructor(cas) { this.cas = cas; this.reset(); }
  reset() { this.zaznamy = []; }
  zapis(tag, text) {
    this.zaznamy.unshift({ t: this.cas.teraz, tag, text });
    if (this.zaznamy.length > 300) this.zaznamy.pop();
  }
}
