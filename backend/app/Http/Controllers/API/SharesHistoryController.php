<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SharesHistoryController extends Controller
{
    /**
     * Lista de emisores para el filtro de Historial de Acciones, desglosando
     * automáticamente en entradas separadas aquellos emisores que negocian
     * más de una clase o serie simultánea en `inversion.shares`
     * (p.ej. CONCLINA Ordinarias / Preferida Serie B / Preferida Serie A,
     * CERVECERÍA NACIONAL Ordinarias / Preferidas).
     */
    public function getEmisores()
    {
        try {
            $catalogoValores = DB::table('catalogo_valor as cv')
                ->join('catalogo as c', 'cv.id_catalogo', '=', 'c.id_catalogo')
                ->where('c.codigo', 'EMIACC')
                ->where('cv.activo', true)
                ->select('cv.id_catalogo_valor', 'cv.codigo', 'cv.nombre')
                ->orderBy('cv.nombre')
                ->get();

            // Agrupar combinaciones reales (issuer, tipo, nominal) en inversion.shares
            $rawGroups = DB::connection('mysql_inversion')->select("
                SELECT
                    SHA_ISSUER_ID AS issuer_id,
                    TRIM(SHA_TYPE) AS sha_type,
                    ROUND(SHA_NOMINAL_VALUE, 2) AS nominal,
                    COUNT(*) AS ops,
                    MIN(SHA_DATE) AS first_date,
                    MAX(SHA_DATE) AS last_date
                FROM shares
                WHERE SHA_PRICE > 0 AND SHA_NUMBER > 0
                GROUP BY SHA_ISSUER_ID, TRIM(SHA_TYPE), ROUND(SHA_NOMINAL_VALUE, 2)
            ");

            $groupsByIssuer = [];
            foreach ($rawGroups as $row) {
                $groupsByIssuer[(int)$row->issuer_id][] = $row;
            }

            // Metadatos enriquecidos (etiquetas / códigos SEB) desde rv_emisor_clases si existe
            $clasesMetaByIssuer = [];
            try {
                $clasesRows = DB::connection('mysql_inversion')
                    ->table('rv_emisor_clases')
                    ->where('activo', 1)
                    ->whereNotNull('issuer_id')
                    ->get();
                foreach ($clasesRows as $c) {
                    $clasesMetaByIssuer[(int)$c->issuer_id][] = $c;
                }
            } catch (\Exception $e) {
                // Silencioso si la tabla aún no existe en algún entorno
            }

            $options = [];

            foreach ($catalogoValores as $val) {
                $issuerId = (int)$val->id_catalogo_valor;
                $nombreBase = trim($val->nombre);
                $codigo = $val->codigo;
                $issuerRows = $groupsByIssuer[$issuerId] ?? [];

                $resolvedClasses = $this->resolveDistinctClasses($issuerRows);

                if (count($resolvedClasses) <= 1) {
                    $options[] = [
                        'key' => (string)$issuerId,
                        'issuer_id' => $issuerId,
                        'label' => $nombreBase,
                        'nombre_base' => $nombreBase,
                        'codigo' => $codigo,
                        'tipo' => null,
                        'nominal' => null,
                        'clase_etiqueta' => null,
                        'codigo_seb' => null,
                        'es_multiclase' => false,
                    ];
                    continue;
                }

                // Ordenar: Ordinarias (ACCIONES) primero, luego Preferidas ordenadas por valor nominal ASC
                usort($resolvedClasses, function ($a, $b) {
                    $orderA = $this->tipoSortPriority($a['tipo']);
                    $orderB = $this->tipoSortPriority($b['tipo']);
                    if ($orderA !== $orderB) {
                        return $orderA <=> $orderB;
                    }
                    return ($a['nominal'] ?? 0) <=> ($b['nominal'] ?? 0);
                });

                $hasNominalSplit = false;
                foreach ($resolvedClasses as $rc) {
                    if ($rc['nominal'] !== null) {
                        $hasNominalSplit = true;
                        break;
                    }
                }

                $metaList = $clasesMetaByIssuer[$issuerId] ?? [];

                foreach ($resolvedClasses as $rc) {
                    $tipo = $rc['tipo'];
                    $nominal = $rc['nominal']; // null si no se separa por valor nominal
                    $displayNominal = $rc['display_nominal'];

                    $meta = $this->matchClaseMeta($metaList, $tipo, $nominal ?? $displayNominal);
                    $claseEtiqueta = $this->buildClaseEtiqueta($tipo, $nominal, $displayNominal, $hasNominalSplit, $meta);

                    $nomKey = $nominal !== null ? rtrim(rtrim(number_format($nominal, 2, '.', ''), '0'), '.') : '';
                    $key = "{$issuerId}|{$tipo}|{$nomKey}";

                    $options[] = [
                        'key' => $key,
                        'issuer_id' => $issuerId,
                        'label' => "{$nombreBase} — {$claseEtiqueta}",
                        'nombre_base' => $nombreBase,
                        'codigo' => $codigo,
                        'tipo' => $tipo,
                        'nominal' => $nominal,
                        'clase_etiqueta' => $claseEtiqueta,
                        'codigo_seb' => $meta->codigo_seb ?? null,
                        'es_multiclase' => true,
                    ];
                }
            }

            return response()->json([
                'success' => true,
                'data' => $options,
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            Log::error('Error al obtener emisores para historial de acciones: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener emisores: ' . $e->getMessage(),
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Determina las clases simultáneas reales de un emisor.
     * - Separa siempre por SHA_TYPE distinto (p.ej. ACCIONES vs ACCIONES PREFERIDAS).
     * - Dentro de un mismo SHA_TYPE, solo separa por SHA_NOMINAL_VALUE cuando existen
     *   dos o más nominales positivos (con >= 3 ops) cuyas fechas de negociación se
     *   solapan en el tiempo (evitando partir cambios históricos de nominal como
     *   splits de Banco Pichincha o reducción de capital de Holcim).
     */
    private function resolveDistinctClasses(array $issuerRows): array
    {
        if (empty($issuerRows)) {
            return [];
        }

        $byType = [];
        foreach ($issuerRows as $row) {
            $type = strtoupper(trim((string)$row->sha_type));
            if ($type === '') {
                continue;
            }
            $byType[$type][] = $row;
        }

        $classes = [];
        foreach ($byType as $type => $rows) {
            $significantNominals = array_values(array_filter($rows, function ($r) {
                return (float)$r->nominal > 0 && (int)$r->ops >= 3;
            }));

            $hasOverlappingNominals = false;
            $count = count($significantNominals);
            for ($i = 0; $i < $count && !$hasOverlappingNominals; $i++) {
                for ($j = $i + 1; $j < $count; $j++) {
                    $a = $significantNominals[$i];
                    $b = $significantNominals[$j];
                    if ($a->first_date <= $b->last_date && $b->first_date <= $a->last_date) {
                        $hasOverlappingNominals = true;
                        break;
                    }
                }
            }

            if ($hasOverlappingNominals) {
                foreach ($significantNominals as $sig) {
                    $nom = round((float)$sig->nominal, 2);
                    $classes[] = [
                        'tipo' => $type,
                        'nominal' => $nom,
                        'display_nominal' => $nom,
                    ];
                }
            } else {
                // Nominal dominante (el más reciente o de más operaciones) solo para referencia visual
                $dominantNom = null;
                if (!empty($significantNominals)) {
                    usort($significantNominals, fn($a, $b) => strcmp($b->last_date, $a->last_date));
                    $dominantNom = round((float)$significantNominals[0]->nominal, 2);
                }
                $classes[] = [
                    'tipo' => $type,
                    'nominal' => null,
                    'display_nominal' => $dominantNom,
                ];
            }
        }

        return $classes;
    }

    private function tipoSortPriority(string $tipo): int
    {
        return match (strtoupper($tipo)) {
            'ACCIONES' => 1,
            'ACCIONES PREFERIDAS' => 2,
            'CERTIFICADOS DE APORTACION' => 3,
            'CUOTAS DE PARTICIPACION' => 4,
            default => 5,
        };
    }

    private function matchClaseMeta(array $metaList, string $shaType, ?float $nominal): ?object
    {
        $normType = str_replace(' ', '_', strtoupper($shaType));
        $candidates = array_values(array_filter($metaList, function ($m) use ($normType) {
            return str_replace(' ', '_', strtoupper((string)$m->tipo_valor)) === $normType;
        }));

        if (empty($candidates)) {
            return null;
        }

        if ($nominal !== null) {
            foreach ($candidates as $c) {
                if ($c->valor_nominal !== null && abs((float)$c->valor_nominal - $nominal) < 0.01) {
                    return $c;
                }
            }
        }

        return count($candidates) === 1 ? $candidates[0] : null;
    }

    private function buildClaseEtiqueta(
        string $tipo,
        ?float $nominal,
        ?float $displayNominal,
        bool $hasNominalSplit,
        ?object $meta
    ): string {
        $formatNom = function (?float $n): string {
            if ($n === null || $n <= 0) {
                return '';
            }
            $formatted = fmod($n, 1.0) == 0.0
                ? number_format($n, 0, '.', ',')
                : number_format($n, 2, '.', ',');
            return "(\${$formatted})";
        };

        if ($meta && !empty($meta->clase_etiqueta)) {
            $etiqueta = trim((string)$meta->clase_etiqueta);
            // Si la etiqueta es genérica ("Ordinaria") y el emisor tiene split nominal (ej. CONCLINA), añadir el valor nominal
            if ($hasNominalSplit && !str_contains($etiqueta, '$') && $displayNominal !== null) {
                if (strcasecmp($etiqueta, 'Ordinaria') === 0) {
                    $etiqueta = 'Ordinarias';
                }
                return trim("{$etiqueta} " . $formatNom($displayNominal));
            }
            if (strcasecmp($etiqueta, 'Ordinaria') === 0) {
                return 'Ordinarias';
            }
            if (strcasecmp($etiqueta, 'Preferida') === 0) {
                return 'Preferidas';
            }
            return $etiqueta;
        }

        $base = match (strtoupper($tipo)) {
            'ACCIONES' => 'Ordinarias',
            'ACCIONES PREFERIDAS' => 'Preferidas',
            'CERTIFICADOS DE APORTACION' => 'Certificados de Aportación',
            'CUOTAS DE PARTICIPACION' => 'Cuotas de Participación',
            default => ucwords(strtolower($tipo)),
        };

        if ($nominal !== null || ($hasNominalSplit && $displayNominal !== null)) {
            $nomText = $formatNom($nominal ?? $displayNominal);
            if ($nomText !== '') {
                return "{$base} {$nomText}";
            }
        }

        return $base;
    }

    public function getHistoricoAcciones(Request $request)
    {
        $request->validate([
            'issuer' => 'required|integer',
            'year' => 'nullable|integer',
            'tipo' => 'nullable|string|max:100',
            'nominal' => 'nullable|numeric',
        ]);

        $issuer = (int)$request->query('issuer');
        $year = (int)$request->query('year', 0); // 0 means all years
        $tipo = $request->query('tipo');
        $nominal = $request->query('nominal');
        $hasTipoFilter = is_string($tipo) && trim($tipo) !== '';
        $hasNominalFilter = $nominal !== null && $nominal !== '';

        try {
            if (!$hasTipoFilter && !$hasNominalFilter) {
                // Invocar el stored procedure estándar en la base de datos mysql_inversion
                $resultados = DB::connection('mysql_inversion')->select(
                    'CALL SP_SHARES_SUMMARY(?, ?)',
                    [$issuer, $year]
                );
            } else {
                $query = DB::connection('mysql_inversion')
                    ->table('shares')
                    ->selectRaw('
                        SHA_DATE AS fecha,
                        MAX(SHA_ISSUER) AS emisor,
                        SUM(SHA_NUMBER) AS cantidad,
                        ROUND(SUM(SHA_CASH_VALUE), 2) AS valor,
                        ROUND(SUM(SHA_CASH_VALUE) / SUM(SHA_NUMBER), 2) AS precio,
                        COUNT(*) AS transacciones
                    ')
                    ->where('SHA_ISSUER_ID', $issuer)
                    ->where('SHA_PRICE', '>', 0)
                    ->where('SHA_NUMBER', '>', 0);

                if ($year !== 0) {
                    $query->whereYear('SHA_DATE', $year);
                }

                if ($hasTipoFilter) {
                    $query->where('SHA_TYPE', trim($tipo));
                }

                if ($hasNominalFilter) {
                    $query->whereRaw('ABS(SHA_NOMINAL_VALUE - ?) < 0.01', [(float)$nominal]);
                }

                $resultados = $query
                    ->groupBy('SHA_DATE')
                    ->orderBy('SHA_DATE')
                    ->get();
            }

            return response()->json([
                'success' => true,
                'data' => $resultados
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            Log::error('Error al consultar historial de acciones: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al consultar historial de acciones: ' . $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    public function getDetallesDiarios(Request $request)
    {
        $request->validate([
            'issuer' => 'required|integer',
            'date' => 'required|date_format:Y-m-d',
            'tipo' => 'nullable|string|max:100',
            'nominal' => 'nullable|numeric',
        ]);

        $issuer = (int)$request->query('issuer');
        $date = $request->query('date');
        $tipo = $request->query('tipo');
        $nominal = $request->query('nominal');

        try {
            $query = DB::connection('mysql_inversion')
                ->table('shares')
                ->select([
                    'SHA_ID as id',
                    'SHA_NUMBER as cantidad',
                    'SHA_PRICE as precio',
                    'SHA_NOMINAL_VALUE as valor_nominal',
                    'SHA_CASH_VALUE as valor_efectivo',
                    'SHA_TYPE as tipo'
                ])
                ->where('SHA_ISSUER_ID', $issuer)
                ->where('SHA_DATE', $date)
                ->where('SHA_PRICE', '>', 0)
                ->where('SHA_NUMBER', '>', 0);

            if (is_string($tipo) && trim($tipo) !== '') {
                $query->where('SHA_TYPE', trim($tipo));
            }

            if ($nominal !== null && $nominal !== '') {
                $query->whereRaw('ABS(SHA_NOMINAL_VALUE - ?) < 0.01', [(float)$nominal]);
            }

            $detalles = $query->orderBy('SHA_ID')->get();

            return response()->json([
                'success' => true,
                'data' => $detalles
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            Log::error('Error al consultar detalles en shares: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al consultar detalles de transacciones.'
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Obtiene el histórico y métricas bursátiles simultáneas de todos los emisores
     * que forman parte activa del portafolio de Renta Variable.
     */
    public function getHistoricoPortafolio(Request $request)
    {
        $year = $request->query('year', 2026);

        try {
            // 1. Obtener posiciones del portafolio desde AccionPosicionController
            $posicionCtrl = app(\App\Http\Controllers\API\AccionPosicionController::class);
            $posicionesResponse = $posicionCtrl->index(new Request());
            $posicionesData = $posicionesResponse->getData()->data ?? [];

            // 2. Mapeo oficial de emisores a su legacy ID en mysql_inversion
            $emisorMap = DB::table('map_emisor_legacy')
                ->pluck('id_emisor_legacy', 'id_emisor')
                ->toArray();

            // 3. Consolidar por id_emisor
            $emisoresConsolidados = [];
            foreach ($posicionesData as $pos) {
                $idEmisor = $pos->id_emisor;
                if (!isset($emisoresConsolidados[$idEmisor])) {
                    $emisoresConsolidados[$idEmisor] = [
                        'id_emisor' => $idEmisor,
                        'emisor_nombre' => $pos->emisor_nombre ?? $pos->instrumento,
                        'id_emisor_legacy' => $emisorMap[$idEmisor] ?? null,
                        'cantidad_acciones' => 0.0,
                        'capital_invertido' => 0.0,
                        'valor_mercado' => 0.0,
                        'precio_ultimo' => (float)($pos->precio_ultimo ?? 0),
                        'fecha_ultimo_precio' => $pos->fecha_ultimo_precio ?? null,
                        'variacion_diaria_pct' => (float)($pos->variacion_diaria_pct ?? 0),
                        'tendencia_diaria' => $pos->tendencia_diaria ?? 'IGUAL',
                        'socios' => []
                    ];
                }

                $emisoresConsolidados[$idEmisor]['cantidad_acciones'] += (float)($pos->cantidad_actual ?? 0);
                $emisoresConsolidados[$idEmisor]['capital_invertido'] += (float)($pos->capital_invertido ?? 0);
                $emisoresConsolidados[$idEmisor]['valor_mercado'] += (float)($pos->valor_mercado ?? 0);
                $emisoresConsolidados[$idEmisor]['socios'][] = [
                    'id_persona' => $pos->id_persona,
                    'persona' => trim($pos->persona ?? ''),
                    'cantidad' => (float)($pos->cantidad_actual ?? 0),
                    'capital_invertido' => (float)($pos->capital_invertido ?? 0),
                    'valor_mercado' => (float)($pos->valor_mercado ?? 0),
                    'costo_promedio' => (float)($pos->costo_promedio_unitario ?? 0)
                ];
            }

            // 4. Filtrar solo los que tienen acciones > 0 y ordenar por valor de mercado descendente
            $emisoresConsolidados = array_values(array_filter($emisoresConsolidados, function ($e) {
                return $e['cantidad_acciones'] > 0;
            }));

            usort($emisoresConsolidados, function ($a, $b) {
                return $b['valor_mercado'] <=> $a['valor_mercado'];
            });

            // 5. Para cada emisor, calcular plusvalía y obtener histórico de mysql_inversion
            foreach ($emisoresConsolidados as &$emisor) {
                $cap = $emisor['capital_invertido'];
                $val = $emisor['valor_mercado'];
                $emisor['utilidad_perdida_no_realizada'] = $val - $cap;
                $emisor['porcentaje_rendimiento'] = $cap > 0 ? (($val - $cap) / $cap) * 100 : 0.0;
                $emisor['costo_promedio'] = $emisor['cantidad_acciones'] > 0 ? $cap / $emisor['cantidad_acciones'] : 0.0;

                $historico = [];
                $kpis = [
                    'precio_minimo' => 0.0,
                    'precio_maximo' => 0.0,
                    'precio_promedio' => 0.0,
                    'volumen_total' => 0.0,
                    'acciones_totales' => 0,
                    'transacciones_totales' => 0,
                    'primer_precio_periodo' => 0.0,
                    'ultimo_precio_periodo' => 0.0,
                    'variacion_periodo_pct' => 0.0
                ];

                if ($emisor['id_emisor_legacy']) {
                    try {
                        $historico = DB::connection('mysql_inversion')->select(
                            'CALL SP_SHARES_SUMMARY(?, ?)',
                            [$emisor['id_emisor_legacy'], (int)$year]
                        );

                        if (!empty($historico)) {
                            $precios = array_filter(array_map(fn($h) => (float)$h->precio, $historico), fn($p) => $p > 0);
                            $primerPrecio = reset($precios) ?: 0;
                            $ultimoPrecio = end($precios) ?: 0;
                            $kpis['precio_minimo'] = !empty($precios) ? min($precios) : 0;
                            $kpis['precio_maximo'] = !empty($precios) ? max($precios) : 0;
                            $kpis['precio_promedio'] = !empty($precios) ? array_sum($precios) / count($precios) : 0;
                            $kpis['volumen_total'] = array_sum(array_map(fn($h) => (float)$h->valor, $historico));
                            $kpis['acciones_totales'] = array_sum(array_map(fn($h) => (float)$h->cantidad, $historico));
                            $kpis['transacciones_totales'] = array_sum(array_map(fn($h) => (int)$h->transacciones, $historico));
                            $kpis['primer_precio_periodo'] = $primerPrecio;
                            $kpis['ultimo_precio_periodo'] = $ultimoPrecio;
                            $kpis['variacion_periodo_pct'] = $primerPrecio > 0 ? (($ultimoPrecio - $primerPrecio) / $primerPrecio) * 100 : 0;
                        }
                    } catch (\Exception $e) {
                        Log::warning("Error obteniendo histórico para emisor legacy {$emisor['id_emisor_legacy']}: " . $e->getMessage());
                    }
                }

                $emisor['historico'] = $historico;
                $emisor['kpis'] = $kpis;
            }
            unset($emisor);

            return response()->json([
                'success' => true,
                'data' => $emisoresConsolidados,
                'year' => (int)$year
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            Log::error('Error al generar histórico del portafolio: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al generar histórico del portafolio: ' . $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }
}
