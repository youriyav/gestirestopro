import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

/** Sortie de caisse (montant + motif), saisie sur le mobile ou dans la console. */
export interface Expense {
  id: string;
  amount: number;
  reason: string;
  cashierId?: string | null;
  cashier?: { id: string; first_name: string; last_name: string } | null;
  spentAt: string;
}

export interface NewExpense {
  /** Clé d'idempotence : renvoyer la même dépense ne crée pas de doublon. */
  clientId: string;
  amount: number;
  reason: string;
  spentAt: string;
}

export interface ExpensesQuery {
  date?: string;
  cashierId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedExpenses {
  data: Expense[];
  // totalAmount : somme de toutes les dépenses filtrées, pas seulement de la page.
  meta: { total: number; page: number; limit: number; totalPages: number; totalAmount: number };
}

@Injectable({
  providedIn: 'root',
})
export class ExpensesService {
  private readonly API_URL = `${environment.apiUrl}/expenses`;

  constructor(private http: HttpClient) {}

  findAll(query: ExpensesQuery = {}): Observable<ApiResponse<PaginatedExpenses>> {
    const params: Record<string, string> = {};
    if (query.date) params['date'] = query.date;
    if (query.cashierId) params['cashierId'] = query.cashierId;
    if (query.page) params['page'] = String(query.page);
    if (query.limit) params['limit'] = String(query.limit);

    return this.http.get<ApiResponse<PaginatedExpenses>>(this.API_URL, { params });
  }

  create(expense: NewExpense): Observable<ApiResponse<Expense>> {
    return this.http.post<ApiResponse<Expense>>(this.API_URL, expense);
  }

  remove(id: string): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.API_URL}/${id}`);
  }
}
