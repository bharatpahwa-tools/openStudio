import { Component, ElementRef, inject, viewChild } from '@angular/core';
import { SampleScenarioId } from '../../models/architecture.models';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-top-bar',
  standalone: true,
  templateUrl: './top-bar.component.html',
  styleUrl: './top-bar.component.css',
})
export class TopBarComponent {
  protected readonly store = inject(StudioStore);
  private readonly projectFileInput = viewChild<ElementRef<HTMLInputElement>>('projectFileInput');

  protected onScenarioChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value as SampleScenarioId;
    this.store.loadScenario(val);
  }

  protected openProjectPicker(): void {
    const el = this.projectFileInput()?.nativeElement;
    if (!el) return;
    el.value = '';
    el.click();
  }

  protected async onOpenProject(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await this.store.importProjectFile(file);
    } finally {
      input.value = '';
    }
  }
}
