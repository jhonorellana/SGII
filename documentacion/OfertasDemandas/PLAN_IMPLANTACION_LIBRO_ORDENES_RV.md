# Plan de Implantación: Módulo de Libro de Órdenes de Renta Variable (Ofertas y Demandas BVQ/BVG)

**Fecha:** 2026-12-12  
**Proyecto:** SIPRO (`sipro_desa` + `inversion`)  
**Ubicación del plan:** `C:\PROYECTOS\SIPRO_07\documentacion\OfertasDemandas\PLAN_IMPLANTACION_LIBRO_ORDENES_RV.md`

---

## 1. Resumen Ejecutivo y Objetivo

Incorporar en **SIPRO** (almacenando el historial de mercado en la base de datos **`inversion`**) un motor ETL idempotente y un módulo analítico de **Libro de Órdenes de Renta Variable (Ofertas y Demandas)** que consolide:

1. **Histórico de 2 años (`02/12/2024` – `22/11/2026`):** `493` archivos `ofertas-y-demandas_YYYY_MM_DD.xls` ya disponibles en `C:\Users\super\DATOS\004. DatosBVQ` (cubre **dos temporadas completas de dividendos: 2025 y 2026**).
2. **Capturas diarias confiables al cierre (`23/11/2026` en adelante):** archivos `RentaVariableDemandas_YYYY_MM_DD_HH_MM_SS.xlsx` y `RentaVariableOfertas_YYYY_MM_DD_HH_MM_SS.xlsx` generados por el agente local calendarizado a las **`15:30`**.
3. **Enriquecimiento condicional diario:** cruce automatizado y protegido por compuerta de calidad con `ofertas-y-demandas_YYYY_MM_DD.xls` para incorporar **lote mínimo de compra (`Mínimo`)**, **liquidez (`Lq`)** y confirmación exacta de **`codigo_seb`**, sin depender nunca de la confiabilidad de la generación de archivos de la BVQ.

---

## 2. Hallazgos Técnicos Previos (Evidencia de los Archivos Reales)

El diseño de este plan responde directamente a **4 hallazgos críticos** verificados sobre los archivos reales en disco:

### 2.1. Falta de confiabilidad intermitente de `ofertas-y-demandas.xls`
En la auditoría del `23/11/2026` al `11/12/2026` (`15` días hábiles), el boletín oficial de la BVQ **no se regeneró en 2 días (`13%`)**:
* `ofertas-y-demandas_2026_11_26.xls` repite íntegramente el cierre del **`2026-11-25`** (`429,568 bytes`, `69` filas).
* `ofertas-y-demandas_2026_12_11.xls` repite íntegramente el cierre del **`2026-12-10`** (`429,056 bytes`, `54` filas).

En contraste, el agente local `15:30` (`RentaVariableDemandas/Ofertas.xlsx`) registró datos frescos los **15 de 15 días (`100%`)**.

### 2.2. Cambio de estructura de columnas entre `2024–2025` y `2026` en `ofertas-y-demandas.xls`
Al inspeccionar muestras de `2024_12_02`, `2025_12_12` y `2026_12_11` se detectó un cambio real de columnas:
* **Formato 2024–2025:**
  * Fecha interna en Fila 6, columna `3` (`R6[3]`).
  * Encabezados (`R13`): `FV (3) | Número Dem (7) | Precio Dem (9) | Precio Of (14) | Mínimo (15) | Número Of (16) | Fr (17)`. *(Sin columna `Lq`, y **`Mínimo` aparece ANTES que `Número`**).*
* **Formato 2026:**
  * Fecha interna en Fila 6, columna `4` (`R6[4]`).
  * Encabezados (`R13`): `Lq (3) | FV (4) | Número Dem (8) | Precio Dem (10) | Precio Of (15) | Número Of (16) | Mínimo (19)`. *(Con columna `Lq`, y **`Número` aparece ANTES que `Mínimo`**).*

