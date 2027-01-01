import { formatStockQuantity, fromBottles, recipeUnitsForItem, splitBottles } from './units';

describe('bottle quantities', () => {
  it('shows bottles and centilitres', () => {
    expect(formatStockQuantity(1.914286, 70)).toBe('1 bt + 64 cl');
    expect(formatStockQuantity(35 * 0.028571, 70)).toBe('1 bt');
    expect(formatStockQuantity(-0.028571, 70)).toBe('-2 cl');
    expect(formatStockQuantity(2.5, null)).toBe('2.5');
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
