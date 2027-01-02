/**
 * Calculs des graphes du tableau de bord. Mêmes règles que l'application
 * mobile (core/charts/chart_series.dart) : garder les deux identiques.
 */

export type ChartPeriod = 'today' | 'yesterday' | 'week' | 'month';

export interface SalePoint {
  at: string;
  total: number;
}

export interface PeriodRange {
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
}

export interface RevenueSeries {
  labels: string[];
  /** null : pas encore arrivé (période en cours) ou jour absent du mois précédent. */
  current: (number | null)[];
  previous: (number | null)[];
}

const WEEK_DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/** Aujourd'hui / hier / depuis lundi / depuis le 1er, et la période d'avant. */
export function periodRange(period: ChartPeriod, now: Date): PeriodRange {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const monday = d - ((now.getDay() + 6) % 7);

  const [from, next, previousFrom] =
    period === 'today'
      ? [new Date(y, m, d), new Date(y, m, d + 1), new Date(y, m, d - 1)]
      : period === 'yesterday'
        ? [new Date(y, m, d - 1), new Date(y, m, d), new Date(y, m, d - 2)]
        : period === 'week'
        ? [new Date(y, m, monday), new Date(y, m, monday + 7), new Date(y, m, monday - 7)]
        : [new Date(y, m, 1), new Date(y, m + 1, 1), new Date(y, m - 1, 1)];

  return {
    from,
    to: new Date(next.getTime() - 1),
    previousFrom,
    previousTo: new Date(from.getTime() - 1),
  };
}

/** Un seul jour : courbe par heure. */
function isDay(period: ChartPeriod): boolean {
  return period === 'today' || period === 'yesterday';
}

/** Instant jusqu'où la période est connue : hier est une journée terminée. */
function referenceOf(period: ChartPeriod, now: Date): Date {
  return period === 'yesterday' ? periodRange(period, now).to : now;
}

function bucketOf(period: ChartPeriod, date: Date): number {
  if (isDay(period)) return date.getHours();
  if (period === 'week') return (date.getDay() + 6) % 7;
  return date.getDate() - 1;
}

function sumByBucket(period: ChartPeriod, sales: SalePoint[], size: number): number[] {
  const buckets = new Array<number>(size).fill(0);
  for (const sale of sales) {
    const index = bucketOf(period, new Date(sale.at));
    if (index < size) buckets[index] += sale.total;
  }
  return buckets;
}

/** CA par heure (heures avec activité) ou par jour, période en cours et précédente. */
export function revenueSeries(
  period: ChartPeriod,
  sales: SalePoint[],
  previousSales: SalePoint[],
  now: Date,
): RevenueSeries {
  const { previousFrom } = periodRange(period, now);
  const daysIn = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const size = isDay(period) ? 24 : period === 'week' ? 7 : daysIn(now);
  const previousSize = period === 'month' ? daysIn(previousFrom) : size;
  const reached = bucketOf(period, referenceOf(period, now));

  let current: (number | null)[] = sumByBucket(period, sales, size).map((v, i) =>
    i <= reached ? v : null,
  );
  let previous: (number | null)[] = sumByBucket(period, previousSales, size).map((v, i) =>
    i < previousSize ? v : null,
  );
  let labels = Array.from({ length: size }, (_, i) =>
    isDay(period) ? `${i} h` : period === 'week' ? WEEK_DAYS[i] : String(i + 1),
  );

  if (isDay(period)) {
    const hours = [...sales, ...previousSales].map((sale) => new Date(sale.at).getHours());
    const first = hours.length ? Math.min(...hours) : reached;
    // Aujourd'hui s'étend jusqu'à l'heure en cours ; hier, jusqu'à sa dernière vente.
    const last = hours.length ? Math.max(...hours, ...(period === 'today' ? [reached] : [])) : reached;
    current = current.slice(first, last + 1);
    previous = previous.slice(first, last + 1);
    labels = labels.slice(first, last + 1);
  }

  return { labels, current, previous };
}

/** Le même instant une période plus tôt (le 31 comparé au dernier jour d'un mois court). */
function samePointBefore(period: ChartPeriod, now: Date): Date {
  const date = new Date(now);
  if (isDay(period)) date.setDate(date.getDate() - 1);
  else if (period === 'week') date.setDate(date.getDate() - 7);
  else {
    const lastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() - 1);
    date.setDate(Math.min(now.getDate(), lastDay));
  }
  return date;
}

/** CA de la période et écart avec la précédente au même moment (null : rien à comparer). */
export function revenueComparison(
  period: ChartPeriod,
  sales: SalePoint[],
  previousSales: SalePoint[],
  now: Date,
): { total: number; previousTotal: number; percent: number | null } {
  const cutoff = samePointBefore(period, referenceOf(period, now)).getTime();
  const total = sales.reduce((sum, sale) => sum + sale.total, 0);
  const previousTotal = previousSales
    .filter((sale) => new Date(sale.at).getTime() <= cutoff)
    .reduce((sum, sale) => sum + sale.total, 0);
  return {
    total,
    previousTotal,
    percent: previousTotal ? Math.round(((total - previousTotal) / previousTotal) * 100) : null,
  };
}

/** Niveau en fin de chaque jour, reconstitué à rebours depuis la quantité actuelle. */
export function dailyLevels(
  days: number,
  quantityOnHand: number,
  movements: { at: string; delta: number }[],
  now: Date,
): { labels: string[]; values: number[] } {
  const labels: string[] = [];
  const values: number[] = [];
  for (let back = days - 1; back >= 0; back--) {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back + 1);
    const after = movements
      .filter((m) => new Date(m.at).getTime() >= end.getTime())
      .reduce((sum, m) => sum + m.delta, 0);
    const day = new Date(end.getTime() - 1);
    labels.push(
      `${String(day.getDate()).padStart(2, '0')}/${String(day.getMonth() + 1).padStart(2, '0')}`,
    );
    values.push(Math.round((quantityOnHand - after) * 1000) / 1000);
  }
  return { labels, values };
}

/** Produits sous le seuil ou proches (≤ 1,5 × seuil), du plus critique au moins critique. */
export function stockAlerts<T extends { quantityOnHand: number; alertThreshold: number }>(
  items: T[],
): T[] {
  return items
    .filter((i) => i.alertThreshold > 0 && i.quantityOnHand <= i.alertThreshold * 1.5)
    .sort((a, b) => a.quantityOnHand / a.alertThreshold - b.quantityOnHand / b.alertThreshold);
}
