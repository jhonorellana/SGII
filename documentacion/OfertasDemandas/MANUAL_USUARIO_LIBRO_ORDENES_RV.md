# Manual de Usuario — Libro de Órdenes de Renta Variable (SIPRO)

**Módulo:** Renta Variable → **Libro de Órdenes** (`/renta-variable/libro-ordenes`)  
**Alcance:** Bolsas de Valores de Quito (BVQ) y Guayaquil (BVG)  
**Última actualización:** Diciembre 2026  

---

## 1. ¿Qué es el Libro de Órdenes y para qué sirve?

Cuando compras o vendes acciones en la bolsa ecuatoriana (BVQ / BVG), existen dos fotografías complementarias del mercado:

1. **Lo que YA ocurrió (`Historial de Acciones`):** muestra únicamente las transacciones que efectivamente se cerraron y cruzaron en rueda.
2. **Lo que el mercado QUIERE hacer (`Libro de Órdenes`):** muestra todas las **posturas activas de compra (Demandas)** y **posturas activas de venta (Ofertas)** que quedaron abiertas y sin ejecutarse al cierre de la jornada bursátil (**15:30**).

> **Analogía simple:** Imagina una feria donde nadie ha cerrado aún un trato, pero puedes ver los carteles de todos los participantes:
> - Los **compradores** dicen: *"Estoy dispuesto a pagar hasta $2.10 por acción"*.
> - Los **vendedores** dicen: *"Solo vendo desde $2.14 por acción en adelante"*.
>
> El **Libro de Órdenes** te muestra esos carteles ordenados por precio y monto en dólares. Con esta información puedes anticipar si una acción tiene **presión al alza** (mucho dinero queriendo comprar y poca gente vendiendo) o **presión a la baja** (grandes montos queriendo salir y pocos compradores), y decidir **a qué precio exacto** colocar tu propia orden con tu casa de valores.

### ¿De dónde provienen los datos en SIPRO?
SIPRO combina automáticamente dos fuentes para garantizar máxima confiabilidad:
- **`Agente 15:30`** *(fuente principal desde finales de noviembre 2026)*: captura local ejecutada en tu equipo exactamente al cierre de rueda (`RentaVariableDemandas` / `RentaVariableOfertas`).
- **`Boletín BVQ`** (`ofertas-y-demandas_YYYY_MM_DD.xls`): aporta el histórico de **2 años (2024–2026)** y enriquece las ofertas del agente con el **Lote Mínimo** de venta (solo cuando pasa la auditoría anti-repetidos de SIPRO).

Por eso, en la cabecera verás la etiqueta **`Agente 15:30 + Boletín`** (la combinación óptima) o **`Boletín OYD`** cuando consultes fechas históricas anteriores al agente.

---

## 2. Glosario de Conceptos Clave

Esta sección explica, en lenguaje cotidiano, cada columna e indicador que aparece en el módulo.

### 2.1 Identificación del Título
| Concepto | Qué significa | Ejemplo real |
|---|---|---|
| **SEB** | Código bursátil oficial corto de 3 letras (Sistema Electrónico Bursátil) que identifica de forma única al emisor **y a la clase de acción**. | `PRE` = Produbanco Ordinaria; `CNA` = Conclina Ordinaria ($1); `CON` = Conclina Preferida Serie A ($2,500). |
| **Estrella (`★`)** | Indica que actualmente **tienes acciones de ese emisor en tu portafolio** de SIPRO. | `PRE ★`, `GYL ★`, `BLD ★` |
| **Clase / Tipo** | Etiqueta gris junto al nombre: `Ordinaria`, `Preferida`, `VTP` (Valores Titularizados), `Cert. Aport.` o `Cuotas`. Permite no mezclar precios de acciones ordinarias con preferidas. | `HOLCIM ECUADOR S.A. [Ordinaria]` |

---

