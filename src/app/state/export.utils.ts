import {
  ApiEndpoint,
  ArchEdge,
  ArchNode,
  CapacityEstimates,
  DataEntity,
  InfraCostBreakdown,
  PALETTE_CATALOG,
  PortSide,
  ProjectBranding,
  RoundChecklistItem,
  SystemTelemetrySummary,
  resolveCloudServicePreset,
} from '../models/architecture.models';
import { formatCompactRps as formatRps } from '../utils/format.utils';

const NODE_WIDTH = 276;
const NODE_HEIGHT = 116;
const HEADER_HEIGHT = 64;
const PADDING = 48;

interface GeometryResult {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  edges: {
    edge: ArchEdge;
    path: string;
    p1: { x: number; y: number };
    c1: { x: number; y: number };
    c2: { x: number; y: number };
    p2: { x: number; y: number };
    labelX: number;
    labelY: number;
    rps: number;
    status: string;
    durationSec: number;
  }[];
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function companyInitials(companyName: string): string {
  const words = companyName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'SD';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getPortCoords(
  node: ArchNode,
  port: PortSide,
  offsetX: number,
  offsetY: number,
): { x: number; y: number } {
  const x = node.x + offsetX;
  const y = node.y + offsetY;
  switch (port) {
    case 'top':
      return { x: x + NODE_WIDTH / 2, y };
    case 'right':
      return { x: x + NODE_WIDTH, y: y + NODE_HEIGHT / 2 };
    case 'bottom':
      return { x: x + NODE_WIDTH / 2, y: y + NODE_HEIGHT };
    case 'left':
      return { x, y: y + NODE_HEIGHT / 2 };
  }
}

function offsetControl(
  x: number,
  y: number,
  port: PortSide,
  offset: number,
): { x: number; y: number } {
  switch (port) {
    case 'top':
      return { x, y: y - offset };
    case 'right':
      return { x: x + offset, y };
    case 'bottom':
      return { x, y: y + offset };
    case 'left':
      return { x: x - offset, y };
  }
}

function computeDiagramGeometry(
  nodes: ArchNode[],
  edges: ArchEdge[],
  telemetry: SystemTelemetrySummary,
): GeometryResult {
  if (nodes.length === 0) {
    return {
      width: 780,
      height: 380,
      offsetX: 0,
      offsetY: HEADER_HEIGHT,
      edges: [],
    };
  }

  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + NODE_WIDTH));
  const maxY = Math.max(...nodes.map((n) => n.y + NODE_HEIGHT));

  const offsetX = PADDING - minX;
  const offsetY = PADDING + HEADER_HEIGHT - minY;
  const width = Math.max(760, maxX - minX + PADDING * 2);
  const height = Math.max(400, maxY - minY + PADDING * 2 + HEADER_HEIGHT);

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const computedEdges: GeometryResult['edges'] = [];

