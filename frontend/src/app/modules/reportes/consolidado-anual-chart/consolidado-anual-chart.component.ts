import { Component, OnInit, ViewChild, ElementRef, AfterViewInit, ChangeDetectorRef, OnDestroy, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MessageService } from 'primeng/api';
import { RecuperacionAnualService, RecuperacionAnualItem } from '../../../core/recuperacion-anual.service';
import { GananciaAnualService, GananciaAnualItem } from '../../../core/ganancia-anual.service';
import { ToastModule } from 'primeng/toast';
import { ButtonModule } from 'primeng/button';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { Chart, registerables } from 'chart.js/auto';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { createStackedTooltipOptions } from '../../../core/utils/chart-options.util';
import { LayoutService } from '../../../core/layout.service';
import { Subscription, forkJoin } from 'rxjs';

Chart.register(...registerables);
Chart.register(ChartDataLabels);

@Component({
  selector: 'app-consolidado-anual-chart',
  standalone: true,
  imports: [
    CommonModule,
    ToastModule,
    ButtonModule,
    ProgressSpinnerModule
  ],
  providers: [MessageService],
  templateUrl: './consolidado-anual-chart.component.html',
  styleUrls: ['./consolidado-anual-chart.component.css']
})
export class ConsolidadoAnualChartComponent implements OnInit, AfterViewInit, OnDestroy, OnChanges {
  loading = false;
  hasData = false;

  datosInteres: RecuperacionAnualItem[] = [];
  datosGanancia: GananciaAnualItem[] = [];

  chartData: any;
  chartOptions: any;
  chart: any;

  @Input() active: boolean = false;
  private hasInitialized: boolean = false;

  @ViewChild('chartCanvas') chartCanvas!: ElementRef<HTMLCanvasElement>;

  private layoutSubscription: Subscription | null = null;

  constructor(
    private recuperacionAnualService: RecuperacionAnualService,
    private gananciaAnualService: GananciaAnualService,
    private messageService: MessageService,
    private cdr: ChangeDetectorRef,
    private layoutService: LayoutService
  ) {}

