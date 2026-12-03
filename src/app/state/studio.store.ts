import { Injectable, computed, effect, signal } from '@angular/core';
import {
  ArchEdge,
  ArchNode,
  ArchitectureSnapshot,
  CapacityInputs,
  EDGE_PROTOCOL_OPTIONS,
  EdgeProtocol,
  InfraCostConfig,
  LOAD_PROFILE_RPS,
  LoadProfile,
  MockEvaluationResult,
  NodeKind,
  PALETTE_CATALOG,
  PaletteItem,
  PortSide,
  ProjectBranding,
  SampleScenarioId,
  SavedProjectFile,
} from '../models/architecture.models';
import {
  calculateCapacityEstimates,
  calculateInfraCostBreakdown,
  simulateSystemTelemetry,
} from './simulation.engine';

const STORAGE_KEY = 'sysdesign_open_studio_v1';

@Injectable({ providedIn: 'root' })
export class StudioStore {
  private nextIdCounter = 200;

  readonly activeView = signal<'landing' | 'studio'>('landing');
  readonly activeScenario = signal<SampleScenarioId>('ticket-booking');
  readonly nodes = signal<ArchNode[]>(this.buildScenarioNodes('ticket-booking'));
  readonly edges = signal<ArchEdge[]>(this.buildScenarioEdges('ticket-booking'));

  readonly branding = signal<ProjectBranding>({
    projectTitle: 'High-Concurrency Ticket Booking Architecture',
    companyName: 'openStudio Enterprise Systems',
    author: 'Bharat Pahwa',
    clientName: '',
    slaTarget: '99.99% Availability · < 100ms P95',
    summary:
      'Distributed booking architecture using L7 load balancing, stateless compute pods, short-TTL Redis seat locks, async event buffering, and ACID SQL persistence.',
    watermarkText: 'CONFIDENTIAL',
    includeCostingInReport: true,
    logoDataUrl: null,
  });

  readonly selectedNodeId = signal<string | null>('tb-app');
  readonly selectedEdgeId = signal<string | null>(null);

  // Load & traffic simulation state
  readonly loadProfile = signal<LoadProfile>('peak');
  readonly customRps = signal<number>(7500);
  readonly isSimulationRunning = signal<boolean>(true);

  // Capacity calculator drawer state
  readonly capacityDrawerOpen = signal<boolean>(false);
  readonly capacityInputs = signal<CapacityInputs>({
    dau: 2_000_000,
    requestsPerUserPerDay: 20,
    peakMultiplier: 5,
    readPercent: 85,
    payloadKb: 2.5,
  });

  // Snapshots & UI state
  readonly snapshots = signal<ArchitectureSnapshot[]>([]);
  readonly snapshotsOpen = signal<boolean>(false);
  readonly exportDrawerOpen = signal<boolean>(false);
  readonly costDrawerOpen = signal<boolean>(false);
  readonly costConfig = signal<InfraCostConfig>({
    architectureProfile: 'cloud-managed',
    azMode: 'multi-az',
    egressRatePerTbUsd: 90,
    monthlyEgressTb: 4,
  });
  readonly evaluationResult = signal<MockEvaluationResult | null>(null);
  readonly liveAnnouncement = signal<string>('');

  // Collapsible workspace layout state
  readonly theme = signal<'light' | 'dark'>('light');
  readonly leftPanelOpen = signal<boolean>(true);
  readonly rightPanelOpen = signal<boolean>(true);
  readonly topBarOpen = signal<boolean>(true);
  readonly telemetryBarOpen = signal<boolean>(true);

  readonly isCanvasMaximized = computed(
    () =>
      !this.leftPanelOpen() &&
      !this.rightPanelOpen() &&
      !this.topBarOpen() &&
      !this.telemetryBarOpen(),
  );

  readonly targetRps = computed(() => {
    const profile = this.loadProfile();
    return profile === 'custom' ? this.customRps() : LOAD_PROFILE_RPS[profile];
  });

  readonly telemetry = computed(() =>
    simulateSystemTelemetry(this.nodes(), this.edges(), this.targetRps()),
  );

  readonly capacityEstimates = computed(() =>
    calculateCapacityEstimates(this.capacityInputs()),
  );

  readonly costBreakdown = computed(() =>
    calculateInfraCostBreakdown(this.nodes(), this.costConfig(), this.targetRps()),
  );

  readonly selectedNode = computed(() => {
    const id = this.selectedNodeId();
    return id ? (this.nodes().find((n) => n.id === id) ?? null) : null;
  });

