import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService, ApiResponse } from './api.service';

export interface ShareIssuerOption {
  key: string;
  issuer_id: number;
  label: string;
  nombre_base: string;
  codigo: string;
  tipo: string | null;
  nominal: number | null;
  clase_etiqueta: string | null;
  codigo_seb: string | null;
  es_multiclase: boolean;
}

export interface SharesHistoryRecord {
  fecha: string;
  emisor: string;
  cantidad: number | string;
  valor: number | string;
  precio: number | string;
  transacciones: number | string;
}

export interface ShareDetailRecord {
  id: number;
  cantidad: number;
  precio: number;
  valor_nominal: number;
  valor_efectivo: number;
  tipo: string;
}

export interface PortfolioShareKPIs {
  precio_minimo: number;
  precio_maximo: number;
  precio_promedio: number;
  volumen_total: number;
  acciones_totales: number;
  transacciones_totales: number;
  primer_precio_periodo: number;
  ultimo_precio_periodo: number;
  variacion_periodo_pct: number;
}

export interface PortfolioShareSocio {
  id_persona: number;
  persona: string;
  cantidad: number;
  capital_invertido: number;
  valor_mercado: number;
  costo_promedio?: number;
}

export interface PortfolioShareItem {
  id_emisor: number;
  emisor_nombre: string;
  id_emisor_legacy: number | null;
  cantidad_acciones: number;
  capital_invertido: number;
  valor_mercado: number;
  utilidad_perdida_no_realizada: number;
  porcentaje_rendimiento: number;
  costo_promedio: number;
  precio_ultimo: number;
  fecha_ultimo_precio: string | null;
  variacion_diaria_pct: number;
  tendencia_diaria: string;
  socios: PortfolioShareSocio[];
  historico: SharesHistoryRecord[];
  kpis: PortfolioShareKPIs;
  // UI helper fields
  chartData?: any;
  chartOptions?: any;
}

@Injectable({
  providedIn: 'root'
})
export class SharesHistoryService {
  constructor(private apiService: ApiService) {}

  getEmisores(): Observable<ApiResponse<ShareIssuerOption[]>> {
    return this.apiService.get<ShareIssuerOption[]>(
      'reportes/historico-acciones/emisores'
    );
  }

  getHistorico(
    issuerId: number,
    year: number = 0,
    tipo?: string | null,
    nominal?: number | null
  ): Observable<ApiResponse<SharesHistoryRecord[]>> {
    const params = new URLSearchParams({
      issuer: String(issuerId),
      year: String(year)
    });
    if (tipo) {
      params.set('tipo', tipo);
    }
    if (nominal !== null && nominal !== undefined) {
      params.set('nominal', String(nominal));
    }
    return this.apiService.get<SharesHistoryRecord[]>(
      `reportes/historico-acciones?${params.toString()}`
    );
  }

  getHistoricoPortafolio(year: number = 2026): Observable<ApiResponse<PortfolioShareItem[]>> {
    return this.apiService.get<PortfolioShareItem[]>(
      `reportes/historico-acciones/portafolio?year=${year}`
    );
  }

  getDetallesDiarios(
    issuerId: number,
    date: string,
    tipo?: string | null,
    nominal?: number | null
  ): Observable<ApiResponse<ShareDetailRecord[]>> {
    const params = new URLSearchParams({
      issuer: String(issuerId),
      date
    });
    if (tipo) {
      params.set('tipo', tipo);
    }
    if (nominal !== null && nominal !== undefined) {
      params.set('nominal', String(nominal));
    }
    return this.apiService.get<ShareDetailRecord[]>(
      `reportes/historico-acciones/detalles?${params.toString()}`
    );
  }
}
