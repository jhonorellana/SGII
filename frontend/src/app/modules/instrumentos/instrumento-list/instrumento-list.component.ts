import { Component, OnInit, AfterViewInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TableModule, Table } from 'primeng/table';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { CalendarModule } from 'primeng/calendar';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { TagModule } from 'primeng/tag';
import { ConfirmationService, MessageService } from 'primeng/api';
import { FormsModule } from '@angular/forms';
import { InstrumentoService, Instrumento } from '../../../core/instrumento.service';
import { InversionService } from '../../../core/inversion.service';
import { AmortizacionService } from '../../../core/amortizacion.service';
import { CatalogoService } from '../../../core/catalogo.service';
import { EmisorService } from '../../../core/emisor.service';
import { ModalActionsComponent } from '../../../core/modal-actions';
import { PaginationService } from '../../../core/pagination.service';

@Component({
  selector: 'app-instrumento-list',
  standalone: true,
  imports: [
    CommonModule,
    TableModule,
    DialogModule,
    ButtonModule,
    InputTextModule,
    DropdownModule,
    CalendarModule,
    ToastModule,
    ConfirmDialogModule,
    TagModule,
    FormsModule,
    ModalActionsComponent
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './instrumento-list.component.html',
  styleUrls: ['./instrumento-list.component.css']
})
export class InstrumentoListComponent implements OnInit, AfterViewInit {
  instrumentos: Instrumento[] = [];
  emisores: any[] = [];
  tiposInversion: any[] = [];
  // Propiedades para Inversiones asociadas
  displayInversionesDialog: boolean = false;
  inversionesAsociadas: any[] = [];
  loadingInversiones: boolean = false;
  instrumentoSeleccionado: any = null;
  uniquePropietarios: string[] = [];

  // Propiedades para el Detalle de la Inversión
  displayDetalleInversionDialog: boolean = false;
  inversionSeleccionada: any = null;

  // Propiedades para Amortizaciones
  displayAmortizacionDialog: boolean = false;
  loadingAmortizacion: boolean = false;
  amortizaciones: any[] = [];
  
  totalRecibido = 0;
  capitalRecibido = 0;
  interesRecibido = 0;
  premioRecibido = 0;
  totalPorRecibir = 0;
  capitalPorRecibir = 0;
  interesPorRecibir = 0;
  premioPorRecibir = 0;
  totalCapitalGeneral = 0;
  totalInteresGeneral = 0;
  totalPremioGeneral = 0;
  totalGeneralTotal = 0;

  // Métricas comparativas de venta para la tabla de amortización
  ventaAsociada: any = null;
  capitalRecibidoVenta = 0;
  interesUtilidadRecibidaVenta = 0;
  totalRecibidoVenta = 0;
  diferenciaInteresVenta = 0;
  gananciaAnualVenta = 0;
  diasTranscurridosVenta = 0;

  currentUser: any = null;
  totalRecords: number = 0;

  displayDialog: boolean = false;
  isEdit: boolean = false;

  instrumento: Instrumento = {
    id_emisor: 0,
    id_tipo_inversion: 0,
    codigo_titulo: '',
    nombre: '',
    fecha_emision: '',
    fecha_vencimiento: '',
    calificacion_riesgo: '',
    activo: true
  };

  selectedInstrumentos: Instrumento[] = [];
  rowsPerPage: number = 10;

  @ViewChild('dt') table!: Table;

  cols: any[] = [
    { field: 'id_instrumento', header: 'ID' },
    { field: 'nombre', header: 'Nombre' },
    { field: 'emisor.nombre', header: 'Emisor' },
    { field: 'tipoInversion.nombre', header: 'Tipo Inversión' },
    { field: 'tasa_referencial', header: 'Tasa' },
    { field: 'total_invertido', header: 'Total Invertido' },
    { field: 'calificacion_riesgo', header: 'Calificación Riesgo' },
    { field: 'fecha_emision', header: 'Fecha Emisión' },
    { field: 'fecha_vencimiento', header: 'Fecha Vencimiento' },
    { field: 'activo', header: 'Estado' }
  ];

  constructor(
    private instrumentoService: InstrumentoService,
    private inversionService: InversionService,
    private amortizacionService: AmortizacionService,
    private emisorService: EmisorService,
    private catalogoService: CatalogoService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private paginationService: PaginationService
  ) {}

  ngOnInit(): void {
    this.rowsPerPage = this.paginationService.getRowsPerPage('instrumentos', 10);
    this.loadInstrumentos();
    this.loadEmisores();
    this.loadTiposInversion();
  }

  ngAfterViewInit(): void {
    // Filtrar por activos por defecto después de que la tabla se inicialice
    setTimeout(() => {
      if (this.table) {
        this.table.filter(true, 'activo', 'equals');
      }
    }, 100);
  }

  loadInstrumentos(): void {
    this.instrumentoService.getAll().subscribe({
      next: (data) => {
        this.instrumentos = Array.isArray(data) ? data : (data as any).data || [];
        this.totalRecords = this.instrumentos.length;
      },
      error: (error) => {
        this.instrumentos = [];
        this.totalRecords = 0;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Error al cargar instrumentos' });
      }
    });
  }

  loadEmisores(): void {
    this.emisorService.getEmisores().subscribe({
      next: (data: any) => {
        const emisoresArray = Array.isArray(data) ? data : (data as any).data || [];
        this.emisores = emisoresArray.filter((e: any) => e.activo === true || e.activo === 1);
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Error al cargar emisores' });
      }
    });
  }

  loadTiposInversion(): void {
    this.catalogoService.getValoresByCatalogo(1).subscribe({
      next: (data: any) => {
        const tiposArray = Array.isArray(data) ? data : (data as any).data || [];
        this.tiposInversion = tiposArray.filter((t: any) => t.activo === true || t.activo === 1);
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Error al cargar tipos de inversión' });
      }
    });
  }

  onGlobalFilter(table: Table, event: Event) {
    if (!event || !event.target) return;
    const value = (event.target as HTMLInputElement).value;
    table.filterGlobal(value, 'contains');
  }

  // --- MÉTODOS PARA INVERSIONES ASOCIADAS ---
  
  verDetalleInversion(inv: any): void {
    this.inversionSeleccionada = inv;
    this.displayDetalleInversionDialog = true;
  }

  viewInversiones(instrumento: Instrumento): void {
    this.instrumentoSeleccionado = instrumento;
    this.displayInversionesDialog = true;
    this.loadingInversiones = true;
    this.inversionesAsociadas = [];

    this.inversionService.getAll({ id_instrumento: instrumento.id_instrumento, incluir_notas_credito: true }).subscribe({
      next: (data) => {
        this.inversionesAsociadas = data;
        this.uniquePropietarios = Array.from(new Set(data.map((i: any) => i.propietario?.nombres))).filter(Boolean) as string[];
        this.loadingInversiones = false;
      },
      error: (err) => {
        this.loadingInversiones = false;
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Error al cargar inversiones asociadas' });
      }
    });
  }

  // --- MÉTODOS PARA AMORTIZACIONES ---
  viewAmortizacion(inversion: any): void {
    this.inversionSeleccionada = inversion;
    this.loadingAmortizacion = true;
    this.displayAmortizacionDialog = true;
    this.amortizaciones = [];
    this.resetMetricasAmortizacion();

    this.amortizacionService.getByInversion(inversion.id_inversion).subscribe({
      next: (data) => {
        this.loadingAmortizacion = false;
        this.amortizaciones = data || [];
        this.calcularMetricasAmortizacion();
      },
      error: (error) => {
        this.loadingAmortizacion = false;
        console.error('Error al cargar amortizaciones:', error);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudo cargar la tabla de amortización'
        });
      }
    });
  }

  getEstadoAmortizacionNombre(amortizacion: any): string {
    if (!amortizacion) return '-';
    if (amortizacion.estado_amortizacion?.nombre) {
      return amortizacion.estado_amortizacion.nombre;
    }
    if (amortizacion.estadoAmortizacion?.nombre) {
      return amortizacion.estadoAmortizacion.nombre;
    }
    
    const idEstado = Number(amortizacion.id_estado_amortizacion);
    switch (idEstado) {
      case 135: return 'Pagada';
      case 134: return 'Pendiente de pago';
      case 136: return 'Morosa';
      case 137: return 'Anulada';
      case 227: return 'Venta Anticipada';
      case 200: return 'AnuladaVentParcial';
      default: return amortizacion.activo ? 'Pagada' : 'Pendiente de pago';
    }
  }

  getEstadoAmortizacionBadgeClass(amortizacion: any): string {
    const idEstado = Number(amortizacion?.id_estado_amortizacion);
    const nombre = this.getEstadoAmortizacionNombre(amortizacion).toLowerCase();

    if (idEstado === 135 || nombre.includes('pagad') || nombre.includes('cobrad')) {
      return 'bg-success text-white';
    }
    if (idEstado === 134 || nombre.includes('pendiente')) {
      return 'bg-warning text-dark';
    }
    if (idEstado === 136 || nombre.includes('moros')) {
      return 'bg-danger text-white';
    }
    if (idEstado === 227 || nombre.includes('venta')) {
      return 'bg-info text-white';
    }
    if (idEstado === 137 || idEstado === 200 || nombre.includes('anulad')) {
      return 'bg-secondary text-white';
    }
    return 'bg-secondary text-white';
  }

  isCuotaCobrada(amortizacion: any): boolean {
    if (!amortizacion) return false;
    const idEstado = Number(amortizacion.id_estado_amortizacion);
    if (idEstado === 135) return true;
    const nombre = this.getEstadoAmortizacionNombre(amortizacion).toLowerCase();
    if (nombre.includes('pagad') || nombre.includes('cobrad')) return true;
    return false;
  }

  getInteresMasPremio(amortizacion: any): number {
    if (!amortizacion) return 0;
    const interes = Number(amortizacion.interes) || 0;
    const premio = Number(amortizacion.descuento || amortizacion.premio) || 0;
    return interes + premio;
  }

  resetMetricasAmortizacion(): void {
    this.capitalRecibido = 0;
    this.interesRecibido = 0;
    this.premioRecibido = 0;
    this.totalRecibido = 0;
    this.capitalPorRecibir = 0;
    this.interesPorRecibir = 0;
    this.premioPorRecibir = 0;
    this.totalPorRecibir = 0;
    this.totalCapitalGeneral = 0;
    this.totalInteresGeneral = 0;
    this.totalPremioGeneral = 0;
    this.totalGeneralTotal = 0;
  }

  isInversionVendida(inv: any): boolean {
    if (!inv) return false;
    if (inv.fecha_venta) return true;
    const codigoEstado = inv.estado_inversion?.codigo || inv.estadoInversion?.codigo;
    if (inv.id_estado_inversion === 130 || codigoEstado === 'VENDIDA_TOTAL') return true;
    if (inv.ventas && inv.ventas.length > 0) return true;
    if (this.amortizaciones && this.amortizaciones.some(a => Number(a.id_estado_amortizacion) === 227)) return true;
    return false;
  }

  calcularComparativaVenta(): void {
    const inv = this.inversionSeleccionada;
    if (!inv || !this.isInversionVendida(inv)) {
      this.ventaAsociada = null;
      return;
    }

    let venta = null;
    if (inv.ventas && inv.ventas.length > 0) {
      venta = inv.ventas[0];
    }

    this.ventaAsociada = venta;

    // Capital invertido / recuperado
    const capInv = Number(inv.capital_invertido) || 0;
    this.capitalRecibidoVenta = capInv;

    // Interés/Utilidad real recibida (utilidad neta de la venta + cuotas cobradas previamente si existieron)
    const utilidadVenta = venta ? Number(venta.utilidad_con_comision ?? venta.ganancia_perdida ?? 0) : 0;
    const interesCobradoPrevio = this.interesRecibido || 0;
    this.interesUtilidadRecibidaVenta = utilidadVenta + interesCobradoPrevio;

    // Total recibido en caja (monto venta con comisión + cuotas previas cobradas)
    const valorVenta = venta ? Number(venta.valor_venta_con_comision ?? venta.valor_recibido ?? 0) : (capInv + utilidadVenta);
    const cuotasCobradasTotal = this.totalRecibido || 0;
    this.totalRecibidoVenta = valorVenta + cuotasCobradasTotal;

    // Diferencia entre lo que realmente se recibió de intereses vs lo que se esperaba al vencimiento
    this.diferenciaInteresVenta = this.interesUtilidadRecibidaVenta - this.totalInteresGeneral;

    // Métricas anualizadas de la venta
    this.gananciaAnualVenta = venta ? Number(venta.ganancia_anual ?? 0) : 0;
    this.diasTranscurridosVenta = venta ? Number(venta.dias_transcurridos ?? 0) : 0;
  }

  calcularMetricasAmortizacion(): void {
    this.resetMetricasAmortizacion();
    if (!this.amortizaciones || this.amortizaciones.length === 0) return;

    this.amortizaciones.forEach(a => {
      const cap = Number(a.capital) || 0;
      const int = Number(a.interes) || 0;
      const pre = Number(a.descuento || a.premio) || 0;
      const tot = Number(a.total) || (cap + int + pre);
      const idEstado = Number(a.id_estado_amortizacion);

      if (this.isCuotaCobrada(a)) {
        this.capitalRecibido += cap;
        this.interesRecibido += int;
        this.premioRecibido += pre;
        this.totalRecibido += tot;
      } else if (idEstado !== 227 && idEstado !== 200 && idEstado !== 137) {
        this.capitalPorRecibir += cap;
        this.interesPorRecibir += int;
        this.premioPorRecibir += pre;
        this.totalPorRecibir += tot;
      }

      // Totales generales de la tabla (esperado al vencimiento)
      this.totalCapitalGeneral += cap;
      this.totalInteresGeneral += int;
      this.totalPremioGeneral += pre;
      this.totalGeneralTotal += tot;
    });

    this.calcularComparativaVenta();
  }

  formatPercentage(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '' || value === '-') return '-';
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return '-';
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num / 100);
  }

  formatTasa(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '' || value === '-') return '-';
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return '-';
    return num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3
    }) + '%';
  }

  // --- HELPER METHODS ---
  formatCurrency(value: number | string | undefined | null): string {
    if (value === undefined || value === null || value === '') return '$0.00';
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return '$0.00';
    return '$' + this.formatNumber(num);
  }

  formatNumber(value: number | string | undefined | null): string {
    if (value === undefined || value === null || value === '') return '0.00';
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  getTotalValorNominal(dt: any): number {
    const data = dt?.filteredValue || this.inversionesAsociadas || [];
    return data.reduce((acc: number, inv: any) => acc + (parseFloat(inv.valor_nominal) || 0), 0);
  }

  getTotalCapitalInvertido(dt: any): number {
    const data = dt?.filteredValue || this.inversionesAsociadas || [];
    return data.reduce((acc: number, inv: any) => acc + (parseFloat(inv.capital_invertido) || 0), 0);
  }

  getTotalRendimientoPonderado(dt: any): string {
    const data = dt?.filteredValue || this.inversionesAsociadas || [];
    let totalCapital = 0;
    let sumProd = 0;
    for (const inv of data) {
      const cap = parseFloat(inv.capital_invertido) || 0;
      const rend = parseFloat(inv.rendimiento_nominal ?? inv.tasa_interes) || 0;
      if (cap > 0 && rend > 0) {
        totalCapital += cap;
        sumProd += cap * rend;
      }
    }
    if (totalCapital <= 0) return '-';
    return (sumProd / totalCapital).toFixed(2) + '%';
  }

  hideDialog(): void {
    this.displayDialog = false;
    this.instrumento = {
      id_emisor: 0,
      id_tipo_inversion: 0,
      codigo_titulo: '',
      nombre: '',
      fecha_emision: '',
      fecha_vencimiento: '',
      calificacion_riesgo: '',
      activo: true
    };
  }

  openNew(): void {
    this.isEdit = false;
    this.instrumento = {
      id_emisor: 0,
      id_tipo_inversion: 0,
      codigo_titulo: '',
      nombre: '',
      fecha_emision: '',
      fecha_vencimiento: '',
      calificacion_riesgo: '',
      activo: true
    };
    this.displayDialog = true;
  }

  openEdit(instrumento: Instrumento): void {
    this.isEdit = true;
    this.instrumento = { ...instrumento };
    // Formatear fechas a YYYY-MM-DD
    if (this.instrumento.fecha_emision) {
      this.instrumento.fecha_emision = this.formatDate(this.instrumento.fecha_emision);
    }
    if (this.instrumento.fecha_vencimiento) {
      this.instrumento.fecha_vencimiento = this.formatDate(this.instrumento.fecha_vencimiento);
    }
    this.displayDialog = true;
  }

  onDateFilter(event: any, field: string): void {
    const value = (event.target as any).value as string;
    if (value) {
      this.table.filter(value, field, 'contains');
    } else {
      this.table.filter('', field, 'contains');
    }
  }

  onActivoFilterChange(value: string): void {
    if (value === '') {
      this.table.filter('', 'activo', 'equals');
    } else if (value === 'true') {
      this.table.filter(true, 'activo', 'equals');
    } else {
      this.table.filter(false, 'activo', 'equals');
    }
  }

  save(): void {
    if (this.instrumento.fecha_emision && this.instrumento.fecha_vencimiento) {
      if (this.instrumento.fecha_vencimiento < this.instrumento.fecha_emision) {
        this.messageService.add({
          severity: 'error',
          summary: 'Validación',
          detail: 'La fecha de vencimiento debe ser posterior o igual a la fecha de emisión.'
        });
        return;
      }
    }

    if (this.isEdit && this.instrumento.id_instrumento) {
      this.instrumentoService.update(this.instrumento.id_instrumento, this.instrumento).subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Éxito', detail: 'Instrumento actualizado' });
          this.displayDialog = false;
          this.loadInstrumentos();
        },
        error: (error) => {
          let errorDetail = 'Error al actualizar instrumento';
          if (error.error?.errors) {
            const messages = Object.values(error.error.errors).flat();
            errorDetail = messages.join('. ');
          } else if (error.error?.message) {
            errorDetail = error.error.message;
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail: errorDetail });
        }
      });
    } else {
      this.instrumentoService.create(this.instrumento).subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Éxito', detail: 'Instrumento creado' });
          this.displayDialog = false;
          this.loadInstrumentos();
        },
        error: (error) => {
          let errorDetail = 'Error al crear instrumento';
          if (error.error?.errors) {
            const messages = Object.values(error.error.errors).flat();
            errorDetail = messages.join('. ');
          } else if (error.error?.message) {
            errorDetail = error.error.message;
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail: errorDetail });
        }
      });
    }
  }

  delete(instrumento: Instrumento): void {
    this.confirmationService.confirm({
      message: `¿Está seguro de desactivar el instrumento ${instrumento.nombre}?`,
      header: 'Confirmar',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (instrumento.id_instrumento) {
          this.instrumentoService.delete(instrumento.id_instrumento).subscribe({
            next: () => {
              this.messageService.add({ severity: 'success', summary: 'Éxito', detail: 'Instrumento desactivado' });
              this.loadInstrumentos();
            },
            error: (error) => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Error al desactivar instrumento' });
            }
          });
        }
      }
    });
  }

  formatDate(date: string): string {
    if (!date) return '';
    const d = new Date(date);
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  onFilter(event: any): void {
    // Actualizar totalRecords cuando se filtra la tabla
    if (event.filteredValue) {
      this.totalRecords = event.filteredValue.length;
    } else {
      this.totalRecords = this.instrumentos.length;
    }
  }

  onPageChange(event: any): void {
    this.rowsPerPage = event.rows;
    this.paginationService.setRowsPerPage('instrumentos', this.rowsPerPage);
  }

  exportToExcel(): void {
    const data = this.instrumentos.map(i => ({
      'ID': i.id_instrumento,
      'Nombre': i.nombre,
      'Emisor': i.emisor?.nombre || '',
      'Tipo Inversión': i.tipoInversion?.nombre || '',
      'Tasa': i.tasa_referencial != null ? this.formatTasa(i.tasa_referencial) : '',
      'Total Invertido': i.total_invertido ? '$' + Number(i.total_invertido).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '$0.00',
      'Calificación Riesgo': i.calificacion_riesgo || '',
      'Fecha Emisión': this.formatDate(i.fecha_emision),
      'Fecha Vencimiento': this.formatDate(i.fecha_vencimiento),
      'Estado': i.activo ? 'Activo' : 'Inactivo'
    }));

    const csv = this.convertToCSV(data);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'instrumentos.csv';
    link.click();
  }

  exportToPDF(): void {
    const data = this.instrumentos.map(i => ({
      'ID': i.id_instrumento,
      'Nombre': i.nombre,
      'Emisor': i.emisor?.nombre || '',
      'Tipo Inversión': i.tipoInversion?.nombre || '',
      'Tasa': i.tasa_referencial != null ? this.formatTasa(i.tasa_referencial) : '',
      'Total Invertido': i.total_invertido ? '$' + Number(i.total_invertido).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '$0.00',
      'Calificación Riesgo': i.calificacion_riesgo || '',
      'Fecha Emisión': this.formatDate(i.fecha_emision),
      'Fecha Vencimiento': this.formatDate(i.fecha_vencimiento),
      'Estado': i.activo ? 'Activo' : 'Inactivo'
    }));

    let content = '<table style="width:100%; border-collapse: collapse;">';
    content += '<thead><tr style="background-color: #4a8c62; color: white;">';
    Object.keys(data[0] || {}).forEach(key => {
      content += `<th style="border: 1px solid #ddd; padding: 8px;">${key}</th>`;
    });
    content += '</tr></thead><tbody>';

    data.forEach(row => {
      content += '<tr>';
      Object.values(row).forEach(value => {
        content += `<td style="border: 1px solid #ddd; padding: 8px;">${value}</td>`;
      });
      content += '</tr>';
    });
    content += '</tbody></table>';

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(`
        <html>
        <head><title>Instrumentos</title></head>
        <body>${content}</body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
    }
  }

  convertToCSV(data: any[]): string {
    const headers = Object.keys(data[0] || {});
    const csvContent = [
      headers.join(','),
      ...data.map(row => headers.map(header => `"${row[header]}"`).join(','))
    ].join('\n');
    return csvContent;
  }
}
