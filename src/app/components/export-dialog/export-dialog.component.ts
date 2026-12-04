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
import { AnalyticsService } from '../../services/analytics.service';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-export-dialog',
  standalone: true,
  templateUrl: './export-dialog.component.html',
  styleUrl: './export-dialog.component.css',
})
export class ExportDialogComponent implements OnDestroy {
  protected readonly store = inject(StudioStore);
  private readonly analytics = inject(AnalyticsService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly dialogRef = viewChild<ElementRef<HTMLDialogElement>>('exportDialog');
  private readonly importProjectInput = viewChild<ElementRef<HTMLInputElement>>('importProjectInput');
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

    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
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
        this.store.apiEndpoints(),
        this.store.dataEntities(),
      );
      printBrandedPdfReport(reportHtml);
      this.analytics.track('export_artifact', { format: 'pdf' });
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'Unable to open PDF report dialog.');
    }
  }

  protected downloadSvg(): void {
    const svg = this.svgMarkup();
    if (!svg) return;
    this.triggerDownload(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      `${this.slugTitle()}-animated.svg`,
    );
    this.analytics.track('export_artifact', { format: 'svg' });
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
      this.store.apiEndpoints(),
      this.store.dataEntities(),
    );
    this.triggerDownload(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `${this.slugTitle()}-report.html`,
    );
    this.analytics.track('export_artifact', { format: 'html' });
  }

  protected downloadProjectJson(): void {
    const json = this.store.exportProjectJson();
    this.triggerDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `${this.slugTitle()}.sysdesign.json`,
    );
    this.analytics.track('export_artifact', { format: 'json' });
  }

  protected openProjectImportPicker(): void {
    const el = this.importProjectInput()?.nativeElement;
    if (!el) return;
    el.value = '';
    el.click();
  }

  protected async onImportProjectFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.errorMsg.set(null);

    try {
      const ok = await this.store.importProjectFile(file);
      if (!ok) {
        this.errorMsg.set('Could not import file: invalid scalecanvas JSON project.');
      } else {
        this.store.toggleExportDrawer(false);
      }
    } finally {
      input.value = '';
    }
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
      this.analytics.track('export_artifact', { format: 'webm' });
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
      this.analytics.track('export_artifact', { format: 'share_link' });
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
      this.analytics.track('export_artifact', { format: 'mermaid' });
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
        this.analytics.track('export_artifact', { format: 'png' });
      } else {
        this.triggerDownload(pngBlob, `${this.slugTitle()}.png`);
        this.analytics.track('export_artifact', { format: 'png' });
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