### 2.2 Precios y Referencias
| Concepto | Qué significa | Cómo leerlo en pantalla |
|---|---|---|
| **Últ. Cierre** | Precio real de la **última transacción ejecutada** en bolsa y la fecha en que ocurrió. | En `PRE`: `$2.15` (`2026-12-14`). Si la fecha es antigua (ej. `2025-07-08`), indica que la acción casi no se negocia (baja liquidez). |
| **Bandas ±10%** | Límite regulatorio diario de la bolsa: una acción solo puede negociarse dentro de ±10% respecto a su último cierre de referencia. | Si `PRE` cerró en `$2.15`, sus bandas son `$1.935` (piso) y `$2.365` (techo). |
| **Best Bid** *(Mejor Demanda / Compra)* | El precio **más alto** que un comprador está dispuesto a pagar hoy por esa acción. Es la mejor oferta que recibirías si quisieras **vender hoy**. | En `PRE`: `$2.10` con `-2.3%` debajo. El porcentaje indica qué tan arriba (`+`) o abajo (`-`) está el mejor comprador respecto al *Últ. Cierre*. En `HLE`: `$47.00` (`+4.4%` sobre cierre `$45.00`). |
| **Best Ask** *(Mejor Oferta / Venta)* | El precio **más bajo** al que un vendedor está dispuesto a vender hoy. Es el precio que tendrías que pagar si quisieras **comprar hoy de inmediato**. | En `PRE`: `$2.14` con `Mín: 500` debajo. |
| **Lote Mínimo (`Mín:`)** | Cantidad **mínima de acciones** que exige el vendedor del *Best Ask* para aceptarte una compra (si compras menos de ese número, tu orden no cruza con esa postura). | En `PRE`: `$2.14` con `Mín: 500` significa que debes comprar al menos 500 acciones (`$1,070`) para llevarte ese precio. |

> **Regla fácil para no confundir Bid y Ask:**
> - **Bid (Verde)** = **B**uyers (compradores) → *¿Cuánto me pagan si quiero vender?*
> - **Ask (Rojo)** = Vendedores pidiendo precio (*asking price*) → *¿Cuánto me cobran si quiero comprar?*

---

### 2.3 Liquidez, Brecha y Presión del Mercado
| Concepto | Fórmula / Definición | Cómo interpretarlo |
|---|---|---|
| **Spread (%)** | Brecha porcentual entre el mejor comprador y el mejor vendedor: `(Best Ask - Best Bid) / Best Ask × 100`. | **Verde (`≤ 2%`):** mercado muy estrecho y líquido, fácil negociar sin perder mucho en la brecha (ej. `PRE` `1.90%`).<br>**Ámbar (`2% – 10%`):** brecha moderada, conviene negociar con precio límite (ej. `GYL` `4.10%`, `CNC` `5.66%`).<br>**Rojo (`≥ 10%`):** compradores y vendedores muy lejos entre sí; baja probabilidad de cruce inmediato (ej. `HLE` `10.21%`). |
| **Vol. Demanda** | Total de dinero en USD acumulado en **todas** las posturas de compra activas, y cuántas órdenes (`órd.`) lo componen. | En `PRE`: `$18,949` repartidos en `4 órd.` |
| **Vol. Oferta** | Total de dinero en USD acumulado en **todas** las posturas de venta activas, y cuántas órdenes (`órd.`) lo componen. | En `PRE`: `$87,070` repartidos en `2 órd.` |
| **Presión (OBI %)** | *Order Book Imbalance* — porcentaje del volumen total del libro que corresponde a **compradores**: `Vol. Demanda / (Vol. Demanda + Vol. Oferta) × 100`. | **`100%`:** Solo hay compradores (nadie vende).<br>**`70% – 99%`:** Fuerte presión compradora (alcista).<br>**`35% – 65%`:** Mercado equilibrado.<br>**`1% – 25%`:** Fuerte presión vendedora (bajista / techo).<br>**`0%`:** Solo hay vendedores (nadie compra). |
| **Tendencia MM10** | **Media Móvil de 10 días bursátiles** sobre el OBI diario. Suaviza el ruido de un solo día para revelar la tendencia real de las últimas 2 semanas. | Si el OBI de un día cae a `18%`, pero la línea `MM10` sigue subiendo hacia `60%`, significa que fue solo un día puntual y la tendencia de fondo sigue siendo compradora. |

---

### 2.4 Señales Tácticas Automáticas
SIPRO evalúa automáticamente el libro de cada título y le asigna una etiqueta rápida (**Señal Táctica**):