  ngOnInit(): void {
    this.setupLayoutListener();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['active'] && changes['active'].currentValue === true) {
      this.onTabActivate();
    }
  }

  public onTabActivate(): void {
    if (!this.hasInitialized) {
      this.loadDatos();
      this.hasInitialized = true;
    } else {
      setTimeout(() => {
        if (this.chart) {
          this.chart.resize();
        }
      }, 100);
    }
  }

  setupLayoutListener(): void {
    this.layoutSubscription = this.layoutService.sidebarCollapsed$.subscribe(() => {
      setTimeout(() => {
        if (this.chart) {
          this.chart.resize();
        }
      }, 350);
    });
  }

  ngAfterViewInit(): void {
    if (this.active) {
      this.onTabActivate();
    }
  }

  tryInitChart(): void {
    if (!this.chartCanvas || !this.chartCanvas.nativeElement) {
      return;
    }
    if (!this.hasData) {
      return;
    }
    this.initChart();
  }

  loadDatos(): void {
    this.loading = true;
    
    // Perform both API calls simultaneously
    forkJoin({
      intereses: this.recuperacionAnualService.getRecuperacionAnual(1), // Asumiendo historico=1 como en el otro chart
      ganancias: this.gananciaAnualService.getGananciaAnual()
    }).subscribe({
      next: (responses) => {
        this.datosInteres = responses.intereses;
        this.datosGanancia = responses.ganancias;
        
        this.hasData = this.datosInteres.length > 0 || this.datosGanancia.length > 0;
        this.loading = false;

        this.cdr.detectChanges();
        setTimeout(() => {
          this.tryInitChart();
        }, 100);
      },
      error: (err) => {
        console.error('Error al cargar datos:', err);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'Error al cargar datos combinados'
        });
        this.loading = false;
      }
    });
  }

  initChart(): void {
    if (!this.chartCanvas || !this.chartCanvas.nativeElement) return;
    const canvas = this.chartCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Obtener todos los años únicos de ambos datasets
    const yearsSet = new Set<number>();
    this.datosInteres.forEach(d => yearsSet.add(Number(d.anio)));
    this.datosGanancia.forEach(d => yearsSet.add(Number(d.anio)));
    const labels = Array.from(yearsSet).sort();

    // 1. Dataset de Intereses (Base)
    const dataIntereses = labels.map(anio => {
      const item = this.datosInteres.find(d => Number(d.anio) === anio);
      return item ? Number(item.interes) : 0;
    });

    const datasets: any[] = [
      {
        label: 'Intereses',
        data: dataIntereses,
        backgroundColor: '#f59e0b', // Naranja/Dorado para intereses
        borderColor: this.darkenColor('#f59e0b', 20),
        borderWidth: 1,
        barPercentage: 0.95,
        categoryPercentage: 0.95
      }
    ];

    // 2. Datasets de Ventas (Apilados encima)
    let tiposVenta = Array.from(new Set(this.datosGanancia.map(item => item.tipo_venta)));
    
    // Ordenar por ganancia total
    tiposVenta.sort((a, b) => {
      const sumA = this.datosGanancia.filter(d => d.tipo_venta === a).reduce((sum, curr) => sum + Number(curr.ganancia), 0);
      const sumB = this.datosGanancia.filter(d => d.tipo_venta === b).reduce((sum, curr) => sum + Number(curr.ganancia), 0);
      return sumB - sumA;
    });

    const colors = this.generateColors(tiposVenta.length);

    tiposVenta.forEach((tipo, index) => {
      const dataForTipo = labels.map(anio => {
        const item = this.datosGanancia.find(d => Number(d.anio) === anio && d.tipo_venta === tipo);
        return item ? Number(item.ganancia) : 0;
      });

      datasets.push({
        label: tipo,
        data: dataForTipo,
        backgroundColor: colors[index],
        borderColor: this.darkenColor(colors[index], 20),
        borderWidth: 1,
        barPercentage: 0.95,
        categoryPercentage: 0.95
      });
    });

    this.chartData = {
      labels: labels,
      datasets: datasets
    };

    // Calcular el total máximo apilado por año para dar margen superior y evitar superposición con la leyenda
    const maxStackedTotal = labels.reduce((maxVal, _, idx) => {
      const yearSum = datasets.reduce((sum, ds) => sum + (Number(ds.data[idx]) || 0), 0);
      return Math.max(maxVal, yearSum);
    }, 0);

    const legendMarginPlugin = {
      id: 'legendMargin',
      beforeInit(chart: any) {
        const originalFit = chart.legend.fit;
        chart.legend.fit = function fit() {
          originalFit.bind(chart.legend)();
          this.height += 20;
        };
      }
    };

    this.chartOptions = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      layout: {
        autoPadding: true,
        padding: { top: 10, right: 10, bottom: 5, left: 5 }
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            padding: 16,
            boxWidth: 32
          }
        },
        datalabels: {
          display: (context: any) => {
            const chart = context.chart;
            let lastVisibleIndex = -1;
            for (let i = chart.data.datasets.length - 1; i >= 0; i--) {
              if (chart.isDatasetVisible(i)) {
                lastVisibleIndex = i;
                break;
              }
            }
            return context.datasetIndex === lastVisibleIndex;
          },
          anchor: 'end',
          align: 'top',
          offset: 4,
          formatter: (value: number, context: any) => {
            const chart = context.chart;
            let total = 0;
            chart.data.datasets.forEach((dataset: any, dsIdx: number) => {
              if (chart.isDatasetVisible(dsIdx)) {
                total += Number(dataset.data[context.dataIndex]) || 0;
              }
            });
            return total !== 0 ? this.formatCurrencyShort(total) : '';
          },
          font: { weight: 'bold', size: 12 },
          color: '#333'
        },
        tooltip: createStackedTooltipOptions('$')
      },
      scales: {
        x: {
          stacked: true,
          title: { display: true, text: 'Año', font: { size: 13, weight: 'bold' }, padding: { top: 4 } },
          grid: { display: false },
          ticks: { font: { size: 12 }, padding: 4 }
        },
        y: {
          stacked: true,
          title: { display: true, text: 'Valor (US$)', font: { size: 13, weight: 'bold' }, padding: { bottom: 4 } },
          grid: { color: '#e5e7eb' },
          ticks: {
            callback: (value: number) => this.formatCurrencyShort(value),
            font: { size: 11 },
            padding: 4
          },
          beginAtZero: true,
          suggestedMax: maxStackedTotal > 0 ? maxStackedTotal * 1.15 : undefined
        }
      }
    };

    if (this.chart) {
      this.chart.destroy();
    }

    try {
      this.chart = new Chart(ctx, {
        type: 'bar',
        data: this.chartData,
        options: this.chartOptions,
        plugins: [legendMarginPlugin]
      });
    } catch (error) {
      console.error('Error al crear el chart:', error);
    }
  }

  formatCurrency(value: number): string {
    return this.formatCurrencyShort(value) + ' US$';
  }

  formatCurrencyShort(value: number): string {
    return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  generateColors(count: number): string[] {
    const colors = ['#3b82f6', '#ef4444', '#22c55e', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'];
    const result: string[] = [];
    for (let i = 0; i < count; i++) {
      result.push(colors[i % colors.length]);
    }
    return result;
  }

  darkenColor(color: string, percent: number): string {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = (num >> 16) - amt;
    const G = (num >> 8 & 0x00FF) - amt;
    const B = (num & 0x0000FF) - amt;
    return '#' + (0x1000000 + (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 + (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 + (B < 255 ? B < 1 ? 0 : B : 255)).toString(16).slice(1);
  }

  ngOnDestroy(): void {
    if (this.layoutSubscription) {
      this.layoutSubscription.unsubscribe();
    }
    if (this.chart) {
      this.chart.destroy();
    }
  }
}
