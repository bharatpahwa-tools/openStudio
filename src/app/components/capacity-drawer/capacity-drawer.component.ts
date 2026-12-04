import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-capacity-drawer',
  standalone: true,
  template: `
    <dialog
      #capDialog
      class="cap-dialog"
      closedby="any"
      aria-labelledby="cap-dialog-title"
      (close)="onNativeClose()"
    >
      <div class="dialog-shell">
        <div class="dialog-header">
          <div>
            <span class="eyebrow">Back-of-the-Envelope Estimator</span>
            <h1 id="cap-dialog-title" class="dialog-title">Capacity & QPS Calculator</h1>
          </div>
          <button
            type="button"
            class="close-btn"
            (click)="store.toggleCapacityDrawer(false)"
          >
            Close
          </button>
        </div>

        <form class="cap-form" (submit)="$event.preventDefault()">
          <div class="field">
            <label for="cap-dau">Daily Active Users (DAU)</label>
            <input
              id="cap-dau"
              type="number"
              min="1000"
              step="100000"
              [value]="store.capacityInputs().dau"
              (input)="onNumberChange('dau', $event)"
            />
          </div>

          <div class="field">
            <label for="cap-req">Requests / User / Day</label>
            <input
              id="cap-req"
              type="number"
              min="1"
              max="5000"
              [value]="store.capacityInputs().requestsPerUserPerDay"
              (input)="onNumberChange('requestsPerUserPerDay', $event)"
            />
          </div>

          <div class="field">
            <label for="cap-peak">Peak Burst Multiplier</label>
            <input
              id="cap-peak"
              type="number"
              min="1"
              max="50"
              [value]="store.capacityInputs().peakMultiplier"
              (input)="onNumberChange('peakMultiplier', $event)"
            />
          </div>

          <div class="field">
            <label for="cap-read">Read % (vs. Write %)</label>
            <input
              id="cap-read"
              type="number"
              min="1"
              max="99"
              [value]="store.capacityInputs().readPercent"
              (input)="onNumberChange('readPercent', $event)"
            />
          </div>

          <div class="field">
            <label for="cap-kb">Avg Payload Size (KB)</label>
            <input
              id="cap-kb"
              type="number"
              min="0.5"
              step="0.5"
              [value]="store.capacityInputs().payloadKb"
              (input)="onNumberChange('payloadKb', $event)"
            />
          </div>
        </form>

        <section class="results-grid" aria-label="Estimated scale targets">
          <div class="result-card">
            <span class="r-label">Average QPS</span>
            <strong class="r-val">{{ store.capacityEstimates().avgRps.toLocaleString() }} req/s</strong>
          </div>
          <div class="result-card highlight">
            <span class="r-label">Peak Burst QPS</span>
            <strong class="r-val">{{ store.capacityEstimates().peakRps.toLocaleString() }} req/s</strong>
          </div>
          <div class="result-card">
            <span class="r-label">Read / Write Split</span>
            <strong class="r-val">
              {{ store.capacityEstimates().readRps.toLocaleString() }} / {{ store.capacityEstimates().writeRps.toLocaleString() }}
            </strong>
          </div>
          <div class="result-card">
            <span class="r-label">Storage / Year</span>
            <strong class="r-val">{{ store.capacityEstimates().yearlyStorageTb }} TB</strong>
          </div>
          <div class="result-card">
            <span class="r-label">Hot Cache RAM (20%)</span>
            <strong class="r-val">{{ store.capacityEstimates().recommendedCacheGb }} GB</strong>
          </div>
        </section>

        <div class="dialog-footer">
          <button
            type="button"
            class="apply-btn"
            (click)="store.applyCapacityPeakToLoadTest()"
          >
            Apply {{ store.capacityEstimates().peakRps.toLocaleString() }} req/s to Load Simulator
          </button>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    .cap-dialog {
      inline-size: min(640px, calc(100dvw - 2rem));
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

    .cap-dialog:modal {
      overscroll-behavior: contain;
    }

    .cap-dialog::backdrop {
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

    .close-btn {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.4375rem 0.75rem;
      border-radius: var(--radius-pill);
      background: var(--surface-canvas);
      border: 1px solid var(--border-strong);
      color: var(--text-primary);
      cursor: pointer;
    }

    .cap-form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 0.75rem;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--text-secondary);
    }

    input {
      font: inherit;
      font-size: 0.875rem;
      padding: 0.4375rem 0.5625rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-strong);
      background: var(--surface-canvas);
      color: var(--text-primary);
      font-variant-numeric: tabular-nums;
    }

    .results-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 0.625rem;
    }

    .result-card {
      padding: 0.6875rem;
      border-radius: 8px;
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .result-card.highlight {
      border-color: var(--accent);
      background: var(--accent-tonal);
    }

    .r-label {
      font-size: 0.6875rem;
      color: var(--text-muted);
    }

    .r-val {
      font-size: 0.9375rem;
      font-variant-numeric: tabular-nums;
    }

    .dialog-footer {
      display: flex;
      justify-content: flex-end;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border-subtle);
    }

    .apply-btn {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.5rem 1rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--accent);
      color: var(--accent-ink);
      cursor: pointer;
    }
  `,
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
