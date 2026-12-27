import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { USER_ROLES } from '@app/shared/enums';
import { homeUrlFor } from '@app/shared/helpers/home-url';
import { PermissionModule } from '@app/shared/types/permissions';

/**
 * Pages enfants de restaurant-view : un superviseur n'ouvre que celles dont la
 * route déclare un module (`data.module`) qu'il a le droit de voir. Les autres
 * rôles ne sont pas concernés.
 */
export const permissionGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const user = authService.currentUser();

  if (user?.role !== USER_ROLES.SUPERVISOR) {
    return true;
  }

  const module = route.data['module'] as PermissionModule | undefined;
  if (module && authService.can(`${module}.view`)) {
    return true;
  }

  return router.parseUrl(homeUrlFor(user.role, user.permissions)!);
};
