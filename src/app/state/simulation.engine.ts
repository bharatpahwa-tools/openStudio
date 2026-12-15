import {
  ARCHITECTURE_COST_PROFILES,
  ArchEdge,
  ArchNode,
  CapacityEstimates,
  CapacityInputs,
  EdgeCondition,
  EdgeTelemetry,
  HealthStatus,
  InfraCostBreakdown,
  InfraCostConfig,
  InfraCostNodeItem,
  LoadSweepPoint,
  NodeKind,
  NodeTelemetry,
  PALETTE_CATALOG,
  PaletteCategory,
  RequestTraceHop,
  RequestTraceOutcome,
  RequestTraceResult,
  SystemTelemetrySummary,
  edgeConditionLabel,
  normalizeEdgeMultiplier,
  normalizeInjectedLatency,
  resolveNodeFlow,
} from '../models/architecture.models';

const STORAGE_KINDS: NodeKind[] = [
  'sql-db',
  'nosql-db',
  'object-storage',
  'search-index',
  'vector-db',
];
const ASYNC_KINDS: NodeKind[] = [
  'message-queue',
  'pub-sub',
  'notification',
  'monitoring',
  'stream-processor',
];

function isStorageKind(kind: NodeKind | undefined): boolean {
  return !!kind && STORAGE_KINDS.includes(kind);
}

function isAsyncKind(kind: NodeKind | undefined): boolean {
  return !!kind && ASYNC_KINDS.includes(kind);
}

function effectiveNodeCapacity(node: ArchNode): number {
  if (node.isFailed) return 0;
  const baseCap = Math.max(1, node.replicas) * node.capacityPerReplica;
  const injectedLat = normalizeInjectedLatency(node.injectedLatencyMs);
  if (injectedLat <= 0) return baseCap;
  // Connection/thread pool holds degrade effective throughput proportionally under latency spikes.
  const slowdownFactor = 1 / (1 + injectedLat / 150);
  return Math.max(1, Math.round(baseCap * slowdownFactor));
}

const BASE_LATENCY_MS: Record<NodeKind, number> = {
  client: 4,
  cdn: 6,
  'load-balancer': 3,
  'api-gateway': 6,
  'rate-limiter': 2,
  'app-server': 22,
  worker: 28,
  redis: 2,
  'message-queue': 5,
  'pub-sub': 4,
  'sql-db': 18,
  'nosql-db': 9,
  'object-storage': 24,
  'search-index': 16,
  notification: 15,
  monitoring: 3,
  dns: 2,
  waf: 3,
  'auth-service': 12,
  'websocket-gateway': 8,
  'stream-processor': 14,
  'vector-db': 20,
};

const EDGE_LATENCY_MS: Record<ArchEdge['protocol'], number> = {
  'sync-http': 2,
  cache: 1,
  lock: 1,
  'async-queue': 3,
  'db-rw': 1,
  replication: 5,
};

const MAX_QUEUE_MULTIPLIER = 20;
const P95_TAIL_MULTIPLIER = 1.35;

export function calculateCapacityEstimates(inputs: CapacityInputs): CapacityEstimates {
  const dau = Math.max(1, inputs.dau);
  const reqPerDay = Math.max(1, inputs.requestsPerUserPerDay);
  const peakMultiplier = Math.max(1, inputs.peakMultiplier);
  const readPct = Math.min(99, Math.max(1, inputs.readPercent));
  const payloadKb = Math.max(0.2, inputs.payloadKb);

  const totalDailyReqs = dau * reqPerDay;
  const avgRps = Math.round(totalDailyReqs / 86400);
  const peakRps = Math.round(avgRps * peakMultiplier);
  const readRps = Math.round(peakRps * (readPct / 100));
  const writeRps = Math.max(0, peakRps - readRps);

  const dailyWriteReqs = totalDailyReqs * ((100 - readPct) / 100);
  const dailyStorageGb = Number(((dailyWriteReqs * payloadKb) / (1024 * 1024)).toFixed(2));
  const yearlyStorageTb = Number(((dailyStorageGb * 365) / 1024).toFixed(2));
  const dailyReadGb = (totalDailyReqs * (readPct / 100) * payloadKb) / (1024 * 1024);
  const recommendedCacheGb = Math.max(1, Math.round(dailyReadGb * 0.2));

  return {
    avgRps,
    peakRps,
    readRps,
    writeRps,
    dailyStorageGb,
    yearlyStorageTb,
    recommendedCacheGb,
  };
}

