import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TableModule, Table } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { DropdownModule } from 'primeng/dropdown';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { CalendarModule } from 'primeng/calendar';
import { TooltipModule } from 'primeng/tooltip';
import { AutoCompleteModule } from 'primeng/autocomplete';
import { AccordionModule } from 'primeng/accordion';
import { ConfirmationService, MessageService } from 'primeng/api';
import { VentaInversionService, VentaInversion, RegistrarVentaRequest, ParsedVentaPdfData } from '../../../core/venta-inversion.service';
import { InversionService, Inversion } from '../../../core/inversion.service';
import { AmortizacionService } from '../../../core/amortizacion.service';
import { CatalogoService } from '../../../core/catalogo.service';
import { PaginationService } from '../../../core/pagination.service';
import { ModalActionsComponent } from '../../../core/modal-actions';

interface CatalogoValor {
  id_catalogo_valor: number;
  nombre: string;
  codigo: string;
}

@Component({
  selector: 'app-venta-inversion-list',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    TableModule,
    InputTextModule,
    DropdownModule,
    ButtonModule,
    TagModule,
    ToastModule,
    ConfirmDialogModule,
    DialogModule,
    CalendarModule,
    TooltipModule,
    AutoCompleteModule,
    AccordionModule,
    ModalActionsComponent
  ],
  templateUrl: './venta-inversion-list.component.html',
  styleUrl: './venta-inversion-list.component.css',
  providers: [ConfirmationService, MessageService]
})
export class VentaInversionListComponent implements OnInit {
  ventas: VentaInversion[] = [];
  inversiones: Inversion[] = [];
  posicionesVendibles: any[] = [];
  posicionesFiltradas: any[] = [];
  selectedPosicion: any = null;
  selectedInstrumentoInfo: any = null;
  selectedPropietarioInfo: any = null;
  inversionesAsociadas: any[] = [];
  resumenInversiones: any = null;
  selectedInversion: any = null;
  pendingInversionId: number | null = null;
  inversionesAccordionOpen: boolean = false;
  tiposVenta: CatalogoValor[] = [];
  loading = false;
  error = '';
  @ViewChild('dt') dt: Table | undefined;
  totalRecords: number = 0;

  // Selector de posición
  displaySelectorPosicion: boolean = false;
  posicionSeleccionada: any = null;
  loadingPosiciones: boolean = false;
  filtroGlobalPosicion: string = '';
  filtroPropietario: string = '';
  filtroTipoInversion: string = '';
  filtroEmisor: string = '';
  filtroVencimiento: string = '';
  propietariosUnicos: string[] = [];
  tiposInversionUnicos: string[] = [];
  emisoresUnicos: string[] = [];

  // Pagination
  rowsPerPage: number = 10;

  // Modal properties
  displayDialog: boolean = false;
  displayDetailDialog: boolean = false;
  isEdit: boolean = false;
  ventaId: number | null = null;
  ventaForm: FormGroup;
  formLoading: boolean = false;
  formError: string = '';
  selectedVenta: VentaInversion | null = null;
  private isCalculating = false;

  // Importación desde PDF de Venta
  @ViewChild('ventaPdfInput') ventaPdfInput: ElementRef<HTMLInputElement> | undefined;
  pdfParsing: boolean = false;
  pdfDragOver: boolean = false;
  pdfImportError: string = '';
  pdfParsedData: ParsedVentaPdfData | null = null;
  pdfWarnings: string[] = [];
  pdfPosicionAutoSeleccionada: boolean = false;

  // Detalle de Inversión (Read-Only)
  displayDetalleInversionDialog: boolean = false;
  inversionSeleccionada: any = null;
  loadingInversionDetalle: boolean = false;

  // Amortizaciones de la Inversión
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

  constructor(
    private ventaService: VentaInversionService,
    private inversionService: InversionService,
    private amortizacionService: AmortizacionService,
    private catalogoService: CatalogoService,
    private fb: FormBuilder,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private paginationService: PaginationService,
    private router: Router
  ) {
    // Crear el formulario en el constructor para que siempre exista en el DOM
    this.ventaForm = this.createForm();
    this.setupFormSubscribers();
  }

  ngOnInit(): void {
    this.rowsPerPage = this.paginationService.getRowsPerPage('ventasInversion', 10);
    this.loadVentas();
    this.loadInversiones();
    this.loadPosicionesVendibles();
    this.loadTiposVenta();
  }

  createForm(): FormGroup {
    return this.fb.group({
      id_instrumento: [null, Validators.required],
      tipo_venta: ['TOTAL', Validators.required],
      porcentaje_vendido: [100, Validators.required],
      valor_nominal_vendido: [0, Validators.required],
      fecha_venta: [null, Validators.required],
      liquidacion_venta: ['', Validators.required],
      precio_venta: [null, Validators.required],
      precio_neto_venta: [null],
      interes_previo_venta: [0, Validators.required],
      valor_venta_sin_comision: [null],
      comision_operador: [0, Validators.required],
      comision_bolsa: [0, Validators.required],
      retenciones: [0, Validators.required],
      valor_venta_con_comision: [null],
      total_vendedor_neto: [null],
      observacion: ['']
    });
  }

  get f() {
    return this.ventaForm.controls;
  }

  loadVentas(): void {
    this.loading = true;
    this.error = '';

    this.ventaService.getAll({}).subscribe({
      next: (response) => {
        if (response.success && response.data) {
          // Filtrar ventas de Notas de Crédito (tipo 91)
          const ventasFiltradas = response.data.filter((venta: any) => {
            const idTipo = venta.instrumento?.id_tipo_inversion || venta.inversion?.instrumento?.id_tipo_inversion;
            return idTipo !== 91;
          });

          this.ventas = ventasFiltradas.map((venta: any) => {
            // Calcular valor_nominal sumando los detalles si existen
            let vNominal = venta.valor_nominal || venta.valorNominalTotal || 0;
            if ((!vNominal || vNominal === 0) && venta.detalles && venta.detalles.length > 0) {
              vNominal = venta.detalles.reduce((sum: number, d: any) => sum + Number(d.valor_nominal || 0), 0);
            }

            // Failsafe para garantizar métricas duales (Venta vs Total Return)
            let capVendido = Number(venta.valor_venta_con_comision || 0) - Number(venta.utilidad_con_comision || 0);
            if (capVendido <= 0 && venta.detalles && venta.detalles[0] && Number(venta.detalles[0].valor_compra) > 0) {
              capVendido = Number(venta.detalles[0].valor_compra);
            }
            if (capVendido <= 0 && venta.inversion && Number(venta.inversion.capital_invertido) > 0) {
              capVendido = Number(venta.inversion.capital_invertido);
            }

            const roiVentaCalculado = capVendido > 0 ? (Number(venta.utilidad_con_comision || 0) / capVendido) * 100 : Number(venta.roi || 0);
            const roiTotalCalculado = capVendido > 0 ? (Number(venta.rendimiento_total || 0) / capVendido) * 100 : Number(venta.roi || 0);
            const dias = Number(venta.dias_transcurridos || 0);

            const ganAnualVentaCalculada = dias > 0 ? (roiVentaCalculado * 365) / dias : 0;
            const ganAnualTotalCalculada = dias > 0 ? (roiTotalCalculado * 365) / dias : 0;
            
            return {
              ...venta,
              tipoVenta: venta.tipoVenta || venta.tipo_venta, valor_nominal: vNominal,
              roi_venta: venta.roi_venta != null ? Number(venta.roi_venta) : roiVentaCalculado,
              roi_total: venta.roi_total != null ? Number(venta.roi_total) : roiTotalCalculado,
              ganancia_anual_venta: venta.ganancia_anual_venta != null ? Number(venta.ganancia_anual_venta) : ganAnualVentaCalculada,
              ganancia_anual_total: venta.ganancia_anual_total != null ? Number(venta.ganancia_anual_total) : ganAnualTotalCalculada,
              inversionDisplay: this.formatInversionDisplay(venta),
              instrumentoDisplay: this.formatInstrumentoDisplay(venta)
            };
          });
          this.totalRecords = ventasFiltradas.length;
        } else {
          this.error = response.message || 'Error al cargar ventas';
        }
        this.loading = false;
      },
      error: (err) => {
        this.error = 'Error al cargar ventas';
        this.loading = false;
      }
    });
  }

