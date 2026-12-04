import {
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  PALETTE_CATALOG,
  SampleScenarioId,
  ZONE_PRESETS,
} from '../../models/architecture.models';
import { GLOSSARY_TERMS } from '../../models/glossary.data';
import { StudioStore } from '../../state/studio.store';

export interface PaletteCommand {
  id: string;
  group: 'Actions' | 'Chaos & Canvas' | 'Add Component' | 'Blueprints' | 'Glossary';
  title: string;
  subtitle: string;
  badge?: string;
  keywords: string;
  run: () => void;
}

const SCENARIO_ITEMS: { id: SampleScenarioId; label: string; subtitle: string }[] = [
  { id: 'ticket-booking', label: 'Ticket Booking', subtitle: '7 nodes · Redis seat lock + Kafka' },
  { id: 'url-shortener', label: 'URL Shortener', subtitle: 'Cache-aside redirect pipeline' },
  { id: 'realtime-chat', label: 'Real-Time Chat', subtitle: 'WebSocket gateway + Pub-Sub fan-out' },
  { id: 'video-streaming', label: 'Video Streaming', subtitle: '13 nodes · CDN + object storage + transcode' },
  { id: 'ecommerce-platform', label: 'E-Commerce Platform', subtitle: '12 nodes · Checkout + search + inventory' },
  { id: 'event-observability', label: 'Observability Mesh', subtitle: '12 nodes · Kafka streams + logs + alerts' },
];

