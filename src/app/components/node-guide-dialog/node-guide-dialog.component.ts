import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import {
  CLOUD_SERVICE_PRESETS,
  NodeKind,
  PALETTE_CATALOG,
  PaletteCategory,
  PaletteItem,
} from '../../models/architecture.models';
import {
  GLOSSARY_CATEGORIES,
  GLOSSARY_TERMS,
  GlossaryCategory,
} from '../../models/glossary.data';
import { getNodeGuide } from '../../models/node-guides.data';
import { StudioStore } from '../../state/studio.store';
import { formatCompactRps } from '../../utils/format.utils';
import { ServiceIconComponent } from '../service-icon/service-icon.component';

const CATEGORIES: PaletteCategory[] = [
  'Edge',
  'Compute',
  'Data & Storage',
  'Async & Platform',
];

@Component({
  selector: 'app-node-guide-dialog',
  standalone: true,
  imports: [ServiceIconComponent],
  templateUrl: './node-guide-dialog.component.html',
  styleUrl: './node-guide-dialog.component.css',
})
export class NodeGuideDialogComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('guideDialog');

  protected readonly catalogGroups = CATEGORIES.map((category) => ({
    category,
    items: PALETTE_CATALOG.filter((item) => item.category === category),
  }));

  protected readonly glossaryCategories: { id: 'All' | GlossaryCategory; label: string; count: number }[] = [
    { id: 'All', label: 'All Terms', count: GLOSSARY_TERMS.length },
    ...GLOSSARY_CATEGORIES.map((category) => ({
      id: category,
      label: category,
      count: GLOSSARY_TERMS.filter((term) => term.category === category).length,
    })),
  ];

  protected readonly totalComponents = PALETTE_CATALOG.length;
  protected readonly totalGlossaryTerms = GLOSSARY_TERMS.length;
  protected readonly glossaryCategory = signal<'All' | GlossaryCategory>('All');
  protected readonly glossaryQuery = signal<string>('');

  protected readonly filteredGlossary = computed(() => {
    const category = this.glossaryCategory();
    const query = this.glossaryQuery().trim().toLowerCase();
    return GLOSSARY_TERMS.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!query) return true;
      return (
        item.term.toLowerCase().includes(query) ||
        item.shortSummary.toLowerCase().includes(query) ||
        item.explanation.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
      );
    });
  });

  protected readonly activeKind = computed<NodeKind>(() => this.store.learnMoreKind() ?? 'app-server');

  protected readonly activeMeta = computed<PaletteItem>(() =>
    this.store.getPaletteMeta(this.activeKind()),
  );

  protected readonly activeGuide = computed(() => getNodeGuide(this.activeKind()));

  protected readonly activePresets = computed(() => CLOUD_SERVICE_PRESETS[this.activeKind()] ?? []);

  protected readonly activeCanvasNode = computed(() => {
    const nodeId = this.store.learnMoreNodeId();
    if (!nodeId) return null;
    const node = this.store.nodes().find((n) => n.id === nodeId) ?? null;
    if (!node || node.kind !== this.activeKind()) return null;
    const metric = this.store.telemetry().nodeMetrics[node.id] ?? null;
    return { node, metric };
  });

  constructor() {
    effect(() => {
      const open = this.store.learnMoreKind() !== null;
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

  protected selectKind(kind: NodeKind): void {
    this.store.openLearnMore(kind);
  }

  protected setGlossaryCategory(category: 'All' | GlossaryCategory): void {
    this.glossaryCategory.set(category);
  }

  protected onGlossarySearch(event: Event): void {
    this.glossaryQuery.set((event.target as HTMLInputElement).value);
  }

  protected relatedLabel(kind: NodeKind): string {
    return this.store.getPaletteMeta(kind).label;
  }

  protected relatedAccent(kind: NodeKind): string {
    return this.store.getPaletteMeta(kind).accentColor;
  }

  protected formatRps(val: number): string {
    return formatCompactRps(val);
  }

  protected addActiveToCanvas(): void {
    const kind = this.activeKind();
    this.store.addNode(kind);
    this.store.closeLearnMore();
  }

  protected focusCanvasNode(nodeId: string): void {
    this.store.selectNode(nodeId);
    this.store.closeLearnMore();
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.learnMoreKind() !== null) {
      this.store.closeLearnMore();
    }
  }
}
