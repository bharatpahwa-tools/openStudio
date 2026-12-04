import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-snapshots-drawer',
  standalone: true,
  templateUrl: './snapshots-drawer.component.html',
  styleUrl: './snapshots-drawer.component.css',
})
export class SnapshotsDrawerComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('snapDialog');

  constructor() {
    effect(() => {
      const open = this.store.snapshotsOpen();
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
    if (this.store.snapshotsOpen()) {
      this.store.toggleSnapshotsDrawer(false);
    }
  }
}
