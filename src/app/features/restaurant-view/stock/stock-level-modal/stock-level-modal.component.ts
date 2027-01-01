import { Component, HostListener, computed, effect, inject, input, output, signal } from '@angular/core';
import { LineChartComponent, LineSeries } from '@app/components/charts/line-chart.component';
import { StockItem, StockItemsService, StockLevels } from '@app/core/services/stock-items.service';
import { formatStockQuantity } from '@app/shared/helpers/units';
import { dailyLevels } from '@app/shared/helpers/chart-series';

/** Niveau d'un produit du stock central, jour par jour. */
@Component({
  selector: 'app-stock-level-modal',
  standalone: true,
  imports: [LineChartComponent],
  templateUrl: './stock-level-modal.component.html',
})
export class StockLevelModalComponent {
  private readonly stockItemsService = inject(StockItemsService);

  item = input.required<StockItem>();
  closed = output<void>();

  readonly ranges = [7, 30, 90];
  readonly format = formatStockQuantity;
  days = signal(30);
  data = signal<StockLevels | null>(null);
  hasError = signal(false);

  private levels = computed(() => {
    const data = this.data();
    if (!data) return { labels: [], values: [] };
    const levels = dailyLevels(this.days(), data.quantityOnHand, data.movements, new Date());
    return { ...levels, values: levels.values.map((value) => this.inUnit(value)) };
  });
  threshold = computed(() => this.inUnit(this.data()?.alertThreshold ?? 0) || null);
  labels = computed(() => this.levels().labels);
  series = computed<LineSeries[]>(() => [
    { name: `Niveau (${this.item().servingMeasure?.name ?? this.data()?.unit ?? ''})`, values: this.levels().values, color: '#A63B12' },
  ]);

  /** Le graphique se lit dans la même mesure que le stock (bouteilles → shots). */
  private inUnit(quantity: number): number {
    const perBottle = this.item().servingMeasure?.perBottle;
    return perBottle ? Math.round(quantity * perBottle * 100) / 100 : quantity;
  }

  private requestId = 0;

  constructor() {
    effect(() => {
      const id = this.item().id;
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      from.setDate(from.getDate() - this.days() + 1);
      const requestId = ++this.requestId;
      this.hasError.set(false);
      this.stockItemsService.getLevels(id, from).subscribe({
        next: (response) => {
          if (requestId === this.requestId) this.data.set(response.data ?? null);
        },
        error: () => this.hasError.set(true),
      });
    });
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }
}
