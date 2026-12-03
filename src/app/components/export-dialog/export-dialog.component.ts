import {
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  buildAnimatedSvg,
  buildBrandedReportHtml,
  buildMermaidDiagram,
  printBrandedPdfReport,
  recordAnimatedWebm,
  renderSvgToPngBlob,
} from '../../state/export.utils';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-export-dialog',
  standalone: true,
  template: `
    <dialog
      #exportDialog
      class="export-dialog"
      closedby="any"
      aria-labelledby="export-dialog-title"
      (close)="onNativeClose()"
    >
      <div class="dialog-shell">
        <div class="dialog-header">
          <div>
            <span class="eyebrow">Open B2B Report & Media Studio • No Login</span>
            <h1 id="export-dialog-title" class="dialog-title">Export & Brand Report</h1>
          </div>
          <button
            type="button"
            class="close-btn"
            (click)="store.toggleExportDrawer(false)"
          >
            Close
          </button>
        </div>

        <div class="studio-grid">
          <form class="branding-form" (submit)="$event.preventDefault()">
            <div
              class="logo-row"
              [class.drag-over]="isLogoDragOver()"
              (dragover)="onLogoDragOver($event)"
              (dragleave)="isLogoDragOver.set(false)"
              (drop)="onLogoDrop($event)"
            >
              <div class="logo-preview-box">
                @if (store.branding().logoDataUrl; as logoUrl) {
                  <img [src]="logoUrl" alt="Company logo preview" class="logo-thumb" />
                } @else {
                  <span class="logo-placeholder">Logo</span>
                }
              </div>

              <div class="logo-actions">
                <button
                  type="button"
                  class="upload-pill"
                  (click)="openLogoPicker()"
                >
                  {{ store.branding().logoDataUrl ? 'Change Logo' : 'Upload Company Logo' }}
                </button>
                <input
                  #logoInput
                  id="company-logo-input"
                  type="file"
                  accept="image/*,.svg,.png,.jpg,.jpeg,.webp"
                  style="display: none"
                  (change)="onLogoSelected($event)"
                />
                @if (store.branding().logoDataUrl) {
                  <button type="button" class="text-btn" (click)="removeLogo()">
                    Remove
                  </button>
                }
                <span class="logo-hint">PNG, SVG, JPG or drag &amp; drop</span>
              </div>
            </div>

            <div class="field">
              <label for="export-title-input">Report / Diagram Title</label>
              <input
                id="export-title-input"
                type="text"
                maxlength="72"
                [value]="store.branding().projectTitle"
                (input)="onFieldInput('projectTitle', $event)"
              />
            </div>

            <div class="field-row">
              <div class="field">
                <label for="export-company-input">Company Name</label>
                <input
                  id="export-company-input"
                  type="text"
                  maxlength="48"
                  [value]="store.branding().companyName"
                  (input)="onFieldInput('companyName', $event)"
                />
              </div>
              <div class="field">
                <label for="export-author-input">Prepared By</label>
                <input
                  id="export-author-input"
                  type="text"
                  maxlength="48"
                  [value]="store.branding().author"
                  (input)="onFieldInput('author', $event)"
                />
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="export-client-input">Client / Team</label>
                <input
                  id="export-client-input"
                  type="text"
                  maxlength="48"
                  placeholder="Optional"
                  [value]="store.branding().clientName"
                  (input)="onFieldInput('clientName', $event)"
                />
              </div>
              <div class="field">
                <label for="export-sla-input">SLA / Target</label>
                <input
                  id="export-sla-input"
                  type="text"
                  maxlength="64"
                  [value]="store.branding().slaTarget"
                  (input)="onFieldInput('slaTarget', $event)"
                />
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="export-watermark-input">Report Watermark</label>
                <input
                  id="export-watermark-input"
                  type="text"
                  maxlength="32"
                  placeholder="e.g. CONFIDENTIAL"
                  [value]="store.branding().watermarkText"
                  (input)="onFieldInput('watermarkText', $event)"
                />
              </div>
              <div class="checkbox-field">
                <input
                  id="export-include-cost"
                  type="checkbox"
                  [checked]="store.branding().includeCostingInReport"
                  (change)="onIncludeCostChange($event)"
                />
                <label for="export-include-cost">Include Costing in Report</label>
              </div>
            </div>

            <div class="field">
              <label for="export-summary-input">Architecture Summary & Details</label>
              <textarea
                id="export-summary-input"
                rows="2"
                [value]="store.branding().summary"
                (input)="onFieldInput('summary', $event)"
              ></textarea>
            </div>

            <div class="field">
              <label for="export-adr-input">ADR / Trade-offs & Risks (Optional)</label>
              <textarea
                id="export-adr-input"
                rows="2"
                placeholder="Context, key architectural decisions, and mitigation notes..."
                [value]="store.branding().adrNotes ?? ''"
                (input)="onFieldInput('adrNotes', $event)"
              ></textarea>
            </div>
          </form>

          <div class="preview-column">
            <span class="preview-label">Live Branded Animated Preview</span>
            <div class="preview-frame">
              @if (previewImgUrl(); as url) {
                <img
                  [src]="url"
                  alt="Live animated preview of branded architecture diagram"
                  class="preview-img"
                />
              }
            </div>
          </div>
        </div>

        @if (errorMsg()) {
          <p class="error-banner" role="alert">{{ errorMsg() }}</p>
        }

        <div class="export-actions">
          <button type="button" class="pill-btn pill-primary" (click)="exportPdfReport()">
            Export PDF Report
          </button>

          <button type="button" class="pill-btn pill-tonal" (click)="downloadSvg()">
            Animated SVG
          </button>

          <button
            type="button"
            class="pill-btn pill-tonal"
            [disabled]="isRecording()"
            (click)="downloadVideo()"
          >
            @if (isRecording()) {
              Recording... {{ recordProgress() }}%
            } @else {
              Video (.webm)
            }
          </button>

          <button type="button" class="pill-btn pill-tonal" (click)="downloadHtmlReport()">
            B2B HTML Report
          </button>

          <button type="button" class="pill-btn pill-tonal" (click)="downloadProjectJson()">
            Save Project (.json)
          </button>

          <button type="button" class="pill-btn pill-tonal" (click)="copyShareLink()">
            {{ copyState() === 'link' ? 'Copied Link' : 'Share Link' }}
          </button>

          <button type="button" class="pill-btn pill-tonal" (click)="copyPng()">
            {{ copyState() === 'png' ? 'Copied PNG' : 'Copy PNG' }}
          </button>

          <button type="button" class="pill-btn pill-ghost" (click)="copyMermaid()">
            {{ copyState() === 'mermaid' ? 'Copied Mermaid' : 'Copy Mermaid' }}
          </button>

          <button type="button" class="pill-btn pill-ghost" (click)="copySvg()">
            {{ copyState() === 'svg' ? 'Copied SVG' : 'Copy SVG' }}
          </button>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    .export-dialog {
      inline-size: min(920px, calc(100dvw - 2rem));
      max-block-size: calc(100dvh - 2rem);
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: 24px;
      background: color-mix(in oklab, var(--surface-panel) 88%, transparent);
      backdrop-filter: blur(24px) saturate(180%);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      color: var(--text-primary);
    }

    .export-dialog:modal {
      overscroll-behavior: contain;
    }

    .export-dialog::backdrop {
      background: rgb(0 0 0 / 0.34);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .dialog-shell {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
    }

    .eyebrow {
      display: block;
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--accent-on-tonal);
    }

    .dialog-title {
      margin: 0.125rem 0 0;
      font-size: 1.125rem;
      font-weight: 650;
    }

    .close-btn {
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      padding: 0.4375rem 0.875rem;
      border-radius: var(--radius-pill);
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
      color: var(--text-primary);
      cursor: pointer;
    }

    .studio-grid {
      display: grid;
      grid-template-columns: 340px minmax(0, 1fr);
      gap: 1rem;
      align-items: start;
    }

    @media (max-width: 780px) {
      .studio-grid {
        grid-template-columns: 1fr;
      }
    }

    .branding-form {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }

    .logo-row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.625rem;
      border-radius: 14px;
      border: 1px dashed var(--border-subtle);
      background: var(--surface-elevated);
    }

    .logo-row.drag-over {
      border-color: var(--accent);
      background: var(--accent-tonal);
    }

    .logo-preview-box {
      inline-size: 44px;
      block-size: 44px;
      border-radius: 10px;
      background: var(--surface-panel);
      border: 1px solid var(--border-subtle);
      display: grid;
      place-items: center;
      overflow: hidden;
      flex-shrink: 0;
    }

    .logo-thumb {
      inline-size: 36px;
      block-size: 36px;
      object-fit: contain;
    }

    .logo-placeholder {
      font-size: 0.6875rem;
      font-weight: 600;
      color: var(--text-muted);
    }

    .logo-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }

    .upload-pill {
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.35rem 0.75rem;
      border-radius: var(--radius-pill);
      border: none;
      background: var(--accent-tonal);
      color: var(--accent-on-tonal);
      cursor: pointer;
    }

    .logo-hint {
      font-size: 0.6875rem;
      color: var(--text-muted);
    }

    .text-btn {
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      border: none;
      background: transparent;
      color: var(--status-err);
      cursor: pointer;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .field-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
      align-items: end;
    }

    .checkbox-field {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.45rem 0.625rem;
      border-radius: 12px;
      background: var(--surface-elevated);
      border: 1px solid var(--border-subtle);
    }

    .checkbox-field input[type='checkbox'] {
      inline-size: 16px;
      block-size: 16px;
      accent-color: var(--accent);
      margin: 0;
      cursor: pointer;
    }

    .checkbox-field label {
      font-size: 0.72rem;
      font-weight: 550;
      color: var(--text-primary);
      cursor: pointer;
    }

    .field label {
      font-size: 0.72rem;
      font-weight: 550;
      color: var(--text-secondary);
    }

    input,
    textarea {
      font: inherit;
      font-size: 0.78125rem;
      padding: 0.4375rem 0.6875rem;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-elevated);
      color: var(--text-primary);
      inline-size: 100%;
    }

    textarea {
      resize: vertical;
      line-height: 1.4;
    }

    .preview-column {
      display: flex;
      flex-direction: column;
      gap: 0.4375rem;
      min-inline-size: 0;
    }

    .preview-label {
      font-size: 0.72rem;
      font-weight: 550;
      color: var(--text-muted);
    }

    .preview-frame {
      border-radius: 16px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-canvas);
      padding: 0.5rem;
      overflow: auto;
      max-block-size: 380px;
      display: grid;
      place-items: center;
    }

    .preview-img {
      display: block;
      max-inline-size: 100%;
      block-size: auto;
      border-radius: 12px;
    }

    .error-banner {
      margin: 0;
      padding: 0.5rem 0.75rem;
      border-radius: 12px;
      background: var(--status-err-bg);
      color: var(--status-err);
      font-size: 0.78125rem;
    }

    .export-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4375rem;
      padding-top: 0.375rem;
      border-top: 1px solid var(--border-subtle);
    }

    .pill-btn {
      font: inherit;
      font-size: 0.78125rem;
      font-weight: 600;
      padding: 0.48rem 0.875rem;
      border-radius: var(--radius-pill);
      border: none;
      cursor: pointer;
    }

    .pill-btn:disabled {
      opacity: 0.6;
      cursor: wait;
    }

    .pill-primary {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .pill-primary:hover {
      background: var(--accent-hover);
    }

    .pill-tonal {
      background: var(--surface-elevated);
      color: var(--text-primary);
    }

    .pill-tonal:hover:not(:disabled) {
      background: var(--surface-hover);
    }

    .pill-ghost {
      background: transparent;
      color: var(--accent-on-tonal);
    }
  `,
})
export class ExportDialogComponent implements OnDestroy {
  protected readonly store = inject(StudioStore);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('exportDialog');
  private readonly logoInput = viewChild<ElementRef<HTMLInputElement>>('logoInput');