  loadInversiones(): void {
    this.inversionService.getAll().subscribe({
      next: (inversiones: Inversion[]) => {
        this.inversiones = inversiones;
      },
      error: (err) => {
        console.error('Error al cargar inversiones:', err);
      }
    });
  }

  loadPosicionesVendibles(): void {
    this.ventaService.getPosicionesVendibles().subscribe({
      next: (response) => {
        if (response.success && response.data) {
          this.posicionesVendibles = response.data;
          this.posicionesFiltradas = [...response.data];
          this.extraerValoresUnicos();
        }
      },
      error: (err) => {
        console.error('Error al cargar posiciones vendibles:', err);
      }
    });
  }

  extraerValoresUnicos(): void {
    const propietarios = new Set<string>();
    const tiposInversion = new Set<string>();
    const emisores = new Set<string>();

    this.posicionesVendibles.forEach(pos => {
      if (pos.nombre_propietario) propietarios.add(pos.nombre_propietario);
      if (pos.nombre_tipo_inversion) tiposInversion.add(pos.nombre_tipo_inversion);
      if (pos.nombre_emisor) emisores.add(pos.nombre_emisor);
    });

    this.propietariosUnicos = Array.from(propietarios).sort();
    this.tiposInversionUnicos = Array.from(tiposInversion).sort();
    this.emisoresUnicos = Array.from(emisores).sort();
  }

  abrirSelectorPosicion(): void {
    this.displaySelectorPosicion = true;
    this.posicionSeleccionada = null;
    this.filtroGlobalPosicion = '';
    this.filtroPropietario = '';
    this.filtroTipoInversion = '';
    this.filtroEmisor = '';
    this.filtroVencimiento = '';
    this.filtrarPosiciones();
  }

  cerrarSelectorPosicion(): void {
    this.displaySelectorPosicion = false;
    this.posicionSeleccionada = null;
  }

  filtrarPosiciones(): void {
    this.posicionesFiltradas = this.posicionesVendibles.filter(posicion => {
      // Filtro global
      if (this.filtroGlobalPosicion) {
        const query = this.filtroGlobalPosicion.toLowerCase();
        const propietario = (posicion.nombre_propietario || '').toLowerCase();
        const idInstrumento = String(posicion.id_instrumento).toLowerCase();
        const nombreInstrumento = (posicion.nombre_instrumento || '').toLowerCase();
        const tipoInversion = (posicion.nombre_tipo_inversion || '').toLowerCase();
        const emisor = (posicion.nombre_emisor || '').toLowerCase();
        const fechaVencimiento = (posicion.fecha_vencimiento || '').toLowerCase();
        const liquidaciones = (posicion.liquidaciones || '').toLowerCase();

        if (!propietario.includes(query) &&
            !idInstrumento.includes(query) &&
            !nombreInstrumento.includes(query) &&
            !tipoInversion.includes(query) &&
            !emisor.includes(query) &&
            !fechaVencimiento.includes(query) &&
            !liquidaciones.includes(query)) {
          return false;
        }
      }

      // Filtro por propietario
      if (this.filtroPropietario && posicion.nombre_propietario !== this.filtroPropietario) {
        return false;
      }

      // Filtro por tipo de inversión
      if (this.filtroTipoInversion && posicion.nombre_tipo_inversion !== this.filtroTipoInversion) {
        return false;
      }

      // Filtro por emisor
      if (this.filtroEmisor && posicion.nombre_emisor !== this.filtroEmisor) {
        return false;
      }

      // Filtro por vencimiento
      if (this.filtroVencimiento) {
        const query = this.filtroVencimiento.toLowerCase();
        const vencimiento = this.formatDate(posicion.fecha_vencimiento).toLowerCase();
        if (!vencimiento.includes(query)) {
          return false;
        }
      }

      return true;
    });
  }

  limpiarFiltrosPosicion(): void {
    this.filtroGlobalPosicion = '';
    this.filtroPropietario = '';
    this.filtroTipoInversion = '';
    this.filtroEmisor = '';
    this.filtroVencimiento = '';
    this.filtrarPosiciones();
  }

  confirmarSeleccionPosicion(): void {
    if (this.posicionSeleccionada) {
      this.selectedPosicion = this.posicionSeleccionada;
      this.pdfPosicionAutoSeleccionada = false;
      this.ventaForm.patchValue({
        id_instrumento: this.posicionSeleccionada.id_instrumento
      });
      this.inversionesAccordionOpen = true;
      this.loadPosicionInfo(this.posicionSeleccionada.id_instrumento, this.posicionSeleccionada.id_propietario);
      this.cerrarSelectorPosicion();
      if (this.pdfParsedData) {
        this.evaluarAdvertenciasPdf();
      }
    }
  }

  formatPosicionLabel(posicion: any): string {
    if (!posicion) return '';
    return `${posicion.nombre_propietario} | ${posicion.id_instrumento} - ${posicion.nombre_instrumento} | Valor Nominal: ${this.formatCurrency(posicion.valor_nominal_total)}`;
  }

  onPosicionSelect(event: any): void {
    const posicion = event.value;
    if (posicion) {
      // Actualizar el formulario con el ID del instrumento seleccionado
      this.ventaForm.patchValue({
        id_instrumento: posicion.id_instrumento
      });
      // Abrir el acordeón automáticamente
      this.inversionesAccordionOpen = true;
      // Cargar información relacionada del instrumento y propietario
      this.loadPosicionInfo(posicion.id_instrumento, posicion.id_propietario);
    }
  }

  getSaldoCapitalInv(inv: any): number {
    if (inv && inv.saldo_capital !== undefined && inv.saldo_capital !== null) {
      return Number(inv.saldo_capital);
    }
    return Number(inv?.capital_invertido || 0);
  }

  getSaldoNominalInv(inv: any): number {
    if (inv && inv.saldo_nominal !== undefined && inv.saldo_nominal !== null) {
      return Number(inv.saldo_nominal);
    }
    const capInv = Number(inv?.capital_invertido || 0);
    const valNom = Number(inv?.valor_nominal || 0);
    const salCap = this.getSaldoCapitalInv(inv);
    if (capInv > 0) {
      return (salCap / capInv) * valNom;
    }
    return valNom;
  }

