import { Component, HostListener, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import {
  StockItemsService,
  StockItem,
  StockMovement,
  StockMovementType,
} from '@app/core/services/stock-items.service';
import { ToastService } from '@app/shared/services/toast.service';

interface ItemDialogState {
  mode: 'create' | 'edit';
  item: StockItem | null;
}

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  vente: 'Vente',
  reception: 'Réception',
  perte: 'Perte',
  ajustement: 'Ajustement',
};

@Component({
  selector: 'app-stock-page',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './stock-page.component.html',
  styleUrl: './stock-page.component.css',
})
export class StockPageComponent implements OnInit {
  items = signal<StockItem[]>([]);
  loading = signal(true);

  itemDialog = signal<ItemDialogState | null>(null);
  itemForm: FormGroup;
  savingItem = signal(false);

  movementForm: FormGroup;
  savingMovement = signal(false);

  movements = signal<StockMovement[]>([]);
  loadingMovements = signal(false);

  readonly movementTypeLabels = MOVEMENT_TYPE_LABELS;

  readonly lowStockCount = computed(() => this.items().filter((item) => item.belowThreshold).length);

  constructor(
    private fb: FormBuilder,
    private stockItemsService: StockItemsService,
    private toastService: ToastService,
  ) {
    this.itemForm = this.fb.group({
      name: ['', [Validators.required]],
      unit: ['', [Validators.required]],
      alertThreshold: [0, [Validators.required, Validators.min(0)]],
      costPerUnit: [null],
    });

    this.movementForm = this.fb.group({
      type: ['reception', [Validators.required]],
      quantity: [null, [Validators.required, Validators.min(0.001)]],
      reason: [''],
    });
  }

  ngOnInit(): void {
    this.loadAll();
  }

  private loadAll(): void {
    this.loading.set(true);
    this.stockItemsService
      .findAll()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => this.items.set(response.data ?? []),
        error: () => this.toastService.error('Impossible de charger le stock.'),
      });
  }

  // ----- Item dialog -----

  openCreateItem(): void {
    this.itemForm.reset({ name: '', unit: '', alertThreshold: 0, costPerUnit: null });
    this.movements.set([]);
    this.itemDialog.set({ mode: 'create', item: null });
  }

  openEditItem(item: StockItem): void {
    this.itemForm.setValue({
      name: item.name,
      unit: item.unit,
      alertThreshold: item.alertThreshold,
      costPerUnit: item.costPerUnit ?? null,
    });
    this.movementForm.reset({ type: 'reception', quantity: null, reason: '' });
    this.itemDialog.set({ mode: 'edit', item });
    this.loadMovements(item.id);
  }

  closeItemDialog(): void {
    this.itemDialog.set(null);
    this.movements.set([]);
  }

  submitItem(): void {
    if (this.itemForm.invalid) {
      this.itemForm.markAllAsTouched();
      return;
    }

    const dialog = this.itemDialog();
    const value = this.itemForm.value;
    this.savingItem.set(true);

    const request = dialog?.mode === 'edit' && dialog.item
      ? this.stockItemsService.update(dialog.item.id, value)
      : this.stockItemsService.create(value);

    request.pipe(finalize(() => this.savingItem.set(false))).subscribe({
      next: () => {
        this.toastService.success(dialog?.mode === 'edit' ? 'Produit mis à jour.' : 'Produit créé.');
        this.closeItemDialog();
        this.loadAll();
      },
      error: (error) => {
        this.toastService.error(this.extractErrorMessage(error, "Impossible d'enregistrer le produit."));
      },
    });
  }

  // ----- Movement -----

  submitMovement(): void {
    const dialog = this.itemDialog();
    if (!dialog?.item || this.movementForm.invalid) {
      this.movementForm.markAllAsTouched();
      return;
    }

    this.savingMovement.set(true);
    this.stockItemsService
      .recordMovement(dialog.item.id, this.movementForm.value)
      .pipe(finalize(() => this.savingMovement.set(false)))
      .subscribe({
        next: () => {
          this.toastService.success('Mouvement enregistré.');
          this.movementForm.reset({ type: 'reception', quantity: null, reason: '' });
          this.loadMovements(dialog.item!.id);
          this.loadAll();
        },
        error: (error) => {
          this.toastService.error(this.extractErrorMessage(error, "Impossible d'enregistrer le mouvement."));
        },
      });
  }

  private loadMovements(stockItemId: string): void {
    this.loadingMovements.set(true);
    this.stockItemsService
      .findMovements(stockItemId)
      .pipe(finalize(() => this.loadingMovements.set(false)))
      .subscribe({
        next: (response) => this.movements.set(response.data ?? []),
        error: () => this.toastService.error("Impossible de charger l'historique des mouvements."),
      });
  }

  movementAuthorLabel(movement: StockMovement): string {
    const user = movement.createdByUser;
    if (!user) return '—';
    return `${user.first_name} ${user.last_name}`.trim();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.itemDialog()) {
      this.closeItemDialog();
    }
  }

  private extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { error?: { message?: string } })?.error?.message;
    return message || fallback;
  }
}
