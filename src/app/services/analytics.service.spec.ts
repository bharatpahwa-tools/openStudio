import { TestBed } from '@angular/core/testing';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  it('safely handles initialization and tracking calls in headless test environments', () => {
    const service = TestBed.inject(AnalyticsService);
    expect(() => service.initialize()).not.toThrow();
    expect(() => service.trackPageView('/canvas')).not.toThrow();
    expect(() => service.track('launch_canvas', { scenario: 'ticket-booking' })).not.toThrow();
  });
});
