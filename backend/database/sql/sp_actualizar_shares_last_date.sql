-- Procedimiento blindado para actualizar inversion.shares_lastdate
-- Correcciones aplicadas (2026-12-21):
--   1. Agrupación estricta por (SHA_ISSUER_ID, SHA_DATE) en temp_top2_fechas y en el INSERT usando MAX(SHA_ISSUER)
--      para evitar violaciones 1062 de PRIMARY KEY (SHA_ISSUER_ID).
--   2. Filtro defensivo SHA_ISSUER_ID > 1 y SHA_NUMBER > 0 (evita registros sin homologar o división por cero).
--   3. Actualización atómica (START TRANSACTION + DELETE + INSERT + COMMIT con ROLLBACK en SQLEXCEPTION)
--      en lugar de TRUNCATE, garantizando que shares_lastdate nunca quede vacía ante errores inesperados.

DROP PROCEDURE IF EXISTS `inversion`.`SP_ACTUALIZAR_SHARES_LAST_DATE`;

DELIMITER $$
CREATE DEFINER=`root`@`localhost` PROCEDURE `inversion`.`SP_ACTUALIZAR_SHARES_LAST_DATE`()
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        DROP TEMPORARY TABLE IF EXISTS temp_top2_fechas;
        RESIGNAL;
    END;

    DROP TEMPORARY TABLE IF EXISTS temp_top2_fechas;
    CREATE TEMPORARY TABLE temp_top2_fechas AS
    SELECT sha_issuer_id, sha_date, orden
    FROM (
        SELECT
            SHA_ISSUER_ID AS sha_issuer_id,
            SHA_DATE AS sha_date,
            ROW_NUMBER() OVER (PARTITION BY SHA_ISSUER_ID ORDER BY SHA_DATE DESC) AS orden
        FROM shares
        WHERE SHA_CASH_VALUE > 0
          AND SHA_NUMBER > 0
          AND SHA_ISSUER_ID IS NOT NULL
          AND SHA_ISSUER_ID > 1
          AND SHA_DATE <= CURRENT_DATE()
        GROUP BY SHA_ISSUER_ID, SHA_DATE
    ) t
    WHERE orden <= 2;

    START TRANSACTION;

    DELETE FROM shares_lastdate;

    INSERT INTO shares_lastdate (
        SHA_ISSUER_ID,
        SHA_ISSUER,
        MAX_DATE,
        AVG_PRICE,
        MIN_PRICE,
        MAX_PRICE,
        PREV_DATE,
        PREV_AVG_PRICE,
        PREV_MIN_PRICE,
        PREV_MAX_PRICE,
        DAILY_CHANGE,
        DAILY_VARIATION_PCT
    )
    SELECT
        u.sha_issuer_id,
        u.sha_issuer,
        u.max_date,
        u.avg_price,
        u.min_price,
        u.max_price,
        p.prev_date,
        p.prev_avg_price,
        p.prev_min_price,
        p.prev_max_price,
        ROUND(u.avg_price - COALESCE(p.prev_avg_price, u.avg_price), 2) AS DAILY_CHANGE,
        CASE
            WHEN COALESCE(p.prev_avg_price, 0) > 0
            THEN ROUND(((u.avg_price - p.prev_avg_price) / p.prev_avg_price) * 100, 2)
            ELSE 0.00
        END AS DAILY_VARIATION_PCT
    FROM (
        SELECT
            s.SHA_ISSUER_ID AS sha_issuer_id,
            MAX(s.SHA_ISSUER) AS sha_issuer,
            tf.sha_date AS max_date,
            ROUND(SUM(s.SHA_CASH_VALUE) / SUM(s.SHA_NUMBER), 2) AS avg_price,
            ROUND(MIN(s.SHA_PRICE), 2) AS min_price,
            ROUND(MAX(s.SHA_PRICE), 2) AS max_price
        FROM shares s
        INNER JOIN temp_top2_fechas tf
            ON s.SHA_ISSUER_ID = tf.sha_issuer_id
           AND s.SHA_DATE = tf.sha_date
        WHERE tf.orden = 1
          AND s.SHA_CASH_VALUE > 0
          AND s.SHA_NUMBER > 0
        GROUP BY s.SHA_ISSUER_ID, tf.sha_date
    ) u
    LEFT JOIN (
        SELECT
            s.SHA_ISSUER_ID AS sha_issuer_id,
            tf.sha_date AS prev_date,
            ROUND(SUM(s.SHA_CASH_VALUE) / SUM(s.SHA_NUMBER), 2) AS prev_avg_price,
            ROUND(MIN(s.SHA_PRICE), 2) AS prev_min_price,
            ROUND(MAX(s.SHA_PRICE), 2) AS prev_max_price
        FROM shares s
        INNER JOIN temp_top2_fechas tf
            ON s.SHA_ISSUER_ID = tf.sha_issuer_id
           AND s.SHA_DATE = tf.sha_date
        WHERE tf.orden = 2
          AND s.SHA_CASH_VALUE > 0
          AND s.SHA_NUMBER > 0
        GROUP BY s.SHA_ISSUER_ID, tf.sha_date
    ) p ON u.sha_issuer_id = p.sha_issuer_id;

    COMMIT;

    DROP TEMPORARY TABLE IF EXISTS temp_top2_fechas;
END$$
DELIMITER ;
