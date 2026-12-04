import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { SampleScenarioId, StudioSession } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

const SCENARIO_LABELS: Record<SampleScenarioId, string> = {
  'ticket-booking': 'Ticket Booking',
  'url-shortener': 'URL Shortener',
  'realtime-chat': 'Real-Time Chat',
  'video-streaming': 'Video Streaming',
  'ecommerce-platform': 'E-Commerce',
  'event-observability': 'Observability',
};

@Component({
  selector: 'app-session-tabs',
  standalone: true,
  template: `
    <section class="session-bar" aria-label="Workspace sessions">
      <div class="session-scroll" role="tablist" aria-label="Open sessions">
        @for (session of store.sessions(); track session.id) {
          <div
            class="session-tab"
            role="tab"
            [class.active]="session.id === store.activeSessionId()"
            [attr.aria-selected]="session.id === store.activeSessionId()"
            [attr.tabindex]="session.id === store.activeSessionId() ? 0 : -1"
            (click)="switchTo($event, session.id)"
            (dblclick)="startRename($event, session)"
            (keydown.enter)="switchTo($event, session.id)"
          >
            <span class="session-dot" aria-hidden="true"></span>

            @if (editingId() === session.id) {
              <input
                #renameInput
                class="session-rename"
                type="text"
                maxlength="40"
                [value]="draftName()"
                aria-label="Session name"
                (click)="$event.stopPropagation()"
                (input)="onRenameInput($event)"
                (keydown)="onRenameKeydown($event, session)"
                (blur)="commitRename(session)"
              />
            } @else {
              <span class="session-text">
                <span class="session-name">{{ session.name }}</span>
                <span class="session-meta">
                  {{ scenarioLabel(session) }} · {{ session.nodes.length }} nodes
                </span>
              </span>

              <span class="session-actions">
                <button
                  type="button"
                  class="session-action"
                  title="Rename session"
                  aria-label="Rename session"
                  (click)="startRename($event, session)"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true">
                    <path
                      d="m4 20 4.2-1 9.5-9.5a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  class="session-action"
                  title="Duplicate session"
                  aria-label="Duplicate session"
                  (click)="duplicate($event, session)"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true">
                    <rect
                      x="8"
                      y="8"
                      width="11"
                      height="11"
                      rx="2.5"
                      stroke="currentColor"
                      stroke-width="1.8"
                    />
                    <path
                      d="M16 5.5A2.5 2.5 0 0 0 13.5 3H6.5A2.5 2.5 0 0 0 4 5.5v7A2.5 2.5 0 0 0 6.5 15"
                      stroke="currentColor"
                      stroke-width="1.8"
                      stroke-linecap="round"
                    />
                  </svg>
                </button>
                @if (store.sessions().length > 1) {
                  <button
                    type="button"
                    class="session-action session-close"
                    title="Close session"
                    aria-label="Close session"
                    (click)="close($event, session)"
                  >
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true">
                      <path
                        d="m6 6 12 12M18 6 6 18"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                      />
                    </svg>
                  </button>
                }
              </span>
            }
          </div>
        }
      </div>

      <button type="button" class="session-new" (click)="createSession()">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true">
          <path
            d="M12 5v14M5 12h14"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        New Session
      </button>
    </section>
  `,
  styles: `
    .session-bar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.25rem 0.375rem;
      min-inline-size: 0;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      border: 1px solid transparent;
      border-radius: 16px;
      z-index: 19;
    }

    .session-scroll {
      display: flex;
      align-items: stretch;
      gap: 0.3125rem;
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }

    .session-scroll::-webkit-scrollbar {
      display: none;
      inline-size: 0;
      block-size: 0;
    }

    .session-tab {
      display: flex;
      align-items: center;
      gap: 0.4375rem;
      padding: 0.3125rem 0.5rem 0.3125rem 0.5625rem;
      min-inline-size: 0;
      max-inline-size: 240px;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-panel);
      color: var(--text-secondary);
      cursor: pointer;
      transition:
        background-color 140ms ease,
        border-color 140ms ease,
        color 140ms ease;
      user-select: none;
    }

    .session-tab:hover {
      background: var(--surface-elevated);
      color: var(--text-primary);
    }

    .session-tab.active {
      background: var(--surface-elevated);
      border-color: var(--border-strong);
      color: var(--text-primary);
      box-shadow: inset 0 0 0 1px var(--border-subtle);
    }

    .session-dot {
      inline-size: 6px;
      block-size: 6px;
      flex: 0 0 auto;
      border-radius: 50%;
      background: var(--text-muted);
    }

    .session-tab.active .session-dot {
      background: var(--status-ok);
      box-shadow: 0 0 0 3px var(--status-ok-bg);
    }

    .session-text {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      line-height: 1.15;
    }

    .session-name {
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .session-meta {
      font-size: 0.625rem;
      font-weight: 500;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .session-actions {
      display: flex;
      align-items: center;
      gap: 0.0625rem;
      margin-inline-start: 0.125rem;
      opacity: 0;
      transition: opacity 140ms ease;
    }

    .session-tab:hover .session-actions,
    .session-tab.active .session-actions,
    .session-tab:focus-within .session-actions {
      opacity: 1;
    }

    .session-action {
      display: grid;
      place-items: center;
      inline-size: 20px;
      block-size: 20px;
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }

    .session-action:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .session-close:hover {
      background: var(--status-err-bg);
      color: var(--status-err);
    }

    .session-rename {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      inline-size: 150px;
      min-inline-size: 90px;
      padding: 0.1875rem 0.375rem;
      border-radius: 7px;
      border: 1px solid var(--border-strong);
      background: var(--surface-panel);
      color: var(--text-primary);
    }

    .session-new {
      font: inherit;
      display: inline-flex;
      align-items: center;
      gap: 0.3125rem;
      flex: 0 0 auto;
      padding: 0.375rem 0.625rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease;
    }

    .session-new:hover {
      background: var(--surface-hover);
    }
  `,
})
export class SessionTabsComponent {
  protected readonly store = inject(StudioStore);
  protected readonly editingId = signal<string | null>(null);
  protected readonly draftName = signal('');
  private readonly renameInput = viewChild<ElementRef<HTMLInputElement>>('renameInput');

  protected createSession(): void {
    this.store.createSession();
  }

  protected switchTo(event: Event, sessionId: string): void {
    if (this.editingId() !== null) return;
    event.stopPropagation();
    this.store.switchSession(sessionId);
  }

  protected duplicate(event: Event, session: StudioSession): void {
    event.stopPropagation();
    this.store.duplicateSession(session.id);
  }

  protected close(event: Event, session: StudioSession): void {
    event.stopPropagation();
    this.store.deleteSession(session.id);
  }

  protected startRename(event: Event, session: StudioSession): void {
    event.stopPropagation();
    this.editingId.set(session.id);
    this.draftName.set(session.name);
    setTimeout(() => {
      const input = this.renameInput()?.nativeElement;
      input?.focus();
      input?.select();
    }, 0);
  }

  protected onRenameInput(event: Event): void {
    this.draftName.set((event.target as HTMLInputElement).value);
  }

  protected onRenameKeydown(event: KeyboardEvent, session: StudioSession): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.commitRename(session);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editingId.set(null);
    }
  }

  protected commitRename(session: StudioSession): void {
    if (this.editingId() !== session.id) return;
    const name = this.draftName();
    this.editingId.set(null);
    if (name.trim()) {
      this.store.renameSession(session.id, name);
    }
  }

  protected scenarioLabel(session: StudioSession): string {
    return SCENARIO_LABELS[session.scenario] ?? session.scenario;
  }
}
