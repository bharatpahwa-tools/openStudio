import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-evaluation-dialog',
  standalone: true,
  templateUrl: './evaluation-dialog.component.html',
  styleUrl: './evaluation-dialog.component.css',
})
export class EvaluationDialogComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('evalDialog');

  constructor() {
    effect(() => {
      const result = this.store.evaluationResult();
      const dialogEl = this.dialogRef()?.nativeElement;
      if (!dialogEl) return;

      if (result && !dialogEl.open) {
        if (typeof dialogEl.showModal === 'function') {
          dialogEl.showModal();
        } else {
          dialogEl.setAttribute('open', '');
        }
      } else if (!result && dialogEl.open) {
        if (typeof dialogEl.close === 'function') {
          dialogEl.close();
        } else {
          dialogEl.removeAttribute('open');
        }
      }
    });
  }

  protected closeDialog(): void {
    const dialogEl = this.dialogRef()?.nativeElement;
    if (dialogEl?.open) {
      dialogEl.close();
    }
    this.store.closeEvaluation();
  }

  protected onNativeClose(): void {
    const dialogEl = this.dialogRef()?.nativeElement;
    if (dialogEl) {
      dialogEl.returnValue = '';
    }
    if (this.store.evaluationResult()) {
      this.store.closeEvaluation();
    }
  }
}
