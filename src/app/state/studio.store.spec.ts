import { TestBed } from '@angular/core/testing';
import { PALETTE_CATALOG } from '../models/architecture.models';
import { GLOSSARY_TERMS } from '../models/glossary.data';
import { NODE_GUIDES } from '../models/node-guides.data';
import { buildAnimatedSvg, buildBrandedReportHtml, buildMermaidDiagram } from './export.utils';
import { formatCompactRps } from '../utils/format.utils';
import { StudioStore } from './studio.store';

describe('StudioStore', () => {
  let store: StudioStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(StudioStore);
  });

  it('loads Ticket Booking sample with live telemetry', () => {
    expect(store.nodes().length).toBe(7);
    expect(store.edges().length).toBe(8);
    expect(store.telemetry().deliveredRps).toBe(7500);
    expect(store.telemetry().errorRatePct).toBe(0);
  });

  it('connects nodes via ports and updates edge protocol', () => {
    const mq = store.addNode('message-queue', 500, 120);
    const db = store.addNode('sql-db', 800, 120);

    const edge = store.connectNodes(mq.id, db.id, 'right', 'left');
    expect(edge).toBeTruthy();
    expect(edge?.sourcePort).toBe('right');
    expect(edge?.targetPort).toBe('left');
    expect(edge?.protocol).toBe('db-rw');

    store.setEdgeProtocol(edge!.id, 'async-queue');
    expect(store.selectedEdge()?.protocol).toBe('async-queue');
    expect(store.selectedEdge()?.label).toBe('Async Event');

    store.setEdgeCondition(edge!.id, 'on-fail');
    expect(store.selectedEdge()?.condition).toBe('on-fail');
  });

  it('detects overload under Flash Sale spike and recovers when scaling replicas', () => {
    store.setLoadProfile('flash-sale');
    const telem = store.telemetry();
    expect(telem.targetRps).toBe(18000);
    expect(telem.overloadedCount).toBeGreaterThan(0);
    expect(telem.errorRatePct).toBeGreaterThan(0);

    store.updateNode('tb-app', { replicas: 6 });
    store.updateNode('tb-app-2', { replicas: 6 });
    store.updateNode('tb-sql', { replicas: 5 });

    const scaledTelem = store.telemetry();
    expect(scaledTelem.overloadedCount).toBe(0);
    expect(scaledTelem.errorRatePct).toBe(0);
  });

  it('injects chaos failure and fails over load to healthy sibling app server', () => {
    store.toggleNodeFailure('tb-app');
    const telem = store.telemetry();

    expect(telem.failedCount).toBe(1);
    expect(telem.nodeMetrics['tb-app'].status).toBe('offline');
    expect(telem.nodeMetrics['tb-app-2'].incomingRps).toBe(7500);
  });

  it('computes capacity estimates and applies Peak RPS to load simulator', () => {
    store.updateCapacityInputs({
      dau: 1_000_000,
      requestsPerUserPerDay: 24,
      peakMultiplier: 4,
      readPercent: 90,
      payloadKb: 2,
    });

    const est = store.capacityEstimates();
    expect(est.avgRps).toBeGreaterThan(250);
    expect(est.peakRps).toBe(est.avgRps * 4);

    store.applyCapacityPeakToLoadTest();
    expect(store.targetRps()).toBe(est.peakRps);
  });

  it('saves and restores architecture snapshots', () => {
    store.saveSnapshot();
    expect(store.snapshots().length).toBe(1);
    const snapId = store.snapshots()[0].id;

    store.clearCanvas();
    expect(store.nodes().length).toBe(0);

    store.restoreSnapshot(snapId);
    expect(store.nodes().length).toBe(7);
  });

  it('navigates between landing view and simulator scenarios cleanly', () => {
    expect(store.activeView()).toBe('landing');
    expect(store.theme()).toBe('light');

    store.launchSimulator('url-shortener');
    expect(store.activeView()).toBe('studio');
    expect(store.theme()).toBe('light');
    expect(store.activeScenario()).toBe('url-shortener');

    const evalResult = store.evaluateLocally();
    expect(evalResult.overallScore).toBeGreaterThan(0);

    store.goHome();
    expect(store.activeView()).toBe('landing');
    expect(store.theme()).toBe('light');

    store.toggleTheme();
    expect(store.theme()).toBe('dark');
  });

  it('supports extended nodes like CDN, NoSQL, and Search in simulation', () => {
    store.clearCanvas();
    const cdn = store.addNode('cdn', 40, 120);
    const app = store.addNode('app-server', 360, 120);
    const nosql = store.addNode('nosql-db', 680, 60);
    const search = store.addNode('search-index', 680, 200);

    store.connectNodes(cdn.id, app.id, 'right', 'left');
    store.connectNodes(app.id, nosql.id, 'right', 'left');
    store.connectNodes(app.id, search.id, 'right', 'left');

    store.setCustomRps(4000);
    const telem = store.telemetry();
    expect(telem.nodeMetrics[cdn.id].incomingRps).toBe(4000);
    expect(telem.nodeMetrics[app.id].incomingRps).toBeLessThan(4000);
    expect(telem.nodeMetrics[nosql.id].incomingRps).toBeGreaterThan(0);
    expect(telem.nodeMetrics[search.id].incomingRps).toBeGreaterThan(0);
  });

  it('embeds custom company logo, watermark, and costing breakdown into B2B report', () => {
    store.updateBranding({
      projectTitle: 'Global Checkout Architecture',
      companyName: 'CloudScale Corp',
      author: 'Principal Architect',
      clientName: 'RetailX',
      slaTarget: '99.99% Uptime',
      watermarkText: 'ACME CONFIDENTIAL',
      includeCostingInReport: true,
      logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    });

    const svg = buildAnimatedSvg(
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.theme(),
      store.branding(),
    );
    expect(svg).toContain('animateMotion');
    expect(svg).toContain('Global Checkout Architecture');
    expect(svg).toContain('CloudScale Corp');
    expect(svg).toContain('ACME CONFIDENTIAL');
    expect(svg).toContain('data:image/png;base64,iVBORw0KGgo=');

    const reportHtmlWithCost = buildBrandedReportHtml(
      svg,
      store.branding(),
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.capacityEstimates(),
      store.costBreakdown(),
    );
    expect(reportHtmlWithCost).toContain('RetailX');
    expect(reportHtmlWithCost).toContain('ACME CONFIDENTIAL');
    expect(reportHtmlWithCost).toContain('Developed by Bharat Pahwa');
    expect(reportHtmlWithCost).toContain('Infrastructure Cost Breakdown');
    expect(reportHtmlWithCost).toContain('Component Specifications');
    expect(reportHtmlWithCost).toContain('Service Connections');

    store.updateBranding({ includeCostingInReport: false });
    const reportHtmlWithoutCost = buildBrandedReportHtml(
      svg,
      store.branding(),
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.capacityEstimates(),
      store.costBreakdown(),
    );
    expect(reportHtmlWithoutCost).not.toContain('Infrastructure Cost Breakdown');

    const json = store.exportProjectJson();
    store.clearCanvas();
    expect(store.nodes().length).toBe(0);

    expect(store.importProjectJson(json)).toBe(true);
    expect(store.nodes().length).toBe(7);
    expect(store.branding().companyName).toBe('CloudScale Corp');
    expect(store.branding().watermarkText).toBe('ACME CONFIDENTIAL');
  });

  it('calculates infra cost based on custom service costs and architecture profile', () => {
    const cloudCost = store.costBreakdown().totalMonthlyUsd;
    expect(cloudCost).toBeGreaterThan(0);

    // Switching to Multi-Region Active-Active increases cost significantly
    store.updateCostConfig({ architectureProfile: 'multi-region' });
    const multiRegionCost = store.costBreakdown().totalMonthlyUsd;
    expect(multiRegionCost).toBeGreaterThan(cloudCost);

    // Switching to Kubernetes lowers service overhead vs Cloud Managed
    store.updateCostConfig({ architectureProfile: 'kubernetes', azMode: 'single-az' });
    const k8sCost = store.costBreakdown().totalMonthlyUsd;
    expect(k8sCost).toBeLessThan(cloudCost);

    // Customizing a service's unit cost updates total monthly cost immediately
    store.updateNode('tb-sql', { costPerReplica: 1000 });
    expect(store.costBreakdown().totalMonthlyUsd).toBeGreaterThan(k8sCost);

    store.resetServiceCosts();
    expect(store.nodes().find((n) => n.id === 'tb-sql')?.costPerReplica).toBe(290);
  });

  it('loads complex multi-tier enterprise architectures cleanly with healthy telemetry', () => {
    store.loadScenario('video-streaming');
    expect(store.nodes().length).toBe(13);
    expect(store.edges().length).toBe(15);
    expect(store.telemetry().errorRatePct).toBe(0);
    expect(store.costBreakdown().totalMonthlyUsd).toBeGreaterThan(0);

    store.loadScenario('ecommerce-platform');
    expect(store.nodes().length).toBe(12);
    expect(store.edges().length).toBe(14);
    expect(store.telemetry().errorRatePct).toBe(0);

    store.loadScenario('event-observability');
    expect(store.nodes().length).toBe(12);
    expect(store.edges().length).toBe(13);
    expect(store.telemetry().errorRatePct).toBe(0);
  });

  it('picks real cloud service implementations like AWS Lambda and Amazon S3 per node', () => {
    const s3Node = store.addNode('object-storage', 200, 180);
    expect(s3Node.serviceId).toBe('amazon-s3');
    expect(s3Node.serviceName).toBe('Amazon S3');

    store.selectNodeService(s3Node.id, 'azure-blob');
    expect(store.selectedNode()?.serviceName).toBe('Azure Blob Storage');
    expect(store.selectedNode()?.costPerReplica).toBe(55);

    const lambdaNode = store.addNode('app-server', 520, 180);
    store.selectNodeService(lambdaNode.id, 'aws-lambda');
    expect(store.selectedNode()?.serviceName).toBe('AWS Lambda');

    const cosmosNode = store.addNode('nosql-db', 840, 180);
    store.selectNodeService(cosmosNode.id, 'azure-cosmosdb');
    expect(store.selectedNode()?.serviceName).toBe('Azure Cosmos DB');

    const svg = buildAnimatedSvg(
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.theme(),
      store.branding(),
    );
    expect(svg).toContain('Azure Blob Storage');
    expect(svg).toContain('AWS Lambda');
    expect(svg).toContain('Azure Cosmos DB');
  });

  it('auto-layouts tangled and overlapping nodes cleanly without collisions', () => {
    // Deliberately scramble every node to stacked messy positions
    for (const node of store.nodes()) {
      store.moveNode(node.id, 120, 120);
    }
    const overlapCountBefore = store.nodes().filter((n) => n.x === 120 && n.y === 120).length;
    expect(overlapCountBefore).toBe(store.nodes().length);

    store.autoLayoutCanvas();
    const formatted = store.nodes();

    // Every pair of nodes must no longer collide
    for (let i = 0; i < formatted.length; i++) {
      for (let j = i + 1; j < formatted.length; j++) {
        const dx = Math.abs(formatted[i].x - formatted[j].x);
        const dy = Math.abs(formatted[i].y - formatted[j].y);
        const nonOverlapping = dx >= 276 || dy >= 116;
        expect(nonOverlapping).toBe(true);
      }
    }

    // Left-to-right flow order should be preserved (client at smallest x)
    const cli = formatted.find((n) => n.kind === 'client')!;
    const db = formatted.find((n) => n.kind === 'sql-db')!;
    expect(cli.x).toBeLessThan(db.x);
  });

  it('supports undo, redo, node duplication, and mid-edge node splicing', () => {
    const startNodes = store.nodes().length;
    const startEdges = store.edges().length;

    const dup = store.duplicateNode('tb-app');
    expect(dup).toBeTruthy();
    expect(store.nodes().length).toBe(startNodes + 1);
    expect(store.canUndo()).toBe(true);

    store.undo();
    expect(store.nodes().length).toBe(startNodes);
    expect(store.canRedo()).toBe(true);

    store.redo();
    expect(store.nodes().length).toBe(startNodes + 1);

    const edgeId = store.edges()[0].id;
    const spliced = store.spliceNodeOnEdge(edgeId, 'rate-limiter');
    expect(spliced).toBeTruthy();
    expect(store.nodes().length).toBe(startNodes + 2);
    expect(store.edges().length).toBe(startEdges + 1);
  });

  it('generates zero-backend share links, Mermaid flowcharts, and ADR sections in reports', () => {
    const shareUrl = store.buildShareUrl();
    expect(shareUrl).toContain('#s=');

    const mermaid = buildMermaidDiagram(store.nodes(), store.edges());
    expect(mermaid).toContain('flowchart LR');
    expect(mermaid).toContain('Booking API Service');

    store.updateBranding({
      adrNotes: 'Chose Redis seat locks with 300s TTL to absorb checkout surges safely.',
    });
    const svg = buildAnimatedSvg(
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.theme(),
      store.branding(),
    );
    const html = buildBrandedReportHtml(
      svg,
      store.branding(),
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.capacityEstimates(),
      store.costBreakdown(),
      store.roundChecklist(),
    );
    expect(html).toContain('Architecture Decisions');
    expect(html).toContain('Redis seat locks with 300s TTL');
    expect(html).toContain('Functional &amp; Non-Functional Requirements');
  });

  it('toggles System Design Round mode with FR/NFR checklists and timer presets', () => {
    expect(store.roundModeOpen()).toBe(false);
    store.toggleRoundMode(true);
    expect(store.roundModeOpen()).toBe(true);

    store.setRoundDuration(30);
    expect(store.roundFormattedTime()).toBe('30:00');

    const beforeTotal = store.roundReadiness().total;
    store.addRoundItem('non-functional', 'Multi-AZ active-active failover < 5s');
    expect(store.roundReadiness().total).toBe(beforeTotal + 1);

    const added = store.roundChecklist().find((i) => i.text.includes('Multi-AZ'))!;
    expect(added.checked).toBe(false);
    store.toggleRoundItem(added.id);
    expect(store.roundChecklist().find((i) => i.id === added.id)?.checked).toBe(true);
  });

  it('applies per-node cache, async, and storage flow percentages', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    const redis = store.addNode('redis', 640, 40);
    const db = store.addNode('sql-db', 640, 180);
    const queue = store.addNode('message-queue', 640, 320);

    store.connectNodes(client.id, app.id, 'right', 'left');
    store.connectNodes(app.id, redis.id, 'right', 'left');
    store.connectNodes(app.id, db.id, 'right', 'left');
    store.connectNodes(app.id, queue.id, 'right', 'left');
    store.setCustomRps(1000);

    store.updateNode(redis.id, { cacheHitRatio: 50 });
    store.updateNode(app.id, { asyncPercent: 20, storagePercent: 50 });

    const telem = store.telemetry();
    expect(telem.nodeMetrics[redis.id].incomingRps).toBe(1000);
    expect(telem.nodeMetrics[queue.id].incomingRps).toBe(200);
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(250);
  });

  it('routes if-pass and if-fail edge branches using node pass percentage', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    const redis = store.addNode('redis', 640, 40);
    const db = store.addNode('sql-db', 640, 180);

    store.connectNodes(client.id, app.id, 'right', 'left');
    const passEdge = store.connectNodes(app.id, redis.id, 'right', 'left');
    const failEdge = store.connectNodes(app.id, db.id, 'right', 'left');
    store.setEdgeCondition(passEdge!.id, 'on-pass');
    store.setEdgeCondition(failEdge!.id, 'on-fail');
    store.updateNode(app.id, { successPercent: 70 });
    store.setCustomRps(1000);

    const telem = store.telemetry();
    expect(telem.nodeMetrics[redis.id].incomingRps).toBe(700);
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(300);
  });

  it('scales overlapping conditional branch fractions so total traffic stays capped', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    const redis = store.addNode('redis', 640, 40);
    const db = store.addNode('sql-db', 640, 180);

    store.connectNodes(client.id, app.id, 'right', 'left');
    const passEdge = store.connectNodes(app.id, redis.id, 'right', 'left');
    const hitEdge = store.connectNodes(app.id, db.id, 'right', 'left');
    store.setEdgeCondition(passEdge!.id, 'on-pass');
    store.setEdgeCondition(hitEdge!.id, 'cache-hit');
    store.updateNode(app.id, { successPercent: 70, cacheHitRatio: 70 });
    store.setCustomRps(1000);

    const telem = store.telemetry();
    expect(telem.nodeMetrics[redis.id].incomingRps).toBe(500);
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(500);
  });

  it('adds the advanced edge, realtime, stream, and vector node types', () => {
    store.clearCanvas();
    const kinds = [
      'dns',
      'waf',
      'auth-service',
      'websocket-gateway',
      'stream-processor',
      'vector-db',
    ] as const;

    for (const kind of kinds) {
      const node = store.addNode(kind, 100, 100);
      expect(node.kind).toBe(kind);
      expect(node.serviceId).toBeTruthy();
      expect(store.getServiceOptions(kind).length).toBeGreaterThan(0);
      expect(store.getPaletteMeta(kind).kind).toBe(kind);
    }
  });

  it('propagates complete fan-in traffic through a reconverging DAG', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const a = store.addNode('app-server', 240, 40);
    const b = store.addNode('app-server', 240, 180);
    const c = store.addNode('app-server', 460, 120);
    const d = store.addNode('app-server', 460, 260);
    const db = store.addNode('sql-db', 700, 120);

    store.connectNodes(client.id, a.id, 'right', 'left');
    store.connectNodes(client.id, b.id, 'right', 'left');
    store.connectNodes(a.id, c.id, 'right', 'left');
    store.connectNodes(b.id, d.id, 'right', 'left');
    store.connectNodes(d.id, c.id, 'right', 'left');
    store.connectNodes(c.id, db.id, 'right', 'left');
    store.setCustomRps(1000);

    const telem = store.telemetry();
    expect(telem.nodeMetrics[c.id].incomingRps).toBe(1000);
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(1000);
  });

  it('does not absorb CDN traffic when the cache hit ratio is zero', () => {
    store.clearCanvas();
    const cdn = store.addNode('cdn', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    store.connectNodes(cdn.id, app.id, 'right', 'left');
    store.updateNode(cdn.id, { cacheHitRatio: 0 });
    store.setCustomRps(1000);

    expect(store.telemetry().nodeMetrics[app.id].incomingRps).toBe(1000);

    store.updateNode(cdn.id, { cacheHitRatio: 80 });
    expect(store.telemetry().nodeMetrics[app.id].incomingRps).toBe(200);
  });

  it('applies nonlinear queueing latency as utilization approaches capacity', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    store.connectNodes(client.id, app.id, 'right', 'left');
    store.updateNode(app.id, { replicas: 1, capacityPerReplica: 1000 });

    store.setCustomRps(500);
    const lowLoadLatency = store.telemetry().nodeMetrics[app.id].estimatedLatencyMs;
    store.setCustomRps(900);
    const highLoadLatency = store.telemetry().nodeMetrics[app.id].estimatedLatencyMs;

    expect(highLoadLatency).toBeGreaterThan(lowLoadLatency * 3);
  });

  it('treats a vector database as storage with a read-heavy split', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    const vector = store.addNode('vector-db', 640, 100);
    store.connectNodes(client.id, app.id, 'right', 'left');
    store.connectNodes(app.id, vector.id, 'right', 'left');
    store.setCustomRps(1000);

    const metric = store.telemetry().nodeMetrics[vector.id];
    expect(metric.incomingRps).toBe(1000);
    expect(metric.readRps).toBe(950);
    expect(metric.writeRps).toBe(50);
  });

  it('reports read and write RPS split from node read percentage', () => {
    const redis = store.nodes().find((node) => node.kind === 'redis');
    expect(redis).toBeTruthy();
    store.updateNode(redis!.id, { readPercent: 80 });

    const metric = store.telemetry().nodeMetrics[redis!.id];
    expect(metric.readRps).toBe(Math.round(metric.incomingRps * 0.8));
    expect(metric.writeRps).toBe(metric.incomingRps - metric.readRps!);
  });

  it('traces a single request through the architecture and steps through hops', () => {
    store.startRequestTrace();
    const trace = store.requestTrace();

    expect(trace).toBeTruthy();
    expect(trace!.hops.length).toBeGreaterThan(1);
    expect(trace!.totalLatencyMs).toBeGreaterThan(0);
    expect(store.isNodeInRequestTrace(trace!.hops[0].nodeId)).toBe(true);

    store.setRequestTraceStep(1);
    expect(store.requestTraceStep()).toBe(1);
    expect(store.requestTracePlaying()).toBe(false);

    store.stopRequestTrace();
    expect(store.requestTrace()).toBeNull();
    expect(store.requestTraceOpen()).toBe(false);
  });

  it('lets a traced request follow a forced cache-hit or cache-miss branch', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const cdn = store.addNode('cdn', 320, 100);
    const cache = store.addNode('redis', 620, 40);
    const app = store.addNode('app-server', 620, 180);

    store.connectNodes(client.id, cdn.id, 'right', 'left');
    const hitEdge = store.connectNodes(cdn.id, cache.id, 'right', 'left');
    const missEdge = store.connectNodes(cdn.id, app.id, 'right', 'left');
    store.setEdgeCondition(hitEdge!.id, 'cache-hit');
    store.setEdgeCondition(missEdge!.id, 'cache-miss');

    store.startRequestTrace();
    store.setRequestTraceStep(1);
    expect(store.requestTraceCurrentHop()?.nodeId).toBe(cdn.id);
    expect(store.requestTraceBranchOptions().length).toBe(2);

    store.setRequestTraceBranch(missEdge!.id);
    const trace = store.requestTrace()!;
    expect(trace.hops.some((hop) => hop.nodeId === app.id)).toBe(true);
    expect(trace.hops.some((hop) => hop.nodeId === cache.id)).toBe(false);
    expect(
      store.requestTraceBranchOptions().find((option) => option.edgeId === missEdge!.id)?.forced,
    ).toBe(true);
  });

  it('does not open the trace panel when the canvas has no request path', () => {
    store.clearCanvas();
    store.startRequestTrace();

    expect(store.requestTrace()?.hops.length).toBe(0);
    expect(store.requestTraceOpen()).toBe(false);
  });

  it('keeps independent workspaces across multiple sessions', () => {
    const first = store.activeSession()!;
    expect(store.sessionCount()).toBe(1);

    const second = store.createSession('Project B');
    expect(store.sessionCount()).toBe(2);
    expect(store.activeSessionId()).toBe(second.id);
    expect(store.nodes().length).toBe(0);

    store.addNode('app-server', 180, 120);
    store.addNode('redis', 480, 120);
    expect(store.nodes().length).toBe(2);

    store.switchSession(first.id);
    expect(store.activeSessionId()).toBe(first.id);
    expect(store.nodes().length).toBe(7);

    store.switchSession(second.id);
    expect(store.nodes().length).toBe(2);
  });

  it('renames, duplicates, and deletes sessions without losing the active workspace', () => {
    const first = store.activeSession()!;
    store.renameSession(first.id, 'Checkout Revamp');
    expect(store.activeSession()?.name).toBe('Checkout Revamp');

    const copy = store.duplicateSession(first.id);
    expect(copy?.name).toBe('Checkout Revamp Copy');
    expect(store.sessionCount()).toBe(2);
    expect(store.nodes().length).toBe(7);

    store.deleteSession(first.id);
    expect(store.sessionCount()).toBe(1);
    expect(store.activeSessionId()).toBe(copy!.id);

    store.deleteSession(copy!.id);
    expect(store.sessionCount()).toBe(1);
    expect(store.nodes().length).toBe(0);
  });

  it('supports API and entity design CRUD with relation cleanup', () => {
    const endpoint = store.addApiEndpoint();
    store.updateApiEndpoint(endpoint.id, {
      method: 'POST',
      path: '/v1/test-endpoint',
      name: 'Test endpoint',
    });
    const updatedEndpoint = store.apiEndpoints().find((item) => item.id === endpoint.id)!;
    expect(updatedEndpoint.method).toBe('POST');
    expect(updatedEndpoint.path).toBe('/v1/test-endpoint');

    const entity = store.addDataEntity();
    const field = store.addEntityField(entity.id)!;
    store.updateEntityField(entity.id, field.id, {
      name: 'id',
      type: 'uuid',
      isPrimaryKey: true,
    });
    const target = store.dataEntities().find((item) => item.id !== entity.id)!;
    const relation = store.addEntityRelation(entity.id, target.id)!;

    const updatedEntity = store.dataEntities().find((item) => item.id === entity.id)!;
    expect(updatedEntity.fields.find((item) => item.id === field.id)?.isPrimaryKey).toBe(true);
    expect(updatedEntity.relations.find((item) => item.id === relation.id)?.targetEntityId).toBe(
      target.id,
    );

    store.deleteDataEntity(target.id);
    expect(
      store
        .dataEntities()
        .find((item) => item.id === entity.id)
        ?.relations.some((item) => item.targetEntityId === target.id),
    ).toBe(false);

    store.deleteApiEndpoint(endpoint.id);
    store.deleteDataEntity(entity.id);
    expect(store.apiEndpoints().some((item) => item.id === endpoint.id)).toBe(false);
    expect(store.dataEntities().some((item) => item.id === entity.id)).toBe(false);
  });

  it('preserves API and entity designs through project export and import', () => {
    const endpoint = store.addApiEndpoint();
    store.updateApiEndpoint(endpoint.id, { path: '/v1/persisted' });
    const entity = store.addDataEntity();

    const json = store.exportProjectJson();
    store.deleteApiEndpoint(endpoint.id);
    store.deleteDataEntity(entity.id);
    expect(store.apiEndpoints().some((item) => item.id === endpoint.id)).toBe(false);
    expect(store.dataEntities().some((item) => item.id === entity.id)).toBe(false);

    expect(store.importProjectJson(json)).toBe(true);
    expect(store.apiEndpoints().find((item) => item.id === endpoint.id)?.path).toBe(
      '/v1/persisted',
    );
    expect(store.dataEntities().some((item) => item.id === entity.id)).toBe(true);
  });

  it('renders API and entity sections in backend markdown and branded reports', () => {
    const markdown = store.buildBackendDesignMarkdown();
    expect(markdown).toContain('# API & Data Design');
    expect(markdown).toContain('## APIs (3)');
    expect(markdown).toContain('POST /v1/bookings');
    expect(markdown).toContain('## Entities (4)');
    expect(markdown).toContain('### Booking');

    const svg = buildAnimatedSvg(
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.theme(),
      store.branding(),
    );
    const html = buildBrandedReportHtml(
      svg,
      store.branding(),
      store.nodes(),
      store.edges(),
      store.telemetry(),
      store.capacityEstimates(),
      store.costBreakdown(),
      store.roundChecklist(),
      store.apiEndpoints(),
      store.dataEntities(),
    );
    expect(html).toContain('API Contracts (3)');
    expect(html).toContain('/v1/bookings');
    expect(html).toContain('Data Entities (4)');
    expect(html).toContain('<strong>Booking</strong>');
  });

  it('amplifies traffic with >100% node flow percentages up to 2000% and per-edge multipliers', () => {
    store.clearCanvas();
    const client = store.addNode('client', 40, 100);
    const app = store.addNode('app-server', 340, 100);
    const db = store.addNode('sql-db', 640, 60);
    const queue = store.addNode('message-queue', 640, 200);

    store.connectNodes(client.id, app.id, 'right', 'left');
    const dbEdge = store.connectNodes(app.id, db.id, 'right', 'left')!;
    const queueEdge = store.connectNodes(app.id, queue.id, 'right', 'left')!;

    store.setCustomRps(100);
    store.updateNode(app.id, { asyncPercent: 100, storagePercent: 100 });
    store.setEdgeMultiplier(dbEdge.id, 2);

    let telem = store.telemetry();
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(200);
    expect(telem.nodeMetrics[queue.id].incomingRps).toBe(100);

    // 2000% forwarded from node (20x) + 2x on DB edge = 4000 req/s to DB, 2000 to Queue
    store.updateNodeFlowField(app.id, 'forwardPercent', 2000);
    telem = store.telemetry();
    expect(telem.nodeMetrics[db.id].incomingRps).toBe(4000);
    expect(telem.nodeMetrics[queue.id].incomingRps).toBe(2000);

    store.setEdgeMultiplier(queueEdge.id, 3);
    telem = store.telemetry();
    expect(telem.nodeMetrics[queue.id].incomingRps).toBe(6000);

    store.startRequestTrace();
    const asyncTrace = store.requestTrace()!;
    expect(asyncTrace.hops.some((hop) => hop.branch.includes('3× calls'))).toBe(true);

    store.setRequestTraceStep(1);
    store.setRequestTraceBranch(dbEdge.id);
    const dbTrace = store.requestTrace()!;
    expect(dbTrace.hops.some((hop) => hop.branch.includes('2× calls'))).toBe(true);
  });

  it('imports BOM-prefixed JSON, share links, and multi-session exports reliably', () => {
    const exportedJson = store.exportProjectJson();
    const shareUrl = store.buildShareUrl();

    store.clearCanvas();
    expect(store.nodes().length).toBe(0);

    // UTF-8 BOM-prefixed JSON without optional fields
    expect(store.importProjectJson(`\uFEFF${exportedJson}`)).toBe(true);
    expect(store.nodes().length).toBeGreaterThan(0);

    // Full share URL string import
    store.clearCanvas();
    expect(store.importProjectJson(shareUrl)).toBe(true);
    expect(store.nodes().length).toBeGreaterThan(0);

    // Multi-session v2 bundle import
    const bundle = JSON.stringify({
      version: 2,
      activeSessionId: store.activeSessionId(),
      sessions: store.sessions(),
    });
    store.clearCanvas();
    expect(store.importProjectJson(bundle)).toBe(true);
    expect(store.nodes().length).toBeGreaterThan(0);

    // Invalid payload fails cleanly
    expect(store.importProjectJson('not valid json')).toBe(false);
  });

  it('computes load sweep curves and records live telemetry history samples', () => {
    const curve = store.loadSweepCurve();
    expect(curve.length).toBeGreaterThan(5);
    expect(curve[0].rps).toBe(500);
    expect(curve[curve.length - 1].rps).toBe(35000);

    const lowLoad = curve[0];
    const highLoad = curve[curve.length - 1];
    expect(highLoad.rps).toBeGreaterThan(lowLoad.rps);
    expect(highLoad.p95LatencyMs).toBeGreaterThanOrEqual(lowLoad.p95LatencyMs);

    store.clearTelemetryHistory();
    store.setCustomRps(15000);
    const history = store.telemetryHistory();
    expect(history.length).toBeGreaterThan(0);
    expect(history[history.length - 1].targetRps).toBe(15000);

    // Uncapped high RPS scales cleanly without 50k cap and expands sweep curve beyond 35k
    store.setCustomRps(250000);
    expect(store.targetRps()).toBe(250000);
    const highCurve = store.loadSweepCurve();
    expect(highCurve[highCurve.length - 1].rps).toBeGreaterThanOrEqual(250000);

    // Mega-scale 1.5M RPS + >64 replicas + compact formatting handle millions cleanly
    store.setCustomRps(1500000);
    expect(store.targetRps()).toBe(1500000);
    expect(formatCompactRps(store.targetRps())).toBe('1.5M');
    store.updateNode('tb-app', { replicas: 120, capacityPerReplica: 250000 });
    const scaledApp = store.nodes().find((n) => n.id === 'tb-app')!;
    expect(scaledApp.replicas).toBe(120);
    expect(scaledApp.capacityPerReplica).toBe(250000);
  });

  it('provides component guides for all palette items and manages Learn More modal state', () => {
    for (const item of PALETTE_CATALOG) {
      const guide = NODE_GUIDES[item.kind];
      expect(guide).toBeDefined();
      expect(guide.whatItDoes.trim().length).toBeGreaterThan(10);
      expect(guide.whenToUse.length).toBeGreaterThanOrEqual(2);
      expect(guide.scalingAndBottlenecks.length).toBeGreaterThanOrEqual(2);
      expect(guide.tradeOffs.length).toBeGreaterThanOrEqual(2);
    }

    expect(store.learnMoreKind()).toBeNull();
    store.openLearnMore('redis', 'tb-redis');
    expect(store.learnMoreKind()).toBe('redis');
    expect(store.learnMoreNodeId()).toBe('tb-redis');

    store.openGlossary();
    expect(store.learnMoreTab()).toBe('glossary');
    expect(store.learnMoreKind()).not.toBeNull();
    expect(GLOSSARY_TERMS.length).toBeGreaterThanOrEqual(15);

    store.setLearnMoreTab('components');
    expect(store.learnMoreTab()).toBe('components');

    store.closeLearnMore();
    expect(store.learnMoreKind()).toBeNull();
    expect(store.learnMoreNodeId()).toBeNull();
  });

  it('supports chaos node latency injection, edge cut partitioning, and full chaos reset', () => {
    const baseline = store.telemetry();
    const firstEdge = store.edges()[0];
    expect(firstEdge).toBeDefined();

    // Inject +300ms latency on App Server
    store.setNodeInjectedLatency('tb-app', 300);
    const slowed = store.telemetry();
    expect(store.activeChaosCount()).toBe(1);
    expect(slowed.nodeMetrics['tb-app'].estimatedLatencyMs).toBeGreaterThan(
      baseline.nodeMetrics['tb-app'].estimatedLatencyMs + 200,
    );
    expect(slowed.nodeMetrics['tb-app'].maxCapacityRps).toBeLessThan(
      baseline.nodeMetrics['tb-app'].maxCapacityRps,
    );

    // Cut the primary ingress edge
    store.toggleEdgeCut(firstEdge.id);
    const afterCut = store.telemetry();
    expect(store.activeChaosCount()).toBe(2);
    expect(afterCut.edgeMetrics[firstEdge.id].status).toBe('broken');
    expect(afterCut.edgeMetrics[firstEdge.id].rps).toBe(0);

    // Reset all chaos restores clean baseline
    store.resetAllChaos();
    expect(store.activeChaosCount()).toBe(0);
    const recovered = store.telemetry();
    expect(recovered.edgeMetrics[firstEdge.id].rps).toBe(baseline.edgeMetrics[firstEdge.id].rps);
    expect(recovered.nodeMetrics['tb-app'].maxCapacityRps).toBe(
      baseline.nodeMetrics['tb-app'].maxCapacityRps,
    );
  });

  it('supports multi-select batch duplicate/align/delete and Architectural Zone frames', () => {
    const startNodes = store.nodes().length;
    const startEdges = store.edges().length;

    store.setNodeSelection(['tb-lb', 'tb-app']);
    expect(store.selectedNodes().length).toBe(2);

    const wrapped = store.wrapSelectionInZone('Core Tier', 'teal');
    expect(wrapped).toBeTruthy();
    expect(store.zones().length).toBe(1);
    expect(store.selectedZoneId()).toBe(wrapped!.id);

    // Export & re-import preserves zones cleanly
    const json = store.exportProjectJson();
    store.clearCanvas();
    expect(store.zones().length).toBe(0);
    expect(store.importProjectJson(json)).toBe(true);
    expect(store.zones().length).toBe(1);
    expect(store.zones()[0].label).toBe('Core Tier');

    // Group duplicate clones both selected nodes and internal connecting edge
    store.setNodeSelection(['tb-lb', 'tb-app']);
    const clones = store.duplicateNodes(['tb-lb', 'tb-app']);
    expect(clones.length).toBe(2);
    expect(store.nodes().length).toBe(startNodes + 2);
    expect(store.edges().length).toBe(startEdges + 1);

    // Alignment sets shared X coordinate cleanly
    store.alignSelectedNodes('left');
    const aligned = store.selectedNodes();
    expect(aligned[0].x).toBe(aligned[1].x);

    // Batch remove cleans up both cloned nodes
    store.removeNodes(clones.map((c) => c.id));
    expect(store.nodes().length).toBe(startNodes);
    expect(store.edges().length).toBe(startEdges);
  });
});
