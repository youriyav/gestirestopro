import { environment } from '../../../environments/environment';

/**
 * The public menu URL for a restaurant slug — what the printed QR code
 * encodes. In production this is a real subdomain of the wildcard domain
 * (landing); locally there's no real subdomain to resolve, so it falls back
 * to landing's dev server with the slug as a query param instead.
 * `salleId` (a room's QR code) makes the menu show that room's menu/prices.
 */
export function buildPublicMenuUrl(slug: string, salleId?: string | null): string {
  const salle = salleId ? `salle=${encodeURIComponent(salleId)}` : '';
  if (environment.production) {
    return `https://${slug}.${environment.publicMenuDomain}${salle ? `/?${salle}` : ''}`;
  }
  return `http://${environment.publicMenuDomain}/menu?slug=${encodeURIComponent(slug)}${salle ? `&${salle}` : ''}`;
}
