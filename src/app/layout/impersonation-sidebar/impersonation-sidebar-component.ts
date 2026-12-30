import { Component, Type, computed, inject, input, output } from '@angular/core';
import { CommonModule, NgComponentOutlet } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { RestaurantIcon } from '@app/components/ui/icons/restaurant/restaurant.icon';
import { PlatIcon } from '@app/components/ui/icons/plat/plat.icon';
import { UsersIcon } from '@app/components/ui/icons/users/users.icon';
import { SettingsIcon } from '@app/components/ui/icons/settings/settings.icon';
import { HomeIcon } from '@app/components/ui/icons/home/home.icon';
import { RevenueIcon } from '@app/components/ui/icons/revenue/revenue.icon';
import { WalletIcon } from '@app/components/ui/icons/wallet/wallet.icon';
import { OrdersIcon } from '@app/components/ui/icons/orders/orders.icon';
import { InventoryIcon } from '@app/components/ui/icons/inventory/inventory.icon';
import { USER_ROLES } from '@app/shared/enums';
import { PermissionModule } from '@app/shared/types/permissions';

interface RestaurantNavItem {
  label: string;
  route: string;
  icon: Type<unknown>;
  roles?: USER_ROLES[]; // Rôles autorisés — absent = accessible à tous (une fois dans ce menu)
  module?: PermissionModule; // Module à voir pour un superviseur — absent = page interdite
}

@Component({
  selector: 'app-impersonation-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule, NgComponentOutlet],
  templateUrl: './impersonation-sidebar-component.html',
  styleUrl: './impersonation-sidebar-component.css',
})
export class ImpersonationSidebarComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  isOpen = input<boolean>(false);
  closeSidebar = output<void>();

  restaurant = computed(() => this.authService.impersonatedRestaurant());

  readonly navItems: RestaurantNavItem[] = [
    { label: 'Dashboard', route: '/restaurant-view/dashboard', icon: HomeIcon },
    { label: 'Table', route: '/restaurant-view/table', module: 'table', icon: RestaurantIcon },
    { label: 'Menu', route: '/restaurant-view/menu', module: 'menu', icon: PlatIcon },
    { label: 'Personnels', route: '/restaurant-view/personnels', module: 'personnel', icon: UsersIcon },
    {
      label: 'Stock',
      route: '/restaurant-view/stock', module: 'inventory',
      icon: InventoryIcon,
      roles: [USER_ROLES.OWNER, USER_ROLES.STOCK_MANAGER],
    },
    {
      label: 'Recettes',
      route: '/restaurant-view/recettes', module: 'inventory',
      icon: PlatIcon,
      roles: [USER_ROLES.OWNER, USER_ROLES.STOCK_MANAGER],
    },
    {
      label: 'Inventaire',
      route: '/restaurant-view/inventaire', module: 'inventory',
      icon: InventoryIcon,
      roles: [USER_ROLES.OWNER, USER_ROLES.STOCK_MANAGER],
    },
    {
      label: 'Dotations',
      route: '/restaurant-view/dotations', module: 'allocation',
      icon: InventoryIcon,
      roles: [USER_ROLES.OWNER, USER_ROLES.STOCK_MANAGER],
    },
    { label: 'Ventes', route: '/restaurant-view/ventes', module: 'bill', icon: RevenueIcon },
    { label: 'Statistiques', route: '/restaurant-view/statistiques', module: 'bill', icon: RevenueIcon },
    { label: 'Additions', route: '/restaurant-view/additions', module: 'bill', icon: OrdersIcon },
    { label: 'Dépenses', route: '/restaurant-view/depenses', module: 'expense', icon: WalletIcon },
    { label: 'Paramètres', route: '/restaurant-view/parametres', icon: SettingsIcon },
  ];

  /** Vérifie si l'utilisateur connecté a un rôle autorisé pour cet item. */
  hasRole(requiredRoles?: USER_ROLES[]): boolean {
    if (!requiredRoles || requiredRoles.length === 0) return true;
    const userRole = this.authService.currentUser()?.role;
    return !!userRole && requiredRoles.includes(userRole);
  }

  /**
   * Pendant l'impersonation (toujours un super-admin), aucun filtre — même
   * bypass que RolesGuard côté backend (isAdmin). Seule une connexion
   * directe (rôle restaurant-scopé, ex. STOCK_MANAGER) est réellement
   * filtrée : ce rôle ne doit voir que "Stock".
   */
  readonly filteredNavItems = computed<RestaurantNavItem[]>(() =>
    this.authService.isImpersonating() ? this.navItems : this.navItems.filter((item) => this.isVisible(item)),
  );

  private isVisible(item: RestaurantNavItem): boolean {
    if (this.authService.currentUser()?.role === USER_ROLES.SUPERVISOR) {
      return !!item.module && this.authService.can(`${item.module}.view`);
    }
    return this.hasRole(item.roles);
  }

  planLabel(plan: string | undefined): string {
    switch (plan) {
      case 'essentiel':
        return 'Essentiel';
      case 'pro':
        return 'Pro';
      case 'business':
        return 'Business';
      default:
        return '';
    }
  }

  isActiveRoute(route: string): boolean {
    return this.router.url === route || this.router.url.startsWith(route + '/');
  }

  onLinkClick(): void {
    if (this.isOpen()) {
      this.closeSidebar.emit();
    }
  }

  restaurantInitials(): string {
    const name = this.restaurant()?.name ?? '';
    return name.slice(0, 2).toUpperCase() || '?';
  }

  getUserDisplayName(): string {
    const user = this.authService.currentUser();
    if (user?.first_name && user?.last_name) {
      return `${user.first_name} ${user.last_name}`;
    }
    return user?.first_name || user?.email || 'Utilisateur';
  }

  getUserInitials(): string {
    const user = this.authService.currentUser();
    if (user?.first_name && user?.last_name) {
      return `${user.first_name.charAt(0)}${user.last_name.charAt(0)}`.toUpperCase();
    }
    return user?.email?.charAt(0).toUpperCase() ?? 'U';
  }

  /** "Super Admin" seulement en impersonation — une connexion directe OWNER/STOCK_MANAGER affiche son propre rôle. */
  getUserRoleLabel(): string {
    if (this.authService.isImpersonating()) return 'Super Admin';
    const roleLabels: Partial<Record<USER_ROLES, string>> = {
      [USER_ROLES.OWNER]: 'Propriétaire',
      [USER_ROLES.STOCK_MANAGER]: 'Gestionnaire de stock',
      [USER_ROLES.SUPERVISOR]: 'Superviseur',
    };
    const role = this.authService.currentUser()?.role;
    return (role && roleLabels[role]) || '';
  }
}
