import { at } from './pomocne.js';

/** Simulované hodiny. Čas ide iba dopredu, posúva ho Simulacia. */
export class Cas {
  constructor() { this.reset(); }
  reset() { this.teraz = at(16, 8, 0); }
}
