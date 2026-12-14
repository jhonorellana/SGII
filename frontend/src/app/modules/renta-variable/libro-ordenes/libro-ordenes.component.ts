import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { DropdownModule } from 'primeng/dropdown';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TooltipModule } from 'primeng/tooltip';
import { ToastModule } from 'primeng/toast';
import { ChartModule } from 'primeng/chart';
import { MessageService } from 'primeng/api';
import {
  LibroOrdenesService,
  LibroOrdenesResumenResponse,
  LibroOrdenesResumenItem,
  LibroOrdenesProfundidadResponse,
  LibroOrdenesHistoricoResponse,
  LibroOrdenesAuditoriaResponse
} from '../../../core/libro-ordenes.service';

@Component({
  selector: 'app-libro-ordenes',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TableModule,
    DropdownModule,
    ButtonModule,
    InputTextModule,
    TooltipModule,
    ToastModule,
    ChartModule
  ],
  templateUrl: './libro-ordenes.component.html',
  styleUrl: './libro-ordenes.component.css',
  providers: [MessageService]
})
export class LibroOrdenesComponent implements OnInit {
  private readonly STORAGE_KEY = 'sipro_libro_ordenes_state';

  activeTab: 'mercado' | 'profundidad' | 'auditoria' = 'mercado';

  // Tab 1: Resumen diario
  loadingResumen = false;
  syncing = false;
  resumen: LibroOrdenesResumenResponse | null = null;
  fechaSeleccionada: string = '';
  fechasOptions: Array<{ label: string; value: string }> = [];

  // Filtros Tab 1
  soloMiPortafolio = false;
  filtroTipoValor = 'TODOS';
  filtroSenal = 'TODAS';
  busquedaTexto = '';

  // Estado de tabla Tab 1 (persistido)
  mercadoRows = 25;
  mercadoSortField = 'vol_total_usd';
  mercadoSortOrder = -1;

  tiposValorOptions = [
    { label: 'Todos los tipos', value: 'TODOS' },
    { label: 'Acciones Ordinarias', value: 'ACCIONES' },
    { label: 'Acciones Preferidas', value: 'ACCIONES_PREFERIDAS' },
    { label: 'Certificados de Aportación', value: 'CERTIFICADOS_APORTACION' },
    { label: 'Valores Titularizados (VTP)', value: 'VTP' },
    { label: 'Cuotas de Participación', value: 'CUOTAS_PARTICIPACION' }
  ];

  senalesOptions = [
    { label: 'Todas las señales', value: 'TODAS' },
    { label: 'Presión Compradora / Demanda Pura', value: 'ALCISTA' },
    { label: 'Pared Vendedora / Solo Oferta', value: 'BAJISTA' },
    { label: 'Cruce Inminente (Bid ≥ Ask)', value: 'CRUCE_INMINENTE' },
    { label: 'Spread Estrecho (≤ 3%)', value: 'SPREAD_ESTRECHO' }
  ];

  // Tab 2: Profundidad e Histórico
  selectedSeb: string = '';
  emisoresOptions: Array<{ label: string; value: string }> = [];
  rangoHistorico: string = '1A';
  rangosDisponibles = ['30D', '90D', '6M', '1A', '2A'];
  loadingProfundidad = false;
  loadingHistorico = false;
  profundidad: LibroOrdenesProfundidadResponse | null = null;
  historico: LibroOrdenesHistoricoResponse | null = null;

  // Gráficos Chart.js
  priceChartData: any = null;
  priceChartOptions: any = null;
  obiChartData: any = null;
  obiChartOptions: any = null;
  estacionalidadChartData: any = null;
  estacionalidadChartOptions: any = null;

  // Tab 3: Auditoría BVQ & Alias
  loadingAuditoria = false;
  auditoria: LibroOrdenesAuditoriaResponse | null = null;
  filtroEstadoAudit = 'TODOS';
  auditoriaRows = 20;
  aliasSelectionMap: { [emisorRaw: string]: string } = {};
  savingAliasMap: { [emisorRaw: string]: boolean } = {};

  constructor(
    private libroService: LibroOrdenesService,
    private messageService: MessageService
  ) {}

  ngOnInit(): void {
    this.cargarEstadoPersistido();
    this.initChartOptions();
    this.loadResumen();
    if (this.activeTab === 'auditoria') {
      this.loadAuditoria();
    }
  }

