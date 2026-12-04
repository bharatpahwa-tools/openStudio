import { Component, inject } from '@angular/core';
import { RequestTraceOutcome } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-request-trace-panel',
  standalone: true,
  templateUrl: './request-trace-panel.component.html',
  styleUrl: './request-trace-panel.component.css',
})
export class RequestTracePanelComponent {
  protected readonly store = inject(StudioStore);

  protected outcomeLabel(outcome: RequestTraceOutcome): string {
    if (outcome === 'async') return 'Async branch';
    if (outcome === 'failed') return 'Failed';
    return 'Served';
  }
}
