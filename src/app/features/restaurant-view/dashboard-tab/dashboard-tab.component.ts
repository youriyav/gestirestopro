import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { formatStockQuantity } from '@app/shared/helpers/units';
import { CommonModule } from '@angular/common';
import { AuthService } from '@app/core/services/auth.service';
import { TablesService, RestaurantTable, AssignedStaff } from '@app/core/services/tables.service';
import {
  SalesService,
  SalesStats,
  SalesAnalytics,
  ProductSales,
} from '@app/core/services/sales.service';
import { DepartmentsService, Department } from '@app/core/services/departments.service';
import { StockItem, StockItemsService } from '@app/core/services/stock-items.service';
import {
  ChartPeriod,
  periodRange,
  revenueComparison,
  revenueSeries,
  stockAlerts,
} from '@app/shared/helpers/chart-series';
import { LineChartComponent, LineSeries } from '@app/components/charts/line-chart.component';
import { StockLevelModalComponent } from '../stock/stock-level-modal/stock-level-modal.component';
import { TABLE_ETAT } from '@app/shared/enums';
import { RevenueIcon } from '@app/components/ui/icons/revenue/revenue.icon';
import { DocumentsIcon } from '@app/components/ui/icons/documents/documents.icon';
import { ShoppingCartIcon } from '@app/components/ui/icons/shopping-cart/shopping-cart.icon';
import { RestaurantIcon } from '@app/components/ui/icons/restaurant/restaurant.icon';
import { WalletIcon } from '@app/components/ui/icons/wallet/wallet.icon';
import { TrendUpIcon } from '@app/components/ui/icons/trend-up/trend-up.icon';

const PERIODS: { value: ChartPeriod; label: string; current: string; previous: string }[] = [
  { value: 'today', label: "Aujourd'hui", current: "Aujourd'hui", previous: 'Hier' },
  { value: 'yesterday', label: 'Hier', current: 'Hier', previous: 'Avant-hier' },
  { value: 'week', label: 'Cette semaine', current: 'Cette semaine', previous: 'Semaine passée' },
  { value: 'month', label: 'Ce mois', current: 'Ce mois', previous: 'Mois passé' },
];

/** Jour local au format AAAA-MM-JJ. */
function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Chiffres et graphes sur la période choisie (GET /sales/stats et
 * /sales/analytics). La grille de tables et le compteur "Tables servies"
 * reflètent en direct les tables gérées depuis la page "Table".
 */
