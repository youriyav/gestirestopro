/** Filtres communs à tous les blocs de la page Statistiques. */
export interface StatisticsFilters {
  // Jours au format AAAA-MM-JJ, dans le fuseau du navigateur, bornes incluses.
  from: string;
  to: string;
  // '' : tous ; 'none' : ventes sans département.
  departmentId: string;
  // '' : tous les caissiers.
  cashierId: string;
}
