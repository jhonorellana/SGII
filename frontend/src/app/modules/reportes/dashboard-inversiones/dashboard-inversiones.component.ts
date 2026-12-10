import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TabViewModule } from 'primeng/tabview';
import { DropdownModule } from 'primeng/dropdown';
import { MultiSelectModule } from 'primeng/multiselect';
import { CalendarModule } from 'primeng/calendar';
import { ChartModule } from 'primeng/chart';
import { DialogModule } from 'primeng/dialog';
import { InversionService, Inversion } from '../../../core/inversion.service';
import { PatrimonioService } from '../../../core/patrimonio.service';
import { AccionPosicionService } from '../../../core/accion-posicion.service';
import { forkJoin } from 'rxjs';

@Component({
  selector: 'app-dashboard-inversiones',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TabViewModule,
    DropdownModule,
    MultiSelectModule,
    CalendarModule,
    ChartModule,
    DialogModule
  ],
  templateUrl: './dashboard-inversiones.component.html',
  styleUrls: ['./dashboard-inversiones.component.css']
})
export class DashboardInversionesComponent implements OnInit {
  inversiones: Inversion[] = [];
  filteredInversiones: Inversion[] = [];

  // Dropdown options
  propietarios: any[] = [];
  tiposInversion: any[] = [];
  emisores: any[] = [];

  // Filter models
  selectedPropietarios: number[] = [];
  selectedTiposInversion: number[] = [];
  selectedEmisor: number | null = null;
  fechaDesde: Date | null = null;
  fechaHasta: Date | null = null;

  // Indicators
  totalNominal = 0;
  totalInvertido = 0;
  rendimientoPromedio = 0;
  tasaReferencialPromedio = 0;
  totalInvertidoPatrimonio = 0;
  totalInvertidoPropietarios = 0;

  // Data checks
  hasData = false;
  hasBonosData = false;
  hasOtrasInversionesData = false;
  hasTasaBonosData = false;
  hasTasaOtrasData = false;

  // Promedios ponderados por bloque (Rendimientos y Tasas)
  rendimientoPromedioBonos = 0;
  rendimientoPromedioOtras = 0;
  tasaPromedioBonos = 0;
  tasaPromedioOtras = 0;

  // Alturas dinámicas para gráficos horizontales de rendimiento y tasas
  rendimientoBonosChartHeight = '260px';
  rendimientoOtrasChartHeight = '260px';
  tasaBonosChartHeight = '320px';
  tasaOtrasChartHeight = '260px';

  // Chart data
  instrumentosChartData: any;
  emisoresChartData: any;
  propietariosChartData: any;
  propietariosTiposChartData: any;
  propietariosBonosChartData: any;
  propietariosOtrasChartData: any;
  vencimientosChartData: any;
  rendimientoBonosChartData: any;
  rendimientoOtrasChartData: any;
  tasaBonosChartData: any;
  tasaOtrasChartData: any;

  // Modal de detalle al hacer clic en una barra (drill-down)
  displayDetalleBarraDialog = false;
  detalleBarraTitulo = '';
  detalleBarraSubtitulo = '';
  detalleBarraInversiones: Inversion[] = [];
  detalleBarraTotalNominal = 0;
  detalleBarraTotalCapital = 0;

  // Chart configurations
  donutChartOptions: any;
  instrumentosChartOptions: any;
  emisoresChartOptions: any;
  barChartOptions: any;
  horizontalBarChartOptions: any;

  // Custom legend lists
  instrumentosLegend: any[] = [];
  emisoresLegend: any[] = [];
  propietariosLegend: any[] = [];
  propietariosTiposLegend: any[] = [];
  propietariosBonosLegend: any[] = [];
  propietariosOtrasLegend: any[] = [];

  // View states for Emisor card
  emisorView: 'chart' | 'ranking' = 'chart';
  emisorSearchQuery = '';
  emisoresRankingList: any[] = [];

  // View states for PropietarioTipo card
  propietarioTipoView: 'chart' | 'ranking' = 'chart';
  propietarioTipoSearchQuery = '';
  propietariosTiposRankingList: any[] = [];
  totalInvertidoPropietariosTipos = 0;
  totalInvertidoPropietariosBonos = 0;
  totalInvertidoPropietariosOtras = 0;
  bonosProximoValTemp = 0;

  // HSL curated palette
  private colorsList = [
    '#22c55e', // Green
    '#3b82f6', // Blue
    '#f59e0b', // Amber
    '#8b5cf6', // Purple
    '#ec4899', // Pink
    '#14b8a6', // Teal
    '#f97316', // Orange
    '#06b6d4', // Cyan
    '#64748b', // Slate
    '#10b981', // Emerald
    '#a855f7', // Light Purple
    '#ef4444'  // Red
  ];

  constructor(
    private inversionService: InversionService,
    private patrimonioService: PatrimonioService,
    private accionPosicionService: AccionPosicionService,
    private cdr: ChangeDetectorRef
  ) {
    this.setupChartOptions();
  }

  ngOnInit(): void {
    this.loadInversiones();
  }

  loadInversiones(): void {
    forkJoin({
      rentaFija: this.inversionService.getAll({ incluir_notas_credito: true }),
      rentaVariable: this.accionPosicionService.getPosiciones()
    }).subscribe({
      next: ({ rentaFija, rentaVariable }) => {
        // 1. Procesar Renta Fija
        const fijas = (rentaFija || []).filter(i => !i.eliminado && i.id_estado_inversion === 128 && !i.fecha_venta).map(i => {
          if (i.saldo_capital !== undefined) {
            i.capital_invertido = i.saldo_capital;
          }
          return i;
        });

        // 2. Procesar Renta Variable (Acciones) y mapear a estructura de Inversion
        const variables = (rentaVariable?.data || [])
          .filter(pos => pos.cantidad_actual > 0)
          .map(pos => {
            const inv: Inversion = {
              id_inversion: undefined,
              id_grupo_familiar: 0, // No agrupado directamente o mapeado por defecto
              id_instrumento: pos.id_instrumento,
              id_propietario: pos.id_persona,
              id_estado_inversion: 128, // Vigente
              fecha_compra: pos.fecha_primera_operacion || '',
              valor_nominal: 0, // Acciones no tienen valor nominal
              capital_invertido: pos.capital_invertido || 0,
              tasa_interes: 0,
              rendimiento_nominal: 0,
              eliminado: false,
              propietario: {
                nombre: pos.persona,
                nombres: pos.persona ? pos.persona.split(' ')[0] : '',
                apellidos: pos.persona ? pos.persona.split(' ').slice(1).join(' ') : ''
              },
              instrumento: {
                id_instrumento: pos.id_instrumento,
                nombre: pos.instrumento,
                id_emisor: pos.id_emisor,
                emisor: {
                  id_emisor: pos.id_emisor,
                  nombre: pos.emisor_nombre || 'Acciones'
                },
                tipoInversion: {
                  id_tipo_inversion: 203,
                  nombre: 'Acciones Sin Interés'
                }
              }
            };
            return inv;
          });

        // 3. Consolidar ambas listas
        this.inversiones = [...fijas, ...variables];
        this.filteredInversiones = [...this.inversiones];

        this.extractFilterOptions();
        this.calculateMetricsAndCharts();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error loading investments for dashboard:', err);
      }
    });
  }

