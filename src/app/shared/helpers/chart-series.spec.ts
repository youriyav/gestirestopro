import { dailyLevels, periodRange, revenueComparison, revenueSeries, stockAlerts } from './chart-series';

describe('chart series', () => {
  // Mardi 29 décembre 2026, 14 h.
  const now = new Date(2026, 11, 29, 14, 0);
  const sale = (month: number, day: number, hour: number, total: number) => ({
    at: new Date(2026, month, day, hour).toISOString(),
    total,
  });

  it('compares the week since monday with the one before', () => {
    const range = periodRange('week', now);

    expect(range.from).toEqual(new Date(2026, 11, 28));
    expect(range.previousFrom).toEqual(new Date(2026, 11, 21));
  });

  it('stops the current curve today and keeps the whole previous one', () => {
    const series = revenueSeries('week', [sale(11, 28, 12, 100)], [sale(11, 27, 12, 50)], now);

    expect(series.current).toEqual([100, 0, null, null, null, null, null]);
    expect(series.previous[6]).toBe(50);
  });

  it('only shows the hours with activity', () => {
    const series = revenueSeries('today', [sale(11, 29, 12, 100)], [sale(11, 28, 20, 40)], now);

    expect(series.labels[0]).toBe('12 h');
    expect(series.labels[series.labels.length - 1]).toBe('20 h');
    expect(series.current[series.current.length - 1]).toBeNull();
  });

  it('compares with the same moment of the previous period', () => {
    const result = revenueComparison(
      'today',
      [sale(11, 29, 12, 150)],
      [sale(11, 28, 12, 100), sale(11, 28, 20, 900)],
      now,
    );

    expect(result.percent).toBe(50);
    expect(revenueComparison('today', [], [], now).percent).toBeNull();
  });

  it('compares the whole of yesterday with the day before', () => {
    const range = periodRange('yesterday', now);
    const sales = [sale(11, 28, 10, 100), sale(11, 28, 20, 200)];
    const before = [sale(11, 27, 22, 150)];

    expect(range.from).toEqual(new Date(2026, 11, 28));
    expect(range.previousFrom).toEqual(new Date(2026, 11, 27));
    expect(revenueComparison('yesterday', sales, before, now).percent).toBe(100);
    const series = revenueSeries('yesterday', sales, [], now);
    expect(series.labels[0]).toBe('10 h');
    expect(series.labels[series.labels.length - 1]).toBe('20 h');
  });

  it('rebuilds past stock levels from the current quantity', () => {
    const levels = dailyLevels(3, 5, [{ at: new Date(2026, 11, 29, 9).toISOString(), delta: -2 }], now);

    expect(levels.values).toEqual([7, 7, 5]);
    expect(levels.labels).toEqual(['27/12', '28/12', '29/12']);
  });

  it('keeps products under or near their threshold, most critical first', () => {
    const items = [
      { quantityOnHand: 14, alertThreshold: 10 },
      { quantityOnHand: 2, alertThreshold: 10 },
      { quantityOnHand: 16, alertThreshold: 10 },
      { quantityOnHand: 0, alertThreshold: 0 },
    ];

    expect(stockAlerts(items).map((i) => i.quantityOnHand)).toEqual([2, 14]);
  });
});
