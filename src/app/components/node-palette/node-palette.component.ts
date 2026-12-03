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
  template: `
    <aside class="palette-panel" aria-label="Infrastructure component palette">
      <div class="panel-header">
        <h2 class="panel-title">Components ({{ catalog.length }})</h2>
        <button
          type="button"
          class="collapse-btn"
          aria-label="Collapse components panel"
          (click)="store.toggleLeftPanel(false)"
        >
          «
        </button>
      </div>

      <search class="palette-search">
        <label for="palette-filter" class="visually-hidden">Filter components</label>
        <input
          id="palette-filter"
          type="search"
          placeholder="Filter nodes..."
          [value]="query()"
          (input)="onQueryInput($event)"
        />
      </search>

      <div class="palette-scroll">
        @for (group of groupedCatalog(); track group.category) {
          <div class="palette-group">
            <h3 class="group-heading">{{ group.category }}</h3>
            <ul class="palette-list">
              @for (item of group.items; track item.kind) {
                <li>
                  <button
                    type="button"
                    class="palette-item"
                    draggable="true"
                    (click)="addToCanvas(item.kind)"
                    (dragstart)="onDragStart($event, item)"
                  >
                    <span
                      class="item-tag"
                      [style.--node-accent]="item.accentColor"
                      aria-hidden="true"
                    >
                      <app-service-icon [kind]="item.kind" [size]="15" />
                    </span>
                    <span class="item-label">{{ item.label }}</span>
                    <span class="item-plus" aria-hidden="true">+</span>
                  </button>
                </li>
              }
            </ul>
          </div>
        } @empty {
          <p class="empty-filter">No matching components.</p>
        }
      </div>
    </aside>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      min-block-size: 0;
      block-size: 100%;
    }

    .palette-panel {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-block-size: 0;
      gap: 0.5rem;
      padding: 0.6875rem;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim) border-box;
      backdrop-filter: blur(24px) saturate(190%);
      -webkit-backdrop-filter: blur(24px) saturate(190%);
      border: 1px solid transparent;
      border-radius: var(--radius-lg);
      overflow: hidden;
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }

    .panel-title {
      margin: 0;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--text-primary);
    }

    .collapse-btn {
      font: inherit;
      font-size: 0.875rem;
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

    .collapse-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .palette-search input {
      inline-size: 100%;
      font: inherit;
      font-size: 0.78125rem;
      padding: 0.375rem 0.75rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
    }

    .palette-scroll {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding-inline-end: 0.125rem;
    }

    .palette-group {
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
    }

    .group-heading {
      margin: 0;
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--text-muted);
      padding-inline-start: 0.25rem;
    }

    .palette-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.3125rem;
    }

    .palette-item {
      inline-size: 100%;
      display: flex;
      align-items: center;
      gap: 0.5625rem;
      padding: 0.4rem 0.5625rem;
      background: var(--surface-elevated);
      border: 1px solid transparent;
      border-radius: 12px;
      text-align: left;
      cursor: grab;
      font: inherit;
      color: var(--text-primary);
      transition: background-color 140ms ease;
    }

    .palette-item:hover {
      background: var(--surface-hover);
    }

    .palette-item:active {
      cursor: grabbing;
    }

    .item-tag {
      inline-size: 1.75rem;
      block-size: 1.75rem;
      border-radius: 8px;
      font-family: var(--font-mono);
      color: #ffffff;
      background: var(--node-accent);
      font-size: 0.59375rem;
      font-weight: 700;
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .item-label {
      font-size: 0.78125rem;
      font-weight: 500;
      line-height: 1.25;
      color: var(--text-primary);
      flex: 1;
      min-inline-size: 0;
      white-space: normal;
    }

    .item-plus {
      font-size: 0.9375rem;
      color: var(--text-muted);
    }

    .empty-filter {
      margin: 0.5rem 0;
      font-size: 0.75rem;
      color: var(--text-muted);
      text-align: center;
    }
  `,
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
}
