import { AuthService } from '@app/core/services/auth.service';
import { CanDirective } from '@app/shared/directives/can.directive';
import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  computed,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, forkJoin, of } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';
import {
  MenuCategoriesService,
  MenuCategory,
} from '@app/core/services/menu-categories.service';
import {
  CreateMenuItemDto,
  MenuItemsService,
  MenuItem,
  UpdateMenuItemDto,
} from '@app/core/services/menu-items.service';
import { ServingMeasure, ServingMeasuresService } from '@app/core/services/serving-measures.service';
import { StockItemsService, StockItem } from '@app/core/services/stock-items.service';
import { DepartmentsService, Department } from '@app/core/services/departments.service';
import { MenusService, Menu, MenuEntry, MenuEntryInput, ResolvedMenu } from '@app/core/services/menus.service';
import { ToastService } from '@app/shared/services/toast.service';
import { DeleteConfirmationModal } from '@component/ui/delete-confirmation-modal/delete-confirmation-modal';
import { CategoryIcon } from '@app/components/ui/icons/category/category.icon';
import { DishIcon } from '@app/components/ui/icons/dish/dish.icon';
import { CloseIcon } from '@app/components/ui/icons/close/close';
import { RevenueIcon } from '@app/components/ui/icons/revenue/revenue.icon';
import { PencilIcon } from '@app/components/ui/icons/pencil/pencil.icon';
import { CopyIcon } from '@app/components/ui/icons/copy/copy.icon';
import { TrashIcon } from '@app/components/ui/icons/trash/trash.icon';

interface PendingDelete {
  /** 'unlinkCategory' = remove a category (and its dishes) from the selected menu only. */
  type: 'category' | 'unlinkCategory' | 'item' | 'menu';
  id: string;
  label: string;
}

/** A catalog dish as seen in the selected menu. */
export interface DishRow extends MenuItem {
  inMenu: boolean;
  /** Price / availability in the selected menu (catalog values when not in it). */
  menuPrice: number;
  menuAvailable: boolean;
}

/** Where a new category / dish goes: every menu, or one chosen menu. */
type MenuScope = 'all' | 'menu';

/** The selected menu as loaded from GET menus/:id/resolved. */
interface LoadedMenu {
  entries: Map<string, MenuEntry>;
  categoryIds: Set<string>;
}

interface MenuDialogState {
  mode: 'create' | 'edit';
  id: string | null;
}

type AvailabilityFilter = 'all' | 'on' | 'off';
type ViewMode = 'list' | 'grid';

interface DishDialogState {
  mode: 'create' | 'edit';
  id: string | null;
}

interface CategoryDialogState {
  mode: 'create' | 'edit';
  id: string | null;
}

const VIEW_STORAGE_KEY = 'admin-menu-view';

/** The selected menu's entries (by dish id) and category ids, from GET menus/:id/resolved. */
function toLoadedMenu(menuId: string, resolved: ResolvedMenu | undefined): LoadedMenu {
  const entries = new Map<string, MenuEntry>();
  const categoryIds = new Set<string>();
  for (const category of resolved?.categories ?? []) {
    categoryIds.add(category.id);
    for (const item of category.items) {
      entries.set(item.id, {
        id: '',
        menuId,
        menuItemId: item.id,
        price: item.price,
        isAvailable: item.isAvailable,
        order: item.order,
      });
    }
  }
  return { entries, categoryIds };
}

function formatFcfa(value: number): string {
  return `${Math.round(value).toLocaleString('fr-FR').replace(/ | /g, ' ')} FCFA`;
}

@Component({
  selector: 'app-admin-menu',
  standalone: true,
  imports: [CanDirective, 
    CommonModule,
    ReactiveFormsModule,
    DeleteConfirmationModal,
    CategoryIcon,
    DishIcon,
    CloseIcon,
    RevenueIcon,
    PencilIcon,
    CopyIcon,
    TrashIcon,
  ],
  templateUrl: './admin-menu.component.html',
  styleUrl: './admin-menu.component.css',
})
export class AdminMenuComponent implements OnInit {
  readonly auth = inject(AuthService);

  categories = signal<MenuCategory[]>([]);
  items = signal<MenuItem[]>([]);
  stockItems = signal<StockItem[]>([]);
  servingMeasures = signal<ServingMeasure[]>([]);
  // Cuisine, Bar… (gérés dans Paramètres).
  departments = signal<Department[]>([]);
  loading = signal(true);

  // Menus (per-room price lists): the page always works on one selected menu.
  menus = signal<Menu[]>([]);
  selectedMenuId = signal<string | null>(null);
  /** Entries of the selected menu, by dish id. */
  entries = signal<Map<string, MenuEntry>>(new Map());
  /** Categories of the selected menu (each menu has its own). */
  menuCategoryIds = signal<Set<string>>(new Set());
  menuDialog = signal<MenuDialogState | null>(null);
  menuForm: FormGroup;
  savingMenu = signal(false);

  /** "Ajouter un plat existant" dialog: catalog dishes not yet in the selected menu. */
  existingDishDialog = signal(false);
  existingDishQuery = signal('');

  selectedCategoryId = signal<string | null>(null);
  query = signal('');
  availabilityFilter = signal<AvailabilityFilter>('all');
  view = signal<ViewMode>('list');

  dishDialog = signal<DishDialogState | null>(null);
  categoryDialog = signal<CategoryDialogState | null>(null);

