import { Component, computed, inject } from '@angular/core';
import {
  EDGE_CONDITION_OPTIONS,
  EDGE_PROTOCOL_OPTIONS,
  EdgeCondition,
  EdgeProtocol,
  NodeFlowFieldKey,
  NodeKind,
  nodeSupportsFlowField,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';
import { ServiceIconComponent } from '../service-icon/service-icon.component';

@Component({
  selector: 'app-node-inspector',
  standalone: true,
  imports: [ServiceIconComponent],
  template: `
    <aside class="inspector-panel" aria-label="Configuration inspector">
      @if (store.selectedNode(); as node) {
        @let metric = store.selectedNodeTelemetry();
        <div class="inspector-header">
          <div>
            <span class="eyebrow">{{ store.getPaletteMeta(node.kind).label }}</span>
            <h2 class="inspector-title">{{ node.label }}</h2>
          </div>
          <button
            type="button"
            class="collapse-btn"
            aria-label="Collapse inspector panel"
            (click)="store.toggleRightPanel(false)"
          >
            »
          </button>
        </div>

        @if (metric) {
          <div
            class="live-stat-card"
            [class.overloaded]="metric.status === 'overloaded'"
            [class.offline]="metric.status === 'offline'"
          >
            <div class="stat-row">
              <span>Load</span>
              <strong>
                {{ metric.incomingRps.toLocaleString() }} / {{ metric.maxCapacityRps.toLocaleString() }} rps
              </strong>
            </div>
            <div class="stat-row">
              <span>Utilization</span>
              <strong>{{ metric.utilizationPct }}% · {{ metric.estimatedLatencyMs }} ms</strong>
            </div>
            @if (metric.readRps !== undefined) {
              <div class="stat-row">
                <span>Read / Write</span>
                <strong>
                  {{ metric.readRps.toLocaleString() }} / {{ (metric.writeRps ?? 0).toLocaleString() }} rps
                </strong>
              </div>
            }
            @if (metric.droppedRps > 0) {
              <div class="stat-row danger-row">
                <span>Dropped</span>
                <strong>{{ metric.droppedRps.toLocaleString() }} rps</strong>
              </div>
            }
          </div>
        }

        <form class="inspector-form" (submit)="$event.preventDefault()">
          <div class="field">
            <label for="node-label">Name</label>
            <input
              id="node-label"
              name="nodeLabel"
              type="text"
              maxlength="48"
              [value]="node.label"
              (input)="onLabelChange(node.id, $event)"
            />
          </div>

          <div class="field">
            <span class="field-caption">Cloud Service / Implementation</span>
            <div class="service-picker" role="group" aria-label="Choose cloud service preset">
              @for (svc of serviceOptions(); track svc.id) {
                <button
                  type="button"
                  class="service-option-btn"
                  [class.active]="resolveSelectedServiceId(node.kind, node.serviceId) === svc.id"
                  (click)="store.selectNodeService(node.id, svc.id)"
                >
                  <span class="svc-badge" [style.background]="svc.badgeColor">
                    <app-service-icon [kind]="node.kind" [serviceId]="svc.id" [size]="13" />
                  </span>
                  <span class="svc-meta">
                    <span class="svc-name">{{ svc.name }}</span>
                    <span class="svc-sub">{{ svc.provider }} · \${{ svc.suggestedCostPerReplica }}/mo</span>
                  </span>
                </button>
              }
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="node-cap">RPS / Replica</label>
              <input
                id="node-cap"
                name="nodeCapacity"
                type="number"
                min="100"
                max="100000"
                step="250"
                [value]="node.capacityPerReplica"
                (input)="onCapacityChange(node.id, $event)"
              />
            </div>

            <div class="field">
              <label for="node-cost">Cost / Replica ($)</label>
              <input
                id="node-cost"
                name="nodeCost"
                type="number"
                min="0"
                max="50000"
                step="10"
                [value]="node.costPerReplica"
                (input)="onCostChange(node.id, $event)"
              />
            </div>
          </div>

          <div class="field">
            <label for="node-replicas">Replicas</label>
            <input
              id="node-replicas"
              name="nodeReplicas"
              type="number"
              min="1"
              max="64"
              [value]="node.replicas"
              (input)="onReplicasChange(node.id, $event)"
            />
          </div>

          <div class="field">
            <label for="node-role">Strategy</label>
            <select
              id="node-role"
              name="nodeRole"
              [value]="node.role"
              (change)="onRoleChange(node.id, $event)"
            >
              @for (option of roleOptions(); track option) {
                <option [value]="option">{{ option }}</option>
              }
            </select>
          </div>

          @let flow = store.resolveNodeFlow(node);
          <div class="flow-section">
            <div class="section-head">
              <span>Traffic Flow</span>
              <span class="flow-hint">Share of incoming RPS</span>
            </div>

            <div class="field-row">
              @if (supportsFlowField(node.kind, 'forwardPercent')) {
                <div class="field">
                  <label for="node-forward">Forward %</label>
                  <input
                    id="node-forward"
                    name="forwardPercent"
                    type="number"
                    min="0"
                    max="100"
                    [value]="flow.forwardPercent"
                    (input)="onFlowChange(node.id, 'forwardPercent', $event)"
                  />
                </div>
              }

              @if (supportsFlowField(node.kind, 'successPercent')) {
                <div class="field">
                  <label for="node-pass">Pass / Success %</label>
                  <input
                    id="node-pass"
                    name="successPercent"
                    type="number"
                    min="0"
                    max="100"
                    [value]="flow.successPercent"
                    (input)="onFlowChange(node.id, 'successPercent', $event)"
                  />
                </div>
              }
            </div>

            @if (
              supportsFlowField(node.kind, 'asyncPercent') ||
              supportsFlowField(node.kind, 'storagePercent')
            ) {
              <div class="field-row">
                @if (supportsFlowField(node.kind, 'asyncPercent')) {
                  <div class="field">
                    <label for="node-async">Async Fan-out %</label>
                    <input
                      id="node-async"
                      name="asyncPercent"
                      type="number"
                      min="0"
                      max="100"
                      [value]="flow.asyncPercent"
                      (input)="onFlowChange(node.id, 'asyncPercent', $event)"
                    />
                  </div>
                }

                @if (supportsFlowField(node.kind, 'storagePercent')) {
                  <div class="field">
                    <label for="node-storage">Storage Share %</label>
                    <input
                      id="node-storage"
                      name="storagePercent"
                      type="number"
                      min="0"
                      max="100"
                      [value]="flow.storagePercent"
                      (input)="onFlowChange(node.id, 'storagePercent', $event)"
                    />
                  </div>
                }
              </div>
            }

            @if (
              supportsFlowField(node.kind, 'readPercent') ||
              supportsFlowField(node.kind, 'consumePercent')
            ) {
              <div class="field-row">
                @if (supportsFlowField(node.kind, 'readPercent')) {
                  <div class="field">
                    <label for="node-reads">Read %</label>
                    <input
                      id="node-reads"
                      name="readPercent"
                      type="number"
                      min="0"
                      max="100"
                      [value]="flow.readPercent"
                      (input)="onFlowChange(node.id, 'readPercent', $event)"
                    />
                  </div>
                }

                @if (supportsFlowField(node.kind, 'consumePercent')) {
                  <div class="field">
                    <label for="node-consume">Consumer Drain %</label>
                    <input
                      id="node-consume"
                      name="consumePercent"
                      type="number"
                      min="0"
                      max="100"
                      [value]="flow.consumePercent"
                      (input)="onFlowChange(node.id, 'consumePercent', $event)"
                    />
                  </div>
                }
              </div>
            }

            <p class="flow-help">
              Forward controls how much traffic leaves this node. Pass % powers
              “If pass / If fail” edge branches.
            </p>
          </div>

          @if (node.kind === 'redis' || node.kind === 'cdn') {
            <div class="field-row">
              <div class="field">
                <label for="redis-hit">Cache Hit %</label>
                <input
                  id="redis-hit"
                  name="cacheHitRatio"
                  type="number"
                  min="0"
                  max="99"
                  [value]="node.cacheHitRatio"
                  (input)="onCacheHitChange(node.id, $event)"
                />
              </div>

              <div class="field">
                <label for="redis-ttl">TTL (s)</label>
                <input
                  id="redis-ttl"
                  name="ttlSeconds"
                  type="number"
                  min="1"
                  max="86400"
                  [value]="node.ttlSeconds"
                  (input)="onTtlChange(node.id, $event)"
                />
              </div>
            </div>
          }

          <div class="field">
            <label for="node-notes">Notes</label>
            <textarea
              id="node-notes"
              name="nodeNotes"
              rows="3"
              [value]="node.notes"
              (input)="onNotesChange(node.id, $event)"
            ></textarea>
          </div>
        </form>

        <div class="inspector-actions">
          <button
            type="button"
            class="pill-action"
            [class.btn-warning]="!node.isFailed"
            [class.btn-recover]="node.isFailed"
            (click)="store.toggleNodeFailure(node.id)"
          >
            {{ node.isFailed ? 'Restore Node' : 'Simulate Failure' }}
          </button>
          <button
            type="button"
            class="pill-action btn-danger"
            (click)="store.removeNode(node.id)"
          >
            Delete Node
          </button>
        </div>
      } @else if (store.selectedEdge(); as edge) {
        @let edgeMetric = store.selectedEdgeTelemetry();
        <div class="inspector-header">
          <div>
            <span class="eyebrow">Connection</span>
            <h2 class="inspector-title">Edge</h2>
          </div>
          <button
            type="button"
            class="collapse-btn"
            aria-label="Collapse inspector panel"
            (click)="store.toggleRightPanel(false)"
          >
            »
          </button>
        </div>

        <div class="edge-route-card">
          <span class="route-node">{{ getNodeLabel(edge.sourceId) }}</span>
          <span class="route-arrow" aria-hidden="true">→</span>
          <span class="route-node">{{ getNodeLabel(edge.targetId) }}</span>
        </div>

        @if (edgeMetric) {
          <div class="live-stat-card">
            <div class="stat-row">
              <span>Traffic</span>
              <strong>{{ edgeMetric.rps.toLocaleString() }} req/s</strong>
            </div>
          </div>
        }

        <form class="inspector-form" (submit)="$event.preventDefault()">
          <div class="field">
            <label for="edge-protocol">Protocol</label>
            <select
              id="edge-protocol"
              name="edgeProtocol"
              [value]="edge.protocol"
              (change)="onProtocolChange(edge.id, $event)"
            >
              @for (opt of protocolOptions; track opt.id) {
                <option [value]="opt.id">{{ opt.label }}</option>
              }
            </select>
          </div>

          <div class="field">
            <label for="edge-condition">Branch Condition</label>
            <select
              id="edge-condition"
              name="edgeCondition"
              [value]="edge.condition ?? 'always'"
              (change)="onConditionChange(edge.id, $event)"
            >
              @for (opt of conditionOptions; track opt.id) {
                <option [value]="opt.id">{{ opt.label }}</option>
              }
            </select>
            <span class="field-hint">{{ conditionHint(edge.condition) }}</span>
          </div>

          <div class="field">
            <label for="edge-label">Label</label>
            <input
              id="edge-label"
              name="edgeLabel"
              type="text"
              maxlength="40"
              [value]="edge.label"
              (input)="onEdgeLabelChange(edge.id, $event)"
            />
          </div>
        </form>

        <div class="inspector-actions">
          <button
            type="button"
            class="pill-action btn-danger"
            (click)="store.removeEdge(edge.id)"
          >
            Delete Edge
          </button>
        </div>
      } @else {
        <div class="inspector-header">
          <div>
            <span class="eyebrow">Overview</span>
            <h2 class="inspector-title">Summary</h2>
          </div>
          <button
            type="button"
            class="collapse-btn"
            aria-label="Collapse inspector panel"
            (click)="store.toggleRightPanel(false)"
          >
            »
          </button>
        </div>

        <dl class="summary-grid">
          <div class="summary-stat">
            <dt>Nodes</dt>
            <dd>{{ store.nodes().length }}</dd>
          </div>
          <div class="summary-stat">
            <dt>Edges</dt>
            <dd>{{ store.edges().length }}</dd>
          </div>
          <div class="summary-stat">
            <dt>Replicas</dt>
            <dd>{{ store.totalReplicas() }}</dd>
          </div>
          <div class="summary-stat">
            <dt>Est. Infra</dt>
            <dd>\${{ store.costBreakdown().totalMonthlyUsd.toLocaleString() }}/mo</dd>
          </div>
        </dl>

        <p class="empty-tip">
          Select any node or edge to adjust capacity, strategy, and notes, or drag between node dots to wire connections.
        </p>
      }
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

    .inspector-panel {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-block-size: 0;
      gap: 0.6875rem;
      padding: 0.75rem;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(24px) saturate(190%);
      -webkit-backdrop-filter: blur(24px) saturate(190%);
      border: 1px solid transparent;
      border-radius: var(--radius-lg);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .inspector-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 500;
      color: var(--text-muted);
    }

    .inspector-title {
      margin: 0.125rem 0 0;
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--text-primary);
    }

    .collapse-btn {
      font: inherit;
      font-size: 0.875rem;
      inline-size: 28px;
      block-size: 28px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .collapse-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .live-stat-card {
      padding: 0.75rem;
      border-radius: var(--radius-md);
      background: var(--surface-elevated);
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .live-stat-card.overloaded,
    .live-stat-card.offline {
      background: var(--status-err-bg);
    }

    .stat-row {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      color: var(--text-secondary);
    }

    .stat-row strong {
      color: var(--text-primary);
    }

    .danger-row strong {
      color: var(--status-err);
    }

    .inspector-form {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .field-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
    }

    .flow-section {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.625rem;
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
      background: color-mix(in oklab, var(--surface-elevated) 70%, transparent);
    }

    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
      font-size: 0.72rem;
      font-weight: 650;
      color: var(--text-primary);
    }

    .flow-hint {
      font-size: 0.625rem;
      font-weight: 500;
      color: var(--text-muted);
    }

    .flow-help,
    .field-hint {
      margin: 0;
      font-size: 0.65rem;
      line-height: 1.4;
      color: var(--text-muted);
    }

    label,
    .field-caption {
      font-size: 0.72rem;
      font-weight: 500;
      color: var(--text-secondary);
    }

    .service-picker {
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.3125rem;
    }

    .service-option-btn {
      font: inherit;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.375rem 0.5rem;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
      text-align: left;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .service-option-btn:hover {
      background: var(--surface-hover);
    }

    .service-option-btn.active {
      background: var(--surface-panel);
      border: 1.5px solid var(--accent);
    }

    .svc-badge {
      inline-size: 1.625rem;
      block-size: 1.625rem;
      border-radius: 8px;
      color: #ffffff;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .svc-meta {
      min-inline-size: 0;
      display: flex;
      flex-direction: column;
      line-height: 1.2;
    }

    .svc-name {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--text-primary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .svc-sub {
      font-family: var(--font-mono);
      font-size: 0.65rem;
      color: var(--text-muted);
    }

    input,
    select,
    textarea {
      font: inherit;
      font-size: 0.8125rem;
      color: var(--text-primary);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 0.45rem 0.6875rem;
      inline-size: 100%;
    }

    textarea {
      resize: vertical;
      line-height: 1.45;
    }

    .edge-route-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.6875rem 0.875rem;
      border-radius: var(--radius-md);
      background: var(--surface-elevated);
      font-size: 0.8125rem;
      font-weight: 500;
    }

    .route-node {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .route-arrow {
      color: var(--accent-on-tonal);
      flex-shrink: 0;
    }

    .inspector-actions {
      margin-block-start: auto;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding-top: 0.5rem;
    }

    .pill-action {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.5rem 0.875rem;
      border-radius: var(--radius-pill);
      border: none;
      cursor: pointer;
    }

    .btn-warning {
      background: var(--status-warn-bg);
      color: var(--status-warn);
    }

    .btn-recover {
      background: var(--status-ok-bg);
      color: var(--status-ok);
    }

    .btn-danger {
      background: var(--status-err-bg);
      color: var(--status-err);
    }

    .summary-grid {
      margin: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
    }

    .summary-stat {
      padding: 0.75rem;
      border-radius: var(--radius-md);
      background: var(--surface-elevated);
    }

    .summary-stat dt {
      font-size: 0.6875rem;
      color: var(--text-muted);
    }

    .summary-stat dd {
      margin: 0.1875rem 0 0;
      font-size: 0.9375rem;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      color: var(--text-primary);
    }

    .empty-tip {
      margin: 0;
      font-size: 0.78125rem;
      line-height: 1.5;
      color: var(--text-muted);
    }
  `,
})
export class NodeInspectorComponent {
  protected readonly store = inject(StudioStore);
  protected readonly protocolOptions = EDGE_PROTOCOL_OPTIONS;
  protected readonly conditionOptions = EDGE_CONDITION_OPTIONS;

  protected readonly roleOptions = computed(() => {
    const node = this.store.selectedNode();
    if (!node) return [];
    return this.store.getPaletteMeta(node.kind).roleOptions;
  });

  protected readonly serviceOptions = computed(() => {
    const node = this.store.selectedNode();
    if (!node) return [];
    return this.store.getServiceOptions(node.kind);
  });

  protected resolveSelectedServiceId(
    kind: Parameters<StudioStore['resolveNodeService']>[0]['kind'],
    serviceId?: string,
  ): string {
    return this.store.resolveNodeService({ kind, serviceId }).id;
  }

  protected getNodeLabel(nodeId: string): string {
    return this.store.nodes().find((n) => n.id === nodeId)?.label ?? 'Unknown';
  }

  protected onLabelChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      label: (event.target as HTMLInputElement).value,
    });
  }

  protected onReplicasChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      replicas: Number((event.target as HTMLInputElement).value),
    });
  }

  protected onCapacityChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      capacityPerReplica: Number((event.target as HTMLInputElement).value),
    });
  }

  protected onCostChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      costPerReplica: Number((event.target as HTMLInputElement).value),
    });
  }

  protected onRoleChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      role: (event.target as HTMLSelectElement).value,
    });
  }

  protected supportsFlowField(kind: NodeKind, field: NodeFlowFieldKey): boolean {
    return nodeSupportsFlowField(kind, field);
  }

  protected onFlowChange(
    nodeId: string,
    field: NodeFlowFieldKey,
    event: Event,
  ): void {
    this.store.updateNodeFlowField(
      nodeId,
      field,
      Number((event.target as HTMLInputElement).value),
    );
  }

  protected onCacheHitChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      cacheHitRatio: Number((event.target as HTMLInputElement).value),
    });
  }

  protected onTtlChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      ttlSeconds: Number((event.target as HTMLInputElement).value),
    });
  }

  protected onNotesChange(nodeId: string, event: Event): void {
    this.store.updateNode(nodeId, {
      notes: (event.target as HTMLTextAreaElement).value,
    });
  }

  protected onProtocolChange(edgeId: string, event: Event): void {
    const protocol = (event.target as HTMLSelectElement).value as EdgeProtocol;
    this.store.setEdgeProtocol(edgeId, protocol);
  }

  protected onConditionChange(edgeId: string, event: Event): void {
    const condition = (event.target as HTMLSelectElement).value as EdgeCondition;
    this.store.setEdgeCondition(edgeId, condition);
  }

  protected conditionHint(condition?: EdgeCondition): string {
    return (
      EDGE_CONDITION_OPTIONS.find((option) => option.id === (condition ?? 'always'))
        ?.description ?? ''
    );
  }

  protected onEdgeLabelChange(edgeId: string, event: Event): void {
    this.store.updateEdge(edgeId, {
      label: (event.target as HTMLInputElement).value,
    });
  }
}
