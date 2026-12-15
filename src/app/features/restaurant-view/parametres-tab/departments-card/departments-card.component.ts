import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Department, DepartmentsService } from '@app/core/services/departments.service';
import { ToastService } from '@app/shared/services/toast.service';
import { DeleteConfirmationModal } from '@app/components/ui/delete-confirmation-modal/delete-confirmation-modal';
import { TrashIcon } from '@app/components/ui/icons/trash/trash.icon';

/**
 * Départements du restaurant (Cuisine, Bar…) : nom, et « imprime un bon de
 * préparation » en caisse. Les catégories du menu y sont rattachées depuis
 * la page Menu.
 */
@Component({
  selector: 'app-departments-card',
  standalone: true,
  imports: [CommonModule, DeleteConfirmationModal, TrashIcon],
  templateUrl: './departments-card.component.html',
})
export class DepartmentsCardComponent implements OnInit {
  private readonly departmentsService = inject(DepartmentsService);
  private readonly toastService = inject(ToastService);

  departments = signal<Department[]>([]);
  isLoading = signal<boolean>(true);
  newName = signal<string>('');
  isCreating = signal<boolean>(false);

  pendingDelete = signal<Department | null>(null);
  isDeleting = signal<boolean>(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.departmentsService.findAll().subscribe({
      next: (response) => {
        this.departments.set(response.data ?? []);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.toastService.error('Impossible de charger les départements.');
      },
    });
  }

  create(): void {
    const name = this.newName().trim();
    if (!name) return;
    this.isCreating.set(true);
    this.departmentsService.create({ name, order: this.departments().length }).subscribe({
      next: () => {
        this.isCreating.set(false);
        this.newName.set('');
        this.toastService.success(`Département « ${name} » ajouté.`);
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.isCreating.set(false);
        this.toastService.error(this.errorMessage(error, "Impossible d'ajouter le département."));
      },
    });
  }

  rename(department: Department, value: string): void {
    const name = value.trim();
    if (!name || name === department.name) return;
    this.departmentsService.update(department.id, { name }).subscribe({
      next: () => {
        this.toastService.success('Département renommé.');
        this.load();
      },
      error: (error: HttpErrorResponse) => {
        this.toastService.error(this.errorMessage(error, 'Impossible de renommer le département.'));
        this.load();
      },
    });
  }

  togglePrintsTicket(department: Department): void {
    const printsTicket = !department.printsTicket;
    this.departments.update((list) =>
      list.map((d) => (d.id === department.id ? { ...d, printsTicket } : d)),
    );
    this.departmentsService.update(department.id, { printsTicket }).subscribe({
      error: () => {
        this.toastService.error('Impossible de modifier le département.');
        this.load();
      },
    });
  }

  askDelete(department: Department): void {
    this.pendingDelete.set(department);
  }

  cancelDelete(): void {
    if (!this.isDeleting()) this.pendingDelete.set(null);
  }

  confirmDelete(): void {
    const department = this.pendingDelete();
    if (!department) return;
    this.isDeleting.set(true);
    this.departmentsService.remove(department.id).subscribe({
      next: () => {
        this.isDeleting.set(false);
        this.pendingDelete.set(null);
        this.toastService.success('Département supprimé.');
        this.load();
      },
      error: () => {
        this.isDeleting.set(false);
        this.toastService.error('Impossible de supprimer le département.');
      },
    });
  }

  deleteMessage(): string {
    const department = this.pendingDelete();
    return department
      ? `Supprimer « ${department.name} » ? Ses catégories et plats n'auront plus de département. Les ventes passées gardent leur classement.`
      : '';
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    const message = error.error?.message;
    return typeof message === 'string' ? message : fallback;
  }
}