  categoryForm: FormGroup;
  savingCategory = signal(false);

  itemForm: FormGroup;
  savingItem = signal(false);
  selectedFile = signal<File | null>(null);
  previewUrl = signal<string | null>(null);
  editingItemImageUrl = signal<string | null>(null);
  /** "Enregistrer et ajouter un autre": a successful create keeps the dialog open, emptied. Kept across openings. */
  addAnother = signal(false);

  private readonly dishNameInput = viewChild<ElementRef<HTMLInputElement>>('dishNameInput');
  private readonly dishFileInput = viewChild<ElementRef<HTMLInputElement>>('dishFileInput');
  private readonly dishDialogPanel = viewChild<ElementRef<HTMLElement>>('dishDialogPanel');

  pendingDelete = signal<PendingDelete | null>(null);
  isDeleting = signal(false);

  readonly selectedCategory = computed(
    () => this.categories().find((c) => c.id === this.selectedCategoryId()) ?? null,
  );

  readonly selectedMenu = computed(
    () => this.menus().find((m) => m.id === this.selectedMenuId()) ?? null,
  );

  /** The selected menu's own categories, in catalog order. */
  readonly menuCategories = computed(() => {
    const ids = this.menuCategoryIds();
    return this.categories()
      .filter((category) => ids.has(category.id))
      .sort((a, b) => a.order - b.order);
  });

  /** Categories of other menus that can be added to the selected one. */
  readonly linkableCategories = computed(() => {
    const ids = this.menuCategoryIds();
    return this.categories().filter((category) => !ids.has(category.id));
  });

  /** Every catalog dish, with its price/availability in the selected menu. */
  readonly rows = computed<DishRow[]>(() => {
    const entries = this.entries();
    return this.items().map((item) => {
      const entry = entries.get(item.id);
      return {
        ...item,
        inMenu: !!entry,
        menuPrice: entry?.price ?? item.price,
        menuAvailable: entry?.isAvailable ?? false,
      };
    });
  });

