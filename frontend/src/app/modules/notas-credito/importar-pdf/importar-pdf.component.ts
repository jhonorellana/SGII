import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { DropdownModule } from 'primeng/dropdown';
import { ToastModule } from 'primeng/toast';
import { ProgressBarModule } from 'primeng/progressbar';
import { CheckboxModule } from 'primeng/checkbox';
import { TooltipModule } from 'primeng/tooltip';
import { DialogModule } from 'primeng/dialog';
import { MessageService } from 'primeng/api';
import { PdfImportService, PreviewItem, PersonaOption, EmisorOption } from '../../../core/pdf-import.service';

@Component({
  selector: 'app-importar-pdf',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TableModule,
    ButtonModule,
    CardModule,
    TagModule,
    DropdownModule,
    ToastModule,
    ProgressBarModule,
    CheckboxModule,
    TooltipModule,
    DialogModule
  ],
  providers: [MessageService],
  templateUrl: './importar-pdf.component.html',
  styleUrls: ['./importar-pdf.component.css']
})
export class ImportarPdfComponent implements OnInit {
  isDragging = false;
  isLoading = false;
  isSaving = false;

  filesUploaded: File[] = [];
  items: PreviewItem[] = [];
  personasDisponibles: PersonaOption[] = [];
  emisoresDisponibles: EmisorOption[] = [];

  selectAll = true;
  amortizacionModalVisible = false;
  selectedItemForAmortizacion: PreviewItem | null = null;

  constructor(
    private pdfImportService: PdfImportService,
    private messageService: MessageService,
    private router: Router
  ) {}

  ngOnInit(): void {}