export function simulateSystemTelemetry(
  nodes: ArchNode[],
  edges: ArchEdge[],
  targetRps: number,
): SystemTelemetrySummary {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const outgoingMap = new Map<string, ArchEdge[]>();
  const incomingCountMap = new Map<string, number>();

  for (const node of nodes) {
    outgoingMap.set(node.id, []);
    incomingCountMap.set(node.id, 0);
  }

  for (const edge of edges) {
    if (!nodeMap.has(edge.sourceId) || !nodeMap.has(edge.targetId)) continue;
    if (edge.isCut) continue;
    outgoingMap.get(edge.sourceId)!.push(edge);
    incomingCountMap.set(edge.targetId, (incomingCountMap.get(edge.targetId) ?? 0) + 1);
  }

  const nodeIncomingRps = new Map<string, number>();
  const edgeRpsMap = new Map<string, number>();
  for (const node of nodes) nodeIncomingRps.set(node.id, 0);
  for (const edge of edges) edgeRpsMap.set(edge.id, 0);

  let entryNodes = nodes.filter((n) => n.kind === 'client');
  if (entryNodes.length === 0) {
    entryNodes = nodes.filter((n) => (incomingCountMap.get(n.id) ?? 0) === 0);
  }
  if (entryNodes.length === 0) {
    entryNodes = nodes.filter(
      (n) => n.kind === 'cdn' || n.kind === 'load-balancer' || n.kind === 'api-gateway',
    );
  }
  if (entryNodes.length === 0 && nodes.length > 0) {
    entryNodes = [nodes[0]];
  }

  const healthyEntries = entryNodes.filter((n) => !n.isFailed);
  const activeEntries = healthyEntries.length > 0 ? healthyEntries : entryNodes;
  const rpsPerEntry = activeEntries.length > 0 ? targetRps / activeEntries.length : 0;

  for (const entry of activeEntries) {
    nodeIncomingRps.set(entry.id, (nodeIncomingRps.get(entry.id) ?? 0) + rpsPerEntry);
  }

  const reachable = new Set<string>();
  const reachQueue = activeEntries.map((n) => n.id);
  while (reachQueue.length > 0) {
    const id = reachQueue.shift()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const edge of outgoingMap.get(id) ?? []) {
      if (nodeMap.has(edge.targetId)) reachQueue.push(edge.targetId);
    }
  }

  const reachableNodes = nodes.filter((n) => reachable.has(n.id));
  const indegree = new Map<string, number>(reachableNodes.map((n) => [n.id, 0]));
  for (const edge of edges) {
    if (edge.isCut) continue;
    if (!reachable.has(edge.sourceId) || !reachable.has(edge.targetId)) continue;
    if (edge.sourceId === edge.targetId) continue;
    indegree.set(edge.targetId, (indegree.get(edge.targetId) ?? 0) + 1);
  }

  const ready = reachableNodes.filter((n) => (indegree.get(n.id) ?? 0) === 0).map((n) => n.id);
  const topoOrder: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    topoOrder.push(id);
    for (const edge of outgoingMap.get(id) ?? []) {
      if (!reachable.has(edge.targetId) || edge.sourceId === edge.targetId) continue;
      const next = (indegree.get(edge.targetId) ?? 0) - 1;
      indegree.set(edge.targetId, next);
      if (next === 0) ready.push(edge.targetId);
    }
  }

  const entryIds = new Set(activeEntries.map((n) => n.id));
  const remaining = reachableNodes
    .filter((n) => !topoOrder.includes(n.id))
    .sort((a, b) => Number(entryIds.has(b.id)) - Number(entryIds.has(a.id)))
    .map((n) => n.id);
  topoOrder.push(...remaining);

  const visitedEdges = new Set<string>();

  for (const currentId of topoOrder) {
    const node = nodeMap.get(currentId);
    if (!node) continue;

    const incoming = nodeIncomingRps.get(currentId) ?? 0;
    const maxCap = effectiveNodeCapacity(node);
    let effectiveOutRps = node.isFailed ? 0 : Math.min(incoming, maxCap);

    const outEdges = outgoingMap.get(currentId) ?? [];
    if (outEdges.length === 0 || effectiveOutRps <= 0) continue;

    const hasConditionalCacheEdges = outEdges.some(
      (edge) => edge.condition === 'cache-hit' || edge.condition === 'cache-miss',
    );

    // Cache hits only remove cacheable reads from origin traffic.
    if (node.kind === 'cdn' && !node.isFailed && !hasConditionalCacheEdges) {
      const hitFraction = Math.min(0.99, Math.max(0, (node.cacheHitRatio ?? 65) / 100));
      const readShare = resolveNodeFlow(node).readPercent / 100;
      const absorption = Math.min(0.98, hitFraction * readShare);
      effectiveOutRps = effectiveOutRps * (1 - absorption);
    }

    if (effectiveOutRps <= 0) continue;

    const redisTargets = outEdges.filter((e) => nodeMap.get(e.targetId)?.kind === 'redis');
    const storageTargets = outEdges.filter((e) => isStorageKind(nodeMap.get(e.targetId)?.kind));
    const asyncTargets = outEdges.filter((e) => isAsyncKind(nodeMap.get(e.targetId)?.kind));
    const routingTargets = outEdges.filter((e) => {
      const kind = nodeMap.get(e.targetId)?.kind;
      return kind !== 'redis' && !isStorageKind(kind) && !isAsyncKind(kind);
    });

    const flow = resolveNodeFlow(node, storageTargets.length > 0);
    effectiveOutRps = effectiveOutRps * (flow.forwardPercent / 100);

    if (
      node.kind === 'message-queue' ||
      node.kind === 'pub-sub' ||
      node.kind === 'stream-processor'
    ) {
      effectiveOutRps = effectiveOutRps * (flow.consumePercent / 100);
    }

    if (effectiveOutRps <= 0) continue;

    const emitEdge = (edge: ArchEdge, totalRps: number): void => {
      const amplifiedRps = totalRps * normalizeEdgeMultiplier(edge.multiplier);
      if (edge.isCut || visitedEdges.has(edge.id) || amplifiedRps <= 0) return;
      visitedEdges.add(edge.id);
      edgeRpsMap.set(edge.id, Math.round(amplifiedRps));
      nodeIncomingRps.set(
        edge.targetId,
        (nodeIncomingRps.get(edge.targetId) ?? 0) + amplifiedRps,
      );
    };

    const conditionalEdges = outEdges.filter(
      (edge) => edge.condition && edge.condition !== 'always',
    );

    if (conditionalEdges.length > 0) {
      const readShare = flow.readPercent / 100;
      const hitFraction = Math.min(
        0.99,
        Math.max(0, ((node.cacheHitRatio ?? 0) / 100) * readShare),
      );
      const passFraction = flow.successPercent / 100;
      const fractionFor = (condition: EdgeCondition | undefined): number => {
        switch (condition) {
          case 'on-pass':
            return passFraction;
          case 'on-fail':
            return 1 - passFraction;
          case 'cache-hit':
            return hitFraction;
          case 'cache-miss':
            return 1 - hitFraction;
          default:
            return 0;
        }
      };

      const groups = new Map<EdgeCondition, ArchEdge[]>();
      for (const edge of conditionalEdges) {
        const condition = edge.condition!;
        const group = groups.get(condition);
        if (group) group.push(edge);
        else groups.set(condition, [edge]);
      }

      const rawFractions = new Map<EdgeCondition, number>();
      let rawFractionTotal = 0;
      for (const [condition] of groups) {
        const fraction = Math.min(1, Math.max(0, fractionFor(condition)));
        rawFractions.set(condition, fraction);
        rawFractionTotal += fraction;
      }
      const fractionScale = rawFractionTotal > 1 ? 1 / rawFractionTotal : 1;

      let consumedFraction = 0;
      for (const [condition, group] of groups) {
        const fraction = (rawFractions.get(condition) ?? 0) * fractionScale;
        consumedFraction += fraction;
        const split = (effectiveOutRps * fraction) / group.length;
        for (const edge of group) emitEdge(edge, split);
      }

      const alwaysEdges = outEdges.filter((edge) => !edge.condition || edge.condition === 'always');
      if (alwaysEdges.length > 0) {
        const remainder = Math.max(0, 1 - Math.min(1, consumedFraction));
        const split = (effectiveOutRps * remainder) / alwaysEdges.length;
        for (const edge of alwaysEdges) emitEdge(edge, split);
      }
      continue;
    }

    if (routingTargets.length > 0) {
      const healthyRouting = routingTargets.filter((e) => !nodeMap.get(e.targetId)?.isFailed);
      const targetsToUse = healthyRouting.length > 0 ? healthyRouting : routingTargets;
      const splitRps = effectiveOutRps / targetsToUse.length;

      for (const edge of targetsToUse) {
        emitEdge(edge, splitRps);
      }
    }

    const healthyRedis = redisTargets.filter((e) => !nodeMap.get(e.targetId)?.isFailed);
    let cacheAbsorptionFactor = 0;

    if (redisTargets.length > 0) {
      const splitRedis = effectiveOutRps / redisTargets.length;
      for (const edge of redisTargets) {
        emitEdge(edge, splitRedis);
      }

      if (healthyRedis.length > 0) {
        const avgHitRatio =
          healthyRedis.reduce((sum, e) => sum + (nodeMap.get(e.targetId)?.cacheHitRatio ?? 80), 0) /
          healthyRedis.length;
        cacheAbsorptionFactor = Math.min(0.98, (avgHitRatio / 100) * (flow.readPercent / 100));
      }
    }

    if (asyncTargets.length > 0) {
      const asyncTotal = effectiveOutRps * (flow.asyncPercent / 100);
      const splitAsync = asyncTotal / asyncTargets.length;
      for (const edge of asyncTargets) {
        emitEdge(edge, splitAsync);
      }
    }

    if (storageTargets.length > 0) {
      const storageFactor = Math.max(0, 1 - cacheAbsorptionFactor);
      const storageTotal = effectiveOutRps * (flow.storagePercent / 100) * storageFactor;
      const splitStorage = storageTotal / storageTargets.length;
      for (const edge of storageTargets) {
        emitEdge(edge, splitStorage);
      }
    }
  }

  const nodeMetrics: Record<string, NodeTelemetry> = {};
  let totalDropped = 0;
  let totalCost = 0;
  let spofCount = 0;
  let overloadedCount = 0;
  let failedCount = 0;

  for (const node of nodes) {
    const meta = PALETTE_CATALOG.find((p) => p.kind === node.kind);
    const unitCost = node.costPerReplica ?? meta?.costPerReplica ?? 100;
    totalCost += Math.max(1, node.replicas) * unitCost;

    const incoming = Math.round(nodeIncomingRps.get(node.id) ?? 0);
    const maxCap = effectiveNodeCapacity(node);
    const handled = node.isFailed ? 0 : Math.min(incoming, maxCap);
    const dropped = Math.max(0, incoming - handled);
    const utilizationPct = node.isFailed
      ? 0
      : maxCap > 0
        ? Math.round((incoming / maxCap) * 100)
        : 0;

    const isSpof =
      node.kind !== 'client' && node.replicas < 2 && !node.role.toLowerCase().includes('replica');

    if (isSpof) spofCount += 1;

    let status: HealthStatus = 'healthy';
    if (node.isFailed) {
      status = 'offline';
      failedCount += 1;
    } else if (utilizationPct > 100) {
      status = 'overloaded';
      overloadedCount += 1;
    } else if (utilizationPct >= 75) {
      status = 'elevated';
    }

    const baseLat = BASE_LATENCY_MS[node.kind] ?? 10;
    const injectedLat = normalizeInjectedLatency(node.injectedLatencyMs);
    const servedRho =
      maxCap > 0 && !node.isFailed ? Math.min(0.98, Math.max(0, handled / maxCap)) : 0;
    const queueMultiplier = Math.min(MAX_QUEUE_MULTIPLIER, 1 / Math.max(0.05, 1 - servedRho));
    const estimatedLatencyMs = node.isFailed ? 0 : Math.round(baseLat * queueMultiplier + injectedLat);

    const isReadWriteKind =
      node.kind === 'redis' ||
      node.kind === 'cdn' ||
      node.kind === 'sql-db' ||
      node.kind === 'nosql-db' ||
      node.kind === 'object-storage' ||
      node.kind === 'search-index' ||
      node.kind === 'vector-db';
    const readPercent = isReadWriteKind ? resolveNodeFlow(node).readPercent : undefined;
    const readRps =
      readPercent !== undefined ? Math.round(handled * (readPercent / 100)) : undefined;
    const writeRps = readPercent !== undefined ? Math.max(0, handled - (readRps ?? 0)) : undefined;

    totalDropped += dropped;

    nodeMetrics[node.id] = {
      nodeId: node.id,
      incomingRps: incoming,
      handledRps: handled,
      droppedRps: dropped,
      maxCapacityRps: maxCap,
      utilizationPct,
      estimatedLatencyMs,
      status,
      isSpof,
      readRps,
      writeRps,
    };
  }

  const edgeMetrics: Record<string, EdgeTelemetry> = {};
  for (const edge of edges) {
    const sourceFailed = nodeMap.get(edge.sourceId)?.isFailed;
    const targetFailed = nodeMap.get(edge.targetId)?.isFailed;
    const rps = edge.isCut ? 0 : (edgeRpsMap.get(edge.id) ?? 0);

    let status: EdgeTelemetry['status'] = 'idle';
    if (sourceFailed || targetFailed || edge.isCut) {
      status = 'broken';
    } else if (rps > 0) {
      const targetMetric = nodeMetrics[edge.targetId];
      if (targetMetric?.status === 'overloaded') {
        status = 'congested';
      } else if (targetMetric?.status === 'elevated' || rps >= 5000) {
        status = 'heavy';
      } else {
        status = 'flowing';
      }
    }

    edgeMetrics[edge.id] = {
      edgeId: edge.id,
      rps,
      status,
    };
  }

  const boundedDropped = Math.min(targetRps, totalDropped);
  const deliveredRps = nodes.length === 0 ? 0 : Math.max(0, Math.round(targetRps - boundedDropped));
  const errorRatePct =
    targetRps > 0 && nodes.length > 0 ? Number(((boundedDropped / targetRps) * 100).toFixed(1)) : 0;

  const pathLatency = new Map<string, number>();
  for (const entry of activeEntries) {
    const metric = nodeMetrics[entry.id];
    pathLatency.set(entry.id, entry.kind === 'client' ? 0 : (metric?.estimatedLatencyMs ?? 0));
  }

  let criticalPathLatencyMs = 0;
  for (const id of topoOrder) {
    const baseLatency = pathLatency.get(id);
    if (baseLatency === undefined) continue;
    const metric = nodeMetrics[id];
    if (!metric || metric.status === 'offline' || metric.handledRps <= 0) continue;

    criticalPathLatencyMs = Math.max(criticalPathLatencyMs, baseLatency);

    for (const edge of outgoingMap.get(id) ?? []) {
      if (edge.sourceId === edge.targetId) continue;
      if ((edgeRpsMap.get(edge.id) ?? 0) <= 0) continue;
      const targetMetric = nodeMetrics[edge.targetId];
      if (!targetMetric || targetMetric.status === 'offline' || targetMetric.handledRps <= 0) {
        continue;
      }

      const candidate =
        baseLatency + (EDGE_LATENCY_MS[edge.protocol] ?? 1) + targetMetric.estimatedLatencyMs;
      if (candidate > (pathLatency.get(edge.targetId) ?? -1)) {
        pathLatency.set(edge.targetId, candidate);
      }
    }
  }

  const p95LatencyMs =
    criticalPathLatencyMs > 0 ? Math.round(criticalPathLatencyMs * P95_TAIL_MULTIPLIER) : 0;

  return {
    targetRps,
    deliveredRps,
    droppedRps: Math.round(boundedDropped),
    errorRatePct,
    p95LatencyMs,
    monthlyCostUsd: totalCost,
    spofCount,
    overloadedCount,
    failedCount,
    nodeMetrics,
    edgeMetrics,
  };
}

