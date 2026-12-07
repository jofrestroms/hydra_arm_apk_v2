import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { PagosService, PagoHistorial, SiniestroActual, SuscripcionActual } from '../../Services/pagos';
import { Crypto } from '../../Services/crypto';

interface FotoSiniestro {
  file: File;
  preview: string;
}

@Component({
  selector: 'app-mi-plan',
  templateUrl: './mi-plan.page.html',
  styleUrls: ['./mi-plan.page.scss'],
  standalone: false,
})
export class MiPlanPage implements OnInit {

  suscripcion: SuscripcionActual | null = null;
  pagos: PagoHistorial[] = [];
  siniestros: SiniestroActual[] = [];
  cargando = true;
  procesando = false;

  tipoSiniestro = 'MANTENCION';
  descripcionSiniestro = '';
  fotos: FotoSiniestro[] = [];
  enviandoSiniestro = false;

  constructor(
    private router: Router,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private pagosService: PagosService,
    private cripto: Crypto
  ) { }

  ngOnInit() { }

  ionViewWillEnter() {
    if (!this.sesionValida()) return;
    void this.cargarTodo();
  }

  private sesionValida(): boolean {
    try {
      const raw = localStorage.getItem('hydra_sesion');
      if (!raw) {
        this.router.navigate(['/login']);
        return false;
      }
      const sesion = JSON.parse(raw);
      if (sesion?.tipo === 'familiar' && !sesion.runPaciente) {
        this.router.navigate(['/seleccionar-paciente']);
        return false;
      }
      return true;
    } catch {
      this.router.navigate(['/login']);
      return false;
    }
  }

  async cargarTodo() {
    this.cargando = true;
    try {
      this.suscripcion = await this.pagosService.getMiSuscripcion();
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : '';
      this.suscripcion = null;
      if (!mensaje.includes('No tienes un plan')) {
        await this.mostrarToast(mensaje || 'No se pudo cargar tu suscripción.', 'danger');
      }
    }
    this.pagos = await this.pagosService.getMisPagos().catch(() => []);
    this.siniestros = await this.pagosService.getMisSiniestros().catch(() => []);
    this.cargando = false;
  }

  formatoMonto(pago: PagoHistorial): string {
    return pago.moneda === 'USD'
      ? `$${Number(pago.monto).toFixed(2)} USD`
      : `$${Number(pago.monto).toLocaleString('es-CL')} CLP`;
  }

  async sincronizar() {
    if (!this.suscripcion || this.procesando) return;
    this.procesando = true;
    try {
      this.suscripcion = await this.pagosService.sincronizarSuscripcion(this.suscripcion.idSuscripcion);
      await this.mostrarToast('Suscripción sincronizada.', 'success');
    } catch (error) {
      await this.mostrarToast(error instanceof Error ? error.message : 'No se pudo sincronizar.', 'danger');
    } finally {
      this.procesando = false;
    }
  }

  async cancelar() {
    if (!this.suscripcion) return;
    const alerta = await this.alertCtrl.create({
      header: 'Cancelar plan',
      message: '¿Seguro que quieres cancelar tu plan? Se detendrán los próximos cobros.',
      buttons: [
        { text: 'Volver', role: 'cancel' },
        {
          text: 'Cancelar plan',
          role: 'destructive',
          handler: () => {
            void this.confirmarCancelacion();
          },
        },
      ],
    });
    await alerta.present();
  }

  private async confirmarCancelacion() {
    if (!this.suscripcion || this.procesando) return;
    this.procesando = true;
    try {
      this.suscripcion = await this.pagosService.cancelarSuscripcion(this.suscripcion.idSuscripcion);
      await this.mostrarToast('Tu plan fue cancelado.', 'success');
      await this.cargarTodo();
    } catch (error) {
      await this.mostrarToast(error instanceof Error ? error.message : 'No se pudo cancelar el plan.', 'danger');
    } finally {
      this.procesando = false;
    }
  }

  tomarFotoCamara() {
    void this.tomarFoto(CameraSource.Camera);
  }

  tomarFotoGaleria() {
    void this.tomarFoto(CameraSource.Photos);
  }

  private async tomarFoto(source: CameraSource) {
    try {
      const photo = await Camera.getPhoto({
        quality: 80,
        resultType: CameraResultType.DataUrl,
        source,
      });
      if (photo.dataUrl) {
        const file = this.cripto.base64ToFile(photo.dataUrl, `siniestro-${Date.now()}.jpg`);
        this.fotos.push({ file, preview: photo.dataUrl });
      }
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : '';
      if (!mensaje.toLowerCase().includes('cancel')) {
        await this.mostrarToast('No se pudo obtener la foto.', 'danger');
      }
    }
  }

  quitarFoto(indice: number) {
    this.fotos.splice(indice, 1);
  }

  async enviarSiniestro() {
    if (this.enviandoSiniestro) return;
    if (!this.descripcionSiniestro.trim()) {
      await this.mostrarToast('Describe qué pasó con tu prótesis.', 'warning');
      return;
    }
    if (!this.fotos.length) {
      await this.mostrarToast('Adjunta al menos una foto del siniestro.', 'warning');
      return;
    }

    const formData = new FormData();
    const run = this.pagosService.pacienteRunParaPago();
    if (run) formData.append('pacienteRunP', run);
    formData.append('tipo', this.tipoSiniestro);
    formData.append('descripcion', this.descripcionSiniestro.trim());
    this.fotos.forEach((foto) => formData.append('fotos', foto.file));

    this.enviandoSiniestro = true;
    try {
      await this.pagosService.crearSiniestro(formData);
      await this.mostrarToast('Siniestro enviado. Revisaremos las fotos y te avisaremos la resolución.', 'success');
      this.descripcionSiniestro = '';
      this.fotos = [];
      this.siniestros = await this.pagosService.getMisSiniestros().catch(() => this.siniestros);
    } catch (error) {
      await this.mostrarToast(error instanceof Error ? error.message : 'No se pudo enviar el siniestro.', 'danger');
    } finally {
      this.enviandoSiniestro = false;
    }
  }

  irPlanes() {
    this.router.navigate(['/planes']);
  }

  async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({ message: mensaje, duration: 3000, color, position: 'bottom' });
    await toast.present();
  }
}
