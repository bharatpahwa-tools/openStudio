import { Component, computed, input } from '@angular/core';
import { NodeKind } from '../../models/architecture.models';

@Component({
  selector: 'app-service-icon',
  standalone: true,
  templateUrl: './service-icon.component.html',
  styleUrl: './service-icon.component.css',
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
