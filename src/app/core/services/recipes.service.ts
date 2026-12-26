import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '@app/shared/types/api.types';

export interface RecipeIngredient {
  stockItemId: string;
  name: string;
  stockUnit: string;
  /** Pour une portion, dans `unit`. */
  quantity: number;
  unit: string;
}

export interface Recipe {
  menuItemId: string;
  name: string;
  categoryName: string | null;
  /** Plat relié directement à un produit fini : enregistrer une recette remplace ce lien. */
  linkedStockItemId: string | null;
  /** Recette reprise d'un autre plat × factor ; `ingredients` est alors calculé. */
  portionOf: { menuItemId: string; name: string; factor: number } | null;
  ingredients: RecipeIngredient[];
}

export interface PortionOfDto {
  menuItemId: string;
  factor: number;
}

export interface RecipeIngredientDto {
  stockItemId: string;
  quantity: number;
  unit: string;
}

@Injectable({
  providedIn: 'root',
})
export class RecipesService {
  private readonly API_URL = `${environment.apiUrl}/recipes`;

  constructor(private http: HttpClient) {}

  findAll(): Observable<ApiResponse<Recipe[]>> {
    return this.http.get<ApiResponse<Recipe[]>>(this.API_URL);
  }

  /** Remplace la recette du plat ; une liste vide, sans `portionOf`, la supprime. */
  replace(
    menuItemId: string,
    ingredients: RecipeIngredientDto[],
    portionOf?: PortionOfDto,
  ): Observable<ApiResponse<Recipe>> {
    return this.http.put<ApiResponse<Recipe>>(`${this.API_URL}/${menuItemId}`, { ingredients, portionOf });
  }
}
