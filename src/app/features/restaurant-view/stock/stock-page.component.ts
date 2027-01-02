import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, HostListener, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import {
  StockItemsService,
  StockItem,
  StockMovement,
  StockMovementType,
  StockItemKind,
  STOCK_KIND_TABS,
} from '@app/core/services/stock-items.service';
import { ServingMeasure, ServingMeasuresService } from '@app/core/services/serving-measures.service';
import { Department, DepartmentsService } from '@app/core/services/departments.service';
import { formatStockQuantity } from '@app/shared/helpers/units';
import { BottleInputComponent } from '@app/components/ui/bottle-input/bottle-input.component';
import { ToastService } from '@app/shared/services/toast.service';
import { StockLevelModalComponent } from './stock-level-modal/stock-level-modal.component';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';

interface ItemDialogState {
  mode: 'create' | 'edit';
  item: StockItem | null;
}

const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  vente: 'Vente',
  reception: 'Réception',
  perte: 'Perte',
  ajustement: 'Ajustement',
  attribution: 'Attribution à un caissier',
  retour: 'Retour de caissier',
};

@Component({
  selector: 'app-stock-page',
  standalone: true,
  imports: [CanDirective, CommonModule, ReactiveFormsModule, DeleteConfirmationModal, StockLevelModalComponent, BottleInputComponent],
  templateUrl: './stock-page.component.html',
  styleUrl: './stock-page.component.css',
})
export class StockPageComponent implements OnInit {
  items = signal<StockItem[]>([]);
  pendingDelete = signal<StockItem | null>(null);
  isDeleting = signal(false);
  loading = signal(true);
  kind = signal<StockItemKind>('ingredient');
  readonly kindTabs = STOCK_KIND_TABS;
  departments = signal<Department[]>([]);
  search = signal('');
  /** '' = tous, 'none' = sans département, sinon l'id. */
  departmentFilter = signal('');
  readonly visibleItems = computed(() => {
    const query = this.search().trim().toLowerCase();
    const department = this.departmentFilter();
    return this.items().filter(
      (item) =>
        item.kind === this.kind() &&
        item.name.toLowerCase().includes(query) &&
        (!department || (item.departmentId ?? 'none') === department),
    );
  });

  itemDialog = signal<ItemDialogState | null>(null);
  levelItem = signal<StockItem | null>(null);
  itemForm: FormGroup;
  savingItem = signal(false);

  movementForm: FormGroup;
  savingMovement = signal(false);

  movements = signal<StockMovement[]>([]);
  loadingMovements = signal(false);

  measures = signal<ServingMeasure[]>([]);

  readonly movementTypeLabels = MOVEMENT_TYPE_LABELS;
  readonly format = formatStockQuantity;
  readonly lowStockCount = computed(() => this.items().filter((item) => item.belowThreshold).length);

  constructor(
    private fb: FormBuilder,
    private stockItemsService: StockItemsService,
    private toastService: ToastService,
    private servingMeasuresService: ServingMeasuresService,
    private departmentsService: DepartmentsService,
  ) {
    this.itemForm = this.fb.group({
      name: ['', [Validators.required]],
      kind: ['ingredient', [Validators.required]],
      unit: ['', [Validators.required]],
      alertThreshold: [0, [Validators.required, Validators.min(0)]],
      costPerUnit: [null],
      containerVolumeCl: [null, [Validators.min(1)]],
      servingMeasureId: [null],
      servingsPerBottle: [null, [Validators.min(0.5)]],
      departmentId: [null],
    });

    this.movementForm = this.fb.group({
      type: ['reception', [Validators.required]],
      quantity: [null, [Validators.required, Validators.min(0.001)]],
      reason: [''],
    });
  }

