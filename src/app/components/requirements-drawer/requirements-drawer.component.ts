import { Component, computed, inject, signal } from '@angular/core';
import { StudioStore } from '../../state/studio.store';

@Component({
  selector: 'app-requirements-drawer',
  standalone: true,
  templateUrl: './requirements-drawer.component.html',
  styleUrl: './requirements-drawer.component.css',
})
export class RequirementsDrawerComponent {
  protected readonly store = inject(StudioStore);
  protected readonly frDraft = signal<string>('');
  protected readonly nfrDraft = signal<string>('');

  protected readonly functionalItems = computed(() =>
    this.store.roundChecklist().filter((item) => item.type === 'functional'),
  );

  protected readonly nonFunctionalItems = computed(() =>
    this.store.roundChecklist().filter((item) => item.type === 'non-functional'),
  );

  protected readonly frStats = computed(() => {
    const items = this.functionalItems();
    return { checked: items.filter((item) => item.checked).length, total: items.length };
  });

  protected readonly nfrStats = computed(() => {
    const items = this.nonFunctionalItems();
    return { checked: items.filter((item) => item.checked).length, total: items.length };
  });

  protected submitFunctional(event: Event): void {
    event.preventDefault();
    const value = this.frDraft().trim();
    if (!value) return;
    this.store.addRoundItem('functional', value);
    this.frDraft.set('');
  }

  protected submitNonFunctional(event: Event): void {
    event.preventDefault();
    const value = this.nfrDraft().trim();
    if (!value) return;
    this.store.addRoundItem('non-functional', value);
    this.nfrDraft.set('');
  }
}