  // Drag & drop handlers
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragging = false;

    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      const files = Array.from(event.dataTransfer.files).filter((f) =>
        f.name.toLowerCase().endsWith('.pdf')
      );
      if (files.length === 0) {
        this.messageService.add({
          severity: 'warn',
          summary: 'Formato inválido',
          detail: 'Por favor sube únicamente archivos en formato PDF.'
        });
        return;
      }
      this.procesarArchivos(files);
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files).filter((f) =>
        f.name.toLowerCase().endsWith('.pdf')
      );
      this.procesarArchivos(files);
      input.value = '';
    }
  }

  procesarArchivos(files: File[]): void {
    this.isLoading = true;
    this.filesUploaded = files;

    this.pdfImportService.previewFiles(files).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res.success && res.data) {
          this.items = res.data.items;
          this.personasDisponibles = res.data.personas_disponibles || [];
          this.emisoresDisponibles = res.data.emisores_disponibles || [];

          // Auto-marcar checkbox "seleccionar todo" si hay válidos
          this.actualizarEstadoSelectAll();

          const r = res.data.resumen;
          const partesTipos: string[] = [];
          if (r.titularizaciones) {
            partesTipos.push(`${r.titularizaciones} Titularizaciones`);
          }
          if (r.obligaciones) {
            partesTipos.push(`${r.obligaciones} Obligaciones`);
          }
          if (r.bonos) {
            partesTipos.push(`${r.bonos} Bonos`);
          }
          if (r.papeles_comerciales) {
            partesTipos.push(`${r.papeles_comerciales} Papeles Comerciales`);
          }
          if (r.notas_credito) {
            partesTipos.push(`${r.notas_credito} Notas de Crédito`);
          }
          const detalleTipos = partesTipos.length > 0 ? ` (${partesTipos.join(', ')})` : '';

          this.messageService.add({
            severity: 'success',
            summary: 'Archivos procesados',
            detail: `Se analizaron ${r.total_archivos} documentos${detalleTipos}: ${r.validos} válidos, ${r.duplicados} ya registrados.`
          });
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Error al procesar',
          detail: err.error?.message || 'Ocurrió un error al procesar los documentos PDF.'
        });
      }
    });
  }

  toggleSelectAll(): void {
    this.items.forEach((item) => {
      if (item.estado !== 'ERROR') {
        item.seleccionado = this.selectAll;
      }
    });
  }

  actualizarEstadoSelectAll(): void {
    const validItems = this.items.filter((i) => i.estado === 'VALIDO');
    if (validItems.length > 0) {
      this.selectAll = validItems.every((i) => i.seleccionado);
    } else {
      this.selectAll = false;
    }
  }

  removerItem(index: number): void {
    this.items.splice(index, 1);
    this.actualizarEstadoSelectAll();
  }

  limpiarTodo(): void {
    this.items = [];
    this.filesUploaded = [];
    this.selectAll = true;
  }

  get itemsSeleccionados(): PreviewItem[] {
    return this.items.filter((i) => i.seleccionado && i.id_propietario);
  }

  get totalNominalSeleccionado(): number {
    return this.itemsSeleccionados.reduce((acc, i) => acc + (i.valor_nominal || 0), 0);
  }

  get totalInvertidoSeleccionado(): number {
    return this.itemsSeleccionados.reduce((acc, i) => acc + (i.capital_invertido || 0), 0);
  }

  get totalValidos(): number {
    return this.items.filter((i) => i.estado === 'VALIDO').length;
  }

  get totalDuplicados(): number {
    return this.items.filter((i) => i.estado === 'DUPLICADO').length;
  }

  get totalErrores(): number {
    return this.items.filter((i) => i.estado === 'ERROR').length;
  }

  get totalNotasCredito(): number {
    return this.items.filter((i) => i.tipo_titulo === 'NOTA_CREDITO').length;
  }

  get totalPapelesComerciales(): number {
    return this.items.filter((i) => i.tipo_titulo === 'PAPEL_COMERCIAL').length;
  }

  get totalBonos(): number {
    return this.items.filter((i) => i.tipo_titulo === 'BONO').length;
  }

  get totalObligaciones(): number {
    return this.items.filter((i) => i.tipo_titulo === 'OBLIGACION').length;
  }

  get totalTitularizaciones(): number {
    return this.items.filter((i) => i.tipo_titulo === 'TITULARIZACION').length;
  }

  abrirModalAmortizacion(item: PreviewItem): void {
    this.selectedItemForAmortizacion = item;
    this.amortizacionModalVisible = true;
  }

  aceptarAmortizacionModal(): void {
    if (this.selectedItemForAmortizacion) {
      this.selectedItemForAmortizacion.incluir_amortizacion = true;
      this.messageService.add({
        severity: 'success',
        summary: 'Tabla de Amortización Aceptada',
        detail: `Se crearán ${this.selectedItemForAmortizacion.tabla_amortizacion_preview?.cuotas?.length || 0} cuotas al confirmar la importación de la liquidación ${this.selectedItemForAmortizacion.liquidacion}.`
      });
    }
    this.amortizacionModalVisible = false;
  }

  omitirAmortizacionModal(): void {
    if (this.selectedItemForAmortizacion) {
      this.selectedItemForAmortizacion.incluir_amortizacion = false;
      this.messageService.add({
        severity: 'info',
        summary: 'Tabla de Amortización Omitida',
        detail: `No se creará la tabla de amortización para la liquidación ${this.selectedItemForAmortizacion.liquidacion}. Podrás generarla manualmente luego en el módulo de Amortización.`
      });
    }
    this.amortizacionModalVisible = false;
  }

  get totalFlujoModal(): number {
    const cuotas = this.selectedItemForAmortizacion?.tabla_amortizacion_preview?.cuotas || [];
    return cuotas.reduce((acc, c) => acc + (Number(c.flujo) || 0), 0);
  }

  get totalCapitalRetornoModal(): number {
    const cuotas = this.selectedItemForAmortizacion?.tabla_amortizacion_preview?.cuotas || [];
    return cuotas.reduce((acc, c) => acc + (Number(c.capital_retorno) || 0), 0);
  }

  get totalInteresParcialModal(): number {
    const cuotas = this.selectedItemForAmortizacion?.tabla_amortizacion_preview?.cuotas || [];
    return cuotas.reduce((acc, c) => acc + (Number(c.interes_parcial) || 0), 0);
  }

  get totalPremioModal(): number {
    const cuotas = this.selectedItemForAmortizacion?.tabla_amortizacion_preview?.cuotas || [];
    return cuotas.reduce((acc, c) => acc + (Number(c.premio) || 0), 0);
  }

  get totalCuotaModal(): number {
    const cuotas = this.selectedItemForAmortizacion?.tabla_amortizacion_preview?.cuotas || [];
    return cuotas.reduce((acc, c) => acc + (Number(c.interes_total) || 0), 0);
  }

  copiarCodigoVector(codigo?: string | null): void {
    if (!codigo) return;
    navigator.clipboard?.writeText(codigo).then(() => {
      this.messageService.add({
        severity: 'success',
        summary: 'Copiado',
        detail: `Código Vector ${codigo} copiado al portapapeles`,
        life: 2000
      });
    });
  }

  confirmarImportacion(): void {
    const seleccionados = this.itemsSeleccionados;
    if (seleccionados.length === 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Sin selección',
        detail: 'Selecciona al menos una inversión válida para importar.'
      });
      return;
    }

    // Verificar que todos los seleccionados tengan un propietario asignado
    const sinPropietario = seleccionados.some((i) => !i.id_propietario);
    if (sinPropietario) {
      this.messageService.add({
        severity: 'error',
        summary: 'Propietario requerido',
        detail: 'Asigna un propietario a todas las inversiones que deseas importar.'
      });
      return;
    }

    this.isSaving = true;
    this.pdfImportService.confirmImport(seleccionados).subscribe({
      next: (res) => {
        this.isSaving = false;
        if (res.success) {
          this.messageService.add({
            severity: 'success',
            summary: '¡Importación Exitosa!',
            detail: res.message
          });

          // Remover los ítems guardados de la vista previa
          const idsGuardados = (res.data?.guardados || []).map((g: any) => g.liquidacion);
          this.items = this.items.filter((i) => !idsGuardados.includes(i.liquidacion));

          // Si ya no quedan ítems y solo había notas de crédito, redirigir a venta-agrupada; si había papel comercial, a inversiones
          if (this.items.length === 0) {
            setTimeout(() => {
              this.router.navigate(['/inversiones']);
            }, 1800);
          }
        }
      },
      error: (err) => {
        this.isSaving = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Error al importar',
          detail: err.error?.message || 'No se pudieron registrar las inversiones seleccionadas.'
        });
      }
    });
  }

  irAInversiones(): void {
    this.router.navigate(['/inversiones']);
  }

  irAVentaAgrupada(): void {
    this.router.navigate(['/venta-agrupada']);
  }
}
