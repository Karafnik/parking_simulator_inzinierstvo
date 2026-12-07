/* Spoločné pomocné konštanty a funkcie (nepatria žiadnemu modulu z DNR). */
export const MIN = 60000, H = 3600000, DAY = 86400000;
export const r2 = x => Math.round(x * 100) / 100;
export const eur = x => r2(x).toFixed(2).replace('.', ',') + ' €';
/** Čas v novembri 2026 (simulácia začína v pondelok 16. 11. 2026). */
export const at = (d, h, m) => new Date(2026, 10, d, h, m || 0).getTime();
/** Dva intervaly sa prekrývajú, ak jeden začína pred koncom druhého (I.01). */
export const prekryva = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;
