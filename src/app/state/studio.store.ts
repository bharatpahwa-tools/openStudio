import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AnalyticsService } from '../services/analytics.service';
import { NodeGuide, getNodeGuide } from '../models/node-guides.data';
import {
  ApiAuth,
  ApiEndpoint,
  ApiMethod,
  ArchEdge,
  ArchNode,
  ArchZone,
  ArchitectureSnapshot,
  ZONE_PRESETS,
  ZoneTone,
  CLOUD_SERVICE_PRESETS,
  CapacityInputs,
  CloudServicePreset,
  DataEntity,
  EDGE_PROTOCOL_OPTIONS,
  EdgeCondition,
  EdgeProtocol,
  EntityField,
  EntityRelation,
  EntityRelationKind,
  edgeConditionLabel,
  InfraCostConfig,
  LOAD_PROFILE_RPS,
  LoadProfile,
  LoadSweepPoint,
  MAX_AMPLIFICATION_PERCENT,
  MockEvaluationResult,
  TelemetryHistorySample,
  normalizeEdgeMultiplier,
  normalizeInjectedLatency,
  NodeFlowFieldKey,
  NodeFlowValues,
  NodeKind,
  PALETTE_CATALOG,
  PaletteItem,
  PersistedStudioSessions,
  PortSide,
  ProjectBranding,
  RequestTraceResult,
  RoundChecklistItem,
  RoundRequirementType,
  SampleScenarioId,
  SavedProjectFile,
  StudioSession,
  StudioSessionWorkspace,
  resolveCloudServicePreset,
  resolveNodeFlow as resolveNodeFlowDefaults,
} from '../models/architecture.models';
import {
  buildLoadSweepSteps,
  calculateCapacityEstimates,
  calculateInfraCostBreakdown,
  computeLoadSweepCurve,
  simulateSystemTelemetry,
  traceSingleRequest,
} from './simulation.engine';

const STORAGE_KEY = 'sysdesign_open_studio_v1';
const SESSIONS_STORAGE_KEY = 'sysdesign_open_studio_v2';

function cloneApiEndpoint(endpoint: ApiEndpoint): ApiEndpoint {
  return { ...endpoint };
}

function cloneDataEntity(entity: DataEntity): DataEntity {
  return {
    ...entity,
    fields: entity.fields.map((field) => ({ ...field })),
    relations: entity.relations.map((relation) => ({ ...relation })),
  };
}

function seedApi(
  id: string,
  method: ApiMethod,
  path: string,
  name: string,
  serviceId: string | null,
  auth: ApiAuth,
  summary: string,
  request: string,
  response: string,
  errors: string,
): ApiEndpoint {
  return { id, method, path, name, serviceId, auth, summary, request, response, errors };
}

function seedField(
  id: string,
  name: string,
  type: string,
  isPrimaryKey = false,
  isNullable = false,
): EntityField {
  return { id, name, type, isPrimaryKey, isNullable };
}

function seedRelation(
  id: string,
  targetEntityId: string,
  kind: EntityRelationKind,
  label: string,
): EntityRelation {
  return { id, targetEntityId, kind, label };
}

function isLegacyDefaultRequirement(item: RoundChecklistItem): boolean {
  return /^req-[1-6]$/.test(item.id);
}

@Injectable({ providedIn: 'root' })
export class StudioStore {
  private readonly router = inject(Router, { optional: true });
  private readonly analytics = inject(AnalyticsService, { optional: true });
  private nextIdCounter = 200;

  readonly activeView = signal<'landing' | 'studio'>('landing');
  readonly activeScenario = signal<SampleScenarioId>('ticket-booking');
  readonly nodes = signal<ArchNode[]>(this.buildScenarioNodes('ticket-booking'));
  readonly edges = signal<ArchEdge[]>(this.buildScenarioEdges('ticket-booking'));
  readonly zones = signal<ArchZone[]>([]);

  // Multi-session workspace support
  readonly sessions = signal<StudioSession[]>([]);
  readonly activeSessionId = signal<string>('');
  readonly activeSession = computed(
    () => this.sessions().find((s) => s.id === this.activeSessionId()) ?? null,
  );
  readonly sessionCount = computed(() => this.sessions().length);

  readonly branding = signal<ProjectBranding>(this.buildDefaultBranding());

  private readonly pastHistory = signal<
    { nodes: ArchNode[]; edges: ArchEdge[]; zones: ArchZone[] }[]
  >([]);
  private readonly futureHistory = signal<
    { nodes: ArchNode[]; edges: ArchEdge[]; zones: ArchZone[] }[]
  >([]);
  readonly canUndo = computed(() => this.pastHistory().length > 0);
  readonly canRedo = computed(() => this.futureHistory().length > 0);

  readonly selectedNodeId = signal<string | null>('tb-app');
  readonly selectedNodeIds = signal<string[]>(['tb-app']);
  readonly selectedEdgeId = signal<string | null>(null);
  readonly selectedZoneId = signal<string | null>(null);

  // Load & traffic simulation state
  readonly loadProfile = signal<LoadProfile>('peak');
  readonly customRps = signal<number>(7500);
  readonly isSimulationRunning = signal<boolean>(true);

  // Single request trace state
  readonly requestTrace = signal<RequestTraceResult | null>(null);
  readonly requestTraceOpen = signal<boolean>(false);
  readonly requestTraceStep = signal<number>(0);
  readonly requestTracePlaying = signal<boolean>(false);
  readonly requestTraceOverrides = signal<Record<string, string>>({});
  readonly requestTraceHasOverrides = computed(
    () => Object.keys(this.requestTraceOverrides()).length > 0,
  );
  private requestTraceTimerHandle: ReturnType<typeof setInterval> | null = null;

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
  readonly apiEndpoints = signal<ApiEndpoint[]>(this.buildScenarioApiEndpoints('ticket-booking'));
  readonly dataEntities = signal<DataEntity[]>(this.buildScenarioDataEntities('ticket-booking'));
  readonly apiEndpointCount = computed(() => this.apiEndpoints().length);
  readonly dataEntityCount = computed(() => this.dataEntities().length);
  readonly backendDesignOpen = signal<boolean>(false);

  readonly snapshots = signal<ArchitectureSnapshot[]>([]);
  readonly snapshotsOpen = signal<boolean>(false);
  readonly exportDrawerOpen = signal<boolean>(false);
  readonly costDrawerOpen = signal<boolean>(false);
  readonly chartsDrawerOpen = signal<boolean>(false);
  readonly learnMoreKind = signal<NodeKind | null>(null);
  readonly learnMoreNodeId = signal<string | null>(null);
  readonly learnMoreTab = signal<'components' | 'glossary'>('components');
  readonly commandPaletteOpen = signal<boolean>(false);
  readonly telemetryHistory = signal<TelemetryHistorySample[]>([]);
  readonly activeChaosCount = computed(
    () =>
      this.nodes().filter((n) => n.isFailed || normalizeInjectedLatency(n.injectedLatencyMs) > 0)
        .length + this.edges().filter((e) => e.isCut).length,
  );
  private historySeqCounter = 1;
  readonly costConfig = signal<InfraCostConfig>({
    architectureProfile: 'cloud-managed',
    azMode: 'multi-az',
    egressRatePerTbUsd: 90,
    monthlyEgressTb: 4,
  });
  readonly evaluationResult = signal<MockEvaluationResult | null>(null);
  readonly liveAnnouncement = signal<string>('');

  // Per-view theme defaults: Light editorial theme on Landing Page and Canvas Studio
  readonly landingTheme = signal<'light' | 'dark'>('light');
  readonly studioTheme = signal<'light' | 'dark'>('light');
  readonly theme = computed<'light' | 'dark'>(() =>
    this.activeView() === 'landing' ? this.landingTheme() : this.studioTheme(),
  );
  readonly leftPanelOpen = signal<boolean>(true);
  readonly rightPanelOpen = signal<boolean>(true);
  readonly topBarOpen = signal<boolean>(true);
  readonly telemetryBarOpen = signal<boolean>(true);

  // Toggleable System Design Round Simulator state (Zero AI)
  readonly roundModeOpen = signal<boolean>(false);
  readonly requirementsOpen = signal<boolean>(false);
  readonly roundDurationMinutes = signal<30 | 45 | 60>(45);
  readonly roundRemainingSeconds = signal<number>(45 * 60);
  readonly roundTimerRunning = signal<boolean>(false);
  readonly roundActivePhase = signal<number>(0);
  readonly roundChecklist = signal<RoundChecklistItem[]>([]);
  private roundTimerHandle: ReturnType<typeof setInterval> | null = null;

  readonly roundFormattedTime = computed(() => {
    const total = Math.max(0, this.roundRemainingSeconds());
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  });

  readonly roundReadiness = computed(() => {
    const items = this.roundChecklist();
    const checked = items.filter((i) => i.checked).length;
    const total = items.length;
    return {
      checked,
      total,
      pct: total > 0 ? Math.round((checked / total) * 100) : 0,
    };
  });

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

  readonly capacityEstimates = computed(() => calculateCapacityEstimates(this.capacityInputs()));

  readonly costBreakdown = computed(() =>
    calculateInfraCostBreakdown(this.nodes(), this.costConfig(), this.targetRps()),
  );

  readonly loadSweepCurve = computed<LoadSweepPoint[]>(() =>
    computeLoadSweepCurve(this.nodes(), this.edges(), buildLoadSweepSteps(this.targetRps())),
  );

  readonly selectedNode = computed(() => {
    const id = this.selectedNodeId();
    return id ? (this.nodes().find((n) => n.id === id) ?? null) : null;
  });

