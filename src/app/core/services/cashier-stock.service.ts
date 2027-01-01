import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { BottleMeasure } from '@app/core/services/serving-measures.service';

export interface Cashier {
  id: string;
  firstName: string;
  lastName: string;
}

/** Ce qu'un caissier détient d'un produit de stock (négatif : il a vendu plus que sa dotation). */
export interface CashierBalance {
  cashierId: string;
  cashierName: string;
  stockItemId: string;
  name: string;
  unit: string;
  containerVolumeCl?: number | null;
  servingMeasure?: BottleMeasure | null;
  /** Restante : solde actuel. */
  quantity: number;
  costPerUnit: number | null;
  /** Vendue aujourd'hui (ventes + ajouts sur table − retraits). */
  soldQuantity: number;
  /** Initiale = restante + vendue. */
  initialQuantity: number;
  /** Coût d'achat des quantités vendues (null sans coût unitaire). */
  soldCost: number | null;
}

export type CashierMovementType = 'attribution' | 'retour' | 'vente' | 'commande' | 'annulation';

export interface CashierStockMovement {
  id: string;
  cashierId: string;
  stockItemId: string;
  stockItem?: { name: string; unit: string; containerVolumeCl?: number | null; servingMeasure?: BottleMeasure | null };
  type: CashierMovementType;
  quantity: number;
  reason?: string | null;
  createdAt: string;
}

export interface CashierAllocationDto {
  cashierId: string;
  stockItemId: string;
  quantity: number;
  reason?: string;
}

@Injectable({ providedIn: 'root' })
export class CashierStockService {
  private readonly API_URL = `${environment.apiUrl}/stock/allocations`;

  constructor(private http: HttpClient) {}

  findCashiers(): Observable<ApiResponse<Cashier[]>> {
    return this.http.get<ApiResponse<Cashier[]>>(`${this.API_URL}/cashiers`);
  }

  /** Soldes d'un caissier ; le vendu et l'initial portent sur la journée courante (depuis minuit, heure locale). */
  findBalances(cashierId: string): Observable<ApiResponse<CashierBalance[]>> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return this.http.get<ApiResponse<CashierBalance[]>>(this.API_URL, {
      params: new HttpParams().set('cashierId', cashierId).set('from', startOfToday.toISOString()),
    });
  }

  findMovements(cashierId: string): Observable<ApiResponse<CashierStockMovement[]>> {
    return this.http.get<ApiResponse<CashierStockMovement[]>>(`${this.API_URL}/movements`, {
      params: new HttpParams().set('cashierId', cashierId),
    });
  }

  allocate(dto: CashierAllocationDto): Observable<ApiResponse<CashierBalance>> {
    return this.http.post<ApiResponse<CashierBalance>>(this.API_URL, dto);
  }

  returnToCentral(dto: CashierAllocationDto): Observable<ApiResponse<CashierBalance>> {
    return this.http.post<ApiResponse<CashierBalance>>(`${this.API_URL}/return`, dto);
  }

  /** Remet la ligne à 0 : la quantité restante retourne au stock central. */
  reset(dto: { cashierId: string; stockItemId: string; reason?: string }): Observable<ApiResponse<CashierBalance>> {
    return this.http.post<ApiResponse<CashierBalance>>(`${this.API_URL}/reset`, dto);
  }

  /** Réinitialise toutes les lignes d'un caissier. */
  resetAll(dto: { cashierId: string; reason?: string }): Observable<ApiResponse<CashierBalance[]>> {
    return this.http.post<ApiResponse<CashierBalance[]>>(`${this.API_URL}/reset-all`, dto);
  }

  /** Fixe la quantité restante ; l'écart passe par le stock central. */
  setQuantity(dto: {
    cashierId: string;
    stockItemId: string;
    quantity: number;
    reason?: string;
  }): Observable<ApiResponse<CashierBalance>> {
    return this.http.post<ApiResponse<CashierBalance>>(`${this.API_URL}/set`, dto);
  }
}
