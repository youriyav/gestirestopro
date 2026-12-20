import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { catchError, switchMap, throwError } from 'rxjs';

const isAuthEndpoint = (url: string) => url.includes('/auth/login') || url.includes('/auth/refresh');

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = authService.getAccessToken();

  // Add Authorization header if token exists and not login/refresh endpoints
  if (token && !isAuthEndpoint(req.url)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(req).pipe(
    catchError(error => {
      // Jeton d'accès expiré : on renouvelle la session puis on rejoue la requête une fois.
      // Pas pendant une impersonation : ce jeton-là n'est pas renouvelable et un 401
      // ne doit pas déconnecter l'admin.
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        isAuthEndpoint(req.url) ||
        authService.isImpersonating()
      ) {
        return throwError(() => error);
      }

      return authService.refreshToken().pipe(
        catchError(refreshError => {
          // Retour au login seulement si le refresh token est refusé ou absent ;
          // une coupure réseau ou une erreur serveur ne termine pas la session.
          if (refreshError instanceof HttpErrorResponse && (refreshError.status === 400 || refreshError.status === 401)) {
            authService.logout();
          }
          return throwError(() => refreshError);
        }),
        switchMap(() => {
          const newToken = authService.getAccessToken();
          return next(req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } }));
        })
      );
    })
  );
};
