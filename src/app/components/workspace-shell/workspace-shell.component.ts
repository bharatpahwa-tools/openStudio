import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { StudioStore } from '../../state/studio.store';
import { BackendDesignDrawerComponent } from '../backend-design-drawer/backend-design-drawer.component';
import { CapacityDrawerComponent } from '../capacity-drawer/capacity-drawer.component';
import { ChartsDrawerComponent } from '../charts-drawer/charts-drawer.component';
import { CommandPaletteComponent } from '../command-palette/command-palette.component';
import { CostDrawerComponent } from '../cost-drawer/cost-drawer.component';
import { DesignCanvasComponent } from '../design-canvas/design-canvas.component';
import { EvaluationDialogComponent } from '../evaluation-dialog/evaluation-dialog.component';
import { ExportDialogComponent } from '../export-dialog/export-dialog.component';
import { NodeInspectorComponent } from '../node-inspector/node-inspector.component';
import { NodeGuideDialogComponent } from '../node-guide-dialog/node-guide-dialog.component';
import { NodePaletteComponent } from '../node-palette/node-palette.component';
import { RequestTracePanelComponent } from '../request-trace-panel/request-trace-panel.component';
import { RequirementsDrawerComponent } from '../requirements-drawer/requirements-drawer.component';
import { RoundDrawerComponent } from '../round-drawer/round-drawer.component';
import { SessionTabsComponent } from '../session-tabs/session-tabs.component';
import { SnapshotsDrawerComponent } from '../snapshots-drawer/snapshots-drawer.component';
import { TopBarComponent } from '../top-bar/top-bar.component';

@Component({
  selector: 'app-workspace-shell',
  standalone: true,
  imports: [
    CommonModule,
    TopBarComponent,
    SessionTabsComponent,
    NodePaletteComponent,
    DesignCanvasComponent,
    NodeInspectorComponent,
    NodeGuideDialogComponent,
    RoundDrawerComponent,
    EvaluationDialogComponent,
    CapacityDrawerComponent,
    ChartsDrawerComponent,
    CommandPaletteComponent,
    CostDrawerComponent,
    BackendDesignDrawerComponent,
    SnapshotsDrawerComponent,
    ExportDialogComponent,
    RequestTracePanelComponent,
    RequirementsDrawerComponent,
  ],
  templateUrl: './workspace-shell.component.html',
  styleUrl: './workspace-shell.component.css',
})
export class WorkspaceShellComponent {
  protected readonly store = inject(StudioStore);
}
