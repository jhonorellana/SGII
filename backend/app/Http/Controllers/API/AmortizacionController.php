<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\Amortizacion;
use App\Models\AmortizacionPagoHistorial;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class AmortizacionController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index()
    {
        $amortizaciones = Amortizacion::with(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion'])
            ->whereHas('inversion.instrumento', function ($query) {
                $query->whereNotIn('id_tipo_inversion', [91, 203]);
            })
            ->orderBy('id_amortizacion', 'desc')
            ->get();

        return response()->json($amortizaciones, Response::HTTP_OK);
    }

    /**
     * Obtener próximas amortizaciones a vencer (optimizado para Dashboard)
     */
    public function getProximas(Request $request)
    {
        $limit = (int) $request->input('limit', 5);
        $hoy = date('Y-m-d');

        $amortizaciones = Amortizacion::with(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion'])
            ->where('eliminado', 0)
            ->whereIn('id_estado_amortizacion', [134, 135, 136])
            ->where('fecha_pago', '>=', $hoy)
            ->whereHas('inversion', function ($q) {
                $q->whereNull('fecha_venta')->where('eliminado', 0);
            })
            ->whereHas('inversion.instrumento', function ($query) {
                $query->whereNotIn('id_tipo_inversion', [91, 203]);
            })
            ->orderBy('fecha_pago', 'asc')
            ->limit($limit)
            ->get();

        return response()->json($amortizaciones, Response::HTTP_OK);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'id_inversion' => 'required|exists:inversion,id_inversion',
            'numero_cuota' => 'nullable|integer',
            'fecha_pago' => 'required|date',
            'interes' => 'nullable|numeric',
            'capital' => 'nullable|numeric',
            'descuento' => 'nullable|numeric',
            'total' => 'nullable|numeric',
            'int_parcial' => 'nullable|numeric',
            'retencion' => 'nullable|numeric',
            'id_estado_amortizacion' => 'required|exists:catalogo_valor,id_catalogo_valor'
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], Response::HTTP_BAD_REQUEST);
        }

        $amortizacion = Amortizacion::create([
            'id_inversion' => $request->id_inversion,
            'numero_cuota' => $request->numero_cuota,
            'fecha_pago' => $request->fecha_pago,
            'interes' => $request->interes,
            'capital' => $request->capital,
            'descuento' => $request->descuento,
            'total' => $request->total ?? (($request->interes ?? 0) + ($request->capital ?? 0) + ($request->descuento ?? 0)), // Calcular total si no se proporciona
            'int_parcial' => $request->int_parcial,
            'retencion' => $request->retencion,
            'id_estado_amortizacion' => $request->id_estado_amortizacion,
            'eliminado' => false,
            'fecha_creacion' => now(),
            'fecha_actualizacion' => now()
        ]);

        return response()->json($amortizacion->load(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion']), Response::HTTP_CREATED);
    }

    /**
     * Display the specified resource.
     */
    public function show($id)
    {
        $amortizacion = Amortizacion::with(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion'])->find($id);

        if (!$amortizacion) {
            return response()->json(['message' => 'Amortización no encontrada'], Response::HTTP_NOT_FOUND);
        }

        return response()->json($amortizacion, Response::HTTP_OK);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, $id)
    {
        $amortizacion = Amortizacion::find($id);

        if (!$amortizacion) {
            return response()->json(['message' => 'Amortización no encontrada'], Response::HTTP_NOT_FOUND);
        }

        $validator = Validator::make($request->all(), [
            'id_inversion' => 'required|exists:inversion,id_inversion',
            'numero_cuota' => 'nullable|integer',
            'fecha_pago' => 'required|date',
            'interes' => 'nullable|numeric',
            'capital' => 'nullable|numeric',
            'descuento' => 'nullable|numeric',
            'total' => 'nullable|numeric',
            'int_parcial' => 'nullable|numeric',
            'retencion' => 'nullable|numeric',
            'id_estado_amortizacion' => 'required|exists:catalogo_valor,id_catalogo_valor'
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], Response::HTTP_BAD_REQUEST);
        }

        $fechaOriginal = $amortizacion->getRawOriginal('fecha_pago') ?? $amortizacion->fecha_pago;
        $nuevaFechaPago = $request->fecha_pago;
        $replicarRelacionadas = filter_var($request->input('replicar_fecha_relacionadas', false), FILTER_VALIDATE_BOOLEAN);
        $totalActualizadas = 1;

        DB::beginTransaction();
        try {
            $amortizacion->update([
                'id_inversion' => $request->id_inversion,
                'numero_cuota' => $request->numero_cuota,
                'fecha_pago' => $nuevaFechaPago,
                'interes' => $request->interes,
                'capital' => $request->capital,
                'descuento' => $request->descuento,
                'total' => $request->total ?? (($request->interes ?? 0) + ($request->capital ?? 0) + ($request->descuento ?? 0)),
                'int_parcial' => $request->int_parcial,
                'retencion' => $request->retencion,
                'id_estado_amortizacion' => $request->id_estado_amortizacion,
                'fecha_actualizacion' => now()
            ]);

            if ($replicarRelacionadas) {
                $inversionOrigen = $amortizacion->inversion;
                if ($inversionOrigen && $inversionOrigen->id_instrumento && $inversionOrigen->id_propietario) {
                    $cuotasRelacionadasQuery = Amortizacion::whereHas('inversion', function ($q) use ($inversionOrigen) {
                            $q->where('id_instrumento', $inversionOrigen->id_instrumento)
                              ->where('id_propietario', $inversionOrigen->id_propietario)
                              ->where('eliminado', 0);
                        })
                        ->where('fecha_pago', $fechaOriginal)
                        ->where('id_amortizacion', '!=', $amortizacion->id_amortizacion)
                        ->where('eliminado', 0)
                        ->whereIn('id_estado_amortizacion', [134, 135, 136]);

                    if ($request->has('ids_amortizaciones_relacionadas') && is_array($request->ids_amortizaciones_relacionadas)) {
                        $cuotasRelacionadasQuery->whereIn('id_amortizacion', $request->ids_amortizaciones_relacionadas);
                    }

                    $cuotasActualizadas = $cuotasRelacionadasQuery->update([
                        'fecha_pago' => $nuevaFechaPago,
                        'fecha_actualizacion' => now()
                    ]);

                    $totalActualizadas += $cuotasActualizadas;
                }
            }

            DB::commit();

            $resultado = $amortizacion->load(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion']);
            $responseData = $resultado->toArray();
            $responseData['total_cuotas_actualizadas'] = $totalActualizadas;
            $responseData['replicado_grupo'] = $replicarRelacionadas;

            return response()->json($responseData, Response::HTTP_OK);
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Error actualizando amortización:', ['error' => $e->getMessage()]);
            return response()->json([
                'message' => 'Error al actualizar la amortización: ' . $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Remove the specified resource from storage (soft delete).
     */
    public function destroy($id)
    {
        $amortizacion = Amortizacion::find($id);

        if (!$amortizacion) {
            return response()->json(['message' => 'Amortización no encontrada'], Response::HTTP_NOT_FOUND);
        }

        $amortizacion->update([
            'id_estado_amortizacion' => 137, // Anulada
            'eliminado' => true,
            'fecha_actualizacion' => now()
        ]);

        return response()->json(['message' => 'Amortización desactivada correctamente'], Response::HTTP_OK);
    }

    /**
     * Get amortizaciones by inversion
     */
    public function getByInversion($idInversion)
    {
        $amortizaciones = Amortizacion::with(['estadoAmortizacion'])
            ->where('id_inversion', $idInversion)
            ->where('eliminado', false)
            ->orderBy('fecha_pago', 'asc')
            ->get();

        // Si no existen cuotas registradas para esta inversión (ej. inversión vendida derivada de venta parcial),
        // reconstruir o generar su tabla prorrateada correspondiente para permitir la consulta histórica
        if ($amortizaciones->isEmpty()) {
            $inversion = \App\Models\Inversion::with('instrumento')->find($idInversion);
            if ($inversion && $inversion->valor_nominal > 0) {
                // 1. Buscar inversión original o hermana con cuotas para la misma liquidación e instrumento
                $inversionHermana = \App\Models\Inversion::where('liquidacion', $inversion->liquidacion)
                    ->where('id_instrumento', $inversion->id_instrumento)
                    ->where('id_inversion', '!=', $idInversion)
                    ->whereHas('amortizaciones')
                    ->orderBy('id_inversion', 'asc')
                    ->first();

                if ($inversionHermana && $inversionHermana->valor_nominal > 0) {
                    $cuotasHermana = Amortizacion::where('id_inversion', $inversionHermana->id_inversion)
                        ->where('eliminado', false)
                        ->orderBy('fecha_pago', 'asc')
                        ->get();

                    if ($cuotasHermana->isNotEmpty()) {
                        $factor = $inversion->valor_nominal / $inversionHermana->valor_nominal;
                        $fechaVentaCarbon = $inversion->fecha_venta ? \Carbon\Carbon::parse($inversion->fecha_venta)->startOfDay() : null;

                        foreach ($cuotasHermana as $ch) {
                            $fechaPagoCarbon = \Carbon\Carbon::parse($ch->fecha_pago)->startOfDay();
                            $esVentaAnticipada = $fechaVentaCarbon && $fechaPagoCarbon->gt($fechaVentaCarbon);

                            $cap = round($ch->capital * $factor, 2);
                            $int = round($ch->interes * $factor, 2);
                            $desc = round(($ch->descuento ?? 0) * $factor, 2);
                            $totOrig = $ch->total > 0 ? $ch->total : ($ch->capital + $ch->interes + ($ch->descuento ?? 0));
                            $tot = round($totOrig * $factor, 2);
                            if ($tot <= 0) {
                                $tot = round($cap + $int + $desc, 2);
                            }

                            // Si la cuota vence después de la fecha de venta, su estado es 227 (Venta Anticipada)
                            $idEstado = $esVentaAnticipada ? 227 : $ch->id_estado_amortizacion;

                            Amortizacion::create([
                                'id_inversion' => $idInversion,
                                'numero_cuota' => $ch->numero_cuota,
                                'fecha_pago' => $ch->fecha_pago,
                                'capital' => $cap,
                                'interes' => $int,
                                'descuento' => $desc,
                                'total' => $tot,
                                'int_parcial' => round(($ch->int_parcial ?? 0) * $factor, 2),
                                'retencion' => round(($ch->retencion ?? 0) * $factor, 2),
                                'id_estado_amortizacion' => $idEstado,
                                'eliminado' => false,
                                'fecha_creacion' => now(),
                                'fecha_actualizacion' => now()
                            ]);
                        }

                        $amortizaciones = Amortizacion::with(['estadoAmortizacion'])
                            ->where('id_inversion', $idInversion)
                            ->where('eliminado', false)
                            ->orderBy('fecha_pago', 'asc')
                            ->get();
                    }
                }
            }
        }

        return response()->json($amortizaciones, Response::HTTP_OK);
    }

    /**
     * Desactivar amortizaciones por inversión y fecha de venta
     */
    public function desactivarPorFechaInversion(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'id_inversion' => 'required|exists:inversion,id_inversion',
            'fecha_venta' => 'required|date'
        ]);

        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], Response::HTTP_BAD_REQUEST);
        }

        try {
            // Buscar todas las amortizaciones activas de la inversión con fecha_pago > fecha_venta
            $amortizaciones = Amortizacion::where('id_inversion', $request->id_inversion)
                ->where('fecha_pago', '>', $request->fecha_venta)
                ->where('activo', true)
                ->where('eliminado', false)
                ->get();

            $count = 0;

            // Actualizar cada amortización para desactivarla
            foreach ($amortizaciones as $amortizacion) {
                $amortizacion->update([
                    'activo' => false,
                    'fecha_actualizacion' => now()
                ]);
                $count++;
            }

            return response()->json([
                'success' => true,
                'message' => 'Amortizaciones actualizadas correctamente',
                'count' => $count,
                'details' => "Se desactivaron {$count} amortizaciones para la inversión {$request->id_inversion} con fecha de pago > {$request->fecha_venta}"
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Error al actualizar amortizaciones',
                'error' => $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Registrar un pago parcial y dividir la amortización en dos:
     * 1. Cuota original actualizada con los valores pagados hoy y estado = 135 (Pagada).
     * 2. Nueva cuota con los valores restantes pendientes, fecha de compromiso y estado = 134 (Pendiente).
     */
    public function pagoParcial(Request $request, $id)
    {
        $validator = Validator::make($request->all(), [
            'pago_actual.fecha_pago' => 'required|date',
            'pago_actual.capital' => 'required|numeric|min:0',
            'pago_actual.interes' => 'required|numeric|min:0',
            'pago_actual.descuento' => 'nullable|numeric',
            'saldo_restante.fecha_pago' => 'required|date',
            'saldo_restante.capital' => 'required|numeric|min:0',
            'saldo_restante.interes' => 'required|numeric|min:0',
            'saldo_restante.descuento' => 'nullable|numeric',
            'observacion' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Datos de validación incorrectos',
                'errors' => $validator->errors()
            ], Response::HTTP_BAD_REQUEST);
        }

        $amortizacionOriginal = Amortizacion::find($id);

        if (!$amortizacionOriginal || $amortizacionOriginal->eliminado) {
            return response()->json([
                'success' => false,
                'message' => 'Amortización no encontrada o eliminada'
            ], Response::HTTP_NOT_FOUND);
        }

        $pagoActual = $request->input('pago_actual');
        $saldoRestante = $request->input('saldo_restante');

        $capitalPagado = (float) $pagoActual['capital'];
        $interesPagado = (float) $pagoActual['interes'];
        $descuentoPagado = (float) ($pagoActual['descuento'] ?? 0);
        $totalPagado = round($capitalPagado + $interesPagado + $descuentoPagado, 2);

        $capitalRestante = (float) $saldoRestante['capital'];
        $interesRestante = (float) $saldoRestante['interes'];
        $descuentoRestante = (float) ($saldoRestante['descuento'] ?? 0);
        $totalRestante = round($capitalRestante + $interesRestante + $descuentoRestante, 2);

        DB::beginTransaction();
        try {
            // 1. Actualizar la cuota original con lo pagado hoy y marcarla como PAGADA (ID 135)
            $amortizacionOriginal->update([
                'fecha_pago' => $pagoActual['fecha_pago'],
                'capital' => $capitalPagado,
                'interes' => $interesPagado,
                'descuento' => $descuentoPagado,
                'total' => $totalPagado,
                'id_estado_amortizacion' => 135, // Pagada
                'fecha_actualizacion' => now()
            ]);

            // 2. Crear nueva cuota para el saldo restante con la fecha de compromiso y estado PENDIENTE (ID 134)
            $nuevaCuota = Amortizacion::create([
                'id_inversion' => $amortizacionOriginal->id_inversion,
                'numero_cuota' => $amortizacionOriginal->numero_cuota,
                'fecha_pago' => $saldoRestante['fecha_pago'],
                'capital' => $capitalRestante,
                'interes' => $interesRestante,
                'descuento' => $descuentoRestante,
                'total' => $totalRestante,
                'int_parcial' => 0,
                'retencion' => 0,
                'id_estado_amortizacion' => 134, // Pendiente de pago
                'eliminado' => false,
                'fecha_creacion' => now(),
                'fecha_actualizacion' => now()
            ]);

            // 3. Registrar en la bitácora histórica de pagos parciales
            $historial = AmortizacionPagoHistorial::create([
                'id_inversion' => $amortizacionOriginal->id_inversion,
                'numero_cuota' => $amortizacionOriginal->numero_cuota,
                'id_amortizacion_pagada' => $amortizacionOriginal->id_amortizacion,
                'id_amortizacion_restante' => $nuevaCuota->id_amortizacion,
                'fecha_pago' => $pagoActual['fecha_pago'],
                'capital_pagado' => $capitalPagado,
                'interes_pagado' => $interesPagado,
                'descuento_pagado' => $descuentoPagado,
                'total_pagado' => $totalPagado,
                'saldo_restante' => $totalRestante,
                'fecha_compromiso' => $saldoRestante['fecha_pago'],
                'observacion' => $request->input('observacion'),
                'id_usuario' => auth()->id() ?? $request->input('id_usuario'),
                'fecha_creacion' => now(),
                'fecha_actualizacion' => now(),
            ]);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'Pago parcial registrado y cuota dividida exitosamente',
                'cuota_pagada' => $amortizacionOriginal->fresh(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion']),
                'cuota_restante' => $nuevaCuota->load(['inversion', 'inversion.instrumento.emisor', 'inversion.propietario', 'estadoAmortizacion']),
                'historial' => $historial
            ], Response::HTTP_OK);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Error en AmortizacionController::pagoParcial: ' . $e->getMessage());

            return response()->json([
                'success' => false,
                'message' => 'Error al procesar el pago parcial',
                'error' => $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * Obtener el historial completo de pagos parciales/abonos de una amortización,
     * recorriendo toda la cadena bidireccional (id_amortizacion_pagada <-> id_amortizacion_restante)
     * para incluir abonos previos incluso si la cuota fue renumerada o tenía numero_cuota nulo.
     */
    public function obtenerHistorialPagos($id)
    {
        $amortizacion = Amortizacion::find($id);
        if (!$amortizacion) {
            return response()->json([
                'success' => false,
                'message' => 'Amortización no encontrada'
            ], Response::HTTP_NOT_FOUND);
        }

        // Cargar todos los registros de historial de la misma inversión (o vinculados directamente a $id)
        $candidatos = AmortizacionPagoHistorial::with(['usuario'])
            ->where(function ($q) use ($amortizacion, $id) {
                $q->where('id_inversion', $amortizacion->id_inversion)
                  ->orWhere('id_amortizacion_pagada', $id)
                  ->orWhere('id_amortizacion_restante', $id);
            })
            ->orderBy('fecha_pago', 'asc')
            ->orderBy('id_pago_historial', 'asc')
            ->get();

        // Semilla inicial: la amortización actual y las de su mismo numero_cuota
        $amortIdsRelacionados = [(int) $id => true];
        $historialIdsIncluidos = [];

        if ($amortizacion->numero_cuota) {
            foreach ($candidatos as $row) {
                if ((int) $row->id_inversion === (int) $amortizacion->id_inversion
                    && $row->numero_cuota !== null
                    && (int) $row->numero_cuota === (int) $amortizacion->numero_cuota) {
                    $historialIdsIncluidos[(int) $row->id_pago_historial] = true;
                    if ($row->id_amortizacion_pagada) {
                        $amortIdsRelacionados[(int) $row->id_amortizacion_pagada] = true;
                    }
                    if ($row->id_amortizacion_restante) {
                        $amortIdsRelacionados[(int) $row->id_amortizacion_restante] = true;
                    }
                }
            }
        }

        // Recorrer la cadena bidireccional hasta punto fijo
        $changed = true;
        while ($changed) {
            $changed = false;
            foreach ($candidatos as $row) {
                $hid = (int) $row->id_pago_historial;
                if (isset($historialIdsIncluidos[$hid])) {
                    continue;
                }
                $pagadaId = $row->id_amortizacion_pagada ? (int) $row->id_amortizacion_pagada : null;
                $restanteId = $row->id_amortizacion_restante ? (int) $row->id_amortizacion_restante : null;

                if (($pagadaId !== null && isset($amortIdsRelacionados[$pagadaId]))
                    || ($restanteId !== null && isset($amortIdsRelacionados[$restanteId]))) {
                    $historialIdsIncluidos[$hid] = true;
                    if ($pagadaId !== null) {
                        $amortIdsRelacionados[$pagadaId] = true;
                    }
                    if ($restanteId !== null) {
                        $amortIdsRelacionados[$restanteId] = true;
                    }
                    $changed = true;
                }
            }
        }

        $historial = $candidatos
            ->filter(fn($row) => isset($historialIdsIncluidos[(int) $row->id_pago_historial]))
            ->values();

        return response()->json([
            'success' => true,
            'data' => $historial
        ], Response::HTTP_OK);
    }

    /**
     * Obtener otras cuotas que vencen en la misma fecha para el mismo instrumento y propietario.
     */
    public function obtenerCuotasRelacionadasVencimiento($id)
    {
        $amortizacion = Amortizacion::with(['inversion.instrumento.emisor', 'inversion.propietario'])->find($id);

        if (!$amortizacion) {
            return response()->json([
                'success' => false,
                'message' => 'Amortización no encontrada'
            ], Response::HTTP_NOT_FOUND);
        }

        $inversion = $amortizacion->inversion;
        if (!$inversion || !$inversion->id_instrumento || !$inversion->id_propietario) {
            return response()->json([
                'success' => true,
                'total_relacionadas' => 0,
                'cuotas' => []
            ], Response::HTTP_OK);
        }

        $fechaOriginal = $amortizacion->getRawOriginal('fecha_pago') ?? $amortizacion->fecha_pago;
        if ($fechaOriginal instanceof \DateTimeInterface) {
            $fechaOriginal = $fechaOriginal->format('Y-m-d');
        } elseif (is_string($fechaOriginal)) {
            $fechaOriginal = substr($fechaOriginal, 0, 10);
        }

        $cuotas = Amortizacion::whereHas('inversion', function ($q) use ($inversion) {
                $q->where('id_instrumento', $inversion->id_instrumento)
                  ->where('id_propietario', $inversion->id_propietario)
                  ->where('eliminado', 0);
            })
            ->where('fecha_pago', $fechaOriginal)
            ->where('id_amortizacion', '!=', $amortizacion->id_amortizacion)
            ->where('eliminado', 0)
            ->whereIn('id_estado_amortizacion', [134, 135, 136])
            ->with([
                'inversion:id_inversion,id_instrumento,id_propietario,liquidacion,valor_nominal',
                'inversion.instrumento:id_instrumento,nombre,id_emisor',
                'inversion.instrumento.emisor:id_emisor,nombre',
                'inversion.propietario:id_persona,nombres,apellidos',
                'estadoAmortizacion:id_catalogo_valor,nombre'
            ])
            ->orderBy('id_amortizacion', 'asc')
            ->get();

        $formateadas = $cuotas->map(function ($c) {
            return [
                'id_amortizacion' => $c->id_amortizacion,
                'id_inversion' => $c->id_inversion,
                'numero_cuota' => $c->numero_cuota,
                'fecha_pago' => $c->fecha_pago,
                'capital' => (float) $c->capital,
                'interes' => (float) $c->interes,
                'descuento' => (float) $c->descuento,
                'total' => (float) ($c->total ?? ($c->capital + $c->interes + $c->descuento)),
                'liquidacion' => $c->inversion->liquidacion ?? null,
                'estado' => $c->estadoAmortizacion->nombre ?? null
            ];
        });

        return response()->json([
            'success' => true,
            'id_amortizacion_origen' => (int) $id,
            'id_instrumento' => $inversion->id_instrumento,
            'nombre_instrumento' => $inversion->instrumento->nombre ?? null,
            'id_propietario' => $inversion->id_propietario,
            'propietario' => $inversion->propietario ? trim($inversion->propietario->nombres . ' ' . $inversion->propietario->apellidos) : null,
            'fecha_original' => $fechaOriginal,
            'total_relacionadas' => $formateadas->count(),
            'cuotas' => $formateadas
        ], Response::HTTP_OK);
    }

    /**
     * Cambiar la fecha de pago a un grupo de amortizaciones seleccionadas.
     */
    public function cambiarFechaGrupo(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'id_amortizaciones' => 'required|array|min:1',
            'id_amortizaciones.*' => 'integer|exists:amortizacion,id_amortizacion',
            'nueva_fecha_pago' => 'required|date'
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'errors' => $validator->errors()
            ], Response::HTTP_BAD_REQUEST);
        }

        $ids = $request->id_amortizaciones;
        $nuevaFecha = $request->nueva_fecha_pago;

        DB::beginTransaction();
        try {
            $actualizadas = Amortizacion::whereIn('id_amortizacion', $ids)
                ->where('eliminado', 0)
                ->update([
                    'fecha_pago' => $nuevaFecha,
                    'fecha_actualizacion' => now()
                ]);

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => "Se actualizó la fecha de pago a {$nuevaFecha} para {$actualizadas} cuota(s).",
                'cuotas_actualizadas' => $actualizadas
            ], Response::HTTP_OK);
        } catch (\Exception $e) {
            DB::rollBack();
            Log::error('Error en cambio masivo de fecha de amortizaciones:', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Error al actualizar las fechas: ' . $e->getMessage()
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
    }
}