export function traceSingleRequest(
  nodes: ArchNode[],
  edges: ArchEdge[],
  telemetry: SystemTelemetrySummary,
  randomValue = 0.42,
  branchOverrides: Record<string, string> = {},
): RequestTraceResult {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
  const outgoingMap = new Map<string, ArchEdge[]>();
  const incomingCountMap = new Map<string, number>();

  for (const node of nodes) {
    outgoingMap.set(node.id, []);
    incomingCountMap.set(node.id, 0);
  }

  for (const edge of edges) {
    if (!nodeMap.has(edge.sourceId) || !nodeMap.has(edge.targetId)) continue;
    if (edge.isCut) continue;
    outgoingMap.get(edge.sourceId)!.push(edge);
    incomingCountMap.set(edge.targetId, (incomingCountMap.get(edge.targetId) ?? 0) + 1);
  }

  let entry = nodes.find((node) => node.kind === 'client');
  if (!entry) {
    entry = nodes.find((node) => (incomingCountMap.get(node.id) ?? 0) === 0);
  }
  if (!entry) entry = nodes[0];

  const hops: RequestTraceHop[] = [];
  const edgeIds: string[] = [];
  const visited = new Set<string>();
  let outcome: RequestTraceOutcome = 'served';
  let asyncSeen = false;

  if (!entry) {
    return {
      id: `trace-${Date.now()}`,
      outcome: 'failed',
      hops,
      edgeIds,
      totalLatencyMs: 0,
      startedAt: new Date().toISOString(),
    };
  }

  let currentId = entry.id;
  let branch = 'Entry point';

  for (let depth = 0; depth < 20; depth += 1) {
    if (visited.has(currentId)) {
      outcome = 'failed';
      break;
    }
    visited.add(currentId);

    const node = nodeMap.get(currentId);
    if (!node) break;

    const metric = telemetry.nodeMetrics[currentId];
    const allOutEdges = outgoingMap.get(currentId) ?? [];
    const outEdges = allOutEdges.filter((edge) => !edge.isCut);
    const hasCutOutbound = allOutEdges.length > 0 && outEdges.length === 0;
    const hasStorageTargets = outEdges.some((edge) =>
      isStorageKind(nodeMap.get(edge.targetId)?.kind),
    );
    const flow = resolveNodeFlow(node, hasStorageTargets);
    const status = metric?.status ?? 'healthy';
    const injectedLat = normalizeInjectedLatency(node.injectedLatencyMs);
    const detail = node.isFailed
      ? 'Node is offline; the request stops here.'
      : hasCutOutbound
        ? 'All outbound wires from this node are cut; request dropped.'
        : status === 'overloaded'
          ? injectedLat > 0
            ? `Saturated (+${injectedLat} ms chaos slow-down degrading pool); requests queue and may time out.`
            : 'Node is saturated; the request queues and may time out.'
          : status === 'elevated'
            ? injectedLat > 0
              ? `Near capacity (+${injectedLat} ms chaos slow-down); added queueing latency.`
              : 'Node is near capacity; added queueing latency.'
            : injectedLat > 0
              ? `+${injectedLat} ms injected latency · ${flow.forwardPercent}% forwarded`
              : `${flow.forwardPercent}% forwarded · ${flow.asyncPercent}% async · ${flow.storagePercent}% storage`;

    hops.push({
      nodeId: node.id,
      label: node.label,
      kind: node.kind,
      incomingRps: Math.round(metric?.incomingRps ?? 0),
      utilizationPct: metric?.utilizationPct ?? 0,
      latencyMs: metric?.estimatedLatencyMs ?? 0,
      status,
      branch,
      detail,
    });

    if (node.isFailed || status === 'offline' || hasCutOutbound) {
      outcome = 'failed';
      break;
    }

    if (outEdges.length === 0) break;

    const passBranch = randomValue <= flow.successPercent / 100;
    const cacheHitShare = Math.max(
      0,
      Math.min(0.99, ((node.cacheHitRatio ?? 0) / 100) * (flow.readPercent / 100)),
    );
    const cacheHit = randomValue <= cacheHitShare;
    const conditionalEdges = outEdges.filter(
      (edge) => edge.condition && edge.condition !== 'always',
    );

    let candidates: ArchEdge[] = [];
    let nextBranch = 'Forwarded';

    if (conditionalEdges.length > 0) {
      const desiredCondition: EdgeCondition =
        node.kind === 'redis' || node.kind === 'cdn'
          ? cacheHit
            ? 'cache-hit'
            : 'cache-miss'
          : passBranch
            ? 'on-pass'
            : 'on-fail';
      candidates = outEdges.filter((edge) => edge.condition === desiredCondition);
      nextBranch = edgeConditionLabel(desiredCondition);

      if (candidates.length === 0) {
        candidates = outEdges.filter((edge) => !edge.condition || edge.condition === 'always');
        nextBranch = candidates.length > 0 ? 'Fallback (always)' : nextBranch;
      }
    } else {
      const routing = outEdges.filter((edge) => {
        const kind = nodeMap.get(edge.targetId)?.kind;
        return kind !== 'redis' && !isStorageKind(kind) && !isAsyncKind(kind);
      });
      const storage = outEdges.filter((edge) => isStorageKind(nodeMap.get(edge.targetId)?.kind));
      const asyncEdges = outEdges.filter((edge) => isAsyncKind(nodeMap.get(edge.targetId)?.kind));

      if (routing.length > 0) {
        candidates = routing;
        nextBranch = 'Sync route';
      } else if (storage.length > 0 && asyncEdges.length > 0) {
        if (randomValue < flow.asyncPercent / 100) {
          candidates = asyncEdges;
          nextBranch = 'Async fan-out';
        } else {
          candidates = storage;
          nextBranch = 'Storage access';
        }
      } else if (storage.length > 0) {
        candidates = storage;
        nextBranch = 'Storage access';
      } else if (asyncEdges.length > 0) {
        candidates = asyncEdges;
        nextBranch = 'Async fan-out';
      } else {
        candidates = outEdges;
        nextBranch = 'Forwarded';
      }
    }

    const forcedEdge = branchOverrides[currentId]
      ? outEdges.find((candidate) => candidate.id === branchOverrides[currentId])
      : undefined;
    const edge = forcedEdge ?? candidates[0];
    if (!edge) break;

    if (forcedEdge) {
      nextBranch =
        forcedEdge.condition && forcedEdge.condition !== 'always'
          ? `${edgeConditionLabel(forcedEdge.condition)} (forced)`
          : `Forced · ${forcedEdge.label}`;
    }

    const edgeMult = normalizeEdgeMultiplier(edge.multiplier);
    if (edgeMult !== 1) {
      nextBranch = `${nextBranch} · ${edgeMult}× calls`;
    }

    const targetKind = nodeMap.get(edge.targetId)?.kind;
    if (isAsyncKind(targetKind) || edge.protocol === 'async-queue') {
      asyncSeen = true;
    }
    edgeIds.push(edge.id);
    branch = nextBranch;
    currentId = edge.targetId;
  }

  if (outcome !== 'failed' && asyncSeen) outcome = 'async';

  return {
    id: `trace-${Date.now()}`,
    outcome,
    hops,
    edgeIds,
    totalLatencyMs:
      hops.reduce((sum, hop) => sum + hop.latencyMs, 0) +
      edgeIds.reduce(
        (sum, id) => sum + (EDGE_LATENCY_MS[edgeById.get(id)?.protocol ?? 'sync-http'] ?? 0),
        0,
      ),
    startedAt: new Date().toISOString(),
  };
}