**Regla de diseño obligatoria:** el parser **no usará índices fijos**; detectará dinámicamente las posiciones de `DEMANDAS`, `OFERTAS`, `Lq`, `FV`, `Número`, `Precio` y `Mínimo` leyendo las filas de encabezado de cada archivo y localizará la fecha interna escaneando el primer serial numérico válido en las filas `5–7`.

### 2.3. Nombres truncados y alias inconsistentes en `RentaVariableDemandas/Ofertas.xlsx`
Los `.xlsx` del agente contienen 5 columnas uniformes (`Emisor`, `Monto` = cantidad de acciones, `Precio`, `Condición`, `Procedencia` `Q`/`G`), pero **no traen `codigo_seb`** y usan nombres distintos entre Demandas y Ofertas para el mismo emisor (ej. `BANCO DE LA PRODUCCIÓN S.A. PR` vs `PRODUBANCO S.A.`, `BANCO GUAYAQUIL S.A.` vs `BANCO  GUAYAQUIL .S.A`, `SOCIEDAD AGRÍCOLA E INDUSTRIAL` vs `SOC.AGRICOLA IND.SAN CARLOS`).

### 2.4. Acciones Ordinarias vs Preferidas (CONCLINA y Cervecería Nacional)
Según `inversion.maximos_minimos_acciones` y `inversion.shares`:
* **`CONCLINA`** posee **3 códigos SEB oficiales**:
  * **`CNA`**: Ordinaria, nominal `\$1.00` (cierre `\$4.50`).
  * **`CON`**: Preferida Serie A, nominal **`\$2,500.00`** (cierre **`\$3,826.00`**).
  * **`COC`**: Preferida Serie B, nominal `\$1.00` (cierre `\$4.75`).
* **`CERVECERÍA NACIONAL`** posee **2 códigos SEB oficiales**: **`CNC`** (Ordinaria, `\$1.00`) y **`CNP`** (Preferida, `\$1.00`).

**Regla de diseño obligatoria:** la clave canónica de todo el módulo será **`codigo_seb`** (nivel título/clase), reservando `issuer_id` / `id_emisor` únicamente para identificar a la empresa. En el agente `15:30`, los emisores con escalas de nominal distintas (`CONCLINA`) se clasifican determinísticamente por rango de precio (`precio >= \$500` → `CON`; `precio < \$500` → `CNA`), y cuando el boletín `ofertas-y-demandas.xls` pasa la compuerta de calidad, confirma el `codigo_seb` exacto de las series de igual nominal.

---

## 3. Arquitectura de Fuentes y Compuerta de Calidad (Quality Gate)

```mermaid
flowchart TD
    A["RentaVariableDemandas + Ofertas .xlsx (Agente 15:30)"] -->|"Fuente Primaria (desde 2026-11-23)"| B["rv_libro_ordenes (BD inversion)"]
    C["rv_emisor_clases + rv_emisor_alias"] -->|"Resuelve codigo_seb / separa CNA vs CON"| B
    D["ofertas-y-demandas_YYYY_MM_DD.xls"] --> E{"Compuerta de Calidad"}
    E -->|"fecha_interna != fecha_carpeta o SHA-256 repetido o rv_rows == 0"| F["Registrado como STALE_REPETIDO / INVALIDO en rv_boletin_auditoria"]
    E -->|"VALIDO (fecha_interna == T y hash nuevo)"| G{"¿Existe AGENTE_1530 para fecha T?"}
    G -->|"No (Histórico Dic 2024 - Nov 2026)"| H["Inserta posturas como fuente = BOLETIN_OYD"]
    G -->|"Sí (Día con Agente 15:30)"| I["Enriquece posturas existentes (lote_minimo, liquidez_bvq, confirma codigo_seb)"]
    H --> B
    I --> B
```

