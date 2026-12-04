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
  templateUrl: './session-tabs.component.html',
  styleUrl: './session-tabs.component.css',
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
