import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AnalyticsService } from './services/analytics.service';
import { SeoService } from './services/seo.service';
import { StudioStore } from './state/studio.store';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router, { optional: true });
  private readonly store = inject(StudioStore);
  private readonly analytics = inject(AnalyticsService);
  private readonly seo = inject(SeoService);

  constructor() {
    this.analytics.initialize();

    if (typeof window !== 'undefined') {
      this.store.syncRouteView(window.location.pathname, window.location.hash);
      this.seo.updateForRoute(window.location.pathname);
    }

    this.router?.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.store.syncRouteView(event.urlAfterRedirects);
        this.seo.updateForRoute(event.urlAfterRedirects);
        this.analytics.trackPageView(event.urlAfterRedirects);
      });
  }
}
