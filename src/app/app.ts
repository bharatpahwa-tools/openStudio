import { Component, inject } from '@angular/core';
import { BackendDesignDrawerComponent } from './components/backend-design-drawer/backend-design-drawer.component';
import { CapacityDrawerComponent } from './components/capacity-drawer/capacity-drawer.component';
import { CostDrawerComponent } from './components/cost-drawer/cost-drawer.component';
import { DesignCanvasComponent } from './components/design-canvas/design-canvas.component';
import { EvaluationDialogComponent } from './components/evaluation-dialog/evaluation-dialog.component';
import { ExportDialogComponent } from './components/export-dialog/export-dialog.component';
import { LandingPageComponent } from './components/landing-page/landing-page.component';
import { NodeInspectorComponent } from './components/node-inspector/node-inspector.component';
import { NodePaletteComponent } from './components/node-palette/node-palette.component';
import { RequestTracePanelComponent } from './components/request-trace-panel/request-trace-panel.component';
import { RequirementsDrawerComponent } from './components/requirements-drawer/requirements-drawer.component';
import { RoundDrawerComponent } from './components/round-drawer/round-drawer.component';
import { SessionTabsComponent } from './components/session-tabs/session-tabs.component';
import { SnapshotsDrawerComponent } from './components/snapshots-drawer/snapshots-drawer.component';
import { TopBarComponent } from './components/top-bar/top-bar.component';
import { StudioStore } from './state/studio.store';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    LandingPageComponent,
    TopBarComponent,
    SessionTabsComponent,
    NodePaletteComponent,
    DesignCanvasComponent,
    NodeInspectorComponent,
    RoundDrawerComponent,
    EvaluationDialogComponent,
    CapacityDrawerComponent,
    CostDrawerComponent,
    BackendDesignDrawerComponent,
    SnapshotsDrawerComponent,
    ExportDialogComponent,
    RequestTracePanelComponent,
    RequirementsDrawerComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly store = inject(StudioStore);
}