| Señal Táctica | Color | Condición exacta | Qué significa en la práctica |
|---|---|---|---|
| **Cruce Inminente (Bid ≥ Ask)** | Verde | El mejor comprador ofrece igual o más que el mejor vendedor. | Alta probabilidad de ejecución inmediata en la próxima rueda (posiblemente bloqueada hoy solo por lote mínimo o horario). |
| **Solo Demanda ≥ Cierre** | Verde | Hay compradores sin ningún vendedor, y pagan igual o más que el último cierre. | Escasez total de vendedores; si posees la acción, tienes ventaja para vender a buen precio. |
| **Solo Demanda (Sin Oferta)** | Verde | Hay compradores pero ningún vendedor (a un precio bajo el último cierre). | Hay interés de compra, aunque buscando descuento. |
| **Presión Compradora** | Verde | `OBI ≥ 70%` (con ambos lados activos). | El dinero comprador supera ampliamente al vendedor (más de 2.3 a 1). Contexto favorable al alza. |
| **Bid > Último Cierre** | Ámbar | `Best Bid > Último Cierre` sin llegar a desequilibrio extremo. | Al menos un comprador está dispuesto a pagar más que el último precio negociado. |
| **Libro Equilibrado** | Gris | Compras y ventas relativamente balanceadas. | Mercado estable, sin presión extrema en ninguna dirección. |
| **Pared Vendedora** | Rojo | `OBI ≤ 25%` y `Vol. Oferta ≥ $10,000`. | Hay un volumen grande intentando vender frente a poca demanda. Suele actuar como **techo** temporal del precio; si quieres comprar, no suele convenir apurarse ni pagar caro. |
| **Solo Oferta (Sin Demanda)** | Rojo | Hay vendedores pero cero compradores activos. | Nadie está poniendo dinero para comprar hoy; si quieres entrar, tienes margen para ofrecer un precio conservador (sin perseguir el Ask). |

---

## 3. Guía Pantalla por Pantalla (con Ejemplos Reales)

### 3.1 Tab 1 — Mercado al Cierre

![Pantalla principal Mercado al Cierre](./imagenes/01_mercado_al_cierre.jpg)

#### A. Cabecera y Controles Superiores
- **Fecha cierre:** permite elegir el día bursátil a inspeccionar. Al abrir la pantalla siempre carga automáticamente el **último día disponible**.
- **Etiqueta de fuente (`Agente 15:30 + Boletín`):** confirma que los datos del día provienen de tu captura local enriquecida con lotes mínimos del boletín BVQ.
- **Botón `Sincronizar`:** importa inmediatamente cualquier archivo nuevo que haya llegado a `C:\Users\super\DATOS\004. DatosBVQ` sin necesidad de ir a la pantalla de descargas.

#### B. Tarjetas KPI Globales (Fotografía de toda la Bolsa)
En la captura del `2026-12-14`:
1. **Volumen Demanda (Bid): `$204,096`** en `25 posturas de compra` — total de dinero queriendo comprar acciones en todo el mercado.
2. **Volumen Oferta (Ask): `$826,643`** en `34 posturas de venta` — total de dinero intentando vender acciones.
3. **Presión del Mercado (OBI): `19.8% Vendedor`** — como la oferta cuadruplica la demanda (`204k / (204k + 826k) = 19.8%`), el día cerró con predominio vendedor general.
4. **Emisores con Libro Activo: `26`** (`8 en tu portafolio · 439 días históricos`).

#### C. Filtros y Persistencia Automática
- **Solo Mi Portafolio:** muestra únicamente los emisores que posees (los marcados con `★`).
- **Tipo de valor:** filtra por Ordinarias, Preferidas, VTP, Certificados o Cuotas.
- **Señales:** filtra rápidamente por *Presión Compradora*, *Pared Vendedora*, *Cruce Inminente* o *Spread Estrecho (≤ 3%)*.
- **Buscador (`Buscar SEB o emisor...`):** busca por código (`PRE`, `GYL`) o nombre (`PRODUBANCO`, `HOLCIM`).
- **Persistencia:** SIPRO recuerda automáticamente tu pestaña activa, filtros, ordenamiento y cantidad de filas al salir y volver a la pantalla.

#### D. Lectura Real de 4 Filas de la Captura (`2026-12-14`)
1. **`HLE` — HOLCIM ECUADOR S.A. (`Ordinaria`):**
   - Último cierre `$45.00`, mejor comprador `$47.00` (`+4.4%`), mejor vendedor `$51.80` (`Mín: 100`).
   - Spread ancho (`10.21%`) y gran desbalance: apenas `$2,577` queriendo comprar frente a `$248,946` en venta → **OBI `1%` (`Pared Vendedora`)**. Aunque alguien sube el Bid a `$47`, hay casi un cuarto de millón esperando vender arriba.
