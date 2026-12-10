import { Component, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { CalendarModule } from 'primeng/calendar';
import { ToastModule } from 'primeng/toast';
import { ChartModule } from 'primeng/chart';
import { InputSwitchModule } from 'primeng/inputswitch';
import { DialogModule } from 'primeng/dialog';
import { PatrimonioService, PatrimonioItem, PatrimonioDetalleResponse } from '../../../core/patrimonio.service';
import { GrupoFamiliarService } from '../../../core/grupo-familiar.service';
import { PersonaService } from '../../../core/persona.service';
import { AuthService } from '../../../core/auth.service';
import { ChartData } from 'chart.js';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { UserOptions } from 'jspdf-autotable';
import { LayoutService } from '../../../core/layout.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-patrimonio-consolidado',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    ToastModule,
    ButtonModule,
    DropdownModule,
    ProgressSpinnerModule,
    CalendarModule,
    ChartModule,
    InputSwitchModule,
    DialogModule
  ],
  providers: [MessageService],
  templateUrl: './patrimonio-consolidado.component.html',
  styleUrls: ['./patrimonio-consolidado.component.css']
})
export class PatrimonioConsolidadoComponent implements OnInit {

  reporteForm!: FormGroup;
  patrimonio: PatrimonioItem[] = [];
  total: number = 0;
  baseTotal: number = 0;
  dividendosTotal: number = 0;
  plusvaliaTotal: number = 0;
  totalCompleto: number = 0;
  loading = false;

  get gananciaTotalAcciones(): number {
    return (this.dividendosTotal || 0) + (this.plusvaliaTotal || 0);
  }

