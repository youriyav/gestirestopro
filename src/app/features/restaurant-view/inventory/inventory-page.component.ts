import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs/operators';
import { STOCK_KIND_TABS, StockItem, StockItemKind, StockItemsService } from '@app/core/services/stock-items.service';
import { StockCount, StockCountsService } from '@app/core/services/stock-counts.service';
import { formatStockQuantity, quantityTolerance } from '@app/shared/helpers/units';
import { BottleInputComponent } from '@app/components/ui/bottle-input/bottle-input.component';
import { ToastService } from '@app/shared/services/toast.service';

interface CountedLine {
  item: StockItem;
  counted: number;
  difference: number;
}

/** Écart arrondi comme le serveur : 6 décimales, et nul sous 0,5 cl pour une bouteille. */
const gap = (item: StockItem, counted: number): number => {
  const difference = Math.round((counted - item.quantityOnHand) * 1e6) / 1e6;
  return Math.abs(difference) < quantityTolerance(item.containerVolumeCl) ? 0 : difference;
};

@Component({
  selector: 'app-inventory-page',
  standalone: true,
  imports: [CanDirective, CommonModule, BottleInputComponent],
  templateUrl: './inventory-page.component.html',
})
export class InventoryPageComponent implements OnInit {
  private readonly stockItemsService = inject(StockItemsService);
  private readonly stockCountsService = inject(StockCountsService);
  private readonly toastService = inject(ToastService);

  items = signal<StockItem[]>([]);
  history = signal<StockCount[]>([]);
  loading = signal(true);
  saving = signal(false);
  confirming = signal(false);
  kind = signal<StockItemKind>('ingredient');
  readonly kindTabs = STOCK_KIND_TABS;
  readonly format = formatStockQuantity;
  readonly visibleItems = computed(() => this.items().filter((item) => item.kind === this.kind()));
  note = signal('');
  openedCountId = signal<string | null>(null);
  /** Saisie par produit ; un produit absent n'a pas été compté. */
  counts = signal<Partial<Record<string, number>>>({});

  readonly countedLines = computed<CountedLine[]>(() => {
    const counts = this.counts();
    return this.items()
      .filter((item) => counts[item.id] !== undefined)
      .map((item) => ({ item, counted: counts[item.id]!, difference: gap(item, counts[item.id]!) }));
  });

  readonly differences = computed(() => this.countedLines().filter((line) => line.difference !== 0));

  ngOnInit(): void {
    this.load();
  }

  setCount(itemId: string, raw: string): void {
    this.counts.update((counts) => {
      const next = { ...counts };
      const value = Number(raw);
      if (raw.trim() === '' || !Number.isFinite(value) || value < 0) delete next[itemId];
      else next[itemId] = value;
      return next;
    });
  }

  setCountValue(itemId: string, value: number | null): void {
    this.setCount(itemId, value === null ? '' : String(value));
  }

  differenceOf(item: StockItem): number | null {
    const counted = this.counts()[item.id];
    return counted === undefined ? null : gap(item, counted);
  }

  submit(): void {
    const lines = this.countedLines();
    if (!lines.length || this.saving()) return;

    this.saving.set(true);
    this.stockCountsService
      .create({
        note: this.note().trim() || undefined,
        lines: lines.map((line) => ({ stockItemId: line.item.id, countedQuantity: line.counted })),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toastService.success('Inventaire enregistré, le stock est à jour.');
          this.confirming.set(false);
          this.counts.set({});
          this.note.set('');
          this.load();
        },
        error: (error) => {
          this.confirming.set(false);
          this.toastService.error(error?.error?.message || "Impossible d'enregistrer l'inventaire.");
        },
      });
  }

  toggleCount(id: string): void {
    this.openedCountId.update((current) => (current === id ? null : id));
  }

  gapCount(count: StockCount): number {
    return count.lines.filter((line) => line.difference !== 0).length;
  }

  private load(): void {
    this.loading.set(true);
    this.stockItemsService
      .findAll()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => this.items.set(response.data ?? []),
        error: () => this.toastService.error('Impossible de charger le stock.'),
      });
    this.stockCountsService.findAll().subscribe({
      next: (response) => this.history.set(response.data ?? []),
      error: () => this.toastService.error("Impossible de charger l'historique des inventaires."),
    });
  }
}
