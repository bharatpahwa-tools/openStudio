import { Component, computed, inject, signal } from '@angular/core';
import { SampleScenarioId } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

type PreviewLoadMode = 'normal' | 'peak' | 'surge';

interface PreviewNode {
  id: string;
  code: string;
  name: string;
  sub: string;
  x: number;
  y: number;
  baseUtil: number;
  surgeUtil: number;
  latencyMs: number;
  chaosTarget?: boolean;
}

interface PreviewEdge {
  id: string;
  from: string;
  to: string;
  d: string;
  protocol: string;
}

interface BlueprintPreview {
  id: SampleScenarioId;
  label: string;
  tag: string;
  normalRps: number;
  peakRps: number;
  surgeRps: number;
  baseP95: number;
  cost: string;
  nodes: PreviewNode[];
  edges: PreviewEdge[];
  traceOrder: string[];
  traceNotes: Record<string, string>;
}

const STAGE_WIDTH = 560;
const STAGE_HEIGHT = 236;
const NODE_W = 142;
const NODE_H = 60;

const BLUEPRINT_PREVIEWS: BlueprintPreview[] = [
  {
    id: 'ticket-booking',
    label: 'Ticket Booking',
    tag: 'ACID Locks + Kafka Checkout',
    normalRps: 2400,
    peakRps: 7500,
    surgeRps: 18500,
    baseP95: 24,
    cost: '$2,931 / mo',
    nodes: [
      {
        id: 'lb',
        code: 'LB',
        name: 'Edge Load Balancer',
        sub: 'TLS + Geo routing',
        x: 16,
        y: 88,
        baseUtil: 26,
        surgeUtil: 68,
        latencyMs: 3,
      },
      {
        id: 'api',
        code: 'API',
        name: 'Booking Service',
        sub: 'Seat hold state',
        x: 204,
        y: 24,
        baseUtil: 44,
        surgeUtil: 92,
        latencyMs: 11,
        chaosTarget: true,
      },
      {
        id: 'lock',
        code: 'LOCK',
        name: 'Redis Seat Lock',
        sub: 'TTL 5m atomic lease',
        x: 396,
        y: 24,
        baseUtil: 38,
        surgeUtil: 81,
        latencyMs: 2,
      },
      {
        id: 'mq',
        code: 'MQ',
        name: 'Order Kafka',
        sub: 'Async payment pipe',
        x: 204,
        y: 148,
        baseUtil: 31,
        surgeUtil: 76,
        latencyMs: 4,
      },
      {
        id: 'db',
        code: 'SQL',
        name: 'Orders Primary',
        sub: 'Multi-AZ Postgres',
        x: 396,
        y: 148,
        baseUtil: 42,
        surgeUtil: 88,
        latencyMs: 9,
      },
    ],
    edges: [
      { id: 'e1', from: 'lb', to: 'api', d: 'M158 110 C182 110, 180 54, 204 54', protocol: 'HTTPS' },
      { id: 'e2', from: 'api', to: 'lock', d: 'M346 54 H396', protocol: 'RESP' },
      { id: 'e3', from: 'api', to: 'mq', d: 'M275 84 V148', protocol: 'Async' },
      { id: 'e4', from: 'mq', to: 'db', d: 'M346 178 H396', protocol: 'Batch' },
    ],
    traceOrder: ['lb', 'api', 'lock', 'mq', 'db'],
    traceNotes: {
      lb: 'Terminates TLS and routes POST /v1/bookings to healthy pods',
      api: 'Validates user token & checks active event seat inventory',
      lock: 'Acquires SET NX PX distributed seat lock in Redis (hit)',
      mq: 'Publishes SeatReserved event for payment & confirmation',
      db: 'Commits idempotent booking ledger row in Orders DB',
    },
  },
  {
    id: 'url-shortener',
    label: 'URL Shortener',
    tag: 'Read-Heavy · Global Edge',
    normalRps: 5200,
    peakRps: 14000,
    surgeRps: 29000,
    baseP95: 11,
    cost: '$1,420 / mo',
    nodes: [
      {
        id: 'cdn',
        code: 'CDN',
        name: 'Global Edge CDN',
        sub: '94% cache hit',
        x: 16,
        y: 88,
        baseUtil: 22,
        surgeUtil: 54,
        latencyMs: 2,
      },
      {
        id: 'gw',
        code: 'GW',
        name: 'Resolve Gateway',
        sub: '302 redirect engine',
        x: 204,
        y: 88,
        baseUtil: 35,
        surgeUtil: 86,
        latencyMs: 4,
        chaosTarget: true,
      },
      {
        id: 'cache',
        code: 'CACHE',
        name: 'Redis Hot Keys',
        sub: 'Top 20% slugs',
        x: 396,
        y: 24,
        baseUtil: 29,
        surgeUtil: 66,
        latencyMs: 1,
      },
      {
        id: 'db',
        code: 'SQL',
        name: 'Shard Map DB',
        sub: 'Base62 persistent store',
        x: 396,
        y: 148,
        baseUtil: 24,
        surgeUtil: 79,
        latencyMs: 6,
      },
    ],
    edges: [
      { id: 'e1', from: 'cdn', to: 'gw', d: 'M158 118 H204', protocol: 'MISS' },
      { id: 'e2', from: 'gw', to: 'cache', d: 'M346 108 C372 108, 370 54, 396 54', protocol: 'Lookup' },
      { id: 'e3', from: 'gw', to: 'db', d: 'M346 128 C372 128, 370 178, 396 178', protocol: 'Fallback' },
    ],
    traceOrder: ['cdn', 'gw', 'cache', 'db'],
    traceNotes: {
      cdn: 'Checks edge PoP rule cache before forwarding cold slug request',
      gw: 'Normalizes slug hash and initiates parallel hot-key lookup',
      cache: 'Misses evicted cold key in Redis cluster; triggers origin read',
      db: 'Reads canonical long URL from Shard Map DB and warms cache',
    },
  },
  {
    id: 'realtime-chat',
    label: 'Real-Time Chat',
    tag: 'Stateful · WebSocket Mesh',
    normalRps: 3800,
    peakRps: 9500,
    surgeRps: 21000,
    baseP95: 19,
    cost: '$2,180 / mo',
    nodes: [
      {
        id: 'waf',
        code: 'WAF',
        name: 'Edge Shield',
        sub: 'DDoS & rate guard',
        x: 16,
        y: 88,
        baseUtil: 21,
        surgeUtil: 58,
        latencyMs: 2,
      },
      {
        id: 'ws',
        code: 'WS',
        name: 'Socket Gateway',
        sub: 'Sticky epoll connections',
        x: 204,
        y: 88,
        baseUtil: 41,
        surgeUtil: 91,
        latencyMs: 6,
        chaosTarget: true,
      },
      {
        id: 'mq',
        code: 'PS',
        name: 'Redis Pub/Sub',
        sub: 'Channel fan-out bus',
        x: 396,
        y: 24,
        baseUtil: 33,
        surgeUtil: 74,
        latencyMs: 3,
      },
      {
        id: 'nosql',
        code: 'NOSQL',
        name: 'Cassandra Store',
        sub: 'Partitioned history',
        x: 396,
        y: 148,
        baseUtil: 36,
        surgeUtil: 84,
        latencyMs: 8,
      },
    ],
    edges: [
      { id: 'e1', from: 'waf', to: 'ws', d: 'M158 118 H204', protocol: 'WSS' },
      { id: 'e2', from: 'ws', to: 'mq', d: 'M346 108 C372 108, 370 54, 396 54', protocol: 'Fan-out' },
      { id: 'e3', from: 'ws', to: 'nosql', d: 'M346 128 C372 128, 370 178, 396 178', protocol: 'Append' },
    ],
    traceOrder: ['waf', 'ws', 'mq', 'nosql'],
    traceNotes: {
      waf: 'Verifies connection quota and upgrades frame to WebSocket',
      ws: 'Routes inbound message packet via room shard registry',
      mq: 'Broadcasts payload across active peer Socket Gateways',
      nosql: 'Persists ordered timeline frame with timeuuid clustering key',
    },
  },
  {
    id: 'video-streaming',
    label: 'Video Streaming',
    tag: '13 Nodes · CDN + Transcode',
    normalRps: 6000,
    peakRps: 16000,
    surgeRps: 32000,
    baseP95: 31,
    cost: '$7,223 / mo',
    nodes: [
      {
        id: 'cdn',
        code: 'CDN',
        name: 'HLS Edge PoP',
        sub: '4K segment cache',
        x: 16,
        y: 24,
        baseUtil: 28,
        surgeUtil: 63,
        latencyMs: 3,
      },
      {
        id: 'rl',
        code: 'RL',
        name: 'Ingest Limiter',
        sub: 'Upload token bucket',
        x: 16,
        y: 148,
        baseUtil: 19,
        surgeUtil: 52,
        latencyMs: 2,
      },
      {
        id: 'gw',
        code: 'GW',
        name: 'DRM Gateway',
        sub: 'Signed manifest API',
        x: 204,
        y: 88,
        baseUtil: 37,
        surgeUtil: 87,
        latencyMs: 8,
        chaosTarget: true,
      },
      {
        id: 'wrk',
        code: 'WRK',
        name: 'FFmpeg + S3',
        sub: 'ABR ladder worker',
        x: 396,
        y: 88,
        baseUtil: 46,
        surgeUtil: 94,
        latencyMs: 18,
      },
    ],
    edges: [
      { id: 'e1', from: 'cdn', to: 'gw', d: 'M158 54 C182 54, 180 108, 204 108', protocol: 'HLS' },
      { id: 'e2', from: 'rl', to: 'gw', d: 'M158 178 C182 178, 180 128, 204 128', protocol: 'gRPC' },
      { id: 'e3', from: 'gw', to: 'wrk', d: 'M346 118 H396', protocol: 'Job' },
    ],
    traceOrder: ['cdn', 'gw', 'wrk'],
    traceNotes: {
      cdn: 'Authorizes signed playback cookie and checks warm manifest',
      gw: 'Mints short-lived DRM license & resolves variant bitrate URL',
      wrk: 'Fetches chunk from S3 origin or queues adaptive ladder job',
    },
  },
  {
    id: 'ecommerce-platform',
    label: 'E-Commerce',
    tag: '12 Nodes · Search + Outbox',
    normalRps: 4500,
    peakRps: 12000,
    surgeRps: 26000,
    baseP95: 28,
    cost: '$6,812 / mo',
    nodes: [
      {
        id: 'cdn',
        code: 'CDN',
        name: 'Storefront Edge',
        sub: 'SSR HTML + media',
        x: 16,
        y: 24,
        baseUtil: 25,
        surgeUtil: 61,
        latencyMs: 3,
      },
      {
        id: 'rl',
        code: 'RL',
        name: 'Bot Shield',
        sub: 'Checkout burst limit',
        x: 16,
        y: 148,
        baseUtil: 23,
        surgeUtil: 59,
        latencyMs: 2,
      },
      {
        id: 'gw',
        code: 'GW',
        name: 'Commerce API',
        sub: 'Cart & pricing mesh',
        x: 204,
        y: 88,
        baseUtil: 40,
        surgeUtil: 89,
        latencyMs: 9,
        chaosTarget: true,
      },
      {
        id: 'idx',
        code: 'IDX',
        name: 'OpenSearch',
        sub: 'Faceted inventory',
        x: 396,
        y: 24,
        baseUtil: 34,
        surgeUtil: 77,
        latencyMs: 7,
      },
      {
        id: 'sql',
        code: 'SQL',
        name: 'Checkout Outbox',
        sub: 'Transactional ledger',
        x: 396,
        y: 148,
        baseUtil: 39,
        surgeUtil: 90,
        latencyMs: 11,
      },
    ],
    edges: [
      { id: 'e1', from: 'cdn', to: 'gw', d: 'M158 54 C182 54, 180 108, 204 108', protocol: 'HTTPS' },
      { id: 'e2', from: 'rl', to: 'gw', d: 'M158 178 C182 178, 180 128, 204 128', protocol: 'Checked' },
      { id: 'e3', from: 'gw', to: 'idx', d: 'M346 108 C372 108, 370 54, 396 54', protocol: 'Query' },
      { id: 'e4', from: 'gw', to: 'sql', d: 'M346 128 C372 128, 370 178, 396 178', protocol: 'ACID' },
    ],
    traceOrder: ['cdn', 'gw', 'idx', 'sql'],
    traceNotes: {
      cdn: 'Serves static PDP assets and forwards checkout mutation',
      gw: 'Applies promo rules and verifies SKU stock lock',
      idx: 'Reads real-time warehouse availability index',
      sql: 'Writes atomic order + outbox relay event for fulfillment',
    },
  },
  {
    id: 'event-observability',
    label: 'Observability Mesh',
    tag: '12 Nodes · OTLP + TSDB',
    normalRps: 9000,
    peakRps: 22000,
    surgeRps: 35000,
    baseP95: 26,
    cost: '$8,140 / mo',
    nodes: [
      {
        id: 'lb',
        code: 'LB',
        name: 'Anycast Ingest',
        sub: 'OTLP / gRPC collector',
        x: 16,
        y: 88,
        baseUtil: 30,
        surgeUtil: 72,
        latencyMs: 3,
      },
      {
        id: 'mq',
        code: 'MQ',
        name: 'Kafka Stream',
        sub: 'Tenant quota buffer',
        x: 204,
        y: 24,
        baseUtil: 43,
        surgeUtil: 90,
        latencyMs: 6,
        chaosTarget: true,
      },
      {
        id: 'ps',
        code: 'PS',
        name: 'Alert Evaluator',
        sub: 'SLO burn triggers',
        x: 204,
        y: 148,
        baseUtil: 31,
        surgeUtil: 74,
        latencyMs: 5,
      },
      {
        id: 'tsdb',
        code: 'TSDB',
        name: 'Metrics TSDB',
        sub: 'ClickHouse rollups',
        x: 396,
        y: 24,
        baseUtil: 45,
        surgeUtil: 88,
        latencyMs: 12,
      },
      {
        id: 's3',
        code: 'S3',
        name: 'Parquet Lake',
        sub: 'Long-term traces',
        x: 396,
        y: 148,
        baseUtil: 25,
        surgeUtil: 61,
        latencyMs: 14,
      },
    ],
    edges: [
      { id: 'e1', from: 'lb', to: 'mq', d: 'M158 108 C182 108, 180 54, 204 54', protocol: 'OTLP' },
      { id: 'e2', from: 'lb', to: 'ps', d: 'M158 128 C182 128, 180 178, 204 178', protocol: 'Stream' },
      { id: 'e3', from: 'mq', to: 'tsdb', d: 'M346 54 H396', protocol: 'Batch' },
      { id: 'e4', from: 'ps', to: 's3', d: 'M346 178 H396', protocol: 'Write' },
    ],
    traceOrder: ['lb', 'mq', 'tsdb', 'ps', 's3'],
    traceNotes: {
      lb: 'Terminates compressed OTLP span batch from regional agents',
      mq: 'Buffers spike into partitioned Kafka topic by tenant hash',
      tsdb: 'Ingests columnar histogram buckets into ClickHouse shard',
      ps: 'Evaluates sliding P99 alert rule across hot window',
      s3: 'Compacts raw span trace segment into Parquet object store',
    },
  },
];

