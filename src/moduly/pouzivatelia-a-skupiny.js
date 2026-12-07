/**
 * MODUL: Používatelia a skupiny (DNR kap. 8, služba „Služba používateľov“)
 * Dátové objekty: Používateľ, Vozidlo, Skupina používateľov.
 * Poskytuje: Parkovacie miesta (skupina používateľa, UC11), Notifikácie (kontakt, UC7),
 *            Platby a predplatné (identifikácia používateľa, UC6/UC16).
 */
export const POUZIVATELIA = [
  { id: 'jakub', name: 'Jakub Karaffa', ecv: 'BA123AB', group: null },
  { id: 'sona', name: 'Soňa Štefanová', ecv: 'KE456CD', group: 'VIP' },
  { id: 'martin', name: 'Martin Sarybekian', ecv: 'NR789EF', group: 'zamestnanci' }
];

export class PouzivateliaASkupiny {
  constructor() { this.reset(); }
  reset() { this.prihlaseny = 'jakub'; }
  zoznam() { return POUZIVATELIA; }
  najst(id) { return POUZIVATELIA.find(u => u.id === id); }
}
