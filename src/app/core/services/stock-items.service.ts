import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { BottleMeasure } from '@app/core/services/serving-measures.service';

export type StockMovementType = 'vente' | 'reception' | 'perte' | 'ajustement' | 'attribution' | 'retour';

/** Ingrédient de cuisine (recettes) ou produit fini vendu tel quel (bar). */
export type StockItemKind = 'ingredient' | 'finished';

export const STOCK_KIND_TABS: { value: StockItemKind; label: string }[] = [
  { value: 'ingredient', label: 'Ingrédients (cuisine)' },
  { value: 'finished', label: 'Produits finis (bar)' },
];

export interface StockItem {
  id: string;
  name: string;
  unit: string;
  kind: StockItemKind;
  quantityOnHand: number;
  alertThreshold: number;
  costPerUnit?: number | null;
  /** Contenance d'une bouteille : le produit est compté en bouteilles. */
  containerVolumeCl?: number | null;
  servingMeasureId?: string | null;
  /** Mesures que donne une bouteille, telle que saisie. */
  servingsPerBottle?: number | null;
  /** Mesure dans laquelle la bouteille se saisit et s'affiche ; absente = cl. */
  servingMeasure?: BottleMeasure | null;
  belowThreshold?: boolean;
  departmentId?: string | null;
}

export interface StockMovement {
  id: string;
  stockItemId: string;
  type: StockMovementType;
  quantity: number;
  reason?: string | null;
  /** Renseigné pour la consommation (ou l'annulation) d'une recette. */
  menuItemId?: string | null;
  createdByUserId?: string | null;
  createdByUser?: { id: string; first_name: string; last_name: string } | null;
  createdAt: string;
}

export interface StockLevels {
  unit: string;
  containerVolumeCl?: number | null;
  servingMeasure?: BottleMeasure | null;
  alertThreshold: number;
  quantityOnHand: number;
  movements: { at: string; delta: number }[];
}

export interface CreateStockItemDto {
  name: string;
  unit: string;
  kind?: StockItemKind;
  alertThreshold?: number;
  costPerUnit?: number;
  containerVolumeCl?: number | null;
  servingMeasureId?: string | null;
  servingsPerBottle?: number | null;
  departmentId?: string | null;
}

export interface UpdateStockItemDto {
  name?: string;
  unit?: string;
  kind?: StockItemKind;
  alertThreshold?: number;
  costPerUnit?: number;
  containerVolumeCl?: number | null;
  servingMeasureId?: string | null;
  servingsPerBottle?: number | null;
  departmentId?: string | null;
}

export interface CreateStockMovementDto {
  type: 'reception' | 'perte' | 'ajustement';
  quantity: number;
  reason?: string;
}

@Injectable({
  providedIn: 'root',
})
export class StockItemsService {
  private readonly API_URL = `${environment.apiUrl}/stock/items`;

  constructor(private http: HttpClient) {}

  findAll(): Observable<ApiResponse<StockItem[]>> {
    return this.http.get<ApiResponse<StockItem[]>>(this.API_URL);
  }

  findLowStock(): Observable<ApiResponse<StockItem[]>> {
    return this.http.get<ApiResponse<StockItem[]>>(`${this.API_URL}/low-stock`);
  }

  findMovements(id: string): Observable<ApiResponse<StockMovement[]>> {
    return this.http.get<ApiResponse<StockMovement[]>>(`${this.API_URL}/${id}/movements`);
  }

  getLevels(id: string, from: Date): Observable<ApiResponse<StockLevels>> {
    return this.http.get<ApiResponse<StockLevels>>(`${this.API_URL}/${id}/levels`, {
      params: { from: from.toISOString() },
    });
  }

  create(dto: CreateStockItemDto): Observable<ApiResponse<StockItem>> {
    return this.http.post<ApiResponse<StockItem>>(this.API_URL, dto);
  }

  update(id: string, dto: UpdateStockItemDto): Observable<ApiResponse<StockItem>> {
    return this.http.patch<ApiResponse<StockItem>>(`${this.API_URL}/${id}`, dto);
  }

  delete(id: string): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.API_URL}/${id}`);
  }

  recordMovement(id: string, dto: CreateStockMovementDto): Observable<ApiResponse<StockMovement>> {
    return this.http.post<ApiResponse<StockMovement>>(`${this.API_URL}/${id}/movements`, dto);
  }
}
