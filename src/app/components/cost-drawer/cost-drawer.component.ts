import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import {
  ARCHITECTURE_COST_PROFILES,
  ArchitectureCostProfile,
  AzRedundancyMode,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-cost-drawer',
  standalone: true,
  templateUrl: './cost-drawer.component.html',
  styleUrl: './cost-drawer.component.css',
})
export class CostDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly profiles = ARCHITECTURE_COST_PROFILES;
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('costDialog');

  constructor() {
    effect(() => {
      const open = this.store.costDrawerOpen();
      const el = this.dialogRef()?.nativeElement;
      if (!el) return;
      if (open && !el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      } else if (!open && el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
    });
  }

  protected activeProfileDescription(): string {
    const id = this.store.costConfig().architectureProfile;
    return this.profiles.find((p) => p.id === id)?.description ?? '';
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.costDrawerOpen()) {
      this.store.toggleCostDrawer(false);
    }
  }

  protected onProfileChange(event: Event): void {
    const architectureProfile = (event.target as HTMLSelectElement)
      .value as ArchitectureCostProfile;
    this.store.updateCostConfig({ architectureProfile });
  }

  protected onAzChange(event: Event): void {
    const azMode = (event.target as HTMLSelectElement).value as AzRedundancyMode;
    this.store.updateCostConfig({ azMode });
  }

  protected onNumberConfig(
    key: 'monthlyEgressTb' | 'egressRatePerTbUsd',
    event: Event,
  ): void {
    const val = Math.max(0, Number((event.target as HTMLInputElement).value) || 0);
    this.store.updateCostConfig({ [key]: val });
  }

  protected onNodeReplicas(nodeId: string, event: Event): void {
    const replicas = Number((event.target as HTMLInputElement).value);
    this.store.updateNode(nodeId, { replicas });
  }

  protected onNodeCost(nodeId: string, event: Event): void {
    const costPerReplica = Number((event.target as HTMLInputElement).value);
    this.store.updateNode(nodeId, { costPerReplica });
  }
}