2. **`PRE ★` — PRODUBANCO (`Ordinaria`, en tu portafolio):**
   - Último cierre `$2.15`, Best Bid `$2.10` (`-2.3%`), Best Ask `$2.14` (`Mín: 500`).
   - **Spread muy estrecho (`1.90%`, verde):** acción muy líquida. Sin embargo, el volumen vendedor (`$87,070` en 2 órdenes) supera al comprador (`$18,949` en 4 órdenes) → **OBI `18%` (`Pared Vendedora`)**.
3. **`GYL ★` — BANCO GUAYAQUIL (`Ordinaria`, en tu portafolio):**
   - Best Bid `$2.68` (`+1.5%` por encima del cierre `$2.64`), Best Ask `$2.79` (`Mín: 1,000`), Spread `4.10%`.
   - Volumen vendedor `$99,853` vs comprador `$5,871` → **OBI `6%` (`Pared Vendedora`)**.
4. **`HCR` — FIDEICOMISO HOTEL CIUDAD DEL RIO (`VTP`):**
   - Best Bid `$3,850.00` (`0.0%`, igual al último cierre), `$38,500` de demanda y **cero oferta** → **OBI `100%` (`Solo Demanda ≥ Cierre`)**.

> **Tip:** Haz clic en cualquier fila (o en el ícono de gráfico de la columna **Ver**) para saltar directamente a su **Profundidad e Histórico**.

---

### 3.2 Tab 2 — Profundidad de Libro y Evolución de Precios

![Profundidad de libro y evolución de precios de Produbanco](./imagenes/02_profundidad_y_precios.png)

#### A. Barra Superior de Resumen
Para **`PRE — PRODUBANCO (Ordinaria)`** muestra en una sola línea:
- **Último Cierre / Bandas ±10%:** `$2.15` (rango permitido para negociar: `$1.935 – $2.365`).
- **Best Bid / Best Ask:** `$2.10 / $2.14` (`Spread 1.90%`).
- **Tu Posición Actual:** `33,069 acc. ($70,718)` — contexto inmediato de cuánto tienes invertido en este emisor.
- **Selector de Rango (`30D`, `90D`, `6M`, `1A`, `2A`):** ajusta el horizonte temporal de los gráficos inferiores.

#### B. Escalera de Profundidad (Order Book Ladder)
Es el corazón táctico del libro. Muestra **todos los escalones de precio** que existen hoy, no solo el primero:

- **Izquierda (Verde) — Demandas (Compra):** ordenadas de **mayor a menor precio** (los compradores más generosos arriba):
  - Fila 1: `4,690` acciones a **`$2.10`** = `$9,849` *(Acumulado: `$9,849`)*
  - Fila 2: `900` acciones a **`$2.00`** = `$1,800` *(Acumulado: `$11,649`)*
  - Fila 3: `2,000` acciones a **`$1.85`** = `$3,700` *(Acumulado: `$15,349`)*
  - Fila 4: `2,000` acciones a **`$1.80`** = `$3,600` *(Acumulado: `$18,949`)*
  - *Interpretación:* si quisieras vender hoy al mercado, podrías colocar hasta `4,690` acciones a `$2.10`; si quisieras vender más de eso, el precio caería a `$2.00` y luego a `$1.85`.

- **Derecha (Rojo) — Ofertas (Venta):** ordenadas de **menor a mayor precio** (los vendedores más baratos arriba):
  - Fila 1: **`$2.14`**, `500` acciones (`Lote Mín. 500`) = `$1,070` *(Acumulado: `$1,070`)*
  - Fila 2: **`$2.15`**, **`40,000` acciones** (`Lote Mín. 2,000`) = **`$86,000`** *(Acumulado: `$87,070`)*
  - *Interpretación:* ¡aquí descubres la verdadera razón de la "Pared Vendedora"! A `$2.14` solo hay un lote pequeño de `500` acciones (`$1,070`), pero en **`$2.15` hay un muro de `40,000` acciones (`$86,000`)** que impide que el precio suba por encima de `$2.15` hasta que el mercado absorba esas 40,000 acciones (o el vendedor retire la orden).

- **Columna `Bolsa` (`Q` / `G`):** indica si la postura fue ingresada en la Bolsa de Valores de **Quito (`Q`)** o **Guayaquil (`G`)**.
- **Barra sombreada en `Acumulado`:** visualiza proporcionalmente dónde se concentra el dinero (nota cómo la barra roja de `$87,070` domina visualmente a las barras verdes).

