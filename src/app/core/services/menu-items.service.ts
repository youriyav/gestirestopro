import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';
import { MenuCategory } from './menu-categories.service';

/**
 * A catalog dish. Its price/availability depend on the menu it's sold in
 * (MenusService entries); `price` / `isAvailable` here are read-only — those
 * of the default menu (another menu's price, unavailable, if the dish isn't
 * in the default menu; 0 if it's in no menu).
 */
export interface MenuItem {
  id: string;
  name: string;
  categoryId: string;
  category?: MenuCategory;
  readonly price: number;
  unit?: string;
  description?: string;
  imageUrl?: string;
  imageObjectKey?: string;
  readonly isAvailable: boolean;
  order: number;
  stockItemId?: string | null;
  stockQuantityPerSale?: number;
  stockServingCl?: number | null;
  trackStock?: boolean;
  /** Exception au département de la catégorie ; null = comme la catégorie. */
  departmentId?: string | null;
}

/** One menu a new dish is sold in, at its price there. */
export interface MenuPlacement {
  menuId: string;
  price: number;
  isAvailable?: boolean;
}

export interface CreateMenuItemDto {
  name: string;
  categoryId: string;
  /** Menus the dish is created in (omit for a catalog-only dish). */
  menus?: MenuPlacement[];
  unit?: string;
  description?: string;
  order?: number;
  stockItemId?: string | null;
  stockQuantityPerSale?: number;
  stockServingCl?: number | null;
  trackStock?: boolean;
  /** Exception au département de la catégorie ; null = comme la catégorie. */
  departmentId?: string | null;
}

/** Catalog fields only — prices/availability are edited through MenusService entries. */
export interface UpdateMenuItemDto {
  name?: string;
  categoryId?: string;
  unit?: string;
  description?: string;
  order?: number;
  stockItemId?: string | null;
  stockQuantityPerSale?: number;
  stockServingCl?: number | null;
  trackStock?: boolean;
  /** Exception au département de la catégorie ; null = comme la catégorie. */
  departmentId?: string | null;
}

export interface FindPublicMenuItemsParams {
  category?: string;
  search?: string;
}

@Injectable({
  providedIn: 'root',
})
export class MenuItemsService {
  private readonly API_URL = `${environment.apiUrl}/menu/items`;

  constructor(private http: HttpClient) {}

  findPublic(params: FindPublicMenuItemsParams = {}): Observable<ApiResponse<MenuItem[]>> {
    const query: Record<string, string> = {};
    if (params.category) query['category'] = params.category;
    if (params.search) query['search'] = params.search;

    return this.http.get<ApiResponse<MenuItem[]>>(this.API_URL, { params: query });
  }

  findAllAdmin(): Observable<ApiResponse<MenuItem[]>> {
    return this.http.get<ApiResponse<MenuItem[]>>(`${this.API_URL}/all`);
  }

  create(createMenuItemDto: CreateMenuItemDto): Observable<ApiResponse<MenuItem>> {
    return this.http.post<ApiResponse<MenuItem>>(this.API_URL, createMenuItemDto);
  }

  update(id: string, updateMenuItemDto: UpdateMenuItemDto): Observable<ApiResponse<MenuItem>> {
    return this.http.patch<ApiResponse<MenuItem>>(`${this.API_URL}/${id}`, updateMenuItemDto);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${id}`);
  }

  uploadImage(id: string, file: File): Observable<ApiResponse<MenuItem>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<MenuItem>>(`${this.API_URL}/${id}/image`, formData);
  }
}
