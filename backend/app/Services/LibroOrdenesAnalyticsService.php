<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class LibroOrdenesAnalyticsService
{
    public function __construct(
        protected LibroOrdenesEtlService $etlService
    ) {}

    /**
     * Resumen diario del Libro de Órdenes (KPIs + tabla por codigo_seb cruzada con cierre BVQ y portafolio)
     */
    public function getResumenDiario(?string $fecha = null): array
    {
        $dbInv = DB::connection('mysql_inversion');

        $fechasDisponibles = $dbInv->table('rv_libro_ordenes')
            ->select('fecha')
            ->distinct()
            ->orderBy('fecha', 'desc')
            ->limit(90)
            ->pluck('fecha')
            ->toArray();

        $fechaEfectiva = $fecha && in_array($fecha, $fechasDisponibles, true)
            ? $fecha
            : ($fecha && $dbInv->table('rv_libro_ordenes')->where('fecha', $fecha)->exists()
                ? $fecha
                : ($fechasDisponibles[0] ?? null));

        if (!$fechaEfectiva) {
            return [
                'fecha' => null,
                'fechas_disponibles' => [],
                'kpis' => [
                    'vol_total_bid_usd' => 0,
                    'vol_total_ask_usd' => 0,
                    'ordenes_total_bid' => 0,
                    'ordenes_total_ask' => 0,
                    'obi_mercado_pct' => 50,
                    'emisores_activos' => 0,
                    'emisores_en_portafolio' => 0,
                ],
                'fuente_dia' => null,
                'auditoria_dia' => null,
                'items' => [],
                'etl_status' => $this->etlService->getStatus(),
            ];
        }

        // 1. Filas del resumen diario
        $resumenRows = $dbInv->select("
            SELECT
                r.*,
                c.emisor_canonico,
                c.id_emisor_sipro,
                c.clase_etiqueta,
                c.valor_nominal
            FROM vw_rv_libro_resumen_diario r
            LEFT JOIN rv_emisor_clases c ON c.codigo_seb = r.codigo_seb
            WHERE r.fecha = ?
            ORDER BY (r.vol_bid_usd + r.vol_ask_usd) DESC
        ", [$fechaEfectiva]);

        // 2. Últimos cierres y bandas regulatorias (±10%) de maximos_minimos_acciones <= fechaEfectiva
        $mmaMap = $this->getUltimosCierresMma($fechaEfectiva);

        // 3. Posiciones actuales del portafolio de acciones en sipro_desa agrupadas por id_emisor
        $portafolioByEmisor = $this->getPortafolioPorEmisor();

        // 4. Hora de captura del agente y auditoría del boletín para ese día
        $horaCaptura = $dbInv->table('rv_libro_ordenes')
            ->where('fecha', $fechaEfectiva)
            ->whereNotNull('hora_captura')
            ->max('hora_captura');

        $auditoriaDia = $dbInv->table('rv_boletin_auditoria')
            ->where('fecha_carpeta', $fechaEfectiva)
            ->first();

        $volTotalBid = 0.0;
        $volTotalAsk = 0.0;
        $ordTotalBid = 0;
        $ordTotalAsk = 0;
        $enPortafolioCount = 0;
        $fuenteDia = null;
        $enriquecidoDia = false;

        $items = [];
        foreach ($resumenRows as $row) {
            $seb = $row->codigo_seb;
            $volBid = (float)$row->vol_bid_usd;
            $volAsk = (float)$row->vol_ask_usd;
            $ordBid = (int)$row->num_ordenes_bid;
            $ordAsk = (int)$row->num_ordenes_ask;
            $bestBid = $row->best_bid !== null ? (float)$row->best_bid : null;
            $bestAsk = $row->best_ask !== null ? (float)$row->best_ask : null;
            $spreadPct = $row->spread_pct !== null ? (float)$row->spread_pct : null;
            $obiPct = $row->obi_pct !== null ? (float)$row->obi_pct : null;

            $volTotalBid += $volBid;
            $volTotalAsk += $volAsk;
            $ordTotalBid += $ordBid;
            $ordTotalAsk += $ordAsk;
            $fuenteDia = $fuenteDia ?? $row->fuente;
            if ((int)$row->enriquecido_boletin === 1) {
                $enriquecidoDia = true;
            }

            $mma = $mmaMap[$seb] ?? null;
            $precioCierre = $mma && $mma->precio_cierre !== null ? (float)$mma->precio_cierre : null;
            $bandaMin = $mma && $mma->precio_minimo !== null ? (float)$mma->precio_minimo : null;
            $bandaMax = $mma && $mma->precio_maximo !== null ? (float)$mma->precio_maximo : null;
            $fechaUltCierre = $mma ? $mma->fecha_ult_cierre : null;

            $idEmisorSipro = $row->id_emisor_sipro ? (int)$row->id_emisor_sipro : null;
            $pos = ($idEmisorSipro && isset($portafolioByEmisor[$idEmisorSipro])) ? $portafolioByEmisor[$idEmisorSipro] : null;
            $enPortafolio = $pos !== null;
            if ($enPortafolio) {
                $enPortafolioCount++;
            }

            $diffBidCierrePct = ($bestBid !== null && $precioCierre > 0)
                ? round((($bestBid - $precioCierre) / $precioCierre) * 100, 2)
                : null;
            $diffAskCierrePct = ($bestAsk !== null && $precioCierre > 0)
                ? round((($bestAsk - $precioCierre) / $precioCierre) * 100, 2)
                : null;

            [$senalCodigo, $senalTexto, $senalSeveridad] = $this->calcularSenalTactica(
                $bestBid,
                $bestAsk,
                $precioCierre,
                $volBid,
                $volAsk,
                $obiPct
            );

            $items[] = [
                'codigo_seb' => $seb,
                'issuer_id' => $row->issuer_id ? (int)$row->issuer_id : null,
                'id_emisor_sipro' => $idEmisorSipro,
                'emisor_canonico' => $row->emisor_canonico ?: $seb,
                'tipo_valor' => $row->tipo_valor,
                'clase_etiqueta' => $row->clase_etiqueta ?: 'Ordinaria',
                'valor_nominal' => $row->valor_nominal !== null ? (float)$row->valor_nominal : null,
                'fuente' => $row->fuente,
                'enriquecido_boletin' => (bool)$row->enriquecido_boletin,
                'best_bid' => $bestBid,
                'best_ask' => $bestAsk,
                'spread_usd' => $row->spread_usd !== null ? (float)$row->spread_usd : null,
                'spread_pct' => $spreadPct,
                'vol_bid_usd' => round($volBid, 2),
                'vol_ask_usd' => round($volAsk, 2),
                'vol_total_usd' => round($volBid + $volAsk, 2),
                'qty_bid' => (float)$row->qty_bid,
                'qty_ask' => (float)$row->qty_ask,
                'num_ordenes_bid' => $ordBid,
                'num_ordenes_ask' => $ordAsk,
                'obi_pct' => $obiPct,
                'lote_minimo_ask' => $row->lote_minimo_ask !== null ? (float)$row->lote_minimo_ask : null,
                'liquidez_bvq' => $row->liquidez_bvq,
                'precio_cierre' => $precioCierre,
                'banda_min' => $bandaMin,
                'banda_max' => $bandaMax,
                'fecha_ult_cierre' => $fechaUltCierre,
                'diff_bid_cierre_pct' => $diffBidCierrePct,
                'diff_ask_cierre_pct' => $diffAskCierrePct,
                'en_portafolio' => $enPortafolio,
                'cantidad_portafolio' => $pos ? $pos['cantidad'] : 0,
                'valor_mercado_portafolio' => $pos ? $pos['valor_mercado'] : 0,
                'senal_codigo' => $senalCodigo,
                'senal_texto' => $senalTexto,
                'senal_severidad' => $senalSeveridad,
            ];
        }

        $volTotalMkt = $volTotalBid + $volTotalAsk;
        $obiMercado = $volTotalMkt > 0 ? round(($volTotalBid / $volTotalMkt) * 100, 2) : 50.0;

        return [
            'fecha' => $fechaEfectiva,
            'hora_captura' => $horaCaptura,
            'fuente_dia' => $fuenteDia,
            'enriquecido_dia' => $enriquecidoDia,
            'fechas_disponibles' => $fechasDisponibles,
            'auditoria_dia' => $auditoriaDia,
            'kpis' => [
                'vol_total_bid_usd' => round($volTotalBid, 2),
                'vol_total_ask_usd' => round($volTotalAsk, 2),
                'ordenes_total_bid' => $ordTotalBid,
                'ordenes_total_ask' => $ordTotalAsk,
                'obi_mercado_pct' => $obiMercado,
                'emisores_activos' => count($items),
                'emisores_en_portafolio' => $enPortafolioCount,
            ],
            'items' => $items,
            'etl_status' => $this->etlService->getStatus(),
        ];
    }

    /**
     * Profundidad de libro (Order Book Ladder) para un codigo_seb en una fecha dada
     */
    public function getProfundidad(string $codigoSeb, ?string $fecha = null): array
    {
        $dbInv = DB::connection('mysql_inversion');
        $seb = strtoupper(trim($codigoSeb));

        if (!$fecha) {
            $fecha = $dbInv->table('rv_libro_ordenes')
                ->where('codigo_seb', $seb)
                ->max('fecha');
        }

        $clase = $dbInv->table('rv_emisor_clases')->where('codigo_seb', $seb)->first();
        $mmaMap = $fecha ? $this->getUltimosCierresMma($fecha) : [];
        $mma = $mmaMap[$seb] ?? null;

        $portafolioByEmisor = $this->getPortafolioPorEmisor();
        $pos = ($clase && $clase->id_emisor_sipro && isset($portafolioByEmisor[(int)$clase->id_emisor_sipro]))
            ? $portafolioByEmisor[(int)$clase->id_emisor_sipro]
            : null;

        $ordenes = $fecha
            ? $dbInv->table('rv_libro_ordenes')
                ->where('codigo_seb', $seb)
                ->where('fecha', $fecha)
                ->get()
            : collect();

        $demandas = $ordenes->where('tipo', 'DEMANDA')
            ->sortByDesc(fn ($o) => [(float)$o->precio, (float)$o->volumen_usd])
            ->values();

        $ofertas = $ordenes->where('tipo', 'OFERTA')
            ->sortBy(fn ($o) => [(float)$o->precio, -(float)$o->volumen_usd])
            ->values();

        $totalBidUsd = $demandas->sum(fn ($o) => (float)$o->volumen_usd);
        $totalAskUsd = $ofertas->sum(fn ($o) => (float)$o->volumen_usd);
        $maxSideUsd = max($totalBidUsd, $totalAskUsd, 1.0);

        $acum = 0.0;
        $demLadder = [];
        foreach ($demandas as $d) {
            $vol = (float)$d->volumen_usd;
            $acum += $vol;
            $demLadder[] = [
                'precio' => (float)$d->precio,
                'cantidad' => (float)$d->cantidad,
                'volumen_usd' => round($vol, 2),
                'acumulado_usd' => round($acum, 2),
                'pct_barra' => round(($acum / $maxSideUsd) * 100, 1),
                'procedencia' => $d->procedencia,
                'condicion' => $d->condicion,
                'fuente' => $d->fuente,
                'clase_origen' => $d->clase_origen,
            ];
        }

        $acum = 0.0;
        $ofLadder = [];
        foreach ($ofertas as $o) {
            $vol = (float)$o->volumen_usd;
            $acum += $vol;
            $ofLadder[] = [
                'precio' => (float)$o->precio,
                'cantidad' => (float)$o->cantidad,
                'volumen_usd' => round($vol, 2),
                'acumulado_usd' => round($acum, 2),
                'pct_barra' => round(($acum / $maxSideUsd) * 100, 1),
                'lote_minimo' => $o->lote_minimo !== null ? (float)$o->lote_minimo : null,
                'procedencia' => $o->procedencia,
                'condicion' => $o->condicion,
                'fuente' => $o->fuente,
                'clase_origen' => $o->clase_origen,
            ];
        }

        $bestBid = !empty($demLadder) ? $demLadder[0]['precio'] : null;
        $bestAsk = !empty($ofLadder) ? $ofLadder[0]['precio'] : null;
        $spreadPct = ($bestBid && $bestAsk && $bestBid > 0)
            ? round((($bestAsk - $bestBid) / $bestBid) * 100, 2)
            : null;
        $obiPct = ($totalBidUsd + $totalAskUsd) > 0
            ? round(($totalBidUsd / ($totalBidUsd + $totalAskUsd)) * 100, 2)
            : null;

        return [
            'codigo_seb' => $seb,
            'fecha' => $fecha,
            'clase' => $clase,
            'precio_cierre' => $mma && $mma->precio_cierre !== null ? (float)$mma->precio_cierre : null,
            'banda_min' => $mma && $mma->precio_minimo !== null ? (float)$mma->precio_minimo : null,
            'banda_max' => $mma && $mma->precio_maximo !== null ? (float)$mma->precio_maximo : null,
            'fecha_ult_cierre' => $mma ? $mma->fecha_ult_cierre : null,
            'portafolio' => $pos,
            'resumen' => [
                'best_bid' => $bestBid,
                'best_ask' => $bestAsk,
                'spread_pct' => $spreadPct,
                'vol_bid_usd' => round($totalBidUsd, 2),
                'vol_ask_usd' => round($totalAskUsd, 2),
                'obi_pct' => $obiPct,
            ],
            'demandas' => $demLadder,
            'ofertas' => $ofLadder,
        ];
    }

    /**
     * Serie histórica del libro (Best Bid, Best Ask, Spread, OBI, Volúmenes) cruzada con
     * precios reales negociados en inversion.shares + estacionalidad mensual 2025 vs 2026
     */
    public function getHistorico(string $codigoSeb, string $rango = '1A'): array
    {
        $dbInv = DB::connection('mysql_inversion');
        $seb = strtoupper(trim($codigoSeb));

        $clase = $dbInv->table('rv_emisor_clases')->where('codigo_seb', $seb)->first();
        $maxFecha = $dbInv->table('rv_libro_ordenes')->where('codigo_seb', $seb)->max('fecha');

        if (!$maxFecha) {
            return [
                'codigo_seb' => $seb,
                'clase' => $clase,
                'rango' => $rango,
                'serie' => [],
                'estacionalidad' => [],
            ];
        }

        $desde = match (strtoupper($rango)) {
            '30D' => date('Y-m-d', strtotime($maxFecha . ' -30 days')),
            '90D' => date('Y-m-d', strtotime($maxFecha . ' -90 days')),
            '6M'  => date('Y-m-d', strtotime($maxFecha . ' -6 months')),
            '1A'  => date('Y-m-d', strtotime($maxFecha . ' -1 year')),
            '2A'  => date('Y-m-d', strtotime($maxFecha . ' -2 years')),
            default => '2020-01-01',
        };

        $rows = $dbInv->select("
            SELECT fecha, best_bid, best_ask, spread_pct, vol_bid_usd, vol_ask_usd,
                   num_ordenes_bid, num_ordenes_ask, obi_pct, fuente
            FROM vw_rv_libro_resumen_diario
            WHERE codigo_seb = ?
              AND fecha >= ?
            ORDER BY fecha ASC
        ", [$seb, $desde]);

        // Cruzar con precios reales negociados en inversion.shares (protegido contra mezcla de nominal/tipo!)
        $sharesByDate = [];
        if ($clase && $clase->issuer_id) {
            $sharesQuery = $dbInv->table('shares')
                ->where('SHA_ISSUER_ID', (int)$clase->issuer_id)
                ->where('SHA_DATE', '>=', $desde);

            if ($clase->tipo_valor === 'ACCIONES_PREFERIDAS') {
                $sharesQuery->where('SHA_TYPE', 'ACCIONES PREFERIDAS');
            } elseif ($clase->tipo_valor === 'ACCIONES') {
                $sharesQuery->where('SHA_TYPE', 'ACCIONES');
            } elseif ($clase->tipo_valor === 'CERTIFICADOS_APORTACION') {
                $sharesQuery->where('SHA_TYPE', 'CERTIFICADOS DE APORTACION');
            }

            // Proteger CON ($2,500) vs CNA/COC ($1)
            if ($clase->precio_min_ref !== null) {
                $sharesQuery->where('SHA_PRICE', '>=', (float)$clase->precio_min_ref);
            }
            if ($clase->precio_max_ref !== null) {
                $sharesQuery->where('SHA_PRICE', '<=', (float)$clase->precio_max_ref);
            }

            $trRows = $sharesQuery
                ->selectRaw('SHA_DATE as fecha, ROUND(SUM(SHA_CASH_VALUE) / NULLIF(SUM(SHA_NUMBER), 0), 4) as precio_pond, ROUND(SUM(SHA_CASH_VALUE), 2) as monto_negociado')
                ->groupBy('SHA_DATE')
                ->get();

            foreach ($trRows as $tr) {
                $sharesByDate[$tr->fecha] = [
                    'precio' => $tr->precio_pond !== null ? (float)$tr->precio_pond : null,
                    'monto' => (float)$tr->monto_negociado,
                ];
            }
        }

        $serie = [];
        foreach ($rows as $r) {
            $trade = $sharesByDate[$r->fecha] ?? null;
            $serie[] = [
                'fecha' => $r->fecha,
                'best_bid' => $r->best_bid !== null ? (float)$r->best_bid : null,
                'best_ask' => $r->best_ask !== null ? (float)$r->best_ask : null,
                'precio_negociado' => $trade ? $trade['precio'] : null,
                'monto_negociado' => $trade ? $trade['monto'] : 0,
                'spread_pct' => $r->spread_pct !== null ? (float)$r->spread_pct : null,
                'vol_bid_usd' => (float)$r->vol_bid_usd,
                'vol_ask_usd' => (float)$r->vol_ask_usd,
                'obi_pct' => $r->obi_pct !== null ? (float)$r->obi_pct : null,
                'fuente' => $r->fuente,
            ];
        }

        // Estacionalidad mensual comparativa 2025 vs 2026 (siempre sobre todo el histórico del emisor)
        $estRows = $dbInv->select("
            SELECT
                YEAR(fecha) AS anio,
                MONTH(fecha) AS mes,
                COUNT(*) AS dias,
                ROUND(AVG(obi_pct), 2) AS obi_promedio,
                ROUND(AVG(best_bid), 4) AS bid_promedio,
                ROUND(AVG(best_ask), 4) AS ask_promedio,
                ROUND(AVG(vol_bid_usd), 2) AS vol_bid_prom,
                ROUND(AVG(vol_ask_usd), 2) AS vol_ask_prom
            FROM vw_rv_libro_resumen_diario
            WHERE codigo_seb = ?
              AND YEAR(fecha) IN (2025, 2026)
            GROUP BY YEAR(fecha), MONTH(fecha)
            ORDER BY mes ASC, anio ASC
        ", [$seb]);

        return [
            'codigo_seb' => $seb,
            'clase' => $clase,
            'rango' => $rango,
            'serie' => $serie,
            'estacionalidad' => $estRows,
        ];
    }

    /**
     * Bitácora de auditoría de boletines BVQ y listado de aliases sin mapear
     */
    public function getAuditoria(int $limit = 150): array
    {
        $dbInv = DB::connection('mysql_inversion');

        $conteos = $dbInv->table('rv_boletin_auditoria')
            ->select('estado', DB::raw('COUNT(*) as total'))
            ->groupBy('estado')
            ->pluck('total', 'estado')
            ->toArray();

        $totalBoletines = array_sum($conteos);
        $validos = ($conteos['VALIDO_CARGADO'] ?? 0) + ($conteos['VALIDO_ENRIQUECIDO'] ?? 0);
        $confiabilidadPct = $totalBoletines > 0 ? round(($validos / $totalBoletines) * 100, 2) : 100.0;

        $registros = $dbInv->table('rv_boletin_auditoria')
            ->orderBy('fecha_carpeta', 'desc')
            ->limit($limit)
            ->get();

        $sinMapear = $dbInv->select("
            SELECT emisor_raw, COUNT(*) AS ocurrencias,
                   MIN(precio) AS precio_min, MAX(precio) AS precio_max, MAX(fecha) AS ultima_fecha
            FROM rv_libro_ordenes
            WHERE codigo_seb IS NULL
            GROUP BY emisor_raw
            ORDER BY ocurrencias DESC
        ");

        $clases = $dbInv->table('rv_emisor_clases')
            ->orderBy('emisor_canonico')
            ->get(['codigo_seb', 'emisor_canonico', 'tipo_valor', 'clase_etiqueta', 'valor_nominal']);

        return [
            'kpis' => [
                'total_boletines' => $totalBoletines,
                'validos' => $validos,
                'validos_cargados' => $conteos['VALIDO_CARGADO'] ?? 0,
                'validos_enriquecidos' => $conteos['VALIDO_ENRIQUECIDO'] ?? 0,
                'stale_fecha' => $conteos['STALE_FECHA'] ?? 0,
                'stale_hash' => $conteos['STALE_HASH'] ?? 0,
                'invalidos' => $conteos['INVALIDO'] ?? 0,
                'confiabilidad_pct' => $confiabilidadPct,
            ],
            'registros' => $registros,
            'sin_mapear' => $sinMapear,
            'clases' => $clases,
        ];
    }

    /**
     * Registra un nuevo alias manual y actualiza las filas históricas sin mapear
     */
    public function guardarAlias(string $emisorRaw, string $codigoSeb, bool $usaRango = false, ?float $precioMin = null, ?float $precioMax = null): array
    {
        $dbInv = DB::connection('mysql_inversion');
        $seb = strtoupper(trim($codigoSeb));
        $norm = LibroOrdenesEtlService::normalizarNombre($emisorRaw);
        $now = now();

        $clase = $dbInv->table('rv_emisor_clases')->where('codigo_seb', $seb)->first();
        if (!$clase) {
            return ['success' => false, 'message' => "El código SEB '{$seb}' no existe en el catálogo."];
        }

        $dbInv->table('rv_emisor_alias')->updateOrInsert(
            ['emisor_raw_norm' => $norm, 'codigo_seb' => $seb],
            [
                'emisor_raw_ejemplo' => $emisorRaw,
                'usa_rango_precio' => $usaRango ? 1 : 0,
                'precio_min' => $usaRango ? $precioMin : null,
                'precio_max' => $usaRango ? $precioMax : null,
                'updated_at' => $now,
                'created_at' => $now,
            ]
        );

        // Re-etiquetar filas históricas que estaban SIN_MAPEAR
        $query = $dbInv->table('rv_libro_ordenes')
            ->whereNull('codigo_seb')
            ->where('emisor_raw', $emisorRaw);

        if ($usaRango) {
            if ($precioMin !== null) $query->where('precio', '>=', $precioMin);
            if ($precioMax !== null) $query->where('precio', '<=', $precioMax);
        }

        $actualizadas = $query->update([
            'codigo_seb' => $seb,
            'issuer_id' => $clase->issuer_id,
            'tipo_valor' => $clase->tipo_valor,
            'clase_origen' => $usaRango ? 'EXACTA_RANGO' : 'INFERIDA',
        ]);

        return [
            'success' => true,
            'message' => "Alias asignado a {$seb}. Se actualizaron {$actualizadas} órdenes históricas.",
            'actualizadas' => $actualizadas,
        ];
    }

    protected function getUltimosCierresMma(string $hastaFecha): array
    {
        $dbInv = DB::connection('mysql_inversion');
        $rows = $dbInv->select("
            SELECT m1.codigo_seb, m1.precio_cierre, m1.precio_minimo, m1.precio_maximo,
                   m1.es_liquido, m1.fecha_ult_cierre
            FROM maximos_minimos_acciones m1
            JOIN (
                SELECT codigo_seb, MAX(fecha_informacion) AS max_f
                FROM maximos_minimos_acciones
                WHERE fecha_informacion <= ?
                  AND codigo_seb IS NOT NULL AND codigo_seb <> ''
                GROUP BY codigo_seb
            ) sub ON sub.codigo_seb = m1.codigo_seb AND sub.max_f = m1.fecha_informacion
        ", [$hastaFecha]);

        $map = [];
        foreach ($rows as $r) {
            $map[strtoupper(trim($r->codigo_seb))] = $r;
        }
        return $map;
    }

    protected function getPortafolioPorEmisor(): array
    {
        $rows = DB::select("
            SELECT id_emisor,
                   SUM(cantidad_actual) AS cantidad,
                   ROUND(SUM(valor_mercado), 2) AS valor_mercado
            FROM vw_accion_posicion
            WHERE cantidad_actual > 0
            GROUP BY id_emisor
        ");

        $map = [];
        foreach ($rows as $r) {
            $map[(int)$r->id_emisor] = [
                'cantidad' => (float)$r->cantidad,
                'valor_mercado' => (float)$r->valor_mercado,
            ];
        }
        return $map;
    }

    protected function calcularSenalTactica(
        ?float $bestBid,
        ?float $bestAsk,
        ?float $precioCierre,
        float $volBid,
        float $volAsk,
        ?float $obiPct
    ): array {
        if ($bestBid !== null && $bestAsk !== null && $bestBid >= $bestAsk) {
            return ['CRUCE_INMINENTE', 'Cruce Inminente (Bid ≥ Ask)', 'success'];
        }
        if ($volBid > 0 && $volAsk <= 0) {
            if ($precioCierre && $bestBid !== null && $bestBid >= $precioCierre) {
                return ['DEMANDA_PURA_ALZA', 'Solo Demanda ≥ Cierre', 'success'];
            }
            return ['SOLO_DEMANDA', 'Solo Demanda (Sin Oferta)', 'success'];
        }
        if ($volAsk > 0 && $volBid <= 0) {
            return ['SOLO_OFERTA', 'Solo Oferta (Sin Demanda)', 'danger'];
        }
        if ($obiPct !== null && $obiPct >= 70) {
            return ['PRESION_COMPRADORA', 'Presión Compradora', 'success'];
        }
        if ($obiPct !== null && $obiPct <= 25 && $volAsk >= 10000) {
            return ['PARED_VENDEDORA', 'Pared Vendedora', 'danger'];
        }
        if ($bestBid !== null && $precioCierre && $bestBid > $precioCierre) {
            return ['BID_SOBRE_CIERRE', 'Bid > Último Cierre', 'warning'];
        }
        return ['EQUILIBRADO', 'Libro Equilibrado', 'neutral'];
    }
}
