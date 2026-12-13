<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Services\LibroOrdenesAnalyticsService;
use App\Services\LibroOrdenesEtlService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class LibroOrdenesController extends Controller
{
    public function __construct(
        protected LibroOrdenesAnalyticsService $analytics,
        protected LibroOrdenesEtlService $etl
    ) {}

    /**
     * GET /api/renta-variable/libro-ordenes/resumen?fecha=YYYY-MM-DD
     */
    public function resumen(Request $request): JsonResponse
    {
        try {
            $fecha = $request->query('fecha');
            $data = $this->analytics->getResumenDiario($fecha ?: null);

            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            Log::error('Error en LibroOrdenesController@resumen: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener resumen del Libro de Órdenes: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * GET /api/renta-variable/libro-ordenes/profundidad/{codigoSeb}?fecha=YYYY-MM-DD
     */
    public function profundidad(Request $request, string $codigoSeb): JsonResponse
    {
        try {
            $fecha = $request->query('fecha');
            $data = $this->analytics->getProfundidad($codigoSeb, $fecha ?: null);

            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            Log::error('Error en LibroOrdenesController@profundidad: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener profundidad de libro: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * GET /api/renta-variable/libro-ordenes/historico/{codigoSeb}?rango=1A
     */
    public function historico(Request $request, string $codigoSeb): JsonResponse
    {
        try {
            $rango = $request->query('rango', '1A');
            $data = $this->analytics->getHistorico($codigoSeb, $rango);

            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            Log::error('Error en LibroOrdenesController@historico: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener histórico del Libro de Órdenes: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * GET /api/renta-variable/libro-ordenes/auditoria?limit=150
     */
    public function auditoria(Request $request): JsonResponse
    {
        try {
            $limit = max(10, min(500, (int)$request->query('limit', 150)));
            $data = $this->analytics->getAuditoria($limit);

            return response()->json([
                'success' => true,
                'data' => $data,
            ]);
        } catch (\Throwable $e) {
            Log::error('Error en LibroOrdenesController@auditoria: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al obtener auditoría de boletines: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * GET /api/renta-variable/libro-ordenes/status
     */
    public function status(): JsonResponse
    {
        try {
            return response()->json([
                'success' => true,
                'data' => $this->etl->getStatus(),
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al consultar estado ETL: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * POST /api/renta-variable/libro-ordenes/sync
     * Body opcional: { fecha?: 'YYYY-MM-DD', modo?: 'pendientes'|'fecha'|'all' }
     */
    public function sync(Request $request): JsonResponse
    {
        try {
            set_time_limit(300);
            $modo = $request->input('modo', 'pendientes');
            $fecha = $request->input('fecha');

            $this->etl->seedCatalogoClasesDesdeDb();

            if ($modo === 'fecha' && $fecha) {
                $res = $this->etl->importDate($fecha);
            } elseif ($modo === 'all') {
                $res = $this->etl->importRange(null, null, false);
            } else {
                $res = $this->etl->importRange(null, null, true);
            }

            return response()->json([
                'success' => true,
                'message' => "Sincronización completada: {$res['ordenes_insertadas']} órdenes procesadas ({$res['dias_encontrados']} días evaluados).",
                'data' => $res,
            ]);
        } catch (\Throwable $e) {
            Log::error('Error en LibroOrdenesController@sync: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Error al sincronizar Libro de Órdenes: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * POST /api/renta-variable/libro-ordenes/alias
     */
    public function guardarAlias(Request $request): JsonResponse
    {
        $request->validate([
            'emisor_raw' => 'required|string|max:150',
            'codigo_seb' => 'required|string|max:15',
            'usa_rango_precio' => 'nullable|boolean',
            'precio_min' => 'nullable|numeric|min:0',
            'precio_max' => 'nullable|numeric|min:0',
        ]);

        try {
            $res = $this->analytics->guardarAlias(
                $request->input('emisor_raw'),
                $request->input('codigo_seb'),
                (bool)$request->input('usa_rango_precio', false),
                $request->input('precio_min') !== null ? (float)$request->input('precio_min') : null,
                $request->input('precio_max') !== null ? (float)$request->input('precio_max') : null
            );

            return response()->json($res, $res['success'] ? 200 : 422);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al guardar alias: ' . $e->getMessage(),
            ], 500);
        }
    }
}
