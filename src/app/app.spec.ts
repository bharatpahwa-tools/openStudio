import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { StudioStore } from './state/studio.store';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
    await TestBed.inject(Router).navigateByUrl('/');
  });

  it('renders the scalecanvas landing website with attribution and launches the canvas route', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    const router = TestBed.inject(Router);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(store.activeView()).toBe('landing');
    expect(compiled.querySelector('app-landing-page')).toBeTruthy();
    expect(compiled.textContent).toContain('scalecanvas');
    expect(compiled.textContent).toContain('Developed by Bharat Pahwa');

    const launchBtn = compiled.querySelector('.hero-cta-row .cta-primary') as HTMLButtonElement;
    launchBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(store.activeView()).toBe('studio');
    expect(router.url).toBe('/canvas');
    expect(compiled.querySelector('app-workspace-shell')).toBeTruthy();
    expect(compiled.querySelector('app-design-canvas')).toBeTruthy();
  });

  it('renders multi-session tabs and creates a new independent workspace', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('app-session-tabs')).toBeTruthy();
    expect(compiled.querySelectorAll('.session-tab').length).toBe(store.sessionCount());

    const newBtn = compiled.querySelector('.session-new') as HTMLButtonElement;
    newBtn.click();
    fixture.detectChanges();

    expect(store.sessionCount()).toBe(2);
    expect(compiled.querySelectorAll('.session-tab').length).toBe(2);
  });

  it('renders nodes with 4 port dots each and no Connect or AI controls', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const nodes = compiled.querySelectorAll('.arch-node');
    const ports = compiled.querySelectorAll('.port-dot');
    expect(nodes.length).toBe(store.nodes().length);
    expect(ports.length).toBe(store.nodes().length * 4);
    expect(compiled.querySelector('.connect-btn')).toBeNull();
    expect(compiled.querySelector('.ai-helper-card')).toBeNull();
    expect(compiled.querySelector('.mode-form')).toBeNull();
    expect(compiled.querySelector('.strict-pill')).toBeNull();
    expect(compiled.querySelectorAll('.service-picker .service-option-btn').length).toBeGreaterThan(
      0,
    );
    expect(compiled.querySelector('.format-btn')?.textContent?.trim()).toBe('Auto Layout');
  });

  it('returns to the scalecanvas landing website from the top bar brand button', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    const router = TestBed.inject(Router);
    store.launchSimulator();
    await fixture.whenStable();

    expect(router.url).toBe('/canvas');
    const compiled = fixture.nativeElement as HTMLElement;
    const homeBtn = compiled.querySelector('.brand-home-btn') as HTMLButtonElement;
    expect(homeBtn).toBeTruthy();
    homeBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(store.activeView()).toBe('landing');
    expect(router.url).toBe('/');
    expect(compiled.querySelector('app-landing-page')).toBeTruthy();
  });

  it('opens the local mock evaluation dialog', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    store.evaluateLocally();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.eval-dialog')?.textContent).toContain('Architecture Feedback');
  });

  it('supports zooming in, zooming out, and resetting canvas zoom', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const zoomInBtn = compiled.querySelector('button[aria-label="Zoom in"]') as HTMLButtonElement;
    const zoomOutBtn = compiled.querySelector('button[aria-label="Zoom out"]') as HTMLButtonElement;
    const resetBtn = compiled.querySelector('.zoom-readout') as HTMLButtonElement;

    expect(resetBtn.textContent?.trim()).toBe('100%');

    zoomInBtn.click();
    fixture.detectChanges();
    expect(resetBtn.textContent?.trim()).toBe('115%');

    zoomOutBtn.click();
    zoomOutBtn.click();
    fixture.detectChanges();
    expect(resetBtn.textContent?.trim()).toBe('85%');

    resetBtn.click();
    fixture.detectChanges();
    expect(resetBtn.textContent?.trim()).toBe('100%');
  });

  it('collapses and restores sidebars, top bar, telemetry bar, and full canvas mode', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('app-node-palette')).toBeTruthy();
    expect(compiled.querySelector('app-node-inspector')).toBeTruthy();
    expect(compiled.querySelector('app-top-bar')).toBeTruthy();

    const fullCanvasBtn = compiled.querySelector('.maximize-btn') as HTMLButtonElement;
    fullCanvasBtn.click();
    fixture.detectChanges();

    expect(store.isCanvasMaximized()).toBe(true);
    expect(compiled.querySelector('app-node-palette')).toBeNull();
    expect(compiled.querySelector('app-node-inspector')).toBeNull();
    expect(compiled.querySelector('app-top-bar')).toBeNull();
    expect(compiled.querySelector('.telemetry-bar')).toBeNull();

    // Restore via floating pills or Full Canvas toggle
    fullCanvasBtn.click();
    fixture.detectChanges();
    expect(store.isCanvasMaximized()).toBe(false);
    expect(compiled.querySelector('app-node-palette')).toBeTruthy();
    expect(compiled.querySelector('app-node-inspector')).toBeTruthy();
    expect(compiled.querySelector('app-top-bar')).toBeTruthy();
  });

  it('opens the animated Export & Share dialog with watermark and costing controls', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    store.toggleExportDrawer(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.export-dialog')?.textContent).toContain(
      'Export & Brand Report',
    );
    expect(compiled.querySelector('#export-watermark-input')).toBeTruthy();
    expect(compiled.querySelector('#export-include-cost')).toBeTruthy();
    expect(compiled.querySelector('#export-adr-input')).toBeTruthy();
    expect(compiled.querySelector('.export-actions')?.textContent).toContain('Share Link');
    expect(compiled.querySelector('.export-actions')?.textContent).toContain('Copy PNG');
    expect(compiled.querySelector('.export-actions')?.textContent).toContain('Copy Mermaid');
  });

  it('renders canvas minimap, undo/redo controls, and edge splice triggers', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.canvas-minimap')).toBeTruthy();
    expect(compiled.querySelector('.edge-splice-btn')).toBeTruthy();
    expect(compiled.querySelector('button[aria-label="Undo (Cmd/Ctrl+Z)"]')).toBeTruthy();
    expect(compiled.querySelector('button[aria-label="Redo (Cmd/Ctrl+Shift+Z)"]')).toBeTruthy();
  });

  it('docks the request journey panel inside the workspace instead of over the canvas', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    store.startRequestTrace();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const tracePanel = compiled.querySelector('app-request-trace-panel');
    expect(tracePanel).toBeTruthy();
    expect(tracePanel?.closest('.studio-workspace')).toBeTruthy();
    expect(compiled.querySelector('app-node-inspector')).toBeNull();

    store.stopRequestTrace();
    fixture.detectChanges();
    expect(compiled.querySelector('app-request-trace-panel')).toBeNull();
    expect(compiled.querySelector('app-node-inspector')).toBeTruthy();
  });

  it('opens the API and data design drawer from the top bar', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const designBtn = Array.from(
      compiled.querySelectorAll<HTMLButtonElement>('.actions-group .pill-btn'),
    ).find((button) => button.textContent?.includes('API & Data'));
    expect(designBtn).toBeTruthy();

    designBtn!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    for (let attempt = 0; attempt < 20 && !compiled.querySelector('.design-dialog'); attempt += 1) {
      await new Promise((r) => setTimeout(r, 25));
      fixture.detectChanges();
    }

    expect(store.backendDesignOpen()).toBe(true);
    const drawer = compiled.querySelector('.design-dialog');
    expect(drawer?.textContent).toContain('API & Data Design');
    expect(drawer?.textContent).toContain('/v1/bookings');
    expect(drawer?.textContent).toContain('Create booking hold');
  });

  it('opens the Infrastructure Cost Calculator dialog', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    store.toggleCostDrawer(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.cost-dialog')?.textContent).toContain(
      'Infrastructure Cost Calculator',
    );
  });

  it('uploads a company logo file and updates branding preview', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    store.toggleExportDrawer(true);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const input = compiled.querySelector('#company-logo-input') as HTMLInputElement;
    const svgFile = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>'],
      'logo.svg',
      { type: 'image/svg+xml' },
    );

    Object.defineProperty(input, 'files', { value: [svgFile], configurable: true });
    input.dispatchEvent(new Event('change'));

    for (let attempt = 0; attempt < 20 && !store.branding().logoDataUrl; attempt += 1) {
      await new Promise((r) => setTimeout(r, 10));
    }
    fixture.detectChanges();

    expect(store.branding().logoDataUrl).toContain('data:image/svg+xml');
    expect(compiled.querySelector('.logo-thumb')).toBeTruthy();
  });

  it('toggles the System Design round timer without embedding requirements', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-round-drawer')).toBeNull();

    const toggleBtn = compiled.querySelector('.round-toggle-btn') as HTMLButtonElement;
    expect(toggleBtn).toBeTruthy();
    toggleBtn.click();
    fixture.detectChanges();

    expect(store.roundModeOpen()).toBe(true);
    const drawer = compiled.querySelector('app-round-drawer');
    expect(drawer).toBeTruthy();
    expect(drawer?.textContent).toContain('Round Timer');
    expect(drawer?.textContent).toContain('45:00');
    expect(drawer?.textContent).not.toContain('Functional Requirements');
  });

  it('opens requirements separately from the round timer', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const requirementsBtn = Array.from(
      compiled.querySelectorAll<HTMLButtonElement>('.actions-group .pill-btn'),
    ).find((button) => button.textContent?.trim() === 'Requirements');
    expect(requirementsBtn).toBeTruthy();

    requirementsBtn!.click();
    fixture.detectChanges();

    expect(store.requirementsOpen()).toBe(true);
    expect(store.roundModeOpen()).toBe(false);
    const drawer = compiled.querySelector('app-requirements-drawer');
    expect(drawer).toBeTruthy();
    expect(drawer?.textContent).toContain('Functional Requirements');
    expect(drawer?.textContent).toContain('Non-Functional & SLOs');
    expect(drawer?.textContent).toContain('Readiness');

    const switchToRound = drawer?.querySelector('.switch-btn') as HTMLButtonElement;
    switchToRound.click();
    fixture.detectChanges();

    expect(store.roundModeOpen()).toBe(true);
    expect(store.requirementsOpen()).toBe(false);
    expect(compiled.querySelector('app-round-drawer')).toBeTruthy();
  });

  it('opens the Request Analytics & Graphs drawer from the top bar', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const chartsBtn = Array.from(
      compiled.querySelectorAll<HTMLButtonElement>('.actions-group .pill-btn'),
    ).find((button) => button.textContent?.trim() === 'Charts');
    expect(chartsBtn).toBeTruthy();

    chartsBtn!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    for (let attempt = 0; attempt < 20 && !compiled.querySelector('.charts-dialog'); attempt += 1) {
      await new Promise((r) => setTimeout(r, 25));
      fixture.detectChanges();
    }

    expect(store.chartsDrawerOpen()).toBe(true);
    const dialog = compiled.querySelector('.charts-dialog');
    expect(dialog?.textContent).toContain('Request Analytics & Graphs');
    expect(dialog?.textContent).toContain('Throughput vs Dropped RPS');
    expect(dialog?.textContent).toContain('P95 Latency & Error Rate');
  });

  it('opens the Learn More guide dialog from a palette component info button', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const infoBtn = compiled.querySelector('.palette-info-btn') as HTMLButtonElement;
    expect(infoBtn).toBeTruthy();

    infoBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    for (let attempt = 0; attempt < 20 && !compiled.querySelector('.guide-dialog'); attempt += 1) {
      await new Promise((r) => setTimeout(r, 25));
      fixture.detectChanges();
    }

    expect(store.learnMoreKind()).not.toBeNull();
    const dialog = compiled.querySelector('.guide-dialog');
    expect(dialog?.textContent).toContain('What It Does');
    expect(dialog?.textContent).toContain('Scaling & Bottlenecks');

    const glossaryTab = Array.from(dialog!.querySelectorAll<HTMLButtonElement>('.mode-btn')).find(
      (btn) => btn.textContent?.includes('Glossary'),
    );
    expect(glossaryTab).toBeTruthy();
    glossaryTab!.click();
    fixture.detectChanges();

    expect(store.learnMoreTab()).toBe('glossary');
    expect(dialog?.textContent).toContain('System Design Glossary');
    expect(dialog?.textContent).toContain('Retry Storm');
  });

  it('opens and runs actions from the Cmd/Ctrl+K Command Palette', async () => {
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(StudioStore);
    store.launchSimulator();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    fixture.detectChanges();

    expect(store.commandPaletteOpen()).toBe(true);
    const input = compiled.querySelector('#command-palette-input') as HTMLInputElement;
    expect(input).toBeTruthy();

    input.value = 'charts';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const firstRow = compiled.querySelector('.cmd-row') as HTMLButtonElement;
    expect(firstRow?.textContent).toContain('Request Analytics');
    firstRow.click();
    fixture.detectChanges();

    expect(store.commandPaletteOpen()).toBe(false);
    expect(store.chartsDrawerOpen()).toBe(true);
  });
});
