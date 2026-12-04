import { Component, computed, inject } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

const ROUND_PHASES = [
  { id: 0, label: 'FR & APIs', title: 'Clarify functional scope & APIs' },
  { id: 1, label: 'SLOs & Scale', title: 'Set latency, availability & scale targets' },
  { id: 2, label: 'Capacity Math', title: 'Estimate QPS, storage & bandwidth' },
  { id: 3, label: 'Architecture', title: 'Wire core services & data tiers' },
  { id: 4, label: 'Stress & Chaos', title: 'Test peak spikes & single-node outages' },
  { id: 5, label: 'Cost & Report', title: 'Review FinOps TCO & architecture score' },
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
