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
