<?php

namespace App\Services\PdfParsers;

use Illuminate\Support\Facades\DB;
use Smalot\PdfParser\Config;
use Smalot\PdfParser\Parser;

class VentaRentaFijaPdfParserService
{
    /**
     * Parsea un archivo PDF de liquidación de venta de renta fija (BVG / BVQ)
     * y enriquece la respuesta con verificación de duplicado y sugerencia de posición vendible.
     */
    public function parseFile(string $filePath, ?string $originalName = null): array
    {
        $filename = $originalName ?? basename($filePath);

        try {
            $config = new Config();
            $config->setRetainImageContent(false);
            $parser = new Parser([], $config);

            $pdf = $parser->parseFile($filePath);
            $pages = $pdf->getPages();

            $pagesText = [];
            $fullText = '';
            foreach ($pages as $page) {
                $pText = $page->getText();
                $pagesText[] = $pText;
                $fullText .= "\n" . $pText;
            }

            unset($pdf, $pages);
            gc_collect_cycles();

            if (trim($fullText) === '') {
                return [
                    'success' => false,
                    'message' => 'No se pudo extraer texto del PDF. Verifique que no sea una imagen escaneada sin capa de texto.',
                ];
            }

            // 1. Validar que corresponda a una operación de VENTA y no de COMPRA
            $validacionOperacion = $this->validarEsVenta($fullText, $pagesText);
            if (!$validacionOperacion['es_venta']) {
                return [
                    'success' => false,
                    'message' => $validacionOperacion['mensaje'],
                ];
            }

            // 2. Detectar bolsa, tipo de título y localizar página oficial de liquidación
            $bolsa = $this->detectarBolsa($fullText);
            $tipoTitulo = $this->detectarTipoTitulo($fullText);
            $p1 = $pagesText[0] ?? '';
            $p4 = $pagesText[3] ?? '';
            $settlementPage = $this->encontrarPaginaLiquidacion($pagesText, $bolsa, $fullText);

            // 3. Extraer datos estructurados según bolsa
            $datos = $bolsa === 'BVQ'
                ? $this->parseBvq($filename, $fullText, $p1, $p4, $settlementPage, $tipoTitulo)
                : $this->parseBvg($filename, $fullText, $p1, $p4, $settlementPage, $tipoTitulo);

            if (!$datos['success']) {
                return $datos;
            }

            // 4. Verificar si la liquidación ya está registrada en venta_inversion
            $duplicado = null;
            if (!empty($datos['liquidacion_venta'])) {
                $ventaExistente = DB::table('venta_inversion')
                    ->where('liquidacion_venta', $datos['liquidacion_venta'])
                    ->where('eliminado', 0)
                    ->select('id_venta_inversion', 'fecha_venta', 'valor_recibido')
                    ->first();

                if ($ventaExistente) {
                    $duplicado = [
                        'id_venta_inversion' => (int) $ventaExistente->id_venta_inversion,
                        'fecha_venta' => $ventaExistente->fecha_venta,
                        'valor_recibido' => (float) $ventaExistente->valor_recibido,
                    ];
                }
            }

            // 5. Sugerir posición vendible (instrumento + propietario)
            $sugerencia = $this->sugerirPosicionVendible($datos);

            $datos['ya_registrada'] = $duplicado !== null;
            $datos['venta_existente'] = $duplicado;
            $datos['posicion_sugerida'] = $sugerencia;

            return [
                'success' => true,
                'data' => $datos,
            ];
        } catch (\Throwable $e) {
            return [
                'success' => false,
                'message' => 'Error al leer el archivo PDF: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Valida que el documento corresponda a una liquidación de VENTA (y no de COMPRA)
     */
    private function validarEsVenta(string $fullText, array $pagesText): array
    {
        $upper = mb_strtoupper($fullText);

        $tieneIndicadorVenta =
            str_contains($upper, 'TOTAL VENDEDOR NETO')
            || str_contains($upper, 'TOTAL VENDEDOR BRUTO')
            || (bool) preg_match('/POSTURA\s*:?\s*[\r\n\s]*VENTA\b/u', $upper)
            || str_contains($upper, 'LIQUIDACIÓN PREVIA DE VENTA')
            || str_contains($upper, 'LIQUIDACION PREVIA DE VENTA')
            || (bool) preg_match('/\bVENTA\s+(PAPEL\s+COMERCIAL|BONO|OBLIGACI[OÓ]N|TITULARIZACI[OÓ]N|NOTA\s+DE\s+CR[EÉ]DITO)/u', $upper)
            || (bool) preg_match('/VENTA\s+N[O0°]?\.?\s*\d+/u', $upper);

        $tieneIndicadorCompra =
            str_contains($upper, 'TOTAL COMPRADOR NETO')
            || (bool) preg_match('/POSTURA\s*:?\s*[\r\n\s]*COMPRA\b/u', $upper)
            || (bool) preg_match('/\bCOMPRA\s+(PAPEL\s+COMERCIAL|BONO|OBLIGACI[OÓ]N|TITULARIZACI[OÓ]N|NOTA\s+DE\s+CR[EÉ]DITO)/u', $upper);

        if ($tieneIndicadorCompra && !$tieneIndicadorVenta) {
            return [
                'es_venta' => false,
                'mensaje' => 'El archivo PDF corresponde a una liquidación de COMPRA, no de VENTA. Por favor cargue el PDF de liquidación de venta.',
            ];
        }

        if (!$tieneIndicadorVenta) {
            return [
                'es_venta' => false,
                'mensaje' => 'No se detectó una liquidación de venta de renta fija válida en el archivo PDF.',
            ];
        }

        return ['es_venta' => true, 'mensaje' => null];
    }

    private function detectarBolsa(string $text): string
    {
        $upper = mb_strtoupper($text);
        if (str_contains($upper, 'BOLSA DE VALORES DE GUAYAQUIL') || str_contains($upper, 'OPERACIÓN NO:') || str_contains($upper, 'OPERACION NO:')) {
            return 'BVG';
        }
        if (str_contains($upper, 'BOLSA DE VALORES QUITO') || str_contains($upper, 'BVQ') || str_contains($upper, 'LIQUIDACIÓN DE CONTRATO')) {
            return 'BVQ';
        }
        return 'BVG';
    }

    private function detectarTipoTitulo(string $text): string
    {
        $upper = mb_strtoupper($text);
        if (str_contains($upper, 'PAPEL COMERCIAL') || str_contains($upper, 'PAPEL_COMERCIAL')) {
            return 'PAPEL_COMERCIAL';
        }
        if (str_contains($upper, 'BONOS DEL ESTADO') || str_contains($upper, 'BONO DEL ESTADO') || str_contains($upper, 'VENTA BONO')) {
            return 'BONO';
        }
        if (str_contains($upper, 'TITULARIZACI')) {
            return 'TITULARIZACION';
        }
        if (str_contains($upper, 'OBLIGACION') || str_contains($upper, 'OBLIGACIÓN')) {
            return 'OBLIGACION';
        }
        if (str_contains($upper, 'NOTA DE CREDITO') || str_contains($upper, 'NOTA DE CRÉDITO')) {
            return 'NOTA_CREDITO';
        }
        return 'RENTA_FIJA';
    }

    private function encontrarPaginaLiquidacion(array $pagesText, string $bolsa, string $fullText): string
    {
        foreach ($pagesText as $pText) {
            $u = mb_strtoupper($pText);
            if ($bolsa === 'BVQ') {
                if (str_contains($u, 'LIQUIDACIÓN DE CONTRATO') || str_contains($u, 'VALOR EFECTIVO (A)')) {
                    return $pText;
                }
            } else {
                if (str_contains($u, 'VALOR EFECTIVO') && (str_contains($u, 'VENDEDOR NETO') || str_contains($u, 'DESEMBOLSO'))) {
                    return $pText;
                }
            }
        }

        if (!empty($pagesText[6])) {
            return $pagesText[6];
        }
        if (!empty($pagesText[7])) {
            return $pagesText[7];
        }
        return $fullText;
    }

    /**
     * Parsea liquidación de venta en Bolsa de Valores de Guayaquil (BVG)
     */
    private function parseBvg(
        string $filename,
        string $fullText,
        string $p1,
        string $p4,
        string $pLiq,
        string $tipoTitulo
    ): array {
        // 1. Número de liquidación (Operación No)
        $liquidacion = null;
        if (preg_match('/Operaci[oó]n\s+No:?\s*[\r\n\s]*(\d{4,10})/iu', $pLiq, $m)) {
            $liquidacion = trim($m[1]);
        } elseif (preg_match('/\b(3\d{5,7})\b/', $p1, $m)) {
            $liquidacion = trim($m[1]);
        }

        // 2. Comitente (nombre y cédula/RUC)
        [$comitenteNombre, $comitenteIdentificacion] = $this->extraerComitente($p1, $p4, $fullText);

        // 3. Fecha de negociación / venta
        $fechaVenta = null;
        if (preg_match('/Fecha\s+de\s+negociaci[oó]n:?\s*[\r\n\s]*(\d{2})\/(\d{2})\/(\d{4})/iu', $pLiq, $m)) {
            $fechaVenta = "{$m[3]}-{$m[2]}-{$m[1]}";
        } elseif (preg_match('/Fecha\s+valor:?\s*[\r\n\s]*(\d{2})\/(\d{2})\/(\d{4})/iu', $pLiq, $m)) {
            $fechaVenta = "{$m[3]}-{$m[2]}-{$m[1]}";
        }

        // 4. Emisor, título, fechas emisión/vencimiento, vector
        $emisorNombre = null;
        if (preg_match('/Emisor:\s*([^\r\n\t]+)/iu', $pLiq, $m)) {
            $emisorNombre = $this->limpiarNombreEmisor(trim($m[1]));
        }

        $tituloValor = null;
        if (preg_match('/T[ií]tulo\s+valor:\s*([^\r\n\t]+)/iu', $pLiq, $m)) {
            $tituloValor = trim($m[1]);
        }

        $fechaEmision = null;
        if (preg_match('/Emisi[oó]n\s+de\s+t[ií]tulo:\s*(\d{2})\/(\d{2})\/(\d{4})/iu', $pLiq, $m)) {
            $fechaEmision = "{$m[3]}-{$m[2]}-{$m[1]}";
        }

        $fechaVencimiento = null;
        if (preg_match('/Vencimiento\s+t[ií]tulo:\s*(\d{2})\/(\d{2})\/(\d{4})/iu', $pLiq, $m)) {
            $fechaVencimiento = "{$m[3]}-{$m[2]}-{$m[1]}";
        }

        $codigoVector = null;
        if (preg_match('/C[oó]digo\s+vector\s+precio\s*:\s*([^\r\n\t]+)/iu', $pLiq, $m)) {
            $cv = trim($m[1]);
            if ($cv !== '' && stripos($cv, 'NO APLICA') === false && stripos($cv, 'CÓDIGO ISIN') === false) {
                $codigoVector = $cv;
            }
        }

        // 5. Plazo y rendimientos
        $plazoDias = null;
        if (preg_match('/Plazo\s+por\s+vencer:\s*(\d+)/iu', $pLiq, $m)) {
            $plazoDias = (int) $m[1];
        }

        $rendimientoNominal = null;
        if (preg_match('/Rend\.\s*Nominal:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $rendimientoNominal = $this->normalizarNumero($m[1]);
        }

        $rendimientoEfectivo = null;
        if (preg_match('/Rend\.\s*Efectivo:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $rendimientoEfectivo = $this->normalizarNumero($m[1]);
        }

        // 6. Valor Nominal y Monto a Negociar
        $valorNominalOriginal = 0.0;
        if (preg_match('/Valor\s+nominal:\s*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $valorNominalOriginal = $this->normalizarNumero($m[1]);
        }

        $montoANegociar = 0.0;
        if (preg_match('/Monto\s+a\s+negociar:\s*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $montoANegociar = $this->normalizarNumero($m[1]);
        }

        // Para títulos con amortizaciones previas (saldo < 100%), el nominal vigente vendido es Monto a Negociar
        $valorNominal = ($montoANegociar > 0 && $montoANegociar < $valorNominalOriginal)
            ? $montoANegociar
            : ($valorNominalOriginal > 0 ? $valorNominalOriginal : $montoANegociar);

        // 7. Precio de venta (%) — priorizar campo "Precio:" de la liquidación BVG (8 decimales)
        $precioVenta = 0.0;
        if (preg_match('/\bPrecio:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $precioVenta = $this->normalizarNumero($m[1]);
        } elseif (preg_match('/Precio\s+sucio:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $precioVenta = $this->normalizarNumero($m[1]);
        }

        // 8. Desembolso: (A) Valor Efectivo y (B) Valor Interés
        $valorEfectivo = 0.0;
        if (preg_match('/\(A\)\s*VALOR\s+EFECTIVO\s*[\t ]*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $valorEfectivo = $this->normalizarNumero($m[1]);
        }

        $interesPrevioVenta = 0.0;
        if (preg_match('/\(B\)\s*VALOR\s+INTER[EÉ]S\s*[\t ]*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $interesPrevioVenta = $this->normalizarNumero($m[1]);
        }

        // 9. Comisiones: (C) Bolsa y (D) Operador
        $comisionBolsa = 0.0;
        if (preg_match('/\(C\)\s*BOLSA\s+[0-9.,]+\s+([0-9.,]+)/iu', $pLiq, $m)) {
            $comisionBolsa = $this->normalizarNumero($m[1]);
        }

        $comisionOperador = 0.0;
        if (preg_match('/\(D\)\s*OPERADOR\s+[0-9.,]+\s+([0-9.,]+)/iu', $pLiq, $m)) {
            $comisionOperador = $this->normalizarNumero($m[1]);
        }

        // 10. Retenciones
        $retenciones = 0.0;
        if (preg_match('/TOTAL\s+DE\s+RETENCIONES\s*[\t ]*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $retenciones = $this->normalizarNumero($m[1]);
        }

        // 11. Total Vendedor Neto
        $totalVendedorNeto = 0.0;
        if (preg_match('/TOTAL\s+VENDEDOR\s+NETO:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $totalVendedorNeto = $this->normalizarNumero($m[1]);
        } elseif (preg_match('/TOTAL\s+VENDEDOR\s+BRUTO:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $totalVendedorNeto = $this->normalizarNumero($m[1]);
        } else {
            $totalVendedorNeto = round($valorEfectivo + $interesPrevioVenta - $comisionBolsa - $comisionOperador - $retenciones, 2);
        }

        // 12. Precio Neto
        $precioNetoVenta = 0.0;
        if (preg_match('/PRECIO\s+NETO:\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $precioNetoVenta = $this->normalizarNumero($m[1]);
        } elseif ($valorNominal > 0) {
            $precioNetoVenta = round(($totalVendedorNeto / $valorNominal) * 100, 4);
        }

        // 13. Factura bolsa y operador
        $facturaBolsa = null;
        if (preg_match('/Factura\s+No\.?:?\s*[\r\n\s]*([0-9\-]{6,25})/iu', $pLiq, $m)) {
            $facturaBolsa = trim($m[1]);
        }

        $operadorValores = null;
        if (preg_match('/Operador\s+de\s+valores:\s*([^\r\n\t]+)/iu', $pLiq, $m)) {
            $operadorValores = trim($m[1]);
        }

        if ($valorNominal <= 0 || $precioVenta <= 0) {
            return [
                'success' => false,
                'message' => 'No se pudieron extraer el valor nominal o el precio de venta del documento BVG.',
            ];
        }

        return [
            'success' => true,
            'filename' => $filename,
            'bolsa' => 'BVG',
            'tipo_titulo' => $tipoTitulo,
            'titulo_valor' => $tituloValor,
            'comitente_nombre' => $comitenteNombre,
            'comitente_identificacion' => $comitenteIdentificacion,
            'emisor_nombre' => $emisorNombre,
            'codigo_vector' => $codigoVector,
            'fecha_emision' => $fechaEmision,
            'fecha_vencimiento' => $fechaVencimiento,
            'plazo_dias' => $plazoDias,
            'rendimiento_nominal' => $rendimientoNominal,
            'rendimiento_efectivo' => $rendimientoEfectivo,
            'liquidacion_venta' => $liquidacion,
            'fecha_venta' => $fechaVenta,
            'valor_nominal' => round($valorNominal, 2),
            'valor_nominal_original' => round($valorNominalOriginal, 2),
            'precio_venta' => $precioVenta,
            'precio_neto_venta' => $precioNetoVenta,
            'valor_efectivo' => round($valorEfectivo, 2),
            'interes_previo_venta' => round($interesPrevioVenta, 2),
            'comision_bolsa' => round($comisionBolsa, 2),
            'comision_operador' => round($comisionOperador, 2),
            'retenciones' => round($retenciones, 2),
            'total_vendedor_neto' => round($totalVendedorNeto, 2),
            'factura_bolsa' => $facturaBolsa,
            'operador_valores' => $operadorValores,
        ];
    }

    /**
     * Parsea liquidación de venta en Bolsa de Valores de Quito (BVQ)
     */
    private function parseBvq(
        string $filename,
        string $fullText,
        string $p1,
        string $p4,
        string $pLiq,
        string $tipoTitulo
    ): array {
        $liquidacion = null;
        if (preg_match('/Venta\s+N[o0°]?\.?\s*([0-9]{4,7}\s*-\s*VRF[0-9]{1,3})/iu', $pLiq, $m)) {
            $liquidacion = preg_replace('/\s+/', '', trim($m[1]));
        } elseif (preg_match('/([0-9]{4,7}\s*-\s*VRF[0-9]{1,3})/iu', $pLiq, $m)) {
            $liquidacion = preg_replace('/\s+/', '', trim($m[1]));
        }

        [$comitenteNombre, $comitenteIdentificacion] = $this->extraerComitente($p1, $p4, $fullText);

        $fechaVenta = null;
        if (preg_match('/Fecha\s+(?:de\s+)?(?:Negociaci[oó]n|Liquidaci[oó]n)\s*:?\s*(\d{2})[\/\-](\d{2})[\/\-](\d{4})/iu', $pLiq, $m)) {
            $fechaVenta = "{$m[3]}-{$m[2]}-{$m[1]}";
        } elseif (preg_match('/(\d{4})-(\d{2})-(\d{2})/', $pLiq, $m)) {
            $fechaVenta = "{$m[1]}-{$m[2]}-{$m[3]}";
        }

        $emisorNombre = null;
        if (preg_match('/Emisor\s*:?\s*([^\r\n\t]+)/iu', $pLiq, $m)) {
            $emisorNombre = $this->limpiarNombreEmisor(trim($m[1]));
        }

        $fechaEmision = null;
        if (preg_match('/Fecha\s+Emisi[oó]n\s*:?\s*(\d{2})[\/\-](\d{2})[\/\-](\d{4})/iu', $pLiq, $m)) {
            $fechaEmision = "{$m[3]}-{$m[2]}-{$m[1]}";
        }

        $fechaVencimiento = null;
        if (preg_match('/Fecha\s+Vencimiento\s*:?\s*(\d{2})[\/\-](\d{2})[\/\-](\d{4})/iu', $pLiq, $m)) {
            $fechaVencimiento = "{$m[3]}-{$m[2]}-{$m[1]}";
        }

        $codigoVector = null;
        if (preg_match('/C[oó]digo\s+Vector\s*:?\s*([A-Za-z0-9\-]+)/iu', $pLiq, $m)) {
            $cv = trim($m[1]);
            if (stripos($cv, 'NO') !== 0) {
                $codigoVector = $cv;
            }
        }

        $valorNominal = 0.0;
        if (preg_match('/Valor\s+Nominal\s*:?\s*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $valorNominal = $this->normalizarNumero($m[1]);
        }

        $precioVenta = 0.0;
        if (preg_match('/Precio\s*(?:\(%?\))?\s*:?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $precioVenta = $this->normalizarNumero($m[1]);
        }

        $valorEfectivo = 0.0;
        if (preg_match('/Valor\s+Efectivo\s*\(A\)\s*:?\s*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $valorEfectivo = $this->normalizarNumero($m[1]);
        }

        $interesPrevioVenta = 0.0;
        if (preg_match('/Inter[eé]s\s+(?:Acumulado|Devengado|Transcurrido)[^0-9]*([0-9.,]+)/iu', $pLiq, $m)) {
            $interesPrevioVenta = $this->normalizarNumero($m[1]);
        }

        $comisionBolsa = 0.0;
        if (preg_match('/Comisi[oó]n\s+Bolsa[^0-9]*([0-9.,]+)/iu', $pLiq, $m)) {
            $comisionBolsa = $this->normalizarNumero($m[1]);
        }

        $comisionOperador = 0.0;
        if (preg_match('/Comisi[oó]n\s+(?:Casa|Operador)[^0-9]*([0-9.,]+)/iu', $pLiq, $m)) {
            $comisionOperador = $this->normalizarNumero($m[1]);
        }

        $retenciones = 0.0;
        if (preg_match('/Total\s+Retenciones[^0-9]*([0-9.,]+)/iu', $pLiq, $m)) {
            $retenciones = $this->normalizarNumero($m[1]);
        }

        $totalVendedorNeto = 0.0;
        if (preg_match('/(?:Total\s+Vendedor\s+Neto|Neto\s+a\s+Recibir|Valor\s+Neto)\s*:?\s*\$?\s*([0-9.,]+)/iu', $pLiq, $m)) {
            $totalVendedorNeto = $this->normalizarNumero($m[1]);
        } else {
            $totalVendedorNeto = round($valorEfectivo + $interesPrevioVenta - $comisionBolsa - $comisionOperador - $retenciones, 2);
        }

        $precioNetoVenta = $valorNominal > 0 ? round(($totalVendedorNeto / $valorNominal) * 100, 4) : 0.0;

        if ($valorNominal <= 0 || $precioVenta <= 0) {
            return [
                'success' => false,
                'message' => 'No se pudieron extraer el valor nominal o el precio de venta del documento BVQ.',
            ];
        }

        return [
            'success' => true,
            'filename' => $filename,
            'bolsa' => 'BVQ',
            'tipo_titulo' => $tipoTitulo,
            'titulo_valor' => null,
            'comitente_nombre' => $comitenteNombre,
            'comitente_identificacion' => $comitenteIdentificacion,
            'emisor_nombre' => $emisorNombre,
            'codigo_vector' => $codigoVector,
            'fecha_emision' => $fechaEmision,
            'fecha_vencimiento' => $fechaVencimiento,
            'plazo_dias' => null,
            'rendimiento_nominal' => null,
            'rendimiento_efectivo' => null,
            'liquidacion_venta' => $liquidacion,
            'fecha_venta' => $fechaVenta,
            'valor_nominal' => round($valorNominal, 2),
            'valor_nominal_original' => round($valorNominal, 2),
            'precio_venta' => $precioVenta,
            'precio_neto_venta' => $precioNetoVenta,
            'valor_efectivo' => round($valorEfectivo, 2),
            'interes_previo_venta' => round($interesPrevioVenta, 2),
            'comision_bolsa' => round($comisionBolsa, 2),
            'comision_operador' => round($comisionOperador, 2),
            'retenciones' => round($retenciones, 2),
            'total_vendedor_neto' => round($totalVendedorNeto, 2),
            'factura_bolsa' => null,
            'operador_valores' => null,
        ];
    }

    /**
     * Extrae nombre y cédula/RUC del comitente (cliente vendedor) desde las páginas de Santa Fe
     */
    private function extraerComitente(string $p1, string $p4, string $fullText): array
    {
        $nombre = null;
        $identificacion = null;
        $rucsExcluir = ['1791961021001', '0990124442001', '1791294575001']; // Santa Fe, BVG, BVQ

        // Patrón 1 (Pág. 1 de Santa Fe): "<NOMBRE>\t<NOMBRE>\n<CEDULA>\t<COD_CLI>\t<SUBCTA>"
        if (preg_match('/([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{5,70})\t\1[\r\n]+\s*(\d{10,13})\t\d{3,8}\t\d{3,8}/u', $p1, $m)) {
            $candNombre = trim(preg_replace('/\s+/', ' ', $m[1]));
            $candId = trim($m[2]);
            if (!in_array($candId, $rucsExcluir, true)) {
                return [$candNombre, $candId];
            }
        }

        // Patrón 2 (Pág. 4 Liquidación Previa): "<NOMBRE>\t<CEDULA>"
        if (preg_match('/([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{5,70})\t(\d{10,13})\b/u', $p4, $m)) {
            $candNombre = trim(preg_replace('/\s+/', ' ', $m[1]));
            $candId = trim($m[2]);
            if (!in_array($candId, $rucsExcluir, true)) {
                return [$candNombre, $candId];
            }
        }

        // Patrón 3 (fallback en Pág. 1): línea con cédula + código cliente + subcuenta
        if (preg_match('/^(\d{10,13})\t\d{3,8}\t\d{3,8}/m', $p1, $m)) {
            $candId = trim($m[1]);
            if (!in_array($candId, $rucsExcluir, true)) {
                $identificacion = $candId;
            }
        }

        // Patrón 4 (etiquetado explícito en otros formatos)
        if (!$identificacion && preg_match('/(?:RUC|C[eé]dula|Identificaci[oó]n)\s*(?:Comitente|Cliente|Vendedor)?\s*:?\s*(\d{10,13})/iu', $fullText, $m)) {
            if (!in_array($m[1], $rucsExcluir, true)) {
                $identificacion = trim($m[1]);
            }
        }
        if (!$nombre && preg_match('/(?:Comitente|Cliente|Beneficiario)\s*:?\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{5,70})/u', $fullText, $m)) {
            $nombre = trim(preg_replace('/\s+/', ' ', $m[1]));
        }

        return [$nombre, $identificacion];
    }

    /**
     * Busca la posición vendible más probable en vw_posiciones_vendibles
     */
    private function sugerirPosicionVendible(array $datos): ?array
    {
        $posiciones = DB::table('vw_posiciones_vendibles')->get();
        if ($posiciones->isEmpty()) {
            return null;
        }

        // 1. Resolver persona por identificación o nombre
        $idPropietarioDetectado = null;
        $personas = DB::table('persona')
            ->where('activo', 1)
            ->select('id_persona', 'nombres', 'apellidos', 'identificacion')
            ->get();

        if (!empty($datos['comitente_identificacion'])) {
            $idNorm = preg_replace('/\D/', '', $datos['comitente_identificacion']);
            foreach ($personas as $p) {
                $pIdNorm = preg_replace('/\D/', '', (string) ($p->identificacion ?? ''));
                if ($pIdNorm !== '' && ($pIdNorm === $idNorm || str_starts_with($idNorm, $pIdNorm) || str_starts_with($pIdNorm, $idNorm))) {
                    $idPropietarioDetectado = (int) $p->id_persona;
                    break;
                }
            }
        }

        if (!$idPropietarioDetectado && !empty($datos['comitente_nombre'])) {
            $tokensPdf = $this->tokenizar($datos['comitente_nombre']);
            $mejorScore = 0;
            foreach ($personas as $p) {
                $tokensPer = $this->tokenizar(trim(($p->nombres ?? '') . ' ' . ($p->apellidos ?? '')));
                $inter = count(array_intersect($tokensPdf, $tokensPer));
                if ($inter >= 2 && $inter > $mejorScore) {
                    $mejorScore = $inter;
                    $idPropietarioDetectado = (int) $p->id_persona;
                }
            }
        }

        // 2. Mapear tipo_titulo a id_tipo_inversion esperado
        $tipoInversionMap = [
            'BONO' => 1,
            'PAPEL_COMERCIAL' => 3,
            'OBLIGACION' => 5,
            'TITULARIZACION' => 75,
        ];
        $idTipoEsperado = $tipoInversionMap[$datos['tipo_titulo'] ?? ''] ?? null;

        // 3. Cargar mapa de emisores (con sigla) y códigos vector de instrumentos activos
        $emisores = DB::table('emisor')
            ->where('activo', 1)
            ->select('id_emisor', 'nombre', 'sigla')
            ->get()
            ->keyBy('id_emisor');

        $vectoresPorInstrumento = DB::table('instrumento')
            ->where('activo', 1)
            ->pluck('codigo_titulo_vector', 'id_instrumento');

        $emisorPdfCompact = $this->normalizarCompacto($datos['emisor_nombre'] ?? '');
        $emisorPdfTokens = $this->tokenizar($datos['emisor_nombre'] ?? '');
        $vectorPdf = !empty($datos['codigo_vector']) ? ltrim(strtoupper(trim($datos['codigo_vector'])), 'A') : null;

        $mejorPosicion = null;
        $mejorPuntaje = 0;
        $razonesMejor = [];

        foreach ($posiciones as $pos) {
            $puntaje = 0;
            $razones = [];

            // Coincidencia de propietario (+50)
            if ($idPropietarioDetectado && (int) $pos->id_propietario === $idPropietarioDetectado) {
                $puntaje += 50;
                $razones[] = 'propietario';
            }

            // Coincidencia exacta por código vector (+60)
            if ($vectorPdf) {
                $vecInst = ltrim(strtoupper(trim((string) ($vectoresPorInstrumento[$pos->id_instrumento] ?? ''))), 'A');
                if ($vecInst !== '' && $vecInst === $vectorPdf) {
                    $puntaje += 60;
                    $razones[] = 'codigo_vector';
                }
            }

            // Coincidencia de emisor (+35)
            $emisorDb = $emisores[$pos->id_emisor] ?? null;
            $emisorPosCompact = $this->normalizarCompacto($pos->nombre_emisor ?? '');
            $siglaCompact = $this->normalizarCompacto($emisorDb->sigla ?? '');
            $instCompact = $this->normalizarCompacto($pos->nombre_instrumento ?? '');

            $matchEmisor = false;
            if ($emisorPdfCompact !== '') {
                if ($emisorPosCompact !== '' && (str_contains($emisorPdfCompact, $emisorPosCompact) || str_contains($emisorPosCompact, $emisorPdfCompact))) {
                    $matchEmisor = true;
                } elseif ($siglaCompact !== '' && strlen($siglaCompact) >= 3 && str_contains($emisorPdfCompact, $siglaCompact)) {
                    $matchEmisor = true;
                } elseif ($instCompact !== '' && count(array_intersect($emisorPdfTokens, $this->tokenizar($pos->nombre_emisor ?? ''))) >= 1) {
                    $matchEmisor = true;
                }
            }
            if ($matchEmisor) {
                $puntaje += 35;
                $razones[] = 'emisor';
            }

            // Coincidencia de fecha de vencimiento (+35)
            if (!empty($datos['fecha_vencimiento']) && !empty($pos->fecha_vencimiento)) {
                $vencPos = substr((string) $pos->fecha_vencimiento, 0, 10);
                if ($vencPos === $datos['fecha_vencimiento']) {
                    $puntaje += 35;
                    $razones[] = 'vencimiento';
                }
            }

            // Coincidencia de tipo de inversión (+20)
            if ($idTipoEsperado && (int) $pos->id_tipo_inversion === $idTipoEsperado) {
                $puntaje += 20;
                $razones[] = 'tipo_inversion';
            }

            if ($puntaje > $mejorPuntaje) {
                $mejorPuntaje = $puntaje;
                $mejorPosicion = $pos;
                $razonesMejor = $razones;
            }
        }

        // Exigir coincidencia sólida (al menos propietario + instrumento/emisor o vector)
        if (!$mejorPosicion || $mejorPuntaje < 85) {
            return null;
        }

        return [
            'id_instrumento' => (int) $mejorPosicion->id_instrumento,
            'id_propietario' => (int) $mejorPosicion->id_propietario,
            'nombre_instrumento' => $mejorPosicion->nombre_instrumento,
            'nombre_propietario' => $mejorPosicion->nombre_propietario,
            'nombre_emisor' => $mejorPosicion->nombre_emisor,
            'valor_nominal_total' => (float) $mejorPosicion->valor_nominal_total,
            'puntaje' => $mejorPuntaje,
            'criterios' => $razonesMejor,
            'match_exacto' => $mejorPuntaje >= 120,
        ];
    }

    /**
     * Limpia artefactos de kerning típicos de PDFs de BVG (ej. "EMP AGRAN" -> "EMPAGRAN")
     */
    private function limpiarNombreEmisor(string $raw): string
    {
        $clean = preg_replace('/\s+/', ' ', trim($raw));
        $clean = preg_replace('/\bEMP\s+AGRAN\b/i', 'EMPAGRAN', $clean);
        return trim($clean);
    }

    private function normalizarCompacto(string $texto): string
    {
        $upper = mb_strtoupper($texto);
        $sinAcentos = strtr($upper, [
            'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ü' => 'U', 'Ñ' => 'N',
        ]);
        return preg_replace('/[^A-Z0-9]/', '', $sinAcentos);
    }

    private function tokenizar(string $texto): array
    {
        $upper = mb_strtoupper($texto);
        $sinAcentos = strtr($upper, [
            'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ü' => 'U', 'Ñ' => 'N',
        ]);
        $partes = preg_split('/[^A-Z0-9]+/', $sinAcentos, -1, PREG_SPLIT_NO_EMPTY);
        $stopwords = ['SA', 'S', 'A', 'DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'CIA', 'LTDA', 'Y', 'EN'];
        return array_values(array_filter($partes, fn ($t) => strlen($t) >= 3 && !in_array($t, $stopwords, true)));
    }

    /**
     * Normaliza números en formato US (10,244.00) o EU (10.244,00)
     */
    private function normalizarNumero(string $raw): float
    {
        $s = trim(str_replace(['$', ' ', '%'], '', $raw));
        if ($s === '') {
            return 0.0;
        }
        $hasDot = str_contains($s, '.');
        $hasComma = str_contains($s, ',');

        if ($hasDot && $hasComma) {
            if (strrpos($s, ',') > strrpos($s, '.')) {
                // Formato europeo: 10.244,00
                $s = str_replace('.', '', $s);
                $s = str_replace(',', '.', $s);
            } else {
                // Formato US: 10,244.00
                $s = str_replace(',', '', $s);
            }
        } elseif ($hasComma) {
            // Solo comas: verificar si es separador decimal o de miles
            $partes = explode(',', $s);
            $ultima = end($partes);
            if (count($partes) === 2 && strlen($ultima) !== 3) {
                $s = str_replace(',', '.', $s);
            } else {
                $s = str_replace(',', '', $s);
            }
        }

        return (float) $s;
    }
}