  loadPosicionInfo(idInstrumento: number, idPropietario: number): void {
    this.ventaService.getInfoPosicion(idInstrumento, idPropietario).subscribe({
      next: (response) => {
        if (response.success && response.data) {
          const data = response.data as any;
          this.selectedInstrumentoInfo = data.instrumento;
          this.selectedPropietarioInfo = data.propietario;
          this.inversionesAsociadas = data.inversiones || data.instrumento?.inversiones || [];
          this.resumenInversiones = data.resumen;
          console.log('Info posición:', response.data);

          // Preselect investment if editing or if there's only one
          if (this.pendingInversionId) {
            this.selectedInversion = this.inversionesAsociadas.find(inv => inv.id_inversion === this.pendingInversionId) || null;
            this.pendingInversionId = null;
          } else if (this.inversionesAsociadas.length === 1) {
            this.selectedInversion = this.inversionesAsociadas[0];
          } else {
            this.selectedInversion = null;
          }

          // Si existe un PDF de venta cargado, respetar su valor nominal exacto y ajustar TOTAL/PARCIAL
          if (this.pdfParsedData) {
            this.aplicarNominalPdfEnInversionActual();
          } else {
            const nominalTotal = this.selectedInversion ? this.getSaldoNominalInv(this.selectedInversion) : 0;

            // Trigger calculations after loading position info
            if (this.ventaForm.get('tipo_venta')?.value === 'TOTAL') {
              this.ventaForm.patchValue({
                porcentaje_vendido: 100,
                valor_nominal_vendido: nominalTotal
              }, { emitEvent: false });
            } else {
              const pct = this.ventaForm.get('porcentaje_vendido')?.value || 0;
              const nominalVendido = nominalTotal * (pct / 100);
              this.ventaForm.patchValue({
                valor_nominal_vendido: parseFloat(nominalVendido.toFixed(2))
              }, { emitEvent: false });
            }
            this.calculateFormValues();
          }
        }
      },
      error: (err) => {
        console.error('Error al cargar información de la posición:', err);
        this.selectedInstrumentoInfo = null;
        this.selectedPropietarioInfo = null;
        this.inversionesAsociadas = [];
        this.resumenInversiones = null;
        this.selectedInversion = null;
      }
    });
  }

  toggleInversionSelection(inv: any): void {
    if (this.selectedInversion && this.selectedInversion.id_inversion === inv.id_inversion) {
      this.selectedInversion = null;
    } else {
      this.selectedInversion = inv;
    }

    if (this.pdfParsedData) {
      this.aplicarNominalPdfEnInversionActual();
      return;
    }

    if (this.selectedInversion) {
      const nominalTotal = this.getSaldoNominalInv(this.selectedInversion);
      if (this.ventaForm.get('tipo_venta')?.value === 'TOTAL') {
        this.ventaForm.patchValue({
          porcentaje_vendido: 100,
          valor_nominal_vendido: nominalTotal
        });
      } else {
        const pct = this.ventaForm.get('porcentaje_vendido')?.value || 0;
        const nominalVendido = nominalTotal * (pct / 100);
        this.ventaForm.patchValue({
          valor_nominal_vendido: parseFloat(nominalVendido.toFixed(2))
        });
      }
    } else {
      this.ventaForm.patchValue({
        valor_nominal_vendido: 0,
        porcentaje_vendido: this.ventaForm.get('tipo_venta')?.value === 'TOTAL' ? 100 : 0
      });
    }

    this.calculateFormValues();
  }

  clearInstrumentoInfo(): void {
    this.selectedInstrumentoInfo = null;
    this.selectedPropietarioInfo = null;
    this.inversionesAsociadas = [];
    this.resumenInversiones = null;
  }

  getEstadoClass(codigo: string): string {
    switch (codigo) {
      case 'ACTIVA':
        return 'bg-success';
      case 'VENDIDA_TOTAL':
        return 'bg-danger';
      case 'VENCIDA':
        return 'bg-warning';
      case 'CANCELADA':
        return 'bg-secondary';
      default:
        return 'bg-info';
    }
  }

  getSumValorNominalOrig(): number {
    if (this.resumenInversiones && this.resumenInversiones.valor_nominal_acumulado !== undefined) {
      return Number(this.resumenInversiones.valor_nominal_acumulado);
    }
    return (this.inversionesAsociadas || []).reduce((acc, inv) => acc + Number(inv.valor_nominal || 0), 0);
  }

  getSumValorNominalDisp(): number {
    if (this.resumenInversiones && this.resumenInversiones.valor_nominal_disponible_acumulado !== undefined) {
      return Number(this.resumenInversiones.valor_nominal_disponible_acumulado);
    }
    return (this.inversionesAsociadas || []).reduce((acc, inv) => acc + this.getSaldoNominalInv(inv), 0);
  }

  getSumCapitalInvertidoOrig(): number {
    if (this.resumenInversiones && this.resumenInversiones.capital_invertido_acumulado !== undefined) {
      return Number(this.resumenInversiones.capital_invertido_acumulado);
    }
    return (this.inversionesAsociadas || []).reduce((acc, inv) => acc + Number(inv.capital_invertido || 0), 0);
  }

  getSumCapitalInvertidoDisp(): number {
    if (this.resumenInversiones && this.resumenInversiones.capital_invertido_disponible_acumulado !== undefined) {
      return Number(this.resumenInversiones.capital_invertido_disponible_acumulado);
    }
    return (this.inversionesAsociadas || []).reduce((acc, inv) => acc + this.getSaldoCapitalInv(inv), 0);
  }

  getAccordionHeader(): string {
    if (!this.resumenInversiones) {
      return 'Inversiones asociadas';
    }
    const cantidad = this.resumenInversiones.cantidad_inversiones || 0;
    return `Inversiones asociadas (${cantidad} inversiones)`;
  }

  loadTiposVenta(): void {
    // Comentado temporalmente - el método correcto debe verificarse en CatalogoService
    // this.catalogoService.getCatalogo('tipo_venta').subscribe({
    //   next: (response: any) => {
    //     if (response.success && response.data) {
    //       this.tiposVenta = response.data;
    //     }
    //   },
    //   error: (err: any) => {
    //     console.error('Error al cargar tipos de venta:', err);
    //   }
    // });
  }

  formatDate(date: Date | string | null): string {
    if (!date) return '';
    const d = typeof date === 'string' ? new Date(date) : date;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  getFechaCompraVenta(venta: VentaInversion | null | undefined): string {
    if (!venta) return '-';
    if (venta.fecha_compra) {
      return this.formatDate(venta.fecha_compra);
    }
    if (venta.inversion?.fecha_compra) {
      return this.formatDate(venta.inversion.fecha_compra);
    }
    if (venta.detalles && venta.detalles.length > 0) {
      const fechas = venta.detalles
        .map(d => d.inversion?.fecha_compra)
        .filter((f): f is string => !!f);
      const uniqueFechas = Array.from(new Set(fechas));
      if (uniqueFechas.length === 1) {
        return this.formatDate(uniqueFechas[0]);
      } else if (uniqueFechas.length > 1) {
        return 'Varios';
      }
    }
    return '-';
  }

  formatCurrency(value: number | null | undefined): string {
    if (value === null || value === undefined) return '$0.00';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(value);
  }

  formatPrecioVenta(value: number | null | undefined): string {
    if (value === null || value === undefined) return '0.00%';
    // El precio venta representa el porcentaje de negociación
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value / 100);
  }

