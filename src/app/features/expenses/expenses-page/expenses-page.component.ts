import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ExpensesService, Expense } from '@app/core/services/expenses.service';
import { UsersService, User } from '@app/core/services/users.service';
import { ToastService } from '@app/shared/services/toast.service';
import { USER_ROLES } from '@app/shared/enums';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';
import { TrashIcon } from '@app/components/ui/icons/trash/trash.icon';

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Sorties de caisse saisies par les caissiers sur le mobile. Le caissier ne
 * peut ni modifier ni supprimer une dépense : seul le propriétaire (ou le
 * super-admin) supprime ici une saisie erronée.
 */
@Component({
  selector: 'app-expenses-page',
  standalone: true,
  imports: [CanDirective, CommonModule, DeleteConfirmationModal, TrashIcon],
  templateUrl: './expenses-page.component.html',
  styleUrl: './expenses-page.component.css',
})
export class ExpensesPageComponent implements OnInit, OnDestroy {
  private readonly expensesService = inject(ExpensesService);
  private readonly usersService = inject(UsersService);
  private readonly toastService = inject(ToastService);

  private pollingId?: ReturnType<typeof setInterval>;

  expenses = signal<Expense[]>([]);
  count = signal<number>(0);
  totalAmount = signal<number>(0);
  isLoading = signal<boolean>(false);
  cashiers = signal<User[]>([]);

  selectedDate = signal<string>(todayIso());
  selectedCashierId = signal<string>('');

  pendingDelete = signal<Expense | null>(null);
  isDeleting = signal<boolean>(false);

  ngOnInit(): void {
    this.loadCashiers();
    this.load();
    // Synchronisation automatique : les caissiers saisissent des dépenses
    // depuis le mobile pendant que cette page reste ouverte.
    this.pollingId = setInterval(() => this.load(true), 5000);
  }

  ngOnDestroy(): void {
    if (this.pollingId) clearInterval(this.pollingId);
  }

  loadCashiers(): void {
    this.usersService.findAll().subscribe({
      next: (response) => {
        const users = response.data ?? [];
        this.cashiers.set(users.filter((u) => u.role === USER_ROLES.CASHIER));
      },
      error: () => this.toastService.error('Impossible de charger les caissiers.'),
    });
  }

  load(silent = false): void {
    if (!silent) this.isLoading.set(true);
    this.expensesService
      .findAll({
        date: this.selectedDate() || undefined,
        cashierId: this.selectedCashierId() || undefined,
        limit: 100,
      })
      .subscribe({
        next: (response) => {
          this.expenses.set(response.data?.data ?? []);
          this.count.set(response.data?.meta.total ?? 0);
          this.totalAmount.set(response.data?.meta.totalAmount ?? 0);
          if (!silent) this.isLoading.set(false);
        },
        error: () => {
          if (!silent) {
            this.toastService.error('Impossible de charger les dépenses.');
            this.isLoading.set(false);
          }
        },
      });
  }

  onDateChange(value: string): void {
    this.selectedDate.set(value);
    this.load();
  }

  onCashierChange(value: string): void {
    this.selectedCashierId.set(value);
    this.load();
  }

  cashierName(expense: Expense): string {
    return expense.cashier ? `${expense.cashier.first_name} ${expense.cashier.last_name}` : '—';
  }

  askDelete(expense: Expense): void {
    this.pendingDelete.set(expense);
  }

  cancelDelete(): void {
    if (!this.isDeleting()) this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const expense = this.pendingDelete();
    if (!expense) return;
    this.isDeleting.set(true);
    this.expensesService.remove(expense.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.pendingDelete.set(null);
        this.toastService.success('Dépense supprimée.');
        this.load(true);
      },
      error: () => {
        this.isDeleting.set(false);
        this.toastService.error('Impossible de supprimer la dépense.');
      },
    });
  }

  deleteMessage(): string {
    const expense = this.pendingDelete();
    if (!expense) return '';
    return `Supprimer la dépense « ${expense.reason} » de ${expense.amount.toLocaleString('fr-FR')} F ? Elle ne sera plus comptée dans le tableau de bord.`;
  }
}
