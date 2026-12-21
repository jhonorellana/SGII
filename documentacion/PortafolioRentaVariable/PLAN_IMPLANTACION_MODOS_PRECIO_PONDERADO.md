# Plan de Implantación — Selector de Modos de Precio Ponderado en Portafolio de Acciones

**Módulo:** Renta Variable → **Portafolio de Acciones** (`/renta-variable/portafolio`)  
**Fecha:** 2026-12-19  
**Estado:** Propuesta para aprobación (sin modificaciones aplicadas aún)

---

## 1. Objetivo

Permitir al usuario alternar de forma instantánea dentro de la pestaña **Portafolio de Acciones** entre **tres vistas de cálculo del precio promedio ponderado**, manteniendo todos los filtros existentes (*Socio*, *Acción/Emisor*, *Consolidar*, *Buscador*), ordenamiento, persistencia y exportaciones Excel/PDF, e incorporando una **nota explicativa dinámica en pantalla** que deje siempre claro qué operaciones considera la vista activa.

---

## 2. Definición de los 3 Modos de Vista

Se incorporará un **selector segmentado de 3 opciones** (botones mutuamente excluyentes) en la barra de la tabla:

| Modo | Identificador | Operaciones incluidas | Columnas recalculadas | Comportamiento de emisores con saldo C/V = 0 *(ej. Banco del Austro)* |
|---|---|---|---|---|
| **1. Portafolio Completo** *(por defecto)* | `completo` | Compras (`204`), Suscripciones (`232`), Dividendos en Acciones (`206`, costo `$0`), Ajustes (`207`/`208`), Splits (`212`) y Ventas (`205`). | Igual al funcionamiento actual. | Se muestra normalmente (`430` acc., prom. `$0.44`). |
| **2. Solo Compras y Ventas** *(Opción A)* | `solo_cv` | **Únicamente** Compras (`204`) y Ventas (`205`). Excluye Dividendos en Acciones y Suscripciones. | **Toda la fila es consistente:** `Acciones` (`Compras - Ventas`), `Compra prom.` (CPP solo C/V), `Invertido` (`Acciones × CPP`), `Valor Actual` (`Acciones × Último Precio`), `Diferencia` y `Plusvalía` pura de mercado. | Se omite de la tabla porque no tiene acciones remanentes provenientes de compras (`15,486` compradas vs `17,200` vendidas). La nota en pantalla avisa qué emisor(es) fueron excluidos por provenir solo de dividendos/suscripciones. |
| **3. Precio Ref. C/V** *(Opción B)* | `ref_cv` | Posición real completa para cantidades y montos; **solo Compras (`204`) y Ventas (`205`)** para calcular la columna `Compra prom.`. | Conserva `Acciones`, `Invertido`, `Valor Actual`, `Diferencia` y `Plusvalía` del portafolio completo; reemplaza únicamente `Compra prom.` por el precio ponderado puro de Compras y Ventas. | Se muestra con sus `430` acciones y montos reales, y `—` en `Compra prom.` (con tooltip explicativo). |

---

## 3. Nota Explicativa Dinámica en Pantalla

Debajo de la barra de herramientas de la tabla (entre los controles y el encabezado de la tabla) se mostrará una **nota contextual compacta** estilizada con la paleta institucional de SIPRO (verde esmeralda / ámbar neutro — sin celestes) que cambia automáticamente según el modo activo:

- **En `Portafolio Completo`:**
  > **Vista Portafolio Completo:** incluye Compras, Suscripciones, Dividendos en Acciones (costo $0) y Ventas. El precio promedio ponderado (`Compra prom.`) refleja tu costo real total por acción poseída.

- **En `Solo Compras y Ventas`:**
  > **Vista Solo Compras y Ventas:** excluye Dividendos en Acciones y Suscripciones. Las acciones, el precio promedio ponderado, el capital invertido y la plusvalía reflejan únicamente el resultado puro de tus compras y ventas en bolsa. *(Si hay posiciones excluidas con saldo C/V = 0, añade: «Omitidas por saldo C/V en cero: BANCO DEL AUSTRO (430 acc. de dividendos)»).*

- **En `Precio Ref. C/V`:**
  > **Vista Precio Referencial (Compras y Ventas):** mantiene todas tus acciones reales, capital invertido y valor actual del portafolio completo, pero muestra en **Compra prom.** el precio promedio ponderado calculado únicamente con Compras y Ventas (excluyendo dividendos y suscripciones). *Por esta razón, `Acciones × Compra prom.` puede diferir de `Invertido`.*

---