  readonly selectedNodeTelemetry = computed(() => {
    const id = this.selectedNodeId();
    return id ? (this.telemetry().nodeMetrics[id] ?? null) : null;
  });

  readonly selectedEdge = computed(() => {
    const id = this.selectedEdgeId();
    return id ? (this.edges().find((e) => e.id === id) ?? null) : null;
  });

  readonly selectedEdgeTelemetry = computed(() => {
    const id = this.selectedEdgeId();
    return id ? (this.telemetry().edgeMetrics[id] ?? null) : null;
  });

  readonly totalReplicas = computed(() =>
    this.nodes().reduce((sum, node) => sum + Math.max(1, node.replicas), 0),
  );

  constructor() {
    this.hydrateFromLocalStorage();

    effect(() => {
      const payload: SavedProjectFile = {
        version: 1,
        savedAt: new Date().toISOString(),
        targetRps: this.targetRps(),
        branding: this.branding(),
        costConfig: this.costConfig(),
        nodes: this.nodes(),
        edges: this.edges(),
      };
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        } catch {
          // Ignore quota/private-mode storage errors
        }
      }
    });
  }

  updateBranding(patch: Partial<ProjectBranding>): void {
    this.branding.update((curr) => ({ ...curr, ...patch }));
  }

  exportProjectJson(): string {
    const file: SavedProjectFile = {
      version: 1,
      savedAt: new Date().toISOString(),
      targetRps: this.targetRps(),
      branding: this.branding(),
      costConfig: this.costConfig(),
      nodes: this.nodes(),
      edges: this.edges(),
    };
    return JSON.stringify(file, null, 2);
  }

  importProjectJson(rawJson: string): boolean {
    try {
      const parsed = JSON.parse(rawJson) as Partial<SavedProjectFile>;
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
        return false;
      }
      this.nodes.set(parsed.nodes);
      this.edges.set(parsed.edges);
      if (typeof parsed.targetRps === 'number' && parsed.targetRps > 0) {
        this.setCustomRps(parsed.targetRps);
      }
      if (parsed.branding) {
        this.branding.update((curr) => ({ ...curr, ...parsed.branding }));
      }
      if (parsed.costConfig) {
        this.costConfig.update((curr) => ({ ...curr, ...parsed.costConfig }));
      }
      this.selectedNodeId.set(parsed.nodes[0]?.id ?? null);
      this.selectedEdgeId.set(null);
      this.announce('Loaded architecture project from JSON file.');
      return true;
    } catch {
      return false;
    }
  }

  private hydrateFromLocalStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProjectFile>;
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        this.nodes.set(parsed.nodes);
        this.edges.set(parsed.edges);
        this.selectedNodeId.set(parsed.nodes[0]?.id ?? null);
      }
      if (typeof parsed.targetRps === 'number' && parsed.targetRps > 0) {
        this.customRps.set(parsed.targetRps);
      }
      if (parsed.branding) {
        this.branding.update((curr) => ({ ...curr, ...parsed.branding }));
      }
      if (parsed.costConfig) {
        this.costConfig.update((curr) => ({ ...curr, ...parsed.costConfig }));
      }
    } catch {
      // Ignore malformed stored state
    }
  }

  toggleTheme(): void {
    const next = this.theme() === 'light' ? 'dark' : 'light';
    this.theme.set(next);
    if (typeof document !== 'undefined') {
      if (next === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
    }
    this.announce(`Switched to ${next} theme.`);
  }

  toggleLeftPanel(open?: boolean): void {
    this.leftPanelOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleRightPanel(open?: boolean): void {
    this.rightPanelOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleTopBar(open?: boolean): void {
    this.topBarOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleTelemetryBar(open?: boolean): void {
    this.telemetryBarOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleMaximizeCanvas(): void {
    const expand = !this.isCanvasMaximized();
    if (expand) {
      this.leftPanelOpen.set(false);
      this.rightPanelOpen.set(false);
      this.topBarOpen.set(false);
      this.telemetryBarOpen.set(false);
      this.announce('Canvas maximized. Panels and bars collapsed.');
    } else {
      this.leftPanelOpen.set(true);
      this.rightPanelOpen.set(true);
      this.topBarOpen.set(true);
      this.telemetryBarOpen.set(true);
      this.announce('Restored all panels and toolbars.');
    }
  }

  launchSimulator(scenario?: SampleScenarioId): void {
    if (scenario) {
      this.loadScenario(scenario);
    }
    this.activeView.set('studio');
    this.announce('Launched openStudio System Design Simulator.');
  }

  goHome(): void {
    this.activeView.set('landing');
    this.announce('Returned to openStudio home page.');
  }

  getPaletteMeta(kind: NodeKind): PaletteItem {
    return (
      PALETTE_CATALOG.find((item) => item.kind === kind) ?? PALETTE_CATALOG[0]
    );
  }

  setLoadProfile(profile: LoadProfile): void {
    this.loadProfile.set(profile);
    if (profile !== 'custom') {
      this.customRps.set(LOAD_PROFILE_RPS[profile]);
    }
    this.announce(`Load profile set to ${profile} (${this.targetRps().toLocaleString()} RPS).`);
  }

  setCustomRps(rps: number): void {
    this.loadProfile.set('custom');
    this.customRps.set(Math.max(200, Math.min(50000, Math.round(rps))));
  }

  toggleSimulation(): void {
    this.isSimulationRunning.update((v) => !v);
    this.announce(
      this.isSimulationRunning()
        ? 'Live traffic flow simulation resumed.'
        : 'Live traffic flow simulation paused.',
    );
  }

  toggleCapacityDrawer(open?: boolean): void {
    this.capacityDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  updateCapacityInputs(patch: Partial<CapacityInputs>): void {
    this.capacityInputs.update((curr) => ({ ...curr, ...patch }));
  }

  applyCapacityPeakToLoadTest(): void {
    const peak = Math.max(500, Math.min(50000, this.capacityEstimates().peakRps));
    this.setCustomRps(peak);
    this.capacityDrawerOpen.set(false);
    this.announce(`Applied calculated peak load (${peak.toLocaleString()} RPS) to simulator.`);
  }

  toggleSnapshotsDrawer(open?: boolean): void {
    this.snapshotsOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleExportDrawer(open?: boolean): void {
    this.exportDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleCostDrawer(open?: boolean): void {
    this.costDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  updateCostConfig(patch: Partial<InfraCostConfig>): void {
    this.costConfig.update((curr) => ({ ...curr, ...patch }));
  }

  resetServiceCosts(): void {
    this.nodes.update((list) =>
      list.map((node) => ({
        ...node,
        costPerReplica: this.getPaletteMeta(node.kind).costPerReplica,
      })),
    );
    this.announce('Reset service unit costs to defaults.');
  }

  saveSnapshot(): void {
    const currentNodes = this.nodes().map((n) => ({ ...n }));
    const currentEdges = this.edges().map((e) => ({ ...e }));
    const evaluation = this.computeMockEvaluation();
    const version = this.snapshots().length + 1;

    const snap: ArchitectureSnapshot = {
      id: this.generateId('snap'),
      name: `v${version} • ${this.activeScenario()}`,
      createdAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      nodeCount: currentNodes.length,
      edgeCount: currentEdges.length,
      score: evaluation.overallScore,
      targetRps: this.targetRps(),
      nodes: currentNodes,
      edges: currentEdges,
    };

    this.snapshots.update((list) => [snap, ...list]);
    this.announce(`Saved snapshot ${snap.name} (score ${snap.score}/100).`);
  }

  restoreSnapshot(snapshotId: string): void {
    const snap = this.snapshots().find((s) => s.id === snapshotId);
    if (!snap) return;

    this.nodes.set(snap.nodes.map((n) => ({ ...n })));
    this.edges.set(snap.edges.map((e) => ({ ...e })));
    this.setCustomRps(snap.targetRps);
    this.selectedNodeId.set(snap.nodes[0]?.id ?? null);
    this.selectedEdgeId.set(null);
    this.snapshotsOpen.set(false);
    this.announce(`Restored snapshot ${snap.name}.`);
  }

  addNode(kind: NodeKind, x?: number, y?: number): ArchNode {
    const meta = this.getPaletteMeta(kind);
    const countOfKind = this.nodes().filter((n) => n.kind === kind).length + 1;
    const offset = (this.nodes().length % 6) * 28;
    const node: ArchNode = {
      id: this.generateId('node'),
      kind,
      label: countOfKind > 1 ? `${meta.label} ${countOfKind}` : meta.label,
      x: Math.round(x ?? 180 + offset),
      y: Math.round(y ?? 140 + offset),
      replicas: meta.defaultReplicas,
      capacityPerReplica: meta.defaultCapacityPerReplica,
      costPerReplica: meta.costPerReplica,
      role: meta.defaultRole,
      notes: meta.defaultNotes,
      cacheHitRatio: kind === 'redis' ? 80 : kind === 'cdn' ? 70 : 0,
      ttlSeconds: kind === 'redis' ? 300 : kind === 'cdn' ? 3600 : 0,
      isFailed: false,
    };

    this.nodes.update((list) => [...list, node]);
    this.selectNode(node.id);
    this.announce(`Added ${node.label} to canvas.`);
    return node;
  }

  moveNode(id: string, x: number, y: number): void {
    const clampedX = Math.max(16, Math.round(x));
    const clampedY = Math.max(16, Math.round(y));
    this.nodes.update((list) =>
      list.map((node) =>
        node.id === id ? { ...node, x: clampedX, y: clampedY } : node,
      ),
    );
  }

  updateNode(
    id: string,
    patch: Partial<
      Pick<
        ArchNode,
        | 'label'
        | 'replicas'
        | 'capacityPerReplica'
        | 'costPerReplica'
        | 'role'
        | 'notes'
        | 'cacheHitRatio'
        | 'ttlSeconds'
        | 'isFailed'
      >
    >,
  ): void {
    this.nodes.update((list) =>
      list.map((node) => {
        if (node.id !== id) return node;
        const nextReplicas =
          patch.replicas !== undefined
            ? Math.max(1, Math.min(64, Math.round(Number(patch.replicas) || 1)))
            : node.replicas;
        const nextCap =
          patch.capacityPerReplica !== undefined
            ? Math.max(100, Math.min(100000, Math.round(Number(patch.capacityPerReplica) || 500)))
            : node.capacityPerReplica;
        const nextCost =
          patch.costPerReplica !== undefined
            ? Math.max(0, Math.min(50000, Math.round(Number(patch.costPerReplica) || 0)))
            : node.costPerReplica;
        const nextCacheHit =
          patch.cacheHitRatio !== undefined
            ? Math.max(0, Math.min(99, Math.round(Number(patch.cacheHitRatio) || 0)))
            : node.cacheHitRatio;
        return {
          ...node,
          ...patch,
          replicas: nextReplicas,
          capacityPerReplica: nextCap,
          costPerReplica: nextCost,
          cacheHitRatio: nextCacheHit,
        };
      }),
    );
  }

  toggleNodeFailure(id: string): void {
    const target = this.nodes().find((n) => n.id === id);
    if (!target) return;
    const nextState = !target.isFailed;
    this.updateNode(id, { isFailed: nextState });
    this.announce(
      nextState
        ? `Chaos injected: ${target.label} marked OFFLINE.`
        : `Recovered: ${target.label} is back ONLINE.`,
    );
  }

  removeNode(id: string): void {
    const target = this.nodes().find((n) => n.id === id);
    this.nodes.update((list) => list.filter((n) => n.id !== id));
    this.edges.update((list) =>
      list.filter((e) => e.sourceId !== id && e.targetId !== id),
    );
    if (this.selectedNodeId() === id) {
      this.selectedNodeId.set(null);
    }
    if (target) {
      this.announce(`Removed ${target.label} and its connected edges.`);
    }
  }

  selectNode(id: string): void {
    this.selectedEdgeId.set(null);
    this.selectedNodeId.set(id);
  }

  selectEdge(id: string): void {
    this.selectedNodeId.set(null);
    this.selectedEdgeId.set(id);
  }

  clearSelection(): void {
    this.selectedNodeId.set(null);
    this.selectedEdgeId.set(null);
  }

  connectNodes(
    sourceId: string,
    targetId: string,
    sourcePort?: PortSide,
    targetPort?: PortSide,
  ): ArchEdge | null {
    if (!sourceId || !targetId || sourceId === targetId) return null;

    const existing = this.edges().find(
      (e) => e.sourceId === sourceId && e.targetId === targetId,
    );
    if (existing) {
      this.selectEdge(existing.id);
      this.announce('Connection already exists; selected existing edge.');
      return existing;
    }

    const sourceNode = this.nodes().find((n) => n.id === sourceId);
    const targetNode = this.nodes().find((n) => n.id === targetId);
    const inferred = this.inferProtocolAndLabel(sourceNode?.kind, targetNode?.kind);

    const edge: ArchEdge = {
      id: this.generateId('edge'),
      sourceId,
      targetId,
      sourcePort,
      targetPort,
      label: inferred.label,
      protocol: inferred.protocol,
    };

    this.edges.update((list) => [...list, edge]);
    this.selectEdge(edge.id);
    this.announce(
      `Connected ${sourceNode?.label ?? 'source'} to ${targetNode?.label ?? 'target'} (${edge.label}).`,
    );
    return edge;
  }

  updateEdge(id: string, patch: Partial<Pick<ArchEdge, 'label' | 'protocol'>>): void {
    this.edges.update((list) =>
      list.map((edge) => (edge.id === id ? { ...edge, ...patch } : edge)),
    );
  }

  setEdgeProtocol(id: string, protocol: EdgeProtocol): void {
    const preset = EDGE_PROTOCOL_OPTIONS.find((p) => p.id === protocol);
    this.updateEdge(id, {
      protocol,
      label: preset?.defaultText ?? 'Sync Call',
    });
  }

  removeEdge(id: string): void {
    this.edges.update((list) => list.filter((e) => e.id !== id));
    if (this.selectedEdgeId() === id) {
      this.selectedEdgeId.set(null);
    }
    this.announce('Removed edge.');
  }

  loadScenario(scenario: SampleScenarioId): void {
    this.activeScenario.set(scenario);
    const nodes = this.buildScenarioNodes(scenario);
    const edges = this.buildScenarioEdges(scenario);
    this.nodes.set(nodes);
    this.edges.set(edges);
    this.selectedNodeId.set(nodes[2]?.id ?? nodes[0]?.id ?? null);
    this.selectedEdgeId.set(null);

    if (scenario === 'ticket-booking') {
      this.setLoadProfile('peak');
    } else if (scenario === 'url-shortener') {
      this.setCustomRps(14000);
    } else {
      this.setCustomRps(9000);
    }

    this.announce(`Loaded ${scenario} sample topology.`);
  }

  clearCanvas(): void {
    this.nodes.set([]);
    this.edges.set([]);
    this.clearSelection();
    this.announce('Cleared canvas.');
  }

  evaluateLocally(): MockEvaluationResult {
    const result = this.computeMockEvaluation();
    this.evaluationResult.set(result);
    this.announce(`Architecture check complete. Score ${result.overallScore} out of 100.`);
    return result;
  }

  closeEvaluation(): void {
    this.evaluationResult.set(null);
  }

  private computeMockEvaluation(): MockEvaluationResult {
    const nodes = this.nodes();
    const edges = this.edges();
    const telem = this.telemetry();

    const hasKind = (kind: NodeKind) => nodes.some((n) => n.kind === kind);
    const connectedIds = new Set<string>();
    for (const e of edges) {
      connectedIds.add(e.sourceId);
      connectedIds.add(e.targetId);
    }

    const orphanNodes = nodes.filter((n) => !connectedIds.has(n.id));
    const spofNodes = nodes.filter((n) => telem.nodeMetrics[n.id]?.isSpof);
    const overloadedNodes = nodes.filter(
      (n) => telem.nodeMetrics[n.id]?.status === 'overloaded',
    );
    const documentedNodes = nodes.filter((n) => n.notes.trim().length >= 12);

    // 1. Core Architecture Coverage (0-25)
    let coverageScore = 0;
    if (hasKind('load-balancer') || hasKind('api-gateway') || hasKind('cdn')) coverageScore += 7;
    if (hasKind('app-server') || hasKind('worker')) coverageScore += 7;
    if (hasKind('sql-db') || hasKind('nosql-db')) coverageScore += 6;
    if (hasKind('redis') || hasKind('message-queue') || hasKind('pub-sub')) coverageScore += 5;

    // 2. Load Test & Throughput Health (0-30)
    let loadScore = 0;
    if (nodes.length > 0) {
      if (telem.errorRatePct === 0 && overloadedNodes.length === 0) {
        loadScore = 30;
      } else if (telem.errorRatePct <= 5) {
        loadScore = 20;
      } else if (telem.errorRatePct <= 25) {
        loadScore = 10;
      } else {
        loadScore = 4;
      }
    }

    // 3. Fault Tolerance & Topology (0-25)
    let resilienceScore = nodes.length === 0 ? 0 : 8;
    if (hasKind('redis')) resilienceScore += 4;
    if (hasKind('message-queue')) resilienceScore += 4;
    if (spofNodes.length === 0 && nodes.length >= 3) resilienceScore += 5;
    if (orphanNodes.length === 0 && edges.length >= Math.max(1, nodes.length - 1)) {
      resilienceScore += 4;
    }
    resilienceScore = Math.min(25, resilienceScore);

    // 4. Configuration & Documentation (0-20)
    const docsScore =
      nodes.length > 0 ? Math.round((documentedNodes.length / nodes.length) * 20) : 0;

    const overallScore = Math.min(
      100,
      coverageScore + loadScore + resilienceScore + docsScore,
    );

    const tier: MockEvaluationResult['tier'] =
      overallScore >= 85
        ? 'Production Ready'
        : overallScore >= 68
          ? 'Strong Foundation'
          : overallScore >= 42
            ? 'Promising Draft'
            : 'Needs Key Components';

    const strengths: string[] = [];
    const gaps: string[] = [];

    if (hasKind('load-balancer') || hasKind('api-gateway')) {
      strengths.push('Ingress tier distributes client requests and terminates TLS/auth.');
    } else {
      gaps.push('Missing a Load Balancer or API Gateway at the ingress boundary.');
    }

    if (telem.errorRatePct === 0 && nodes.length > 0) {
      strengths.push(
        `Handles ${telem.targetRps.toLocaleString()} req/s with 0% dropped traffic (${telem.p95LatencyMs} ms P95).`,
      );
    } else if (nodes.length > 0) {
      gaps.push(
        `Dropping ${telem.droppedRps.toLocaleString()} req/s (${telem.errorRatePct}% error rate) under ${telem.targetRps.toLocaleString()} req/s load.`,
      );
    }

    if (overloadedNodes.length > 0) {
      gaps.push(
        `Overloaded tier(s): ${overloadedNodes.map((n) => `${n.label} (${telem.nodeMetrics[n.id].utilizationPct}%)`).join(', ')}.`,
      );
    }

    if (spofNodes.length > 0) {
      gaps.push(
        `Single point(s) of failure (1 replica): ${spofNodes.map((n) => n.label).join(', ')}.`,
      );
    } else if (nodes.length >= 3) {
      strengths.push('Zero single points of failure — all critical tiers run ≥2 replicas.');
    }

    if (hasKind('redis')) {
      strengths.push('Redis Cache/Lock absorbs hot read traffic and protects SQL DB.');
    } else {
      gaps.push('No Redis Cache/Lock present to offload repeated reads or manage locks.');
    }

    if (orphanNodes.length > 0) {
      gaps.push(`Unconnected nodes: ${orphanNodes.map((n) => n.label).join(', ')}.`);
    }

    return {
      overallScore,
      tier,
      evaluatedAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      summary:
        nodes.length === 0
          ? 'Canvas is empty. Place nodes and connect them before running health checks.'
          : `Analyzed ${nodes.length} nodes & ${edges.length} edges under ${telem.targetRps.toLocaleString()} req/s simulated load.`,
      metrics: [
        {
          label: 'Architecture Coverage',
          score: coverageScore,
          maxScore: 25,
          detail: 'Ingress, compute, persistence & async tiers',
        },
        {
          label: 'Load & Bottlenecks',
          score: loadScore,
          maxScore: 30,
          detail: `${telem.deliveredRps.toLocaleString()} / ${telem.targetRps.toLocaleString()} RPS served`,
        },
        {
          label: 'Fault Tolerance',
          score: resilienceScore,
          maxScore: 25,
          detail: `${spofNodes.length} SPOF(s), ${orphanNodes.length} orphan(s)`,
        },
        {
          label: 'Config & Notes',
          score: docsScore,
          maxScore: 20,
          detail: `${documentedNodes.length}/${nodes.length} nodes documented`,
        },
      ],
      strengths,
      gaps,
    };
  }

  private buildScenarioNodes(scenario: SampleScenarioId): ArchNode[] {
    return this.buildRawScenarioNodes(scenario).map((node) => ({
      ...node,
      costPerReplica: this.getPaletteMeta(node.kind).costPerReplica,
    }));
  }

  private buildRawScenarioNodes(
    scenario: SampleScenarioId,
  ): Omit<ArchNode, 'costPerReplica'>[] {
    if (scenario === 'url-shortener') {
      return [
        {
          id: 'us-cli',
          kind: 'client',
          label: 'Client / Edge',
          x: 40,
          y: 190,
          replicas: 1,
          capacityPerReplica: 50000,
          role: 'Web & Mobile Traffic',
          notes: '100:1 read-heavy redirect traffic.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'us-gw',
          kind: 'api-gateway',
          label: 'API Gateway',
          x: 460,
          y: 190,
          replicas: 2,
          capacityPerReplica: 9000,
          role: 'Rate Limiting + Auth',
          notes: 'Per-IP rate limits for short-link creation.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'us-app',
          kind: 'app-server',
          label: 'Redirect & Write API',
          x: 890,
          y: 190,
          replicas: 4,
          capacityPerReplica: 4000,
          role: 'Stateless API Service',
          notes: 'Base62 key generation and 302 redirect lookup.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'us-rds',
          kind: 'redis',
          label: 'Redis Hot URL Cache',
          x: 1330,
          y: 75,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Cache-Aside + TTL',
          notes: '90% cache hit ratio on popular short URLs.',
          cacheHitRatio: 90,
          ttlSeconds: 3600,
          isFailed: false,
        },
        {
          id: 'us-sql',
          kind: 'sql-db',
          label: 'SQL Mapping Store',
          x: 1330,
          y: 300,
          replicas: 3,
          capacityPerReplica: 2500,
          role: 'Sharded Cluster (By Key)',
          notes: 'Sharded by short_code hash; read replicas serve cache misses.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
      ];
    }

    if (scenario === 'realtime-chat') {
      return [
        {
          id: 'rc-cli',
          kind: 'client',
          label: 'WebSocket Clients',
          x: 40,
          y: 190,
          replicas: 1,
          capacityPerReplica: 50000,
          role: 'WebSocket Clients',
          notes: 'Persistent bi-directional chat connections.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'rc-lb',
          kind: 'load-balancer',
          label: 'L4 Load Balancer',
          x: 460,
          y: 190,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'L4 Least Connections',
          notes: 'Sticky WebSocket upgrade routing.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'rc-app',
          kind: 'app-server',
          label: 'Chat Gateway Pods',
          x: 890,
          y: 190,
          replicas: 4,
          capacityPerReplica: 3000,
          role: 'Stateless API Service',
          notes: 'Maintains active socket fan-out sessions.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'rc-mq',
          kind: 'message-queue',
          label: 'Kafka Fan-Out Bus',
          x: 1330,
          y: 65,
          replicas: 3,
          capacityPerReplica: 12000,
          role: 'Fan-Out Pub/Sub',
          notes: 'Ordered partition per channel_id.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'rc-rds',
          kind: 'redis',
          label: 'Presence & Session Cache',
          x: 1330,
          y: 225,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Cache-Aside + TTL',
          notes: 'Online status & last-seen heartbeat keys.',
          cacheHitRatio: 85,
          ttlSeconds: 60,
          isFailed: false,
        },
        {
          id: 'rc-sql',
          kind: 'sql-db',
          label: 'Message History DB',
          x: 1330,
          y: 385,
          replicas: 2,
          capacityPerReplica: 2500,
          role: 'Sharded Cluster (By Key)',
          notes: 'Partitioned by channel_id + message_ts.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
      ];
    }

    // Default: High-Concurrency Ticket Booking
    return [
      {
        id: 'tb-cli',
        kind: 'client',
        label: 'Client / Web & App',
        x: 36,
        y: 185,
        replicas: 1,
        capacityPerReplica: 50000,
        role: 'Web & Mobile Traffic',
        notes: 'Generates high-concurrency ticket browse & checkout bursts.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
      {
        id: 'tb-lb',
        kind: 'load-balancer',
        label: 'Load Balancer',
        x: 460,
        y: 195,
        replicas: 2,
        capacityPerReplica: 12000,
        role: 'L7 Round-Robin + Health Checks',
        notes: 'TLS termination and health-checked routing to API pods.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
      {
        id: 'tb-app',
        kind: 'app-server',
        label: 'Booking API Service',
        x: 890,
        y: 80,
        replicas: 3,
        capacityPerReplica: 2500,
        role: 'Booking / Checkout Service',
        notes: 'Stateless API handling seat search, hold, and payment.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
      {
        id: 'tb-app-2',
        kind: 'app-server',
        label: 'Catalog Read Pods',
        x: 890,
        y: 315,
        replicas: 2,
        capacityPerReplica: 2500,
        role: 'Stateless API Service',
        notes: 'Serves event seating maps and availability.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
      {
        id: 'tb-rds',
        kind: 'redis',
        label: 'Redis Seat Lock & Cache',
        x: 1330,
        y: 50,
        replicas: 2,
        capacityPerReplica: 15000,
        role: 'Distributed Seat Lock (TTL)',
        notes: '5-min TTL seat hold prevents double-booking under spikes.',
        cacheHitRatio: 82,
        ttlSeconds: 300,
        isFailed: false,
      },
      {
        id: 'tb-mq',
        kind: 'message-queue',
        label: 'Order Events Queue',
        x: 1330,
        y: 225,
        replicas: 3,
        capacityPerReplica: 10000,
        role: 'Partitioned Topic + DLQ',
        notes: 'Decouples ticket PDF generation and email confirmation.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
      {
        id: 'tb-sql',
        kind: 'sql-db',
        label: 'Orders & Seats SQL DB',
        x: 1330,
        y: 400,
        replicas: 2,
        capacityPerReplica: 1800,
        role: 'Primary + Read Replica',
        notes: 'ACID order ledger with optimistic version check on seat status.',
        cacheHitRatio: 0,
        ttlSeconds: 0,
        isFailed: false,
      },
    ];
  }

  private buildScenarioEdges(scenario: SampleScenarioId): ArchEdge[] {
    if (scenario === 'url-shortener') {
      return [
        {
          id: 'us-e1',
          sourceId: 'us-cli',
          targetId: 'us-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'HTTPS / REST',
          protocol: 'sync-http',
        },
        {
          id: 'us-e2',
          sourceId: 'us-gw',
          targetId: 'us-app',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'HTTPS / REST',
          protocol: 'sync-http',
        },
        {
          id: 'us-e3',
          sourceId: 'us-app',
          targetId: 'us-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Cache Lookup',
          protocol: 'cache',
        },
        {
          id: 'us-e4',
          sourceId: 'us-app',
          targetId: 'us-sql',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'SQL Read/Write',
          protocol: 'db-rw',
        },
      ];
    }

    if (scenario === 'realtime-chat') {
      return [
        {
          id: 'rc-e1',
          sourceId: 'rc-cli',
          targetId: 'rc-lb',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'WSS Stream',
          protocol: 'sync-http',
        },
        {
          id: 'rc-e2',
          sourceId: 'rc-lb',
          targetId: 'rc-app',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'WebSocket',
          protocol: 'sync-http',
        },
        {
          id: 'rc-e3',
          sourceId: 'rc-app',
          targetId: 'rc-mq',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Async Event',
          protocol: 'async-queue',
        },
        {
          id: 'rc-e4',
          sourceId: 'rc-app',
          targetId: 'rc-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Presence Cache',
          protocol: 'cache',
        },
        {
          id: 'rc-e5',
          sourceId: 'rc-app',
          targetId: 'rc-sql',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Persist Msg',
          protocol: 'db-rw',
        },
      ];
    }

    return [
      {
        id: 'tb-e1',
        sourceId: 'tb-cli',
        targetId: 'tb-lb',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'HTTPS / REST',
        protocol: 'sync-http',
      },
      {
        id: 'tb-e2',
        sourceId: 'tb-lb',
        targetId: 'tb-app',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Checkout Route',
        protocol: 'sync-http',
      },
      {
        id: 'tb-e3',
        sourceId: 'tb-lb',
        targetId: 'tb-app-2',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Browse Route',
        protocol: 'sync-http',
      },
      {
        id: 'tb-e4',
        sourceId: 'tb-app',
        targetId: 'tb-rds',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Acquire Lock',
        protocol: 'lock',
      },
      {
        id: 'tb-e5',
        sourceId: 'tb-app',
        targetId: 'tb-mq',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Async Event',
        protocol: 'async-queue',
      },
      {
        id: 'tb-e6',
        sourceId: 'tb-app',
        targetId: 'tb-sql',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'SQL Read/Write',
        protocol: 'db-rw',
      },
      {
        id: 'tb-e7',
        sourceId: 'tb-app-2',
        targetId: 'tb-rds',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Cache Lookup',
        protocol: 'cache',
      },
      {
        id: 'tb-e8',
        sourceId: 'tb-app-2',
        targetId: 'tb-sql',
        sourcePort: 'right',
        targetPort: 'left',
        label: 'Replica Read',
        protocol: 'db-rw',
      },
    ];
  }

  private inferProtocolAndLabel(
    sourceKind?: NodeKind,
    targetKind?: NodeKind,
  ): { protocol: EdgeProtocol; label: string } {
    if (targetKind === 'redis' || targetKind === 'cdn') {
      return { protocol: 'cache', label: 'Cache Lookup' };
    }
    if (targetKind === 'message-queue' || targetKind === 'pub-sub') {
      return { protocol: 'async-queue', label: 'Async Event' };
    }
    if (targetKind === 'worker' || targetKind === 'notification') {
      return { protocol: 'async-queue', label: 'Dispatch Job' };
    }
    if (
      targetKind === 'sql-db' ||
      targetKind === 'nosql-db' ||
      targetKind === 'object-storage' ||
      targetKind === 'search-index'
    ) {
      return sourceKind === targetKind
        ? { protocol: 'replication', label: 'Replication' }
        : { protocol: 'db-rw', label: 'Read / Write' };
    }
    return { protocol: 'sync-http', label: 'HTTPS / REST' };
  }

  private generateId(prefix: string): string {
    this.nextIdCounter += 1;
    return `${prefix}-${this.nextIdCounter}`;
  }

  private announce(message: string): void {
    this.liveAnnouncement.set('');
    queueMicrotask(() => {
      this.liveAnnouncement.set(message);
    });
  }
}
