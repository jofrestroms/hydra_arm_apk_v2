import { Injectable } from '@angular/core';
import { AuthService } from './auth';

const CRUD_URL = 'https://hydra-crud.onrender.com/api';

export interface PlanCobertura {
  tipo: string;
  descripcion?: string;
  eventosPorAnio?: number;
  deducibleUsd?: number;
  deducibleClp?: number;
  limiteUsd?: number;
  limiteClp?: number;
}

export interface Plan {
  idPlan: number;
  codigo: string;
  nombre: string;
  descripcion?: string;
  precioUsdMensual: number;
  precioUsdAnual: number;
  precioClpMensual: number;
  precioClpAnual: number;
  coberturas?: PlanCobertura[];
}

export interface PagosConfig {
  paypalClientId: string;
  paypalCurrency: string;
  paypalEnv: string;
  paypalEnabled: boolean;
  webpayEnabled: boolean;
  monedas: string[];
}

export interface SuscripcionActual {
  idSuscripcion: number;
  planCodigo: string | null;
  planNombre: string | null;
  ciclo: string;
  gateway: string;
  moneda: string;
  estado: string;
  tarjetaTipo: string | null;
  tarjetaUltimos4: string | null;
  paypalSubscriptionId: string | null;
  fechaInicio: string | null;
  proximoCobro: string | null;
  fechaCancelacion: string | null;
}

export interface PagoHistorial {
  idPago: number;
  monto: number;
  moneda: string;
  fecha: string;
  gateway: string;
  tipo: string;
  estado: string | null;
  referencia: string | null;
  paypalOrderId: string | null;
  paypalCaptureId: string | null;
}

export interface IniciarSuscripcionPaypalResponse {
  idSuscripcion: number;
  paypalSubscriptionId: string;
  approvalUrl: string;
}

export interface CrearOrdenResponse {
  orderId: string;
  approvalUrl: string;
  moneda: string;
  monto: number;
}

export interface SiniestroActual {
  idSiniestro: number;
  suscripcionId: number;
  pacienteRunP: string;
  tipo: string;
  descripcion: string;
  estado: string;
  imagenes: string[];
  imagenesUrls: string[];
  montoEstimadoClp: number | null;
  montoEstimadoUsd: number | null;
  deducibleClp: number | null;
  deducibleUsd: number | null;
  observaciones: string | null;
  resueltoPor: string | null;
  creadoEn: string | null;
  resueltoEn: string | null;
}

@Injectable({ providedIn: 'root' })
export class PagosService {

  constructor(private auth: AuthService) { }

  pacienteRunParaPago(): string | undefined {
    try {
      const raw = localStorage.getItem('hydra_sesion');
      if (!raw) return undefined;
      const sesion = JSON.parse(raw);
      return sesion?.tipo === 'familiar' ? (sesion.runPaciente || undefined) : undefined;
    } catch {
      return undefined;
    }
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const ejecutar = () => fetch(`${CRUD_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...this.auth.getAuthHeaders(),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    let res = await ejecutar();
    if (res.status === 401) {
      const refrescado = await this.auth.refrescarToken().catch(() => false);
      if (refrescado) res = await ejecutar();
    }
    if (res.status === 401) {
      throw new Error('Tu sesión venció o no tienes permisos. Vuelve a iniciar sesión.');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({} as any));
      throw new Error(err.error || err.message || `HTTP ${res.status}`);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async requestFormData<T>(path: string, body: FormData): Promise<T> {
    const ejecutar = () => fetch(`${CRUD_URL}${path}`, {
      method: 'POST',
      headers: this.auth.getAuthHeaders(),
      body,
    });
    let res = await ejecutar();
    if (res.status === 401) {
      const refrescado = await this.auth.refrescarToken().catch(() => false);
      if (refrescado) res = await ejecutar();
    }
    if (res.status === 401) {
      throw new Error('Tu sesión venció o no tienes permisos. Vuelve a iniciar sesión.');
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({} as any));
      throw new Error(err.error || err.message || `HTTP ${res.status}`);
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private conPaciente(path: string): string {
    const run = this.pacienteRunParaPago();
    return run ? `${path}?pacienteRunP=${encodeURIComponent(run)}` : path;
  }

  getPlanes(): Promise<Plan[]> {
    return this.request<Plan[]>('/planes');
  }

  getPagosConfig(): Promise<PagosConfig> {
    return this.request<PagosConfig>('/pagos/config');
  }

  getMiSuscripcion(): Promise<SuscripcionActual> {
    return this.request<SuscripcionActual>(this.conPaciente('/suscripciones/mia'));
  }

  getMisPagos(): Promise<PagoHistorial[]> {
    return this.request<PagoHistorial[]>(this.conPaciente('/pagos/mios'));
  }

  iniciarSuscripcionPaypal(idPlan: number, ciclo: string): Promise<IniciarSuscripcionPaypalResponse> {
    return this.request<IniciarSuscripcionPaypalResponse>('/suscripciones/paypal/iniciar', {
      method: 'POST',
      body: JSON.stringify({ idPlan, ciclo, pacienteRunP: this.pacienteRunParaPago() }),
    });
  }

  crearOrdenPaypal(idPlan: number, ciclo: string): Promise<CrearOrdenResponse> {
    return this.request<CrearOrdenResponse>('/pagos/orden', {
      method: 'POST',
      body: JSON.stringify({ idPlan, ciclo, pacienteRunP: this.pacienteRunParaPago() }),
    });
  }

  capturarOrdenPaypal(orderId: string): Promise<PagoHistorial> {
    const run = this.pacienteRunParaPago();
    const query = run ? `?pacienteRunP=${encodeURIComponent(run)}` : '';
    return this.request<PagoHistorial>(`/pagos/orden/${encodeURIComponent(orderId)}/capturar${query}`, {
      method: 'POST',
    });
  }

  sincronizarSuscripcion(id: number): Promise<SuscripcionActual> {
    return this.request<SuscripcionActual>(`/suscripciones/${id}/sincronizar`, { method: 'POST' });
  }

  cancelarSuscripcion(id: number): Promise<SuscripcionActual> {
    return this.request<SuscripcionActual>(`/suscripciones/${id}/cancelar`, { method: 'POST' });
  }

  crearSiniestro(formData: FormData): Promise<SiniestroActual> {
    return this.requestFormData<SiniestroActual>('/siniestros', formData);
  }

  getMisSiniestros(): Promise<SiniestroActual[]> {
    return this.request<SiniestroActual[]>(this.conPaciente('/siniestros/mios'));
  }
}
