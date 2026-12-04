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
  template: `
    <section
      class="canvas-shell"
      [class.dark-canvas]="store.theme() === 'dark'"
      aria-label="Architecture design and load testing canvas"
    >
      <!-- Floating Single-Row Telemetry & Load Pill -->
      @if (store.telemetryBarOpen()) {
        <div class="telemetry-bar">
          <div class="sim-controls">
            <button
              type="button"
              class="flow-toggle-btn"
              [class.running]="store.isSimulationRunning()"
              (click)="store.toggleSimulation()"
            >
              @if (store.isSimulationRunning()) {
                <span class="pulse-dot" aria-hidden="true"></span>
                <span>Pause</span>
              } @else {
                <span>Play</span>
              }
            </button>

            <button
              type="button"
              class="trace-request-btn"
              [class.active]="store.requestTraceOpen()"
              (click)="store.startRequestTrace()"
            >
              Trace Request
            </button>

            <div class="load-profiles" role="group" aria-label="Traffic load profiles">
              @for (p of loadProfiles; track p.id) {
                <button
                  type="button"
                  class="profile-chip"
                  [class.active]="store.loadProfile() === p.id"
                  (click)="store.setLoadProfile(p.id)"
                >
                  {{ p.label }}
                </button>
              }
            </div>

            <div class="rps-slider-wrap">
              <label for="rps-slider" class="slider-label">
                <strong>{{ store.targetRps().toLocaleString() }}</strong> req/s
              </label>
              <input
                id="rps-slider"
                type="range"
                min="500"
                max="35000"
                step="500"
                [value]="store.targetRps()"
                (input)="onRpsSliderInput($event)"
              />
            </div>
          </div>

          <div class="metrics-strip" aria-label="Simulated system metrics">
            <div class="metric-pill">
              <span class="m-label">Served</span>
              <span class="m-val">{{ formatCompactRps(store.telemetry().deliveredRps) }}</span>
            </div>
            <div class="metric-pill">
              <span class="m-label">P95</span>
              <span class="m-val">{{ store.telemetry().p95LatencyMs }}ms</span>
            </div>
            <div
              class="metric-pill"
              [class.warn]="
                store.telemetry().errorRatePct > 0 && store.telemetry().errorRatePct <= 5
              "
              [class.danger]="store.telemetry().errorRatePct > 5"
            >
              <span class="m-label">Err</span>
              <span class="m-val">{{ store.telemetry().errorRatePct }}%</span>
            </div>
            <button
              type="button"
              class="bar-collapse-btn"
              aria-label="Collapse telemetry bar"
              (click)="store.toggleTelemetryBar(false)"
            >
              ▴
            </button>
          </div>
        </div>
      }

      <!-- Floating Restore Pills when Sidebars or Bars are Collapsed -->
      @if (!store.leftPanelOpen()) {
        <div class="dock-overlay dock-top-left" [class.below-bar]="store.telemetryBarOpen()">
          <button
            type="button"
            class="dock-pill"
            aria-label="Expand components panel"
            (click)="store.toggleLeftPanel(true)"
          >
            Components ›
          </button>
        </div>
      }

      @if (!store.topBarOpen() || !store.telemetryBarOpen() || !store.rightPanelOpen()) {
        <div class="dock-overlay dock-top-right" [class.below-bar]="store.telemetryBarOpen()">
          @if (!store.topBarOpen()) {
            <button
              type="button"
              class="dock-pill"
              aria-label="Expand top header bar"
              (click)="store.toggleTopBar(true)"
            >
              Header ▾
            </button>
          }
          @if (!store.telemetryBarOpen()) {
            <button
              type="button"
              class="dock-pill"
              aria-label="Expand telemetry bar"
              (click)="store.toggleTelemetryBar(true)"
            >
              Telemetry ▾
            </button>
          }
          @if (!store.rightPanelOpen()) {
            <button
              type="button"
              class="dock-pill"
              aria-label="Expand inspector panel"
              (click)="store.toggleRightPanel(true)"
            >
              ‹ Inspector
              @if (store.selectedNode(); as sel) {
                <span class="dock-subtag">{{ sel.label }}</span>
              }
            </button>
          }
        </div>
      }

      <!-- Interactive Canvas Surface -->
      <div
        #canvasSurface
        class="canvas-surface"
        [class.wiring-active]="!!wireDraft()"
        [class.pan-ready]="isSpaceHeld()"
        [class.panning]="isPanning()"
        (click)="onCanvasClick($event)"
        (scroll)="onSurfaceScroll()"
        (wheel)="onCanvasWheel($event)"
        (pointerdown)="onSurfacePointerDown($event)"
        (pointermove)="onSurfacePointerMove($event)"
        (pointerup)="onSurfacePointerUp($event)"
        (dragover)="onCanvasDragOver($event)"
        (drop)="onCanvasDrop($event)"
      >
        <div
          class="canvas-zoom-bounds"
          [style.inline-size.px]="stageWidth() * zoom()"
          [style.block-size.px]="stageHeight() * zoom()"
        >
          <div
            class="canvas-stage"
            [style.inline-size.px]="stageWidth()"
            [style.block-size.px]="stageHeight()"
            [style.transform]="'scale(' + zoom() + ')'"
            [style]="stageGridStyle()"
          >
            <svg class="edges-layer" aria-hidden="true">
              <defs>
                <marker
                  id="arrow-flowing"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-flowing)" />
                </marker>
                <marker
                  id="arrow-heavy"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-heavy)" />
                </marker>
                <marker
                  id="arrow-congested"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-congested)" />
                </marker>
                <marker
                  id="arrow-idle"
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--edge-idle)" />
                </marker>
              </defs>

              @for (item of renderedEdges(); track item.edge.id) {
                <g class="edge-group">
                  <path
                    [attr.d]="item.path"
                    class="edge-hit"
                    (click)="onEdgeClick($event, item.edge.id)"
                  />
                  <path
                    [attr.d]="item.path"
                    class="edge-base"
                    [class.selected]="store.selectedEdgeId() === item.edge.id"
                    [class.trace-path]="store.isEdgeInRequestTrace(item.edge.id)"
                    [class.trace-current]="store.isCurrentTraceEdge(item.edge.id)"
                    [class.status-flowing]="item.telemetry.status === 'flowing'"
                    [class.status-heavy]="item.telemetry.status === 'heavy'"
                    [class.status-congested]="
                      item.telemetry.status === 'congested' || item.telemetry.status === 'broken'
                    "
                    [class.protocol-async]="
                      item.edge.protocol === 'async-queue' || item.edge.protocol === 'replication'
                    "
                    [attr.marker-end]="getMarkerUrl(item.telemetry.status)"
                  />

                  @if (
                    store.isSimulationRunning() &&
                    item.telemetry.rps > 0 &&
                    item.telemetry.status !== 'broken'
                  ) {
                    <path
                      [attr.d]="item.path"
                      class="edge-flow-overlay"
                      [class.status-heavy]="item.telemetry.status === 'heavy'"
                      [class.status-congested]="item.telemetry.status === 'congested'"
                      [style.animation-duration.s]="item.packetDurationSec"
                    />
                    <circle
                      r="3.25"
                      class="traffic-packet"
                      [class.heavy]="item.telemetry.status === 'heavy'"
                      [class.congested]="item.telemetry.status === 'congested'"
                      [style.offset-path]="item.offsetPath"
                      [style.animation-duration.s]="item.packetDurationSec"
                    />
                  }
                </g>
              }

              @if (previewWirePath(); as previewPath) {
                <path [attr.d]="previewPath" class="edge-preview" />
              }
            </svg>

            <!-- Edge Pills + Hover Splice Control -->
            @for (item of renderedEdges(); track item.edge.id) {
              <div
                class="edge-pill-group"
                [class.selected]="
                  store.selectedEdgeId() === item.edge.id || spliceEdgeId() === item.edge.id
                "
                [style.left.px]="item.labelX"
                [style.top.px]="item.labelY"
              >
                <button
                  type="button"
                  class="edge-label-pill"
                  [class.selected]="store.selectedEdgeId() === item.edge.id"
                  [class.congested]="
                    item.telemetry.status === 'congested' || item.telemetry.status === 'broken'
                  "
                  (click)="onEdgeClick($event, item.edge.id)"
                >
                  <span>{{ item.edge.label || 'Edge' }}</span>
                  @if (item.telemetry.status === 'broken') {
                    <span class="edge-rps broken">DOWN</span>
                  } @else if (item.telemetry.rps > 0) {
                    <span class="edge-rps">{{ formatCompactRps(item.telemetry.rps) }}</span>
                  }
                  @if (item.edge.condition && item.edge.condition !== 'always') {
                    <span class="edge-condition">{{ conditionLabel(item.edge.condition) }}</span>
                  }
                </button>
                <button
                  type="button"
                  class="edge-splice-btn"
                  aria-label="Insert node on connection"
                  title="Insert component mid-wire"
                  (click)="onOpenSpliceMenu($event, item.edge.id)"
                >
                  +
                </button>

                @if (spliceEdgeId() === item.edge.id) {
                  <div class="splice-menu" role="menu" (click)="$event.stopPropagation()">
                    @for (opt of spliceOptions; track opt.kind) {
                      <button
                        type="button"
                        role="menuitem"
                        class="splice-opt-btn"
                        (click)="onSpliceChoice(item.edge.id, opt.kind)"
                      >
                        + {{ opt.label }}
                      </button>
                    }
                  </div>
                }
              </div>
            }

            <!-- Minimal Rounded Nodes -->
            @for (node of store.nodes(); track node.id) {
              @let metric = getNodeMetric(node.id);
              @let svc = store.resolveNodeService(node);
              <article
                class="arch-node"
                [class.selected]="store.selectedNodeId() === node.id"
                [class.dragging]="draggingNodeId() === node.id"
                [class.status-elevated]="metric.status === 'elevated'"
                [class.status-overloaded]="metric.status === 'overloaded'"
                [class.status-offline]="metric.status === 'offline'"
                [class.trace-visited]="store.isNodeInRequestTrace(node.id)"
                [class.trace-current]="store.isCurrentTraceNode(node.id)"
                [class.snap-target]="wireDraft()?.snappedTargetId === node.id"
                [style.left.px]="node.x"
                [style.top.px]="node.y"
                (click)="onNodeClick($event, node)"
              >
                @for (port of portSides; track port) {
                  <button
                    type="button"
                    class="port-dot"
                    [class]="'port-dot port-' + port"
                    [class.active-source]="
                      wireDraft()?.sourceId === node.id && wireDraft()?.sourcePort === port
                    "
                    [class.snap-port]="
                      wireDraft()?.snappedTargetId === node.id &&
                      wireDraft()?.snappedTargetPort === port
                    "
                    [attr.aria-label]="'Connect from ' + node.label + ' ' + port + ' port dot'"
                    (pointerdown)="onPortPointerDown($event, node, port)"
                    (click)="onPortClick($event, node, port)"
                  ></button>
                }

                <div class="node-top">
                  <button
                    type="button"
                    class="node-drag-handle"
                    [attr.aria-label]="node.label + ' drag handle. Drag to move or use arrow keys.'"
                    (pointerdown)="onNodePointerDown($event, node)"
                    (pointermove)="onNodePointerMove($event)"
                    (lostpointercapture)="onNodeLostCapture()"
                    (keydown)="onHandleKeyDown($event, node)"
                  >
                    <span
                      class="kind-badge"
                      [style.--node-accent]="svc.badgeColor"
                      aria-hidden="true"
                    >
                      <app-service-icon [kind]="node.kind" [serviceId]="svc.id" [size]="12" />
                      <span>{{ svc.shortCode }}</span>
                    </span>
                    <span class="node-title">{{ node.label }}</span>
                  </button>

                  <span class="replica-pill">{{ node.replicas }}x</span>
                  <button
                    type="button"
                    class="dup-dot-btn"
                    title="Duplicate node (Cmd/Ctrl+D)"
                    [attr.aria-label]="'Duplicate ' + node.label"
                    (click)="onDuplicateNode($event, node.id)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <rect
                        x="8"
                        y="8"
                        width="11"
                        height="11"
                        rx="2.5"
                        stroke="currentColor"
                        stroke-width="1.9"
                      />
                      <path
                        d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4H6.5A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                      />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="chaos-dot-btn"
                    [class.failed]="node.isFailed"
                    [attr.aria-label]="
                      node.isFailed ? 'Restore ' + node.label : 'Simulate failure on ' + node.label
                    "
                    (click)="onToggleFailure($event, node.id)"
                  >
                    @if (node.isFailed) {
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>
                    } @else {
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M13.5 2.5 6 13h6l-1.5 8.5L18 11h-6l1.5-8.5Z"
                          stroke="currentColor"
                          stroke-width="1.9"
                          stroke-linejoin="round"
                        />
                      </svg>
                    }
                  </button>
                </div>

                <div class="service-chip-row">
                  <span class="provider-pill">{{ svc.provider }}</span>
                  <span class="service-chip-name">{{ node.serviceName || svc.name }}</span>
                </div>

                @if (node.isFailed) {
                  <div class="offline-pill">OFFLINE</div>
                } @else {
                  <div class="node-metrics">
                    <div class="telemetry-row">
                      <span class="rps-text">
                        {{ formatCompactRps(metric.incomingRps) }} /
                        {{ formatCompactRps(metric.maxCapacityRps) }}
                      </span>
                      <span class="util-text" [class]="'util-' + metric.status">
                        {{ metric.utilizationPct }}%
                      </span>
                    </div>
                    <div class="load-bar-track" aria-hidden="true">
                      <div
                        class="load-bar-fill"
                        [class]="'fill-' + metric.status"
                        [style.width.%]="Math.min(100, metric.utilizationPct)"
                      ></div>
                    </div>
                  </div>
                }
              </article>
            }

            @if (store.nodes().length === 0) {
              <div class="empty-canvas-state">
                <h2>Canvas Ready</h2>
                <p>Add components from the left panel and drag between port dots to connect.</p>
              </div>
            }
          </div>
        </div>
      </div>

      <!-- Bottom-Left Compact Live Minimap -->
      @if (store.nodes().length > 0) {
        <div
          class="canvas-minimap"
          aria-label="Canvas overview minimap"
          (click)="onMinimapClick($event)"
        >
          <svg
            [attr.viewBox]="'0 0 ' + stageWidth() + ' ' + stageHeight()"
            width="148"
            height="76"
            class="minimap-svg"
          >
            @for (item of renderedEdges(); track item.edge.id) {
              <path
                [attr.d]="item.path"
                fill="none"
                stroke="var(--border-strong)"
                stroke-width="10"
              />
            }
            @for (node of store.nodes(); track node.id) {
              @let mm = getNodeMetric(node.id);
              <rect
                [attr.x]="node.x"
                [attr.y]="node.y"
                [attr.width]="NODE_WIDTH"
                [attr.height]="NODE_HEIGHT"
                rx="32"
                [attr.fill]="
                  mm.status === 'overloaded' || mm.status === 'offline'
                    ? 'var(--status-err)'
                    : store.selectedNodeId() === node.id
                      ? 'var(--accent)'
                      : 'var(--text-muted)'
                "
                [attr.opacity]="store.selectedNodeId() === node.id ? '0.95' : '0.45'"
              />
            }
            <rect
              [attr.x]="viewportBox().x"
              [attr.y]="viewportBox().y"
              [attr.width]="viewportBox().w"
              [attr.height]="viewportBox().h"
              rx="18"
              fill="none"
              stroke="var(--text-primary)"
              stroke-width="14"
              opacity="0.8"
            />
          </svg>
        </div>
      }

      <!-- Bottom-Right Floating Zoom & Full Canvas Pill -->
      <div class="zoom-controls" role="group" aria-label="Canvas zoom controls">
        <button
          type="button"
          class="zoom-btn"
          aria-label="Undo (Cmd/Ctrl+Z)"
          title="Undo (Cmd/Ctrl+Z)"
          [disabled]="!store.canUndo()"
          (click)="store.undo()"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button
          type="button"
          class="zoom-btn"
          aria-label="Redo (Cmd/Ctrl+Shift+Z)"
          title="Redo (Cmd/Ctrl+Shift+Z)"
          [disabled]="!store.canRedo()"
          (click)="store.redo()"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <span class="zoom-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="zoom-btn"
          aria-label="Zoom out"
          [disabled]="zoom() <= MIN_ZOOM"
          (click)="adjustZoom(-0.15)"
        >
          −
        </button>
        <button
          type="button"
          class="zoom-readout"
          aria-label="Reset zoom to 100%"
          (click)="resetZoom()"
        >
          {{ Math.round(zoom() * 100) }}%
        </button>
        <button
          type="button"
          class="zoom-btn"
          aria-label="Zoom in"
          [disabled]="zoom() >= MAX_ZOOM"
          (click)="adjustZoom(0.15)"
        >
          +
        </button>
        <span class="zoom-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="zoom-fit-btn format-btn"
          aria-label="Auto-format messy canvas nodes"
          (click)="formatAndFit()"
        >
          Auto Layout
        </button>
        <span class="zoom-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="zoom-fit-btn"
          aria-label="Fit architecture to view"
          (click)="fitToView()"
        >
          Fit
        </button>
        <span class="zoom-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="zoom-fit-btn maximize-btn"
          [class.active]="store.isCanvasMaximized()"
          [attr.aria-label]="store.isCanvasMaximized() ? 'Restore all panels' : 'Maximize canvas'"
          (click)="store.toggleMaximizeCanvas()"
        >
          {{ store.isCanvasMaximized() ? 'Restore UI' : 'Full Canvas' }}
        </button>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      min-block-size: 0;
      block-size: 100%;
    }

    .canvas-shell {
      position: relative;
      display: flex;
      flex-direction: column;
      flex: 1;
      block-size: 100%;
      min-inline-size: 0;
      min-block-size: 0;
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-lg);
      overflow: hidden;
    }

    @media (max-width: 960px) {
      :host {
        block-size: auto;
      }

      .canvas-shell {
        block-size: 72dvh;
        min-block-size: 420px;
      }
    }

    .telemetry-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.375rem 0.625rem;
      padding: 0.375rem 0.75rem;
      background: color-mix(in oklab, var(--surface-panel) 78%, transparent);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      border-bottom: 1px solid var(--border-subtle);
    }

    .sim-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
    }

    .flow-toggle-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.3125rem 0.75rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .flow-toggle-btn.running {
      background: var(--status-ok-bg);
      color: var(--status-ok);
    }

    .trace-request-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.3125rem 0.75rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      cursor: pointer;
    }

    .trace-request-btn:hover,
    .trace-request-btn.active {
      border-color: var(--accent);
      color: var(--accent-on-tonal);
    }

    .pulse-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: var(--radius-pill);
      background: var(--status-ok);
      @media (prefers-reduced-motion: no-preference) {
        animation: soft-pulse 1.8s ease-in-out infinite;
      }
    }

    .load-profiles {
      display: inline-flex;
      gap: 0.1875rem;
      padding: 0.1875rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
    }

    .profile-chip {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 500;
      padding: 0.25rem 0.625rem;
      border-radius: var(--radius-pill);
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
    }

    .profile-chip.active {
      background: var(--surface-panel);
      color: var(--accent-on-tonal);
      font-weight: 600;
      border: 1px solid var(--border-subtle);
    }

    .rps-slider-wrap {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.75rem;
      color: var(--text-secondary);
      font-variant-numeric: tabular-nums;
      padding-inline-start: 0.25rem;
    }

    .rps-slider-wrap input[type='range'] {
      inline-size: 84px;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .metrics-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.375rem;
    }

    .metric-pill {
      display: flex;
      align-items: baseline;
      gap: 0.3125rem;
      padding: 0.25rem 0.625rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    .m-label {
      color: var(--text-muted);
      font-size: 0.6875rem;
    }

    .m-val {
      font-weight: 650;
      color: var(--text-primary);
    }

    .metric-pill.warn {
      background: var(--status-warn-bg);
    }

    .metric-pill.warn .m-val {
      color: var(--status-warn);
    }

    .metric-pill.danger {
      background: var(--status-err-bg);
    }

    .metric-pill.danger .m-val {
      color: var(--status-err);
    }

    .bar-collapse-btn {
      font: inherit;
      font-size: 0.78125rem;
      inline-size: 28px;
      block-size: 28px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--surface-elevated);
      color: var(--text-secondary);
      cursor: pointer;
    }

    .bar-collapse-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .dock-overlay {
      position: absolute;
      inset-block-start: 0.75rem;
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
      z-index: 24;
      pointer-events: none;
    }

    .dock-overlay.below-bar {
      inset-block-start: 3.75rem;
    }

    .dock-top-left {
      inset-inline-start: 0.75rem;
    }

    .dock-top-right {
      inset-inline-end: 0.75rem;
    }

    .dock-pill {
      pointer-events: auto;
      font: inherit;
      font-size: 0.75rem;
      font-weight: 550;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.375rem 0.75rem;
      border-radius: var(--radius-pill);
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(24px) saturate(195%);
      -webkit-backdrop-filter: blur(24px) saturate(195%);
      border: 1px solid transparent;
      color: var(--text-primary);
      cursor: pointer;
    }

    .dock-pill:hover {
      background: var(--surface-elevated);
      color: var(--accent-on-tonal);
    }

    .dock-subtag {
      font-size: 0.6875rem;
      color: var(--accent-on-tonal);
      max-inline-size: 100px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .canvas-surface {
      position: relative;
      flex: 1;
      min-block-size: 0;
      overflow: auto;
      background-color: var(--surface-canvas);
    }

    .canvas-surface.wiring-active {
      cursor: crosshair;
    }

    .canvas-surface.pan-ready {
      cursor: grab;
    }

    .canvas-surface.panning {
      cursor: grabbing;
      user-select: none;
    }

    .canvas-zoom-bounds {
      position: relative;
      flex-shrink: 0;
    }

    .canvas-stage {
      position: relative;
      transform-origin: 0 0;
      background-color: var(--surface-canvas);
    }

    .edges-layer {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      pointer-events: none;
      z-index: 2;
    }

    .edge-hit {
      fill: none;
      stroke: transparent;
      stroke-width: 22;
      vector-effect: non-scaling-stroke;
      pointer-events: stroke;
      cursor: pointer;
    }

    .edge-base {
      fill: none;
      stroke: var(--edge-idle);
      stroke-width: 2.25;
      vector-effect: non-scaling-stroke;
      transition:
        stroke 150ms ease,
        stroke-width 150ms ease;
    }

    .edge-base.protocol-async {
      stroke-dasharray: 6 5;
    }

    .edge-base.status-flowing {
      stroke: color-mix(in oklab, var(--edge-flowing) 80%, transparent);
    }

    .edge-base.status-heavy {
      stroke: color-mix(in oklab, var(--edge-heavy) 85%, transparent);
    }

    .edge-base.status-congested {
      stroke: color-mix(in oklab, var(--edge-congested) 90%, transparent);
      stroke-dasharray: 5 4;
    }

    .edge-base.selected {
      stroke: var(--accent);
      stroke-width: 3;
    }

    .edge-base.trace-path {
      stroke: var(--accent);
      stroke-width: 3.25;
      filter: drop-shadow(0 0 5px color-mix(in oklab, var(--accent) 65%, transparent));
    }

    .edge-base.trace-current {
      stroke-dasharray: 7 5;
      @media (prefers-reduced-motion: no-preference) {
        animation: dash-flow 0.9s linear infinite;
      }
    }

    .edge-flow-overlay {
      fill: none;
      stroke: var(--edge-flowing);
      stroke-width: 2;
      stroke-dasharray: 4 14;
      vector-effect: non-scaling-stroke;
      opacity: 0.85;
      @media (prefers-reduced-motion: no-preference) {
        animation: dash-flow 1.3s linear infinite;
      }
    }

    .edge-flow-overlay.status-heavy {
      stroke: var(--edge-heavy);
    }

    .edge-flow-overlay.status-congested {
      stroke: var(--edge-congested);
    }

    .traffic-packet {
      fill: var(--edge-flowing);
      offset-rotate: 0deg;
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        opacity: 1;
        animation: packet-travel 1.7s linear infinite;
      }
    }

    .traffic-packet.heavy {
      fill: var(--edge-heavy);
    }

    .traffic-packet.congested {
      fill: var(--edge-congested);
    }

    .edge-preview {
      fill: none;
      stroke: var(--accent);
      stroke-width: 2.25;
      stroke-dasharray: 6 4;
      vector-effect: non-scaling-stroke;
    }

    .edge-pill-group {
      position: absolute;
      transform: translate(-50%, -50%);
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      z-index: 6;
    }

    .edge-pill-group.selected,
    .edge-pill-group:hover {
      z-index: 18;
    }

    .edge-label-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.1875rem 0.5625rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(20px) saturate(190%);
      -webkit-backdrop-filter: blur(20px) saturate(190%);
      color: var(--text-primary);
      font: inherit;
      font-size: 0.71875rem;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
    }

    .edge-splice-btn {
      inline-size: 20px;
      block-size: 20px;
      padding: 0;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(20px) saturate(190%);
      -webkit-backdrop-filter: blur(20px) saturate(190%);
      color: var(--text-primary);
      font: inherit;
      font-size: 0.78125rem;
      font-weight: 700;
      line-height: 1;
      display: grid;
      place-items: center;
      cursor: pointer;
      opacity: 0;
      pointer-events: none;
      transition:
        opacity 120ms ease,
        background-color 120ms ease;
    }

    .edge-pill-group:hover .edge-splice-btn,
    .edge-pill-group.selected .edge-splice-btn,
    .edge-splice-btn:focus-visible {
      opacity: 1;
      pointer-events: auto;
    }

    .edge-splice-btn:hover {
      background: var(--accent);
      color: var(--accent-ink);
      border-color: var(--accent);
    }

    .splice-menu {
      position: absolute;
      inset-block-start: calc(100% + 4px);
      inset-inline-start: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      gap: 0.1875rem;
      padding: 0.3125rem;
      min-inline-size: 136px;
      border-radius: 14px;
      border: 1px solid transparent;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      z-index: 30;
    }

    .splice-opt-btn {
      font: inherit;
      font-size: 0.71875rem;
      font-weight: 550;
      padding: 0.3125rem 0.5625rem;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-primary);
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
    }

    .splice-opt-btn:hover {
      background: var(--surface-elevated);
    }

    .edge-label-pill:hover,
    .edge-label-pill.selected {
      border-color: var(--accent);
      color: var(--text-primary);
    }

    .edge-label-pill.congested {
      border-color: var(--edge-congested);
    }

    .edge-rps {
      font-size: 0.65rem;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      color: var(--accent-on-tonal);
    }

    .edge-rps.broken {
      color: var(--status-err);
    }

    .edge-condition {
      padding: 0.0625rem 0.375rem;
      border-radius: var(--radius-pill);
      background: color-mix(in oklab, var(--accent) 16%, transparent);
      color: var(--accent-on-tonal);
      font-size: 0.58rem;
      font-weight: 600;
      white-space: nowrap;
    }

    .arch-node {
      position: absolute;
      inline-size: 276px;
      block-size: 116px;
      padding: 0.6875rem 0.875rem;
      background:
        var(--glass-node-bg) padding-box,
        var(--glass-node-rim) border-box;
      backdrop-filter: blur(18px) saturate(185%);
      -webkit-backdrop-filter: blur(18px) saturate(185%);
      border: 1.5px solid transparent;
      border-radius: 18px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      z-index: 5;
      transition:
        transform 140ms ease,
        background 140ms ease;

      @starting-style {
        opacity: 0;
        transform: scale(0.94);
      }
    }

    .arch-node:hover {
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(145deg, var(--text-primary), var(--border-strong), var(--text-primary))
          border-box;
    }

    .arch-node.selected {
      border-width: 2.25px;
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--accent), var(--accent)) border-box;
    }

    .arch-node.trace-visited {
      box-shadow: 0 0 0 2px color-mix(in oklab, var(--accent) 45%, transparent);
    }

    .arch-node.trace-current {
      box-shadow:
        0 0 0 3px var(--accent),
        0 0 24px color-mix(in oklab, var(--accent) 45%, transparent);
      @media (prefers-reduced-motion: no-preference) {
        animation: trace-glow 1.4s ease-in-out infinite;
      }
    }

    .canvas-shell.dark-canvas .arch-node {
      background:
        var(--glass-node-bg) padding-box,
        var(--glass-node-rim) border-box;
      backdrop-filter: blur(20px) saturate(185%);
      -webkit-backdrop-filter: blur(20px) saturate(185%);
      border: 1.5px solid transparent;
    }

    .canvas-shell.dark-canvas .arch-node:hover {
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(
            145deg,
            rgb(255 255 255 / 0.92),
            rgb(255 255 255 / 0.4),
            rgb(255 255 255 / 0.85)
          )
          border-box;
    }

    .canvas-shell.dark-canvas .arch-node.selected {
      border-width: 2.25px;
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(#ffffff, #ffffff) border-box;
    }

    .arch-node.status-elevated {
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--edge-heavy), var(--edge-heavy)) border-box;
    }

    .arch-node.status-overloaded {
      border-width: 2px;
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--edge-congested), var(--edge-congested)) border-box;
      @media (prefers-reduced-motion: no-preference) {
        animation: overload-pulse 1.8s ease-in-out infinite;
      }
    }

    .arch-node.status-offline {
      background: var(--surface-panel);
      border: 1.5px dashed var(--edge-congested);
      opacity: 0.72;
    }

    .arch-node.snap-target {
      border-width: 2px;
      background:
        var(--accent-tonal) padding-box,
        linear-gradient(var(--accent), var(--accent)) border-box;
    }

    .arch-node.dragging {
      z-index: 15;
      background:
        var(--glass-node-bg) padding-box,
        linear-gradient(var(--accent), var(--accent)) border-box;
    }

    /* Port Dots */
    .port-dot {
      position: absolute;
      inline-size: 11px;
      block-size: 11px;
      padding: 0;
      border-radius: var(--radius-pill);
      border: 2px solid var(--accent);
      background: var(--surface-panel);
      cursor: crosshair;
      z-index: 8;
      opacity: 0.35;
      transition:
        transform 120ms ease,
        opacity 120ms ease,
        background-color 120ms ease;
    }

    .port-dot::after {
      content: '';
      position: absolute;
      inset: -7px;
      border-radius: var(--radius-pill);
    }

    .arch-node:hover .port-dot,
    .arch-node.selected .port-dot,
    .canvas-surface.wiring-active .port-dot,
    .port-dot:focus-visible {
      opacity: 1;
    }

    .port-dot:hover,
    .port-dot.active-source,
    .port-dot.snap-port {
      background: var(--accent);
      transform: scale(1.25);
    }

    .port-top {
      inset-block-start: -6px;
      inset-inline-start: 50%;
      margin-inline-start: -5.5px;
    }

    .port-right {
      inset-inline-end: -6px;
      inset-block-start: 50%;
      margin-block-start: -5.5px;
    }

    .port-bottom {
      inset-block-end: -6px;
      inset-inline-start: 50%;
      margin-inline-start: -5.5px;
    }

    .port-left {
      inset-inline-start: -6px;
      inset-block-start: 50%;
      margin-block-start: -5.5px;
    }

    .node-top {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .node-drag-handle {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex: 1;
      min-inline-size: 0;
      padding: 0;
      background: transparent;
      border: none;
      font: inherit;
      text-align: left;
      color: var(--text-primary);
      cursor: grab;
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
    }

    .node-drag-handle:active {
      cursor: grabbing;
    }

    .kind-badge {
      font-family: var(--font-mono);
      font-size: 0.625rem;
      font-weight: 700;
      color: #ffffff;
      background: var(--node-accent);
      padding: 0.1875rem 0.4375rem;
      border-radius: 8px;
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      flex-shrink: 0;
    }

    .service-chip-row {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      min-inline-size: 0;
    }

    .provider-pill {
      font-family: var(--font-mono);
      font-size: 0.59375rem;
      font-weight: 700;
      padding: 0.08rem 0.375rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      color: var(--text-muted);
      flex-shrink: 0;
    }

    .service-chip-name {
      font-size: 0.6875rem;
      font-weight: 550;
      color: var(--text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .node-title {
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.25;
      white-space: normal;
      word-break: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      line-clamp: 2;
      overflow: hidden;
    }

    .replica-pill {
      font-size: 0.6875rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--text-secondary);
      background: var(--surface-elevated);
      border-radius: var(--radius-pill);
      padding: 0.125rem 0.4375rem;
      flex-shrink: 0;
    }

    .dup-dot-btn {
      inline-size: 22px;
      block-size: 22px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--surface-elevated);
      color: var(--text-secondary);
      font-size: 0.6875rem;
      padding: 0;
      cursor: pointer;
      opacity: 0;
      transition:
        opacity 120ms ease,
        background-color 120ms ease;
    }

    .arch-node:hover .dup-dot-btn,
    .arch-node.selected .dup-dot-btn,
    .dup-dot-btn:focus-visible {
      opacity: 1;
    }

    .dup-dot-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .chaos-dot-btn {
      inline-size: 22px;
      block-size: 22px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--surface-elevated);
      color: var(--text-muted);
      font-size: 0.6875rem;
      padding: 0;
      cursor: pointer;
      opacity: 0.55;
      transition:
        opacity 120ms ease,
        background-color 120ms ease;
    }

    .arch-node:hover .chaos-dot-btn,
    .chaos-dot-btn:focus-visible,
    .chaos-dot-btn.failed {
      opacity: 1;
    }

    .chaos-dot-btn:hover {
      background: var(--status-warn-bg);
      color: var(--status-warn);
    }

    .chaos-dot-btn.failed {
      background: var(--status-err-bg);
      color: var(--status-err);
    }

    .node-metrics {
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
    }

    .telemetry-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.6875rem;
      font-variant-numeric: tabular-nums;
    }

    .rps-text {
      color: var(--text-secondary);
      font-weight: 500;
    }

    .util-text {
      font-weight: 650;
    }

    .util-healthy {
      color: var(--status-ok);
    }

    .util-elevated {
      color: var(--status-warn);
    }

    .util-overloaded {
      color: var(--status-err);
    }

    .load-bar-track {
      block-size: 5px;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      overflow: hidden;
    }

    .load-bar-fill {
      block-size: 100%;
      border-radius: var(--radius-pill);
      transition:
        width 220ms ease,
        background-color 220ms ease;
    }

    .fill-healthy {
      background: var(--edge-flowing);
    }

    .fill-elevated {
      background: var(--edge-heavy);
    }

    .fill-overloaded {
      background: var(--edge-congested);
    }

    .offline-pill {
      padding: 0.25rem 0.5rem;
      border-radius: var(--radius-pill);
      background: var(--status-err-bg);
      color: var(--status-err);
      font-size: 0.65rem;
      font-weight: 650;
      text-align: center;
      letter-spacing: 0.04em;
    }

    .canvas-minimap {
      position: absolute;
      inset-block-end: 0.875rem;
      inset-inline-start: 0.875rem;
      padding: 0.3125rem;
      border-radius: 14px;
      border: 1px solid transparent;
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(22px) saturate(190%);
      -webkit-backdrop-filter: blur(22px) saturate(190%);
      cursor: pointer;
      z-index: 25;
    }

    .minimap-svg {
      display: block;
    }

    @media (max-width: 760px) {
      .canvas-minimap {
        display: none;
      }
    }

    .zoom-controls {
      position: absolute;
      inset-block-end: 0.875rem;
      inset-inline-end: 0.875rem;
      display: inline-flex;
      align-items: center;
      border-radius: var(--radius-pill);
      background:
        var(--glass-pill-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      border: 1px solid transparent;
      overflow: hidden;
      z-index: 25;
    }

    .zoom-btn,
    .zoom-readout,
    .zoom-fit-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 550;
      background: transparent;
      border: none;
      color: var(--text-primary);
      padding: 0.4375rem 0.6875rem;
      min-block-size: 32px;
      cursor: pointer;
      font-variant-numeric: tabular-nums;
    }

    .zoom-btn:hover:not(:disabled),
    .zoom-readout:hover,
    .zoom-fit-btn:hover {
      background: var(--surface-elevated);
      color: var(--accent-on-tonal);
    }

    .zoom-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .zoom-divider {
      inline-size: 1px;
      block-size: 16px;
      background: var(--border-subtle);
    }

    .maximize-btn.active {
      color: var(--accent-on-tonal);
      background: var(--accent-tonal);
    }

    .empty-canvas-state {
      position: absolute;
      inset: 0;
      display: grid;
      place-content: center;
      text-align: center;
      padding: 2rem;
      pointer-events: none;
    }

    .empty-canvas-state h2 {
      margin: 0 0 0.375rem;
      font-size: 1.05rem;
      color: var(--text-primary);
    }

    .empty-canvas-state p {
      margin: 0;
      font-size: 0.85rem;
      color: var(--text-muted);
      max-inline-size: 36ch;
    }

    @keyframes dash-flow {
      from {
        stroke-dashoffset: 36;
      }
      to {
        stroke-dashoffset: 0;
      }
    }

    @keyframes packet-travel {
      0% {
        offset-distance: 0%;
      }
      100% {
        offset-distance: 100%;
      }
    }

    @keyframes soft-pulse {
      0%,
      100% {
        opacity: 1;
        transform: scale(1);
      }
      50% {
        opacity: 0.45;
        transform: scale(0.85);
      }
    }

    @keyframes overload-pulse {
      0%,
      100% {
        opacity: 1;
      }
      50% {
        opacity: 0.72;
      }
    }

    @keyframes trace-glow {
      0%,
      100% {
        box-shadow:
          0 0 0 3px var(--accent),
          0 0 18px color-mix(in oklab, var(--accent) 35%, transparent);
      }
      50% {
        box-shadow:
          0 0 0 3px var(--accent),
          0 0 30px color-mix(in oklab, var(--accent) 65%, transparent);
      }
    }
  `,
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
  protected readonly wireDraft = signal<WireDraft | null>(null);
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
    if (rps >= 1000) {
      return `${(rps / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return `${rps}`;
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

  protected onCanvasDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('application/x-sysdesign-node-kind')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  protected onCanvasDrop(event: DragEvent): void {
    const kind = event.dataTransfer?.getData('application/x-sysdesign-node-kind') as
      NodeKind | undefined;
    if (!kind) return;
    event.preventDefault();

    const coords = this.toStageCoords(event.clientX, event.clientY);
    this.store.addNode(kind, coords.x - NODE_WIDTH / 2, coords.y - NODE_HEIGHT / 2);
  }

  protected onPortPointerDown(event: PointerEvent, node: ArchNode, port: PortSide): void {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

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

  protected onEdgeClick(event: MouseEvent, edgeId: string): void {
    event.stopPropagation();
    this.spliceEdgeId.set(null);
    this.wireDraft.set(null);
    this.store.selectEdge(edgeId);
  }

  protected onNodePointerDown(event: PointerEvent, node: ArchNode): void {
    if (event.button !== 0 || this.isSpaceHeld()) return;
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