  guardarEstadoPersistido(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const state = {
        activeTab: this.activeTab,
        soloMiPortafolio: this.soloMiPortafolio,
        filtroTipoValor: this.filtroTipoValor,
        filtroSenal: this.filtroSenal,
        busquedaTexto: this.busquedaTexto,
        mercadoRows: this.mercadoRows,
        mercadoSortField: this.mercadoSortField,
        mercadoSortOrder: this.mercadoSortOrder,
        selectedSeb: this.selectedSeb,
        rangoHistorico: this.rangoHistorico,
        filtroEstadoAudit: this.filtroEstadoAudit,
        auditoriaRows: this.auditoriaRows
      };
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('No se pudo guardar el estado de Libro de Órdenes:', e);
    }
  }

  private cargarEstadoPersistido(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.activeTab === 'mercado' || s.activeTab === 'profundidad' || s.activeTab === 'auditoria') {
        this.activeTab = s.activeTab;
      }
      if (typeof s.soloMiPortafolio === 'boolean') this.soloMiPortafolio = s.soloMiPortafolio;
      if (typeof s.filtroTipoValor === 'string') this.filtroTipoValor = s.filtroTipoValor;
      if (typeof s.filtroSenal === 'string') this.filtroSenal = s.filtroSenal;
      if (typeof s.busquedaTexto === 'string') this.busquedaTexto = s.busquedaTexto;
      if (typeof s.mercadoRows === 'number' && s.mercadoRows > 0) this.mercadoRows = s.mercadoRows;
      if (typeof s.mercadoSortField === 'string' && s.mercadoSortField) this.mercadoSortField = s.mercadoSortField;
      if (s.mercadoSortOrder === 1 || s.mercadoSortOrder === -1) this.mercadoSortOrder = s.mercadoSortOrder;
      if (typeof s.selectedSeb === 'string') this.selectedSeb = s.selectedSeb;
      if (typeof s.rangoHistorico === 'string' && this.rangosDisponibles.includes(s.rangoHistorico)) {
        this.rangoHistorico = s.rangoHistorico;
      }
      if (typeof s.filtroEstadoAudit === 'string') this.filtroEstadoAudit = s.filtroEstadoAudit;
      if (typeof s.auditoriaRows === 'number' && s.auditoriaRows > 0) this.auditoriaRows = s.auditoriaRows;
    } catch (e) {
      console.warn('Error al restaurar el estado de Libro de Órdenes:', e);
    }
  }

  onMercadoPage(event: any): void {
    if (event?.rows) {
      this.mercadoRows = event.rows;
      this.guardarEstadoPersistido();
    }
  }

  onMercadoSort(event: any): void {
    if (event?.field) {
      this.mercadoSortField = event.field;
      this.mercadoSortOrder = event.order ?? -1;
      this.guardarEstadoPersistido();
    }
  }

  onAuditoriaPage(event: any): void {
    if (event?.rows) {
      this.auditoriaRows = event.rows;
      this.guardarEstadoPersistido();
    }
  }

  loadResumen(fecha?: string): void {
    this.loadingResumen = true;
    this.libroService.getResumen(fecha).subscribe({
      next: (res) => {
        this.loadingResumen = false;
        if (res.success && res.data) {
          this.resumen = res.data;
          this.fechaSeleccionada = res.data.fecha || '';
          this.fechasOptions = (res.data.fechas_disponibles || []).map(f => ({
            label: f,
            value: f
          }));
          this.emisoresOptions = (res.data.items || []).map(it => ({
            label: `${it.codigo_seb} — ${it.emisor_canonico}${it.tipo_valor === 'ACCIONES_PREFERIDAS' ? ' (' + it.clase_etiqueta + ')' : ''}`,
            value: it.codigo_seb
          }));

          // Preseleccionar primer emisor del portafolio (ej. PRE) para Tab 2 si no hay selección
          if (!this.selectedSeb && res.data.items.length > 0) {
            const firstPort = res.data.items.find(i => i.en_portafolio) || res.data.items[0];
            this.selectedSeb = firstPort.codigo_seb;
          }

          // Si el usuario regresó directamente a la pestaña de Profundidad, cargar sus datos
          if (this.activeTab === 'profundidad' && this.selectedSeb) {
            this.loadProfundidad(this.selectedSeb, this.fechaSeleccionada);
            if (!this.historico || this.historico.codigo_seb !== this.selectedSeb) {
              this.loadHistorico(this.selectedSeb, this.rangoHistorico);
            }
          }
        }
      },
      error: (err) => {
        this.loadingResumen = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err?.error?.message || 'No se pudo cargar el Libro de Órdenes.'
        });
      }
    });
  }

  onFechaChange(): void {
    if (!this.fechaSeleccionada) return;
    this.loadResumen(this.fechaSeleccionada);
    if (this.activeTab === 'profundidad' && this.selectedSeb) {
      this.loadProfundidad(this.selectedSeb, this.fechaSeleccionada);
    }
  }

  sincronizarPendientes(): void {
    if (this.syncing) return;
    this.syncing = true;
    this.libroService.sync('pendientes').subscribe({
      next: (res) => {
        this.syncing = false;
        if (res.success) {
          this.messageService.add({
            severity: 'success',
            summary: 'Sincronización completada',
            detail: res.message || 'Libro de Órdenes actualizado.'
          });
          this.loadResumen();
          if (this.auditoria) {
            this.loadAuditoria();
          }
        } else {
          this.messageService.add({
            severity: 'warn',
            summary: 'Aviso',
            detail: res.message || 'Sin novedades para sincronizar.'
          });
        }
      },
      error: (err) => {
        this.syncing = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Error de sincronización',
          detail: err?.error?.message || 'No se pudo sincronizar el Libro de Órdenes.'
        });
      }
    });
  }

  get filteredItems(): LibroOrdenesResumenItem[] {
    if (!this.resumen?.items) return [];
    const q = this.busquedaTexto.trim().toLowerCase();

    return this.resumen.items.filter(item => {
      if (this.soloMiPortafolio && !item.en_portafolio) return false;
      if (this.filtroTipoValor !== 'TODOS' && item.tipo_valor !== this.filtroTipoValor) return false;

      if (this.filtroSenal !== 'TODAS') {
        if (this.filtroSenal === 'ALCISTA') {
          if (!['CRUCE_INMINENTE', 'DEMANDA_PURA_ALZA', 'SOLO_DEMANDA', 'PRESION_COMPRADORA'].includes(item.senal_codigo)) return false;
        } else if (this.filtroSenal === 'BAJISTA') {
          if (!['SOLO_OFERTA', 'PARED_VENDEDORA'].includes(item.senal_codigo)) return false;
        } else if (this.filtroSenal === 'CRUCE_INMINENTE') {
          if (item.senal_codigo !== 'CRUCE_INMINENTE') return false;
        } else if (this.filtroSenal === 'SPREAD_ESTRECHO') {
          if (item.spread_pct === null || item.spread_pct > 3) return false;
        }
      }

      if (q) {
        const hay = `${item.codigo_seb} ${item.emisor_canonico} ${item.clase_etiqueta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }

  selectTab(tab: 'mercado' | 'profundidad' | 'auditoria'): void {
    this.activeTab = tab;
    this.guardarEstadoPersistido();
    if (tab === 'profundidad' && this.selectedSeb) {
      this.loadProfundidad(this.selectedSeb, this.fechaSeleccionada);
      this.loadHistorico(this.selectedSeb, this.rangoHistorico);
    } else if (tab === 'auditoria' && !this.auditoria) {
      this.loadAuditoria();
    }
  }

  abrirDetalleEmisor(item: LibroOrdenesResumenItem): void {
    this.selectedSeb = item.codigo_seb;
    this.activeTab = 'profundidad';
    this.guardarEstadoPersistido();
    this.loadProfundidad(item.codigo_seb, this.fechaSeleccionada);
    this.loadHistorico(item.codigo_seb, this.rangoHistorico);
  }

  onEmisorChange(): void {
    if (!this.selectedSeb) return;
    this.guardarEstadoPersistido();
    this.loadProfundidad(this.selectedSeb, this.fechaSeleccionada);
    this.loadHistorico(this.selectedSeb, this.rangoHistorico);
  }

  cambiarRango(rango: string): void {
    this.rangoHistorico = rango;
    this.guardarEstadoPersistido();
    if (this.selectedSeb) {
      this.loadHistorico(this.selectedSeb, rango);
    }
  }

  loadProfundidad(codigoSeb: string, fecha?: string): void {
    this.loadingProfundidad = true;
    this.libroService.getProfundidad(codigoSeb, fecha).subscribe({
      next: (res) => {
        this.loadingProfundidad = false;
        if (res.success && res.data) {
          this.profundidad = res.data;
        }
      },
      error: () => {
        this.loadingProfundidad = false;
      }
    });
  }

  loadHistorico(codigoSeb: string, rango: string): void {
    this.loadingHistorico = true;
    this.libroService.getHistorico(codigoSeb, rango).subscribe({
      next: (res) => {
        this.loadingHistorico = false;
        if (res.success && res.data) {
          this.historico = res.data;
          this.buildCharts(res.data);
        }
      },
      error: () => {
        this.loadingHistorico = false;
      }
    });
  }

  loadAuditoria(): void {
    this.loadingAuditoria = true;
    this.libroService.getAuditoria(200).subscribe({
      next: (res) => {
        this.loadingAuditoria = false;
        if (res.success && res.data) {
          this.auditoria = res.data;
        }
      },
      error: () => {
        this.loadingAuditoria = false;
      }
    });
  }

  get filteredAuditoriaRegistros(): any[] {
    if (!this.auditoria?.registros) return [];
    if (this.filtroEstadoAudit === 'TODOS') return this.auditoria.registros;
    if (this.filtroEstadoAudit === 'SOLO_ERRORES') {
      return this.auditoria.registros.filter(r => ['STALE_FECHA', 'STALE_HASH', 'INVALIDO'].includes(r.estado));
    }
    return this.auditoria.registros.filter(r => r.estado === this.filtroEstadoAudit);
  }

  guardarAliasManual(emisorRaw: string): void {
    const seb = this.aliasSelectionMap[emisorRaw];
    if (!seb) return;
    this.savingAliasMap[emisorRaw] = true;
    this.libroService.guardarAlias({ emisor_raw: emisorRaw, codigo_seb: seb }).subscribe({
      next: (res) => {
        this.savingAliasMap[emisorRaw] = false;
        if (res.success) {
          this.messageService.add({
            severity: 'success',
            summary: 'Alias guardado',
            detail: res.message
          });
          this.loadAuditoria();
          this.loadResumen(this.fechaSeleccionada);
        }
      },
      error: (err) => {
        this.savingAliasMap[emisorRaw] = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err?.error?.message || 'No se pudo guardar el alias.'
        });
      }
    });
  }

  private initChartOptions(): void {
    this.priceChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6, right: 8 } },
      plugins: {
        datalabels: { display: false },
        legend: {
          position: 'top',
          labels: { usePointStyle: true, boxWidth: 8, padding: 14, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: (ctx: any) => {
              const v = ctx.parsed?.y;
              return v != null ? `${ctx.dataset.label}: $${Number(v).toFixed(4)}` : '';
            }
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 10, font: { size: 10 }, color: '#64748b' } },
        y: {
          grid: { color: 'rgba(15, 23, 42, 0.06)' },
          ticks: {
            font: { size: 10 },
            color: '#64748b',
            callback: (val: any) => '$' + Number(val).toFixed(2)
          }
        }
      }
    };

    this.obiChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 6, right: 8 } },
      plugins: {
        datalabels: { display: false },
        legend: {
          position: 'top',
          labels: { usePointStyle: true, boxWidth: 8, padding: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: (ctx: any) => {
              const v = ctx.parsed?.y;
              return v != null ? `${ctx.dataset.label}: ${Number(v).toFixed(1)}%` : '';
            }
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 8, font: { size: 10 }, color: '#64748b' } },
        y: {
          min: 0,
          max: 105,
          grid: { color: 'rgba(15, 23, 42, 0.06)' },
          ticks: {
            stepSize: 25,
            font: { size: 10 },
            color: '#64748b',
            callback: (val: any) => (Number(val) <= 100 ? `${val}%` : '')
          }
        }
      }
    };

    this.estacionalidadChartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 6, right: 6 } },
      plugins: {
        datalabels: {
          display: true,
          anchor: 'end',
          align: 'top',
          offset: 1,
          clamp: true,
          color: '#334155',
          font: { size: 9, weight: 'bold' },
          formatter: (val: any) => (val !== null && val !== undefined ? `${Math.round(Number(val))}%` : '')
        },
        legend: {
          position: 'top',
          labels: { usePointStyle: true, boxWidth: 8, padding: 12, font: { size: 11 } }
        },
        tooltip: {
          callbacks: {
            label: (ctx: any) => {
              const v = ctx.parsed?.y;
              return v != null ? `${ctx.dataset.label}: ${Number(v).toFixed(1)}%` : '';
            }
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 11 }, color: '#475569' } },
        y: {
          min: 0,
          max: 115,
          grid: { color: 'rgba(15, 23, 42, 0.06)' },
          ticks: {
            stepSize: 25,
            font: { size: 10 },
            color: '#64748b',
            callback: (val: any) => (Number(val) <= 100 ? `${val}%` : '')
          }
        }
      }
    };
  }

  private buildCharts(data: LibroOrdenesHistoricoResponse): void {
    const labels = data.serie.map(p => p.fecha);

    this.priceChartData = {
      labels,
      datasets: [
        {
          label: 'Best Bid (Compra)',
          data: data.serie.map(p => p.best_bid),
          borderColor: '#16a34a',
          backgroundColor: 'rgba(22, 163, 74, 0.10)',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 5,
          spanGaps: true,
          tension: 0.15
        },
        {
          label: 'Best Ask (Venta)',
          data: data.serie.map(p => p.best_ask),
          borderColor: '#dc2626',
          backgroundColor: 'rgba(220, 38, 38, 0.08)',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 5,
          spanGaps: true,
          tension: 0.15
        },
        {
          label: 'Precio Negociado (shares)',
          data: data.serie.map(p => p.precio_negociado),
          borderColor: '#0f172a',
          backgroundColor: '#0f172a',
          borderWidth: 0,
          showLine: false,
          pointRadius: 2.8,
          pointHoverRadius: 5.5
        }
      ]
    };

    // Media móvil de 10 días sobre OBI diario para suavizar saltos 0%/100%
    const obiRaw = data.serie.map(p => p.obi_pct);
    const obiMm10 = obiRaw.map((_, idx) => {
      const start = Math.max(0, idx - 9);
      const slice = obiRaw.slice(start, idx + 1).filter((v): v is number => v !== null && v !== undefined);
      if (slice.length === 0) return null;
      return Number((slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(1));
    });

    this.obiChartData = {
      labels,
      datasets: [
        {
          label: 'OBI Diario (%)',
          data: obiRaw,
          borderColor: 'rgba(22, 163, 74, 0.35)',
          backgroundColor: 'rgba(22, 163, 74, 0.12)',
          fill: true,
          borderWidth: 1,
          pointRadius: 0,
          pointHoverRadius: 4,
          spanGaps: true,
          tension: 0.15
        },
        {
          label: 'Tendencia MM10 (%)',
          data: obiMm10,
          borderColor: '#14532d',
          backgroundColor: 'transparent',
          fill: false,
          borderWidth: 2.2,
          pointRadius: 0,
          pointHoverRadius: 5,
          spanGaps: true,
          tension: 0.25
        }
      ]
    };

    // Estacionalidad mensual 2025 vs 2026
    const mesesLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const map2025: { [m: number]: number | null } = {};
    const map2026: { [m: number]: number | null } = {};
    for (const e of data.estacionalidad || []) {
      if (Number(e.anio) === 2025) map2025[Number(e.mes)] = e.obi_promedio;
      if (Number(e.anio) === 2026) map2026[Number(e.mes)] = e.obi_promedio;
    }

    this.estacionalidadChartData = {
      labels: mesesLabels,
      datasets: [
        {
          label: 'OBI Promedio 2025 (%)',
          data: mesesLabels.map((_, idx) => map2025[idx + 1] ?? null),
          backgroundColor: 'rgba(100, 116, 139, 0.55)',
          borderColor: '#475569',
          borderWidth: 1,
          borderRadius: 4
        },
        {
          label: 'OBI Promedio 2026 (%)',
          data: mesesLabels.map((_, idx) => map2026[idx + 1] ?? null),
          backgroundColor: 'rgba(22, 163, 74, 0.78)',
          borderColor: '#15803d',
          borderWidth: 1,
          borderRadius: 4
        }
      ]
    };
  }

  formatCurrency(val: number | null | undefined, dec: number = 2): string {
    if (val === null || val === undefined) return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    }).format(val);
  }

  formatPrice(val: number | null | undefined): string {
    if (val === null || val === undefined) return '—';
    const dec = val >= 100 ? 2 : 2;
    return '$' + Number(val).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: 4 });
  }

  formatQty(val: number | null | undefined): string {
    if (val === null || val === undefined) return '—';
    return Number(val).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  getTipoValorLabel(tipo: string): string {
    switch (tipo) {
      case 'ACCIONES': return 'Ordinaria';
      case 'ACCIONES_PREFERIDAS': return 'Preferida';
      case 'CERTIFICADOS_APORTACION': return 'Cert. Aport.';
      case 'VTP': return 'VTP';
      case 'CUOTAS_PARTICIPACION': return 'Cuotas';
      default: return tipo;
    }
  }

  getAuditBadgeClass(estado: string): string {
    switch (estado) {
      case 'VALIDO_ENRIQUECIDO': return 'badge-sipro-green';
      case 'VALIDO_CARGADO': return 'badge-sipro-neutral';
      case 'STALE_FECHA':
      case 'STALE_HASH': return 'badge-sipro-amber';
      case 'INVALIDO': return 'badge-sipro-red';
      default: return 'badge-sipro-neutral';
    }
  }
}
