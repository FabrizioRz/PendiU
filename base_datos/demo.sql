-- Solo para una base local o de pruebas separada. No ejecutar en producción.
INSERT INTO app_users (name, email, password_hash)
VALUES (
  'Alex Rivera (demo)',
  'demo@pendiu.local',
  '$2b$12$xkbBwpIpcbPVAYg.cHTldOX8SpUHsZaPfIc9noRed/Is4Y5sAszNq'
)
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

SET @pendiu_demo_is_new_user = ROW_COUNT() = 1;
SET @pendiu_demo_user_id = LAST_INSERT_ID();

INSERT INTO app_projects (user_id, title, course, due_date, priority, status)
SELECT @pendiu_demo_user_id, 'Ensayo de literatura', 'Literatura',
       DATE_ADD(CURRENT_DATE, INTERVAL 3 DAY), 'high', 'in_progress'
WHERE @pendiu_demo_is_new_user = 1 AND NOT EXISTS (
  SELECT 1 FROM app_projects
  WHERE user_id = @pendiu_demo_user_id AND title = 'Ensayo de literatura'
);

INSERT INTO app_projects (user_id, title, course, due_date, priority, status)
SELECT @pendiu_demo_user_id, 'Lectura de investigación', 'Metodología',
       DATE_ADD(CURRENT_DATE, INTERVAL 8 DAY), 'medium', 'pending'
WHERE @pendiu_demo_is_new_user = 1 AND NOT EXISTS (
  SELECT 1 FROM app_projects
  WHERE user_id = @pendiu_demo_user_id AND title = 'Lectura de investigación'
);

INSERT INTO app_projects (user_id, title, course, due_date, priority, status)
SELECT @pendiu_demo_user_id, 'Presentación del curso', 'Comunicación',
       DATE_SUB(CURRENT_DATE, INTERVAL 2 DAY), 'low', 'pending'
WHERE @pendiu_demo_is_new_user = 1 AND NOT EXISTS (
  SELECT 1 FROM app_projects
  WHERE user_id = @pendiu_demo_user_id AND title = 'Presentación del curso'
);

INSERT INTO app_readings (user_id, project_id, title, url, tags_json, is_read)
SELECT @pendiu_demo_user_id, project.id, 'Cómo estructurar un ensayo',
       'https://example.org/guia-ensayo', '[\"escritura\", \"literatura\"]', 0
FROM (
  SELECT id FROM app_projects
  WHERE user_id = @pendiu_demo_user_id AND title = 'Ensayo de literatura'
  LIMIT 1
) AS project
WHERE @pendiu_demo_is_new_user = 1 AND NOT EXISTS (
  SELECT 1 FROM app_readings
  WHERE user_id = @pendiu_demo_user_id AND title = 'Cómo estructurar un ensayo'
);

INSERT INTO app_readings (user_id, project_id, title, url, tags_json, is_read)
SELECT @pendiu_demo_user_id, NULL, 'Introducción a la investigación',
       'https://example.org/investigacion', '[\"metodología\"]', 1
WHERE @pendiu_demo_is_new_user = 1 AND NOT EXISTS (
  SELECT 1 FROM app_readings
  WHERE user_id = @pendiu_demo_user_id AND title = 'Introducción a la investigación'
);
