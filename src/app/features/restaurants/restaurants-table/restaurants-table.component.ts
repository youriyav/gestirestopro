import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RestaurantsService, Restaurant } from '@app/core/services/restaurants.service';
import { AuthService } from '@app/core/services/auth.service';
import { ToastService } from '@app/shared/services/toast.service';
import { ImpersonateConfirmModal } from '../impersonate-confirm-modal/impersonate-confirm-modal.component';
import { QrCodeModal } from '../qr-code-modal/qr-code-modal.component';
import { PencilIcon } from '@app/components/ui/icons/pencil/pencil.icon';
import { PowerIcon } from '@app/components/ui/icons/power/power.icon';
import { TrashIcon } from '@app/components/ui/icons/trash/trash.icon';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';

type Step = 1 | 2 | 3;

/** Contrôles validés à chaque étape du formulaire restaurant. */
const STEP_CONTROLS: Record<Step, string[]> = {
  1: ['name', 'city', 'phone', 'address', 'hours'],
  2: ['owner'],
  3: ['plan', 'status'],
};

@Component({
  selector: 'app-restaurants-table',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ImpersonateConfirmModal,
    PencilIcon,
    PowerIcon,
    TrashIcon,
    DeleteConfirmationModal,
    QrCodeModal,
  ],
  templateUrl: './restaurants-table.component.html',
  styleUrl: './restaurants-table.component.css',
})
export class RestaurantsTableComponent implements OnInit {
  private readonly restaurantsService = inject(RestaurantsService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  restaurants = signal<Restaurant[]>([]);
  total = signal<number>(0);
  isLoading = signal<boolean>(false);

  pendingRestaurant = signal<Restaurant | null>(null);
  isImpersonating = signal<boolean>(false);

  dialogMode = signal<'create' | 'edit' | null>(null);
  editingId = signal<string | null>(null);
  isSaving = signal<boolean>(false);

  // Stepper (création et modification) : 1. Restaurant, 2. Propriétaire, 3. Formule.
  readonly steps: { n: Step; label: string; optional?: boolean }[] = [
    { n: 1, label: 'Restaurant' },
    { n: 2, label: 'Propriétaire' },
    { n: 3, label: 'Formule', optional: true },
  ];
  step = signal<Step>(1);
  /** En modification : le restaurant a-t-il déjà un propriétaire ? (sinon, création complète) */
  hasOwner = signal<boolean>(false);
  isOwnerLoading = signal<boolean>(false);

  pendingDelete = signal<Restaurant | null>(null);
  isDeleting = signal<boolean>(false);

  qrRestaurant = signal<Restaurant | null>(null);

  form: FormGroup = this.fb.group({
    name: ['', [Validators.required]],
    city: ['Bangui'],
    address: [''],
    phone: [''],
    hours: [''],
    plan: ['essentiel', [Validators.required]],
    status: ['trial', [Validators.required]],
    // Propriétaire : le mot de passe n'est obligatoire qu'à sa création
    // (voir setPasswordRequired) — vide en modification = inchangé.
    owner: this.fb.group({
      first_name: ['', [Validators.required]],
      last_name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required]],
      password: ['', [Validators.required, Validators.minLength(8)]],
    }),
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.restaurantsService.findAll({ limit: 100 }).subscribe({
      next: (response) => {
        this.restaurants.set(response.data?.data ?? []);
        this.total.set(response.data?.meta.total ?? 0);
        this.isLoading.set(false);
      },
      error: () => {
        this.toastService.error('Impossible de charger les restaurants.');
        this.isLoading.set(false);
      },
    });
  }

  planLabel(plan: string): string {
    switch (plan) {
      case 'essentiel':
        return 'Essentiel';
      case 'pro':
        return 'Pro';
      case 'business':
        return 'Business';
      default:
        return plan;
    }
  }

  statusLabel(status: string): string {
    switch (status) {
      case 'active':
        return 'Actif';
      case 'trial':
        return 'Essai';
      case 'suspended':
        return 'Suspendu';
      default:
        return status;
    }
  }

  requestImpersonate(restaurant: Restaurant): void {
    this.pendingRestaurant.set(restaurant);
  }

  cancelImpersonate(): void {
    this.pendingRestaurant.set(null);
  }

  confirmImpersonate(): void {
    const restaurant = this.pendingRestaurant();
    if (!restaurant) return;

    this.isImpersonating.set(true);
    this.restaurantsService.impersonate(restaurant.id).subscribe({
      next: (response) => {
        if (response.data) {
          this.authService.startImpersonation(response.data.access_token, response.data.restaurant);
          this.pendingRestaurant.set(null);
          this.isImpersonating.set(false);
          this.router.navigate(['/restaurant-view/dashboard'], {
            queryParams: { restaurantId: restaurant.id },
          });
        }
      },
      error: () => {
        this.toastService.error("Impossible d'accéder à ce compte.");
        this.isImpersonating.set(false);
      },
    });
  }

  // ----- Création / modification -----

  openCreate(): void {
    this.dialogMode.set('create');
    this.editingId.set(null);
    this.step.set(1);
    this.hasOwner.set(false);
    this.form.reset({ city: 'Bangui', plan: 'essentiel', status: 'trial' });
    this.setPasswordRequired(true);
  }

  openEdit(restaurant: Restaurant): void {
    this.dialogMode.set('edit');
    this.editingId.set(restaurant.id);
    this.step.set(1);
    this.form.reset({
      name: restaurant.name,
      city: restaurant.city,
      address: restaurant.address ?? '',
      phone: restaurant.phone ?? '',
      hours: restaurant.hours ?? '',
      plan: restaurant.plan,
      status: restaurant.status,
    });
    this.loadOwner(restaurant.id);
  }

