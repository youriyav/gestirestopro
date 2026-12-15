import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

/** A named price list ("Menu principal", "VIP"...) that rooms (emplacements) sell from. */
export interface Menu {
  id: string;
  name: string;
  isDefault: boolean;
  order: number;
  restaurantId: string;
}

/** A dish as sold in one menu: its price and availability there. */
export interface MenuEntry {
  id: string;
  menuId: string;
  menuItemId: string;
  price: number;
  isAvailable: boolean;
  order: number;
}

export interface MenuEntryInput {
  menuItemId: string;
  price: number;
  isAvailable?: boolean;
  order?: number;
}

/** A dish as sold in one menu (GET menus/:id/resolved). */
export interface ResolvedMenuItem {
  id: string;
  name: string;
  categoryId: string;
  price: number;
  isAvailable: boolean;
  order: number;
}

export interface ResolvedMenuCategory {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  order: number;
  items: ResolvedMenuItem[];
}

/** One menu with its own categories, each with its dishes at this menu's price. */
export interface ResolvedMenu {
  menu: Pick<Menu, 'id' | 'name' | 'isDefault'>;
  categories: ResolvedMenuCategory[];
}

export interface CreateMenuDto {
  name: string;
  isDefault?: boolean;
  order?: number;
  /** Start as a copy (categories, dishes, prices) of this menu; omit to start empty. */
  copyFromMenuId?: string;
}

export type UpdateMenuDto = Partial<Omit<CreateMenuDto, 'copyFromMenuId'>>;

@Injectable({
  providedIn: 'root',
})
export class MenusService {
  private readonly API_URL = `${environment.apiUrl}/menus`;

  constructor(private http: HttpClient) {}

  /** The default menu is created server-side on first call if the restaurant has none yet. */
  findAll(): Observable<ApiResponse<Menu[]>> {
    return this.http.get<ApiResponse<Menu[]>>(this.API_URL);
  }

  create(dto: CreateMenuDto): Observable<ApiResponse<Menu>> {
    return this.http.post<ApiResponse<Menu>>(this.API_URL, dto);
  }

  update(id: string, dto: UpdateMenuDto): Observable<ApiResponse<Menu>> {
    return this.http.patch<ApiResponse<Menu>>(`${this.API_URL}/${id}`, dto);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${id}`);
  }

  /** The menu's own categories, each with its dishes at this menu's price. */
  getResolved(menuId: string): Observable<ApiResponse<ResolvedMenu>> {
    return this.http.get<ApiResponse<ResolvedMenu>>(`${this.API_URL}/${menuId}/resolved`);
  }

  /** Shows existing categories in this menu. */
  linkCategories(menuId: string, categoryIds: string[]): Observable<ApiResponse<ResolvedMenu>> {
    return this.http.put<ApiResponse<ResolvedMenu>>(`${this.API_URL}/${menuId}/categories`, { categoryIds });
  }

  /** Removes a category — and its dishes — from this menu only. */
  unlinkCategory(menuId: string, categoryId: string): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${menuId}/categories/${categoryId}`);
  }

  findEntries(menuId: string): Observable<ApiResponse<MenuEntry[]>> {
    return this.http.get<ApiResponse<MenuEntry[]>>(`${this.API_URL}/${menuId}/entries`);
  }

  /** Adds dishes to the menu, or updates their price/availability if already in it. */
  upsertEntries(menuId: string, entries: MenuEntryInput[]): Observable<ApiResponse<MenuEntry[]>> {
    return this.http.put<ApiResponse<MenuEntry[]>>(`${this.API_URL}/${menuId}/entries`, { entries });
  }

  removeEntry(menuId: string, menuItemId: string): Observable<void> {
    return this.http.delete<void>(`${this.API_URL}/${menuId}/entries/${menuItemId}`);
  }
}
