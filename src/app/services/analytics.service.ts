import { Injectable, signal } from '@angular/core';
import Clarity from '@microsoft/clarity';
import { inject as injectVercelAnalytics, pageview, track } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

export type AnalyticsPropertyValue = string | number | boolean | null | undefined;
export type AnalyticsProperties = Record<string, AnalyticsPropertyValue>;

export interface WebVitalSample {
  name: Metric['name'];
  value: number;
  rating: Metric['rating'];
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (eventName: string, options?: { props?: AnalyticsProperties }) => void;
    umami?: { track: (eventName: string, data?: AnalyticsProperties) => void };
  }
}

const DEFAULT_CLARITY_PROJECT_ID = 'znwnzz8dgu';

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  readonly initialized = signal(false);
  readonly latestVitals = signal<Partial<Record<Metric['name'], WebVitalSample>>>({});

  private speedInsightsHandle: { setRoute: (route: string | null) => void } | null = null;
  private clarityEnabled = false;
  private lastTrackedPath: string | null = null;

  initialize(): void {
    if (this.initialized() || !this.isRealBrowser()) return;
    this.initialized.set(true);

    try {
      injectVercelAnalytics({
        framework: 'angular',
        mode: 'auto',
        debug: false,
      });
    } catch {
      // Ignore blocked analytics script injection
    }

    try {
      this.speedInsightsHandle = injectSpeedInsights({
        framework: 'angular',
        route: this.normalizeRoute(window.location.pathname),
        softNavs: true,
        debug: false,
      });
    } catch {
      this.speedInsightsHandle = null;
    }

    const clarityId = this.readMeta('analytics-clarity-id') || DEFAULT_CLARITY_PROJECT_ID;
    if (clarityId) {
      try {
        Clarity.init(clarityId);
        Clarity.setTag('app', 'scalecanvas');
        Clarity.setTag('route', this.normalizeRoute(window.location.pathname));
        this.clarityEnabled = true;
      } catch {
        this.clarityEnabled = false;
      }
    }

    this.initOptionalThirdPartyTools();
    this.initCoreWebVitals();
    this.lastTrackedPath = this.normalizeRoute(window.location.pathname);
  }

  trackPageView(url: string): void {
    if (!this.initialized() || !this.isRealBrowser()) return;
    const route = this.normalizeRoute(url);
    if (route === this.lastTrackedPath) return;
    this.lastTrackedPath = route;

    try {
      pageview({ route, path: url });
    } catch {
      // Ignore client blocker errors
    }

    try {
      this.speedInsightsHandle?.setRoute(route);
    } catch {
      // Ignore
    }

    if (this.clarityEnabled) {
      try {
        Clarity.setTag('route', route);
      } catch {
        // Ignore
      }
    }

    try {
      window.gtag?.('event', 'page_view', { page_path: route });
      window.plausible?.('pageview');
    } catch {
      // Ignore
    }
  }

  track(eventName: string, properties?: AnalyticsProperties): void {
    if (!this.isRealBrowser()) return;

    try {
      track(eventName, properties);
    } catch {
      // Ignore client blocker errors
    }

    if (this.clarityEnabled) {
      try {
        Clarity.event(eventName);
        if (properties) {
          for (const [key, val] of Object.entries(properties)) {
            if (val !== null && val !== undefined) {
              Clarity.setTag(key, String(val));
            }
          }
        }
        if (eventName === 'export_artifact' || eventName === 'import_project') {
          Clarity.upgrade(eventName);
        }
      } catch {
        // Ignore client blocker errors
      }
    }

    try {
      window.gtag?.('event', eventName, properties ?? {});
      window.plausible?.(eventName, properties ? { props: properties } : undefined);
      window.umami?.track(eventName, properties);
    } catch {
      // Ignore client blocker errors
    }
  }

  private initCoreWebVitals(): void {
    const record = (metric: Metric): void => {
      const rounded =
        metric.name === 'CLS' ? Number(metric.value.toFixed(4)) : Math.round(metric.value);
      this.latestVitals.update((curr) => ({
        ...curr,
        [metric.name]: {
          name: metric.name,
          value: rounded,
          rating: metric.rating,
        },
      }));

      try {
        window.gtag?.('event', metric.name, {
          value: rounded,
          metric_rating: metric.rating,
          non_interaction: true,
        });
      } catch {
        // Ignore
      }
    };

    try {
      onCLS(record);
      onFCP(record);
      onINP(record);
      onLCP(record);
      onTTFB(record);
    } catch {
      // Ignore unsupported browser timing APIs
    }
  }

  private initOptionalThirdPartyTools(): void {
    const gaId = this.readMeta('analytics-ga-id');
    if (gaId) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag('js', new Date());
      window.gtag('config', gaId, { send_page_view: true });
      this.appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`);
    }

    const plausibleDomain = this.readMeta('analytics-plausible-domain');
    if (plausibleDomain) {
      this.appendScript('https://plausible.io/js/script.js', {
        'data-domain': plausibleDomain,
      });
    }

    const umamiId = this.readMeta('analytics-umami-id');
    const umamiSrc = this.readMeta('analytics-umami-src') || 'https://cloud.umami.is/script.js';
    if (umamiId) {
      this.appendScript(umamiSrc, { 'data-website-id': umamiId });
    }
  }

  private readMeta(name: string): string {
    if (typeof document === 'undefined') return '';
    return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content.trim() ?? '';
  }

  private appendScript(src: string, attrs: Record<string, string> = {}): void {
    if (typeof document === 'undefined') return;
    if (document.querySelector(`script[src="${src}"]`)) return;
    const script = document.createElement('script');
    script.defer = true;
    script.src = src;
    for (const [key, value] of Object.entries(attrs)) {
      script.setAttribute(key, value);
    }
    document.head.appendChild(script);
  }

  private normalizeRoute(url: string): string {
    const clean = url.split('#')[0].split('?')[0] || '/';
    return clean.startsWith('/') ? clean : `/${clean}`;
  }

  private isRealBrowser(): boolean {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    return !ua.includes('jsdom');
  }
}
