import { Component, computed, inject } from '@angular/core';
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
  templateUrl: './round-drawer.component.html',
  styleUrl: './round-drawer.component.css',
})
export class RoundDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly phases = ROUND_PHASES;
  protected readonly durations: (30 | 45 | 60)[] = [30, 45, 60];

  protected readonly activePhaseTitle = computed(
    () => this.phases[this.store.roundActivePhase()]?.title ?? this.phases[0].title,
  );
}
