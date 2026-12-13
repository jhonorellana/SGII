import { Routes } from '@angular/router';
import { LoginComponent } from './auth/login/login.component';
import { TendenciasHistoricasComponent } from './dashboard/tendencias-historicas/tendencias-historicas.component';
import { MainLayoutComponent } from './layout/main-layout/main-layout.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { CatalogoListComponent } from './modules/catalogos/catalogo-list/catalogo-list.component';
import { CatalogoFormComponent } from './modules/catalogos/catalogo-form/catalogo-form.component';
import { CatalogoValorListComponent } from './modules/catalogos/catalogo-valor-list/catalogo-valor-list.component';
import { CatalogoValorFormComponent } from './modules/catalogos/catalogo-valor-form/catalogo-valor-form.component';
import { PersonaListComponent } from './modules/personas/persona-list/persona-list.component';
import { GrupoFamiliarListComponent } from './modules/grupos-familiares/grupo-familiar-list/grupo-familiar-list.component';
import { EmisorListComponent } from './modules/emisores/emisor-list/emisor-list.component';
import { InstrumentoListComponent } from './modules/instrumentos/instrumento-list/instrumento-list.component';
import { InversionListComponent } from './modules/inversiones/inversion-list/inversion-list.component';
import { AmortizacionListComponent } from './modules/amortizaciones/amortizacion-list/amortizacion-list.component';
import { AmortizacionGeneracionComponent } from './modules/amortizaciones/amortizacion-generacion/amortizacion-generacion.component';
import { VencimientosMensualesComponent } from './modules/reportes/vencimientos-mensuales/vencimientos-mensuales.component';
import { VencimientosSemanalesComponent } from './modules/reportes/vencimientos-semanales/vencimientos-semanales.component';
import { PatrimonioConsolidadoComponent } from './modules/reportes/patrimonio-consolidado/patrimonio-consolidado.component';
import { FlujoCapitalConsolidadoComponent } from './modules/reportes/flujo-capital-consolidado/flujo-capital-consolidado.component';
import { RecuperacionAnualComponent } from './modules/reportes/recuperacion-anual/recuperacion-anual.component';
import { ProyeccionInteresAnualComponent } from './modules/reportes/proyeccion-interes-anual/proyeccion-interes-anual.component';
import { OtrosValoresListComponent } from './modules/otros-valores/otros-valores-list/otros-valores-list.component';
import { CuentaBancariaListComponent } from './modules/cuentas-bancarias/cuenta-bancaria-list/cuenta-bancaria-list.component';
import { MovimientoCapitalListComponent } from './modules/movimientos-capital/movimiento-capital-list/movimiento-capital-list.component';
import { VentaInversionListComponent } from './modules/ventas-inversion/venta-inversion-list/venta-inversion-list.component';
import { VentaNotasCreditoListComponent } from './modules/venta-notas-credito/venta-notas-credito-list/venta-notas-credito-list.component';
import { AnalisisNotasCreditoComponent } from './modules/venta-notas-credito/analisis-notas-credito/analisis-notas-credito.component';
import { ImportarPdfComponent } from './modules/notas-credito/importar-pdf/importar-pdf.component';
import { VentaAgrupadaComponent } from './modules/venta-agrupada/venta-agrupada.component';
import { DashboardInversionesComponent } from './modules/reportes/dashboard-inversiones/dashboard-inversiones.component';
import { HistoricoAccionesComponent } from './modules/reportes/historico-acciones/historico-acciones.component';
import { ValoracionHistoricaAccionesComponent } from './modules/reportes/valoracion-historica-acciones/valoracion-historica-acciones.component';
import { ResumenDiarioBolsaComponent } from './modules/reportes/resumen-diario-bolsa/resumen-diario-bolsa.component';
import { HistoricoPatrimonioListComponent } from './modules/historico-patrimonio/historico-patrimonio-list/historico-patrimonio-list.component';
import { HistoricoPatrimonioReportComponent } from './modules/reportes/historico-patrimonio-report/historico-patrimonio-report.component';
import { AuthGuard } from './core/auth.guard';
import { PortafolioListComponent } from './modules/renta-variable/portafolio/portafolio-list.component';
import { EvolucionAccionesPortafolioComponent } from './modules/renta-variable/evolucion-acciones-portafolio/evolucion-acciones-portafolio.component';
import { OperacionListComponent } from './modules/renta-variable/operaciones/operacion-list.component';
import { DividendoListComponent } from './modules/renta-variable/dividendos/dividendo-list.component';
import { AnalisisVentaAccionComponent } from './modules/renta-variable/analisis-ventas/analisis-ventas.component';
import { ImportarPdfAccionesComponent } from './modules/renta-variable/importar-pdf/importar-pdf-acciones.component';
import { PortfolioDashboardComponent } from './modules/portfolio/portfolio-dashboard/portfolio-dashboard.component';
import { MarketAnalysisDashboardComponent } from './modules/portfolio/market-analysis-dashboard/market-analysis-dashboard.component';
import { ResumenGerencialComponent } from './reportes/resumen-gerencial/resumen-gerencial.component';
import { BvqDownloaderComponent } from './modules/bvq-downloader/bvq-downloader.component';
import { BvgDownloaderComponent } from './modules/bvg-downloader/bvg-downloader.component';
import { MensajeriaIaComponent } from './modules/mensajeria-ia/mensajeria-ia.component';

