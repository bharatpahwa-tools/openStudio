import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import {
  ApiAuth,
  ApiEndpoint,
  ApiMethod,
  DataEntity,
  EntityField,
  EntityRelation,
  EntityRelationKind,
} from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

type BlueprintTab = 'api' | 'data';

@Component({
  selector: 'app-backend-design-drawer',
  standalone: true,
  template: `
    <dialog
      #designDialog
      class="design-dialog"
      closedby="any"
      aria-labelledby="design-dialog-title"
      (close)="onNativeClose()"
    >
      <div class="dialog-shell">
        <div class="dialog-header">
          <div>
            <span class="eyebrow">Backend Blueprint</span>
            <h1 id="design-dialog-title" class="dialog-title">API &amp; Data Design</h1>
            <p class="dialog-sub">
              Keep the HLD on the canvas. Define the contracts and storage model here.
            </p>
          </div>
          <div class="header-actions">
            <button type="button" class="ghost-btn" (click)="copyMarkdown()">
              {{ copied() ? 'Copied' : 'Copy spec' }}
            </button>
            <button
              type="button"
              class="close-btn"
              (click)="store.toggleBackendDesignDrawer(false)"
            >
              Close
            </button>
          </div>
        </div>

        <div class="tab-row" role="tablist" aria-label="Backend blueprint sections">
          <button
            type="button"
            class="tab-btn"
            role="tab"
            [class.active]="tab() === 'api'"
            [attr.aria-selected]="tab() === 'api'"
            (click)="tab.set('api')"
          >
            APIs <span class="tab-count">{{ store.apiEndpointCount() }}</span>
          </button>
          <button
            type="button"
            class="tab-btn"
            role="tab"
            [class.active]="tab() === 'data'"
            [attr.aria-selected]="tab() === 'data'"
            (click)="tab.set('data')"
          >
            Entities <span class="tab-count">{{ store.dataEntityCount() }}</span>
          </button>
        </div>

        @if (tab() === 'api') {
          <section class="tab-body" role="tabpanel" aria-label="API endpoints">
            <aside class="list-pane">
              <div class="pane-head">
                <span>{{ store.apiEndpointCount() }} endpoints</span>
                <button type="button" class="add-btn" (click)="addApi()">+ Add</button>
              </div>
              @if (store.apiEndpoints().length === 0) {
                <div class="empty-state">No endpoints yet. Add one, or load a sample scenario.</div>
              } @else {
                <ul class="item-list">
                  @for (endpoint of store.apiEndpoints(); track endpoint.id) {
                    <li>
                      <button
                        type="button"
                        class="item-row"
                        [class.selected]="endpoint.id === selectedApiId()"
                        (click)="selectApi(endpoint.id)"
                      >
                        <span class="method-chip" [attr.data-method]="endpoint.method">
                          {{ endpoint.method }}
                        </span>
                        <span class="item-copy">
                          <strong>{{ endpoint.path }}</strong>
                          <small>{{ endpoint.name }}</small>
                        </span>
                      </button>
                    </li>
                  }
                </ul>
              }
            </aside>

            <div class="editor-pane">
              @if (selectedApi(); as api) {
                <div class="editor-head">
                  <div class="editor-title">
                    <span class="method-chip large" [attr.data-method]="api.method">
                      {{ api.method }}
                    </span>
                    <div>
                      <h2>{{ api.name || 'Untitled endpoint' }}</h2>
                      <p>{{ api.path }}</p>
                    </div>
                  </div>
                  <button type="button" class="danger-btn" (click)="removeApi(api.id)">
                    Delete
                  </button>
                </div>

                <div class="form-grid three">
                  <label class="field">
                    <span>Method</span>
                    <select [value]="api.method" (change)="setApiField('method', $event)">
                      @for (method of methods; track method) {
                        <option [value]="method">{{ method }}</option>
                      }
                    </select>
                  </label>
                  <label class="field grow">
                    <span>Path</span>
                    <input
                      type="text"
                      [value]="api.path"
                      placeholder="/v1/resources"
                      (input)="setApiField('path', $event)"
                    />
                  </label>
                  <label class="field">
                    <span>Auth</span>
                    <select [value]="api.auth" (change)="setApiField('auth', $event)">
                      @for (auth of authOptions; track auth.value) {
                        <option [value]="auth.value">{{ auth.label }}</option>
                      }
                    </select>
                  </label>
                </div>

                <div class="form-grid two">
                  <label class="field">
                    <span>Name</span>
                    <input
                      type="text"
                      [value]="api.name"
                      placeholder="Create booking"
                      (input)="setApiField('name', $event)"
                    />
                  </label>
                  <label class="field">
                    <span>Mapped service</span>
                    <select [value]="api.serviceId ?? ''" (change)="setApiService($event)">
                      <option value="">Unassigned</option>
                      @for (node of store.nodes(); track node.id) {
                        <option [value]="node.id">{{ node.label }}</option>
                      }
                    </select>
                  </label>
                </div>

                <label class="field">
                  <span>Summary</span>
                  <input
                    type="text"
                    [value]="api.summary"
                    placeholder="One line describing what this endpoint does."
                    (input)="setApiField('summary', $event)"
                  />
                </label>

                <div class="form-grid two tall">
                  <label class="field">
                    <span>Request shape</span>
                    <textarea
                      rows="5"
                      spellcheck="false"
                      [value]="api.request"
                      placeholder="id: string&#10;limit?: number"
                      (input)="setApiField('request', $event)"
                    ></textarea>
                  </label>
                  <label class="field">
                    <span>Response shape</span>
                    <textarea
                      rows="5"
                      spellcheck="false"
                      [value]="api.response"
                      placeholder="id: string&#10;status: active"
                      (input)="setApiField('response', $event)"
                    ></textarea>
                  </label>
                </div>

                <label class="field">
                  <span>Errors / status codes</span>
                  <textarea
                    rows="2"
                    spellcheck="false"
                    [value]="api.errors"
                    placeholder="200 OK&#10;404 Not found"
                    (input)="setApiField('errors', $event)"
                  ></textarea>
                </label>
              } @else {
                <div class="empty-state editor-empty">Select an endpoint to edit its contract.</div>
              }
            </div>
          </section>
        } @else {
          <section class="tab-body" role="tabpanel" aria-label="Data entities">
            <aside class="list-pane">
              <div class="pane-head">
                <span>{{ store.dataEntityCount() }} entities</span>
                <button type="button" class="add-btn" (click)="addEntity()">+ Add</button>
              </div>
              @if (store.dataEntities().length === 0) {
                <div class="empty-state">No entities yet. Add one, or load a sample scenario.</div>
              } @else {
                <ul class="item-list">
                  @for (entity of store.dataEntities(); track entity.id) {
                    <li>
                      <button
                        type="button"
                        class="item-row"
                        [class.selected]="entity.id === selectedEntityId()"
                        (click)="selectEntity(entity.id)"
                      >
                        <span class="entity-dot" aria-hidden="true"></span>
                        <span class="item-copy">
                          <strong>{{ entity.name }}</strong>
                          <small>
                            {{ entity.fields.length }} fields · {{ entity.relations.length }} links
                          </small>
                        </span>
                      </button>
                    </li>
                  }
                </ul>
              }
            </aside>

            <div class="editor-pane">
              @if (selectedEntity(); as entity) {
                <div class="editor-head">
                  <div class="editor-title">
                    <span class="entity-dot large" aria-hidden="true"></span>
                    <div>
                      <h2>{{ entity.name || 'Untitled entity' }}</h2>
                      <p>
                        {{ entity.fields.length }} fields · {{ entity.relations.length }} relations
                      </p>
                    </div>
                  </div>
                  <button type="button" class="danger-btn" (click)="removeEntity(entity.id)">
                    Delete
                  </button>
                </div>

                <div class="form-grid two">
                  <label class="field">
                    <span>Entity name</span>
                    <input
                      type="text"
                      [value]="entity.name"
                      placeholder="Booking"
                      (input)="setEntityField('name', $event)"
                    />
                  </label>
                  <label class="field">
                    <span>Description</span>
                    <input
                      type="text"
                      [value]="entity.description"
                      placeholder="What this entity represents."
                      (input)="setEntityField('description', $event)"
                    />
                  </label>
                </div>

                <div class="section-head">
                  <span>Fields</span>
                  <button type="button" class="add-btn small" (click)="addField()">+ Field</button>
                </div>

                <div class="field-table">
                  <div class="field-table-head">
                    <span>Name</span>
                    <span>Type</span>
                    <span>Key</span>
                    <span>Null</span>
                    <span></span>
                  </div>
                  @for (field of entity.fields; track field.id) {
                    <div class="field-row">
                      <input
                        type="text"
                        [value]="field.name"
                        placeholder="id"
                        (input)="setFieldProp(field.id, 'name', $event)"
                      />
                      <input
                        type="text"
                        [value]="field.type"
                        placeholder="uuid"
                        (input)="setFieldProp(field.id, 'type', $event)"
                      />
                      <label class="check-cell" title="Primary key">
                        <input
                          type="checkbox"
                          [checked]="field.isPrimaryKey"
                          (change)="setFieldFlag(field.id, 'isPrimaryKey', $event)"
                        />
                        <span>PK</span>
                      </label>
                      <label class="check-cell" title="Nullable">
                        <input
                          type="checkbox"
                          [checked]="field.isNullable"
                          (change)="setFieldFlag(field.id, 'isNullable', $event)"
                        />
                        <span>Yes</span>
                      </label>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Remove field"
                        (click)="removeField(field.id)"
                      >
                        ×
                      </button>
                    </div>
                  }
                </div>

                <div class="section-head">
                  <span>Relationships</span>
                  <button
                    type="button"
                    class="add-btn small"
                    [disabled]="store.dataEntityCount() < 2"
                    (click)="addRelation()"
                  >
                    + Relation
                  </button>
                </div>

                @if (entity.relations.length === 0) {
                  <div class="empty-inline">
                    No relationships yet. Add one to show how this entity connects.
                  </div>
                } @else {
                  <div class="relation-list">
                    @for (relation of entity.relations; track relation.id) {
                      <div class="relation-row">
                        <select
                          [value]="relation.kind"
                          aria-label="Relationship type"
                          (change)="setRelationProp(relation.id, 'kind', $event)"
                        >
                          @for (kind of relationKinds; track kind) {
                            <option [value]="kind">{{ kind }}</option>
                          }
                        </select>
                        <select
                          [value]="relation.targetEntityId"
                          aria-label="Target entity"
                          (change)="setRelationProp(relation.id, 'targetEntityId', $event)"
                        >
                          @for (target of store.dataEntities(); track target.id) {
                            @if (target.id !== entity.id) {
                              <option [value]="target.id">{{ target.name }}</option>
                            }
                          }
                        </select>
                        <input
                          type="text"
                          [value]="relation.label"
                          placeholder="Optional label"
                          (input)="setRelationProp(relation.id, 'label', $event)"
                        />
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label="Remove relationship"
                          (click)="removeRelation(relation.id)"
                        >
                          ×
                        </button>
                      </div>
                    }
                  </div>
                }
              } @else {
                <div class="empty-state editor-empty">
                  Select an entity to edit its fields and relationships.
                </div>
              }
            </div>
          </section>
        }
      </div>
    </dialog>
  `,
  styles: `
    .design-dialog {
      inline-size: min(920px, calc(100dvw - 2rem));
      max-block-size: calc(100dvh - 2rem);
      padding: 0;
      border: 1px solid transparent;
      border-radius: 24px;
      background:
        var(--glass-bg) padding-box,
        var(--glass-rim-strong) border-box;
      backdrop-filter: blur(26px) saturate(195%);
      -webkit-backdrop-filter: blur(26px) saturate(195%);
      color: var(--text-primary);
      overflow: hidden;
    }

    .design-dialog:modal {
      overscroll-behavior: contain;
    }

    .design-dialog::backdrop {
      background: rgb(0 0 0 / 0.34);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-shell {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1rem;
      max-block-size: calc(100dvh - 2rem);
      min-block-size: 0;
    }

    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--accent-on-tonal);
    }

    .dialog-title {
      margin: 0.125rem 0 0;
      font-size: 1.125rem;
      font-weight: 700;
    }

    .dialog-sub {
      margin: 0.1875rem 0 0;
      font-size: 0.75rem;
      color: var(--text-muted);
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .close-btn,
    .ghost-btn,
    .danger-btn,
    .add-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      border-radius: var(--radius-pill);
      cursor: pointer;
      white-space: nowrap;
    }

    .close-btn {
      padding: 0.4rem 0.75rem;
      background: var(--surface-canvas);
      border: 1px solid var(--border-strong);
      color: var(--text-primary);
    }

    .ghost-btn {
      padding: 0.35rem 0.65rem;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-secondary);
    }

    .ghost-btn:hover {
      background: var(--surface-hover);
      color: var(--text-primary);
    }

    .tab-row {
      display: flex;
      gap: 0.25rem;
      padding: 0.1875rem;
      border-radius: var(--radius-pill);
      background: var(--surface-canvas);
      border: 1px solid var(--border-subtle);
      inline-size: fit-content;
    }

    .tab-btn {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.35rem 0.75rem;
      border-radius: var(--radius-pill);
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
    }

    .tab-btn.active {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .tab-count {
      font-size: 0.6875rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }

    .tab-body {
      display: grid;
      grid-template-columns: 250px minmax(0, 1fr);
      min-block-size: 0;
      max-block-size: calc(100dvh - 14.5rem);
      border: 1px solid var(--border-subtle);
      border-radius: 16px;
      overflow: hidden;
      background: var(--surface-canvas);
    }

    .list-pane {
      display: flex;
      flex-direction: column;
      min-block-size: 0;
      border-inline-end: 1px solid var(--border-subtle);
      background: var(--surface-panel);
    }

    .pane-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.625rem 0.75rem;
      font-size: 0.72rem;
      color: var(--text-muted);
      border-block-end: 1px solid var(--border-subtle);
    }

    .add-btn {
      padding: 0.25rem 0.55rem;
      border: 1px solid var(--border-subtle);
      background: var(--surface-canvas);
      color: var(--text-primary);
    }

    .add-btn.small {
      font-size: 0.6875rem;
      padding: 0.2rem 0.5rem;
    }

    .add-btn:hover:not(:disabled) {
      background: var(--surface-hover);
    }

    .add-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .item-list {
      list-style: none;
      margin: 0;
      padding: 0.375rem;
      display: flex;
      flex-direction: column;
      gap: 0.1875rem;
      overflow: auto;
      min-block-size: 0;
    }

    .item-row {
      font: inherit;
      inline-size: 100%;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.5rem;
      border-radius: 10px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-primary);
      text-align: start;
      cursor: pointer;
    }

    .item-row:hover {
      background: var(--surface-hover);
    }

    .item-row.selected {
      background: var(--accent-tonal);
      border-color: color-mix(in oklab, var(--accent) 28%, transparent);
    }

    .item-copy {
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      min-inline-size: 0;
    }

    .item-copy strong {
      font-size: 0.75rem;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .item-copy small {
      font-size: 0.67rem;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .method-chip {
      flex: 0 0 auto;
      inline-size: 2.9rem;
      padding: 0.15rem 0;
      border-radius: 6px;
      font-size: 0.6rem;
      font-weight: 800;
      letter-spacing: 0.02em;
      text-align: center;
      background: var(--surface-canvas);
      color: var(--text-secondary);
      border: 1px solid var(--border-subtle);
    }

    .method-chip.large {
      inline-size: 3.4rem;
      padding: 0.25rem 0;
      font-size: 0.66rem;
    }

    .method-chip[data-method='GET'] {
      color: #157f3c;
      background: color-mix(in oklab, #22c55e 14%, transparent);
      border-color: color-mix(in oklab, #22c55e 28%, transparent);
    }

    .method-chip[data-method='POST'] {
      color: #1d4ed8;
      background: color-mix(in oklab, #3b82f6 14%, transparent);
      border-color: color-mix(in oklab, #3b82f6 28%, transparent);
    }

    .method-chip[data-method='PUT'],
    .method-chip[data-method='PATCH'] {
      color: #a16207;
      background: color-mix(in oklab, #f59e0b 16%, transparent);
      border-color: color-mix(in oklab, #f59e0b 30%, transparent);
    }

    .method-chip[data-method='DELETE'] {
      color: #b91c1c;
      background: color-mix(in oklab, #ef4444 14%, transparent);
      border-color: color-mix(in oklab, #ef4444 28%, transparent);
    }

    .method-chip[data-method='WS'] {
      color: #7e22ce;
      background: color-mix(in oklab, #a855f7 14%, transparent);
      border-color: color-mix(in oklab, #a855f7 28%, transparent);
    }

    .entity-dot {
      flex: 0 0 auto;
      inline-size: 0.5rem;
      block-size: 0.5rem;
      border-radius: 3px;
      background: var(--accent);
      outline: 3px solid var(--accent-tonal);
    }

    .entity-dot.large {
      inline-size: 0.7rem;
      block-size: 0.7rem;
      border-radius: 4px;
      margin-block-start: 0.15rem;
    }

    .editor-pane {
      min-inline-size: 0;
      min-block-size: 0;
      overflow: auto;
      padding: 0.875rem;
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }

    .editor-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .editor-title {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      min-inline-size: 0;
    }

    .editor-title h2 {
      margin: 0;
      font-size: 0.9rem;
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .editor-title p {
      margin: 0.1rem 0 0;
      font-size: 0.7rem;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .danger-btn {
      padding: 0.3rem 0.6rem;
      border: 1px solid color-mix(in oklab, #ef4444 30%, transparent);
      background: color-mix(in oklab, #ef4444 8%, transparent);
      color: #b91c1c;
    }

    .danger-btn:hover {
      background: color-mix(in oklab, #ef4444 14%, transparent);
    }

    .form-grid {
      display: grid;
      gap: 0.5rem;
    }

    .form-grid.two {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .form-grid.three {
      grid-template-columns: 7rem minmax(0, 1fr) 8rem;
    }

    .form-grid.tall {
      align-items: start;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      min-inline-size: 0;
    }

    .field > span {
      font-size: 0.65rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    input,
    select,
    textarea {
      font: inherit;
      font-size: 0.75rem;
      inline-size: 100%;
      min-inline-size: 0;
      padding: 0.4rem 0.5rem;
      border-radius: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-panel);
      color: var(--text-primary);
    }

    textarea {
      resize: vertical;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.7rem;
      line-height: 1.45;
    }

    input:focus,
    select:focus,
    textarea:focus {
      outline: 2px solid color-mix(in oklab, var(--accent) 42%, transparent);
      outline-offset: 1px;
    }

    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-block-start: 0.25rem;
      padding-block-start: 0.5rem;
      border-block-start: 1px solid var(--border-subtle);
      font-size: 0.7rem;
      font-weight: 700;
      color: var(--text-secondary);
    }

    .field-table {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .field-table-head,
    .field-row {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 3.4rem 3.4rem 1.75rem;
      align-items: center;
      gap: 0.25rem;
    }

    .field-table-head {
      padding-inline: 0.25rem;
      font-size: 0.6rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .field-row input {
      padding: 0.3rem 0.4rem;
      font-size: 0.72rem;
    }

    .check-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.2rem;
      font-size: 0.62rem;
      color: var(--text-muted);
    }

    .check-cell input {
      inline-size: auto;
      margin: 0;
    }

    .icon-btn {
      font: inherit;
      inline-size: 1.75rem;
      block-size: 1.75rem;
      display: grid;
      place-items: center;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }

    .icon-btn:hover {
      background: color-mix(in oklab, #ef4444 10%, transparent);
      color: #b91c1c;
    }

    .relation-list {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
    }

    .relation-row {
      display: grid;
      grid-template-columns: 5rem minmax(0, 1fr) minmax(0, 1fr) 1.75rem;
      align-items: center;
      gap: 0.3rem;
    }

    .relation-row input,
    .relation-row select {
      padding: 0.3rem 0.4rem;
      font-size: 0.72rem;
    }

    .empty-state {
      padding: 1.25rem 1rem;
      margin: 0.5rem;
      border: 1px dashed var(--border-subtle);
      border-radius: 10px;
      font-size: 0.75rem;
      line-height: 1.45;
      color: var(--text-muted);
      text-align: center;
    }

    .editor-empty {
      margin: auto;
      max-inline-size: 18rem;
    }

    .empty-inline {
      padding: 0.55rem 0.65rem;
      border: 1px dashed var(--border-subtle);
      border-radius: 8px;
      font-size: 0.7rem;
      color: var(--text-muted);
    }

    @media (max-width: 720px) {
      .dialog-shell {
        padding: 0.75rem;
        gap: 0.5rem;
      }

      .dialog-header {
        flex-direction: column;
      }

      .header-actions {
        inline-size: 100%;
        justify-content: flex-end;
      }

      .tab-body {
        grid-template-columns: 1fr;
        max-block-size: calc(100dvh - 16rem);
      }

      .list-pane {
        max-block-size: 9rem;
        border-inline-end: none;
        border-block-end: 1px solid var(--border-subtle);
      }

      .form-grid.two,
      .form-grid.three {
        grid-template-columns: 1fr;
      }

      .field-table-head,
      .field-row {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 2.8rem 2.8rem 1.6rem;
      }
    }
  `,
})
export class BackendDesignDrawerComponent {
  protected readonly store = inject(StudioStore);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('designDialog');

