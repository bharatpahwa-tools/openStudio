import { NodeKind } from './architecture.models';

export interface NodeGuide {
  kind: NodeKind;
  whatItDoes: string;
  deepDive: string;
  typicalLatencyMs: string;
  whenToUse: string[];
  scalingAndBottlenecks: string[];
  tradeOffs: string[];
  pairsWellWith: NodeKind[];
}

export const NODE_GUIDES: Record<NodeKind, NodeGuide> = {
  client: {
    kind: 'client',
    whatItDoes: 'Entry traffic source representing browsers, mobile apps, or external API callers.',
    deepDive:
      'Models concurrent end-user demand entering your architecture. Use multiple client nodes or adjust target RPS and load profiles to stress-test burst resilience.',
    typicalLatencyMs: '0 ms (Origin)',
    whenToUse: [
      'Model web, iOS/Android, webhook, or B2B partner entry points at the edge of your diagram.',
      'Simulate flash-sale spikes, regional traffic splits, or WebSocket subscribers.',
      'Start every single-request trace from a Client node to inspect downstream hops.',
    ],
    scalingAndBottlenecks: [
      'Client traffic is unconstrained upstream; bottlenecks appear at the first edge hop they touch.',
      'Keep static media and cacheable GETs off origin servers by routing clients through CDN or DNS.',
      'Set read/write splits accurately in telemetry or downstream edge rules to model real workloads.',
    ],
    tradeOffs: [
      'Direct origin connections simplify debugging but expose app servers to raw connection storms.',
      'Aggressive client retries during partial outages can amplify load (retry storms) by 2x–10x.',
    ],
    pairsWellWith: ['dns', 'cdn', 'waf', 'load-balancer'],
  },
  dns: {
    kind: 'dns',
    whatItDoes: 'Resolves hostnames to IPs and steers users to the nearest healthy region.',
    deepDive:
      'GeoDNS and Anycast routing inspect client location and endpoint health checks to direct traffic across multi-region POPs or active-active failover deployments.',
    typicalLatencyMs: '1–5 ms (Cached TTL)',
    whenToUse: [
      'Route global users to the closest edge PoP or regional load balancer for lower RTT.',
      'Fail over automatically when an entire cloud region or availability zone goes degraded.',
      'Split weighted canary percentages across migration targets at the network boundary.',
    ],
    scalingAndBottlenecks: [
      'Anycast DNS absorbs massive query volume globally; rarely saturates under normal app RPS.',
      'Failover speed is bounded by DNS record TTL (typically 30s–300s) and client resolver caching.',
      'Stale ISP/browser DNS caches can keep sending traffic to a failed endpoint after health flip.',
    ],
    tradeOffs: [
      'Ultra-short TTLs (e.g., 10s) speed failover but increase DNS lookup latency and query cost.',
      'DNS cannot shed per-user load cleanly; pair it with a Load Balancer or WAF downstream.',
    ],
    pairsWellWith: ['client', 'cdn', 'waf', 'load-balancer'],
  },
  cdn: {
    kind: 'cdn',
    whatItDoes: 'Caches static media and public responses at global edge PoPs close to users.',
    deepDive:
      'Offloads 70–95% of cacheable read traffic before it hits origin compute or storage. Cuts user latency dramatically by terminating TLS and serving hits from nearby edge POPs.',
    typicalLatencyMs: '2–15 ms (Edge Hit)',
    whenToUse: [
      'Serve JS/CSS bundles, product images, HLS/DASH video chunks, or public API GET responses.',
      'Absorb viral read bursts (e.g., ticket drops, breaking news, catalog launches) safely at the edge.',
      'Protect Object Storage (S3) bandwidth budgets and cut cross-region egress fees.',
    ],
    scalingAndBottlenecks: [
      'Cache hit ratio governs origin load: dropping from 95% to 75% hit rate multiplies origin RPS by 5x.',
      'Cache stampedes occur when a popular TTL expires simultaneously across PoPs; enable request coalescing.',
      'Dynamic personalized endpoints must bypass cache or use fine-grained Cache-Control headers.',
    ],
    tradeOffs: [
      'Improves latency and absorbs spikes, but invalidation propagation can leave stale views temporarily.',
      'Edge egress pricing differs significantly from compute pricing under heavy video/media traffic.',
    ],
    pairsWellWith: ['client', 'object-storage', 'load-balancer', 'waf'],
  },
  waf: {
    kind: 'waf',
    whatItDoes: 'Filters malicious payloads, bots, and volumetric DDoS floods at the network edge.',
    deepDive:
      'Inspects L7 HTTP requests against OWASP rulesets, IP reputation, and behavioral bot heuristics, dropping bad traffic before it consumes expensive gateway or database cycles.',
    typicalLatencyMs: '1–4 ms',
    whenToUse: [
      'Protect login, checkout, ticket inventory, and search endpoints from credential stuffing and scrapers.',
      'Enforce geo-blocking, TLS cipher policies, and schema inspection on public APIs.',
      'Absorb volumetric floods before traffic reaches origin load balancers.',
    ],
    scalingAndBottlenecks: [
      'Managed edge WAF scales horizontally, though complex regex body inspection increases tail latency.',
      'Tune false-positive pass rate carefully so legitimate mobile or webhook bursts are not dropped.',
      'Put Rate Limiter or API Gateway behind WAF for authenticated per-tenant quotas.',
    ],
    tradeOffs: [
      'Tighter rules block more bots but risk false positives on legitimate API clients.',
      'Deep payload inspection adds a few milliseconds to critical-path request latency.',
    ],
    pairsWellWith: ['dns', 'cdn', 'load-balancer', 'rate-limiter'],
  },
  'load-balancer': {
    kind: 'load-balancer',
    whatItDoes: 'Distributes traffic across healthy backend replicas and terminates TLS connections.',
    deepDive:
      'Acts as the resilient traffic multiplexer in front of stateless services. Continuously runs readiness probes so failing replicas are drained automatically without dropping requests.',
    typicalLatencyMs: '1–3 ms',
    whenToUse: [
      'Spread HTTP/gRPC/WebSocket requests across multiple API gateways or stateless App Servers.',
      'Offload TLS handshakes, sticky session routing, and graceful blue-green deployments.',
      'Eliminate single-instance SPOFs while horizontal autoscaling adds capacity behind it.',
    ],
    scalingAndBottlenecks: [
      'Always deploy redundant LBs (2+ AZs); a single LB node becomes an instant system-wide SPOF.',
      'At high RPS, ephemeral port exhaustion or L7 header parsing can saturate replicas before CPU maxes.',
      'Least-connections routing handles slow queries better than pure round-robin.',
    ],
    tradeOffs: [
      'L7 routing supports path/header rules cleanly, while L4 passthrough offers higher raw PPS throughput.',
      'Sticky sessions help legacy stateful apps but create hot shards during traffic skew.',
    ],
    pairsWellWith: ['waf', 'api-gateway', 'app-server', 'websocket-gateway'],
  },
  'api-gateway': {
    kind: 'api-gateway',
    whatItDoes: 'Centralizes routing, JWT/API-key verification, request shaping, and backend aggregation.',
    deepDive:
      'Sits between edge load balancers and internal microservices to handle cross-cutting concerns—authentication delegation, protocol translation, schema validation, and BFF composition.',
    typicalLatencyMs: '3–8 ms',
    whenToUse: [
      'Unify heterogeneous microservices behind a clean versioned REST or GraphQL API surface.',
      'Verify JWT signatures, enforce per-plan rate quotas, and transform request/response headers once.',
      'Fan out or compose calls cleanly without leaking internal service topology to clients.',
    ],
    scalingAndBottlenecks: [
      'Every request traverses the gateway; heavy response transformation or blocking auth calls stall all routes.',
      'Avoid putting complex business logic inside the gateway (keep it thin and stateless).',
      'Scale replicas proportionally with total ingress RPS plus fan-out amplification.',
    ],
    tradeOffs: [
      'Reduces boilerplate in microservices, at the cost of adding an extra network hop and blast radius.',
      'Over-loaded BFF aggregation can couple unrelated microservices together.',
    ],
    pairsWellWith: ['load-balancer', 'auth-service', 'rate-limiter', 'app-server'],
  },
  'rate-limiter': {
    kind: 'rate-limiter',
    whatItDoes: 'Throttles excessive requests per user, IP, or tenant using token buckets or windows.',
    deepDive:
      'Enforces fair capacity allocation and load shedding before queues or databases collapse under abusive callers, flash spikes, or misbehaving webhooks.',
    typicalLatencyMs: '1–3 ms',
    whenToUse: [
      'Protect expensive write endpoints, OTP flows, and third-party API quotas from noisy neighbors.',
      'Implement tiered developer API limits (e.g., Free vs Enterprise burst allowances).',
      'Return fast HTTP 429s early instead of queueing requests into overloaded SQL primaries.',
    ],
    scalingAndBottlenecks: [
      'Distributed counters typically rely on Redis atomic scripts; Redis latency directly gates throughput.',
      'Local in-memory token buckets are ultra-fast but allow slightly higher aggregate bursts across replicas.',
      'Configure failure mode intentionally: fail-open protects availability; fail-closed protects strict budgets.',
    ],
    tradeOffs: [
      'Strict global consistency requires cross-node state lookups on every request.',
      'Too aggressive thresholds drop legitimate bursty client traffic (e.g., NATed corporate users).',
    ],
    pairsWellWith: ['api-gateway', 'redis', 'waf', 'app-server'],
  },
  'auth-service': {
    kind: 'auth-service',
    whatItDoes: 'Issues OIDC/OAuth tokens, verifies credentials/MFA, and evaluates session policies.',
    deepDive:
      'Centralizes identity, RBAC claims, and token rotation. Short-lived stateless JWTs allow downstream API Gateways to verify signatures locally while keeping revocation checks centralized.',
    typicalLatencyMs: '8–25 ms',
    whenToUse: [
      'Separate login, SSO, MFA, and refresh token workflows from core domain microservices.',
      'Centralize permission scopes, tenant memberships, and audit trails for compliance.',
      'Issue short-lived JWTs cached downstream while backing refresh/revocation in Redis or SQL.',
    ],
    scalingAndBottlenecks: [
      'Password hashing (bcrypt/Argon2) is deliberately CPU-heavy; allocate dedicated replicas for login bursts.',
      'Sync token introspection on every API call creates a critical choke point—prefer JWKS public key caching.',
      'Session store lookups should hit Redis before falling back to SQL Database.',
    ],
    tradeOffs: [
      'Stateless JWTs scale effortlessly for verification but cannot be revoked instantly without a denylist.',
      'Opaque session tokens allow instant revocation at the cost of a cache/DB lookup per request.',
    ],
    pairsWellWith: ['api-gateway', 'redis', 'sql-db', 'monitoring'],
  },
  'app-server': {
    kind: 'app-server',
    whatItDoes: 'Runs stateless business logic, orchestrates cache/DB calls, and emits async events.',
    deepDive:
      'Stateless compute containers (Kubernetes pods, ECS tasks, or cloud functions) hold request-scoped logic with zero local session affinity, allowing rapid horizontal autoscaling.',
    typicalLatencyMs: '10–45 ms (+ Downstream)',
    whenToUse: [
      'Implement core domain APIs like checkout, booking, feed assembly, or order validation.',
      'Fan out concurrent reads to Cache + Search, or enqueue slow work onto Message Queues.',
      'Scale horizontally in seconds by increasing replica count behind a Load Balancer.',
    ],
    scalingAndBottlenecks: [
      'Usually bottlenecked not by CPU alone, but by thread/connection pool exhaustion waiting on slow DBs.',
      'One request often triggers 2x–10x downstream DB/cache calls—model those with edge multipliers.',
      'Enforce strict downstream timeouts and circuit breakers so one slow dependency does not hang workers.',
    ],
    tradeOffs: [
      'Stateless design scales horizontally easily, forcing all shared state into Redis, SQL, or S3.',
      'Monolithic app servers reduce network hops early on; microservice splits add isolation but hurt tail latency.',
    ],
    pairsWellWith: ['load-balancer', 'redis', 'sql-db', 'message-queue'],
  },
  worker: {
    kind: 'worker',
    whatItDoes: 'Processes heavy or retryable jobs asynchronously off the user-facing request path.',
    deepDive:
      'Pulls messages from Message Queues or Event Buses at controlled concurrency so slow tasks—like PDF rendering, media transcoding, or webhook retries—never block HTTP responses.',
    typicalLatencyMs: '40–500 ms (Async)',
    whenToUse: [
      'Offload CPU-heavy processing, third-party API calls, receipts, or batch indexing after returning 202.',
      'Absorb traffic spikes safely by letting the queue buffer bursts while workers drain steadily.',
      'Automatically retry transient downstream failures with exponential backoff and Dead-Letter Queues.',
    ],
    scalingAndBottlenecks: [
      'Scale worker replicas based on queue depth / consumer lag rather than raw HTTP RPS.',
      'Protect downstream SQL databases by capping max worker concurrency (backpressure).',
      'Make every job handler idempotent since queues guarantee at-least-once delivery.',
    ],
    tradeOffs: [
      'Delivers dramatic P95 latency improvements on the critical path, at the cost of eventual consistency.',
      'Requires robust observability for queue lag, poison pills, and Dead-Letter Queue replay.',
    ],
    pairsWellWith: ['message-queue', 'pub-sub', 'object-storage', 'sql-db'],
  },
  'websocket-gateway': {
    kind: 'websocket-gateway',
    whatItDoes: 'Holds persistent full-duplex connections to push real-time events to clients.',
    deepDive:
      'Maintains long-lived TCP/TLS sockets for chat, live dashboards, seat-map updates, or collaborative editing, translating pub/sub broadcasts into targeted socket writes.',
    typicalLatencyMs: '2–10 ms (Push)',
    whenToUse: [
      'Deliver sub-second chat messages, live stock/odds updates, presence indicators, or collaborative cursors.',
      'Replace wasteful client short-polling loops when push updates happen frequently.',
      'Offload sticky socket management from core REST App Servers.',
    ],
    scalingAndBottlenecks: [
      'Constrained primarily by memory per open connection and file descriptors rather than CPU per RPS.',
      'Requires a shared Redis or Pub-Sub backplane so Node A can reach clients connected to Node B.',
      'Thundering herd reconnects after a server restart can overwhelm auth/handshakes; use client jitter.',
    ],
    tradeOffs: [
      'Enables instant bidirectional updates, but complicates deployments (draining active connections cleanly).',
      'Stateful connections need sticky LBs and careful heartbeat ping/pong tuning.',
    ],
    pairsWellWith: ['load-balancer', 'pub-sub', 'redis', 'app-server'],
  },
  redis: {
    kind: 'redis',
    whatItDoes: 'In-memory store for sub-millisecond hot-read caching, TTL locks, and counters.',
    deepDive:
      'Eliminates redundant database round trips via cache-aside patterns, coordinates atomic distributed locks (e.g., ticket holds), and powers ultra-fast leaderboards or rate-limit counters.',
    typicalLatencyMs: '0.5–2 ms',
    whenToUse: [
      'Shield slow SQL databases from hot read keys (catalog items, user profiles, session state).',
      'Implement short-TTL distributed locks, inventory reservations, or sliding-window rate limits.',
      'Share ephemeral presence state or pub/sub channels across stateless servers.',
    ],
    scalingAndBottlenecks: [
      'RAM-bound capacity: eviction storms or OOMs trigger cache misses that stampede straight into SQL.',
      'Hot keys concentrated on one shard can saturate single-threaded event loops; use read replicas or key salting.',
      'Tune cache hit % realistically (80–95%)—every miss still hits persistent storage.',
    ],
    tradeOffs: [
      'Orders of magnitude faster than disk DBs, but significantly costlier per GB of stored data.',
      'Volatile in-memory semantics require warming strategies and durability snapshots (AOF/RDB) if critical.',
    ],
    pairsWellWith: ['app-server', 'sql-db', 'rate-limiter', 'websocket-gateway'],
  },
  'sql-db': {
    kind: 'sql-db',
    whatItDoes: 'ACID-compliant relational database serving as authoritative transactional truth.',
    deepDive:
      'Guarantees strong consistency, foreign-key integrity, and rich joins for financial ledgers, seat bookings, and user accounts—typically scaled via Primary + Read Replicas or horizontal sharding.',
    typicalLatencyMs: '5–25 ms',
    whenToUse: [
      'Persist transactional state requiring strict ACID invariants (payments, bookings, double-entry ledgers).',
      'Run structured relational queries, complex joins, or row-level optimistic/pessimistic locks.',
      'Anchor canonical domain entities with deterministic schema constraints.',
    ],
    scalingAndBottlenecks: [
      'Usually the first hard bottleneck under high write RPS: single primary handles all writes unless sharded.',
      'Slow unindexed queries, long transactions, and connection pool bloat starve replicas quickly.',
      'Offload read-heavy queries to Read Replicas or Redis cache-aside before jumping to sharding.',
    ],
    tradeOffs: [
      'Strong ACID consistency and schema safety make correctness easier, at the expense of write scaling complexity.',
      'Read replicas scale reads cleanly, though replication lag causes stale reads right after writes.',
    ],
    pairsWellWith: ['app-server', 'redis', 'message-queue', 'search-index'],
  },
  'nosql-db': {
    kind: 'nosql-db',
    whatItDoes: 'Horizontally partitioned key-value or document store tuned for high write throughput.',
    deepDive:
      'Shards data consistently across storage nodes by partition key (e.g., DynamoDB, Cassandra, MongoDB), delivering predictable low latency at massive scale when access patterns match keys.',
    typicalLatencyMs: '3–12 ms',
    whenToUse: [
      'Store massive activity feeds, IoT telemetry, user events, shopping carts, or flexible JSON catalogs.',
      'Scale write-heavy workloads linearly beyond what a single relational primary can sustain.',
      'Deploy multi-region active-active tables with tunable eventual or local-quorum consistency.',
    ],
    scalingAndBottlenecks: [
      'Poor partition key design creates hot partitions that throttle throughput on one shard even at low cluster CPU.',
      'Cross-partition joins and ad-hoc aggregations are inefficient—denormalize or pair with Search/Streams.',
      'High replication factors (quorum writes) trade extra write latency for durability.',
    ],
    tradeOffs: [
      'Effortless horizontal write scaling and flexible schemas, trading away multi-table joins and transactions.',
      'Data modeling must be driven upfront by exact query access patterns.',
    ],
    pairsWellWith: ['app-server', 'stream-processor', 'redis', 'search-index'],
  },
  'object-storage': {
    kind: 'object-storage',
    whatItDoes: 'Virtually unlimited, 11-nines durable blob storage for media, backups, and exports.',
    deepDive:
      'Stores immutable objects (images, video segments, PDFs, parquet data lakes) cheaply and reliably, typically fronted by a CDN for reads and pre-signed URLs for direct client uploads.',
    typicalLatencyMs: '15–60 ms (Origin)',
    whenToUse: [
      'Store user-uploaded photos, video chunks, invoices, ML artifacts, or analytics snapshots.',
      'Offload binary upload/download bandwidth from App Servers using short-lived pre-signed URLs.',
      'Archive audit logs and database backups cost-effectively across storage tiers.',
    ],
    scalingAndBottlenecks: [
      'Practically infinite storage throughput, though high uncached read rates incur steep request & egress bills.',
      'Latency is higher than RAM or SSD databases—never store small transactional metadata blobs here.',
      'Route public reads through CDN so repeat fetches never touch Object Storage directly.',
    ],
    tradeOffs: [
      'Unbeatable durability and low GB cost, but not suitable for in-place byte updates or sub-5ms queries.',
      'Direct internet egress is expensive without a caching edge layer.',
    ],
    pairsWellWith: ['cdn', 'worker', 'app-server', 'stream-processor'],
  },
  'search-index': {
    kind: 'search-index',
    whatItDoes: 'Full-text inverted index built for fast filtering, facets, geo-queries, and typo tolerance.',
    deepDive:
      'Indexes denormalized documents asynchronously (Elasticsearch/OpenSearch/Typesense) so complex multi-attribute filters, autocomplete, and relevance ranking run in milliseconds without locking SQL.',
    typicalLatencyMs: '10–35 ms',
    whenToUse: [
      'Power product catalog filtering, location radius search, instant autocomplete, and log exploration.',
      'Prevent expensive SQL `LIKE %...%` full-table scans from crushing transactional databases.',
      'Rank results by custom relevance weights, popularity, and fuzzy typo matching.',
    ],
    scalingAndBottlenecks: [
      'Near-real-time indexing refresh and heavy aggregations consume significant heap RAM and disk I/O.',
      'Never use Search Index as your sole primary database—feed updates asynchronously via Queue or CDC Stream.',
      'Deep pagination (`offset > 10k`) is costly; switch to cursor/search_after tokens.',
    ],
    tradeOffs: [
      'Enables rich sub-second text and faceted discovery, with slight indexing lag (1s–5s eventual sync).',
      'Higher infrastructure and operational footprint than simple key-value stores.',
    ],
    pairsWellWith: ['app-server', 'message-queue', 'stream-processor', 'sql-db'],
  },
  'vector-db': {
    kind: 'vector-db',
    whatItDoes: 'Indexes high-dimensional embeddings for fast semantic nearest-neighbor (ANN) retrieval.',
    deepDive:
      'Builds HNSW or IVF graph indexes over vector embeddings to power semantic search, recommendation matching, deduplication, and RAG context retrieval alongside metadata filters.',
    typicalLatencyMs: '8–30 ms',
    whenToUse: [
      'Implement semantic document search, image similarity, recommendations, or hybrid RAG pipelines.',
      'Combine dense vector similarity with structured tenant/category metadata filtering.',
      'Serve low-latency top-K nearest neighbors without brute-force linear scans.',
    ],
    scalingAndBottlenecks: [
      'HNSW indexes keep large portions in memory; RAM grows quickly with vector dimensions and million-scale rows.',
      'Heavy real-time upserts while querying high-recall top-K can spike tail latency.',
      'Pre-filtering selectively vs post-filtering strongly affects recall and query cost.',
    ],
    tradeOffs: [
      'Captures semantic meaning that keyword indexes miss, but increases memory cost per stored item.',
      'Approximate Nearest Neighbor (ANN) trades tiny recall percentages for huge speedups.',
    ],
    pairsWellWith: ['app-server', 'worker', 'stream-processor', 'search-index'],
  },
  'message-queue': {
    kind: 'message-queue',
    whatItDoes: 'Buffers async work reliably between producers and consumers to smooth traffic bursts.',
    deepDive:
      'Decouples fast request paths from slower background processing using durable partitioned topics or work queues with visibility timeouts, retries, and Dead-Letter Queues.',
    typicalLatencyMs: '2–8 ms (Enqueue)',
    whenToUse: [
      'Level out write bursts (load leveling) before slow SQL writes, emails, or external payment webhooks.',
      'Isolate partial downstream outages so producers stay fast even when workers slow down.',
      'Preserve ordering per partition key (e.g., all events for one orderId processed sequentially).',
    ],
    scalingAndBottlenecks: [
      'Monitor consumer lag carefully—if enqueue rate exceeds worker drain capacity indefinitely, lag explodes.',
      'Hot partition keys serialize processing on one partition and stall throughput.',
      'Plan Dead-Letter Queue (DLQ) alerts so poisoned messages never block partition offsets.',
    ],
    tradeOffs: [
      'Massive resilience and latency isolation, introducing asynchronous eventual completion and duplicate risk.',
      'Requires idempotent consumers and distributed trace correlation IDs.',
    ],
    pairsWellWith: ['app-server', 'worker', 'notification', 'sql-db'],
  },
  'pub-sub': {
    kind: 'pub-sub',
    whatItDoes: 'Broadcasts domain events so multiple independent services react cleanly in parallel.',
    deepDive:
      'Decouples publishers from subscribers via topics/fan-out: a single `OrderConfirmed` event triggers billing, analytics, search indexing, and notifications simultaneously without producer coupling.',
    typicalLatencyMs: '2–6 ms (Publish)',
    whenToUse: [
      'Notify multiple independent bounded contexts (Search, Notifications, Analytics, WebSockets) of one event.',
      'Fan out one publish edge into many downstream subscribers cleanly without updating core services.',
      'Implement webhook dispatchers or multi-consumer event-driven workflows.',
    ],
    scalingAndBottlenecks: [
      'One publisher edge can fan out 3x–10x total downstream load; watch downstream subscriber amplification.',
      'Give each independent consumer group its own durable subscription queue to isolate slow consumers.',
      'Schema changes on shared events require backward-compatible versioning (Avro/Protobuf/JSON Schema).',
    ],
    tradeOffs: [
      'Zero tight coupling between services, but distributed workflows become harder to trace end-to-end.',
      'Out-of-order delivery across topics requires defensive state-machine checks.',
    ],
    pairsWellWith: ['app-server', 'worker', 'notification', 'websocket-gateway'],
  },
  'stream-processor': {
    kind: 'stream-processor',
    whatItDoes: 'Computes real-time aggregations, joins, fraud signals, and CDC transforms over streams.',
    deepDive:
      'Continuously consumes partitioned event streams (Kafka Streams/Flink) with sliding time windows and fault-tolerant checkpoints, emitting enriched records or materialized metrics in near real time.',
    typicalLatencyMs: '15–80 ms (Windowed)',
    whenToUse: [
      'Calculate rolling metrics (1-min trending views, real-time fraud velocity, live SLA alerts).',
      'Enrich CDC database change events and synchronize Search Indexes or Vector DBs continuously.',
      'Replace sluggish hourly batch ETL jobs with sub-second streaming pipelines.',
    ],
    scalingAndBottlenecks: [
      'Stateful windows (RocksDB/memory checkpoints) become I/O-bound under skewed partition keys or huge windows.',
      'Consumer parallelism cannot exceed upstream topic partition count.',
      'Late-arriving events require explicit watermark tuning to avoid dropping or double-counting.',
    ],
    tradeOffs: [
      'Low-latency continuous intelligence compared to batch cron, with noticeably higher operational complexity.',
      'Exactly-once state semantics add checkpoint overhead during heavy bursts.',
    ],
    pairsWellWith: ['message-queue', 'pub-sub', 'nosql-db', 'search-index'],
  },
  notification: {
    kind: 'notification',
    whatItDoes: 'Dispatches emails, SMS OTPs, and mobile push alerts via throttled external providers.',
    deepDive:
      'Abstracts vendor integrations (SES, Twilio, APNs, FCM) behind priority queues, user preference checks, rate pacing, and template rendering so OTPs stay fast even during marketing blasts.',
    typicalLatencyMs: '25–120 ms (Async)',
    whenToUse: [
      'Deliver transactional OTPs, booking confirmations, password resets, and push alerts asynchronously.',
      'Separate urgent high-priority security alerts from bulk digest or campaign queues.',
      'Handle provider bounce webhooks, vendor failovers, and per-user quiet hours cleanly.',
    ],
    scalingAndBottlenecks: [
      'Downstream SMS/Email providers enforce strict RPS quotas—queue bursts smoothly to prevent HTTP 429s.',
      'Never trigger email/SMS sends synchronously inside checkout or auth HTTP handlers.',
      'Batch promotional blasts separately so they never starve transactional OTP delivery.',
    ],
    tradeOffs: [
      'Shields core services from flaky third-party provider latency, adding a few seconds of async delay.',
      'Deduplication keys are vital to prevent users from receiving duplicate receipts on queue retries.',
    ],
    pairsWellWith: ['message-queue', 'pub-sub', 'worker', 'monitoring'],
  },
  monitoring: {
    kind: 'monitoring',
    whatItDoes: 'Ingests metrics, structured logs, and distributed traces for SLO alerting and debugging.',
    deepDive:
      'Aggregates RED metrics (Rate, Errors, Duration), latency histograms, and trace spans asynchronously from all infrastructure layers so bottlenecks are spotted before users complain.',
    typicalLatencyMs: '1–5 ms (Async Sink)',
    whenToUse: [
      'Collect P95/P99 latency metrics, error rates, queue depths, and trace IDs across microservices.',
      'Trigger PagerDuty/Slack alerts on SLO burn rates, elevated 5xx spikes, or dead-letter growth.',
      'Diagnose cascading failures and verify post-deploy latency improvements.',
    ],
    scalingAndBottlenecks: [
      'Telemetry must be buffered/shipped asynchronously—synchronous logging stalls app servers when log sinks slow.',
      'High-cardinality tags (like raw `userId` on metrics) explode time-series storage costs.',
      'Sample high-volume debug traces cleanly while keeping 100% of error spans.',
    ],
    tradeOffs: [
      'Essential visibility for running distributed systems, at non-trivial ingestion/retention spend at high RPS.',
      'Tail-based sampling improves anomaly capture but demands more buffering memory.',
    ],
    pairsWellWith: ['app-server', 'api-gateway', 'worker', 'stream-processor'],
  },
};

export function getNodeGuide(kind: NodeKind): NodeGuide {
  return NODE_GUIDES[kind];
}
