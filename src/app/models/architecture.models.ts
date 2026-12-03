export type NodeKind =
  | 'client'
  | 'cdn'
  | 'load-balancer'
  | 'api-gateway'
  | 'rate-limiter'
  | 'app-server'
  | 'worker'
  | 'redis'
  | 'message-queue'
  | 'pub-sub'
  | 'sql-db'
  | 'nosql-db'
  | 'object-storage'
  | 'search-index'
  | 'notification'
  | 'monitoring';

export type PortSide = 'top' | 'right' | 'bottom' | 'left';

export type LoadProfile = 'normal' | 'peak' | 'flash-sale' | 'custom';

export type SampleScenarioId = 'ticket-booking' | 'url-shortener' | 'realtime-chat';

export type EdgeProtocol =
  | 'sync-http'
  | 'cache'
  | 'lock'
  | 'async-queue'
  | 'db-rw'
  | 'replication';

export type PaletteCategory = 'Edge' | 'Compute' | 'Data & Storage' | 'Async & Platform';

export interface PaletteItem {
  kind: NodeKind;
  label: string;
  shortTag: string;
  category: PaletteCategory;
  defaultRole: string;
  roleOptions: string[];
  defaultReplicas: number;
  defaultCapacityPerReplica: number;
  costPerReplica: number;
  defaultNotes: string;
  accentColor: string;
}

export interface ArchNode {
  id: string;
  kind: NodeKind;
  label: string;
  x: number;
  y: number;
  replicas: number;
  capacityPerReplica: number;
  costPerReplica: number;
  role: string;
  notes: string;
  cacheHitRatio: number; // Used by Redis & CDN (0-99)
  ttlSeconds: number;
  isFailed: boolean;
}

export type ArchitectureCostProfile =
  | 'cloud-managed'
  | 'multi-region'
  | 'kubernetes'
  | 'serverless';

export type AzRedundancyMode = 'single-az' | 'multi-az';

export interface InfraCostConfig {
  architectureProfile: ArchitectureCostProfile;
  azMode: AzRedundancyMode;
  egressRatePerTbUsd: number;
  monthlyEgressTb: number;
}

export interface InfraCostNodeItem {
  nodeId: string;
  label: string;
  kind: NodeKind;
  category: PaletteCategory;
  replicas: number;
  unitCostUsd: number;
  monthlyTotalUsd: number;
}

export interface InfraCostBreakdown {
  architectureProfile: ArchitectureCostProfile;
  architectureLabel: string;
  azMode: AzRedundancyMode;
  servicesMonthlyUsd: number;
  egressMonthlyUsd: number;
  controlPlaneMonthlyUsd: number;
  totalMonthlyUsd: number;
  totalAnnualUsd: number;
  costPerMillionRequestsUsd: number;
  byCategory: { category: PaletteCategory; amountUsd: number; pct: number }[];
  nodeItems: InfraCostNodeItem[];
}

export const ARCHITECTURE_COST_PROFILES: {
  id: ArchitectureCostProfile;
  label: string;
  multiplier: number;
  controlPlaneBaseUsd: number;
  description: string;
}[] = [
  {
    id: 'cloud-managed',
    label: 'Cloud Managed (Standard)',
    multiplier: 1.0,
    controlPlaneBaseUsd: 0,
    description: 'Managed load balancers, RDS, Redis, and cloud PaaS queues.',
  },
  {
    id: 'multi-region',
    label: 'Multi-Region Active-Active',
    multiplier: 2.1,
    controlPlaneBaseUsd: 180,
    description: 'Cross-region active-active clusters, global DNS/LB, and replication overhead.',
  },
  {
    id: 'kubernetes',
    label: 'Kubernetes / Self-Hosted',
    multiplier: 0.74,
    controlPlaneBaseUsd: 75,
    description: 'Consolidated node pools on EKS/GKE with lower per-service compute overhead.',
  },
  {
    id: 'serverless',
    label: 'Serverless / Pay-Per-Use',
    multiplier: 0.68,
    controlPlaneBaseUsd: 0,
    description: 'Minimal idle baseline with request-driven scaling based on simulated RPS.',
  },
];