export function calculateInfraCostBreakdown(
  nodes: ArchNode[],
  config: InfraCostConfig,
  targetRps: number,
): InfraCostBreakdown {
  const profileMeta =
    ARCHITECTURE_COST_PROFILES.find((p) => p.id === config.architectureProfile) ??
    ARCHITECTURE_COST_PROFILES[0];

  const azMultiplier = config.azMode === 'multi-az' ? 1.35 : 1.0;
  // Serverless scales compute proportionally with request volume
  const serverlessFactor =
    config.architectureProfile === 'serverless'
      ? Math.max(0.4, Math.min(2.2, targetRps / 8000))
      : 1.0;

  const categories: PaletteCategory[] = ['Edge', 'Compute', 'Data & Storage', 'Async & Platform'];
  const categoryTotals = new Map<PaletteCategory, number>(categories.map((c) => [c, 0]));

  const nodeItems: InfraCostNodeItem[] = [];
  let servicesMonthlyUsd = 0;

  for (const node of nodes) {
    const meta = PALETTE_CATALOG.find((p) => p.kind === node.kind);
    const category: PaletteCategory = meta?.category ?? 'Compute';
    const unitCost = Math.max(0, node.costPerReplica ?? meta?.costPerReplica ?? 0);
    const replicas = Math.max(1, node.replicas);

    const isServerlessCompute =
      config.architectureProfile === 'serverless' &&
      (node.kind === 'app-server' || node.kind === 'worker' || node.kind === 'api-gateway');

    const effectiveMultiplier =
      profileMeta.multiplier * azMultiplier * (isServerlessCompute ? serverlessFactor : 1.0);

    const monthlyTotalUsd = Math.round(replicas * unitCost * effectiveMultiplier);
    servicesMonthlyUsd += monthlyTotalUsd;
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + monthlyTotalUsd);

    nodeItems.push({
      nodeId: node.id,
      label: node.label,
      kind: node.kind,
      category,
      replicas,
      unitCostUsd: unitCost,
      monthlyTotalUsd,
    });
  }

  const egressMultiplier = config.architectureProfile === 'multi-region' ? 1.4 : 1.0;
  const egressMonthlyUsd = Math.round(
    Math.max(0, config.monthlyEgressTb) * Math.max(0, config.egressRatePerTbUsd) * egressMultiplier,
  );

  const controlPlaneMonthlyUsd = nodes.length > 0 ? profileMeta.controlPlaneBaseUsd : 0;

  const totalMonthlyUsd = servicesMonthlyUsd + egressMonthlyUsd + controlPlaneMonthlyUsd;
  const totalAnnualUsd = totalMonthlyUsd * 12;

  // Monthly requests assuming average load ~40% of simulated peak RPS
  const monthlyMillions = Math.max(0.1, (targetRps * 0.4 * 2_592_000) / 1_000_000);
  const costPerMillionRequestsUsd = Number((totalMonthlyUsd / monthlyMillions).toFixed(2));

  const byCategory = categories.map((category) => {
    const amountUsd = categoryTotals.get(category) ?? 0;
    const pct = servicesMonthlyUsd > 0 ? Math.round((amountUsd / servicesMonthlyUsd) * 100) : 0;
    return { category, amountUsd, pct };
  });

  return {
    architectureProfile: profileMeta.id,
    architectureLabel: profileMeta.label,
    azMode: config.azMode,
    servicesMonthlyUsd,
    egressMonthlyUsd,
    controlPlaneMonthlyUsd,
    totalMonthlyUsd,
    totalAnnualUsd,
    costPerMillionRequestsUsd,
    byCategory,
    nodeItems,
  };
}

