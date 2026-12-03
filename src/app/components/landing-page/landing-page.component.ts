import { Component, computed, inject, signal } from '@angular/core';
import { SampleScenarioId } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

interface BlueprintPreview {
  id: SampleScenarioId;
  label: string;
  tag: string;
  rps: string;
  p95: string;
  cost: string;
  nodes: { code: string; name: string; accent: string; x: number; y: number }[];
  edges: { d: string }[];
}

const BLUEPRINT_PREVIEWS: BlueprintPreview[] = [
  {
    id: 'ticket-booking',
    label: 'Ticket Booking',
    tag: 'High Contention · ACID + Lock',
    rps: '7,500 RPS',
    p95: '24 ms',
    cost: '$2,931 / mo',
    nodes: [
      { code: 'LB', name: 'Edge LB', accent: 'var(--bw-ink)', x: 24, y: 88 },
      { code: 'API', name: 'Booking Pod', accent: 'var(--bw-ink)', x: 184, y: 36 },
      { code: 'LOCK', name: 'Redis Lock', accent: 'var(--bw-muted)', x: 344, y: 36 },
      { code: 'QUEUE', name: 'Order Kafka', accent: 'var(--bw-muted)', x: 184, y: 144 },
      { code: 'SQL', name: 'Orders DB', accent: 'var(--bw-ink)', x: 344, y: 144 },
    ],
    edges: [
      { d: 'M144 108 C164 108, 164 64, 184 64' },
      { d: 'M144 124 C164 124, 164 172, 184 172' },
      { d: 'M304 64 H344' },
      { d: 'M244 92 V144' },
      { d: 'M304 172 H344' },
    ],
  },
  {
    id: 'url-shortener',
    label: 'URL Shortener',
    tag: 'Read-Heavy · Global Edge',
    rps: '14,000 RPS',
    p95: '11 ms',
    cost: '$1,420 / mo',
    nodes: [
      { code: 'CDN', name: 'Edge CDN', accent: 'var(--bw-muted)', x: 24, y: 88 },
      { code: 'GW', name: 'API Gateway', accent: 'var(--bw-ink)', x: 184, y: 88 },
      { code: 'CACHE', name: 'Redis Hot', accent: 'var(--bw-muted)', x: 344, y: 36 },
      { code: 'SQL', name: 'Key Map DB', accent: 'var(--bw-ink)', x: 344, y: 144 },
    ],
    edges: [
      { d: 'M144 116 H184' },
      { d: 'M304 108 C324 108, 324 64, 344 64' },
      { d: 'M304 124 C324 124, 324 172, 344 172' },
    ],
  },
  {
    id: 'realtime-chat',
    label: 'Real-Time Chat',
    tag: 'Stateful · WebSocket Fan-Out',
    rps: '9,500 RPS',
    p95: '19 ms',
    cost: '$2,180 / mo',
    nodes: [
      { code: 'WAF', name: 'Edge Shield', accent: 'var(--bw-muted)', x: 24, y: 88 },
      { code: 'WS', name: 'Socket Fleet', accent: 'var(--bw-ink)', x: 184, y: 88 },
      { code: 'MQ', name: 'Event Bus', accent: 'var(--bw-muted)', x: 344, y: 36 },
      { code: 'NOSQL', name: 'Msg Store', accent: 'var(--bw-ink)', x: 344, y: 144 },
    ],
    edges: [
      { d: 'M144 116 H184' },
      { d: 'M304 108 C324 108, 324 64, 344 64' },
      { d: 'M304 124 C324 124, 324 172, 344 172' },
    ],
  },
  {
    id: 'video-streaming',
    label: 'Video Streaming',
    tag: '13 Nodes · CDN + Transcode Pipeline',
    rps: '16,000 RPS',
    p95: '31 ms',
    cost: '$7,223 / mo',
    nodes: [
      { code: 'CDN', name: 'Edge CDN PoP', accent: 'var(--bw-ink)', x: 16, y: 36 },
      { code: 'GW', name: 'DRM Gateway', accent: 'var(--bw-ink)', x: 184, y: 88 },
      { code: 'API', name: 'Playback & Ingest', accent: 'var(--bw-muted)', x: 348, y: 36 },
      { code: 'WRK', name: 'FFmpeg + S3', accent: 'var(--bw-ink)', x: 348, y: 144 },
      { code: 'RL', name: 'Upload Quota', accent: 'var(--bw-muted)', x: 16, y: 144 },
    ],
    edges: [
      { d: 'M136 64 C160 64, 160 108, 184 108' },
      { d: 'M136 172 C160 172, 160 124, 184 124' },
      { d: 'M304 108 C326 108, 326 64, 348 64' },
      { d: 'M304 124 C326 124, 326 172, 348 172' },
    ],
  },
  {
    id: 'ecommerce-platform',
    label: 'E-Commerce',
    tag: '12 Nodes · Search + Checkout + Outbox',
    rps: '12,000 RPS',
    p95: '28 ms',
    cost: '$6,812 / mo',
    nodes: [
      { code: 'CDN', name: 'Storefront Edge', accent: 'var(--bw-ink)', x: 16, y: 36 },
      { code: 'RL', name: 'Bot Shield', accent: 'var(--bw-muted)', x: 16, y: 144 },
      { code: 'GW', name: 'API Gateway', accent: 'var(--bw-ink)', x: 184, y: 88 },
      { code: 'IDX', name: 'Catalog + Search', accent: 'var(--bw-muted)', x: 348, y: 36 },
      { code: 'SQL', name: 'Checkout + Kafka', accent: 'var(--bw-ink)', x: 348, y: 144 },
    ],
    edges: [
      { d: 'M136 64 C160 64, 160 108, 184 108' },
      { d: 'M136 172 C160 172, 160 124, 184 124' },
      { d: 'M304 108 C326 108, 326 64, 348 64' },
      { d: 'M304 124 C326 124, 326 172, 348 172' },
    ],
  },
  {
    id: 'event-observability',
    label: 'Observability Mesh',
    tag: '12 Nodes · OTLP + Kafka + Time-Series',
    rps: '22,000 RPS',
    p95: '26 ms',
    cost: '$8,140 / mo',
    nodes: [
      { code: 'LB', name: 'Anycast Ingest', accent: 'var(--bw-ink)', x: 16, y: 88 },
      { code: 'MQ', name: 'Kafka + Quotas', accent: 'var(--bw-muted)', x: 184, y: 36 },
      { code: 'PS', name: 'Alert Pub/Sub', accent: 'var(--bw-muted)', x: 184, y: 144 },
      { code: 'TSDB', name: 'Metrics + Search', accent: 'var(--bw-ink)', x: 348, y: 36 },
      { code: 'S3', name: 'Parquet + Pager', accent: 'var(--bw-ink)', x: 348, y: 144 },
    ],
    edges: [
      { d: 'M136 108 C160 108, 160 64, 184 64' },
      { d: 'M136 124 C160 124, 160 172, 184 172' },
      { d: 'M304 64 H348' },
      { d: 'M304 172 H348' },
    ],
  },
];