@Component({
  selector: 'app-landing-page',
  standalone: true,
  templateUrl: './landing-page.component.html',
  styleUrl: './landing-page.component.css',
})
export class LandingPageComponent {
  protected readonly store = inject(StudioStore);
  protected readonly previews = BLUEPRINT_PREVIEWS;
  protected readonly stageWidth = STAGE_WIDTH;
  protected readonly stageHeight = STAGE_HEIGHT;
  protected readonly nodeWidth = NODE_W;
  protected readonly nodeHeight = NODE_H;

  protected readonly loadModes: { id: PreviewLoadMode; label: string }[] = [
    { id: 'normal', label: 'Normal' },
    { id: 'peak', label: 'Peak' },
    { id: 'surge', label: 'Surge' },
  ];

  protected readonly selectedId = signal<SampleScenarioId>('ticket-booking');
  protected readonly previewLoad = signal<PreviewLoadMode>('peak');
  protected readonly chaosOutage = signal<boolean>(false);
  protected readonly traceStep = signal<number | null>(null);

  protected readonly activePreview = computed(
    () => this.previews.find((p) => p.id === this.selectedId()) ?? this.previews[0],
  );

  protected readonly traceActive = computed(() => this.traceStep() !== null);
  protected readonly currentHopNumber = computed(() => (this.traceStep() ?? 0) + 1);

