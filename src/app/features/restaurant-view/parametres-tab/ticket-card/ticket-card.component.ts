import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import {
  TicketSettings,
  TicketSettingsService,
  TicketSettingsView,
} from '@app/core/services/ticket-settings.service';
import { ToastService } from '@app/shared/services/toast.service';
import { PAPER_COLUMNS, PaperSize, center, centeredBlock, columns } from './ticket-layout';

const MAX_LENGTH = 500;
const MAX_LINES = 10;

function maxLines(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.split('\n').length > MAX_LINES ? { maxLines: true } : null;
}

/** Entête et bas de page des tickets imprimés en caisse, avec aperçu. */
@Component({
  selector: 'app-ticket-card',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './ticket-card.component.html',
})
export class TicketCardComponent implements OnInit {
  private readonly ticketSettingsService = inject(TicketSettingsService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly maxLength = MAX_LENGTH;
  readonly toggles = [
    { control: 'showLogo', label: 'Logo' },
    { control: 'showName', label: 'Nom du restaurant' },
    { control: 'showAddress', label: 'Adresse' },
    { control: 'showPhone', label: 'Téléphone' },
  ] as const;
  readonly paperSizes: PaperSize[] = ['58', '80'];

  readonly form = this.fb.group({
    showLogo: true,
    showName: true,
    showAddress: true,
    showPhone: true,
    header: ['', [Validators.maxLength(MAX_LENGTH), maxLines]],
    footer: ['', [Validators.maxLength(MAX_LENGTH), maxLines]],
  });

  isLoading = signal(true);
  hasLoadError = signal(false);
  isSaving = signal(false);
  paper = signal<PaperSize>('80');
  columnCount = computed(() => PAPER_COLUMNS[this.paper()]);

  private view = signal<TicketSettingsView | null>(null);
  private settings = signal<TicketSettings>(this.form.getRawValue());

  /** En impersonation, le formulaire « restaurant » voisin met ce signal à jour. */
  private restaurant = computed(() => {
    const view = this.view();
    const current = this.authService.impersonatedRestaurant();
    return {
      name: current?.name ?? view?.restaurantName ?? '',
      address: current ? (current.address ?? '') : (view?.restaurantAddress ?? ''),
      phone: current ? (current.phone ?? '') : (view?.restaurantPhone ?? ''),
      logoUrl: current ? current.logoUrl : view?.logoUrl,
    };
  });

  logoUrl = computed(() => (this.settings().showLogo ? this.restaurant().logoUrl : null));

  /** Le ticket d'exemple, ligne par ligne, tel que l'imprime la caisse. */
  preview = computed(() => {
    const width = this.columnCount();
    const settings = this.settings();
    const restaurant = this.restaurant();
    const divider = '-'.repeat(width);

    const header = [
      ...(settings.showName ? centeredBlock(restaurant.name.toUpperCase(), width) : []),
      ...(settings.showAddress ? centeredBlock(restaurant.address, width) : []),
      ...(settings.showPhone ? centeredBlock(restaurant.phone, width) : []),
      ...centeredBlock(settings.header, width),
    ];
    const footer = centeredBlock(settings.footer, width);

    return [
      ...header,
      ...(header.length ? ['', ''] : []),
      '01/01/2026 12:30',
      'Table: 5',
      'Serveur: Awa',
      '',
      divider,
      columns('Qté Description', 'Montant', width),
      divider,
      columns('2 Poulet braisé', '7 000', width),
      columns('1 Jus de gingembre', '1 000', width),
      divider,
      columns('TOTAL A PAYER', '8 000 FCFA', width),
      divider,
      ...(footer.length ? ['', '', ...footer] : [center('', width)]),
    ].join('\n');
  });

  ngOnInit(): void {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.settings.set(this.form.getRawValue()));
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.hasLoadError.set(false);
    this.ticketSettingsService.get().subscribe({
      next: (response) => {
        if (response.data) this.apply(response.data);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasLoadError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  submit(): void {
    if (this.form.invalid) return;
    this.isSaving.set(true);
    this.ticketSettingsService.update(this.form.getRawValue()).subscribe({
      next: (response) => {
        if (response.data) this.apply(response.data);
        this.isSaving.set(false);
        this.toastService.success('Ticket mis à jour.');
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        const message = error.error?.message;
        this.toastService.error(
          typeof message === 'string' ? message : "Impossible d'enregistrer le ticket.",
        );
      },
    });
  }

  private apply(view: TicketSettingsView): void {
    this.view.set(view);
    this.form.patchValue(view);
  }
}
