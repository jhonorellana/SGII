<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\API\AuthController;
use App\Http\Controllers\API\CatalogoController;
use App\Http\Controllers\API\CatalogoValorController;
use App\Http\Controllers\API\PersonaController;
use App\Http\Controllers\API\GrupoFamiliarController;
use App\Http\Controllers\API\EmisorController;
use App\Http\Controllers\API\InstrumentoController;
use App\Http\Controllers\API\InversionController;
use App\Http\Controllers\API\InversionPdfImportController;
use App\Http\Controllers\API\AmortizacionController;
use App\Http\Controllers\API\AmortizacionGeneracionController;
use App\Http\Controllers\API\VencimientosMensualesController;
use App\Http\Controllers\API\VencimientosSemanalesController;
use App\Http\Controllers\API\OtroValorController;
use App\Http\Controllers\API\PatrimonioController;
use App\Http\Controllers\API\FlujoCapitalController;
use App\Http\Controllers\API\RecuperacionAnualController;
use App\Http\Controllers\API\CuentaBancariaController;
use App\Http\Controllers\API\MovimientoCapitalController;
use App\Http\Controllers\API\VentaInversionController;
use App\Http\Controllers\API\VentaInversionDetalleController;
use App\Http\Controllers\API\SharesHistoryController;
use App\Http\Controllers\API\ResumenBolsaController;
use App\Http\Controllers\API\HistoricoPatrimonioController;
use App\Http\Controllers\API\AccionOperacionController;
use App\Http\Controllers\API\AccionPdfImportController;
use App\Http\Controllers\API\AccionDividendoController;
use App\Http\Controllers\API\AccionPosicionController;
use App\Http\Controllers\HistoricoIndicadorController;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
|
| Here is where you can register API routes for your application. These
| routes are loaded by the RouteServiceProvider and all of them will
| be assigned to the "api" middleware group. Make something great!
|
*/

// Rutas de autenticación
Route::post('/login', [AuthController::class, 'login']);
Route::post('/logout', [AuthController::class, 'logout']);
Route::get('/me', [AuthController::class, 'me']);

// Rutas de Catálogos (temporalmente sin autenticación para pruebas)
Route::apiResource('catalogos', CatalogoController::class);
Route::get('catalogos/{codigo}/valores', [CatalogoController::class, 'getValoresByCodigo']);

// Rutas de Valores de Catálogo (temporalmente sin autenticación para pruebas)
Route::apiResource('catalogo-valores', CatalogoValorController::class);
Route::get('catalogo-valores/catalogo/{idCatalogo}', [CatalogoValorController::class, 'getByCatalogo']);
Route::patch('catalogo-valores/{id}/toggle-active', [CatalogoValorController::class, 'toggleActive']);

// Rutas de Otros Valores (temporalmente sin autenticación para pruebas)
Route::get('otros-valores/tipos', [OtroValorController::class, 'getTipos']);
Route::get('otros-valores/grupo/{idGrupo}/resumen', [OtroValorController::class, 'getResumenByGrupo']);
Route::patch('otros-valores/{id}/toggle-active', [OtroValorController::class, 'toggleActive']);
Route::apiResource('otros-valores', OtroValorController::class);

// Rutas de Personas (temporalmente sin autenticación para pruebas)
Route::apiResource('personas', PersonaController::class);

// Rutas de Cuentas Bancarias (temporalmente sin autenticación para pruebas)
Route::apiResource('cuentas-bancarias', CuentaBancariaController::class);

// Rutas de Movimientos de Capital (temporalmente sin autenticación para pruebas)
Route::post('movimientos-capital/conciliar-lote', [MovimientoCapitalController::class, 'conciliarLote']);
Route::apiResource('movimientos-capital', MovimientoCapitalController::class);
Route::get('movimientos-capital/saldo-esperado', [MovimientoCapitalController::class, 'getSaldoEsperado']);
Route::get('movimientos-capital/estado-cuenta', [MovimientoCapitalController::class, 'getEstadoCuenta']);
Route::get('movimientos-capital/discrepancias', [MovimientoCapitalController::class, 'getDiscrepancias']);
Route::get('movimientos-capital/reporte-cuenta', [MovimientoCapitalController::class, 'getReportePorCuenta']);