@Component({
  selector: 'app-dashboard-tab',
  standalone: true,
  imports: [
    CommonModule,
    RevenueIcon,
    DocumentsIcon,
    ShoppingCartIcon,
    RestaurantIcon,
    WalletIcon,
    TrendUpIcon,
    LineChartComponent,
    StockLevelModalComponent,
  ],
  templateUrl: './dashboard-tab.component.html',
})
export class DashboardTabComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  private readonly tablesService = inject(TablesService);
  private readonly salesService = inject(SalesService);
  private readonly stockItemsService = inject(StockItemsService);
  private readonly departmentsService = inject(DepartmentsService);

  private pollingId?: ReturnType<typeof setInterval>;
  private ticks = 0;
  // Une réponse demandée pour une autre période est ignorée.
  private requestId = 0;
  // Idem pour le top 10, qui change aussi avec le département.
  private topRequestId = 0;

  readonly TABLE_ETAT = TABLE_ETAT;

  tables = signal<RestaurantTable[]>([]);
  readonly periods = PERIODS;
  period = signal<ChartPeriod>('today');
  readonly periodInfo = computed(() => PERIODS.find((p) => p.value === this.period())!);
  stats = signal<SalesStats | null>(null);
  private analytics = signal<SalesAnalytics | null>(null);
  private analyticsAt = signal(new Date());
  private stockItems = signal<StockItem[]>([]);
  topBy = signal<'quantity' | 'amount'>('quantity');
  showUnsold = signal(false);
  departments = signal<Department[]>([]);
  // '' : tous ; 'none' : ventes sans département.
  departmentId = signal('');
  private products = signal<ProductSales[]>([]);
  levelItem = signal<StockItem | null>(null);
  statusFilter = signal<TABLE_ETAT | null>(null);

  readonly tablesServies = computed(
    // Real tables only: a second customer split off T3 ("T3-B") is still T3.
    () =>
      this.tables().filter((table) => !table.isVirtual && table.etat !== TABLE_ETAT.LIBRE).length,
  );

  readonly chiffreAffaires = computed(() => this.stats()?.revenue ?? 0);
  readonly commandes = computed(() => this.stats()?.orderCount ?? 0);
  readonly panierMoyen = computed(() => this.stats()?.averageBasket ?? 0);
  // Sorties de caisse de la période.
  readonly depenses = computed(() => this.stats()?.totalExpenses ?? 0);
  readonly nombreDepenses = computed(() => this.stats()?.expenseCount ?? 0);
  readonly revenuNet = computed(() => this.stats()?.netRevenue ?? 0);

  /** CA par département figé sur les lignes de vente, du plus gros au plus petit. */
  readonly caParDepartement = computed(() => {
    const rows = this.stats()?.departmentBreakdown ?? [];
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    return rows.map((row) => ({ ...row, share: total ? Math.round((row.amount / total) * 100) : 0 }));
  });

  private readonly revenue = computed(() => {
    const data = this.analytics();
    return data
      ? revenueSeries(this.period(), data.sales, data.previousSales, this.analyticsAt())
      : null;
  });
  readonly comparison = computed(() => {
    const data = this.analytics();
    return data
      ? revenueComparison(this.period(), data.sales, data.previousSales, this.analyticsAt())
      : null;
  });
  readonly revenueLabels = computed(() => this.revenue()?.labels ?? []);
  readonly revenueLines = computed<LineSeries[]>(() => [
    { name: this.periodInfo().current, values: this.revenue()?.current ?? [], color: '#A63B12' },
    {
      name: this.periodInfo().previous,
      values: this.revenue()?.previous ?? [],
      color: '#8A8172',
      dashed: true,
    },
  ]);
  readonly hasSales = computed(() => {
    const data = this.analytics();
    return !!data && data.sales.length + data.previousSales.length > 0;
  });

  readonly topProducts = computed(() => {
    const key = this.topBy();
    const top = [...this.products()]
      .sort((a, b) => b[key] - a[key])
      .slice(0, 10);
    const max = top[0]?.[key] || 1;
    return top.map((p) => ({ ...p, value: p[key], width: (p[key] / max) * 100 }));
  });
  readonly unsold = computed(() => this.analytics()?.unsold ?? []);

  readonly format = formatStockQuantity;

  readonly alerts = computed(() =>
    stockAlerts(this.stockItems()).map((item) => {
      // La barre va jusqu'à 1,5 × le seuil ; le repère du seuil est aux deux tiers.
      const ratio = item.quantityOnHand / (item.alertThreshold * 1.5);
      return {
        item,
        width: Math.min(100, Math.max(0, ratio * 100)),
        below: item.quantityOnHand < item.alertThreshold,
      };
    }),
  );

  readonly filteredTables = computed(() => {
    const filter = this.statusFilter();
    return filter ? this.tables().filter((table) => table.etat === filter) : this.tables();
  });

  ngOnInit(): void {
    this.loadTables();
    this.loadFigures();
    this.loadCharts();
    this.departmentsService.findAll().subscribe({
      next: (response) => this.departments.set(response.data ?? []),
    });
    // Tables et ventes changent pendant le service : tables toutes les 5 s,
    // chiffres toutes les 15 s, graphes toutes les minutes.
    this.pollingId = setInterval(() => {
      this.ticks += 1;
      this.loadTables();
      if (this.ticks % 3 === 0) this.loadFigures();
      if (this.ticks % 12 === 0) this.loadCharts();
    }, 5000);
  }

  ngOnDestroy(): void {
    if (this.pollingId) clearInterval(this.pollingId);
  }

  setPeriod(period: ChartPeriod): void {
    if (period === this.period()) return;
    this.requestId += 1;
    this.period.set(period);
    this.stats.set(null);
    this.analytics.set(null);
    this.products.set([]);
    this.loadFigures();
    this.loadCharts();
  }

  setDepartment(departmentId: string): void {
    this.departmentId.set(departmentId);
    this.products.set([]);
    this.loadTopProducts();
  }

  private loadTables(): void {
    this.tablesService.findAll().subscribe({
      next: (response) => this.tables.set(response.data ?? []),
    });
  }

  private loadFigures(): void {
    const requestId = this.requestId;
    this.salesService.getStats(periodRange(this.period(), new Date())).subscribe({
      next: (response) => {
        if (requestId === this.requestId) this.stats.set(response.data ?? null);
      },
    });
  }

  private loadTopProducts(): void {
    const requestId = ++this.topRequestId;
    const { from, to } = periodRange(this.period(), new Date());
    this.salesService
      .getProductStatistics({
        from: isoDay(from),
        to: isoDay(to),
        departmentId: this.departmentId(),
        cashierId: '',
      })
      .subscribe({
        next: (response) => {
          if (requestId === this.topRequestId) this.products.set(response.data ?? []);
        },
      });
  }

  private loadCharts(): void {
    this.loadTopProducts();
    const requestId = this.requestId;
    const now = new Date();
    this.salesService.getAnalytics(periodRange(this.period(), now)).subscribe({
      next: (response) => {
        if (requestId !== this.requestId) return;
        this.analyticsAt.set(now);
        this.analytics.set(response.data ?? null);
      },
    });
    this.stockItemsService.findAll().subscribe({
      next: (response) => this.stockItems.set(response.data ?? []),
    });
  }

  toggleStatusFilter(etat: TABLE_ETAT): void {
    this.statusFilter.set(this.statusFilter() === etat ? null : etat);
  }

  clearStatusFilter(): void {
    this.statusFilter.set(null);
  }

  etatLabel(etat: TABLE_ETAT): string {
    switch (etat) {
      case TABLE_ETAT.LIBRE:
        return 'Libre';
      case TABLE_ETAT.OCCUPEE:
        return 'Occupée';
      case TABLE_ETAT.ADDITION:
        return 'Addition';
      case TABLE_ETAT.RESERVEE:
        return 'Réservée';
      default:
        return etat;
    }
  }

  staffInitials(staff?: AssignedStaff | null): string {
    if (!staff) return '';
    return `${staff.first_name.charAt(0)}${staff.last_name.charAt(0)}`.toUpperCase();
  }

  /** Montant de la consommation en cours — même calcul que RestaurantTableModel.total côté mobile caissier. */
  tableTotal(table: RestaurantTable): number {
    return (table.orderItems ?? []).reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  }
}
