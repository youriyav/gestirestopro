import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

/** Mesure de vente au détail du restaurant (shot, baby, verre). */
export interface ServingMeasure {
  id: string;
  name: string;
  volumeCl: number;
}

/** La mesure d'une bouteille donnée : « 18 Shot par bouteille ». */
export interface BottleMeasure extends ServingMeasure {
  perBottle: number;
}

export interface ServingMeasurePayload {
  name?: string;
  volumeCl?: number;
}

@Injectable({ providedIn: 'root' })
export class ServingMeasuresService {
  private readonly API_URL = `${environment.apiUrl}/serving-measures`;

  constructor(private http: HttpClient) {}

  findAll(): Observable<ApiResponse<ServingMeasure[]>> {
    return this.http.get<ApiResponse<ServingMeasure[]>>(this.API_URL);
  }

  create(payload: Required<ServingMeasurePayload>): Observable<ApiResponse<ServingMeasure>> {
    return this.http.post<ApiResponse<ServingMeasure>>(this.API_URL, payload);
  }

  update(id: string, payload: ServingMeasurePayload): Observable<ApiResponse<ServingMeasure>> {
    return this.http.patch<ApiResponse<ServingMeasure>>(`${this.API_URL}/${id}`, payload);
  }

  remove(id: string): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.API_URL}/${id}`);
  }
}
