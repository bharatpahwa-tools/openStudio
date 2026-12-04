import { Routes } from '@angular/router';
import { LandingPageComponent } from './components/landing-page/landing-page.component';
import { WorkspaceShellComponent } from './components/workspace-shell/workspace-shell.component';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    component: LandingPageComponent,
    title: 'scalecanvas — Open System Design Whiteboard & Traffic Simulator',
  },
  {
    path: 'canvas',
    component: WorkspaceShellComponent,
    title: 'Canvas Studio — scalecanvas',
  },
  {
    path: 'studio',
    redirectTo: 'canvas',
  },
  {
    path: '**',
    redirectTo: '',
  },
];
