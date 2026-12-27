import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthService } from '@app/core/services/auth.service';
import { PermissionKey } from '@app/shared/types/permissions';

/**
 * N'affiche l'élément que si l'utilisateur a l'une des autorisations données :
 * `*appCan="'menu.create'"`. Ne restreint que les superviseurs ; le backend
 * reste seul juge.
 */
@Directive({ selector: '[appCan]', standalone: true })
export class CanDirective {
  readonly appCan = input.required<PermissionKey | PermissionKey[]>();

  private readonly auth = inject(AuthService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);

  constructor() {
    effect(() => {
      const allowed = this.auth.can(...[this.appCan()].flat());
      if (allowed && this.container.length === 0) {
        this.container.createEmbeddedView(this.template);
      } else if (!allowed) {
        this.container.clear();
      }
    });
  }
}
