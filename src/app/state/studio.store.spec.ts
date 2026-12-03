import { TestBed } from '@angular/core/testing';
import {
  buildAnimatedSvg,
  buildBrandedReportHtml,
  buildMermaidDiagram,
} from './export.utils';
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

    store.launchSimulator('url-shortener');
    expect(store.activeView()).toBe('studio');
    expect(store.activeScenario()).toBe('url-shortener');

    const evalResult = store.evaluateLocally();
    expect(evalResult.overallScore).toBeGreaterThan(0);

    store.goHome();
    expect(store.activeView()).toBe('landing');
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
    const overlapCountBefore = store
      .nodes()
      .filter((n) => n.x === 120 && n.y === 120).length;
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
});