export interface ArchEdge {
  id: string;
  sourceId: string;
  targetId: string;
  sourcePort?: PortSide;
  targetPort?: PortSide;
  label: string;
  protocol: EdgeProtocol;
}

export type HealthStatus = 'healthy' | 'elevated' | 'overloaded' | 'offline';

export interface NodeTelemetry {
  nodeId: string;
  incomingRps: number;
  handledRps: number;
  droppedRps: number;
  maxCapacityRps: number;
  utilizationPct: number;
  estimatedLatencyMs: number;
  status: HealthStatus;
  isSpof: boolean;
}

export interface EdgeTelemetry {
  edgeId: string;
  rps: number;
  status: 'idle' | 'flowing' | 'heavy' | 'congested' | 'broken';
}

export interface SystemTelemetrySummary {
  targetRps: number;
  deliveredRps: number;
  droppedRps: number;
  errorRatePct: number;
  p95LatencyMs: number;
  monthlyCostUsd: number;
  spofCount: number;
  overloadedCount: number;
  failedCount: number;
  nodeMetrics: Record<string, NodeTelemetry>;
  edgeMetrics: Record<string, EdgeTelemetry>;
}

export interface CapacityInputs {
  dau: number;
  requestsPerUserPerDay: number;
  peakMultiplier: number;
  readPercent: number;
  payloadKb: number;
}

export interface CapacityEstimates {
  avgRps: number;
  peakRps: number;
  readRps: number;
  writeRps: number;
  dailyStorageGb: number;
  yearlyStorageTb: number;
  recommendedCacheGb: number;
}

export interface ArchitectureSnapshot {
  id: string;
  name: string;
  createdAt: string;
  nodeCount: number;
  edgeCount: number;
  score: number;
  targetRps: number;
  nodes: ArchNode[];
  edges: ArchEdge[];
}

export interface EvaluationMetric {
  label: string;
  score: number;
  maxScore: number;
  detail: string;
}

export interface MockEvaluationResult {
  overallScore: number;
  tier: 'Production Ready' | 'Strong Foundation' | 'Promising Draft' | 'Needs Key Components';
  evaluatedAt: string;
  summary: string;
  metrics: EvaluationMetric[];
  strengths: string[];
  gaps: string[];
}

export interface ProjectBranding {
  projectTitle: string;
  companyName: string;
  author: string;
  clientName: string;
  slaTarget: string;
  summary: string;
  watermarkText: string;
  includeCostingInReport: boolean;
  logoDataUrl: string | null;
}

export interface SavedProjectFile {
  version: 1;
  savedAt: string;
  targetRps: number;
  branding: ProjectBranding;
  costConfig?: InfraCostConfig;
  nodes: ArchNode[];
  edges: ArchEdge[];
}

