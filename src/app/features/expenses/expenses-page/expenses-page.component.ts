import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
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

/** La date choisie, à l'heure actuelle (une date passée garde l'heure de saisie). */
function atCurrentTime(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date();
  date.setFullYear(year, month - 1, day);
  return date;
}

/**
 * Sorties de caisse, saisies sur le mobile ou ici. Le caissier ne peut ni
 * modifier ni supprimer une dépense : la suppression d'une saisie erronée est
 * réservée au propriétaire, au super-admin et au superviseur autorisé.
 */
@Component({
  selector: 'app-expenses-page',
  standalone: true,
  imports: [CanDirective, CommonModule, ReactiveFormsModule, DeleteConfirmationModal, TrashIcon],
  templateUrl: './expenses-page.component.html',
  styleUrl: './expenses-page.component.css',
})
export class ExpensesPageComponent implements OnInit, OnDestroy {
  private readonly expensesService = inject(ExpensesService);
  private readonly usersService = inject(UsersService);
  private readonly toastService = inject(ToastService);

  private readonly fb = inject(FormBuilder).nonNullable;

  readonly form = this.fb.group({
    amount: this.fb.control<number | null>(null, [
      Validators.required,
      Validators.min(1),
      Validators.pattern(/^\d+$/),
    ]),
    reason: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    date: [todayIso(), Validators.required],
  });

  isFormOpen = signal<boolean>(false);
  isSaving = signal<boolean>(false);
  today = signal<string>(todayIso());
  private clientId = '';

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

  openForm(): void {
    this.today.set(todayIso());
    this.form.reset({ amount: null, reason: '', date: this.today() });
    this.clientId = `expense-web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.isFormOpen.set(true);
  }

  closeForm(): void {
    if (!this.isSaving()) this.isFormOpen.set(false);
  }

  submit(): void {
    const { amount, reason, date } = this.form.getRawValue();
    if (this.form.invalid || amount === null || date > this.today()) {
      this.form.markAllAsTouched();
      return;
    }
    this.isSaving.set(true);
    this.expensesService
      .create({
        clientId: this.clientId,
        amount,
        reason: reason.trim(),
        spentAt: atCurrentTime(date).toISOString(),
      })
      .subscribe({
        next: () => {
          this.isSaving.set(false);
          this.isFormOpen.set(false);
          this.toastService.success('Dépense enregistrée.');
          this.selectedDate.set(date);
          this.selectedCashierId.set('');
          this.load();
        },
        error: () => {
          this.isSaving.set(false);
          this.toastService.error("Impossible d'enregistrer la dépense.");
        },
      });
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
