<?php

namespace App\Console\Commands;

use App\Services\LibroOrdenesEtlService;
use Illuminate\Console\Command;

class ImportLibroOrdenesCommand extends Command
{
    protected $signature = 'bvq:import-libro-ordenes
                            {--fecha= : Importar una fecha específica (YYYY-MM-DD)}
                            {--desde= : Fecha inicial de rango histórico (YYYY-MM-DD)}
                            {--hasta= : Fecha final de rango histórico (YYYY-MM-DD)}
                            {--pendientes : Importar solo fechas nuevas/pendientes desde la última fecha cargada}
                            {--all : Importar todo el histórico disponible en disco}
                            {--seed-only : Solo sincronizar el catálogo rv_emisor_clases y rv_emisor_alias}';

    protected $description = 'Importa el Libro de Órdenes de Renta Variable (Agente 15:30 + Boletines OYD con compuerta de calidad) en la BD inversion.';

    public function handle(LibroOrdenesEtlService $etl): int
    {
        $start = microtime(true);
        $this->info('Sincronizando catálogo maestro de clases SEB y alias...');
        $seedRes = $etl->seedCatalogoClasesDesdeDb();
        $this->line("  Clases sincronizadas: {$seedRes['clases_upserted']} | Aliases sincronizados: {$seedRes['aliases_upserted']}");

        if ($this->option('seed-only')) {
            return self::SUCCESS;
        }

        $fecha = $this->option('fecha');
        $desde = $this->option('desde');
        $hasta = $this->option('hasta');
        $pendientes = (bool)$this->option('pendientes');
        $all = (bool)$this->option('all');

        if ($fecha) {
            $this->info("Importando Libro de Órdenes para la fecha {$fecha}...");
            $res = $etl->importDate($fecha);
        } elseif ($all || $desde || $hasta) {
            $rangoTxt = ($desde ?: 'inicio') . ' -> ' . ($hasta ?: 'fin');
            $this->info("Importando histórico de Libro de Órdenes ({$rangoTxt})...");
            $res = $etl->importRange($desde, $hasta, false);
        } else {
            $this->info('Importando fechas pendientes de Libro de Órdenes...');
            $res = $etl->importRange(null, null, true);
        }

        $elapsed = round(microtime(true) - $start, 2);

        $this->newLine();
        $this->info("=== RESUMEN DE IMPORTACIÓN ({$elapsed}s) ===");
        $this->table(
            ['Métrica', 'Valor'],
            [
                ['Días encontrados en disco', $res['dias_encontrados'] ?? 0],
                ['Días cargados con Agente 15:30', $res['dias_agente_1530'] ?? 0],
                ['Días cargados con Boletín OYD (histórico)', $res['dias_boletin_cargado'] ?? 0],
                ['Días Agente enriquecidos por Boletín OYD', $res['dias_boletin_enriquecido'] ?? 0],
                ['Boletines descartados (STALE_FECHA)', $res['dias_boletin_stale_fecha'] ?? 0],
                ['Boletines descartados (STALE_HASH)', $res['dias_boletin_stale_hash'] ?? 0],
                ['Boletines descartados (INVALIDO)', $res['dias_boletin_invalido'] ?? 0],
                ['Total órdenes insertadas', $res['ordenes_insertadas'] ?? 0],
                ['Clases SEB nuevas autodescubiertas', $res['clases_nuevas'] ?? 0],
                ['Órdenes sin mapear', $res['ordenes_sin_mapear'] ?? 0],
                ['Última fecha en BD', $res['ultima_fecha_en_bd'] ?? '-'],
            ]
        );

        if (!empty($res['alias_sin_mapear'])) {
            $this->warn('Aliases sin mapear detectados: ' . implode(', ', $res['alias_sin_mapear']));
        }

        return self::SUCCESS;
    }
}