// Rutas de Ventas de Inversiones (temporalmente sin autenticación para pruebas)
// Rutas específicas primero
Route::get('ventas-inversion/posiciones-vendibles', [VentaInversionController::class, 'getPosicionesVendibles']);
Route::get('ventas-inversion/posicion/{idInstrumento}/{idPropietario}/info', [VentaInversionController::class, 'getInfoPosicion']);
Route::get('ventas-inversion/instrumentos-activos', [VentaInversionController::class, 'getInstrumentosActivos']);
Route::get('ventas-inversion/instrumento/{idInstrumento}/info', [VentaInversionController::class, 'getInfoInstrumento']);
Route::post('ventas-inversion/registrar-venta', [VentaInversionController::class, 'registrarVentaInversion']);
Route::post('ventas-inversion/parse-pdf', [VentaInversionController::class, 'parsePdf']);
Route::post('ventas-inversion/calcular-utilidad', [VentaInversionController::class, 'calcularUtilidad']);
Route::post('ventas-inversion/venta-agrupada', [VentaInversionController::class, 'storeVentaAgrupada']);
Route::post('ventas-inversion/calcular-resumen-compra', [VentaInversionController::class, 'calcularResumenCompra']);
Route::post('ventas-inversion/previsualizar-venta-agrupada', [VentaInversionController::class, 'previsualizarVentaAgrupada']);
// Rutas RESTful después
Route::apiResource('ventas-inversion', VentaInversionController::class);

// Rutas de Detalles de Ventas de Inversiones (temporalmente sin autenticación para pruebas)
Route::apiResource('ventas-inversion-detalles', VentaInversionDetalleController::class);
Route::get('ventas-inversion-detalles/venta/{id_venta_inversion}', [VentaInversionDetalleController::class, 'getByVenta']);

// Rutas de Grupos Familiares (temporalmente sin autenticación para pruebas)
Route::apiResource('grupos-familiares', GrupoFamiliarController::class);

// Rutas de Emisores (temporalmente sin autenticación para pruebas)
Route::apiResource('emisores', EmisorController::class);

// Rutas de Instrumentos (temporalmente sin autenticación para pruebas)
Route::apiResource('instrumentos', InstrumentoController::class);

// Rutas de Histórico de Patrimonio (temporalmente sin autenticación para pruebas)
Route::apiResource('historico-patrimonio', HistoricoPatrimonioController::class);

// Rutas de Importación de Inversiones desde PDF
Route::post('inversiones/importar-pdf/preview', [InversionPdfImportController::class, 'preview']);
Route::post('inversiones/importar-pdf/confirm', [InversionPdfImportController::class, 'confirm']);

// Rutas de Inversiones (temporalmente sin autenticación para pruebas)
Route::apiResource('inversiones', InversionController::class);

// Rutas de Amortizaciones (temporalmente sin autenticación para pruebas)
Route::get('amortizaciones/proximas', [AmortizacionController::class, 'getProximas']);
Route::post('amortizaciones/cambiar-fecha-grupo', [AmortizacionController::class, 'cambiarFechaGrupo']);
Route::apiResource('amortizaciones', AmortizacionController::class);
Route::get('amortizaciones/inversion/{idInversion}', [AmortizacionController::class, 'getByInversion']);
Route::post('amortizaciones/desactivar-por-fecha-inversion', [AmortizacionController::class, 'desactivarPorFechaInversion']);
Route::post('amortizaciones/{id}/pago-parcial', [AmortizacionController::class, 'pagoParcial']);
Route::get('amortizaciones/{id}/historial-pagos', [AmortizacionController::class, 'obtenerHistorialPagos']);
Route::get('amortizaciones/{id}/cuotas-relacionadas-vencimiento', [AmortizacionController::class, 'obtenerCuotasRelacionadasVencimiento']);

