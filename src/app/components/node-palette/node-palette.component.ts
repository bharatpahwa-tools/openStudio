import { Component, computed, inject, signal } from '@angular/core';
import {
  NodeKind,
  PALETTE_CATALOG,
  PaletteCategory,
  PaletteItem,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';
import { ServiceIconComponent } from '../service-icon/service-icon.component';

const CATEGORIES: PaletteCategory[] = [
  'Edge',
  'Compute',
  'Data & Storage',
  'Async & Platform',
];

@Component({
  selector: 'app-node-palette',
  standalone: true,
  imports: [ServiceIconComponent],
  templateUrl: './node-palette.component.html',
  styleUrl: './node-palette.component.css',
})
export class NodePaletteComponent {
  protected readonly store = inject(StudioStore);
  protected readonly catalog = PALETTE_CATALOG;
  protected readonly query = signal<string>('');

  protected readonly groupedCatalog = computed(() => {
    const q = this.query().trim().toLowerCase();
    return CATEGORIES.map((category) => ({
      category,
      items: this.catalog.filter(
        (item) =>
          item.category === category &&
          (!q ||
            item.label.toLowerCase().includes(q) ||
            item.shortTag.toLowerCase().includes(q)),
      ),
    })).filter((g) => g.items.length > 0);
  });

  protected onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected addToCanvas(kind: NodeKind): void {
    this.store.addNode(kind);
  }

  protected onDragStart(event: DragEvent, item: PaletteItem): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData('application/x-sysdesign-node-kind', item.kind);
    event.dataTransfer.effectAllowed = 'copy';
  }

  protected openLearnMore(kind: NodeKind, event?: Event): void {
    event?.stopPropagation();
    this.store.openLearnMore(kind);
  }
}
