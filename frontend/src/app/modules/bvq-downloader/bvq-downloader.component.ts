import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { ProgressBarModule } from 'primeng/progressbar';
import { TooltipModule } from 'primeng/tooltip';
import { DialogModule } from 'primeng/dialog';
import { BvqDownloaderService, BvqDownloadResponse, BvqFileResult, BvqHistoryItem } from '../../core/bvq-downloader.service';

@Component({
  selector: 'app-bvq-downloader',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TableModule,
    ButtonModule,
    ProgressBarModule,
    TooltipModule,
    DialogModule
  ],
  templateUrl: './bvq-downloader.component.html',
  styleUrl: './bvq-downloader.component.css'
})
export class BvqDownloaderComponent implements OnInit {
  loading: boolean = false;
  loadingImport: boolean = false;
  loadingImportBonds: boolean = false;
  loadingImportDividends: boolean = false;
  loadingImportFacturas: boolean = false;
  loadingImportGenericos: boolean = false;
  loadingImportObligaciones: boolean = false;
  loadingImportPapeles: boolean = false;
  loadingImportTitularizaciones: boolean = false;
  loadingImportVector: boolean = false;
  loadingImportNotasCredito: boolean = false;
  loadingImportMaximosMinimos: boolean = false;
  loadingImportLibroOrdenes: boolean = false;
  loadingDownloadMap: { [key: string]: boolean } = {};
  fechaSeleccionada: string = this.getFechaHoyLocal();
  autoImportAcciones: boolean = true;
  autoImportBonos: boolean = true;
  autoImportDividendos: boolean = true;
  autoImportFacturas: boolean = true;
  autoImportGenericos: boolean = true;
  autoImportObligaciones: boolean = true;
  autoImportPapeles: boolean = true;
  autoImportTitularizaciones: boolean = true;
  autoImportVector: boolean = true;
  autoImportNotasCredito: boolean = true;
  autoImportMaximosMinimos: boolean = true;
  autoImportLibroOrdenes: boolean = true;
  masterAutoImport: boolean = true;

  // Flujo Secuencial de Procesos (Checkboxes de selección)
  pasoDescargar: boolean = true;
  pasoImportar: boolean = true;
  pasoEjecutarSps: boolean = true;
  pasoBackup: boolean = true;
  tipoBackup: 'both' | 'inversion' | 'sipro_desa' = 'both';

  // Estado de Ejecución del Flujo en Tiempo Real
  ejecutandoFlujo: boolean = false;
  pasoActualNumero: number = 0;
  pasoActualTexto: string = '';
  subPasoTexto: string = '';
  progresoPorcentaje: number = 0;
  pasosCompletados: { [key: number]: boolean } = { 1: false, 2: false, 3: false, 4: false };
  pasosError: { [key: number]: boolean } = { 1: false, 2: false, 3: false, 4: false };
  flujoCompletadoExitosamente: boolean = false;
  flujoError: string = '';

  // Getters para el Flujo de Procesos
  get algunPasoSeleccionado(): boolean {
    return this.pasoDescargar || this.pasoImportar || this.pasoEjecutarSps || this.pasoBackup;
  }

  get todosPasosSeleccionados(): boolean {
    return this.pasoDescargar && this.pasoImportar && this.pasoEjecutarSps && this.pasoBackup;
  }

  get totalPasosSeleccionados(): number {
    let count = 0;
    if (this.pasoDescargar) count++;
    if (this.pasoImportar) count++;
    if (this.pasoEjecutarSps) count++;
    if (this.pasoBackup) count++;
    return count;
  }

  toggleSeleccionarTodosPasos(): void {
    const nuevoValor = !this.todosPasosSeleccionados;
    this.pasoDescargar = nuevoValor;
    this.pasoImportar = nuevoValor;
    this.pasoEjecutarSps = nuevoValor;
    this.pasoBackup = nuevoValor;
    this.guardarAjustes();
  }

  isPasoSeleccionado(paso: number): boolean {
    if (paso === 1) return this.pasoDescargar;
    if (paso === 2) return this.pasoImportar;
    if (paso === 3) return this.pasoEjecutarSps;
    if (paso === 4) return this.pasoBackup;
    return false;
  }

