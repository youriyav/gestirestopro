import { Component, computed, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, map, switchMap, tap, timer } from 'rxjs';
import { SalesService, ProductSales } from '@app/core/services/sales.service';
import { StatisticsFilters } from '../statistics-filters';

const REFRESH_MS = 30_000;

@Component({
  selector: 'app-product-sales-table',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './product-sales-table.component.html',
})
export class ProductSalesTableComponent {
  private readonly salesService = inject(SalesService);

  filters = input.required<StatisticsFilters>();

  products = signal<ProductSales[]>([]);
  isLoading = signal<boolean>(true);
  error = signal<string>('');

  totalQuantity = computed(() => this.products().reduce((sum, p) => sum + p.quantity, 0));
  totalAmount = computed(() => this.products().reduce((sum, p) => sum + p.amount, 0));

  constructor() {
    // switchMap : un changement de filtre abandonne la requête précédente,
    // dont la réponse tardive ne doit pas écraser la nouvelle.
    toObservable(this.filters)
      .pipe(
        tap(() => {
          this.isLoading.set(true);
          this.error.set('');
          this.products.set([]);
        }),
        switchMap((filters) =>
          timer(0, REFRESH_MS).pipe(
            switchMap((tick) =>
              this.salesService.getProductStatistics(filters).pipe(
                map((response) => response.data ?? []),
                catchError((err) => {
                  // Un rafraîchissement raté garde les chiffres déjà affichés.
                  if (tick === 0 || this.error()) {
                    this.error.set(
                      err?.error?.error?.message ?? 'Impossible de charger les produits vendus.',
                    );
                    this.isLoading.set(false);
                  }
                  return EMPTY;
                }),
              ),
            ),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((products) => {
        this.products.set(products);
        this.error.set('');
        this.isLoading.set(false);
      });
  }
}
