<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cache;

class PatrimonioController extends Controller
{
    /**
     * Obtener patrimonio consolidado
     */
    public function getPatrimonioConsolidado(Request $request): JsonResponse
    {
        // Validación de parámetros
        $fechaInicio = $request->input('fecha_inicio');
        $fechaFin = $request->input('fecha_fin');
        $idGrupoFamiliar = $request->input('id_grupo_familiar');
        $idPropietario = $request->input('id_propietario');
        $incluirDividendos = filter_var($request->input('incluir_dividendos'), FILTER_VALIDATE_BOOLEAN) ? 1 : 0;
        $incluirPlusvalia = filter_var($request->input('incluir_plusvalia'), FILTER_VALIDATE_BOOLEAN) ? 1 : 0;

        // Validar fechas
        if (!$fechaInicio || !$fechaFin) {
            return response()->json([
                'success' => false,
                'message' => 'Las fechas de inicio y fin son requeridas'
            ], 422);
        }

        // Validar formato de fechas (YYYY-MM-DD)
        if (!$this->validarFecha($fechaInicio) || !$this->validarFecha($fechaFin)) {
            return response()->json([
                'success' => false,
                'message' => 'El formato de las fechas debe ser YYYY-MM-DD'
            ], 422);
        }

        try {
            $cacheKey = "patrimonio_consolidado_{$fechaInicio}_{$fechaFin}_" . 
                        ($idGrupoFamiliar ?? 'all') . "_" . 
                        ($idPropietario ?? 'all') . "_" . 
                        "{$incluirDividendos}_{$incluirPlusvalia}";

            return Cache::remember($cacheKey, 60, function () use ($fechaInicio, $fechaFin, $idGrupoFamiliar, $idPropietario, $incluirDividendos, $incluirPlusvalia) {
                // Ejecutar SP SIEMPRE UNA SOLA VEZ solicitando la versión completa (1, 1) para obtener plusvalía y dividendos potenciales
                $resultados = DB::select('CALL SP_PATRIMONIO_CONSOLIDADO(?, ?, ?, ?, 1, 1)', [
                    $fechaInicio,
                    $fechaFin,
                    $idGrupoFamiliar,
                    $idPropietario
                ]);

                $patrimonio = [];
                $dividendosTotal = 0.0;
                $plusvaliaTotal = 0.0;
                $totalSumFromSP = 0.0;

                foreach ($resultados as $row) {
                    $val = (float) $row->valor;
                    $detLindo = $this->canonicalizarDetalle($row->detalle);
                    $detLower = strtolower($detLindo);

                    if (str_contains($detLower, 'dividendos en acciones')) {
                        $dividendosTotal = $val;
                    } elseif (str_contains($detLower, 'plusval')) {
                        $plusvaliaTotal = $val;
                    } elseif ($row->detalle === 'TOTAL' || $detLindo === 'TOTAL') {
                        $totalSumFromSP = $val;
                    }
                }

                // Derivar la base limpia en PHP
                $baseTotal = $totalSumFromSP - $dividendosTotal - $plusvaliaTotal;

                // Construir la respuesta aplicando los switches en memoria sin volver a consultar MySQL
                $totalFinal = $baseTotal + ($incluirDividendos ? $dividendosTotal : 0.0) + ($incluirPlusvalia ? $plusvaliaTotal : 0.0);

                foreach ($resultados as $row) {
                    $val = (float) $row->valor;
                    $detLindo = $this->canonicalizarDetalle($row->detalle);
                    $detLower = strtolower($detLindo);

                    if ($row->detalle === 'TOTAL' || $detLindo === 'TOTAL') {
                        $patrimonio[] = [
                            'detalle' => 'TOTAL',
                            'valor' => $totalFinal
                        ];
                    } elseif (str_contains($detLower, 'dividendos en acciones')) {
                        $patrimonio[] = [
                            'detalle' => $detLindo,
                            'valor' => $incluirDividendos ? $dividendosTotal : 0.0
                        ];
                    } elseif (str_contains($detLower, 'plusval')) {
                        $patrimonio[] = [
                            'detalle' => $detLindo,
                            'valor' => $incluirPlusvalia ? $plusvaliaTotal : 0.0
                        ];
                    } else {
                        $patrimonio[] = [
                            'detalle' => $detLindo,
                            'valor' => $val
                        ];
                    }
                }

                return response()->json([
                    'success' => true,
                    'data' => [
                        'patrimonio' => $patrimonio,
                        'total' => $totalFinal,
                        'base_total' => $baseTotal,
                        'dividendos_total' => $dividendosTotal,
                        'plusvalia_total' => $plusvaliaTotal,
                        'total_completo' => $baseTotal + $dividendosTotal + $plusvaliaTotal
                    ]
                ]);
            });

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener patrimonio consolidado: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Obtener el detalle desglosado de un componente específico del Patrimonio Consolidado.
     * Replica exactamente las reglas de SP_PATRIMONIO_CONSOLIDADO para cuadrar al centavo.
     */
    public function getDetalleComponente(Request $request): JsonResponse
    {
        $componenteRaw = (string) $request->input('componente', '');
        $fechaInicio = $request->input('fecha_inicio');
        $fechaFin = $request->input('fecha_fin');
        $idGrupoFamiliar = $request->input('id_grupo_familiar');
        $idPropietario = $request->input('id_propietario');

        if ($idGrupoFamiliar === '' || $idGrupoFamiliar === 'null') $idGrupoFamiliar = null;
        if ($idPropietario === '' || $idPropietario === 'null') $idPropietario = null;

        if (!$componenteRaw || !$fechaInicio || !$fechaFin) {
            return response()->json([
                'success' => false,
                'message' => 'El componente, la fecha de inicio y la fecha fin son requeridos'
            ], 422);
        }

        if (!$this->validarFecha($fechaInicio) || !$this->validarFecha($fechaFin)) {
            return response()->json([
                'success' => false,
                'message' => 'El formato de las fechas debe ser YYYY-MM-DD'
            ], 422);
        }

        $canonico = $this->canonicalizarDetalle($componenteRaw);

        try {
            switch ($canonico) {
                case 'Papeles Comerciales':
                    return $this->detalleRentaFijaPorAmortizacion($canonico, 3, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Obligaciones':
                    return $this->detalleRentaFijaPorAmortizacion($canonico, 5, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Acciones Pago Interes':
                    return $this->detalleRentaFijaPorAmortizacion($canonico, 73, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Titularizaciones':
                    return $this->detalleRentaFijaPorAmortizacion($canonico, 75, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Capital bonos':
                    return $this->detalleCapitalBonos($canonico, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Bonos vencimiento próximo':
                    return $this->detalleBonosVencimientoProximo($canonico, $fechaInicio, $idGrupoFamiliar, $idPropietario);
                case 'Notas Crédito':
                    return $this->detalleNotasCredito($canonico, $idGrupoFamiliar, $idPropietario);
                case 'Intereses esperados':
                    return $this->detalleInteresesEsperados($canonico, $fechaInicio, $fechaFin, $idGrupoFamiliar, $idPropietario);
                case 'Acciones Sin Interés':
                    return $this->detalleAccionesCosto($canonico, $idGrupoFamiliar, $idPropietario);
                case 'Dividendos en Acciones':
                    return $this->detalleDividendosAcciones($canonico, $idGrupoFamiliar, $idPropietario);
                case 'Plusvalía Acciones':
                    return $this->detallePlusvaliaAcciones($canonico, $idGrupoFamiliar, $idPropietario);
                case 'Total Corriente':
                    return $this->detalleTotalCorriente($canonico, $idGrupoFamiliar, $idPropietario);
                default:
                    return response()->json([
                        'success' => false,
                        'message' => "Componente no soportado para detalle: {$canonico}"
                    ], 400);
            }
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener detalle del componente: ' . $e->getMessage()
            ], 500);
        }
    }

    private function detalleRentaFijaPorAmortizacion(string $canonico, int $idTipoInversion, string $fechaInicio, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                I.id_inversion,
                I.liquidacion,
                TRIM(CONCAT(COALESCE(P.nombres, ''), ' ', COALESCE(P.apellidos, ''))) AS propietario,
                INS.nombre AS instrumento,
                COALESCE(E.nombre, '-') AS emisor,
                COALESCE(I.tasa_interes, INS.tasa_referencial, 0) AS tasa,
                COALESCE(I.rendimiento_nominal, I.tasa_interes, 0) AS rendimiento,
                I.fecha_compra,
                INS.fecha_vencimiento,
                COALESCE(I.valor_nominal, 0) AS valor_nominal,
                COALESCE(I.capital_invertido, 0) AS capital_invertido_original,
                COUNT(A.id_amortizacion) AS cuotas_pendientes,
                COALESCE(SUM(A.capital), 0) AS capital_vigente
            FROM amortizacion A
            JOIN inversion I ON A.id_inversion = I.id_inversion
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            LEFT JOIN emisor E ON INS.id_emisor = E.id_emisor
            LEFT JOIN persona P ON I.id_propietario = P.id_persona
            WHERE A.fecha_pago > ?
              AND I.fecha_venta IS NULL
              AND A.id_estado_amortizacion IN (134, 135, 136)
              AND A.eliminado = 0
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
              AND INS.id_tipo_inversion = ?
            GROUP BY
                I.id_inversion, I.liquidacion, P.nombres, P.apellidos,
                INS.nombre, E.nombre, I.tasa_interes, INS.tasa_referencial,
                I.rendimiento_nominal, I.fecha_compra, INS.fecha_vencimiento,
                I.valor_nominal, I.capital_invertido
            HAVING COALESCE(SUM(A.capital), 0) > 0
            ORDER BY capital_vigente DESC
        ", [$fechaInicio, $idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario, $idTipoInversion]);

        $totalNominal = 0.0;
        $totalCapital = 0.0;
        $filas = array_map(function ($r) use (&$totalNominal, &$totalCapital) {
            $nom = round((float) $r->valor_nominal, 2);
            $cap = round((float) $r->capital_vigente, 2);
            $totalNominal += $nom;
            $totalCapital += $cap;
            return [
                'id_inversion' => (int) $r->id_inversion,
                'liquidacion' => $r->liquidacion,
                'propietario' => $r->propietario ?: '-',
                'instrumento' => $r->instrumento,
                'emisor' => $r->emisor,
                'tasa' => round((float) $r->tasa, 3),
                'rendimiento' => round((float) $r->rendimiento, 3),
                'fecha_compra' => $r->fecha_compra ? substr((string) $r->fecha_compra, 0, 10) : '-',
                'fecha_vencimiento' => $r->fecha_vencimiento ? substr((string) $r->fecha_vencimiento, 0, 10) : '-',
                'valor_nominal' => $nom,
                'cuotas_pendientes' => (int) $r->cuotas_pendientes,
                'capital_vigente' => $cap
            ];
        }, $rows);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'renta_fija_amort',
                'total' => round($totalCapital, 2),
                'resumen' => [
                    'cantidad' => count($filas),
                    'valor_nominal_total' => round($totalNominal, 2),
                    'capital_total' => round($totalCapital, 2)
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleCapitalBonos(string $canonico, string $fechaInicio, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                I.id_inversion,
                I.liquidacion,
                TRIM(CONCAT(COALESCE(P.nombres, ''), ' ', COALESCE(P.apellidos, ''))) AS propietario,
                INS.nombre AS instrumento,
                COALESCE(E.nombre, '-') AS emisor,
                COALESCE(I.tasa_interes, INS.tasa_referencial, 0) AS tasa,
                COALESCE(I.rendimiento_nominal, I.tasa_interes, 0) AS rendimiento,
                I.fecha_compra,
                INS.fecha_vencimiento,
                COALESCE(I.valor_nominal, 0) AS valor_nominal,
                COALESCE(I.capital_invertido, 0) AS capital_invertido,
                COALESCE((
                    SELECT SUM(A2.capital)
                    FROM amortizacion A2
                    WHERE A2.id_inversion = I.id_inversion
                      AND A2.fecha_pago > ?
                      AND A2.fecha_pago <= LAST_DAY(DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d'), INTERVAL 11 MONTH))
                      AND A2.id_estado_amortizacion IN (134, 135, 136)
                      AND A2.eliminado = 0
                      AND A2.fecha_pago > (
                          SELECT MIN(A3.fecha_pago)
                          FROM amortizacion A3
                          WHERE A3.id_inversion = A2.id_inversion
                            AND A3.eliminado = 0
                      )
                ), 0) AS deduccion_proximo
            FROM inversion I
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            LEFT JOIN emisor E ON INS.id_emisor = E.id_emisor
            LEFT JOIN persona P ON I.id_propietario = P.id_persona
            WHERE I.id_estado_inversion = 128
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
              AND INS.id_tipo_inversion = 4
              AND INS.fecha_vencimiento > ?
              AND I.fecha_venta IS NULL
            ORDER BY I.capital_invertido DESC
        ", [$fechaInicio, $fechaInicio, $idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario, $fechaInicio]);

        $totalNominal = 0.0;
        $totalCapBruto = 0.0;
        $totalDeduccion = 0.0;
        $filas = array_map(function ($r) use (&$totalNominal, &$totalCapBruto, &$totalDeduccion) {
            $nom = round((float) $r->valor_nominal, 2);
            $cap = round((float) $r->capital_invertido, 2);
            $ded = round((float) $r->deduccion_proximo, 2);
            $neto = round($cap - $ded, 2);
            $totalNominal += $nom;
            $totalCapBruto += $cap;
            $totalDeduccion += $ded;
            return [
                'id_inversion' => (int) $r->id_inversion,
                'liquidacion' => $r->liquidacion,
                'propietario' => $r->propietario ?: '-',
                'instrumento' => $r->instrumento,
                'emisor' => $r->emisor,
                'tasa' => round((float) $r->tasa, 3),
                'rendimiento' => round((float) $r->rendimiento, 3),
                'fecha_compra' => $r->fecha_compra ? substr((string) $r->fecha_compra, 0, 10) : '-',
                'fecha_vencimiento' => $r->fecha_vencimiento ? substr((string) $r->fecha_vencimiento, 0, 10) : '-',
                'valor_nominal' => $nom,
                'capital_invertido' => $cap,
                'deduccion_proximo' => $ded,
                'capital_neto' => $neto
            ];
        }, $rows);

        $totalNeto = max(0, round($totalCapBruto - $totalDeduccion, 2));

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'capital_bonos',
                'total' => $totalNeto,
                'resumen' => [
                    'cantidad' => count($filas),
                    'valor_nominal_total' => round($totalNominal, 2),
                    'capital_bruto' => round($totalCapBruto, 2),
                    'deduccion_proximo' => round($totalDeduccion, 2),
                    'capital_neto' => $totalNeto
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleBonosVencimientoProximo(string $canonico, string $fechaInicio, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                A.id_amortizacion,
                A.id_inversion,
                A.numero_cuota,
                A.fecha_pago,
                COALESCE(A.capital, 0) AS capital,
                COALESCE(A.interes, 0) AS interes,
                I.liquidacion,
                TRIM(CONCAT(COALESCE(P.nombres, ''), ' ', COALESCE(P.apellidos, ''))) AS propietario,
                INS.nombre AS instrumento,
                COALESCE(E.nombre, '-') AS emisor
            FROM amortizacion A
            JOIN inversion I ON A.id_inversion = I.id_inversion
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            LEFT JOIN emisor E ON INS.id_emisor = E.id_emisor
            LEFT JOIN persona P ON I.id_propietario = P.id_persona
            WHERE A.fecha_pago > ?
              AND A.fecha_pago <= LAST_DAY(DATE_ADD(STR_TO_DATE(?, '%Y-%m-%d'), INTERVAL 11 MONTH))
              AND I.fecha_venta IS NULL
              AND A.id_estado_amortizacion IN (134, 135, 136)
              AND A.eliminado = 0
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
              AND INS.id_tipo_inversion = 4
              AND COALESCE(A.capital, 0) > 0
            ORDER BY A.fecha_pago ASC, A.id_inversion ASC
        ", [$fechaInicio, $fechaInicio, $idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario]);

        $totalCap = 0.0;
        $filas = array_map(function ($r) use (&$totalCap) {
            $cap = round((float) $r->capital, 2);
            $totalCap += $cap;
            return [
                'id_amortizacion' => (int) $r->id_amortizacion,
                'id_inversion' => (int) $r->id_inversion,
                'numero_cuota' => $r->numero_cuota,
                'fecha_pago' => $r->fecha_pago ? substr((string) $r->fecha_pago, 0, 10) : '-',
                'liquidacion' => $r->liquidacion,
                'propietario' => $r->propietario ?: '-',
                'instrumento' => $r->instrumento,
                'emisor' => $r->emisor,
                'capital' => $cap,
                'interes' => round((float) $r->interes, 2)
            ];
        }, $rows);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'bonos_proximo',
                'total' => round($totalCap, 2),
                'resumen' => [
                    'cantidad' => count($filas),
                    'capital_total' => round($totalCap, 2)
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleNotasCredito(string $canonico, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                I.id_inversion,
                I.liquidacion,
                TRIM(CONCAT(COALESCE(P.nombres, ''), ' ', COALESCE(P.apellidos, ''))) AS propietario,
                INS.nombre AS instrumento,
                COALESCE(E.nombre, '-') AS emisor,
                I.fecha_compra,
                COALESCE(I.valor_nominal, 0) AS valor_nominal,
                COALESCE(I.capital_invertido, 0) AS capital_invertido
            FROM inversion I
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            LEFT JOIN emisor E ON INS.id_emisor = E.id_emisor
            LEFT JOIN persona P ON I.id_propietario = P.id_persona
            WHERE I.fecha_venta IS NULL
              AND I.id_estado_inversion = 128
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
              AND INS.id_tipo_inversion = 91
            ORDER BY I.capital_invertido DESC
        ", [$idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario]);

        $totalNom = 0.0;
        $totalCap = 0.0;
        $filas = array_map(function ($r) use (&$totalNom, &$totalCap) {
            $nom = round((float) $r->valor_nominal, 2);
            $cap = round((float) $r->capital_invertido, 2);
            $totalNom += $nom;
            $totalCap += $cap;
            return [
                'id_inversion' => (int) $r->id_inversion,
                'liquidacion' => $r->liquidacion,
                'propietario' => $r->propietario ?: '-',
                'instrumento' => $r->instrumento,
                'emisor' => $r->emisor,
                'fecha_compra' => $r->fecha_compra ? substr((string) $r->fecha_compra, 0, 10) : '-',
                'valor_nominal' => $nom,
                'capital_invertido' => $cap
            ];
        }, $rows);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'notas_credito',
                'total' => round($totalCap, 2),
                'resumen' => [
                    'cantidad' => count($filas),
                    'valor_nominal_total' => round($totalNom, 2),
                    'capital_total' => round($totalCap, 2)
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleInteresesEsperados(string $canonico, string $fechaInicio, string $fechaFin, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rowsInv = DB::select("
            SELECT
                I.id_inversion,
                I.liquidacion,
                TRIM(CONCAT(COALESCE(P.nombres, ''), ' ', COALESCE(P.apellidos, ''))) AS propietario,
                INS.nombre AS instrumento,
                COALESCE(E.nombre, '-') AS emisor,
                COALESCE(CV.nombre, '-') AS tipo_inversion,
                COUNT(A.id_amortizacion) AS cuotas_periodo,
                MIN(A.fecha_pago) AS proximo_pago,
                COALESCE(SUM(A.interes), 0) AS interes_esperado
            FROM amortizacion A
            JOIN inversion I ON A.id_inversion = I.id_inversion
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            LEFT JOIN emisor E ON INS.id_emisor = E.id_emisor
            LEFT JOIN persona P ON I.id_propietario = P.id_persona
            LEFT JOIN catalogo_valor CV ON INS.id_tipo_inversion = CV.id_catalogo_valor
            WHERE A.fecha_pago > ?
              AND A.fecha_pago <= ?
              AND I.fecha_venta IS NULL
              AND A.id_estado_amortizacion IN (134, 135, 136)
              AND A.eliminado = 0
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
            GROUP BY
                I.id_inversion, I.liquidacion, P.nombres, P.apellidos,
                INS.nombre, E.nombre, CV.nombre
            HAVING COALESCE(SUM(A.interes), 0) <> 0
            ORDER BY interes_esperado DESC
        ", [$fechaInicio, $fechaFin, $idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario]);

        $rowsMes = DB::select("
            SELECT
                DATE_FORMAT(A.fecha_pago, '%Y-%m') AS mes,
                COUNT(A.id_amortizacion) AS cuotas_mes,
                COUNT(DISTINCT A.id_inversion) AS inversiones_mes,
                COALESCE(SUM(A.interes), 0) AS interes_mes
            FROM amortizacion A
            JOIN inversion I ON A.id_inversion = I.id_inversion
            JOIN instrumento INS ON I.id_instrumento = INS.id_instrumento
            WHERE A.fecha_pago > ?
              AND A.fecha_pago <= ?
              AND I.fecha_venta IS NULL
              AND A.id_estado_amortizacion IN (134, 135, 136)
              AND A.eliminado = 0
              AND I.eliminado = 0
              AND (? IS NULL OR I.id_grupo_familiar = ?)
              AND (? IS NULL OR I.id_propietario = ?)
            GROUP BY DATE_FORMAT(A.fecha_pago, '%Y-%m')
            ORDER BY mes ASC
        ", [$fechaInicio, $fechaFin, $idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario]);

        $totalInteres = 0.0;
        $totalCuotas = 0;
        $filas = array_map(function ($r) use (&$totalInteres, &$totalCuotas) {
            $int = round((float) $r->interes_esperado, 2);
            $cuotas = (int) $r->cuotas_periodo;
            $totalInteres += $int;
            $totalCuotas += $cuotas;
            return [
                'id_inversion' => (int) $r->id_inversion,
                'liquidacion' => $r->liquidacion,
                'propietario' => $r->propietario ?: '-',
                'instrumento' => $r->instrumento,
                'emisor' => $r->emisor,
                'tipo_inversion' => $r->tipo_inversion,
                'cuotas_periodo' => $cuotas,
                'proximo_pago' => $r->proximo_pago ? substr((string) $r->proximo_pago, 0, 10) : '-',
                'interes_esperado' => $int
            ];
        }, $rowsInv);

        $filasMes = array_map(function ($r) {
            return [
                'mes' => $r->mes,
                'cuotas_mes' => (int) $r->cuotas_mes,
                'inversiones_mes' => (int) $r->inversiones_mes,
                'interes_mes' => round((float) $r->interes_mes, 2)
            ];
        }, $rowsMes);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'intereses',
                'total' => round($totalInteres, 2),
                'resumen' => [
                    'cantidad_inversiones' => count($filas),
                    'cantidad_cuotas' => $totalCuotas,
                    'interes_total' => round($totalInteres, 2),
                    'periodo' => "{$fechaInicio} al {$fechaFin}"
                ],
                'filas' => $filas,
                'filas_mes' => $filasMes
            ]
        ]);
    }

    /**
     * Reconstruir costo invertido por posición replicando exactamente FN_ACCION_COSTO_INVERTIDO.
     */
    private function calcularPosicionesAcciones($idGrupoFamiliar, $idPropietario): array
    {
        $ops = DB::select("
            SELECT
                ao.id_persona,
                TRIM(CONCAT(COALESCE(p.nombres, ''), ' ', COALESCE(p.apellidos, ''))) AS propietario,
                ao.id_instrumento,
                ins.nombre AS instrumento,
                ins.id_emisor,
                COALESCE(e.nombre, ins.nombre, '-') AS emisor,
                ao.id_tipo_operacion,
                ao.cantidad,
                ao.valor_neto
            FROM accion_operacion ao
            LEFT JOIN persona p ON ao.id_persona = p.id_persona
            LEFT JOIN instrumento ins ON ao.id_instrumento = ins.id_instrumento
            LEFT JOIN emisor e ON ins.id_emisor = e.id_emisor
            WHERE ao.activo = 1
              AND ao.eliminado = 0
              AND (? IS NULL OR ao.id_persona = ?)
              AND (? IS NULL OR ao.id_persona IN (
                  SELECT gfp.id_persona FROM grupo_familiar_persona gfp WHERE gfp.id_grupo_familiar = ?
              ))
            ORDER BY ao.id_persona ASC, ao.id_instrumento ASC, ao.fecha_operacion ASC, ao.id_accion_operacion ASC
        ", [$idPropietario, $idPropietario, $idGrupoFamiliar, $idGrupoFamiliar]);

        $posiciones = [];
        foreach ($ops as $op) {
            $key = $op->id_persona . '_' . $op->id_instrumento;
            if (!isset($posiciones[$key])) {
                $posiciones[$key] = [
                    'id_persona' => (int) $op->id_persona,
                    'propietario' => $op->propietario ?: '-',
                    'id_instrumento' => (int) $op->id_instrumento,
                    'instrumento' => $op->instrumento ?: '-',
                    'id_emisor' => (int) ($op->id_emisor ?? 0),
                    'emisor' => $op->emisor ?: '-',
                    'cantidad' => 0.0,
                    'costo_invertido' => 0.0,
                    'cpu' => 0.0
                ];
            }

            $tipo = (int) $op->id_tipo_operacion;
            $cant = (float) $op->cantidad;
            $neto = (float) $op->valor_neto;

            if ($tipo === 204 || $tipo === 232) {
                $posiciones[$key]['cantidad'] += $cant;
                $posiciones[$key]['costo_invertido'] += $neto;
                if ($posiciones[$key]['cantidad'] > 0) {
                    $posiciones[$key]['cpu'] = $posiciones[$key]['costo_invertido'] / $posiciones[$key]['cantidad'];
                }
            } elseif ($tipo === 206 || $tipo === 207 || $tipo === 212) {
                $posiciones[$key]['cantidad'] += $cant;
                if ($posiciones[$key]['cantidad'] > 0) {
                    $posiciones[$key]['cpu'] = $posiciones[$key]['costo_invertido'] / $posiciones[$key]['cantidad'];
                }
            } elseif ($tipo === 205 || $tipo === 208) {
                $posiciones[$key]['cantidad'] -= $cant;
                $posiciones[$key]['costo_invertido'] -= ($cant * $posiciones[$key]['cpu']);
                if ($posiciones[$key]['cantidad'] <= 0) {
                    $posiciones[$key]['cantidad'] = 0.0;
                    $posiciones[$key]['costo_invertido'] = 0.0;
                    $posiciones[$key]['cpu'] = 0.0;
                }
            }
        }

        // Filtrar solo posiciones activas (cantidad > 0)
        $activas = array_values(array_filter($posiciones, fn($p) => $p['cantidad'] > 0.000001));
        return $activas;
    }

    private function detalleAccionesCosto(string $canonico, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $posiciones = $this->calcularPosicionesAcciones($idGrupoFamiliar, $idPropietario);
        usort($posiciones, fn($a, $b) => $b['costo_invertido'] <=> $a['costo_invertido']);

        $totalCostoExacto = 0.0;
        $filas = array_map(function ($p) use (&$totalCostoExacto) {
            $totalCostoExacto += $p['costo_invertido'];
            return [
                'propietario' => $p['propietario'],
                'emisor' => $p['emisor'],
                'instrumento' => $p['instrumento'],
                'cantidad' => round($p['cantidad'], 4),
                'costo_promedio' => round($p['cpu'], 4),
                'costo_invertido' => round($p['costo_invertido'], 2)
            ];
        }, $posiciones);

        $totalRedondeado = round($totalCostoExacto, 2);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'acciones_costo',
                'total' => $totalRedondeado,
                'resumen' => [
                    'cantidad' => count($filas),
                    'costo_total' => $totalRedondeado
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleDividendosAcciones(string $canonico, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                ao.id_accion_operacion,
                ao.fecha_operacion,
                TRIM(CONCAT(COALESCE(p.nombres, ''), ' ', COALESCE(p.apellidos, ''))) AS propietario,
                COALESCE(e.nombre, ins.nombre, '-') AS emisor,
                COALESCE(cv.nombre, 'Dividendo en Acciones') AS tipo_operacion,
                COALESCE(ao.cantidad, 0) AS cantidad,
                COALESCE(ao.precio_unitario, 0) AS precio_unitario,
                COALESCE(ao.valor_neto, 0) AS valor_neto,
                ao.observacion
            FROM accion_operacion ao
            LEFT JOIN persona p ON ao.id_persona = p.id_persona
            LEFT JOIN instrumento ins ON ao.id_instrumento = ins.id_instrumento
            LEFT JOIN emisor e ON ins.id_emisor = e.id_emisor
            LEFT JOIN catalogo_valor cv ON ao.id_tipo_operacion = cv.id_catalogo_valor
            WHERE ao.activo = 1
              AND ao.eliminado = 0
              AND ao.id_tipo_operacion IN (206, 207)
              AND (? IS NULL OR ao.id_persona = ?)
              AND (? IS NULL OR ao.id_persona IN (
                  SELECT gfp.id_persona FROM grupo_familiar_persona gfp WHERE gfp.id_grupo_familiar = ?
              ))
            ORDER BY ao.fecha_operacion DESC, ao.id_accion_operacion DESC
        ", [$idPropietario, $idPropietario, $idGrupoFamiliar, $idGrupoFamiliar]);

        $totalDiv = 0.0;
        $filas = array_map(function ($r) use (&$totalDiv) {
            $val = round((float) $r->valor_neto, 2);
            $totalDiv += $val;
            return [
                'id_accion_operacion' => (int) $r->id_accion_operacion,
                'fecha_operacion' => $r->fecha_operacion ? substr((string) $r->fecha_operacion, 0, 10) : '-',
                'propietario' => $r->propietario ?: '-',
                'emisor' => $r->emisor,
                'tipo_operacion' => $r->tipo_operacion,
                'cantidad' => round((float) $r->cantidad, 4),
                'valor_neto' => $val
            ];
        }, $rows);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'dividendos',
                'total' => round($totalDiv, 2),
                'resumen' => [
                    'cantidad' => count($filas),
                    'dividendos_total' => round($totalDiv, 2)
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detallePlusvaliaAcciones(string $canonico, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $posiciones = $this->calcularPosicionesAcciones($idGrupoFamiliar, $idPropietario);

        // Obtener precios últimos por emisor
        $preciosRows = DB::select("SELECT id_emisor, precio_ultimo, fecha_ultimo_precio FROM accion_ultimo_precio");
        $preciosMap = [];
        foreach ($preciosRows as $pr) {
            $preciosMap[(int) $pr->id_emisor] = [
                'precio' => (float) ($pr->precio_ultimo ?? 0),
                'fecha' => $pr->fecha_ultimo_precio ? substr((string) $pr->fecha_ultimo_precio, 0, 10) : '-'
            ];
        }

        // Obtener dividendos acumulados por persona_instrumento (para conciliar con el cálculo del SP)
        $divRows = DB::select("
            SELECT id_persona, id_instrumento, COALESCE(SUM(valor_neto), 0) AS total_div
            FROM accion_operacion
            WHERE activo = 1 AND eliminado = 0 AND id_tipo_operacion IN (206, 207)
              AND (? IS NULL OR id_persona = ?)
              AND (? IS NULL OR id_persona IN (
                  SELECT gfp.id_persona FROM grupo_familiar_persona gfp WHERE gfp.id_grupo_familiar = ?
              ))
            GROUP BY id_persona, id_instrumento
        ", [$idPropietario, $idPropietario, $idGrupoFamiliar, $idGrupoFamiliar]);

        $divMap = [];
        $totalDividendos = 0.0;
        foreach ($divRows as $dr) {
            $val = (float) $dr->total_div;
            $divMap[$dr->id_persona . '_' . $dr->id_instrumento] = $val;
            $totalDividendos += $val;
        }

        $totalMercado = 0.0;
        $totalCosto = 0.0;
        $filas = [];
        foreach ($posiciones as $p) {
            $key = $p['id_persona'] . '_' . $p['id_instrumento'];
            $precioInfo = $preciosMap[$p['id_emisor']] ?? ['precio' => 0.0, 'fecha' => '-'];
            $valorMercado = $p['cantidad'] * $precioInfo['precio'];
            $divPos = $divMap[$key] ?? 0.0;
            $ganBruta = $valorMercado - $p['costo_invertido'];
            $plusvaliaNeta = $ganBruta - $divPos;

            $totalMercado += $valorMercado;
            $totalCosto += $p['costo_invertido'];

            $filas[] = [
                'propietario' => $p['propietario'],
                'emisor' => $p['emisor'],
                'instrumento' => $p['instrumento'],
                'cantidad' => round($p['cantidad'], 4),
                'costo_invertido' => round($p['costo_invertido'], 2),
                'precio_actual' => round($precioInfo['precio'], 4),
                'fecha_precio' => $precioInfo['fecha'],
                'valor_mercado' => round($valorMercado, 2),
                'dividendos' => round($divPos, 2),
                'plusvalia' => round($plusvaliaNeta, 2)
            ];
        }

        usort($filas, fn($a, $b) => $b['plusvalia'] <=> $a['plusvalia']);

        $plusvaliaTotal = max(0, round($totalMercado - $totalCosto - $totalDividendos, 2));

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'plusvalia',
                'total' => $plusvaliaTotal,
                'resumen' => [
                    'cantidad' => count($filas),
                    'valor_mercado_total' => round($totalMercado, 2),
                    'costo_total' => round($totalCosto, 2),
                    'dividendos_deducidos' => round($totalDividendos, 2),
                    'plusvalia_neta' => $plusvaliaTotal
                ],
                'filas' => $filas
            ]
        ]);
    }

    private function detalleTotalCorriente(string $canonico, $idGrupoFamiliar, $idPropietario): JsonResponse
    {
        $rows = DB::select("
            SELECT
                ov.id_otro_valor,
                ov.descripcion,
                COALESCE(ov.valor, 0) AS valor,
                ov.fecha_actualizacion,
                TRIM(CONCAT(COALESCE(p.nombres, ''), ' ', COALESCE(p.apellidos, ''))) AS propietario,
                COALESCE(cv.nombre, '') AS tipo_valor
            FROM otro_valor ov
            LEFT JOIN persona p ON ov.id_propietario = p.id_persona
            LEFT JOIN catalogo_valor cv ON ov.id_tipo_otro_valor = cv.id_catalogo_valor
            WHERE ov.activo = 1
              AND ov.eliminado = 0
              AND (? IS NULL OR ov.id_grupo_familiar = ?)
              AND (? IS NULL OR ov.id_propietario = ?)
            ORDER BY ov.valor DESC, ov.id_otro_valor ASC
        ", [$idGrupoFamiliar, $idGrupoFamiliar, $idPropietario, $idPropietario]);

        $totalPositivos = 0.0;
        $totalNegativos = 0.0;
        $filas = [];
        foreach ($rows as $r) {
            $val = round((float) $r->valor, 2);
            if ($val == 0.0) {
                continue; // Mostrar solo rubros con saldo activo (distinto de cero)
            }
            if ($val > 0) {
                $totalPositivos += $val;
            } else {
                $totalNegativos += $val;
            }
            $filas[] = [
                'id_otro_valor' => (int) $r->id_otro_valor,
                'propietario' => $r->propietario ?: '-',
                'descripcion' => $r->descripcion ?: '-',
                'tipo_valor' => $r->tipo_valor ?: ($val >= 0 ? 'Disponible / Por Cobrar' : 'Obligación / Deuda'),
                'es_positivo' => $val >= 0,
                'fecha_actualizacion' => $r->fecha_actualizacion ? substr((string) $r->fecha_actualizacion, 0, 10) : '-',
                'valor' => $val
            ];
        }

        $neto = round($totalPositivos + $totalNegativos, 2);

        return response()->json([
            'success' => true,
            'data' => [
                'componente' => $canonico,
                'tipo_vista' => 'corriente',
                'total' => $neto,
                'resumen' => [
                    'cantidad' => count($filas),
                    'total_positivos' => round($totalPositivos, 2),
                    'total_negativos' => round($totalNegativos, 2),
                    'saldo_neto' => $neto
                ],
                'filas' => $filas
            ]
        ]);
    }

    /**
     * Exportar a Excel
     */
    public function exportarExcel(Request $request): JsonResponse
    {
        // Por ahora retornamos los datos para que el frontend los procese
        // En el futuro se puede implementar con Laravel Excel
        return $this->getPatrimonioConsolidado($request);
    }

    /**
     * Exportar a PDF
     */
    public function exportarPDF(Request $request): JsonResponse
    {
        // Por ahora retornamos los datos para que el frontend los procese
        // En el futuro se puede implementar con DOMPDF o similar
        return $this->getPatrimonioConsolidado($request);
    }

    /**
     * Validar formato de fecha YYYY-MM-DD
     */
    private function validarFecha($fecha): bool
    {
        return preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha) === 1;
    }

    /**
     * Normalizar el detalle a su valor canónico oficial con acentos correctos.
     * Protege contra cualquier artefacto de codificación (mojibake, CP850, CP1252, etc.)
     */
    private function canonicalizarDetalle(string $str): string
    {
        $raw = trim($str);
        $clean = $this->fixUtf8($raw);

        // Mapeo de términos canónicos oficiales
        $map = [
            'intereses esperados'      => 'Intereses esperados',
            'capital bonos'            => 'Capital bonos',
            'bonos vencimiento'        => 'Bonos vencimiento próximo',
            'obligaciones'             => 'Obligaciones',
            'papeles comerciales'      => 'Papeles Comerciales',
            'notas cr'                 => 'Notas Crédito',
            'acciones pago interes'    => 'Acciones Pago Interes',
            'acciones sin inter'       => 'Acciones Sin Interés',
            'dividendos en acciones'   => 'Dividendos en Acciones',
            'plusval'                  => 'Plusvalía Acciones',
            'titularizaciones'         => 'Titularizaciones',
            'total corriente'          => 'Total Corriente',
            'total'                    => 'TOTAL',
        ];

        $lowerRaw = mb_strtolower($raw, 'UTF-8');
        $lowerClean = mb_strtolower($clean, 'UTF-8');
        $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $lowerClean) ?: $lowerClean;

        foreach ($map as $pattern => $canonico) {
            if (
                str_contains($lowerRaw, $pattern) || 
                str_contains($lowerClean, $pattern) || 
                str_contains($ascii, $pattern)
            ) {
                return $canonico;
            }
        }

        return $clean;
    }

    /**
     * Sanear cualquier artefacto de codificación UTF-8 / Mojibake
     */
    private function fixUtf8(string $str): string
    {
        $replacements = [
            '├®' => 'é',
            '├│' => 'ó',
            '├óa' => 'ía',
            '├í' => 'í',
            '├¡' => 'í',
            '├║' => 'ú',
            '├▒' => 'ñ',
            'Ã©' => 'é',
            'Ã³' => 'ó',
            'Ã\u00ad' => 'í',
            'Ãº' => 'ú',
            'Ã±' => 'ñ',
            'í¬þ¬®' => 'é',
        ];
        return strtr($str, $replacements);
    }
}
