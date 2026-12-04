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
  templateUrl: './backend-design-drawer.component.html',
  styleUrl: './backend-design-drawer.component.css',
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