import { DividendRadarComponent } from './modules/dividend-radar/dividend-radar.component';
import { FixedIncomeRadarComponent } from './modules/fixed-income-radar/fixed-income-radar.component';
import { NotasCreditoRadarComponent } from './modules/notas-credito-radar/notas-credito-radar.component';
import { NotasCreditoCurvaComponent } from './modules/notas-credito-curva/notas-credito-curva.component';
import { CanalBursatilComponent } from './modules/renta-variable/canal-bursatil/canal-bursatil.component';
import { LibroOrdenesComponent } from './modules/renta-variable/libro-ordenes/libro-ordenes.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [AuthGuard],
    children: [
      { path: 'dashboard', component: DashboardComponent },
      { path: 'descarga-bvq', component: BvqDownloaderComponent },
      { path: 'descarga-bvg', component: BvgDownloaderComponent },
      { path: 'mensajes-ia', component: MensajeriaIaComponent },
      { path: 'catalogos', component: CatalogoListComponent },
      { path: 'catalogos/new', component: CatalogoFormComponent },
      { path: 'catalogos/:id/edit', component: CatalogoFormComponent },
      { path: 'catalogos/:id/valores', component: CatalogoValorListComponent },
      { path: 'catalogos/:id/valores/new', component: CatalogoValorFormComponent },
      { path: 'catalogos/:id/valores/:valorId/edit', component: CatalogoValorFormComponent },
      { path: 'personas', component: PersonaListComponent },
      { path: 'grupos-familiares', component: GrupoFamiliarListComponent },
      { path: 'emisores', component: EmisorListComponent },
      { path: 'instrumentos', component: InstrumentoListComponent },
      { path: 'inversiones', component: InversionListComponent },
      { path: 'amortizaciones', component: AmortizacionListComponent },
      { path: 'amortizaciones/generacion', component: AmortizacionGeneracionComponent },
      { path: 'reportes/vencimientos-mensuales', component: VencimientosMensualesComponent },
      { path: 'reportes/vencimientos-semanales', component: VencimientosSemanalesComponent },
      { path: 'reportes/patrimonio-consolidado', component: PatrimonioConsolidadoComponent },
      { path: 'reportes/flujo-capital-consolidado', component: FlujoCapitalConsolidadoComponent },
      { path: 'reportes/recuperacion-anual', component: RecuperacionAnualComponent },
      { path: 'reportes/proyeccion-interes-anual', component: ProyeccionInteresAnualComponent },
      { path: 'reportes/dashboard-inversiones', component: DashboardInversionesComponent },
      { path: 'reportes/historico-acciones', component: HistoricoAccionesComponent },
      { path: 'reportes/valoracion-historica-acciones', component: ValoracionHistoricaAccionesComponent },
      { path: 'reportes/resumen-diario-bolsa', component: ResumenDiarioBolsaComponent },
      { path: 'reportes/historico-patrimonio', component: HistoricoPatrimonioReportComponent },
      { path: 'reportes/tendencias-historicas', component: TendenciasHistoricasComponent },
      { path: 'reportes/resumen-gerencial', component: ResumenGerencialComponent },
      { path: 'historico-patrimonio', component: HistoricoPatrimonioListComponent },
      { path: 'otros-valores', component: OtrosValoresListComponent },
      { path: 'cuentas-bancarias', component: CuentaBancariaListComponent },
      { path: 'movimientos-capital', component: MovimientoCapitalListComponent },
      { path: 'ventas-inversion', component: VentaInversionListComponent },
      // { path: 'ventas-inversion/nueva', component: VentaInversionNewComponent },
      { path: 'venta-agrupada', component: VentaAgrupadaComponent },
      { path: 'ventas-notas-credito', component: VentaNotasCreditoListComponent },
      { path: 'notas-credito/radar-oportunidades', component: NotasCreditoRadarComponent },
      { path: 'notas-credito/curva-descuento', component: NotasCreditoCurvaComponent },
      { path: 'notas-credito/analisis-rendimiento', component: AnalisisNotasCreditoComponent },
      { path: 'notas-credito/importar-pdf', component: ImportarPdfComponent },
      { path: 'renta-variable/portafolio', component: PortafolioListComponent },
      { path: 'renta-variable/evolucion-acciones', component: EvolucionAccionesPortafolioComponent },
      { path: 'renta-variable/canal-bursatil', component: CanalBursatilComponent },
      { path: 'renta-variable/libro-ordenes', component: LibroOrdenesComponent },
      { path: 'renta-variable/operaciones', component: OperacionListComponent },
      { path: 'renta-variable/dividendos', component: DividendoListComponent },
      { path: 'renta-variable/analisis-ventas', component: AnalisisVentaAccionComponent },
      { path: 'renta-variable/importar-pdf', component: ImportarPdfAccionesComponent },
      { path: 'renta-variable/dashboard-portfolio', component: PortfolioDashboardComponent },
      { path: 'renta-variable/dashboard-mercado', component: MarketAnalysisDashboardComponent },
      { path: 'renta-variable/resumen-diario-bolsa', component: ResumenDiarioBolsaComponent },
      { path: 'renta-variable/radar-oportunidades', component: DividendRadarComponent },
      { path: 'renta-fija/radar-deuda', component: FixedIncomeRadarComponent },
      { path: '', redirectTo: '/dashboard', pathMatch: 'full' }
    ]
  },
  { path: '**', redirectTo: '/dashboard' }
];
