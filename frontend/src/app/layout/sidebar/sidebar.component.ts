import { Component, OnInit, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';

export interface MenuItem {
  title: string;
  icon: string;
  path: string;
  children?: MenuItem[];
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css'
})
export class SidebarComponent implements OnInit {
  isCollapsed = false;
  currentPath = '';
  expandedMenuItems: Set<string> = new Set();

  @Output() sidebarToggle = new EventEmitter<boolean>();

  menuItems: MenuItem[] = [
    {
      title: 'Resumen Diario Bolsa',
      icon: 'bi-journal-bookmark-fill',
      path: '/reportes/resumen-diario-bolsa',
      children: [
        {
          title: 'Descarga Archivos BVQ',
          icon: 'bi-cloud-arrow-down-fill',
          path: '/descarga-bvq'
        },
        {
          title: 'Descarga Archivos BVG',
          icon: 'bi-building-fill-down',
          path: '/descarga-bvg'
        },
        {
          title: 'Radar Renta Variable',
          icon: 'bi-radar',
          path: '/renta-variable/radar-oportunidades'
        },
        {
          title: 'Radar Renta Fija',
          icon: 'bi-shield-lock-fill',
          path: '/renta-fija/radar-deuda'
        },
        {
          title: 'Radar Notas de Crédito',
          icon: 'bi-receipt-cutoff',
          path: '/notas-credito/radar-oportunidades'
        },
        {
          title: 'Historial de acciones',
          icon: 'bi-clock-history',
          path: '/reportes/historico-acciones'
        },
        {
          title: 'Libro de Órdenes (Ofertas/Dem.)',
          icon: 'bi-layers-half',
          path: '/renta-variable/libro-ordenes'
        },
        {
          title: 'Análisis Bolsa R. Variable',
          icon: 'bi-graph-up-arrow',
          path: '/renta-variable/resumen-diario-bolsa'
        },
        {
          title: 'Análisis Bolsa R. Fija',
          icon: 'bi-bank',
          path: '/reportes/resumen-diario-bolsa'
        }
      ]
    },
    {
      title: 'Renta Fija',
      icon: 'bi-currency-dollar',
      path: '/inversiones',
      children: [
        {
          title: 'Gestión de Inversiones',
          icon: 'bi-list-check',
          path: '/inversiones'
        },
        {
          title: 'Instrumentos',
          icon: 'bi-collection',
          path: '/instrumentos'
        },
        {
          title: 'Generación de Tablas',
          icon: 'bi-table',
          path: '/amortizaciones/generacion'
        },
        {
          title: 'Ventas de Inversiones',
          icon: 'bi-currency-exchange',
          path: '/ventas-inversion'
        },
        {
          title: 'Amortizaciones',
          icon: 'bi-calculator',
          path: '/amortizaciones'
        },
        {
          title: 'Carga Liquidaciones PDF',
          icon: 'bi-file-earmark-arrow-up',
          path: '/notas-credito/importar-pdf'
        }
      ]
    },
    {
      title: 'Renta Variable',
      icon: 'bi-activity',
      path: '/renta-variable',
      children: [
        {
          title: 'Portafolio',
          icon: 'bi-briefcase',
          path: '/renta-variable/portafolio'
        },
        {
          title: 'Evolución Acciones',
          icon: 'bi-bar-chart-line',
          path: '/renta-variable/evolucion-acciones'
        },
        {
          title: 'Canal Bursátil & Proyecciones',
          icon: 'bi-bezier2',
          path: '/renta-variable/canal-bursatil'
        },
        {
          title: 'Operaciones',
          icon: 'bi-arrow-left-right',
          path: '/renta-variable/operaciones'
        },
        {
          title: 'Carga Liquidaciones PDF',
          icon: 'bi-file-earmark-arrow-up',
          path: '/renta-variable/importar-pdf'
        },
        {
          title: 'Dividendos',
          icon: 'bi-gift',
          path: '/renta-variable/dividendos'
        },
        {
          title: 'Análisis de Ventas',
          icon: 'bi-cash-coin',
          path: '/renta-variable/analisis-ventas'
        },
        {
          title: 'Dashboard Portafolio',
          icon: 'bi-speedometer2',
          path: '/renta-variable/dashboard-portfolio'
        },
        {
          title: 'Análisis de Mercado',
          icon: 'bi-pie-chart',
          path: '/renta-variable/dashboard-mercado'
        },
        {
          title: 'Valoración Histórica Acciones',
          icon: 'bi-clock-history',
          path: '/reportes/valoracion-historica-acciones'
        }
      ]
    },
    {
      title: 'Notas de Crédito',
      icon: 'bi-receipt',
      path: '/venta-agrupada',
      children: [
        {
          title: 'Radar de Oportunidades',
          icon: 'bi-radar',
          path: '/notas-credito/radar-oportunidades'
        },
        {
          title: 'Curva de Descuento (Tramos)',
          icon: 'bi-bezier2',
          path: '/notas-credito/curva-descuento'
        },
        {
          title: 'Listado de Ventas',
          icon: 'bi-list-ul',
          path: '/ventas-notas-credito'
        },
        {
          title: 'Carga Liquidaciones PDF',
          icon: 'bi-file-earmark-arrow-up',
          path: '/notas-credito/importar-pdf'
        },
        {
          title: 'Venta Notas Crédito',
          icon: 'bi-layers',
          path: '/venta-agrupada'
        },
        {
          title: 'Análisis de Rendimiento',
          icon: 'bi-percent',
          path: '/notas-credito/analisis-rendimiento'
        }
      ]
    },
    {
      title: 'Contabilidad',
      icon: 'bi-calculator',
      path: '/contabilidad',
      children: [
        {
          title: 'Movimientos de Capital',
          icon: 'bi-cash-coin',
          path: '/movimientos-capital'
        },
        {
          title: 'Otros Valores',
          icon: 'bi-wallet2',
          path: '/otros-valores'
        }
      ]
    },
    {
      title: 'Reportes',
      icon: 'bi-file-earmark-bar-graph',
      path: '/reportes',
      children: [
        {
          title: 'Patrimonio Consolidado',
          icon: 'bi-wallet2',
          path: '/reportes/patrimonio-consolidado'
        },
        {
          title: 'Vencimientos Semanales',
          icon: 'bi-calendar-week',
          path: '/reportes/vencimientos-semanales'
        },
        {
          title: 'Vencimientos Mensuales',
          icon: 'bi-calendar-month',
          path: '/reportes/vencimientos-mensuales'
        },
        {
          title: 'Flujo Capital',
          icon: 'bi-cash-coin',
          path: '/reportes/flujo-capital-consolidado'
        },
        {
          title: 'Recuperación Anual',
          icon: 'bi-cash-stack',
          path: '/reportes/recuperacion-anual'
        },
        {
          title: 'Rendimiento Anual',
          icon: 'bi-percent',
          path: '/reportes/proyeccion-interes-anual'
        },
        {
          title: 'Dashboard de Gráficos',
          icon: 'bi-bar-chart-steps',
          path: '/reportes/dashboard-inversiones'
        },
        {
          title: 'Histórico de Capital',
          icon: 'bi-clock-history',
          path: '/reportes/historico-patrimonio'
        },
        {
          title: 'Tendencias Analíticas',
          icon: 'bi-activity',
          path: '/reportes/tendencias-historicas'
        },
        {
          title: 'Resumen Gerencial PDF',
          icon: 'bi-file-earmark-pdf',
          path: '/reportes/resumen-gerencial'
        }
      ]
    },
    {
      title: 'Mensajes IA',
      icon: 'bi-chat-quote-fill',
      path: '/mensajes-ia'
    },

    {
      title: 'Datos Maestros',
      icon: 'bi-database',
      path: '',
      children: [
        {
          title: 'Catálogos',
          icon: 'bi-tags',
          path: '/catalogos'
        },
        {
          title: 'Personas',
          icon: 'bi-people',
          path: '/personas'
        },
        {
          title: 'Grupos Familiares',
          icon: 'bi-house-heart',
          path: '/grupos-familiares'
        },
        {
          title: 'Emisores',
          icon: 'bi-building',
          path: '/emisores'
        },
        {
          title: 'Cuentas Bancarias',
          icon: 'bi-bank',
          path: '/cuentas-bancarias'
        },
        {
          title: 'Histórico Patrimonio',
          icon: 'bi-wallet2',
          path: '/historico-patrimonio'
        }
      ]
    },
    {
      title: 'Administración',
      icon: 'bi-gear',
      path: '/administracion',
      children: [
        {
          title: 'Usuarios',
          icon: 'bi-person-badge',
          path: '/usuarios'
        },
        {
          title: 'Configuración',
          icon: 'bi-gear-fill',
          path: '/configuracion'
        }
      ]
    }
  ];

