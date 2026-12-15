import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '@app/core/services/auth.service';
import { TablesService, RestaurantTable, AssignedStaff } from '@app/core/services/tables.service';
import { SalesService, Sale } from '@app/core/services/sales.service';
import { ExpensesService } from '@app/core/services/expenses.service';
import { TABLE_ETAT } from '@app/shared/enums';
import { RevenueIcon } from '@app/components/ui/icons/revenue/revenue.icon';
import { DocumentsIcon } from '@app/components/ui/icons/documents/documents.icon';
import { ShoppingCartIcon } from '@app/components/ui/icons/shopping-cart/shopping-cart.icon';
import { RestaurantIcon } from '@app/components/ui/icons/restaurant/restaurant.icon';
import { WalletIcon } from '@app/components/ui/icons/wallet/wallet.icon';
import { TrendUpIcon } from '@app/components/ui/icons/trend-up/trend-up.icon';

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * CA/Commandes/Panier moyen sont calculés à partir des vraies ventes du jour
 * (GET /sales, limité aux 100 premières — largement suffisant pour un
 * restaurant, comme le fait déjà le dashboard admin pour le MRR). La grille
 * de tables et le compteur "Tables servies" reflètent les vraies tables
 * gérées depuis la page "Table".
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
  ],
  templateUrl: './dashboard-tab.component.html',
})
export class DashboardTabComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  private readonly tablesService = inject(TablesService);
  private readonly salesService = inject(SalesService);
  private readonly expensesService = inject(ExpensesService);

  private pollingId?: ReturnType<typeof setInterval>;

  readonly TABLE_ETAT = TABLE_ETAT;

  tables = signal<RestaurantTable[]>([]);
  sales = signal<Sale[]>([]);
  // Sorties de caisse du jour (somme et nombre renvoyés par GET /expenses).
  depenses = signal<number>(0);
  nombreDepenses = signal<number>(0);
  statusFilter = signal<TABLE_ETAT | null>(null);

  readonly tablesServies = computed(
    // Real tables only: a second customer split off T3 ("T3-B") is still T3.
    () =>
      this.tables().filter((table) => !table.isVirtual && table.etat !== TABLE_ETAT.LIBRE).length,
  );

  readonly chiffreAffaires = computed(() => this.sales().reduce((sum, sale) => sum + sale.total, 0));
  readonly commandes = computed(() => this.sales().length);
  readonly panierMoyen = computed(() =>
    this.commandes() === 0 ? 0 : Math.round(this.chiffreAffaires() / this.commandes()),
  );
  readonly revenuNet = computed(() => this.chiffreAffaires() - this.depenses());

  /** CA du jour par département figé sur les lignes de vente, du plus gros au plus petit. */
  readonly caParDepartement = computed(() => {
    const byName = new Map<string, number>();
    for (const sale of this.sales()) {
      for (const item of sale.items) {
        const name = item.departmentName || 'Sans département';
        byName.set(name, (byName.get(name) ?? 0) + item.unitPrice * item.quantity);
      }
    }
    const total = [...byName.values()].reduce((sum, amount) => sum + amount, 0);
    return [...byName.entries()]
      .map(([name, amount]) => ({ name, amount, share: total ? Math.round((amount / total) * 100) : 0 }))
      .sort((a, b) => b.amount - a.amount);
  });

  readonly filteredTables = computed(() => {
    const filter = this.statusFilter();
    return filter ? this.tables().filter((table) => table.etat === filter) : this.tables();
  });

  ngOnInit(): void {
    this.refresh();
    // Synchronisation automatique : tables/ventes changent en continu pendant
    // le service (autre caissier, autre serveur sur le mobile).
    this.pollingId = setInterval(() => this.refresh(), 5000);
  }

  ngOnDestroy(): void {
    if (this.pollingId) clearInterval(this.pollingId);
  }

  private refresh(): void {
    this.tablesService.findAll().subscribe({
      next: (response) => this.tables.set(response.data ?? []),
    });

    this.salesService.findAll({ date: todayIso(), limit: 100 }).subscribe({
      next: (response) => this.sales.set(response.data?.data ?? []),
    });

    this.expensesService.findAll({ date: todayIso(), limit: 1 }).subscribe({
      next: (response) => {
        this.depenses.set(response.data?.meta.totalAmount ?? 0);
        this.nombreDepenses.set(response.data?.meta.total ?? 0);
      },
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