  readonly selectedNodes = computed(() => {
    const ids = new Set(this.selectedNodeIds());
    if (ids.size === 0) return [];
    return this.nodes().filter((n) => ids.has(n.id));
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

  readonly selectedZone = computed(() => {
    const id = this.selectedZoneId();
    return id ? (this.zones().find((z) => z.id === id) ?? null) : null;
  });

  readonly requestTraceCurrentHop = computed(() => {
    const trace = this.requestTrace();
    if (!trace) return null;
    return trace.hops[this.requestTraceStep()] ?? null;
  });

  readonly requestTraceBranchOptions = computed(() => {
    const hop = this.requestTraceCurrentHop();
    if (!hop) return [];
    const nodeMap = new Map(this.nodes().map((node) => [node.id, node]));
    const overrides = this.requestTraceOverrides();
    return this.edges()
      .filter((edge) => edge.sourceId === hop.nodeId && nodeMap.has(edge.targetId))
      .map((edge) => {
        const target = nodeMap.get(edge.targetId)!;
        const condition =
          edge.condition && edge.condition !== 'always' ? edgeConditionLabel(edge.condition) : '';
        return {
          edgeId: edge.id,
          label: condition || edge.label || 'Forward',
          targetLabel: target.label,
          forced: overrides[hop.nodeId] === edge.id,
        };
      });
  });

  readonly totalReplicas = computed(() =>
    this.nodes().reduce((sum, node) => sum + Math.max(1, node.replicas), 0),
  );

  resolveNodeFlow(node: ArchNode): NodeFlowValues {
    const hasStorageTargets = this.edges().some((edge) => {
      if (edge.sourceId !== node.id) return false;
      const targetKind = this.nodes().find((item) => item.id === edge.targetId)?.kind;
      return (
        targetKind === 'sql-db' ||
        targetKind === 'nosql-db' ||
        targetKind === 'object-storage' ||
        targetKind === 'search-index' ||
        targetKind === 'vector-db'
      );
    });
    return resolveNodeFlowDefaults(node, hasStorageTargets);
  }

  constructor() {
    this.bootstrapSessions();
    this.hydrateFromUrlHash();
    this.applyDocumentTheme(this.theme());

    effect(() => {
      this.applyDocumentTheme(this.theme());
    });

    effect(() => {
      const sample = this.telemetry();
      untracked(() => {
        const last = this.telemetryHistory().at(-1);
        if (
          last &&
          last.targetRps === sample.targetRps &&
          last.deliveredRps === sample.deliveredRps &&
          last.droppedRps === sample.droppedRps &&
          last.p95LatencyMs === sample.p95LatencyMs
        ) {
          return;
        }
        const entry: TelemetryHistorySample = {
          seq: this.historySeqCounter++,
          targetRps: sample.targetRps,
          deliveredRps: sample.deliveredRps,
          droppedRps: sample.droppedRps,
          p95LatencyMs: sample.p95LatencyMs,
          errorRatePct: sample.errorRatePct,
        };
        this.telemetryHistory.update((list) => [...list.slice(-19), entry]);
      });
    });

    effect(() => {
      const activeId = this.activeSessionId();
      const workspace = this.captureWorkspace();
      if (!activeId) return;

      untracked(() => {
        this.writeWorkspaceToSession(activeId, workspace);
        this.persistSessionsToStorage();
      });
    });
  }

  createSession(name?: string): StudioSession {
    this.saveActiveWorkspace();
    const now = new Date().toISOString();
    const session: StudioSession = {
      id: this.generateSessionId(),
      name: this.uniqueSessionName(name?.trim() || this.nextSessionName()),
      createdAt: now,
      updatedAt: now,
      scenario: this.activeScenario(),
      loadProfile: 'peak',
      customRps: LOAD_PROFILE_RPS.peak,
      branding: {
        ...this.buildDefaultBranding(),
        projectTitle: 'Untitled Architecture',
      },
      costConfig: { ...this.costConfig() },
      capacityInputs: { ...this.capacityInputs() },
      roundChecklist: [],
      apiEndpoints: [],
      dataEntities: [],
      snapshots: [],
      nodes: [],
      edges: [],
      selectedNodeId: null,
      selectedEdgeId: null,
    };

    this.sessions.update((list) => [...list, session]);
    this.applyWorkspace(session);
    this.activeSessionId.set(session.id);
    this.persistSessionsToStorage();
    this.analytics?.track('create_session', { totalSessions: this.sessions().length });
    this.announce(`Created new session “${session.name}”.`);
    return session;
  }

  switchSession(sessionId: string): void {
    if (!sessionId || sessionId === this.activeSessionId()) return;
    const target = this.sessions().find((s) => s.id === sessionId);
    if (!target) return;

    this.saveActiveWorkspace();
    const refreshed = this.sessions().find((s) => s.id === sessionId) ?? target;
    this.applyWorkspace(refreshed);
    this.activeSessionId.set(refreshed.id);
    this.persistSessionsToStorage();
    this.announce(`Switched to session “${refreshed.name}”.`);
  }

  duplicateSession(sessionId?: string): StudioSession | null {
    const sourceId = sessionId ?? this.activeSessionId();
    this.saveActiveWorkspace();
    const source = this.sessions().find((s) => s.id === sourceId);
    if (!source) return null;

    const now = new Date().toISOString();
    const copy: StudioSession = {
      ...this.cloneSession(source),
      id: this.generateSessionId(),
      name: this.uniqueSessionName(`${source.name} Copy`),
      createdAt: now,
      updatedAt: now,
    };

    this.sessions.update((list) => [...list, copy]);
    this.applyWorkspace(copy);
    this.activeSessionId.set(copy.id);
    this.persistSessionsToStorage();
    this.announce(`Duplicated session as “${copy.name}”.`);
    return copy;
  }

  renameSession(sessionId: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const target = this.sessions().find((s) => s.id === sessionId);
    if (!target || target.name === trimmed) return;

    const unique = this.uniqueSessionName(trimmed, sessionId);
    this.sessions.update((list) =>
      list.map((s) =>
        s.id === sessionId ? { ...s, name: unique, updatedAt: new Date().toISOString() } : s,
      ),
    );
    this.persistSessionsToStorage();
    this.announce(`Renamed session to “${unique}”.`);
  }

  deleteSession(sessionId: string): void {
    const target = this.sessions().find((s) => s.id === sessionId);
    if (!target) return;

    const wasActive = sessionId === this.activeSessionId();
    if (!wasActive) {
      this.saveActiveWorkspace();
    }

    const remaining = this.sessions().filter((s) => s.id !== sessionId);
    if (remaining.length === 0) {
      const fallback = this.createBlankSession('Session 1');
      this.sessions.set([fallback]);
      this.applyWorkspace(fallback);
      this.activeSessionId.set(fallback.id);
    } else {
      this.sessions.set(remaining);
      if (wasActive) {
        const next = remaining[0];
        this.applyWorkspace(next);
        this.activeSessionId.set(next.id);
      }
    }

    this.persistSessionsToStorage();
    this.announce(`Closed session “${target.name}”.`);
  }

  private nextSessionName(): string {
    return `Session ${this.sessions().length + 1}`;
  }

  private uniqueSessionName(name: string, ignoreId?: string): string {
    const base = name.trim() || 'Session';
    const taken = new Set(
      this.sessions()
        .filter((s) => s.id !== ignoreId)
        .map((s) => s.name.toLowerCase()),
    );
    if (!taken.has(base.toLowerCase())) return base;
    let counter = 2;
    while (taken.has(`${base} ${counter}`.toLowerCase())) counter += 1;
    return `${base} ${counter}`;
  }

  private generateSessionId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `session-${crypto.randomUUID()}`;
    }
    return `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  private buildDefaultBranding(): ProjectBranding {
    return {
      projectTitle: 'High-Concurrency Ticket Booking Architecture',
      companyName: 'scalecanvas Enterprise Systems',
      author: 'Bharat Pahwa',
      clientName: '',
      slaTarget: '99.99% Availability · < 100ms P95',
      summary:
        'Distributed booking architecture using L7 load balancing, stateless compute pods, short-TTL Redis seat locks, async event buffering, and ACID SQL persistence.',
      adrNotes: '',
      watermarkText: 'CONFIDENTIAL',
      includeCostingInReport: true,
      logoDataUrl: null,
    };
  }

  private createBlankSession(name: string): StudioSession {
    const now = new Date().toISOString();
    return {
      id: this.generateSessionId(),
      name,
      createdAt: now,
      updatedAt: now,
      scenario: this.activeScenario(),
      loadProfile: 'peak',
      customRps: LOAD_PROFILE_RPS.peak,
      branding: { ...this.buildDefaultBranding(), projectTitle: 'Untitled Architecture' },
      costConfig: { ...this.costConfig() },
      capacityInputs: { ...this.capacityInputs() },
      roundChecklist: [],
      apiEndpoints: [],
      dataEntities: [],
      snapshots: [],
      nodes: [],
      edges: [],
      zones: [],
      selectedNodeId: null,
      selectedEdgeId: null,
    };
  }

  private cloneSession(session: StudioSession): StudioSession {
    return {
      ...session,
      branding: { ...session.branding },
      costConfig: { ...session.costConfig },
      capacityInputs: { ...session.capacityInputs },
      roundChecklist: session.roundChecklist.map((item) => ({ ...item })),
      apiEndpoints: (session.apiEndpoints ?? []).map(cloneApiEndpoint),
      dataEntities: (session.dataEntities ?? []).map(cloneDataEntity),
      snapshots: session.snapshots.map((snap) => ({
        ...snap,
        nodes: snap.nodes.map((n) => ({ ...n })),
        edges: snap.edges.map((e) => ({ ...e })),
      })),
      nodes: session.nodes.map((n) => ({ ...n })),
      edges: session.edges.map((e) => ({ ...e })),
      zones: (session.zones ?? []).map((z) => ({ ...z })),
    };
  }

  private captureWorkspace(): StudioSessionWorkspace {
    return {
      scenario: this.activeScenario(),
      loadProfile: this.loadProfile(),
      customRps: this.customRps(),
      branding: { ...this.branding() },
      costConfig: { ...this.costConfig() },
      capacityInputs: { ...this.capacityInputs() },
      roundChecklist: this.roundChecklist().map((item) => ({ ...item })),
      apiEndpoints: this.apiEndpoints().map(cloneApiEndpoint),
      dataEntities: this.dataEntities().map(cloneDataEntity),
      snapshots: this.snapshots().map((snap) => ({
        ...snap,
        nodes: snap.nodes.map((n) => ({ ...n })),
        edges: snap.edges.map((e) => ({ ...e })),
      })),
      nodes: this.nodes().map((n) => ({ ...n })),
      edges: this.edges().map((e) => ({ ...e })),
      zones: this.zones().map((z) => ({ ...z })),
      selectedNodeId: this.selectedNodeId(),
      selectedEdgeId: this.selectedEdgeId(),
    };
  }

  private applyWorkspace(workspace: StudioSessionWorkspace): void {
    this.stopRequestTrace();
    this.activeScenario.set(workspace.scenario);
    this.loadProfile.set(workspace.loadProfile);
    this.customRps.set(workspace.customRps);
    this.branding.set({ ...workspace.branding });
    this.costConfig.set({ ...workspace.costConfig });
    this.capacityInputs.set({ ...workspace.capacityInputs });
    this.roundChecklist.set(workspace.roundChecklist.map((item) => ({ ...item })));
    this.apiEndpoints.set((workspace.apiEndpoints ?? []).map(cloneApiEndpoint));
    this.dataEntities.set((workspace.dataEntities ?? []).map(cloneDataEntity));
    this.snapshots.set(
      workspace.snapshots.map((snap) => ({
        ...snap,
        nodes: snap.nodes.map((n) => ({ ...n })),
        edges: snap.edges.map((e) => ({ ...e })),
      })),
    );
    this.nodes.set(workspace.nodes.map((n) => ({ ...n })));
    this.edges.set(workspace.edges.map((e) => ({ ...e })));
    this.zones.set((workspace.zones ?? []).map((z) => ({ ...z })));
    this.selectedNodeId.set(workspace.selectedNodeId);
    this.selectedNodeIds.set(workspace.selectedNodeId ? [workspace.selectedNodeId] : []);
    this.selectedEdgeId.set(workspace.selectedEdgeId);
    this.selectedZoneId.set(null);
    this.pastHistory.set([]);
    this.futureHistory.set([]);
  }

  private saveActiveWorkspace(): void {
    const activeId = this.activeSessionId();
    if (!activeId) return;
    this.writeWorkspaceToSession(activeId, this.captureWorkspace());
    this.persistSessionsToStorage();
  }

  private writeWorkspaceToSession(sessionId: string, workspace: StudioSessionWorkspace): void {
    this.sessions.update((list) =>
      list.map((session) =>
        session.id === sessionId
          ? { ...session, ...workspace, updatedAt: new Date().toISOString() }
          : session,
      ),
    );
  }

  private bootstrapSessions(): void {
    if (this.hydrateSessionsFromStorage()) return;

    const migrated = this.buildSessionFromLegacyStorage();
    const initial =
      migrated ??
      ({
        ...this.createBlankSession('Session 1'),
        scenario: 'ticket-booking',
        loadProfile: 'peak',
        customRps: LOAD_PROFILE_RPS.peak,
        branding: this.buildDefaultBranding(),
        nodes: this.buildScenarioNodes('ticket-booking'),
        edges: this.buildScenarioEdges('ticket-booking'),
        roundChecklist: [],
        apiEndpoints: this.buildScenarioApiEndpoints('ticket-booking'),
        dataEntities: this.buildScenarioDataEntities('ticket-booking'),
        selectedNodeId: 'tb-app',
      } satisfies StudioSession);

    this.sessions.set([initial]);
    this.applyWorkspace(initial);
    this.activeSessionId.set(initial.id);
    this.persistSessionsToStorage();
  }

  private hydrateSessionsFromStorage(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Partial<PersistedStudioSessions>;
      if (!Array.isArray(parsed.sessions) || parsed.sessions.length === 0) return false;

      const sessions = parsed.sessions.map((session) => this.normalizeSession(session));
      const active = sessions.find((s) => s.id === parsed.activeSessionId) ?? sessions[0];

      this.sessions.set(sessions);
      this.applyWorkspace(active);
      this.activeSessionId.set(active.id);
      return true;
    } catch {
      return false;
    }
  }

  private buildSessionFromLegacyStorage(): StudioSession | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SavedProjectFile>;
      if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null;

      const now = new Date().toISOString();
      const branding = parsed.branding
        ? { ...this.buildDefaultBranding(), ...parsed.branding }
        : this.buildDefaultBranding();
      return {
        id: this.generateSessionId(),
        name: branding.projectTitle?.trim() || 'Imported Session',
        createdAt: parsed.savedAt || now,
        updatedAt: now,
        scenario: 'ticket-booking',
        loadProfile: 'custom',
        customRps:
          typeof parsed.targetRps === 'number' && parsed.targetRps > 0
            ? parsed.targetRps
            : LOAD_PROFILE_RPS.peak,
        branding,
        costConfig: parsed.costConfig
          ? { ...this.costConfig(), ...parsed.costConfig }
          : { ...this.costConfig() },
        capacityInputs: { ...this.capacityInputs() },
        roundChecklist: Array.isArray(parsed.roundChecklist)
          ? parsed.roundChecklist.filter((item) => !isLegacyDefaultRequirement(item))
          : [],
        apiEndpoints: Array.isArray(parsed.apiEndpoints) ? parsed.apiEndpoints : [],
        dataEntities: Array.isArray(parsed.dataEntities) ? parsed.dataEntities : [],
        snapshots: [],
        nodes: parsed.nodes,
        edges: parsed.edges,
        selectedNodeId: parsed.nodes[0]?.id ?? null,
        selectedEdgeId: null,
      };
    } catch {
      return null;
    }
  }

  private normalizeSession(session: StudioSession): StudioSession {
    const now = new Date().toISOString();
    return {
      ...this.createBlankSession(session.name || 'Session'),
      ...session,
      branding: { ...this.buildDefaultBranding(), ...(session.branding ?? {}) },
      costConfig: { ...this.costConfig(), ...(session.costConfig ?? {}) },
      capacityInputs: { ...this.capacityInputs(), ...(session.capacityInputs ?? {}) },
      roundChecklist: Array.isArray(session.roundChecklist)
        ? session.roundChecklist.filter((item) => !isLegacyDefaultRequirement(item))
        : [],
      apiEndpoints: Array.isArray(session.apiEndpoints) ? session.apiEndpoints : [],
      dataEntities: Array.isArray(session.dataEntities) ? session.dataEntities : [],
      snapshots: Array.isArray(session.snapshots) ? session.snapshots : [],
      nodes: Array.isArray(session.nodes) ? session.nodes : [],
      edges: Array.isArray(session.edges) ? session.edges : [],
      zones: Array.isArray(session.zones) ? session.zones : [],
      createdAt: session.createdAt || now,
      updatedAt: session.updatedAt || now,
      selectedNodeId: session.selectedNodeId ?? null,
      selectedEdgeId: session.selectedEdgeId ?? null,
    };
  }

  private persistSessionsToStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const payload: PersistedStudioSessions = {
        version: 2,
        activeSessionId: this.activeSessionId(),
        sessions: this.sessions(),
      };
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(payload));
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore quota/private-mode storage errors
    }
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
      roundChecklist: this.roundChecklist(),
      apiEndpoints: this.apiEndpoints(),
      dataEntities: this.dataEntities(),
      nodes: this.nodes(),
      edges: this.edges(),
      zones: this.zones(),
    };
    return JSON.stringify(file, null, 2);
  }

  async importProjectFile(file: File): Promise<boolean> {
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                typeof reader.result === 'string'
                  ? resolve(reader.result)
                  : reject(new Error('Invalid file result'));
              reader.onerror = () => reject(new Error('File read error'));
              reader.readAsText(file);
            });
      return this.importProjectJson(text);
    } catch {
      this.announce('Unable to read the selected project file.');
      return false;
    }
  }

  importProjectJson(rawInput: string): boolean {
    try {
      const normalized = this.extractImportJsonText(rawInput);
      if (!normalized) {
        this.announce('Unable to import project: file is empty.');
        return false;
      }

      const parsed = JSON.parse(normalized) as Partial<SavedProjectFile> &
        Partial<PersistedStudioSessions> & {
          sessions?: StudioSession[];
        };

      if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
        const importedSessions = parsed.sessions
          .filter((session) => session && Array.isArray(session.nodes))
          .map((session) => ({
            ...this.normalizeSession(session),
            nodes: this.normalizeImportedNodes(session.nodes),
            edges: this.normalizeImportedEdges(session.edges ?? []),
            zones: this.normalizeImportedZones(session.zones ?? []),
          }));
        if (importedSessions.length === 0) {
          this.announce('Unable to import project: session file contains no valid nodes.');
          return false;
        }
        const active =
          importedSessions.find((s) => s.id === parsed.activeSessionId) ?? importedSessions[0];
        this.sessions.set(importedSessions);
        this.applyWorkspace(active);
        this.activeSessionId.set(active.id);
        this.persistSessionsToStorage();
        this.announce(`Imported ${importedSessions.length} session(s) from project file.`);
        return true;
      }

      if (!Array.isArray(parsed.nodes)) {
        this.announce('Unable to import project: missing architecture nodes array.');
        return false;
      }

      const importedNodes = this.normalizeImportedNodes(parsed.nodes);
      const importedEdges = this.normalizeImportedEdges(
        Array.isArray(parsed.edges) ? parsed.edges : [],
      );
      const importedZones = this.normalizeImportedZones(
        Array.isArray(parsed.zones) ? parsed.zones : [],
      );

      this.stopRequestTrace();
      this.pastHistory.set([]);
      this.futureHistory.set([]);
      this.nodes.set(importedNodes);
      this.edges.set(importedEdges);
      this.zones.set(importedZones);
      if (typeof parsed.targetRps === 'number' && parsed.targetRps > 0) {
        this.setCustomRps(parsed.targetRps);
      }
      if (parsed.branding) {
        this.branding.update((curr) => ({ ...curr, ...parsed.branding }));
      }
      if (parsed.costConfig) {
        this.costConfig.update((curr) => ({ ...curr, ...parsed.costConfig }));
      }
      this.roundChecklist.set(
        Array.isArray(parsed.roundChecklist)
          ? parsed.roundChecklist.filter((item) => !isLegacyDefaultRequirement(item))
          : [],
      );
      this.apiEndpoints.set(Array.isArray(parsed.apiEndpoints) ? parsed.apiEndpoints : []);
      this.dataEntities.set(Array.isArray(parsed.dataEntities) ? parsed.dataEntities : []);
      const firstId = importedNodes[0]?.id ?? null;
      this.selectedNodeId.set(firstId);
      this.selectedNodeIds.set(firstId ? [firstId] : []);
      this.selectedEdgeId.set(null);
      this.selectedZoneId.set(null);
      this.saveActiveWorkspace();
      this.announce(`Imported project (${importedNodes.length} nodes, ${importedEdges.length} edges).`);
      this.analytics?.track('import_project', {
        nodes: importedNodes.length,
        edges: importedEdges.length,
      });
      return true;
    } catch {
      this.announce('Unable to import project: invalid JSON format.');
      return false;
    }
  }

  private extractImportJsonText(rawInput: string): string {
    const trimmed = rawInput.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return '';
    const hashIdx = trimmed.indexOf('#s=');
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[') && hashIdx >= 0) {
      const decoded = this.decodeSharePayload(trimmed.slice(hashIdx + 3));
      if (decoded) return decoded;
    }
    return trimmed;
  }

  private decodeSharePayload(encoded: string): string | null {
    try {
      const base64 = encoded.trim().replace(/-/g, '+').replace(/_/g, '/');
      const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
      const binary = atob(base64 + pad);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder().decode(bytes);
    } catch {
      return null;
    }
  }

  private normalizeImportedNodes(rawNodes: ArchNode[]): ArchNode[] {
    return rawNodes
      .filter((node) => node && typeof node.id === 'string')
      .map((node, index) => {
        const validKind = PALETTE_CATALOG.some((item) => item.kind === node.kind)
          ? node.kind
          : 'app-server';
        const meta = this.getPaletteMeta(validKind);
        const defaultSvc = resolveCloudServicePreset(validKind, node.serviceId);
        return {
          ...node,
          kind: validKind,
          label: typeof node.label === 'string' && node.label.trim() ? node.label : meta.label,
          serviceId: node.serviceId ?? defaultSvc.id,
          serviceName: node.serviceName ?? defaultSvc.name,
          x: typeof node.x === 'number' && Number.isFinite(node.x) ? node.x : 120 + (index % 4) * 220,
          y:
            typeof node.y === 'number' && Number.isFinite(node.y)
              ? node.y
              : 120 + Math.floor(index / 4) * 140,
          replicas:
            typeof node.replicas === 'number' && Number.isFinite(node.replicas)
              ? Math.max(1, node.replicas)
              : meta.defaultReplicas,
          capacityPerReplica:
            typeof node.capacityPerReplica === 'number' && Number.isFinite(node.capacityPerReplica)
              ? Math.max(100, node.capacityPerReplica)
              : meta.defaultCapacityPerReplica,
          costPerReplica:
            typeof node.costPerReplica === 'number' && Number.isFinite(node.costPerReplica)
              ? Math.max(0, node.costPerReplica)
              : (defaultSvc.suggestedCostPerReplica ?? meta.costPerReplica),
          role: typeof node.role === 'string' ? node.role : meta.defaultRole,
          notes: typeof node.notes === 'string' ? node.notes : meta.defaultNotes,
          cacheHitRatio:
            typeof node.cacheHitRatio === 'number' && Number.isFinite(node.cacheHitRatio)
              ? node.cacheHitRatio
              : 0,
          ttlSeconds:
            typeof node.ttlSeconds === 'number' && Number.isFinite(node.ttlSeconds)
              ? node.ttlSeconds
              : 0,
          isFailed: Boolean(node.isFailed),
        };
      });
  }

  private normalizeImportedEdges(rawEdges: ArchEdge[]): ArchEdge[] {
    return rawEdges
      .filter(
        (edge) =>
          edge &&
          typeof edge.id === 'string' &&
          typeof edge.sourceId === 'string' &&
          typeof edge.targetId === 'string',
      )
      .map((edge) => ({
        ...edge,
        label: typeof edge.label === 'string' ? edge.label : 'Sync Call',
        protocol: edge.protocol ?? 'sync-http',
        condition: edge.condition ?? 'always',
        multiplier:
          typeof edge.multiplier === 'number' && Number.isFinite(edge.multiplier)
            ? normalizeEdgeMultiplier(edge.multiplier)
            : edge.multiplier,
      }));
  }

  private normalizeImportedZones(rawZones: ArchZone[]): ArchZone[] {
    return rawZones
      .filter((z) => z && typeof z.id === 'string' && typeof z.label === 'string')
      .map((z) => ({
        id: z.id,
        label: z.label,
        subtitle: typeof z.subtitle === 'string' ? z.subtitle : undefined,
        x: Number.isFinite(Number(z.x)) ? Math.max(8, Number(z.x)) : 40,
        y: Number.isFinite(Number(z.y)) ? Math.max(8, Number(z.y)) : 40,
        width: Number.isFinite(Number(z.width)) ? Math.max(220, Number(z.width)) : 420,
        height: Number.isFinite(Number(z.height)) ? Math.max(160, Number(z.height)) : 260,
        tone:
          z.tone === 'blue' || z.tone === 'teal' || z.tone === 'amber' || z.tone === 'slate'
            ? z.tone
            : 'blue',
      }));
  }

  buildShareUrl(): string {
    const brandingCopy: ProjectBranding = {
      ...this.branding(),
      // Avoid exceeding browser URL hash limits when custom uploaded logos are large
      logoDataUrl:
        this.branding().logoDataUrl && this.branding().logoDataUrl!.length < 4000
          ? this.branding().logoDataUrl
          : null,
    };
    const compact: SavedProjectFile = {
      version: 1,
      savedAt: new Date().toISOString(),
      targetRps: this.targetRps(),
      branding: brandingCopy,
      costConfig: this.costConfig(),
      roundChecklist: this.roundChecklist(),
      apiEndpoints: this.apiEndpoints(),
      dataEntities: this.dataEntities(),
      nodes: this.nodes(),
      edges: this.edges(),
    };
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (typeof window === 'undefined') {
      return `#s=${base64url}`;
    }
    return `${window.location.origin}/canvas#s=${base64url}`;
  }

  private hydrateFromUrlHash(): boolean {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash;
    if (!hash.startsWith('#s=')) return false;
    const json = this.decodeSharePayload(hash.slice(3));
    if (!json) return false;
    const ok = this.importProjectJson(json);
    if (ok) {
      this.activeView.set('studio');
      void this.router?.navigateByUrl(`/canvas${hash}`);
    }
    return ok;
  }

  snapshotForUndo(): void {
    const snap = {
      nodes: this.nodes().map((n) => ({ ...n })),
      edges: this.edges().map((e) => ({ ...e })),
      zones: this.zones().map((z) => ({ ...z })),
    };
    this.pastHistory.update((hist) => [...hist.slice(-39), snap]);
    this.futureHistory.set([]);
  }

  undo(): void {
    const past = this.pastHistory();
    if (past.length === 0) return;
    this.stopRequestTrace();
    const prev = past[past.length - 1];
    const current = {
      nodes: this.nodes().map((n) => ({ ...n })),
      edges: this.edges().map((e) => ({ ...e })),
      zones: this.zones().map((z) => ({ ...z })),
    };
    this.pastHistory.set(past.slice(0, -1));
    this.futureHistory.update((fut) => [...fut.slice(-39), current]);
    this.nodes.set(prev.nodes);
    this.edges.set(prev.edges);
    this.zones.set(prev.zones ?? []);
    this.clearSelection();
    this.announce('Undid last canvas change.');
  }

  redo(): void {
    const future = this.futureHistory();
    if (future.length === 0) return;
    this.stopRequestTrace();
    const next = future[future.length - 1];
    const current = {
      nodes: this.nodes().map((n) => ({ ...n })),
      edges: this.edges().map((e) => ({ ...e })),
      zones: this.zones().map((z) => ({ ...z })),
    };
    this.futureHistory.set(future.slice(0, -1));
    this.pastHistory.update((past) => [...past.slice(-39), current]);
    this.nodes.set(next.nodes);
    this.edges.set(next.edges);
    this.zones.set(next.zones ?? []);
    this.clearSelection();
    this.announce('Redid canvas change.');
  }

  toggleTheme(): void {
    const targetSignal = this.activeView() === 'landing' ? this.landingTheme : this.studioTheme;
    const next = targetSignal() === 'light' ? 'dark' : 'light';
    targetSignal.set(next);
    this.applyDocumentTheme(next);
    this.announce(`Switched to ${next} theme.`);
  }

  private applyDocumentTheme(theme: 'light' | 'dark'): void {
    if (typeof document === 'undefined') return;
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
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

  toggleRoundMode(open?: boolean): void {
    const next = open !== undefined ? open : !this.roundModeOpen();
    this.roundModeOpen.set(next);
    if (next) this.requirementsOpen.set(false);
    this.announce(next ? 'Opened System Design Round timer.' : 'Closed System Design Round panel.');
  }

  toggleRequirements(open?: boolean): void {
    const next = open !== undefined ? open : !this.requirementsOpen();
    this.requirementsOpen.set(next);
    if (next) this.roundModeOpen.set(false);
    this.announce(
      next ? 'Opened requirements and SLO checklist.' : 'Closed requirements checklist.',
    );
  }

  setRoundDuration(mins: 30 | 45 | 60): void {
    this.pauseRoundTimer();
    this.roundDurationMinutes.set(mins);
    this.roundRemainingSeconds.set(mins * 60);
    this.announce(`Set interview round timer to ${mins} minutes.`);
  }

  toggleRoundTimer(): void {
    if (this.roundTimerRunning()) {
      this.pauseRoundTimer();
      this.announce('Paused round countdown timer.');
      return;
    }
    if (this.roundRemainingSeconds() <= 0) {
      this.roundRemainingSeconds.set(this.roundDurationMinutes() * 60);
    }
    this.roundTimerRunning.set(true);
    if (typeof setInterval !== 'undefined') {
      this.roundTimerHandle = setInterval(() => {
        const next = this.roundRemainingSeconds() - 1;
        if (next <= 0) {
          this.roundRemainingSeconds.set(0);
          this.pauseRoundTimer();
          this.announce('Round timer finished.');
        } else {
          this.roundRemainingSeconds.set(next);
        }
      }, 1000);
    }
    this.announce('Started system design round countdown.');
  }

  resetRoundTimer(): void {
    this.pauseRoundTimer();
    this.roundRemainingSeconds.set(this.roundDurationMinutes() * 60);
    this.announce('Reset round countdown timer.');
  }

  private pauseRoundTimer(): void {
    this.roundTimerRunning.set(false);
    if (this.roundTimerHandle !== null) {
      clearInterval(this.roundTimerHandle);
      this.roundTimerHandle = null;
    }
  }

  setRoundPhase(index: number): void {
    this.roundActivePhase.set(Math.max(0, Math.min(5, index)));
  }

  toggleRoundItem(id: string): void {
    this.roundChecklist.update((list) =>
      list.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)),
    );
  }

  addRoundItem(type: RoundRequirementType, rawText: string): void {
    const text = rawText.trim();
    if (!text) return;
    const item: RoundChecklistItem = {
      id: this.generateId('req'),
      type,
      text,
      checked: false,
    };
    this.roundChecklist.update((list) => [...list, item]);
    this.announce(`Added ${type} requirement: ${text}.`);
  }

  removeRoundItem(id: string): void {
    this.roundChecklist.update((list) => list.filter((i) => i.id !== id));
  }

  clearRoundChecklist(): void {
    this.roundChecklist.set([]);
    this.roundActivePhase.set(0);
    this.announce('Cleared requirements checklist.');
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
    void this.router?.navigate(['/canvas']);
    this.analytics?.track('launch_canvas', { scenario: this.activeScenario() });
    this.announce('Launched scalecanvas System Design Simulator.');
  }

  goHome(): void {
    this.activeView.set('landing');
    void this.router?.navigate(['/']);
    this.announce('Returned to scalecanvas home page.');
  }

  syncRouteView(url: string, hash = ''): void {
    if (hash.startsWith('#s=')) {
      this.activeView.set('studio');
      if (!url.startsWith('/canvas')) {
        void this.router?.navigateByUrl(`/canvas${hash}`);
      }
      return;
    }
    const cleanPath = url.split('#')[0].split('?')[0];
    const nextView = cleanPath === '/canvas' || cleanPath === '/studio' ? 'studio' : 'landing';
    if (this.activeView() !== nextView) {
      this.activeView.set(nextView);
    }
  }

  getPaletteMeta(kind: NodeKind): PaletteItem {
    return PALETTE_CATALOG.find((item) => item.kind === kind) ?? PALETTE_CATALOG[0];
  }

  getServiceOptions(kind: NodeKind): CloudServicePreset[] {
    return CLOUD_SERVICE_PRESETS[kind] ?? [];
  }

  resolveNodeService(node: Pick<ArchNode, 'kind' | 'serviceId'>): CloudServicePreset {
    return resolveCloudServicePreset(node.kind, node.serviceId);
  }

  selectNodeService(id: string, serviceId: string): void {
    const target = this.nodes().find((n) => n.id === id);
    if (!target) return;
    const preset = resolveCloudServicePreset(target.kind, serviceId);
    this.updateNode(id, {
      serviceId: preset.id,
      serviceName: preset.name,
      costPerReplica: preset.suggestedCostPerReplica,
    });
    this.announce(`Selected ${preset.name} for ${target.label}.`);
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
    const safeRps = Number.isFinite(rps) ? Math.round(rps) : 200;
    this.customRps.set(Math.max(200, safeRps));
  }

  toggleSimulation(): void {
    this.isSimulationRunning.update((v) => !v);
    this.announce(
      this.isSimulationRunning()
        ? 'Live traffic flow simulation resumed.'
        : 'Live traffic flow simulation paused.',
    );
  }

  startRequestTrace(): void {
    const trace = traceSingleRequest(
      this.nodes(),
      this.edges(),
      this.telemetry(),
      Math.random(),
      this.requestTraceOverrides(),
    );
    this.clearRequestTraceTimer();
    this.requestTrace.set(trace);
    this.requestTraceStep.set(0);
    this.requestTraceOpen.set(trace.hops.length > 0);
    this.requestTracePlaying.set(trace.hops.length > 1);
    this.restartRequestTraceTimer();
    this.analytics?.track('start_request_trace', {
      hops: trace.hops.length,
      outcome: trace.outcome,
    });
    this.announce(
      trace.hops.length > 0
        ? `Tracing one request through ${trace.hops.length} hop(s).`
        : 'No request path found. Add nodes and edges first.',
    );
  }

  stopRequestTrace(): void {
    this.clearRequestTraceTimer();
    this.requestTrace.set(null);
    this.requestTraceStep.set(0);
    this.requestTracePlaying.set(false);
    this.requestTraceOpen.set(false);
    this.requestTraceOverrides.set({});
  }

  setRequestTraceBranch(edgeId: string): void {
    const current = this.requestTraceCurrentHop();
    if (!current) return;
    this.requestTraceOverrides.update((overrides) => ({
      ...overrides,
      [current.nodeId]: edgeId,
    }));
    this.refreshRequestTrace();
  }

  clearRequestTraceBranchOverrides(): void {
    if (!this.requestTrace()) return;
    this.requestTraceOverrides.set({});
    this.refreshRequestTrace();
  }

  private refreshRequestTrace(): void {
    const trace = traceSingleRequest(
      this.nodes(),
      this.edges(),
      this.telemetry(),
      Math.random(),
      this.requestTraceOverrides(),
    );
    const step = Math.min(this.requestTraceStep(), Math.max(0, trace.hops.length - 1));
    this.clearRequestTraceTimer();
    this.requestTrace.set(trace);
    this.requestTraceStep.set(step);
    this.requestTraceOpen.set(trace.hops.length > 0);
    this.requestTracePlaying.set(false);
  }

  toggleRequestTracePlayback(): void {
    const trace = this.requestTrace();
    if (!trace) {
      this.startRequestTrace();
      return;
    }

    const shouldPlay = !this.requestTracePlaying();
    if (shouldPlay && this.requestTraceStep() >= trace.hops.length - 1) {
      this.requestTraceStep.set(0);
    }
    this.requestTracePlaying.set(shouldPlay);
    this.restartRequestTraceTimer();
  }

  setRequestTraceStep(index: number): void {
    const trace = this.requestTrace();
    if (!trace) return;
    const next = Math.max(0, Math.min(trace.hops.length - 1, index));
    this.requestTraceStep.set(next);
    this.requestTracePlaying.set(false);
    this.clearRequestTraceTimer();
  }

  isNodeInRequestTrace(nodeId: string): boolean {
    return this.requestTrace()?.hops.some((hop) => hop.nodeId === nodeId) ?? false;
  }

  isCurrentTraceNode(nodeId: string): boolean {
    return this.requestTraceCurrentHop()?.nodeId === nodeId;
  }

  isEdgeInRequestTrace(edgeId: string): boolean {
    return this.requestTrace()?.edgeIds.includes(edgeId) ?? false;
  }

  isCurrentTraceEdge(edgeId: string): boolean {
    const trace = this.requestTrace();
    if (!trace) return false;
    return trace.edgeIds[this.requestTraceStep()] === edgeId;
  }

  private restartRequestTraceTimer(): void {
    this.clearRequestTraceTimer();
    if (!this.requestTracePlaying()) return;

    this.requestTraceTimerHandle = setInterval(() => {
      const trace = this.requestTrace();
      if (!trace) {
        this.clearRequestTraceTimer();
        return;
      }
      const next = this.requestTraceStep() + 1;
      if (next >= trace.hops.length) {
        this.requestTracePlaying.set(false);
        this.clearRequestTraceTimer();
        return;
      }
      this.requestTraceStep.set(next);
    }, 900);
  }

  private clearRequestTraceTimer(): void {
    if (this.requestTraceTimerHandle === null) return;
    clearInterval(this.requestTraceTimerHandle);
    this.requestTraceTimerHandle = null;
  }

  toggleCapacityDrawer(open?: boolean): void {
    this.capacityDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  updateCapacityInputs(patch: Partial<CapacityInputs>): void {
    this.capacityInputs.update((curr) => ({ ...curr, ...patch }));
  }

  applyCapacityPeakToLoadTest(): void {
    const peak = Math.max(500, Math.round(this.capacityEstimates().peakRps));
    this.setCustomRps(peak);
    this.capacityDrawerOpen.set(false);
    this.announce(`Applied calculated peak load (${peak.toLocaleString()} RPS) to simulator.`);
  }

  toggleSnapshotsDrawer(open?: boolean): void {
    this.snapshotsOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleBackendDesignDrawer(open?: boolean): void {
    this.backendDesignOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleExportDrawer(open?: boolean): void {
    this.exportDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleCostDrawer(open?: boolean): void {
    this.costDrawerOpen.update((v) => (open !== undefined ? open : !v));
  }

  toggleChartsDrawer(open?: boolean): void {
    const next = open !== undefined ? open : !this.chartsDrawerOpen();
    this.chartsDrawerOpen.set(next);
    if (next) {
      this.analytics?.track('open_charts');
    }
  }

  openLearnMore(kind: NodeKind, nodeId?: string): void {
    this.learnMoreTab.set('components');
    this.learnMoreKind.set(kind);
    this.learnMoreNodeId.set(nodeId ?? null);
    const meta = this.getPaletteMeta(kind);
    this.analytics?.track('open_learn_more', { kind });
    this.announce(`Opened component guide for ${meta.label}`);
  }

  openGlossary(): void {
    this.learnMoreTab.set('glossary');
    if (!this.learnMoreKind()) {
      this.learnMoreKind.set('app-server');
    }
    this.learnMoreNodeId.set(null);
    this.analytics?.track('open_glossary');
    this.announce('Opened System Design & failure glossary');
  }

  setLearnMoreTab(tab: 'components' | 'glossary'): void {
    this.learnMoreTab.set(tab);
  }

  closeLearnMore(): void {
    this.learnMoreKind.set(null);
    this.learnMoreNodeId.set(null);
  }

  openCommandPalette(): void {
    this.commandPaletteOpen.set(true);
    this.analytics?.track('open_command_palette');
  }

  closeCommandPalette(): void {
    this.commandPaletteOpen.set(false);
  }

  toggleCommandPalette(open?: boolean): void {
    const next = open !== undefined ? open : !this.commandPaletteOpen();
    this.commandPaletteOpen.set(next);
    if (next) {
      this.analytics?.track('open_command_palette');
    }
  }

  getNodeGuide(kind: NodeKind): NodeGuide {
    return getNodeGuide(kind);
  }

  clearTelemetryHistory(): void {
    const current = this.telemetry();
    this.telemetryHistory.set([
      {
        seq: this.historySeqCounter++,
        targetRps: current.targetRps,
        deliveredRps: current.deliveredRps,
        droppedRps: current.droppedRps,
        p95LatencyMs: current.p95LatencyMs,
        errorRatePct: current.errorRatePct,
      },
    ]);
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

  addApiEndpoint(): ApiEndpoint {
    const endpoint = seedApi(
      this.generateId('api'),
      'GET',
      '/v1/resource',
      'New endpoint',
      this.defaultApiServiceId(),
      'user',
      '',
      'id: string',
      'id: string',
      '200 OK\n400 Bad Request',
    );
    this.apiEndpoints.update((list) => [...list, endpoint]);
    return endpoint;
  }

  updateApiEndpoint(id: string, patch: Partial<ApiEndpoint>): void {
    this.apiEndpoints.update((list) =>
      list.map((endpoint) => (endpoint.id === id ? { ...endpoint, ...patch } : endpoint)),
    );
  }

  deleteApiEndpoint(id: string): void {
    this.apiEndpoints.update((list) => list.filter((endpoint) => endpoint.id !== id));
  }

  addDataEntity(): DataEntity {
    const entity = this.buildEntitySeed(this.generateId('entity'), 'NewEntity');
    this.dataEntities.update((list) => [...list, entity]);
    return entity;
  }

  updateDataEntity(id: string, patch: Partial<DataEntity>): void {
    this.dataEntities.update((list) =>
      list.map((entity) => (entity.id === id ? { ...entity, ...patch } : entity)),
    );
  }

  deleteDataEntity(id: string): void {
    this.dataEntities.update((list) =>
      list
        .filter((entity) => entity.id !== id)
        .map((entity) => ({
          ...entity,
          relations: entity.relations.filter((relation) => relation.targetEntityId !== id),
        })),
    );
  }

  addEntityField(entityId: string): EntityField | null {
    let added: EntityField | null = null;
    this.dataEntities.update((list) =>
      list.map((entity) => {
        if (entity.id !== entityId) return entity;
        const index = entity.fields.length + 1;
        added = seedField(this.generateId('field'), `field_${index}`, 'varchar');
        return { ...entity, fields: [...entity.fields, added] };
      }),
    );
    return added;
  }

  updateEntityField(entityId: string, fieldId: string, patch: Partial<EntityField>): void {
    this.dataEntities.update((list) =>
      list.map((entity) =>
        entity.id === entityId
          ? {
              ...entity,
              fields: entity.fields.map((field) =>
                field.id === fieldId ? { ...field, ...patch } : field,
              ),
            }
          : entity,
      ),
    );
  }

  deleteEntityField(entityId: string, fieldId: string): void {
    this.dataEntities.update((list) =>
      list.map((entity) =>
        entity.id === entityId
          ? { ...entity, fields: entity.fields.filter((field) => field.id !== fieldId) }
          : entity,
      ),
    );
  }

  addEntityRelation(entityId: string, targetEntityId?: string): EntityRelation | null {
    const target =
      targetEntityId ?? this.dataEntities().find((entity) => entity.id !== entityId)?.id ?? null;
    if (!target) return null;
    const relation = seedRelation(this.generateId('rel'), target, '1:N', '');
    this.dataEntities.update((list) =>
      list.map((entity) =>
        entity.id === entityId ? { ...entity, relations: [...entity.relations, relation] } : entity,
      ),
    );
    return relation;
  }

  updateEntityRelation(entityId: string, relationId: string, patch: Partial<EntityRelation>): void {
    this.dataEntities.update((list) =>
      list.map((entity) =>
        entity.id === entityId
          ? {
              ...entity,
              relations: entity.relations.map((relation) =>
                relation.id === relationId ? { ...relation, ...patch } : relation,
              ),
            }
          : entity,
      ),
    );
  }

  deleteEntityRelation(entityId: string, relationId: string): void {
    this.dataEntities.update((list) =>
      list.map((entity) =>
        entity.id === entityId
          ? {
              ...entity,
              relations: entity.relations.filter((relation) => relation.id !== relationId),
            }
          : entity,
      ),
    );
  }

  buildBackendDesignMarkdown(): string {
    const nodeMap = new Map(this.nodes().map((node) => [node.id, node]));
    const lines: string[] = ['# API & Data Design', ''];

    lines.push(`## APIs (${this.apiEndpoints().length})`, '');
    if (this.apiEndpoints().length === 0) {
      lines.push('_No API endpoints defined._', '');
    } else {
      for (const endpoint of this.apiEndpoints()) {
        const service = endpoint.serviceId
          ? (nodeMap.get(endpoint.serviceId)?.label ?? endpoint.serviceId)
          : 'Unassigned';
        lines.push(
          `### ${endpoint.method} ${endpoint.path}`,
          '',
          `**${endpoint.name}**`,
          '',
          `- Service: ${service}`,
          `- Auth: ${endpoint.auth}`,
          endpoint.summary ? `- Summary: ${endpoint.summary}` : '',
          '',
          'Request',
          '```text',
          endpoint.request.trim() || '(none)',
          '```',
          '',
          'Response',
          '```text',
          endpoint.response.trim() || '(none)',
          '```',
          '',
          'Errors',
          '```text',
          endpoint.errors.trim() || '(none)',
          '```',
          '',
        );
      }
    }

    lines.push(`## Entities (${this.dataEntities().length})`, '');
    if (this.dataEntities().length === 0) {
      lines.push('_No entities defined._', '');
    } else {
      for (const entity of this.dataEntities()) {
        const entityMap = new Map(this.dataEntities().map((item) => [item.id, item]));
        lines.push(`### ${entity.name}`, '');
        if (entity.description.trim()) lines.push(entity.description.trim(), '');
        lines.push('| Field | Type | Key | Nullable |', '| --- | --- | --- | --- |');
        if (entity.fields.length === 0) {
          lines.push('| _none_ |  |  |  |');
        } else {
          for (const field of entity.fields) {
            lines.push(
              `| ${field.name || '_unnamed_'} | ${field.type || 'varchar'} | ${field.isPrimaryKey ? 'PK' : ''} | ${field.isNullable ? 'yes' : 'no'} |`,
            );
          }
        }
        if (entity.relations.length > 0) {
          lines.push('', 'Relationships', '');
          for (const relation of entity.relations) {
            const target = entityMap.get(relation.targetEntityId)?.name ?? relation.targetEntityId;
            lines.push(
              `- ${relation.kind} -> ${target}${relation.label ? ` (${relation.label})` : ''}`,
            );
          }
        }
        lines.push('');
      }
    }

    return lines.filter((line) => line !== undefined).join('\n');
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

    this.stopRequestTrace();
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
    this.snapshotForUndo();
    const defaultSvc = resolveCloudServicePreset(kind);
    const offset = (this.nodes().length % 6) * 28;
    const node: ArchNode = {
      id: this.generateId('node'),
      kind,
      label: countOfKind > 1 ? `${meta.label} ${countOfKind}` : meta.label,
      serviceId: defaultSvc.id,
      serviceName: defaultSvc.name,
      x: Math.round(x ?? 180 + offset),
      y: Math.round(y ?? 140 + offset),
      replicas: meta.defaultReplicas,
      capacityPerReplica: meta.defaultCapacityPerReplica,
      costPerReplica: defaultSvc.suggestedCostPerReplica ?? meta.costPerReplica,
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
      list.map((node) => (node.id === id ? { ...node, x: clampedX, y: clampedY } : node)),
    );
  }

  moveNodesBatch(moves: { id: string; x: number; y: number }[]): void {
    if (moves.length === 0) return;
    const byId = new Map(
      moves.map((m) => [m.id, { x: Math.max(16, Math.round(m.x)), y: Math.max(16, Math.round(m.y)) }]),
    );
    this.nodes.update((list) =>
      list.map((node) => {
        const pos = byId.get(node.id);
        return pos ? { ...node, x: pos.x, y: pos.y } : node;
      }),
    );
  }

  updateNode(
    id: string,
    patch: Partial<
      Pick<
        ArchNode,
        | 'label'
        | 'serviceId'
        | 'serviceName'
        | 'replicas'
        | 'capacityPerReplica'
        | 'costPerReplica'
        | 'role'
        | 'notes'
        | 'cacheHitRatio'
        | 'ttlSeconds'
        | 'isFailed'
        | 'injectedLatencyMs'
        | 'forwardPercent'
        | 'successPercent'
        | 'asyncPercent'
        | 'storagePercent'
        | 'readPercent'
        | 'consumePercent'
      >
    >,
  ): void {
    this.nodes.update((list) =>
      list.map((node) => {
        if (node.id !== id) return node;
        const nextReplicas =
          patch.replicas !== undefined
            ? Math.max(1, Math.round(Number(patch.replicas) || 1))
            : node.replicas;
        const nextCap =
          patch.capacityPerReplica !== undefined
            ? Math.max(100, Math.round(Number(patch.capacityPerReplica) || 500))
            : node.capacityPerReplica;
        const nextCost =
          patch.costPerReplica !== undefined
            ? Math.max(0, Math.round(Number(patch.costPerReplica) || 0))
            : node.costPerReplica;
        const nextCacheHit =
          patch.cacheHitRatio !== undefined
            ? Math.max(0, Math.min(99, Math.round(Number(patch.cacheHitRatio) || 0)))
            : node.cacheHitRatio;
        const nextPercent = (
          value: number | undefined,
          current: number | undefined,
        ): number | undefined =>
          value !== undefined
            ? Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
            : current;
        const nextFlowPercent = (
          value: number | undefined,
          current: number | undefined,
        ): number | undefined =>
          value !== undefined
            ? Math.max(0, Math.min(MAX_AMPLIFICATION_PERCENT, Math.round(Number(value) || 0)))
            : current;
        return {
          ...node,
          ...patch,
          replicas: nextReplicas,
          capacityPerReplica: nextCap,
          costPerReplica: nextCost,
          cacheHitRatio: nextCacheHit,
          forwardPercent: nextFlowPercent(patch.forwardPercent, node.forwardPercent),
          successPercent: nextPercent(patch.successPercent, node.successPercent),
          asyncPercent: nextFlowPercent(patch.asyncPercent, node.asyncPercent),
          storagePercent: nextFlowPercent(patch.storagePercent, node.storagePercent),
          readPercent: nextPercent(patch.readPercent, node.readPercent),
          consumePercent: nextPercent(patch.consumePercent, node.consumePercent),
          injectedLatencyMs:
            patch.injectedLatencyMs !== undefined
              ? normalizeInjectedLatency(patch.injectedLatencyMs)
              : node.injectedLatencyMs,
        };
      }),
    );
  }

  updateNodeFlowField(id: string, field: NodeFlowFieldKey, value: number): void {
    const maxVal =
      field === 'forwardPercent' || field === 'asyncPercent' || field === 'storagePercent'
        ? MAX_AMPLIFICATION_PERCENT
        : 100;
    const clamped = Math.max(0, Math.min(maxVal, Math.round(Number(value) || 0)));
    this.nodes.update((list) =>
      list.map((node) => (node.id === id ? { ...node, [field]: clamped } : node)),
    );
  }

  toggleNodeFailure(id: string): void {
    const target = this.nodes().find((n) => n.id === id);
    if (!target) return;
    const nextState = !target.isFailed;
    this.updateNode(id, { isFailed: nextState });
    this.analytics?.track('toggle_chaos', { kind: target.kind, offline: nextState });
    this.announce(
      nextState
        ? `Chaos injected: ${target.label} marked OFFLINE.`
        : `Recovered: ${target.label} is back ONLINE.`,
    );
  }

  setNodeInjectedLatency(id: string, latencyMs: number): void {
    const target = this.nodes().find((n) => n.id === id);
    if (!target) return;
    const clamped = normalizeInjectedLatency(latencyMs);
    this.snapshotForUndo();
    this.updateNode(id, { injectedLatencyMs: clamped });
    this.analytics?.track('inject_node_latency', { kind: target.kind, latencyMs: clamped });
    this.announce(
      clamped > 0
        ? `Injected +${clamped} ms slow-down on ${target.label}.`
        : `Cleared injected latency on ${target.label}.`,
    );
  }

  toggleEdgeCut(id: string): void {
    const target = this.edges().find((e) => e.id === id);
    if (!target) return;
    const nextCut = !target.isCut;
    this.snapshotForUndo();
    this.updateEdge(id, { isCut: nextCut });
    this.analytics?.track('toggle_edge_cut', { cut: nextCut });
    this.announce(
      nextCut ? `Network wire cut on "${target.label}".` : `Reconnected "${target.label}".`,
    );
  }

  resetAllChaos(): void {
    this.snapshotForUndo();
    this.nodes.update((list) =>
      list.map((node) =>
        node.isFailed || (node.injectedLatencyMs ?? 0) > 0
          ? { ...node, isFailed: false, injectedLatencyMs: 0 }
          : node,
      ),
    );
    this.edges.update((list) =>
      list.map((edge) => (edge.isCut ? { ...edge, isCut: false } : edge)),
    );
    this.announce('Cleared all chaos faults and cut links.');
  }

  duplicateNode(id: string): ArchNode | null {
    const source = this.nodes().find((n) => n.id === id);
    if (!source) return null;
    this.snapshotForUndo();
    const copy: ArchNode = {
      ...source,
      id: this.generateId('node'),
      label: source.label.endsWith('Copy') ? source.label : `${source.label} Copy`,
      x: source.x + 40,
      y: source.y + 40,
    };
    this.nodes.update((list) => [...list, copy]);
    this.selectNode(copy.id);
    this.announce(`Duplicated ${source.label}.`);
    return copy;
  }

  spliceNodeOnEdge(edgeId: string, kind: NodeKind): ArchNode | null {
    const edge = this.edges().find((e) => e.id === edgeId);
    if (!edge) return null;
    const src = this.nodes().find((n) => n.id === edge.sourceId);
    const dst = this.nodes().find((n) => n.id === edge.targetId);
    if (!src || !dst) return null;

    this.snapshotForUndo();
    const meta = this.getPaletteMeta(kind);
    const defaultSvc = resolveCloudServicePreset(kind);
    const midX = Math.max(16, Math.round((src.x + dst.x) / 2));
    const midY = Math.max(16, Math.round((src.y + dst.y) / 2));

    const inserted: ArchNode = {
      id: this.generateId('node'),
      kind,
      label: meta.label,
      serviceId: defaultSvc.id,
      serviceName: defaultSvc.name,
      x: midX,
      y: midY,
      replicas: meta.defaultReplicas,
      capacityPerReplica: meta.defaultCapacityPerReplica,
      costPerReplica: defaultSvc.suggestedCostPerReplica ?? meta.costPerReplica,
      role: meta.defaultRole,
      notes: meta.defaultNotes,
      cacheHitRatio: kind === 'redis' ? 80 : kind === 'cdn' ? 70 : 0,
      ttlSeconds: kind === 'redis' ? 300 : kind === 'cdn' ? 3600 : 0,
      isFailed: false,
    };

    const firstProto = this.inferProtocolAndLabel(src.kind, inserted.kind);
    const e1: ArchEdge = {
      id: this.generateId('edge'),
      sourceId: src.id,
      targetId: inserted.id,
      sourcePort: edge.sourcePort ?? 'right',
      targetPort: 'left',
      label: firstProto.label,
      protocol: firstProto.protocol,
    };
    const e2: ArchEdge = {
      id: this.generateId('edge'),
      sourceId: inserted.id,
      targetId: dst.id,
      sourcePort: 'right',
      targetPort: edge.targetPort ?? 'left',
      label: edge.label,
      protocol: edge.protocol,
      multiplier: edge.multiplier,
    };

    this.nodes.update((list) => [...list, inserted]);
    this.edges.update((list) => [...list.filter((e) => e.id !== edgeId), e1, e2]);
    this.selectNode(inserted.id);
    this.announce(`Inserted ${inserted.label} between ${src.label} and ${dst.label}.`);
    return inserted;
  }

  removeNode(id: string): void {
    const target = this.nodes().find((n) => n.id === id);
    if (!target) return;
    this.snapshotForUndo();
    this.nodes.update((list) => list.filter((n) => n.id !== id));
    this.edges.update((list) => list.filter((e) => e.sourceId !== id && e.targetId !== id));
    this.selectedNodeIds.update((ids) => ids.filter((item) => item !== id));
    if (this.selectedNodeId() === id) {
      this.selectedNodeId.set(this.selectedNodeIds()[0] ?? null);
    }
    this.announce(`Removed ${target.label} and its connected edges.`);
  }

  removeNodes(ids: string[]): void {
    const idSet = new Set(ids);
    const matches = this.nodes().filter((n) => idSet.has(n.id));
    if (matches.length === 0) return;
    if (matches.length === 1) {
      this.removeNode(matches[0].id);
      return;
    }
    this.snapshotForUndo();
    this.nodes.update((list) => list.filter((n) => !idSet.has(n.id)));
    this.edges.update((list) =>
      list.filter((e) => !idSet.has(e.sourceId) && !idSet.has(e.targetId)),
    );
    this.clearSelection();
    this.announce(`Removed ${matches.length} selected nodes and connected edges.`);
  }

  duplicateNodes(ids: string[]): ArchNode[] {
    const idSet = new Set(ids);
    const sources = this.nodes().filter((n) => idSet.has(n.id));
    if (sources.length === 0) return [];
    if (sources.length === 1) {
      const single = this.duplicateNode(sources[0].id);
      return single ? [single] : [];
    }

    this.snapshotForUndo();
    const idMap = new Map<string, string>();
    const clones: ArchNode[] = sources.map((source) => {
      const newId = this.generateId('node');
      idMap.set(source.id, newId);
      return {
        ...source,
        id: newId,
        label: source.label.endsWith('Copy') ? source.label : `${source.label} Copy`,
        x: source.x + 48,
        y: source.y + 48,
      };
    });

    const internalEdges: ArchEdge[] = this.edges()
      .filter((e) => idMap.has(e.sourceId) && idMap.has(e.targetId))
      .map((e) => ({
        ...e,
        id: this.generateId('edge'),
        sourceId: idMap.get(e.sourceId)!,
        targetId: idMap.get(e.targetId)!,
      }));

    this.nodes.update((list) => [...list, ...clones]);
    if (internalEdges.length > 0) {
      this.edges.update((list) => [...list, ...internalEdges]);
    }
    this.setNodeSelection(clones.map((c) => c.id));
    this.announce(`Duplicated ${clones.length} nodes.`);
    return clones;
  }

  alignSelectedNodes(mode: 'left' | 'center-x' | 'top' | 'center-y' | 'distribute-x'): void {
    const selected = this.selectedNodes();
    if (selected.length < 2) return;
    this.snapshotForUndo();
    const NODE_W = 276;
    const NODE_H = 116;

    let moves: { id: string; x: number; y: number }[] = [];
    if (mode === 'left') {
      const minX = Math.min(...selected.map((n) => n.x));
      moves = selected.map((n) => ({ id: n.id, x: minX, y: n.y }));
    } else if (mode === 'center-x') {
      const avgCenter =
        selected.reduce((sum, n) => sum + n.x + NODE_W / 2, 0) / selected.length;
      const targetX = Math.round(avgCenter - NODE_W / 2);
      moves = selected.map((n) => ({ id: n.id, x: targetX, y: n.y }));
    } else if (mode === 'top') {
      const minY = Math.min(...selected.map((n) => n.y));
      moves = selected.map((n) => ({ id: n.id, x: n.x, y: minY }));
    } else if (mode === 'center-y') {
      const avgCenter =
        selected.reduce((sum, n) => sum + n.y + NODE_H / 2, 0) / selected.length;
      const targetY = Math.round(avgCenter - NODE_H / 2);
      moves = selected.map((n) => ({ id: n.id, x: n.x, y: targetY }));
    } else {
      const sorted = [...selected].sort((a, b) => a.x - b.x);
      const minX = sorted[0].x;
      const maxX = sorted[sorted.length - 1].x;
      const span = Math.max(NODE_W + 40, maxX - minX);
      const step = span / (sorted.length - 1);
      moves = sorted.map((n, idx) => ({ id: n.id, x: minX + idx * step, y: n.y }));
    }

    this.moveNodesBatch(moves);
    this.announce(`Aligned ${selected.length} selected nodes.`);
  }

  isNodeSelected(id: string): boolean {
    return this.selectedNodeIds().includes(id) || this.selectedNodeId() === id;
  }

  selectNode(id: string): void {
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(null);
    this.selectedNodeId.set(id);
    this.selectedNodeIds.set([id]);
  }

  toggleNodeInSelection(id: string): void {
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(null);
    const curr = this.selectedNodeIds();
    const next = curr.includes(id) ? curr.filter((item) => item !== id) : [...curr, id];
    this.selectedNodeIds.set(next);
    this.selectedNodeId.set(next.length > 0 ? next[next.length - 1] : null);
  }

  setNodeSelection(ids: string[]): void {
    const valid = new Set(this.nodes().map((n) => n.id));
    const unique = Array.from(new Set(ids.filter((id) => valid.has(id))));
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(null);
    this.selectedNodeIds.set(unique);
    this.selectedNodeId.set(unique[0] ?? null);
  }

  selectEdge(id: string): void {
    this.selectedNodeId.set(null);
    this.selectedNodeIds.set([]);
    this.selectedZoneId.set(null);
    this.selectedEdgeId.set(id);
  }

  selectZone(id: string): void {
    this.selectedNodeId.set(null);
    this.selectedNodeIds.set([]);
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(id);
  }

  clearSelection(): void {
    this.selectedNodeId.set(null);
    this.selectedNodeIds.set([]);
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(null);
  }

  addZone(presetIndex = 0): ArchZone {
    const preset = ZONE_PRESETS[presetIndex % ZONE_PRESETS.length] ?? ZONE_PRESETS[0];
    this.snapshotForUndo();
    const offset = (this.zones().length % 4) * 32;
    const zone: ArchZone = {
      id: this.generateId('zone'),
      label: preset.label,
      subtitle: preset.subtitle,
      x: 48 + offset,
      y: 48 + offset,
      width: 480,
      height: 290,
      tone: preset.tone,
    };
    this.zones.update((list) => [...list, zone]);
    this.selectZone(zone.id);
    this.announce(`Added zone frame "${zone.label}".`);
    return zone;
  }

  wrapSelectionInZone(label = 'Service Zone', tone: ZoneTone = 'teal'): ArchZone | null {
    const selected = this.selectedNodes();
    if (selected.length === 0) return null;
    this.snapshotForUndo();
    const NODE_W = 276;
    const NODE_H = 116;
    const minX = Math.max(12, Math.min(...selected.map((n) => n.x)) - 24);
    const minY = Math.max(12, Math.min(...selected.map((n) => n.y)) - 44);
    const maxX = Math.max(...selected.map((n) => n.x + NODE_W)) + 24;
    const maxY = Math.max(...selected.map((n) => n.y + NODE_H)) + 24;

    const zone: ArchZone = {
      id: this.generateId('zone'),
      label,
      subtitle: `${selected.length} services`,
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.max(260, Math.round(maxX - minX)),
      height: Math.max(180, Math.round(maxY - minY)),
      tone,
    };
    this.zones.update((list) => [...list, zone]);
    this.selectZone(zone.id);
    this.announce(`Wrapped ${selected.length} nodes inside "${zone.label}".`);
    return zone;
  }

  updateZone(
    id: string,
    patch: Partial<Pick<ArchZone, 'label' | 'subtitle' | 'x' | 'y' | 'width' | 'height' | 'tone'>>,
  ): void {
    this.zones.update((list) =>
      list.map((zone) => {
        if (zone.id !== id) return zone;
        return {
          ...zone,
          ...patch,
          x: patch.x !== undefined ? Math.max(8, Math.round(patch.x)) : zone.x,
          y: patch.y !== undefined ? Math.max(8, Math.round(patch.y)) : zone.y,
          width: patch.width !== undefined ? Math.max(220, Math.round(patch.width)) : zone.width,
          height: patch.height !== undefined ? Math.max(160, Math.round(patch.height)) : zone.height,
        };
      }),
    );
  }

  removeZone(id: string): void {
    const target = this.zones().find((z) => z.id === id);
    if (!target) return;
    this.snapshotForUndo();
    this.zones.update((list) => list.filter((z) => z.id !== id));
    if (this.selectedZoneId() === id) {
      this.selectedZoneId.set(null);
    }
    this.announce(`Removed zone frame "${target.label}".`);
  }

  connectNodes(
    sourceId: string,
    targetId: string,
    sourcePort?: PortSide,
    targetPort?: PortSide,
  ): ArchEdge | null {
    if (!sourceId || !targetId || sourceId === targetId) return null;

    const existing = this.edges().find((e) => e.sourceId === sourceId && e.targetId === targetId);
    if (existing) {
      this.selectEdge(existing.id);
      this.announce('Connection already exists; selected existing edge.');
      return existing;
    }

    const sourceNode = this.nodes().find((n) => n.id === sourceId);
    const targetNode = this.nodes().find((n) => n.id === targetId);
    this.snapshotForUndo();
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

  updateEdge(
    id: string,
    patch: Partial<Pick<ArchEdge, 'label' | 'protocol' | 'condition' | 'multiplier' | 'isCut'>>,
  ): void {
    this.edges.update((list) =>
      list.map((edge) => {
        if (edge.id !== id) return edge;
        const nextMult =
          patch.multiplier !== undefined
            ? normalizeEdgeMultiplier(patch.multiplier)
            : edge.multiplier;
        return { ...edge, ...patch, multiplier: nextMult };
      }),
    );
  }

  setEdgeMultiplier(id: string, multiplier: number): void {
    const normalized = normalizeEdgeMultiplier(multiplier);
    this.updateEdge(id, { multiplier: normalized });
    this.announce(
      normalized === 1
        ? 'Edge request multiplier reset to 1×.'
        : `Edge request multiplier set to ${normalized}× per request.`,
    );
  }

  setEdgeProtocol(id: string, protocol: EdgeProtocol): void {
    const preset = EDGE_PROTOCOL_OPTIONS.find((p) => p.id === protocol);
    this.updateEdge(id, {
      protocol,
      label: preset?.defaultText ?? 'Sync Call',
    });
  }

  setEdgeCondition(id: string, condition: EdgeCondition): void {
    this.updateEdge(id, { condition });
    this.announce(
      condition === 'always'
        ? 'Edge condition cleared (always routes).'
        : `Edge condition set to “${condition}”.`,
    );
  }

  removeEdge(id: string): void {
    if (!this.edges().some((e) => e.id === id)) return;
    this.snapshotForUndo();
    this.edges.update((list) => list.filter((e) => e.id !== id));
    if (this.selectedEdgeId() === id) {
      this.selectedEdgeId.set(null);
    }
    this.announce('Removed edge.');
  }

  loadScenario(scenario: SampleScenarioId): void {
    this.stopRequestTrace();
    this.activeScenario.set(scenario);
    const nodes = this.buildScenarioNodes(scenario);
    const edges = this.buildScenarioEdges(scenario);
    this.nodes.set(nodes);
    this.edges.set(edges);
    this.zones.set([]);
    this.roundChecklist.set([]);
    this.apiEndpoints.set(this.buildScenarioApiEndpoints(scenario));
    this.dataEntities.set(this.buildScenarioDataEntities(scenario));
    this.roundActivePhase.set(0);
    const defaultId = nodes[2]?.id ?? nodes[0]?.id ?? null;
    this.selectedNodeId.set(defaultId);
    this.selectedNodeIds.set(defaultId ? [defaultId] : []);
    this.selectedEdgeId.set(null);
    this.selectedZoneId.set(null);

    if (scenario === 'ticket-booking') {
      this.setLoadProfile('peak');
    } else if (scenario === 'url-shortener') {
      this.setCustomRps(14000);
    } else if (scenario === 'video-streaming') {
      this.setCustomRps(16000);
    } else if (scenario === 'ecommerce-platform') {
      this.setCustomRps(12000);
    } else if (scenario === 'event-observability') {
      this.setCustomRps(22000);
    } else {
      this.setCustomRps(9000);
    }

    this.announce(`Loaded ${scenario} sample topology.`);
  }

  clearCanvas(): void {
    if (this.nodes().length > 0 || this.edges().length > 0 || this.zones().length > 0) {
      this.snapshotForUndo();
    }
    this.stopRequestTrace();
    this.nodes.set([]);
    this.edges.set([]);
    this.zones.set([]);
    this.clearSelection();
    this.announce('Cleared canvas.');
  }

  autoLayoutCanvas(): void {
    const nodes = this.nodes();
    if (nodes.length === 0) return;
    this.snapshotForUndo();

    const edges = this.edges();
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const inDegree = new Map<string, number>();
    const outEdges = new Map<string, ArchEdge[]>();
    const inParents = new Map<string, string[]>();

    for (const n of nodes) {
      inDegree.set(n.id, 0);
      outEdges.set(n.id, []);
      inParents.set(n.id, []);
    }

    for (const e of edges) {
      if (!nodeMap.has(e.sourceId) || !nodeMap.has(e.targetId) || e.sourceId === e.targetId)
        continue;
      inDegree.set(e.targetId, (inDegree.get(e.targetId) ?? 0) + 1);
      outEdges.get(e.sourceId)!.push(e);
      inParents.get(e.targetId)!.push(e.sourceId);
    }

    const kindTierPrior: Record<NodeKind, number> = {
      client: 0,
      cdn: 1,
      'rate-limiter': 1,
      'load-balancer': 2,
      'api-gateway': 2,
      'app-server': 3,
      'message-queue': 4,
      'pub-sub': 4,
      worker: 5,
      redis: 6,
      'sql-db': 6,
      'nosql-db': 6,
      'object-storage': 6,
      'search-index': 6,
      notification: 6,
      monitoring: 6,
      dns: 1,
      waf: 1,
      'auth-service': 3,
      'websocket-gateway': 3,
      'stream-processor': 5,
      'vector-db': 6,
    };

    const layer = new Map<string, number>();
    for (const n of nodes) {
      const hasEdges = (inDegree.get(n.id) ?? 0) > 0 || (outEdges.get(n.id)?.length ?? 0) > 0;
      layer.set(n.id, hasEdges ? 0 : Math.min(4, kindTierPrior[n.kind]));
    }

    // Longest-path topological relaxation bounded cleanly for cyclic graphs
    const maxPasses = Math.min(nodes.length * 2, 24);
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false;
      for (const e of edges) {
        if (e.sourceId === e.targetId) continue;
        const srcL = layer.get(e.sourceId);
        const dstL = layer.get(e.targetId);
        if (srcL === undefined || dstL === undefined) continue;
        const nextL = Math.min(nodes.length - 1, srcL + 1);
        if (nextL > dstL) {
          layer.set(e.targetId, nextL);
          changed = true;
        }
      }
      if (!changed) break;
    }

    // Compact used columns sequentially (0..K-1) while keeping logical ordering
    const rawCols = Array.from(new Set(layer.values())).sort((a, b) => a - b);
    const colRemap = new Map(rawCols.map((c, idx) => [c, idx]));

    const columns = new Map<number, ArchNode[]>();
    for (const n of nodes) {
      const c = colRemap.get(layer.get(n.id) ?? 0) ?? 0;
      if (!columns.has(c)) columns.set(c, []);
      columns.get(c)!.push(n);
    }

    // Sort first column by architectural tier then current Y, then refine each column by parent barycenter
    const colIndices = Array.from(columns.keys()).sort((a, b) => a - b);
    const rowIndexMap = new Map<string, number>();

    for (const c of colIndices) {
      const list = columns.get(c)!;
      list.sort((a, b) => {
        if (c > 0) {
          const parentsA = (inParents.get(a.id) ?? []).filter(
            (pid) => (colRemap.get(layer.get(pid) ?? 0) ?? 0) < c,
          );
          const parentsB = (inParents.get(b.id) ?? []).filter(
            (pid) => (colRemap.get(layer.get(pid) ?? 0) ?? 0) < c,
          );
          const baryA =
            parentsA.length > 0
              ? parentsA.reduce((sum, pid) => sum + (rowIndexMap.get(pid) ?? 0), 0) /
                parentsA.length
              : a.y / 140;
          const baryB =
            parentsB.length > 0
              ? parentsB.reduce((sum, pid) => sum + (rowIndexMap.get(pid) ?? 0), 0) /
                parentsB.length
              : b.y / 140;
          if (Math.abs(baryA - baryB) > 0.05) return baryA - baryB;
        }
        const tierDiff = kindTierPrior[a.kind] - kindTierPrior[b.kind];
        if (tierDiff !== 0) return tierDiff;
        if (a.y !== b.y) return a.y - b.y;
        return a.label.localeCompare(b.label);
      });
      list.forEach((n, idx) => rowIndexMap.set(n.id, idx));
    }

    const colCount = Math.max(1, colIndices.length);
    const colStep =
      colCount <= 1
        ? 350
        : Math.max(360, Math.min(480, Math.floor((1760 - 44 - 276) / (colCount - 1))));
    const rowStep = 164;
    const nodeHeight = 116;
    const maxRows = Math.max(...Array.from(columns.values()).map((c) => c.length));
    const stageCenterY = Math.max(260, (maxRows * rowStep) / 2 + 44);

    const nextPositions = new Map<string, { x: number; y: number }>();
    colIndices.forEach((c, colPosition) => {
      const list = columns.get(c)!;
      const colHeight = (list.length - 1) * rowStep + nodeHeight;
      const startY = Math.max(44, Math.round(stageCenterY - colHeight / 2));
      const x = Math.round(44 + colPosition * colStep);
      list.forEach((n, idx) => {
        nextPositions.set(n.id, {
          x,
          y: startY + idx * rowStep,
        });
      });
    });

    this.nodes.update((list) =>
      list.map((n) => {
        const pos = nextPositions.get(n.id);
        return pos ? { ...n, x: pos.x, y: pos.y } : n;
      }),
    );

    // Automatically orient edge ports cleanly to eliminate twisted lines
    this.edges.update((list) =>
      list.map((e) => {
        const src = nextPositions.get(e.sourceId);
        const dst = nextPositions.get(e.targetId);
        if (!src || !dst) return e;

        let sourcePort: PortSide = 'right';
        let targetPort: PortSide = 'left';

        if (dst.x > src.x + 120) {
          sourcePort = 'right';
          targetPort = 'left';
        } else if (dst.x < src.x - 120) {
          sourcePort = 'bottom';
          targetPort = 'bottom';
        } else if (dst.y >= src.y) {
          sourcePort = 'bottom';
          targetPort = 'top';
        } else {
          sourcePort = 'top';
          targetPort = 'bottom';
        }
        return { ...e, sourcePort, targetPort };
      }),
    );

    this.announce('Formatted canvas nodes cleanly.');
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
    const overloadedNodes = nodes.filter((n) => telem.nodeMetrics[n.id]?.status === 'overloaded');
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

    const overallScore = Math.min(100, coverageScore + loadScore + resilienceScore + docsScore);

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
    const scenarioServiceOverrides: Record<string, string> = {
      'us-app': 'aws-lambda',
      'us-rds': 'upstash-redis',
      'us-sql': 'aws-aurora',
      'rc-app': 'aws-eks',
      'rc-mq': 'confluent-kafka',
      'tb-app': 'aws-ecs-fargate',
      'tb-rds': 'aws-elasticache',
      'tb-sql': 'aws-aurora',
      'vs-cdn': 'aws-cloudfront',
      'vs-rl': 'aws-waf',
      'vs-gw': 'aws-api-gateway',
      'vs-mon': 'aws-cloudwatch',
      'vs-play': 'aws-ecs-fargate',
      'vs-ingest': 'aws-lambda',
      'vs-mq': 'aws-msk',
      'vs-rds': 'aws-elasticache',
      'vs-search': 'aws-opensearch',
      'vs-meta': 'aws-dynamodb',
      'vs-wrk': 'aws-batch',
      'vs-s3': 'amazon-s3',
      'ec-cdn': 'cloudflare-cdn',
      'ec-rl': 'cloudflare-waf',
      'ec-cat': 'gcp-cloud-run',
      'ec-pay': 'aws-ecs-fargate',
      'ec-rds': 'aws-elasticache',
      'ec-sql': 'aws-aurora',
      'ec-wrk': 'aws-lambda-async',
      'ec-notif': 'aws-ses',
      'eo-cli': 'otel-agent',
      'eo-lb': 'gcp-cloud-lb',
      'eo-ps': 'gcp-pubsub',
      'eo-wrk': 'temporal-worker',
      'eo-search': 'elasticsearch',
      'eo-nosql': 'apache-cassandra',
      'eo-s3': 'amazon-s3',
      'eo-notif': 'pagerduty',
    };

    return this.buildRawScenarioNodes(scenario).map((node) => {
      const preset = resolveCloudServicePreset(node.kind, scenarioServiceOverrides[node.id]);
      return {
        ...node,
        serviceId: preset.id,
        serviceName: preset.name,
        costPerReplica:
          preset.suggestedCostPerReplica ?? this.getPaletteMeta(node.kind).costPerReplica,
      };
    });
  }

  private buildRawScenarioNodes(scenario: SampleScenarioId): Omit<ArchNode, 'costPerReplica'>[] {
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

    if (scenario === 'video-streaming') {
      return [
        {
          id: 'vs-cli',
          kind: 'client',
          label: 'Viewers & Creators',
          x: 36,
          y: 265,
          replicas: 1,
          capacityPerReplica: 60000,
          role: 'Adaptive HLS Players',
          notes: 'Global adaptive bitrate playback & 4K creator uploads.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-cdn',
          kind: 'cdn',
          label: 'Global Edge CDN',
          x: 386,
          y: 160,
          replicas: 3,
          capacityPerReplica: 12000,
          role: 'HLS Edge POP Cache',
          notes: 'Serves 84% of hot video chunks directly from edge PoPs.',
          cacheHitRatio: 84,
          ttlSeconds: 86400,
          isFailed: false,
        },
        {
          id: 'vs-rl',
          kind: 'rate-limiter',
          label: 'Upload Quota Guard',
          x: 386,
          y: 380,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Token Bucket Guard',
          notes: 'Throttles abusive upload bursts before origin ingestion.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-gw',
          kind: 'api-gateway',
          label: 'Control Plane Gateway',
          x: 736,
          y: 265,
          replicas: 3,
          capacityPerReplica: 9000,
          role: 'JWT Auth + Routing',
          notes: 'Validates playback DRM tokens and signs upload URLs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-mon',
          kind: 'monitoring',
          label: 'Playback QoE Telemetry',
          x: 736,
          y: 55,
          replicas: 2,
          capacityPerReplica: 12000,
          role: 'Startup Latency & Rebuffer Metrics',
          notes: 'Captures CDN cache ratios and ABR bitrate switch telemetry.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-play',
          kind: 'app-server',
          label: 'Playback & Catalog API',
          x: 1086,
          y: 110,
          replicas: 3,
          capacityPerReplica: 3000,
          role: 'Manifest & Recommendation Service',
          notes: 'Builds HLS master manifests and personalized feed metadata.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-ingest',
          kind: 'app-server',
          label: 'Upload & Ingest API',
          x: 1086,
          y: 390,
          replicas: 3,
          capacityPerReplica: 3000,
          role: 'Multipart Chunk Orchestrator',
          notes: 'Commits raw uploads and enqueues DAG transcoding jobs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-mq',
          kind: 'message-queue',
          label: 'Kafka Transcode Bus',
          x: 1086,
          y: 580,
          replicas: 3,
          capacityPerReplica: 12000,
          role: 'Partitioned Transcode Queue',
          notes: 'Shards GOP segments across GPU worker pools.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-rds',
          kind: 'redis',
          label: 'Redis Manifest Cache',
          x: 1436,
          y: 40,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Hot Playlist & Session Cache',
          notes: 'Keeps trending manifests and entitlement keys in RAM.',
          cacheHitRatio: 86,
          ttlSeconds: 600,
          isFailed: false,
        },
        {
          id: 'vs-search',
          kind: 'search-index',
          label: 'Video Search Index',
          x: 1436,
          y: 185,
          replicas: 2,
          capacityPerReplica: 6000,
          role: 'Inverted Title & Tag Search',
          notes: 'Full-text autocomplete and channel catalog discovery.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-meta',
          kind: 'nosql-db',
          label: 'Video Metadata NoSQL',
          x: 1436,
          y: 330,
          replicas: 3,
          capacityPerReplica: 5000,
          role: 'Wide-Column Video Catalog',
          notes: 'Multi-region video IDs, captions, and transcode states.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-wrk',
          kind: 'worker',
          label: 'FFmpeg Transcode Fleet',
          x: 1436,
          y: 475,
          replicas: 4,
          capacityPerReplica: 3000,
          role: 'Multi-Bitrate Encode Workers',
          notes: 'Generates 4K/1080p/720p HLS & thumbnail sprites.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'vs-s3',
          kind: 'object-storage',
          label: 'HLS Segments S3',
          x: 1436,
          y: 620,
          replicas: 3,
          capacityPerReplica: 8000,
          role: 'Durable Media Origin Buckets',
          notes: 'Immutable segmented media objects + lifecycle archive.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
      ];
    }

    if (scenario === 'ecommerce-platform') {
      return [
        {
          id: 'ec-cli',
          kind: 'client',
          label: 'Global Shoppers',
          x: 36,
          y: 265,
          replicas: 1,
          capacityPerReplica: 60000,
          role: 'Web, iOS & Android Apps',
          notes: 'Multi-region browsing, cart mutations, and flash checkouts.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-cdn',
          kind: 'cdn',
          label: 'Storefront Edge CDN',
          x: 386,
          y: 145,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Catalog Static + Asset Edge',
          notes: 'Caches product media and landing storefront fragments.',
          cacheHitRatio: 78,
          ttlSeconds: 1800,
          isFailed: false,
        },
        {
          id: 'ec-rl',
          kind: 'rate-limiter',
          label: 'Bot & Checkout Shield',
          x: 386,
          y: 385,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Distributed Token Bucket',
          notes: 'Protects sneaker/flash-drop checkout endpoints from bots.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-gw',
          kind: 'api-gateway',
          label: 'Edge API Gateway',
          x: 736,
          y: 265,
          replicas: 3,
          capacityPerReplica: 9000,
          role: 'Auth, TLS & Canary Routing',
          notes: 'Splits read storefront traffic from transactional checkout.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-cat',
          kind: 'app-server',
          label: 'Catalog & Search API',
          x: 1086,
          y: 105,
          replicas: 3,
          capacityPerReplica: 3000,
          role: 'Stateless Storefront Pods',
          notes: 'Serves SKU pricing, inventory badges, and faceted search.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-pay',
          kind: 'app-server',
          label: 'Cart & Checkout API',
          x: 1086,
          y: 315,
          replicas: 3,
          capacityPerReplica: 3000,
          role: 'Idempotent Payment Orchestrator',
          notes: 'Two-phase inventory reserve + PSP payment idempotency keys.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-mq',
          kind: 'message-queue',
          label: 'Order Events Kafka',
          x: 1086,
          y: 525,
          replicas: 3,
          capacityPerReplica: 10000,
          role: 'Outbox CDC Event Stream',
          notes: 'Guaranteed at-least-once order confirmation events.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-rds',
          kind: 'redis',
          label: 'Redis Cart & Flash Cache',
          x: 1436,
          y: 40,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Session + Atomic Inventory Counter',
          notes: 'Sub-millisecond cart state and atomic SKU stock decrements.',
          cacheHitRatio: 82,
          ttlSeconds: 900,
          isFailed: false,
        },
        {
          id: 'ec-search',
          kind: 'search-index',
          label: 'Product Search Index',
          x: 1436,
          y: 185,
          replicas: 2,
          capacityPerReplica: 6000,
          role: 'Faceted OpenSearch Cluster',
          notes: 'Brand, size, price-range filters and typo tolerance.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-sql',
          kind: 'sql-db',
          label: 'Orders & Ledger SQL',
          x: 1436,
          y: 330,
          replicas: 3,
          capacityPerReplica: 2500,
          role: 'Multi-Region ACID Primary + Replicas',
          notes: 'Transactional order ledger, refunds, and inventory locks.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-wrk',
          kind: 'worker',
          label: 'Fulfillment & Invoice Pods',
          x: 1436,
          y: 475,
          replicas: 3,
          capacityPerReplica: 3000,
          role: 'ERP Sync & Tax Workers',
          notes: 'Assigns warehouse shipments, tax invoices, and webhooks.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'ec-notif',
          kind: 'notification',
          label: 'Receipt & SMS Gateway',
          x: 1436,
          y: 620,
          replicas: 2,
          capacityPerReplica: 8000,
          role: 'Email / Push / Webhook Delivery',
          notes: 'Sends order receipts and live delivery status pushes.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
      ];
    }

    if (scenario === 'event-observability') {
      return [
        {
          id: 'eo-cli',
          kind: 'client',
          label: 'Telemetry & Edge Agents',
          x: 36,
          y: 265,
          replicas: 1,
          capacityPerReplica: 60000,
          role: 'OpenTelemetry Collectors',
          notes: 'Streams high-volume traces, metrics, and JSON audit logs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-lb',
          kind: 'load-balancer',
          label: 'Regional Ingest LB',
          x: 386,
          y: 265,
          replicas: 3,
          capacityPerReplica: 12000,
          role: 'L7 Anycast gRPC & HTTP',
          notes: 'Handles persistent gRPC telemetry streams across PoPs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-rl',
          kind: 'rate-limiter',
          label: 'Tenant Quota Guard',
          x: 736,
          y: 145,
          replicas: 3,
          capacityPerReplica: 12000,
          role: 'Per-Org Sampling & Quotas',
          notes: 'Prevents noisy-neighbor log spikes via tail sampling.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-gw',
          kind: 'api-gateway',
          label: 'Query & Trace API',
          x: 736,
          y: 385,
          replicas: 2,
          capacityPerReplica: 12000,
          role: 'RBAC Dashboard Gateway',
          notes: 'Serves federated Lucene/PromQL queries with tenant isolation.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-mq',
          kind: 'message-queue',
          label: 'Kafka Partitioned Log',
          x: 1086,
          y: 110,
          replicas: 4,
          capacityPerReplica: 12000,
          role: 'Append-Only Ingestion Buffer',
          notes: '7-day retention shock absorber for 10x incident bursts.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-ps',
          kind: 'pub-sub',
          label: 'Alert Rules Pub/Sub',
          x: 1086,
          y: 295,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Streaming Threshold Matcher',
          notes: 'Evaluates SLO burn alerts across real-time metric windows.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-wrk',
          kind: 'worker',
          label: 'Stream Rollup Workers',
          x: 1086,
          y: 485,
          replicas: 4,
          capacityPerReplica: 4000,
          role: 'PII Scrub & Parquet Compaction',
          notes: 'Downsamples 1s gauges into 1m rollups and indexes logs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-rds',
          kind: 'redis',
          label: 'Hot Metrics Cache',
          x: 1436,
          y: 40,
          replicas: 2,
          capacityPerReplica: 15000,
          role: 'Dashboard Query Result Cache',
          notes: 'Caches 15-minute live dashboard tiles for sub-10ms loads.',
          cacheHitRatio: 85,
          ttlSeconds: 60,
          isFailed: false,
        },
        {
          id: 'eo-search',
          kind: 'search-index',
          label: 'Full-Text Log Index',
          x: 1436,
          y: 185,
          replicas: 3,
          capacityPerReplica: 6000,
          role: 'Hot NVMe Search Shards',
          notes: 'Hot 14-day indexed trace spans and structured error logs.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-nosql',
          kind: 'nosql-db',
          label: 'Time-Series Columnar DB',
          x: 1436,
          y: 330,
          replicas: 4,
          capacityPerReplica: 5000,
          role: 'Wide-Column Time-Series Cluster',
          notes: 'High-write Gorilla/ZSTD compressed metrics storage.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-s3',
          kind: 'object-storage',
          label: 'Cold Parquet Archive S3',
          x: 1436,
          y: 480,
          replicas: 3,
          capacityPerReplica: 8000,
          role: '365-Day Compliance Bucket',
          notes: 'Columnar Parquet partitions for ad-hoc replay and audits.',
          cacheHitRatio: 0,
          ttlSeconds: 0,
          isFailed: false,
        },
        {
          id: 'eo-notif',
          kind: 'notification',
          label: 'Incident Pager & Hooks',
          x: 1436,
          y: 630,
          replicas: 2,
          capacityPerReplica: 8000,
          role: 'PagerDuty / Slack / Webhook',
          notes: 'Routes Sev-1 SLO breach pages and auto-remediation hooks.',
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

    if (scenario === 'video-streaming') {
      return [
        {
          id: 'vs-e1',
          sourceId: 'vs-cli',
          targetId: 'vs-cdn',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'HLS Playback',
          protocol: 'cache',
        },
        {
          id: 'vs-e2',
          sourceId: 'vs-cli',
          targetId: 'vs-rl',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Upload / API',
          protocol: 'sync-http',
        },
        {
          id: 'vs-e3',
          sourceId: 'vs-cdn',
          targetId: 'vs-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Origin Miss',
          protocol: 'sync-http',
        },
        {
          id: 'vs-e4',
          sourceId: 'vs-rl',
          targetId: 'vs-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Allowed Req',
          protocol: 'sync-http',
        },
        {
          id: 'vs-e5',
          sourceId: 'vs-gw',
          targetId: 'vs-mon',
          sourcePort: 'top',
          targetPort: 'bottom',
          label: 'QoE Metrics',
          protocol: 'async-queue',
        },
        {
          id: 'vs-e6',
          sourceId: 'vs-gw',
          targetId: 'vs-play',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Playback Route',
          protocol: 'sync-http',
        },
        {
          id: 'vs-e7',
          sourceId: 'vs-gw',
          targetId: 'vs-ingest',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Ingest Route',
          protocol: 'sync-http',
        },
        {
          id: 'vs-e8',
          sourceId: 'vs-play',
          targetId: 'vs-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Manifest Cache',
          protocol: 'cache',
        },
        {
          id: 'vs-e9',
          sourceId: 'vs-play',
          targetId: 'vs-search',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Catalog Query',
          protocol: 'db-rw',
        },
        {
          id: 'vs-e10',
          sourceId: 'vs-play',
          targetId: 'vs-meta',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Metadata Read',
          protocol: 'db-rw',
        },
        {
          id: 'vs-e11',
          sourceId: 'vs-ingest',
          targetId: 'vs-mq',
          sourcePort: 'bottom',
          targetPort: 'top',
          label: 'Transcode Job',
          protocol: 'async-queue',
        },
        {
          id: 'vs-e12',
          sourceId: 'vs-ingest',
          targetId: 'vs-s3',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Raw Upload',
          protocol: 'db-rw',
        },
        {
          id: 'vs-e13',
          sourceId: 'vs-mq',
          targetId: 'vs-wrk',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Consume GOP',
          protocol: 'async-queue',
        },
        {
          id: 'vs-e14',
          sourceId: 'vs-wrk',
          targetId: 'vs-s3',
          sourcePort: 'bottom',
          targetPort: 'top',
          label: 'Write Segments',
          protocol: 'db-rw',
        },
        {
          id: 'vs-e15',
          sourceId: 'vs-wrk',
          targetId: 'vs-meta',
          sourcePort: 'top',
          targetPort: 'bottom',
          label: 'Update State',
          protocol: 'db-rw',
        },
      ];
    }

    if (scenario === 'ecommerce-platform') {
      return [
        {
          id: 'ec-e1',
          sourceId: 'ec-cli',
          targetId: 'ec-cdn',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Storefront Browse',
          protocol: 'cache',
        },
        {
          id: 'ec-e2',
          sourceId: 'ec-cli',
          targetId: 'ec-rl',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Checkout Burst',
          protocol: 'sync-http',
        },
        {
          id: 'ec-e3',
          sourceId: 'ec-cdn',
          targetId: 'ec-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Catalog Miss',
          protocol: 'sync-http',
        },
        {
          id: 'ec-e4',
          sourceId: 'ec-rl',
          targetId: 'ec-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Verified Traffic',
          protocol: 'sync-http',
        },
        {
          id: 'ec-e5',
          sourceId: 'ec-gw',
          targetId: 'ec-cat',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Catalog Route',
          protocol: 'sync-http',
        },
        {
          id: 'ec-e6',
          sourceId: 'ec-gw',
          targetId: 'ec-pay',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Checkout Route',
          protocol: 'sync-http',
        },
        {
          id: 'ec-e7',
          sourceId: 'ec-cat',
          targetId: 'ec-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'SKU Cache',
          protocol: 'cache',
        },
        {
          id: 'ec-e8',
          sourceId: 'ec-cat',
          targetId: 'ec-search',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Faceted Search',
          protocol: 'db-rw',
        },
        {
          id: 'ec-e9',
          sourceId: 'ec-pay',
          targetId: 'ec-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Cart / Lock',
          protocol: 'lock',
        },
        {
          id: 'ec-e10',
          sourceId: 'ec-pay',
          targetId: 'ec-sql',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'ACID Order',
          protocol: 'db-rw',
        },
        {
          id: 'ec-e11',
          sourceId: 'ec-pay',
          targetId: 'ec-mq',
          sourcePort: 'bottom',
          targetPort: 'top',
          label: 'Outbox Event',
          protocol: 'async-queue',
        },
        {
          id: 'ec-e12',
          sourceId: 'ec-mq',
          targetId: 'ec-wrk',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Fulfill Order',
          protocol: 'async-queue',
        },
        {
          id: 'ec-e13',
          sourceId: 'ec-wrk',
          targetId: 'ec-sql',
          sourcePort: 'top',
          targetPort: 'bottom',
          label: 'Update Shipment',
          protocol: 'db-rw',
        },
        {
          id: 'ec-e14',
          sourceId: 'ec-wrk',
          targetId: 'ec-notif',
          sourcePort: 'bottom',
          targetPort: 'top',
          label: 'Send Receipt',
          protocol: 'async-queue',
        },
      ];
    }

    if (scenario === 'event-observability') {
      return [
        {
          id: 'eo-e1',
          sourceId: 'eo-cli',
          targetId: 'eo-lb',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'OTLP gRPC',
          protocol: 'sync-http',
        },
        {
          id: 'eo-e2',
          sourceId: 'eo-lb',
          targetId: 'eo-rl',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Ingest Write',
          protocol: 'sync-http',
        },
        {
          id: 'eo-e3',
          sourceId: 'eo-lb',
          targetId: 'eo-gw',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Dashboard Read',
          protocol: 'sync-http',
        },
        {
          id: 'eo-e4',
          sourceId: 'eo-rl',
          targetId: 'eo-mq',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Append Stream',
          protocol: 'async-queue',
        },
        {
          id: 'eo-e5',
          sourceId: 'eo-rl',
          targetId: 'eo-ps',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Alert Eval',
          protocol: 'async-queue',
        },
        {
          id: 'eo-e6',
          sourceId: 'eo-mq',
          targetId: 'eo-wrk',
          sourcePort: 'bottom',
          targetPort: 'top',
          label: 'Consume Batch',
          protocol: 'async-queue',
        },
        {
          id: 'eo-e7',
          sourceId: 'eo-ps',
          targetId: 'eo-notif',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'SLO Breach',
          protocol: 'async-queue',
        },
        {
          id: 'eo-e8',
          sourceId: 'eo-wrk',
          targetId: 'eo-search',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Index Logs',
          protocol: 'db-rw',
        },
        {
          id: 'eo-e9',
          sourceId: 'eo-wrk',
          targetId: 'eo-nosql',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Write Rollups',
          protocol: 'db-rw',
        },
        {
          id: 'eo-e10',
          sourceId: 'eo-wrk',
          targetId: 'eo-s3',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Flush Parquet',
          protocol: 'db-rw',
        },
        {
          id: 'eo-e11',
          sourceId: 'eo-gw',
          targetId: 'eo-rds',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Query Cache',
          protocol: 'cache',
        },
        {
          id: 'eo-e12',
          sourceId: 'eo-gw',
          targetId: 'eo-search',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'Search Spans',
          protocol: 'db-rw',
        },
        {
          id: 'eo-e13',
          sourceId: 'eo-gw',
          targetId: 'eo-nosql',
          sourcePort: 'right',
          targetPort: 'left',
          label: 'PromQL Read',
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
    if (
      targetKind === 'message-queue' ||
      targetKind === 'pub-sub' ||
      targetKind === 'stream-processor'
    ) {
      return { protocol: 'async-queue', label: 'Async Event' };
    }
    if (targetKind === 'worker' || targetKind === 'notification') {
      return { protocol: 'async-queue', label: 'Dispatch Job' };
    }
    if (targetKind === 'auth-service') {
      return { protocol: 'sync-http', label: 'Auth Check' };
    }
    if (targetKind === 'websocket-gateway') {
      return { protocol: 'sync-http', label: 'WS Upgrade' };
    }
    if (
      targetKind === 'sql-db' ||
      targetKind === 'nosql-db' ||
      targetKind === 'object-storage' ||
      targetKind === 'search-index' ||
      targetKind === 'vector-db'
    ) {
      return sourceKind === targetKind
        ? { protocol: 'replication', label: 'Replication' }
        : { protocol: 'db-rw', label: 'Read / Write' };
    }
    return { protocol: 'sync-http', label: 'HTTPS / REST' };
  }

  private defaultApiServiceId(): string | null {
    const preferred = this.nodes().find(
      (node) =>
        node.kind === 'api-gateway' || node.kind === 'app-server' || node.kind === 'load-balancer',
    );
    return preferred?.id ?? this.nodes()[0]?.id ?? null;
  }

  private buildEntitySeed(
    id: string,
    name: string,
    description = '',
    fields: EntityField[] = [],
    relations: EntityRelation[] = [],
  ): DataEntity {
    return {
      id,
      name,
      description,
      fields: fields.length > 0 ? fields : [seedField(`${id}-id`, 'id', 'uuid', true, false)],
      relations,
    };
  }

  private buildScenarioApiEndpoints(scenario: SampleScenarioId): ApiEndpoint[] {
    if (scenario === 'url-shortener') {
      return [
        seedApi(
          'us-api-create',
          'POST',
          '/v1/links',
          'Create short link',
          'us-app',
          'user',
          'Mint a short code for a long URL with optional expiry.',
          'longUrl: string\ncustomAlias?: string\nexpiresAt?: string',
          'code: string\nshortUrl: string\nexpiresAt: string | null',
          '201 Created\n400 Invalid URL\n409 Alias already taken',
        ),
        seedApi(
          'us-api-redirect',
          'GET',
          '/:code',
          'Redirect short link',
          'us-app',
          'public',
          'Resolve a short code and redirect the caller.',
          'code: string (path)',
          'HTTP 302 with Location header',
          '302 Found\n404 Unknown code\n410 Link expired',
        ),
        seedApi(
          'us-api-stats',
          'GET',
          '/v1/links/:code/stats',
          'Read click analytics',
          'us-app',
          'user',
          'Aggregate click counts over a time window.',
          'code: string (path)\nfrom?: string\nto?: string',
          'clicks: number\ncountries: [{ country, clicks }]\ntopReferrers: [{ referrer, clicks }]',
          '200 OK\n403 Not owner\n404 Unknown code',
        ),
      ];
    }

    if (scenario === 'realtime-chat') {
      return [
        seedApi(
          'rc-api-socket',
          'WS',
          '/v1/ws',
          'Realtime chat socket',
          'rc-lb',
          'user',
          'Upgrade to a persistent WebSocket for live events.',
          'Authorization: Bearer <jwt>\nSec-WebSocket-Protocol: chat.v1',
          'message.created\nmessage.read\npresence.updated',
          '101 Switching Protocols\n401 Unauthorized\n429 Connection limit',
        ),
        seedApi(
          'rc-api-send',
          'POST',
          '/v1/channels/:channelId/messages',
          'Send message',
          'rc-app',
          'user',
          'Append a message and fan it out to channel members.',
          'clientMessageId: string\nbody: string\ncontentType: text | markdown',
          'messageId: string\nsequence: number\nsentAt: string',
          '201 Created\n403 Not a member\n429 Slow down',
        ),
        seedApi(
          'rc-api-history',
          'GET',
          '/v1/channels/:channelId/messages',
          'Read message history',
          'rc-app',
          'user',
          'Page backwards through persisted channel history.',
          'channelId: string (path)\nbefore?: string\nlimit?: number',
          'messages: [{ messageId, senderId, body, sentAt }]\nnextCursor: string | null',
          '200 OK\n403 Not a member\n404 Unknown channel',
        ),
      ];
    }

    if (scenario === 'video-streaming') {
      return [
        seedApi(
          'vs-api-upload',
          'POST',
          '/v1/uploads',
          'Create multipart upload',
          'vs-ingest',
          'user',
          'Request signed part URLs for a new video upload.',
          'filename: string\nsizeBytes: number\ncontentType: string',
          'videoId: string\nuploadId: string\npartUrls: string[]',
          '201 Created\n400 Unsupported media\n413 File too large',
        ),
        seedApi(
          'vs-api-transcode',
          'POST',
          '/v1/videos/:videoId/transcode',
          'Start transcode job',
          'vs-ingest',
          'service',
          'Queue a multi-bitrate HLS transcode job.',
          'videoId: string (path)\nprofiles: [240p, 480p, 720p, 1080p]',
          'jobId: string\nstatus: queued',
          '202 Accepted\n404 Unknown video\n409 Job already running',
        ),
        seedApi(
          'vs-api-manifest',
          'GET',
          '/v1/videos/:videoId/manifest',
          'Fetch playback manifest',
          'vs-cdn',
          'public',
          'Resolve the closest CDN manifest for adaptive playback.',
          'videoId: string (path)\nregion?: string',
          'manifestUrl: string\nttlSeconds: number\nvariants: [{ height, bitrateKbps }]',
          '200 OK\n404 Not published\n451 Unavailable in region',
        ),
      ];
    }

    if (scenario === 'ecommerce-platform') {
      return [
        seedApi(
          'ec-api-products',
          'GET',
          '/v1/catalog/products',
          'Search catalog',
          'ec-cat',
          'public',
          'Search and filter the product catalog.',
          'query?: string\ncategory?: string\ncursor?: string\nlimit?: number',
          'products: [{ productId, title, priceCents, availability }]\nnextCursor: string | null',
          '200 OK\n429 Rate limited',
        ),
        seedApi(
          'ec-api-cart',
          'POST',
          '/v1/cart/items',
          'Add cart item',
          'ec-gw',
          'user',
          'Add or update a product quantity in the active cart.',
          'productId: string\nquantity: number',
          'cartId: string\nitemCount: number\nsubtotalCents: number',
          '200 OK\n409 Out of stock\n422 Invalid quantity',
        ),
        seedApi(
          'ec-api-order',
          'POST',
          '/v1/orders',
          'Place order',
          'ec-gw',
          'user',
          'Create an idempotent order from the current cart.',
          'cartId: string\nidempotencyKey: string\npaymentMethodId: string',
          'orderId: string\nstatus: placed | pending_payment\ntotalCents: number',
          '201 Created\n402 Payment required\n409 Cart changed',
        ),
        seedApi(
          'ec-api-payment',
          'POST',
          '/v1/payments/authorize',
          'Authorize payment',
          'ec-pay',
          'service',
          'Internal call to authorize a payment before order confirmation.',
          'orderId: string\namountCents: number\nidempotencyKey: string',
          'paymentId: string\nstatus: authorized | declined',
          '200 OK\n402 Declined\n409 Duplicate request',
        ),
      ];
    }

    if (scenario === 'event-observability') {
      return [
        seedApi(
          'eo-api-metrics',
          'POST',
          '/v1/ingest/metrics',
          'Ingest metric batch',
          'eo-gw',
          'service',
          'Accept a bounded batch of time-series points.',
          'resource: { service, region, host }\npoints: [{ name, value, at, tags }]',
          'accepted: number\nrejected: number\nretryAfterMs?: number',
          '202 Accepted\n413 Batch too large\n429 Ingest limited',
        ),
        seedApi(
          'eo-api-logs',
          'POST',
          '/v1/ingest/logs',
          'Ingest log batch',
          'eo-gw',
          'service',
          'Accept structured logs with sampling metadata.',
          'resource: { service, region }\nentries: [{ level, message, at, traceId }]',
          'accepted: number\nrejected: number',
          '202 Accepted\n413 Batch too large\n429 Ingest limited',
        ),
        seedApi(
          'eo-api-incidents',
          'GET',
          '/v1/incidents',
          'List incidents',
          'eo-gw',
          'user',
          'List open and recent incidents for the workspace.',
          'status?: open | acknowledged | resolved\nservice?: string\nlimit?: number',
          'incidents: [{ incidentId, severity, status, startedAt, service }]',
          '200 OK\n403 Missing workspace role',
        ),
        seedApi(
          'eo-api-ack',
          'POST',
          '/v1/alerts/:alertId/ack',
          'Acknowledge alert',
          'eo-gw',
          'user',
          'Acknowledge an alert and assign the responder.',
          'alertId: string (path)\nassigneeId?: string',
          'alertId: string\nstatus: acknowledged\nacknowledgedAt: string',
          '200 OK\n404 Unknown alert\n409 Already resolved',
        ),
      ];
    }

    return [
      seedApi(
        'tb-api-seats',
        'GET',
        '/v1/events/:eventId/seats',
        'List available seats',
        'tb-app',
        'public',
        'Return the current seat map for an event.',
        'eventId: string (path)\nsection?: string',
        'seats: [{ seatId, section, row, number, priceCents, status }]',
        '200 OK\n404 Event not found',
      ),
      seedApi(
        'tb-api-book',
        'POST',
        '/v1/bookings',
        'Create booking hold',
        'tb-app',
        'user',
        'Atomically hold seats and create a short-lived booking.',
        'eventId: string\nseatIds: string[]\nidempotencyKey: string',
        'bookingId: string\nstatus: held\nexpiresAt: string\ntotalCents: number',
        '201 Created\n409 Seat unavailable\n429 Rate limited',
      ),
      seedApi(
        'tb-api-booking',
        'GET',
        '/v1/bookings/:bookingId',
        'Get booking status',
        'tb-app',
        'user',
        'Read the current hold or payment state for a booking.',
        'bookingId: string (path)',
        'bookingId: string\nstatus: held | paid | expired\nseats: string[]\ntotalCents: number\nexpiresAt: string',
        '200 OK\n403 Not owner\n404 Not found',
      ),
    ];
  }

  private buildScenarioDataEntities(scenario: SampleScenarioId): DataEntity[] {
    if (scenario === 'url-shortener') {
      return [
        this.buildEntitySeed(
          'us-ent-link',
          'Link',
          'Short-code mapping and ownership.',
          [
            seedField('us-ent-link-f1', 'id', 'uuid', true),
            seedField('us-ent-link-f2', 'shortCode', 'varchar(10)'),
            seedField('us-ent-link-f3', 'longUrl', 'text'),
            seedField('us-ent-link-f4', 'userId', 'uuid', false, true),
            seedField('us-ent-link-f5', 'expiresAt', 'timestamptz', false, true),
            seedField('us-ent-link-f6', 'createdAt', 'timestamptz'),
          ],
          [seedRelation('us-ent-link-r1', 'us-ent-click', '1:N', 'has clicks')],
        ),
        this.buildEntitySeed(
          'us-ent-click',
          'ClickEvent',
          'Append-only redirect analytics.',
          [
            seedField('us-ent-click-f1', 'id', 'bigint', true),
            seedField('us-ent-click-f2', 'shortCode', 'varchar(10)'),
            seedField('us-ent-click-f3', 'clickedAt', 'timestamptz'),
            seedField('us-ent-click-f4', 'country', 'char(2)', false, true),
            seedField('us-ent-click-f5', 'referrer', 'text', false, true),
          ],
          [seedRelation('us-ent-click-r1', 'us-ent-link', 'N:1', 'belongs to')],
        ),
        this.buildEntitySeed(
          'us-ent-user',
          'User',
          'Account that owns links.',
          [
            seedField('us-ent-user-f1', 'id', 'uuid', true),
            seedField('us-ent-user-f2', 'email', 'citext'),
            seedField('us-ent-user-f3', 'createdAt', 'timestamptz'),
          ],
          [seedRelation('us-ent-user-r1', 'us-ent-link', '1:N', 'owns')],
        ),
      ];
    }

    if (scenario === 'realtime-chat') {
      return [
        this.buildEntitySeed(
          'rc-ent-user',
          'User',
          'Chat identity and presence state.',
          [
            seedField('rc-ent-user-f1', 'id', 'uuid', true),
            seedField('rc-ent-user-f2', 'displayName', 'varchar(80)'),
            seedField('rc-ent-user-f3', 'lastSeenAt', 'timestamptz', false, true),
          ],
          [seedRelation('rc-ent-user-r1', 'rc-ent-message', '1:N', 'sends')],
        ),
        this.buildEntitySeed(
          'rc-ent-channel',
          'Channel',
          'Conversation boundary and membership.',
          [
            seedField('rc-ent-channel-f1', 'id', 'uuid', true),
            seedField('rc-ent-channel-f2', 'name', 'varchar(120)', false, true),
            seedField('rc-ent-channel-f3', 'isGroup', 'boolean'),
            seedField('rc-ent-channel-f4', 'createdAt', 'timestamptz'),
          ],
          [seedRelation('rc-ent-channel-r1', 'rc-ent-message', '1:N', 'contains')],
        ),
        this.buildEntitySeed(
          'rc-ent-message',
          'Message',
          'Ordered durable chat message.',
          [
            seedField('rc-ent-message-f1', 'id', 'uuid', true),
            seedField('rc-ent-message-f2', 'channelId', 'uuid'),
            seedField('rc-ent-message-f3', 'senderId', 'uuid'),
            seedField('rc-ent-message-f4', 'sequence', 'bigint'),
            seedField('rc-ent-message-f5', 'body', 'text'),
            seedField('rc-ent-message-f6', 'sentAt', 'timestamptz'),
          ],
          [
            seedRelation('rc-ent-message-r1', 'rc-ent-channel', 'N:1', 'belongs to'),
            seedRelation('rc-ent-message-r2', 'rc-ent-user', 'N:1', 'sent by'),
            seedRelation('rc-ent-message-r3', 'rc-ent-receipt', '1:N', 'has receipts'),
          ],
        ),
        this.buildEntitySeed('rc-ent-receipt', 'ReadReceipt', 'Per-user read position.', [
          seedField('rc-ent-receipt-f1', 'messageId', 'uuid', true),
          seedField('rc-ent-receipt-f2', 'userId', 'uuid', true),
          seedField('rc-ent-receipt-f3', 'readAt', 'timestamptz'),
        ]),
      ];
    }

    if (scenario === 'video-streaming') {
      return [
        this.buildEntitySeed(
          'vs-ent-video',
          'Video',
          'Source asset and publishing state.',
          [
            seedField('vs-ent-video-f1', 'id', 'uuid', true),
            seedField('vs-ent-video-f2', 'creatorId', 'uuid'),
            seedField('vs-ent-video-f3', 'title', 'varchar(200)'),
            seedField('vs-ent-video-f4', 'status', 'varchar(24)'),
            seedField('vs-ent-video-f5', 'publishedAt', 'timestamptz', false, true),
          ],
          [seedRelation('vs-ent-video-r1', 'vs-ent-rendition', '1:N', 'has renditions')],
        ),
        this.buildEntitySeed(
          'vs-ent-rendition',
          'Rendition',
          'Encoded HLS variant metadata.',
          [
            seedField('vs-ent-rendition-f1', 'id', 'uuid', true),
            seedField('vs-ent-rendition-f2', 'videoId', 'uuid'),
            seedField('vs-ent-rendition-f3', 'height', 'smallint'),
            seedField('vs-ent-rendition-f4', 'bitrateKbps', 'integer'),
            seedField('vs-ent-rendition-f5', 'manifestUrl', 'text'),
          ],
          [seedRelation('vs-ent-rendition-r1', 'vs-ent-video', 'N:1', 'belongs to')],
        ),
        this.buildEntitySeed(
          'vs-ent-session',
          'PlaybackSession',
          'Per-user playback telemetry.',
          [
            seedField('vs-ent-session-f1', 'id', 'uuid', true),
            seedField('vs-ent-session-f2', 'videoId', 'uuid'),
            seedField('vs-ent-session-f3', 'userId', 'uuid', false, true),
            seedField('vs-ent-session-f4', 'startedAt', 'timestamptz'),
            seedField('vs-ent-session-f5', 'watchSeconds', 'integer'),
          ],
          [seedRelation('vs-ent-session-r1', 'vs-ent-video', 'N:1', 'plays')],
        ),
      ];
    }

    if (scenario === 'ecommerce-platform') {
      return [
        this.buildEntitySeed(
          'ec-ent-product',
          'Product',
          'Sellable catalog item.',
          [
            seedField('ec-ent-product-f1', 'id', 'uuid', true),
            seedField('ec-ent-product-f2', 'sku', 'varchar(40)'),
            seedField('ec-ent-product-f3', 'title', 'varchar(200)'),
            seedField('ec-ent-product-f4', 'priceCents', 'integer'),
            seedField('ec-ent-product-f5', 'stock', 'integer'),
          ],
          [seedRelation('ec-ent-product-r1', 'ec-ent-order', 'N:M', 'ordered in')],
        ),
        this.buildEntitySeed(
          'ec-ent-cart',
          'Cart',
          'Active shopping cart.',
          [
            seedField('ec-ent-cart-f1', 'id', 'uuid', true),
            seedField('ec-ent-cart-f2', 'userId', 'uuid', false, true),
            seedField('ec-ent-cart-f3', 'updatedAt', 'timestamptz'),
          ],
          [seedRelation('ec-ent-cart-r1', 'ec-ent-order', '1:1', 'converts to')],
        ),
        this.buildEntitySeed(
          'ec-ent-order',
          'Order',
          'Immutable order and payment state.',
          [
            seedField('ec-ent-order-f1', 'id', 'uuid', true),
            seedField('ec-ent-order-f2', 'userId', 'uuid'),
            seedField('ec-ent-order-f3', 'status', 'varchar(24)'),
            seedField('ec-ent-order-f4', 'totalCents', 'integer'),
            seedField('ec-ent-order-f5', 'createdAt', 'timestamptz'),
          ],
          [seedRelation('ec-ent-order-r1', 'ec-ent-payment', '1:N', 'has payments')],
        ),
        this.buildEntitySeed(
          'ec-ent-payment',
          'Payment',
          'Authorization and capture attempts.',
          [
            seedField('ec-ent-payment-f1', 'id', 'uuid', true),
            seedField('ec-ent-payment-f2', 'orderId', 'uuid'),
            seedField('ec-ent-payment-f3', 'status', 'varchar(24)'),
            seedField('ec-ent-payment-f4', 'amountCents', 'integer'),
            seedField('ec-ent-payment-f5', 'providerRef', 'varchar(80)', false, true),
          ],
          [seedRelation('ec-ent-payment-r1', 'ec-ent-order', 'N:1', 'belongs to')],
        ),
      ];
    }

    if (scenario === 'event-observability') {
      return [
        this.buildEntitySeed(
          'eo-ent-service',
          'Service',
          'Observed service and ownership.',
          [
            seedField('eo-ent-service-f1', 'id', 'uuid', true),
            seedField('eo-ent-service-f2', 'name', 'varchar(120)'),
            seedField('eo-ent-service-f3', 'team', 'varchar(80)'),
            seedField('eo-ent-service-f4', 'tier', 'smallint'),
          ],
          [seedRelation('eo-ent-service-r1', 'eo-ent-incident', '1:N', 'raises')],
        ),
        this.buildEntitySeed(
          'eo-ent-metric',
          'MetricWindow',
          'Rolled-up time-series bucket.',
          [
            seedField('eo-ent-metric-f1', 'id', 'bigint', true),
            seedField('eo-ent-metric-f2', 'serviceId', 'uuid'),
            seedField('eo-ent-metric-f3', 'name', 'varchar(120)'),
            seedField('eo-ent-metric-f4', 'windowStart', 'timestamptz'),
            seedField('eo-ent-metric-f5', 'p95', 'double'),
            seedField('eo-ent-metric-f6', 'errorRate', 'double'),
          ],
          [seedRelation('eo-ent-metric-r1', 'eo-ent-service', 'N:1', 'reports')],
        ),
        this.buildEntitySeed(
          'eo-ent-incident',
          'Incident',
          'Grouped alert lifecycle.',
          [
            seedField('eo-ent-incident-f1', 'id', 'uuid', true),
            seedField('eo-ent-incident-f2', 'serviceId', 'uuid'),
            seedField('eo-ent-incident-f3', 'severity', 'varchar(12)'),
            seedField('eo-ent-incident-f4', 'status', 'varchar(16)'),
            seedField('eo-ent-incident-f5', 'startedAt', 'timestamptz'),
          ],
          [seedRelation('eo-ent-incident-r1', 'eo-ent-alert', '1:N', 'triggered by')],
        ),
        this.buildEntitySeed(
          'eo-ent-alert',
          'AlertRule',
          'Threshold and routing definition.',
          [
            seedField('eo-ent-alert-f1', 'id', 'uuid', true),
            seedField('eo-ent-alert-f2', 'serviceId', 'uuid'),
            seedField('eo-ent-alert-f3', 'metric', 'varchar(120)'),
            seedField('eo-ent-alert-f4', 'threshold', 'double'),
            seedField('eo-ent-alert-f5', 'route', 'varchar(120)'),
          ],
          [seedRelation('eo-ent-alert-r1', 'eo-ent-service', 'N:1', 'watches')],
        ),
      ];
    }

    return [
      this.buildEntitySeed(
        'tb-ent-event',
        'Event',
        'Bookable event and schedule.',
        [
          seedField('tb-ent-event-f1', 'id', 'uuid', true),
          seedField('tb-ent-event-f2', 'name', 'varchar(160)'),
          seedField('tb-ent-event-f3', 'venueId', 'uuid'),
          seedField('tb-ent-event-f4', 'startsAt', 'timestamptz'),
          seedField('tb-ent-event-f5', 'status', 'varchar(20)'),
        ],
        [seedRelation('tb-ent-event-r1', 'tb-ent-seat', '1:N', 'has seats')],
      ),
      this.buildEntitySeed(
        'tb-ent-seat',
        'Seat',
        'Seat inventory and hold state.',
        [
          seedField('tb-ent-seat-f1', 'id', 'uuid', true),
          seedField('tb-ent-seat-f2', 'eventId', 'uuid'),
          seedField('tb-ent-seat-f3', 'section', 'varchar(20)'),
          seedField('tb-ent-seat-f4', 'row', 'varchar(10)'),
          seedField('tb-ent-seat-f5', 'number', 'smallint'),
          seedField('tb-ent-seat-f6', 'priceCents', 'integer'),
          seedField('tb-ent-seat-f7', 'status', 'varchar(20)'),
        ],
        [seedRelation('tb-ent-seat-r1', 'tb-ent-event', 'N:1', 'belongs to')],
      ),
      this.buildEntitySeed(
        'tb-ent-booking',
        'Booking',
        'Short-lived seat hold and payment state.',
        [
          seedField('tb-ent-booking-f1', 'id', 'uuid', true),
          seedField('tb-ent-booking-f2', 'userId', 'uuid'),
          seedField('tb-ent-booking-f3', 'eventId', 'uuid'),
          seedField('tb-ent-booking-f4', 'seatIds', 'uuid[]'),
          seedField('tb-ent-booking-f5', 'status', 'varchar(20)'),
          seedField('tb-ent-booking-f6', 'totalCents', 'integer'),
          seedField('tb-ent-booking-f7', 'expiresAt', 'timestamptz'),
        ],
        [
          seedRelation('tb-ent-booking-r1', 'tb-ent-event', 'N:1', 'for event'),
          seedRelation('tb-ent-booking-r2', 'tb-ent-seat', 'N:M', 'holds seats'),
        ],
      ),
      this.buildEntitySeed(
        'tb-ent-user',
        'User',
        'Buyer account and contact record.',
        [
          seedField('tb-ent-user-f1', 'id', 'uuid', true),
          seedField('tb-ent-user-f2', 'email', 'citext'),
          seedField('tb-ent-user-f3', 'displayName', 'varchar(80)'),
          seedField('tb-ent-user-f4', 'createdAt', 'timestamptz'),
        ],
        [seedRelation('tb-ent-user-r1', 'tb-ent-booking', '1:N', 'owns')],
      ),
    ];
  }

  private generateId(prefix: string): string {
    this.nextIdCounter += 1;
    return `${prefix}-${this.nextIdCounter}`;
  }

  private buildScenarioChecklist(scenario: SampleScenarioId): RoundChecklistItem[] {
    if (scenario === 'url-shortener') {
      return [
        {
          id: 'req-1',
          type: 'functional',
          text: 'Create short alias from long URL with custom expiry',
          checked: true,
        },
        {
          id: 'req-2',
          type: 'functional',
          text: 'Redirect 302 lookup in single fast path',
          checked: true,
        },
        {
          id: 'req-3',
          type: 'functional',
          text: 'Track lightweight click analytics asynchronously',
          checked: false,
        },
        {
          id: 'req-4',
          type: 'non-functional',
          text: 'Sub-25ms P95 redirect latency at 14,000+ RPS',
          checked: false,
        },
        {
          id: 'req-5',
          type: 'non-functional',
          text: '99.99% read availability & Redis cache hit >= 85%',
          checked: false,
        },
        {
          id: 'req-6',
          type: 'non-functional',
          text: 'Zero single points of failure across API & DB',
          checked: false,
        },
      ];
    }
    if (scenario === 'realtime-chat') {
      return [
        {
          id: 'req-1',
          type: 'functional',
          text: '1:1 and group real-time message delivery over WSS',
          checked: true,
        },
        {
          id: 'req-2',
          type: 'functional',
          text: 'Online/offline user presence & typing heartbeat',
          checked: true,
        },
        {
          id: 'req-3',
          type: 'functional',
          text: 'Persist ordered chat history per channel',
          checked: false,
        },
        {
          id: 'req-4',
          type: 'non-functional',
          text: 'End-to-end fan-out P95 < 100ms under spike load',
          checked: false,
        },
        {
          id: 'req-5',
          type: 'non-functional',
          text: 'No dropped messages during single gateway failover',
          checked: false,
        },
        {
          id: 'req-6',
          type: 'non-functional',
          text: 'Horizontal partition scaling by channel_id',
          checked: false,
        },
      ];
    }
    if (scenario === 'video-streaming') {
      return [
        {
          id: 'req-1',
          type: 'functional',
          text: 'Creator multipart upload & multi-bitrate HLS transcode',
          checked: true,
        },
        {
          id: 'req-2',
          type: 'functional',
          text: 'Adaptive streaming playback with DRM manifest lookup',
          checked: true,
        },
        {
          id: 'req-3',
          type: 'functional',
          text: 'Title/channel search index & QoE telemetry tracking',
          checked: false,
        },
        {
          id: 'req-4',
          type: 'non-functional',
          text: 'Edge CDN offloads >= 80% of playback bandwidth',
          checked: false,
        },
        {
          id: 'req-5',
          type: 'non-functional',
          text: 'Asynchronous queue isolation between ingest & transcode',
          checked: false,
        },
        {
          id: 'req-6',
          type: 'non-functional',
          text: 'Durable multi-region media object storage (S3)',
          checked: false,
        },
      ];
    }
    if (scenario === 'ecommerce-platform') {
      return [
        {
          id: 'req-1',
          type: 'functional',
          text: 'Faceted catalog browsing & SKU search filtering',
          checked: true,
        },
        {
          id: 'req-2',
          type: 'functional',
          text: 'Shopping cart + idempotent two-phase checkout',
          checked: true,
        },
        {
          id: 'req-3',
          type: 'functional',
          text: 'Async fulfillment, billing & receipt alerts via Kafka',
          checked: false,
        },
        {
          id: 'req-4',
          type: 'non-functional',
          text: 'Bot/rate-limit protection during sneaker flash drops',
          checked: false,
        },
        {
          id: 'req-5',
          type: 'non-functional',
          text: 'Strong ACID order ledger with zero overselling',
          checked: false,
        },
        {
          id: 'req-6',
          type: 'non-functional',
          text: 'Multi-AZ resilience & clear FinOps TCO budget',
          checked: false,
        },
      ];
    }
    if (scenario === 'event-observability') {
      return [
        {
          id: 'req-1',
          type: 'functional',
          text: 'Ingest high-cardinality OTLP traces, metrics & logs',
          checked: true,
        },
        {
          id: 'req-2',
          type: 'functional',
          text: 'Real-time threshold alerting to PagerDuty / Slack',
          checked: true,
        },
        {
          id: 'req-3',
          type: 'functional',
          text: 'Sub-second hot search + 365-day cold Parquet archive',
          checked: false,
        },
        {
          id: 'req-4',
          type: 'non-functional',
          text: 'Sustain 22,000+ RPS ingestion burst with 0% drop',
          checked: false,
        },
        {
          id: 'req-5',
          type: 'non-functional',
          text: 'Tenant sampling/quota protection against noisy orgs',
          checked: false,
        },
        {
          id: 'req-6',
          type: 'non-functional',
          text: 'Buffered Kafka shock absorber for storage backpressure',
          checked: false,
        },
      ];
    }

    // Default: Ticket Booking
    return [
      {
        id: 'req-1',
        type: 'functional',
        text: 'Browse events & interactive venue seat availability',
        checked: true,
      },
      {
        id: 'req-2',
        type: 'functional',
        text: 'Acquire 5-min TTL Redis seat hold to block double-booking',
        checked: true,
      },
      {
        id: 'req-3',
        type: 'functional',
        text: 'Confirm ACID payment & trigger async ticket PDF/email',
        checked: false,
      },
      {
        id: 'req-4',
        type: 'non-functional',
        text: 'Handle 18,000 RPS Flash Sale spike with < 1% errors',
        checked: false,
      },
      {
        id: 'req-5',
        type: 'non-functional',
        text: 'Zero SPOF failover across stateless app servers & DB',
        checked: false,
      },
      {
        id: 'req-6',
        type: 'non-functional',
        text: 'P95 checkout latency < 100ms under Peak traffic',
        checked: false,
      },
    ];
  }

  private announce(message: string): void {
    this.liveAnnouncement.set('');
    queueMicrotask(() => {
      this.liveAnnouncement.set(message);
    });
  }
}