  ngOnInit(): void {
    this.loadAll();
    this.departmentsService.findAll().subscribe({
      next: (response) => this.departments.set(response.data ?? []),
      error: () => this.toastService.error('Impossible de charger les départements.'),
    });
    this.servingMeasuresService.findAll().subscribe({
      next: (response) => this.measures.set(response.data ?? []),
      error: () => this.toastService.error('Impossible de charger les mesures de détail.'),
    });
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

  /** Nom de la mesure choisie dans la fiche, sinon null. */
  chosenMeasure(): ServingMeasure | null {
    const id = this.itemForm.value.servingMeasureId;
    return this.measures().find((measure) => measure.id === id) ?? null;
  }

  /** Proposition à ajuster (70 cl ÷ 4 cl = 17,5, la bouteille en donne 18). */
  prefillServings(): void {
    const volume = this.itemForm.value.containerVolumeCl;
    const measure = this.chosenMeasure();
    this.itemForm.patchValue({
      servingsPerBottle: volume && measure ? Math.round((volume / measure.volumeCl) * 100) / 100 : null,
    });
  }

  departmentName(item: StockItem): string | null {
    return this.departments().find((department) => department.id === item.departmentId)?.name ?? null;
  }

  openCreateItem(): void {
    const filter = this.departmentFilter();
    const departmentId = filter && filter !== 'none' ? filter : null;
    this.itemForm.reset({ name: '', kind: this.kind(), unit: '', alertThreshold: 0, costPerUnit: null, containerVolumeCl: null, servingMeasureId: null, servingsPerBottle: null, departmentId });
    this.movements.set([]);
    this.itemDialog.set({ mode: 'create', item: null });
  }

  openEditItem(item: StockItem): void {
    this.itemForm.setValue({
      name: item.name,
      kind: item.kind,
      unit: item.unit,
      alertThreshold: item.alertThreshold,
      costPerUnit: item.costPerUnit ?? null,
      containerVolumeCl: item.containerVolumeCl ?? null,
      servingMeasureId: item.servingMeasureId ?? null,
      servingsPerBottle: item.servingsPerBottle ?? item.servingMeasure?.perBottle ?? null,
      departmentId: item.departmentId ?? null,
    });
    this.movementForm.reset({ type: 'reception', quantity: null, reason: '' });
    this.itemDialog.set({ mode: 'edit', item });
    this.loadMovements(item.id);
  }

  askDelete(item: StockItem): void {
    this.pendingDelete.set(item);
  }

  cancelDelete(): void {
    if (!this.isDeleting()) this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const item = this.pendingDelete();
    if (!item || this.isDeleting()) return;
    this.isDeleting.set(true);
    this.stockItemsService
      .delete(item.id)
      .pipe(finalize(() => this.isDeleting.set(false)))
      .subscribe({
        next: () => {
          this.items.update((list) => list.filter((i) => i.id !== item.id));
          this.pendingDelete.set(null);
          if (this.itemDialog()?.item?.id === item.id) this.closeItemDialog();
          this.toastService.success('Produit supprimé.');
        },
        error: (error) => {
          this.pendingDelete.set(null);
          this.toastService.error(this.extractErrorMessage(error, 'Impossible de supprimer le produit.'));
        },
      });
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
    const raw = this.itemForm.value;
    const containerVolumeCl = raw.kind === 'finished' ? raw.containerVolumeCl || null : null;
    const servingMeasureId = containerVolumeCl ? raw.servingMeasureId : null;
    const servingsPerBottle = servingMeasureId ? raw.servingsPerBottle || null : null;
    const value = { ...raw, containerVolumeCl, servingMeasureId, servingsPerBottle };
    this.savingItem.set(true);

    const request = dialog?.mode === 'edit' && dialog.item
      ? this.stockItemsService.update(dialog.item.id, value)
      : this.stockItemsService.create(value);

    request.pipe(finalize(() => this.savingItem.set(false))).subscribe({
      next: () => {
        this.kind.set(value.kind); // montrer l'onglet où le produit se trouve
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

  movementLabel(movement: StockMovement): string {
    if (movement.menuItemId) {
      return movement.type === 'retour' ? 'Annulation recette' : 'Consommation recette';
    }
    return this.movementTypeLabels[movement.type];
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
