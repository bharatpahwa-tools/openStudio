import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-evaluation-dialog',
  standalone: true,
  template: `
    <dialog
      #evalDialog
      class="eval-dialog"
      closedby="any"
      aria-labelledby="eval-dialog-title"
      (close)="onNativeClose()"
    >
      @if (store.evaluationResult(); as result) {
        <div class="dialog-shell">
          <div class="dialog-header">
            <div>
              <span class="eyebrow">Deterministic Architecture Check · Client-Side</span>
              <h1 id="eval-dialog-title" class="dialog-title">Architecture Feedback</h1>
            </div>
            <button
              type="button"
              class="close-btn"
              autofocus
              aria-label="Close evaluation dialog"
              (click)="closeDialog()"
            >
              Close
            </button>
          </div>

          <div class="score-hero">
            <div class="score-ring">
              <span class="score-number">{{ result.overallScore }}</span>
              <span class="score-denom">/ 100</span>
            </div>

            <div class="score-meta">
              <div class="badge-row">
                <span class="tier-badge">{{ result.tier }}</span>
                <span class="verified-badge">Local Topology Rubric</span>
              </div>
              <p class="score-summary">{{ result.summary }}</p>
            </div>
          </div>

          <section class="metrics-section" aria-label="Rubric category scores">
            <h2 class="section-heading">Rubric Breakdown</h2>
            <div class="metrics-grid">
              @for (metric of result.metrics; track metric.label) {
                <div class="metric-card">
                  <div class="metric-top">
                    <span class="metric-label">{{ metric.label }}</span>
                    <span class="metric-score">{{ metric.score }} / {{ metric.maxScore }}</span>
                  </div>
                  <div class="progress-track" aria-hidden="true">
                    <div
                      class="progress-fill"
                      [style.width.%]="(metric.score / metric.maxScore) * 100"
                    ></div>
                  </div>
                  <p class="metric-detail">{{ metric.detail }}</p>
                </div>
              }
            </div>
          </section>

          <div class="feedback-columns">
            <section class="feedback-box">
              <h2 class="section-heading">Strengths</h2>
              @if (result.strengths.length > 0) {
                <ul>
                  @for (item of result.strengths; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              } @else {
                <p class="muted-note">Add and connect core tiers to unlock strengths.</p>
              }
            </section>

            <section class="feedback-box">
              <h2 class="section-heading">Suggested Improvements</h2>
              @if (result.gaps.length > 0) {
                <ul>
                  @for (item of result.gaps; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              } @else {
                <p class="muted-note">No major structural gaps detected in this mock pass.</p>
              }
            </section>
          </div>

          <div class="dialog-footer">
            <span class="timestamp">Evaluated locally at {{ result.evaluatedAt }}</span>
            <button type="button" class="done-btn" (click)="closeDialog()">
              Back to Canvas
            </button>
          </div>
        </div>
      }
    </dialog>
  `,
  styles: `
    .eval-dialog {
      inline-size: min(680px, calc(100dvw - 2rem));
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

    .eval-dialog:modal {
      overscroll-behavior: contain;
    }

    .eval-dialog::backdrop {
      background: rgb(0 0 0 / 0.34);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-shell {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding: 1.25rem;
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
      color: var(--text-muted);
    }

    .dialog-title {
      margin: 0.125rem 0 0;
      font-size: 1.125rem;
      font-weight: 700;
    }

    .close-btn,
    .done-btn {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.4375rem 0.875rem;
      border-radius: var(--radius-pill);
      cursor: pointer;
    }

    .close-btn {
      background: var(--surface-canvas);
      border: 1px solid var(--border-strong);
      color: var(--text-primary);
    }

    .done-btn {
      background: var(--accent);
      border: 1px solid var(--accent);
      color: var(--accent-ink);
    }

    .score-hero {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem;
      padding: 0.875rem;
      border-radius: 8px;
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
    }

    .score-ring {
      inline-size: 76px;
      block-size: 76px;
      border-radius: 999px;
      border: 3px solid var(--accent);
      background: var(--surface-panel);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .score-number {
      font-size: 1.375rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }

    .score-denom {
      font-size: 0.6875rem;
      color: var(--text-muted);
    }

    .score-meta {
      flex: 1;
      min-inline-size: 220px;
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }

    .badge-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }

    .tier-badge,
    .verified-badge {
      font-size: 0.75rem;
      font-weight: 700;
      padding: 0.1875rem 0.5625rem;
      border-radius: 999px;
    }

    .tier-badge {
      background: var(--accent-tonal);
      color: var(--accent-on-tonal);
    }

    .verified-badge {
      background: var(--status-ok-bg);
      color: var(--status-ok);
    }

    .score-summary {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.45;
      color: var(--text-secondary);
    }

    .section-heading {
      margin: 0 0 0.5rem;
      font-size: 0.8125rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-secondary);
    }

    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.625rem;
    }

    .metric-card {
      padding: 0.625rem 0.75rem;
      border-radius: 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-canvas);
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }

    .metric-top {
      display: flex;
      justify-content: space-between;
      font-size: 0.8125rem;
      font-weight: 650;
    }

    .metric-score {
      font-variant-numeric: tabular-nums;
      color: var(--accent-on-tonal);
    }

    .progress-track {
      block-size: 6px;
      border-radius: 999px;
      background: var(--border-subtle);
      overflow: hidden;
    }

    .progress-fill {
      block-size: 100%;
      background: var(--accent);
      border-radius: 999px;
    }

    .metric-detail {
      margin: 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }

    .feedback-columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 0.75rem;
    }

    .feedback-box {
      padding: 0.75rem;
      border-radius: 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-canvas);
    }

    .feedback-box ul {
      margin: 0;
      padding-inline-start: 1.125rem;
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      font-size: 0.8125rem;
      line-height: 1.4;
      color: var(--text-primary);
    }

    .muted-note {
      margin: 0;
      font-size: 0.8125rem;
      color: var(--text-muted);
    }

    .dialog-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border-subtle);
    }

    .timestamp {
      font-size: 0.75rem;
      color: var(--text-muted);
    }
  `,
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
