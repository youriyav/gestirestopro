import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import { RestaurantsService } from '@app/core/services/restaurants.service';
import { UsersService, User } from '@app/core/services/users.service';
import { ToastService } from '@app/shared/services/toast.service';
import { USER_ROLES } from '@app/shared/enums';
import { EyeIcon } from '@app/components/ui/icons/eye/eye.icon';
import { DepartmentsCardComponent } from './departments-card/departments-card.component';
import { ServingMeasuresCardComponent } from './serving-measures-card/serving-measures-card.component';
import { TicketCardComponent } from './ticket-card/ticket-card.component';

@Component({
  selector: 'app-parametres-tab',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, EyeIcon, DepartmentsCardComponent, ServingMeasuresCardComponent, TicketCardComponent],
  templateUrl: './parametres-tab.component.html',
})
export class ParametresTabComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly restaurantsService = inject(RestaurantsService);
  private readonly usersService = inject(UsersService);
  private readonly toastService = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  isSaving = signal<boolean>(false);
  logoPreviewUrl = signal<string | null>(null);
  private selectedLogoFile: File | null = null;

  owner = signal<User | null>(null);
  isOwnerLoading = signal<boolean>(true);
  isOwnerSaving = signal<boolean>(false);
  showCode = signal<boolean>(false);

  form: FormGroup = this.fb.group({
    name: ['', [Validators.required]],
    city: ['', [Validators.required]],
    address: [''],
    phone: [''],
  });

  ownerForm: FormGroup = this.fb.group({
    first_name: ['', [Validators.required]],
    last_name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    accessCode: ['', [Validators.required, Validators.pattern(/^\d{4}$/)]],
  });

  ngOnInit(): void {
    const restaurant = this.authService.impersonatedRestaurant();
    if (restaurant) {
      this.form.patchValue({
        name: restaurant.name,
        city: restaurant.city,
        address: restaurant.address ?? '',
        phone: restaurant.phone ?? '',
      });
      this.logoPreviewUrl.set(restaurant.logoUrl ?? null);
    }
    this.loadOwner();
  }

  onLogoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.selectedLogoFile = file;
    this.logoPreviewUrl.set(file ? URL.createObjectURL(file) : null);
  }

  submit(): void {
    const restaurant = this.authService.impersonatedRestaurant();
    if (!restaurant || this.form.invalid) return;

    const { name, city, address, phone } = this.form.value;

    this.isSaving.set(true);
    this.restaurantsService.update(restaurant.id, { name, city, address, phone }).subscribe({
      next: () => {
        this.authService.updateImpersonatedRestaurant({ name, city, address, phone });
        this.uploadLogoIfSelected(restaurant.id);
      },
      error: () => {
        this.toastService.error('Impossible de mettre à jour ce restaurant.');
        this.isSaving.set(false);
      },
    });
  }

  private uploadLogoIfSelected(restaurantId: string): void {
    const file = this.selectedLogoFile;
    if (!file) {
      this.toastService.success('Restaurant mis à jour.');
      this.isSaving.set(false);
      return;
    }

    this.restaurantsService.uploadLogo(restaurantId, file).subscribe({
      next: (response) => {
        this.selectedLogoFile = null;
        if (response.data?.logoUrl) {
          this.logoPreviewUrl.set(response.data.logoUrl);
          this.authService.updateImpersonatedRestaurant({ logoUrl: response.data.logoUrl });
        }
        this.toastService.success('Restaurant mis à jour.');
        this.isSaving.set(false);
      },
      error: () => {
        this.toastService.error('Informations enregistrées, mais le logo n\'a pas pu être téléversé.');
        this.isSaving.set(false);
      },
    });
  }

  // ----- Propriétaire -----

  private loadOwner(): void {
    this.isOwnerLoading.set(true);
    this.usersService.findAll().subscribe({
      next: (response) => {
        const owner = (response.data ?? []).find((u) => u.role === USER_ROLES.OWNER) ?? null;
        this.owner.set(owner);
        this.isOwnerLoading.set(false);
        if (!owner) return;

        this.ownerForm.patchValue({
          first_name: owner.first_name,
          last_name: owner.last_name,
          email: owner.email,
          phone: owner.phone,
        });
        // Pas encore de code (404) : le champ reste vide, à saisir.
        this.usersService.getAccessCode(owner.id).subscribe({
          next: (res) => this.ownerForm.patchValue({ accessCode: res.data?.accessCode ?? '' }),
          error: () => {},
        });
      },
      error: () => {
        this.toastService.error('Impossible de charger le propriétaire.');
        this.isOwnerLoading.set(false);
      },
    });
  }

  submitOwner(): void {
    const owner = this.owner();
    if (!owner || this.ownerForm.invalid) {
      this.ownerForm.markAllAsTouched();
      return;
    }

    const { first_name, last_name, email, phone, accessCode } = this.ownerForm.value;

    this.isOwnerSaving.set(true);
    this.usersService.update(owner.id, { first_name, last_name, email, phone, accessCode }).subscribe({
      next: (response) => {
        this.owner.set(response.data ?? { ...owner, first_name, last_name, email, phone });
        this.toastService.success('Propriétaire mis à jour.');
        this.isOwnerSaving.set(false);
      },
      error: (err) => {
        const message = err?.error?.error?.message || err?.error?.message;
        this.toastService.error(message || 'Impossible de mettre à jour le propriétaire.');
        this.isOwnerSaving.set(false);
      },
    });
  }
}
