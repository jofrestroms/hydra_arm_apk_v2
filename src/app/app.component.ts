import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { leerSesion, rutaInicial } from './auth.guard';
import { RecetasService } from './Services/recetas';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent {

  private readonly router = inject(Router);
  private readonly recetas = inject(RecetasService);

  constructor() {
    this.restaurarSesion();
    this.recetas.iniciarAutoRefresh();
  }

  private restaurarSesion() {
    const destino = rutaInicial(leerSesion());
    if (!destino) return;
    setTimeout(() => this.router.navigateByUrl(destino), 0);
  }
}
