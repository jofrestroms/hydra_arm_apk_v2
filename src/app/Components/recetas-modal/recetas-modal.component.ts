import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule, ModalController, ToastController } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { RecetaEmitida } from '../../Services/api';
import { RecetasEstado, RecetasService } from '../../Services/recetas';

@Component({
  selector: 'app-recetas-modal',
  templateUrl: './recetas-modal.component.html',
  styleUrls: ['./recetas-modal.component.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule]
})
export class RecetasModalComponent implements OnInit, OnDestroy {

  recetas: RecetaEmitida[] = [];
  estado: RecetasEstado = {
    cargando: false,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    actualizadoEn: null,
    desdeCache: false,
    error: null
  };

  private readonly subs = new Subscription();
  private readonly modalCtrl = inject(ModalController);
  private readonly recetasService = inject(RecetasService);
  private readonly toastCtrl = inject(ToastController);

  async ngOnInit(): Promise<void> {
    this.subs.add(this.recetasService.recetas$.subscribe((recetas) => {
      this.recetas = recetas;
    }));
    this.subs.add(this.recetasService.estado$.subscribe((estado) => {
      this.estado = estado;
    }));
    await this.recetasService.precargar();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  cerrar(): void {
    void this.modalCtrl.dismiss();
  }

  estadoReceta(estado: string): string {
    if (estado === 'ENTREGADO_INCOMPLETO') return 'Entregado incompleto';
    if (estado === 'APROBADO') return 'Aprobada';
    return estado;
  }

  colorEstado(estado: string): string {
    return estado === 'ENTREGADO_INCOMPLETO' ? 'warning' : 'success';
  }

  medicamentosTexto(receta: RecetaEmitida): string {
    return (receta.medicamentos || [])
      .map((m) => `${m.medicamento} (${m.dosis})`)
      .join(', ');
  }

  async abrirViewer(receta: RecetaEmitida): Promise<void> {
    if (!this.estado.online || !navigator.onLine) {
      await this.mostrarToast('Sin conexión. No se puede abrir el visor ahora.', 'warning');
      return;
    }

    const url = receta.viewerUrl
      || `https://hydra-web-completo.onrender.com/receta/?token=${encodeURIComponent(receta.token)}`;

    const ventana = window.open(url, '_blank');
    if (ventana) {
      ventana.opener = null;
      return;
    }
    window.location.href = url;
  }

  private async mostrarToast(mensaje: string, color: string): Promise<void> {
    const toast = await this.toastCtrl.create({
      message: mensaje,
      duration: 2500,
      color,
      position: 'bottom'
    });
    await toast.present();
  }
}
