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
  template: `
    <div class="flux-page" [class.dark-theme]="store.theme() === 'dark'">
      <!-- Ambient Light Field for Liquid Glass Refraction -->
      <div class="ambient-field" aria-hidden="true">
        <span class="ambient-orb orb-blue"></span>
        <span class="ambient-orb orb-cyan"></span>
        <span class="ambient-orb orb-indigo"></span>
      </div>

      <header class="nav-shell">
        <div class="nav-pill">
          <div class="nav-brand">
            <span class="brand-glyph" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                <rect
                  x="3"
                  y="4"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <rect
                  x="14"
                  y="4"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <rect
                  x="8.5"
                  y="14"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <path d="M6.5 10v2.5h11V10M12 12.5V14" stroke="currentColor" stroke-width="1.75" />
              </svg>
            </span>
            <span class="brand-wordmark">scalecanvas</span>
            <span class="live-chip">
              <span class="live-dot" aria-hidden="true"></span>
              Open · Zero Login
            </span>
          </div>

          <nav class="nav-links" aria-label="Section navigation">
            <a href="#workbench" class="nav-anchor">Live Stage</a>
            <a href="#workflow" class="nav-anchor">How It Works</a>
            <a href="#capabilities" class="nav-anchor">Suite</a>
            <a href="#templates" class="nav-anchor">Blueprints</a>
          </nav>

          <div class="nav-actions">
            <button
              type="button"
              class="theme-pill"
              [attr.aria-label]="
                store.theme() === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
              "
              (click)="store.toggleTheme()"
            >
              {{ store.theme() === 'light' ? '☾' : '☀' }}
            </button>
            <button type="button" class="nav-launch-btn" (click)="store.launchSimulator()">
              Open App
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </header>

      <main class="page-main">
        <!-- Hero Header -->
        <section class="hero" aria-labelledby="hero-heading">
          <div class="eyebrow-pill">
            <span class="eyebrow-dot" aria-hidden="true"></span>
            <span>Canvas · Request Trace · API Docs</span>
          </div>

          <h1 id="hero-heading" class="hero-headline">
            Architect systems.<br />
            <span class="headline-accent">Trace & stress-test live.</span>
          </h1>

          <p class="hero-lead">
            <strong>scalecanvas</strong> is a browser-native system design playground built like an
            open engineering notebook—wire topologies, step single requests hop-by-hop, simulate
            outages, model cloud TCO, and export watermarked reports with zero sign-up.
          </p>

          <div class="hero-cta-row">
            <button type="button" class="cta-primary" (click)="store.launchSimulator()">
              Launch scalecanvas
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              class="cta-secondary"
              (click)="store.launchSimulator(activePreview().id)"
            >
              Load {{ activePreview().label }}
            </button>
          </div>
        </section>

        <!-- Interactive Liquid Glass Mini-Workbench (Above the Fold) -->
        <section
          id="workbench"
          class="showcase-section"
          aria-label="Interactive Liquid Glass preview stage"
        >
          <div class="showcase-card">
            <div class="showcase-toolbar">
              <div
                class="blueprint-tabs"
                role="tablist"
                aria-label="Preview architecture blueprint"
              >
                @for (item of previews; track item.id) {
                  <button
                    type="button"
                    role="tab"
                    class="tab-pill"
                    [attr.aria-selected]="selectedId() === item.id"
                    [class.active]="selectedId() === item.id"
                    (click)="selectBlueprint(item.id)"
                  >
                    {{ item.label }}
                  </button>
                }
              </div>

              <div class="sim-controls-pill" role="group" aria-label="Interactive preview controls">
                @for (mode of loadModes; track mode.id) {
                  <button
                    type="button"
                    class="mini-mode-btn"
                    [class.active]="previewLoad() === mode.id"
                    (click)="setPreviewLoad(mode.id)"
                  >
                    {{ mode.label }}
                  </button>
                }

                <button
                  type="button"
                  class="mini-mode-btn chaos-btn"
                  [class.active]="chaosOutage()"
                  [attr.aria-pressed]="chaosOutage()"
                  (click)="toggleChaosOutage()"
                >
                  Chaos
                </button>

                <button
                  type="button"
                  class="mini-mode-btn trace-btn"
                  [class.active]="traceActive()"
                  [attr.aria-pressed]="traceActive()"
                  (click)="stepTracePreview()"
                >
                  {{ traceActive() ? 'Next Hop (' + currentHopNumber() + '/' + activePreview().traceOrder.length + ')' : 'Trace 1 Req' }}
                </button>
              </div>
            </div>

            <!-- Live Glass Canvas Stage -->
            <div class="showcase-stage">
              <div class="stage-aspect">
                <svg
                  class="stage-svg"
                  viewBox="0 0 560 236"
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id="flux-stage-arrow"
                      markerWidth="7"
                      markerHeight="7"
                      refX="6.2"
                      refY="3.5"
                      orient="auto"
                    >
                      <path d="M0,0.8 L6.2,3.5 L0,6.2 Z" fill="var(--bw-ink-secondary)" />
                    </marker>
                    <marker
                      id="flux-stage-arrow-active"
                      markerWidth="7"
                      markerHeight="7"
                      refX="6.2"
                      refY="3.5"
                      orient="auto"
                    >
                      <path d="M0,0.8 L6.2,3.5 L0,6.2 Z" fill="var(--accent)" />
                    </marker>
                  </defs>

                  @for (edge of activePreview().edges; track edge.id) {
                    @let edgeLit = isPreviewEdgeHighlighted(edge);
                    <path
                      class="stage-wire"
                      [class.surge]="previewLoad() === 'surge'"
                      [class.lit]="edgeLit"
                      [attr.d]="edge.d"
                      fill="none"
                      [attr.marker-end]="
                        edgeLit ? 'url(#flux-stage-arrow-active)' : 'url(#flux-stage-arrow)'
                      "
                    />
                  }
                </svg>

                @for (node of activePreview().nodes; track node.id) {
                  @let util = getPreviewNodeUtil(node);
                  @let offline = chaosOutage() && node.chaosTarget;
                  @let currentTrace = isCurrentTraceNode(node.id);
                  @let visitedTrace = isVisitedTraceNode(node.id);
                  <button
                    type="button"
                    class="stage-glass-node"
                    [class.offline]="offline"
                    [class.hot]="!offline && util >= 82"
                    [class.trace-current]="currentTrace"
                    [class.trace-visited]="!currentTrace && visitedTrace"
                    [attr.aria-label]="
                      'Inspect hop ' +
                      node.name +
                      ' (' +
                      (offline ? 'offline' : util + '% utilization') +
                      ')'
                    "
                    [style.left.%]="(node.x / stageWidth) * 100"
                    [style.top.%]="(node.y / stageHeight) * 100"
                    [style.width.%]="(nodeWidth / stageWidth) * 100"
                    [style.height.%]="(nodeHeight / stageHeight) * 100"
                    (click)="focusPreviewNode(node.id)"
                  >
                    <span class="sgn-top">
                      <span class="sgn-code">{{ node.code }}</span>
                      <span
                        class="sgn-state"
                        [class.err]="offline || util >= 85"
                        [class.warn]="!offline && util >= 68 && util < 85"
                      >
                        {{ offline ? 'OFFLINE' : util + '%' }}
                      </span>
                    </span>
                    <span class="sgn-name">{{ node.name }}</span>
                    <span class="sgn-bar-track" aria-hidden="true">
                      <span
                        class="sgn-bar-fill"
                        [class.err]="offline || util >= 85"
                        [class.warn]="!offline && util >= 68 && util < 85"
                        [style.width.%]="offline ? 100 : util"
                      ></span>
                    </span>
                  </button>
                }
              </div>

              @if (traceBannerText(); as note) {
                <div class="trace-callout" role="status">
                  <span class="trace-badge">
                    Hop {{ currentHopNumber() }} / {{ activePreview().traceOrder.length }}
                  </span>
                  <span class="trace-copy">{{ note }}</span>
                  <button type="button" class="trace-reset-link" (click)="clearTracePreview()">
                    Clear
                  </button>
                </div>
              }
            </div>

            <div class="showcase-footer">
              <div class="telemetry-pills">
                <div class="tele-pill">
                  <span class="tele-label">Traffic</span>
                  <strong class="tele-value">{{ displayRps() }} RPS</strong>
                </div>
                <div class="tele-pill" [class.tele-warn]="chaosOutage() || previewLoad() === 'surge'">
                  <span class="tele-label">P95 Latency</span>
                  <strong class="tele-value">{{ displayP95() }} ms</strong>
                </div>
                <div class="tele-pill">
                  <span class="tele-label">Est. Cost</span>
                  <strong class="tele-value">{{ activePreview().cost }}</strong>
                </div>
                <div class="tele-pill tele-pill-spec">
                  <span class="tele-label">Spec</span>
                  <strong class="tele-value">{{ activePreview().tag }}</strong>
                </div>
              </div>

              <button
                type="button"
                class="stage-launch-link"
                (click)="store.launchSimulator(activePreview().id)"
              >
                Open {{ activePreview().label }} in Canvas →
              </button>
            </div>
          </div>
        </section>

        <!-- Intuitive 3-Step Flow Strip -->
        <section id="workflow" class="flow-strip" aria-label="Three-step workflow">
          <div class="flow-pill-card">
            <span class="flow-step">01</span>
            <div>
              <h3>Wire & Organize</h3>
              <p>Drag 16 cloud blocks, connect port wires, and switch parallel Session tabs.</p>
            </div>
          </div>
          <div class="flow-pill-card">
            <span class="flow-step">02</span>
            <div>
              <h3>Trace & Stress-Test</h3>
              <p>Step single-request hops, sweep load to 35k RPS, and trip node outages.</p>
            </div>
          </div>
          <div class="flow-pill-card">
            <span class="flow-step">03</span>
            <div>
              <h3>Spec & Ship Reports</h3>
              <p>Document APIs & schemas, pass Round checks, and export branded PDFs.</p>
            </div>
          </div>
        </section>

        <!-- Glass Bento Feature Grid -->
        <section id="capabilities" class="bento-section" aria-labelledby="cap-title">
          <div class="section-intro">
            <h2 id="cap-title" class="section-heading">Every system design artifact in one glass canvas.</h2>
            <p class="section-copy">
              Built like Excalidraw meets iLovePDF—everything runs client-side with zero logins,
              zero lock-in, and full architectural rigor.
            </p>
          </div>

          <div class="bento-grid">
            <article class="bento-card">
              <div class="bento-visual" aria-hidden="true">
                <span class="chip chip-solid">16 Cloud Nodes</span>
                <span class="chip">HTTP · gRPC · WS</span>
                <span class="chip">Auto Layout</span>
              </div>
              <h3>Dot-to-Dot Canvas & Sessions</h3>
              <p>
                Keep multiple workspace sessions open simultaneously. Snap nodes cleanly with zoom,
                live minimap, edge splice, and undo/redo history.
              </p>
            </article>

            <article class="bento-card">
              <div class="bento-visual" aria-hidden="true">
                <span class="chip chip-accent">Hop-by-Hop</span>
                <span class="chip">Cache Hit / Miss</span>
                <span class="chip">Chaos Toggle</span>
              </div>
              <h3>Request Trace & Failover Chaos</h3>
              <p>
                Follow a single request step by step with forced branch overrides, or sweep up to
                35,000 req/s and kill any node to surface bottlenecks immediately.
              </p>
            </article>

            <article class="bento-card">
              <div class="bento-visual" aria-hidden="true">
                <span class="chip chip-solid">GET · POST · WS</span>
                <span class="chip">PK & Relations</span>
              </div>
              <h3>API Contracts & Data Schema Drawer</h3>
              <p>
                Define REST/WS endpoints linked directly to canvas services alongside entity tables,
                keys, relationships, and instant Markdown copy.
              </p>
            </article>

            <article class="bento-card">
              <div class="bento-visual" aria-hidden="true">
                <span class="chip">FR / NFR Checklist</span>
                <span class="chip">Round Timer</span>
                <span class="chip chip-accent">$/mo TCO</span>
              </div>
              <h3>Round Simulator, Capacity & Costs</h3>
              <p>
                Toggle an interview timer with live FR/NFR scope tracking, estimate QPS & storage,
                and compare Managed Cloud vs Hybrid vs Bare Metal monthly bills.
              </p>
            </article>

            <article id="templates" class="bento-card bento-wide bento-templates">
              <div class="templates-header">
                <div>
                  <h3>Jump straight into a calibrated blueprint</h3>
                  <p>Inspect production-grade topologies immediately or open an empty studio tab.</p>
                </div>
                <button
                  type="button"
                  class="cta-secondary cta-compact"
                  (click)="store.launchSimulator()"
                >
                  Open Blank Canvas
                </button>
              </div>

              <div class="blueprint-rows">
                @for (item of previews; track item.id) {
                  <button
                    type="button"
                    class="blueprint-row"
                    (click)="store.launchSimulator(item.id)"
                  >
                    <span class="bp-left">
                      <span class="bp-title">{{ item.label }}</span>
                      <span class="bp-tag">{{ item.tag }}</span>
                    </span>
                    <span class="bp-right">
                      <span class="bp-metric">{{ item.peakRps.toLocaleString() }} RPS</span>
                      <span class="bp-metric">{{ item.baseP95 }} ms P95</span>
                      <span class="bp-metric">{{ item.cost }}</span>
                      <span class="bp-arrow" aria-hidden="true">→</span>
                    </span>
                  </button>
                }
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer class="page-footer">
        <div class="footer-bar">
          <div class="footer-brand">
            <strong>scalecanvas</strong>
            <span>Open System Design Simulator</span>
          </div>
          <div class="footer-author">Developed by <strong>Bharat Pahwa</strong></div>
        </div>
      </footer>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
    }

    .flux-page {
      --bw-bg: #f4f6fb;
      --bw-surface: rgb(255 255 255 / 0.72);
      --bw-elevated: rgb(255 255 255 / 0.56);
      --bw-hover: rgb(241 245 252 / 0.85);
      --bw-canvas: rgb(248 250 255 / 0.72);
      --bw-dot: rgb(15 23 42 / 0.14);
      --bw-border: rgb(15 23 42 / 0.1);
      --bw-border-strong: rgb(15 23 42 / 0.2);
      --bw-ink: #0b0f19;
      --bw-ink-secondary: #334155;
      --bw-muted: #64748b;
      --bw-solid-bg: #0f172a;
      --bw-solid-hover: #1e293b;
      --bw-solid-ink: #ffffff;
      --accent: #2563eb;
      --accent-soft: rgb(37 99 235 / 0.14);
      --ok: #15803d;
      --warn: #b45309;
      --err: #b91c1c;

      position: relative;
      isolation: isolate;
      min-block-size: 100dvh;
      display: flex;
      flex-direction: column;
      background-color: var(--bw-bg);
      background-image: radial-gradient(var(--bw-dot) 1px, transparent 1px);
      background-size: 26px 26px;
      color: var(--bw-ink);
      overflow-x: clip;
    }

    .flux-page.dark-theme {
      --bw-bg: #06080f;
      --bw-surface: rgb(20 23 33 / 0.68);
      --bw-elevated: rgb(29 33 46 / 0.64);
      --bw-hover: rgb(42 48 66 / 0.76);
      --bw-canvas: rgb(11 14 22 / 0.72);
      --bw-dot: rgb(255 255 255 / 0.11);
      --bw-border: rgb(255 255 255 / 0.14);
      --bw-border-strong: rgb(255 255 255 / 0.28);
      --bw-ink: #f8fafc;
      --bw-ink-secondary: #cbd5e1;
      --bw-muted: #94a3b8;
      --bw-solid-bg: #f8fafc;
      --bw-solid-hover: #e2e8f0;
      --bw-solid-ink: #090d16;
      --accent: #60a5fa;
      --accent-soft: rgb(96 165 250 / 0.18);
      --ok: #4ade80;
      --warn: #fbbf24;
      --err: #f87171;
    }

    /* Ambient Translucent Light Orbs for Liquid Glass Refraction */
    .ambient-field {
      position: fixed;
      inset: 0;
      z-index: -1;
      pointer-events: none;
      overflow: hidden;
    }

    .ambient-orb {
      position: absolute;
      border-radius: 50%;
      filter: blur(72px);
    }

    .orb-blue {
      inline-size: min(62vw, 680px);
      block-size: min(62vw, 680px);
      inset-block-start: -180px;
      inset-inline-start: -120px;
      background: radial-gradient(circle, rgb(59 130 246 / 0.24), transparent 70%);
    }

    .orb-cyan {
      inline-size: min(56vw, 620px);
      block-size: min(56vw, 620px);
      inset-block-start: 40px;
      inset-inline-end: -140px;
      background: radial-gradient(circle, rgb(6 182 212 / 0.2), transparent 70%);
    }

    .orb-indigo {
      inline-size: min(64vw, 720px);
      block-size: min(64vw, 720px);
      inset-block-end: -220px;
      inset-inline-start: 22%;
      background: radial-gradient(circle, rgb(99 102 241 / 0.16), transparent 72%);
    }

    .flux-page.dark-theme .orb-blue {
      background: radial-gradient(circle, rgb(37 99 235 / 0.3), transparent 70%);
    }

    .flux-page.dark-theme .orb-cyan {
      background: radial-gradient(circle, rgb(14 165 233 / 0.24), transparent 70%);
    }

    .flux-page.dark-theme .orb-indigo {
      background: radial-gradient(circle, rgb(79 70 229 / 0.22), transparent 72%);
    }

    /* Sticky Liquid Glass Pill Navbar */
    .nav-shell {
      position: sticky;
      top: 0;
      z-index: 40;
      padding: 0.75rem 1.25rem 0;
    }

    .nav-pill {
      max-inline-size: 1080px;
      margin-inline: auto;
      padding: 0.4375rem 0.5625rem 0.4375rem 0.875rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(28px) saturate(200%);
      -webkit-backdrop-filter: blur(28px) saturate(200%);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    .nav-brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-inline-size: 0;
    }

    .brand-glyph {
      inline-size: 2rem;
      block-size: 2rem;
      border-radius: var(--radius-pill);
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .brand-wordmark {
      font-family: var(--font-display);
      font-size: 1.0625rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--bw-ink);
      white-space: nowrap;
    }

    .live-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.7rem;
      font-weight: 600;
      padding: 0.1875rem 0.625rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      border: 1px solid var(--bw-border);
    }

    .live-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 999px;
      background: var(--ok);
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 1.25rem;
    }

    .nav-anchor {
      font-size: 0.84375rem;
      font-weight: 550;
      color: var(--bw-muted);
      text-decoration: none;
      transition: color 140ms ease;
    }

    .nav-anchor:hover {
      color: var(--bw-ink);
    }

    .nav-actions {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .theme-pill {
      font: inherit;
      font-size: 0.875rem;
      min-inline-size: 2.2rem;
      min-block-size: 2.2rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--bw-border);
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      cursor: pointer;
      display: grid;
      place-items: center;
      transition:
        background-color 140ms ease,
        color 140ms ease;
    }

    .theme-pill:hover {
      background: var(--bw-hover);
      color: var(--bw-ink);
    }

    .nav-launch-btn {
      font: inherit;
      font-size: 0.84375rem;
      font-weight: 600;
      padding: 0.45rem 1rem;
      min-block-size: 2.2rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      transition:
        background-color 140ms ease,
        transform 100ms ease;
    }

    .nav-launch-btn:hover {
      background: var(--bw-solid-hover);
    }

    .nav-launch-btn:active {
      transform: scale(0.98);
    }

    /* Main Content Container */
    .page-main {
      flex: 1;
      max-inline-size: 1080px;
      inline-size: 100%;
      min-inline-size: 0;
      margin-inline: auto;
      padding: 2.25rem 1.25rem 3.5rem;
      display: flex;
      flex-direction: column;
      gap: 3rem;
    }

    .showcase-section,
    .bento-section {
      inline-size: 100%;
      min-inline-size: 0;
    }

    /* Compact High-Impact Hero */
    .hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 1rem;
    }

    .eyebrow-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      max-inline-size: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.32rem 0.9rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(20px) saturate(185%);
      -webkit-backdrop-filter: blur(20px) saturate(185%);
      color: var(--bw-ink-secondary);
    }

    .eyebrow-dot {
      inline-size: 7px;
      block-size: 7px;
      flex-shrink: 0;
      border-radius: 50%;
      background: var(--accent);
    }

    .hero-headline {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.85rem, 1.25rem + 3.2vw, 3.65rem);
      font-weight: 800;
      line-height: 1.05;
      letter-spacing: -0.04em;
      text-wrap: balance;
      color: var(--bw-ink);
    }

    .headline-accent {
      background: linear-gradient(115deg, var(--accent), #0ea5e9 55%, #6366f1);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }

    .hero-lead {
      margin: 0;
      max-inline-size: 62ch;
      font-size: 1rem;
      line-height: 1.55;
      text-wrap: pretty;
      color: var(--bw-ink-secondary);
    }

    .hero-cta-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.65rem;
      padding-top: 0.25rem;
    }

    .cta-primary,
    .cta-secondary {
      font: inherit;
      font-size: 0.9rem;
      font-weight: 600;
      padding: 0.7rem 1.4rem;
      min-block-size: 2.75rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      transition:
        background-color 140ms ease,
        transform 100ms ease;
    }

    .cta-primary:active,
    .cta-secondary:active {
      transform: scale(0.985);
    }

    .cta-primary {
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
    }

    .cta-primary:hover {
      background: var(--bw-solid-hover);
    }

    .cta-secondary {
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(22px) saturate(190%);
      -webkit-backdrop-filter: blur(22px) saturate(190%);
      color: var(--bw-ink);
    }

    .cta-secondary:hover {
      background:
        linear-gradient(var(--bw-hover), var(--bw-hover)) padding-box,
        var(--glass-rim-strong) border-box;
    }

    .cta-compact {
      font-size: 0.8125rem;
      padding: 0.45rem 1rem;
      min-block-size: 2.2rem;
    }

    /* Interactive Liquid Glass Workbench Preview */
    .showcase-card {
      inline-size: 100%;
      min-inline-size: 0;
      border-radius: 28px;
      padding: 0.875rem;
      border: 1px solid transparent;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(30px) saturate(200%);
      -webkit-backdrop-filter: blur(30px) saturate(200%);
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .showcase-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.625rem;
      min-inline-size: 0;
    }

    .blueprint-tabs {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.2rem;
      padding: 0.22rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
    }

    .tab-pill {
      font: inherit;
      font-size: 0.78125rem;
      font-weight: 550;
      padding: 0.34rem 0.8rem;
      flex: 0 0 auto;
      white-space: nowrap;
      touch-action: manipulation;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background: transparent;
      color: var(--bw-muted);
      cursor: pointer;
      transition:
        background-color 140ms ease,
        color 140ms ease;
    }

    .tab-pill:hover {
      color: var(--bw-ink);
    }

    .tab-pill.active {
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
      font-weight: 650;
    }

    .sim-controls-pill {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem;
      padding: 0.22rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
    }

    .mini-mode-btn {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.3rem 0.65rem;
      flex: 0 0 auto;
      white-space: nowrap;
      touch-action: manipulation;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background: transparent;
      color: var(--bw-ink-secondary);
      cursor: pointer;
      transition:
        background-color 140ms ease,
        color 140ms ease,
        border-color 140ms ease;
    }

    .mini-mode-btn:hover {
      color: var(--bw-ink);
      background: var(--bw-hover);
    }

    .mini-mode-btn.active {
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
    }

    .mini-mode-btn.chaos-btn.active {
      background: var(--err);
      color: #ffffff;
    }

    .mini-mode-btn.trace-btn {
      border-color: var(--bw-border);
      color: var(--accent);
    }

    .mini-mode-btn.trace-btn.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }

    .showcase-stage {
      border-radius: 22px;
      border: 1px solid var(--bw-border);
      background-color: var(--bw-canvas);
      background-image: radial-gradient(var(--bw-dot) 1.2px, transparent 1.2px);
      background-size: 20px 20px;
      padding: 0.875rem;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
      inline-size: 100%;
      min-inline-size: 0;
    }

    .stage-aspect {
      position: relative;
      flex: none;
      inline-size: 100%;
      max-inline-size: 760px;
      aspect-ratio: 560 / 236;
      margin-inline: auto;
      container-type: inline-size;
    }

    .stage-svg {
      position: absolute;
      inset: 0;
      z-index: 1;
      inline-size: 100%;
      block-size: 100%;
      display: block;
      pointer-events: none;
    }

    .stage-wire {
      stroke: var(--bw-ink-secondary);
      stroke-width: 2.25;
      stroke-dasharray: 6 5;
      opacity: 0.88;
      animation: stagePulse 1.5s linear infinite;
    }

    .stage-wire.surge {
      animation-duration: 0.65s;
      opacity: 1;
    }

    .stage-wire.lit {
      stroke: var(--accent);
      stroke-width: 3;
      opacity: 1;
      animation-duration: 0.75s;
    }

    @keyframes stagePulse {
      to {
        stroke-dashoffset: -22;
      }
    }

    /* Glass Nodes Inside Live Stage */
    .stage-glass-node {
      font: inherit;
      text-align: start;
      color: var(--bw-ink);
      position: absolute;
      z-index: 2;
      border-radius: clamp(8px, 2cqw, 14px);
      padding: clamp(3px, 1cqw, 9px) clamp(5px, 1.3cqw, 11px);
      border: 1.5px solid transparent;
      background:
        var(--glass-node-bg) padding-box,
        var(--glass-node-rim) border-box;
      backdrop-filter: blur(18px) saturate(190%);
      -webkit-backdrop-filter: blur(18px) saturate(190%);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      touch-action: manipulation;
      cursor: pointer;
      transition:
        border-color 140ms ease,
        transform 140ms ease;
    }

    .stage-glass-node:hover {
      transform: translateY(-1px);
      background:
        var(--glass-node-bg) padding-box,
        var(--glass-rim-strong) border-box;
    }

    .stage-glass-node.hot {
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--warn), var(--warn)) border-box;
    }

    .stage-glass-node.offline {
      opacity: 0.74;
      border: 1.5px dashed var(--err);
      background: var(--bw-surface);
    }

    .stage-glass-node.trace-visited {
      outline: 2px solid color-mix(in oklab, var(--accent) 55%, transparent);
      outline-offset: 2px;
    }

    .stage-glass-node.trace-current {
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--accent), var(--accent)) border-box;
      outline: 2.5px solid var(--accent);
      outline-offset: 2px;
    }

    .sgn-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem;
    }

    .sgn-code {
      font-family: var(--font-mono);
      font-size: clamp(7px, 1.5cqw, 10px);
      font-weight: 700;
      line-height: 1;
      color: var(--bw-muted);
    }

    .sgn-state {
      font-family: var(--font-mono);
      font-size: clamp(7px, 1.5cqw, 10px);
      font-weight: 700;
      line-height: 1;
      color: var(--ok);
    }

    .sgn-state.warn {
      color: var(--warn);
    }

    .sgn-state.err {
      color: var(--err);
    }

    .sgn-name {
      font-size: clamp(8px, 1.85cqw, 12px);
      font-weight: 650;
      line-height: 1.15;
      color: var(--bw-ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .sgn-bar-track {
      display: block;
      inline-size: 100%;
      block-size: clamp(2.5px, 0.6cqw, 4px);
      border-radius: 999px;
      background: var(--bw-border);
      overflow: hidden;
    }

    .sgn-bar-fill {
      display: block;
      block-size: 100%;
      border-radius: 999px;
      background: var(--ok);
      transition: width 220ms ease;
    }

    .sgn-bar-fill.warn {
      background: var(--warn);
    }

    .sgn-bar-fill.err {
      background: var(--err);
    }

    .trace-callout {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      padding: 0.5rem 0.75rem;
      border-radius: 14px;
      border: 1px solid transparent;
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim) border-box;
      font-size: 0.78125rem;
    }

    .trace-badge {
      font-family: var(--font-mono);
      font-size: 0.6875rem;
      font-weight: 700;
      padding: 0.18rem 0.55rem;
      border-radius: var(--radius-pill);
      background: var(--accent);
      color: #ffffff;
    }

    .trace-copy {
      flex: 1;
      min-inline-size: 180px;
      color: var(--bw-ink);
      font-weight: 500;
    }

    .trace-reset-link {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      border: 1px solid var(--bw-border);
      border-radius: var(--radius-pill);
      padding: 0.18rem 0.6rem;
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      cursor: pointer;
    }

    .showcase-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.125rem 0.25rem;
    }

    .telemetry-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .tele-pill {
      display: inline-flex;
      align-items: baseline;
      gap: 0.4rem;
      padding: 0.32rem 0.75rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
    }

    .tele-pill.tele-warn {
      border-color: var(--err);
    }

    .tele-pill.tele-warn .tele-value {
      color: var(--err);
    }

    .tele-label {
      font-size: 0.72rem;
      color: var(--bw-muted);
    }

    .tele-value {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      font-weight: 650;
      color: var(--bw-ink);
    }

    .stage-launch-link {
      font: inherit;
      font-size: 0.84375rem;
      font-weight: 650;
      color: var(--bw-ink);
      background: transparent;
      border: none;
      padding: 0.35rem 0.5rem;
      cursor: pointer;
    }

    .stage-launch-link:hover {
      text-decoration: underline;
    }

    /* 3-Step Workflow Strip */
    .flow-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.875rem;
    }

    .flow-pill-card {
      min-inline-size: 0;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 1.05rem 1.125rem;
      border-radius: 22px;
      border: 1px solid transparent;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(22px) saturate(190%);
      -webkit-backdrop-filter: blur(22px) saturate(190%);
    }

    .flow-step {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.25rem 0.5rem;
      border-radius: var(--radius-pill);
      background: var(--accent-soft);
      color: var(--accent);
      flex-shrink: 0;
    }

    .flow-pill-card h3 {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 700;
      color: var(--bw-ink);
    }

    .flow-pill-card p {
      margin: 0.25rem 0 0;
      font-size: 0.8125rem;
      line-height: 1.45;
      color: var(--bw-ink-secondary);
    }

    /* Liquid Glass Bento Section */
    .bento-section {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }

    .section-intro {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      max-inline-size: 56ch;
    }

    .section-heading {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.5rem, 1.2rem + 1.4vw, 2.1rem);
      font-weight: 750;
      letter-spacing: -0.03em;
      line-height: 1.14;
      color: var(--bw-ink);
    }

    .section-copy {
      margin: 0;
      font-size: 0.95rem;
      line-height: 1.55;
      color: var(--bw-ink-secondary);
      text-wrap: pretty;
    }

    .bento-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
    }

    .bento-card {
      min-inline-size: 0;
      border-radius: 24px;
      padding: 1.4rem;
      border: 1px solid transparent;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(24px) saturate(190%);
      -webkit-backdrop-filter: blur(24px) saturate(190%);
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }

    .bento-wide {
      grid-column: span 2;
    }

    .bento-card h3 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.0625rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--bw-ink);
    }

    .bento-card p {
      margin: 0;
      font-size: 0.89rem;
      line-height: 1.52;
      color: var(--bw-ink-secondary);
      max-inline-size: 60ch;
      text-wrap: pretty;
    }

    .bento-visual {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
      margin-bottom: 0.15rem;
    }

    .chip {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      font-weight: 550;
      padding: 0.25rem 0.65rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
      color: var(--bw-ink-secondary);
    }

    .chip-solid {
      background: var(--bw-solid-bg);
      border-color: transparent;
      color: var(--bw-solid-ink);
    }

    .chip-accent {
      background: var(--accent-soft);
      border-color: color-mix(in oklab, var(--accent) 32%, transparent);
      color: var(--accent);
    }

    /* Blueprint Launcher Rows */
    .templates-header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .templates-header p {
      margin-top: 0.2rem;
    }

    .blueprint-rows {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      margin-top: 0.25rem;
    }

    .blueprint-row {
      font: inherit;
      inline-size: 100%;
      padding: 0.8rem 1rem;
      border-radius: 16px;
      border: 1px solid var(--bw-border);
      background: var(--bw-elevated);
      color: var(--bw-ink);
      cursor: pointer;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      text-align: start;
      transition:
        background-color 140ms ease,
        border-color 140ms ease;
    }

    .blueprint-row:hover {
      background: var(--bw-hover);
      border-color: var(--bw-border-strong);
    }

    .bp-left {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.625rem;
    }

    .bp-title {
      font-weight: 650;
      font-size: 0.92rem;
    }

    .bp-tag {
      font-size: 0.78rem;
      color: var(--bw-muted);
    }

    .bp-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
    }

    .bp-metric {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      padding: 0.2rem 0.58rem;
      border-radius: var(--radius-pill);
      background: var(--bw-surface);
      border: 1px solid var(--bw-border);
      color: var(--bw-ink-secondary);
    }

    .bp-arrow {
      font-size: 1rem;
      color: var(--bw-ink);
      margin-inline-start: 0.25rem;
    }

    /* Footer */
    .page-footer {
      border-top: 1px solid var(--bw-border);
      background: var(--glass-bg);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
    }

    .footer-bar {
      max-inline-size: 1080px;
      margin-inline: auto;
      padding: 1.1rem 1.25rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      font-size: 0.84375rem;
      color: var(--bw-muted);
    }

    .footer-brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .footer-brand strong,
    .footer-author strong {
      color: var(--bw-ink);
      font-weight: 650;
    }

    @media (prefers-reduced-motion: reduce) {
      .stage-wire {
        animation: none;
        stroke-dasharray: none;
      }

      .nav-anchor,
      .theme-pill,
      .nav-launch-btn,
      .cta-primary,
      .cta-secondary,
      .tab-pill,
      .mini-mode-btn,
      .stage-glass-node,
      .sgn-bar-fill,
      .blueprint-row {
        transition: none;
      }
    }

    @media (max-width: 960px) {
      .live-chip {
        display: none;
      }

      .showcase-toolbar {
        flex-direction: column;
        align-items: stretch;
      }

      .blueprint-tabs {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        inline-size: 100%;
        border-radius: 16px;
        gap: 0.25rem;
      }

      .sim-controls-pill {
        inline-size: 100%;
        justify-content: center;
        border-radius: 16px;
      }

      .flow-strip {
        grid-template-columns: 1fr;
      }

      .tele-pill-spec {
        display: none;
      }
    }

    @media (max-width: 760px) {
      .nav-shell {
        padding: 0.625rem 0.875rem 0;
      }

      .nav-links {
        display: none;
      }

      .page-main {
        padding: 1.5rem 0.875rem 2.75rem;
        gap: 2.25rem;
      }

      .bento-grid {
        grid-template-columns: 1fr;
      }

      .bento-wide {
        grid-column: span 1;
      }

      .bento-card {
        border-radius: 20px;
        padding: 1.125rem;
      }

      .showcase-footer {
        flex-direction: column;
        align-items: stretch;
      }

      .stage-launch-link {
        text-align: center;
        border: 1px solid var(--bw-border);
        border-radius: var(--radius-pill);
        background: var(--bw-elevated);
        padding: 0.55rem 0.875rem;
      }
    }

    @media (max-width: 600px) {
      .nav-pill {
        padding: 0.375rem 0.4375rem 0.375rem 0.75rem;
        gap: 0.5rem;
      }

      .brand-wordmark {
        font-size: 0.95rem;
      }

      .nav-launch-btn {
        padding: 0.4rem 0.8125rem;
        font-size: 0.8125rem;
      }

      .eyebrow-pill {
        border-radius: var(--radius-pill);
        justify-content: center;
        gap: 0.35rem;
        font-size: clamp(0.625rem, 2.8vw, 0.72rem);
        padding: 0.28rem 0.7rem;
      }

      .hero-lead {
        font-size: 0.9375rem;
      }

      .hero-cta-row {
        flex-direction: column;
        inline-size: 100%;
      }

      .cta-primary,
      .cta-secondary {
        inline-size: 100%;
      }

      .showcase-card {
        border-radius: 20px;
        padding: 0.6875rem;
      }

      .blueprint-tabs {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .tab-pill {
        padding: 0.4rem 0.5rem;
        font-size: 0.75rem;
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .showcase-stage {
        border-radius: 16px;
        padding: 0.5rem;
      }

      .trace-callout {
        flex-direction: column;
        align-items: flex-start;
      }

      .trace-copy {
        min-inline-size: 0;
      }

      .telemetry-pills {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.375rem;
      }

      .tele-pill {
        flex-direction: column;
        align-items: flex-start;
        gap: 0.1rem;
        padding: 0.4375rem 0.5625rem;
        border-radius: 12px;
      }

      .tele-label {
        font-size: 0.65rem;
      }

      .tele-value {
        font-size: 0.72rem;
      }

      .blueprint-row {
        padding: 0.75rem 0.875rem;
        gap: 0.5rem;
      }

      .footer-bar {
        flex-direction: column;
        text-align: center;
        padding: 1rem 0.875rem;
      }
    }
  `,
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