// Rutas de Generación de Amortizaciones (temporalmente sin autenticación para pruebas)
Route::post('amortizaciones/generar', [AmortizacionGeneracionController::class, 'generar']);
Route::get('amortizaciones/parametros/{id_inversion}', [AmortizacionGeneracionController::class, 'getParametros']);
Route::post('amortizaciones/previsualizar', [AmortizacionGeneracionController::class, 'previsualizar']);
Route::delete('amortizaciones/eliminar/{id_inversion}', [AmortizacionGeneracionController::class, 'eliminar']);

// Rutas de Reportes de Vencimientos Mensuales (temporalmente sin autenticación para pruebas)
Route::get('reportes/vencimientos-mensuales', [VencimientosMensualesController::class, 'getVencimientosMensuales']);
Route::get('reportes/vencimientos-mensuales/exportar/excel', [VencimientosMensualesController::class, 'exportarExcel']);
Route::get('reportes/vencimientos-mensuales/exportar/pdf', [VencimientosMensualesController::class, 'exportarPDF']);

// Rutas de Reportes de Vencimientos Semanales (temporalmente sin autenticación para pruebas)
Route::get('reportes/vencimientos-semanales', [VencimientosSemanalesController::class, 'getVencimientosSemanales']);
Route::get('reportes/vencimientos-semanales/exportar/excel', [VencimientosSemanalesController::class, 'exportarExcel']);
Route::get('reportes/vencimientos-semanales/exportar/pdf', [VencimientosSemanalesController::class, 'exportarPDF']);
Route::get('reportes/vencimientos-semanales/detalle', [VencimientosSemanalesController::class, 'getDetalleVencimientosSemanales']);

// Rutas de Reportes de Patrimonio Consolidado (temporalmente sin autenticación para pruebas)
Route::get('reportes/patrimonio/consolidado', [PatrimonioController::class, 'getPatrimonioConsolidado']);
Route::get('reportes/patrimonio/consolidado/detalle', [PatrimonioController::class, 'getDetalleComponente']);
Route::get('reportes/patrimonio/consolidado/exportar/excel', [PatrimonioController::class, 'exportarExcel']);
Route::get('reportes/patrimonio/consolidado/exportar/pdf', [PatrimonioController::class, 'exportarPDF']);

// Rutas de Reportes de Flujo de Capital Consolidado (temporalmente sin autenticación para pruebas)
Route::get('reportes/flujo-capital', [FlujoCapitalController::class, 'getFlujoCapital']);
Route::get('reportes/flujo-capital/detalle', [FlujoCapitalController::class, 'getDetalleFlujoCapital']);
Route::get('reportes/flujo-capital/exportar/excel', [FlujoCapitalController::class, 'exportarExcel']);
Route::get('reportes/flujo-capital/exportar/pdf', [FlujoCapitalController::class, 'exportarPDF']);

// Rutas de Reportes de Recuperación Anual
Route::get('reportes/recuperacion-anual', [App\Http\Controllers\API\RecuperacionAnualController::class, 'getRecuperacionAnual']);

// Rutas de Reportes de Ganancia Anual
Route::get('reportes/ganancia-anual', [App\Http\Controllers\API\GananciaAnualController::class, 'getGananciaAnual']);

// Rutas de Reportes de Historial de Acciones
Route::get('reportes/historico-acciones/emisores', [SharesHistoryController::class, 'getEmisores']);
Route::get('reportes/historico-acciones', [SharesHistoryController::class, 'getHistoricoAcciones']);
Route::get('reportes/historico-acciones/portafolio', [SharesHistoryController::class, 'getHistoricoPortafolio']);
Route::get('reportes/historico-acciones/detalles', [SharesHistoryController::class, 'getDetallesDiarios']);
Route::get('reportes/valoracion-historica-acciones', [App\Http\Controllers\API\ValoracionHistoricaController::class, 'getValoracionHistorica']);

// Rutas de Reportes de Resumen Diario de Bolsa
Route::get('reportes/resumen-diario', [ResumenBolsaController::class, 'obtenerResumenDiario']);
Route::get('reportes/acciones-ultimo-cierre', [ResumenBolsaController::class, 'obtenerUltimoCierreAcciones']);

