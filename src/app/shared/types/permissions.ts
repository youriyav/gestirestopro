/** Miroir de backend/src/shared/permissions/permissions.ts. */
export type PermissionAction = 'view' | 'create' | 'update' | 'delete';
export type PermissionModule =
  | 'personnel'
  | 'inventory'
  | 'allocation'
  | 'bill'
  | 'expense'
  | 'menu'
  | 'table';
export type PermissionKey = `${PermissionModule}.${PermissionAction}`;
export type PermissionGrid = Partial<Record<PermissionModule, PermissionAction[]>>;

export const PERMISSION_ACTIONS: { key: PermissionAction; label: string }[] = [
  { key: 'view', label: 'Voir' },
  { key: 'create', label: 'Créer' },
  { key: 'update', label: 'Modifier' },
  { key: 'delete', label: 'Supprimer' },
];

/** Modules dans l'ordre d'affichage ; `route` est la page d'accueil du module. */
export const PERMISSION_MODULES: {
  key: PermissionModule;
  label: string;
  actions: PermissionAction[];
  route: string;
}[] = [
  { key: 'table', label: 'Tables', actions: ['view', 'create', 'update', 'delete'], route: '/restaurant-view/table' },
  { key: 'menu', label: 'Menu', actions: ['view', 'create', 'update', 'delete'], route: '/restaurant-view/menu' },
  { key: 'personnel', label: 'Personnel', actions: ['view', 'create', 'update', 'delete'], route: '/restaurant-view/personnels' },
  { key: 'inventory', label: 'Inventaire', actions: ['view', 'create', 'update', 'delete'], route: '/restaurant-view/stock' },
  { key: 'allocation', label: 'Dotations', actions: ['view', 'create', 'update', 'delete'], route: '/restaurant-view/dotations' },
  { key: 'bill', label: 'Additions et ventes', actions: ['view', 'create'], route: '/restaurant-view/additions' },
  { key: 'expense', label: 'Dépenses', actions: ['view', 'create', 'delete'], route: '/restaurant-view/depenses' },
];
