import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

/** Ce que le restaurant imprime en tête et en pied de ses tickets. */
export interface TicketSettings {
  showLogo: boolean;
  showName: boolean;
  showAddress: boolean;
  showPhone: boolean;
  header: string;
  footer: string;
  /** Textes imprimés en grand (double hauteur). */
  largeName: boolean;
  largeContact: boolean;
  largeHeader: boolean;
  largeOrderInfo: boolean;
  largeItems: boolean;
  largeTotal: boolean;
  largeFooter: boolean;
  largePreparation: boolean;
}

/** Réglages + informations du restaurant imprimables en tête de ticket. */
export interface TicketSettingsView extends TicketSettings {
  restaurantName: string;
  restaurantAddress: string | null;
  restaurantPhone: string | null;
  logoUrl: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class TicketSettingsService {
  private readonly API_URL = `${environment.apiUrl}/ticket-settings`;

  constructor(private http: HttpClient) {}

  get(): Observable<ApiResponse<TicketSettingsView>> {
    return this.http.get<ApiResponse<TicketSettingsView>>(this.API_URL);
  }

  update(settings: TicketSettings): Observable<ApiResponse<TicketSettingsView>> {
    return this.http.patch<ApiResponse<TicketSettingsView>>(this.API_URL, settings);
  }
}