  // Gráfico
  chartData: ChartData<'doughnut'> = {
    labels: [],
    datasets: []
  };
  chartOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '60%',
    layout: {
      padding: 20
    },
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: true,
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        titleFont: {
          size: 13,
          weight: '600'
        },
        bodyFont: {
          size: 12
        },
        padding: 12,
        cornerRadius: 6,
        callbacks: {
          label: (context: any) => {
            const label = context.label || '';
            const value = context.raw || 0;
            const formattedValue = this.formatCurrency(Number(value));
            const total = context.chart.data.datasets[0].data.reduce((sum: number, val: number) => sum + Number(val), 0);
            const percentage = ((Number(value) / total) * 100).toFixed(2);
            return [
              label,
              formattedValue,
              `${percentage}%`
            ];
          }
        }
      },
      datalabels: {
        display: false
      }
    }
  };

  // Dropdowns
  gruposFamiliares: any[] = [];
  personas: any[] = [];

  // Usuario actual
  currentUser: any = null;

  // Leyenda de colores
  leyendaColores: { color: string; label: string; valor: number; porcentaje: string }[] = [];

  // Estado del Modal Drill-Down de Componentes
  displayDetalleDialog = false;
  loadingDetalle = false;
  detalleComponenteTitulo = '';
  detalleData: PatrimonioDetalleResponse['data'] | null = null;
  detalleSearchQuery = '';
  interesesViewMode: 'inversion' | 'mes' = 'inversion';

  private layoutSubscription: Subscription | null = null;

  constructor(
    private fb: FormBuilder,
    private messageService: MessageService,
    private patrimonioService: PatrimonioService,
    private grupoFamiliarService: GrupoFamiliarService,
    private personaService: PersonaService,
    private authService: AuthService,
    private layoutService: LayoutService
  ) {}

  ngOnInit(): void {
    this.inicializarFormulario();
    this.loadCurrentUser();
    this.loadInitialData();
    this.setupLayoutListener();
  }

  setupLayoutListener(): void {
    this.layoutSubscription = this.layoutService.sidebarCollapsed$.subscribe(() => {
      // Wait for the sidebar transition to complete
      setTimeout(() => {
        // PrimeNG Chart handles resize automatically with responsive: true
        // Just need to trigger a resize event
        const event = new Event('resize');
        window.dispatchEvent(event);
      }, 350);
    });
  }

  loadCurrentUser(): void {
    this.authService.currentUser$.subscribe(user => {
      this.currentUser = user;
    });
  }

  inicializarFormulario(): void {
    // Fecha inicio: hoy
    const fechaInicio = new Date();
    // Fecha fin: último día del undécimo mes después de la fecha actual
    const fechaFin = new Date(fechaInicio.getFullYear(), fechaInicio.getMonth() + 12, 0);

    this.reporteForm = this.fb.group({
      fecha_inicio: [fechaInicio, Validators.required],
      fecha_fin: [fechaFin, Validators.required],
      id_grupo_familiar: [null],
      id_propietario: [null],
      proyeccion_un_ano: [true],
      incluir_dividendos: [false],
      incluir_plusvalia: [false]
    });

    // Escuchar cambios en el switch 'Proyección un año'
    this.reporteForm.get('proyeccion_un_ano')?.valueChanges.subscribe((isProyeccion: boolean) => {
      this.actualizarFechaFinSegunProyeccion(isProyeccion);
      this.generarReporte();
    });

    // Escuchar cambios en los switches 'Div. Acciones' y 'Plusvalía Acciones'
    this.reporteForm.get('incluir_dividendos')?.valueChanges.subscribe(() => {
      this.generarReporte();
    });

    this.reporteForm.get('incluir_plusvalia')?.valueChanges.subscribe(() => {
      this.generarReporte();
    });

    // Escuchar cambios en Fecha Inicio para recalcular Fecha Fin según el switch
    this.reporteForm.get('fecha_inicio')?.valueChanges.subscribe(() => {
      const isProyeccion = this.reporteForm.get('proyeccion_un_ano')?.value;
      if (isProyeccion !== null && isProyeccion !== undefined) {
        this.actualizarFechaFinSegunProyeccion(isProyeccion);
      }
    });

    // Establecer valores por defecto basados en el usuario actual
    setTimeout(() => {
      const defaultValues: any = {};

      if (this.currentUser?.persona) {
        const grupoFamiliarPatriarca = this.gruposFamiliares.find(
          gf => gf.id_patriarca === this.currentUser.persona.id_persona
        );
        if (grupoFamiliarPatriarca) {
          defaultValues.id_grupo_familiar = grupoFamiliarPatriarca.id_grupo_familiar;
        }
      }

      this.reporteForm.patchValue(defaultValues);

      // Generar reporte automáticamente con los valores por defecto
      setTimeout(() => {
        this.generarReporte();
      }, 600);
    }, 500);
  }

  actualizarFechaFinSegunProyeccion(isProyeccion: boolean): void {
    const fechaInicioVal = this.reporteForm.get('fecha_inicio')?.value;
    if (!fechaInicioVal) return;

    const fechaInicio = new Date(fechaInicioVal);
    let nuevaFechaFin: Date;

    if (isProyeccion) {
      nuevaFechaFin = new Date(fechaInicio.getFullYear(), fechaInicio.getMonth() + 12, 0);
    } else {
      nuevaFechaFin = new Date(fechaInicio);
    }

    this.reporteForm.get('fecha_fin')?.setValue(nuevaFechaFin, { emitEvent: false });
  }

  loadInitialData(): void {
    // Cargar grupos familiares
    this.grupoFamiliarService.getGruposFamiliares().subscribe({
      next: (response) => {
        if (response.success) {
          this.gruposFamiliares = response.data || [];
        }
      },
      error: (error) => {
        console.error('Error cargando grupos familiares:', error);
      }
    });

    // Cargar personas
    this.personaService.getAll().subscribe({
      next: (response) => {
        if (response.success && response.data) {
          this.personas = response.data.map((p: any) => ({
            id: p.id_persona,
            nombre_completo: `${p.nombres} ${p.apellidos}`
          })) || [];
        }
      },
      error: (error) => {
        console.error('Error cargando personas:', error);
      }
    });
  }

  generarReporte(): void {
    if (this.reporteForm.invalid) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Advertencia',
        detail: 'Por favor complete los campos requeridos'
      });
      return;
    }

    this.loading = true;

    const params = {
      fecha_inicio: this.formatDate(this.reporteForm.get('fecha_inicio')?.value),
      fecha_fin: this.formatDate(this.reporteForm.get('fecha_fin')?.value),
      id_grupo_familiar: this.reporteForm.get('id_grupo_familiar')?.value,
      id_propietario: this.reporteForm.get('id_propietario')?.value,
      incluir_dividendos: this.reporteForm.get('incluir_dividendos')?.value,
      incluir_plusvalia: this.reporteForm.get('incluir_plusvalia')?.value
    };

    this.patrimonioService.getPatrimonioConsolidado(params).subscribe({
      next: (response) => {
        if (response.success) {
          this.patrimonio = response.data.patrimonio;
          this.total = response.data.total;
          this.baseTotal = response.data.base_total || 0;
          this.dividendosTotal = response.data.dividendos_total || 0;
          this.plusvaliaTotal = response.data.plusvalia_total || 0;
          this.totalCompleto = response.data.total_completo || (this.baseTotal + this.dividendosTotal + this.plusvaliaTotal);
          this.loading = false;

          // Actualizar gráfico
          this.actualizarGrafico();

          this.messageService.add({
            severity: 'success',
            summary: 'Éxito',
            detail: 'Reporte generado correctamente'
          });
        } else {
          throw new Error('Error en la respuesta del backend');
        }
      },
      error: (error) => {
        console.error('Error al generar reporte:', error);
        this.loading = false;

        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudo generar el reporte. Por favor, verifique la conexión.'
        });
      }
    });
  }

  exportarExcel(): void {
    const params = {
      fecha_inicio: this.formatDate(this.reporteForm.get('fecha_inicio')?.value),
      fecha_fin: this.formatDate(this.reporteForm.get('fecha_fin')?.value),
      id_grupo_familiar: this.reporteForm.get('id_grupo_familiar')?.value,
      id_propietario: this.reporteForm.get('id_propietario')?.value,
      incluir_dividendos: this.reporteForm.get('incluir_dividendos')?.value,
      incluir_plusvalia: this.reporteForm.get('incluir_plusvalia')?.value
    };

    this.patrimonioService.exportarExcel(params).subscribe({
      next: (response) => {
        if (response.success && response.data) {
          this.generarExcelFrontend(response.data, params.fecha_inicio, params.fecha_fin);
        } else {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Formato de datos inválido para generar Excel'
          });
        }
      },
      error: (error) => {
        console.error('Error al exportar Excel:', error);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudo exportar el archivo Excel. Verifique la conexión con el servidor.'
        });
      }
    });
  }

  exportarPDF(): void {
    const params = {
      fecha_inicio: this.formatDate(this.reporteForm.get('fecha_inicio')?.value),
      fecha_fin: this.formatDate(this.reporteForm.get('fecha_fin')?.value),
      id_grupo_familiar: this.reporteForm.get('id_grupo_familiar')?.value,
      id_propietario: this.reporteForm.get('id_propietario')?.value,
      incluir_dividendos: this.reporteForm.get('incluir_dividendos')?.value,
      incluir_plusvalia: this.reporteForm.get('incluir_plusvalia')?.value
    };

    this.patrimonioService.exportarPDF(params).subscribe({
      next: (response) => {
        if (response.success && response.data) {
          this.generarPDFFrontend(response.data, params.fecha_inicio, params.fecha_fin);
        } else {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Formato de datos inválido para generar PDF'
          });
        }
      },
      error: (error) => {
        console.error('Error al exportar PDF:', error);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'No se pudo exportar el archivo PDF. Verifique la conexión con el servidor.'
        });
      }
    });
  }

  // Método helper para descargar archivos
  private descargarArchivo(blob: Blob, extension: string, fechaInicio: string, fechaFin: string, tipo: string): void {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `patrimonio-consolidado-${fechaInicio}-${fechaFin}.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    this.messageService.add({
      severity: 'success',
      summary: 'Exportación',
      detail: `Archivo ${tipo} descargado correctamente`
    });
  }

  // Método para generar PDF en frontend
  private generarPDFFrontend(data: any, fechaInicio: string, fechaFin: string): void {
    try {
      // Crear documento PDF
      const doc = new jsPDF();

      // Configurar fuente
      doc.setFontSize(20);

      // Agregar título
      doc.text('Reporte de Patrimonio Consolidado', 105, 20, { align: 'center' });

      // Agregar período
      doc.setFontSize(12);
      doc.text(`Período: ${fechaInicio} - ${fechaFin}`, 105, 30, { align: 'center' });

      // Crear tabla manualmente sin autoTable
      let yPosition = 50;

      // Encabezados de la tabla
      doc.setFillColor(59, 130, 246);
      doc.setTextColor(255);
      doc.setFontSize(10);

      // Dibujar celdas de encabezado
      doc.rect(20, yPosition, 80, 10, 'F');
      doc.rect(100, yPosition, 80, 10, 'F');
      doc.text('Detalle', 60, yPosition + 7, { align: 'center' });
      doc.text('Valor', 140, yPosition + 7, { align: 'center' });

      yPosition += 10;

      // Datos de la tabla (excluir el TOTAL del array)
      const datosSinTotal = data.patrimonio.filter((item: PatrimonioItem) => item.detalle !== 'TOTAL');

      doc.setTextColor(0);
      doc.setFontSize(10);

      datosSinTotal.forEach((item: PatrimonioItem) => {
        // Filas normales - fondo blanco
        doc.setFillColor(255, 255, 255);
        doc.setTextColor(0);

        // Dibujar celdas
        doc.rect(20, yPosition, 80, 10, 'F');
        doc.rect(100, yPosition, 80, 10, 'F');

        // Agregar texto - detalle centrado, valor alineado a la derecha
        doc.text(item.detalle, 60, yPosition + 7, { align: 'center' });
        doc.text(this.formatCurrency(item.valor), 175, yPosition + 7, { align: 'right' });

        yPosition += 10;
      });

      // Fila de total separada
      yPosition += 5;
      doc.setFillColor(34, 197, 94);
      doc.setTextColor(255);
      doc.setFontSize(10);

      doc.rect(20, yPosition, 80, 10, 'F');
      doc.rect(100, yPosition, 80, 10, 'F');
      doc.text('TOTAL', 60, yPosition + 7, { align: 'center' });
      doc.text(this.formatCurrency(data.total), 175, yPosition + 7, { align: 'right' });

      // Agregar pie de página
      doc.setFontSize(8);
      doc.setTextColor(128);
      doc.text(`Generado el ${new Date().toLocaleDateString('es-CO')}`, 105, 280, { align: 'center' });

      // Guardar PDF
      const fileName = `patrimonio-consolidado-${fechaInicio}-${fechaFin}.pdf`;
      doc.save(fileName);

      this.messageService.add({
        severity: 'success',
        summary: 'Exportación',
        detail: 'Archivo PDF generado y descargado correctamente'
      });

    } catch (error) {
      console.error('Error al generar PDF en frontend:', error);
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'No se pudo generar el archivo PDF. Intente nuevamente.'
      });
    }
  }

  formatDate(date: Date): string {
    if (!date) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Método para generar Excel en frontend
  private generarExcelFrontend(data: any, fechaInicio: string, fechaFin: string): void {
    try {
      // Crear workbook
      const wb = XLSX.utils.book_new();

      // Preparar datos para el Excel
      const wsData = [
        ['Reporte de Patrimonio Consolidado'],
        [`Período: ${fechaInicio} - ${fechaFin}`],
        [],
        ['Detalle', 'Valor'],
        ...data.patrimonio.map((item: PatrimonioItem) => [item.detalle, item.valor]),
        [],
        ['Total', data.total]
      ];

      // Crear worksheet
      const ws = XLSX.utils.aoa_to_sheet(wsData);

      // Configurar anchos de columnas
      ws['!cols'] = [
        { wch: 30 }, // Columna Detalle
        { wch: 15 }  // Columna Valor
      ];

      // Agregar worksheet al workbook
      XLSX.utils.book_append_sheet(wb, ws, 'Patrimonio Consolidado');

      // Generar y descargar archivo
      const fileName = `patrimonio-consolidado-${fechaInicio}-${fechaFin}.xlsx`;
      XLSX.writeFile(wb, fileName);

      this.messageService.add({
        severity: 'success',
        summary: 'Exportación',
        detail: 'Archivo Excel generado y descargado correctamente'
      });

    } catch (error) {
      console.error('Error al generar Excel en frontend:', error);
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'No se pudo generar el archivo Excel. Intente nuevamente.'
      });
    }
  }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  }

  isTotal(item: PatrimonioItem): boolean {
    return item.detalle === 'TOTAL';
  }

  actualizarGrafico(): void {
    // Filtrar el TOTAL para no incluirlo en el gráfico
    const datosSinTotal = this.patrimonio.filter(item => item.detalle !== 'TOTAL');

    // Calcular el total
    const total = datosSinTotal.reduce((sum, item) => sum + item.valor, 0);

    // Ordenar de mayor a menor por valor
    const datosOrdenados = [...datosSinTotal].sort((a: any, b: any) => b.valor - a.valor);

    // Paleta de colores financieros extendida para más categorías
    const coloresFinancieros = [
      '#2E8B57', // Sea Green - Total Corriente
      '#1E90FF', // Dodger Blue - Capital bonos
      '#8A2BE2', // Blue Violet - Papeles Comerciales
      '#FF8C00', // Dark Orange - Obligaciones
      '#4169E1', // Royal Blue - Acciones
      '#9370DB', // Medium Purple - Titularizaciones
      '#FF6384', // Red
      '#3CB371', // Medium Sea Green
      '#FFA500', // Orange
      '#FFCE56', // Yellow
      '#4BC0C0', // Teal
      '#9966FF', // Purple
      '#FF9F40', // Light Orange
      '#C9CBCF', // Gray
      '#7CB342', // Green
      '#20B2AA'  // Light Sea Green
    ];

    // Configuración del gráfico de donut
    this.chartData = {
      labels: datosOrdenados.map((item: any) => item.detalle),
      datasets: [{
        data: datosOrdenados.map((item: any) => item.valor),
        backgroundColor: coloresFinancieros.slice(0, datosOrdenados.length),
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    };

    // Configuración de opciones del gráfico
    this.chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      onHover: (event: any, elements: any[]) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = elements?.length ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: {
          display: false // Ocultamos la leyenda del gráfico porque tenemos una personalizada
        },
        tooltip: {
          callbacks: {
            label: function(context: any) {
              const label = context.label || '';
              const value = context.raw || 0;
              const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0';
              return `${label}: ${new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP' }).format(value)} (${percentage}%)`;
            },
            afterLabel: () => ' (Clic para ver detalle)'
          }
        },
        datalabels: {
          display: false
        }
      },
      cutout: '70%'
    };

    // Calcular leyenda de colores
    this.leyendaColores = datosOrdenados.map((item: any, index: number) => ({
      color: coloresFinancieros[index % coloresFinancieros.length],
      label: item.detalle,
      valor: item.valor,
      porcentaje: total > 0 ? ((item.valor / total) * 100).toFixed(1) : '0.0'
    }));
  }

  onChartSelect(event: any): void {
    const idx = event?.element?.index;
    if (idx === undefined || idx === null || !this.chartData?.labels?.[idx]) {
      return;
    }
    const label = String(this.chartData.labels[idx]);
    this.abrirDetalleComponente(label);
  }

  abrirDetalleComponente(componenteLabel: string): void {
    if (!componenteLabel || componenteLabel === 'TOTAL') return;

    this.detalleComponenteTitulo = `Detalle de ${componenteLabel}`;
    this.displayDetalleDialog = true;
    this.loadingDetalle = true;
    this.detalleData = null;
    this.detalleSearchQuery = '';
    this.interesesViewMode = 'inversion';

    const params = {
      componente: componenteLabel,
      fecha_inicio: this.formatDate(this.reporteForm.get('fecha_inicio')?.value),
      fecha_fin: this.formatDate(this.reporteForm.get('fecha_fin')?.value),
      id_grupo_familiar: this.reporteForm.get('id_grupo_familiar')?.value,
      id_propietario: this.reporteForm.get('id_propietario')?.value
    };

    this.patrimonioService.getDetalleComponente(params).subscribe({
      next: (res) => {
        this.loadingDetalle = false;
        if (res.success && res.data) {
          this.detalleData = res.data;
        } else {
          this.messageService.add({
            severity: 'warn',
            summary: 'Atención',
            detail: 'No se pudo obtener el detalle del componente.'
          });
        }
      },
      error: (err) => {
        this.loadingDetalle = false;
        console.error('Error cargando detalle de patrimonio:', err);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err.error?.message || 'Error al consultar el detalle del componente'
        });
      }
    });
  }

  get filteredDetalleFilas(): any[] {
    if (!this.detalleData) return [];
    const base = (this.detalleData.tipo_vista === 'intereses' && this.interesesViewMode === 'mes')
      ? (this.detalleData.filas_mes || [])
      : (this.detalleData.filas || []);

    const q = this.detalleSearchQuery.trim().toLowerCase();
    if (!q) return base;

    return base.filter(row => {
      const searchable = [
        row.id_inversion,
        row.id_amortizacion,
        row.id_otro_valor,
        row.propietario,
        row.instrumento,
        row.emisor,
        row.tipo_inversion,
        row.tipo_operacion,
        row.tipo_valor,
        row.descripcion,
        row.liquidacion,
        row.mes,
        row.fecha_pago,
        row.fecha_operacion
      ].filter(v => v !== undefined && v !== null).join(' ').toLowerCase();
      return searchable.includes(q);
    });
  }

  formatRate(value: number | null | undefined): string {
    if (value === null || value === undefined || isNaN(Number(value)) || Number(value) === 0) return '-';
    return Number(value).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3
    }) + '%';
  }

  formatQuantity(value: number | null | undefined): string {
    if (value === null || value === undefined || isNaN(Number(value))) return '0';
    return Number(value).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 4
    });
  }

  sumField(rows: any[], field: string): number {
    return (rows || []).reduce((acc, r) => acc + (Number(r?.[field]) || 0), 0);
  }

  ngOnDestroy(): void {
    if (this.layoutSubscription) {
      this.layoutSubscription.unsubscribe();
    }
  }
}
