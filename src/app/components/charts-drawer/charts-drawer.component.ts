import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { EDGE_PROTOCOL_OPTIONS, LoadSweepPoint } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';
import { formatCompactRps } from '../../utils/format.utils';

interface ChartPlotPoint {
  x: number;
  yDelivered: number;
  yDropped: number;
  yLatency: number;
  yError: number;
  point: LoadSweepPoint;
}

interface NodeLoadBar {
  nodeId: string;
  label: string;
  serviceName: string;
  incomingRps: number;
  maxCapacityRps: number;
  utilizationPct: number;
  latencyMs: number;
  status: string;
  readRps?: number;
  writeRps?: number;
}

interface ProtocolShare {
  id: string;
  label: string;
  edgeCount: number;
  totalRps: number;
  pct: number;
}

const SVG_W = 460;
const SVG_H = 190;
const PAD_L = 42;
const PAD_R = 14;
const PAD_T = 16;
const PAD_B = 26;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

@Component({
  selector: 'app-charts-drawer',
  standalone: true,
  templateUrl: './charts-drawer.component.html',
  styleUrl: './charts-drawer.component.css',
})
export class ChartsDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly Math = Math;
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('chartsDialog');

  protected readonly svgW = SVG_W;
  protected readonly svgH = SVG_H;
  protected readonly padL = PAD_L;
  protected readonly padT = PAD_T;
  protected readonly plotW = PLOT_W;
  protected readonly plotH = PLOT_H;
  protected readonly plotBottom = PAD_T + PLOT_H;
  protected readonly hoveredIndex = signal<number | null>(null);

  protected readonly saturationRps = computed<number | null>(() => {
    const hit = this.store
      .loadSweepCurve()
      .find((pt) => pt.overloadedCount > 0 || pt.errorRatePct > 0);
    return hit ? hit.rps : null;
  });

  protected readonly maxCurveEndpointRps = computed(() => {
    const curve = this.store.loadSweepCurve();
    return curve[curve.length - 1]?.rps ?? 35000;
  });

  protected readonly maxSweepRps = computed(() => {
    const curve = this.store.loadSweepCurve();
    const maxVal = curve.reduce(
      (max, pt) => Math.max(max, pt.rps, pt.deliveredRps, pt.droppedRps),
      1000,
    );
    const step = maxVal >= 500000 ? 50000 : maxVal >= 100000 ? 10000 : 5000;
    return Math.ceil(maxVal / step) * step;
  });

  protected readonly maxSweepLatency = computed(() => {
    const curve = this.store.loadSweepCurve();
    const maxVal = curve.reduce((max, pt) => Math.max(max, pt.p95LatencyMs), 50);
    return Math.max(100, Math.ceil(maxVal / 50) * 50);
  });

  protected readonly plotPoints = computed<ChartPlotPoint[]>(() => {
    const curve = this.store.loadSweepCurve();
    const maxRps = Math.max(1, this.maxSweepRps());
    const maxLat = Math.max(1, this.maxSweepLatency());
    const count = Math.max(1, curve.length - 1);

    return curve.map((point, index) => {
      const x = PAD_L + (index / count) * PLOT_W;
      const yDelivered = PAD_T + PLOT_H - (Math.min(maxRps, point.deliveredRps) / maxRps) * PLOT_H;
      const yDropped = PAD_T + PLOT_H - (Math.min(maxRps, point.droppedRps) / maxRps) * PLOT_H;
      const yLatency = PAD_T + PLOT_H - (Math.min(maxLat, point.p95LatencyMs) / maxLat) * PLOT_H;
      const yError = PAD_T + PLOT_H - (Math.min(100, point.errorRatePct) / 100) * PLOT_H;
      return { x, yDelivered, yDropped, yLatency, yError, point };
    });
  });

  protected readonly deliveredLinePath = computed(() =>
    this.buildLinePath(this.plotPoints().map((p) => ({ x: p.x, y: p.yDelivered }))),
  );

  protected readonly deliveredAreaPath = computed(() =>
    this.buildAreaPath(this.plotPoints().map((p) => ({ x: p.x, y: p.yDelivered }))),
  );

  protected readonly droppedLinePath = computed(() =>
    this.buildLinePath(this.plotPoints().map((p) => ({ x: p.x, y: p.yDropped }))),
  );

  protected readonly droppedAreaPath = computed(() =>
    this.buildAreaPath(this.plotPoints().map((p) => ({ x: p.x, y: p.yDropped }))),
  );

  protected readonly latencyLinePath = computed(() =>
    this.buildLinePath(this.plotPoints().map((p) => ({ x: p.x, y: p.yLatency }))),
  );

  protected readonly latencyAreaPath = computed(() =>
    this.buildAreaPath(this.plotPoints().map((p) => ({ x: p.x, y: p.yLatency }))),
  );

  protected readonly currentTargetX = computed(() => {
    const pts = this.plotPoints();
    if (pts.length === 0) return PAD_L;
    const target = this.store.targetRps();
    if (target <= pts[0].point.rps) return pts[0].x;
    const last = pts[pts.length - 1];
    if (target >= last.point.rps) return last.x;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (target >= a.point.rps && target <= b.point.rps) {
        const span = Math.max(1, b.point.rps - a.point.rps);
        const t = (target - a.point.rps) / span;
        return a.x + t * (b.x - a.x);
      }
    }
    return PAD_L;
  });

  protected readonly inspectedPoint = computed<LoadSweepPoint | null>(() => {
    const idx = this.hoveredIndex();
    const curve = this.store.loadSweepCurve();
    if (idx === null || !curve[idx]) return null;
    return curve[idx];
  });

  protected readonly timelineSparkline = computed(() => {
    const samples = this.store.telemetryHistory();
    const maxRps = Math.max(
      1000,
      ...samples.map((s) => Math.max(s.targetRps, s.deliveredRps)),
    );
    const maxLat = Math.max(60, ...samples.map((s) => s.p95LatencyMs));
    const count = Math.max(1, samples.length - 1);

    const coords = samples.map((sample, idx) => {
      const x =
        samples.length === 1 ? PAD_L + PLOT_W * 0.5 : PAD_L + (idx / count) * PLOT_W;
      const yServed = PAD_T + PLOT_H - (sample.deliveredRps / maxRps) * PLOT_H;
      const yTarget = PAD_T + PLOT_H - (sample.targetRps / maxRps) * PLOT_H;
      const yLat = PAD_T + PLOT_H - (sample.p95LatencyMs / maxLat) * PLOT_H;
      return { x, yServed, yTarget, yLat, sample };
    });

    return {
      samples,
      maxRps,
      maxLat,
      coords,
      servedPath: this.buildLinePath(coords.map((c) => ({ x: c.x, y: c.yServed }))),
      servedArea: this.buildAreaPath(coords.map((c) => ({ x: c.x, y: c.yServed }))),
      targetPath: this.buildLinePath(coords.map((c) => ({ x: c.x, y: c.yTarget }))),
      latencyPath: this.buildLinePath(coords.map((c) => ({ x: c.x, y: c.yLat }))),
    };
  });

  protected readonly rankedNodeBars = computed<NodeLoadBar[]>(() => {
    const metrics = this.store.telemetry().nodeMetrics;
    return this.store
      .nodes()
      .map((node) => {
        const m = metrics[node.id];
        return {
          nodeId: node.id,
          label: node.label,
          serviceName: node.serviceName ?? this.store.resolveNodeService(node).name,
          incomingRps: m?.incomingRps ?? 0,
          maxCapacityRps: m?.maxCapacityRps ?? 1,
          utilizationPct: m?.utilizationPct ?? 0,
          latencyMs: m?.estimatedLatencyMs ?? 0,
          status: m?.status ?? 'healthy',
          readRps: m?.readRps,
          writeRps: m?.writeRps,
        };
      })
      .sort((a, b) => b.utilizationPct - a.utilizationPct || b.incomingRps - a.incomingRps);
  });

  protected readonly protocolMix = computed<ProtocolShare[]>(() => {
    const edgeMetrics = this.store.telemetry().edgeMetrics;
    const totals = new Map<string, { count: number; rps: number }>();
    for (const edge of this.store.edges()) {
      const rps = edgeMetrics[edge.id]?.rps ?? 0;
      const curr = totals.get(edge.protocol) ?? { count: 0, rps: 0 };
      totals.set(edge.protocol, { count: curr.count + 1, rps: curr.rps + rps });
    }
    const grandTotal = Array.from(totals.values()).reduce((sum, item) => sum + item.rps, 0);

    return EDGE_PROTOCOL_OPTIONS.map((opt) => {
      const entry = totals.get(opt.id) ?? { count: 0, rps: 0 };
      return {
        id: opt.id,
        label: opt.label,
        edgeCount: entry.count,
        totalRps: entry.rps,
        pct: grandTotal > 0 ? Math.round((entry.rps / grandTotal) * 100) : 0,
      };
    })
      .filter((item) => item.edgeCount > 0 || item.totalRps > 0)
      .sort((a, b) => b.totalRps - a.totalRps || b.edgeCount - a.edgeCount);
  });

  constructor() {
    effect(() => {
      const open = this.store.chartsDrawerOpen();
      const el = this.dialogRef()?.nativeElement;
      if (!el) return;
      if (open && !el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      } else if (!open && el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
    });
  }

  protected formatRps(val: number): string {
    return formatCompactRps(val);
  }

  protected round(val: number): number {
    return Math.round(val);
  }

  protected applyRpsPoint(rps: number): void {
    this.store.setCustomRps(rps);
  }

  protected focusNodeFromChart(nodeId: string): void {
    this.store.selectNode(nodeId);
    this.store.toggleChartsDrawer(false);
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.chartsDrawerOpen()) {
      this.store.toggleChartsDrawer(false);
    }
  }

  private buildLinePath(pts: { x: number; y: number }[]): string {
    if (pts.length === 0) return '';
    return pts
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
  }

  private buildAreaPath(pts: { x: number; y: number }[]): string {
    if (pts.length === 0) return '';
    const line = this.buildLinePath(pts);
    const base = (PAD_T + PLOT_H).toFixed(1);
    return `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${base} L ${pts[0].x.toFixed(1)} ${base} Z`;
  }
}
