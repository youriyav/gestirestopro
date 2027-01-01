import { Component, effect, input, output, untracked } from '@angular/core';
import { fromBottles, splitBottles } from '@app/shared/helpers/units';

/** Saisie « bouteilles pleines + cl restants » ; la valeur est en bouteilles (décimales). */
@Component({
  selector: 'app-bottle-input',
  standalone: true,
  template: `
    <div class="flex items-center gap-1.5">
      <input type="number" min="0" step="1" [value]="bottles" (input)="onBottles($any($event.target).value)"
        class="w-20 p-2.5 rounded-xl border border-menu-cream-2 text-right font-menu-mono" [attr.aria-label]="label() + ' : bouteilles'" />
      <span class="text-xs text-menu-ink-soft">bt</span>
      <input type="number" min="0" step="any" [value]="cl" (input)="onCl($any($event.target).value)"
        class="w-20 p-2.5 rounded-xl border border-menu-cream-2 text-right font-menu-mono" [attr.aria-label]="label() + ' : cl'" />
      <span class="text-xs text-menu-ink-soft">cl</span>
    </div>
  `,
})
export class BottleInputComponent {
  volumeCl = input.required<number>();
  value = input<number | null>(null);
  label = input('Quantité');
  valueChange = output<number | null>();

  bottles = '';
  cl = '';
  /** Dernière valeur émise : la recevoir en retour ne doit pas réécrire la saisie. */
  private emitted: number | null = null;

  constructor() {
    effect(() => {
      const value = this.value();
      const volume = this.volumeCl();
      untracked(() => {
        if (value === this.emitted && (this.bottles || this.cl)) return;
        this.emitted = value;
        if (value === null) {
          this.bottles = '';
          this.cl = '';
          return;
        }
        const parts = splitBottles(Math.max(0, value), volume);
        this.bottles = String(parts.bottles);
        this.cl = String(parts.cl);
      });
    });
  }

  onBottles(raw: string): void {
    this.bottles = raw;
    this.emit();
  }

  onCl(raw: string): void {
    this.cl = raw;
    this.emit();
  }

  private emit(): void {
    const empty = !this.bottles.trim() && !this.cl.trim();
    const bottles = Number(this.bottles || 0);
    const cl = Number(this.cl || 0);
    const valid = !empty && bottles >= 0 && cl >= 0 && Number.isFinite(bottles + cl);
    this.emitted = valid ? fromBottles(bottles, cl, this.volumeCl()) : null;
    this.valueChange.emit(this.emitted);
  }
}
