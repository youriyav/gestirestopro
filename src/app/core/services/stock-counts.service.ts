import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { BottleMeasure } from '@app/core/services/serving-measures.service';

export interface StockCountLine {
  stockItemId: string;
  stockItem?: { name: string; unit: string; containerVolumeCl?: number | null; servingMeasure?: BottleMeasure | null } | null;
  theoreticalQuantity: number;
  countedQuantity: number;
  /** compté − théorique : négatif = manque. */
  difference: number;
}

export interface StockCount {
  id: string;
  note?: string | null;
  createdByUser?: { id: string; first_name: string; last_name: string } | null;
  lines: StockCountLine[];
  createdAt: string;
}

export interface CreateStockCountDto {
  note?: string;
  lines: { stockItemId: string; countedQuantity: number }[];
}

@Injectable({
  providedIn: 'root',
})
export class StockCountsService {
  private readonly API_URL = `${environment.apiUrl}/stock/counts`;

  constructor(private http: HttpClient) {}

  findAll(): Observable<ApiResponse<StockCount[]>> {
    return this.http.get<ApiResponse<StockCount[]>>(this.API_URL);
  }

  create(dto: CreateStockCountDto): Observable<ApiResponse<StockCount>> {
    return this.http.post<ApiResponse<StockCount>>(this.API_URL, dto);
  }
}
