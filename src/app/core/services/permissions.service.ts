import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { PermissionGrid } from '@app/shared/types/permissions';

@Injectable({ providedIn: 'root' })
export class PermissionsService {
  private readonly http = inject(HttpClient);
  private readonly API_URL = `${environment.apiUrl}/permissions`;

  getSupervisor(): Observable<ApiResponse<PermissionGrid>> {
    return this.http.get<ApiResponse<PermissionGrid>>(`${this.API_URL}/supervisor`);
  }

  updateSupervisor(permissions: PermissionGrid): Observable<ApiResponse<PermissionGrid>> {
    return this.http.put<ApiResponse<PermissionGrid>>(`${this.API_URL}/supervisor`, { permissions });
  }
}