## 4. Valores Reales Esperados en el Portafolio Actual (Validación Previa)

Con los datos actuales consolidados por emisor (`TODOS`, cierre `2026-12-18`):

| Emisor | Completo: Acc. / Prom. / Invertido | **Solo C/V (`solo_cv`):** Acc. / Prom. / Invertido | **Precio Ref. (`ref_cv`):** Acc. / Prom. / Invertido |
|---|---:|---:|---:|
| **PRODUBANCO** | `33,069` / `$1.96` / `$64,857.45` | `32,219` / **`$2.01`** / `$64,813.93` | `33,069` / **`$2.01`** / `$64,857.45` |
| **BOLIVARIANO** | `8,540` / `$2.09` / `$17,815.45` | `8,540` / **`$2.09`** / `$17,815.45` | `8,540` / **`$2.09`** / `$17,815.45` |
| **BANCO PICHINCHA** | `119` / `$127.63` / `$15,187.70` | `107` / **`$133.67`** / `$14,302.70` | `119` / **`$133.67`** / `$15,187.70` |
| **BANCO GUAYAQUIL** | `5,952` / `$2.46` / `$14,647.49` | `4,917` / **`$2.60`** / `$12,760.71` | `5,952` / **`$2.60`** / `$14,647.49` |
| **CRIDESA** | `1,300` / `$5.74` / `$7,466.80` | `1,300` / **`$5.74`** / `$7,466.80` | `1,300` / **`$5.74`** / `$7,466.80` |
| **BOLSA VALORES DE QUITO** | `1,500` / `$4.06` / `$6,095.47` | `1,500` / **`$4.06`** / `$6,095.47` | `1,500` / **`$4.06`** / `$6,095.47` |
| **LA FAVORITA** | `200` / `$1.70` / `$340.00` | `200` / **`$1.70`** / `$340.00` | `200` / **`$1.70`** / `$340.00` |
| **BANCO DEL AUSTRO** | `430` / `$0.44` / `$191.32` | *(Excluido — saldo C/V = 0)* | `430` / **`—`** / `$191.32` |

---

## 5. Diseño Técnico por Archivo

### Fase 1 — Backend (Sin cambios en BD, 0 consultas adicionales)
- **Archivo:** `backend/app/Http/Controllers/API/AccionPosicionController.php`
  - En `calcularCostosPromedios()`, dentro del mismo recorrido cronológico (`fecha_operacion ASC, id_accion_operacion ASC`) sobre `accion_operacion`, calcular en paralelo el flujo **solo Compras (`204`) y Ventas (`205`)** por `(id_persona, id_instrumento)`:
    - `cantidad_cv`: acumula `+cantidad` en `204` y `-cantidad` en `205` (si llega a `<= 0`, reinicia `cantidad_cv = 0`, `costo_total_cv = 0`, `costo_promedio_cv = 0`).
    - `costo_promedio_cv`: `costo_total_cv / cantidad_cv` tras cada compra `204`; constante en ventas `205`.
    - `capital_invertido_cv`: `costo_total_cv` (`cantidad_cv * costo_promedio_cv`).
  - Adjuntar en la respuesta JSON de `index()` y `getSocioPosicion()` los campos adicionales (manteniendo intactos todos los campos actuales para 100% retrocompatibilidad):
    - `cantidad_cv`
    - `costo_promedio_cv`
    - `capital_invertido_cv`
    - `valor_mercado_cv` (`round(cantidad_cv * precio_ultimo, 2)`)
    - `utilidad_perdida_cv` (`valor_mercado_cv - capital_invertido_cv`)

### Fase 2 — Frontend (Modelos, Lógica, Persistencia, Exportación y Modal)
1. **Archivo:** `frontend/src/app/core/models/accion-models.ts`
   - Agregar los campos opcionales `cantidad_cv`, `costo_promedio_cv`, `capital_invertido_cv`, `valor_mercado_cv`, `utilidad_perdida_cv` a la interfaz `AccionPosicion`.
