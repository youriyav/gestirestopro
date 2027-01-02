import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { StockItem, StockItemsService } from '@app/core/services/stock-items.service';
import {
  Cashier,
  CashierBalance,
  CashierMovementType,
  CashierStockMovement,
  CashierStockService,
} from '@app/core/services/cashier-stock.service';
import { formatStockQuantity, quantityTolerance } from '@app/shared/helpers/units';
import { BottleInputComponent } from '@app/components/ui/bottle-input/bottle-input.component';
import { ToastService } from '@app/shared/services/toast.service';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';

const CASHIER_MOVEMENT_LABELS: Record<CashierMovementType, string> = {
  attribution: 'Attribution',
  retour: 'Retour',
  vente: 'Vente',
  commande: 'Commande sur table',
  annulation: 'Annulation de commande',
};

@Component({
  selector: 'app-dotations-page',
  standalone: true,
  imports: [CanDirective, CommonModule, ReactiveFormsModule, DeleteConfirmationModal, BottleInputComponent],
  templateUrl: './dotations-page.component.html',
  styleUrl: './dotations-page.component.css',
})
export class DotationsPageComponent implements OnInit {
  items = signal<StockItem[]>([]);
  cashiers = signal<Cashier[]>([]);
  selectedCashierId = signal<string | null>(null);
  balances = signal<CashierBalance[]>([]);
  cashierMovements = signal<CashierStockMovement[]>([]);
  loadingBalances = signal(false);
  savingAllocation = signal(false);
  allocationMode = signal<'allocate' | 'return' | null>(null);
  allocationForm: FormGroup;

  /** Ligne en cours de modification (formulaire en place). */
  editingItemId = signal<string | null>(null);
  editForm: FormGroup;
  savingEdit = signal(false);

  /** Confirmation de réinitialisation : une ligne, ou toutes (`'all'`). */
  pendingReset = signal<CashierBalance | 'all' | null>(null);
  isResetting = signal(false);

  readonly cashierMovementLabels = CASHIER_MOVEMENT_LABELS;
  readonly format = formatStockQuantity;
  /** Filtre produit : dotation, historique et total vendu affichés. */
  productFilter = signal('');
  readonly visibleBalances = computed(() => this.balances().filter((b) => this.matchesProduct(b.name)));
  readonly visibleMovements = computed(() =>
    this.cashierMovements().filter((m) => this.matchesProduct(m.stockItem?.name)),
  );
  readonly totalSoldCost = computed(() =>
    this.visibleBalances().reduce((sum, balance) => sum + (balance.soldCost ?? 0), 0),
  );

  /** Produits proposés : les produits finis pour une attribution, ce que le caissier détient pour un retour. */
  readonly allocationOptions = computed(() =>
    this.allocationMode() === 'return'
      ? this.balances()
          .filter((b) => b.quantity > quantityTolerance(b.containerVolumeCl))
          .map((b) => ({ id: b.stockItemId, name: b.name, unit: b.unit, containerVolumeCl: b.containerVolumeCl, servingMeasure: b.servingMeasure }))
      : this.items().map((i) => ({ id: i.id, name: i.name, unit: i.unit, containerVolumeCl: i.containerVolumeCl, servingMeasure: i.servingMeasure })),
  );

  private matchesProduct(name: string | undefined): boolean {
    const query = this.productFilter().trim().toLowerCase();
    return !query || (name ?? '').toLowerCase().includes(query);
  }

  /** Contenance du produit choisi dans le formulaire (bouteilles + cl), sinon null. */
  allocationVolume(): number | null {
    const id = this.allocationForm.value.stockItemId;
    return this.allocationOptions().find((option) => option.id === id)?.containerVolumeCl ?? null;
  }

  allocationMeasure() {
    const id = this.allocationForm.value.stockItemId;
    return this.allocationOptions().find((option) => option.id === id)?.servingMeasure ?? null;
  }

  /** Vendu au-delà de la dotation (les résidus d'arrondi des doses ne comptent pas). */
  isOverdrawn(balance: CashierBalance): boolean {
    return balance.quantity < -quantityTolerance(balance.containerVolumeCl);
  }

  constructor(
    private fb: FormBuilder,
    private stockItemsService: StockItemsService,
    private cashierStockService: CashierStockService,
    private toastService: ToastService,
  ) {
    this.allocationForm = this.fb.group({
      stockItemId: ['', [Validators.required]],
      quantity: [null, [Validators.required, Validators.min(0.001)]],
      reason: [''],
    });
    this.editForm = this.fb.group({
      quantity: [null, [Validators.required, Validators.min(0)]],
      reason: [''],
    });
  }

  ngOnInit(): void {
    this.loadItems();
    this.cashierStockService.findCashiers().subscribe({
      next: (response) => {
        this.cashiers.set(response.data ?? []);
        const first = response.data?.[0];
        if (first) this.selectCashier(first.id);
      },
      error: () => this.toastService.error('Impossible de charger les caissiers.'),
    });
  }

  private loadItems(): void {
    this.stockItemsService.findAll().subscribe({
      next: (response) => this.items.set((response.data ?? []).filter((item) => item.kind !== 'ingredient')),
      error: () => this.toastService.error('Impossible de charger le stock.'),
    });
  }

