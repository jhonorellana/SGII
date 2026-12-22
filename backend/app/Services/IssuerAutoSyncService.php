<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class IssuerAutoSyncService
{
    /**
     * Ejecuta la sincronización completa de emisores nuevos entre:
     * - inversion.shares (SHA_ISSUER_ID <= 1 o NULL)
     * - inversion.dictionary (REF_ID = 3)
     * - sipro_desa.catalogo_valor (id_catalogo = 3)
     * - sipro_desa.emisor
     * - sipro_desa.map_emisor_legacy
     * - inversion.rv_emisor_clases (enlaces faltantes)
     */
    public function syncAll(): array
    {
        $summary = [
            'nuevos_dictionary' => [],
            'shares_actualizados' => 0,
            'catalogos_creados' => 0,
            'nuevos_emisor_sipro' => [],
            'mapeos_creados' => 0,
            'rv_clases_enlazadas' => 0,
        ];

        $this->syncNewIssuersFromShares($summary);
        $this->syncUnmappedDictionaryIssuers($summary);
        $this->syncRvEmisorClasesLinks($summary);

        if (
            !empty($summary['nuevos_dictionary']) ||
            !empty($summary['nuevos_emisor_sipro']) ||
            $summary['shares_actualizados'] > 0 ||
            $summary['mapeos_creados'] > 0
        ) {
            Log::info('IssuerAutoSyncService::syncAll completado', $summary);
        }

        return $summary;
    }

    /**
     * Detecta emisores en inversion.shares con SHA_ISSUER_ID <= 1 o NULL,
     * los busca/crea en inversion.dictionary (REF_ID = 3) y actualiza inversion.shares.
     */
    protected function syncNewIssuersFromShares(array &$summary): void
    {
        $dbInv = DB::connection('mysql_inversion');

        $pendientes = $dbInv->select("
            SELECT
                SHA_ISSUER AS raw_issuer,
                MAX(SHA_TYPE) AS sha_type,
                MAX(SHA_NOMINAL_VALUE) AS valor_nominal,
                COUNT(*) AS filas
            FROM shares
            WHERE (SHA_ISSUER_ID IS NULL OR SHA_ISSUER_ID <= 1)
              AND SHA_ISSUER IS NOT NULL
              AND TRIM(SHA_ISSUER) <> ''
            GROUP BY SHA_ISSUER
            ORDER BY SHA_ISSUER
        ");

        if (empty($pendientes)) {
            return;
        }

        $dictRows = $dbInv->select("
            SELECT DIC_ID, DIC_VALUE, DIC_CODE
            FROM dictionary
            WHERE REF_ID = 3
              AND (IS_DELETED_YN = 0 OR IS_DELETED_YN IS NULL)
        ");

        $dictMap = [];
        foreach ($dictRows as $row) {
            $norm = $this->normalizarNombre((string) $row->DIC_VALUE);
            if ($norm !== '' && !isset($dictMap[$norm])) {
                $dictMap[$norm] = [
                    'DIC_ID' => (int) $row->DIC_ID,
                    'DIC_VALUE' => trim((string) $row->DIC_VALUE),
                    'DIC_CODE' => trim((string) ($row->DIC_CODE ?? '')),
                ];
            }
        }

        $now = now()->format('Y-m-d H:i:s');

        foreach ($pendientes as $item) {
            $rawIssuer = (string) $item->raw_issuer;
            $cleanName = $this->limpiarEspacios($rawIssuer);
            $norm = $this->normalizarNombre($cleanName);

            if ($norm === '') {
                continue;
            }

            if (isset($dictMap[$norm])) {
                $dicId = $dictMap[$norm]['DIC_ID'];
            } else {
                $dicCode = $this->generarCodigoCorto($cleanName);
                $dicId = (int) $dbInv->table('dictionary')->insertGetId([
                    'REF_ID' => 3,
                    'DIC_VALUE' => mb_substr($cleanName, 0, 255),
                    'DIC_CODE' => $dicCode,
                    'DIC_WORDS' => null,
                    'IS_ACTIVE_YN' => DB::raw("b'1'"),
                    'IS_DELETED_YN' => DB::raw("b'0'"),
                    'CREATION_DATE' => $now,
                    'CREATOR' => 'AUTO_ETL',
                    'LASTKEY_DATE' => $now,
                    'LASTKEYER' => 'AUTO_ETL',
                ]);

                $dictMap[$norm] = [
                    'DIC_ID' => $dicId,
                    'DIC_VALUE' => $cleanName,
                    'DIC_CODE' => $dicCode,
                ];

                $summary['nuevos_dictionary'][] = [
                    'dic_id' => $dicId,
                    'nombre' => $cleanName,
                    'codigo' => $dicCode,
                    'sha_type' => $item->sha_type,
                ];
            }

            $updated = $dbInv->table('shares')
                ->where(function ($q) {
                    $q->whereNull('SHA_ISSUER_ID')->orWhere('SHA_ISSUER_ID', '<=', 1);
                })
                ->where('SHA_ISSUER', $rawIssuer)
                ->update(['SHA_ISSUER_ID' => $dicId]);

            $summary['shares_actualizados'] += $updated;
        }
    }

    /**
     * Garantiza que todo emisor activo en inversion.dictionary (REF_ID = 3)
     * tenga registro en sipro_desa.catalogo_valor (id_catalogo = 3),
     * sipro_desa.emisor y sipro_desa.map_emisor_legacy.
     */
    protected function syncUnmappedDictionaryIssuers(array &$summary): void
    {
        $dbInv = DB::connection('mysql_inversion');
        $dbSipro = DB::connection('mysql');

        $dictRows = $dbInv->select("
            SELECT DIC_ID, DIC_VALUE, DIC_CODE
            FROM dictionary
            WHERE REF_ID = 3
              AND (IS_DELETED_YN = 0 OR IS_DELETED_YN IS NULL)
              AND DIC_ID > 1
            ORDER BY DIC_ID ASC
        ");

        if (empty($dictRows)) {
            return;
        }

        $existingCatalogIds = array_flip(
            $dbSipro->table('catalogo_valor')->pluck('id_catalogo_valor')->map(fn ($v) => (int) $v)->all()
        );

        $existingMaps = $dbSipro->table('map_emisor_legacy')
            ->pluck('id_emisor', 'id_emisor_legacy')
            ->map(fn ($v) => (int) $v)
            ->all();

        $emisoresSipro = $dbSipro->table('emisor')->select('id_emisor', 'nombre')->get();
        $emisorMap = [];
        foreach ($emisoresSipro as $em) {
            $norm = $this->normalizarNombre((string) $em->nombre);
            if ($norm !== '' && !isset($emisorMap[$norm])) {
                $emisorMap[$norm] = (int) $em->id_emisor;
            }
        }

        $sharesMetaRows = $dbInv->select("
            SELECT
                SHA_ISSUER_ID,
                MAX(SHA_TYPE) AS sha_type,
                MAX(SHA_NOMINAL_VALUE) AS valor_nominal
            FROM shares
            WHERE SHA_ISSUER_ID > 1
            GROUP BY SHA_ISSUER_ID
        ");
        $sharesMeta = [];
        foreach ($sharesMetaRows as $m) {
            $sharesMeta[(int) $m->SHA_ISSUER_ID] = [
                'sha_type' => $m->sha_type,
                'valor_nominal' => $m->valor_nominal,
            ];
        }

        $now = now()->format('Y-m-d H:i:s');

        foreach ($dictRows as $row) {
            $dicId = (int) $row->DIC_ID;
            $cleanName = $this->limpiarEspacios((string) $row->DIC_VALUE);
            if ($cleanName === '') {
                continue;
            }

            $dicCode = trim((string) ($row->DIC_CODE ?? ''));
            if ($dicCode === '') {
                $dicCode = $this->generarCodigoCorto($cleanName);
            } else {
                $dicCode = mb_substr($dicCode, 0, 10);
            }

            // 1. Asegurar registro en sipro_desa.catalogo_valor (id_catalogo = 3)
            if (!isset($existingCatalogIds[$dicId])) {
                $insertedCat = $dbSipro->table('catalogo_valor')->insertOrIgnore([
                    'id_catalogo_valor' => $dicId,
                    'id_catalogo' => 3,
                    'codigo' => $dicCode,
                    'nombre' => mb_substr($cleanName, 0, 150),
                    'descripcion' => mb_substr($cleanName, 0, 255),
                    'orden_visual' => 1,
                    'activo' => 1,
                    'fecha_creacion' => $now,
                    'fecha_actualizacion' => $now,
                ]);
                if ($insertedCat > 0) {
                    $summary['catalogos_creados']++;
                }
                $existingCatalogIds[$dicId] = true;
            }

            // 2. Asegurar emisor en sipro_desa.emisor + enlace en map_emisor_legacy
            if (!isset($existingMaps[$dicId])) {
                $norm = $this->normalizarNombre($cleanName);

                if (isset($emisorMap[$norm])) {
                    $idEmisor = $emisorMap[$norm];
                } else {
                    $meta = $sharesMeta[$dicId] ?? ['sha_type' => null, 'valor_nominal' => 1.00];
                    $valorNominal = (is_numeric($meta['valor_nominal']) && (float) $meta['valor_nominal'] > 0)
                        ? round((float) $meta['valor_nominal'], 2)
                        : 1.00;
                    $idTipoEmisor = $this->inferirTipoEmisor($norm, $meta['sha_type']);
                    $sigla = $this->generarCodigoCorto($cleanName, 20);

                    $idEmisor = (int) $dbSipro->table('emisor')->insertGetId([
                        'nombre' => mb_substr($cleanName, 0, 200),
                        'sigla' => $sigla,
                        'valor_nominal' => $valorNominal,
                        'id_tipo_emisor' => $idTipoEmisor,
                        'activo' => 1,
                        'fecha_creacion' => $now,
                        'fecha_actualizacion' => $now,
                    ]);

                    $emisorMap[$norm] = $idEmisor;
                    $summary['nuevos_emisor_sipro'][] = [
                        'id_emisor' => $idEmisor,
                        'id_emisor_legacy' => $dicId,
                        'nombre' => $cleanName,
                        'id_tipo_emisor' => $idTipoEmisor,
                    ];
                }

                $insertedMap = $dbSipro->table('map_emisor_legacy')->insertOrIgnore([
                    'id_emisor_legacy' => $dicId,
                    'id_emisor' => $idEmisor,
                ]);
                if ($insertedMap > 0) {
                    $summary['mapeos_creados']++;
                }
                $existingMaps[$dicId] = $idEmisor;
            }
        }
    }

    /**
     * Completa issuer_id e id_emisor_sipro en inversion.rv_emisor_clases
     * para filas que aún los tienen en NULL y coinciden con dictionary + map_emisor_legacy.
     */
    protected function syncRvEmisorClasesLinks(array &$summary): void
    {
        $dbInv = DB::connection('mysql_inversion');
        $dbSipro = DB::connection('mysql');

        $hasTable = $dbInv->select("SHOW TABLES LIKE 'rv_emisor_clases'");
        if (empty($hasTable)) {
            return;
        }

        $clasesSinEnlace = $dbInv->select("
            SELECT codigo_seb, emisor_canonico, issuer_id, id_emisor_sipro
            FROM rv_emisor_clases
            WHERE issuer_id IS NULL OR id_emisor_sipro IS NULL
        ");

        if (empty($clasesSinEnlace)) {
            return;
        }

        $legacyToSipro = $dbSipro->table('map_emisor_legacy')
            ->pluck('id_emisor', 'id_emisor_legacy')
            ->map(fn ($v) => (int) $v)
            ->all();

        $dictRows = $dbInv->select("
            SELECT DIC_ID, DIC_VALUE
            FROM dictionary
            WHERE REF_ID = 3
              AND (IS_DELETED_YN = 0 OR IS_DELETED_YN IS NULL)
              AND DIC_ID > 1
        ");

        $exactMap = [];
        $fondoCoreBuckets = [];

        foreach ($dictRows as $row) {
            $dicId = (int) $row->DIC_ID;
            $norm = $this->normalizarNombre((string) $row->DIC_VALUE);
            if ($norm !== '') {
                $exactMap[$norm] = $dicId;
                $core = $this->claveFondoFlexible($norm);
                if ($core !== null) {
                    $fondoCoreBuckets[$core][] = $dicId;
                }
            }
        }

        // Mantener solo claves flexibles de fondo que sean unívocas (1 solo emisor)
        $fondoCoreUnique = [];
        foreach ($fondoCoreBuckets as $core => $ids) {
            $uniqueIds = array_values(array_unique($ids));
            if (count($uniqueIds) === 1) {
                $fondoCoreUnique[$core] = $uniqueIds[0];
            }
        }

        foreach ($clasesSinEnlace as $clase) {
            $norm = $this->normalizarNombre((string) $clase->emisor_canonico);
            $matchedDicId = $clase->issuer_id ? (int) $clase->issuer_id : null;

            if ($matchedDicId === null && isset($exactMap[$norm])) {
                $matchedDicId = $exactMap[$norm];
            }

            if ($matchedDicId === null) {
                $core = $this->claveFondoFlexible($norm);
                if ($core !== null && isset($fondoCoreUnique[$core])) {
                    $matchedDicId = $fondoCoreUnique[$core];
                }
            }

            if ($matchedDicId === null) {
                continue;
            }

            $matchedSiproId = $clase->id_emisor_sipro
                ? (int) $clase->id_emisor_sipro
                : ($legacyToSipro[$matchedDicId] ?? null);

            $updateData = [];
            if ($clase->issuer_id === null) {
                $updateData['issuer_id'] = $matchedDicId;
            }
            if ($clase->id_emisor_sipro === null && $matchedSiproId !== null) {
                $updateData['id_emisor_sipro'] = $matchedSiproId;
            }

            if (!empty($updateData)) {
                $updateData['updated_at'] = now()->format('Y-m-d H:i:s');
                $dbInv->table('rv_emisor_clases')
                    ->where('codigo_seb', $clase->codigo_seb)
                    ->update($updateData);
                $summary['rv_clases_enlazadas']++;
            }
        }
    }

    public function limpiarEspacios(string $texto): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $texto));
    }

    public function normalizarNombre(string $nombre): string
    {
        $clean = mb_strtoupper($this->limpiarEspacios($nombre), 'UTF-8');
        $map = [
            'Á' => 'A', 'À' => 'A', 'Ä' => 'A', 'Â' => 'A',
            'É' => 'E', 'È' => 'E', 'Ë' => 'E', 'Ê' => 'E',
            'Í' => 'I', 'Ì' => 'I', 'Ï' => 'I', 'Î' => 'I',
            'Ó' => 'O', 'Ò' => 'O', 'Ö' => 'O', 'Ô' => 'O',
            'Ú' => 'U', 'Ù' => 'U', 'Ü' => 'U', 'Û' => 'U',
            'Ñ' => 'N',
        ];
        return strtr($clean, $map);
    }

    protected function claveFondoFlexible(string $nombreNormalizado): ?string
    {
        if (!str_starts_with($nombreNormalizado, 'FONDO ')) {
            return null;
        }
        $core = preg_replace(
            '/\b(FONDO|DE|INVERSION|INVER|INV|COLECTIVO|COLECT|COLEC|COTIZADO)\b/u',
            '',
            $nombreNormalizado
        );
        $core = preg_replace('/[^A-Z0-9]+/u', '', (string) $core);
        return strlen((string) $core) >= 5 ? (string) $core : null;
    }

    protected function generarCodigoCorto(string $nombre, int $maxLen = 10): string
    {
        $norm = $this->normalizarNombre($nombre);
        $sinPrefijo = trim((string) preg_replace(
            '/^FONDO\s+(DE\s+)?(INVERSION|INVER|INV)\.?\s*(COLECTIVO|COLECT|COLEC|COTIZADO)?\s*/u',
            '',
            $norm
        ));
        $base = $sinPrefijo !== '' ? $sinPrefijo : $norm;
        return trim(mb_substr($base, 0, $maxLen, 'UTF-8'));
    }

    protected function inferirTipoEmisor(string $nombreNormalizado, ?string $shaType = null): int
    {
        if (str_contains($nombreNormalizado, 'BANCO')) {
            return 154; // BANCO
        }
        if (str_contains($nombreNormalizado, 'BOLSA DE VALORES')) {
            return 157; // BOLSA
        }
        $tipoNorm = $shaType ? $this->normalizarNombre($shaType) : '';
        if (str_contains($tipoNorm, 'CUOTAS') || str_starts_with($nombreNormalizado, 'FONDO ')) {
            return 158; // OTRO (fondos de inversión / cuotas de participación)
        }
        return 156; // EMPRESA
    }
}