  protected readonly isRecording = signal<boolean>(false);
  protected readonly recordProgress = signal<number>(0);
  protected readonly copyState = signal<'link' | 'png' | 'mermaid' | 'svg' | null>(null);
  protected readonly isLogoDragOver = signal<boolean>(false);
  protected readonly errorMsg = signal<string | null>(null);

  private activeBlobUrl: string | null = null;

  protected readonly svgMarkup = computed(() => {
    if (!this.store.exportDrawerOpen()) return '';
    return buildAnimatedSvg(
      this.store.nodes(),
      this.store.edges(),
      this.store.telemetry(),
      this.store.theme(),
      this.store.branding(),
    );
  });

  protected readonly previewImgUrl = computed<SafeResourceUrl | null>(() => {
    const svg = this.svgMarkup();
    if (!svg) return null;

    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return this.sanitizer.bypassSecurityTrustResourceUrl(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      );
    }

    const prevUrl = this.activeBlobUrl;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const nextUrl = URL.createObjectURL(blob);
    this.activeBlobUrl = nextUrl;
    if (prevUrl) {
      setTimeout(() => URL.revokeObjectURL(prevUrl), 400);
    }
    return this.sanitizer.bypassSecurityTrustResourceUrl(nextUrl);
  });

  constructor() {
    effect(() => {
      const open = this.store.exportDrawerOpen();
      const el = this.dialogRef()?.nativeElement;
      if (!el) return;
      if (open && !el.open) {
        this.errorMsg.set(null);
        this.copyState.set(null);
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      } else if (!open && el.open) {
        if (typeof el.close === 'function') {
          el.close();
        } else {
          el.removeAttribute('open');
        }
      }
    });
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
  }

  protected onNativeClose(): void {
    const el = this.dialogRef()?.nativeElement;
    if (el) el.returnValue = '';
    if (this.store.exportDrawerOpen()) {
      this.store.toggleExportDrawer(false);
    }
  }

  protected onFieldInput(
    key:
      | 'projectTitle'
      | 'companyName'
      | 'author'
      | 'clientName'
      | 'slaTarget'
      | 'summary'
      | 'adrNotes'
      | 'watermarkText',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.store.updateBranding({ [key]: value });
  }

  protected onIncludeCostChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.store.updateBranding({ includeCostingInReport: checked });
  }

  protected openLogoPicker(): void {
    this.logoInput()?.nativeElement.click();
  }

  protected onLogoDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isLogoDragOver.set(true);
  }

  protected onLogoDrop(event: DragEvent): void {
    event.preventDefault();
    this.isLogoDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      void this.processLogoFile(file);
    }
  }

  protected onLogoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void this.processLogoFile(file).finally(() => {
      input.value = '';
    });
  }

  private async processLogoFile(file: File): Promise<void> {
    if (file.size > 10_000_000) {
      this.errorMsg.set('Please choose a logo image smaller than 10 MB.');
      return;
    }

    const isSvg =
      file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
    const isImage = file.type.startsWith('image/') || isSvg;
    if (!isImage) {
      this.errorMsg.set('Unsupported file type. Upload PNG, SVG, JPG, or WebP.');
      return;
    }

    this.errorMsg.set(null);
    try {
      const dataUrl = await this.readFileAsDataUrl(file);
      const optimizedUrl = isSvg ? dataUrl : await this.shrinkLogoIfNeeded(dataUrl);
      this.store.updateBranding({ logoDataUrl: optimizedUrl });
    } catch {
      this.errorMsg.set('Could not read the selected logo file.');
    }
  }

  private readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Invalid file result'));
        }
      };
      reader.onerror = () => reject(new Error('File read error'));
      reader.readAsDataURL(file);
    });
  }

  private shrinkLogoIfNeeded(dataUrl: string): Promise<string> {
    if (typeof document === 'undefined' || dataUrl.length < 220_000) {
      return Promise.resolve(dataUrl);
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  protected removeLogo(): void {
    this.store.updateBranding({ logoDataUrl: null });
  }

  protected exportPdfReport(): void {
    this.errorMsg.set(null);
    const svg = this.svgMarkup();
    if (!svg) return;
    try {
      const reportHtml = buildBrandedReportHtml(
        svg,
        this.store.branding(),
        this.store.nodes(),
        this.store.edges(),
        this.store.telemetry(),
        this.store.capacityEstimates(),
        this.store.costBreakdown(),
        this.store.roundChecklist(),
      );
      printBrandedPdfReport(reportHtml);
    } catch (err) {
      this.errorMsg.set(
        err instanceof Error ? err.message : 'Unable to open PDF report dialog.',
      );
    }
  }

  protected downloadSvg(): void {
    const svg = this.svgMarkup();
    if (!svg) return;
    this.triggerDownload(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      `${this.slugTitle()}-animated.svg`,
    );
  }

  protected downloadHtmlReport(): void {
    const svg = this.svgMarkup();
    if (!svg) return;
    const html = buildBrandedReportHtml(
      svg,
      this.store.branding(),
      this.store.nodes(),
      this.store.edges(),
      this.store.telemetry(),
      this.store.capacityEstimates(),
      this.store.costBreakdown(),
      this.store.roundChecklist(),
    );
    this.triggerDownload(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `${this.slugTitle()}-report.html`,
    );
  }

  protected downloadProjectJson(): void {
    const json = this.store.exportProjectJson();
    this.triggerDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${this.slugTitle()}.sysdesign.json`,
    );
  }

  protected async downloadVideo(): Promise<void> {
    this.errorMsg.set(null);
    this.isRecording.set(true);
    this.recordProgress.set(0);
    try {
      const blob = await recordAnimatedWebm(
        this.store.nodes(),
        this.store.edges(),
        this.store.telemetry(),
        this.store.theme(),
        this.store.branding(),
        (pct) => this.recordProgress.set(pct),
      );
      this.triggerDownload(blob, `${this.slugTitle()}-demo.webm`);
    } catch (err) {
      this.errorMsg.set(
        err instanceof Error
          ? err.message
          : 'Could not record video in this browser. Try PDF Report or Animated SVG.',
      );
    } finally {
      this.isRecording.set(false);
    }
  }

  protected async copySvg(): Promise<void> {
    const svg = this.svgMarkup();
    if (!svg || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(svg);
      this.flashCopied('svg');
    } catch {
      this.errorMsg.set('Clipboard access blocked. Use Animated SVG download instead.');
    }
  }

  protected async copyShareLink(): Promise<void> {
    const url = this.store.buildShareUrl();
    if (typeof window !== 'undefined' && window.history?.replaceState && url.includes('#s=')) {
      window.history.replaceState(null, '', url.slice(url.indexOf('#s=')));
    }
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      this.flashCopied('link');
    } catch {
      this.errorMsg.set('Link updated in address bar. Copy the URL directly to share.');
    }
  }

  protected async copyMermaid(): Promise<void> {
    const code = buildMermaidDiagram(this.store.nodes(), this.store.edges());
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
      this.flashCopied('mermaid');
    } catch {
      this.errorMsg.set('Clipboard access blocked for Mermaid diagram.');
    }
  }

  protected async copyPng(): Promise<void> {
    const svg = this.svgMarkup();
    if (!svg) return;
    this.errorMsg.set(null);
    try {
      const pngBlob = await renderSvgToPngBlob(svg);
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof ClipboardItem !== 'undefined'
      ) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        this.flashCopied('png');
      } else {
        this.triggerDownload(pngBlob, `${this.slugTitle()}.png`);
      }
    } catch {
      this.errorMsg.set('Clipboard image copy unavailable—downloaded PNG instead.');
      try {
        const pngBlob = await renderSvgToPngBlob(svg);
        this.triggerDownload(pngBlob, `${this.slugTitle()}.png`);
      } catch {
        // Ignore secondary failure
      }
    }
  }

  private flashCopied(kind: 'link' | 'png' | 'mermaid' | 'svg'): void {
    this.copyState.set(kind);
    setTimeout(() => {
      if (this.copyState() === kind) {
        this.copyState.set(null);
      }
    }, 1800);
  }

  private slugTitle(): string {
    return (
      this.store
        .branding()
        .projectTitle.trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'architecture'
    );
  }

  private triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private revokePreviewUrl(): void {
    if (this.activeBlobUrl && typeof URL !== 'undefined') {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
  }
}
