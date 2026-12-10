import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ImpersonationBanner } from './shared/ui/impersonation-banner/impersonation-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ImpersonationBanner],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {}
