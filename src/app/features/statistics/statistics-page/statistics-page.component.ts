import { Component, OnInit, inject, signal } from '@angular/core';
import { DepartmentsService, Department } from '@app/core/services/departments.service';
import { UsersService, User } from '@app/core/services/users.service';
import { ToastService } from '@app/shared/services/toast.service';
import { USER_ROLES } from '@app/shared/enums';
import { ProductSalesTableComponent } from '../product-sales-table/product-sales-table.component';
import { StatisticsFilters } from '../statistics-filters';

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Filtres en tête, puis un composant par tableau ou graphe, qui reçoit `filters`. */
@Component({
  selector: 'app-statistics-page',
  standalone: true,
  imports: [ProductSalesTableComponent],
  templateUrl: './statistics-page.component.html',
})
export class StatisticsPageComponent implements OnInit {
  private readonly departmentsService = inject(DepartmentsService);
  private readonly usersService = inject(UsersService);
  private readonly toastService = inject(ToastService);

  departments = signal<Department[]>([]);
  cashiers = signal<User[]>([]);
  filters = signal<StatisticsFilters>({
    from: todayIso(),
    to: todayIso(),
    departmentId: '',
    cashierId: '',
  });

  ngOnInit(): void {
    this.departmentsService.findAll().subscribe({
      next: (response) => this.departments.set(response.data ?? []),
      error: () => this.toastService.error('Impossible de charger les départements.'),
    });
    this.usersService.findAll().subscribe({
      next: (response) => {
        const users = response.data ?? [];
        this.cashiers.set(users.filter((u) => u.role === USER_ROLES.CASHIER));
      },
      error: () => this.toastService.error('Impossible de charger les caissiers.'),
    });
  }

  onDateChange(key: 'from' | 'to', field: HTMLInputElement): void {
    // Champ effacé : on remet la date précédente, une période a toujours deux bornes.
    if (!field.value) field.value = this.filters()[key];
    else this.updateFilters({ [key]: field.value });
  }

  updateFilters(changes: Partial<StatisticsFilters>): void {
    this.filters.update((filters) => ({ ...filters, ...changes }));
  }
}
