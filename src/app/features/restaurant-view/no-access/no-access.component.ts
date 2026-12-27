import { Component } from '@angular/core';

@Component({
  selector: 'app-no-access',
  standalone: true,
  template: `
    <div class="p-6 lg:p-8 font-menu-body bg-menu-cream min-h-full">
      <h1 class="font-menu-heading text-2xl font-bold text-menu-ink mb-2">Aucun accès</h1>
      <p class="text-sm text-menu-ink-soft">
        Aucune autorisation n'est encore attribuée à votre compte. Demandez au propriétaire du
        restaurant de les définir, puis rechargez la page.
      </p>
    </div>
  `,
})
export class NoAccessComponent {}
