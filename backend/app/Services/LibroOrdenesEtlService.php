<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class LibroOrdenesEtlService
{
    protected ?BvqDownloaderService $downloaderService;

    /** @var array<string, object> Cache de rv_emisor_clases por codigo_seb */
    protected array $clasesCache = [];

    /** @var array<string, array<int, object>> Cache de rv_emisor_alias por emisor_raw_norm */
    protected array $aliasCache = [];

    public function __construct(?BvqDownloaderService $downloaderService = null)
    {
        $this->downloaderService = $downloaderService;
    }

    public function getBaseDirectories(): array
    {
        $dirs = [];
        if ($this->downloaderService) {
            $dirs[] = rtrim($this->downloaderService->getBaseDirectory(), '\\/');
        }
        $envDir = env('BVQ_DOWNLOAD_DIR');
        if ($envDir) {
            $dirs[] = rtrim($envDir, '\\/');
        }
        $dirs[] = 'C:\\Users\\super\\DATOS\\004. DatosBVQ';
        return array_values(array_unique($dirs));
    }

    /**
     * Normaliza un nombre de emisor para búsqueda de alias (sin tildes, sin puntuación extra, mayúsculas)
     */
    public static function normalizarNombre(string $texto): string
    {
        $s = mb_strtoupper(trim($texto));
        $s = strtr($s, [
            'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ü' => 'U', 'Ñ' => 'N',
            "\u{00A0}" => ' ',
        ]);
        $s = preg_replace('/[^A-Z0-9\s]/', ' ', $s);
        $s = preg_replace('/\s+/', ' ', trim($s));
        return $s;
    }

    /**
     * Puebla y sincroniza el catálogo maestro rv_emisor_clases y los alias conocidos en rv_emisor_alias
     */
    public function seedCatalogoClasesDesdeDb(): array
    {
        $dbInv = DB::connection('mysql_inversion');
        $now = now();

        // 1. Mapeo explícito conocido: codigo_seb => [id_emisor_sipro, issuer_id, tipo_valor, clase_etiqueta, min_ref, max_ref, es_principal]
        $knownMeta = [
            'PRE' => ['sipro' => 6,  'issuer' => 50, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'GYL' => ['sipro' => 7,  'issuer' => 21, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'PCD' => ['sipro' => 8,  'issuer' => 24, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'BLD' => ['sipro' => 5,  'issuer' => 28, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'AST' => ['sipro' => 10, 'issuer' => 71, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'SLU' => ['sipro' => 32, 'issuer' => 2,  'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'CRS' => ['sipro' => 29, 'issuer' => 22, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'BVQ' => ['sipro' => 16, 'issuer' => 12, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'BVG' => ['sipro' => 15, 'issuer' => 62, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'BRI' => ['sipro' => 14, 'issuer' => 18, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'HLE' => ['sipro' => null, 'issuer' => 6, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'CNC' => ['sipro' => null, 'issuer' => 15, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria', 'principal' => 1],
            'CNP' => ['sipro' => null, 'issuer' => 15, 'tipo' => 'ACCIONES_PREFERIDAS', 'clase' => 'Preferida', 'principal' => 0],
            'CNA' => ['sipro' => null, 'issuer' => 31, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria', 'min' => 0.01, 'max' => 499.99, 'principal' => 1],
            'CON' => ['sipro' => null, 'issuer' => 31, 'tipo' => 'ACCIONES_PREFERIDAS', 'clase' => 'Preferida Serie A ($2,500)', 'min' => 500.00, 'max' => 999999.00, 'principal' => 0],
            'COC' => ['sipro' => null, 'issuer' => 31, 'tipo' => 'ACCIONES_PREFERIDAS', 'clase' => 'Preferida Serie B ($1)', 'min' => 0.01, 'max' => 499.99, 'principal' => 0],
            'MPC' => ['sipro' => 53, 'issuer' => 33, 'tipo' => 'CERTIFICADOS_APORTACION', 'clase' => 'Certificado Aportación'],
            'SCD' => ['sipro' => 63, 'issuer' => 25, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'ISC' => ['sipro' => null, 'issuer' => 26, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'PAT' => ['sipro' => 56, 'issuer' => 45, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'TCK' => ['sipro' => 68, 'issuer' => 65, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'CLF' => ['sipro' => 69, 'issuer' => 51, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'EFL' => ['sipro' => 46, 'issuer' => 44, 'tipo' => 'ACCIONES', 'clase' => 'Ordinaria'],
            'HCR' => ['sipro' => null, 'issuer' => null, 'tipo' => 'VTP', 'clase' => 'Fideicomiso Hotel Ciudad del Río'],
            'OMN' => ['sipro' => null, 'issuer' => null, 'tipo' => 'VTP', 'clase' => 'Fideicomiso Omni Hospital'],
            'VGM' => ['sipro' => null, 'issuer' => null, 'tipo' => 'VTP', 'clase' => 'Fideicomiso GM Hotel'],
        ];

        // Resolver mapa legacy -> sipro y shares issuers para auto-completar issuer_id
        $legacyToSipro = DB::table('map_emisor_legacy')->pluck('id_emisor', 'id_emisor_legacy')->toArray();
        $sharesIssuers = $dbInv->select("
            SELECT SHA_ISSUER_ID, MAX(SHA_ISSUER) AS nombre
            FROM shares
            GROUP BY SHA_ISSUER_ID
        ");
        $sharesByNorm = [];
        foreach ($sharesIssuers as $si) {
            $sharesByNorm[self::normalizarNombre((string)$si->nombre)] = (int)$si->SHA_ISSUER_ID;
        }

        // 2. Importar todos los codigo_seb desde maximos_minimos_acciones
        $mmaRows = $dbInv->select("
            SELECT m1.codigo_seb, m1.emisor, m1.valor_nominal, m1.precio_cierre
            FROM maximos_minimos_acciones m1
            JOIN (
                SELECT codigo_seb, MAX(fecha_informacion) AS max_f
                FROM maximos_minimos_acciones
                WHERE codigo_seb IS NOT NULL AND codigo_seb <> ''
                GROUP BY codigo_seb
            ) sub ON sub.codigo_seb = m1.codigo_seb AND sub.max_f = m1.fecha_informacion
        ");

        $clasesUpserted = 0;
        foreach ($mmaRows as $row) {
            $seb = strtoupper(trim((string)$row->codigo_seb));
            if ($seb === '') continue;

            $emisorClean = trim(preg_replace('/\s+/', ' ', str_replace('*', '', (string)$row->emisor)));
            $meta = $knownMeta[$seb] ?? [];

            $tipoValor = $meta['tipo'] ?? $this->inferirTipoValorPorNombre($emisorClean);
            $issuerId = $meta['issuer'] ?? $this->buscarIssuerIdPorNombre($emisorClean, $sharesByNorm);
            $idEmisorSipro = $meta['sipro'] ?? ($issuerId && isset($legacyToSipro[$issuerId]) ? (int)$legacyToSipro[$issuerId] : null);

            $dbInv->table('rv_emisor_clases')->updateOrInsert(
                ['codigo_seb' => $seb],
                [
                    'issuer_id' => $issuerId,
                    'id_emisor_sipro' => $idEmisorSipro,
                    'emisor_canonico' => $emisorClean,
                    'tipo_valor' => $tipoValor,
                    'clase_etiqueta' => $meta['clase'] ?? ($tipoValor === 'ACCIONES_PREFERIDAS' ? 'Preferida' : 'Ordinaria'),
                    'valor_nominal' => $row->valor_nominal !== null ? (float)$row->valor_nominal : null,
                    'precio_min_ref' => $meta['min'] ?? null,
                    'precio_max_ref' => $meta['max'] ?? null,
                    'es_clase_principal' => $meta['principal'] ?? 1,
                    'activo' => 1,
                    'updated_at' => $now,
                    'created_at' => $now,
                ]
            );
            $clasesUpserted++;
        }

        // Asegurar clases conocidas aunque no estuvieran en la última fecha de maximos_minimos
        foreach ($knownMeta as $seb => $meta) {
            $exists = $dbInv->table('rv_emisor_clases')->where('codigo_seb', $seb)->exists();
            if (!$exists) {
                $dbInv->table('rv_emisor_clases')->insert([
                    'codigo_seb' => $seb,
                    'issuer_id' => $meta['issuer'] ?? null,
                    'id_emisor_sipro' => $meta['sipro'] ?? null,
                    'emisor_canonico' => $seb,
                    'tipo_valor' => $meta['tipo'] ?? 'ACCIONES',
                    'clase_etiqueta' => $meta['clase'] ?? 'Ordinaria',
                    'precio_min_ref' => $meta['min'] ?? null,
                    'precio_max_ref' => $meta['max'] ?? null,
                    'es_clase_principal' => $meta['principal'] ?? 1,
                    'activo' => 1,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                $clasesUpserted++;
            }
        }

        // 3. Sembrar alias conocidos de RentaVariableDemandas / Ofertas (los 36 textos crudos verificados)
        $aliases = [
            ['ALICOSTA BK HOLDING S.A.', 'ABK', 0, null, null],
            ['ASOCIACION MUT. PICHINCHA', 'MPC', 0, null, null],
            ['ASOCIACIÓN MUTUALISTA DE AHORR', 'MPC', 0, null, null],
            ['BANCO  GUAYAQUIL .S.A', 'GYL', 0, null, null],
            ['BANCO GUAYAQUIL S.A.', 'GYL', 0, null, null],
            ['BANCO DE GUAYAQUIL', 'GYL', 0, null, null],
            ['BANCO BOLIVARIANO', 'BLD', 0, null, null],
            ['BANCO DE LA PRODUCCIÓN S.A. PR', 'PRE', 0, null, null],
            ['PRODUBANCO S.A.', 'PRE', 0, null, null],
            ['BANCO DEL AUSTRO', 'AST', 0, null, null],
            ['BANCO DEL AUSTRO S.A.', 'AST', 0, null, null],
            ['BANCO PICHINCHA C.A.', 'PCD', 0, null, null],
            ['BEVERAGE BRAND & PATENTS COMPA', 'BBP', 0, null, null],
            ['BIENES RAICES E INVERSIONES DE', 'FIO', 0, null, null],
            ['BOLSA DE VALORES DE GUAYAQUIL', 'BVG', 0, null, null],
            ['BOLSA DE VALORES DE QUITO BVQ', 'BVQ', 0, null, null],
            ['BRIKAPITAL S.A', 'BRI', 0, null, null],
            ['CERRO ALTO HIGHFOREST S.A', 'CAL', 0, null, null],
            ['CERVECERIA NACIONAL CN S.A.', 'CNC', 0, null, null],
            ['CERVECERÍA NACIONAL CN S.A.', 'CNC', 0, null, null],
            // CONCLINA multi-clase por rango de precio (< $500 = CNA Ordinaria $1; >= $500 = CON Preferida A $2,500)
            ['CONCLINA C.A.', 'CNA', 1, 0.01, 499.99],
            ['CONCLINA C.A.', 'CON', 1, 500.00, 999999.00],
            ['CONJUNTO CLÍNICO NACIONAL CONC', 'CNA', 1, 0.01, 499.99],
            ['CONJUNTO CLÍNICO NACIONAL CONC', 'CON', 1, 500.00, 999999.00],
            ['CORPORACIÓN FAVORITA', 'SLU', 0, null, null],
            ['CRISTALERÍA DEL ECUADOR S.A. C', 'CRS', 0, null, null],
            ['EL SENDERO FORESTAL PATHFOREST', 'PAT', 0, null, null],
            ['FIDEICOMISO MERCANTIL GM HOTEL', 'VGM', 0, null, null],
            ['FIDEICOMISO MERCANTIL HOTEL CI', 'HCR', 0, null, null],
            ['FIDEICOMISO MERCANTIL TITULARI', 'OMN', 0, null, null],
            ['HOLCIM ECUADOR', 'HLE', 0, null, null],
            ['HOLDING TONICORP.S.A', 'TON', 0, null, null],
            ['HOTEL COLON INTERNACIONAL', 'HCD', 0, null, null],
            ['INVERSANCARLOS S.A.', 'ISC', 0, null, null],
            ['LA CUMBRE FORESTAL PEAKFOREST', 'CMB', 0, null, null],
            ['LA ENSENADA FORESTAL S.A.', 'EFR', 0, null, null],
            ['SOC.AGRICOLA IND.SAN CARLOS', 'SCD', 0, null, null],
            ['SOCIEDAD AGRÍCOLA E INDUSTRIAL', 'SCD', 0, null, null],
            ['TECATEAK S.A', 'TCK', 0, null, null],
        ];

        $aliasUpserted = 0;
        foreach ($aliases as [$raw, $seb, $usaRango, $pMin, $pMax]) {
            $norm = self::normalizarNombre($raw);
            $dbInv->table('rv_emisor_alias')->updateOrInsert(
                ['emisor_raw_norm' => $norm, 'codigo_seb' => $seb],
                [
                    'emisor_raw_ejemplo' => $raw,
                    'usa_rango_precio' => $usaRango,
                    'precio_min' => $pMin,
                    'precio_max' => $pMax,
                    'updated_at' => $now,
                    'created_at' => $now,
                ]
            );
            $aliasUpserted++;
        }

        $this->recargarCaches();

        return [
            'clases_upserted' => $clasesUpserted,
            'aliases_upserted' => $aliasUpserted,
        ];
    }

    protected function recargarCaches(): void
    {
        $dbInv = DB::connection('mysql_inversion');
        $this->clasesCache = [];
        foreach ($dbInv->table('rv_emisor_clases')->get() as $c) {
            $this->clasesCache[strtoupper($c->codigo_seb)] = $c;
        }
        $this->aliasCache = [];
        foreach ($dbInv->table('rv_emisor_alias')->get() as $a) {
            $this->aliasCache[$a->emisor_raw_norm][] = $a;
        }
    }

    /**
     * Descubre en disco todas las carpetas diarias disponibles (YYYY_MM/YYYY_MM_DD/001_InformacionContinua)
     * con sus archivos de agente 15:30 y/o boletín ofertas-y-demandas.xls
     */
    public function discoverFilesOnDisk(?string $desde = null, ?string $hasta = null): array
    {
        $days = [];

        foreach ($this->getBaseDirectories() as $baseDir) {
            if (!is_dir($baseDir)) continue;

            // Escanear {base}/{YYYY}_{MM}/{YYYY}_{MM}_{DD}/001_InformacionContinua
            $monthDirs = glob($baseDir . DIRECTORY_SEPARATOR . '202?_??', GLOB_ONLYDIR) ?: [];
            sort($monthDirs);

            foreach ($monthDirs as $mDir) {
                $dayDirs = glob($mDir . DIRECTORY_SEPARATOR . '202?_??_??', GLOB_ONLYDIR) ?: [];
                sort($dayDirs);

                foreach ($dayDirs as $dDir) {
                    $baseName = basename($dDir);
                    if (!preg_match('/^(\d{4})_(\d{2})_(\d{2})$/', $baseName, $m)) continue;
                    $fecha = "{$m[1]}-{$m[2]}-{$m[3]}";

                    if ($desde && $fecha < $desde) continue;
                    if ($hasta && $fecha > $hasta) continue;

                    $infoDir = $dDir . DIRECTORY_SEPARATOR . '001_InformacionContinua';
                    if (!is_dir($infoDir)) {
                        $infoDir = $dDir;
                    }

                    $demFiles = glob($infoDir . DIRECTORY_SEPARATOR . 'RentaVariableDemandas_*.xlsx') ?: [];
                    $ofFiles  = glob($infoDir . DIRECTORY_SEPARATOR . 'RentaVariableOfertas_*.xlsx') ?: [];
                    $oydFiles = glob($infoDir . DIRECTORY_SEPARATOR . 'ofertas-y-demandas*.xls') ?: [];

                    if (empty($demFiles) && empty($ofFiles) && empty($oydFiles)) continue;

                    // Si hubiera múltiples capturas en un día, tomar la más tardía (última al ordenar por nombre)
                    sort($demFiles);
                    sort($ofFiles);
                    sort($oydFiles);

                    if (!isset($days[$fecha])) {
                        $days[$fecha] = [
                            'fecha' => $fecha,
                            'demandas' => !empty($demFiles) ? end($demFiles) : null,
                            'ofertas' => !empty($ofFiles) ? end($ofFiles) : null,
                            'boletin' => !empty($oydFiles) ? end($oydFiles) : null,
                        ];
                    }
                }
            }
        }

        ksort($days);
        return array_values($days);
    }

    /**
     * Importa una fecha puntual (idempotente)
     */
    public function importDate(string $fecha): array
    {
        return $this->importRange($fecha, $fecha, false);
    }

    /**
     * Importa un rango de fechas (o todo el disco si desde/hasta son null) en lotes optimizados vía Node.js
     */
    public function importRange(?string $desde = null, ?string $hasta = null, bool $soloPendientes = false): array
    {
        if (empty($this->clasesCache)) {
            $this->seedCatalogoClasesDesdeDb();
        }

        $dbInv = DB::connection('mysql_inversion');

        if ($soloPendientes && !$desde) {
            $ultimaFecha = $dbInv->table('rv_libro_ordenes')->max('fecha');
            if ($ultimaFecha) {
                $desde = $ultimaFecha; // Re-evaluar el último día (por si llegó el boletín enriquecedor) + nuevos
            }
        }

        $manifestAll = $this->discoverFilesOnDisk($desde, $hasta);
        if (empty($manifestAll)) {
            return [
                'success' => true,
                'message' => 'No se encontraron archivos de ofertas/demandas para el rango solicitado.',
                'dias_procesados' => 0,
                'ordenes_insertadas' => 0,
            ];
        }

        // Precargar hashes de boletines válidos previos al rango para detectar archivos repetidos entre días
        $minFechaRango = $manifestAll[0]['fecha'];
        $seenHashes = [];
        $prevAudits = $dbInv->table('rv_boletin_auditoria')
            ->where('fecha_carpeta', '<', $minFechaRango)
            ->whereIn('estado', ['VALIDO_CARGADO', 'VALIDO_ENRIQUECIDO'])
            ->pluck('fecha_carpeta', 'sha256')
            ->toArray();
        foreach ($prevAudits as $h => $f) {
            $seenHashes[$h] = $f;
        }

        $summary = [
            'success' => true,
            'dias_encontrados' => count($manifestAll),
            'dias_agente_1530' => 0,
            'dias_boletin_cargado' => 0,
            'dias_boletin_enriquecido' => 0,
            'dias_boletin_stale_fecha' => 0,
            'dias_boletin_stale_hash' => 0,
            'dias_boletin_invalido' => 0,
            'ordenes_insertadas' => 0,
            'ordenes_sin_mapear' => 0,
            'clases_nuevas' => 0,
            'alias_sin_mapear' => [],
        ];

        $helperScript = app_path('Services/import_libro_ordenes_helper.cjs');
        $chunks = array_chunk($manifestAll, 60);

        foreach ($chunks as $chunkIdx => $chunk) {
            $tmpManifest = storage_path("app/tmp_rv_manifest_{$chunkIdx}_" . uniqid() . '.json');
            $tmpOutput   = storage_path("app/tmp_rv_output_{$chunkIdx}_" . uniqid() . '.json');

            file_put_contents($tmpManifest, json_encode($chunk));
            $cmd = sprintf('node "%s" --mode batch --manifest "%s" --output "%s"', $helperScript, $tmpManifest, $tmpOutput);
            $cmdOut = shell_exec($cmd . ' 2>&1');

            @unlink($tmpManifest);

            if (!file_exists($tmpOutput)) {
                Log::error("LibroOrdenesEtlService: fallo helper Node en chunk {$chunkIdx}: {$cmdOut}");
                continue;
            }

            $parsed = json_decode(file_get_contents($tmpOutput), true);
            @unlink($tmpOutput);

            if (!$parsed || empty($parsed['items'])) {
                continue;
            }

            foreach ($parsed['items'] as $dayItem) {
                $this->procesarDia($dayItem, $seenHashes, $summary);
            }
        }

        $summary['alias_sin_mapear'] = array_values(array_unique($summary['alias_sin_mapear']));
        $summary['ultima_fecha_en_bd'] = $dbInv->table('rv_libro_ordenes')->max('fecha');

        return $summary;
    }

    /**
     * Procesa un día individual aplicando la jerarquía de fuentes y Compuerta de Calidad
     */
    protected function procesarDia(array $dayItem, array &$seenHashes, array &$summary): void
    {
        $dbInv = DB::connection('mysql_inversion');
        $fecha = $dayItem['fecha'];
        $agente = $dayItem['agente'] ?? null;
        $boletin = $dayItem['boletin'] ?? null;
        $now = now();

        $tieneAgente = $agente && !empty($agente['orders']);

        // 1. Registrar cualquier nuevo codigo_seb descubierto en el boletín
        if ($boletin && !empty($boletin['clases_detectadas'])) {
            foreach ($boletin['clases_detectadas'] as $cl) {
                $seb = strtoupper(trim((string)($cl['codigo_seb'] ?? '')));
                if ($seb !== '' && !isset($this->clasesCache[$seb])) {
                    $dbInv->table('rv_emisor_clases')->updateOrInsert(
                        ['codigo_seb' => $seb],
                        [
                            'emisor_canonico' => $cl['emisor_canonico'] ?? $seb,
                            'tipo_valor' => $cl['tipo_valor'] ?? 'ACCIONES',
                            'clase_etiqueta' => ($cl['tipo_valor'] ?? '') === 'ACCIONES_PREFERIDAS' ? 'Preferida' : 'Ordinaria',
                            'es_clase_principal' => ($cl['tipo_valor'] ?? '') === 'ACCIONES_PREFERIDAS' ? 0 : 1,
                            'activo' => 1,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]
                    );
                    $this->clasesCache[$seb] = $dbInv->table('rv_emisor_clases')->where('codigo_seb', $seb)->first();
                    $summary['clases_nuevas']++;
                }
            }
        }

        // 2. Evaluar Compuerta de Calidad del Boletín OYD (si existe)
        $boletinValido = false;
        $estadoAudit = null;
        $obsAudit = null;

        if ($boletin) {
            $sha = (string)($boletin['sha256'] ?? str_repeat('0', 64));
            $fechaInt = $boletin['fecha_interna'] ?? null;
            $filasRv = (int)($boletin['filas_rv'] ?? 0);

            if (empty($boletin['ok']) || $filasRv === 0) {
                $estadoAudit = 'INVALIDO';
                $obsAudit = $boletin['error'] ?? 'Sin filas válidas de Renta Variable';
                $summary['dias_boletin_invalido']++;
            } elseif (!empty($fechaInt) && $fechaInt !== $fecha) {
                $estadoAudit = 'STALE_FECHA';
                $obsAudit = "Fecha interna ({$fechaInt}) difiere de la fecha carpeta ({$fecha}). Boletín repetido por BVQ.";
                $summary['dias_boletin_stale_fecha']++;
            } elseif (isset($seenHashes[$sha])) {
                $estadoAudit = 'STALE_HASH';
                $obsAudit = "Archivo idéntico (SHA-256) al ya cargado en {$seenHashes[$sha]}.";
                $summary['dias_boletin_stale_hash']++;
            } else {
                $boletinValido = true;
                $seenHashes[$sha] = $fecha;
            }
        }

        // 3. Construir filas a insertar en rv_libro_ordenes según jerarquía
        $rowsToInsert = [];
        $ordenesCruzadas = 0;

        if ($tieneAgente) {
            $summary['dias_agente_1530']++;

            // Índice del boletín válido (si existe) para enriquecer lote_minimo, liquidez_bvq y confirmar codigo_seb
            $boletinPool = [];
            if ($boletinValido && !empty($boletin['orders'])) {
                foreach ($boletin['orders'] as $idx => $bo) {
                    $bo['_used'] = false;
                    $boletinPool[$idx] = $bo;
                }
            }

            foreach ($agente['orders'] as $ao) {
                $emRaw = (string)$ao['emisor_raw'];
                $precio = (float)$ao['precio'];
                $cantidad = (float)$ao['cantidad'];
                $tipo = $ao['tipo'];

                [$seb, $tipoValor, $issuerId, $claseOrigen] = $this->resolverClaseDesdeAlias($emRaw, $precio);

                $loteMin = null;
                $liquidez = null;
                $enriquecido = 0;

                // Cruce de enriquecimiento contra boletín válido
                if (!empty($boletinPool)) {
                    $matchIdx = $this->buscarMatchEnBoletin($boletinPool, $tipo, $seb, $issuerId, $cantidad, $precio);
                    if ($matchIdx !== null) {
                        $boMatch = $boletinPool[$matchIdx];
                        $boletinPool[$matchIdx]['_used'] = true;
                        $enriquecido = 1;
                        $ordenesCruzadas++;
                        $loteMin = $boMatch['lote_minimo'] ?? null;
                        $liquidez = $boMatch['liquidez_bvq'] ?? null;
                        // Confirmar codigo_seb y tipo_valor oficiales del boletín
                        if (!empty($boMatch['codigo_seb'])) {
                            $seb = $boMatch['codigo_seb'];
                            $tipoValor = $boMatch['tipo_valor'] ?? $tipoValor;
                            $claseOrigen = 'EXACTA_BOLETIN';
                            if (isset($this->clasesCache[$seb])) {
                                $issuerId = $this->clasesCache[$seb]->issuer_id ?? $issuerId;
                            }
                        }
                    }
                }

                if ($seb === null) {
                    $summary['ordenes_sin_mapear']++;
                    $summary['alias_sin_mapear'][] = $emRaw;
                }

                $rowsToInsert[] = [
                    'fecha' => $fecha,
                    'hora_captura' => $ao['hora_captura'] ?? $agente['hora_captura'],
                    'tipo' => $tipo,
                    'codigo_seb' => $seb,
                    'issuer_id' => $issuerId,
                    'tipo_valor' => $tipoValor,
                    'emisor_raw' => mb_substr($emRaw, 0, 160),
                    'cantidad' => $cantidad,
                    'precio' => $precio,
                    'volumen_usd' => (float)$ao['volumen_usd'],
                    'lote_minimo' => $loteMin,
                    'condicion' => $ao['condicion'] ?? 'T + 3',
                    'liquidez_bvq' => $liquidez,
                    'procedencia' => $ao['procedencia'] ?? null,
                    'fuente' => 'AGENTE_1530',
                    'clase_origen' => $claseOrigen,
                    'enriquecido_boletin' => $enriquecido,
                    'archivo_origen' => $ao['archivo_origen'],
                    'created_at' => $now,
                ];
            }

            if ($boletinValido) {
                $estadoAudit = 'VALIDO_ENRIQUECIDO';
                $obsAudit = "Enriquecidas {$ordenesCruzadas} de " . count($agente['orders']) . " órdenes del agente 15:30.";
                $summary['dias_boletin_enriquecido']++;
            }
        } elseif ($boletinValido && !empty($boletin['orders'])) {
            // Histórico previo al agente (Dic 2024 - Nov 2026)
            $estadoAudit = 'VALIDO_CARGADO';
            $obsAudit = 'Cargado como fuente histórica oficial (sin captura agente 15:30).';
            $summary['dias_boletin_cargado']++;

            foreach ($boletin['orders'] as $bo) {
                $seb = $bo['codigo_seb'];
                $emRaw = (string)($bo['emisor_raw'] ?? '');
                $precio = (float)$bo['precio'];
                $tipoValor = $bo['tipo_valor'] ?? 'ACCIONES';
                $claseOrigen = 'EXACTA_BOLETIN';

                // Si el boletín omitió el código SEB en un emisor nuevo, resolver vía alias/catálogo
                if (empty($seb) && $emRaw !== '') {
                    [$seb, $tipoValorRes, , $claseOrigen] = $this->resolverClaseDesdeAlias($emRaw, $precio);
                    $tipoValor = $tipoValor ?: $tipoValorRes;
                }

                // Salvaguarda CONCLINA: si el boletín etiquetó CON (Pref. Serie A $2,500) con precio < $50,
                // corresponde en realidad a COC (Pref. Serie B $1)
                if ($seb === 'CON' && $precio < 50.0) {
                    $seb = 'COC';
                    $tipoValor = 'ACCIONES_PREFERIDAS';
                    $claseOrigen = 'EXACTA_RANGO';
                }

                $claseObj = $seb ? ($this->clasesCache[$seb] ?? null) : null;
                $issuerId = $claseObj ? $claseObj->issuer_id : null;
                $tipoValor = $bo['tipo_valor'] ?? ($claseObj->tipo_valor ?? $tipoValor);

                $rowsToInsert[] = [
                    'fecha' => $fecha,
                    'hora_captura' => null,
                    'tipo' => $bo['tipo'],
                    'codigo_seb' => $seb,
                    'issuer_id' => $issuerId,
                    'tipo_valor' => $tipoValor,
                    'emisor_raw' => mb_substr($emRaw, 0, 160),
                    'cantidad' => (float)$bo['cantidad'],
                    'precio' => $precio,
                    'volumen_usd' => (float)$bo['volumen_usd'],
                    'lote_minimo' => $bo['lote_minimo'] ?? null,
                    'condicion' => $bo['condicion'] ?? 'T + 3',
                    'liquidez_bvq' => $bo['liquidez_bvq'] ?? null,
                    'procedencia' => null,
                    'fuente' => 'BOLETIN_OYD',
                    'clase_origen' => $claseOrigen,
                    'enriquecido_boletin' => 1,
                    'archivo_origen' => $bo['archivo_origen'],
                    'created_at' => $now,
                ];
            }
        }

        // 4. Persistencia transaccional idempotente por fecha
        $dbInv->transaction(function () use ($dbInv, $fecha, $rowsToInsert, $boletin, $estadoAudit, $obsAudit, $tieneAgente, $agente, $ordenesCruzadas, $now, &$summary) {
            if (!empty($rowsToInsert)) {
                $dbInv->table('rv_libro_ordenes')->where('fecha', $fecha)->delete();
                foreach (array_chunk($rowsToInsert, 250) as $batch) {
                    $dbInv->table('rv_libro_ordenes')->insert($batch);
                }
                $summary['ordenes_insertadas'] += count($rowsToInsert);
            }

            if ($boletin && $estadoAudit) {
                $dbInv->table('rv_boletin_auditoria')->updateOrInsert(
                    ['fecha_carpeta' => $fecha],
                    [
                        'fecha_interna' => $boletin['fecha_interna'] ?? null,
                        'archivo' => $boletin['filename'] ?? '',
                        'sha256' => $boletin['sha256'] ?? str_repeat('0', 64),
                        'formato_detectado' => $boletin['formato_detectado'] ?? null,
                        'estado' => $estadoAudit,
                        'filas_rv' => (int)($boletin['filas_rv'] ?? 0),
                        'ordenes_agente' => $tieneAgente ? count($agente['orders']) : 0,
                        'ordenes_cruzadas' => $ordenesCruzadas,
                        'observacion' => mb_substr((string)$obsAudit, 0, 255),
                        'procesado_at' => $now,
                    ]
                );
            }
        });
    }

    /**
     * Resuelve codigo_seb, tipo_valor, issuer_id y clase_origen para una fila del Agente 15:30
     */
    protected function resolverClaseDesdeAlias(string $emisorRaw, float $precio): array
    {
        $norm = self::normalizarNombre($emisorRaw);
        $candidates = $this->aliasCache[$norm] ?? [];

        if (!empty($candidates)) {
            // 1. Si hay reglas por rango de precio (ej. CONCLINA < 500 -> CNA, >= 500 -> CON)
            $rangoMatches = array_filter($candidates, fn ($c) => (bool)$c->usa_rango_precio);
            if (!empty($rangoMatches)) {
                foreach ($rangoMatches as $c) {
                    $min = $c->precio_min !== null ? (float)$c->precio_min : 0.0;
                    $max = $c->precio_max !== null ? (float)$c->precio_max : PHP_FLOAT_MAX;
                    if ($precio >= $min && $precio <= $max) {
                        $cl = $this->clasesCache[$c->codigo_seb] ?? null;
                        return [
                            $c->codigo_seb,
                            $cl->tipo_valor ?? 'ACCIONES',
                            $cl->issuer_id ?? null,
                            'EXACTA_RANGO',
                        ];
                    }
                }
            }

            // 2. Alias directo único
            $c = $candidates[0];
            $cl = $this->clasesCache[$c->codigo_seb] ?? null;
            return [
                $c->codigo_seb,
                $cl->tipo_valor ?? 'ACCIONES',
                $cl->issuer_id ?? null,
                'INFERIDA',
            ];
        }

        // 3. Fallback por prefijo/contención contra rv_emisor_clases (clase principal)
        foreach ($this->clasesCache as $seb => $cl) {
            if (!$cl->es_clase_principal) continue;
            $cNorm = self::normalizarNombre((string)$cl->emisor_canonico);
            if ($cNorm !== '' && strlen($norm) >= 8 && (str_starts_with($cNorm, $norm) || str_starts_with($norm, $cNorm))) {
                return [$seb, $cl->tipo_valor ?? 'ACCIONES', $cl->issuer_id ?? null, 'INFERIDA'];
            }
        }

        return [null, 'ACCIONES', null, 'SIN_MAPEAR'];
    }

    /**
     * Busca la postura equivalente en el boletín OYD del mismo día para enriquecer lote_minimo/liquidez/SEB
     */
    protected function buscarMatchEnBoletin(array $pool, string $tipo, ?string $seb, ?int $issuerId, float $cantidad, float $precio): ?int
    {
        foreach ($pool as $idx => $bo) {
            if (!empty($bo['_used'])) continue;
            if ($bo['tipo'] !== $tipo) continue;
            if (abs((float)$bo['precio'] - $precio) > 0.0001) continue;
            if (abs((float)$bo['cantidad'] - $cantidad) > 0.01) continue;

            // Match por mismo codigo_seb o mismo issuer_id (permite confirmar COC vs CNA o CNP vs CNC)
            $boSeb = $bo['codigo_seb'] ?? null;
            $boIssuer = ($boSeb && isset($this->clasesCache[$boSeb])) ? $this->clasesCache[$boSeb]->issuer_id : null;

            if ($seb && $boSeb === $seb) {
                return $idx;
            }
            if ($issuerId && $boIssuer && $issuerId === $boIssuer) {
                return $idx;
            }
        }
        return null;
    }

    protected function inferirTipoValorPorNombre(string $nombre): string
    {
        $u = self::normalizarNombre($nombre);
        if (str_contains($u, 'PREFERID')) return 'ACCIONES_PREFERIDAS';
        if (str_contains($u, 'MUTUALISTA')) return 'CERTIFICADOS_APORTACION';
        if (str_contains($u, 'FONDO DE INVERSION') || str_contains($u, 'FONDO COLECTIVO')) return 'CUOTAS_PARTICIPACION';
        if (str_contains($u, 'FIDEICOMISO')) return 'VTP';
        return 'ACCIONES';
    }

    protected function buscarIssuerIdPorNombre(string $nombre, array $sharesByNorm): ?int
    {
        $norm = self::normalizarNombre($nombre);
        if (isset($sharesByNorm[$norm])) {
            return $sharesByNorm[$norm];
        }
        foreach ($sharesByNorm as $sNorm => $id) {
            if (strlen($norm) >= 6 && strlen($sNorm) >= 6 && (str_contains($sNorm, $norm) || str_contains($norm, $sNorm))) {
                return $id;
            }
        }
        return null;
    }

    /**
     * Devuelve métricas globales de estado del módulo ETL
     */
    public function getStatus(): array
    {
        $dbInv = DB::connection('mysql_inversion');
        return [
            'ultima_fecha' => $dbInv->table('rv_libro_ordenes')->max('fecha'),
            'primera_fecha' => $dbInv->table('rv_libro_ordenes')->min('fecha'),
            'total_ordenes' => $dbInv->table('rv_libro_ordenes')->count(),
            'total_dias' => $dbInv->table('rv_libro_ordenes')->distinct()->count('fecha'),
            'dias_agente_1530' => $dbInv->table('rv_libro_ordenes')->where('fuente', 'AGENTE_1530')->distinct()->count('fecha'),
            'dias_boletin_oyd' => $dbInv->table('rv_libro_ordenes')->where('fuente', 'BOLETIN_OYD')->distinct()->count('fecha'),
            'clases_registradas' => $dbInv->table('rv_emisor_clases')->count(),
            'aliases_registrados' => $dbInv->table('rv_emisor_alias')->count(),
            'ordenes_sin_mapear' => $dbInv->table('rv_libro_ordenes')->whereNull('codigo_seb')->count(),
            'auditoria_boletines' => $dbInv->table('rv_boletin_auditoria')
                ->select('estado', DB::raw('COUNT(*) as total'))
                ->groupBy('estado')
                ->pluck('total', 'estado')
                ->toArray(),
        ];
    }
}
