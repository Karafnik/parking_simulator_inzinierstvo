/** Jedna číselná rada identifikátorov pre rezervácie, platby, balíky a upozornenia. */
export class Sekvencia {
  constructor() { this.reset(); }
  reset() { this.n = 100; }
  dalsie() { return ++this.n; }
}
