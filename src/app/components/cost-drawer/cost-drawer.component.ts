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
  template: `
    <dialog
      #costDialog
      class="cost-dialog"
      closedby="any"
      aria-labelledby="cost-dialog-title"
      (close)="onNativeClose()"
    >
      <div class="dialog-shell">
        <div class="dialog-header">
          <div>
            <span class="eyebrow">Architecture-Aware Cost Estimator</span>
            <h1 id="cost-dialog-title" class="dialog-title">Infrastructure Cost Calculator</h1>
          </div>
          <button
            type="button"
            class="close-btn"
            (click)="store.toggleCostDrawer(false)"
          >
            Close
          </button>
        </div>

        <!-- Architecture & Cloud Deployment Settings -->
        <section class="config-grid" aria-label="Deployment architecture settings">
          <div class="field">
            <label for="cost-arch-profile">Architecture Type</label>
            <select
              id="cost-arch-profile"
              [value]="store.costConfig().architectureProfile"
              (change)="onProfileChange($event)"
            >
              @for (p of profiles; track p.id) {
                <option [value]="p.id">{{ p.label }}</option>
              }
            </select>
            <span class="field-note">{{ activeProfileDescription() }}</span>
          </div>

          <div class="field">
            <label for="cost-az-mode">Redundancy / Availability</label>
            <select
              id="cost-az-mode"
              [value]="store.costConfig().azMode"
              (change)="onAzChange($event)"
            >
              <option value="single-az">Single-AZ (1.0x)</option>
              <option value="multi-az">Multi-AZ HA (1.35x)</option>
            </select>
          </div>

          <div class="field">
            <label for="cost-egress-tb">Monthly Egress (TB)</label>
            <input
              id="cost-egress-tb"
              type="number"
              min="0"
              max="5000"
              step="1"
              [value]="store.costConfig().monthlyEgressTb"
              (input)="onNumberConfig('monthlyEgressTb', $event)"
            />
          </div>

          <div class="field">
            <label for="cost-egress-rate">Egress Rate ($/TB)</label>
            <input
              id="cost-egress-rate"
              type="number"
              min="0"
              max="1000"
              step="5"
              [value]="store.costConfig().egressRatePerTbUsd"
              (input)="onNumberConfig('egressRatePerTbUsd', $event)"
            />
          </div>
        </section>

        <!-- Cost KPI Summary -->
        <section class="kpi-strip" aria-label="Estimated infrastructure totals">
          <div class="kpi-card highlight">
            <span class="k-label">Monthly Total</span>
            <strong class="k-val">\${{ store.costBreakdown().totalMonthlyUsd.toLocaleString() }}/mo</strong>
          </div>
          <div class="kpi-card">
            <span class="k-label">Annual Run Rate</span>
            <strong class="k-val">\${{ store.costBreakdown().totalAnnualUsd.toLocaleString() }}/yr</strong>
          </div>
          <div class="kpi-card">
            <span class="k-label">Cost / 1M Req</span>
            <strong class="k-val">\${{ store.costBreakdown().costPerMillionRequestsUsd }}</strong>
          </div>
          <div class="kpi-card">
            <span class="k-label">Egress + Control</span>
            <strong class="k-val">
              \${{ (store.costBreakdown().egressMonthlyUsd + store.costBreakdown().controlPlaneMonthlyUsd).toLocaleString() }}/mo
            </strong>
          </div>
        </section>

        <!-- Category Distribution -->
        <section class="category-bars" aria-label="Cost by category">
          @for (cat of store.costBreakdown().byCategory; track cat.category) {
            <div class="cat-item">
              <div class="cat-top">
                <span>{{ cat.category }}</span>
                <strong>\${{ cat.amountUsd.toLocaleString() }} ({{ cat.pct }}%)</strong>
              </div>
              <div class="cat-track" aria-hidden="true">
                <div class="cat-fill" [style.width.%]="cat.pct"></div>
              </div>
            </div>
          }
        </section>

        <!-- Per-Service Editable Cost Table -->
        <section class="table-section" aria-label="Per-service costing">
          <div class="table-header-row">
            <h2 class="section-title">Service Unit Costing ({{ store.costBreakdown().nodeItems.length }} Services)</h2>
            <button type="button" class="reset-btn" (click)="store.resetServiceCosts()">
              Reset Unit Defaults
            </button>
          </div>

          @if (store.costBreakdown().nodeItems.length === 0) {
            <p class="empty-msg">Add infrastructure nodes on the canvas to configure service costing.</p>
          } @else {
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Category</th>
                    <th>Replicas</th>
                    <th>Unit Cost ($/replica)</th>
                    <th>Est. Monthly</th>
                  </tr>
                </thead>
                <tbody>
                  @for (item of store.costBreakdown().nodeItems; track item.nodeId) {
                    <tr>
                      <td><strong>{{ item.label }}</strong></td>
                      <td class="muted">{{ item.category }}</td>
                      <td>
                        <input
                          type="number"
                          class="cell-input"
                          min="1"
                          max="64"
                          [attr.aria-label]="'Replicas for ' + item.label"
                          [value]="item.replicas"
                          (input)="onNodeReplicas(item.nodeId, $event)"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          class="cell-input"
                          min="0"
                          max="50000"
                          step="10"
                          [attr.aria-label]="'Unit cost per replica for ' + item.label"
                          [value]="item.unitCostUsd"
                          (input)="onNodeCost(item.nodeId, $event)"
                        />
                      </td>
                      <td class="num-col"><strong>\${{ item.monthlyTotalUsd.toLocaleString() }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      </div>
    </dialog>
  `,
  styles: `
    .cost-dialog {
      inline-size: min(840px, calc(100dvw - 2rem));
      max-block-size: calc(100dvh - 2rem);
      padding: 0;
      border: 1px solid transparent;
      border-radius: 24px;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      color: var(--text-primary);
    }

    .cost-dialog:modal {
      overscroll-behavior: contain;
    }

    .cost-dialog::backdrop {
      background: rgb(0 0 0 / 0.34);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-shell {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--accent-on-tonal);
    }

    .dialog-title {
      margin: 0.125rem 0 0;
      font-size: 1.125rem;
      font-weight: 650;
    }

    .close-btn,
    .reset-btn {
      font: inherit;
      font-size: 0.78125rem;
      font-weight: 600;
      padding: 0.4rem 0.875rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      color: var(--text-primary);
      cursor: pointer;
    }

    .close-btn:hover,
    .reset-btn:hover {
      background: var(--surface-hover);
    }

    .config-grid {
      display: grid;
      grid-template-columns: 1.6fr 1fr 0.8fr 0.8fr;
      gap: 0.625rem;
      align-items: start;
    }

    @media (max-width: 720px) {
      .config-grid {
        grid-template-columns: 1fr 1fr;
      }
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    label {
      font-size: 0.72rem;
      font-weight: 550;
      color: var(--text-secondary);
    }

    input,
    select {
      font: inherit;
      font-size: 0.8125rem;
      padding: 0.4375rem 0.625rem;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      font-variant-numeric: tabular-nums;
    }

    .field-note {
      font-size: 0.6875rem;
      color: var(--text-muted);
      line-height: 1.35;
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 0.5625rem;
    }

    .kpi-card {
      padding: 0.6875rem 0.8125rem;
      border-radius: 14px;
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      gap: 0.1875rem;
    }

    .kpi-card.highlight {
      background: var(--accent-tonal);
      border-color: var(--accent);
    }

    .k-label {
      font-size: 0.6875rem;
      color: var(--text-muted);
    }

    .k-val {
      font-size: 1rem;
      font-variant-numeric: tabular-nums;
    }

    .category-bars {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 0.625rem;
    }

    .cat-item {
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
      padding: 0.5625rem 0.75rem;
      border-radius: 12px;
      background: var(--surface-elevated);
    }

    .cat-top {
      display: flex;
      justify-content: space-between;
      font-size: 0.72rem;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
    }

    .cat-track {
      block-size: 5px;
      border-radius: var(--radius-pill);
      background: var(--surface-panel);
      overflow: hidden;
    }

    .cat-fill {
      block-size: 100%;
      background: var(--accent);
      border-radius: var(--radius-pill);
    }

    .table-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .table-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .section-title {
      margin: 0;
      font-size: 0.8125rem;
      font-weight: 650;
      color: var(--text-secondary);
    }

    .table-wrap {
      max-block-size: 230px;
      overflow: auto;
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
    }

    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: 0.78125rem;
    }

    th,
    td {
      text-align: left;
      padding: 0.5rem 0.6875rem;
      border-bottom: 1px solid var(--border-subtle);
    }

    th {
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--text-muted);
      background: var(--surface-elevated);
      position: sticky;
      inset-block-start: 0;
    }

    .muted {
      color: var(--text-muted);
      font-size: 0.72rem;
    }

    .cell-input {
      inline-size: 88px;
      padding: 0.25rem 0.5rem;
      border-radius: 8px;
      font-size: 0.78125rem;
    }

    .num-col {
      font-variant-numeric: tabular-nums;
      color: var(--accent-on-tonal);
    }

    .empty-msg {
      margin: 0;
      padding: 1rem;
      text-align: center;
      font-size: 0.8125rem;
      color: var(--text-muted);
    }
  `,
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