// Rutas de Renta Variable / Acciones
Route::post('acciones/importar-pdf/preview', [AccionPdfImportController::class, 'preview']);
Route::post('acciones/importar-pdf/confirm', [AccionPdfImportController::class, 'confirm']);
Route::apiResource('acciones/operaciones', AccionOperacionController::class);
Route::apiResource('acciones/dividendos', AccionDividendoController::class);
Route::get('acciones/posicion', [AccionPosicionController::class, 'index']);
Route::get('acciones/posicion/info', [AccionPosicionController::class, 'getSocioPosicion']);
Route::get('acciones/analisis-ventas', [App\Http\Controllers\API\AccionAnalisisVentasController::class, 'index']);

// Rutas protegidas (aquí irán las demás rutas)
Route::middleware('auth:sanctum')->group(function () {
    // Ejemplo: Route::get('/inversiones', 'InversionController@index');
});

// Rutas de Indicadores de Portafolio y Mercado (temporalmente sin autenticación para pruebas)
Route::get('portfolio/indicadores', [\App\Http\Controllers\Api\PortfolioIndicadoresController::class, 'index']);
Route::get('mercado/indicadores', [\App\Http\Controllers\Api\MercadoIndicadoresController::class, 'index']);

// Snapshot Histórico Indicadores
Route::get('historico-indicadores', [App\Http\Controllers\HistoricoIndicadorController::class, 'index']);
Route::post('historico-indicadores', [App\Http\Controllers\HistoricoIndicadorController::class, 'store']);

Route::match(['get', 'post'], '/utilidades/broma-diaria', [App\Http\Controllers\Utilidades\OpenAIController::class, 'getBromaDiaria']);
Route::get('/utilidades/openai/status', [App\Http\Controllers\Utilidades\OpenAIController::class, 'checkStatus']);
Route::match(['get', 'post'], '/utilidades/broma-cierre', [App\Http\Controllers\Utilidades\OpenAIController::class, 'getBromaCierre']);

