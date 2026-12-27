import { Injectable, computed, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, tap, finalize, throwError, shareReplay } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { USER_ROLES } from '@app/shared/enums';
import { PermissionAction, PermissionGrid, PermissionKey, PermissionModule } from '@app/shared/types/permissions';

export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  address?: string;
  isAdmin: boolean;
  role?: USER_ROLES;
  isActivate: boolean;
  /** Présent uniquement pour un superviseur. */
  permissions?: PermissionGrid;
}

export interface ImpersonatedRestaurant {
  id: string;
  name: string;
  city: string;
  plan: string;
  status: string;
  address?: string;
  phone?: string;
  logoUrl?: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  user: User;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshTokenRequest {
  refresh_token: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly API_URL = `${environment.apiUrl}/auth`;
  private readonly ACCESS_TOKEN_KEY = 'access_token';
  private readonly REFRESH_TOKEN_KEY = 'refresh_token';
  private readonly USER_KEY = 'user';

  private _currentUser = signal<User | null>(null);
  private _isAuthenticated = signal<boolean>(false);
  private _isLoading = signal<boolean>(false);

  // Impersonation state — deliberately kept in memory only (not localStorage):
  // a reload during impersonation drops back to the admin's own session
  // rather than persisting an elevated-access token longer than a tab's life.
  private _impersonationToken = signal<string | null>(null);
  private _impersonatedRestaurant = signal<ImpersonatedRestaurant | null>(null);

  // Refresh en cours, partagé entre les requêtes en 401 simultanées.
  private refreshInFlight: Observable<ApiResponse<LoginResponse>> | null = null;

  constructor(
    private http: HttpClient,
    private router: Router
  ) {
    this.loadUserFromStorage();
  }

  get currentUser() {
    return this._currentUser.asReadonly();
  }

  get isAuthenticated() {
    return this._isAuthenticated.asReadonly();
  }

  get isLoading() {
    return this._isLoading.asReadonly();
  }

  get impersonatedRestaurant() {
    return this._impersonatedRestaurant.asReadonly();
  }

  readonly isImpersonating = computed(() => this._impersonationToken() !== null);

  /**
   * L'utilisateur a-t-il l'une de ces autorisations ? Seul un superviseur est
   * limité par la grille ; les autres rôles sont gérés par les rôles de route.
   */
  can(...keys: PermissionKey[]): boolean {
    const user = this.currentUser();
    if (user?.role !== USER_ROLES.SUPERVISOR) return true;

    return keys.some((key) => {
      const [module, action] = key.split('.') as [PermissionModule, PermissionAction];
      return user.permissions?.[module]?.includes(action) ?? false;
    });
  }

  startImpersonation(accessToken: string, restaurant: ImpersonatedRestaurant): void {
    this._impersonationToken.set(accessToken);
    this._impersonatedRestaurant.set(restaurant);
  }

  stopImpersonation(): void {
    this._impersonationToken.set(null);
    this._impersonatedRestaurant.set(null);
  }

  updateImpersonatedRestaurant(patch: Partial<ImpersonatedRestaurant>): void {
    const current = this._impersonatedRestaurant();
    if (!current) return;
    this._impersonatedRestaurant.set({ ...current, ...patch });
  }

  login(credentials: LoginRequest): Observable<ApiResponse<LoginResponse>> {
    this._isLoading.set(true);
    return this.http.post<ApiResponse<LoginResponse>>(`${this.API_URL}/login`, credentials).pipe(
      tap(response => {
        this.setSession(response.data!);
      }),
      finalize(() => this._isLoading.set(false)) 
    );
  }

  /**
   * Renouvelle les jetons avec le refresh token. Un seul appel à la fois :
   * les requêtes qui tombent en 401 en même temps attendent le même refresh.
   * Sans refresh token, échoue avec un statut 401 (session terminée).
   */
  refreshToken(): Observable<ApiResponse<LoginResponse>> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const refreshToken = this.getRefreshToken();
    if (!refreshToken) {
      return throwError(() => new HttpErrorResponse({ status: 401, statusText: 'No refresh token' }));
    }

    this.refreshInFlight = this.http
      .post<ApiResponse<LoginResponse>>(`${this.API_URL}/refresh`, { refresh_token: refreshToken })
      .pipe(
        tap(response => this.setSession(response.data!)),
        finalize(() => (this.refreshInFlight = null)),
        shareReplay(1)
      );
    return this.refreshInFlight;
  }

  getProfile(): Observable<ApiResponse<User>> {
    this._isLoading.set(true);
    // Une erreur ne déconnecte pas : la fin de session (refresh refusé) est
    // décidée par authInterceptor, pas par une coupure ou une erreur serveur.
    return this.http.get<ApiResponse<User>>(`${this.API_URL}/profile`).pipe(
      tap(response => {
        this._currentUser.set(response.data!);
        this.saveUserToStorage(response.data!);
      }),
      finalize(() => this._isLoading.set(false))
    );
  }

  logout(): void {
    localStorage.removeItem(this.ACCESS_TOKEN_KEY);
    localStorage.removeItem(this.REFRESH_TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this._currentUser.set(null);
    this._isAuthenticated.set(false);
    this.router.navigate(['/login']);
  }

  getAccessToken(): string | null {
    return this._impersonationToken() ?? localStorage.getItem(this.ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(this.REFRESH_TOKEN_KEY);
  }

  isLoggedIn(): boolean {
    return !!this.getAccessToken();
  }

  private setSession(authResult: LoginResponse): void {
    localStorage.setItem(this.ACCESS_TOKEN_KEY, authResult.access_token);
    localStorage.setItem(this.REFRESH_TOKEN_KEY, authResult.refresh_token);
    this.saveUserToStorage(authResult.user);
    this._currentUser.set(authResult.user);
    this._isAuthenticated.set(true);
  }

  private saveUserToStorage(user: User): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
  }

  private loadUserFromStorage(): void {
    const userJson = localStorage.getItem(this.USER_KEY);
    const token = this.getAccessToken();

    if (userJson && token) {
      try {
        const user = JSON.parse(userJson) as User;
        this._currentUser.set(user);
        this._isAuthenticated.set(true);
      } catch (error) {
        console.error('Error parsing user from storage:', error);
        this.logout();
      }
    }
  }
}
