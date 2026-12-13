import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService, ApiResponse } from './api.service';

export interface LibroOrdenesKpis {
  vol_total_bid_usd: number;
  vol_total_ask_usd: number;
  ordenes_total_bid: number;
  ordenes_total_ask: number;
  obi_mercado_pct: number;
  emisores_activos: number;
  emisores_en_portafolio: number;
}

export interface LibroOrdenesResumenItem {
  codigo_seb: string;
  issuer_id: number | null;
  id_emisor_sipro: number | null;
  emisor_canonico: string;
  tipo_valor: string;
  clase_etiqueta: string;
  valor_nominal: number | null;
  fuente: 'AGENTE_1530' | 'BOLETIN_OYD';
  enriquecido_boletin: boolean;
  best_bid: number | null;
  best_ask: number | null;
  spread_usd: number | null;
  spread_pct: number | null;
  vol_bid_usd: number;
  vol_ask_usd: number;
  vol_total_usd: number;
  qty_bid: number;
  qty_ask: number;
  num_ordenes_bid: number;
  num_ordenes_ask: number;
  obi_pct: number | null;
  lote_minimo_ask: number | null;
  liquidez_bvq: string | null;
  precio_cierre: number | null;
  banda_min: number | null;
  banda_max: number | null;
  fecha_ult_cierre: string | null;
  diff_bid_cierre_pct: number | null;
  diff_ask_cierre_pct: number | null;
  en_portafolio: boolean;
  cantidad_portafolio: number;
  valor_mercado_portafolio: number;
  senal_codigo: string;
  senal_texto: string;
  senal_severidad: 'success' | 'danger' | 'warning' | 'neutral';
}

export interface LibroOrdenesResumenResponse {
  fecha: string | null;
  hora_captura: string | null;
  fuente_dia: 'AGENTE_1530' | 'BOLETIN_OYD' | null;
  enriquecido_dia: boolean;
  fechas_disponibles: string[];
  auditoria_dia: any;
  kpis: LibroOrdenesKpis;
  items: LibroOrdenesResumenItem[];
  etl_status: any;
}

export interface LibroOrdenesLadderRow {
  precio: number;
  cantidad: number;
  volumen_usd: number;
  acumulado_usd: number;
  pct_barra: number;
  lote_minimo?: number | null;
  procedencia: string | null;
  condicion: string | null;
  fuente: string;
  clase_origen: string;
}

export interface LibroOrdenesProfundidadResponse {
  codigo_seb: string;
  fecha: string | null;
  clase: any;
  precio_cierre: number | null;
  banda_min: number | null;
  banda_max: number | null;
  fecha_ult_cierre: string | null;
  portafolio: { cantidad: number; valor_mercado: number } | null;
  resumen: {
    best_bid: number | null;
    best_ask: number | null;
    spread_pct: number | null;
    vol_bid_usd: number;
    vol_ask_usd: number;
    obi_pct: number | null;
  };
  demandas: LibroOrdenesLadderRow[];
  ofertas: LibroOrdenesLadderRow[];
}

export interface LibroOrdenesHistoricoPunto {
  fecha: string;
  best_bid: number | null;
  best_ask: number | null;
  precio_negociado: number | null;
  monto_negociado: number;
  spread_pct: number | null;
  vol_bid_usd: number;
  vol_ask_usd: number;
  obi_pct: number | null;
  fuente: string;
}

export interface LibroOrdenesEstacionalidadPunto {
  anio: number;
  mes: number;
  dias: number;
  obi_promedio: number | null;
  bid_promedio: number | null;
  ask_promedio: number | null;
  vol_bid_prom: number;
  vol_ask_prom: number;
}

export interface LibroOrdenesHistoricoResponse {
  codigo_seb: string;
  clase: any;
  rango: string;
  serie: LibroOrdenesHistoricoPunto[];
  estacionalidad: LibroOrdenesEstacionalidadPunto[];
}

export interface LibroOrdenesAuditoriaResponse {
  kpis: {
    total_boletines: number;
    validos: number;
    validos_cargados: number;
    validos_enriquecidos: number;
    stale_fecha: number;
    stale_hash: number;
    invalidos: number;
    confiabilidad_pct: number;
  };
  registros: any[];
  sin_mapear: Array<{
    emisor_raw: string;
    ocurrencias: number;
    precio_min: number;
    precio_max: number;
    ultima_fecha: string;
  }>;
  clases: Array<{
    codigo_seb: string;
    emisor_canonico: string;
    tipo_valor: string;
    clase_etiqueta: string;
    valor_nominal: number | null;
  }>;
}

@Injectable({
  providedIn: 'root'
})
export class LibroOrdenesService {
  private base = 'renta-variable/libro-ordenes';

  constructor(private api: ApiService) {}

  getResumen(fecha?: string): Observable<ApiResponse<LibroOrdenesResumenResponse>> {
    const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
    return this.api.get<LibroOrdenesResumenResponse>(`${this.base}/resumen${q}`);
  }

  getProfundidad(codigoSeb: string, fecha?: string): Observable<ApiResponse<LibroOrdenesProfundidadResponse>> {
    const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
    return this.api.get<LibroOrdenesProfundidadResponse>(`${this.base}/profundidad/${encodeURIComponent(codigoSeb)}${q}`);
  }

  getHistorico(codigoSeb: string, rango: string = '1A'): Observable<ApiResponse<LibroOrdenesHistoricoResponse>> {
    return this.api.get<LibroOrdenesHistoricoResponse>(`${this.base}/historico/${encodeURIComponent(codigoSeb)}?rango=${encodeURIComponent(rango)}`);
  }

  getAuditoria(limit: number = 150): Observable<ApiResponse<LibroOrdenesAuditoriaResponse>> {
    return this.api.get<LibroOrdenesAuditoriaResponse>(`${this.base}/auditoria?limit=${limit}`);
  }

  getStatus(): Observable<ApiResponse<any>> {
    return this.api.get<any>(`${this.base}/status`);
  }

  sync(modo: 'pendientes' | 'fecha' | 'all' = 'pendientes', fecha?: string): Observable<ApiResponse<any>> {
    return this.api.post<any>(`${this.base}/sync`, { modo, fecha });
  }

  guardarAlias(payload: {
    emisor_raw: string;
    codigo_seb: string;
    usa_rango_precio?: boolean;
    precio_min?: number | null;
    precio_max?: number | null;
  }): Observable<ApiResponse<any>> {
    return this.api.post<any>(`${this.base}/alias`, payload);
  }
}