  constructor(
    private router: Router
  ) { }

  ngOnInit(): void {
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: any) => {
      this.currentPath = event.urlAfterRedirects;
    });
  }

  toggleSidebar(): void {
    this.isCollapsed = !this.isCollapsed;
    this.sidebarToggle.emit(this.isCollapsed);
  }

  handleMenuClick(item: MenuItem, event: Event): void {
    if (this.isCollapsed) {
      event.preventDefault();
      // Expand sidebar
      this.isCollapsed = false;
      this.sidebarToggle.emit(false);

      // Expand the corresponding submenu if it has children
      if (item.children) {
        setTimeout(() => {
          this.expandedMenuItems.add(item.title);
        }, 50); // Small delay to allow sidebar expansion to start
      }
    } else {
      // When sidebar is expanded, toggle submenu for items with children
      if (item.children) {
        event.preventDefault();
        this.toggleMenuItem(item);
      }
    }
  }

  toggleMenuItem(item: MenuItem): void {
    const key = item.title;
    if (this.expandedMenuItems.has(key)) {
      this.expandedMenuItems.delete(key);
    } else {
      this.expandedMenuItems.add(key);
    }
  }

  isActive(path: string): boolean {
    return this.currentPath === path || this.currentPath.startsWith(path + '/');
  }

  isExpanded(item: MenuItem): boolean {
    if (!item.children) return false;
    return this.expandedMenuItems.has(item.title) || item.children.some(child => this.isActive(child.path));
  }
}
