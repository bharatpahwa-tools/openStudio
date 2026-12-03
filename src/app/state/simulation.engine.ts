import {
  ARCHITECTURE_COST_PROFILES,
  ArchEdge,
  ArchNode,
  CapacityEstimates,
  CapacityInputs,
  EdgeTelemetry,
  HealthStatus,
  InfraCostBreakdown,
  InfraCostConfig,
  InfraCostNodeItem,
  NodeKind,
  NodeTelemetry,
  PALETTE_CATALOG,
  PaletteCategory,
  SystemTelemetrySummary,
} from '../models/architecture.models';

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
};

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

  const queue: string[] = activeEntries.map((n) => n.id);
  const visitedEdges = new Set<string>();
  const processedNodes = new Set<string>();

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (processedNodes.has(currentId)) continue;
    processedNodes.add(currentId);

    const node = nodeMap.get(currentId);
    if (!node) continue;

    const incoming = nodeIncomingRps.get(currentId) ?? 0;
    const maxCap = node.isFailed ? 0 : Math.max(1, node.replicas) * node.capacityPerReplica;
    let effectiveOutRps = node.isFailed ? 0 : Math.min(incoming, maxCap);

    // CDN absorbs cache-hit reads before forwarding origin misses
    if (node.kind === 'cdn' && !node.isFailed) {
      const hitFraction = Math.min(0.95, Math.max(0.1, (node.cacheHitRatio || 65) / 100));
      effectiveOutRps = effectiveOutRps * (1 - hitFraction * 0.75);
    }

    const outEdges = outgoingMap.get(currentId) ?? [];
    if (outEdges.length === 0 || effectiveOutRps <= 0) continue;

    const redisTargets = outEdges.filter((e) => nodeMap.get(e.targetId)?.kind === 'redis');
    const storageTargets = outEdges.filter((e) => {
      const k = nodeMap.get(e.targetId)?.kind;
      return (
        k === 'sql-db' ||
        k === 'nosql-db' ||
        k === 'object-storage' ||
        k === 'search-index'
      );
    });
    const asyncTargets = outEdges.filter((e) => {
      const k = nodeMap.get(e.targetId)?.kind;
      return (
        k === 'message-queue' ||
        k === 'pub-sub' ||
        k === 'notification' ||
        k === 'monitoring'
      );
    });
    const routingTargets = outEdges.filter((e) => {
      const k = nodeMap.get(e.targetId)?.kind;
      return (
        k !== 'redis' &&
        k !== 'sql-db' &&
        k !== 'nosql-db' &&
        k !== 'object-storage' &&
        k !== 'search-index' &&
        k !== 'message-queue' &&
        k !== 'pub-sub' &&
        k !== 'notification' &&
        k !== 'monitoring'
      );
    });

    if (routingTargets.length > 0) {
      const healthyRouting = routingTargets.filter(
        (e) => !nodeMap.get(e.targetId)?.isFailed,
      );
      const targetsToUse = healthyRouting.length > 0 ? healthyRouting : routingTargets;
      const splitRps = effectiveOutRps / targetsToUse.length;

      for (const edge of targetsToUse) {
        if (visitedEdges.has(edge.id)) continue;
        visitedEdges.add(edge.id);
        edgeRpsMap.set(edge.id, Math.round(splitRps));
        nodeIncomingRps.set(
          edge.targetId,
          (nodeIncomingRps.get(edge.targetId) ?? 0) + splitRps,
        );
        queue.push(edge.targetId);
      }
    }

    const healthyRedis = redisTargets.filter((e) => !nodeMap.get(e.targetId)?.isFailed);
    let cacheAbsorptionFactor = 0;

    if (redisTargets.length > 0) {
      const splitRedis = effectiveOutRps / redisTargets.length;
      for (const edge of redisTargets) {
        if (visitedEdges.has(edge.id)) continue;
        visitedEdges.add(edge.id);
        edgeRpsMap.set(edge.id, Math.round(splitRedis));
        nodeIncomingRps.set(
          edge.targetId,
          (nodeIncomingRps.get(edge.targetId) ?? 0) + splitRedis,
        );
        queue.push(edge.targetId);
      }

      if (healthyRedis.length > 0) {
        const avgHitRatio =
          healthyRedis.reduce(
            (sum, e) => sum + (nodeMap.get(e.targetId)?.cacheHitRatio ?? 80),
            0,
          ) / healthyRedis.length;
        cacheAbsorptionFactor = (avgHitRatio / 100) * 0.72;
      }
    }

    if (asyncTargets.length > 0) {
      const asyncFactor = storageTargets.length > 0 ? 0.35 : 0.85;
      const asyncTotal = effectiveOutRps * asyncFactor;
      const splitAsync = asyncTotal / asyncTargets.length;
      for (const edge of asyncTargets) {
        if (visitedEdges.has(edge.id)) continue;
        visitedEdges.add(edge.id);
        edgeRpsMap.set(edge.id, Math.round(splitAsync));
        nodeIncomingRps.set(
          edge.targetId,
          (nodeIncomingRps.get(edge.targetId) ?? 0) + splitAsync,
        );
        queue.push(edge.targetId);
      }
    }

    if (storageTargets.length > 0) {
      const storageFactor = Math.max(0.18, 1 - cacheAbsorptionFactor);
      const storageTotal = effectiveOutRps * storageFactor;
      const splitStorage = storageTotal / storageTargets.length;
      for (const edge of storageTargets) {
        if (visitedEdges.has(edge.id)) continue;
        visitedEdges.add(edge.id);
        edgeRpsMap.set(edge.id, Math.round(splitStorage));
        nodeIncomingRps.set(
          edge.targetId,
          (nodeIncomingRps.get(edge.targetId) ?? 0) + splitStorage,
        );
        queue.push(edge.targetId);
      }
    }
  }

  const nodeMetrics: Record<string, NodeTelemetry> = {};
  let totalDropped = 0;
  let totalCost = 0;
  let spofCount = 0;
  let overloadedCount = 0;
  let failedCount = 0;
  let latencyAccumulator = 0;
  let activeComputeCount = 0;

  for (const node of nodes) {
    const meta = PALETTE_CATALOG.find((p) => p.kind === node.kind);
    const unitCost = node.costPerReplica ?? meta?.costPerReplica ?? 100;
    totalCost += Math.max(1, node.replicas) * unitCost;

    const incoming = Math.round(nodeIncomingRps.get(node.id) ?? 0);
    const maxCap = node.isFailed ? 0 : Math.max(1, node.replicas) * node.capacityPerReplica;
    const handled = node.isFailed ? 0 : Math.min(incoming, maxCap);
    const dropped = Math.max(0, incoming - handled);
    const utilizationPct = node.isFailed
      ? 0
      : maxCap > 0
        ? Math.round((incoming / maxCap) * 100)
        : 0;

    const isSpof =
      node.kind !== 'client' &&
      node.replicas < 2 &&
      !node.role.toLowerCase().includes('replica');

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
    const loadMultiplier =
      utilizationPct > 100
        ? 3.2 + (utilizationPct - 100) * 0.04
        : 1 + Math.pow(utilizationPct / 100, 2) * 1.4;
    const estimatedLatencyMs = node.isFailed ? 0 : Math.round(baseLat * loadMultiplier);

    if (!node.isFailed && incoming > 0 && node.kind !== 'client') {
      latencyAccumulator += estimatedLatencyMs;
      activeComputeCount += 1;
    }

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
    };
  }

  const edgeMetrics: Record<string, EdgeTelemetry> = {};
  for (const edge of edges) {
    const sourceFailed = nodeMap.get(edge.sourceId)?.isFailed;
    const targetFailed = nodeMap.get(edge.targetId)?.isFailed;
    const rps = edgeRpsMap.get(edge.id) ?? 0;

    let status: EdgeTelemetry['status'] = 'idle';
    if (sourceFailed || targetFailed) {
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
  const deliveredRps =
    nodes.length === 0 ? 0 : Math.max(0, Math.round(targetRps - boundedDropped));
  const errorRatePct =
    targetRps > 0 && nodes.length > 0
      ? Number(((boundedDropped / targetRps) * 100).toFixed(1))
      : 0;

  const p95LatencyMs =
    activeComputeCount > 0 ? Math.round(latencyAccumulator * 1.35) : 0;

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

  const categories: PaletteCategory[] = [
    'Edge',
    'Compute',
    'Data & Storage',
    'Async & Platform',
  ];
  const categoryTotals = new Map<PaletteCategory, number>(
    categories.map((c) => [c, 0]),
  );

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
      profileMeta.multiplier *
      azMultiplier *
      (isServerlessCompute ? serverlessFactor : 1.0);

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
    Math.max(0, config.monthlyEgressTb) *
      Math.max(0, config.egressRatePerTbUsd) *
      egressMultiplier,
  );

  const controlPlaneMonthlyUsd =
    nodes.length > 0 ? profileMeta.controlPlaneBaseUsd : 0;

  const totalMonthlyUsd =
    servicesMonthlyUsd + egressMonthlyUsd + controlPlaneMonthlyUsd;
  const totalAnnualUsd = totalMonthlyUsd * 12;

  // Monthly requests assuming average load ~40% of simulated peak RPS
  const monthlyMillions = Math.max(0.1, (targetRps * 0.4 * 2_592_000) / 1_000_000);
  const costPerMillionRequestsUsd = Number(
    (totalMonthlyUsd / monthlyMillions).toFixed(2),
  );

  const byCategory = categories.map((category) => {
    const amountUsd = categoryTotals.get(category) ?? 0;
    const pct =
      servicesMonthlyUsd > 0 ? Math.round((amountUsd / servicesMonthlyUsd) * 100) : 0;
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
