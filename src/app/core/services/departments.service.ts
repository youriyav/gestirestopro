import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

/**
 * Pôle de préparation / de chiffre d'affaires du restaurant (Cuisine, Bar…).
 * Une catégorie du menu en a un (ses plats en héritent, sauf exception) ;
 * `printsTicket` : un bon de préparation est imprimé en caisse.
 */
export interface Department {
  id: string;
  name: string;
  printsTicket: boolean;
  order: number;
}

export interface DepartmentPayload {
  name?: string;
  printsTicket?: boolean;
  order?: number;
}

@Injectable({
  providedIn: 'root',
})
export class DepartmentsService {
  private readonly API_URL = `${environment.apiUrl}/departments`;

  constructor(private http: HttpClient) {}

  findAll(): Observable<ApiResponse<Department[]>> {
    return this.http.get<ApiResponse<Department[]>>(this.API_URL);
  }

  create(payload: DepartmentPayload & { name: string }): Observable<ApiResponse<Department>> {
    return this.http.post<ApiResponse<Department>>(this.API_URL, payload);
  }

  update(id: string, payload: DepartmentPayload): Observable<ApiResponse<Department>> {
    return this.http.patch<ApiResponse<Department>>(`${this.API_URL}/${id}`, payload);
  }

  remove(id: string): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.API_URL}/${id}`);
  }
}
