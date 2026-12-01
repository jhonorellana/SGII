import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface Amortizacion {
  id_amortizacion?: number;
  id_inversion: number;
  numero_cuota?: number;
  fecha_pago: string;
  interes?: number;
  capital?: number;
  descuento?: number;
  total?: number;
  int_parcial?: number;
  retencion?: number;
  id_estado_amortizacion: number;
  eliminado: boolean;
  fecha_creacion?: string;
  fecha_actualizacion?: string;
  inversion?: any;
  estadoAmortizacion?: any;
  estado_amortizacion?: any; // Para datos del backend con snake_case
  replicar_fecha_relacionadas?: boolean;
  ids_amortizaciones_relacionadas?: number[];
  total_cuotas_actualizadas?: number;
  replicado_grupo?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AmortizacionService {
  private apiUrl = 'http://127.0.0.1:8000/api/amortizaciones';

  constructor(private http: HttpClient) {}

  getAll(): Observable<Amortizacion[]> {
    return this.http.get<Amortizacion[]>(this.apiUrl).pipe(
      map((data: Amortizacion[]) => data.map((a: Amortizacion) => ({
        ...a,
        eliminado: typeof a.eliminado === 'boolean' ? a.eliminado : a.eliminado === 1 || a.eliminado === '1'
      })))
    );
  }

  getProximas(limit: number = 5): Observable<Amortizacion[]> {
    return this.http.get<Amortizacion[]>(`${this.apiUrl}/proximas?limit=${limit}`).pipe(
      map((data: Amortizacion[]) => data.map((a: Amortizacion) => ({
        ...a,
        eliminado: typeof a.eliminado === 'boolean' ? a.eliminado : a.eliminado === 1 || a.eliminado === '1'
      })))
    );
  }

  getById(id: number): Observable<Amortizacion> {
    return this.http.get<Amortizacion>(`${this.apiUrl}/${id}`);
  }

  getByInversion(idInversion: number): Observable<Amortizacion[]> {
    return this.http.get<Amortizacion[]>(`${this.apiUrl}/inversion/${idInversion}`).pipe(
      map((data: Amortizacion[]) => data.map((a: Amortizacion) => ({
        ...a,
        eliminado: typeof a.eliminado === 'boolean' ? a.eliminado : a.eliminado === 1 || a.eliminado === '1'
      })))
    );
  }

  create(amortizacion: Amortizacion): Observable<Amortizacion> {
    return this.http.post<Amortizacion>(this.apiUrl, amortizacion);
  }

  update(id: number, amortizacion: Amortizacion): Observable<Amortizacion> {
    return this.http.put<Amortizacion>(`${this.apiUrl}/${id}`, amortizacion);
  }

  delete(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }

  // Método para registrar pago parcial y dividir la amortización
  registrarPagoParcial(id: number, data: { pago_actual: any; saldo_restante: any; observacion?: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/pago-parcial`, data);
  }

  // Método para consultar el historial de pagos parciales de una amortización
  getHistorialPagos(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/${id}/historial-pagos`);
  }

  // Método para desactivar amortizaciones por inversión y fecha de venta
  desactivarPorFechaInversion(idInversion: number, fechaVenta: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/desactivar-por-fecha-inversion`, {
      id_inversion: idInversion,
      fecha_venta: fechaVenta
    });
  }
// Método para consultar otras cuotas del mismo instrumento y propietario que vencen el mismo día
  getCuotasRelacionadasVencimiento(id: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/${id}/cuotas-relacionadas-vencimiento`);
  }

  // Método para cambiar la fecha de pago a un grupo de cuotas seleccionadas
  cambiarFechaGrupo(data: { id_amortizaciones: number[]; nueva_fecha_pago: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/cambiar-fecha-grupo`, data);
  }
}
