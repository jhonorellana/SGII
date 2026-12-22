# Plan de Implantación: Auto-Registro y Sincronización de Emisores Nuevos en Importación de Acciones

**Fecha:** 2026-12-21  
**Módulo:** Descarga / Importación BVQ — Renta Variable (`inversion` ↔ `sipro_desa`)  
**Problema origen:** Pantalla **Resumen Diario de la Bolsa (Renta Variable) → Cierres de Acciones (Mercado)** vacía (`0` registros) por fallo de clave primaria duplicada (`SHA_ISSUER_ID = 1`) en `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE`.

---

## 1. Diagnóstico y Causa Raíz

### 1.1 Qué ocurrió exactamente
1. En [SharesImportService.php](file:///c:/PROYECTOS/SIPRO_07/backend/app/Services/SharesImportService.php), los registros nuevos del archivo `acciones_YYYY_MM_DD.xls` se insertan inicialmente en `inversion.shares` con `SHA_ISSUER_ID = 1` y luego se homologan contra `inversion.dictionary` mediante comparación exacta `A.SHA_ISSUER = D.DIC_VALUE`.
2. Cuando llega un emisor que **no existe** en `inversion.dictionary`, permanece en `inversion.shares` con `SHA_ISSUER_ID = 1` (ID que en `dictionary` corresponde en realidad a `Certificado de Inversión`, `REF_ID = 1`).
3. Actualmente existen **4 emisores** (todos fondos de inversión / `CUOTAS DE PARTICIPACION`) en esa situación:

| Emisor en `inversion.shares` | Tipo (`SHA_TYPE`) | Registros | Rango de fechas |
|---|---|---:|---|
| `FONDO DE INVERSION COTIZADO AGROLEASING` | `CUOTAS DE PARTICIPACION` | 25 | `2026-11-06` a `2026-12-10` |
| `FONDO DE INVERSION COLECTIVO CREVANZA` | `CUOTAS DE PARTICIPACION` | 9 | `2026-11-19` a `2026-12-10` |
| `FONDO INVERSION COTIZADO FIDUCIAECUINDEX` | `CUOTAS DE PARTICIPACION` | 1 | `2026-12-10` |
| `FONDO DE INVERSION COTIZADO MONARCA` | `CUOTAS DE PARTICIPACION` | 2 | `2026-11-12` a `2026-11-26` |

4. El **`2026-12-10`** se negociaron **3 de esos fondos el mismo día**, todos con `SHA_ISSUER_ID = 1`.
5. Al ejecutarse `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE`:
   - Ejecuta `TRUNCATE TABLE shares_lastdate;` (vaciando toda la tabla).
   - Agrupa por `(SHA_ISSUER_ID, SHA_ISSUER, SHA_DATE)`, generando **3 filas** con `SHA_ISSUER_ID = 1`.
   - Falla al insertar en `shares_lastdate` (`PRIMARY KEY (SHA_ISSUER_ID)`) con:
     ```text
     SQLSTATE[23000]: Integrity constraint violation: 1062 Duplicate entry '1' for key 'PRIMARY'
     ```
   - Como el `TRUNCATE` ya se ejecutó fuera de transacción, la tabla `inversion.shares_lastdate` queda con **`0` registros**.
6. Aunque el Paso 2 (`SharesImportService::rebuildSharesLastdate()`) tenía un `catch` de respaldo, el Paso 3 ([StoredProcedureService.php](file:///c:/PROYECTOS/SIPRO_07/backend/app/Services/StoredProcedureService.php)) vuelve a invocar `CALL SP_ACTUALIZAR_SHARES_LAST_DATE()` sin respaldo, dejando definitivamente la tabla en `0` filas.

### 1.2 Brecha adicional detectada en tablas relacionadas
Existen además **5 emisores** ya creados en `inversion.dictionary` (`REF_ID = 3`) que **no tienen vínculo** en `sipro_desa.map_emisor_legacy` / `sipro_desa.emisor`:

| `DIC_ID` | `DIC_VALUE` (`inversion.dictionary`) | `DIC_CODE` |
|---:|---|---|
| `201` | `FONDO DE INV COLEC ROSADO MANTA 2 ` *(con espacio final)* | `MANTA 2 ` |
| `202` | `FONDO DE INVERSION COLECTIVO TERRA 05` | `TERRA 05` |
| `1000` | `FONDO DE INVERSION BRILLANTE 01` | `BRILLANTE0` |
| `1001` | `FONDO DE INVERSION COLECT MONET` | `MONET` |
| `1002` | `OKINAWA SA` | `OKINAWA ` |

Y en `inversion.rv_emisor_clases` (Libro de Órdenes RV), los 4 fondos con `SHA_ISSUER_ID = 1` ya existen (`FAL`, `FCE`, `FCZ`, `FMO`) pero con `issuer_id = NULL` e `id_emisor_sipro = NULL`.

---

## 2. Objetivos y Principios de Diseño

1. **Cero registros huérfanos (`SHA_ISSUER_ID = 1`):** Detectar y registrar automáticamente todo emisor nuevo que llegue en el archivo diario `acciones_YYYY_MM_DD.xls`.
2. **Sincronización integral entre `inversion` y `sipro_desa`:** Mantener consistentes `inversion.dictionary`, `inversion.shares`, `sipro_desa.catalogo_valor`, `sipro_desa.emisor`, `sipro_desa.map_emisor_legacy` e `inversion.rv_emisor_clases`.
3. **Prevención de duplicados (normalización):** Comparar nombres eliminando espacios múltiples/extremos, mayúsculas y tildes antes de crear cualquier emisor nuevo.
4. **Idempotencia:** Ejecutar el proceso varias veces en el mismo día o sobre datos ya sincronizados no debe duplicar registros ni alterar IDs existentes.
5. **Blindaje defensivo en BD:** Corregir `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE` para que agrupe estrictamente por `SHA_ISSUER_ID` y opere de forma atómica (`DELETE` + `INSERT` dentro de transacción), de modo que un error inesperado **nunca** deje vacía `inversion.shares_lastdate`.
6. **Trazabilidad:** Registrar en `laravel.log` y devolver en la respuesta de importación el detalle exacto de los emisores nuevos auto-creados.

---

## 3. Arquitectura de la Solución

### 3.1 Flujo de Auto-Registro de Emisores

```mermaid
flowchart TD
    A["Importación acciones_YYYY_MM_DD.xls en inversion.shares"] --> B["Homologación inicial por nombre normalizado contra inversion.dictionary (REF_ID=3)"]
    B --> C{"¿Quedan filas con SHA_ISSUER_ID <= 1 o NULL?"}
    C -- No --> H["Sincronizar dictionary sin mapeo en map_emisor_legacy (si existen)"]
    C -- Sí --> D["Por cada SHA_ISSUER distinto pendiente"]
    D --> E["1. Insertar en inversion.dictionary (REF_ID=3, DIC_ID auto-inc)"]
    E --> F["2. Actualizar inversion.shares SET SHA_ISSUER_ID = DIC_ID"]
    F --> G["3. Insertar en sipro_desa.catalogo_valor (id_catalogo=3, id=DIC_ID)"]
    G --> H
    H --> I["4. Buscar/Crear en sipro_desa.emisor (match normalizado)"]
    I --> J["5. Insertar vínculo en sipro_desa.map_emisor_legacy (DIC_ID -> id_emisor)"]
    J --> K["6. Completar issuer_id / id_emisor_sipro en inversion.rv_emisor_clases (si coincide)"]
    K --> L["7. Ejecutar SP_ACTUALIZAR_SHARES_LAST_DATE y SP_ACCION_ULTIMO_PRECIO_REFRESH"]
    L --> M["Devolver resumen con emisores_nuevos detectados y registrar en laravel.log"]
```

### 3.2 Reglas de Normalización y Clasificación Automática

Para comparar nombres entre `shares`, `dictionary`, `sipro_desa.emisor` y `rv_emisor_clases` se usará una función auxiliar `normalizarNombreEmisor(string $nombre): string`:
- `trim()`, colapsar espacios múltiples a uno solo, convertir a mayúsculas UTF-8 (`mb_strtoupper`), y quitar tildes/diacríticos (p. ej., `INVERSIÓN` → `INVERSION`, `CORPORACIÓN` → `CORPORACION`).
- **Nota:** Al guardar en BD se conserva el nombre limpio (con `trim` y espacios colapsados), usando la forma normalizada únicamente como clave de comparación para evitar duplicados.

Para inferir `id_tipo_emisor` al crear un nuevo registro en `sipro_desa.emisor`:
- Si el nombre normalizado contiene `BANCO` → `154` (`BANCO`).
- Si `SHA_TYPE` es `CUOTAS DE PARTICIPACION` o el nombre empieza con `FONDO` → `158` (`OTRO`, consistente con los fondos existentes como `ATLAS`, `REIT 03`, `BIENES UIO 2`, `OCCIPLAZA 06`).
- Si el nombre contiene `BOLSA DE VALORES` → `157` (`BOLSA`).
- En cualquier otro caso (sociedades anónimas / acciones ordinarias) → `156` (`EMPRESA`).

Para generar `DIC_CODE` (máx. 10 caracteres en `inversion.dictionary`) y `sigla` (`sipro_desa.emisor`):
- Remover prefijos genéricos repetitivos (`FONDO DE INVERSION COLECTIVO `, `FONDO DE INVERSION COTIZADO `, `FONDO INVERSION COTIZADO `, `FONDO DE INVERSION `) antes de tomar los primeros 10 caracteres para `DIC_CODE` (p. ej., `AGROLEASIN`, `CREVANZA`, `FIDUCIAECU`, `MONARCA`), garantizando legibilidad y respetando `VARCHAR(10)`.

---

## 4. Fases de Implantación

### Fase 1 — Nuevo Servicio Centralizado `IssuerAutoSyncService`
**Archivo nuevo:** `backend/app/Services/IssuerAutoSyncService.php`

Responsabilidades y métodos principales:
1. `syncNewIssuersFromShares(): array`
   - Consulta en `inversion.shares` todos los `SHA_ISSUER` distintos donde `SHA_ISSUER_ID IS NULL OR SHA_ISSUER_ID <= 1` (junto con `MAX(SHA_TYPE)` y `MAX(SHA_NOMINAL_VALUE)`).
   - Carga el índice normalizado de `inversion.dictionary` (`REF_ID = 3`).
   - Por cada emisor pendiente:
     - Si ya existe en `dictionary` por nombre normalizado (diferencia solo por espacios o tildes), reutiliza su `DIC_ID`.
     - Si no existe, inserta en `inversion.dictionary` (`REF_ID = 3`, `DIC_VALUE`, `DIC_CODE`, `IS_ACTIVE_YN = 1`, `IS_DELETED_YN = 0`, `CREATION_DATE = NOW()`, `CREATOR = 'AUTO_ETL'`, `LASTKEY_DATE = NOW()`, `LASTKEYER = 'AUTO_ETL'`) y obtiene el nuevo `DIC_ID`.
     - Actualiza `inversion.shares` asignando `SHA_ISSUER_ID = DIC_ID` donde `(SHA_ISSUER_ID IS NULL OR SHA_ISSUER_ID <= 1) AND SHA_ISSUER = ?`.
     - Inserta con `INSERT IGNORE` en `sipro_desa.catalogo_valor` (`id_catalogo_valor = DIC_ID`, `id_catalogo = 3`, `codigo = DIC_CODE`, `nombre = DIC_VALUE`, `descripcion = DIC_VALUE`, `orden_visual = 1`, `activo = 1`).
     - Sincroniza `sipro_desa.emisor` y `sipro_desa.map_emisor_legacy` (ver método siguiente).
2. `syncUnmappedDictionaryIssuers(): array`
   - Detecta cualquier registro de `inversion.dictionary` (`REF_ID = 3`, `IS_DELETED_YN = 0`) que no exista en `sipro_desa.map_emisor_legacy`.
   - Busca primero coincidencia normalizada en `sipro_desa.emisor` (para no duplicar emisores que ya existan por renta fija).
   - Si no existe, inserta en `sipro_desa.emisor` (`nombre`, `sigla`, `valor_nominal`, `id_tipo_emisor`, `activo = 1`).
   - Inserta el enlace en `sipro_desa.map_emisor_legacy (id_emisor_legacy = DIC_ID, id_emisor = id_emisor)`.
   - Garantiza también la existencia en `sipro_desa.catalogo_valor` (`id_catalogo = 3`).
3. `syncRvEmisorClasesLinks(array $issuers): int`
   - Para los emisores recién sincronizados (o cualquier fila en `inversion.rv_emisor_clases` con `issuer_id IS NULL` o `id_emisor_sipro IS NULL`), intenta enlazar automáticamente `issuer_id = DIC_ID` e `id_emisor_sipro = id_emisor` cuando el nombre normalizado de `emisor_canonico` coincida exactamente (o tras normalizar `COLECTIVO` / `COTIZADO` y tildes).
4. Retorna un arreglo estructurado:
   ```php
   [
       'nuevos_dictionary' => [...],
       'shares_actualizados' => int,
       'nuevos_emisor_sipro' => [...],
       'mapeos_creados' => int,
       'rv_clases_enlazadas' => int,
   ]
   ```

---

### Fase 2 — Integración en `SharesImportService`
**Archivo a modificar:** [SharesImportService.php](file:///c:/PROYECTOS/SIPRO_07/backend/app/Services/SharesImportService.php)

Cambios puntuales:
1. Inyectar `IssuerAutoSyncService` en el constructor de `SharesImportService`.
2. En el script Python embebido (`ensurePythonScriptExists()`):
   - Mejorar el `UPDATE` de homologación contra `dictionary` usando `UPPER(TRIM(A.SHA_ISSUER)) = UPPER(TRIM(D.DIC_VALUE))` y `D.REF_ID = 3` (evita fallos por espacios finales como `'MANTA 2 '`).
3. En `importFromExcel()`:
   - **Justo antes** de llamar a `$this->rebuildSharesLastdate()`, invocar:
     ```php
     $syncResult = $this->issuerAutoSyncService->syncAll();
     ```
   - Si se auto-registraron emisores nuevos, escribir un `Log::info('Auto-registro de emisores nuevos desde shares', $syncResult)`.
   - Incluir `emisores_nuevos` en la respuesta JSON (`detalles` y mensaje resumen) para trazabilidad desde el frontend de descarga BVQ.
4. En `rebuildSharesLastdate()`:
   - Mantener el fallback únicamente como último recurso, pero con `SP_ACTUALIZAR_SHARES_LAST_DATE` ya corregido dejará de dispararse.

---

### Fase 3 — Blindaje Defensivo de `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE`
**Objeto BD a modificar:** Procedimiento almacenado `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE`

Mejoras clave al SP:
1. **Agrupación estricta por `SHA_ISSUER_ID`:**
   - En `temp_top2_fechas`, agrupar por `(SHA_ISSUER_ID, SHA_DATE)` (sin incluir `SHA_ISSUER` en el `GROUP BY`), evitando que dos grafías distintas del mismo ID generen `orden = 1` y `orden = 2` en la misma fecha o dupliquen la `PRIMARY KEY`.
   - En el `INSERT INTO shares_lastdate`, agrupar `u` únicamente por `(s.SHA_ISSUER_ID, tf.sha_date)` usando `MAX(s.SHA_ISSUER)` para el nombre del emisor.
2. **Filtro de seguridad:**
   - Agregar `AND SHA_ISSUER_ID IS NOT NULL AND SHA_ISSUER_ID > 1` (igual que ya lo hace `sipro_desa.SP_ACCION_ULTIMO_PRECIO_REFRESH`) como segunda línea de defensa en caso de inserciones manuales directas en `shares`.
3. **Actualización atómica (sin riesgo de tabla vacía):**
   - Reemplazar `TRUNCATE TABLE shares_lastdate;` por `START TRANSACTION; DELETE FROM shares_lastdate; INSERT INTO shares_lastdate ...; COMMIT;` con un `DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;` para que, si ocurriera cualquier fallo inesperado, se haga `ROLLBACK` y se conserven intactos los datos anteriores en lugar de quedar la tabla en `0` registros.

*(Se guardará copia del SQL del SP anterior y del SP corregido en `backend/database/sql/` o en una migración reproducible para control de versiones.)*

---

### Fase 4 — Visibilidad Opcional en Frontend (Descarga BVQ)
**Archivo a revisar:** [bvq-downloader.component.ts](file:///c:/PROYECTOS/SIPRO_07/frontend/src/app/modules/bvq-downloader/bvq-downloader.component.ts)

- Si `importacion_acciones.emisores_nuevos` contiene elementos al ejecutar el Paso 2 de descarga/importación, agregar una línea informativa en el log de ejecución del paso (por ejemplo: `"Emisores nuevos auto-registrados: FONDO X (ID 1003)"`), manteniendo la estética verde esmeralda existente sin saturar la interfaz.

---

### Fase 5 — Regularización de Datos Actuales y Reconstrucción
Una vez implementadas las Fases 1 a 3, ejecutar la regularización única (idempotente):
1. Limpiar espacios finales en `inversion.dictionary.DIC_VALUE` donde corresponda (verificar antes de tocar `201` `'FONDO DE INV COLEC ROSADO MANTA 2 '` para asegurar que `shares` coincida).
2. Ejecutar `IssuerAutoSyncService::syncAll()` para:
   - Auto-registrar los **4 fondos actuales** con `SHA_ISSUER_ID = 1` (`AGROLEASING`, `CREVANZA`, `FIDUCIAECUINDEX`, `MONARCA`) en `inversion.dictionary`, actualizar sus 37 filas en `inversion.shares`, darlos de alta en `sipro_desa.catalogo_valor`, `sipro_desa.emisor`, `sipro_desa.map_emisor_legacy` y enlazar `inversion.rv_emisor_clases`.
   - Completar el mapeo en `sipro_desa.emisor` / `map_emisor_legacy` / `catalogo_valor` para los **5 emisores** pendientes (`DIC_ID`: `201, 202, 1000, 1001, 1002`).
3. Ejecutar la secuencia completa de SPs (`StoredProcedureService::executeAllProcedures()`), validando que los **6 SPs terminen con `success: true`** (`0` fallidos), incluyendo:
   - `inversion.SP_ACTUALIZAR_SHARES_LAST_DATE`
   - `sipro_desa.SP_ACCION_ULTIMO_PRECIO_REFRESH`
4. Limpiar caché de Laravel (`Cache::flush()`).

---

## 5. Nota Adicional (Alcance Opcional — `dividendos_his`)

Durante la inspección se detectaron **13 registros** en `inversion.dividendos_his` con `emisor_id = 1` correspondientes a `ALICOSTA BK HOLDING S.A.`.  
Esto **no** afecta la pantalla de Cierres de Acciones ni a `shares_lastdate`, por lo que se mantiene fuera de este cambio salvo que indiques que también deseas extender `IssuerAutoSyncService` al importador de dividendos ([DividendsImportService.php](file:///c:/PROYECTOS/SIPRO_07/backend/app/Services/DividendsImportService.php)).

---

## 6. Plan de Verificación y Pruebas

Al finalizar la implantación se validarán los siguientes criterios de aceptación:

| # | Verificación | Resultado esperado |
|---|---|---|
| 1 | `SELECT COUNT(*) FROM inversion.shares WHERE SHA_ISSUER_ID <= 1 OR SHA_ISSUER_ID IS NULL` | `0` |
| 2 | `SELECT COUNT(*) FROM inversion.dictionary d LEFT JOIN sipro_desa.map_emisor_legacy m ON m.id_emisor_legacy = d.DIC_ID WHERE d.REF_ID = 3 AND d.IS_DELETED_YN = 0 AND m.id_emisor_legacy IS NULL` | `0` |
| 3 | Ejecución de `CALL inversion.SP_ACTUALIZAR_SHARES_LAST_DATE()` | Éxito (`0` errores) |
| 4 | `SELECT COUNT(*), MAX(MAX_DATE) FROM inversion.shares_lastdate` | `> 0` registros (~60+ emisores) con `MAX_DATE = 2026-12-21` |
| 5 | Endpoint `GET /api/reportes/acciones-ultimo-cierre` | `HTTP 200`, `exito: true`, arreglo `datos` completo con emisores y variaciones diarias |
| 6 | Prueba de idempotencia (ejecutar `syncAll()` 2 veces consecutivas) | La 2.ª ejecución reporta `0` creados y `0` duplicados |
| 7 | Prueba de simulación de emisor nuevo ficticio (en transacción con rollback) | Crea `dictionary`, actualiza `shares`, crea `catalogo_valor`, `emisor` y `map_emisor_legacy` sin errores |
| 8 | Validación Angular (`ngc --noEmit`) si se ajusta el log en `bvq-downloader` | `0` errores de compilación |

---

## 7. Riesgos y Mitigaciones

| Riesgo | Mitigación |
|---|---|
| Un emisor nuevo de renta variable ya existía en `sipro_desa.emisor` (por renta fija) con ligera variación de nombre (ej. `"BANCO PICHINCHA"` vs `"BANCO PICHINCHA C.A."`). | Se realiza match normalizado exacto primero y, si no coincide, se crea con el nombre exacto de BVQ y se registra en el log de auto-creación para fácil revisión. |
| Diferencia de colación entre `inversion.dictionary` (`latin1_swedish_ci`) y `sipro_desa.emisor` (`utf8mb4_unicode_ci`). | La comparación normalizada se hace en PHP (`UTF-8`) antes de emitir `INSERT`/`UPDATE`, evitando errores de `Illegal mix of collations`. |
| Posible fallo inesperado futuro en `SP_ACTUALIZAR_SHARES_LAST_DATE`. | El SP usará transacción `DELETE` + `INSERT` con `ROLLBACK` automático en caso de excepción, garantizando que `shares_lastdate` nunca quede vacía. |

---

*Estado: **Implantado y verificado** (2026-12-21).*