export const DEFAULT_LOAD_SWEEP_STEPS = [
  500, 1500, 3000, 5000, 7500, 10000, 12500, 15000, 18000, 22000, 26000, 30000, 35000,
] as const;

export function buildLoadSweepSteps(targetRps = 7500): number[] {
  if (!Number.isFinite(targetRps) || targetRps <= 28000) {
    return [...DEFAULT_LOAD_SWEEP_STEPS];
  }
  const ceiling = Math.max(35000, Math.ceil((targetRps * 1.25) / 1000) * 1000);
  const count = 13;
  const steps: number[] = [];
  for (let i = 0; i < count; i++) {
    const ratio = i / (count - 1);
    const val = i === 0 ? 500 : Math.round((500 + (ceiling - 500) * ratio) / 500) * 500;
    if (steps.length === 0 || val > steps[steps.length - 1]) {
      steps.push(val);
    }
  }
  if (steps[steps.length - 1] < ceiling) {
    steps[steps.length - 1] = ceiling;
  }
  return steps;
}

export function computeLoadSweepCurve(
  nodes: ArchNode[],
  edges: ArchEdge[],
  steps: readonly number[] = DEFAULT_LOAD_SWEEP_STEPS,
): LoadSweepPoint[] {
  return steps.map((rps) => {
    const summary = simulateSystemTelemetry(nodes, edges, rps);
    return {
      rps,
      deliveredRps: summary.deliveredRps,
      droppedRps: summary.droppedRps,
      errorRatePct: summary.errorRatePct,
      p95LatencyMs: summary.p95LatencyMs,
      overloadedCount: summary.overloadedCount,
    };
  });
}