#### C. Gráfico 1 — Evolución Best Bid / Best Ask vs Precio Real Negociado
Combina tres series en el tiempo (`90D` en la captura de `PRE`):
- **Línea verde (`Best Bid`):** el techo diario de los compradores.
- **Línea roja (`Best Ask`):** el piso diario de los vendedores.
- **Puntos negros (`Precio Negociado`):** transacciones reales cerradas de la tabla `shares`.

**Cómo leer este gráfico (caso real `PRE` en la captura):**
1. **Separación entre línea verde y roja:** es el **Spread** histórico. Cuando las dos líneas corren casi pegadas (mediados de septiembre o finales de noviembre en `$2.00`), hay consenso y liquidez. Cuando se abren mucho (octubre), hay indecisión.
2. **¿Dónde caen los puntos negros?**
   - Si los puntos negros se pegan a la **línea roja (Ask)** (como en septiembre en `$2.50`–`$2.52`), los **compradores están pagando el precio que piden los vendedores** → señal de fortaleza.
   - Si los puntos negros caen hacia la **línea verde (Bid)** o incluso por debajo (como en octubre, bajando de `$2.45` a `$2.15`), los **vendedores están cediendo y bajando sus pretensiones** → fase correctiva.
3. **Cambio de tendencia en diciembre:** tras tocar piso en `$1.95–$2.00` a fines de noviembre, tanto el Ask (rojo) como el Bid (verde) comienzan a subir de nuevo hacia `$2.10–$2.15`, señalando recuperación.

---

### 3.3 Tab 2 (Parte Inferior) — Presión OBI y Estacionalidad de Dividendos

![Gráficos de Presión OBI y Estacionalidad 2025 vs 2026](./imagenes/03_graficos_obi_estacionalidad.png)

#### A. Gráfico 2 (Izquierda) — Presión Compradora Diaria OBI % y Tendencia MM10
- **Área verde clara (`OBI Diario %`):** muestra el porcentaje diario de demanda (0% a 100%). Por naturaleza salta mucho de un día a otro porque en el mercado ecuatoriano basta que entre o salga una sola orden grande.
- **Línea verde oscura (`Tendencia MM10 %`):** promedio móvil de los últimos 10 días bursátiles. **Esta es la línea clave a observar.**

**Lectura real de `PRE` en la captura (`90D`):**
- **Septiembre:** `MM10` en **`75% – 90%`** → fuerte demanda sostenida (precio en `$2.50`).
- **Octubre – Noviembre:** `MM10` cae de forma continua desde `70%` hasta **`~5%`** a fines de noviembre → presión vendedora dominante (coincidiendo exactamente con la caída del precio de `$2.50` a `$2.00`).
- **Inicios de Diciembre:** `MM10` gira al alza y sube con fuerza hasta **`~60%`** → retorno de compradores (el precio rebota hacia `$2.10–$2.15`).
- **Último día (`2026-12-14`):** el OBI diario cayó a `18%` por la aparición puntual del muro de `40,000` acciones a `$2.15`, pero la `MM10` aún se mantiene cerca de `60%`. Conviene observar en los próximos días si ese muro se mantiene (haría girar la `MM10` hacia abajo) o si es absorbido/retirado.

#### B. Gráfico 3 (Derecha) — Estacionalidad de Presión OBI: 2025 vs 2026 (Ciclo Dividendos)
Muestra el **OBI promedio por mes del año**, comparando **2025 (barras grises)** contra **2026 (barras verdes)**.

**¿Por qué es tan útil en la bolsa ecuatoriana?**  
Muchas empresas ecuatorianas reparten dividendos en fechas predecibles del año (juntas de accionistas en marzo–abril, pagos/entregas en los meses siguientes o cortes semestrales). Esto genera **patrones repetitivos de demanda**:
- En la captura de **`PRE` (Produbanco)**:
  - **Meses tradicionalmente débiles (oportunidad de compra paciente):** **Febrero (`10%` / `25%`)**, **Abril (`16%` / `17%`)** y **Noviembre (`41%` / `6%`)** han mostrado la menor presión compradora.
  - **Meses tradicionalmente fuertes (mayor demanda / mejores precios de venta):** **Junio–Septiembre (`50% – 86%`)** y **Diciembre–Enero (`59% – 93%`)** concentran la mayor presión compradora en ambos años.

---

### 3.4 Tab 3 — Auditoría BVQ & Alias

