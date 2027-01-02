import {
  formatStockQuantity,
  fromBottles,
  fromMeasures,
  recipeUnitsForItem,
  splitBottles,
  splitMeasures, recipeUnitLabel } from './units';

describe('bottle quantities', () => {
  it('shows bottles and centilitres', () => {
    expect(formatStockQuantity(1.914286, 70)).toBe('1 bt + 64 cl');
    expect(formatStockQuantity(35 * 0.028571, 70)).toBe('1 bt');
    expect(formatStockQuantity(-0.028571, 70)).toBe('-2 cl');
    expect(formatStockQuantity(2.5, null)).toBe('2.5');
  });

  it('counts a measured bottle entirely in measures', () => {
    const shot = { name: 'Shot', perBottle: 18 };
    expect(formatStockQuantity(1, 70, shot)).toBe('18 Shot');
    expect(formatStockQuantity(2, 70, shot)).toBe('36 Shot');
    expect(formatStockQuantity(0.944444, 70, shot)).toBe('17 Shot');
  });

  it('enters bottles + measures both ways', () => {
    expect(fromMeasures(1, 17, 18)).toBe(1.944444);
    expect(splitMeasures(1.944444, 18)).toEqual({ bottles: 1, rest: 17 });
    expect(splitMeasures(0.999999, 18)).toEqual({ bottles: 1, rest: 0 });
  });

  it('converts bottles + cl both ways', () => {
    expect(fromBottles(3, 45, 70)).toBe(3.642857);
    expect(splitBottles(3.642857, 70)).toEqual({ bottles: 3, cl: 45 });
  });

  it('doses a bottle in volume units', () => {
    expect(recipeUnitsForItem({ unit: 'bouteille', containerVolumeCl: 70 })).toEqual(['cl', 'ml', 'L']);
    expect(recipeUnitsForItem({ unit: 'unité' })).toEqual(['unité']);
  });
});

describe('unités de recette', () => {
  const bottle = { unit: 'unité', containerVolumeCl: 75, servingMeasure: { name: 'Shot' } };

  it('propose d\'abord la mesure de la bouteille, sous son nom', () => {
    expect(recipeUnitsForItem(bottle)[0]).toBe('mesure');
    expect(recipeUnitLabel('mesure', bottle)).toBe('Shot');
    expect(recipeUnitsForItem({ ...bottle, servingMeasure: null })).toEqual(['cl', 'ml', 'L']);
  });
});
