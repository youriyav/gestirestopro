/** Miroir de `shared/utils/units.ts` du backend : unités convertibles entre elles. */
const MASS = ['kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes', 'g', 'gr', 'gramme', 'grammes'];
const VOLUME = ['l', 'litre', 'litres', 'cl', 'ml'];

/** Les unités proposées dans une recette pour un produit suivi en `stockUnit`. La première est le défaut. */
export function recipeUnitsFor(stockUnit: string): string[] {
  const unit = stockUnit.trim().toLowerCase();
  if (MASS.includes(unit)) return ['g', 'kg'];
  if (VOLUME.includes(unit)) return ['ml', 'cl', 'L'];
  return [stockUnit];
}

/** Unité de recette « la mesure du produit », comme `MEASURE_UNIT` au backend. */
export const MEASURE_UNIT = 'mesure';

/** Unités de recette d'un produit : une bouteille se dose dans sa mesure de détail, ou en cl. */
export function recipeUnitsForItem(item: {
  unit: string;
  containerVolumeCl?: number | null;
  servingMeasure?: { name: string } | null;
}): string[] {
  if (!item.containerVolumeCl) return recipeUnitsFor(item.unit);
  return item.servingMeasure ? [MEASURE_UNIT, 'cl', 'ml', 'L'] : ['cl', 'ml', 'L'];
}

/** « mesure » s'affiche sous le nom de la mesure du produit (« Shot »). */
export function recipeUnitLabel(unit: string, item?: { servingMeasure?: { name: string } | null }): string {
  return unit === MEASURE_UNIT ? (item?.servingMeasure?.name ?? unit) : unit;
}

/** Mesure de détail d'une bouteille ; absente = cl. */
export interface Measure {
  name: string;
  perBottle: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Bouteilles pleines et mesures restantes d'une quantité comptée en bouteilles. */
export function splitMeasures(quantity: number, perBottle: number): { bottles: number; rest: number } {
  const total = round2(Math.abs(quantity) * perBottle);
  const bottles = Math.floor(total / perBottle + 1e-9);
  return { bottles, rest: round2(total - bottles * perBottle) };
}

export function fromMeasures(bottles: number, rest: number, perBottle: number): number {
  return Math.round((bottles + rest / perBottle) * 1e6) / 1e6;
}

/** Bouteilles pleines et cl restants d'une quantité comptée en bouteilles. */
export function splitBottles(quantity: number, volumeCl: number): { bottles: number; cl: number } {
  const totalCl = Math.round(Math.abs(quantity) * volumeCl * 10) / 10;
  const bottles = Math.floor(totalCl / volumeCl);
  return { bottles, cl: Math.round((totalCl - bottles * volumeCl) * 10) / 10 };
}

export function fromBottles(bottles: number, cl: number, volumeCl: number): number {
  return Math.round((bottles + cl / volumeCl) * 1e6) / 1e6;
}

/**
 * « 3 bt + 45 cl » (ou « 59 Shot » avec une mesure) pour un produit à contenance ; sinon le nombre (3 décimales
 * au plus), à faire suivre de l'unité du produit.
 */
export function formatStockQuantity(quantity: number, volumeCl?: number | null, measure?: Measure | null): string {
  if (!volumeCl) return String(Math.round(quantity * 1000) / 1000);
  // Bouteille détaillée : tout se compte en mesures (« 17 Shot »).
  if (measure) return `${round2(quantity * measure.perBottle)} ${measure.name}`;
  const { bottles, cl } = splitBottles(quantity, volumeCl);
  const sign = quantity < 0 && (bottles > 0 || cl > 0) ? '-' : '';
  if (cl === 0) return `${sign}${bottles} bt`;
  return bottles === 0 ? `${sign}${cl} cl` : `${sign}${bottles} bt + ${cl} cl`;
}

/** Écart en deçà duquel deux quantités sont égales (0,5 cl pour une bouteille), comme le serveur. */
export function quantityTolerance(volumeCl?: number | null): number {
  return volumeCl ? 0.5 / volumeCl : 1e-5;
}