Esta pestaña es tu **panel de control de calidad de datos** y normalmente solo requiere revisión ocasional:
- **Confiabilidad Boletín BVQ:** porcentaje de días en los que el archivo `ofertas-y-demandas.xls` de la BVQ trajo información real y fresca (actualmente ~91%).
- **Estados de compuerta:**
  - `VALIDO_ENRIQUECIDO`: día cargado desde tu **Agente 15:30** y enriquecido con lotes mínimos del boletín BVQ.
  - `VALIDO_CARGADO`: día histórico cargado desde el boletín BVQ (antes de existir el agente).
  - `STALE_FECHA` / `STALE_HASH`: boletín repetido que la BVQ publicó con fecha anterior o contenido idéntico al día previo — **SIPRO lo bloquea automáticamente** para no contaminar tus gráficos.
  - `INVALIDO`: archivo vacío o sin filas válidas de Renta Variable.
- **Aliases Sin Mapear:** si algún día aparece un emisor nuevo con un nombre abreviado desconocido, aparecerá aquí un selector simple para asignarlo a su código SEB en 1 clic (y SIPRO re-etiqueta automáticamente todas sus órdenes históricas).

---

## 4. Guía Práctica de Decisión (¿Cómo usar esto al invertir?)

### Escenario 1: Quiero COMPRAR acciones de un emisor
1. Revisa **Best Bid / Best Ask** y el **Spread**:
   - Si el spread es estrecho (`≤ 2%`) y la `MM10` está subiendo (`> 60%`), esperar demasiado puede hacer que el precio se escape; pagar cerca del *Best Ask* (verificando el **Lote Mínimo**) tiene sentido.
   - Si hay **`Pared Vendedora`** o **`Solo Oferta`** y la `MM10` está baja (`< 30%`), **no persigas el Ask**: coloca una orden límite ligeramente por encima del *Best Bid* (o cerca del piso de la escalera) y deja que el vendedor venga a ti.
2. Verifica siempre la **Escalera de Ofertas**: si el *Best Ask* tiene `Lote Mín. 2,000` y solo quieres comprar `500` acciones, esa oferta no te servirá aunque el precio te guste.

### Escenario 2: Quiero VENDER parte de mi portafolio
1. Activa **`Solo Mi Portafolio`** en el Tab 1 para ver de un vistazo tus 8 emisores.
2. Busca señales favorables para vender: **`Solo Demanda ≥ Cierre`**, **`Presión Compradora`** (`OBI ≥ 70%`) o meses con barras verdes altas en el gráfico de **Estacionalidad**.
3. Abre la **Escalera de Demandas** para ver **cuánto dinero real hay en el primer nivel** antes de vender:
   - Ejemplo: en `PRE`, el nivel de `$2.10` solo absorbe `4,690` acciones (`$9,849`). Si necesitas vender `10,000` acciones de golpe, tendrías que bajar hasta `$1.85` — te conviene dividir la venta en tramos o colocar una oferta en `$2.13` (justo 1 centavo debajo del muro de `$2.14–$2.15`).

### Escenario 3: Errores comunes a evitar
- **No decidas por un solo día de OBI:** una sola postura grande que aparece un día y se retira al siguiente mueve el OBI de `90%` a `10%`. Mira siempre la línea oscura **`MM10`** para confirmar si es tendencia real.
- **Revisa el monto en USD, no solo el porcentaje:** un OBI de `100%` con apenas `$500` de demanda no tiene la misma fuerza que un OBI de `75%` con `$80,000` de demanda.
- **Observa la fecha del `Últ. Cierre`:** si un título no se ha negociado en meses, su último cierre puede estar desactualizado frente a la realidad actual del libro.

---

## 5. Rutina Recomendada (2 minutos al final del día)

1. Tras ejecutar la descarga/importación diaria (o pulsar **Sincronizar** en el Libro de Órdenes), verifica que la cabecera muestre la fecha de hoy y **`Agente 15:30 + Boletín`**.
2. Marca **`Solo Mi Portafolio`** y revisa en 30 segundos la columna **Señal Táctica** y **Presión (OBI)** de tus acciones.
3. Si alguna acción que planeas comprar o vender muestra cambio de señal (p. ej. aparece o desaparece una **Pared Vendedora**, o surge un **Cruce Inminente**), haz clic en la fila para inspeccionar su **Escalera de Profundidad** y la dirección de su **`MM10`**.
