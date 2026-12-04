import { NodeKind } from './architecture.models';

export type GlossaryCategory =
  | 'Traffic & Scaling'
  | 'Resilience & Failure'
  | 'Data & Caching'
  | 'Latency & SLOs';

export interface GlossaryTerm {
  id: string;
  term: string;
  category: GlossaryCategory;
  shortSummary: string;
  explanation: string;
  ruleOfThumb: string;
  tryInCanvas: string;
  relatedKinds: NodeKind[];
}

export const GLOSSARY_CATEGORIES: GlossaryCategory[] = [
  'Traffic & Scaling',
  'Resilience & Failure',
  'Data & Caching',
  'Latency & SLOs',
];

export const GLOSSARY_TERMS: GlossaryTerm[] = [
  {
    id: 'throughput-vs-goodput',
    term: 'Throughput vs. Goodput',
    category: 'Traffic & Scaling',
    shortSummary: 'Throughput counts all requests processed; goodput counts only useful, non-retried completions.',
    explanation:
      'A saturated cluster can report high raw RPS while serving almost no real user requests because workers spend cycles retrying failed calls or processing already-timed-out traffic. Always optimize for healthy delivered goodput rather than raw request churn.',
    ruleOfThumb: 'If retry amplification climbs while delivered goodput flattens, drop retries immediately.',
    tryInCanvas:
      'Increase an edge Multiplier (e.g. 2x–4x) into SQL DB and check Charts to observe downstream saturation.',
    relatedKinds: ['app-server', 'sql-db', 'rate-limiter'],
  },
  {
    id: 'request-amplification',
    term: 'Fan-Out & Request Amplification',
    category: 'Traffic & Scaling',
    shortSummary: 'When one inbound client request triggers multiple downstream internal RPC or DB calls.',
    explanation:
      'A single API call such as loading a feed or checkout page often queries Redis locks, 2–3 database tables, and an async notification topic. That multiplies downstream RPS linearly or quadratically relative to ingress RPS.',
    ruleOfThumb: 'Size downstream DB and cache capacity by (Ingress RPS × Multiplier), not ingress RPS alone.',
    tryInCanvas:
      'Select any edge in the inspector and raise Request Multiplier (1× to 100×) or Source Forward % >100%.',
    relatedKinds: ['app-server', 'pub-sub', 'sql-db'],
  },
  {
    id: 'horizontal-vs-vertical-scaling',
    term: 'Horizontal vs. Vertical Scaling',
    category: 'Traffic & Scaling',
    shortSummary: 'Adding more stateless replicas (out) versus upgrading a single node CPU/RAM (up).',
    explanation:
      'Stateless services like Load Balancers and App Servers scale horizontally across commodity replicas behind a router. Stateful primaries (like single-writer SQL databases) hit vertical hardware ceilings first and eventually need sharding or read offloading.',
    ruleOfThumb: 'Scale compute horizontally (replicas); offload stateful primaries via caching and read replicas first.',
    tryInCanvas:
      'Adjust Replicas and Capacity per Replica in the Node Inspector and watch utilization drop live.',
    relatedKinds: ['load-balancer', 'app-server', 'sql-db'],
  },
  {
    id: 'load-leveling',
    term: 'Queue-Based Load Leveling',
    category: 'Traffic & Scaling',
    shortSummary: 'Placing a durable queue between spiky producers and steady-rate consumers.',
    explanation:
      'During flash sales or webhook bursts, direct synchronous calls overwhelm fixed-capacity databases. Buffering jobs in a Message Queue lets the API return 202 Accepted quickly while workers drain at a safe, steady throughput.',
    ruleOfThumb: 'Buffer write bursts exceeding 2× steady-state DB capacity behind an async queue.',
    tryInCanvas:
      'Splice a Message Queue + Background Worker onto a congested edge and run Single Request Trace.',
    relatedKinds: ['message-queue', 'worker', 'sql-db'],
  },
  {
    id: 'retry-storm',
    term: 'Retry Storm & Cascading Failure',
    category: 'Resilience & Failure',
    shortSummary: 'Aggressive retries multiply traffic against an already struggling dependency until it collapses.',
    explanation:
      'When a service slows down, timeouts fire and clients retry 2–4× rapidly, pushing utilization past 100% and starving healthy work. Without exponential backoff, jitter, and retry budgets, outages spread upward across every caller.',
    ruleOfThumb: 'Always pair retries with exponential backoff + jitter + strict per-hop retry budgets (≤10%).',
    tryInCanvas:
      'Raise an edge Multiplier to 3× into an overloaded SQL DB and trigger Spike load in the Telemetry Bar.',
    relatedKinds: ['api-gateway', 'app-server', 'sql-db'],
  },
  {
    id: 'backpressure',
    term: 'Backpressure & Load Shedding',
    category: 'Resilience & Failure',
    shortSummary: 'Signaling upstream callers to slow down or rejecting excess requests early before queues fill.',
    explanation:
      'Accepting unbounded work creates huge queues that guarantee every queued request times out anyway. Enforcing concurrency caps, rate limits, and fast HTTP 429/503 shedding protects latency for requests the system can actually finish.',
    ruleOfThumb: 'Fail fast at the edge (Rate Limiter / API Gateway) rather than stalling deep in DB locks.',
    tryInCanvas:
      'Insert a Rate Limiter before App Server and compare dropped RPS vs SQL Database saturation.',
    relatedKinds: ['rate-limiter', 'api-gateway', 'waf'],
  },
  {
    id: 'circuit-breaker',
    term: 'Circuit Breaking',
    category: 'Resilience & Failure',
    shortSummary: 'Temporarily halting calls to a failing downstream service so it can recover cleanly.',
    explanation:
      'Like an electrical breaker, once failure rate or timeout ratio crosses a threshold, calls short-circuit immediately to cached fallbacks or fast errors instead of hanging request threads while probing periodically in half-open state.',
    ruleOfThumb: 'Trip open around 50% error rate over a rolling window and test recovery gradually.',
    tryInCanvas:
      'Simulate failure on a downstream node (bolt icon) and route `on-fail` edges to fallback handling.',
    relatedKinds: ['api-gateway', 'app-server', 'redis'],
  },
  {
    id: 'bulkhead-isolation',
    term: 'Bulkhead Isolation',
    category: 'Resilience & Failure',
    shortSummary: 'Partitioning connection pools or workers so one slow feature does not sink the whole app.',
    explanation:
      'Inspired by watertight ship compartments, bulkheads assign separate thread pools, queues, or service replicas per tenant or critical path—keeping transactional checkout healthy even if analytics or search stalls.',
    ruleOfThumb: 'Never share one unbounded connection pool across critical writes and best-effort background reads.',
    tryInCanvas:
      'Split critical Checkout and Reporting into separate App Server / Worker pools on your canvas.',
    relatedKinds: ['app-server', 'worker', 'api-gateway'],
  },
  {
    id: 'spof',
    term: 'Single Point of Failure (SPOF)',
    category: 'Resilience & Failure',
    shortSummary: 'Any component with 1 replica whose crash or outage takes down the entire flow.',
    explanation:
      'Even if downstream tiers have 10 replicas, a single Load Balancer, Auth Server, or un-replicated database turns any node failure or deploy restart into full downtime.',
    ruleOfThumb: 'Run at least 2 active replicas across Availability Zones on every synchronous critical-path hop.',
    tryInCanvas:
      'Set a Load Balancer to 1× replica and click its bolt icon—watch Check Design flag it as a SPOF.',
    relatedKinds: ['load-balancer', 'dns', 'sql-db'],
  },
  {
    id: 'consumer-lag-dlq',
    term: 'Consumer Lag & Dead-Letter Queue (DLQ)',
    category: 'Resilience & Failure',
    shortSummary: 'Backlog buildup when enqueue rate beats worker drain rate, plus isolation for poison messages.',
    explanation:
      'Consumer lag measures unread messages waiting in a queue or topic. If malformed ("poison") payloads crash workers endlessly, moving them to a DLQ after N retries stops them from blocking healthy messages behind them.',
    ruleOfThumb: 'Alert on rising lag slope—not just absolute depth—and enforce a max retry count before DLQ.',
    tryInCanvas:
      'Give Message Queue higher incoming RPS than Background Worker total capacity to inspect downstream choke.',
    relatedKinds: ['message-queue', 'worker', 'monitoring'],
  },
  {
    id: 'cache-hit-ratio',
    term: 'Cache Hit Ratio & Cache-Aside',
    category: 'Data & Caching',
    shortSummary: 'Percentage of reads served directly from RAM without touching disk-backed origin databases.',
    explanation:
      'In Cache-Aside, the App Server checks Redis first; only misses query SQL and populate Redis with a TTL. Notice how nonlinear origin savings are: 90% vs 80% hit rate halves database read load.',
    ruleOfThumb: 'Miss Rate = 1 − Hit Ratio. Dropping from 95% to 85% triples origin DB read traffic.',
    tryInCanvas:
      'Select a Redis node, adjust its Cache Hit % slider, and watch SQL DB RPS change instantly.',
    relatedKinds: ['redis', 'cdn', 'sql-db'],
  },
  {
    id: 'cache-stampede',
    term: 'Cache Stampede (Thundering Herd)',
    category: 'Data & Caching',
    shortSummary: 'Many concurrent readers miss an expired hot key simultaneously and hammer the origin DB.',
    explanation:
      'When a viral catalog key expires or an un-warmed cache restarts under flash traffic, thousands of app threads trigger identical SQL queries at once. Prevent with request coalescing (singleflight), jittered TTLs, and probabilistic early refresh.',
    ruleOfThumb: 'Add ±10–20% TTL jitter and singleflight locking on hot read keys.',
    tryInCanvas:
      'Toggle failure on Redis during Peak or Spike load to see immediate downstream SQL overload.',
    relatedKinds: ['redis', 'cdn', 'sql-db'],
  },
  {
    id: 'read-replicas-lag',
    term: 'Read Replicas & Replication Lag',
    category: 'Data & Caching',
    shortSummary: 'Async follower databases scale read RPS horizontally while risking briefly stale reads.',
    explanation:
      'Writes commit to the primary SQL node and stream via Write-Ahead Log (WAL) to read replicas. Because async replication takes milliseconds to seconds, read-your-own-writes flows must query the primary or track replication LSN tokens.',
    ruleOfThumb: 'Route reads to replicas for catalogs/feeds, but pin immediate post-write reads to the primary.',
    tryInCanvas:
      'Connect App Server to SQL DB using a Replication or DB Read/Write protocol edge.',
    relatedKinds: ['sql-db', 'app-server', 'nosql-db'],
  },
  {
    id: 'sharding-hot-partitions',
    term: 'Sharding & Hot Partitions',
    category: 'Data & Caching',
    shortSummary: 'Splitting data across independent storage shards—vulnerable if traffic skews to one key.',
    explanation:
      'Horizontal partitioning scales storage and writes linearly when traffic hashes evenly across shards. However, a celebrity user or poorly chosen date partition key funnels burst load onto one physical shard.',
    ruleOfThumb: 'Choose high-cardinality shard keys and salt extreme hot keys across N sub-partitions.',
    tryInCanvas:
      'Model partitioned writes cleanly into NoSQL Database or sharded SQL with high replica capacity.',
    relatedKinds: ['nosql-db', 'sql-db', 'stream-processor'],
  },
  {
    id: 'idempotency',
    term: 'Idempotency & At-Least-Once Delivery',
    category: 'Data & Caching',
    shortSummary: 'Ensuring retried or duplicate messages produce the exact same state change only once.',
    explanation:
      'Distributed queues and network retries guarantee at-least-once—not strictly once—packet delivery. Storing a unique `idempotencyKey` alongside mutations lets payment and booking handlers safely ignore duplicates.',
    ruleOfThumb: 'Every non-read API behind retries or a Message Queue must carry a client idempotency key.',
    tryInCanvas:
      'Trace Checkout -> App Server -> SQL DB + Message Queue to spot steps requiring idempotent guards.',
    relatedKinds: ['message-queue', 'worker', 'sql-db'],
  },
  {
    id: 'tail-latency-percentiles',
    term: 'P50 / P95 / P99 Tail Latency',
    category: 'Latency & SLOs',
    shortSummary: 'Upper latency bounds showing what the slowest 5% or 1% of user requests experience.',
    explanation:
      'Average latency hides painful stalls caused by GC pauses, lock contention, or retries. Worse, when one user page fans out to 10 parallel microservices, even a 1% tail stall per service makes the page slow ~10% of the time (tail at scale).',
    ruleOfThumb: 'Size SLAs on P95/P99 latency, never averages—fan-out amplifies tail probability rapidly.',
    tryInCanvas:
      'Open Charts -> P95 Latency & Error Rate to see how latency bends upward near saturation.',
    relatedKinds: ['monitoring', 'api-gateway', 'app-server'],
  },
  {
    id: 'latency-cliff',
    term: 'Latency Cliff (>80% Utilization)',
    category: 'Latency & SLOs',
    shortSummary: 'Queueing theory causes response latency to explode nonlinearly once utilization passes ~80%.',
    explanation:
      'Per Little’s Law and M/M/k queueing behavior, servers feel snappy at 40–65% load, degrade noticeably above 75%, and hit a vertical latency wall past 85–95% utilization as arrival jitter creates exponentially growing queues.',
    ruleOfThumb: 'Target ≤70% steady-state utilization so traffic jitter and single-AZ failovers never hit the cliff.',
    tryInCanvas:
      'Move the Telemetry Bar load slider up gradually while watching P95 latency and node utilization.',
    relatedKinds: ['app-server', 'sql-db', 'load-balancer'],
  },
  {
    id: 'availability-error-budget',
    term: 'Availability Nines & Error Budget',
    category: 'Latency & SLOs',
    shortSummary: 'Allowable monthly downtime window implied by 99.9% ("three nines") vs 99.99% SLOs.',
    explanation:
      'Three nines (99.9%) permits ~43.8 minutes of downtime per month; four nines (99.99%) shrinks that budget to ~4.3 minutes. Error budgets quantify how much risk teams can spend on rapid deploys before freezing features to harden reliability.',
    ruleOfThumb: 'Each extra "nine" removes 90% of allowable error budget and typically multiplies multi-region infra cost.',
    tryInCanvas:
      'Compare Multi-AZ vs Single-AZ settings in Costing and verify SPOF checks in Check Design.',
    relatedKinds: ['monitoring', 'dns', 'load-balancer'],
  },
];
