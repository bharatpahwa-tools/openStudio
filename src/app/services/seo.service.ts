import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';

const BASE_ORIGIN = 'https://scale-canvas.vercel.app';

interface RouteSeoMeta {
  path: string;
  description: string;
  ogTitle: string;
}

const ROUTE_META: Record<'landing' | 'canvas', RouteSeoMeta> = {
  landing: {
    path: '/',
    ogTitle: 'scalecanvas — Open System Design Whiteboard & Simulator',
    description:
      'scalecanvas is a browser-native, zero-login system design playground and architecture simulator. Wire distributed topologies, sweep live RPS traffic, trace single requests hop-by-hop, model cloud TCO, and export watermarked PDF reports.',
  },
  canvas: {
    path: '/canvas',
    ogTitle: 'Canvas Studio — scalecanvas',
    description:
      'Interactive system design canvas with 23 cloud components, typed connections, per-edge request multipliers, single-request hop tracer, interview round checklist, API & entity schema editor, and watermarked PDF export.',
  },
};

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly doc = inject(DOCUMENT);
  private readonly meta = inject(Meta);

  updateForRoute(url: string): void {
    const clean = url.split('#')[0].split('?')[0] || '/';
    const routeKey: 'landing' | 'canvas' =
      clean === '/canvas' || clean === '/studio' ? 'canvas' : 'landing';
    const spec = ROUTE_META[routeKey];
    const canonicalUrl = `${BASE_ORIGIN}${spec.path}`;

    this.meta.updateTag({ name: 'description', content: spec.description });
    this.meta.updateTag({ property: 'og:url', content: canonicalUrl });
    this.meta.updateTag({ property: 'og:title', content: spec.ogTitle });
    this.meta.updateTag({ property: 'og:description', content: spec.description });
    this.meta.updateTag({ name: 'twitter:title', content: spec.ogTitle });
    this.meta.updateTag({ name: 'twitter:description', content: spec.description });

    const canonicalLink = this.doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalLink) {
      canonicalLink.href = canonicalUrl;
    }
  }
}
