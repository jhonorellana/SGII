<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Crea las tablas del Libro de Órdenes de Renta Variable en la base de datos 'inversion'
     * (conexión mysql_inversion) y su vista resumen diaria.
     */
    public function up(): void
    {
        $schema = Schema::connection('mysql_inversion');

        if (!$schema->hasTable('rv_emisor_clases')) {
            $schema->create('rv_emisor_clases', function (Blueprint $table) {
                $table->string('codigo_seb', 15)->primary();
                $table->integer('issuer_id')->nullable()->index();
                $table->integer('id_emisor_sipro')->nullable()->index();
                $table->string('emisor_canonico', 160);
                $table->enum('tipo_valor', [
                    'ACCIONES',
                    'ACCIONES_PREFERIDAS',
                    'CERTIFICADOS_APORTACION',
                    'CUOTAS_PARTICIPACION',
                    'VTP',
                    'OTRO',
                ])->default('ACCIONES')->index();
                $table->string('clase_etiqueta', 80)->nullable();
                $table->decimal('valor_nominal', 18, 4)->nullable();
                $table->decimal('precio_min_ref', 18, 4)->nullable();
                $table->decimal('precio_max_ref', 18, 4)->nullable();
                $table->boolean('es_clase_principal')->default(true);
                $table->boolean('activo')->default(true);
                $table->timestamps();
            });
        }

        if (!$schema->hasTable('rv_emisor_alias')) {
            $schema->create('rv_emisor_alias', function (Blueprint $table) {
                $table->increments('id');
                $table->string('emisor_raw_norm', 150)->index();
                $table->string('emisor_raw_ejemplo', 150);
                $table->string('codigo_seb', 15)->index();
                $table->boolean('usa_rango_precio')->default(false);
                $table->decimal('precio_min', 18, 4)->nullable();
                $table->decimal('precio_max', 18, 4)->nullable();
                $table->timestamps();

                $table->unique(['emisor_raw_norm', 'codigo_seb'], 'uq_rv_alias_norm_seb');
            });
        }

        if (!$schema->hasTable('rv_libro_ordenes')) {
            $schema->create('rv_libro_ordenes', function (Blueprint $table) {
                $table->bigIncrements('id');
                $table->date('fecha');
                $table->time('hora_captura')->nullable();
                $table->enum('tipo', ['DEMANDA', 'OFERTA']);
                $table->string('codigo_seb', 15)->nullable();
                $table->integer('issuer_id')->nullable();
                $table->enum('tipo_valor', [
                    'ACCIONES',
                    'ACCIONES_PREFERIDAS',
                    'CERTIFICADOS_APORTACION',
                    'CUOTAS_PARTICIPACION',
                    'VTP',
                    'OTRO',
                ])->default('ACCIONES');
                $table->string('emisor_raw', 160);
                $table->decimal('cantidad', 18, 4);
                $table->decimal('precio', 18, 6);
                $table->decimal('volumen_usd', 18, 2);
                $table->decimal('lote_minimo', 18, 4)->nullable();
                $table->string('condicion', 20)->nullable()->default('T + 3');
                $table->string('liquidez_bvq', 5)->nullable();
                $table->char('procedencia', 1)->nullable();
                $table->enum('fuente', ['AGENTE_1530', 'BOLETIN_OYD']);
                $table->enum('clase_origen', [
                    'EXACTA_BOLETIN',
                    'EXACTA_RANGO',
                    'INFERIDA',
                    'SIN_MAPEAR',
                ])->default('EXACTA_BOLETIN');
                $table->boolean('enriquecido_boletin')->default(false);
                $table->string('archivo_origen', 200);
                $table->timestamp('created_at')->nullable()->useCurrent();

                $table->index(['fecha', 'codigo_seb', 'tipo'], 'idx_rv_lo_fecha_seb_tipo');
                $table->index(['codigo_seb', 'fecha'], 'idx_rv_lo_seb_fecha');
                $table->index(['issuer_id', 'fecha'], 'idx_rv_lo_issuer_fecha');
                $table->index(['fecha', 'fuente'], 'idx_rv_lo_fecha_fuente');
            });
        }

        if (!$schema->hasTable('rv_boletin_auditoria')) {
            $schema->create('rv_boletin_auditoria', function (Blueprint $table) {
                $table->increments('id');
                $table->date('fecha_carpeta')->unique();
                $table->date('fecha_interna')->nullable()->index();
                $table->string('archivo', 200);
                $table->char('sha256', 64)->index();
                $table->string('formato_detectado', 30)->nullable();
                $table->enum('estado', [
                    'VALIDO_CARGADO',
                    'VALIDO_ENRIQUECIDO',
                    'STALE_FECHA',
                    'STALE_HASH',
                    'INVALIDO',
                ])->index();
                $table->integer('filas_rv')->default(0);
                $table->integer('ordenes_agente')->default(0);
                $table->integer('ordenes_cruzadas')->default(0);
                $table->string('observacion', 255)->nullable();
                $table->timestamp('procesado_at')->nullable()->useCurrent();
            });
        }

        DB::connection('mysql_inversion')->statement("
            CREATE OR REPLACE VIEW `vw_rv_libro_resumen_diario` AS
            SELECT
                lo.fecha,
                lo.codigo_seb,
                MAX(lo.issuer_id) AS issuer_id,
                MAX(lo.tipo_valor) AS tipo_valor,
                MAX(lo.fuente) AS fuente,
                MAX(lo.enriquecido_boletin) AS enriquecido_boletin,
                MAX(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.precio END) AS best_bid,
                MIN(CASE WHEN lo.tipo = 'OFERTA' THEN lo.precio END) AS best_ask,
                ROUND(
                    MIN(CASE WHEN lo.tipo = 'OFERTA' THEN lo.precio END) -
                    MAX(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.precio END),
                    6
                ) AS spread_usd,
                CASE
                    WHEN MAX(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.precio END) > 0
                     AND MIN(CASE WHEN lo.tipo = 'OFERTA' THEN lo.precio END) IS NOT NULL
                    THEN ROUND(
                        ((MIN(CASE WHEN lo.tipo = 'OFERTA' THEN lo.precio END) -
                          MAX(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.precio END)) /
                          MAX(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.precio END)) * 100,
                        2
                    )
                    ELSE NULL
                END AS spread_pct,
                ROUND(SUM(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.volumen_usd ELSE 0 END), 2) AS vol_bid_usd,
                ROUND(SUM(CASE WHEN lo.tipo = 'OFERTA' THEN lo.volumen_usd ELSE 0 END), 2) AS vol_ask_usd,
                ROUND(SUM(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.cantidad ELSE 0 END), 4) AS qty_bid,
                ROUND(SUM(CASE WHEN lo.tipo = 'OFERTA' THEN lo.cantidad ELSE 0 END), 4) AS qty_ask,
                SUM(CASE WHEN lo.tipo = 'DEMANDA' THEN 1 ELSE 0 END) AS num_ordenes_bid,
                SUM(CASE WHEN lo.tipo = 'OFERTA' THEN 1 ELSE 0 END) AS num_ordenes_ask,
                CASE
                    WHEN SUM(lo.volumen_usd) > 0
                    THEN ROUND(
                        (SUM(CASE WHEN lo.tipo = 'DEMANDA' THEN lo.volumen_usd ELSE 0 END) / SUM(lo.volumen_usd)) * 100,
                        2
                    )
                    ELSE NULL
                END AS obi_pct,
                MIN(CASE WHEN lo.tipo = 'OFERTA' AND lo.lote_minimo IS NOT NULL THEN lo.lote_minimo END) AS lote_minimo_ask,
                MAX(lo.liquidez_bvq) AS liquidez_bvq
            FROM rv_libro_ordenes lo
            WHERE lo.codigo_seb IS NOT NULL
            GROUP BY lo.fecha, lo.codigo_seb
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $conn = DB::connection('mysql_inversion');
        $conn->statement('DROP VIEW IF EXISTS `vw_rv_libro_resumen_diario`');

        $schema = Schema::connection('mysql_inversion');
        $schema->dropIfExists('rv_boletin_auditoria');
        $schema->dropIfExists('rv_libro_ordenes');
        $schema->dropIfExists('rv_emisor_alias');
        $schema->dropIfExists('rv_emisor_clases');
    }
};
