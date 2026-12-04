import { Component, inject } from '@angular/core';
import { SampleScenarioId } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-top-bar',
  standalone: true,
  template: `
    <header class="top-bar">
      <div class="brand-group">
        <button
          type="button"
          class="brand-home-btn"
          title="Back to scalecanvas Home"
          aria-label="Back to scalecanvas landing page"
          (click)="store.goHome()"
        >
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <rect
                x="3"
                y="4"
                width="7"
                height="6"
                rx="2"
                stroke="currentColor"
                stroke-width="2"
              />
              <rect
                x="14"
                y="4"
                width="7"
                height="6"
                rx="2"
                stroke="currentColor"
                stroke-width="2"
              />
              <rect
                x="8.5"
                y="14"
                width="7"
                height="6"
                rx="2"
                stroke="currentColor"
                stroke-width="2"
              />
              <path d="M6.5 10v2.5h11V10M12 12.5V14" stroke="currentColor" stroke-width="1.75" />
            </svg>
          </span>
          <span class="brand-title">scalecanvas</span>
        </button>
        <span class="open-badge">Open · No Login</span>

        <label for="scenario-select" class="visually-hidden">Sample architecture</label>
        <select
          id="scenario-select"
          class="scenario-select"
          [value]="store.activeScenario()"
          (change)="onScenarioChange($event)"
        >
          <optgroup label="Core Patterns">
            <option value="ticket-booking">Ticket Booking</option>
            <option value="url-shortener">URL Shortener</option>
            <option value="realtime-chat">Real-Time Chat</option>
          </optgroup>
          <optgroup label="Complex Architectures">
            <option value="video-streaming">Video Streaming (13 Nodes)</option>
            <option value="ecommerce-platform">E-Commerce Platform (12 Nodes)</option>
            <option value="event-observability">Observability Mesh (12 Nodes)</option>
          </optgroup>
        </select>
      </div>

      <div class="actions-group">
        <button
          type="button"
          class="pill-btn pill-tonal round-toggle-btn"
          [class.pill-primary]="store.roundModeOpen()"
          [attr.aria-pressed]="store.roundModeOpen()"
          (click)="store.toggleRoundMode()"
        >
          @if (store.roundModeOpen() || store.roundTimerRunning()) {
            Round · {{ store.roundFormattedTime() }}
          } @else {
            Round
          }
        </button>

        <button
          type="button"
          class="pill-btn pill-tonal"
          [class.pill-primary]="store.requirementsOpen()"
          [attr.aria-pressed]="store.requirementsOpen()"
          (click)="store.toggleRequirements()"
        >
          Requirements
        </button>

        <button type="button" class="pill-btn pill-tonal" (click)="store.toggleCapacityDrawer()">
          Capacity
        </button>

        <button type="button" class="pill-btn pill-tonal" (click)="store.toggleCostDrawer()">
          Costing
        </button>

        <button
          type="button"
          class="pill-btn pill-tonal"
          [class.pill-primary]="store.backendDesignOpen()"
          [attr.aria-pressed]="store.backendDesignOpen()"
          (click)="store.toggleBackendDesignDrawer()"
        >
          API &amp; Data
        </button>

        <button type="button" class="pill-btn pill-tonal" (click)="store.toggleSnapshotsDrawer()">
          Saved ({{ store.snapshots().length }})
        </button>

        <label for="open-project-input" class="pill-btn pill-tonal open-file-label"> Open </label>
        <input
          id="open-project-input"
          type="file"
          accept=".json,application/json"
          class="visually-hidden"
          (change)="onOpenProject($event)"
        />

        <button type="button" class="pill-btn pill-tonal" (click)="store.toggleExportDrawer()">
          Export
        </button>

        <button type="button" class="pill-btn pill-tonal" (click)="store.autoLayoutCanvas()">
          Auto Layout
        </button>

        <button type="button" class="pill-btn pill-ghost" (click)="store.clearCanvas()">
          Clear
        </button>

        <button type="button" class="pill-btn pill-primary" (click)="store.evaluateLocally()">
          Check Design
        </button>

        <button
          type="button"
          class="icon-pill-btn"
          [attr.aria-label]="
            store.theme() === 'light' ? 'Switch to dark mode' : 'Switch to light mode'
          "
          (click)="store.toggleTheme()"
        >
          @if (store.theme() === 'light') {
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          } @else {
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="1.8" />
              <path
                d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
          }
        </button>

        <button
          type="button"
          class="icon-pill-btn"
          aria-label="Collapse top header bar"
          (click)="store.toggleTopBar(false)"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="m7 14 5-5 5 5"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </header>
  `,
  styles: `
    .top-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.375rem 0.625rem;
      padding: 0.375rem 0.6875rem;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      border: 1px solid transparent;
      border-radius: 18px;
      z-index: 20;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 0.4375rem;
    }

    .brand-home-btn {
      font: inherit;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.1875rem 0.625rem 0.1875rem 0.25rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-primary);
      cursor: pointer;
      transition:
        background-color 140ms ease,
        border-color 140ms ease;
    }

    .brand-home-btn:hover {
      background: var(--surface-elevated);
      border-color: var(--border-subtle);
    }

    .brand-mark {
      inline-size: 1.875rem;
      block-size: 1.875rem;
      display: grid;
      place-items: center;
      border-radius: 10px;
      background: var(--accent-tonal);
      color: var(--accent-on-tonal);
    }

    .brand-title {
      font-size: 0.9375rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .open-badge {
      font-size: 0.65rem;
      font-weight: 600;
      padding: 0.15rem 0.5rem;
      border-radius: var(--radius-pill);
      background: var(--status-ok-bg);
      color: var(--status-ok);
    }

    @media (max-width: 1340px) {
      .open-badge {
        display: none;
      }
    }

    .open-file-label {
      display: inline-flex;
      align-items: center;
    }

    .scenario-select {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 500;
      padding: 0.25rem 0.625rem;
      min-block-size: 30px;
      max-inline-size: 168px;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .actions-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3125rem;
    }

    .pill-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 550;
      padding: 0.3125rem 0.6875rem;
      min-block-size: 30px;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      cursor: pointer;
      white-space: nowrap;
      transition:
        background-color 140ms ease,
        transform 100ms ease;
    }

    .pill-btn:active {
      transform: scale(0.98);
    }

    .pill-primary {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .pill-primary:hover {
      background: var(--accent-hover);
    }

    .pill-tonal {
      background: var(--surface-elevated);
      color: var(--text-primary);
    }

    .pill-tonal:hover {
      background: var(--surface-hover);
    }

    .pill-ghost {
      background: transparent;
      color: var(--text-secondary);
    }

    .pill-ghost:hover {
      background: var(--surface-elevated);
      color: var(--text-primary);
    }

    .icon-pill-btn {
      font: inherit;
      font-size: 0.8125rem;
      inline-size: 32px;
      block-size: 32px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .icon-pill-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }
  `,
})
export class TopBarComponent {
  protected readonly store = inject(StudioStore);

  protected onScenarioChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value as SampleScenarioId;
    this.store.loadScenario(val);
  }

  protected onOpenProject(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        this.store.importProjectJson(reader.result);
      }
    };
    reader.readAsText(file);
    input.value = '';
  }
}