  selectCashier(cashierId: string): void {
    this.selectedCashierId.set(cashierId);
    this.allocationMode.set(null);
    this.editingItemId.set(null);
    this.pendingReset.set(null);
    this.refreshCashier(cashierId);
  }

  private refreshCashier(cashierId: string): void {
    this.loadingBalances.set(true);
    this.cashierStockService
      .findBalances(cashierId)
      .pipe(finalize(() => this.loadingBalances.set(false)))
      .subscribe({
        next: (response) => this.balances.set(response.data ?? []),
        error: () => this.toastService.error('Impossible de charger la dotation.'),
      });
    this.cashierStockService.findMovements(cashierId).subscribe({
      next: (response) => this.cashierMovements.set(response.data ?? []),
      error: () => this.toastService.error("Impossible de charger l'historique de la dotation."),
    });
  }

  openAllocation(mode: 'allocate' | 'return'): void {
    this.allocationMode.set(mode);
    this.allocationForm.reset({ stockItemId: '', quantity: null, reason: '' });
  }

  closeAllocation(): void {
    this.allocationMode.set(null);
  }

  submitAllocation(): void {
    const cashierId = this.selectedCashierId();
    const mode = this.allocationMode();
    if (!cashierId || !mode || this.allocationForm.invalid) {
      this.allocationForm.markAllAsTouched();
      return;
    }

    const { stockItemId, quantity, reason } = this.allocationForm.value;
    const dto = { cashierId, stockItemId, quantity: Number(quantity), ...(reason ? { reason } : {}) };
    const request =
      mode === 'allocate' ? this.cashierStockService.allocate(dto) : this.cashierStockService.returnToCentral(dto);

    this.savingAllocation.set(true);
    request.pipe(finalize(() => this.savingAllocation.set(false))).subscribe({
      next: () => {
        this.toastService.success(mode === 'allocate' ? 'Produit attribué.' : 'Retour enregistré.');
        this.closeAllocation();
        this.refreshCashier(cashierId);
        this.loadItems(); // le stock central a changé
      },
      error: (error) => {
        const message = (error as { error?: { message?: string } })?.error?.message;
        this.toastService.error(message || "Impossible d'enregistrer l'opération.");
      },
    });
  }

  // ----- Modifier une ligne -----

  startEdit(balance: CashierBalance): void {
    this.allocationMode.set(null);
    this.editForm.reset({ quantity: balance.quantity, reason: '' });
    this.editingItemId.set(balance.stockItemId);
  }

  cancelEdit(): void {
    this.editingItemId.set(null);
  }

  submitEdit(): void {
    const cashierId = this.selectedCashierId();
    const stockItemId = this.editingItemId();
    if (!cashierId || !stockItemId || this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }
    const { quantity, reason } = this.editForm.value;
    this.savingEdit.set(true);
    this.cashierStockService
      .setQuantity({ cashierId, stockItemId, quantity: Number(quantity), ...(reason ? { reason } : {}) })
      .pipe(finalize(() => this.savingEdit.set(false)))
      .subscribe({
        next: () => {
          this.toastService.success('Dotation modifiée.');
          this.editingItemId.set(null);
          this.refreshCashier(cashierId);
          this.loadItems();
        },
        error: (error) => this.toastService.error(this.errorMessage(error, 'Impossible de modifier la dotation.')),
      });
  }

  // ----- Réinitialiser -----

  askReset(target: CashierBalance | 'all'): void {
    this.pendingReset.set(target);
  }

  cancelReset(): void {
    if (!this.isResetting()) this.pendingReset.set(null);
  }

  readonly resetMessage = computed(() => {
    const target = this.pendingReset();
    if (target === 'all') {
      return 'Réinitialiser toutes les dotations de ce caissier ? Les quantités restantes retourneront au stock central.';
    }
    return target
      ? `Réinitialiser la dotation « ${target.name} » ? La quantité restante retournera au stock central.`
      : '';
  });

  confirmReset(): void {
    const target = this.pendingReset();
    const cashierId = this.selectedCashierId();
    if (!target || !cashierId || this.isResetting()) return;

    this.isResetting.set(true);
    const request$: Observable<unknown> =
      target === 'all'
        ? this.cashierStockService.resetAll({ cashierId })
        : this.cashierStockService.reset({ cashierId, stockItemId: target.stockItemId });
    request$.pipe(finalize(() => this.isResetting.set(false))).subscribe({
      next: () => {
        this.toastService.success(target === 'all' ? 'Dotations réinitialisées.' : 'Dotation réinitialisée.');
        this.pendingReset.set(null);
        this.editingItemId.set(null);
        this.refreshCashier(cashierId);
        this.loadItems();
      },
      error: (error: unknown) => {
        this.pendingReset.set(null);
        this.toastService.error(this.errorMessage(error, 'Impossible de réinitialiser.'));
      },
    });
  }

  private errorMessage(error: unknown, fallback: string): string {
    return (error as { error?: { message?: string } })?.error?.message || fallback;
  }
}