  formatPrecio6Decimales(value: number | null | undefined): string {
    if (value === null || value === undefined) return '0.000000%';
    // El precio representa el porcentaje de negociación con 6 decimales
    return new Intl.NumberFormat('en-US', {
      style: 'percent',
      minimumFractionDigits: 6,
      maximumFractionDigits: 6
    }).format(value / 100);
  }

  formatInversionDisplay(venta: VentaInversion): string {
    if (!venta.inversion) {
      return `ID ${venta.id_inversion || 'N/A'}`;
    }
    const inversion = venta.inversion;
    const liquidacion = inversion.liquidacion || 'N/A';
    const instrumento = inversion.instrumento?.nombre || inversion.id_instrumento || 'N/A';
    return `ID ${venta.id_inversion} - Liquidación ${liquidacion} - ${instrumento}`;
  }

  formatInstrumentoDisplay(venta: VentaInversion): string {
    if (!venta.instrumento) {
      return `ID ${venta.id_instrumento || 'N/A'}`;
    }
    const instrumento = venta.instrumento;
    const id = venta.id_instrumento || 'N/A';
    const nombre = instrumento.nombre || instrumento.descripcion || 'N/A';
    const nombreCorto = nombre.length > 10 ? nombre.substring(10).trim() : nombre;
    return `${id} - ${nombreCorto}`;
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

  // Métodos para calcular totales de los detalles
  getTotalValorNominal(): number {
    if (!this.selectedVenta?.detalles || this.selectedVenta.detalles.length === 0) return 0;
    return this.selectedVenta.detalles.reduce((sum, d) => {
      const val = parseFloat(d.valor_nominal as any) || 0;
      return sum + val;
    }, 0);
  }

  getTotalValorCompra(): number {
    if (!this.selectedVenta?.detalles || this.selectedVenta.detalles.length === 0) return 0;
    return this.selectedVenta.detalles.reduce((sum, d) => {
      const val = parseFloat(d.valor_compra as any) || 0;
      return sum + val;
    }, 0);
  }

  /** IDs de las inversiones de compra asociadas a la venta seleccionada */
  getCompraIds(): string {
    const detalles = this.selectedVenta?.detalles || [];
    const ids = detalles.map((d: any) => d.id_inversion).filter((x: any) => !!x);
    if (ids.length === 0) {
      const idInv = (this.selectedVenta as any)?.id_inversion;
      return idInv ? String(idInv) : '-';
    }
    return Array.from(new Set(ids)).join(', ');
  }

  /** Lista numérica de IDs de inversión asociados a la venta seleccionada */
  getCompraIdsList(): number[] {
    const detalles = this.selectedVenta?.detalles || [];
    const ids = detalles
      .map((d: any) => Number(d.id_inversion))
      .filter((x: any) => !!x && !isNaN(x));
    if (ids.length === 0) {
      const idInv = Number((this.selectedVenta as any)?.id_inversion);
      return idInv && !isNaN(idInv) ? [idInv] : [];
    }
    return Array.from(new Set(ids));
  }

  /** Abre el diálogo con el detalle completo de una inversión */
  verDetalleInversion(idInversion: number | string): void {
    const id = Number(idInversion);
    if (!id) return;

    this.loadingInversionDetalle = true;
    this.inversionSeleccionada = null;
    this.displayDetalleInversionDialog = true;

    this.inversionService.getById(id).subscribe({
      next: (data: any) => {
        this.loadingInversionDetalle = false;
        this.inversionSeleccionada = data?.data || data;
      },
      error: (err) => {
        this.loadingInversionDetalle = false;
        console.error('Error al cargar detalle de inversión:', err);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudo obtener el detalle de la inversión'
        });
      }
    });
  }

  /** Abre el diálogo con la tabla de amortización de la inversión seleccionada */
  viewAmortizacion(inversion: any): void {
    if (!inversion?.id_inversion) return;
    this.loadingAmortizacion = true;
    this.displayAmortizacionDialog = true;
    this.amortizaciones = [];
    this.resetMetricasAmortizacion();

    this.amortizacionService.getByInversion(inversion.id_inversion).subscribe({
      next: (data: any) => {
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
    } else if (this.selectedVenta && (this.selectedVenta.id_inversion === inv.id_inversion || (this.selectedVenta.detalles && this.selectedVenta.detalles.some((d: any) => d.id_inversion === inv.id_inversion)))) {
      venta = this.selectedVenta;
    }

    this.ventaAsociada = venta;

    // Capital invertido / recuperado
    const capInv = Number(inv.capital_invertido) || 0;
    this.capitalRecibidoVenta = capInv;

    // Interés/Utilidad real recibida (utilidad neta de la venta + cuotas cobradas previamente si existieron)
    const utilidadVenta = venta ? Number(venta.utilidad_con_comision ?? venta.ganancia_perdida ?? 0) : 0;
    const interesCobradoPrevio = this.interesRecibido || 0; // cuotas pagadas (135)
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
        // Solo cuotas verdaderamente pendientes (no vendidas anticipadamente ni anuladas)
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

  formatNumber(value: number | string | undefined | null): string {
    if (value === undefined || value === null || value === '') return '0.00';
    const num = typeof value === 'string' ? parseFloat(value) : value;
    if (isNaN(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /** Liquidaciones de compra de las inversiones asociadas */
  getCompraLiquidaciones(): string {
    const detalles = this.selectedVenta?.detalles || [];
    const liqs = detalles
      .map((d: any) => d.inversion?.liquidacion)
      .filter((x: any) => !!x);
    if (liqs.length === 0) {
      const liq = (this.selectedVenta as any)?.inversion?.liquidacion;
      return liq || '-';
    }
    return Array.from(new Set(liqs)).join(', ');
  }

  /** Precio de compra (%); si hay varias inversiones se muestra el promedio ponderado por valor nominal */
  getCompraPrecio(): string {
    const detalles = this.selectedVenta?.detalles || [];
    const conPrecio = detalles.filter((d: any) => d.inversion?.precio_compra != null && d.inversion?.precio_compra !== '');
    if (conPrecio.length === 0) {
      const p = (this.selectedVenta as any)?.inversion?.precio_compra;
      return p != null && p !== '' ? this.formatPrecioVenta(parseFloat(p)) : '-';
    }
    if (conPrecio.length === 1) {
      return this.formatPrecioVenta(parseFloat(conPrecio[0].inversion.precio_compra));
    }
    let sumPeso = 0;
    let sumPond = 0;
    conPrecio.forEach((d: any) => {
      const peso = parseFloat(d.valor_nominal) || 0;
      sumPeso += peso;
      sumPond += peso * (parseFloat(d.inversion.precio_compra) || 0);
    });
    return sumPeso > 0 ? this.formatPrecioVenta(sumPond / sumPeso) + ' (prom.)' : '-';
  }

  getTotalMontoVendido(): number {
    if (!this.selectedVenta?.detalles || this.selectedVenta.detalles.length === 0) return 0;
    return this.selectedVenta.detalles.reduce((sum, d) => {
      const val = parseFloat(d.valor_venta_asignado as any) || 0;
      return sum + val;
    }, 0);
  }

  getTotalUtilidad(): number {
    if (!this.selectedVenta?.detalles || this.selectedVenta.detalles.length === 0) return 0;
    return this.selectedVenta.detalles.reduce((sum, d) => {
      const val = parseFloat(d.utilidad as any) || 0;
      return sum + val;
    }, 0);
  }

  async viewDetail(venta: VentaInversion): Promise<void> {
    this.selectedVenta = venta;

    // Cargar los detalles de la venta si no están cargados
    if (!venta.detalles || venta.detalles.length === 0) {
      try {
        const response = await this.ventaService.getById(venta.id_venta_inversion!).toPromise();
        if (response && response.data) {
          this.selectedVenta = response.data;
        }
      } catch (error) {
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudieron cargar los detalles de la venta'
        });
        return;
      }
    }

    this.displayDetailDialog = true;
  }

  createVenta(): void {
    this.isEdit = false;
    this.ventaId = null;
    this.ventaForm.reset();
    this.selectedPosicion = null;
    this.selectedInversion = null;
    this.pendingInversionId = null;
    this.clearInstrumentoInfo();
    this.resetPdfImportState();
    this.inversionesAccordionOpen = false;
    // Establecer fecha actual por defecto
    const today = new Date();
    this.ventaForm.patchValue({
      fecha_venta: this.formatDate(today),
      tipo_venta: 'TOTAL',
      retenciones: 0
    });
    this.displayDialog = true;
    this.formError = '';
  }

  hideDialog(): void {
    this.displayDialog = false;
    this.ventaForm.reset();
    this.selectedPosicion = null;
    this.resetPdfImportState();
    this.formError = '';
  }

  // ==================== IMPORTACIÓN DE PDF DE VENTA ====================

  resetPdfImportState(): void {
    this.pdfParsing = false;
    this.pdfDragOver = false;
    this.pdfImportError = '';
    this.pdfParsedData = null;
    this.pdfWarnings = [];
    this.pdfPosicionAutoSeleccionada = false;
    if (this.ventaPdfInput?.nativeElement) {
      this.ventaPdfInput.nativeElement.value = '';
    }
  }

  limpiarPdfImportado(): void {
    this.resetPdfImportState();
  }

  triggerVentaPdfPicker(): void {
    if (this.pdfParsing) return;
    this.ventaPdfInput?.nativeElement.click();
  }

  onPdfFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files && input.files.length > 0 ? input.files[0] : null;
    if (file) {
      this.procesarArchivoPdf(file);
    }
    if (input) {
      input.value = '';
    }
  }

  onPdfDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.pdfParsing) {
      this.pdfDragOver = true;
    }
  }

  onPdfDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.pdfDragOver = false;
  }

  onPdfDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.pdfDragOver = false;
    if (this.pdfParsing) return;

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.procesarArchivoPdf(files[0]);
    }
  }

  procesarArchivoPdf(file: File): void {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      this.pdfImportError = 'Seleccione un archivo en formato PDF válido.';
      return;
    }

    this.pdfParsing = true;
    this.pdfImportError = '';
    this.pdfWarnings = [];
    this.formError = '';

    this.ventaService.parseVentaPdf(file).subscribe({
      next: (response) => {
        this.pdfParsing = false;
        if (response.success && response.data) {
          this.pdfParsedData = response.data;
          this.aplicarDatosPdfAlFormulario(response.data);
          this.messageService.add({
            severity: response.data.ya_registrada ? 'warn' : 'success',
            summary: response.data.ya_registrada ? 'PDF leído (liquidación existente)' : 'PDF importado',
            detail: `Liq. ${response.data.liquidacion_venta || '-'} · Nominal ${this.formatCurrency(response.data.valor_nominal)} · Neto ${this.formatCurrency(response.data.total_vendedor_neto)}`
          });
        } else {
          this.pdfImportError = response.message || 'No se pudo procesar el PDF de venta.';
        }
      },
      error: (err) => {
        this.pdfParsing = false;
        this.pdfImportError = err?.error?.message || 'Error al analizar el archivo PDF de venta.';
      }
    });
  }

  private aplicarDatosPdfAlFormulario(data: ParsedVentaPdfData): void {
    this.isCalculating = true;
    try {
      this.ventaForm.patchValue({
        fecha_venta: data.fecha_venta || this.ventaForm.get('fecha_venta')?.value,
        liquidacion_venta: data.liquidacion_venta || '',
        precio_venta: data.precio_venta,
        precio_neto_venta: data.precio_neto_venta,
        interes_previo_venta: data.interes_previo_venta ?? 0,
        comision_bolsa: data.comision_bolsa ?? 0,
        comision_operador: data.comision_operador ?? 0,
        retenciones: data.retenciones ?? 0,
        valor_nominal_vendido: data.valor_nominal
      }, { emitEvent: false });
    } finally {
      this.isCalculating = false;
    }

    // Flujo B: Si aún no hay posición seleccionada, intentar preseleccionar la sugerida
    if (!this.selectedPosicion && data.posicion_sugerida) {
      const sug = data.posicion_sugerida;
      const match = this.posicionesVendibles.find(
        p => Number(p.id_instrumento) === Number(sug.id_instrumento) &&
             Number(p.id_propietario) === Number(sug.id_propietario)
      );

      if (match) {
        this.selectedPosicion = match;
        this.pdfPosicionAutoSeleccionada = true;
        this.ventaForm.patchValue({ id_instrumento: match.id_instrumento }, { emitEvent: false });
        this.inversionesAccordionOpen = true;
        this.loadPosicionInfo(match.id_instrumento, match.id_propietario);
        return;
      }
    }

    // Flujo A (o si no hubo match automático de posición): aplicar nominal sobre la inversión actual
    this.aplicarNominalPdfEnInversionActual();
  }

  private aplicarNominalPdfEnInversionActual(): void {
    if (!this.pdfParsedData) return;

    const pdfNom = Number(this.pdfParsedData.valor_nominal || 0);
    const saldoDisp = this.selectedInversion
      ? this.getSaldoNominalInv(this.selectedInversion)
      : this.getSumValorNominalDisp();

    this.isCalculating = true;
    try {
      if (saldoDisp > 0 && Math.abs(saldoDisp - pdfNom) <= 0.01) {
        this.ventaForm.patchValue({
          tipo_venta: 'TOTAL',
          porcentaje_vendido: 100,
          valor_nominal_vendido: parseFloat(saldoDisp.toFixed(2))
        }, { emitEvent: false });
      } else {
        const pct = saldoDisp > 0 ? (pdfNom / saldoDisp) * 100 : 0;
        this.ventaForm.patchValue({
          tipo_venta: 'PARCIAL',
          valor_nominal_vendido: parseFloat(pdfNom.toFixed(2)),
          porcentaje_vendido: parseFloat(pct.toFixed(4))
        }, { emitEvent: false });
      }
    } finally {
      this.isCalculating = false;
    }

    this.calculateFormValues();
    this.evaluarAdvertenciasPdf();
  }

  private evaluarAdvertenciasPdf(): void {
    const warnings: string[] = [];
    const pdf = this.pdfParsedData;
    if (!pdf) {
      this.pdfWarnings = [];
      return;
    }

    if (pdf.ya_registrada && pdf.venta_existente) {
      warnings.push(
        `La liquidación ${pdf.liquidacion_venta} ya existe en SIPRO (Venta ID #${pdf.venta_existente.id_venta_inversion}, fecha ${this.formatDate(pdf.venta_existente.fecha_venta)}, neto ${this.formatCurrency(pdf.venta_existente.valor_recibido)}). Verifique antes de guardar para evitar duplicados.`
      );
    }

    if (!this.selectedPosicion) {
      warnings.push('No se pudo preseleccionar automáticamente una posición vendible. Use el botón "Buscar" para escoger la posición y la inversión a la que se descontarán los fondos.');
    } else {
      if (pdf.posicion_sugerida &&
          (Number(this.selectedPosicion.id_instrumento) !== Number(pdf.posicion_sugerida.id_instrumento) ||
           Number(this.selectedPosicion.id_propietario) !== Number(pdf.posicion_sugerida.id_propietario))) {
        warnings.push(
          `La posición seleccionada (${this.selectedPosicion.nombre_propietario} · ${this.selectedPosicion.nombre_instrumento}) difiere de la detectada en el PDF (${pdf.posicion_sugerida.nombre_propietario} · ${pdf.posicion_sugerida.nombre_instrumento}).`
        );
      }

      if (this.inversionesAsociadas.length > 1 && !this.selectedInversion) {
        warnings.push('Seleccione en la tabla la inversión específica a la que desea descontar los fondos de esta venta.');
      }

      if (this.selectedInversion) {
        const disp = this.getSaldoNominalInv(this.selectedInversion);
        if (pdf.valor_nominal > disp + 0.01) {
          warnings.push(
            `El nominal vendido en el PDF (${this.formatCurrency(pdf.valor_nominal)}) supera el nominal disponible de la inversión #${this.selectedInversion.id_inversion} (${this.formatCurrency(disp)}).`
          );
        }
      }
    }

    this.pdfWarnings = warnings;
  }

  editVenta(venta: VentaInversion): void {
    this.isEdit = true;
    this.ventaId = venta.id_venta_inversion || null;
    this.ventaForm.reset();
    this.selectedPosicion = null;
    this.resetPdfImportState();
    this.pendingInversionId = venta.id_inversion;

    // Buscar la posición en la lista (si existe)
    const posicion = this.posicionesVendibles.find(p => p.id_instrumento === venta.id_instrumento && p.id_propietario === venta.id_propietario);
    if (posicion) {
      this.selectedPosicion = posicion;
      this.loadPosicionInfo(posicion.id_instrumento, posicion.id_propietario);
    }

    this.ventaForm.patchValue({
      id_instrumento: venta.id_instrumento,
      tipo_venta: venta.id_tipo_venta === 1 ? 'TOTAL' : 'PARCIAL',
      porcentaje_vendido: venta.porcentaje_vendido,
      valor_nominal_vendido: 0,
      fecha_venta: this.formatDate(venta.fecha_venta),
      liquidacion_venta: venta.liquidacion_venta,
      precio_venta: venta.precio_venta,
      precio_neto_venta: venta.precio_neto_venta,
      interes_previo_venta: venta.interes_previo_venta !== null && venta.interes_previo_venta !== undefined ? venta.interes_previo_venta : 0,
      valor_venta_sin_comision: venta.valor_venta_sin_comision,
      comision_operador: venta.comision_operador !== null && venta.comision_operador !== undefined ? venta.comision_operador : 0,
      comision_bolsa: venta.comision_bolsa !== null && venta.comision_bolsa !== undefined ? venta.comision_bolsa : 0,
      retenciones: venta.retenciones !== null && venta.retenciones !== undefined ? venta.retenciones : 0,
      valor_venta_con_comision: venta.valor_venta_con_comision,
      total_vendedor_neto: 0,
      observacion: venta.observacion
    });
    this.displayDialog = true;
    this.formError = '';
  }

  displayPreviewDialog: boolean = false;
  excedeDisponible: boolean = false;

  getAvailableNominalBase(): number {
    if (this.selectedInversion) {
      return this.getSaldoNominalInv(this.selectedInversion);
    }
    return this.getSumValorNominalDisp();
  }

  getAvailableCapitalBase(): number {
    if (this.selectedInversion) {
      return this.getSaldoCapitalInv(this.selectedInversion);
    }
    return this.getSumCapitalInvertidoDisp();
  }

  getCapitalInvertidoOriginalBase(): number {
    if (this.selectedInversion) {
      return Number(this.selectedInversion.capital_invertido || 0);
    }
    return Number(this.resumenInversiones?.capital_invertido_acumulado || 0);
  }

  getRendimientoNominalAnual(): number {
    if (this.selectedInversion) {
      return Number(this.selectedInversion.rendimiento_nominal || this.selectedInversion.tasa_interes || 0);
    }
    return Number(this.resumenInversiones?.rendimiento_promedio || 0);
  }

  getFactorProporcionalVenta(): number {
    const nominalDisponible = this.getAvailableNominalBase();
    if (nominalDisponible <= 0) return 1;
    const nominalVendido = Number(this.ventaForm.get('valor_nominal_vendido')?.value) || 0;
    if (nominalVendido <= 0) {
      const pct = Number(this.ventaForm.get('porcentaje_vendido')?.value) || 0;
      return Math.min(Math.max(pct / 100, 0), 1);
    }
    return Math.min(Math.max(nominalVendido / nominalDisponible, 0), 1);
  }

  getCapitalInvertidoVendido(): number {
    const capitalBase = this.getAvailableCapitalBase();
    return capitalBase * this.getFactorProporcionalVenta();
  }

  // Cobros recibidos hasta la fecha (Prorrateados según la porción vendida)
  getCobrosCapital(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      return Number(this.selectedInversion.capital_cobrado || 0) * factor;
    }
    return Number(this.resumenInversiones?.capital_cobrado_acumulado || 0) * factor;
  }

  getCobrosInteres(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      return Number(this.selectedInversion.interes_cobrado || 0) * factor;
    }
    return Number(this.resumenInversiones?.interes_cobrado_acumulado || 0) * factor;
  }

  getCobrosPremio(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      return Number(this.selectedInversion.premio_cobrado || 0) * factor;
    }
    return Number(this.resumenInversiones?.premio_cobrado_acumulado || 0) * factor;
  }

  getCobrosInteresMasPremio(): number {
    if (this.selectedInversion) {
      const totalInversion = Number(this.selectedInversion.interes_mas_premio_cobrado || (Number(this.selectedInversion.interes_cobrado || 0) + Number(this.selectedInversion.premio_cobrado || 0)));
      return totalInversion * this.getFactorProporcionalVenta();
    }
    return (this.getCobrosInteres() + this.getCobrosPremio());
  }

  getCobrosTotalFlujo(): number {
    if (this.selectedInversion) {
      const totalInversion = Number(this.selectedInversion.total_flujo_cobrado || (Number(this.selectedInversion.capital_cobrado || 0) + this.getCobrosInteresMasPremio()));
      return totalInversion * this.getFactorProporcionalVenta();
    }
    return (this.getCobrosCapital() + this.getCobrosInteresMasPremio());
  }

  // Intereses y premios futuros pendientes (Costo de oportunidad dejado de ganar para la fracción vendida)
  getInteresFuturoPendiente(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      return Number(this.selectedInversion.interes_pendiente || 0) * factor;
    }
    return Number(this.resumenInversiones?.interes_pendiente_acumulado || 0) * factor;
  }

  getPremioFuturoPendiente(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      return Number(this.selectedInversion.premio_pendiente || 0) * factor;
    }
    return Number(this.resumenInversiones?.premio_pendiente_acumulado || 0) * factor;
  }

  getInteresMasPremioFuturoPendiente(): number {
    if (this.selectedInversion) {
      const totalPendiente = Number(this.selectedInversion.interes_mas_premio_pendiente || (Number(this.selectedInversion.interes_pendiente || 0) + Number(this.selectedInversion.premio_pendiente || 0)));
      return totalPendiente * this.getFactorProporcionalVenta();
    }
    return (this.getInteresFuturoPendiente() + this.getPremioFuturoPendiente());
  }

  // Comisiones
  getComisionesCompra(): number {
    const factor = this.getFactorProporcionalVenta();
    if (this.selectedInversion) {
      const totalComision = Number(this.selectedInversion.total_comisiones_compra || (Number(this.selectedInversion.comision_casa_valores || 0) + Number(this.selectedInversion.comision_bolsa || 0)));
      return totalComision * factor;
    }
    return Number(this.resumenInversiones?.total_comisiones_compra_acumulado || 0) * factor;
  }

  getComisionesVenta(): number {
    const comOp = Number(this.ventaForm.get('comision_operador')?.value) || 0;
    const comBolsa = Number(this.ventaForm.get('comision_bolsa')?.value) || 0;
    return comOp + comBolsa;
  }

  getTotalComisionesAcumuladas(): number {
    return this.getComisionesCompra() + this.getComisionesVenta();
  }

  // Utilidad y ROI Transacción Venta
  getUtilidadEstimadaVenta(): number {
    const totalNeto = Number(this.ventaForm.get('total_vendedor_neto')?.value) || 0;
    const capitalVendido = this.getCapitalInvertidoVendido();
    return totalNeto - capitalVendido;
  }

  getRendimientoEstimadoVenta(): number {
    const capitalVendido = this.getCapitalInvertidoVendido();
    if (capitalVendido <= 0) return 0;
    const utilidad = this.getUtilidadEstimadaVenta();
    return (utilidad / capitalVendido) * 100;
  }

  // Sacrificio Neto por Venta Anticipada (Costo de Oportunidad Real vs Mantener al Vencimiento)
  getSacrificioNetoVentaAnticipada(): number {
    const interesFuturo = this.getInteresMasPremioFuturoPendiente();
    const gananciaVenta = this.getUtilidadEstimadaVenta();
    return interesFuturo - gananciaVenta;
  }

  getSacrificioNetoAbs(): number {
    return Math.abs(this.getSacrificioNetoVentaAnticipada());
  }

  // Utilidad y ROI Global de la Fracción Vendida
  getUtilidadTotalHistorica(): number {
    const totalNetoVenta = Number(this.ventaForm.get('total_vendedor_neto')?.value) || 0;
    const flujosCobrados = this.getCobrosTotalFlujo();
    const capitalVendido = this.getCapitalInvertidoVendido();
    return (flujosCobrados + totalNetoVenta) - capitalVendido;
  }

  getRoiTotalHistorico(): number {
    const capitalVendido = this.getCapitalInvertidoVendido();
    if (capitalVendido <= 0) return 0;
    const utilidadTotal = this.getUtilidadTotalHistorica();
    return (utilidadTotal / capitalVendido) * 100;
  }

  getDiasTranscurridosEstimados(): number {
    const fechaVentaStr = this.ventaForm.get('fecha_venta')?.value;
    const fechaCompraStr = this.selectedInversion?.fecha_compra;
    if (fechaVentaStr && fechaCompraStr) {
      const fCompra = new Date(fechaCompraStr);
      const fVenta = new Date(fechaVentaStr);
      const diffTime = Math.abs(fVenta.getTime() - fCompra.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 0 ? diffDays : 1;
    }
    return 1;
  }

  getGananciaAnualVentaEstimada(): number {
    const dias = this.getDiasTranscurridosEstimados();
    return (this.getRendimientoEstimadoVenta() * 365) / dias;
  }

  getGananciaAnualTotalEstimada(): number {
    const dias = this.getDiasTranscurridosEstimados();
    return (this.getRoiTotalHistorico() * 365) / dias;
  }

  previsualizarVenta(): void {
    this.save();
  }

  save(): void {
    // Validar posición seleccionada
    if (!this.selectedPosicion) {
      this.ventaForm.get('id_instrumento')?.markAsDirty();
      this.ventaForm.get('id_instrumento')?.setErrors({ required: true });
      return;
    }

    // Validar que existan inversiones asociadas
    if (this.inversionesAsociadas.length === 0) {
      this.formError = 'No existen inversiones activas para este instrumento. No se puede realizar la venta.';
      return;
    }

    if (!this.selectedInversion) {
      this.formError = 'Debe seleccionar una inversión de la lista para proceder con la venta.';
      return;
    }

    if (this.ventaForm.invalid) {
      this.markFormAsDirty();
      return;
    }

    const nominalDisponibleBase = this.getAvailableNominalBase();
    const valNomVendido = Number(this.ventaForm.get('valor_nominal_vendido')?.value) || 0;
    const valSinComision = Number(this.ventaForm.get('valor_venta_sin_comision')?.value) || 0;
    const precioVenta = Number(this.ventaForm.get('precio_venta')?.value) || 100;

    if (valNomVendido > nominalDisponibleBase + 0.01 || (valSinComision > (nominalDisponibleBase * (precioVenta / 100)) + 0.01 && precioVenta > 100)) {
      this.formError = `El valor de venta sin comisión ($${valSinComision.toFixed(2)}) o nominal a vender sobrepasa el valor nominal disponible ($${nominalDisponibleBase.toFixed(2)}).`;
      this.excedeDisponible = true;
      return;
    }

    this.excedeDisponible = false;
    this.formError = '';

    // Abrir modal de previsualización antes de guardar definitivamente
    this.displayPreviewDialog = true;
  }

  confirmarSaveDefinitivo(): void {
    this.displayPreviewDialog = false;
    this.ejecutarSaveVenta();
  }

  ejecutarSaveVenta(): void {
    this.formLoading = true;
    this.formError = '';

    const ventaData = {
      ...this.ventaForm.value,
      id_instrumento: this.selectedPosicion.id_instrumento,
      id_propietario: this.selectedPosicion.id_propietario,
      id_inversion: this.selectedInversion.id_inversion
    };

    if (this.isEdit && this.ventaId) {
      this.ventaService.update(this.ventaId, ventaData).subscribe({
        next: (response) => {
          if (response.success) {
            this.messageService.add({
              severity: 'success',
              summary: 'Éxito',
              detail: 'Venta actualizada correctamente'
            });
            this.hideDialog();
            this.loadVentas();
            this.loadPosicionesVendibles();
          } else {
            this.formError = response.message || 'Error al actualizar la venta';
          }
          this.formLoading = false;
        },
        error: (err) => {
          console.error('Error al actualizar venta:', err);
          this.formError = err.error?.message || 'Error al actualizar la venta';
          this.formLoading = false;
        }
      });
    } else {
      const registerData: RegistrarVentaRequest = {
        id_inversion: this.selectedInversion.id_inversion,
        id_instrumento: this.selectedPosicion.id_instrumento,
        id_propietario: this.selectedPosicion.id_propietario,
        tipo_venta: this.ventaForm.value.tipo_venta,
        fecha_venta: this.ventaForm.value.fecha_venta,
        liquidacion_venta: this.ventaForm.value.liquidacion_venta,
        precio_venta: this.ventaForm.value.precio_venta,
        precio_neto_venta: this.ventaForm.value.precio_neto_venta,
        interes_previo: this.ventaForm.value.interes_previo_venta,
        comision_operador: this.ventaForm.value.comision_operador,
        comision_bolsa: this.ventaForm.value.comision_bolsa,
        retenciones: this.ventaForm.value.retenciones,
        observacion: this.ventaForm.value.observacion,
        porcentaje_vender: this.ventaForm.value.porcentaje_vendido,
        valor_nominal_vender: this.ventaForm.value.valor_nominal_vendido
      };

      this.ventaService.registrarVenta(registerData).subscribe({
        next: (response) => {
          if (response.success) {
            this.messageService.add({
              severity: 'success',
              summary: 'Éxito',
              detail: 'Venta creada correctamente'
            });
            this.hideDialog();
            this.loadVentas();
            this.loadPosicionesVendibles();
          } else {
            this.formError = response.message || 'Error al crear venta';
          }
          this.formLoading = false;
        },
        error: (err) => {
          this.formError = 'Error al crear venta';
          this.formLoading = false;
        }
      });
    }
  }

  private markFormAsDirty(): void {
    Object.keys(this.ventaForm.controls).forEach(key => {
      this.ventaForm.get(key)?.markAsDirty();
    });
  }

  deleteVenta(venta: VentaInversion): void {
    this.confirmationService.confirm({
      message: `¿Está seguro de eliminar la venta ${venta.id_venta_inversion}?`,
      header: 'Confirmar Eliminación',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        this.ventaService.delete(venta.id_venta_inversion!).subscribe({
          next: (response) => {
            if (response.success) {
              this.messageService.add({
                severity: 'success',
                summary: 'Éxito',
                detail: 'Venta eliminada correctamente'
              });
              this.loadVentas();
            } else {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: response.message || 'Error al eliminar venta'
              });
            }
          },
          error: (err) => {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: 'Error al eliminar venta'
            });
          }
        });
      }
    });
  }

  setupFormSubscribers(): void {
    // 1. Listen to tipo_venta changes
    this.ventaForm.get('tipo_venta')?.valueChanges.subscribe(tipo => {
      if (this.isCalculating) return;
      this.isCalculating = true;
      try {
        const nominalTotal = this.selectedInversion?.valor_nominal || 0;
        if (tipo === 'TOTAL') {
          this.ventaForm.patchValue({
            porcentaje_vendido: 100,
            valor_nominal_vendido: nominalTotal
          }, { emitEvent: false });
        } else {
          this.ventaForm.patchValue({
            porcentaje_vendido: 0,
            valor_nominal_vendido: 0
          }, { emitEvent: false });
        }
      } finally {
        this.isCalculating = false;
      }
      setTimeout(() => this.calculateFormValues());
    });

    // 2. Listen to porcentaje_vendido changes (bidirectional sync)
    this.ventaForm.get('porcentaje_vendido')?.valueChanges.subscribe(pct => {
      if (this.isCalculating) return;
      this.isCalculating = true;
      try {
        const nominalDisponible = this.getAvailableNominalBase();
        const nominalVendido = nominalDisponible * ((pct || 0) / 100);
        this.ventaForm.patchValue({
          valor_nominal_vendido: parseFloat(nominalVendido.toFixed(2))
        }, { emitEvent: false });
      } finally {
        this.isCalculating = false;
      }
      setTimeout(() => this.calculateFormValues());
    });

    // 3. Listen to valor_nominal_vendido changes (bidirectional sync)
    this.ventaForm.get('valor_nominal_vendido')?.valueChanges.subscribe(nominal => {
      if (this.isCalculating) return;
      this.isCalculating = true;
      try {
        const nominalDisponible = this.getAvailableNominalBase();
        const pct = nominalDisponible > 0 ? ((nominal || 0) / nominalDisponible) * 100 : 0;
        this.ventaForm.patchValue({
          porcentaje_vendido: parseFloat(pct.toFixed(4))
        }, { emitEvent: false });
      } finally {
        this.isCalculating = false;
      }
      setTimeout(() => this.calculateFormValues());
    });

    // 4. Listen to other fields to recalculate formulas
    const fieldNames = ['precio_venta', 'interes_previo_venta', 'comision_operador', 'comision_bolsa'];
    fieldNames.forEach(field => {
      this.ventaForm.get(field)?.valueChanges.subscribe(() => {
        setTimeout(() => this.calculateFormValues());
      });
    });
  }

  calculateFormValues(): void {
    if (this.isCalculating) return;
    this.isCalculating = true;

    try {
      const formVal = this.ventaForm.value;
      const tipoVenta = formVal.tipo_venta;
      const nominalDisponibleBase = this.getAvailableNominalBase();

      let valorNominal = 0;
      if (tipoVenta === 'TOTAL') {
        valorNominal = nominalDisponibleBase;
      } else {
        valorNominal = formVal.valor_nominal_vendido || 0;
      }

      const precioVenta = formVal.precio_venta || 0;
      const interesPrevio = formVal.interes_previo_venta || 0;
      const comisionOperador = formVal.comision_operador || 0;
      const comisionBolsa = formVal.comision_bolsa || 0;

      // 1. Valor Venta sin Comisión (Valor Efectivo) = Valor Nominal * (Precio de Venta / 100)
      const valorVentaSinComision = valorNominal * (precioVenta / 100);

      // 2. Valor Venta con Comisión = Valor sin Comisión - Comisión Operador - Comisión Bolsa
      const valorVentaConComision = valorVentaSinComision - comisionOperador - comisionBolsa;

      // 3. Total Vendedor Neto = Valor sin Comisión (Valor Efectivo) + Interés Previo - Comisión Bolsa - Comisión Operador
      const totalVendedorNeto = valorVentaSinComision + interesPrevio - comisionBolsa - comisionOperador;

      // 4. Precio Neto de Venta = (Total Vendedor Neto / Valor Nominal) * 100
      const precioNetoVenta = valorNominal > 0 ? (totalVendedorNeto / valorNominal) * 100 : 0;

      // Control de exceso del valor disponible
      this.excedeDisponible = (valorNominal > nominalDisponibleBase + 0.01) || (valorVentaSinComision > nominalDisponibleBase * (precioVenta / 100) + 0.01 && precioVenta > 100);

      this.ventaForm.patchValue({
        valor_nominal_vendido: valorNominal ? parseFloat(valorNominal.toFixed(2)) : 0,
        valor_venta_sin_comision: valorVentaSinComision ? parseFloat(valorVentaSinComision.toFixed(2)) : 0,
        valor_venta_con_comision: valorVentaConComision ? parseFloat(valorVentaConComision.toFixed(2)) : 0,
        total_vendedor_neto: totalVendedorNeto ? parseFloat(totalVendedorNeto.toFixed(2)) : 0,
        precio_neto_venta: precioNetoVenta ? parseFloat(precioNetoVenta.toFixed(4)) : 0
      }, { emitEvent: false });

    } finally {
      this.isCalculating = false;
    }
  }

  onPageChange(event: any): void {
    this.rowsPerPage = event.rows;
    this.paginationService.setRowsPerPage('ventasInversion', event.rows);
  }

  onFilter(event: any): void {
    // Actualizar totalRecords cuando se filtra la tabla
    if (event.filteredValue) {
      this.totalRecords = event.filteredValue.length;
    } else {
      this.totalRecords = this.ventas.length;
    }
  }
}