// Rutas de Descarga e Importación de Archivos de la Bolsa de Valores de Quito (BVQ)
Route::post('bvq/descargar', [App\Http\Controllers\API\BvqDownloaderController::class, 'descargar']);
Route::post('bvq/descargar-modulo', [App\Http\Controllers\API\BvqDownloaderController::class, 'descargarModulo']);
Route::get('bvq/historial', [App\Http\Controllers\API\BvqDownloaderController::class, 'historial']);
Route::post('bvq/importar-acciones', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarAcciones']);
Route::post('bvq/importar-bonos', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarBonos']);
Route::post('bvq/importar-dividendos', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarDividendos']);
Route::post('bvq/importar-facturas', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarFacturas']);
Route::post('bvq/importar-genericos', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarGenericos']);
Route::post('bvq/importar-obligaciones', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarObligaciones']);
Route::post('bvq/importar-papeles', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarPapeles']);
Route::post('bvq/importar-titularizaciones', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarTitularizaciones']);
Route::post('bvq/importar-vector', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarVector']);
Route::post('bvq/importar-notas-credito', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarNotasCredito']);
Route::post('bvq/importar-maximos-minimos', [App\Http\Controllers\API\BvqDownloaderController::class, 'importarMaximosMinimos']);
Route::post('bvq/importar-libro-ordenes', [App\Http\Controllers\API\LibroOrdenesController::class, 'sync']);
Route::post('bvq/generar-backup', [App\Http\Controllers\API\BvqDownloaderController::class, 'generarBackup']);
Route::get('bvq/descargar-backup-file/{filename}', [App\Http\Controllers\API\BvqDownloaderController::class, 'descargarBackupFile']);
Route::post('bvq/ejecutar-sps', [App\Http\Controllers\API\BvqDownloaderController::class, 'ejecutarProcedimientos']);

// Rutas de Descarga de Archivos de la Bolsa de Valores de Guayaquil (BVG)
Route::post('bvg/descargar', [App\Http\Controllers\API\BvgDownloaderController::class, 'descargar']);
Route::post('bvg/descargar-modulo', [App\Http\Controllers\API\BvgDownloaderController::class, 'descargarModulo']);
Route::get('bvg/historial', [App\Http\Controllers\API\BvgDownloaderController::class, 'historial']);

// Rutas de Radar de Oportunidades de Inversión y Dividendos (Renta Variable)
Route::get('dividendos/radar', [App\Http\Controllers\API\DividendAnalyticsController::class, 'radar']);
Route::post('dividendos/simular', [App\Http\Controllers\API\DividendAnalyticsController::class, 'simular']);
Route::get('dividendos/mi-portafolio', [App\Http\Controllers\API\DividendAnalyticsController::class, 'portafolio']);
Route::post('dividendos/analizar-ia', [App\Http\Controllers\API\DividendAnalyticsController::class, 'analizarIa']);

// Rutas de Análisis de Máximos y Mínimos (Canal Bursátil y Proyecciones Monte Carlo)
Route::get('renta-variable/maximos-minimos/emisores', [App\Http\Controllers\API\MaximosMinimosAnalyticsController::class, 'emisores']);
Route::get('renta-variable/maximos-minimos/canal/{codigoSeb}', [App\Http\Controllers\API\MaximosMinimosAnalyticsController::class, 'canalHistorico']);
Route::get('renta-variable/maximos-minimos/proyeccion/{codigoSeb}', [App\Http\Controllers\API\MaximosMinimosAnalyticsController::class, 'proyeccion']);

// Rutas de Libro de Órdenes de Renta Variable (Ofertas y Demandas BVQ/BVG)
Route::get('renta-variable/libro-ordenes/resumen', [App\Http\Controllers\API\LibroOrdenesController::class, 'resumen']);
Route::get('renta-variable/libro-ordenes/profundidad/{codigoSeb}', [App\Http\Controllers\API\LibroOrdenesController::class, 'profundidad']);
Route::get('renta-variable/libro-ordenes/historico/{codigoSeb}', [App\Http\Controllers\API\LibroOrdenesController::class, 'historico']);
Route::get('renta-variable/libro-ordenes/auditoria', [App\Http\Controllers\API\LibroOrdenesController::class, 'auditoria']);
Route::get('renta-variable/libro-ordenes/status', [App\Http\Controllers\API\LibroOrdenesController::class, 'status']);
Route::post('renta-variable/libro-ordenes/sync', [App\Http\Controllers\API\LibroOrdenesController::class, 'sync']);
Route::post('renta-variable/libro-ordenes/alias', [App\Http\Controllers\API\LibroOrdenesController::class, 'guardarAlias']);

// Rutas de Radar de Renta Fija & Portafolio de Deuda (Mark-to-Market)
Route::get('renta-fija/radar', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'getMarketRadar']);
Route::get('renta-fija/mi-portafolio', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'getUserPortfolio']);
Route::get('renta-fija/curva-rendimiento', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'getYieldCurve']);
Route::get('renta-fija/alertas-vencimiento', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'getMaturityAlerts']);
Route::get('renta-fija/inversion/{id}', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'getInvestmentDetail']);
Route::post('renta-fija/actualizar-codigo-vector', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'updateVectorCode']);
Route::post('renta-fija/importar-vector', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'importVector']);
Route::post('renta-fija/analizar-ia', [App\Http\Controllers\Api\FixedIncomeRadarController::class, 'analizarIa']);

// Rutas de Radar de Oportunidades y Arbitraje de Notas de Crédito (SRI)
Route::get('notas-credito/radar-filtros', [App\Http\Controllers\API\NotasCreditoAnalyticsController::class, 'getFiltros']);
Route::post('notas-credito/radar-oportunidades', [App\Http\Controllers\API\NotasCreditoAnalyticsController::class, 'getRadarOportunidades']);
Route::post('notas-credito/curva-descuento', [App\Http\Controllers\API\NotasCreditoAnalyticsController::class, 'getCurvaDescuento']);
Route::post('notas-credito/simular-arbitraje', [App\Http\Controllers\API\NotasCreditoAnalyticsController::class, 'simularArbitraje']);









