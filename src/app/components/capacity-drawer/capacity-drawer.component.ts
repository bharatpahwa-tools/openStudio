import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-capacity-drawer',
  standalone: true,
  templateUrl: './capacity-drawer.component.html',
  styleUrl: './capacity-drawer.component.css',
})
export class CapacityDrawerComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('capDialog');

  constructor() {
    effect(() => {
      const open = this.store.capacityDrawerOpen();
      const el = this.dialogRef()?.nativeElement;
      if (!el) return;
      if (open && !el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      } else if (!open && el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
    });
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.capacityDrawerOpen()) {
      this.store.toggleCapacityDrawer(false);
    }
  }

  protected onNumberChange(
    key: 'dau' | 'requestsPerUserPerDay' | 'peakMultiplier' | 'readPercent' | 'payloadKb',
    event: Event,
  ): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.store.updateCapacityInputs({ [key]: val });
  }
}