@Component({
  selector: 'app-landing-page',
  standalone: true,
  template: `
    <div class="flux-page" [class.dark-theme]="store.theme() === 'dark'">
      <header class="nav-shell">
        <div class="nav-pill">
          <div class="nav-brand">
            <span class="brand-glyph" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                <rect
                  x="3"
                  y="4"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <rect
                  x="14"
                  y="4"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <rect
                  x="8.5"
                  y="14"
                  width="7"
                  height="6"
                  rx="2"
                  stroke="currentColor"
                  stroke-width="2"
                />
                <path d="M6.5 10v2.5h11V10M12 12.5V14" stroke="currentColor" stroke-width="1.75" />
              </svg>
            </span>
            <span class="brand-wordmark">openStudio</span>
            <span class="live-chip">
              <span class="live-dot" aria-hidden="true"></span>
              No Login
            </span>
          </div>

          <nav class="nav-links" aria-label="Section navigation">
            <a href="#workbench" class="nav-anchor">Workbench</a>
            <a href="#capabilities" class="nav-anchor">Capabilities</a>
            <a href="#templates" class="nav-anchor">Blueprints</a>
          </nav>

          <div class="nav-actions">
            <button
              type="button"
              class="theme-pill"
              [attr.aria-label]="
                store.theme() === 'light' ? 'Switch to dark theme' : 'Switch to light theme'
              "
              (click)="store.toggleTheme()"
            >
              {{ store.theme() === 'light' ? '☾' : '☀' }}
            </button>
            <button type="button" class="nav-launch-btn" (click)="store.launchSimulator()">
              Launch
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </header>

      <main class="page-main">
        <section class="hero" aria-labelledby="hero-heading">
          <div class="eyebrow-pill">Zero Login · Browser-Native · B2B Ready</div>

          <h1 id="hero-heading" class="hero-headline">
            Architect systems.<br />
            <span class="headline-accent">Simulate before shipping.</span>
          </h1>

          <p class="hero-lead">
            openStudio is an open system design whiteboard built for clarity. Wire distributed
            topologies, stress-test failover under load, estimate cloud cost, and export watermarked
            PDF reports—right in your browser.
          </p>

          <div class="hero-cta-row">
            <button type="button" class="cta-primary" (click)="store.launchSimulator()">
              Launch openStudio
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              class="cta-secondary"
              (click)="store.launchSimulator(activePreview().id)"
            >
              Open {{ activePreview().label }}
            </button>
          </div>
        </section>

        <section
          id="workbench"
          class="showcase-section"
          aria-label="Interactive architecture preview"
        >
          <div class="showcase-card">
            <div class="showcase-toolbar">
              <div
                class="blueprint-tabs"
                role="tablist"
                aria-label="Preview architecture blueprint"
              >
                @for (item of previews; track item.id) {
                  <button
                    type="button"
                    role="tab"
                    class="tab-pill"
                    [attr.aria-selected]="selectedId() === item.id"
                    [class.active]="selectedId() === item.id"
                    (click)="selectedId.set(item.id)"
                  >
                    {{ item.label }}
                  </button>
                }
              </div>

              <span class="preview-spec-tag">{{ activePreview().tag }}</span>
            </div>

            <div class="showcase-stage">
              <svg
                class="stage-svg"
                viewBox="0 0 490 230"
                role="img"
                [attr.aria-label]="activePreview().label + ' topology preview'"
              >
                <defs>
                  <marker
                    id="flux-stage-arrow"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,1 L7,4 L0,7 Z" fill="var(--bw-ink)" />
                  </marker>
                </defs>

                @for (edge of activePreview().edges; track edge.d) {
                  <path
                    class="stage-wire"
                    [attr.d]="edge.d"
                    stroke="var(--bw-ink-secondary)"
                    stroke-width="1.75"
                    fill="none"
                    marker-end="url(#flux-stage-arrow)"
                  />
                }

                @for (node of activePreview().nodes; track node.code + node.x) {
                  <g [attr.transform]="'translate(' + node.x + ',' + node.y + ')'">
                    <rect
                      width="120"
                      height="56"
                      rx="16"
                      fill="var(--bw-surface)"
                      stroke="var(--bw-border-strong)"
                      stroke-width="1.25"
                    />
                    <text
                      x="14"
                      y="23"
                      font-family="var(--font-mono)"
                      font-size="10"
                      font-weight="600"
                      [attr.fill]="node.accent"
                    >
                      {{ node.code }}
                    </text>
                    <text
                      x="14"
                      y="41"
                      font-family="var(--font-sans)"
                      font-size="12"
                      font-weight="600"
                      fill="var(--bw-ink)"
                    >
                      {{ node.name }}
                    </text>
                  </g>
                }
              </svg>
            </div>

            <div class="showcase-footer">
              <div class="telemetry-pills">
                <div class="tele-pill">
                  <span class="tele-label">Throughput</span>
                  <strong class="tele-value">{{ activePreview().rps }}</strong>
                </div>
                <div class="tele-pill">
                  <span class="tele-label">P95 Latency</span>
                  <strong class="tele-value">{{ activePreview().p95 }}</strong>
                </div>
                <div class="tele-pill tele-pill-accent">
                  <span class="tele-label">Est. Cost</span>
                  <strong class="tele-value">{{ activePreview().cost }}</strong>
                </div>
              </div>

              <button
                type="button"
                class="stage-launch-link"
                (click)="store.launchSimulator(activePreview().id)"
              >
                Simulate {{ activePreview().label }} in Studio →
              </button>
            </div>
          </div>
        </section>

        <section id="capabilities" class="bento-section" aria-labelledby="cap-title">
          <div class="section-intro">
            <h2 id="cap-title" class="section-heading">Minimal surface. Full-stack rigor.</h2>
            <p class="section-copy">
              Every essential architecture tool combined into one clean workspace—without sign-ups,
              subscriptions, or AI lockouts.
            </p>
          </div>

          <div class="bento-grid">
            <article class="bento-card bento-wide">
              <div class="bento-visual visual-topology" aria-hidden="true">
                <span class="chip chip-blue">16 Cloud Nodes</span>
                <span class="chip">HTTP · gRPC · WS</span>
                <span class="chip chip-teal">Chaos Failover</span>
              </div>
              <h3>Dot-to-Dot Canvas & Live Chaos</h3>
              <p>
                Drag CDNs, WAFs, API Gateways, microservices, Redis clusters, queues, and stores
                onto a clean canvas. Sweep load to watch queue backlogs and inject node outages in
                one click.
              </p>
            </article>

            <article class="bento-card">
              <div class="bento-visual visual-cost" aria-hidden="true">
                <span class="mono-stat">$/mo · $/1M</span>
              </div>
              <h3>Infra Cost Modeling</h3>
              <p>
                Compare Cloud Managed, Hybrid, or Bare Metal run rates with per-service unit pricing
                and egress math.
              </p>
            </article>

            <article class="bento-card">
              <div class="bento-visual visual-export" aria-hidden="true">
                <span class="stamp-preview">CONFIDENTIAL</span>
              </div>
              <h3>Watermarked B2B Export</h3>
              <p>
                Embed your company logo, stamp custom watermarks, toggle TCO tables, and export PDF,
                SVG, HTML, or WebM video.
              </p>
            </article>

            <article id="templates" class="bento-card bento-wide bento-templates">
              <div class="templates-header">
                <div>
                  <h3>Jump right into a blueprint</h3>
                  <p>Start with a calibrated topology or launch a blank open board.</p>
                </div>
                <button
                  type="button"
                  class="cta-secondary cta-compact"
                  (click)="store.launchSimulator()"
                >
                  Open Blank Studio
                </button>
              </div>

              <div class="blueprint-rows">
                @for (item of previews; track item.id) {
                  <button
                    type="button"
                    class="blueprint-row"
                    (click)="store.launchSimulator(item.id)"
                  >
                    <span class="bp-left">
                      <span class="bp-title">{{ item.label }}</span>
                      <span class="bp-tag">{{ item.tag }}</span>
                    </span>
                    <span class="bp-right">
                      <span class="bp-metric">{{ item.rps }}</span>
                      <span class="bp-metric">{{ item.cost }}</span>
                      <span class="bp-arrow" aria-hidden="true">→</span>
                    </span>
                  </button>
                }
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer class="page-footer">
        <div class="footer-bar">
          <div class="footer-brand">
            <strong>openStudio</strong>
            <span>Open System Design Simulator</span>
          </div>
          <div class="footer-author">Developed by <strong>Bharat Pahwa</strong></div>
        </div>
      </footer>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
    }

    .flux-page {
      --bw-bg: #f6f6f7;
      --bw-surface: #ffffff;
      --bw-elevated: #efeff2;
      --bw-hover: #e4e4e8;
      --bw-canvas: #fafafa;
      --bw-dot: #d4d4d8;
      --bw-border: rgb(9 9 11 / 0.1);
      --bw-border-strong: rgb(9 9 11 / 0.22);
      --bw-ink: #09090b;
      --bw-ink-secondary: #3f3f46;
      --bw-muted: #71717a;
      --bw-solid-bg: #09090b;
      --bw-solid-hover: #27272a;
      --bw-solid-ink: #ffffff;

      min-block-size: 100dvh;
      display: flex;
      flex-direction: column;
      background: var(--bw-bg);
      color: var(--bw-ink);
    }

    .flux-page.dark-theme {
      --bw-bg: #09090b;
      --bw-surface: #111114;
      --bw-elevated: #1b1b20;
      --bw-hover: #27272e;
      --bw-canvas: #0d0d10;
      --bw-dot: #2c2c34;
      --bw-border: rgb(255 255 255 / 0.12);
      --bw-border-strong: rgb(255 255 255 / 0.25);
      --bw-ink: #ffffff;
      --bw-ink-secondary: #d4d4d8;
      --bw-muted: #a1a1aa;
      --bw-solid-bg: #ffffff;
      --bw-solid-hover: #e4e4e7;
      --bw-solid-ink: #09090b;
    }

    /* Floating Minimal Glass Pill Navbar */
    .nav-shell {
      position: sticky;
      top: 0;
      z-index: 40;
      padding: 0.875rem 1.25rem 0;
    }

    .nav-pill {
      max-inline-size: 980px;
      margin-inline: auto;
      padding: 0.5rem 0.625rem 0.5rem 0.875rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--bw-border);
      background: color-mix(in oklab, var(--bw-surface) 84%, transparent);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }

    .nav-brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .brand-glyph {
      inline-size: 2rem;
      block-size: 2rem;
      border-radius: var(--radius-pill);
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .brand-wordmark {
      font-family: var(--font-display);
      font-size: 1.0625rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--bw-ink);
    }

    .live-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.2rem 0.625rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      border: 1px solid var(--bw-border);
    }

    .live-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 999px;
      background: var(--bw-ink);
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 1.375rem;
    }

    .nav-anchor {
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--bw-muted);
      text-decoration: none;
      transition: color 140ms ease;
    }

    .nav-anchor:hover {
      color: var(--bw-ink);
    }

    .nav-actions {
      display: flex;
      align-items: center;
      gap: 0.375rem;
    }

    .theme-pill {
      font: inherit;
      font-size: 0.875rem;
      min-inline-size: 2.25rem;
      min-block-size: 2.25rem;
      border-radius: var(--radius-pill);
      border: 1px solid var(--bw-border);
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      cursor: pointer;
      display: grid;
      place-items: center;
      transition:
        background-color 140ms ease,
        color 140ms ease;
    }

    .theme-pill:hover {
      background: var(--bw-hover);
      color: var(--bw-ink);
    }

    .nav-launch-btn {
      font: inherit;
      font-size: 0.84375rem;
      font-weight: 600;
      padding: 0.5rem 1.0625rem;
      min-block-size: 2.25rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      transition:
        background-color 140ms ease,
        transform 100ms ease;
    }

    .nav-launch-btn:hover {
      background: var(--bw-solid-hover);
    }

    .nav-launch-btn:active {
      transform: scale(0.98);
    }

    /* Main Content Container */
    .page-main {
      flex: 1;
      max-inline-size: 1020px;
      inline-size: 100%;
      margin-inline: auto;
      padding: 3.5rem 1.25rem 4rem;
      display: flex;
      flex-direction: column;
      gap: 4.5rem;
    }

    /* Centered Editorial Minimal Hero */
    .hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 1.375rem;
    }

    .eyebrow-pill {
      font-size: 0.78125rem;
      font-weight: 600;
      padding: 0.35rem 0.9375rem;
      border-radius: var(--radius-pill);
      background: var(--bw-surface);
      border: 1px solid var(--bw-border);
      color: var(--bw-ink-secondary);
    }

    .hero-headline {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(2.25rem, 1.4rem + 3.4vw, 3.85rem);
      font-weight: 800;
      line-height: 1.06;
      letter-spacing: -0.04em;
      text-wrap: balance;
      color: var(--bw-ink);
    }

    .headline-accent {
      color: var(--bw-muted);
    }

    .hero-lead {
      margin: 0;
      max-inline-size: 54ch;
      font-size: 1.0625rem;
      line-height: 1.6;
      text-wrap: pretty;
      color: var(--bw-ink-secondary);
    }

    .hero-cta-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.75rem;
      padding-top: 0.375rem;
    }

    .cta-primary,
    .cta-secondary {
      font: inherit;
      font-size: 0.9375rem;
      font-weight: 600;
      padding: 0.78rem 1.5rem;
      min-block-size: 2.875rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      transition:
        background-color 140ms ease,
        border-color 140ms ease,
        transform 100ms ease;
    }

    .cta-primary:active,
    .cta-secondary:active {
      transform: scale(0.985);
    }

    .cta-primary {
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
    }

    .cta-primary:hover {
      background: var(--bw-solid-hover);
    }

    .cta-secondary {
      background: var(--bw-surface);
      border-color: var(--bw-border-strong);
      color: var(--bw-ink);
    }

    .cta-secondary:hover {
      background: var(--bw-elevated);
    }

    .cta-compact {
      font-size: 0.8125rem;
      padding: 0.5rem 1.0625rem;
      min-block-size: 2.25rem;
    }

    /* Interactive Topology Preview Card */
    .showcase-card {
      background: var(--bw-surface);
      border: 1px solid var(--bw-border);
      border-radius: 28px;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.875rem;
    }

    .showcase-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.125rem 0.25rem;
    }

    .blueprint-tabs {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.25rem;
      padding: 0.25rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
    }

    .tab-pill {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 550;
      padding: 0.375rem 0.9375rem;
      border-radius: var(--radius-pill);
      border: 1px solid transparent;
      background: transparent;
      color: var(--bw-muted);
      cursor: pointer;
      transition:
        background-color 140ms ease,
        color 140ms ease;
    }

    .tab-pill:hover {
      color: var(--bw-ink);
    }

    .tab-pill.active {
      background: var(--bw-surface);
      color: var(--bw-ink);
      border-color: var(--bw-border);
      font-weight: 650;
    }

    .preview-spec-tag {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 500;
      padding: 0.3rem 0.75rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      color: var(--bw-ink-secondary);
      border: 1px solid var(--bw-border);
    }

    .showcase-stage {
      border-radius: 20px;
      border: 1px solid var(--bw-border);
      background-color: var(--bw-canvas);
      background-image: radial-gradient(var(--bw-dot) 1.2px, transparent 1.2px);
      background-size: 20px 20px;
      padding: 1rem;
    }

    .stage-svg {
      display: block;
      inline-size: 100%;
      block-size: auto;
      max-inline-size: 720px;
      margin-inline: auto;
    }

    .stage-wire {
      stroke-dasharray: 6 5;
      animation: stagePulse 1.6s linear infinite;
    }

    @keyframes stagePulse {
      to {
        stroke-dashoffset: -22;
      }
    }

    .showcase-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.125rem 0.25rem;
    }

    .telemetry-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .tele-pill {
      display: inline-flex;
      align-items: baseline;
      gap: 0.45rem;
      padding: 0.375rem 0.875rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
    }

    .tele-label {
      font-size: 0.75rem;
      color: var(--bw-muted);
    }

    .tele-value {
      font-family: var(--font-mono);
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--bw-ink);
    }

    .tele-pill-accent {
      background: var(--bw-solid-bg);
      border-color: transparent;
    }

    .tele-pill-accent .tele-label,
    .tele-pill-accent .tele-value {
      color: var(--bw-solid-ink);
    }

    .stage-launch-link {
      font: inherit;
      font-size: 0.84375rem;
      font-weight: 600;
      color: var(--bw-ink);
      background: transparent;
      border: none;
      padding: 0.375rem 0.5rem;
      cursor: pointer;
    }

    .stage-launch-link:hover {
      text-decoration: underline;
    }

    /* Bento Grid Section */
    .bento-section {
      display: flex;
      flex-direction: column;
      gap: 1.75rem;
    }

    .section-intro {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      max-inline-size: 52ch;
    }

    .section-heading {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.5rem, 1.2rem + 1.5vw, 2.15rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.15;
      color: var(--bw-ink);
    }

    .section-copy {
      margin: 0;
      font-size: 0.96875rem;
      line-height: 1.55;
      color: var(--bw-ink-secondary);
      text-wrap: pretty;
    }

    .bento-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
    }

    .bento-card {
      background: var(--bw-surface);
      border: 1px solid var(--bw-border);
      border-radius: 26px;
      padding: 1.625rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .bento-wide {
      grid-column: span 2;
    }

    .bento-card h3 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.125rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--bw-ink);
    }

    .bento-card p {
      margin: 0;
      font-size: 0.925rem;
      line-height: 1.55;
      color: var(--bw-ink-secondary);
      max-inline-size: 60ch;
      text-wrap: pretty;
    }

    .bento-visual {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 0.25rem;
    }

    .chip {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 500;
      padding: 0.3rem 0.75rem;
      border-radius: var(--radius-pill);
      background: var(--bw-elevated);
      border: 1px solid var(--bw-border);
      color: var(--bw-ink-secondary);
    }

    .chip-blue {
      background: var(--bw-solid-bg);
      border-color: transparent;
      color: var(--bw-solid-ink);
    }

    .chip-teal {
      background: var(--bw-surface);
      border-color: var(--bw-border-strong);
      color: var(--bw-ink);
    }

    .mono-stat {
      font-family: var(--font-mono);
      font-size: 0.9375rem;
      font-weight: 600;
      padding: 0.375rem 0.875rem;
      border-radius: var(--radius-pill);
      background: var(--bw-solid-bg);
      color: var(--bw-solid-ink);
    }

    .stamp-preview {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.08em;
      padding: 0.35rem 0.875rem;
      border-radius: var(--radius-pill);
      border: 1px dashed var(--bw-border-strong);
      color: var(--bw-ink-secondary);
      background: var(--bw-elevated);
    }

    /* Minimal Blueprint List Inside Bento Card */
    .templates-header {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .templates-header p {
      margin-top: 0.25rem;
    }

    .blueprint-rows {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 0.375rem;
    }

    .blueprint-row {
      font: inherit;
      inline-size: 100%;
      padding: 0.875rem 1.125rem;
      border-radius: var(--radius-md);
      border: 1px solid var(--bw-border);
      background: var(--bw-elevated);
      color: var(--bw-ink);
      cursor: pointer;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      text-align: start;
      transition:
        background-color 140ms ease,
        border-color 140ms ease;
    }

    .blueprint-row:hover {
      background: var(--bw-hover);
      border-color: var(--bw-border-strong);
    }

    .bp-left {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.625rem;
    }

    .bp-title {
      font-weight: 600;
      font-size: 0.9375rem;
    }

    .bp-tag {
      font-size: 0.8125rem;
      color: var(--bw-muted);
    }

    .bp-right {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .bp-metric {
      font-family: var(--font-mono);
      font-size: 0.75rem;
      padding: 0.22rem 0.625rem;
      border-radius: var(--radius-pill);
      background: var(--bw-surface);
      border: 1px solid var(--bw-border);
      color: var(--bw-ink-secondary);
    }

    .bp-arrow {
      font-size: 1rem;
      color: var(--bw-ink);
      margin-inline-start: 0.25rem;
    }

    /* Footer */
    .page-footer {
      border-top: 1px solid var(--bw-border);
      background: var(--bw-surface);
    }

    .footer-bar {
      max-inline-size: 1020px;
      margin-inline: auto;
      padding: 1.25rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      font-size: 0.84375rem;
      color: var(--bw-muted);
    }

    .footer-brand {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .footer-brand strong,
    .footer-author strong {
      color: var(--bw-ink);
      font-weight: 650;
    }

    @media (prefers-reduced-motion: reduce) {
      .stage-wire {
        animation: none;
        stroke-dasharray: none;
      }

      .nav-anchor,
      .theme-pill,
      .nav-launch-btn,
      .cta-primary,
      .cta-secondary,
      .tab-pill,
      .blueprint-row {
        transition: none;
      }
    }

    @media (max-width: 760px) {
      .nav-links,
      .live-chip {
        display: none;
      }

      .page-main {
        padding-block: 2.25rem 3rem;
        gap: 3rem;
      }

      .bento-grid {
        grid-template-columns: 1fr;
      }

      .bento-wide {
        grid-column: span 1;
      }
    }
  `,
})
export class LandingPageComponent {
  protected readonly store = inject(StudioStore);
  protected readonly previews = BLUEPRINT_PREVIEWS;
  protected readonly selectedId = signal<SampleScenarioId>('ticket-booking');

  protected readonly activePreview = computed(
    () => this.previews.find((p) => p.id === this.selectedId()) ?? this.previews[0],
  );
}