  extractFilterOptions(): void {
    // Extract unique owners
    const uniquePropietariosMap = new Map<number, any>();
    this.inversiones.forEach(inv => {
      if (inv.propietario && !uniquePropietariosMap.has(inv.id_propietario)) {
        const nombre = `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() || inv.propietario.nombre || `Propietario ${inv.id_propietario}`;
        uniquePropietariosMap.set(inv.id_propietario, {
          id_persona: inv.id_propietario,
          nombre: nombre
        });
      }
    });
    this.propietarios = Array.from(uniquePropietariosMap.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));

    // Extract unique issuers (tanto Renta Fija como Renta Variable)
    const uniqueEmisoresMap = new Map<number, any>();
    this.inversiones.forEach(inv => {
      const emisorId = this.getEmisorId(inv);
      const emisorNombre = inv.instrumento?.emisor?.nombre;
      if (emisorId > 0 && emisorNombre && !uniqueEmisoresMap.has(emisorId)) {
        uniqueEmisoresMap.set(emisorId, {
          id_emisor: emisorId,
          nombre: emisorNombre
        });
      }
    });
    this.emisores = Array.from(uniqueEmisoresMap.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));

    // Extract unique investment types (Papel Comercial, Obligación, Bono del Estado, Acciones, etc.)
    const uniqueTiposMap = new Map<number, any>();
    this.inversiones.forEach(inv => {
      const tipoId = this.getTipoInversionId(inv);
      const tipoNombre = inv.instrumento?.tipoInversion?.nombre;
      if (tipoId > 0 && tipoNombre && !uniqueTiposMap.has(tipoId)) {
        uniqueTiposMap.set(tipoId, {
          id_tipo_inversion: tipoId,
          nombre: tipoNombre
        });
      }
    });
    this.tiposInversion = Array.from(uniqueTiposMap.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
  }

  private getEmisorId(inv: Inversion): number {
    return Number((inv.instrumento as any)?.id_emisor ?? inv.instrumento?.emisor?.id_emisor ?? 0);
  }

  private hasLocalFilters(): boolean {
    return !!(
      this.selectedEmisor ||
      (this.selectedTiposInversion && this.selectedTiposInversion.length > 0) ||
      this.fechaDesde ||
      this.fechaHasta
    );
  }

  onFilterChange(): void {
    this.filteredInversiones = this.inversiones.filter(inv => {
      // Propietario (soporte para selección múltiple)
      if (this.selectedPropietarios && this.selectedPropietarios.length > 0) {
        const invPropId = Number(inv.id_propietario);
        if (!this.selectedPropietarios.map(Number).includes(invPropId)) {
          return false;
        }
      }
      // Tipo de Inversión (soporte para selección múltiple)
      if (this.selectedTiposInversion && this.selectedTiposInversion.length > 0) {
        const invTipoId = this.getTipoInversionId(inv);
        if (!this.selectedTiposInversion.map(Number).includes(invTipoId)) {
          return false;
        }
      }
      // Emisor
      if (this.selectedEmisor && this.getEmisorId(inv) !== Number(this.selectedEmisor)) {
        return false;
      }
      // Fecha Desde
      if (this.fechaDesde && inv.fecha_compra) {
        const fCompra = new Date(inv.fecha_compra);
        if (fCompra < this.fechaDesde) return false;
      }
      // Fecha Hasta
      if (this.fechaHasta && inv.fecha_compra) {
        const fCompra = new Date(inv.fecha_compra);
        if (fCompra > this.fechaHasta) return false;
      }
      return true;
    });

    this.calculateMetricsAndCharts();
  }

  clearFilters(): void {
    this.selectedPropietarios = [];
    this.selectedTiposInversion = [];
    this.selectedEmisor = null;
    this.fechaDesde = null;
    this.fechaHasta = null;
    this.filteredInversiones = [...this.inversiones];
    this.calculateMetricsAndCharts();
  }

  calculateMetricsAndCharts(): void {
    this.hasData = this.filteredInversiones.length > 0;

    if (!this.hasData) {
      this.totalNominal = 0;
      this.totalInvertido = 0;
      this.totalInvertidoPatrimonio = 0;
      this.rendimientoPromedio = 0;
      this.tasaReferencialPromedio = 0;
      this.hasBonosData = false;
      this.hasOtrasInversionesData = false;
      this.hasTasaBonosData = false;
      this.hasTasaOtrasData = false;
      this.rendimientoPromedioBonos = 0;
      this.rendimientoPromedioOtras = 0;
      this.tasaPromedioBonos = 0;
      this.tasaPromedioOtras = 0;
      this.instrumentosChartData = null;
      this.instrumentosLegend = [];
      this.emisoresChartData = null;
      this.emisoresLegend = [];
      this.propietariosChartData = null;
      this.propietariosLegend = [];
      this.propietariosTiposChartData = null;
      this.propietariosTiposLegend = [];
      this.propietariosBonosChartData = null;
      this.propietariosBonosLegend = [];
      this.propietariosOtrasChartData = null;
      this.propietariosOtrasLegend = [];
      this.vencimientosChartData = null;
      this.rendimientoBonosChartData = null;
      this.rendimientoOtrasChartData = null;
      this.tasaBonosChartData = null;
      this.tasaOtrasChartData = null;
      this.cdr.detectChanges();
      return;
    }

    // 1. Calculate General Metrics
    let sumNominal = 0;
    let sumInvertido = 0;
    let sumWeightedRendimiento = 0;
    let sumWeightedTasaReferencial = 0;
    let sumInvertidoForYield = 0;

    this.filteredInversiones.forEach(inv => {
      const nominal = Number(inv.valor_nominal || 0);
      const invertido = Number(inv.capital_invertido || 0);
      const rendimiento = Number(inv.rendimiento_nominal || inv.tasa_interes || 0);
      const tasaRef = Number(inv.instrumento?.tasa_referencial || inv.tasa_interes || rendimiento || 0);

      sumNominal += nominal;
      sumInvertido += invertido;
      
      // Excluir Acciones y Notas de Crédito (id_tipo_inversion 73, 203, 91) del rendimiento promedio de renta fija
      const tipoId = (inv.instrumento as any)?.id_tipo_inversion || inv.instrumento?.tipoInversion?.id_tipo_inversion;
      const idTipoNum = Number(tipoId || 0);
      
      if (![73, 203, 91].includes(idTipoNum)) {
        sumWeightedRendimiento += (rendimiento * invertido);
        sumWeightedTasaReferencial += (tasaRef * invertido);
        sumInvertidoForYield += invertido;
      }
    });

    this.totalNominal = sumNominal;
    this.totalInvertido = sumInvertido;
    this.rendimientoPromedio = sumInvertidoForYield > 0 ? (sumWeightedRendimiento / sumInvertidoForYield) : 0;
    this.tasaReferencialPromedio = sumInvertidoForYield > 0 ? (sumWeightedTasaReferencial / sumInvertidoForYield) : 0;

    // 2. Generate Chart Data Sets
    if (this.hasLocalFilters()) {
      this.bonosProximoValTemp = 0;
      this.buildInstrumentosFromFilteredInversiones();
    } else {
      this.loadPatrimonioData();
    }
    this.generateEmisoresChart();
    this.generatePropietariosChart();
    this.generatePropietariosTiposChart();
    this.generatePropietariosBonosChart();
    this.generatePropietariosOtrasChart();
    this.generateVencimientosChart();
    this.generateRendimientosBonosChart();
    this.generateRendimientosOtrasChart();
    this.generateTasasBonosChart();
    this.generateTasasOtrasChart();
  }

  private buildInstrumentosFromFilteredInversiones(): void {
    const counts = new Map<string, number>();
    this.filteredInversiones.forEach(inv => {
      const label = inv.instrumento?.tipoInversion?.nombre || 'Otros';
      const amt = Number(inv.capital_invertido || 0);
      if (amt > 0) {
        counts.set(label, (counts.get(label) || 0) + amt);
      }
    });

    const filtered = Array.from(counts.entries())
      .map(([detalle, valor]) => ({ detalle, valor }))
      .sort((a, b) => b.valor - a.valor);

    const labels = filtered.map(item => item.detalle);
    const data = filtered.map(item => item.valor);
    const total = data.reduce((a, b) => a + b, 0);

    this.totalInvertidoPatrimonio = total;
    this.instrumentosChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(0, labels.length),
        borderWidth: 1
      }]
    };
    this.instrumentosLegend = filtered.map((item, idx) => ({
      color: this.colorsList[idx % this.colorsList.length],
      label: item.detalle,
      valor: item.valor,
      porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%'
    }));
  }

  private isJhonSelected(): boolean {
    if (!this.selectedPropietarios || this.selectedPropietarios.length === 0) {
      return true;
    }
    return this.propietarios.some(p =>
      this.selectedPropietarios.map(Number).includes(Number(p.id_persona)) &&
      (p.nombre || '').toLowerCase().includes('jhon')
    );
  }

  private loadPatrimonioData(): void {
    const today = new Date();
    const dateInicioStr = this.fechaDesde 
      ? this.formatDate(this.fechaDesde) 
      : this.formatServerDate(today);

    const dateFinStr = this.fechaHasta 
      ? this.formatDate(this.fechaHasta) 
      : this.formatDate(new Date(today.getFullYear(), today.getMonth() + 12, 0));

    const baseParams = {
      fecha_inicio: dateInicioStr,
      fecha_fin: dateFinStr,
      incluir_dividendos: false
    };

    if (!this.selectedPropietarios || this.selectedPropietarios.length === 0) {
      // Sin filtro de propietario -> Consolidado global
      this.patrimonioService.getPatrimonioConsolidado(baseParams).subscribe({
        next: (response) => {
          if (response.success && response.data) {
            this.buildInstrumentosFromPatrimonio(response.data.patrimonio);
          } else {
            this.handleEmptyPatrimonio();
          }
        },
        error: (err) => {
          console.error('Error loading patrimonio data:', err);
          this.handleEmptyPatrimonio();
        }
      });
    } else if (this.selectedPropietarios.length === 1) {
      // Un solo propietario seleccionado
      const params = {
        ...baseParams,
        id_propietario: this.selectedPropietarios[0]
      };
      this.patrimonioService.getPatrimonioConsolidado(params).subscribe({
        next: (response) => {
          if (response.success && response.data) {
            this.buildInstrumentosFromPatrimonio(response.data.patrimonio);
          } else {
            this.handleEmptyPatrimonio();
          }
        },
        error: (err) => {
          console.error('Error loading patrimonio data:', err);
          this.handleEmptyPatrimonio();
        }
      });
    } else {
      // Múltiples propietarios seleccionados -> forkJoin en paralelo y consolidación por detalle
      const requests = this.selectedPropietarios.map(id =>
        this.patrimonioService.getPatrimonioConsolidado({
          ...baseParams,
          id_propietario: id
        })
      );

      forkJoin(requests).subscribe({
        next: (responses) => {
          const combinedMap = new Map<string, number>();
          responses.forEach(response => {
            if (response.success && response.data && response.data.patrimonio) {
              response.data.patrimonio.forEach((item: any) => {
                const currentVal = combinedMap.get(item.detalle) || 0;
                combinedMap.set(item.detalle, currentVal + Number(item.valor || 0));
              });
            }
          });

          if (combinedMap.size > 0) {
            const combinedPatrimonio = Array.from(combinedMap.entries()).map(([detalle, valor]) => ({
              detalle,
              valor
            }));
            this.buildInstrumentosFromPatrimonio(combinedPatrimonio);
          } else {
            this.handleEmptyPatrimonio();
          }
        },
        error: (err) => {
          console.error('Error loading patrimonio data for multiple owners:', err);
          this.handleEmptyPatrimonio();
        }
      });
    }
  }

  private handleEmptyPatrimonio(): void {
    this.totalInvertidoPatrimonio = 0;
    this.instrumentosChartData = null;
    this.instrumentosLegend = [];
    this.cdr.detectChanges();
  }

  private formatServerDate(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private buildInstrumentosFromPatrimonio(patrimonio: any[]): void {
    const bonosProximoItem = (patrimonio || []).find(item => 
      item.detalle === 'Bonos vencimiento próximo' || 
      item.detalle === 'Bonos vencimiento prximo' ||
      (item.detalle && item.detalle.includes('vencimiento pr'))
    );
    const bonosProximoVal = bonosProximoItem ? Number(bonosProximoItem.valor || 0) : 0;
    this.bonosProximoValTemp = bonosProximoVal;

    const filtered = (patrimonio || []).filter(item => 
      item.detalle !== 'TOTAL' && 
      item.detalle !== 'Total Corriente' &&
      item.detalle !== 'Intereses esperados' &&
      item.detalle !== 'Bonos vencimiento próximo' &&
      item.detalle !== 'Bonos vencimiento prximo' &&
      !item.detalle.includes('vencimiento pr') &&
      item.detalle !== 'Dividendos en Acciones' &&
      item.detalle !== 'Plusvalía Acciones' &&
      item.valor > 0
    ).map(item => {
      if (item.detalle === 'Capital bonos') {
        return {
          ...item,
          valor: Number(item.valor || 0) + bonosProximoVal
        };
      }
      return {
        ...item,
        valor: Number(item.valor || 0)
      };
    });

    filtered.sort((a, b) => b.valor - a.valor);

    const labels = filtered.map(item => item.detalle);
    const data = filtered.map(item => item.valor);

    this.instrumentosChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(0, labels.length),
        borderWidth: 1
      }]
    };

    const total = data.reduce((a, b) => a + b, 0);
    this.totalInvertidoPatrimonio = total;

    this.instrumentosLegend = filtered.map((item, idx) => {
      return {
        color: this.colorsList[idx % this.colorsList.length],
        label: item.detalle,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%'
      };
    });

    this.generateEmisoresChart();
    this.generatePropietariosChart();
    this.generatePropietariosTiposChart();
    this.generatePropietariosBonosChart();
    this.generatePropietariosOtrasChart();
    this.cdr.detectChanges();
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private generateEmisoresChart(): void {
    const counts = new Map<string, number>();
    const itemsByEmisor = new Map<string, Inversion[]>();
    this.filteredInversiones.forEach(inv => {
      const emisor = inv.instrumento?.emisor?.nombre || 'DESCONOCIDO';
      const amt = Number(inv.capital_invertido || 0);
      counts.set(emisor, (counts.get(emisor) || 0) + amt);
      if (!itemsByEmisor.has(emisor)) {
        itemsByEmisor.set(emisor, []);
      }
      itemsByEmisor.get(emisor)!.push(inv);
    });

    // Sumar bonosProximoValTemp a ESTADO ECUATORIANO para reflejar la totalidad del capital bonos
    if (this.bonosProximoValTemp && this.bonosProximoValTemp > 0 && this.isJhonSelected()) {
      const actualEstado = counts.get('ESTADO ECUATORIANO') || 0;
      if (actualEstado > 0) {
        counts.set('ESTADO ECUATORIANO', actualEstado + this.bonosProximoValTemp);
      }
    }

    const rawList = Array.from(counts.entries()).map(([label, val]) => ({
      label,
      valor: val,
      items: itemsByEmisor.get(label) || []
    })).sort((a, b) => b.valor - a.valor);

    const total = rawList.reduce((sum, item) => sum + item.valor, 0);

    // Build the full ranking list for the table view
    this.emisoresRankingList = rawList.map((item, idx) => {
      return {
        pos: idx + 1,
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        color: this.colorsList[idx % this.colorsList.length],
        items: item.items
      };
    });

    // Group Top 7 + "Otros" for the doughnut chart and custom legend
    const topCount = 7;
    let chartList: any[] = [];
    
    if (rawList.length > topCount + 1) {
      chartList = rawList.slice(0, topCount);
      const restSlice = rawList.slice(topCount);
      const restSum = restSlice.reduce((sum, item) => sum + item.valor, 0);
      const restItems = restSlice.reduce((acc: Inversion[], item) => acc.concat(item.items), []);
      chartList.push({
        label: 'Otros Emisores',
        valor: restSum,
        items: restItems
      });
    } else {
      chartList = [...rawList];
    }

    const labels = chartList.map(item => item.label);
    const data = chartList.map(item => item.valor);
    const groupedItems = chartList.map(item => item.items);

    this.emisoresChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(0, labels.length),
        borderWidth: 1,
        _items: groupedItems
      }]
    };

    this.emisoresLegend = chartList.map((item, idx) => {
      return {
        color: this.colorsList[idx % this.colorsList.length],
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        items: item.items
      };
    });
  }

  private generatePropietariosChart(): void {
    const counts = new Map<string, number>();
    const itemsByOwner = new Map<string, Inversion[]>();
    this.filteredInversiones.forEach(inv => {
      const owner = inv.propietario ? `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() : `Propietario ${inv.id_propietario}`;
      const amt = Number(inv.capital_invertido || 0);
      counts.set(owner, (counts.get(owner) || 0) + amt);
      if (!itemsByOwner.has(owner)) {
        itemsByOwner.set(owner, []);
      }
      itemsByOwner.get(owner)!.push(inv);
    });

    if (this.bonosProximoValTemp && this.bonosProximoValTemp > 0 && this.isJhonSelected()) {
      const jhonVal = counts.get('Jhon') || 0;
      if (jhonVal > 0) {
        counts.set('Jhon', jhonVal + this.bonosProximoValTemp);
      }
    }

    const rawList = Array.from(counts.entries()).map(([label, val]) => ({
      label,
      valor: val,
      items: itemsByOwner.get(label) || []
    })).sort((a, b) => b.valor - a.valor);

    const labels = rawList.map(item => item.label);
    const data = rawList.map(item => item.valor);
    const groupedItems = rawList.map(item => item.items);

    const total = data.reduce((a, b) => a + b, 0);
    this.totalInvertidoPropietarios = total;

    this.propietariosChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(2, 2 + labels.length),
        borderWidth: 1,
        _items: groupedItems
      }]
    };

    this.propietariosLegend = rawList.map((item, idx) => {
      return {
        color: this.colorsList[(2 + idx) % this.colorsList.length],
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        items: item.items
      };
    });
  }

  private generatePropietariosTiposChart(): void {
    const counts = new Map<string, number>();
    const itemsByKey = new Map<string, Inversion[]>();
    this.filteredInversiones.forEach(inv => {
      const type = inv.instrumento?.tipoInversion?.nombre || 'OTRO';
      const owner = inv.propietario ? `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() : `Propietario ${inv.id_propietario}`;
      const label = `${type} - ${owner}`;
      const amt = Number(inv.capital_invertido || 0);
      counts.set(label, (counts.get(label) || 0) + amt);
      if (!itemsByKey.has(label)) {
        itemsByKey.set(label, []);
      }
      itemsByKey.get(label)!.push(inv);
    });

    if (this.bonosProximoValTemp && this.bonosProximoValTemp > 0 && this.isJhonSelected()) {
      const bonoJhonVal = counts.get('Bono del Estado - Jhon') || 0;
      if (bonoJhonVal > 0) {
        counts.set('Bono del Estado - Jhon', bonoJhonVal + this.bonosProximoValTemp);
      }
    }

    const rawList = Array.from(counts.entries()).map(([label, val]) => ({
      label,
      valor: val,
      items: itemsByKey.get(label) || []
    })).sort((a, b) => b.valor - a.valor);

    const total = rawList.reduce((sum, item) => sum + item.valor, 0);
    this.totalInvertidoPropietariosTipos = total;

    // Build the full ranking list for the table view
    this.propietariosTiposRankingList = rawList.map((item, idx) => {
      return {
        pos: idx + 1,
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        color: this.colorsList[idx % this.colorsList.length],
        items: item.items
      };
    });

    // Group Top 7 + "Otros Tipos" for the doughnut chart and custom legend
    const topCount = 7;
    let chartList: any[] = [];
    
    if (rawList.length > topCount + 1) {
      chartList = rawList.slice(0, topCount);
      const restSlice = rawList.slice(topCount);
      const restSum = restSlice.reduce((sum, item) => sum + item.valor, 0);
      const restItems = restSlice.reduce((acc: Inversion[], item) => acc.concat(item.items), []);
      chartList.push({
        label: 'Otros Tipos',
        valor: restSum,
        items: restItems
      });
    } else {
      chartList = [...rawList];
    }

    const labels = chartList.map(item => item.label);
    const data = chartList.map(item => item.valor);
    const groupedItems = chartList.map(item => item.items);

    this.propietariosTiposChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(0, labels.length),
        borderWidth: 1,
        _items: groupedItems
      }]
    };

    this.propietariosTiposLegend = chartList.map((item, idx) => {
      return {
        color: this.colorsList[idx % this.colorsList.length],
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        items: item.items
      };
    });
  }

  private generatePropietariosBonosChart(): void {
    const bonosInversiones = this.filteredInversiones.filter(inv => (inv.instrumento?.tipoInversion?.nombre || '').toUpperCase().includes('BONO'));
    const jhonIncluded = this.isJhonSelected();
    this.hasBonosData = bonosInversiones.length > 0 || (this.bonosProximoValTemp > 0 && jhonIncluded);

    if (!this.hasBonosData) {
      this.propietariosBonosChartData = null;
      this.propietariosBonosLegend = [];
      this.totalInvertidoPropietariosBonos = 0;
      return;
    }

    const counts = new Map<string, number>();
    const itemsByOwner = new Map<string, Inversion[]>();
    bonosInversiones.forEach(inv => {
      const owner = inv.propietario ? `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() : `Propietario ${inv.id_propietario}`;
      const amt = Number(inv.capital_invertido || 0);
      counts.set(owner, (counts.get(owner) || 0) + amt);
      if (!itemsByOwner.has(owner)) {
        itemsByOwner.set(owner, []);
      }
      itemsByOwner.get(owner)!.push(inv);
    });

    if (this.bonosProximoValTemp && this.bonosProximoValTemp > 0 && jhonIncluded) {
      const jhonVal = counts.get('Jhon') || 0;
      counts.set('Jhon', jhonVal + this.bonosProximoValTemp);
    }

    const rawList = Array.from(counts.entries()).map(([label, val]) => ({
      label,
      valor: val,
      items: itemsByOwner.get(label) || []
    })).sort((a, b) => b.valor - a.valor);

    const labels = rawList.map(item => item.label);
    const data = rawList.map(item => item.valor);
    const groupedItems = rawList.map(item => item.items);

    const total = data.reduce((a, b) => a + b, 0);
    this.totalInvertidoPropietariosBonos = total;

    this.propietariosBonosChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(4, 4 + labels.length),
        borderWidth: 1,
        _items: groupedItems
      }]
    };

    this.propietariosBonosLegend = rawList.map((item, idx) => {
      return {
        color: this.colorsList[(4 + idx) % this.colorsList.length],
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        items: item.items
      };
    });
  }

  private generatePropietariosOtrasChart(): void {
    const otrasInversiones = this.filteredInversiones.filter(inv => !(inv.instrumento?.tipoInversion?.nombre || '').toUpperCase().includes('BONO'));
    this.hasOtrasInversionesData = otrasInversiones.length > 0;

    if (!this.hasOtrasInversionesData) {
      this.propietariosOtrasChartData = null;
      this.propietariosOtrasLegend = [];
      this.totalInvertidoPropietariosOtras = 0;
      return;
    }

    const counts = new Map<string, number>();
    const itemsByOwner = new Map<string, Inversion[]>();
    otrasInversiones.forEach(inv => {
      const owner = inv.propietario ? `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() : `Propietario ${inv.id_propietario}`;
      const amt = Number(inv.capital_invertido || 0);
      counts.set(owner, (counts.get(owner) || 0) + amt);
      if (!itemsByOwner.has(owner)) {
        itemsByOwner.set(owner, []);
      }
      itemsByOwner.get(owner)!.push(inv);
    });

    const rawList = Array.from(counts.entries()).map(([label, val]) => ({
      label,
      valor: val,
      items: itemsByOwner.get(label) || []
    })).sort((a, b) => b.valor - a.valor);

    const labels = rawList.map(item => item.label);
    const data = rawList.map(item => item.valor);
    const groupedItems = rawList.map(item => item.items);

    const total = data.reduce((a, b) => a + b, 0);
    this.totalInvertidoPropietariosOtras = total;

    this.propietariosOtrasChartData = {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: this.colorsList.slice(6, 6 + labels.length),
        borderWidth: 1,
        _items: groupedItems
      }]
    };

    this.propietariosOtrasLegend = rawList.map((item, idx) => {
      return {
        color: this.colorsList[(6 + idx) % this.colorsList.length],
        label: item.label,
        valor: item.valor,
        porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) + '%' : '0%',
        items: item.items
      };
    });
  }

  private generateVencimientosChart(): void {
    const counts = new Map<string, number>();
    const itemsByYear = new Map<string, Inversion[]>();
    const currentYear = new Date().getFullYear();
    let totalAmount = 0;
    this.filteredInversiones.forEach(inv => {
      const vencimiento = inv.instrumento?.fecha_vencimiento;
      if (vencimiento) {
        const year = vencimiento.split('-')[0];
        if (Number(year) >= currentYear) {
          const amt = Number(inv.capital_invertido || 0);
          counts.set(year, (counts.get(year) || 0) + amt);
          totalAmount += amt;
          if (!itemsByYear.has(year)) {
            itemsByYear.set(year, []);
          }
          itemsByYear.get(year)!.push(inv);
        }
      }
    });

    const sortedYears = Array.from(counts.keys()).sort();
    const data = sortedYears.map(year => counts.get(year) || 0);
    const groupedItems = sortedYears.map(year => itemsByYear.get(year) || []);
    const itemCounts = groupedItems.map(arr => arr.length);

    this.vencimientosChartData = {
      labels: sortedYears,
      datasets: [{
        label: 'Capital Vencimiento',
        data: data,
        backgroundColor: '#3b82f6',
        borderRadius: 6,
        borderWidth: 0,
        _counts: itemCounts,
        _total: totalAmount,
        _items: groupedItems
      }]
    };
  }

  private getTipoInversionId(inv: Inversion): number {
    return Number((inv.instrumento as any)?.id_tipo_inversion || inv.instrumento?.tipoInversion?.id_tipo_inversion || 0);
  }

  private isBonoInversion(inv: Inversion): boolean {
    return (inv.instrumento?.tipoInversion?.nombre || '').toUpperCase().includes('BONO')
      || this.getTipoInversionId(inv) === 4;
  }

  private normalizeRate(val: number): number {
    return Math.round(val * 1000) / 1000;
  }

  private formatRateLabel(rate: number): string {
    return rate.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3
    }) + '%';
  }

  private buildHorizontalRateChart(
    items: Inversion[],
    rateExtractor: (inv: Inversion) => number,
    datasetLabel: string,
    color: string
  ): { chartData: any; weightedAvg: number; height: string } | null {
    if (!items || items.length === 0) {
      return null;
    }

    const amounts = new Map<number, number>();
    const counts = new Map<number, number>();
    const itemsByRate = new Map<number, Inversion[]>();
    let totalAmount = 0;
    let weightedSum = 0;

    items.forEach(inv => {
      const rate = this.normalizeRate(rateExtractor(inv));
      const amt = Number(inv.capital_invertido || 0);
      amounts.set(rate, (amounts.get(rate) || 0) + amt);
      counts.set(rate, (counts.get(rate) || 0) + 1);
      if (!itemsByRate.has(rate)) {
        itemsByRate.set(rate, []);
      }
      itemsByRate.get(rate)!.push(inv);
      totalAmount += amt;
      weightedSum += rate * amt;
    });

    const sortedRates = Array.from(amounts.keys()).sort((a, b) => a - b);
    const labels = sortedRates.map(rate => this.formatRateLabel(rate));
    const data = sortedRates.map(rate => amounts.get(rate) || 0);
    const itemCounts = sortedRates.map(rate => counts.get(rate) || 0);
    const groupedItems = sortedRates.map(rate => itemsByRate.get(rate) || []);
    const weightedAvg = totalAmount > 0 ? (weightedSum / totalAmount) : 0;
    const height = `${Math.max(250, sortedRates.length * 28 + 50)}px`;

    return {
      chartData: {
        labels: labels,
        datasets: [{
          label: datasetLabel,
          data: data,
          backgroundColor: color,
          borderRadius: 4,
          borderWidth: 0,
          _counts: itemCounts,
          _total: totalAmount,
          _items: groupedItems
        }]
      },
      weightedAvg,
      height
    };
  }

  private generateRendimientosBonosChart(): void {
    const bonosInversiones = this.filteredInversiones.filter(inv => this.isBonoInversion(inv));
    const res = this.buildHorizontalRateChart(
      bonosInversiones,
      inv => Number(inv.rendimiento_nominal || inv.tasa_interes || 0),
      'Monto en Bonos',
      '#22c55e'
    );
    this.rendimientoBonosChartData = res ? res.chartData : null;
    this.rendimientoPromedioBonos = res ? res.weightedAvg : 0;
    this.rendimientoBonosChartHeight = res ? res.height : '260px';
  }

  private generateRendimientosOtrasChart(): void {
    const otrasInversiones = this.filteredInversiones.filter(inv => {
      const tipoId = this.getTipoInversionId(inv);
      return !this.isBonoInversion(inv) && ![203, 91].includes(tipoId);
    });
    const res = this.buildHorizontalRateChart(
      otrasInversiones,
      inv => Number(inv.rendimiento_nominal || inv.tasa_interes || 0),
      'Monto en Otras Inversiones',
      '#f97316'
    );
    this.rendimientoOtrasChartData = res ? res.chartData : null;
    this.rendimientoPromedioOtras = res ? res.weightedAvg : 0;
    this.rendimientoOtrasChartHeight = res ? res.height : '260px';
  }

  private generateTasasBonosChart(): void {
    const bonosInversiones = this.filteredInversiones.filter(inv =>
      this.isBonoInversion(inv) && Number(inv.capital_invertido || 0) > 0
    );
    const res = this.buildHorizontalRateChart(
      bonosInversiones,
      inv => Number(inv.tasa_interes || inv.instrumento?.tasa_referencial || 0),
      'Monto en Bonos',
      '#047857'
    );
    this.hasTasaBonosData = !!res;
    this.tasaBonosChartData = res ? res.chartData : null;
    this.tasaPromedioBonos = res ? res.weightedAvg : 0;
    this.tasaBonosChartHeight = res ? res.height : '280px';
  }

  private generateTasasOtrasChart(): void {
    const otrasInversiones = this.filteredInversiones.filter(inv => {
      const tipoId = this.getTipoInversionId(inv);
      return !this.isBonoInversion(inv) && ![203, 91].includes(tipoId) && Number(inv.capital_invertido || 0) > 0;
    });
    const res = this.buildHorizontalRateChart(
      otrasInversiones,
      inv => Number(inv.tasa_interes || inv.instrumento?.tasa_referencial || 0),
      'Monto en Otras Inversiones',
      '#d97706'
    );
    this.hasTasaOtrasData = !!res;
    this.tasaOtrasChartData = res ? res.chartData : null;
    this.tasaPromedioOtras = res ? res.weightedAvg : 0;
    this.tasaOtrasChartHeight = res ? res.height : '260px';
  }

  setupChartOptions(): void {
    // Options for donut charts
    this.donutChartOptions = {
      plugins: {
        legend: {
          position: 'right',
          labels: {
            usePointStyle: true,
            boxWidth: 8,
            font: { size: 10, weight: '500' },
            color: '#495057'
          }
        },
        tooltip: {
          backgroundColor: 'rgba(33, 37, 41, 0.95)',
          padding: 10,
          titleFont: { size: 11, weight: 'bold' },
          bodyFont: { size: 11 },
          callbacks: {
            label: (context: any) => {
              const value = context.raw;
              const formattedVal = this.formatCurrency(value);
              const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
              const pct = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
              return ` ${context.label}: ${formattedVal} (${pct})`;
            }
          }
        },
        datalabels: {
          display: false
        }
      },
      responsive: true,
      maintainAspectRatio: false
    };

    // Options for the custom split instruments donut chart
    this.instrumentosChartOptions = {
      cutout: '70%',
      onHover: (event: any, elements: any[]) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements?.length ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: 'rgba(33, 37, 41, 0.95)',
          padding: 10,
          titleFont: { size: 11, weight: 'bold' },
          bodyFont: { size: 11 },
          callbacks: {
            label: (context: any) => {
              const value = context.raw;
              const formattedVal = this.formatCurrency(value);
              const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
              const pct = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
              return ` ${context.label}: ${formattedVal} (${pct})`;
            },
            afterLabel: () => ' (Clic para ver inversiones)'
          }
        },
        datalabels: {
          display: false
        }
      },
      responsive: true,
      maintainAspectRatio: false
    };

    // Options for the custom split emisores donut chart
    this.emisoresChartOptions = {
      cutout: '70%',
      onHover: (event: any, elements: any[]) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements?.length ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: 'rgba(33, 37, 41, 0.95)',
          padding: 10,
          titleFont: { size: 11, weight: 'bold' },
          bodyFont: { size: 11 },
          callbacks: {
            label: (context: any) => {
              const value = context.raw;
              const formattedVal = this.formatCurrency(value);
              const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
              const pct = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '0%';
              return ` ${context.label}: ${formattedVal} (${pct})`;
            },
            afterLabel: () => ' (Clic para ver inversiones)'
          }
        },
        datalabels: {
          display: false
        }
      },
      responsive: true,
      maintainAspectRatio: false
    };

    // Options for vertical bar charts
    this.barChartOptions = {
      onHover: (event: any, elements: any[]) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements?.length ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(33, 37, 41, 0.95)',
          padding: 10,
          callbacks: {
            label: (context: any) => {
              const amount = Number(context.raw || 0);
              const ds = context.dataset || {};
              const count = Array.isArray(ds._counts) ? ds._counts[context.dataIndex] : null;
              const invText = count != null ? ` • ${count} ${count === 1 ? 'inversión' : 'inversiones'}` : '';
              return ` Monto: ${this.formatCurrency(amount)}${invText}`;
            },
            afterLabel: () => ' (Clic para ver inversiones)'
          }
        },
        datalabels: {
          display: false
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: '#6c757d', font: { size: 10, weight: '600' } }
        },
        y: {
          grid: { color: '#f1f3f5' },
          ticks: {
            color: '#6c757d',
            font: { size: 10 },
            callback: (val: any) => {
              if (val >= 1000000) return '$' + (val / 1000000).toFixed(1) + 'M';
              if (val >= 1000) return '$' + (val / 1000).toFixed(0) + 'k';
              return '$' + val;
            }
          }
        }
      },
      responsive: true,
      maintainAspectRatio: false
    };

    // Options for horizontal bar charts (tasas de rendimiento y tasas de interés)
    this.horizontalBarChartOptions = {
      indexAxis: 'y',
      onHover: (event: any, elements: any[]) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements?.length ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(33, 37, 41, 0.95)',
          padding: 10,
          callbacks: {
            label: (context: any) => {
              const amount = Number(context.raw || 0);
              const ds = context.dataset || {};
              const total = Number(ds._total || 0);
              const count = Array.isArray(ds._counts) ? ds._counts[context.dataIndex] : null;
              const pct = total > 0 ? ((amount / total) * 100).toFixed(1) : '0.0';
              const invText = count != null ? ` • ${count} ${count === 1 ? 'inversión' : 'inversiones'}` : '';
              return ` Monto: ${this.formatCurrency(amount)} (${pct}%)${invText}`;
            },
            afterLabel: () => ' (Clic para ver inversiones)'
          }
        },
        datalabels: {
          display: false
        }
      },
      scales: {
        x: {
          grid: { color: '#f1f3f5' },
          ticks: {
            color: '#6c757d',
            font: { size: 9 },
            callback: (val: any) => {
              if (val >= 1000) return '$' + (val / 1000).toFixed(0) + 'k';
              return '$' + val;
            }
          }
        },
        y: {
          grid: { display: false },
          ticks: {
            color: '#495057',
            font: { size: 10, weight: '600' },
            autoSkip: false
          }
        }
      },
      responsive: true,
      maintainAspectRatio: false
    };
  }

  // Formatting helpers
  formatCurrency(value: number | null | undefined): string {
    if (value === null || value === undefined || isNaN(value)) return '$0.00';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  }

  formatPercentage(value: number | null | undefined): string {
    if (value === null || value === undefined || isNaN(value)) return '0.00%';
    return value.toFixed(2) + '%';
  }

  onBarChartSelect(event: any, chartData: any, categoria: string, prefijoCriterio: string): void {
    const idx = event?.element?.index;
    const dsIdx = event?.element?.datasetIndex ?? 0;
    if (idx === undefined || idx === null || !chartData?.datasets?.[dsIdx]) {
      return;
    }

    const label = chartData.labels?.[idx] ?? '';
    const items: Inversion[] = chartData.datasets[dsIdx]._items?.[idx] || [];
    if (items.length === 0) {
      return;
    }

    this.detalleBarraTitulo = `${categoria} — ${prefijoCriterio} ${label}`;
    this.detalleBarraSubtitulo = `${items.length} ${items.length === 1 ? 'inversión cumple' : 'inversiones cumplen'} esta condición`;
    this.detalleBarraInversiones = [...items].sort(
      (a, b) => Number(b.capital_invertido || 0) - Number(a.capital_invertido || 0)
    );
    this.detalleBarraTotalNominal = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.valor_nominal || 0), 0
    );
    this.detalleBarraTotalCapital = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.capital_invertido || 0), 0
    );
    this.displayDetalleBarraDialog = true;
    this.cdr.detectChanges();
  }

  onInstrumentoDonutSelect(event: any): void {
    const idx = event?.element?.index;
    if (idx === undefined || idx === null || !this.instrumentosChartData?.labels?.[idx]) {
      return;
    }
    const label = this.instrumentosChartData.labels[idx];
    this.abrirDetallePorTipoInstrumento(label);
  }

  onEmisorDonutSelect(event: any): void {
    const idx = event?.element?.index;
    const dsIdx = event?.element?.datasetIndex ?? 0;
    if (idx === undefined || idx === null || !this.emisoresChartData?.labels?.[idx]) {
      return;
    }
    const label = this.emisoresChartData.labels[idx];
    const items: Inversion[] = this.emisoresChartData?.datasets?.[dsIdx]?._items?.[idx] || [];
    this.abrirDetallePorEmisor(label, items);
  }

  onDonutChartSelect(event: any, chartData: any, categoria: string): void {
    const idx = event?.element?.index;
    const dsIdx = event?.element?.datasetIndex ?? 0;
    if (idx === undefined || idx === null || !chartData?.labels?.[idx]) {
      return;
    }
    const label = chartData.labels[idx];
    const items: Inversion[] = chartData?.datasets?.[dsIdx]?._items?.[idx] || [];
    this.abrirDetallePorGrupo(categoria, label, items);
  }

  abrirDetallePorGrupo(categoria: string, etiqueta: string, items: Inversion[]): void {
    const list = items || [];
    this.detalleBarraTitulo = `${categoria} — ${etiqueta}`;
    this.detalleBarraSubtitulo = `${list.length} ${list.length === 1 ? 'inversión asociada' : 'inversiones asociadas'}`;
    this.detalleBarraInversiones = [...list].sort(
      (a, b) => Number(b.capital_invertido || 0) - Number(a.capital_invertido || 0)
    );
    this.detalleBarraTotalNominal = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.valor_nominal || 0), 0
    );
    this.detalleBarraTotalCapital = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.capital_invertido || 0), 0
    );
    this.displayDetalleBarraDialog = true;
    this.cdr.detectChanges();
  }

  abrirDetallePorEmisor(emisorLabel: string, itemsPreagrupados?: Inversion[]): void {
    if (!emisorLabel) return;
    const items = itemsPreagrupados && itemsPreagrupados.length > 0
      ? itemsPreagrupados
      : this.filteredInversiones.filter(inv => (inv.instrumento?.emisor?.nombre || 'DESCONOCIDO') === emisorLabel);

    this.detalleBarraTitulo = `Capital Invertido por Empresa — ${emisorLabel}`;
    this.detalleBarraSubtitulo = `${items.length} ${items.length === 1 ? 'inversión asociada' : 'inversiones asociadas'}`;
    this.detalleBarraInversiones = [...items].sort(
      (a, b) => Number(b.capital_invertido || 0) - Number(a.capital_invertido || 0)
    );
    this.detalleBarraTotalNominal = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.valor_nominal || 0), 0
    );
    this.detalleBarraTotalCapital = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.capital_invertido || 0), 0
    );
    this.displayDetalleBarraDialog = true;
    this.cdr.detectChanges();
  }

  abrirDetallePorTipoInstrumento(categoriaLabel: string): void {
    if (!categoriaLabel) return;
    const norm = categoriaLabel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    let items: Inversion[] = [];
    if (norm.includes('bono')) {
      items = this.filteredInversiones.filter(inv => this.isBonoInversion(inv));
    } else if (norm.includes('papel')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 3);
    } else if (norm.includes('obligacion')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 5);
    } else if (norm.includes('sin inter') || norm.includes('sin pago inter')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 203);
    } else if (norm.includes('pago inter') || norm.includes('con pago inter')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 73);
    } else if (norm.includes('titulariz')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 75);
    } else if (norm.includes('nota') && norm.includes('cr')) {
      items = this.filteredInversiones.filter(inv => this.getTipoInversionId(inv) === 91);
    } else {
      items = this.filteredInversiones.filter(inv =>
        (inv.instrumento?.tipoInversion?.nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(norm)
      );
    }

    this.detalleBarraTitulo = `Composición de Instrumentos — ${categoriaLabel}`;
    this.detalleBarraSubtitulo = `${items.length} ${items.length === 1 ? 'inversión asociada' : 'inversiones asociadas'}`;
    this.detalleBarraInversiones = [...items].sort(
      (a, b) => Number(b.capital_invertido || 0) - Number(a.capital_invertido || 0)
    );
    this.detalleBarraTotalNominal = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.valor_nominal || 0), 0
    );
    this.detalleBarraTotalCapital = this.detalleBarraInversiones.reduce(
      (sum, inv) => sum + Number(inv.capital_invertido || 0), 0
    );
    this.displayDetalleBarraDialog = true;
    this.cdr.detectChanges();
  }

  getPropietarioNombre(inv: Inversion): string {
    if (!inv.propietario) return '-';
    return `${inv.propietario.nombres || ''} ${inv.propietario.apellidos || ''}`.trim() || '-';
  }

  getTasaDisplay(inv: Inversion): string {
    if (this.getTipoInversionId(inv) === 203) return '-';
    const val = Number(inv.tasa_interes ?? inv.instrumento?.tasa_referencial ?? 0);
    return val > 0 ? this.formatRateLabel(this.normalizeRate(val)) : '-';
  }

  getRendimientoDisplay(inv: Inversion): string {
    if (this.getTipoInversionId(inv) === 203) return '-';
    const val = Number(inv.rendimiento_nominal || inv.tasa_interes || 0);
    return val > 0 ? this.formatRateLabel(this.normalizeRate(val)) : '-';
  }

  formatDateShort(dateStr: string | null | undefined): string {
    if (!dateStr) return '-';
    return String(dateStr).substring(0, 10);
  }

  get filteredEmisoresRanking(): any[] {
    if (!this.emisorSearchQuery) {
      return this.emisoresRankingList;
    }
    const query = this.emisorSearchQuery.toLowerCase().trim();
    return this.emisoresRankingList.filter(item => 
      item.label.toLowerCase().includes(query)
    );
  }

  get filteredPropietariosTiposRanking(): any[] {
    if (!this.propietarioTipoSearchQuery) {
      return this.propietariosTiposRankingList;
    }
    const query = this.propietarioTipoSearchQuery.toLowerCase().trim();
    return this.propietariosTiposRankingList.filter(item => 
      item.label.toLowerCase().includes(query)
    );
  }
}