  private loadOwner(restaurantId: string): void {
    this.hasOwner.set(false);
    this.setPasswordRequired(true);
    this.isOwnerLoading.set(true);
    this.restaurantsService.findOne(restaurantId).subscribe({
      next: (response) => {
        const owner = response.data?.owner;
        if (owner && this.editingId() === restaurantId) {
          this.hasOwner.set(true);
          this.setPasswordRequired(false);
          this.form.get('owner')?.patchValue({
            first_name: owner.first_name,
            last_name: owner.last_name,
            email: owner.email,
            phone: owner.phone,
          });
        }
        this.isOwnerLoading.set(false);
      },
      error: () => {
        this.toastService.error('Impossible de charger le propriétaire de ce restaurant.');
        this.isOwnerLoading.set(false);
      },
    });
  }

  private setPasswordRequired(required: boolean): void {
    const password = this.form.get('owner.password');
    password?.setValidators(required ? [Validators.required, Validators.minLength(8)] : [Validators.minLength(8)]);
    password?.updateValueAndValidity();
  }

  closeDialog(): void {
    this.dialogMode.set(null);
    this.editingId.set(null);
  }

  // ----- Stepper -----

  private stepControls(n: Step): AbstractControl[] {
    return STEP_CONTROLS[n].map((name) => this.form.get(name)).filter((c): c is AbstractControl => !!c);
  }

  isStepValid(n: Step): boolean {
    return this.stepControls(n).every((c) => c.valid);
  }

  next(): void {
    const current = this.step();
    if (!this.isStepValid(current)) {
      this.stepControls(current).forEach((c) => c.markAllAsTouched());
      return;
    }
    if (current < 3) this.step.set((current + 1) as Step);
  }

  previous(): void {
    const current = this.step();
    if (current > 1) this.step.set((current - 1) as Step);
  }

  /** Retour libre vers une étape déjà atteinte ; en avant, uniquement via « Suivant ». */
  goTo(n: Step): void {
    if (n <= this.step()) this.step.set(n);
  }

  /** Entrée dans un champ : avance d'une étape, ne soumet qu'à la dernière. */
  onFormSubmit(): void {
    if (this.step() < 3) {
      this.next();
      return;
    }
    this.submit();
  }

  submit(): void {
    for (const n of [1, 2, 3] as Step[]) {
      if (!this.isStepValid(n)) {
        this.step.set(n);
        this.stepControls(n).forEach((c) => c.markAllAsTouched());
        return;
      }
    }

    const value = { ...this.form.value, owner: { ...this.form.value.owner } };
    const editingId = this.editingId();
    if (editingId) {
      delete value.plan; // immuable après création, ignoré côté backend de toute façon
    }
    if (!value.owner.password) {
      delete value.owner.password; // vide en modification = mot de passe inchangé
    }

    this.isSaving.set(true);
    const request = editingId
      ? this.restaurantsService.update(editingId, value)
      : this.restaurantsService.create(value);

    request.subscribe({
      next: (response) => {
        const accessCode = response.data?.owner?.accessCode;
        if (!editingId && accessCode) {
          this.toastService.success(`Restaurant ajouté. Code d'accès mobile du propriétaire : ${accessCode}`, 8000);
        } else {
          this.toastService.success(editingId ? 'Restaurant modifié.' : 'Restaurant ajouté.');
        }
        this.isSaving.set(false);
        this.closeDialog();
        this.load();
      },
      error: (err) => {
        this.isSaving.set(false);
        const message: string = err?.error?.error?.message || err?.error?.message || '';
        // Email / numéro du propriétaire déjà utilisé : retour à l'étape concernée.
        if (err?.status === 409 && /email|numéro/i.test(String(message))) {
          this.step.set(2);
        }
        this.toastService.error(message || "Impossible d'enregistrer ce restaurant.");
      },
    });
  }

  // ----- Activer / désactiver (optimiste) -----

  toggleStatus(restaurant: Restaurant): void {
    const next = restaurant.status === 'suspended' ? 'active' : 'suspended';
    this.restaurants.set(
      this.restaurants().map((r) => (r.id === restaurant.id ? { ...r, status: next } : r)),
    );

    this.restaurantsService.update(restaurant.id, { status: next }).subscribe({
      error: () => {
        this.restaurants.set(
          this.restaurants().map((r) => (r.id === restaurant.id ? { ...r, status: restaurant.status } : r)),
        );
        this.toastService.error('Impossible de modifier le statut de ce restaurant.');
      },
    });
  }

  // ----- QR code -----

  openQr(restaurant: Restaurant): void {
    this.qrRestaurant.set(restaurant);
  }

  closeQr(): void {
    this.qrRestaurant.set(null);
  }

  // ----- Suppression -----

  requestDelete(restaurant: Restaurant): void {
    this.pendingDelete.set(restaurant);
  }

  cancelDelete(): void {
    this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const restaurant = this.pendingDelete();
    if (!restaurant) return;

    this.isDeleting.set(true);
    this.restaurantsService.delete(restaurant.id).subscribe({
      next: () => {
        this.toastService.success('Restaurant supprimé.');
        this.isDeleting.set(false);
        this.pendingDelete.set(null);
        this.load();
      },
      error: (err) => {
        this.isDeleting.set(false);
        this.pendingDelete.set(null);
        const message = err?.error?.error?.message || err?.error?.message;
        this.toastService.error(message || 'Impossible de supprimer ce restaurant.');
      },
    });
  }
}
