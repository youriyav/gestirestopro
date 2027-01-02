import { CanDirective } from '@app/shared/directives/can.directive';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Recipe, RecipesService } from '@app/core/services/recipes.service';
import { StockItem, StockItemsService } from '@app/core/services/stock-items.service';
import { ToastService } from '@app/shared/services/toast.service';
import { recipeUnitLabel, recipeUnitsForItem } from '@app/shared/helpers/units';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';

type RecipeFilter = 'all' | 'with' | 'without';

@Component({
  selector: 'app-recipes-page',
  standalone: true,
  imports: [CanDirective, CommonModule, ReactiveFormsModule, DeleteConfirmationModal],
  templateUrl: './recipes-page.component.html',
})
export class RecipesPageComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly recipesService = inject(RecipesService);
  private readonly stockItemsService = inject(StockItemsService);
  private readonly toastService = inject(ToastService);

  recipes = signal<Recipe[]>([]);
  stockItems = signal<StockItem[]>([]);
  loading = signal(true);
  saving = signal(false);
  editing = signal<Recipe | null>(null);
  pendingDelete = signal<Recipe | null>(null);
  deleting = signal(false);
  search = signal('');
  /** Recette saisie, ou portion d'un autre plat. */
  mode = signal<'own' | 'portion'>('own');
  baseId = signal('');
  factor = signal<number | null>(0.5);
  readonly factorShortcuts = [
    { value: 0.5, label: '1/2' },
    { value: 0.25, label: '1/4' },
  ];

  /** Les plats dont on peut reprendre la recette : une recette propre, et pas soi-même. */
  readonly baseOptions = computed(() =>
    this.recipes().filter(
      (r) => !r.portionOf && r.ingredients.length > 0 && r.menuItemId !== this.editing()?.menuItemId,
    ),
  );

  /** Les portions qui dépendent du plat en cours d'édition. */
  readonly editingDependents = computed(() => this.dependentsOf(this.editing()));

  readonly portionPreview = computed(() => {
    const base = this.recipes().find((r) => r.menuItemId === this.baseId());
    const factor = this.factor();
    if (!base || !factor || factor <= 0) return [];
    return base.ingredients.map((i) => ({ ...i, quantity: Math.round(i.quantity * factor * 1e6) / 1e6 }));
  });

  readonly deleteMessage = computed(() => {
    const recipe = this.pendingDelete();
    if (!recipe) return '';
    const dependents = this.dependentsOf(recipe).map((r) => r.name);
    const warning = dependents.length
      ? ` Les portions ${dependents.join(', ')} ne décompteront plus rien tant qu'il n'a pas de recette.`
      : '';
    return `Supprimer la recette de « ${recipe.name} » ? Il ne décomptera plus rien du stock.${warning}`;
  });
  filter = signal<RecipeFilter>('all');

  readonly filters: { value: RecipeFilter; label: string }[] = [
    { value: 'all', label: 'Tous les plats' },
    { value: 'with', label: 'Avec recette' },
    { value: 'without', label: 'Sans recette' },
  ];

  readonly visibleRecipes = computed(() => {
    const term = this.search().trim().toLowerCase();
    const filter = this.filter();
    return this.recipes().filter(
      (recipe) =>
        recipe.name.toLowerCase().includes(term) &&
        (filter === 'all' || (filter === 'with') === this.hasRecipe(recipe)),
    );
  });

  readonly lines = new FormArray<FormGroup>([]);
  readonly form = new FormGroup({ lines: this.lines });

  ngOnInit(): void {
    forkJoin({ recipes: this.recipesService.findAll(), stockItems: this.stockItemsService.findAll() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ recipes, stockItems }) => {
          this.recipes.set(recipes.data ?? []);
          this.stockItems.set(stockItems.data ?? []);
        },
        error: () => this.toastService.error('Impossible de charger les recettes.'),
      });
  }

  open(recipe: Recipe): void {
    this.lines.clear();
    for (const ingredient of recipe.ingredients) {
      this.lines.push(this.buildLine(ingredient.stockItemId, ingredient.quantity, ingredient.unit));
    }
    if (recipe.ingredients.length === 0) this.addLine();
    this.mode.set(recipe.portionOf ? 'portion' : 'own');
    this.baseId.set(recipe.portionOf?.menuItemId ?? '');
    this.factor.set(recipe.portionOf?.factor ?? 0.5);
    this.editing.set(recipe);
  }

  close(): void {
    this.editing.set(null);
  }

  addLine(): void {
    this.lines.push(this.buildLine('', null, ''));
  }

  removeLine(index: number): void {
    this.lines.removeAt(index);
  }

  /** Un autre produit = une autre famille d'unités : repartir sur son unité par défaut. */
  onStockItemChange(line: FormGroup): void {
    const stockItem = this.stockItemOf(line);
    line.patchValue({ unit: stockItem ? recipeUnitsForItem(stockItem)[0] : '' });
  }

  unitsFor(line: FormGroup): string[] {
    const stockItem = this.stockItemOf(line);
    if (!stockItem) return [];
    const units = recipeUnitsForItem(stockItem);
    const current: string = line.value.unit;
    return current && !units.includes(current) ? [...units, current] : units;
  }

  /** Un produit ne peut figurer qu'une fois dans une recette. */
  isTaken(stockItemId: string, line: FormGroup): boolean {
    return this.lines.controls.some((other) => other !== line && other.value.stockItemId === stockItemId);
  }

  unitLabel(unit: string, stockItemId: string): string {
    return recipeUnitLabel(unit, this.stockItems().find((item) => item.id === stockItemId));
  }

  /** Bouteille sans mesure de détail : elle ne se dose qu'en cl. */
  lacksMeasure(line: FormGroup): boolean {
    const item = this.stockItemOf(line);
    return !!item?.containerVolumeCl && !item.servingMeasure;
  }

  hasRecipe(recipe: Recipe): boolean {
    return recipe.ingredients.length > 0 || !!recipe.portionOf;
  }

  summary(recipe: Recipe): string {
    const list = recipe.ingredients.map((i) => `${i.name} ${i.quantity} ${this.unitLabel(i.unit, i.stockItemId)}`).join(' · ');
    const portion = recipe.portionOf;
    if (!portion) return list;
    return `${portion.factor} × ${portion.name} : ${list || 'sans recette pour le moment'}`;
  }

  submit(): void {
    const recipe = this.editing();
    if (!recipe) return;
    const isPortion = this.mode() === 'portion';
    const factor = this.factor();
    if (isPortion && (!this.baseId() || !factor || factor <= 0)) {
      this.toastService.error('Choisissez le plat de base et un coefficient.');
      return;
    }
    if (!isPortion && this.form.invalid) {
      this.form.markAllAsTouched();
      this.toastService.error('Complétez le produit et la quantité de chaque ligne.');
      return;
    }

    this.saving.set(true);
    const request = isPortion
      ? this.recipesService.replace(recipe.menuItemId, [], { menuItemId: this.baseId(), factor: factor! })
      : this.recipesService.replace(recipe.menuItemId, this.lines.getRawValue() as never);
    request
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (response) => {
          const saved = response.data!;
          this.toastService.success(this.hasRecipe(saved) ? 'Recette enregistrée.' : 'Recette supprimée.');
          this.close();
          this.applySaved(saved);
        },
        error: (error) => {
          this.toastService.error(error?.error?.message || "Impossible d'enregistrer la recette.");
        },
      });
  }

  cancelDelete(): void {
    if (!this.deleting()) this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const recipe = this.pendingDelete();
    if (!recipe || this.deleting()) return;
    this.deleting.set(true);
    this.recipesService
      .replace(recipe.menuItemId, [])
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: (response) => {
          const saved = response.data!;
          this.applySaved(saved);
          this.pendingDelete.set(null);
          this.close();
          this.toastService.success('Recette supprimée.');
        },
        error: (error) => {
          this.pendingDelete.set(null);
          this.toastService.error(error?.error?.message || 'Impossible de supprimer la recette.');
        },
      });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.editing()) this.close();
  }

  private dependentsOf(recipe: Recipe | null): Recipe[] {
    return recipe ? this.recipes().filter((r) => r.portionOf?.menuItemId === recipe.menuItemId) : [];
  }

  /** Met la ligne à jour ; les portions d'une base modifiée sont recalculées par le serveur. */
  private applySaved(saved: Recipe): void {
    this.recipes.update((list) => list.map((r) => (r.menuItemId === saved.menuItemId ? saved : r)));
    if (this.dependentsOf(saved).length) {
      this.recipesService.findAll().subscribe({
        next: (response) => this.recipes.set(response.data ?? []),
        error: () => this.toastService.error('Rechargez la page pour voir les portions à jour.'),
      });
    }
  }

  private stockItemOf(line: FormGroup): StockItem | undefined {
    return this.stockItems().find((item) => item.id === line.value.stockItemId);
  }

  private buildLine(stockItemId: string, quantity: number | null, unit: string): FormGroup {
    return this.fb.group({
      stockItemId: [stockItemId, Validators.required],
      quantity: [quantity, [Validators.required, Validators.min(0.000001)]],
      unit: [unit, Validators.required],
    });
  }
}