  // Helpers Visuales para el Stepper del Flujo
  getStepCardClass(paso: number): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      return 'border-primary bg-primary-soft shadow-sm step-active-pulse';
    }
    if (this.pasosError[paso]) {
      return 'border-danger-subtle bg-light-danger';
    }
    if (this.pasosCompletados[paso]) {
      return 'border-success-subtle bg-light-success';
    }
    if (!this.isPasoSeleccionado(paso)) {
      return 'bg-light text-muted opacity-75';
    }
    return 'bg-white';
  }

  getStepIconClass(paso: number): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      return 'text-primary bg-white shadow-2xs';
    }
    if (this.pasosError[paso]) {
      return 'text-danger bg-white shadow-2xs';
    }
    if (this.pasosCompletados[paso]) {
      return 'text-success bg-white shadow-2xs';
    }
    return 'text-muted bg-light';
  }

  getStepIcon(paso: number, defaultIcon: string): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      return 'bi-hourglass-split spin text-primary';
    }
    if (this.pasosError[paso]) {
      return 'bi-x-circle-fill text-danger';
    }
    if (this.pasosCompletados[paso]) {
      return 'bi-check-circle-fill text-success';
    }
    return defaultIcon;
  }

  getStepStatusText(paso: number): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      if (paso === 1) return 'Descargando 42 boletines...';
      if (paso === 2) return this.subPasoTexto || 'Importando a BD...';
      if (paso === 3) return 'Ejecutando 6 SPs en BD...';
      if (paso === 4) return 'Generando .zip...';
    }
    if (this.pasosError[paso]) {
      if (paso === 4 && this.lastBackupResult?.message) {
        return this.lastBackupResult.message;
      }
      return 'Error en proceso';
    }
    if (this.pasosCompletados[paso]) {
      if (paso === 1) return `${this.lastDownloadResult?.exitosos ?? 0} boletines descargados`;
      if (paso === 2) return 'Tablas actualizadas';
      if (paso === 3) return 'SPs ejecutados exitosamente';
      if (paso === 4) {
        if (this.tipoBackup === 'both') return 'inversion.zip y sipro_desa.zip';
        return `${this.tipoBackup}.zip generado`;
      }
    }
    if (!this.isPasoSeleccionado(paso)) {
      return 'No seleccionado';
    }
    return 'En espera';
  }

  getStepBadgeLabel(paso: number): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      return 'En proceso';
    }
    if (this.pasosError[paso]) {
      return 'Error';
    }
    if (this.pasosCompletados[paso]) {
      return 'Listo';
    }
    if (!this.isPasoSeleccionado(paso)) {
      return 'Omitido';
    }
    return 'En espera';
  }

  getStepBadgeClass(paso: number): string {
    if (this.ejecutandoFlujo && this.pasoActualNumero === paso) {
      return 'bg-primary text-white';
    }
    if (this.pasosError[paso]) {
      return 'bg-danger text-white';
    }
    if (this.pasosCompletados[paso]) {
      return 'bg-success text-white';
    }
    if (!this.isPasoSeleccionado(paso)) {
      return 'bg-light text-muted border';
    }
    return 'bg-secondary-subtle text-secondary';
  }

  // Estado de los Modales
  displayLogModal: boolean = false;
  displayDownloadModal: boolean = false;
  displayImportModal: boolean = false;
  selectedLogFilter: 'ALL' | 'SUCCESS' | 'FAILED' = 'ALL';
  copiadoExitoso: boolean = false;

  abrirModalDescarga(): void {
    this.displayDownloadModal = true;
  }

  abrirModalImportacion(): void {
    this.displayImportModal = true;
  }

  // Estado de Copias de Seguridad (Backup BD)
  loadingBackup: boolean = false;
  displayBackupModal: boolean = false;
  lastBackupResult: any = null;

  // Estado de Ejecución de Procedimientos Almacenados (SPs)
  loadingSps: boolean = false;
  displaySpsModal: boolean = false;
  lastSpsResult: any = null;

  // Resultados y Estado de BD
  lastDownloadResult: BvqDownloadResponse['data'] | null = null;
  lastImportResult: any = null;
  lastImportBondsResult: any = null;
  lastImportDividendsResult: any = null;
  lastImportFacturasResult: any = null;
  lastImportGenericosResult: any = null;
  lastImportObligacionesResult: any = null;
  lastImportPapelesResult: any = null;
  lastImportTitularizacionesResult: any = null;
  lastImportVectorResult: any = null;
  lastImportNotasCreditoResult: any = null;
  lastImportMaximosMinimosResult: any = null;
  lastImportLibroOrdenesResult: any = null;
  lastDateSharesInDb: string | null = null;
  lastDateBondsInDb: string | null = null;
  totalDividendsInDb: number = 0;
  lastDateFacturasInDb: string | null = null;
  lastDateGenericosInDb: string | null = null;
  lastDateObligacionesInDb: string | null = null;
  lastDatePapelesInDb: string | null = null;
  lastDateTitularizacionesInDb: string | null = null;
  lastDateVectorInDb: string | null = null;
  lastDateNotasCreditoInDb: string | null = null;
  totalNotasCreditoInDb: number = 0;
  lastDateMaximosMinimosInDb: string | null = null;
  totalMaximosMinimosInDb: number = 0;
  lastDateLibroOrdenesInDb: string | null = null;
  totalLibroOrdenesInDb: number = 0;
  resumenNotasCreditoInDb: any = null;
  historial: BvqHistoryItem[] = [];
  error: string = '';

  activeTab: 'descarga' | 'historial' = 'descarga';

  toggleAllSwitches(value: boolean): void {
    this.masterAutoImport = value;
    this.autoImportAcciones = value;
    this.autoImportBonos = value;
    this.autoImportDividendos = value;
    this.autoImportFacturas = value;
    this.autoImportGenericos = value;
    this.autoImportObligaciones = value;
    this.autoImportPapeles = value;
    this.autoImportTitularizaciones = value;
    this.autoImportVector = value;
    this.autoImportNotasCredito = value;
    this.autoImportMaximosMinimos = value;
    this.autoImportLibroOrdenes = value;
    this.guardarAjustes();
  }

  setTab(tab: 'descarga' | 'historial'): void {
    this.activeTab = tab;
    this.guardarAjustes();
  }

  setLogFilter(filter: 'ALL' | 'SUCCESS' | 'FAILED'): void {
    this.selectedLogFilter = filter;
    this.guardarAjustes();
  }

  private getFechaHoyLocal(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private readonly STORAGE_KEY = 'bvq_downloader_settings';

  guardarAjustes(): void {
    try {
      const data = {
        pasoDescargar: this.pasoDescargar,
        pasoImportar: this.pasoImportar,
        pasoEjecutarSps: this.pasoEjecutarSps,
        pasoBackup: this.pasoBackup,
        tipoBackup: this.tipoBackup,
        masterAutoImport: this.masterAutoImport,
        autoImportAcciones: this.autoImportAcciones,
        autoImportBonos: this.autoImportBonos,
        autoImportDividendos: this.autoImportDividendos,
        autoImportFacturas: this.autoImportFacturas,
        autoImportGenericos: this.autoImportGenericos,
        autoImportObligaciones: this.autoImportObligaciones,
        autoImportPapeles: this.autoImportPapeles,
        autoImportTitularizaciones: this.autoImportTitularizaciones,
        autoImportVector: this.autoImportVector,
        autoImportNotasCredito: this.autoImportNotasCredito,
        autoImportMaximosMinimos: this.autoImportMaximosMinimos,
        autoImportLibroOrdenes: this.autoImportLibroOrdenes,
        activeTab: this.activeTab,
        selectedLogFilter: this.selectedLogFilter,
        lastDownloadResult: this.lastDownloadResult,
        lastImportResult: this.lastImportResult,
        lastImportBondsResult: this.lastImportBondsResult,
        lastImportDividendsResult: this.lastImportDividendsResult,
        lastImportFacturasResult: this.lastImportFacturasResult,
        lastImportGenericosResult: this.lastImportGenericosResult,
        lastImportObligacionesResult: this.lastImportObligacionesResult,
        lastImportPapelesResult: this.lastImportPapelesResult,
        lastImportTitularizacionesResult: this.lastImportTitularizacionesResult,
        lastImportVectorResult: this.lastImportVectorResult,
        lastImportNotasCreditoResult: this.lastImportNotasCreditoResult,
        lastImportMaximosMinimosResult: this.lastImportMaximosMinimosResult,
        lastImportLibroOrdenesResult: this.lastImportLibroOrdenesResult,
        lastBackupResult: this.lastBackupResult
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('No se pudo guardar la configuración en localStorage:', e);
    }
  }

  cargarAjustesGuardados(): void {
    // La fecha de descarga siempre inicia con la fecha actual del día por defecto
    this.fechaSeleccionada = this.getFechaHoyLocal();

    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        // La fecha de descarga siempre inicia con la fecha actual del día por defecto
        this.fechaSeleccionada = this.getFechaHoyLocal();
        if (data.pasoDescargar !== undefined) this.pasoDescargar = data.pasoDescargar;
        if (data.pasoImportar !== undefined) this.pasoImportar = data.pasoImportar;
        if (data.pasoEjecutarSps !== undefined) this.pasoEjecutarSps = data.pasoEjecutarSps;
        if (data.pasoBackup !== undefined) this.pasoBackup = data.pasoBackup;
        if (data.tipoBackup !== undefined) this.tipoBackup = data.tipoBackup;
        if (data.masterAutoImport !== undefined) this.masterAutoImport = data.masterAutoImport;
        if (data.autoImportAcciones !== undefined) this.autoImportAcciones = data.autoImportAcciones;
        if (data.autoImportBonos !== undefined) this.autoImportBonos = data.autoImportBonos;
        if (data.autoImportDividendos !== undefined) this.autoImportDividendos = data.autoImportDividendos;
        if (data.autoImportFacturas !== undefined) this.autoImportFacturas = data.autoImportFacturas;
        if (data.autoImportGenericos !== undefined) this.autoImportGenericos = data.autoImportGenericos;
        if (data.autoImportObligaciones !== undefined) this.autoImportObligaciones = data.autoImportObligaciones;
        if (data.autoImportPapeles !== undefined) this.autoImportPapeles = data.autoImportPapeles;
        if (data.autoImportTitularizaciones !== undefined) this.autoImportTitularizaciones = data.autoImportTitularizaciones;
        if (data.autoImportVector !== undefined) this.autoImportVector = data.autoImportVector;
        if (data.autoImportNotasCredito !== undefined) this.autoImportNotasCredito = data.autoImportNotasCredito;
        if (data.autoImportMaximosMinimos !== undefined) this.autoImportMaximosMinimos = data.autoImportMaximosMinimos;
        if (data.autoImportLibroOrdenes !== undefined) this.autoImportLibroOrdenes = data.autoImportLibroOrdenes;
        if (data.activeTab) this.activeTab = data.activeTab;
        if (data.selectedLogFilter) this.selectedLogFilter = data.selectedLogFilter;
        if (data.lastDownloadResult) this.lastDownloadResult = data.lastDownloadResult;
        if (data.lastImportResult) this.lastImportResult = data.lastImportResult;
        if (data.lastImportBondsResult) this.lastImportBondsResult = data.lastImportBondsResult;
        if (data.lastImportDividendsResult) this.lastImportDividendsResult = data.lastImportDividendsResult;
        if (data.lastImportFacturasResult) this.lastImportFacturasResult = data.lastImportFacturasResult;
        if (data.lastImportGenericosResult) this.lastImportGenericosResult = data.lastImportGenericosResult;
        if (data.lastImportObligacionesResult) this.lastImportObligacionesResult = data.lastImportObligacionesResult;
        if (data.lastImportPapelesResult) this.lastImportPapelesResult = data.lastImportPapelesResult;
        if (data.lastImportTitularizacionesResult) this.lastImportTitularizacionesResult = data.lastImportTitularizacionesResult;
        if (data.lastImportVectorResult) this.lastImportVectorResult = data.lastImportVectorResult;
        if (data.lastImportNotasCreditoResult) this.lastImportNotasCreditoResult = data.lastImportNotasCreditoResult;
        if (data.lastImportMaximosMinimosResult) this.lastImportMaximosMinimosResult = data.lastImportMaximosMinimosResult;
        if (data.lastImportLibroOrdenesResult) this.lastImportLibroOrdenesResult = data.lastImportLibroOrdenesResult;
        if (data.lastBackupResult) this.lastBackupResult = data.lastBackupResult;
      }
    } catch (e) {
      console.warn('Error al cargar la configuración de localStorage:', e);
    }
  }

  constructor(private bvqService: BvqDownloaderService) {}

  ngOnInit(): void {
    this.cargarAjustesGuardados();
    this.cargarHistorial();
    this.cargarEstadoLibroOrdenes();
  }

  cargarEstadoLibroOrdenes(): void {
    this.bvqService.getEstadoLibroOrdenes().subscribe({
      next: (res) => {
        if (res?.success && res.data) {
          this.lastDateLibroOrdenesInDb = res.data.ultima_fecha || null;
          this.totalLibroOrdenesInDb = res.data.total_ordenes || 0;
        }
      },
      error: () => {}
    });
  }

  abrirLogModal(): void {
    this.displayLogModal = true;
  }

  getSemanticStatus(result: any): { type: 'success' | 'warning' | 'danger'; text: string; cssClass: string; icon: string } | null {
    if (!result) return null;

    if (result.success === false || result.error) {
      return {
        type: 'danger',
        text: 'Error en proceso',
        cssClass: 'bg-danger-soft text-danger border border-danger-subtle',
        icon: 'bi-x-circle-fill text-danger'
      };
    }

    const count = result.imported_count ?? 0;
    if (count === 0) {
      return {
        type: 'warning',
        text: 'Sin registros nuevos (0 reg.)',
        cssClass: 'bg-warning-soft text-dark border border-warning-subtle',
        icon: 'bi-exclamation-triangle-fill text-warning'
      };
    }

    return {
      type: 'success',
      text: `+${count} reg.`,
      cssClass: 'bg-success-soft text-success border border-success-subtle',
      icon: 'bi-check-circle-fill text-success'
    };
  }

  getLogArchivosFiltrados(): any[] {
    if (!this.lastDownloadResult || !this.lastDownloadResult.archivos) return [];
    if (this.selectedLogFilter === 'SUCCESS') {
      return this.lastDownloadResult.archivos.filter(a => a.status === 'SUCCESS');
    }
    if (this.selectedLogFilter === 'FAILED') {
      return this.lastDownloadResult.archivos.filter(a => a.status === 'FAILED');
    }
    return this.lastDownloadResult.archivos;
  }

  getModuleImportLogs(): Array<{ modulo: string; tabla: string; result: any }> {
    return [
      { modulo: 'Acciones', tabla: 'shares', result: this.lastImportResult },
      { modulo: 'Bonos', tabla: 'bond_his', result: this.lastImportBondsResult },
      { modulo: 'Dividendos', tabla: 'dividendos_his', result: this.lastImportDividendsResult },
      { modulo: 'Facturas Comerciales', tabla: 'facturas_his', result: this.lastImportFacturasResult },
      { modulo: 'Valores Genéricos', tabla: 'genericos_his', result: this.lastImportGenericosResult },
      { modulo: 'Obligaciones', tabla: 'obligaciones_his', result: this.lastImportObligacionesResult },
      { modulo: 'Papel Comercial', tabla: 'papeles_his', result: this.lastImportPapelesResult },
      { modulo: 'Titularizaciones', tabla: 'titularizaciones_his', result: this.lastImportTitularizacionesResult },
      { modulo: 'Vector de Precios', tabla: 'vector_precio_diario, vector_curva_rendimiento', result: this.lastImportVectorResult },
      { modulo: 'Notas de Crédito (BVG)', tabla: 'notas_credito_his', result: this.lastImportNotasCreditoResult },
      { modulo: 'Máximos y Mínimos (Acciones)', tabla: 'maximos_minimos_acciones', result: this.lastImportMaximosMinimosResult },
      { modulo: 'Libro de Órdenes (Ofertas/Demandas)', tabla: 'rv_libro_ordenes', result: this.lastImportLibroOrdenesResult }
    ];
  }

  getModuleImportLogsFiltrados(): Array<{ modulo: string; tabla: string; result: any }> {
    const logs = this.getModuleImportLogs();
    if (this.selectedLogFilter === 'SUCCESS') {
      return logs.filter(m => m.result && m.result.success);
    }
    if (this.selectedLogFilter === 'FAILED') {
      return logs.filter(m => m.result && !m.result.success);
    }
    return logs.filter(m => m.result !== null);
  }

  getBackupLogEntries(): Array<{ database: string; data: any }> {
    if (!this.lastBackupResult?.backups) return [];
    const entries = Object.keys(this.lastBackupResult.backups).map(key => ({
      database: key,
      data: this.lastBackupResult.backups[key]
    }));
    if (this.selectedLogFilter === 'SUCCESS') {
      return entries.filter(e => e.data?.success);
    }
    if (this.selectedLogFilter === 'FAILED') {
      return entries.filter(e => !e.data?.success);
    }
    return entries;
  }

  shouldShowBackupLogSection(): boolean {
    if (!this.lastBackupResult) return false;
    if (this.selectedLogFilter === 'ALL') return true;
    if (this.selectedLogFilter === 'SUCCESS') {
      return !!this.lastBackupResult.success || this.getBackupLogEntries().length > 0;
    }
    // FAILED
    return !this.lastBackupResult.success || this.getBackupLogEntries().length > 0;
  }

  private extractHttpErrorInfo(err: any, fallbackMessage: string): { summary: string; detail: string; status: number } {
    const status = typeof err?.status === 'number' ? err.status : 0;
    const backendMessage = err?.error?.message;
    const backendDetail = err?.error?.error || err?.error?.exception;
    const rawMessage = err?.message || (typeof err?.error === 'string' ? err.error : '');
    const isNetworkOrTimeout =
      status === 0 ||
      /failed to fetch/i.test(String(rawMessage)) ||
      /failed to fetch/i.test(String(err?.error?.message || ''));

    if (isNetworkOrTimeout) {
      return {
        status,
        summary: 'Se perdió la conexión con el servidor o se excedió el tiempo máximo de espera (timeout / Failed to fetch).',
        detail: `HTTP ${status} — ${rawMessage || 'Failed to fetch'}. Posibles causas: tiempo de ejecución excedido en PHP (max_execution_time), servidor backend reiniciado/detenido o bloqueo de red.`
      };
    }

    const summary = backendMessage || rawMessage || fallbackMessage;
    const detailParts = [
      status ? `HTTP ${status}` : '',
      backendDetail ? String(backendDetail) : '',
      rawMessage && rawMessage !== summary ? String(rawMessage) : ''
    ].filter(Boolean);

    return {
      status,
      summary,
      detail: detailParts.join(' | ') || summary
    };
  }

  copiarLogAlPortapapeles(): void {
    const lines: string[] = [];
    lines.push(`================================================================================`);
    lines.push(`LOG DE DESCARGA, IMPORTACIÓN Y BACKUP BVQ - FECHA SELECCIONADA: ${this.fechaSeleccionada}`);
    lines.push(`================================================================================`);

    if (this.lastBackupResult) {
      lines.push(`\n--- RESULTADOS DE BACKUP DE BASE DE DATOS (.ZIP) ---`);
      lines.push(`Fecha/Hora: ${this.lastBackupResult.timestamp || '-'} | Estado: ${this.lastBackupResult.success ? 'ÉXITO' : 'ERROR'}`);
      if (this.lastBackupResult.message) {
        lines.push(`Resumen: ${this.lastBackupResult.message}`);
      }
      if (this.lastBackupResult.error_detail) {
        lines.push(`Error Técnico: ${this.lastBackupResult.error_detail}`);
      }
      if (this.lastBackupResult.backups) {
        Object.keys(this.lastBackupResult.backups).forEach(dbKey => {
          const b = this.lastBackupResult.backups[dbKey];
          const st = b?.success ? 'ÉXITO' : 'ERROR';
          const stage = b?.stage ? ` [etapa: ${b.stage}]` : '';
          const errDet = b?.error || b?.output ? ` | DETALLE: ${b.error || b.output}` : '';
          lines.push(`[${st}] BD ${dbKey}${stage}: ${b?.message || ''}${errDet}`);
        });
      }
    }

    lines.push(`\n--- RESULTADOS DE IMPORTACIÓN A BASE DE DATOS (ETL) ---`);
    const moduleLogs = this.getModuleImportLogs();
    moduleLogs.forEach(m => {
      if (m.result) {
        const status = m.result.success ? 'ÉXITO' : 'ERROR';
        const errDetail = m.result.error || (m.result.detalles && m.result.detalles.error) ? ` | ERROR TÉCNICO: ${m.result.error || m.result.detalles.error}` : '';
        lines.push(`[${status}] Módulo ${m.modulo} (${m.tabla}): ${m.result.message}${errDetail}`);
      } else {
        lines.push(`[PENDIENTE] Módulo ${m.modulo} (${m.tabla}): Esperando procesamiento...`);
      }
    });

    if (this.lastDownloadResult) {
      lines.push(`\n--- RESULTADOS DE DESCARGA DE BOLETINES (HTTP/CURL) ---`);
      lines.push(`Directorio Base: ${this.lastDownloadResult.directorio_base}`);
      lines.push(`Totales: ${this.lastDownloadResult.total_archivos} | Exitosos: ${this.lastDownloadResult.exitosos} | Fallidos: ${this.lastDownloadResult.fallidos}`);
      lines.push(`--------------------------------------------------------------------------------`);
      if (this.lastDownloadResult.archivos) {
        this.lastDownloadResult.archivos.forEach(a => {
          lines.push(`[${a.status}] ${a.carpeta}/${a.archivo} - ${a.status === 'SUCCESS' ? this.formatBytes(a.size_bytes) : 'Error: ' + a.error}`);
        });
      }
    }

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      this.copiadoExitoso = true;
      setTimeout(() => this.copiadoExitoso = false, 2500);
    });
  }

  loadingOnlyDownload: boolean = false;

  resetImportResults(): void {
    this.lastImportResult = null;
    this.lastImportBondsResult = null;
    this.lastImportDividendsResult = null;
    this.lastImportFacturasResult = null;
    this.lastImportGenericosResult = null;
    this.lastImportObligacionesResult = null;
    this.lastImportPapelesResult = null;
    this.lastImportTitularizacionesResult = null;
    this.lastImportVectorResult = null;
    this.lastImportNotasCreditoResult = null;
    this.lastImportMaximosMinimosResult = null;
    this.lastImportLibroOrdenesResult = null;
    this.guardarAjustes();
  }

  async ejecutarFlujoSecuencial(): Promise<void> {
    if (!this.algunPasoSeleccionado || this.ejecutandoFlujo) return;

    this.ejecutandoFlujo = true;
    this.flujoCompletadoExitosamente = false;
    this.flujoError = '';
    this.error = '';
    this.pasoActualNumero = 0;
    this.pasoActualTexto = '';
    this.subPasoTexto = '';
    this.progresoPorcentaje = 0;
    this.pasosCompletados = { 1: false, 2: false, 3: false, 4: false };
    this.pasosError = { 1: false, 2: false, 3: false, 4: false };

    const totalPasos = this.totalPasosSeleccionados;
    let pasosCompletadosCount = 0;

    const actualizarProgreso = (fraccionPaso: number = 0) => {
      const base = (pasosCompletadosCount / totalPasos) * 100;
      const fraccion = (fraccionPaso / totalPasos) * 100;
      this.progresoPorcentaje = Math.min(Math.round(base + fraccion), 100);
    };

    try {
      // ==========================================
      // PASO 1: DESCARGAR ARCHIVOS BVQ
      // ==========================================
      if (this.pasoDescargar) {
        this.pasoActualNumero = 1;
        this.pasoActualTexto = 'Descargando 42 boletines oficiales desde la BVQ...';
        this.loadingOnlyDownload = true;
        actualizarProgreso(0.2);

        try {
          const res = await firstValueFrom(
            this.bvqService.descargar(
              this.fechaSeleccionada,
              false, false, false, false, false, false, false, false, false
            )
          );
          this.loadingOnlyDownload = false;
          if (res?.data) {
            this.lastDownloadResult = res.data;
            if (res.data.fallidos > 0 && res.data.exitosos === 0) {
              throw new Error(`Fallo en descarga: 0 exitosos, ${res.data.fallidos} fallidos.`);
            }
          }
          this.pasosCompletados[1] = true;
          pasosCompletadosCount++;
          actualizarProgreso();
          this.guardarAjustes();
          this.cargarHistorial();
        } catch (err: any) {
          this.loadingOnlyDownload = false;
          this.pasosError[1] = true;
          throw new Error(err?.error?.message || err?.message || 'Error al descargar archivos de la BVQ.');
        }
      }

      // ==========================================
      // PASO 2: IMPORTAR A BASE DE DATOS
      // ==========================================
      if (this.pasoImportar) {
        this.pasoActualNumero = 2;
        this.pasoActualTexto = 'Importando archivos a las tablas de la base de datos...';
        this.resetImportResults();

        // Mapeo de módulos a importar
        const modulos = [
          { nombre: 'Acciones (shares)', activo: this.autoImportAcciones, fn: () => this.bvqService.importarAcciones(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportResult = d; if (d?.last_date_in_db) this.lastDateSharesInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImport = v },
          { nombre: 'Bonos (bond_his)', activo: this.autoImportBonos, fn: () => this.bvqService.importarBonos(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportBondsResult = d; if (d?.last_date_in_db) this.lastDateBondsInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportBonds = v },
          { nombre: 'Dividendos (dividendos_his)', activo: this.autoImportDividendos, fn: () => this.bvqService.importarDividendos(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportDividendsResult = d; if (d?.total_records_in_db) this.totalDividendsInDb = d.total_records_in_db; }, setLoading: (v: boolean) => this.loadingImportDividends = v },
          { nombre: 'Facturas (facturas_his)', activo: this.autoImportFacturas, fn: () => this.bvqService.importarFacturas(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportFacturasResult = d; if (d?.last_date_in_db) this.lastDateFacturasInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportFacturas = v },
          { nombre: 'Valores Genéricos (genericos_his)', activo: this.autoImportGenericos, fn: () => this.bvqService.importarGenericos(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportGenericosResult = d; if (d?.last_date_in_db) this.lastDateGenericosInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportGenericos = v },
          { nombre: 'Obligaciones (obligaciones_his)', activo: this.autoImportObligaciones, fn: () => this.bvqService.importarObligaciones(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportObligacionesResult = d; if (d?.last_date_in_db) this.lastDateObligacionesInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportObligaciones = v },
          { nombre: 'Papel Comercial (papeles_his)', activo: this.autoImportPapeles, fn: () => this.bvqService.importarPapeles(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportPapelesResult = d; if (d?.last_date_in_db) this.lastDatePapelesInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportPapeles = v },
          { nombre: 'Titularizaciones (titularizaciones_his)', activo: this.autoImportTitularizaciones, fn: () => this.bvqService.importarTitularizaciones(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportTitularizacionesResult = d; if (d?.last_date_in_db) this.lastDateTitularizacionesInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportTitularizaciones = v },
          { nombre: 'Vector de Precios (vector_precio_diario)', activo: this.autoImportVector, fn: () => this.bvqService.importarVector(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportVectorResult = d; if (d?.last_date_in_db) this.lastDateVectorInDb = d.last_date_in_db; }, setLoading: (v: boolean) => this.loadingImportVector = v },
          { nombre: 'Notas de Crédito (notas_credito_his)', activo: this.autoImportNotasCredito, fn: () => this.bvqService.importarNotasCredito(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportNotasCreditoResult = d; if (d?.last_date_in_db) this.lastDateNotasCreditoInDb = d.last_date_in_db; if (d?.total_in_db) this.totalNotasCreditoInDb = d.total_in_db; }, setLoading: (v: boolean) => this.loadingImportNotasCredito = v },
          { nombre: 'Máximos y Mínimos Acciones (maximos_minimos_acciones)', activo: this.autoImportMaximosMinimos, fn: () => this.bvqService.importarMaximosMinimos(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportMaximosMinimosResult = d; if (d?.last_date_in_db) this.lastDateMaximosMinimosInDb = d.last_date_in_db; if (d?.total_in_db) this.totalMaximosMinimosInDb = d.total_in_db; }, setLoading: (v: boolean) => this.loadingImportMaximosMinimos = v },
          { nombre: 'Libro de Órdenes RV (rv_libro_ordenes)', activo: this.autoImportLibroOrdenes, fn: () => this.bvqService.importarLibroOrdenes(this.fechaSeleccionada), setRes: (d: any) => { this.lastImportLibroOrdenesResult = { success: true, imported_count: d?.ordenes_insertadas ?? 0, message: `${d?.ordenes_insertadas ?? 0} órdenes (${d?.dias_agente_1530 ? 'Agente 15:30' : 'Boletín'})` }; this.cargarEstadoLibroOrdenes(); }, setLoading: (v: boolean) => this.loadingImportLibroOrdenes = v }
        ];

        const modulosActivos = modulos.filter(m => m.activo);
        let moduloIdx = 0;

        for (const m of modulosActivos) {
          moduloIdx++;
          this.subPasoTexto = `${m.nombre} (${moduloIdx}/${modulosActivos.length})`;
          this.pasoActualTexto = `Importando ${m.nombre} (${moduloIdx}/${modulosActivos.length})...`;
          m.setLoading(true);
          actualizarProgreso((moduloIdx / modulosActivos.length) * 0.9);

          try {
            const res = await firstValueFrom(m.fn());
            m.setLoading(false);
            if (res?.data) {
              m.setRes(res.data);
            }
          } catch (err: any) {
            m.setLoading(false);
            console.warn(`Error al importar ${m.nombre}:`, err);
            m.setRes({ success: false, error: err?.error?.message || err?.message || 'Error en importación' });
          }
        }

        this.subPasoTexto = '';
        this.pasosCompletados[2] = true;
        pasosCompletadosCount++;
        actualizarProgreso();
        this.guardarAjustes();
        this.cargarHistorial();
      }

      // ==========================================
      // PASO 3: EJECUTAR PROCEDIMIENTOS ALMACENADOS (SPs)
      // ==========================================
      if (this.pasoEjecutarSps) {
        this.pasoActualNumero = 3;
        this.pasoActualTexto = 'Ejecutando secuencia de Procedimientos Almacenados (SPs)...';
        this.subPasoTexto = 'Consolidando inversiones y calculando métricas...';
        this.loadingSps = true;
        actualizarProgreso(0.2);

        try {
          const res = await firstValueFrom(this.bvqService.ejecutarProcedimientos());
          this.loadingSps = false;
          if (res?.data) {
            this.lastSpsResult = res.data;
          }
          this.pasosCompletados[3] = true;
          pasosCompletadosCount++;
          actualizarProgreso();
          this.guardarAjustes();
        } catch (err: any) {
          this.loadingSps = false;
          this.pasosError[3] = true;
          throw new Error(err?.error?.message || err?.message || 'Error al ejecutar Procedimientos Almacenados (SPs).');
        }
      }

      // ==========================================
      // PASO 4: BACKUP DE BASE DE DATOS (.ZIP)
      // ==========================================
      if (this.pasoBackup) {
        this.pasoActualNumero = 4;
        const targetLabel = this.tipoBackup === 'both' ? 'Ambas BDs (inversion y sipro_desa)' : `Solo BD ${this.tipoBackup}`;
        this.pasoActualTexto = `Generando copia de seguridad BD (.zip) [${targetLabel}]...`;
        this.subPasoTexto = 'Ejecutando mysqldump y comprimiendo .zip...';
        this.loadingBackup = true;
        actualizarProgreso(0.2);

        try {
          const res = await firstValueFrom(this.bvqService.generarBackup(this.tipoBackup));
          this.loadingBackup = false;
          if (res?.data) {
            this.lastBackupResult = res.data;
          }
          if (!res?.success || (res?.data && res.data.success === false)) {
            this.pasosError[4] = true;
            const errMsg = res?.data?.message || res?.message || 'Error al generar la copia de seguridad de la base de datos.';
            if (!this.lastBackupResult) {
              this.lastBackupResult = {
                success: false,
                timestamp: new Date().toLocaleString(),
                message: errMsg,
                error_detail: res?.error || errMsg,
                backups: {}
              };
            }
            throw new Error(errMsg);
          }
          this.pasosCompletados[4] = true;
          pasosCompletadosCount++;
          actualizarProgreso();
          this.guardarAjustes();
        } catch (err: any) {
          this.loadingBackup = false;
          this.pasosError[4] = true;
          // Si fue un fallo HTTP/red/timeout (no vino ya procesado en lastBackupResult con success=false), registrar diagnóstico completo
          if (!(err instanceof Error && this.lastBackupResult && this.lastBackupResult.success === false)) {
            const info = this.extractHttpErrorInfo(err, 'Error al generar la copia de seguridad de la base de datos.');
            this.lastBackupResult = {
              success: false,
              timestamp: new Date().toLocaleString(),
              backup_dir: 'C:\\PROYECTOS\\DescargaDiaria\\backups',
              http_status: info.status,
              message: info.summary,
              error_detail: info.detail,
              backups: {}
            };
            throw new Error(info.summary);
          }
          throw err;
        }
      }

      // FINALIZACIÓN EXITOSA
      this.ejecutandoFlujo = false;
      this.pasoActualNumero = 0;
      this.pasoActualTexto = '';
      this.subPasoTexto = '';
      this.progresoPorcentaje = 100;
      this.flujoCompletadoExitosamente = true;
      this.cargarHistorial();
      this.guardarAjustes();

    } catch (err: any) {
      this.ejecutandoFlujo = false;
      this.flujoError = err?.message || 'Ocurrió un error durante la ejecución del flujo.';
      this.error = this.flujoError;
      this.subPasoTexto = '';
      this.guardarAjustes();
    }
  }

  ejecutarSoloDescarga(): void {
    this.loadingOnlyDownload = true;
    this.error = '';
    this.lastDownloadResult = null;
    this.resetImportResults();

    this.bvqService.descargar(
      this.fechaSeleccionada,
      false, false, false, false, false, false, false, false, false
    ).subscribe({
      next: (res) => {
        this.loadingOnlyDownload = false;
        if (res.data) {
          this.lastDownloadResult = res.data;
          if (res.data.fallidos > 0) {
            this.error = `Se completó la descarga: ${res.data.exitosos} exitosos y ${res.data.fallidos} fallidos. Revise el detalle abajo.`;
          }
        }
        this.guardarAjustes();
        this.cargarHistorial();
      },
      error: (err) => {
        this.loadingOnlyDownload = false;
        console.error('Error al ejecutar descarga BVQ:', err);
        if (err?.error?.data) {
          this.lastDownloadResult = err.error.data;
        }
        this.error = err?.error?.message || 'Ocurrió un error al descargar los archivos de la BVQ.';
        this.guardarAjustes();
      }
    });
  }

  ejecutarImportarTodo(): void {
    this.error = '';
    if (this.autoImportAcciones) this.ejecutarSoloImportacionAcciones();
    if (this.autoImportBonos) this.ejecutarSoloImportacionBonos();
    if (this.autoImportDividendos) this.ejecutarSoloImportacionDividendos();
    if (this.autoImportFacturas) this.ejecutarSoloImportacionFacturas();
    if (this.autoImportGenericos) this.ejecutarSoloImportacionGenericos();
    if (this.autoImportObligaciones) this.ejecutarSoloImportacionObligaciones();
    if (this.autoImportPapeles) this.ejecutarSoloImportacionPapeles();
    if (this.autoImportTitularizaciones) this.ejecutarSoloImportacionTitularizaciones();
    if (this.autoImportVector) this.ejecutarSoloImportacionVector();
  }

  ejecutarDescarga(): void {
    this.loading = true;
    this.error = '';
    this.lastDownloadResult = null;
    this.resetImportResults();

    this.bvqService.descargar(
      this.fechaSeleccionada,
      this.autoImportAcciones,
      this.autoImportBonos,
      this.autoImportDividendos,
      this.autoImportFacturas,
      this.autoImportGenericos,
      this.autoImportObligaciones,
      this.autoImportPapeles,
      this.autoImportTitularizaciones,
      this.autoImportVector
    ).subscribe({
      next: (res) => {
        this.loading = false;
        if (res.data) {
          this.lastDownloadResult = res.data;
          if (res.data.fallidos > 0) {
            this.error = `Descarga completada con ${res.data.fallidos} errores. Vea el detalle de archivos a continuación.`;
          }
          if (res.data.importacion_acciones) {
            this.lastImportResult = res.data.importacion_acciones;
            this.lastDateSharesInDb = res.data.importacion_acciones.last_date_in_db || this.lastDateSharesInDb;
          }
          if (res.data.importacion_bonos) {
            this.lastImportBondsResult = res.data.importacion_bonos;
            this.lastDateBondsInDb = res.data.importacion_bonos.last_date_in_db || this.lastDateBondsInDb;
          }
          if (res.data.importacion_dividendos) {
            this.lastImportDividendsResult = res.data.importacion_dividendos;
            this.totalDividendsInDb = res.data.importacion_dividendos.total_records_in_db || this.totalDividendsInDb;
          }
          if (res.data.importacion_facturas) {
            this.lastImportFacturasResult = res.data.importacion_facturas;
            this.lastDateFacturasInDb = res.data.importacion_facturas.last_date_in_db || this.lastDateFacturasInDb;
          }
          if (res.data.importacion_genericos) {
            this.lastImportGenericosResult = res.data.importacion_genericos;
            this.lastDateGenericosInDb = res.data.importacion_genericos.last_date_in_db || this.lastDateGenericosInDb;
          }
          if (res.data.importacion_obligaciones) {
            this.lastImportObligacionesResult = res.data.importacion_obligaciones;
            this.lastDateObligacionesInDb = res.data.importacion_obligaciones.last_date_in_db || this.lastDateObligacionesInDb;
          }
          if (res.data.importacion_papeles) {
            this.lastImportPapelesResult = res.data.importacion_papeles;
            this.lastDatePapelesInDb = res.data.importacion_papeles.last_date_in_db || this.lastDatePapelesInDb;
          }
          if (res.data.importacion_titularizaciones) {
            this.lastImportTitularizacionesResult = res.data.importacion_titularizaciones;
            this.lastDateTitularizacionesInDb = res.data.importacion_titularizaciones.last_date_in_db || this.lastDateTitularizacionesInDb;
          }
          if (res.data.importacion_vector) {
            this.lastImportVectorResult = res.data.importacion_vector;
            this.lastDateVectorInDb = res.data.importacion_vector.last_date_in_db || this.lastDateVectorInDb;
          }
        }
        this.guardarAjustes();
        this.cargarHistorial();
      },
      error: (err) => {
        this.loading = false;
        console.error('Error al ejecutar descarga BVQ:', err);
        if (err?.error?.data) {
          this.lastDownloadResult = err.error.data;
        }
        this.error = err?.error?.message || 'Ocurrió un error al descargar los archivos de la BVQ.';
      }
    });
  }

  ejecutarSoloImportacionAcciones(): void {
    this.loadingImport = true;
    this.error = '';

    this.bvqService.importarAcciones(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImport = false;
        if (res.data) {
          this.lastImportResult = res.data;
          this.lastDateSharesInDb = res.data.last_date_in_db || this.lastDateSharesInDb;
        }
      },
      error: (err) => {
        this.loadingImport = false;
        console.error('Error al importar acciones:', err);
        this.error = 'Ocurrió un error al procesar e importar las acciones a la base de datos.';
      }
    });
  }

  ejecutarSoloImportacionBonos(): void {
    this.loadingImportBonds = true;
    this.error = '';

    this.bvqService.importarBonos(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportBonds = false;
        if (res.data) {
          this.lastImportBondsResult = res.data;
          this.lastDateBondsInDb = res.data.last_date_in_db || this.lastDateBondsInDb;
        }
      },
      error: (err) => {
        this.loadingImportBonds = false;
        console.error('Error al importar bonos:', err);
        this.error = 'Ocurrió un error al procesar e importar los bonos a la base de datos.';
      }
    });
  }

  ejecutarSoloImportacionDividendos(): void {
    this.loadingImportDividends = true;
    this.error = '';

    this.bvqService.importarDividendos(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportDividends = false;
        if (res.data) {
          this.lastImportDividendsResult = res.data;
          this.totalDividendsInDb = res.data.total_records_in_db || this.totalDividendsInDb;
        }
      },
      error: (err) => {
        this.loadingImportDividends = false;
        console.error('Error al importar dividendos:', err);
        this.error = 'Ocurrió un error al procesar e importar el histórico de dividendos.';
      }
    });
  }

  ejecutarSoloImportacionFacturas(): void {
    this.loadingImportFacturas = true;
    this.error = '';

    this.bvqService.importarFacturas(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportFacturas = false;
        if (res.data) {
          this.lastImportFacturasResult = res.data;
          this.lastDateFacturasInDb = res.data.last_date_in_db || this.lastDateFacturasInDb;
        }
      },
      error: (err) => {
        this.loadingImportFacturas = false;
        console.error('Error al importar facturas:', err);
        this.error = 'Ocurrió un error al procesar e importar las facturas comerciales.';
      }
    });
  }

  ejecutarSoloImportacionGenericos(): void {
    this.loadingImportGenericos = true;
    this.error = '';

    this.bvqService.importarGenericos(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportGenericos = false;
        if (res.data) {
          this.lastImportGenericosResult = res.data;
          this.lastDateGenericosInDb = res.data.last_date_in_db || this.lastDateGenericosInDb;
        }
      },
      error: (err) => {
        this.loadingImportGenericos = false;
        console.error('Error al importar genéricos:', err);
        this.error = 'Ocurrió un error al procesar e importar los valores genéricos.';
      }
    });
  }

  ejecutarSoloImportacionObligaciones(): void {
    this.loadingImportObligaciones = true;
    this.error = '';

    this.bvqService.importarObligaciones(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportObligaciones = false;
        if (res.data) {
          this.lastImportObligacionesResult = res.data;
          this.lastDateObligacionesInDb = res.data.last_date_in_db || this.lastDateObligacionesInDb;
        }
      },
      error: (err) => {
        this.loadingImportObligaciones = false;
        console.error('Error al importar obligaciones:', err);
        this.error = 'Ocurrió un error al procesar e importar las obligaciones.';
      }
    });
  }

  ejecutarSoloImportacionPapeles(): void {
    this.loadingImportPapeles = true;
    this.error = '';

    this.bvqService.importarPapeles(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportPapeles = false;
        if (res.data) {
          this.lastImportPapelesResult = res.data;
          this.lastDatePapelesInDb = res.data.last_date_in_db || this.lastDatePapelesInDb;
        }
      },
      error: (err) => {
        this.loadingImportPapeles = false;
        console.error('Error al importar papel comercial:', err);
        this.error = 'Ocurrió un error al procesar e importar el papel comercial.';
      }
    });
  }

  ejecutarSoloImportacionTitularizaciones(): void {
    this.loadingImportTitularizaciones = true;
    this.error = '';

    this.bvqService.importarTitularizaciones(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportTitularizaciones = false;
        if (res.data) {
          this.lastImportTitularizacionesResult = res.data;
          this.lastDateTitularizacionesInDb = res.data.last_date_in_db || this.lastDateTitularizacionesInDb;
        }
      },
      error: (err) => {
        this.loadingImportTitularizaciones = false;
        console.error('Error al importar titularizaciones:', err);
        this.error = 'Ocurrió un error al procesar e importar las titularizaciones.';
      }
    });
  }

  ejecutarSoloImportacionVector(): void {
    this.loadingImportVector = true;
    this.error = '';

    this.bvqService.importarVector(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportVector = false;
        if (res.data) {
          this.lastImportVectorResult = res.data;
          this.lastDateVectorInDb = res.data.last_date_in_db || this.lastDateVectorInDb;
        }
      },
      error: (err) => {
        this.loadingImportVector = false;
        console.error('Error al importar vector de precios:', err);
        this.error = 'Ocurrió un error al procesar e importar el vector de precios a la base de datos.';
      }
    });
  }

  ejecutarSoloImportacionNotasCredito(): void {
    this.loadingImportNotasCredito = true;
    this.error = '';

    this.bvqService.importarNotasCredito(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportNotasCredito = false;
        if (res.data) {
          this.lastImportNotasCreditoResult = res.data;
          this.lastDateNotasCreditoInDb = res.data.last_date_in_db || this.lastDateNotasCreditoInDb;
          this.totalNotasCreditoInDb = res.data.total_in_db || this.totalNotasCreditoInDb;
        }
      },
      error: (err) => {
        this.loadingImportNotasCredito = false;
        console.error('Error al importar Notas de Crédito:', err);
        this.error = 'Ocurrió un error al procesar e importar las notas de crédito a la base de datos.';
      }
    });
  }

  ejecutarSoloImportacionMaximosMinimos(): void {
    this.loadingImportMaximosMinimos = true;
    this.error = '';

    this.bvqService.importarMaximosMinimos(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportMaximosMinimos = false;
        if (res.data) {
          this.lastImportMaximosMinimosResult = res.data;
          this.lastDateMaximosMinimosInDb = res.data.last_date_in_db || this.lastDateMaximosMinimosInDb;
          this.totalMaximosMinimosInDb = res.data.total_in_db || this.totalMaximosMinimosInDb;
        }
      },
      error: (err) => {
        this.loadingImportMaximosMinimos = false;
        console.error('Error al importar máximos y mínimos:', err);
        this.error = 'Ocurrió un error al procesar e importar los máximos y mínimos a la base de datos.';
      }
    });
  }

  ejecutarSoloImportacionLibroOrdenes(): void {
    this.loadingImportLibroOrdenes = true;
    this.error = '';

    this.bvqService.importarLibroOrdenes(this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingImportLibroOrdenes = false;
        const d = res?.data;
        this.lastImportLibroOrdenesResult = {
          success: !!res?.success,
          imported_count: d?.ordenes_insertadas ?? 0,
          message: res?.message || `${d?.ordenes_insertadas ?? 0} órdenes procesadas`
        };
        this.cargarEstadoLibroOrdenes();
      },
      error: (err) => {
        this.loadingImportLibroOrdenes = false;
        console.error('Error al importar Libro de Órdenes:', err);
        this.error = 'Ocurrió un error al procesar e importar el Libro de Órdenes.';
      }
    });
  }

  isDownloadingModulo(modulo: string): boolean {
    return !!this.loadingDownloadMap[modulo];
  }

  ejecutarDescargarModulo(modulo: string): void {
    this.loadingDownloadMap[modulo] = true;
    this.error = '';

    this.bvqService.descargarModulo(modulo, this.fechaSeleccionada).subscribe({
      next: (res) => {
        this.loadingDownloadMap[modulo] = false;
        if (res.data) {
          if (!this.lastDownloadResult) {
            this.lastDownloadResult = {
              fecha: this.fechaSeleccionada,
              directorio_base: res.data.directorio_base || '',
              total_archivos: 1,
              exitosos: res.data.success ? 1 : 0,
              fallidos: res.data.success ? 0 : 1,
              tiempo_ejecucion_segundos: res.data.tiempo_ejecucion_segundos || 0,
              archivos: res.data.archivos || []
            };
          } else {
            if (res.data.archivos && Array.isArray(res.data.archivos)) {
              this.lastDownloadResult.archivos = [
                ...this.lastDownloadResult.archivos.filter(
                  a => !res.data.archivos.some((newA: BvqFileResult) => newA.archivo === a.archivo)
                ),
                ...res.data.archivos
              ];
            }
          }
        }
        this.guardarAjustes();
        this.cargarHistorial();
      },
      error: (err) => {
        this.loadingDownloadMap[modulo] = false;
        console.error(`Error al descargar módulo ${modulo}:`, err);
        this.error = err?.error?.message || `Ocurrió un error al descargar el archivo de ${modulo}.`;
      }
    });
  }

  cargarHistorial(): void {
    this.bvqService.getHistorial().subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.historial = res.data;
          this.lastDateSharesInDb = res.last_date_shares || null;
          this.lastDateBondsInDb = res.last_date_bonds || null;
          this.totalDividendsInDb = res.total_dividends || 0;
          this.lastDateFacturasInDb = res.last_date_facturas || null;
          this.lastDateGenericosInDb = res.last_date_genericos || null;
          this.lastDateObligacionesInDb = res.last_date_obligaciones || null;
          this.lastDatePapelesInDb = res.last_date_papeles || null;
          this.lastDateTitularizacionesInDb = res.last_date_titularizaciones || null;
          this.lastDateVectorInDb = res.last_date_vector || null;
          this.lastDateNotasCreditoInDb = res.last_date_notas_credito || null;
          this.totalNotasCreditoInDb = res.total_notas_credito || 0;
          this.resumenNotasCreditoInDb = res.resumen_notas_credito || null;
          this.lastDateMaximosMinimosInDb = res.last_date_maximos_minimos || null;
          this.totalMaximosMinimosInDb = res.total_maximos_minimos || 0;
        }
      },
      error: (err) => {
        console.error('Error al obtener historial de descargas:', err);
      }
    });
  }


  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  ejecutarBackup(target: 'inversion' | 'sipro_desa' | 'both' = 'both'): void {
    this.loadingBackup = true;
    this.error = '';
    this.lastBackupResult = null;
    this.displayBackupModal = true;

    this.bvqService.generarBackup(target).subscribe({
      next: (res) => {
        this.loadingBackup = false;
        if (res && res.data) {
          this.lastBackupResult = res.data;
        }
        if (!res?.success || (res?.data && res.data.success === false)) {
          this.error = res?.data?.message || res?.message || 'Error al generar la copia de seguridad de las bases de datos.';
        }
        this.guardarAjustes();
      },
      error: (err) => {
        this.loadingBackup = false;
        console.error('Error al generar backup de BD:', err);
        const info = this.extractHttpErrorInfo(err, 'Ocurrió un error al generar la copia de seguridad de la base de datos.');
        this.error = info.summary;
        this.lastBackupResult = {
          success: false,
          timestamp: new Date().toLocaleString(),
          backup_dir: 'C:\\PROYECTOS\\DescargaDiaria\\backups',
          http_status: info.status,
          message: info.summary,
          error_detail: info.detail,
          backups: {}
        };
        this.guardarAjustes();
      }
    });
  }

  descargarArchivoBackup(filename: string): void {
    const url = this.bvqService.getDownloadBackupUrl(filename);
    window.open(url, '_blank');
  }

  ejecutarProcedimientosAlmacenados(): void {
    this.loadingSps = true;
    this.error = '';
    this.lastSpsResult = null;
    this.displaySpsModal = true;

    this.bvqService.ejecutarProcedimientos().subscribe({
      next: (res) => {
        this.loadingSps = false;
        if (res && res.data) {
          this.lastSpsResult = res.data;
        }
      },
      error: (err) => {
        this.loadingSps = false;
        console.error('Error al ejecutar procedimientos almacenados:', err);
        this.error = err?.error?.message || 'Ocurrió un error al ejecutar los procedimientos almacenados (SPs).';
      }
    });
  }
}



