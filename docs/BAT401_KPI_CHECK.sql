-- PostgreSQL verification for SABTRACK's Business Analytics dashboard.
-- Run in a fresh SQL session. Match the dashboard filters in the first SELECT.
-- NULL means all. For example, change NULL::text AS category to
-- 'ILLEGAL_DUMPING'::text AS category. No personal fields are returned.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

WITH filters AS (
    SELECT NULL::integer AS days, NULL::integer AS area_id,
           NULL::text AS category, NULL::text AS status,
           NULL::boolean AS demo, -- true for demo, false for production
           (now() AT TIME ZONE 'Asia/Manila')::date AS today
), ranked AS (
    SELECT r.*,
           row_number() OVER (
             PARTITION BY is_demo_data, resident_id, created_at, category, title, description,
                          incident_location, location_text, area_id, latitude, longitude, photo_url,
                          status, disposition, disposition_reason, duplicate_of_id
             ORDER BY id
           ) AS copy_number
    FROM reports r
), checked AS (
    SELECT id, status, category, area_id, disposition, is_demo_data,
           (created_at AT TIME ZONE 'Asia/Manila')::date AS day,
           CASE
             WHEN duplicate_of_id IS NOT NULL OR disposition_reason = 'DUPLICATE' THEN 'duplicate'
             WHEN (disposition IS NULL OR
                  (disposition = 'ARCHIVED' AND disposition_reason = 'ADMINISTRATIVE_CORRECTION')) IS NOT TRUE
               THEN 'excluded'
             WHEN created_at IS NULL OR created_at > now()
               OR category IS NULL OR category NOT IN
                 ('UNCOLLECTED_GARBAGE','ILLEGAL_DUMPING','IMPROPER_SEGREGATION','HAZARDOUS_WASTE','OVERFLOWING_BIN','OTHER')
               OR status IS NULL OR status NOT IN ('SUBMITTED','UNDER_REVIEW','IN_PROGRESS','RESOLVED','REJECTED')
               OR btrim(coalesce(title,''), E' \t\r\n' || chr(160)) = ''
               OR btrim(coalesce(description,''), E' \t\r\n' || chr(160)) = ''
               OR btrim(coalesce(location_text,''), E' \t\r\n' || chr(160)) = ''
               THEN 'invalid'
             WHEN copy_number > 1 THEN 'duplicate'
             ELSE 'included'
           END AS outcome
    FROM ranked
), scoped AS (
    SELECT r.* FROM checked r CROSS JOIN filters f
    WHERE (f.area_id IS NULL OR r.area_id = f.area_id)
      AND (f.category IS NULL OR r.category = f.category)
      AND (f.status IS NULL OR r.status = f.status)
      AND (f.demo IS NULL OR r.is_demo_data = f.demo)
      AND (f.days IS NULL OR r.day
           BETWEEN f.today - (f.days - 1) AND f.today)
), eligible AS (
    SELECT * FROM scoped WHERE outcome = 'included'
)
SELECT (SELECT count(*) FROM scoped) AS source_rows,
       (SELECT count(*) FROM scoped WHERE outcome = 'duplicate') AS excluded_duplicates,
       (SELECT count(*) FROM scoped WHERE outcome = 'invalid') AS excluded_invalid,
       (SELECT count(*) FROM scoped WHERE outcome = 'excluded') AS excluded_lifecycle,
       count(*) AS total_reports,
       count(*) FILTER (WHERE status = 'RESOLVED') AS resolved,
       count(*) FILTER (WHERE status = 'REJECTED') AS rejected,
       count(*) FILTER (WHERE status IN ('SUBMITTED','UNDER_REVIEW','IN_PROGRESS')
                         AND disposition IS NULL) AS open_backlog,
       round(100.0 * count(*) FILTER (WHERE status = 'RESOLVED') / nullif(count(*),0), 1) AS resolution_pct,
       count(*) FILTER (WHERE is_demo_data) AS synthetic,
       count(*) FILTER (WHERE area_id IS NULL) AS unassigned,
       count(*) FILTER (WHERE category IS NULL OR status IS NULL OR day IS NULL) AS missing_core_fields,
       count(*) - count(DISTINCT id) AS repeated_ids
FROM eligible;

-- Independent all-history comparison for the latest two complete 28-day
-- windows. Use when the selected history spans at least 56 complete days.
WITH ranked AS (
    SELECT r.*,
           row_number() OVER (
             PARTITION BY is_demo_data, resident_id, created_at, category, title, description,
                          incident_location, location_text, area_id, latitude, longitude, photo_url,
                          status, disposition, disposition_reason, duplicate_of_id
             ORDER BY id
           ) AS copy_number
    FROM reports r
), checked AS (
    SELECT id, status, category, area_id, disposition, is_demo_data,
           (created_at AT TIME ZONE 'Asia/Manila')::date AS day,
           CASE
             WHEN duplicate_of_id IS NOT NULL OR disposition_reason = 'DUPLICATE' THEN 'duplicate'
             WHEN (disposition IS NULL OR
                  (disposition = 'ARCHIVED' AND disposition_reason = 'ADMINISTRATIVE_CORRECTION')) IS NOT TRUE
               THEN 'excluded'
             WHEN created_at IS NULL OR created_at > now()
               OR category IS NULL OR category NOT IN
                 ('UNCOLLECTED_GARBAGE','ILLEGAL_DUMPING','IMPROPER_SEGREGATION','HAZARDOUS_WASTE','OVERFLOWING_BIN','OTHER')
               OR status IS NULL OR status NOT IN ('SUBMITTED','UNDER_REVIEW','IN_PROGRESS','RESOLVED','REJECTED')
               OR btrim(coalesce(title,''), E' \t\r\n' || chr(160)) = ''
               OR btrim(coalesce(description,''), E' \t\r\n' || chr(160)) = ''
               OR btrim(coalesce(location_text,''), E' \t\r\n' || chr(160)) = ''
               THEN 'invalid'
             WHEN copy_number > 1 THEN 'duplicate'
             ELSE 'included'
           END AS outcome
    FROM ranked
), eligible AS (
    SELECT day, category, area_id FROM checked WHERE outcome = 'included'
), cutoff AS (
    SELECT least(max(day), (now() AT TIME ZONE 'Asia/Manila')::date - 1) AS last_day
    FROM eligible
), comparison AS (
    SELECT CASE WHEN grouping(e.category) = 0 THEN 'Category'
                WHEN grouping(e.area_id) = 0 THEN 'Area' ELSE 'Total' END AS breakdown,
           coalesce(e.category, a.name, CASE WHEN grouping(e.area_id) = 0
                     THEN 'Unassigned area' ELSE 'All records' END) AS label,
           count(*) FILTER (WHERE e.day <= c.last_day - 28) AS earlier,
           count(*) FILTER (WHERE e.day > c.last_day - 28) AS later
    FROM eligible e LEFT JOIN areas a ON a.id = e.area_id CROSS JOIN cutoff c
    WHERE e.day BETWEEN c.last_day - 55 AND c.last_day
    GROUP BY GROUPING SETS ((), (e.category), (e.area_id, a.name))
)
SELECT *, later - earlier AS change FROM comparison ORDER BY breakdown, change DESC;
ROLLBACK;