  for (const edge of edges) {
    const source = nodeMap.get(edge.sourceId);
    const target = nodeMap.get(edge.targetId);
    if (!source || !target) continue;

    const dx = target.x + NODE_WIDTH / 2 - (source.x + NODE_WIDTH / 2);
    const dy = target.y + NODE_HEIGHT / 2 - (source.y + NODE_HEIGHT / 2);

    const sPort: PortSide =
      edge.sourcePort ??
      (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top');
    const tPort: PortSide =
      edge.targetPort ??
      (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom');

    const p1 = getPortCoords(source, sPort, offsetX, offsetY);
    const p2 = getPortCoords(target, tPort, offsetX, offsetY);
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const curve = Math.max(42, Math.min(130, dist * 0.42));
    const c1 = offsetControl(p1.x, p1.y, sPort, curve);
    const c2 = offsetControl(p2.x, p2.y, tPort, curve);

    const path = `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
    const edgeMetric = telemetry.edgeMetrics[edge.id];
    const rps = edgeMetric?.rps ?? 0;
    const status = edgeMetric?.status ?? 'idle';
    const durationSec =
      rps > 0
        ? Number(
            Math.max(0.55, Math.min(2.4, 2.8 - Math.log10(Math.max(100, rps)) * 0.4)).toFixed(2),
          )
        : 2.0;

    computedEdges.push({
      edge,
      path,
      p1,
      c1,
      c2,
      p2,
      labelX: (p1.x + p2.x) / 2,
      labelY: (p1.y + p2.y) / 2,
      rps,
      status,
      durationSec,
    });
  }

  return { width, height, offsetX, offsetY, edges: computedEdges };
}

export function buildAnimatedSvg(
  nodes: ArchNode[],
  edges: ArchEdge[],
  telemetry: SystemTelemetrySummary,
  theme: 'light' | 'dark',
  branding: ProjectBranding,
): string {
  const geom = computeDiagramGeometry(nodes, edges, telemetry);
  const isDark = theme === 'dark';

  const bg = isDark ? '#0b0b0e' : '#ffffff';
  const dotColor = isDark ? '#2c2c34' : '#d4d4d8';
  const cardBg = isDark ? '#16161b' : '#ffffff';
  const elevatedBg = isDark ? '#1c1c21' : '#efeff2';
  const border = isDark ? '#34343a' : '#e0e2e5';
  const nodeBorder = isDark ? '#787886' : '#b4b4bd';
  const textPrimary = isDark ? '#f5f5f7' : '#1d1d1f';
  const textSecondary = isDark ? '#d1d1d6' : '#424245';
  const textMuted = isDark ? '#98989d' : '#6e6e73';
  const accent = isDark ? '#0a84ff' : '#1a73e8';
  const okColor = isDark ? '#30d158' : '#188038';
  const warnColor = isDark ? '#ff9f0a' : '#e37400';
  const errColor = isDark ? '#ff453a' : '#d93025';
  const idleEdge = isDark ? '#636366' : '#9aa0a6';

  const edgeColorFor = (status: string) => {
    if (status === 'congested' || status === 'broken') return errColor;
    if (status === 'heavy') return warnColor;
    if (status === 'flowing') return accent;
    return idleEdge;
  };

  const edgeParts = geom.edges
    .map((item) => {
      const color = edgeColorFor(item.status);
      const isAsync = item.edge.protocol === 'async-queue' || item.edge.protocol === 'replication';
      const baseDash =
        item.status === 'congested' || item.status === 'broken'
          ? 'stroke-dasharray="5 4"'
          : isAsync
            ? 'stroke-dasharray="6 5"'
            : '';

      const animatedOverlay =
        item.rps > 0 && item.status !== 'broken'
          ? `
        <path d="${item.path}" fill="none" stroke="${color}" stroke-width="2.2" stroke-dasharray="4 14" opacity="0.9">
          <animate attributeName="stroke-dashoffset" from="36" to="0" dur="${item.durationSec}s" repeatCount="indefinite" />
        </path>
        <circle r="4" fill="${color}">
          <animateMotion dur="${item.durationSec}s" repeatCount="indefinite" path="${item.path}" />
        </circle>
        <circle r="3" fill="${color}" opacity="0.65">
          <animateMotion dur="${item.durationSec}s" begin="-${(item.durationSec / 2).toFixed(2)}s" repeatCount="indefinite" path="${item.path}" />
        </circle>`
          : '';

      const multLabel =
        typeof item.edge.multiplier === 'number' && item.edge.multiplier !== 1
          ? ` (${item.edge.multiplier}×)`
          : '';
      const baseLabel = `${item.edge.label || 'Edge'}${multLabel}`;
      const pillText =
        item.status === 'broken'
          ? `${baseLabel} · DOWN`
          : item.rps > 0
            ? `${baseLabel} · ${formatRps(item.rps)}/s`
            : baseLabel;
      const pillWidth = Math.max(70, pillText.length * 6.4 + 20);

      return `
      <g>
        <path d="${item.path}" fill="none" stroke="${color}" stroke-opacity="0.78" stroke-width="2.25" ${baseDash} marker-end="url(#arrow-${item.status})" />
        ${animatedOverlay}
        <rect x="${item.labelX - pillWidth / 2}" y="${item.labelY - 11}" width="${pillWidth}" height="22" rx="11" fill="${cardBg}" stroke="${border}" stroke-width="1" />
        <text x="${item.labelX}" y="${item.labelY + 3.5}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="10.5" font-weight="600" fill="${item.status === 'broken' ? errColor : textSecondary}">${escapeXml(pillText)}</text>
      </g>`;
    })
    .join('\n');

  const nodeParts = nodes
    .map((node) => {
      const x = node.x + geom.offsetX;
      const y = node.y + geom.offsetY;
      const meta = PALETTE_CATALOG.find((p) => p.kind === node.kind) ?? PALETTE_CATALOG[0];
      const svc = resolveCloudServicePreset(node.kind, node.serviceId);
      const metric = telemetry.nodeMetrics[node.id];
      const status = metric?.status ?? 'healthy';
      const util = metric?.utilizationPct ?? 0;
      const incoming = metric?.incomingRps ?? 0;
      const maxCap = metric?.maxCapacityRps ?? node.replicas * node.capacityPerReplica;

      const nodeStroke =
        status === 'overloaded' || status === 'offline'
          ? errColor
          : status === 'elevated'
            ? warnColor
            : nodeBorder;
      const barColor =
        status === 'overloaded' ? errColor : status === 'elevated' ? warnColor : accent;
      const barFillWidth = Math.round((Math.min(100, util) / 100) * (NODE_WIDTH - 28));
      const strokeDash = node.isFailed ? 'stroke-dasharray="5 4"' : '';

      const metricsSvg = node.isFailed
        ? `<rect x="${x + 14}" y="${y + 74}" width="${NODE_WIDTH - 28}" height="22" rx="11" fill="${isDark ? '#3a1f1f' : '#fce8e6'}" />
           <text x="${x + NODE_WIDTH / 2}" y="${y + 89}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="10.5" font-weight="700" fill="${errColor}">OFFLINE</text>`
        : `<text x="${x + 14}" y="${y + 78}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="500" fill="${textSecondary}">${formatRps(incoming)} / ${formatRps(maxCap)} req/s</text>
           <text x="${x + NODE_WIDTH - 14}" y="${y + 78}" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="700" fill="${status === 'overloaded' ? errColor : status === 'elevated' ? warnColor : okColor}">${util}%</text>
           <rect x="${x + 14}" y="${y + 88}" width="${NODE_WIDTH - 28}" height="5" rx="2.5" fill="${elevatedBg}" />
           <rect x="${x + 14}" y="${y + 88}" width="${Math.max(4, barFillWidth)}" height="5" rx="2.5" fill="${barColor}" />`;

      return `
      <g opacity="${node.isFailed ? '0.75' : '1'}">
        <rect x="${x}" y="${y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="18" fill="${cardBg}" stroke="${nodeStroke}" stroke-width="${status === 'overloaded' ? 2 : 1.5}" ${strokeDash} />
        <rect x="${x + 13}" y="${y + 13}" width="36" height="22" rx="7" fill="${svc.badgeColor}" />
        <text x="${x + 31}" y="${y + 27.5}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="9.5" font-weight="700" fill="#ffffff">${escapeXml(svc.shortCode)}</text>
        <text x="${x + 56}" y="${y + 28}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="12" font-weight="600" fill="${textPrimary}">${escapeXml(node.label)}</text>
        <text x="${x + 14}" y="${y + 52}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="10.5" font-weight="500" fill="${textSecondary}">${escapeXml(svc.provider + ' · ' + (node.serviceName || svc.name))}</text>
        <rect x="${x + NODE_WIDTH - 42}" y="${y + 14}" width="28" height="20" rx="10" fill="${elevatedBg}" />
        <text x="${x + NODE_WIDTH - 28}" y="${y + 27.5}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="10.5" font-weight="600" fill="${textSecondary}">${node.replicas}x</text>
        ${metricsSvg}
      </g>`;
    })
    .join('\n');

  const safeTitle = branding.projectTitle.trim() || 'System Architecture';
  const safeCompany = branding.companyName.trim() || 'Open System Design Studio';
  const logoSvg = branding.logoDataUrl
    ? `<rect x="20" y="14" width="36" height="36" rx="9" fill="${elevatedBg}" />
       <image href="${escapeXml(branding.logoDataUrl)}" x="23" y="17" width="30" height="30" preserveAspectRatio="xMidYMid meet" />`
    : `<rect x="20" y="14" width="36" height="36" rx="10" fill="${accent}" />
       <text x="38" y="36" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="13" font-weight="700" fill="#ffffff">${escapeXml(companyInitials(safeCompany))}</text>`;

  const safeWatermark = branding.watermarkText?.trim();
  const watermarkSvg = safeWatermark
    ? `<text x="${geom.width / 2}" y="${(geom.height + HEADER_HEIGHT) / 2}" text-anchor="middle" transform="rotate(-22 ${geom.width / 2} ${(geom.height + HEADER_HEIGHT) / 2})" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="42" font-weight="800" letter-spacing="8" fill="${textPrimary}" opacity="0.06">${escapeXml(safeWatermark.toUpperCase())}</text>`
    : '';

  const headerMetrics = `${formatRps(telemetry.deliveredRps)}/${formatRps(telemetry.targetRps)} req/s  ·  P95 ${telemetry.p95LatencyMs}ms  ·  Err ${telemetry.errorRatePct}%`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${geom.width} ${geom.height}" width="${geom.width}" height="${geom.height}">
  <defs>
    <pattern id="dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="12" cy="12" r="1.1" fill="${dotColor}" />
    </pattern>
    <marker id="arrow-flowing" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${accent}" />
    </marker>
    <marker id="arrow-heavy" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${warnColor}" />
    </marker>
    <marker id="arrow-congested" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${errColor}" />
    </marker>
    <marker id="arrow-broken" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${errColor}" />
    </marker>
    <marker id="arrow-idle" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${idleEdge}" />
    </marker>
  </defs>

  <rect width="100%" height="100%" fill="${bg}" />
  <rect width="100%" height="100%" fill="url(#dot-grid)" />
  ${watermarkSvg}

  <rect x="0" y="0" width="${geom.width}" height="${HEADER_HEIGHT}" fill="${cardBg}" />
  <line x1="0" y1="${HEADER_HEIGHT}" x2="${geom.width}" y2="${HEADER_HEIGHT}" stroke="${border}" stroke-width="1" />
  ${logoSvg}
  <text x="66" y="29" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="14" font-weight="650" fill="${textPrimary}">${escapeXml(safeTitle)}</text>
  <text x="66" y="46" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="500" fill="${textMuted}">${escapeXml(safeCompany)}${branding.author ? ` · ${escapeXml(branding.author)}` : ''}</text>
  <text x="${geom.width - 24}" y="36" text-anchor="end" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="12" font-weight="600" fill="${telemetry.errorRatePct > 0 ? errColor : okColor}">${escapeXml(headerMetrics)}</text>

  ${edgeParts}
  ${nodeParts}
</svg>`;
}

export function buildBrandedReportHtml(
  svgMarkup: string,
  branding: ProjectBranding,
  nodes: ArchNode[],
  edges: ArchEdge[],
  telemetry: SystemTelemetrySummary,
  capacity: CapacityEstimates,
  costBreakdown?: InfraCostBreakdown,
  roundChecklist?: RoundChecklistItem[],
  apiEndpoints?: ApiEndpoint[],
  dataEntities?: DataEntity[],
): string {
  const title = escapeXml(branding.projectTitle.trim() || 'System Architecture Report');
  const company = escapeXml(branding.companyName.trim() || 'Open System Design Studio');
  const author = escapeXml(branding.author.trim() || 'Solutions Engineering');
  const client = branding.clientName.trim()
    ? `Prepared for ${escapeXml(branding.clientName.trim())} · `
    : '';
  const dateStr = escapeXml(
    new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
  );

  const logoBlock = branding.logoDataUrl
    ? `<img src="${escapeXml(branding.logoDataUrl)}" alt="${company} logo" class="brand-logo" />`
    : `<div class="brand-monogram">${escapeXml(companyInitials(branding.companyName))}</div>`;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const includeCosting = branding.includeCostingInReport !== false;
  const watermarkText = branding.watermarkText?.trim() ?? '';
  const watermarkHtml = watermarkText
    ? `<div class="watermark-overlay" aria-hidden="true">${escapeXml(watermarkText.toUpperCase())}</div>`
    : '';

  const adrText = branding.adrNotes?.trim() ?? '';
  const adrSectionHtml = adrText
    ? `<section class="card">
        <h2>Architecture Decisions &amp; Trade-offs (ADR)</h2>
        <p class="summary-text" style="margin-top:0;white-space:pre-line;">${escapeXml(adrText)}</p>
      </section>`
    : '';

  const checklistRows =
    roundChecklist && roundChecklist.length > 0
      ? roundChecklist
          .map(
            (item) =>
              `<tr><td><strong>${item.type === 'functional' ? 'Functional' : 'Non-Functional / SLO'}</strong></td><td>${escapeXml(item.text)}</td><td>${item.checked ? 'Verified' : 'Pending'}</td></tr>`,
          )
          .join('\n')
      : '';
  const checklistSectionHtml = checklistRows
    ? `<section class="card">
        <h2>Functional &amp; Non-Functional Requirements (${roundChecklist!.filter((i) => i.checked).length}/${roundChecklist!.length} Verified)</h2>
        <table>
          <thead><tr><th>Category</th><th>Requirement / SLO</th><th>Status</th></tr></thead>
          <tbody>${checklistRows}</tbody>
        </table>
      </section>`
    : '';

  const costCategoryRows = costBreakdown
    ? costBreakdown.byCategory
        .map(
          (c) =>
            `<tr><td><strong>${escapeXml(c.category)}</strong></td><td>$${c.amountUsd.toLocaleString()}/mo</td><td>${c.pct}%</td></tr>`,
        )
        .join('\n')
    : '';

  const costSectionHtml =
    includeCosting && costBreakdown
      ? `<section class="card">
          <h2>Infrastructure Cost Breakdown (${escapeXml(costBreakdown.architectureLabel)} · ${costBreakdown.azMode === 'multi-az' ? 'Multi-AZ HA' : 'Single-AZ'})</h2>
          <div class="kpi-grid" style="margin-bottom: 14px;">
            <div class="kpi"><span class="kpi-label">Services Monthly</span><strong class="kpi-val">$${costBreakdown.servicesMonthlyUsd.toLocaleString()}/mo</strong></div>
            <div class="kpi"><span class="kpi-label">Data Egress</span><strong class="kpi-val">$${costBreakdown.egressMonthlyUsd.toLocaleString()}/mo</strong></div>
            <div class="kpi"><span class="kpi-label">Control Plane</span><strong class="kpi-val">$${costBreakdown.controlPlaneMonthlyUsd.toLocaleString()}/mo</strong></div>
            <div class="kpi"><span class="kpi-label">Cost / 1M Req</span><strong class="kpi-val">$${costBreakdown.costPerMillionRequestsUsd}</strong></div>
          </div>
          <table>
            <thead><tr><th>Category</th><th>Monthly Cost</th><th>Share</th></tr></thead>
            <tbody>${costCategoryRows}</tbody>
          </table>
        </section>`
      : '';

  const apiSectionHtml =
    apiEndpoints && apiEndpoints.length > 0
      ? `<section class="card">
          <h2>API Contracts (${apiEndpoints.length})</h2>
          <table>
            <thead><tr><th>Endpoint</th><th>Service</th><th>Auth</th><th>Request</th><th>Response</th><th>Errors</th></tr></thead>
            <tbody>${apiEndpoints
              .map((endpoint) => {
                const service = endpoint.serviceId
                  ? (nodeMap.get(endpoint.serviceId)?.label ?? endpoint.serviceId)
                  : 'Unassigned';
                return `<tr>
                  <td><strong>${escapeXml(endpoint.method)} ${escapeXml(endpoint.path)}</strong><div class="muted">${escapeXml(endpoint.name)}</div></td>
                  <td>${escapeXml(service)}</td>
                  <td>${escapeXml(endpoint.auth)}</td>
                  <td class="shape">${escapeXml(endpoint.request.trim() || '(none)')}</td>
                  <td class="shape">${escapeXml(endpoint.response.trim() || '(none)')}</td>
                  <td class="shape">${escapeXml(endpoint.errors.trim() || '(none)')}</td>
                </tr>`;
              })
              .join('\n')}</tbody>
          </table>
        </section>`
      : '';

  const entities = dataEntities ?? [];
  const entityMap = new Map(entities.map((entity) => [entity.id, entity]));
  const entityRows = entities
    .map((entity) => {
      const relations =
        entity.relations.length > 0
          ? entity.relations
              .map((relation) => {
                const target =
                  entityMap.get(relation.targetEntityId)?.name ?? relation.targetEntityId;
                return `${escapeXml(relation.kind)} → ${escapeXml(target)}${relation.label ? ` (${escapeXml(relation.label)})` : ''}`;
              })
              .join('<br>')
          : '<span class="muted">None</span>';
      const entityCell = `<td rowspan="${Math.max(1, entity.fields.length)}"><strong>${escapeXml(entity.name.trim() || 'Unnamed entity')}</strong>${entity.description.trim() ? `<div class="muted">${escapeXml(entity.description)}</div>` : ''}<div class="relation-list">${relations}</div></td>`;
      if (entity.fields.length === 0) {
        return `<tr>${entityCell}<td colspan="4" class="muted">No fields defined</td></tr>`;
      }
      return entity.fields
        .map(
          (field, index) =>
            `<tr>${index === 0 ? entityCell : ''}<td>${escapeXml(field.name.trim() || 'unnamed')}</td><td>${escapeXml(field.type.trim() || 'varchar')}</td><td>${field.isPrimaryKey ? 'PK' : ''}</td><td>${field.isNullable ? 'yes' : 'no'}</td></tr>`,
        )
        .join('\n');
    })
    .join('\n');
  const entitySectionHtml =
    entities.length > 0
      ? `<section class="card">
          <h2>Data Entities (${entities.length})</h2>
          <table>
            <thead><tr><th>Entity</th><th>Field</th><th>Type</th><th>Key</th><th>Nullable</th></tr></thead>
            <tbody>${entityRows}</tbody>
          </table>
        </section>`
      : '';

  const nodeRows = nodes
    .map((node) => {
      const meta = PALETTE_CATALOG.find((p) => p.kind === node.kind);
      const svc = resolveCloudServicePreset(node.kind, node.serviceId);
      const metric = telemetry.nodeMetrics[node.id];
      const statusLabel = node.isFailed
        ? 'OFFLINE'
        : `${metric?.utilizationPct ?? 0}% (${metric?.status ?? 'healthy'})`;
      const nodeMonthlyCost =
        costBreakdown?.nodeItems.find((i) => i.nodeId === node.id)?.monthlyTotalUsd ??
        node.replicas * (node.costPerReplica ?? meta?.costPerReplica ?? 0);
      return `<tr>
        <td><strong>${escapeXml(node.label)}</strong></td>
        <td>${escapeXml(meta?.label ?? node.kind)} (${escapeXml(node.serviceName || svc.name)})</td>
        <td>${node.replicas}x</td>
        <td>${(node.replicas * node.capacityPerReplica).toLocaleString()} req/s</td>
        ${includeCosting ? `<td>$${nodeMonthlyCost.toLocaleString()}/mo</td>` : ''}
        <td>${escapeXml(node.role)}</td>
        <td>${escapeXml(statusLabel)}</td>
        <td>${escapeXml(node.notes)}</td>
      </tr>`;
    })
    .join('\n');

  const edgeRows = edges
    .map((edge) => {
      const src = nodeMap.get(edge.sourceId)?.label ?? edge.sourceId;
      const dst = nodeMap.get(edge.targetId)?.label ?? edge.targetId;
      const rps = telemetry.edgeMetrics[edge.id]?.rps ?? 0;
      const multSuffix =
        typeof edge.multiplier === 'number' && edge.multiplier !== 1
          ? ` (${edge.multiplier}×)`
          : '';
      return `<tr>
        <td>${escapeXml(src)} → ${escapeXml(dst)}</td>
        <td>${escapeXml(edge.label || 'Connection')}${multSuffix}</td>
        <td>${escapeXml(edge.protocol)}</td>
        <td>${rps.toLocaleString()} req/s</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} — ${company}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f5f5f7;
      color: #1d1d1f;
      line-height: 1.45;
    }
    .report {
      max-width: 1120px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e0e2e5;
      border-radius: 18px;
      padding: 20px 24px;
    }
    .report-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand-block {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .brand-logo {
      width: 48px;
      height: 48px;
      object-fit: contain;
      border-radius: 12px;
      border: 1px solid #e0e2e5;
      padding: 4px;
      background: #ffffff;
    }
    .brand-monogram {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      background: #1a73e8;
      color: #ffffff;
      font-weight: 700;
      font-size: 16px;
      display: grid;
      place-items: center;
    }
    .company-eyebrow {
      font-size: 12px;
      font-weight: 600;
      color: #1a73e8;
      margin: 0 0 2px;
    }
    h1 {
      margin: 0;
      font-size: 22px;
      letter-spacing: -0.015em;
    }
    .meta-line {
      margin: 4px 0 0;
      font-size: 12.5px;
      color: #6e6e73;
    }
    .sla-pill {
      padding: 6px 12px;
      border-radius: 9999px;
      background: #e8f0fe;
      color: #1967d2;
      font-size: 12px;
      font-weight: 600;
    }
    .summary-text {
      margin: 12px 0 0;
      font-size: 13.5px;
      color: #424245;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }
    .kpi {
      padding: 12px 14px;
      border-radius: 14px;
      background: #f8f9fa;
      border: 1px solid #eceef0;
    }
    .kpi-label {
      display: block;
      font-size: 11px;
      color: #6e6e73;
    }
    .kpi-val {
      display: block;
      margin-top: 3px;
      font-size: 16px;
      font-weight: 700;
    }
    .diagram-wrap {
      overflow: auto;
    }
    .diagram-wrap svg {
      display: block;
      max-width: 100%;
      height: auto;
      border-radius: 12px;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 15px;
      font-weight: 650;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      text-align: left;
      padding: 9px 10px;
      border-bottom: 1px solid #eceef0;
      vertical-align: top;
    }
    th {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #6e6e73;
      background: #f8f9fa;
    }
    .muted {
      margin-top: 3px;
      font-size: 11.5px;
      color: #6e6e73;
    }
    .shape {
      white-space: pre-wrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      line-height: 1.4;
    }
    .relation-list {
      margin-top: 6px;
      font-size: 11.5px;
      color: #424245;
    }
    .watermark-overlay {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
      pointer-events: none;
      font-size: 68px;
      font-weight: 800;
      letter-spacing: 12px;
      color: rgba(29, 29, 31, 0.06);
      transform: rotate(-28deg);
      z-index: 999;
      user-select: none;
    }
    .report-footer {
      text-align: center;
      font-size: 11.5px;
      color: #6e6e73;
      padding: 6px 0;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .card { border-color: #d2d2d7; break-inside: avoid; }
    }
  </style>
</head>
<body>
  ${watermarkHtml}
  <main class="report">
    <section class="card">
      <div class="report-header">
        <div class="brand-block">
          ${logoBlock}
          <div>
            <p class="company-eyebrow">${company}</p>
            <h1>${title}</h1>
            <p class="meta-line">${client}Prepared by ${author} · ${dateStr}</p>
          </div>
        </div>
        ${branding.slaTarget.trim() ? `<span class="sla-pill">${escapeXml(branding.slaTarget)}</span>` : ''}
      </div>
      ${branding.summary.trim() ? `<p class="summary-text">${escapeXml(branding.summary)}</p>` : ''}
    </section>

    <section class="kpi-grid" aria-label="Simulation and capacity summary">
      <div class="kpi"><span class="kpi-label">Simulated Load</span><strong class="kpi-val">${telemetry.targetRps.toLocaleString()} req/s</strong></div>
      <div class="kpi"><span class="kpi-label">Throughput Served</span><strong class="kpi-val">${telemetry.deliveredRps.toLocaleString()} req/s</strong></div>
      <div class="kpi"><span class="kpi-label">P95 Latency</span><strong class="kpi-val">${telemetry.p95LatencyMs} ms</strong></div>
      <div class="kpi"><span class="kpi-label">Error Rate</span><strong class="kpi-val">${telemetry.errorRatePct}%</strong></div>
      ${includeCosting ? `<div class="kpi"><span class="kpi-label">Est. Infra Cost</span><strong class="kpi-val">$${(costBreakdown?.totalMonthlyUsd ?? telemetry.monthlyCostUsd).toLocaleString()}/mo</strong></div>` : ''}
      ${includeCosting ? `<div class="kpi"><span class="kpi-label">Annual Run Rate</span><strong class="kpi-val">$${(costBreakdown?.totalAnnualUsd ?? telemetry.monthlyCostUsd * 12).toLocaleString()}/yr</strong></div>` : ''}
      ${includeCosting ? `<div class="kpi"><span class="kpi-label">Deployment Model</span><strong class="kpi-val">${escapeXml(costBreakdown?.architectureLabel ?? 'Cloud Managed')}</strong></div>` : ''}
      <div class="kpi"><span class="kpi-label">Projected Storage</span><strong class="kpi-val">${capacity.yearlyStorageTb} TB/yr</strong></div>
    </section>

    <section class="card diagram-wrap">
      <h2>Architecture & Live Traffic Topology</h2>
      ${svgMarkup}
    </section>

    ${costSectionHtml}

    <section class="card">
      <h2>Component Specifications (${nodes.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Component</th>
            <th>Type</th>
            <th>Replicas</th>
            <th>Max Capacity</th>
            ${includeCosting ? '<th>Est. Cost</th>' : ''}
            <th>Strategy</th>
            <th>Load Status</th>
            <th>Notes</th>
          </tr>
        </thead>
        <tbody>${nodeRows}</tbody>
      </table>
    </section>

    <section class="card">
      <h2>Service Connections (${edges.length})</h2>
      <table>
        <thead>
          <tr>
            <th>Path</th>
            <th>Label</th>
            <th>Protocol</th>
            <th>Simulated Flow</th>
          </tr>
        </thead>
        <tbody>${edgeRows}</tbody>
      </table>
    </section>

    ${apiSectionHtml}
    ${entitySectionHtml}
    ${checklistSectionHtml}
    ${adrSectionHtml}

    <footer class="report-footer">
      Generated with scalecanvas System Design Simulator · Developed by Bharat Pahwa
    </footer>
  </main>
</body>
</html>`;
}

export function printBrandedPdfReport(reportHtml: string): void {
  if (typeof document === 'undefined') return;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.title = 'Printable Architecture Report';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    throw new Error('Could not initialize PDF print frame.');
  }

  doc.open();
  doc.write(reportHtml);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1500);
  }, 250);
}

function loadImage(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export async function recordAnimatedWebm(
  nodes: ArchNode[],
  edges: ArchEdge[],
  telemetry: SystemTelemetrySummary,
  theme: 'light' | 'dark',
  branding: ProjectBranding,
  onProgress?: (pct: number) => void,
): Promise<Blob> {
  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined'
  ) {
    throw new Error('Video recording is not supported in this browser.');
  }

  const geom = computeDiagramGeometry(nodes, edges, telemetry);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = geom.width * scale;
  canvas.height = geom.height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is not supported in this browser.');
  }

  const logoImg = branding.logoDataUrl ? await loadImage(branding.logoDataUrl) : null;

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const isDark = theme === 'dark';
  const bg = isDark ? '#0b0b0e' : '#ffffff';
  const dotColor = isDark ? '#2c2c34' : '#d4d4d8';
  const cardBg = isDark ? '#16161b' : '#ffffff';
  const elevatedBg = isDark ? '#1c1c21' : '#efeff2';
  const border = isDark ? '#34343a' : '#e0e2e5';
  const nodeBorder = isDark ? '#787886' : '#b4b4bd';
  const textPrimary = isDark ? '#f5f5f7' : '#1d1d1f';
  const textSecondary = isDark ? '#d1d1d6' : '#424245';
  const textMuted = isDark ? '#98989d' : '#6e6e73';
  const accent = isDark ? '#0a84ff' : '#1a73e8';
  const okColor = isDark ? '#30d158' : '#188038';
  const warnColor = isDark ? '#ff9f0a' : '#e37400';
  const errColor = isDark ? '#ff453a' : '#d93025';
  const idleEdge = isDark ? '#636366' : '#9aa0a6';

  const edgeColorFor = (status: string) => {
    if (status === 'congested' || status === 'broken') return errColor;
    if (status === 'heavy') return warnColor;
    if (status === 'flowing') return accent;
    return idleEdge;
  };

  const cubicPoint = (
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number },
    t: number,
  ) => {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
  };

  const durationMs = 3500;
  const start = performance.now();
  const safeTitle = branding.projectTitle.trim() || 'System Architecture';
  const safeCompany = branding.companyName.trim() || 'Open System Design Studio';

  const renderFrame = (now: number) => {
    const elapsed = now - start;
    ctx.save();
    ctx.scale(scale, scale);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, geom.width, geom.height);

    ctx.fillStyle = dotColor;
    for (let gx = 12; gx < geom.width; gx += 24) {
      for (let gy = HEADER_HEIGHT + 12; gy < geom.height; gy += 24) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (branding.watermarkText?.trim()) {
      ctx.save();
      ctx.translate(geom.width / 2, (geom.height + HEADER_HEIGHT) / 2);
      ctx.rotate(-0.38);
      ctx.fillStyle = textPrimary;
      ctx.globalAlpha = 0.06;
      ctx.font = '800 42px -apple-system, BlinkMacSystemFont, sans-serif';
      const wm = branding.watermarkText.trim().toUpperCase();
      ctx.fillText(wm, -ctx.measureText(wm).width / 2, 14);
      ctx.restore();
    }

    // Branded Header
    ctx.fillStyle = cardBg;
    ctx.fillRect(0, 0, geom.width, HEADER_HEIGHT);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, HEADER_HEIGHT);
    ctx.lineTo(geom.width, HEADER_HEIGHT);
    ctx.stroke();

    if (logoImg) {
      ctx.fillStyle = elevatedBg;
      ctx.beginPath();
      ctx.roundRect(20, 14, 36, 36, 9);
      ctx.fill();
      ctx.drawImage(logoImg, 23, 17, 30, 30);
    } else {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(20, 14, 36, 36, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px -apple-system, BlinkMacSystemFont, sans-serif';
      const mono = companyInitials(safeCompany);
      ctx.fillText(mono, 38 - ctx.measureText(mono).width / 2, 36);
    }

    ctx.fillStyle = textPrimary;
    ctx.font = '600 14px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(safeTitle, 66, 29);

    ctx.fillStyle = textMuted;
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${safeCompany}${branding.author ? ` · ${branding.author}` : ''}`, 66, 46);

    ctx.fillStyle = telemetry.errorRatePct > 0 ? errColor : okColor;
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
    const summary = `${formatRps(telemetry.deliveredRps)}/${formatRps(telemetry.targetRps)} req/s · P95 ${telemetry.p95LatencyMs}ms · Err ${telemetry.errorRatePct}%`;
    const summaryW = ctx.measureText(summary).width;
    ctx.fillText(summary, geom.width - 24 - summaryW, 36);

    // Edges + Moving Packets
    for (const item of geom.edges) {
      const color = edgeColorFor(item.status);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2.25;
      ctx.beginPath();
      ctx.moveTo(item.p1.x, item.p1.y);
      ctx.bezierCurveTo(item.c1.x, item.c1.y, item.c2.x, item.c2.y, item.p2.x, item.p2.y);
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (item.rps > 0 && item.status !== 'broken') {
        const periodMs = item.durationSec * 1000;
        for (const phase of [0, 0.5]) {
          const t = (elapsed / periodMs + phase) % 1;
          const pt = cubicPoint(item.p1, item.c1, item.c2, item.p2, t);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Nodes
    for (const node of nodes) {
      const x = node.x + geom.offsetX;
      const y = node.y + geom.offsetY;
      const svc = resolveCloudServicePreset(node.kind, node.serviceId);
      const metric = telemetry.nodeMetrics[node.id];
      const status = metric?.status ?? 'healthy';
      const util = metric?.utilizationPct ?? 0;
      const incoming = metric?.incomingRps ?? 0;
      const maxCap = metric?.maxCapacityRps ?? node.replicas * node.capacityPerReplica;

      ctx.globalAlpha = node.isFailed ? 0.72 : 1;
      ctx.fillStyle = cardBg;
      ctx.strokeStyle =
        status === 'overloaded' || status === 'offline'
          ? errColor
          : status === 'elevated'
            ? warnColor
            : nodeBorder;
      ctx.lineWidth = status === 'overloaded' ? 2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, NODE_WIDTH, NODE_HEIGHT, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = svc.badgeColor;
      ctx.beginPath();
      ctx.roundRect(x + 13, y + 13, 36, 22, 7);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, sans-serif';
      const tagW = ctx.measureText(svc.shortCode).width;
      ctx.fillText(svc.shortCode, x + 31 - tagW / 2, y + 27.5);

      ctx.fillStyle = textPrimary;
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(node.label, x + 56, y + 28);

      ctx.fillStyle = textSecondary;
      ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`${svc.provider} · ${node.serviceName || svc.name}`, x + 14, y + 52);

      if (!node.isFailed) {
        ctx.fillStyle = textSecondary;
        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillText(`${formatRps(incoming)} / ${formatRps(maxCap)} req/s`, x + 14, y + 78);

        const barW = Math.max(4, Math.round((Math.min(100, util) / 100) * (NODE_WIDTH - 28)));
        ctx.fillStyle = elevatedBg;
        ctx.beginPath();
        ctx.roundRect(x + 14, y + 88, NODE_WIDTH - 28, 5, 2.5);
        ctx.fill();

        ctx.fillStyle =
          status === 'overloaded' ? errColor : status === 'elevated' ? warnColor : accent;
        ctx.beginPath();
        ctx.roundRect(x + 14, y + 88, barW, 5, 2.5);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  };

  return new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('Failed to record animated video.'));
    };

    recorder.start();

    const tick = (now: number) => {
      renderFrame(now);
      const elapsed = now - start;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      onProgress?.(pct);

      if (elapsed < durationMs) {
        requestAnimationFrame(tick);
      } else {
        recorder.stop();
      }
    };

    requestAnimationFrame(tick);
  });
}

export function buildMermaidDiagram(nodes: ArchNode[], edges: ArchEdge[]): string {
  const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, '_');
  const safeText = (text: string) => text.replace(/"/g, "'").replace(/[<>]/g, '');

  const lines: string[] = ['flowchart LR'];
  for (const node of nodes) {
    const svc = resolveCloudServicePreset(node.kind, node.serviceId);
    const label = safeText(`${node.label} (${node.serviceName || svc.name} · ${node.replicas}x)`);
    lines.push(`  ${safeId(node.id)}["${label}"]`);
  }
  for (const edge of edges) {
    const multSuffix =
      typeof edge.multiplier === 'number' && edge.multiplier !== 1 ? ` (${edge.multiplier}x)` : '';
    const edgeText = safeText(`${edge.label || edge.protocol}${multSuffix}`);
    lines.push(`  ${safeId(edge.sourceId)} -->|${edgeText}| ${safeId(edge.targetId)}`);
  }
  return lines.join('\n');
}

export async function renderSvgToPngBlob(svgMarkup: string): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Document is unavailable.');
  }
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode SVG diagram.'));
      image.src = url;
    });
    const scale = 2;
    const width = Math.max(1, (img.naturalWidth || 960) * scale);
    const height = Math.max(1, (img.naturalHeight || 540) * scale);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG image.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
