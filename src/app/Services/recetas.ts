import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { ApiService, RecetaEmitida } from './api';
import { Crypto } from './crypto';

const CACHE_PREFIX = 'hydra_recetas_cache_';
const CACHE_LIMIT = 10;
const REFRESH_MS = 30 * 60 * 1000;

export interface RecetasEstado {
  cargando: boolean;
  online: boolean;
  actualizadoEn: string | null;
  desdeCache: boolean;
  error: string | null;
}

interface CacheRecetas {
  actualizadoEn: string;
  recetas: RecetaEmitida[];
}

interface ContextoRecetas {
  cacheKey: string;
  runPlano: string;
}

@Injectable({ providedIn: 'root' })
export class RecetasService {

  private readonly recetasSubject = new BehaviorSubject<RecetaEmitida[]>([]);
  private readonly estadoSubject = new BehaviorSubject<RecetasEstado>({
    cargando: false,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    actualizadoEn: null,
    desdeCache: false,
    error: null
  });

  readonly recetas$ = this.recetasSubject.asObservable();
  readonly estado$ = this.estadoSubject.asObservable();

  private timer: ReturnType<typeof setInterval> | null = null;
  private refrescando = false;
  private escuchandoRed = false;
  private readonly api = inject(ApiService);
  private readonly crypto = inject(Crypto);

  constructor() {
    this.registrarEventosRed();
  }

  iniciarAutoRefresh(): void {
    if (this.timer) return;
    void this.precargar();
    this.timer = setInterval(() => {
      void this.refrescar();
    }, REFRESH_MS);
  }

  detenerAutoRefresh(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  async precargar(): Promise<void> {
    const contexto = await this.obtenerContexto();
    if (!contexto) {
      this.recetasSubject.next([]);
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        cargando: false,
        actualizadoEn: null,
        desdeCache: false,
        error: null
      });
      return;
    }

    const cache = this.leerCache(contexto.cacheKey);
    if (cache) {
      this.recetasSubject.next(cache.recetas);
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        actualizadoEn: cache.actualizadoEn,
        desdeCache: true,
        error: null
      });
    }

    await this.refrescar();
  }

  async refrescar(): Promise<void> {
    if (this.refrescando) return;

    const contexto = await this.obtenerContexto();
    if (!contexto) {
      this.refrescando = false;
      this.recetasSubject.next([]);
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        cargando: false,
        actualizadoEn: null,
        desdeCache: false,
        error: null
      });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        cargando: false,
        online: false,
        desdeCache: true,
        error: 'Sin conexión. Mostrando las últimas recetas guardadas.'
      });
      return;
    }

    if (!contexto.runPlano) {
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        cargando: false,
        online: true,
        desdeCache: true,
        error: 'No se pudo identificar el RUN del paciente.'
      });
      return;
    }

    this.refrescando = true;
    this.estadoSubject.next({
      ...this.estadoSubject.value,
      cargando: true,
      online: true,
      error: null
    });

    try {
      const recetas = await firstValueFrom(this.api.getRecetas(contexto.runPlano));
      const filtradas = this.filtrarRecetas(recetas);
      this.guardarCache(contexto.cacheKey, filtradas);
      this.recetasSubject.next(filtradas);
      this.estadoSubject.next({
        cargando: false,
        online: true,
        actualizadoEn: new Date().toISOString(),
        desdeCache: false,
        error: null
      });
    } catch {
      const cache = this.leerCache(contexto.cacheKey);
      if (cache) {
        this.recetasSubject.next(cache.recetas);
      }
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        cargando: false,
        online: typeof navigator === 'undefined' ? true : navigator.onLine,
        actualizadoEn: cache?.actualizadoEn ?? this.estadoSubject.value.actualizadoEn,
        desdeCache: true,
        error: 'No se pudieron actualizar las recetas.'
      });
    } finally {
      this.refrescando = false;
    }
  }

  private filtrarRecetas(recetas: RecetaEmitida[]): RecetaEmitida[] {
    const estados = new Set(['APROBADO', 'ENTREGADO_INCOMPLETO']);
    return (Array.isArray(recetas) ? recetas : [])
      .filter((r) => r?.estado && estados.has(r.estado))
      .sort((a, b) => this.fechaMs(b.creadoEn) - this.fechaMs(a.creadoEn))
      .slice(0, CACHE_LIMIT);
  }

  private fechaMs(valor?: string | null): number {
    if (!valor) return 0;
    const ms = new Date(valor).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }

  private async obtenerContexto(): Promise<ContextoRecetas | null> {
    const raw = localStorage.getItem('hydra_sesion');
    if (!raw) return null;

    let sesion: any;
    try {
      sesion = JSON.parse(raw);
    } catch {
      return null;
    }

    const clave = sesion?.tipo === 'familiar' ? sesion?.runPaciente : sesion?.dbId;
    if (!clave) return null;

    let runPlano = String(sesion?.runPPlano || sesion?.display?.runP || '').trim();
    if (!runPlano) {
      try {
        runPlano = String(await this.crypto.getNombreOriginal(clave)).trim();
      } catch {
        runPlano = '';
      }
    }

    return {
      cacheKey: `${CACHE_PREFIX}${clave}`,
      runPlano
    };
  }

  private leerCache(cacheKey: string): CacheRecetas | null {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!Array.isArray(data?.recetas)) return null;
      return {
        actualizadoEn: typeof data.actualizadoEn === 'string' ? data.actualizadoEn : '',
        recetas: data.recetas.slice(0, CACHE_LIMIT)
      };
    } catch {
      return null;
    }
  }

  private guardarCache(cacheKey: string, recetas: RecetaEmitida[]): void {
    const payload: CacheRecetas = {
      actualizadoEn: new Date().toISOString(),
      recetas: recetas.slice(0, CACHE_LIMIT)
    };
    localStorage.removeItem(cacheKey);
    localStorage.setItem(cacheKey, JSON.stringify(payload));
  }

  private registrarEventosRed(): void {
    if (this.escuchandoRed || typeof window === 'undefined') return;
    this.escuchandoRed = true;

    window.addEventListener('online', () => {
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        online: true,
        error: null
      });
      void this.refrescar();
    });

    window.addEventListener('offline', () => {
      this.estadoSubject.next({
        ...this.estadoSubject.value,
        online: false,
        desdeCache: true,
        error: 'Sin conexión. Mostrando las últimas recetas guardadas.'
      });
    });
  }
}