### Reglas estrictas de precedencia
1. **A partir del `23/11/2026` (días con Agente `15:30`):** el agente manda siempre sobre precios, cantidades y procedencia (`Q`/`G`). El boletín `ofertas-y-demandas.xls` **nunca sobrescribe ni elimina** posturas del agente; únicamente las enriquece si supera las 3 validaciones de la compuerta.
2. **Histórico previo (`02/12/2024` – `22/11/2026`):** se cargan exclusivamente los boletines `ofertas-y-demandas.xls` que superen la compuerta de calidad (`fecha_interna == fecha_carpeta` o primera aparición única de esa `fecha_interna` con hash SHA-256 distinto). Así, los días históricos en que la BVQ repitió el archivo se filtran automáticamente y no generan días duplicados artificiales.
3. **Idempotencia total:** re-ejecutar el cargador sobre una misma fecha o rango nunca duplica filas; reemplaza limpiamente el snapshot de esa fecha según su jerarquía de fuente.

---

## 4. Diseño de Base de Datos (Conexión `mysql_inversion` → BD `inversion`)

Se crearán **4 tablas** y **1 vista agregada** en la base de datos **`inversion`** (junto a `shares`, `maximos_minimos_acciones` y `dividendos_his`), manteniendo `sipro_desa` exclusivamente para datos transaccionales/contables del portafolio.

