import { Component, computed, inject, signal } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-requirements-drawer',
  standalone: true,
  template: `
    <aside class="requirements-panel" aria-label="Requirements and SLO checklist">
      <div class="panel-header">
        <div>
          <span class="eyebrow">Scope · FR / NFR</span>
          <h2 class="panel-title">Requirements</h2>
        </div>
        <div class="header-right-actions">
          @if (store.roundTimerRunning()) {
            <span class="timer-chip">{{ store.roundFormattedTime() }}</span>
          }
          <button type="button" class="switch-btn" (click)="store.toggleRoundMode(true)">
            Round
          </button>
          <button
            type="button"
            class="close-btn"
            aria-label="Close requirements checklist"
            (click)="store.toggleRequirements(false)"
          >
            ×
          </button>
        </div>
      </div>

      <section class="readiness-card" aria-label="Requirements readiness">
        <div class="readiness-head">
          <span>Readiness</span>
          <strong>{{ store.roundReadiness().pct }}%</strong>
        </div>
        <div class="readiness-track" aria-hidden="true">
          <div class="readiness-fill" [style.width.%]="store.roundReadiness().pct"></div>
        </div>
        <p class="readiness-hint">
          {{ store.roundReadiness().checked }}/{{ store.roundReadiness().total }} items verified
        </p>
      </section>

      <div class="checklist-scroll">
        <section class="req-section" aria-labelledby="fr-heading">
          <div class="req-header">
            <h3 id="fr-heading">Functional Requirements</h3>
            <span class="req-count">{{ frStats().checked }}/{{ frStats().total }}</span>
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

        <section class="req-section" aria-labelledby="nfr-heading">
          <div class="req-header">
            <h3 id="nfr-heading">Non-Functional &amp; SLOs</h3>
            <span class="req-count">{{ nfrStats().checked }}/{{ nfrStats().total }}</span>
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

      <div class="panel-footer">
        <button
          type="button"
          class="foot-btn"
          title="Reset checklist to current blueprint defaults"
          (click)="store.resetRoundChecklistForScenario()"
        >
          Reset Checks
        </button>
        <button type="button" class="foot-btn" (click)="store.setLoadProfile('flash-sale')">
          Stress Spike
        </button>
        <button type="button" class="foot-btn primary" (click)="store.evaluateLocally()">
          Check Design
        </button>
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

    .requirements-panel {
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

    .panel-header {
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

    .eyebrow {
      display: block;
      font-size: 0.65rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .panel-title {
      margin: 0.1rem 0 0;
      font-size: 0.9375rem;
      font-weight: 650;
      color: var(--text-primary);
    }

    .timer-chip {
      font-family: var(--font-mono);
      font-size: 0.65rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      padding: 0.15rem 0.4rem;
      border-radius: var(--radius-pill);
      color: var(--accent-on-tonal);
      background: var(--accent-tonal);
    }

    .switch-btn {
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

    .switch-btn:hover {
      background: var(--surface-hover);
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

    .readiness-card {
      padding: 0.5rem 0.625rem;
      border-radius: var(--radius-md);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
      flex-shrink: 0;
    }

    .readiness-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.72rem;
      color: var(--text-secondary);
    }

    .readiness-head strong {
      font-size: 0.8125rem;
      font-variant-numeric: tabular-nums;
      color: var(--text-primary);
    }

    .readiness-track {
      block-size: 5px;
      border-radius: var(--radius-pill);
      background: var(--surface-panel);
      overflow: hidden;
    }

    .readiness-fill {
      block-size: 100%;
      border-radius: var(--radius-pill);
      background: var(--status-ok);
      transition: width 180ms ease;
    }

    .readiness-hint {
      margin: 0;
      font-size: 0.65rem;
      color: var(--text-muted);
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

    .panel-footer {
      border-top: 1px solid var(--border-subtle);
      padding-top: 0.625rem;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.3125rem;
      flex-shrink: 0;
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
export class RequirementsDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly frDraft = signal<string>('');
  protected readonly nfrDraft = signal<string>('');

  protected readonly functionalItems = computed(() =>
    this.store.roundChecklist().filter((item) => item.type === 'functional'),
  );

  protected readonly nonFunctionalItems = computed(() =>
    this.store.roundChecklist().filter((item) => item.type === 'non-functional'),
  );

  protected readonly frStats = computed(() => {
    const items = this.functionalItems();
    return { checked: items.filter((item) => item.checked).length, total: items.length };
  });

  protected readonly nfrStats = computed(() => {
    const items = this.nonFunctionalItems();
    return { checked: items.filter((item) => item.checked).length, total: items.length };
  });

  protected submitFunctional(event: Event): void {
    event.preventDefault();
    const value = this.frDraft().trim();
    if (!value) return;
    this.store.addRoundItem('functional', value);
    this.frDraft.set('');
  }

  protected submitNonFunctional(event: Event): void {
    event.preventDefault();
    const value = this.nfrDraft().trim();
    if (!value) return;
    this.store.addRoundItem('non-functional', value);
    this.nfrDraft.set('');
  }
}
