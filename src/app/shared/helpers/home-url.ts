import { USER_ROLES } from '@app/shared/enums';

// Page d'accueil web de chaque rôle. Chaque URL doit être autorisée pour ce
// rôle par son roleGuard, sinon le garde y renverrait l'utilisateur en boucle.
// Null : rôle sans accès à l'admin web (caissier, serveur…) ou rôle inconnu.
export function homeUrlFor(role: USER_ROLES | undefined): string | null {
  switch (role) {
    case USER_ROLES.SUPER_ADMIN:
      return '/dashboard';
    case USER_ROLES.OWNER:
      return '/restaurant-view/dashboard';
    case USER_ROLES.STOCK_MANAGER:
      return '/restaurant-view/stock';
    default:
      return null;
  }
}