  protected readonly displayRps = computed(() => {
    const bp = this.activePreview();
    const mode = this.previewLoad();
    const raw =
      mode === 'normal' ? bp.normalRps : mode === 'surge' ? bp.surgeRps : bp.peakRps;
    return raw.toLocaleString();
  });

  protected readonly displayP95 = computed(() => {
    const bp = this.activePreview();
    const mode = this.previewLoad();
    const mult = mode === 'normal' ? 0.65 : mode === 'surge' ? 2.4 : 1;
    const chaosPenalty = this.chaosOutage() ? 38 : 0;
    return Math.round(bp.baseP95 * mult + chaosPenalty);
  });

  protected readonly traceBannerText = computed(() => {
    const step = this.traceStep();
    if (step === null) return null;
    const bp = this.activePreview();
    const nodeId = bp.traceOrder[step];
    if (!nodeId) return null;
    const node = bp.nodes.find((item) => item.id === nodeId);
    const note = bp.traceNotes[nodeId] ?? '';
    return `${node?.name ?? nodeId} · ${note}`;
  });

  protected selectBlueprint(id: SampleScenarioId): void {
    this.selectedId.set(id);
    this.traceStep.set(null);
    this.chaosOutage.set(false);
  }

  protected setPreviewLoad(mode: PreviewLoadMode): void {
    this.previewLoad.set(mode);
  }

