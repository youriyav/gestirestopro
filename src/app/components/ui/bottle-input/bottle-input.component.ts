import { Component, effect, input, output, untracked } from '@angular/core';
import { fromBottles, fromMeasures, Measure, splitBottles, splitMeasures } from '@app/shared/helpers/units';

/** Saisie « bouteilles pleines + reste » (en cl, ou dans la mesure de la bouteille) ; la valeur est en bouteilles (décimales). */
@Component({
  selector: 'app-bottle-input',
  standalone: true,
  template: `
    <div class="flex items-center gap-1.5">
      <input type="number" min="0" step="1" [value]="bottles" (input)="onBottles($any($event.target).value)"
        class="w-20 p-2.5 rounded-xl border border-menu-cream-2 text-right font-menu-mono" [attr.aria-label]="label() + ' : bouteilles'" />
      <span class="text-xs text-menu-ink-soft">bt</span>
      <input type="number" min="0" step="any" [value]="rest" (input)="onRest($any($event.target).value)"
        class="w-20 p-2.5 rounded-xl border border-menu-cream-2 text-right font-menu-mono" [attr.aria-label]="label() + ' : ' + restUnit()" />
      <span class="text-xs text-menu-ink-soft">{{ restUnit() }}</span>
    </div>
  `,
})
export class BottleInputComponent {
  volumeCl = input.required<number>();
  measure = input<Measure | null | undefined>(null);
  value = input<number | null>(null);
  label = input('Quantité');
  valueChange = output<number | null>();

  bottles = '';
  rest = '';
  /** Dernière valeur émise : la recevoir en retour ne doit pas réécrire la saisie. */
  private emitted: number | null = null;

  constructor() {
    effect(() => {
      const value = this.value();
      const volume = this.volumeCl();
      const measure = this.measure();
      untracked(() => {
        // Autre bouteille ou autre mesure : la saisie affichée ne vaut plus.
        const unit = `${volume}/${measure?.perBottle ?? ''}`;
        const sameUnit = unit === this.unit;
        this.unit = unit;
        if (sameUnit && value === this.emitted && (this.bottles || this.rest)) return;
        this.emitted = value;
        if (value === null) {
          this.bottles = '';
          this.rest = '';
          return;
        }
        const positive = Math.max(0, value);
        if (measure) {
          const parts = splitMeasures(positive, measure.perBottle);
          this.bottles = String(parts.bottles);
          this.rest = String(parts.rest);
        } else {
          const parts = splitBottles(positive, volume);
          this.bottles = String(parts.bottles);
          this.rest = String(parts.cl);
        }
      });
    });
  }

  private unit = '';

  restUnit(): string {
    return this.measure()?.name ?? 'cl';
  }

  onBottles(raw: string): void {
    this.bottles = raw;
    this.emit();
  }

  onRest(raw: string): void {
    this.rest = raw;
    this.emit();
  }

  private emit(): void {
    const empty = !this.bottles.trim() && !this.rest.trim();
    const bottles = Number(this.bottles || 0);
    const rest = Number(this.rest || 0);
    const valid = !empty && bottles >= 0 && rest >= 0 && Number.isFinite(bottles + rest);
    const measure = this.measure();
    this.emitted = !valid
      ? null
      : measure
        ? fromMeasures(bottles, rest, measure.perBottle)
        : fromBottles(bottles, rest, this.volumeCl());
    this.valueChange.emit(this.emitted);
  }
}
