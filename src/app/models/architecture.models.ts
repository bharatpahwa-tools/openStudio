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

export type SampleScenarioId =
  | 'ticket-booking'
  | 'url-shortener'
  | 'realtime-chat'
  | 'video-streaming'
  | 'ecommerce-platform'
  | 'event-observability';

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
  serviceId?: string;
  serviceName?: string;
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

export interface CloudServicePreset {
  id: string;
  name: string;
  shortCode: string;
  provider: 'AWS' | 'AZURE' | 'GCP' | 'CF' | 'OSS';
  badgeColor: string;
  suggestedCostPerReplica: number;
  suggestedCapacityPerReplica: number;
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
  adrNotes?: string;
  watermarkText: string;
  includeCostingInReport: boolean;
  logoDataUrl: string | null;
}

export type RoundRequirementType = 'functional' | 'non-functional';

export interface RoundChecklistItem {
  id: string;
  type: RoundRequirementType;
  text: string;
  checked: boolean;
}

export interface SavedProjectFile {
  version: 1;
  savedAt: string;
  targetRps: number;
  branding: ProjectBranding;
  costConfig?: InfraCostConfig;
  roundChecklist?: RoundChecklistItem[];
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

export const CLOUD_SERVICE_PRESETS: Record<NodeKind, CloudServicePreset[]> = {
  client: [
    {
      id: 'web-spa',
      name: 'Web App / SPA',
      shortCode: 'WEB',
      provider: 'OSS',
      badgeColor: '#52525b',
      suggestedCostPerReplica: 0,
      suggestedCapacityPerReplica: 50000,
    },
    {
      id: 'mobile-sdk',
      name: 'iOS & Android App',
      shortCode: 'APP',
      provider: 'OSS',
      badgeColor: '#3f3f46',
      suggestedCostPerReplica: 0,
      suggestedCapacityPerReplica: 50000,
    },
    {
      id: 'otel-agent',
      name: 'OTel Edge Collectors',
      shortCode: 'OTEL',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 0,
      suggestedCapacityPerReplica: 60000,
    },
  ],
  cdn: [
    {
      id: 'aws-cloudfront',
      name: 'Amazon CloudFront',
      shortCode: 'CF',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 25000,
    },
    {
      id: 'cloudflare-cdn',
      name: 'Cloudflare CDN',
      shortCode: 'CFD',
      provider: 'CF',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 80,
      suggestedCapacityPerReplica: 30000,
    },
    {
      id: 'azure-frontdoor',
      name: 'Azure Front Door',
      shortCode: 'AFD',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 25000,
    },
    {
      id: 'gcp-cloud-cdn',
      name: 'Google Cloud CDN',
      shortCode: 'GCDN',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 25000,
    },
  ],
  'load-balancer': [
    {
      id: 'aws-alb',
      name: 'AWS ALB / NLB',
      shortCode: 'ALB',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 85,
      suggestedCapacityPerReplica: 12000,
    },
    {
      id: 'cloudflare-lb',
      name: 'Cloudflare Load Balancer',
      shortCode: 'CFLB',
      provider: 'CF',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'azure-lb',
      name: 'Azure App Gateway / LB',
      shortCode: 'AZLB',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 85,
      suggestedCapacityPerReplica: 12000,
    },
    {
      id: 'gcp-cloud-lb',
      name: 'Google Cloud LB',
      shortCode: 'GLB',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 85,
      suggestedCapacityPerReplica: 14000,
    },
    {
      id: 'nginx-plus',
      name: 'NGINX / HAProxy',
      shortCode: 'NGX',
      provider: 'OSS',
      badgeColor: '#15803d',
      suggestedCostPerReplica: 55,
      suggestedCapacityPerReplica: 12000,
    },
  ],
  'api-gateway': [
    {
      id: 'aws-api-gateway',
      name: 'AWS API Gateway',
      shortCode: 'APIGW',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 110,
      suggestedCapacityPerReplica: 9000,
    },
    {
      id: 'azure-apim',
      name: 'Azure API Management',
      shortCode: 'APIM',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 120,
      suggestedCapacityPerReplica: 9000,
    },
    {
      id: 'kong-gateway',
      name: 'Kong API Gateway',
      shortCode: 'KONG',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 10000,
    },
    {
      id: 'gcp-apigee',
      name: 'Google Apigee',
      shortCode: 'APG',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 125,
      suggestedCapacityPerReplica: 9000,
    },
  ],
  'rate-limiter': [
    {
      id: 'aws-waf',
      name: 'AWS WAF + Shield',
      shortCode: 'WAF',
      provider: 'AWS',
      badgeColor: '#c81e1e',
      suggestedCostPerReplica: 70,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'cloudflare-waf',
      name: 'Cloudflare WAF',
      shortCode: 'CFW',
      provider: 'CF',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 65,
      suggestedCapacityPerReplica: 18000,
    },
    {
      id: 'azure-waf',
      name: 'Azure WAF + DDoS',
      shortCode: 'AZWAF',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'redis-token-bucket',
      name: 'Redis Rate Limiter',
      shortCode: 'RL',
      provider: 'OSS',
      badgeColor: '#b91c1c',
      suggestedCostPerReplica: 50,
      suggestedCapacityPerReplica: 15000,
    },
  ],
  'app-server': [
    {
      id: 'aws-lambda',
      name: 'AWS Lambda',
      shortCode: 'λ',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 3000,
    },
    {
      id: 'aws-ecs-fargate',
      name: 'AWS ECS / Fargate',
      shortCode: 'ECS',
      provider: 'AWS',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 140,
      suggestedCapacityPerReplica: 3000,
    },
    {
      id: 'aws-eks',
      name: 'Amazon EKS (K8s)',
      shortCode: 'EKS',
      provider: 'AWS',
      badgeColor: '#0284c7',
      suggestedCostPerReplica: 130,
      suggestedCapacityPerReplica: 3500,
    },
    {
      id: 'azure-functions',
      name: 'Azure Functions',
      shortCode: 'AZFN',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 3000,
    },
    {
      id: 'azure-aks',
      name: 'Azure AKS (K8s)',
      shortCode: 'AKS',
      provider: 'AZURE',
      badgeColor: '#005a9e',
      suggestedCostPerReplica: 130,
      suggestedCapacityPerReplica: 3500,
    },
    {
      id: 'gcp-cloud-run',
      name: 'GCP Cloud Run',
      shortCode: 'RUN',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 105,
      suggestedCapacityPerReplica: 3000,
    },
  ],
  worker: [
    {
      id: 'aws-lambda-async',
      name: 'AWS Lambda Async',
      shortCode: 'λ',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 3000,
    },
    {
      id: 'aws-batch',
      name: 'AWS Batch / Fargate',
      shortCode: 'BTH',
      provider: 'AWS',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 105,
      suggestedCapacityPerReplica: 3500,
    },
    {
      id: 'azure-container-apps',
      name: 'Azure Container Apps',
      shortCode: 'ACA',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 3500,
    },
    {
      id: 'temporal-worker',
      name: 'Temporal / Celery Pool',
      shortCode: 'WRK',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 3500,
    },
  ],
  redis: [
    {
      id: 'aws-elasticache',
      name: 'Amazon ElastiCache',
      shortCode: 'RDC',
      provider: 'AWS',
      badgeColor: '#c81e1e',
      suggestedCostPerReplica: 165,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'azure-redis',
      name: 'Azure Cache for Redis',
      shortCode: 'AZRD',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 165,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'upstash-redis',
      name: 'Upstash Redis',
      shortCode: 'UPS',
      provider: 'OSS',
      badgeColor: '#15803d',
      suggestedCostPerReplica: 120,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'gcp-memorystore',
      name: 'GCP Memorystore',
      shortCode: 'MEM',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 160,
      suggestedCapacityPerReplica: 15000,
    },
  ],
  'message-queue': [
    {
      id: 'aws-msk',
      name: 'Amazon MSK (Kafka)',
      shortCode: 'MSK',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 130,
      suggestedCapacityPerReplica: 12000,
    },
    {
      id: 'aws-sqs',
      name: 'Amazon SQS',
      shortCode: 'SQS',
      provider: 'AWS',
      badgeColor: '#be123c',
      suggestedCostPerReplica: 65,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'azure-servicebus',
      name: 'Azure Service Bus',
      shortCode: 'AZSB',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 12000,
    },
    {
      id: 'confluent-kafka',
      name: 'Confluent Kafka',
      shortCode: 'KFK',
      provider: 'OSS',
      badgeColor: '#0284c7',
      suggestedCostPerReplica: 140,
      suggestedCapacityPerReplica: 15000,
    },
  ],
  'pub-sub': [
    {
      id: 'aws-sns',
      name: 'Amazon SNS',
      shortCode: 'SNS',
      provider: 'AWS',
      badgeColor: '#be123c',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'gcp-pubsub',
      name: 'Google Cloud Pub/Sub',
      shortCode: 'PS',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'azure-eventgrid',
      name: 'Azure Event Grid / Hubs',
      shortCode: 'AZEG',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 14000,
    },
    {
      id: 'aws-eventbridge',
      name: 'AWS EventBridge',
      shortCode: 'EB',
      provider: 'AWS',
      badgeColor: '#d97706',
      suggestedCostPerReplica: 85,
      suggestedCapacityPerReplica: 12000,
    },
  ],
  'sql-db': [
    {
      id: 'aws-aurora',
      name: 'Amazon Aurora / RDS',
      shortCode: 'RDS',
      provider: 'AWS',
      badgeColor: '#1d4ed8',
      suggestedCostPerReplica: 290,
      suggestedCapacityPerReplica: 2200,
    },
    {
      id: 'gcp-spanner',
      name: 'Google Cloud Spanner',
      shortCode: 'SPN',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 380,
      suggestedCapacityPerReplica: 3500,
    },
    {
      id: 'azure-sql',
      name: 'Azure SQL Database',
      shortCode: 'AZSQL',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 280,
      suggestedCapacityPerReplica: 2400,
    },
    {
      id: 'cockroach-db',
      name: 'CockroachDB Cloud',
      shortCode: 'CRDB',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 260,
      suggestedCapacityPerReplica: 2800,
    },
  ],
  'nosql-db': [
    {
      id: 'aws-dynamodb',
      name: 'Amazon DynamoDB',
      shortCode: 'DDB',
      provider: 'AWS',
      badgeColor: '#1d4ed8',
      suggestedCostPerReplica: 220,
      suggestedCapacityPerReplica: 5000,
    },
    {
      id: 'azure-cosmosdb',
      name: 'Azure Cosmos DB',
      shortCode: 'CSMS',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 240,
      suggestedCapacityPerReplica: 5000,
    },
    {
      id: 'mongodb-atlas',
      name: 'MongoDB Atlas',
      shortCode: 'MDB',
      provider: 'OSS',
      badgeColor: '#15803d',
      suggestedCostPerReplica: 210,
      suggestedCapacityPerReplica: 4500,
    },
    {
      id: 'apache-cassandra',
      name: 'Apache Cassandra',
      shortCode: 'C*',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 190,
      suggestedCapacityPerReplica: 5000,
    },
  ],
  'object-storage': [
    {
      id: 'amazon-s3',
      name: 'Amazon S3',
      shortCode: 'S3',
      provider: 'AWS',
      badgeColor: '#15803d',
      suggestedCostPerReplica: 60,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'cf-r2',
      name: 'Cloudflare R2',
      shortCode: 'R2',
      provider: 'CF',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 45,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'azure-blob',
      name: 'Azure Blob Storage',
      shortCode: 'BLOB',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 55,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'gcp-gcs',
      name: 'Google Cloud Storage',
      shortCode: 'GCS',
      provider: 'GCP',
      badgeColor: '#1a73e8',
      suggestedCostPerReplica: 60,
      suggestedCapacityPerReplica: 8000,
    },
  ],
  'search-index': [
    {
      id: 'aws-opensearch',
      name: 'Amazon OpenSearch',
      shortCode: 'OS',
      provider: 'AWS',
      badgeColor: '#0284c7',
      suggestedCostPerReplica: 210,
      suggestedCapacityPerReplica: 6000,
    },
    {
      id: 'azure-search',
      name: 'Azure Search Index',
      shortCode: 'AZSR',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 200,
      suggestedCapacityPerReplica: 6000,
    },
    {
      id: 'elasticsearch',
      name: 'Elastic Cloud',
      shortCode: 'ES',
      provider: 'OSS',
      badgeColor: '#0f766e',
      suggestedCostPerReplica: 220,
      suggestedCapacityPerReplica: 6000,
    },
    {
      id: 'algolia-search',
      name: 'Algolia Index',
      shortCode: 'ALG',
      provider: 'OSS',
      badgeColor: '#1d4ed8',
      suggestedCostPerReplica: 185,
      suggestedCapacityPerReplica: 7500,
    },
  ],
  notification: [
    {
      id: 'aws-ses',
      name: 'Amazon SES + SNS',
      shortCode: 'SES',
      provider: 'AWS',
      badgeColor: '#be123c',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'twilio-sendgrid',
      name: 'Twilio / SendGrid',
      shortCode: 'TWL',
      provider: 'OSS',
      badgeColor: '#dc2626',
      suggestedCostPerReplica: 85,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'azure-notification-hubs',
      name: 'Azure Notification Hubs',
      shortCode: 'AZNH',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 75,
      suggestedCapacityPerReplica: 8000,
    },
    {
      id: 'pagerduty',
      name: 'PagerDuty Incidents',
      shortCode: 'PD',
      provider: 'OSS',
      badgeColor: '#15803d',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 8000,
    },
  ],
  monitoring: [
    {
      id: 'aws-cloudwatch',
      name: 'Amazon CloudWatch',
      shortCode: 'CW',
      provider: 'AWS',
      badgeColor: '#be123c',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'azure-monitor',
      name: 'Azure Monitor / Insights',
      shortCode: 'AZMON',
      provider: 'AZURE',
      badgeColor: '#0078d4',
      suggestedCostPerReplica: 95,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'datadog-apm',
      name: 'Datadog Observability',
      shortCode: 'DD',
      provider: 'OSS',
      badgeColor: '#18181b',
      suggestedCostPerReplica: 120,
      suggestedCapacityPerReplica: 15000,
    },
    {
      id: 'grafana-prom',
      name: 'Prometheus + Grafana',
      shortCode: 'PRM',
      provider: 'OSS',
      badgeColor: '#ea580c',
      suggestedCostPerReplica: 65,
      suggestedCapacityPerReplica: 15000,
    },
  ],
};

export function resolveCloudServicePreset(
  kind: NodeKind,
  serviceId?: string,
): CloudServicePreset {
  const list = CLOUD_SERVICE_PRESETS[kind] ?? [];
  return (
    list.find((item) => item.id === serviceId) ??
    list[0] ?? {
      id: kind,
      name: kind,
      shortCode: kind.slice(0, 3).toUpperCase(),
      provider: 'OSS',
      badgeColor: '#52525b',
      suggestedCostPerReplica: 90,
      suggestedCapacityPerReplica: 5000,
    }
  );
}