  protected toggleChaosOutage(): void {
    this.chaosOutage.update((v) => !v);
  }

  protected stepTracePreview(): void {
    const total = this.activePreview().traceOrder.length;
    const current = this.traceStep();
    if (current === null) {
      this.traceStep.set(0);
      return;
    }
    this.traceStep.set((current + 1) % total);
  }

  protected focusPreviewNode(nodeId: string): void {
    const idx = this.activePreview().traceOrder.indexOf(nodeId);
    if (idx >= 0) {
      this.traceStep.set(idx);
    }
  }

  protected clearTracePreview(): void {
    this.traceStep.set(null);
  }

  protected getPreviewNodeUtil(node: PreviewNode): number {
    const mode = this.previewLoad();
    const base =
      mode === 'normal'
        ? node.baseUtil
        : mode === 'surge'
          ? node.surgeUtil
          : Math.round((node.baseUtil + node.surgeUtil) / 2);
    const bumped = this.chaosOutage() && !node.chaosTarget ? Math.min(99, base + 14) : base;
    return bumped;
  }

  protected isCurrentTraceNode(nodeId: string): boolean {
    const step = this.traceStep();
    if (step === null) return false;
    return this.activePreview().traceOrder[step] === nodeId;
  }

  protected isVisitedTraceNode(nodeId: string): boolean {
    const step = this.traceStep();
    if (step === null) return false;
    const idx = this.activePreview().traceOrder.indexOf(nodeId);
    return idx >= 0 && idx < step;
  }

  protected isPreviewEdgeHighlighted(edge: PreviewEdge): boolean {
    const step = this.traceStep();
    if (step === null || step === 0) return false;
    const order = this.activePreview().traceOrder;
    const prevNode = order[step - 1];
    const currNode = order[step];
    return (
      (edge.from === prevNode && edge.to === currNode) ||
      (edge.to === currNode && order.indexOf(edge.from) < step)
    );
  }
}
