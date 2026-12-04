import { Component, computed, inject } from '@angular/core';
import {
  CHAOS_LATENCY_PRESETS,
  EDGE_CONDITION_OPTIONS,
  EDGE_MULTIPLIER_PRESETS,
  EDGE_PROTOCOL_OPTIONS,
  EdgeCondition,
  EdgeProtocol,
  MAX_AMPLIFICATION_PERCENT,
  MAX_EDGE_MULTIPLIER,
  MAX_INJECTED_LATENCY_MS,
  NodeFlowFieldKey,
  NodeKind,
  ZONE_PRESETS,
  ZoneTone,
  nodeSupportsFlowField,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';
import { ServiceIconComponent } from '../service-icon/service-icon.component';

@Component({
  selector: 'app-node-inspector',
  standalone: true,
  imports: [ServiceIconComponent],
  templateUrl: './node-inspector.component.html',
  styleUrl: './node-inspector.component.css',
})
export class NodeInspectorComponent {
  protected readonly store = inject(StudioStore);
  protected readonly protocolOptions = EDGE_PROTOCOL_OPTIONS;
  protected readonly conditionOptions = EDGE_CONDITION_OPTIONS;
  protected readonly multiplierPresets = EDGE_MULTIPLIER_PRESETS;
  protected readonly chaosLatencyPresets = CHAOS_LATENCY_PRESETS;
  protected readonly zoneTones: { id: ZoneTone; label: string }[] = [
    { id: 'blue', label: 'Blue' },
    { id: 'teal', label: 'Teal' },
    { id: 'amber', label: 'Amber' },
    { id: 'slate', label: 'Slate' },
  ];
  protected readonly zonePresets = ZONE_PRESETS;

  protected readonly multiSelectStats = computed(() => {
    const selected = this.store.selectedNodes();
    const metrics = this.store.telemetry().nodeMetrics;
    const totalCapacity = selected.reduce(
      (sum, n) => sum + (metrics[n.id]?.maxCapacityRps ?? n.replicas * n.capacityPerReplica),
      0,
    );
    const totalReplicas = selected.reduce((sum, n) => sum + n.replicas, 0);
    return { count: selected.length, totalCapacity, totalReplicas };
  });
  protected readonly maxAmplification = MAX_AMPLIFICATION_PERCENT;
  protected readonly maxEdgeMultiplier = MAX_EDGE_MULTIPLIER;
  protected readonly maxInjectedLatency = MAX_INJECTED_LATENCY_MS;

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

  protected onEdgeMultiplierChange(edgeId: string, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    if (raw === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    this.store.setEdgeMultiplier(edgeId, parsed);
  }

  protected onInjectedLatencyChange(nodeId: string, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    if (raw === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    this.store.setNodeInjectedLatency(nodeId, parsed);
  }

  protected onZoneLabelChange(zoneId: string, event: Event): void {
    this.store.updateZone(zoneId, { label: (event.target as HTMLInputElement).value });
  }

  protected onZoneSubtitleChange(zoneId: string, event: Event): void {
    this.store.updateZone(zoneId, { subtitle: (event.target as HTMLInputElement).value });
  }

  protected onZoneWidthChange(zoneId: string, event: Event): void {
    this.store.updateZone(zoneId, { width: Number((event.target as HTMLInputElement).value) });
  }

  protected onZoneHeightChange(zoneId: string, event: Event): void {
    this.store.updateZone(zoneId, { height: Number((event.target as HTMLInputElement).value) });
  }
}