  /** Dishes of the selected menu per category. */
  readonly categoryCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const row of this.rows()) {
      if (!row.inMenu) continue;
      counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1);
    }
    return counts;
  });

  /** Dishes of the selected menu only (other menus' dishes: "Ajouter un plat existant"). */
  readonly filteredDishes = computed(() => {
    const q = this.query().trim().toLowerCase();
    const filter = this.availabilityFilter();
    let list = this.rows().filter((row) => row.inMenu);
    list = q
      ? list.filter((row) => row.name.toLowerCase().includes(q))
      : list.filter((row) => row.categoryId === this.selectedCategoryId());

    if (filter === 'on') list = list.filter((row) => row.menuAvailable);
    if (filter === 'off') list = list.filter((row) => !row.menuAvailable);
    return this.sortDishes(list);
  });

  /** Catalog dishes not in the selected menu, for the "Ajouter un plat existant" dialog. */
  readonly addableDishes = computed(() => {
    const q = this.existingDishQuery().trim().toLowerCase();
    return this.rows().filter((row) => !row.inMenu && (!q || row.name.toLowerCase().includes(q)));
  });

  readonly panelTitle = computed(() =>
    this.query().trim() ? 'Résultats' : this.selectedCategory()?.name ?? '',
  );

  /** Figures for the selected menu. */
  readonly stats = computed(() => {
    const inMenu = this.rows().filter((row) => row.inMenu);
    const outOfStock = inMenu.filter((row) => !row.menuAvailable).length;
    const avgPrice = inMenu.length
      ? inMenu.reduce((sum, row) => sum + row.menuPrice, 0) / inMenu.length
      : 0;
    return {
      categories: this.menuCategories().length,
      dishes: inMenu.length,
      outOfStock,
      avgPrice: formatFcfa(avgPrice),
    };
  });

  private readonly injector = inject(Injector);

  constructor(
    private fb: FormBuilder,
    private menuCategoriesService: MenuCategoriesService,
    private menuItemsService: MenuItemsService,
    private stockItemsService: StockItemsService,
    private servingMeasuresService: ServingMeasuresService,
    private departmentsService: DepartmentsService,
    private menusService: MenusService,
    private toastService: ToastService,
  ) {
    this.menuForm = this.fb.group({
      name: ['', [Validators.required]],
      // Create: menu to copy dishes/prices from ('' = start empty).
      copyFromMenuId: [''],
      // Edit: make this menu the restaurant's default.
      isDefault: [false],
    });

    this.categoryForm = this.fb.group({
      // Create: a new category, or an existing one (from another menu) added to this menu.
      source: ['new'],
      existingCategoryId: [''],
      name: ['', [Validators.required]],
      icon: [''],
      departmentId: [null as string | null],
      // Create: every menu, or one chosen menu.
      scope: ['menu'],
      scopeMenuId: [''],
    });

    this.itemForm = this.fb.group({
      name: ['', [Validators.required]],
      categoryId: ['', [Validators.required]],
      price: [null, [Validators.required, Validators.min(0)]],
      unit: [''],
      description: [''],
      isAvailable: [true],
      // Edit: whether the dish is offered in the selected menu.
      inMenu: [true],
      // Create: every menu (same price), or one chosen menu.
      scope: ['menu'],
      scopeMenuId: [''],
      stockItemId: [null],
      // Create (or reuse) a stock product named after the dish, and link it.
      trackStock: [false],
      // Une fraction de bouteille a 6 décimales (2 cl sur 70 cl = 0,028571).
      stockQuantityPerSale: [1, [Validators.min(0.000001)]],
      stockServingCl: [null, [Validators.min(0.1)]],
      // Exception to the category's department; null = same as the category.
      departmentId: [null as string | null],
    });

    const storedView = localStorage.getItem(VIEW_STORAGE_KEY);
    if (storedView === 'list' || storedView === 'grid') {
      this.view.set(storedView);
    }
  }

  ngOnInit(): void {
    // Sans les mesures, la dose reste saisissable en cl.
    this.servingMeasuresService.findAll().subscribe({
      next: (response) => this.servingMeasures.set(response.data ?? []),
      error: () => {},
    });
    this.loadAll();
  }

  private loadAll(): void {
    this.loading.set(true);
    forkJoin({
      categories: this.menuCategoriesService.findAll(),
      items: this.menuItemsService.findAllAdmin(),
      stockItems: this.stockItemsService.findAll(),
      menus: this.menusService.findAll(),
      departments: this.departmentsService.findAll(),
    })
      .pipe(
        switchMap((data) => {
          const menus = data.menus.data ?? [];
          // Keep the current menu if it still exists, else the default one.
          const menuId =
            menus.find((m) => m.id === this.selectedMenuId())?.id ??
            menus.find((m) => m.isDefault)?.id ??
            menus[0]?.id ??
            null;
          const menu$: Observable<LoadedMenu> = menuId
            ? this.fetchMenu(menuId)
            : of({ entries: new Map<string, MenuEntry>(), categoryIds: new Set<string>() });
          return menu$.pipe(map((loaded) => ({ ...data, menus, menuId, loaded })));
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ categories, items, stockItems, menus, departments, menuId, loaded }) => {
          this.categories.set(categories.data ?? []);
          this.departments.set(departments.data ?? []);
          this.items.set(items.data ?? []);
          // Les ingrédients de cuisine passent par les recettes, pas par un lien direct.
          this.stockItems.set((stockItems.data ?? []).filter((item) => item.kind !== 'ingredient'));
          this.menus.set(menus);
          this.selectedMenuId.set(menuId);
          this.applyLoadedMenu(loaded);
        },
        error: () => {
          this.toastService.error('Impossible de charger le menu.');
        },
      });
  }

  /** The menu's own categories and dishes (with this menu's prices), in one call. */
  private fetchMenu(menuId: string): Observable<LoadedMenu> {
    return this.menusService.getResolved(menuId).pipe(map((response) => toLoadedMenu(menuId, response.data)));
  }

  /** Shows a loaded menu, keeping the selected category if it's one of this menu's. */
  private applyLoadedMenu(loaded: LoadedMenu): void {
    this.entries.set(loaded.entries);
    this.menuCategoryIds.set(loaded.categoryIds);
    const categories = this.menuCategories();
    if (!categories.some((category) => category.id === this.selectedCategoryId())) {
      this.selectedCategoryId.set(categories[0]?.id ?? null);
    }
  }

  // ----- Menus -----

  selectMenu(menu: Menu): void {
    if (menu.id === this.selectedMenuId()) return;
    this.selectedMenuId.set(menu.id);
    this.entries.set(new Map());
    this.menuCategoryIds.set(new Set());
    this.fetchMenu(menu.id).subscribe({
      next: (loaded) => {
        if (this.selectedMenuId() === menu.id) this.applyLoadedMenu(loaded);
      },
      error: () => this.toastService.error('Impossible de charger ce menu.'),
    });
  }

  openCreateMenu(): void {
    // A new menu starts empty unless the user picks one to copy.
    this.menuForm.reset({ name: '', copyFromMenuId: '', isDefault: false });
    this.menuDialog.set({ mode: 'create', id: null });
  }

  openEditMenu(menu: Menu): void {
    this.menuForm.reset({ name: menu.name, copyFromMenuId: '', isDefault: menu.isDefault });
    // The default menu can't be "un-defaulted": another menu takes the status instead.
    const isDefault = this.menuForm.get('isDefault');
    if (menu.isDefault) isDefault?.disable();
    else isDefault?.enable();
    this.menuDialog.set({ mode: 'edit', id: menu.id });
  }

  closeMenuDialog(): void {
    this.menuDialog.set(null);
  }

  submitMenu(): void {
    if (this.menuForm.invalid) {
      this.menuForm.markAllAsTouched();
      return;
    }

    const { name, copyFromMenuId, isDefault } = this.menuForm.value;
    const dialog = this.menuDialog();
    this.savingMenu.set(true);

    const request: Observable<Menu | undefined> =
      dialog?.mode === 'edit' && dialog.id
        ? this.menusService
            .update(dialog.id, isDefault ? { name, isDefault: true } : { name })
            .pipe(map((response) => response.data))
        : this.menusService
            // Copy (categories, dishes, prices) is done server-side in one transaction.
            .create({ name, order: this.menus().length, copyFromMenuId: copyFromMenuId || undefined })
            .pipe(map((response) => response.data));

    request.pipe(finalize(() => this.savingMenu.set(false))).subscribe({
      next: (menu) => {
        this.toastService.success(dialog?.mode === 'edit' ? 'Menu mis à jour.' : 'Menu créé.');
        this.closeMenuDialog();
        if (menu) this.selectedMenuId.set(menu.id);
        this.loadAll();
      },
      error: (error) => {
        this.toastService.error(this.extractErrorMessage(error, "Impossible d'enregistrer le menu."));
      },
    });
  }

  deleteMenuFromDialog(): void {
    const dialog = this.menuDialog();
    const menu = this.menus().find((m) => m.id === dialog?.id);
    if (menu && !menu.isDefault) {
      this.pendingDelete.set({ type: 'menu', id: menu.id, label: menu.name });
    }
  }

  // ----- Dishes in the selected menu (optimistic) -----

  addToMenu(row: DishRow): void {
    this.saveEntry(row, { price: row.menuPrice, isAvailable: true }, "Impossible d'ajouter cet article au menu.");
  }

  onPriceChange(row: DishRow, event: Event): void {
    const input = event.target as HTMLInputElement;
    const price = Number(input.value);
    if (!input.value || !Number.isFinite(price) || price < 0) {
      input.value = String(row.menuPrice);
      return;
    }
    if (price === row.menuPrice) return;
    this.saveEntry(row, { price: Math.round(price), isAvailable: row.menuAvailable }, 'Impossible de modifier le prix.');
  }

  toggleAvailability(row: DishRow): void {
    if (!row.inMenu) return;
    this.saveEntry(
      row,
      { price: row.menuPrice, isAvailable: !row.menuAvailable },
      'Impossible de mettre à jour la disponibilité.',
    );
  }

  removeFromMenu(row: DishRow): void {
    const menuId = this.selectedMenuId();
    if (!menuId || !row.inMenu) return;

    const previous = this.entries();
    const next = new Map(previous);
    next.delete(row.id);
    this.entries.set(next);

    this.menusService.removeEntry(menuId, row.id).subscribe({
      error: () => {
        this.entries.set(previous);
        this.toastService.error('Impossible de retirer cet article du menu.');
      },
    });
  }

  private saveEntry(row: DishRow, values: { price: number; isAvailable: boolean }, errorMessage: string): void {
    const menuId = this.selectedMenuId();
    if (!menuId) return;

    const previous = this.entries();
    const optimistic = new Map(previous);
    optimistic.set(row.id, {
      ...(previous.get(row.id) ?? { id: '', menuId, menuItemId: row.id, order: row.order }),
      ...values,
    });
    this.entries.set(optimistic);

    this.menusService.upsertEntries(menuId, [{ menuItemId: row.id, ...values }]).subscribe({
      next: (response) => {
        const saved = response.data?.[0];
        if (saved && this.selectedMenuId() === menuId) {
          const next = new Map(this.entries());
          next.set(row.id, saved);
          this.entries.set(next);
          // The server links the dish's category to the menu too.
          if (!this.menuCategoryIds().has(row.categoryId)) {
            this.menuCategoryIds.set(new Set([...this.menuCategoryIds(), row.categoryId]));
          }
        }
      },
      error: () => {
        this.entries.set(previous);
        this.toastService.error(errorMessage);
      },
    });
  }

  // ----- Existing dish (from another menu) -----

  openAddExistingDish(): void {
    this.existingDishQuery.set('');
    this.existingDishDialog.set(true);
  }

  closeAddExistingDish(): void {
    this.existingDishDialog.set(false);
  }

  onExistingDishSearch(event: Event): void {
    this.existingDishQuery.set((event.target as HTMLInputElement).value);
  }

  /** Adds a catalog dish to the selected menu at the price typed (its category comes along). */
  addExistingDish(row: DishRow, priceValue: string): void {
    const price = Number(priceValue);
    if (priceValue === '' || !Number.isFinite(price) || price < 0) {
      this.toastService.error('Indiquez un prix valide.');
      return;
    }
    this.saveEntry(row, { price: Math.round(price), isAvailable: true }, "Impossible d'ajouter cet article au menu.");
  }

  // ----- Selection / filters -----

  selectCategory(category: MenuCategory): void {
    this.selectedCategoryId.set(category.id);
    this.query.set('');
  }

  onSearchInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  setAvailabilityFilter(filter: AvailabilityFilter): void {
    this.availabilityFilter.set(filter);
  }

  setView(view: ViewMode): void {
    this.view.set(view);
    localStorage.setItem(VIEW_STORAGE_KEY, view);
  }

  itemCount(categoryId: string): number {
    return this.categoryCounts().get(categoryId) ?? 0;
  }

  // ----- Category dialog -----

  openCreateCategory(): void {
    this.categoryForm.reset({
      source: 'new',
      existingCategoryId: this.linkableCategories()[0]?.id ?? '',
      name: '',
      icon: '',
      departmentId: null,
      scope: 'menu',
      scopeMenuId: this.selectedMenuId() ?? '',
    });
    this.categoryDialog.set({ mode: 'create', id: null });
  }

  openEditCategory(category: MenuCategory): void {
    this.categoryForm.reset({
      source: 'new',
      existingCategoryId: '',
      name: category.name,
      icon: category.icon ?? '',
      departmentId: category.departmentId ?? null,
      scope: 'menu',
      scopeMenuId: this.selectedMenuId() ?? '',
    });
    this.categoryDialog.set({ mode: 'edit', id: category.id });
  }

  setCategorySource(source: 'new' | 'existing'): void {
    this.categoryForm.get('source')?.setValue(source);
  }

  closeCategoryDialog(): void {
    this.categoryDialog.set(null);
  }

  submitCategory(): void {
    const dialog = this.categoryDialog();
    const { source, existingCategoryId, name, icon, departmentId, scope, scopeMenuId } =
      this.categoryForm.value;
    const addingExisting = dialog?.mode === 'create' && source === 'existing';

    if (addingExisting) {
      if (!existingCategoryId || !this.selectedMenuId()) {
        this.toastService.error('Choisissez une catégorie.');
        return;
      }
    } else if (this.categoryForm.get('name')?.invalid) {
      this.categoryForm.markAllAsTouched();
      return;
    }
    if (dialog?.mode === 'create' && !addingExisting && scope === 'menu' && !scopeMenuId) {
      this.toastService.error('Choisissez un menu.');
      return;
    }

    this.savingCategory.set(true);
    const request: Observable<unknown> =
      dialog?.mode === 'edit' && dialog.id
        ? // The slug (public menu URLs) stays as created.
          this.menuCategoriesService.update(dialog.id, { name, icon, departmentId })
        : addingExisting
          ? this.menusService.linkCategories(this.selectedMenuId()!, [existingCategoryId])
          : this.menuCategoriesService.create({
              // No slug: the server derives it from the name ("bieres", "bieres-2"…).
              name,
              icon,
              departmentId,
              order: this.categories().length,
              // Omitted = every menu.
              menuIds: scope === 'all' ? undefined : [scopeMenuId],
            });

    request.pipe(finalize(() => this.savingCategory.set(false))).subscribe({
      next: () => {
        const message =
          dialog?.mode === 'edit'
            ? 'Catégorie mise à jour.'
            : addingExisting
              ? 'Catégorie ajoutée à ce menu.'
              : scope === 'all'
                ? 'Catégorie créée dans tous les menus.'
                : 'Catégorie créée.';
        this.toastService.success(message);
        if (addingExisting) this.selectedCategoryId.set(existingCategoryId);
        this.closeCategoryDialog();
        this.loadAll();
      },
      error: (error) => {
        this.toastService.error(this.extractErrorMessage(error, "Impossible d'enregistrer la catégorie."));
      },
    });
  }

  /**
   * Déplace une catégorie tout de suite (mise à jour locale + animation), puis
   * enregistre en arrière-plan ; en cas d'échec, l'ordre précédent est remis.
   */
  moveCategory(category: MenuCategory, direction: -1 | 1): void {
    const ordered = this.menuCategories();
    const index = ordered.findIndex((c) => c.id === category.id);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= ordered.length) return;

    const reordered = [...ordered];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];

    // Mêmes valeurs d'ordre, redistribuées dans le nouvel ordre ; strictement croissantes
    // même si des doublons existaient (sinon l'échange ne changerait rien).
    const slots = ordered.map((c) => c.order).sort((a, b) => a - b);
    for (let i = 1; i < slots.length; i++) {
      if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
    }
    const newOrders = new Map(reordered.map((c, i) => [c.id, slots[i]]));
    const previousOrders = new Map(ordered.map((c) => [c.id, c.order]));
    const changed = reordered.filter((c) => newOrders.get(c.id) !== previousOrders.get(c.id));

    this.applyCategoryOrders(newOrders, category.id);

    forkJoin(
      changed.map((c) => this.menuCategoriesService.update(c.id, { order: newOrders.get(c.id)! })),
    ).subscribe({
      error: () => {
        this.applyCategoryOrders(previousOrders, category.id);
        this.toastService.error('Impossible de réordonner les catégories.');
      },
    });
  }

  /** Applique de nouvelles valeurs d'ordre et fait glisser les lignes vers leur place (FLIP). */
  private applyCategoryOrders(orders: Map<string, number>, movedId: string): void {
    this.animateReorder('li[data-category-id]', 'categoryId', movedId, () =>
      this.categories.update((list) =>
        list.map((c) => (orders.has(c.id) ? { ...c, order: orders.get(c.id)! } : c)),
      ),
    );
  }

  /** Mesure les lignes, applique le changement d'état, puis les fait glisser de l'ancienne à la nouvelle place. */
  private animateReorder(rowSelector: string, datasetKey: string, movedId: string, mutate: () => void): void {
    const before = new Map<string, number>();
    document.querySelectorAll<HTMLElement>(rowSelector).forEach((el) => {
      before.set(el.dataset[datasetKey]!, el.getBoundingClientRect().top);
    });

    mutate();

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    afterNextRender(
      () => {
        document.querySelectorAll<HTMLElement>(rowSelector).forEach((el) => {
          const id = el.dataset[datasetKey]!;
          const oldTop = before.get(id);
          if (oldTop === undefined) return;
          const delta = oldTop - el.getBoundingClientRect().top;
          if (delta !== 0) {
            el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
              duration: 250,
              easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
            });
          }
          if (id === movedId) {
            el.animate([{ backgroundColor: 'rgba(245, 158, 11, 0.18)' }, { backgroundColor: 'transparent' }], {
              duration: 700,
              easing: 'ease-out',
            });
          }
        });
      },
      { injector: this.injector },
    );
  }

  /** Les articles de la catégorie de `row` dans le menu courant, dans l'ordre affiché. */
  private dishesOfCategory(categoryId: string): DishRow[] {
    return this.sortDishes(this.rows().filter((r) => r.inMenu && r.categoryId === categoryId));
  }

  private sortDishes(list: DishRow[]): DishRow[] {
    const entries = this.entries();
    return [...list].sort(
      (a, b) =>
        (entries.get(a.id)?.order ?? 0) - (entries.get(b.id)?.order ?? 0) ||
        a.order - b.order ||
        a.name.localeCompare(b.name),
    );
  }

  /** Les flèches ne sont proposées que si la liste affichée est la catégorie entière. */
  readonly canReorderDishes = computed(() => !this.query().trim() && this.availabilityFilter() === 'all');

  /** Déplace un article dans sa catégorie : affichage immédiat, enregistrement en arrière-plan. */
  moveDish(row: DishRow, direction: -1 | 1): void {
    const menuId = this.selectedMenuId();
    if (!menuId || !row.inMenu) return;

    const ordered = this.dishesOfCategory(row.categoryId);
    const index = ordered.findIndex((r) => r.id === row.id);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= ordered.length) return;

    const reordered = [...ordered];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];

    // Renumérote toute la catégorie (0, 1, 2…) : règle aussi les anciens doublons.
    const previous = this.entries();
    const next = new Map(previous);
    const changed: MenuEntryInput[] = [];
    reordered.forEach((r, i) => {
      const entry = previous.get(r.id);
      if (!entry || entry.order === i) return;
      next.set(r.id, { ...entry, order: i });
      changed.push({ menuItemId: r.id, price: entry.price, isAvailable: entry.isAvailable, order: i });
    });
    if (changed.length === 0) return;

    this.animateReorder('[data-dish-id]', 'dishId', row.id, () => this.entries.set(next));

    this.menusService.upsertEntries(menuId, changed).subscribe({
      error: () => {
        if (this.selectedMenuId() === menuId) {
          this.animateReorder('[data-dish-id]', 'dishId', row.id, () => this.entries.set(previous));
        }
        this.toastService.error('Impossible de réordonner les articles.');
      },
    });
  }

  isFirstDish(row: DishRow): boolean {
    return this.dishesOfCategory(row.categoryId)[0]?.id === row.id;
  }

  isLastDish(row: DishRow): boolean {
    const ordered = this.dishesOfCategory(row.categoryId);
    return ordered[ordered.length - 1]?.id === row.id;
  }

  isFirstCategory(category: MenuCategory): boolean {
    return this.menuCategories()[0]?.id === category.id;
  }

  isLastCategory(category: MenuCategory): boolean {
    const ordered = this.menuCategories();
    return ordered[ordered.length - 1]?.id === category.id;
  }

  deleteCategoryFromDialog(): void {
    const dialog = this.categoryDialog();
    if (!dialog?.id) return;
    const category = this.categories().find((c) => c.id === dialog.id);
    if (category) this.requestDeleteCategory(category);
  }

  unlinkCategoryFromDialog(): void {
    const dialog = this.categoryDialog();
    const category = this.categories().find((c) => c.id === dialog?.id);
    if (category) {
      this.pendingDelete.set({ type: 'unlinkCategory', id: category.id, label: category.name });
    }
  }

  // ----- Dish dialog -----

  /**
   * « 1 » et « 2 » mesures de la bouteille choisie (sa fraction exacte), puis les
   * autres mesures du restaurant en cl ; toute autre dose se saisit en cl.
   */
  servingPresets(): { id: string; cl: number; label: string }[] {
    const item = this.selectedStockItem();
    const own = item?.servingMeasure;
    const volume = item?.containerVolumeCl;
    const ownPresets =
      own && volume
        ? [1, 2].map((count) => ({
            id: `${own.id}-${count}`,
            cl: Math.round(((count * volume) / own.perBottle) * 100) / 100,
            label: `${count} ${own.name}`,
          }))
        : [];
    const others = this.servingMeasures()
      .filter((m) => m.id !== own?.id)
      .map((m) => ({ id: m.id, cl: m.volumeCl, label: `${m.name} ${m.volumeCl.toLocaleString('fr-FR')} cl` }));
    return [...ownPresets, ...others];
  }

  private selectedStockItem(): StockItem | undefined {
    const id = this.itemForm.value.stockItemId;
    return this.stockItems().find((item) => item.id === id);
  }

  /** Contenance du produit choisi, s'il s'agit d'une bouteille. */
  selectedBottleVolume(): number | null {
    return this.selectedStockItem()?.containerVolumeCl ?? null;
  }

  setServing(cl: number | null): void {
    this.itemForm.patchValue(cl === null ? { stockServingCl: null, stockQuantityPerSale: 1 } : { stockServingCl: cl });
  }


  openCreateDish(): void {
    this.selectedFile.set(null);
    this.previewUrl.set(null);
    this.editingItemImageUrl.set(null);
    this.itemForm.reset({
      name: '',
      categoryId: this.selectedCategoryId() ?? this.menuCategories()[0]?.id ?? this.categories()[0]?.id ?? '',
      price: null,
      unit: '',
      description: '',
      isAvailable: true,
      inMenu: true,
      scope: 'menu',
      scopeMenuId: this.selectedMenuId() ?? '',
      stockItemId: null,
      stockQuantityPerSale: 1,
      stockServingCl: null,
      trackStock: false,
      departmentId: null,
    });
    this.dishDialog.set({ mode: 'create', id: null });
  }

  openEditDish(item: DishRow): void {
    this.selectedFile.set(null);
    this.previewUrl.set(null);
    this.editingItemImageUrl.set(item.imageUrl ?? null);
    this.itemForm.setValue({
      name: item.name,
      categoryId: item.categoryId,
      price: item.menuPrice,
      unit: item.unit ?? '',
      description: item.description ?? '',
      isAvailable: item.inMenu ? item.menuAvailable : true,
      inMenu: item.inMenu,
      scope: 'menu',
      scopeMenuId: this.selectedMenuId() ?? '',
      stockItemId: item.stockItemId ?? null,
      stockQuantityPerSale: item.stockQuantityPerSale ?? 1,
      stockServingCl: item.stockServingCl ?? null,
      trackStock: false,
      departmentId: item.departmentId ?? null,
    });
    this.dishDialog.set({ mode: 'edit', id: item.id });
  }

  duplicateDish(item: DishRow): void {
    this.selectedFile.set(null);
    this.previewUrl.set(null);
    this.editingItemImageUrl.set(null);
    this.itemForm.setValue({
      name: `${item.name} (copie)`,
      categoryId: item.categoryId,
      price: item.menuPrice,
      unit: item.unit ?? '',
      description: item.description ?? '',
      isAvailable: item.inMenu ? item.menuAvailable : true,
      inMenu: true,
      scope: 'menu',
      scopeMenuId: this.selectedMenuId() ?? '',
      stockItemId: item.stockItemId ?? null,
      stockQuantityPerSale: item.stockQuantityPerSale ?? 1,
      stockServingCl: item.stockServingCl ?? null,
      trackStock: false,
      departmentId: item.departmentId ?? null,
    });
    this.dishDialog.set({ mode: 'create', id: null });
  }

  /** Name of the department the dish inherits from its selected category, for « Comme la catégorie (…) ». */
  categoryDepartmentLabel(categoryId: string | null | undefined): string {
    const category = this.categories().find((c) => c.id === categoryId);
    const department = this.departments().find((d) => d.id === category?.departmentId);
    return department?.name ?? 'aucun';
  }

  /** Catalog categories not (yet) in the selected menu — picking one adds it to the menu. */
  isOtherMenuCategory(categoryId: string): boolean {
    return !this.menuCategoryIds().has(categoryId);
  }

  closeDishDialog(): void {
    this.dishDialog.set(null);
  }

  private afterDishSaved(isCreate: boolean): void {
    if (isCreate && this.addAnother()) {
      this.resetDishFormForNext();
    } else {
      this.closeDishDialog();
    }
  }

  /**
   * Ready for the next dish: keeps the entry context (category, target
   * menu(s), availability), empties everything that describes the dish
   * itself, photo included. After a duplicate, the next one is a blank dish.
   */
  private resetDishFormForNext(): void {
    const { categoryId, scope, scopeMenuId, isAvailable } = this.itemForm.value;
    this.itemForm.reset({
      name: '',
      categoryId,
      price: null,
      unit: '',
      description: '',
      isAvailable,
      inMenu: true,
      scope,
      scopeMenuId,
      stockItemId: null,
      stockQuantityPerSale: 1,
      stockServingCl: null,
      trackStock: false,
      departmentId: null,
    });

    this.selectedFile.set(null);
    this.previewUrl.set(null);
    this.editingItemImageUrl.set(null);
    const fileInput = this.dishFileInput()?.nativeElement;
    if (fileInput) fileInput.value = ''; // so picking the same file again still fires (change)

    this.dishDialogPanel()?.nativeElement.scrollTo({ top: 0 });
    this.dishNameInput()?.nativeElement.focus();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.selectedFile.set(file);
    this.previewUrl.set(file ? URL.createObjectURL(file) : null);
  }

  submitDish(): void {
    if (this.itemForm.invalid) {
      this.itemForm.markAllAsTouched();
      return;
    }

    const dialog = this.dishDialog();
    const editingId = dialog?.mode === 'edit' ? dialog.id : null;
    const { price, isAvailable, inMenu, scope, scopeMenuId, ...catalog } = this.itemForm.value;
    const createsStock = !!catalog.trackStock && !catalog.stockItemId;
    // Une dose n'a de sens qu'avec une bouteille choisie.
    catalog.stockServingCl = this.selectedBottleVolume() ? catalog.stockServingCl || null : null;
    const targetMenuIds: string[] =
      (scope as MenuScope) === 'all' ? this.menus().map((menu) => menu.id) : scopeMenuId ? [scopeMenuId] : [];
    if (!editingId && targetMenuIds.length === 0) {
      this.toastService.error('Choisissez un menu pour cet article.');
      return;
    }

    this.savingItem.set(true);

    const request: Observable<MenuItem | undefined> = editingId
      ? this.saveEditedDish(editingId, catalog, { price, isAvailable, inMenu })
      : this.saveNewDish(catalog, { price, isAvailable }, targetMenuIds);

    request.subscribe({
      next: (item) => {
        const file = this.selectedFile();

        if (item && file) {
          this.menuItemsService
            .uploadImage(item.id, file)
            .pipe(finalize(() => this.savingItem.set(false)))
            .subscribe({
              next: () => {
                this.toastService.success('Article enregistré.');
                this.afterDishSaved(!editingId);
                this.loadAll();
              },
              error: () => {
                this.toastService.error("L'article a été enregistré mais l'upload de la photo a échoué.");
                this.afterDishSaved(!editingId);
                this.loadAll();
              },
            });
        } else {
          this.savingItem.set(false);
          this.toastService.success(
            createsStock
              ? 'Article enregistré. Produit de stock créé : saisissez le stock initial dans la page Stock.'
              : editingId
                ? 'Article mis à jour.'
                : 'Article créé.',
          );
          this.afterDishSaved(!editingId);
          this.loadAll();
        }
      },
      error: (error) => {
        this.savingItem.set(false);
        this.toastService.error(this.extractErrorMessage(error, "Impossible d'enregistrer l'article."));
      },
    });
  }

  /**
   * One call: the dish is created directly in each target menu (every menu,
   * or the chosen one), at the same price/availability; the server puts its
   * category in those menus too.
   */
  private saveNewDish(
    catalog: Record<string, unknown>,
    menuValues: { price: number; isAvailable: boolean },
    menuIds: string[],
  ): Observable<MenuItem | undefined> {
    const order = this.itemsInCategoryCount(catalog['categoryId'] as string);
    const menus = menuIds.map((menuId) => ({ menuId, ...menuValues }));

    return this.menuItemsService
      .create({ ...(catalog as unknown as CreateMenuItemDto), menus, order })
      .pipe(map((response) => response.data));
  }

  private saveEditedDish(
    id: string,
    catalog: Record<string, unknown>,
    menuValues: { price: number; isAvailable: boolean; inMenu: boolean },
  ): Observable<MenuItem | undefined> {
    const menuId = this.selectedMenuId();
    const wasInMenu = this.entries().has(id);

    return this.menuItemsService.update(id, catalog as UpdateMenuItemDto).pipe(
      switchMap((response) => {
        const item = response.data;
        if (!menuId) return of(item);
        if (menuValues.inMenu) {
          return this.menusService
            .upsertEntries(menuId, [{ menuItemId: id, price: menuValues.price, isAvailable: menuValues.isAvailable }])
            .pipe(map(() => item));
        }
        return wasInMenu ? this.menusService.removeEntry(menuId, id).pipe(map(() => item)) : of(item);
      }),
    );
  }

  private itemsInCategoryCount(categoryId: string): number {
    return this.items().filter((item) => item.categoryId === categoryId).length;
  }

  // ----- Delete -----

  requestDeleteCategory(category: MenuCategory): void {
    this.pendingDelete.set({ type: 'category', id: category.id, label: category.name });
  }

  requestDeleteItem(item: DishRow): void {
    this.pendingDelete.set({ type: 'item', id: item.id, label: item.name });
  }

  cancelDelete(): void {
    this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const pending = this.pendingDelete();
    if (!pending) return;

    this.isDeleting.set(true);
    const menuId = this.selectedMenuId();
    const request =
      pending.type === 'category'
        ? this.menuCategoriesService.delete(pending.id)
        : pending.type === 'unlinkCategory' && menuId
          ? this.menusService.unlinkCategory(menuId, pending.id)
          : pending.type === 'menu'
            ? this.menusService.delete(pending.id)
            : this.menuItemsService.delete(pending.id);

    request.pipe(finalize(() => this.isDeleting.set(false))).subscribe({
      next: () => {
        const messages = {
          category: 'Catégorie supprimée.',
          unlinkCategory: 'Catégorie retirée de ce menu.',
          item: 'Article supprimé.',
          menu: 'Menu supprimé.',
        };
        this.toastService.success(messages[pending.type]);
        this.pendingDelete.set(null);
        if (pending.type === 'menu') {
          this.closeMenuDialog();
          this.selectedMenuId.set(null); // back to the default menu
        }
        if (pending.type === 'category' || pending.type === 'unlinkCategory') {
          this.closeCategoryDialog();
          if (this.selectedCategoryId() === pending.id) {
            this.selectedCategoryId.set(null);
          }
        }
        this.loadAll();
      },
      error: (error) => {
        this.toastService.error(this.extractErrorMessage(error, 'Suppression impossible.'));
        this.pendingDelete.set(null);
      },
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.pendingDelete()) {
      this.cancelDelete();
    } else if (this.existingDishDialog()) {
      this.closeAddExistingDish();
    } else if (this.dishDialog()) {
      this.closeDishDialog();
    } else if (this.categoryDialog()) {
      this.closeCategoryDialog();
    } else if (this.menuDialog()) {
      this.closeMenuDialog();
    }
  }

  deleteDialogTitle(): string {
    const type = this.pendingDelete()?.type;
    if (type === 'category') return 'Supprimer la catégorie';
    if (type === 'unlinkCategory') return 'Retirer la catégorie de ce menu';
    if (type === 'menu') return 'Supprimer le menu';
    return "Supprimer l'article";
  }

  deleteDialogMessage(): string {
    const pending = this.pendingDelete();
    const label = pending?.label ?? '';
    if (pending?.type === 'menu') {
      return `Voulez-vous vraiment supprimer le menu « ${label} » ? Les salles qui l'utilisent passeront au menu par défaut.`;
    }
    if (pending?.type === 'item') {
      return `Voulez-vous vraiment supprimer « ${label} » ? L'article sera retiré de tous les menus.`;
    }
    if (pending?.type === 'unlinkCategory') {
      return `Retirer « ${label} » du menu « ${this.selectedMenu()?.name ?? ''} » ? Ses articles seront retirés de ce menu ; ils restent dans les autres menus.`;
    }
    return `Voulez-vous vraiment supprimer « ${label} » de tous les menus ? La suppression est refusée si la catégorie contient encore des articles.`;
  }

  private extractErrorMessage(error: unknown, fallback: string): string {
    const message = (error as { error?: { message?: string } })?.error?.message;
    return message || fallback;
  }
}
