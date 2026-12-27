import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { USER_ROLES } from '@app/shared/enums';
import { homeUrlFor } from '@app/shared/helpers/home-url';

export const roleGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const requiredRoles = route.data['roles'] as USER_ROLES[] | undefined;

  if (!requiredRoles || requiredRoles.length === 0) {
    return true;
  }

  const userRole = authService.currentUser()?.role;

  if (userRole && requiredRoles.includes(userRole)) {
    return true;
  }

  // Renvoyer vers l'accueil du rôle, pas vers /dashboard en dur : /dashboard
  // est réservé au super admin, et un propriétaire y bouclait sans fin
  // (page blanche) dès qu'une session était restée dans le localStorage.
  const home = homeUrlFor(userRole, authService.currentUser()?.permissions);
  if (home) {
    return router.parseUrl(home);
  }

  // Session sans rôle exploitable (utilisateur absent du stockage, rôle sans
  // accès web) : on repart d'une session propre sur /login.
  authService.logout();
  return false;
};
