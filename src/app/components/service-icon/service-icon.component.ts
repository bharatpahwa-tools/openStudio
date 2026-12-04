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
            d="M7.2 19.2 11.8 10.6m0 0L9.1 4.8H6.6m5.2 5.8 4.6 8.6h1.8"
            stroke="currentColor"
            stroke-width="1.85"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('bucket') {
          <ellipse cx="12" cy="6.8" rx="6.6" ry="2.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" />
          <path
            d="M5.4 6.8 6.9 17.6c.2 1 2.3 1.9 5.1 1.9s4.9-.9 5.1-1.9L18.6 6.8"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M6.1 12c1.6 1 3.8 1.5 5.9 1.5s4.3-.5 5.9-1.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        }
        @case ('database') {
          <ellipse cx="12" cy="6.4" rx="6.5" ry="2.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" />
          <path
            d="M5.5 6.4v11.2c0 1.32 2.9 2.4 6.5 2.4s6.5-1.08 6.5-2.4V6.4"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
          />
          <path d="M5.5 12c0 1.32 2.9 2.4 6.5 2.4s6.5-1.08 6.5-2.4" stroke="currentColor" stroke-width="1.6" />
        }
        @case ('dynamo') {
          <ellipse cx="12" cy="6.2" rx="6.5" ry="2.3" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7" />
          <path
            d="M5.5 6.2v11.4c0 1.28 2.9 2.3 6.5 2.3s6.5-1.02 6.5-2.3V6.2"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
          <path
            d="m13 9.4-3 4h2.5L11.3 17l3.3-4.1h-2.5l.9-3.5Z"
            fill="currentColor"
          />
        }
        @case ('cache') {
          <path
            d="M12 3.6 4.5 7.7 12 11.8l7.5-4.1L12 3.6Z"
            fill="currentColor"
            fill-opacity="0.18"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linejoin="round"
          />
          <path
            d="M4.5 12 12 16.1 19.5 12M4.5 16.3 12 20.4l7.5-4.1"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        }
        @case ('globe') {
          <circle cx="12" cy="12" r="8.2" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-width="1.75" />
          <ellipse cx="12" cy="12" rx="3.4" ry="8.2" stroke="currentColor" stroke-width="1.5" />
          <path d="M4.3 9.6h15.4M4.3 14.4h15.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        }
        @case ('shield') {
          <path
            d="M12 3.6 5.4 6.2v5.4c0 4.3 2.8 7.7 6.6 8.8 3.8-1.1 6.6-4.5 6.6-8.8V6.2L12 3.6Z"
            fill="currentColor"
            fill-opacity="0.14"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linejoin="round"
          />
          <path d="m9.4 12.1 1.7 1.7 3.5-3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('gateway') {
          <rect x="4.2" y="4.2" width="5.6" height="5.6" rx="1.8" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" />
          <rect x="14.2" y="4.2" width="5.6" height="5.6" rx="1.8" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.75" />
          <rect x="9.2" y="14.2" width="5.6" height="5.6" rx="1.8" stroke="currentColor" stroke-width="1.75" />
          <path d="M7 9.8v2.2h10V9.8M12 12v2.2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        }
        @case ('balance') {
          <circle cx="5.6" cy="12" r="2.1" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.75" />
          <circle cx="18.4" cy="6.6" r="1.9" stroke="currentColor" stroke-width="1.7" />
          <circle cx="18.4" cy="12" r="1.9" stroke="currentColor" stroke-width="1.7" />
          <circle cx="18.4" cy="17.4" r="1.9" stroke="currentColor" stroke-width="1.7" />
          <path d="M7.7 12h8.8M7.5 11.1l9-4.1M7.5 12.9l9 4.1" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" />
        }
        @case ('queue') {
          <rect x="3.8" y="6.8" width="16.4" height="10.4" rx="3.2" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.75" />
          <path d="M8.6 6.8v10.4M13.2 6.8v10.4M16.2 10.2l1.8 1.8-1.8 1.8" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('pubsub') {
          <circle cx="6.6" cy="12" r="2.4" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.75" />
          <circle cx="17.6" cy="6.6" r="1.9" stroke="currentColor" stroke-width="1.7" />
          <circle cx="17.6" cy="17.4" r="1.9" stroke="currentColor" stroke-width="1.7" />
          <path d="M8.9 11 15.8 7.5M8.9 13l6.9 3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        }
        @case ('search') {
          <circle cx="10.8" cy="10.8" r="5.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8" />
          <path d="m15 15 4.2 4.2" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" />
        }
        @case ('vector') {
          <circle cx="6.4" cy="7.2" r="2.6" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" />
          <circle cx="17.6" cy="9.4" r="2.6" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" />
          <circle cx="9.2" cy="17.4" r="2.2" stroke="currentColor" stroke-width="1.7" />
          <path d="m8.6 8.8 6.5 1.2M7.4 9.3l1.2 5.9M16.2 11.4l-5.2 4.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" />
        }
        @case ('auth') {
          <circle cx="8.2" cy="12" r="3.4" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.75" />
          <path d="M11.6 12h8.2M16.4 12v2.8M19 12v2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        }
        @case ('socket') {
          <path d="M4.8 9.6a10.2 10.2 0 0 1 14.4 0M7.6 12.6a6.2 6.2 0 0 1 8.8 0M10.4 15.6a2.4 2.4 0 0 1 3.2 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          <circle cx="12" cy="18.8" r="1.25" fill="currentColor" />
        }
        @case ('stream') {
          <path d="M3.8 7.2h5.4l2.3 4.8h8.7M3.8 16.8h5.4l2.3-4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          <path d="m17.6 9.5 2.6 2.5-2.6 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('bell') {
          <path
            d="M17.8 15.3H6.2l1.3-1.9V10a4.5 4.5 0 1 1 9 0v3.4l1.3 1.9Z"
            fill="currentColor"
            fill-opacity="0.14"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M10.1 18a2 2 0 0 0 3.8 0" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        }
        @case ('pulse') {
          <rect x="3.8" y="4.8" width="16.4" height="14.4" rx="3.5" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-width="1.75" />
          <path d="M6.6 12.8h2.6l1.7-4.2 2.3 6.5 1.6-2.3h2.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
        }
        @case ('client') {
          <rect x="4.2" y="5.2" width="15.6" height="10.6" rx="2.6" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.75" />
          <path d="M9.2 18.8h5.6M12 15.8v3" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        }
        @default {
          <path
            d="M12 3.8 19.2 7.8v8.4L12 20.2l-7.2-4V7.8L12 3.8Z"
            fill="currentColor"
            fill-opacity="0.12"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linejoin="round"
          />
          <path d="M12 12v8.2M12 12l7.2-4.2M12 12 4.8 7.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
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
    if (this.kind() === 'vector-db') return 'vector';
    if (this.kind() === 'notification') return 'bell';
    if (this.kind() === 'monitoring') return 'pulse';
    if (this.kind() === 'dns') return 'globe';
    if (this.kind() === 'waf') return 'shield';
    if (this.kind() === 'auth-service') return 'auth';
    if (this.kind() === 'websocket-gateway') return 'socket';
    if (this.kind() === 'stream-processor') return 'stream';
    if (this.kind() === 'client') return 'client';
    return 'compute';
  });
}
