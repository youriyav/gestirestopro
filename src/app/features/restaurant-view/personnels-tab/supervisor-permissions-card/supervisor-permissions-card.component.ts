import { Component, OnInit, inject, signal } from '@angular/core';
import { PermissionsService } from '@app/core/services/permissions.service';
import { ToastService } from '@app/shared/services/toast.service';
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  PermissionAction,
  PermissionGrid,
  PermissionModule,
} from '@app/shared/types/permissions';

/** Grille des autorisations communes aux superviseurs du restaurant. */
@Component({
  selector: 'app-supervisor-permissions-card',
  standalone: true,
  templateUrl: './supervisor-permissions-card.component.html',
})
export class SupervisorPermissionsCardComponent implements OnInit {
  private readonly permissionsService = inject(PermissionsService);
  private readonly toastService = inject(ToastService);

  readonly modules = PERMISSION_MODULES;
  readonly actions = PERMISSION_ACTIONS;

  grid = signal<PermissionGrid>({});
  isLoading = signal(true);
  isSaving = signal(false);
  /** Sans grille chargée, enregistrer effacerait les droits existants. */
  loadFailed = signal(false);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.loadFailed.set(false);
    this.permissionsService.getSupervisor().subscribe({
      next: (response) => {
        this.grid.set(response.data ?? {});
        this.isLoading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.isLoading.set(false);
      },
    });
  }

  has(module: PermissionModule, action: PermissionAction): boolean {
    return this.grid()[module]?.includes(action) ?? false;
  }

  /** Cocher une action coche « Voir » ; décocher « Voir » retire tout le module. */
  toggle(module: PermissionModule, action: PermissionAction, checked: boolean): void {
    const granted = new Set(this.grid()[module] ?? []);
    if (checked) {
      granted.add(action);
      granted.add('view');
    } else if (action === 'view') {
      granted.clear();
    } else {
      granted.delete(action);
    }
    this.grid.set({ ...this.grid(), [module]: [...granted] });
  }

  save(): void {
    this.isSaving.set(true);
    this.permissionsService.updateSupervisor(this.grid()).subscribe({
      next: (response) => {
        this.grid.set(response.data ?? {});
        this.isSaving.set(false);
        this.toastService.success('Autorisations enregistrées.');
      },
      error: () => {
        this.isSaving.set(false);
        this.toastService.error("Impossible d'enregistrer les autorisations.");
      },
    });
  }
}
