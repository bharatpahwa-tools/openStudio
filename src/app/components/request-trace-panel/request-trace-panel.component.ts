import { Component, inject } from '@angular/core';
import { RequestTraceOutcome } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-request-trace-panel',
  standalone: true,
  template: `
    @if (store.requestTraceOpen()) {
      @if (store.requestTrace(); as trace) {
        @let step = store.requestTraceStep();
        <aside class="trace-panel" aria-label="Single request simulation trace">
          <header class="trace-header">
            <div>
              <span class="eyebrow">Single Request Simulation</span>
              <h3>Request Journey</h3>
            </div>
            <button
              type="button"
              class="close-btn"
              aria-label="Close request trace"
              (click)="store.stopRequestTrace()"
            >
              ×
            </button>
          </header>

          <div class="trace-summary">
            <span class="outcome" [class]="'outcome outcome-' + trace.outcome">
              {{ outcomeLabel(trace.outcome) }}
            </span>
            <span>{{ trace.hops.length }} hops</span>
            <span>{{ trace.totalLatencyMs }} ms total</span>
          </div>

          <ol class="trace-steps">
            @for (hop of trace.hops; track $index; let i = $index) {
              <li>
                <button
                  type="button"
                  class="trace-step"
                  [class.active]="step === i"
                  [class.warn]="hop.status === 'elevated' || hop.status === 'overloaded'"
                  [class.error]="hop.status === 'offline'"
                  (click)="store.setRequestTraceStep(i)"
                >
                  <span class="step-index">{{ i + 1 }}</span>
                  <span class="step-main">
                    <strong>{{ hop.label }}</strong>
                    <span
                      >{{ hop.branch }} · {{ hop.kind }} ·
                      {{ hop.incomingRps.toLocaleString() }} rps</span
                    >
                  </span>
                  <span class="step-meta">
                    <span>{{ hop.utilizationPct }}%</span>
                    <strong>{{ hop.latencyMs }} ms</strong>
                  </span>
                </button>
              </li>
            }
          </ol>

          @if (store.requestTraceCurrentHop(); as current) {
            <p class="trace-detail">{{ current.detail }}</p>
          }

          @if (store.requestTraceBranchOptions().length > 1) {
            <div class="trace-branches">
              <div class="branch-heading">
                <span>Choose next hop</span>
                @if (store.requestTraceHasOverrides()) {
                  <button
                    type="button"
                    class="branch-auto-btn"
                    (click)="store.clearRequestTraceBranchOverrides()"
                  >
                    Auto path
                  </button>
                }
              </div>
              <div class="branch-options">
                @for (option of store.requestTraceBranchOptions(); track option.edgeId) {
                  <button
                    type="button"
                    class="branch-option"
                    [class.forced]="option.forced"
                    (click)="store.setRequestTraceBranch(option.edgeId)"
                  >
                    <span>{{ option.label }}</span>
                    <small>→ {{ option.targetLabel }}</small>
                  </button>
                }
              </div>
            </div>
          }

          <div class="trace-controls">
            <button
              type="button"
              class="trace-control"
              [disabled]="step <= 0"
              (click)="store.setRequestTraceStep(step - 1)"
            >
              ‹ Prev
            </button>
            <button
              type="button"
              class="trace-control primary"
              (click)="store.toggleRequestTracePlayback()"
            >
              {{ store.requestTracePlaying() ? 'Pause' : 'Play' }}
            </button>
            <button
              type="button"
              class="trace-control"
              [disabled]="step >= trace.hops.length - 1"
              (click)="store.setRequestTraceStep(step + 1)"
            >
              Next ›
            </button>
            <button type="button" class="trace-control" (click)="store.startRequestTrace()">
              Restart
            </button>
          </div>
        </aside>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      min-block-size: 0;
      overflow: hidden;
    }

    .trace-panel {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      block-size: 100%;
      min-block-size: 0;
      padding: 0.75rem;
      overflow: hidden;
      border: 1px solid var(--border-subtle);
      border-radius: 18px;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(24px) saturate(180%);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      box-shadow: 0 18px 50px rgb(0 0 0 / 0.18);
    }

    .trace-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.625rem;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    h3 {
      margin: 0.125rem 0 0;
      font-size: 0.9375rem;
      font-weight: 650;
      color: var(--text-primary);
    }

    .close-btn {
      font: inherit;
      font-size: 1rem;
      inline-size: 26px;
      block-size: 26px;
      display: grid;
      place-items: center;
      border: none;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .close-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .trace-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem 0.75rem;
      font-size: 0.72rem;
      font-variant-numeric: tabular-nums;
      color: var(--text-secondary);
    }

    .outcome {
      padding: 0.125rem 0.5rem;
      border-radius: var(--radius-pill);
      font-weight: 650;
    }

    .outcome-served {
      background: var(--status-ok-bg);
      color: var(--status-ok);
    }

    .outcome-async {
      background: var(--status-warn-bg);
      color: var(--status-warn);
    }

    .outcome-failed {
      background: var(--status-err-bg);
      color: var(--status-err);
    }

    .trace-steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .trace-step {
      font: inherit;
      inline-size: 100%;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.375rem 0.5rem;
      border: 1px solid transparent;
      border-radius: 12px;
      background: var(--surface-elevated);
      color: var(--text-primary);
      text-align: left;
      cursor: pointer;
    }

    .trace-step:hover {
      background: var(--surface-hover);
    }

    .trace-step.active {
      border-color: var(--accent);
      background: color-mix(in oklab, var(--accent) 12%, var(--surface-elevated));
    }

    .trace-step.warn {
      border-inline-start: 3px solid var(--status-warn);
    }

    .trace-step.error {
      border-inline-start: 3px solid var(--status-err);
    }

    .step-index {
      inline-size: 20px;
      block-size: 20px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      border-radius: var(--radius-pill);
      background: var(--surface-panel);
      font-size: 0.65rem;
      font-weight: 700;
      color: var(--text-secondary);
    }

    .step-main {
      display: flex;
      flex-direction: column;
      gap: 0.0625rem;
      min-inline-size: 0;
      flex: 1;
    }

    .step-main strong {
      font-size: 0.75rem;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .step-main span {
      font-size: 0.65rem;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .step-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.0625rem;
      flex-shrink: 0;
      font-size: 0.65rem;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    .step-meta strong {
      color: var(--text-primary);
    }

    .trace-detail {
      margin: 0;
      padding: 0.5rem 0.625rem;
      border-radius: 10px;
      background: var(--surface-elevated);
      font-size: 0.7rem;
      line-height: 1.45;
      color: var(--text-secondary);
    }

    .trace-branches {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      padding: 0.5rem;
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      background: var(--surface-elevated);
    }

    .branch-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.64rem;
      font-weight: 650;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .branch-auto-btn {
      font: inherit;
      font-size: 0.62rem;
      font-weight: 650;
      letter-spacing: 0;
      text-transform: none;
      padding: 0.125rem 0.5rem;
      border: none;
      border-radius: var(--radius-pill);
      background: var(--surface-hover);
      color: var(--accent-on-tonal);
      cursor: pointer;
    }

    .branch-options {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3125rem;
    }

    .branch-option {
      font: inherit;
      display: inline-flex;
      align-items: center;
      gap: 0.3125rem;
      padding: 0.3125rem 0.5625rem;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-pill);
      background: var(--surface-panel);
      color: var(--text-primary);
      cursor: pointer;
    }

    .branch-option:hover {
      border-color: var(--accent);
    }

    .branch-option.forced {
      border-color: var(--accent);
      background: color-mix(in oklab, var(--accent) 14%, var(--surface-panel));
    }

    .branch-option span {
      font-size: 0.68rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .branch-option small {
      font-size: 0.6rem;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .trace-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }

    .trace-control {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.375rem 0.75rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .trace-control:hover:not(:disabled) {
      border-color: var(--accent);
    }

    .trace-control.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-contrast, #ffffff);
    }

    .trace-control:disabled {
      opacity: 0.42;
      cursor: default;
    }

    @media (max-width: 960px) {
      :host {
        block-size: auto;
        overflow: visible;
      }

      .trace-panel {
        block-size: auto;
        max-block-size: min(70vh, 520px);
      }
    }
  `,
})
export class RequestTracePanelComponent {
  protected readonly store = inject(StudioStore);

  protected outcomeLabel(outcome: RequestTraceOutcome): string {
    if (outcome === 'async') return 'Async branch';
    if (outcome === 'failed') return 'Failed';
    return 'Served';
  }
}