### 4.1. Tabla `rv_emisor_clases` (Catálogo maestro por `codigo_seb`)
```sql
CREATE TABLE `rv_emisor_clases` (
  `codigo_seb` VARCHAR(15) NOT NULL,
  `issuer_id` INT(11) NULL COMMENT 'ID de emisor en inversion.shares (SHA_ISSUER_ID)',
  `id_emisor_sipro` INT(11) NULL COMMENT 'Mapeo a sipro_desa.emisor (vía map_emisor_legacy)',
  `emisor_canonico` VARCHAR(120) NOT NULL,
  `tipo_valor` ENUM('ACCIONES','ACCIONES_PREFERIDAS','CERTIFICADOS_APORTACION','CUOTAS_PARTICIPACION','VTP','OTRO') NOT NULL DEFAULT 'ACCIONES',
  `clase_etiqueta` VARCHAR(60) NULL COMMENT 'Ej: Ordinaria, Preferida Serie A, Preferida Serie B',
  `valor_nominal` DECIMAL(18,4) NULL,
  `precio_min_ref` DECIMAL(18,4) NULL COMMENT 'Umbral inferior para desambiguación por precio',
  `precio_max_ref` DECIMAL(18,4) NULL COMMENT 'Umbral superior para desambiguación por precio',
  `es_clase_principal` TINYINT(1) NOT NULL DEFAULT 1,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`codigo_seb`),
  KEY `idx_issuer_id` (`issuer_id`),
  KEY `idx_emisor_sipro` (`id_emisor_sipro`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 4.2. Tabla `rv_emisor_alias` (Normalización de nombres crudos/truncados)
```sql
CREATE TABLE `rv_emisor_alias` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `emisor_raw_norm` VARCHAR(120) NOT NULL COMMENT 'Texto normalizado (mayúsculas, sin tildes/espacios extra)',
  `emisor_raw_ejemplo` VARCHAR(120) NOT NULL,
  `codigo_seb` VARCHAR(15) NOT NULL,
  `usa_rango_precio` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 para emisores multi-nominal como CONCLINA',
  `precio_min` DECIMAL(18,4) NULL,
  `precio_max` DECIMAL(18,4) NULL,
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_alias_rango` (`emisor_raw_norm`, `codigo_seb`),
  KEY `idx_alias_norm` (`emisor_raw_norm`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
*Ejemplo para CONCLINA:*
* `CONJUNTO CLINICO NACIONAL CONC` (`usa_rango_precio = 1`, `precio_min = 0`, `precio_max = 499.99`) → **`CNA`**
* `CONJUNTO CLINICO NACIONAL CONC` (`usa_rango_precio = 1`, `precio_min = 500`, `precio_max = 999999`) → **`CON`**
* `BANCO DE LA PRODUCCION SA PR` → **`PRE`** | `PRODUBANCO SA` → **`PRE`**
* `BANCO GUAYAQUIL SA` → **`GYL`** | `BANCO GUAYAQUIL SA` (normalizando `BANCO  GUAYAQUIL .S.A`) → **`GYL`**

### 4.3. Tabla `rv_libro_ordenes` (Libro diario de posturas)
```sql
CREATE TABLE `rv_libro_ordenes` (
  `id` BIGINT(20) NOT NULL AUTO_INCREMENT,
  `fecha` DATE NOT NULL,
  `hora_captura` TIME NULL COMMENT 'Ej: 15:30:08 del agente local',
  `tipo` ENUM('DEMANDA','OFERTA') NOT NULL,
  `codigo_seb` VARCHAR(15) NULL,
  `issuer_id` INT(11) NULL,
  `tipo_valor` ENUM('ACCIONES','ACCIONES_PREFERIDAS','CERTIFICADOS_APORTACION','CUOTAS_PARTICIPACION','VTP','OTRO') NOT NULL DEFAULT 'ACCIONES',
  `emisor_raw` VARCHAR(120) NOT NULL,
  `cantidad` DECIMAL(18,4) NOT NULL COMMENT 'Número de acciones/títulos (columna Monto/Número)',
  `precio` DECIMAL(18,6) NOT NULL,
  `volumen_usd` DECIMAL(18,2) NOT NULL COMMENT 'cantidad * precio',
  `lote_minimo` DECIMAL(18,4) NULL COMMENT 'Solo Ofertas, enriquecido desde boletín OYD válido',
  `condicion` VARCHAR(20) NULL DEFAULT 'T + 3',
  `liquidez_bvq` VARCHAR(5) NULL COMMENT 'L / NL desde boletín OYD',
  `procedencia` CHAR(1) NULL COMMENT 'Q (Quito) / G (Guayaquil) desde agente 15:30',
  `fuente` ENUM('AGENTE_1530','BOLETIN_OYD') NOT NULL,
  `clase_origen` ENUM('EXACTA_BOLETIN','EXACTA_RANGO','INFERIDA','SIN_MAPEAR') NOT NULL DEFAULT 'EXACTA_BOLETIN',
  `enriquecido_boletin` TINYINT(1) NOT NULL DEFAULT 0,
  `archivo_origen` VARCHAR(180) NOT NULL,
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fecha_seb_tipo` (`fecha`, `codigo_seb`, `tipo`),
  KEY `idx_seb_fecha` (`codigo_seb`, `fecha`),
  KEY `idx_issuer_fecha` (`issuer_id`, `fecha`),
  KEY `idx_fecha_fuente` (`fecha`, `fuente`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 4.4. Tabla `rv_boletin_auditoria` (Control de calidad y confiabilidad BVQ)
```sql
CREATE TABLE `rv_boletin_auditoria` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `fecha_carpeta` DATE NOT NULL,
  `fecha_interna` DATE NULL,
  `archivo` VARCHAR(180) NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `formato_detectado` VARCHAR(20) NULL COMMENT 'OYD_2024_2025 | OYD_2026',
  `estado` ENUM('VALIDO_CARGADO','VALIDO_ENRIQUECIDO','STALE_FECHA','STALE_HASH','INVALIDO') NOT NULL,
  `filas_rv` INT(11) NOT NULL DEFAULT 0,
  `ordenes_agente` INT(11) NOT NULL DEFAULT 0,
  `ordenes_cruzadas` INT(11) NOT NULL DEFAULT 0,
  `observacion` VARCHAR(255) NULL,
  `procesado_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fecha_carpeta` (`fecha_carpeta`),
  KEY `idx_sha256` (`sha256`),
  KEY `idx_estado` (`estado`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 4.5. Vista agregada `vw_rv_libro_resumen_diario`
Agrupa `rv_libro_ordenes` por `(fecha, codigo_seb)` para consultas analíticas instantáneas:
* `best_bid` (`MAX(precio)` en `DEMANDA`), `best_ask` (`MIN(precio)` en `OFERTA`)
* `spread_usd` (`best_ask - best_bid`), `spread_pct` (`((best_ask - best_bid) / best_bid) * 100`)
* `vol_bid_usd`, `vol_ask_usd`, `qty_bid`, `qty_ask`, `num_ordenes_bid`, `num_ordenes_ask`
* `obi_pct` (*Order Book Imbalance*): `ROUND((vol_bid_usd / NULLIF(vol_bid_usd + vol_ask_usd, 0)) * 100, 2)` (`100%` = demanda pura, `0%` = oferta pura, `50%` = equilibrado)
* `lote_minimo_best_ask` (lote mínimo requerido en el mejor precio de venta)
* `fuente`, `enriquecido_boletin`

---

## 5. Cambios en Backend (Laravel + Node.js Helper)

Se replica exactamente la arquitectura probada de `MaximosMinimosEtlService` y `MaximosMinimosAnalyticsService`.

### 5.1. Helper de parseo Node.js (unificado para `.xlsx` y `.xls`)
* **Archivo nuevo:** `backend/app/Services/import_libro_ordenes_helper.cjs`
* **Modos de operación:**
  * `--mode agente --demandas "<path>" --ofertas "<path>"`: lee los `.xlsx` de las `15:30`, extrae timestamp del nombre del archivo, normaliza números y devuelve JSON limpio.
  * `--mode boletin --file "<path>"`: lee `ofertas-y-demandas_YYYY_MM_DD.xls` con **detección dinámica de encabezados** (soporta formato `2024–2025` y `2026`), extrae `fecha_interna` de filas `5–7`, calcula `sha256`, recorre todas las subsecciones de `RENTA VARIABLE` (`ACCIONES`, `ACCIONES PREFERIDAS`, `CERTIFICADOS DE APORTACIÓN`, `CUOTAS DE PARTICIPACIÓN`, `VALORES TITULARIZADOS DE PARTICIPACIÓN`) hasta encontrar `RENTA FIJA`, propagando el emisor/código SEB en las filas de continuación.

### 5.2. Servicio ETL idempotente
* **Archivo nuevo:** `backend/app/Services/LibroOrdenesEtlService.php`
* **Métodos clave:**
  * `seedCatalogoClasesDesdeDb()`: puebla/actualiza `rv_emisor_clases` desde `maximos_minimos_acciones` + `sipro_desa.map_emisor_legacy` + `rv_emisor_alias` iniciales (incluyendo las reglas de `CONCLINA` `CNA`/`CON`, `PRODUBANCO` `PRE`, `BANCO GUAYAQUIL` `GYL`, `BANCO DEL AUSTRO` `AST`, `CERVECERIA NACIONAL` `CNC`/`CNP`, etc.).
  * `importDate(string $fecha)`: busca en `C:\Users\super\DATOS\004. DatosBVQ\{YYYY}_{MM}\{YYYY}_{MM}_{DD}\001_InformacionContinua\`:
    1. Si existen `RentaVariableDemandas_*.xlsx` y/o `RentaVariableOfertas_*.xlsx`, carga el snapshot del agente (`fuente = 'AGENTE_1530'`). Si hubiera múltiples capturas en un día, toma la más cercana/posterior a `15:30`.
    2. Si existe `ofertas-y-demandas_*.xls`, ejecuta el **Quality Gate** (fecha interna vs fecha carpeta + SHA-256 vs último boletín válido + `filas_rv > 0`), registra el resultado en `rv_boletin_auditoria` y:
       * Si el día tiene `AGENTE_1530` y el boletín es `VALIDO`: **enriquece** las filas del agente (`lote_minimo`, `liquidez_bvq`, `enriquecido_boletin = 1`, confirmación de `codigo_seb`).
       * Si el día **no** tiene `AGENTE_1530` (histórico `Dic 2024 – Nov 2026`) y el boletín es `VALIDO`: inserta las filas con `fuente = 'BOLETIN_OYD'` y auto-registra cualquier nuevo `codigo_seb` descubierto en `rv_emisor_clases`.
  * `importAllFromDisk(?string $desde = null, ?string $hasta = null)`: recorre cronológicamente todas las carpetas `YYYY_MM\YYYY_MM_DD` (`2024-12-02` al `2026-12-11`), permitiendo carga inicial completa en una sola ejecución (~493 días + 15 días de agente).
  * `getStatus()`: devuelve última fecha cargada, total de órdenes, días de agente vs boletín, alertas de alias sin mapear y resumen de confiabilidad BVQ (`%` de boletines válidos vs `STALE`).

### 5.3. Comando Artisan
* **Archivo nuevo:** `backend/app/Console/Commands/ImportLibroOrdenesCommand.php`
* Uso:
  * `php artisan bvq:import-libro-ordenes` *(importa fecha actual o última disponible)*
  * `php artisan bvq:import-libro-ordenes --fecha=2026-12-11`
  * `php artisan bvq:import-libro-ordenes --desde=2024-12-02 --hasta=2026-12-11` *(carga histórica completa de 2 años)*
  * `php artisan bvq:import-libro-ordenes --pendientes` *(solo días nuevos desde la última fecha cargada)*

### 5.4. Servicio de Analítica y Controlador API
* **Archivos nuevos:**
  * `backend/app/Services/LibroOrdenesAnalyticsService.php`
  * `backend/app/Http/Controllers/API/LibroOrdenesController.php`
* **Endpoints en `backend/routes/api.php`:**
  * `GET /api/renta-variable/libro-ordenes/resumen` *(KPIs + tabla del último día o fecha seleccionada, cruzada con `inversion.shares` último precio, `maximos_minimos_acciones` bandas ±10% y `sipro_desa.vw_accion_posicion` para marcar "En Mi Portafolio")*
  * `GET /api/renta-variable/libro-ordenes/profundidad/{codigoSeb}` *(todas las posturas Bid y Ask del día con procedencia `Q`/`G` y lote mínimo + metadatos de la clase)*
  * `GET /api/renta-variable/libro-ordenes/historico/{codigoSeb}` *(serie temporal configurable `30d / 90d / 180d / 1A / 2A`: `best_bid`, `best_ask`, `spread_pct`, `vol_bid_usd`, `vol_ask_usd`, `obi_pct`, superpuesta con los cruces reales de `inversion.shares` filtrados por clase/nominal)*
  * `GET /api/renta-variable/libro-ordenes/estacionalidad/{codigoSeb}` *(comparativa interanual `2025` vs `2026` de presión OBI y demanda mensual alrededor de temporada de dividendos)*
  * `GET /api/renta-variable/libro-ordenes/auditoria` *(historial de `rv_boletin_auditoria` y alias sin mapear)*
  * `POST /api/renta-variable/libro-ordenes/sync` *(sincronización incremental de días pendientes o fecha específica desde la UI)*
  * `POST /api/renta-variable/libro-ordenes/alias` *(guardar mapeo manual si aparece un emisor nuevo en el agente)*

### 5.5. Mejora transversal de consistencia por clase de acción (Opcional en Fase 4)
* Revisar y proteger `SharesImportService::rebuildSharesLastdate()` (`inversion.shares_lastdate`) para no promediar `ACCIONES` (`\$1`) con `ACCIONES PREFERIDAS` (`\$2,500`) cuando comparten `SHA_ISSUER_ID = 31` (`CONCLINA`), filtrando o diferenciando por `(SHA_ISSUER_ID, SHA_TYPE, SHA_NOMINAL_VALUE)`.

---

## 6. Cambios en Frontend (Angular — Estándar Visual SIPRO Esmeralda)

### 6.1. Nuevo servicio y componente de Libro de Órdenes
* **Archivos nuevos:**
  * `frontend/src/app/core/libro-ordenes.service.ts`
  * `frontend/src/app/modules/renta-variable/libro-ordenes/libro-ordenes.component.ts`
  * `frontend/src/app/modules/renta-variable/libro-ordenes/libro-ordenes.component.html`
  * `frontend/src/app/modules/renta-variable/libro-ordenes/libro-ordenes.component.css`
* **Ruta en `app.routes.ts` y menú lateral (sección Renta Variable):**
  * `/renta-variable/libro-ordenes` → **"Libro de Órdenes (Ofertas y Demandas)"** (ubicado junto a `Canal Bursátil` y `Radar de Oportunidades`).

### 6.2. Diseño de la Pantalla (3 Pestañas con paleta verde esmeralda SIPRO, sin celestes)
1. **Cabecera + Fila de 4 KPIs:**
   * Selector de fecha (por defecto último día cargado) + badge de fuente (`Agente 15:30` / `Agente + Boletín` / `Boletín OYD`) + botón **"Sincronizar Pendientes"**.
   * KPI 1: **Volumen Total Demanda (USD)** (`#` órdenes).
   * KPI 2: **Volumen Total Oferta (USD)** (`#` órdenes).
   * KPI 3: **Presión Neta del Mercado (OBI %)** con barra bidireccional verde/rojo.
   * KPI 4: **Emisores Activos en Libro** (y cuántos pertenecen a **Mi Portafolio**).
2. **Pestaña 1 — Mercado al Cierre y Presión Compradora/Vendedora:**
   * Filtros rápidos: `Solo Mi Portafolio` (toggle), `Tipo de Valor` (`Acciones`, `Acciones Preferidas`, `Certificados de Aportación`, `VTP`), `Señal` (`Demanda Pura / Presión Alcista`, `Pared Vendedora`, `Spread Estrecho < 3%`, `Cruce Inminente Bid ≥ Ask`), buscador por emisor/SEB.
   * Tabla interactiva (`p-table`) por **`codigo_seb`** con: Emisor + badge de clase (`CNA`, `CON Pref. A`, `PRE`…), Último Cierre (`shares`), `Best Bid`, `Best Ask`, `Spread %`, `Vol. Demanda USD`, `Vol. Oferta USD`, barra visual **Presión OBI**, `Lote Mín. Ask` y etiqueta de **Señal Táctica** (ej. *"Bid > Cierre"*, *"Solo Demanda"*, *"Pared Oferta 40×"*).
   * Clic en cualquier fila abre la vista de detalle (Pestaña 2 o modal lateral).
3. **Pestaña 2 — Profundidad de Libro e Histórico 2 Años (`2024–2026`):**
   * **Escalera visual (Order Book Depth):** tabla lado a lado **Demandas (verde)** vs **Ofertas (rojo)** ordenadas de mejor a peor precio, con barras de profundidad proporcionales al volumen USD, badge de procedencia (`Q`/`G`) y columna `Mínimo` cuando está disponible.
   * **Gráfico Histórico de Precios vs Libro (`30D / 90D / 6M / 1A / 2A`):** línea de `Best Bid`, línea de `Best Ask` (área sombreada del spread) + puntos del **precio real negociado (`inversion.shares`)**.
   * **Gráfico de Evolución de Presión (`OBI %`) y Volúmenes USD:** incluye vista comparativa **2025 vs 2026** para visualizar la estacionalidad previa y posterior a dividendos.
4. **Pestaña 3 — Auditoría de Boletines BVQ y Mapeo de Alias:**
   * Muestra el `%` de confiabilidad histórica de `ofertas-y-demandas.xls`, listado de fechas marcadas como `STALE_FECHA` / `STALE_HASH` (como `26/11/2026` y `11/12/2026`), y una sección de **Alias sin mapear** (si el agente llegara a capturar un emisor nuevo) con botón para asignarle su `codigo_seb` directamente desde la UI.

### 6.3. Integración con `bvq-downloader` (Descargador BVQ)
* Añadir en el módulo `bvq-downloader` la acción/tarjeta de **Sincronización de Libro de Órdenes** junto a los demás ETLs (`Acciones`, `Máximos y Mínimos`, `Vector de Precios`), para mantener el flujo operativo diario en un solo lugar.

---

## 7. Fases de Implantación

| Fase | Entregables | Dependencias |
| :--- | :--- | :--- |
| **Fase 1: Base de Datos y Catálogos (`inversion`)** | Crear `rv_emisor_clases`, `rv_emisor_alias`, `rv_libro_ordenes`, `rv_boletin_auditoria` y vista `vw_rv_libro_resumen_diario`. Poblar catálogo inicial con todos los `codigo_seb` (separando `CNA`/`CON`/`COC` y `CNC`/`CNP`) y los 36 alias actuales del agente. | Ninguna |
| **Fase 2: Parser Node.js + ETL Laravel + Carga Histórica 2 Años** | Implementar `import_libro_ordenes_helper.cjs`, `LibroOrdenesEtlService.php` y comando `bvq:import-libro-ordenes`. Ejecutar carga histórica completa (`02/12/2024` – `11/12/2026`: `493` boletines + `30` archivos agente) y validar auditoría de calidad y alias sin mapear (`0`). | Fase 1 |
| **Fase 3: API Analítica + Pantalla Frontend Libro de Órdenes** | Implementar `LibroOrdenesAnalyticsService`, `LibroOrdenesController`, rutas API, `LibroOrdenesService` (Angular) y `LibroOrdenesComponent` (3 pestañas + gráficos + profundidad + auditoría) e integrarlo al menú de Renta Variable y a `bvq-downloader`. | Fase 2 |
| **Fase 4: Blindaje transversal y enriquecimiento en vistas existentes** | Proteger `shares_lastdate` contra mezcla de `ACCIONES` vs `ACCIONES PREFERIDAS` en `CONCLINA` y mostrar indicador compacto de `Best Bid / Best Ask / Presión OBI` en `Canal Bursátil` y/o `Portafolio de Acciones`. | Fase 3 |

---

## 8. Plan de Verificación y Criterios de Aceptación

1. **Verificación del Parser Multi-Formato (`2024–2025` vs `2026`):**
   * Confirmar sobre `ofertas-y-demandas_2024_12_02.xls` y `2025_12_12.xls` que `lote_minimo` y `cantidad` se extraen en el orden correcto (sin invertirse) y que la fecha interna se lee de `R6[3]`.
   * Confirmar sobre `ofertas-y-demandas_2026_12_10.xls` que se lee `Lq`, `Número` y `Mínimo` en el orden de 2026 y fecha interna de `R6[4]`.
2. **Verificación de la Compuerta de Calidad (Quality Gate):**
   * Confirmar que `ofertas-y-demandas_2026_11_26.xls` y `ofertas-y-demandas_2026_12_11.xls` quedan registrados en `rv_boletin_auditoria` como **`STALE_FECHA` / `STALE_HASH`** y **NO** sobrescriben ni alteran las posturas del `AGENTE_1530` de esos días.
   * Reportar cuántos de los `493` boletines históricos (`2024–2026`) resultaron válidos vs repetidos/inválidos.
3. **Verificación de Separación Ordinarias vs Preferidas (`CONCLINA`):**
   * Verificar que en `rv_libro_ordenes` no existe ninguna fila con `codigo_seb = 'CNA'` y `precio > 50`, ni ninguna fila con `codigo_seb = 'CON'` y `precio < 500`.
   * Confirmar que `vw_rv_libro_resumen_diario` muestra spreads coherentes tanto para `CNA` (`~4.21–4.50`) como para `CON` (`~3,800–3,900`).
4. **Verificación de Idempotencia y Rendimiento:**
   * Ejecutar `php artisan bvq:import-libro-ordenes --fecha=2026-12-11` dos veces consecutivas y verificar exactamente el mismo conteo de registros (cero duplicados).
5. **Verificación Frontend:**
   * Compilar Angular (`ng build --configuration development`) sin errores de TypeScript ni de plantillas.
   * Comprobar visualmente los 3 tabs: filtro `Solo Mi Portafolio` (mostrando `PRE`, `GYL`, `PCD`, `BLD`, `AST`, `SLU`, `CRS`, `BVQ`, `BRI`), escalera de profundidad con `Q`/`G` y `Mínimo`, gráfico de 2 años `2024–2026` y bitácora de auditoría BVQ.
