import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as QRCode from 'qrcode';
import { buildPublicMenuUrl } from '@app/shared/helpers/public-menu-url';
import { RestaurantRoom, RestaurantsService } from '@app/core/services/restaurants.service';

@Component({
  selector: 'app-qr-code-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './qr-code-modal.component.html',
})
export class QrCodeModal {
  private readonly restaurantsService = inject(RestaurantsService);

  isOpen = input<boolean>(false);
  restaurantName = input<string>('');
  slug = input<string>('');
  /** When set, the restaurant's rooms are offered: one QR code per room (its own menu). */
  restaurantId = input<string>('');

  close = output<void>();

  rooms = signal<RestaurantRoom[]>([]);
  /** null = the whole restaurant (default menu). */
  selectedRoomId = signal<string | null>(null);

  dataUrl = signal<string | null>(null);
  url = signal<string>('');

  readonly selectedRoom = computed(
    () => this.rooms().find((room) => room.id === this.selectedRoomId()) ?? null,
  );

  readonly downloadName = computed(() => {
    const room = this.selectedRoom();
    const suffix = room ? `-${room.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : '';
    return `qr-menu-${this.slug()}${suffix}.png`;
  });

  constructor() {
    // Load the rooms each time the modal opens for a restaurant.
    effect(() => {
      const restaurantId = this.restaurantId();
      if (!this.isOpen()) return;

      untracked(() => {
        this.selectedRoomId.set(null);
        this.rooms.set([]);
      });
      if (!restaurantId) return;

      this.restaurantsService.findEmplacements(restaurantId).subscribe({
        next: (response) => this.rooms.set(response.data ?? []),
        error: () => this.rooms.set([]),
      });
    });

    effect(() => {
      const slug = this.slug();
      const roomId = this.selectedRoomId();
      if (!this.isOpen() || !slug) {
        this.dataUrl.set(null);
        return;
      }

      const url = buildPublicMenuUrl(slug, roomId);
      this.url.set(url);
      this.dataUrl.set(null);
      QRCode.toDataURL(url, { width: 320, margin: 2 }).then((dataUrl) => {
        // Ignore a slower, stale generation if the selection changed meanwhile.
        if (this.url() === url) this.dataUrl.set(dataUrl);
      });
    });
  }

  onRoomChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedRoomId.set(value || null);
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close.emit();
    }
  }

  onClose(): void {
    this.close.emit();
  }
}
