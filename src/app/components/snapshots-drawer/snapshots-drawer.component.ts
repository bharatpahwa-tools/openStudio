import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-snapshots-drawer',
  standalone: true,
  template: `
    <dialog
      #snapDialog
      class="snap-dialog"
      closedby="any"
      aria-labelledby="snap-dialog-title"
      (close)="onNativeClose()"
    >
      <div class="dialog-shell">
        <div class="dialog-header">
          <div>
            <span class="eyebrow">Local Checkpoints</span>
            <h1 id="snap-dialog-title" class="dialog-title">Architecture Snapshots</h1>
          </div>
          <button
            type="button"
            class="close-btn"
            (click)="store.toggleSnapshotsDrawer(false)"
          >
            Close
          </button>
        </div>

        <div class="snap-toolbar">
          <p class="snap-desc">
            Save versions of your architecture to test scaling tweaks or compare before/after chaos injections.
          </p>
          <button type="button" class="save-btn" (click)="store.saveSnapshot()">
            + Save Snapshot Now
          </button>
        </div>

        @if (store.snapshots().length === 0) {
          <div class="empty-snaps">
            No snapshots saved yet. Click <strong>Save Snapshot Now</strong> to capture your current topology.
          </div>
        } @else {
          <ul class="snap-list">
            @for (snap of store.snapshots(); track snap.id) {
              <li class="snap-card">
                <div class="snap-info">
                  <strong>{{ snap.name }}</strong>
                  <span class="snap-meta">
                    {{ snap.createdAt }} • {{ snap.nodeCount }} nodes • {{ snap.edgeCount }} edges • {{ snap.targetRps.toLocaleString() }} req/s
                  </span>
                </div>
                <div class="snap-actions">
                  <span class="score-pill">{{ snap.score }}/100</span>
                  <button
                    type="button"
                    class="restore-btn"
                    (click)="store.restoreSnapshot(snap.id)"
                  >
                    Restore
                  </button>
                </div>
              </li>
            }
          </ul>
        }
      </div>
    </dialog>
  `,
  styles: `
    .snap-dialog {
      inline-size: min(580px, calc(100dvw - 2rem));
      max-block-size: calc(100dvh - 2rem);
      padding: 0;
      border: 1px solid transparent;
      border-radius: 24px;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      color: var(--text-primary);
    }

    .snap-dialog:modal {
      overscroll-behavior: contain;
    }

    .snap-dialog::backdrop {
      background: rgb(0 0 0 / 0.34);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-shell {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--accent-on-tonal);
    }

    .dialog-title {
      margin: 0.125rem 0 0;
      font-size: 1.125rem;
      font-weight: 700;
    }

    .close-btn,
    .restore-btn {
      font: inherit;
      font-size: 0.78125rem;
      font-weight: 600;
      padding: 0.4rem 0.75rem;
      border-radius: var(--radius-pill);
      background: var(--surface-canvas);
      border: 1px solid var(--border-strong);
      color: var(--text-primary);
      cursor: pointer;
    }

    .snap-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem;
      border-radius: 8px;
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
    }

    .snap-desc {
      margin: 0;
      font-size: 0.78125rem;
      color: var(--text-secondary);
      flex: 1;
      min-inline-size: 200px;
    }

    .save-btn {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.45rem 0.9rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--accent);
      color: var(--accent-ink);
      cursor: pointer;
    }

    .empty-snaps {
      padding: 1.5rem;
      text-align: center;
      font-size: 0.8125rem;
      color: var(--text-muted);
      border: 1px dashed var(--border-subtle);
      border-radius: 8px;
    }

    .snap-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .snap-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.6875rem 0.75rem;
      border-radius: 8px;
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
    }

    .snap-info {
      display: flex;
      flex-direction: column;
      gap: 0.1875rem;
      font-size: 0.8125rem;
    }

    .snap-meta {
      font-size: 0.72rem;
      color: var(--text-muted);
    }

    .snap-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .score-pill {
      font-size: 0.75rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      padding: 0.1875rem 0.5rem;
      border-radius: 999px;
      background: var(--accent-tonal);
      color: var(--accent-on-tonal);
    }
  `,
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