export const PALETTE_CATALOG: PaletteItem[] = [
  // Edge
  {
    kind: 'client',
    label: 'Client / Edge',
    shortTag: 'CLI',
    category: 'Edge',
    defaultRole: 'Web & Mobile Traffic',
    roleOptions: ['Web & Mobile Traffic', 'Public API Consumers', 'WebSocket Clients'],
    defaultReplicas: 1,
    defaultCapacityPerReplica: 50000,
    costPerReplica: 0,
    defaultNotes: 'Generates concurrent user traffic and burst spikes.',
    accentColor: '#5f6368',
  },
  {
    kind: 'cdn',
    label: 'CDN / Edge Cache',
    shortTag: 'CDN',
    category: 'Edge',
    defaultRole: 'Static & Public Read Cache',
    roleOptions: ['Static & Public Read Cache', 'Geo-Edge PoP Caching', 'Signed Media Delivery'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 25000,
    costPerReplica: 95,
    defaultNotes: 'Caches static assets and public reads close to end users.',
    accentColor: '#0284c7',
  },
  {
    kind: 'load-balancer',
    label: 'Load Balancer',
    shortTag: 'LB',
    category: 'Edge',
    defaultRole: 'L7 Round-Robin + Health Checks',
    roleOptions: [
      'L7 Round-Robin + Health Checks',
      'L4 Least Connections',
      'Geo-DNS + Anycast LB',
    ],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 12000,
    costPerReplica: 85,
    defaultNotes: 'TLS termination, active health checks, and even traffic distribution.',
    accentColor: '#1a73e8',
  },
  {
    kind: 'api-gateway',
    label: 'API Gateway',
    shortTag: 'GW',
    category: 'Edge',
    defaultRole: 'Rate Limiting + Auth',
    roleOptions: ['Rate Limiting + Auth', 'Token Bucket Throttling', 'BFF Request Router'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 8000,
    costPerReplica: 110,
    defaultNotes: 'Enforces JWT validation and per-client rate limits.',
    accentColor: '#00897b',
  },
  {
    kind: 'rate-limiter',
    label: 'Rate Limiter',
    shortTag: 'RL',
    category: 'Edge',
    defaultRole: 'Token Bucket (Per-IP/User)',
    roleOptions: [
      'Token Bucket (Per-IP/User)',
      'Sliding Window Counter',
      'Leaky Bucket Throttling',
    ],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 14000,
    costPerReplica: 70,
    defaultNotes: 'Protects downstream services from abusive bursts and scrapers.',
    accentColor: '#b06000',
  },

  // Compute
  {
    kind: 'app-server',
    label: 'App Server',
    shortTag: 'APP',
    category: 'Compute',
    defaultRole: 'Stateless API Service',
    roleOptions: ['Stateless API Service', 'Booking / Checkout Service', 'Auth & Session Service'],
    defaultReplicas: 3,
    defaultCapacityPerReplica: 2500,
    costPerReplica: 140,
    defaultNotes: 'Horizontally scaled stateless compute containers.',
    accentColor: '#0f9d58',
  },
  {
    kind: 'worker',
    label: 'Background Worker',
    shortTag: 'WRK',
    category: 'Compute',
    defaultRole: 'Async Job Consumer',
    roleOptions: ['Async Job Consumer', 'Media / PDF Processor', 'Webhook Retry Worker'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 3000,
    costPerReplica: 105,
    defaultNotes: 'Processes queued jobs off the critical request path.',
    accentColor: '#188038',
  },

  // Data & Storage
  {
    kind: 'redis',
    label: 'Redis Cache/Lock',
    shortTag: 'RDS',
    category: 'Data & Storage',
    defaultRole: 'Cache-Aside + TTL',
    roleOptions: [
      'Cache-Aside + TTL',
      'Distributed Seat Lock (TTL)',
      'Write-Through Cache',
      'Sliding Window Counters',
    ],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 15000,
    costPerReplica: 165,
    defaultNotes: 'Absorbs hot reads and coordinates short-TTL distributed locks.',
    accentColor: '#d93025',
  },
  {
    kind: 'sql-db',
    label: 'SQL Database',
    shortTag: 'SQL',
    category: 'Data & Storage',
    defaultRole: 'Primary + Read Replica',
    roleOptions: [
      'Primary + Read Replica',
      'Single Primary (ACID)',
      'Sharded Cluster (By Key)',
    ],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 1800,
    costPerReplica: 290,
    defaultNotes: 'ACID source of truth with row-level locking / optimistic concurrency.',
    accentColor: '#0284c7',
  },
  {
    kind: 'nosql-db',
    label: 'NoSQL Database',
    shortTag: 'NSQ',
    category: 'Data & Storage',
    defaultRole: 'Partitioned Key-Value / Doc',
    roleOptions: [
      'Partitioned Key-Value / Doc',
      'Wide-Column Time-Series',
      'Multi-Region Active-Active',
    ],
    defaultReplicas: 3,
    defaultCapacityPerReplica: 6000,
    costPerReplica: 220,
    defaultNotes: 'High-throughput horizontal partitioning for feeds, logs, or catalogs.',
    accentColor: '#00796b',
  },
  {
    kind: 'object-storage',
    label: 'Object Storage',
    shortTag: 'S3',
    category: 'Data & Storage',
    defaultRole: 'Blob & Media Store (S3)',
    roleOptions: ['Blob & Media Store (S3)', 'Pre-Signed Upload Target', 'Cold Archive Tier'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 12000,
    costPerReplica: 60,
    defaultNotes: '11-nines durable storage for images, tickets, and backups.',
    accentColor: '#455a64',
  },
  {
    kind: 'search-index',
    label: 'Search Engine',
    shortTag: 'SRC',
    category: 'Data & Storage',
    defaultRole: 'Full-Text Inverted Index',
    roleOptions: [
      'Full-Text Inverted Index',
      'Geo + Faceted Search',
      'Vector + Keyword Hybrid',
    ],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 3500,
    costPerReplica: 210,
    defaultNotes: 'Powers low-latency autocomplete, filtering, and full-text queries.',
    accentColor: '#e37400',
  },

  // Async & Platform
  {
    kind: 'message-queue',
    label: 'Message Queue',
    shortTag: 'MQ',
    category: 'Async & Platform',
    defaultRole: 'Partitioned Topic + DLQ',
    roleOptions: ['Partitioned Topic + DLQ', 'Work Queue + Retries', 'FIFO Ordered Queue'],
    defaultReplicas: 3,
    defaultCapacityPerReplica: 10000,
    costPerReplica: 130,
    defaultNotes: 'Buffers write bursts and decouples async downstream consumers.',
    accentColor: '#e37400',
  },
  {
    kind: 'pub-sub',
    label: 'Event Bus / Pub-Sub',
    shortTag: 'BUS',
    category: 'Async & Platform',
    defaultRole: 'Multi-Subscriber Fan-Out',
    roleOptions: ['Multi-Subscriber Fan-Out', 'Domain Event Router', 'Webhook Dispatcher'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 12000,
    costPerReplica: 115,
    defaultNotes: 'Broadcasts domain events to multiple independent services.',
    accentColor: '#c25e00',
  },
  {
    kind: 'notification',
    label: 'Notification Service',
    shortTag: 'NTF',
    category: 'Async & Platform',
    defaultRole: 'Email / SMS / Push Fan-Out',
    roleOptions: ['Email / SMS / Push Fan-Out', 'Priority Transactional Alerts', 'Batch Digest Sender'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 4500,
    costPerReplica: 75,
    defaultNotes: 'Delivers booking receipts, OTPs, and real-time push alerts.',
    accentColor: '#00838f',
  },
  {
    kind: 'monitoring',
    label: 'Observability / Logs',
    shortTag: 'OBS',
    category: 'Async & Platform',
    defaultRole: 'Metrics, Logs & Tracing',
    roleOptions: ['Metrics, Logs & Tracing', 'SLO Alerting Pipeline', 'Audit Event Sink'],
    defaultReplicas: 2,
    defaultCapacityPerReplica: 15000,
    costPerReplica: 90,
    defaultNotes: 'Collects latency histograms, error alerts, and distributed traces.',
    accentColor: '#546e7a',
  },
];

export const EDGE_PROTOCOL_OPTIONS: {
  id: EdgeProtocol;
  label: string;
  defaultText: string;
}[] = [
  { id: 'sync-http', label: 'Sync HTTP / gRPC', defaultText: 'HTTPS / REST' },
  { id: 'cache', label: 'Cache Lookup', defaultText: 'Cache Lookup' },
  { id: 'lock', label: 'Distributed Lock', defaultText: 'Acquire Lock' },
  { id: 'async-queue', label: 'Async Queue / Event', defaultText: 'Async Event' },
  { id: 'db-rw', label: 'DB Read / Write', defaultText: 'DB Read/Write' },
  { id: 'replication', label: 'Replication', defaultText: 'WAL Replication' },
];

export const LOAD_PROFILE_RPS: Record<Exclude<LoadProfile, 'custom'>, number> = {
  normal: 2500,
  peak: 7500,
  'flash-sale': 18000,
};
