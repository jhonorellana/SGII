import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface BvqFileResult {
  url: string;
  archivo: string;
  carpeta: string;
  path: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  size_bytes: number;
  error?: string | null;
}

export interface BvqDownloadResponse {
  success: boolean;
  message: string;
  data: {
    fecha: string;
    directorio_base: string;
    total_archivos: number;
    exitosos: number;
    fallidos: number;
    tiempo_ejecucion_segundos: number;
    archivos: BvqFileResult[];
    importacion_acciones?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_bonos?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_dividendos?: {
      success: boolean;
      message: string;
      imported_count: number;
      total_records_in_db?: number;
    };
    importacion_facturas?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_genericos?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_obligaciones?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_papeles?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_titularizaciones?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_vector?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
    };
    importacion_notas_credito?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
      total_in_db?: number;
    };
    importacion_maximos_minimos?: {
      success: boolean;
      message: string;
      imported_count: number;
      last_date_in_db?: string;
      total_in_db?: number;
    };
  };
}

export interface BvqHistoryItem {
  fecha: string;
  carpeta: string;
  ruta_completa: string;
  total_archivos: number;
  tamano_total_mb: number;
}

@Injectable({
  providedIn: 'root'
})
export class BvqDownloaderService {
  private apiUrl = `${environment.apiUrl}/bvq`;

  constructor(private http: HttpClient) {}

  descargar(
    fecha?: string,
    importarAcciones: boolean = false,
    importarBonos: boolean = false,
    importarDividendos: boolean = false,
    importarFacturas: boolean = false,
    importarGenericos: boolean = false,
    importarObligaciones: boolean = false,
    importarPapeles: boolean = false,
    importarTitularizaciones: boolean = false,
    importarVector: boolean = false,
    importarNotasCredito: boolean = false
  ): Observable<BvqDownloadResponse> {
    return this.http.post<BvqDownloadResponse>(`${this.apiUrl}/descargar`, {
      fecha,
      importar_acciones: importarAcciones,
      importar_bonos: importarBonos,
      importar_dividendos: importarDividendos,
      importar_facturas: importarFacturas,
      importar_genericos: importarGenericos,
      importar_obligaciones: importarObligaciones,
      importar_papeles: importarPapeles,
      importar_titularizaciones: importarTitularizaciones,
      importar_vector: importarVector,
      importar_notas_credito: importarNotasCredito
    });
  }

  descargarModulo(modulo: string, fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/descargar-modulo`, { modulo, fecha });
  }

  importarAcciones(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-acciones`, { fecha });
  }

  importarBonos(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-bonos`, { fecha });
  }

  importarDividendos(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-dividendos`, { fecha });
  }

  importarFacturas(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-facturas`, { fecha });
  }

  importarGenericos(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-genericos`, { fecha });
  }

  importarObligaciones(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-obligaciones`, { fecha });
  }

  importarPapeles(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-papeles`, { fecha });
  }

  importarTitularizaciones(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-titularizaciones`, { fecha });
  }

  importarVector(fecha?: string, file_path?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-vector`, { fecha, file_path });
  }

  importarNotasCredito(fecha?: string, force: boolean = false): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-notas-credito`, { fecha, force });
  }

  importarMaximosMinimos(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-maximos-minimos`, { fecha });
  }

  getHistorial(): Observable<{
    success: boolean;
    last_date_shares?: string;
    last_date_bonds?: string;
    total_dividends?: number;
    last_date_facturas?: string;
    last_date_genericos?: string;
    last_date_obligaciones?: string;
    last_date_papeles?: string;
    last_date_titularizaciones?: string;
    last_date_vector?: string;
    last_date_notas_credito?: string;
    total_notas_credito?: number;
    last_date_maximos_minimos?: string;
    total_maximos_minimos?: number;
    resumen_notas_credito?: {
      total_registros: number;
      fecha_minima: string | null;
      fecha_maxima: string | null;
      total_nominal: number;
      total_efectivo: number;
      count_bvg: number;
      count_bvq: number;
    };
    data: BvqHistoryItem[];
  }> {
    return this.http.get<{
      success: boolean;
      last_date_shares?: string;
      last_date_bonds?: string;
      total_dividends?: number;
      last_date_facturas?: string;
      last_date_genericos?: string;
      last_date_obligaciones?: string;
      last_date_papeles?: string;
      last_date_titularizaciones?: string;
      last_date_vector?: string;
      last_date_notas_credito?: string;
      total_notas_credito?: number;
      resumen_notas_credito?: {
        total_registros: number;
        fecha_minima: string | null;
        fecha_maxima: string | null;
        total_nominal: number;
        total_efectivo: number;
        count_bvg: number;
        count_bvq: number;
      };
      data: BvqHistoryItem[];
    }>(`${this.apiUrl}/historial`);
  }

  generarBackup(target: 'inversion' | 'sipro_desa' | 'both' = 'both'): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/generar-backup`, { target });
  }

  getDownloadBackupUrl(filename: string): string {
    return `${this.apiUrl}/descargar-backup-file/${filename}`;
  }

  ejecutarProcedimientos(): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/ejecutar-sps`, {});
  }

  importarLibroOrdenes(fecha?: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/importar-libro-ordenes`, {
      modo: fecha ? 'fecha' : 'pendientes',
      fecha
    });
  }

  getEstadoLibroOrdenes(): Observable<any> {
    return this.http.get<any>(`${environment.apiUrl}/renta-variable/libro-ordenes/status`);
  }
}




