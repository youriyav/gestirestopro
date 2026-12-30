import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { PeriodRange } from '@app/shared/helpers/chart-series';
import { StatisticsFilters } from '@features/statistics/statistics-filters';

export interface SaleItem {
  id: string;
  // Null : article hors menu, saisi à la main par le caissier.
  menuItemId?: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  // Département figé à la vente (Cuisine, Bar…) ; null = sans département.
  departmentId?: string | null;
  departmentName?: string | null;
}

export interface Sale {
  id: string;
  tableLabel: string;
  serverName?: string | null;
  cashierId?: string | null;
  cashier?: { id: string; first_name: string; last_name: string } | null;
  total: number;
  printedAt: string;
  items: SaleItem[];
}

export interface SalesQuery {
  date?: string;
  cashierId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedSales {
  data: Sale[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

export interface SalesStats {
  revenue: number;
  orderCount: number;
  averageBasket: number;
  totalExpenses: number;
  expenseCount: number;
  netRevenue: number;
  departmentBreakdown: { departmentId: string | null; name: string; amount: number }[];
}

export interface ProductSales {
  menuItemId: string | null;
  name: string;
  quantity: number;
  amount: number;
}

export interface SalesAnalytics {
  sales: { at: string; total: number }[];
  previousSales: { at: string; total: number }[];
  products: ProductSales[];
  unsold: { menuItemId: string; name: string; categoryName: string | null }[];
}

@Injectable({
  providedIn: 'root',
})
export class SalesService {
  private readonly API_URL = `${environment.apiUrl}/sales`;

  constructor(private http: HttpClient) {}

  getStats(range: { from: Date; to: Date }): Observable<ApiResponse<SalesStats>> {
    return this.http.get<ApiResponse<SalesStats>>(`${this.API_URL}/stats`, {
      params: { from: range.from.toISOString(), to: range.to.toISOString() },
    });
  }

  getAnalytics(range: PeriodRange): Observable<ApiResponse<SalesAnalytics>> {
    return this.http.get<ApiResponse<SalesAnalytics>>(`${this.API_URL}/analytics`, {
      params: {
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        previousFrom: range.previousFrom.toISOString(),
        previousTo: range.previousTo.toISOString(),
      },
    });
  }

  /** Produits vendus, des jours `from` à `to` inclus (fuseau du navigateur). */
  getProductStatistics(filters: StatisticsFilters): Observable<ApiResponse<ProductSales[]>> {
    const params: Record<string, string> = {
      from: new Date(`${filters.from}T00:00:00.000`).toISOString(),
      to: new Date(`${filters.to}T23:59:59.999`).toISOString(),
    };
    if (filters.cashierId) params['cashierId'] = filters.cashierId;
    if (filters.departmentId) params['departmentId'] = filters.departmentId;

    return this.http.get<ApiResponse<ProductSales[]>>(`${this.API_URL}/statistics/products`, {
      params,
    });
  }

  findAll(query: SalesQuery = {}): Observable<ApiResponse<PaginatedSales>> {
    const params: Record<string, string> = {};
    if (query.date) params['date'] = query.date;
    if (query.cashierId) params['cashierId'] = query.cashierId;
    if (query.page) params['page'] = String(query.page);
    if (query.limit) params['limit'] = String(query.limit);

    return this.http.get<ApiResponse<PaginatedSales>>(this.API_URL, { params });
  }
}