  protected readonly tab = signal<BlueprintTab>('api');
  protected readonly selectedApiId = signal<string | null>(null);
  protected readonly selectedEntityId = signal<string | null>(null);
  protected readonly copied = signal(false);

  protected readonly methods: ApiMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS'];
  protected readonly relationKinds: EntityRelationKind[] = ['1:1', '1:N', 'N:1', 'N:M'];
  protected readonly authOptions: { value: ApiAuth; label: string }[] = [
    { value: 'public', label: 'Public' },
    { value: 'user', label: 'User' },
    { value: 'service', label: 'Service' },
    { value: 'admin', label: 'Admin' },
  ];

  protected readonly selectedApi = computed<ApiEndpoint | null>(() => {
    const id = this.selectedApiId();
    return id ? (this.store.apiEndpoints().find((endpoint) => endpoint.id === id) ?? null) : null;
  });

  protected readonly selectedEntity = computed<DataEntity | null>(() => {
    const id = this.selectedEntityId();
    return id ? (this.store.dataEntities().find((entity) => entity.id === id) ?? null) : null;
  });

  constructor() {
    effect(() => {
      const open = this.store.backendDesignOpen();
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

    effect(() => {
      const apis = this.store.apiEndpoints();
      const current = this.selectedApiId();
      if (!current || !apis.some((endpoint) => endpoint.id === current)) {
        this.selectedApiId.set(apis[0]?.id ?? null);
      }
    });

    effect(() => {
      const entities = this.store.dataEntities();
      const current = this.selectedEntityId();
      if (!current || !entities.some((entity) => entity.id === current)) {
        this.selectedEntityId.set(entities[0]?.id ?? null);
      }
    });
  }

  protected selectApi(id: string): void {
    this.selectedApiId.set(id);
  }

  protected selectEntity(id: string): void {
    this.selectedEntityId.set(id);
  }

  protected addApi(): void {
    this.tab.set('api');
    const endpoint = this.store.addApiEndpoint();
    this.selectedApiId.set(endpoint.id);
  }

  protected removeApi(id: string): void {
    this.store.deleteApiEndpoint(id);
  }

  protected addEntity(): void {
    this.tab.set('data');
    const entity = this.store.addDataEntity();
    this.selectedEntityId.set(entity.id);
  }

  protected removeEntity(id: string): void {
    this.store.deleteDataEntity(id);
  }

  protected setApiField(field: keyof ApiEndpoint, event: Event): void {
    const id = this.selectedApiId();
    if (!id) return;
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement)
      .value;
    this.store.updateApiEndpoint(id, { [field]: value } as Partial<ApiEndpoint>);
  }

  protected setApiService(event: Event): void {
    const id = this.selectedApiId();
    if (!id) return;
    const value = (event.target as HTMLSelectElement).value;
    this.store.updateApiEndpoint(id, { serviceId: value || null });
  }

  protected setEntityField(field: 'name' | 'description', event: Event): void {
    const id = this.selectedEntityId();
    if (!id) return;
    const value = (event.target as HTMLInputElement).value;
    this.store.updateDataEntity(id, { [field]: value });
  }

  protected addField(): void {
    const id = this.selectedEntityId();
    if (!id) return;
    this.store.addEntityField(id);
  }

  protected removeField(fieldId: string): void {
    const id = this.selectedEntityId();
    if (!id) return;
    this.store.deleteEntityField(id, fieldId);
  }

  protected setFieldProp(fieldId: string, prop: keyof EntityField, event: Event): void {
    const id = this.selectedEntityId();
    if (!id) return;
    const value = (event.target as HTMLInputElement).value;
    this.store.updateEntityField(id, fieldId, { [prop]: value } as Partial<EntityField>);
  }

  protected setFieldFlag(fieldId: string, prop: 'isPrimaryKey' | 'isNullable', event: Event): void {
    const id = this.selectedEntityId();
    if (!id) return;
    const value = (event.target as HTMLInputElement).checked;
    this.store.updateEntityField(id, fieldId, { [prop]: value });
  }

  protected addRelation(): void {
    const id = this.selectedEntityId();
    if (!id) return;
    this.store.addEntityRelation(id);
  }

  protected removeRelation(relationId: string): void {
    const id = this.selectedEntityId();
    if (!id) return;
    this.store.deleteEntityRelation(id, relationId);
  }

  protected setRelationProp(relationId: string, prop: keyof EntityRelation, event: Event): void {
    const id = this.selectedEntityId();
    if (!id) return;
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.store.updateEntityRelation(id, relationId, { [prop]: value } as Partial<EntityRelation>);
  }

  protected copyMarkdown(): void {
    const text = this.store.buildBackendDesignMarkdown();
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    });
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.backendDesignOpen()) {
      this.store.toggleBackendDesignDrawer(false);
    }
  }
}
