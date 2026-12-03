import { Component, computed, inject, signal } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

const ROUND_PHASES = [
  { id: 0, short: '1. FR', title: 'Clarify Functional Scope & APIs' },
  { id: 1, short: '2. NFR', title: 'Set SLOs, Scale & Consistency Targets' },
  { id: 2, short: '3. Math', title: 'Run Back-of-Envelope Capacity & Storage' },
  { id: 3, short: '4. Design', title: 'Wire Core Services & Data Tiers Dot-to-Dot' },
  { id: 4, short: '5. Chaos', title: 'Stress Traffic Spikes & Test Node Failover' },
  { id: 5, short: '6. Cost', title: 'Validate FinOps TCO, ADRs & Export Report' },
];

@Component({
  selector: 'app-round-drawer',
  standalone: true,
  template: `
    <aside class="round-panel" aria-label="System Design Round Simulator">
      <div class="round-header">
        <div>
          <span class="eyebrow">Round Simulator · Zero AI</span>
          <h2 class="round-title">Requirements &amp; Timer</h2>
        </div>
        <div class="header-right-actions">
          <button
            type="button"
            class="switch-inspector-btn"
            (click)="store.toggleRoundMode(false); store.toggleRightPanel(true)"
          >
            Inspector
          </button>
          <button
            type="button"
            class="close-btn"
            aria-label="Close System Design Round simulator"
            (click)="store.toggleRoundMode(false)"
          >
            ×
          </button>
        </div>
      </div>

      <!-- Timer Card -->
      <section class="timer-card" aria-label="Round countdown timer">
        <div class="timer-top">
          <div
            class="timer-readout"
            [class.warn]="store.roundRemainingSeconds() > 0 && store.roundRemainingSeconds() <= 300"
            [class.expired]="store.roundRemainingSeconds() === 0"
          >
            {{ store.roundFormattedTime() }}
          </div>
          <div class="duration-pills" role="group" aria-label="Round duration presets">
            @for (mins of durations; track mins) {
              <button
                type="button"
                class="dur-pill"
                [class.active]="store.roundDurationMinutes() === mins"
                (click)="store.setRoundDuration(mins)"
              >
                {{ mins }}m
              </button>
            }
          </div>
        </div>
        <div class="timer-actions">
          <button
            type="button"
            class="timer-btn primary"
            (click)="store.toggleRoundTimer()"
          >
            {{ store.roundTimerRunning() ? 'Pause Timer' : 'Start Round' }}
          </button>
          <button type="button" class="timer-btn" (click)="store.resetRoundTimer()">
            Reset
          </button>
          <button
            type="button"
            class="timer-btn"
            title="Reset checklist to current blueprint defaults"
            (click)="store.resetRoundChecklistForScenario()"
          >
            Reset Checks
          </button>
        </div>
      </section>

      <!-- Phase Stepper -->
      <section class="phases-block" aria-label="Interview round phases">
        <div class="phase-pills">
          @for (phase of phases; track phase.id) {
            <button
              type="button"
              class="phase-pill"
              [class.active]="store.roundActivePhase() === phase.id"
              [class.done]="store.roundActivePhase() > phase.id"
              (click)="store.setRoundPhase(phase.id)"
            >
              {{ phase.short }}
            </button>
          }
        </div>
        <p class="phase-hint">{{ activePhaseTitle() }}</p>
      </section>

      <!-- Live Deterministic Topology Gates -->
      <section class="slo-gates" aria-label="Live topology SLO checks">
        <div class="gate-chip" [class.ok]="store.telemetry().p95LatencyMs <= 120" [class.warn]="store.telemetry().p95LatencyMs > 120">
          <span>P95 Latency</span>
          <strong>{{ store.telemetry().p95LatencyMs }}ms</strong>
        </div>
        <div class="gate-chip" [class.ok]="store.telemetry().errorRatePct === 0" [class.danger]="store.telemetry().errorRatePct > 0">
          <span>Errors</span>
          <strong>{{ store.telemetry().errorRatePct }}%</strong>
        </div>
        <div class="gate-chip" [class.ok]="store.telemetry().spofCount === 0" [class.warn]="store.telemetry().spofCount > 0">
          <span>SPOFs</span>
          <strong>{{ store.telemetry().spofCount }}</strong>
        </div>
      </section>

      <div class="checklist-scroll">
        <!-- Functional Requirements -->
        <section class="req-section" aria-labelledby="fr-heading">
          <div class="req-header">
            <h3 id="fr-heading">Functional Requirements</h3>
            <span class="req-count">
              {{ frStats().checked }}/{{ frStats().total }}
            </span>
          </div>

          <ul class="req-list">
            @for (item of functionalItems(); track item.id) {
              <li class="req-row" [class.checked]="item.checked">
                <label class="req-label">
                  <input
                    type="checkbox"
                    [checked]="item.checked"
                    (change)="store.toggleRoundItem(item.id)"
                  />
                  <span>{{ item.text }}</span>
                </label>
                <button
                  type="button"
                  class="del-btn"
                  [attr.aria-label]="'Remove ' + item.text"
                  (click)="store.removeRoundItem(item.id)"
                >
                  ×
                </button>
              </li>
            }
          </ul>

          <form class="add-req-form" (submit)="submitFunctional($event)">
            <input
              type="text"
              placeholder="+ Add functional requirement..."
              maxlength="120"
              [value]="frDraft()"
              (input)="frDraft.set($any($event.target).value)"
            />
            <button type="submit" class="add-mini-btn">Add</button>
          </form>
        </section>

        <!-- Non-Functional Requirements -->
        <section class="req-section" aria-labelledby="nfr-heading">
          <div class="req-header">
            <h3 id="nfr-heading">Non-Functional &amp; SLOs</h3>
            <span class="req-count">
              {{ nfrStats().checked }}/{{ nfrStats().total }}
            </span>
          </div>

          <ul class="req-list">
            @for (item of nonFunctionalItems(); track item.id) {
              <li class="req-row" [class.checked]="item.checked">
                <label class="req-label">
                  <input
                    type="checkbox"
                    [checked]="item.checked"
                    (change)="store.toggleRoundItem(item.id)"
                  />
                  <span>{{ item.text }}</span>
                </label>
                <button
                  type="button"
                  class="del-btn"
                  [attr.aria-label]="'Remove ' + item.text"
                  (click)="store.removeRoundItem(item.id)"
                >
                  ×
                </button>
              </li>
            }
          </ul>

          <form class="add-req-form" (submit)="submitNonFunctional($event)">
            <input
              type="text"
              placeholder="+ Add NFR / SLO target..."
              maxlength="120"
              [value]="nfrDraft()"
              (input)="nfrDraft.set($any($event.target).value)"
            />
            <button type="submit" class="add-mini-btn">Add</button>
          </form>
        </section>
      </div>

      <!-- Round Progress + Actions Footer -->
      <div class="round-footer">
        <div class="readiness-row">
          <span>Round Readiness</span>
          <strong>{{ store.roundReadiness().checked }}/{{ store.roundReadiness().total }} ({{ store.roundReadiness().pct }}%)</strong>
        </div>
        <div class="readiness-track" aria-hidden="true">
          <div class="readiness-fill" [style.width.%]="store.roundReadiness().pct"></div>
        </div>
        <div class="footer-btns">
          <button type="button" class="foot-btn" (click)="store.toggleCapacityDrawer(true)">
            Capacity
          </button>
          <button type="button" class="foot-btn" (click)="store.setLoadProfile('flash-sale')">
            Stress Spike
          </button>
          <button type="button" class="foot-btn primary" (click)="store.evaluateLocally()">
            Scorecard
          </button>
        </div>
      </div>
    </aside>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      min-block-size: 0;
      block-size: 100%;
    }

    .round-panel {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-block-size: 0;
      gap: 0.5625rem;
      padding: 0.75rem;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(24px) saturate(190%);
      -webkit-backdrop-filter: blur(24px) saturate(190%);
      border: 1px solid transparent;
      border-radius: var(--radius-lg);
      overflow: hidden;
    }

    .round-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.375rem;
      flex-shrink: 0;
    }

    .header-right-actions {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }

    .switch-inspector-btn {
      font: inherit;
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 0.2rem 0.5625rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .switch-inspector-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .eyebrow {
      display: block;
      font-size: 0.65rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .round-title {
      margin: 0.1rem 0 0;
      font-size: 0.9375rem;
      font-weight: 650;
      color: var(--text-primary);
    }

    .close-btn {
      font: inherit;
      font-size: 1rem;
      line-height: 1;
      inline-size: 28px;
      block-size: 28px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .close-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .timer-card {
      padding: 0.5625rem 0.625rem;
      border-radius: var(--radius-md);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      flex-shrink: 0;
    }

    .timer-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .timer-readout {
      font-family: var(--font-mono);
      font-size: 1.1875rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--text-primary);
      letter-spacing: -0.02em;
    }

    .timer-readout.warn {
      color: var(--status-warn);
    }

    .timer-readout.expired {
      color: var(--status-err);
    }

    .duration-pills {
      display: inline-flex;
      gap: 0.1875rem;
      padding: 0.1875rem;
      border-radius: var(--radius-pill);
      background: var(--surface-panel);
      border: 1px solid var(--border-subtle);
    }

    .dur-pill {
      font: inherit;
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 0.1875rem 0.45rem;
      border-radius: var(--radius-pill);
      border: none;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }

    .dur-pill.active {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .timer-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3125rem;
    }

    .timer-btn {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.3125rem 0.625rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-panel);
      color: var(--text-primary);
      cursor: pointer;
    }

    .timer-btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }

    .phases-block {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      flex-shrink: 0;
    }

    .phase-pills {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 0.1875rem;
    }

    .phase-pill {
      font: inherit;
      font-size: 0.625rem;
      font-weight: 600;
      padding: 0.22rem 0.1875rem;
      border-radius: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
      white-space: nowrap;
    }

    .phase-pill.done {
      background: var(--status-ok-bg);
      color: var(--status-ok);
      border-color: transparent;
    }

    .phase-pill.active {
      background: var(--accent);
      color: var(--accent-ink);
      border-color: var(--accent);
    }

    .phase-hint {
      margin: 0;
      font-size: 0.72rem;
      font-weight: 500;
      color: var(--text-secondary);
    }

    .slo-gates {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.3125rem;
      flex-shrink: 0;
    }

    .gate-chip {
      padding: 0.375rem 0.5rem;
      border-radius: 10px;
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.08rem;
      font-variant-numeric: tabular-nums;
    }

    .gate-chip span {
      font-size: 0.625rem;
      color: var(--text-muted);
    }

    .gate-chip strong {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text-primary);
    }

    .gate-chip.ok {
      background: var(--status-ok-bg);
      border-color: transparent;
    }

    .gate-chip.ok strong {
      color: var(--status-ok);
    }

    .gate-chip.warn {
      background: var(--status-warn-bg);
      border-color: transparent;
    }

    .gate-chip.warn strong {
      color: var(--status-warn);
    }

    .gate-chip.danger {
      background: var(--status-err-bg);
      border-color: transparent;
    }

    .gate-chip.danger strong {
      color: var(--status-err);
    }

    .checklist-scroll {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 0.875rem;
      padding-inline-end: 0.125rem;
    }

    .req-section {
      display: flex;
      flex-direction: column;
      gap: 0.4375rem;
    }

    .req-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .req-header h3 {
      margin: 0;
      font-size: 0.75rem;
      font-weight: 650;
      color: var(--text-primary);
    }

    .req-count {
      font-family: var(--font-mono);
      font-size: 0.6875rem;
      font-weight: 600;
      padding: 0.1rem 0.4375rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      color: var(--text-secondary);
    }

    .req-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
    }

    .req-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.375rem;
      padding: 0.4375rem 0.5rem;
      border-radius: 10px;
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
    }

    .req-row.checked {
      opacity: 0.72;
    }

    .req-label {
      display: flex;
      align-items: flex-start;
      gap: 0.4375rem;
      font-size: 0.75rem;
      line-height: 1.35;
      color: var(--text-primary);
      cursor: pointer;
      flex: 1;
    }

    .req-label input[type='checkbox'] {
      margin-top: 0.125rem;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .req-row.checked .req-label span {
      text-decoration: line-through;
      color: var(--text-muted);
    }

    .del-btn {
      font: inherit;
      font-size: 0.875rem;
      line-height: 1;
      border: none;
      background: transparent;
      color: var(--text-muted);
      padding: 0.08rem 0.25rem;
      cursor: pointer;
    }

    .del-btn:hover {
      color: var(--status-err);
    }

    .add-req-form {
      display: flex;
      gap: 0.3125rem;
    }

    .add-req-form input {
      flex: 1;
      min-inline-size: 0;
      font: inherit;
      font-size: 0.72rem;
      padding: 0.375rem 0.5625rem;
      border-radius: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-panel);
      color: var(--text-primary);
    }

    .add-mini-btn {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.375rem 0.625rem;
      border-radius: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .round-footer {
      border-top: 1px solid var(--border-subtle);
      padding-top: 0.625rem;
      display: flex;
      flex-direction: column;
      gap: 0.4375rem;
      flex-shrink: 0;
    }

    .readiness-row {
      display: flex;
      justify-content: space-between;
      font-size: 0.75rem;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .readiness-row strong {
      color: var(--text-primary);
    }

    .readiness-track {
      block-size: 5px;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      overflow: hidden;
    }

    .readiness-fill {
      block-size: 100%;
      border-radius: var(--radius-pill);
      background: var(--status-ok);
      transition: width 180ms ease;
    }

    .footer-btns {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.3125rem;
    }

    .foot-btn {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.375rem 0.45rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .foot-btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
  `,
})
export class RoundDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly phases = ROUND_PHASES;
  protected readonly durations: (30 | 45 | 60)[] = [30, 45, 60];
  protected readonly frDraft = signal<string>('');
  protected readonly nfrDraft = signal<string>('');

  protected readonly activePhaseTitle = computed(
    () => this.phases[this.store.roundActivePhase()]?.title ?? this.phases[0].title,
  );

  protected readonly functionalItems = computed(() =>
    this.store.roundChecklist().filter((i) => i.type === 'functional'),
  );

  protected readonly nonFunctionalItems = computed(() =>
    this.store.roundChecklist().filter((i) => i.type === 'non-functional'),
  );

  protected readonly frStats = computed(() => {
    const items = this.functionalItems();
    return { checked: items.filter((i) => i.checked).length, total: items.length };
  });

  protected readonly nfrStats = computed(() => {
    const items = this.nonFunctionalItems();
    return { checked: items.filter((i) => i.checked).length, total: items.length };
  });

  protected submitFunctional(event: Event): void {
    event.preventDefault();
    const val = this.frDraft().trim();
    if (!val) return;
    this.store.addRoundItem('functional', val);
    this.frDraft.set('');
  }

  protected submitNonFunctional(event: Event): void {
    event.preventDefault();
    const val = this.nfrDraft().trim();
    if (!val) return;
    this.store.addRoundItem('non-functional', val);
    this.nfrDraft.set('');
  }
}