@Component({
  selector: 'app-command-palette',
  standalone: true,
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.css',
})
export class CommandPaletteComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('cmdDialog');
  private readonly inputRef = viewChild<ElementRef<HTMLInputElement>>('cmdInput');

  protected readonly query = signal<string>('');
  protected readonly activeIndex = signal<number>(0);

  protected readonly allCommands = computed<PaletteCommand[]>(() => {
    const items: PaletteCommand[] = [
      {
        id: 'act-check',
        group: 'Actions',
        title: 'Run Check Design (Scorecard)',
        subtitle: 'Evaluate bottlenecks, SPOFs, latency & topology score',
        badge: 'Score',
        keywords: 'check design evaluate score spof bottlenecks',
        run: () => this.store.evaluateLocally(),
      },
      {
        id: 'act-trace',
        group: 'Actions',
        title: 'Trace Single Request',
        subtitle: 'Step a single request hop-by-hop across your architecture',
        badge: 'Trace',
        keywords: 'trace request hop step debug path',
        run: () => this.store.startRequestTrace(),
      },
      {
        id: 'act-layout',
        group: 'Actions',
        title: 'Auto Layout Canvas',
        subtitle: 'Neatly align connected nodes left-to-right',
        badge: 'Canvas',
        keywords: 'auto layout tidy organize arrange',
        run: () => this.store.autoLayoutCanvas(),
      },
      {
        id: 'act-zone-add',
        group: 'Actions',
        title: 'Add Zone / VPC Frame',
        subtitle: 'Create a labeled architectural boundary behind nodes',
        badge: 'Zone',
        keywords: 'zone vpc subnet boundary frame container',
        run: () => this.store.addZone(0),
      },
      {
        id: 'act-charts',
        group: 'Actions',
        title: 'Open Request Analytics & Graphs',
        subtitle: 'View throughput sweep, P95 latency curve, and node saturation',
        badge: 'Charts',
        keywords: 'charts graphs analytics sweep throughput p95',
        run: () => this.store.toggleChartsDrawer(true),
      },
      {
        id: 'act-glossary',
        group: 'Actions',
        title: 'Open System Design & Failure Glossary',
        subtitle: 'Browse 18 key distributed systems & reliability terms',
        badge: 'Glossary',
        keywords: 'glossary terms backpressure goodput retry storm',
        run: () => this.store.openGlossary(),
      },
      {
        id: 'act-capacity',
        group: 'Actions',
        title: 'Open Capacity Estimator',
        subtitle: 'Back-of-the-envelope DAU, QPS, and storage sizing',
        badge: 'Math',
        keywords: 'capacity math dau qps storage bandwidth',
        run: () => this.store.toggleCapacityDrawer(true),
      },
      {
        id: 'act-cost',
        group: 'Actions',
        title: 'Open FinOps Costing',
        subtitle: 'Compare Cloud Managed vs Multi-Region vs Kubernetes bills',
        badge: 'Cost',
        keywords: 'cost pricing finops cloud monthly tco',
        run: () => this.store.toggleCostDrawer(true),
      },
      {
        id: 'act-api',
        group: 'Actions',
        title: 'Open API & Schema Docs',
        subtitle: 'Edit REST/WebSocket contracts and entity relationships',
        badge: 'API',
        keywords: 'api schema data endpoints tables contracts',
        run: () => this.store.toggleBackendDesignDrawer(true),
      },
      {
        id: 'act-round',
        group: 'Actions',
        title: 'Open Interview Round Timer',
        subtitle: 'Start 30m / 45m / 60m timer and track milestones',
        badge: 'Round',
        keywords: 'round timer interview milestones',
        run: () => this.store.toggleRoundMode(true),
      },
      {
        id: 'act-req',
        group: 'Actions',
        title: 'Open Requirements Checklist',
        subtitle: 'Manage Functional (FR) & Non-Functional (NFR) criteria',
        badge: 'FR/NFR',
        keywords: 'requirements functional non-functional checklist',
        run: () => this.store.toggleRequirements(true),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        title:
          this.store.theme() === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
        subtitle: 'Toggle studio Liquid Glass theme',
        badge: 'Theme',
        keywords: 'theme dark light appearance mode',
        run: () => this.store.toggleTheme(),
      },
      {
        id: 'act-export',
        group: 'Actions',
        title: 'Export Architecture & Report',
        subtitle: 'Download SVG, PNG, WebM, Mermaid, JSON, or PDF report',
        badge: 'Export',
        keywords: 'export svg png webm mermaid json pdf share',
        run: () => this.store.toggleExportDrawer(true),
      },
    ];

    if (this.store.selectedNodeIds().length > 1) {
      items.unshift({
        id: 'act-wrap-zone',
        group: 'Actions',
        title: `Wrap ${this.store.selectedNodeIds().length} Selected Nodes in Zone`,
        subtitle: 'Frame current multi-selection inside an architectural zone',
        badge: 'Zone',
        keywords: 'wrap zone group multi select selection',
        run: () => this.store.wrapSelectionInZone(),
      });
    }

    if (this.store.activeChaosCount() > 0) {
      items.unshift({
        id: 'act-reset-chaos',
        group: 'Actions',
        title: `Clear All Chaos Faults (${this.store.activeChaosCount()} active)`,
        subtitle: 'Restore crashed nodes, remove +latency spikes, and reconnect cut wires',
        badge: 'Recover',
        keywords: 'clear reset chaos recover restore fix all faults',
        run: () => this.store.resetAllChaos(),
      });
    }

    const nodeLabelMap = new Map(this.store.nodes().map((n) => [n.id, n.label]));

    for (const node of this.store.nodes()) {
      items.push({
        id: `node-select-${node.id}`,
        group: 'Chaos & Canvas',
        title: `Inspect: ${node.label}`,
        subtitle: `${this.store.getPaletteMeta(node.kind).label} · ${node.replicas}× replicas`,
        badge: 'Select',
        keywords: `inspect select node ${node.label} ${node.kind}`,
        run: () => this.store.selectNode(node.id),
      });
      items.push({
        id: `node-fail-${node.id}`,
        group: 'Chaos & Canvas',
        title: node.isFailed ? `Restore Node: ${node.label}` : `Crash Node: ${node.label}`,
        subtitle: node.isFailed
          ? 'Bring offline node back into service'
          : 'Mark node OFFLINE to test traffic failover',
        badge: node.isFailed ? 'Recover' : 'Chaos',
        keywords: `crash fail offline restore chaos ${node.label} ${node.kind}`,
        run: () => this.store.toggleNodeFailure(node.id),
      });
      const slowed = (node.injectedLatencyMs ?? 0) > 0;
      items.push({
        id: `node-slow-${node.id}`,
        group: 'Chaos & Canvas',
        title: slowed
          ? `Clear Delay on ${node.label} (+${node.injectedLatencyMs}ms)`
          : `Slow Down ${node.label} (+150ms)`,
        subtitle: slowed
          ? 'Restore normal latency & connection pool capacity'
          : 'Inject +150 ms latency degradation to stress connection pools',
        badge: slowed ? 'Clear' : '+150ms',
        keywords: `slow latency delay degrade pool chaos ${node.label} ${node.kind}`,
        run: () => this.store.setNodeInjectedLatency(node.id, slowed ? 0 : 150),
      });
    }

    for (const edge of this.store.edges()) {
      const src = nodeLabelMap.get(edge.sourceId) ?? 'Source';
      const dst = nodeLabelMap.get(edge.targetId) ?? 'Target';
      items.push({
        id: `edge-cut-${edge.id}`,
        group: 'Chaos & Canvas',
        title: edge.isCut ? `Reconnect Wire: ${src} → ${dst}` : `Cut Wire: ${src} → ${dst}`,
        subtitle: edge.isCut
          ? `Restore traffic along ${edge.label || 'connection'}`
          : `Partition network link (${edge.label || 'connection'}) without deleting edge`,
        badge: edge.isCut ? 'Heal' : 'Cut',
        keywords: `cut wire edge partition link reconnect ${src} ${dst} ${edge.label}`,
        run: () => this.store.toggleEdgeCut(edge.id),
      });
    }

    for (let zIdx = 0; zIdx < ZONE_PRESETS.length; zIdx += 1) {
      const zp = ZONE_PRESETS[zIdx];
      items.push({
        id: `zone-preset-${zIdx}`,
        group: 'Add Component',
        title: `Add Zone: ${zp.label}`,
        subtitle: `${zp.subtitle} · Architectural VPC boundary frame`,
        badge: 'Zone',
        keywords: `zone vpc boundary frame ${zp.label} ${zp.subtitle}`,
        run: () => this.store.addZone(zIdx),
      });
    }

    for (const part of PALETTE_CATALOG) {
      items.push({
        id: `add-${part.kind}`,
        group: 'Add Component',
        title: `Add ${part.label}`,
        subtitle: `${part.category} · ${part.defaultNotes}`,
        badge: `+ ${part.shortTag}`,
        keywords: `add component node palette ${part.label} ${part.shortTag} ${part.category}`,
        run: () => this.store.addNode(part.kind),
      });
      items.push({
        id: `guide-${part.kind}`,
        group: 'Add Component',
        title: `Guide: ${part.label}`,
        subtitle: `When to use, scaling & trade-offs for ${part.label}`,
        badge: 'Guide',
        keywords: `guide learn more docs ${part.label} ${part.shortTag}`,
        run: () => this.store.openLearnMore(part.kind),
      });
    }

    for (const sc of SCENARIO_ITEMS) {
      items.push({
        id: `sc-${sc.id}`,
        group: 'Blueprints',
        title: `Load ${sc.label}`,
        subtitle: sc.subtitle,
        badge: 'Scenario',
        keywords: `load blueprint scenario sample ${sc.label} ${sc.subtitle}`,
        run: () => this.store.loadScenario(sc.id),
      });
    }

    for (const term of GLOSSARY_TERMS) {
      items.push({
        id: `gl-${term.id}`,
        group: 'Glossary',
        title: term.term,
        subtitle: term.shortSummary,
        badge: term.category,
        keywords: `glossary concept ${term.term} ${term.category} ${term.shortSummary}`,
        run: () => this.store.openGlossary(),
      });
    }

    return items;
  });

  protected readonly filteredCommands = computed<PaletteCommand[]>(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.allCommands();
    if (!q) {
      return list.slice(0, 26);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return list
      .filter((cmd) => {
        const hay = `${cmd.title} ${cmd.subtitle} ${cmd.keywords} ${cmd.group}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 32);
  });

  constructor() {
    effect(() => {
      const open = this.store.commandPaletteOpen();
      const el = this.dialogRef()?.nativeElement;
      if (!el) return;
      if (open && !el.open) {
        this.query.set('');
        this.activeIndex.set(0);
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
        queueMicrotask(() => this.inputRef()?.nativeElement.focus());
      } else if (!open && el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
    });
  }

  @HostListener('window:keydown', ['$event'])
  protected onWindowKeyDown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.store.toggleCommandPalette();
    }
  }

  protected onSearchInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.activeIndex.set(0);
  }

  protected onInputKeyDown(event: KeyboardEvent): void {
    const list = this.filteredCommands();
    if (list.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update((i) => (i + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update((i) => (i - 1 + list.length) % list.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = list[this.activeIndex()] ?? list[0];
      if (target) this.execute(target);
    }
  }

  protected execute(cmd: PaletteCommand): void {
    this.store.closeCommandPalette();
    cmd.run();
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.commandPaletteOpen()) {
      this.store.closeCommandPalette();
    }
  }
}
