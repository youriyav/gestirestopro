import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ServingMeasure, ServingMeasurePayload, ServingMeasuresService } from '@app/core/services/serving-measures.service';
import { ToastService } from '@app/shared/services/toast.service';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';
import { TrashIcon } from '@app/components/ui/icons/trash/trash.icon';

/**
 * Mesures de vente au détail du restaurant (shot, baby, verre…) : nom et
 * volume en cl. La mesure d'une bouteille se choisit dans la page Stock.
 */
@Component({
  selector: 'app-serving-measures-card',
  standalone: true,
  imports: [DeleteConfirmationModal, TrashIcon],
  templateUrl: './serving-measures-card.component.html',
})
export class ServingMeasuresCardComponent implements OnInit {
  private readonly measuresService = inject(ServingMeasuresService);
  private readonly toastService = inject(ToastService);

  measures = signal<ServingMeasure[]>([]);
  isLoading = signal(true);
  newName = signal('');
  newVolume = signal<number | null>(null);
  isCreating = signal(false);

  pendingDelete = signal<ServingMeasure | null>(null);
  isDeleting = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.measuresService.findAll().subscribe({
      next: (response) => {
        this.measures.set(response.data ?? []);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.toastService.error('Impossible de charger les mesures de détail.');
      },
    });
  }

  create(): void {
    const name = this.newName().trim();
    const volumeCl = this.newVolume();
    if (!name || !volumeCl || volumeCl <= 0) return;
    this.isCreating.set(true);
    this.measuresService.create({ name, volumeCl }).subscribe({
      next: () => {
        this.isCreating.set(false);
        this.newName.set('');
        this.newVolume.set(null);
        this.toastService.success(`Mesure « ${name} » ajoutée.`);
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.isCreating.set(false);
        this.toastService.error(this.errorMessage(error, "Impossible d'ajouter la mesure."));
      },
    });
  }

  rename(measure: ServingMeasure, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) input.value = measure.name;
    else if (name !== measure.name) this.save(measure, { name });
  }

  changeVolume(measure: ServingMeasure, input: HTMLInputElement): void {
    const volumeCl = input.valueAsNumber;
    if (!volumeCl || volumeCl <= 0) input.value = String(measure.volumeCl);
    else if (volumeCl !== measure.volumeCl) this.save(measure, { volumeCl });
  }

  cancelDelete(): void {
    if (!this.isDeleting()) this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const measure = this.pendingDelete();
    if (!measure) return;
    this.isDeleting.set(true);
    this.measuresService.remove(measure.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.pendingDelete.set(null);
        this.toastService.success('Mesure supprimée.');
        this.load();
      },
      error: () => {
        this.isDeleting.set(false);
        this.toastService.error('Impossible de supprimer la mesure.');
      },
    });
  }

  deleteMessage(): string {
    const measure = this.pendingDelete();
    return measure
      ? `Supprimer « ${measure.name} » ? Les bouteilles qui l'utilisent repassent en cl, sans changer de quantité.`
      : '';
  }

  private save(measure: ServingMeasure, payload: ServingMeasurePayload): void {
    this.measuresService.update(measure.id, payload).subscribe({
      next: () => {
        this.toastService.success('Mesure modifiée.');
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.toastService.error(this.errorMessage(error, 'Impossible de modifier la mesure.'));
        // Recharger rétablit les champs sur les valeurs enregistrées.
        this.measures.set([]);
        this.load();
      },
    });
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return typeof message === 'string' ? message : fallback;
  }
}
