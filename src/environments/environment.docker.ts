// Build Docker (docker-compose à la racine de ZOYA) : l'API est appelée sur
// la même origine, sous /api ; le nginx du conteneur front la relaie au
// service « backend » (voir docker/nginx/default.conf).
export const environment = {
  production: true,
  apiUrl: '/api',
  // Wildcard domain the public menu is served on (landing), one subdomain per restaurant slug.
  publicMenuDomain: 'gestirestopro.com'
};
