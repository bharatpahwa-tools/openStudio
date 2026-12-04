import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  ArchEdge,
  ArchNode,
  EdgeCondition,
  EdgeTelemetry,
  LoadProfile,
  NodeKind,
  NodeTelemetry,
  PortSide,
  edgeConditionLabel,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';
import { formatCompactRps } from '../../utils/format.utils';
import { ServiceIconComponent } from '../service-icon/service-icon.component';

interface NodeDragSession {
  nodeId: string;
  pointerId: number;
  offsetX: number;
  offsetY: number;
  handleEl: HTMLElement;
}

interface WireDraft {
  sourceId: string;
  sourcePort: PortSide;
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  snappedTargetId: string | null;
  snappedTargetPort: PortSide | null;
  hasMoved: boolean;
}

interface RenderedEdge {
  edge: ArchEdge;
  path: string;
  offsetPath: string;
  labelX: number;
  labelY: number;
  telemetry: EdgeTelemetry;
  packetDurationSec: number;
}

const NODE_WIDTH = 276;
const NODE_HEIGHT = 116;
const STAGE_WIDTH = 1760;
const STAGE_HEIGHT = 900;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.0;
const PORT_SIDES: PortSide[] = ['top', 'right', 'bottom', 'left'];

@Component({
  selector: 'app-design-canvas',
  standalone: true,
  imports: [ServiceIconComponent],
  templateUrl: './design-canvas.component.html',
  styleUrl: './design-canvas.component.css',
})
export class DesignCanvasComponent {
  protected readonly store = inject(StudioStore);
  protected readonly Math = Math;
  protected readonly MIN_ZOOM = MIN_ZOOM;
  protected readonly MAX_ZOOM = MAX_ZOOM;
  protected readonly portSides = PORT_SIDES;
  private readonly canvasSurface = viewChild<ElementRef<HTMLElement>>('canvasSurface');
  private readonly destroyRef = inject(DestroyRef);
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    afterNextRender(() => {
      this.onSurfaceScroll();
      const surface = this.canvasSurface()?.nativeElement;
      if (!surface || typeof ResizeObserver === 'undefined') return;
      this.resizeObserver = new ResizeObserver(() => this.onSurfaceScroll());
      this.resizeObserver.observe(surface);
      this.destroyRef.onDestroy(() => this.resizeObserver?.disconnect());
    });
  }

  protected readonly loadProfiles: { id: LoadProfile; label: string }[] = [
    { id: 'normal', label: 'Normal' },
    { id: 'peak', label: 'Peak' },
    { id: 'flash-sale', label: 'Spike' },
  ];

  private nodeDragSession: NodeDragSession | null = null;
  private panSession: {
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null = null;
  protected readonly NODE_WIDTH = NODE_WIDTH;
  protected readonly NODE_HEIGHT = NODE_HEIGHT;
  protected readonly conditionLabel = (condition?: EdgeCondition): string =>
    edgeConditionLabel(condition);
  protected readonly draggingNodeId = signal<string | null>(null);
  protected readonly hoveredNodeId = signal<string | null>(null);
  protected readonly wireDraft = signal<WireDraft | null>(null);
  protected readonly hoveredConnectedNodeIds = computed(() => {
    const targetId = this.hoveredNodeId();
    const set = new Set<string>();
    if (!targetId) return set;
    for (const edge of this.store.edges()) {
      if (edge.sourceId === targetId) set.add(edge.targetId);
      if (edge.targetId === targetId) set.add(edge.sourceId);
    }
    return set;
  });
  protected readonly zoom = signal<number>(1);
  protected readonly spliceEdgeId = signal<string | null>(null);
  protected readonly isSpaceHeld = signal<boolean>(false);
  protected readonly isPanning = signal<boolean>(false);
  private readonly scrollTick = signal<{ left: number; top: number; w: number; h: number }>({
    left: 0,
    top: 0,
    w: 960,
    h: 560,
  });

  private readonly traceFocusEffect = effect(() => {
    const isOpen = this.store.requestTraceOpen();
    const trace = this.store.requestTrace();
    const step = this.store.requestTraceStep();
    if (!isOpen || !trace) return;

    const hop = trace.hops[step];
    if (!hop) return;
    const node = this.store.nodes().find((item) => item.id === hop.nodeId);
    if (!node) return;

    const focus = () => this.centerNodeInCanvas(node);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(focus);
    } else {
      queueMicrotask(focus);
    }
  });

  protected readonly spliceOptions: { kind: NodeKind; label: string }[] = [
    { kind: 'rate-limiter', label: 'Rate Limiter' },
    { kind: 'api-gateway', label: 'API Gateway' },
    { kind: 'load-balancer', label: 'Load Balancer' },
    { kind: 'redis', label: 'Redis Cache' },
    { kind: 'message-queue', label: 'Message Queue' },
  ];

  protected readonly stageWidth = computed(() => {
    const nodesRight = this.store
      .nodes()
      .reduce((max, node) => Math.max(max, node.x + NODE_WIDTH), 0);
    const viewportWidth = this.scrollTick().w / Math.max(0.1, this.zoom());
    return Math.ceil(Math.max(STAGE_WIDTH, nodesRight + 1200, viewportWidth + 600));
  });

  protected readonly stageHeight = computed(() => {
    const nodesBottom = this.store
      .nodes()
      .reduce((max, node) => Math.max(max, node.y + NODE_HEIGHT), 0);
    const viewportHeight = this.scrollTick().h / Math.max(0.1, this.zoom());
    return Math.ceil(Math.max(STAGE_HEIGHT, nodesBottom + 900, viewportHeight + 500));
  });

  protected readonly stageGridStyle = computed(() => {
    const gridSize = 24 / this.zoom();
    const dotSize = 1.2 / this.zoom();
    return {
      backgroundImage: `radial-gradient(var(--canvas-dot) ${dotSize}px, transparent ${dotSize}px)`,
      backgroundSize: `${gridSize}px ${gridSize}px`,
    };
  });

  protected readonly viewportBox = computed(() => {
    const s = this.scrollTick();
    const scale = this.zoom();
    return {
      x: Math.max(0, Math.round(s.left / scale)),
      y: Math.max(0, Math.round(s.top / scale)),
      w: Math.min(this.stageWidth(), Math.max(120, Math.round(s.w / scale))),
      h: Math.min(this.stageHeight(), Math.max(80, Math.round(s.h / scale))),
    };
  });

  protected readonly renderedEdges = computed<RenderedEdge[]>(() => {
    const nodeMap = new Map(this.store.nodes().map((n) => [n.id, n]));
    const edgeMetrics = this.store.telemetry().edgeMetrics;
    const result: RenderedEdge[] = [];

    for (const edge of this.store.edges()) {
      const source = nodeMap.get(edge.sourceId);
      const target = nodeMap.get(edge.targetId);
      if (!source || !target) continue;

      const geom = this.computeEdgeGeometry(source, target, edge.sourcePort, edge.targetPort);
      const telem: EdgeTelemetry = edgeMetrics[edge.id] ?? {
        edgeId: edge.id,
        rps: 0,
        status: 'idle',
      };

      const packetDurationSec =
        telem.rps > 0
          ? Number(Math.max(0.75, Math.min(2.4, 2.5 - telem.rps / 9000)).toFixed(2))
          : 2.0;

      result.push({
        edge,
        path: geom.path,
        offsetPath: `path('${geom.path}')`,
        labelX: geom.labelX,
        labelY: geom.labelY,
        telemetry: telem,
        packetDurationSec,
      });
    }

    return result;
  });

  protected readonly previewWirePath = computed<string | null>(() => {
    const draft = this.wireDraft();
    if (!draft) return null;

    let endX = draft.currentX;
    let endY = draft.currentY;
    const targetPort = draft.snappedTargetPort;

    if (draft.snappedTargetId && targetPort) {
      const targetNode = this.store.nodes().find((n) => n.id === draft.snappedTargetId);
      if (targetNode) {
        const pt = this.getPortCoords(targetNode, targetPort);
        endX = pt.x;
        endY = pt.y;
      }
    }

    return this.buildBezierPath(
      draft.startX,
      draft.startY,
      endX,
      endY,
      draft.sourcePort,
      targetPort ?? this.oppositePort(draft.sourcePort),
    );
  });

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.wireDraft()) {
        this.wireDraft.set(null);
        return;
      }
      if (this.spliceEdgeId()) {
        this.spliceEdgeId.set(null);
        return;
      }
    }

    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return;
    }

    if (event.code === 'Space' && !event.repeat) {
      this.isSpaceHeld.set(true);
    }

    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) {
        this.store.redo();
      } else {
        this.store.undo();
      }
      return;
    }
    if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      this.store.redo();
      return;
    }
    if (mod && event.key.toLowerCase() === 'd') {
      const selNode = this.store.selectedNodeId();
      if (selNode) {
        event.preventDefault();
        this.store.duplicateNode(selNode);
      }
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const selNode = this.store.selectedNodeId();
      const selEdge = this.store.selectedEdgeId();
      if (selNode) {
        event.preventDefault();
        this.store.removeNode(selNode);
      } else if (selEdge) {
        event.preventDefault();
        this.store.removeEdge(selEdge);
      }
      return;
    }

    if (mod && (event.key === '=' || event.key === '+')) {
      event.preventDefault();
      this.adjustZoom(0.15);
    } else if (mod && event.key === '-') {
      event.preventDefault();
      this.adjustZoom(-0.15);
    } else if (mod && event.key === '0') {
      event.preventDefault();
      this.resetZoom();
    }
  }

  @HostListener('document:keyup', ['$event'])
  onDocumentKeyUp(event: KeyboardEvent): void {
    if (event.code === 'Space') {
      this.isSpaceHeld.set(false);
    }
  }

  protected getNodeMetric(nodeId: string): NodeTelemetry {
    return (
      this.store.telemetry().nodeMetrics[nodeId] ?? {
        nodeId,
        incomingRps: 0,
        handledRps: 0,
        droppedRps: 0,
        maxCapacityRps: 1000,
        utilizationPct: 0,
        estimatedLatencyMs: 0,
        status: 'healthy',
        isSpof: false,
      }
    );
  }

  protected getMarkerUrl(status: EdgeTelemetry['status']): string {
    if (status === 'congested' || status === 'broken') return 'url(#arrow-congested)';
    if (status === 'heavy') return 'url(#arrow-heavy)';
    if (status === 'flowing') return 'url(#arrow-flowing)';
    return 'url(#arrow-idle)';
  }

  protected formatCompactRps(rps: number): string {
    return formatCompactRps(rps);
  }

  protected adjustZoom(delta: number): void {
    this.setZoom(this.zoom() + delta);
  }

  protected resetZoom(): void {
    this.zoom.set(1);
  }

  protected formatAndFit(): void {
    this.store.autoLayoutCanvas();
    this.fitToView();
  }

  protected fitToView(): void {
    const surface = this.canvasSurface()?.nativeElement;
    const nodes = this.store.nodes();
    if (!surface || nodes.length === 0) {
      this.zoom.set(1);
      return;
    }

    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
    const maxY = Math.max(...nodes.map((n) => n.y + NODE_HEIGHT));

    const padding = 64;
    const contentW = Math.max(200, maxX - minX + padding * 2);
    const contentH = Math.max(200, maxY - minY + padding * 2);

    const scaleX = surface.clientWidth / contentW;
    const scaleY = surface.clientHeight / contentH;
    const nextZoom = Number(Math.max(MIN_ZOOM, Math.min(1.2, Math.min(scaleX, scaleY))).toFixed(2));
    this.zoom.set(nextZoom);

    queueMicrotask(() => {
      surface.scrollLeft = Math.max(0, (minX - padding) * nextZoom);
      surface.scrollTop = Math.max(0, (minY - padding) * nextZoom);
    });
  }

  private centerNodeInCanvas(node: ArchNode): void {
    const surface = this.canvasSurface()?.nativeElement;
    if (!surface) return;

    const scale = this.zoom();
    const maxLeft = Math.max(0, this.stageWidth() * scale - surface.clientWidth);
    const maxTop = Math.max(0, this.stageHeight() * scale - surface.clientHeight);
    const targetLeft = (node.x + NODE_WIDTH / 2) * scale - surface.clientWidth / 2;
    const targetTop = (node.y + NODE_HEIGHT / 2) * scale - surface.clientHeight / 2;

    surface.scrollLeft = Math.max(0, Math.min(maxLeft, targetLeft));
    surface.scrollTop = Math.max(0, Math.min(maxTop, targetTop));
  }

  protected onCanvasWheel(event: WheelEvent): void {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();

    const surface = this.canvasSurface()?.nativeElement;
    const prevZoom = this.zoom();
    const step = event.deltaY < 0 ? 0.1 : -0.1;
    const nextZoom = this.clampZoom(prevZoom + step);
    if (nextZoom === prevZoom) return;

    if (surface) {
      const rect = surface.getBoundingClientRect();
      const pointerOffsetX = event.clientX - rect.left;
      const pointerOffsetY = event.clientY - rect.top;
      const stageX = (pointerOffsetX + surface.scrollLeft) / prevZoom;
      const stageY = (pointerOffsetY + surface.scrollTop) / prevZoom;

      this.zoom.set(nextZoom);
      queueMicrotask(() => {
        surface.scrollLeft = Math.max(0, stageX * nextZoom - pointerOffsetX);
        surface.scrollTop = Math.max(0, stageY * nextZoom - pointerOffsetY);
      });
    } else {
      this.zoom.set(nextZoom);
    }
  }

  private setZoom(value: number): void {
    this.zoom.set(this.clampZoom(value));
  }

  private clampZoom(value: number): number {
    return Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value)).toFixed(2));
  }

  protected onRpsSliderInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.store.setCustomRps(val);
  }

  protected onCanvasClick(event: MouseEvent): void {
    this.spliceEdgeId.set(null);
    const surface = this.canvasSurface()?.nativeElement;
    if (
      event.target === surface ||
      (event.target as HTMLElement)?.classList.contains('canvas-stage')
    ) {
      this.store.clearSelection();
      this.wireDraft.set(null);
    }
  }

  protected onSurfaceScroll(): void {
    const surface = this.canvasSurface()?.nativeElement;
    if (!surface) return;
    this.scrollTick.set({
      left: surface.scrollLeft,
      top: surface.scrollTop,
      w: surface.clientWidth || 960,
      h: surface.clientHeight || 560,
    });
  }

  protected onSurfacePointerDown(event: PointerEvent): void {
    const surface = this.canvasSurface()?.nativeElement;
    if (!surface) return;
    const isMiddle = event.button === 1;
    const isSpaceBg =
      this.isSpaceHeld() &&
      event.button === 0 &&
      (event.target === surface ||
        (event.target as HTMLElement)?.classList.contains('canvas-stage'));

    if (!isMiddle && !isSpaceBg) return;
    event.preventDefault();
    this.panSession = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: surface.scrollLeft,
      scrollTop: surface.scrollTop,
    };
    this.isPanning.set(true);
    surface.setPointerCapture?.(event.pointerId);
  }

  protected onMinimapClick(event: MouseEvent): void {
    const surface = this.canvasSurface()?.nativeElement;
    const target = event.currentTarget as HTMLElement;
    if (!surface || !target) return;
    const rect = target.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const scale = this.zoom();
    surface.scrollLeft = Math.max(0, rx * this.stageWidth() * scale - surface.clientWidth / 2);
    surface.scrollTop = Math.max(0, ry * this.stageHeight() * scale - surface.clientHeight / 2);
    this.onSurfaceScroll();
  }

  protected onOpenSpliceMenu(event: MouseEvent, edgeId: string): void {
    event.stopPropagation();
    this.spliceEdgeId.update((curr) => (curr === edgeId ? null : edgeId));
  }

  protected onSpliceChoice(edgeId: string, kind: NodeKind): void {
    this.store.spliceNodeOnEdge(edgeId, kind);
    this.spliceEdgeId.set(null);
  }

  protected onDuplicateNode(event: MouseEvent, nodeId: string): void {
    event.stopPropagation();
    this.store.duplicateNode(nodeId);
  }

  protected onOpenLearnMore(event: MouseEvent, node: ArchNode): void {
    event.stopPropagation();
    this.hoveredNodeId.set(null);
    this.store.openLearnMore(node.kind, node.id);
  }

  protected onNodeMouseEnter(nodeId: string): void {
    if (this.draggingNodeId() || this.wireDraft()) return;
    this.hoveredNodeId.set(nodeId);
  }

  protected onNodeMouseLeave(nodeId: string): void {
    if (this.hoveredNodeId() === nodeId) {
      this.hoveredNodeId.set(null);
    }
  }

  protected onCanvasDragOver(event: DragEvent): void {
    const types = event.dataTransfer?.types;
    if (types?.includes('application/x-sysdesign-node-kind') || types?.includes('Files')) {
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
    }
  }

  protected async onCanvasDrop(event: DragEvent): Promise<void> {
    const kind = event.dataTransfer?.getData('application/x-sysdesign-node-kind') as
      | NodeKind
      | undefined;
    if (kind) {
      event.preventDefault();
      const coords = this.toStageCoords(event.clientX, event.clientY);
      this.store.addNode(kind, coords.x - NODE_WIDTH / 2, coords.y - NODE_HEIGHT / 2);
      return;
    }

    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    event.preventDefault();
    await this.store.importProjectFile(file);
  }

  protected onPortPointerDown(event: PointerEvent, node: ArchNode, port: PortSide): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    this.hoveredNodeId.set(null);

    const start = this.getPortCoords(node, port);
    this.wireDraft.set({
      sourceId: node.id,
      sourcePort: port,
      pointerId: event.pointerId,
      startX: start.x,
      startY: start.y,
      currentX: start.x,
      currentY: start.y,
      snappedTargetId: null,
      snappedTargetPort: null,
      hasMoved: false,
    });
  }

  protected onPortClick(event: MouseEvent, node: ArchNode, port: PortSide): void {
    event.stopPropagation();
    const draft = this.wireDraft();
    if (draft && draft.sourceId !== node.id) {
      this.store.connectNodes(draft.sourceId, node.id, draft.sourcePort, port);
      this.wireDraft.set(null);
    }
  }

  protected onSurfacePointerMove(event: PointerEvent): void {
    if (this.panSession && this.panSession.pointerId === event.pointerId) {
      const surface = this.canvasSurface()?.nativeElement;
      if (surface) {
        surface.scrollLeft = Math.max(
          0,
          this.panSession.scrollLeft - (event.clientX - this.panSession.startX),
        );
        surface.scrollTop = Math.max(
          0,
          this.panSession.scrollTop - (event.clientY - this.panSession.startY),
        );
        this.onSurfaceScroll();
      }
      return;
    }

    const draft = this.wireDraft();
    if (!draft) return;

    const coords = this.toStageCoords(event.clientX, event.clientY);
    const dist = Math.hypot(coords.x - draft.startX, coords.y - draft.startY);
    const snap = this.findSnapTarget(coords.x, coords.y, draft.sourceId);

    this.wireDraft.set({
      ...draft,
      currentX: coords.x,
      currentY: coords.y,
      snappedTargetId: snap?.nodeId ?? null,
      snappedTargetPort: snap?.port ?? null,
      hasMoved: draft.hasMoved || dist > 8,
    });
  }

  protected onSurfacePointerUp(event: PointerEvent): void {
    if (this.panSession && this.panSession.pointerId === event.pointerId) {
      this.panSession = null;
      this.isPanning.set(false);
      return;
    }

    const draft = this.wireDraft();
    if (!draft) return;

    if (draft.snappedTargetId && draft.snappedTargetId !== draft.sourceId) {
      this.store.connectNodes(
        draft.sourceId,
        draft.snappedTargetId,
        draft.sourcePort,
        draft.snappedTargetPort ?? undefined,
      );
      this.wireDraft.set(null);
      return;
    }

    if (draft.hasMoved) {
      this.wireDraft.set(null);
    }
  }

  protected onNodeClick(event: MouseEvent, node: ArchNode): void {
    event.stopPropagation();
    const draft = this.wireDraft();
    if (draft && draft.sourceId !== node.id) {
      const targetPort = this.findNearestPort(node, draft.startX, draft.startY);
      this.store.connectNodes(draft.sourceId, node.id, draft.sourcePort, targetPort);
      this.wireDraft.set(null);
      return;
    }
    this.store.selectNode(node.id);
  }

  protected onToggleFailure(event: MouseEvent, nodeId: string): void {
    event.stopPropagation();
    this.store.toggleNodeFailure(nodeId);
  }

  protected onToggleEdgeCut(event: MouseEvent, edgeId: string): void {
    event.stopPropagation();
    this.spliceEdgeId.set(null);
    this.store.toggleEdgeCut(edgeId);
  }

  protected onEdgeClick(event: MouseEvent, edgeId: string): void {
    event.stopPropagation();
    this.spliceEdgeId.set(null);
    this.wireDraft.set(null);
    this.store.selectEdge(edgeId);
  }

  protected onNodePointerDown(event: PointerEvent, node: ArchNode): void {
    if (event.button !== 0 || this.isSpaceHeld()) return;
    this.hoveredNodeId.set(null);
    this.store.snapshotForUndo();
    const handleEl = event.currentTarget as HTMLElement;
    const coords = this.toStageCoords(event.clientX, event.clientY);

    this.nodeDragSession = {
      nodeId: node.id,
      pointerId: event.pointerId,
      offsetX: coords.x - node.x,
      offsetY: coords.y - node.y,
      handleEl,
    };
    this.draggingNodeId.set(node.id);
    this.store.selectNode(node.id);
    handleEl.setPointerCapture(event.pointerId);
  }

  protected onNodePointerMove(event: PointerEvent): void {
    if (!this.nodeDragSession || this.nodeDragSession.pointerId !== event.pointerId) return;
    if (!this.nodeDragSession.handleEl.hasPointerCapture(event.pointerId)) return;

    const coords = this.toStageCoords(event.clientX, event.clientY);
    this.store.moveNode(
      this.nodeDragSession.nodeId,
      coords.x - this.nodeDragSession.offsetX,
      coords.y - this.nodeDragSession.offsetY,
    );
  }

  protected onNodeLostCapture(): void {
    this.nodeDragSession = null;
    this.draggingNodeId.set(null);
  }

  protected onHandleKeyDown(event: KeyboardEvent, node: ArchNode): void {
    const step = event.shiftKey ? 40 : 16;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        this.store.moveNode(node.id, node.x - step, node.y);
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.store.moveNode(node.id, node.x + step, node.y);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.store.moveNode(node.id, node.x, node.y - step);
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.store.moveNode(node.id, node.x, node.y + step);
        break;
    }
  }

  private toStageCoords(clientX: number, clientY: number): { x: number; y: number } {
    const surface = this.canvasSurface()?.nativeElement;
    if (!surface) return { x: clientX, y: clientY };
    const rect = surface.getBoundingClientRect();
    const scale = this.zoom();
    return {
      x: (clientX - rect.left + surface.scrollLeft) / scale,
      y: (clientY - rect.top + surface.scrollTop) / scale,
    };
  }

  private getPortCoords(node: ArchNode, port: PortSide): { x: number; y: number } {
    switch (port) {
      case 'top':
        return { x: node.x + NODE_WIDTH / 2, y: node.y };
      case 'right':
        return { x: node.x + NODE_WIDTH, y: node.y + NODE_HEIGHT / 2 };
      case 'bottom':
        return { x: node.x + NODE_WIDTH / 2, y: node.y + NODE_HEIGHT };
      case 'left':
        return { x: node.x, y: node.y + NODE_HEIGHT / 2 };
    }
  }

  private findSnapTarget(
    x: number,
    y: number,
    excludeNodeId: string,
  ): { nodeId: string; port: PortSide } | null {
    const margin = 16;
    for (const node of this.store.nodes()) {
      if (node.id === excludeNodeId) continue;
      if (
        x >= node.x - margin &&
        x <= node.x + NODE_WIDTH + margin &&
        y >= node.y - margin &&
        y <= node.y + NODE_HEIGHT + margin
      ) {
        return {
          nodeId: node.id,
          port: this.findNearestPort(node, x, y),
        };
      }
    }
    return null;
  }

  private findNearestPort(node: ArchNode, x: number, y: number): PortSide {
    let bestPort: PortSide = 'left';
    let bestDist = Infinity;
    for (const port of PORT_SIDES) {
      const pt = this.getPortCoords(node, port);
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestPort = port;
      }
    }
    return bestPort;
  }

  private computeEdgeGeometry(
    source: ArchNode,
    target: ArchNode,
    explicitSourcePort?: PortSide,
    explicitTargetPort?: PortSide,
  ): { path: string; labelX: number; labelY: number } {
    const dx = target.x + NODE_WIDTH / 2 - (source.x + NODE_WIDTH / 2);
    const dy = target.y + NODE_HEIGHT / 2 - (source.y + NODE_HEIGHT / 2);

    const sPort: PortSide =
      explicitSourcePort ??
      (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top');

    const tPort: PortSide =
      explicitTargetPort ??
      (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom');

    const p1 = this.getPortCoords(source, sPort);
    const p2 = this.getPortCoords(target, tPort);

    return {
      path: this.buildBezierPath(p1.x, p1.y, p2.x, p2.y, sPort, tPort),
      labelX: (p1.x + p2.x) / 2,
      labelY: (p1.y + p2.y) / 2,
    };
  }

  private buildBezierPath(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    sPort: PortSide,
    tPort: PortSide,
  ): string {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const offset = Math.max(42, Math.min(130, dist * 0.42));

    const c1 = this.offsetControlPoint(x1, y1, sPort, offset);
    const c2 = this.offsetControlPoint(x2, y2, tPort, offset);

    return `M ${x1} ${y1} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${x2} ${y2}`;
  }

  private offsetControlPoint(
    x: number,
    y: number,
    port: PortSide,
    offset: number,
  ): { x: number; y: number } {
    switch (port) {
      case 'top':
        return { x, y: y - offset };
      case 'right':
        return { x: x + offset, y };
      case 'bottom':
        return { x, y: y + offset };
      case 'left':
        return { x: x - offset, y };
    }
  }

  private oppositePort(port: PortSide): PortSide {
    switch (port) {
      case 'top':
        return 'bottom';
      case 'right':
        return 'left';
      case 'bottom':
        return 'top';
      case 'left':
        return 'right';
    }
  }
}