2. **Archivo:** `frontend/src/app/modules/renta-variable/portafolio/portafolio-list.component.ts`
   - Agregar propiedad `modoCalculo: 'completo' | 'solo_cv' | 'ref_cv' = 'completo'` y método `setModoCalculo(modo)` con persistencia en `localStorage` bajo la clave `portafolio_modo_calculo` (restaurada en `ngOnInit()` y restablecida a `'completo'` en `clearFilters()`).
   - Actualizar `updateDisplayPosiciones()` y `consolidarPosiciones()` para proyectar las filas según `modoCalculo`:
     - En **`completo`**: comportamiento exacto actual.
     - En **`solo_cv`**: filtrar posiciones con `cantidad_cv > 0`, guardar los nombres omitidos en `emisoresOmitidosCv: string[]` (para mostrarlos en la nota explicativa), y proyectar `cantidad_actual = cantidad_cv`, `costo_promedio_unitario = costo_promedio_cv`, `capital_invertido = capital_invertido_cv`, `valor_mercado = valor_mercado_cv`, `utilidad_perdida_no_realizada = utilidad_perdida_cv`. Al consolidar por emisor (`modoConsolidado = true`), sumar `cantidad_cv`, `capital_invertido_cv`, `valor_mercado_cv` y recalcular `costo_promedio_unitario = sum(capital_invertido_cv) / sum(cantidad_cv)`.
     - En **`ref_cv`**: conservar todas las posiciones y montos completos, sustituyendo únicamente `costo_promedio_unitario` por `cantidad_cv > 0 ? costo_promedio_cv : null` (y al consolidar, `sum(cantidad_cv) > 0 ? sum(capital_invertido_cv) / sum(cantidad_cv) : null`).
   - Actualizar `calculateMetricsAndCharts()`:
     - Las tarjetas KPI superiores (*Capital Invertido*, *Valor de Mercado Actual*, *Plusvalía Latente*) reflejarán la base activa (`solo_cv` vs `completo`/`ref_cv`) para evitar contradicciones visuales entre las tarjetas KPI y la fila `TOTALES` de la tabla.
   - Actualizar `tableTotalCostoPromedio`:
     - En `ref_cv`, devolver `null` (mostrando `—` en la fila `TOTALES` para no mostrar una división inconsistente).
   - **Modal *Detalle de Operaciones* (`onRowSelect`):**
     - Si el usuario abre el detalle estando en modo `solo_cv`, pre-seleccionar automáticamente `Compra de Acciones` y `Venta de Acciones` en el filtro *Tipo de Operación* del modal (pudiendo limpiarlo en 1 clic si desea ver todas).
   - **Exportaciones Excel y PDF (`exportToExcel` / `exportToPDF`):**
     - Incluir el nombre del modo activo en el título del documento y nombre de archivo, respetando `—` cuando `costo_promedio_unitario` sea nulo en `ref_cv`.
3. **Archivos:** `portafolio-list.component.html` y `portafolio-list.component.css`
   - Incorporar el selector segmentado de 3 botones (`Portafolio Completo` | `Solo Compras y Ventas` | `Precio Ref. C/V`) en la barra de la tabla, con estilo SIPRO Esmeralda (activo en `#15803d`, sin celestes).
   - Incorporar la **nota explicativa dinámica** justo debajo de la barra de herramientas (con ícono, título breve del modo, explicación clara y aviso de emisores omitidos cuando aplique).
   - Actualizar el renderizado de la columna `Compra prom.` para mostrar `—` (con tooltip) cuando `row.costo_promedio_unitario === null` (en `ref_cv` para Banco del Austro).
   - Mostrar una etiqueta sutil en los KPIs cuando el modo `solo_cv` esté activo (ej. *«Solo Compras y Ventas»*).

---

## 6. Plan de Verificación

1. **Verificación Backend (PHP):** ejecutar prueba directa sobre `AccionPosicionController::index()` comprobando que:
   - Todos los campos existentes permanecen inalterados (`cantidad_actual`, `capital_invertido`, `costo_promedio_unitario`).
   - `BANCO GUAYAQUIL` devuelve `cantidad_cv = 4917`, `costo_promedio_cv = 2.595222`, `capital_invertido_cv = 12760.71`.
   - `PRODUBANCO` (Jhon + Cristian) devuelve `31919` (`2.0206`) y `300` (`1.0653`), consolidando en `32219` (`2.0117`).
   - `BANCO DEL AUSTRO` devuelve `cantidad_cv = 0`, `costo_promedio_cv = 0`, `capital_invertido_cv = 0`.
2. **Verificación Frontend (Angular AOT):** compilar con `ngc -p tsconfig.app.json --noEmit` con `exit code 0`.
3. **Pruebas Funcionales:**
   - Alternar los 3 modos en vista *Consolidada* y *Desglosada por Socio* y confirmar que la nota explicativa, KPIs y tabla cambian al instante.
   - Recargar la página y comprobar que `localStorage` restaura el modo seleccionado.
   - Abrir el detalle de *Banco Guayaquil* desde modo `solo_cv` y confirmar que el modal se abre pre-filtrado a Compras y Ventas.
   - Probar exportación a Excel y PDF en los 3 modos.
