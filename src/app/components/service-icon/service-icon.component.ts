import { Component, computed, input } from '@angular/core';
import { NodeKind } from '../../models/architecture.models';

@Component({
  selector: 'app-service-icon',
  standalone: true,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      class="svc-svg"
    >
      @switch (iconVariant()) {
        @case ('lambda') {
          <path
            d="M7.5 19.5 12 10.5m0 0L9.2 4.5H6.5m5.5 6 4.5 9h2"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('bucket') {
          <ellipse cx="12" cy="6.5" rx="7" ry="2.75" stroke="currentColor" stroke-width="1.9" />
          <path
            d="M5 6.5 6.8 18c.2 1.1 2.4 2 5.2 2s5-.9 5.2-2L19 6.5"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linejoin="round"
          />
          <path d="M5.6 11.5c1.6 1.2 4 1.8 6.4 1.8s4.8-.6 6.4-1.8" stroke="currentColor" stroke-width="1.6" />
        }
        @case ('database') {
          <ellipse cx="12" cy="6" rx="7" ry="2.6" stroke="currentColor" stroke-width="1.9" />
          <path
            d="M5 6v12c0 1.44 3.13 2.6 7 2.6s7-1.16 7-2.6V6"
            stroke="currentColor"
            stroke-width="1.9"
          />
          <path d="M5 12c0 1.44 3.13 2.6 7 2.6s7-1.16 7-2.6" stroke="currentColor" stroke-width="1.75" />
        }
        @case ('dynamo') {
          <ellipse cx="12" cy="6" rx="7" ry="2.6" stroke="currentColor" stroke-width="1.8" />
          <path
            d="M5 6v12c0 1.44 3.13 2.6 7 2.6s7-1.16 7-2.6V6"
            stroke="currentColor"
            stroke-width="1.8"
          />
          <path
            d="m13 9.5-3.2 4.2h2.7L11.2 17.5l3.6-4.4H12l1-3.6Z"
            fill="currentColor"
          />
        }
        @case ('cache') {
          <path
            d="M12 3 4 7.5 12 12l8-4.5L12 3ZM4 12l8 4.5 8-4.5M4 16.5 12 21l8-4.5"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('globe') {
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.9" />
          <ellipse cx="12" cy="12" rx="3.75" ry="8.5" stroke="currentColor" stroke-width="1.65" />
          <path d="M4 9.5h16M4 14.5h16" stroke="currentColor" stroke-width="1.65" />
        }
        @case ('shield') {
          <path
            d="M12 3.2 5 6v5.7c0 4.5 3 8.1 7 9.3 4-1.2 7-4.8 7-9.3V6l-7-2.8Z"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linejoin="round"
          />
          <path d="M9.5 12.2 11.2 14l3.6-3.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('gateway') {
          <rect x="4" y="4" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.85" />
          <rect x="14" y="4" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.85" />
          <rect x="9" y="14" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.85" />
          <path d="M7 10v2h10v-2M12 12v2" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
        }
        @case ('balance') {
          <circle cx="5.5" cy="12" r="2.2" stroke="currentColor" stroke-width="1.85" />
          <circle cx="18.5" cy="6.5" r="2" stroke="currentColor" stroke-width="1.85" />
          <circle cx="18.5" cy="12" r="2" stroke="currentColor" stroke-width="1.85" />
          <circle cx="18.5" cy="17.5" r="2" stroke="currentColor" stroke-width="1.85" />
          <path d="M7.7 12h8.8M7.5 11l9-4.2M7.5 13l9 4.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        }
        @case ('queue') {
          <rect x="3.5" y="6.5" width="17" height="11" rx="3" stroke="currentColor" stroke-width="1.9" />
          <path d="M8.5 6.5v11M13.5 6.5v11M16.5 10l2 2-2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('pubsub') {
          <circle cx="6.5" cy="12" r="2.5" stroke="currentColor" stroke-width="1.9" />
          <circle cx="17.5" cy="6.5" r="2" stroke="currentColor" stroke-width="1.85" />
          <circle cx="17.5" cy="17.5" r="2" stroke="currentColor" stroke-width="1.85" />
          <path d="M8.8 11 15.6 7.4M8.8 13l6.8 3.6" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" />
        }
        @case ('search') {
          <circle cx="10.8" cy="10.8" r="5.8" stroke="currentColor" stroke-width="2" />
          <path d="m15.2 15.2 4.3 4.3" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" />
        }
        @case ('bell') {
          <path
            d="M18 15.5H6l1.4-2V10a4.6 4.6 0 1 1 9.2 0v3.5l1.4 2ZM10 18.2a2.2 2.2 0 0 0 4 0"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('pulse') {
          <rect x="3.5" y="4.5" width="17" height="15" rx="3" stroke="currentColor" stroke-width="1.85" />
          <path d="M6.5 13h2.8l1.8-4.5 2.4 7 1.7-2.5h2.5" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('client') {
          <rect x="4" y="5" width="16" height="11" rx="2.2" stroke="currentColor" stroke-width="1.9" />
          <path d="M9 19h6M12 16v3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
        }
        @default {
          <path
            d="M12 3.5 19.5 7.7v8.6L12 20.5l-7.5-4.2V7.7L12 3.5Z"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linejoin="round"
          />
          <path d="M12 12v8.5M12 12l7.5-4.3M12 12 4.5 7.7" stroke="currentColor" stroke-width="1.7" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .svc-svg {
      display: block;
    }
  `,
})
export class ServiceIconComponent {
  readonly kind = input.required<NodeKind>();
  readonly serviceId = input<string | undefined>(undefined);
  readonly size = input<number>(14);

  protected readonly iconVariant = computed(() => {
    const id = this.serviceId() ?? '';
    if (id.includes('lambda') || id === 'azure-functions') return 'lambda';
    if (
      id === 'amazon-s3' ||
      id === 'cf-r2' ||
      id === 'gcp-gcs' ||
      id === 'azure-blob' ||
      this.kind() === 'object-storage'
    ) {
      return 'bucket';
    }
    if (id === 'aws-dynamodb' || id === 'azure-cosmosdb' || this.kind() === 'nosql-db') {
      return 'dynamo';
    }
    if (this.kind() === 'sql-db') return 'database';
    if (this.kind() === 'redis') return 'cache';
    if (this.kind() === 'cdn') return 'globe';
    if (this.kind() === 'rate-limiter') return 'shield';
    if (this.kind() === 'api-gateway') return 'gateway';
    if (this.kind() === 'load-balancer') return 'balance';
    if (this.kind() === 'message-queue') return 'queue';
    if (this.kind() === 'pub-sub') return 'pubsub';
    if (this.kind() === 'search-index') return 'search';
    if (this.kind() === 'notification') return 'bell';
    if (this.kind() === 'monitoring') return 'pulse';
    if (this.kind() === 'client') return 'client';
    return 'compute';
  });
}
