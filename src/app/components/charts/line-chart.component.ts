import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';

export interface LineSeries {
  name: string;
  values: (number | null)[];
  color: string;
  dashed?: boolean;
}

const HEIGHT = 220;
const PAD = { left: 52, right: 12, top: 10, bottom: 22 };

/** Pas « rond » (1, 2, 5 × 10ⁿ) pour quatre intervalles environ. */
function niceStep(range: number): number {
  const raw = (range || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 5, 10].find((f) => f * magnitude >= raw) ?? 10;
  return factor * magnitude;
}

/** Courbes sur un seul axe, valeurs au survol, et les mêmes données en tableau. */
@Component({
  selector: 'app-line-chart',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './line-chart.component.html',
})
export class LineChartComponent {
  labels = input.required<string[]>();
  series = input.required<LineSeries[]>();
  threshold = input<number | null>(null);
  ariaLabel = input('Graphe');

  readonly height = HEIGHT;
  readonly pad = PAD;
  width = signal(600);
  hovered = signal<number | null>(null);
  showTable = signal(false);

  private host = viewChild<ElementRef<HTMLElement>>('plot');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const element = this.host()?.nativeElement;
      if (!element) return;
      const observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width) this.width.set(entry.contentRect.width);
      });
      observer.observe(element);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private scale = computed(() => {
    const values = this.series()
      .flatMap((s) => s.values)
      .filter((v): v is number => v !== null);
    const max = Math.max(0, this.threshold() ?? 0, ...values);
    const min = Math.min(0, ...values);
    const step = niceStep(max - min);
    const low = Math.floor(min / step) * step;
    const high = Math.max(Math.ceil(max / step) * step, low + step);
    return { low, high, step };
  });

  ticks = computed(() => {
    const { low, high, step } = this.scale();
    const count = Math.round((high - low) / step);
    return Array.from({ length: count + 1 }, (_, i) => low + i * step);
  });

  /** Un libellé sur N, pour qu'ils ne se chevauchent pas. */
  labelEvery = computed(() =>
    Math.max(1, Math.ceil((this.labels().length * 40) / (this.width() - PAD.left - PAD.right))),
  );

  x(index: number): number {
    const inner = this.width() - PAD.left - PAD.right;
    const count = this.labels().length;
    return PAD.left + (count > 1 ? (index * inner) / (count - 1) : inner / 2);
  }

  y(value: number): number {
    const { low, high } = this.scale();
    return PAD.top + ((high - value) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  }

  path(values: (number | null)[]): string {
    let path = '';
    let drawing = false;
    values.forEach((value, i) => {
      if (value === null) {
        drawing = false;
        return;
      }
      path += `${drawing ? 'L' : 'M'}${this.x(i)} ${this.y(value)} `;
      drawing = true;
    });
    return path;
  }

  /** Un point sans voisin ne fait pas de trait : on le marque. */
  isolated(values: (number | null)[]): number[] {
    return values
      .map((v, i) => (v !== null && values[i - 1] == null && values[i + 1] == null ? i : -1))
      .filter((i) => i >= 0);
  }

  onMove(event: PointerEvent): void {
    const bounds = (event.currentTarget as SVGElement).getBoundingClientRect();
    const inner = this.width() - PAD.left - PAD.right;
    const ratio = (event.clientX - bounds.left - PAD.left) / inner;
    const last = this.labels().length - 1;
    this.hovered.set(Math.min(last, Math.max(0, Math.round(ratio * last))));
  }
}
