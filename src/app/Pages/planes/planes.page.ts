import { Component, OnInit } from '@angular/core';
import { ToastController } from '@ionic/angular';
import { Browser } from '@capacitor/browser';
import { PagosService, PagosConfig, Plan, PlanCobertura } from '../../Services/pagos';

@Component({
  selector: 'app-planes',
  templateUrl: './planes.page.html',
  styleUrls: ['./planes.page.scss'],
  standalone: false,
})
export class PlanesPage implements OnInit {

  planes: Plan[] = [];
  config: PagosConfig | null = null;
  ciclo: 'MENSUAL' | 'ANUAL' = 'MENSUAL';
  cargando = true;
  pagando = false;

  constructor(
    private pagos: PagosService,
    private toastCtrl: ToastController
  ) { }

  async ngOnInit() {
    await this.cargar();
  }

  async cargar() {
    this.cargando = true;
    try {
      [this.planes, this.config] = await Promise.all([
        this.pagos.getPlanes(),
        this.pagos.getPagosConfig(),
      ]);
    } catch (error) {
      console.error('Error cargando planes:', error);
      await this.mostrarToast(
        error instanceof Error ? error.message : 'No se pudieron cargar los planes.',
        'danger'
      );
    } finally {
      this.cargando = false;
    }
  }

  precio(plan: Plan): number {
    return Number(this.ciclo === 'MENSUAL' ? plan.precioUsdMensual : plan.precioUsdAnual);
  }

  formatoPrecio(plan: Plan): string {
    return `$${this.precio(plan).toFixed(2)} USD`;
  }

  detalleCobertura(cobertura: PlanCobertura): string {
    const partes: string[] = [];
    if (cobertura.deducibleUsd != null) {
      partes.push(`deducible $${Number(cobertura.deducibleUsd).toFixed(2)}`);
    }
    if (cobertura.limiteUsd != null) {
      partes.push(`límite $${Number(cobertura.limiteUsd).toFixed(2)}`);
    }
    return partes.length ? ` (${partes.join(' · ')})` : '';
  }

  async contratar(plan: Plan) {
    if (this.pagando) return;
    this.pagando = true;
    try {
      const respuesta = await this.pagos.iniciarSuscripcionPaypal(plan.idPlan, this.ciclo);
      localStorage.setItem('hydra_pago_pendiente', JSON.stringify({
        idPlan: plan.idPlan,
        ciclo: this.ciclo,
        gateway: 'PAYPAL',
        idSuscripcion: respuesta.idSuscripcion,
      }));
      await Browser.open({ url: respuesta.approvalUrl });
      await this.mostrarToast('Completa el pago en PayPal y vuelve a la app; luego sincroniza en Mi plan.', 'primary');
    } catch (error) {
      console.error('Error iniciando pago PayPal:', error);
      await this.mostrarToast(
        error instanceof Error ? error.message : 'No se pudo iniciar el pago.',
        'danger'
      );
    } finally {
      this.pagando = false;
    }
  }

  async mostrarToast(mensaje: string, color: string) {
    const toast = await this.toastCtrl.create({ message: mensaje, duration: 3000, color, position: 'bottom' });
    await toast.present();
  }
}
