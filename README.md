# PendiU

PendiU es una aplicación web en español para organizar proyectos universitarios, lecturas y fechas de entrega desde un espacio personal. El panel resume el avance, muestra entregas próximas y vencidas, y presenta estadísticas construidas con los datos de cada cuenta.

## Funciones

- Página de presentación y registro, inicio y cierre de sesión.
- Contraseñas con bcrypt y sesiones firmadas en cookies `httpOnly`, `SameSite=Lax` y `Secure` en producción.
- Proyectos con curso, fecha, prioridad y estado; lecturas con etiquetas, estado y vínculo opcional a un proyecto.
- Búsqueda y filtros por curso, estado y fechas.
- Panel con resumen, entregas próximas y vencidas.
- Calendario mensual y cuatro gráficas Chart.js basadas en datos de la cuenta.
- Perfil editable y preferencia de tema claro u oscuro.
- Consultas parametrizadas, validación de servidor, protección CSRF, cabeceras CSP y límite de intentos de inicio de sesión compartido mediante TiDB.
- Diseño adaptable: barra lateral en escritorio y navegación inferior en pantallas pequeñas.

## Tecnologías

- Node.js y Express.
- TiDB con `mysql2` y conexión TLS verificada.
- HTML, CSS y JavaScript sin framework.
- Chart.js servido desde jsDelivr.
- Compatible con funciones Node.js de Vercel.

## Requisitos

- Node.js 20 o posterior y npm.
- Una base TiDB accesible desde la aplicación, con SSL/TLS habilitado.
- El cliente MySQL de línea de comandos para ejecutar las migraciones.

## Instalación local

1. Instala dependencias:

   ```powershell
   npm ci
   ```

2. Crea tu archivo local de variables. No lo agregues al repositorio:

   ```powershell
   Copy-Item .env.example .env
   node -p "require('node:crypto').randomBytes(48).toString('base64url')"
   ```

   Copia el resultado como valor de `SESSION_SECRET` en `.env` y completa `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` y `DB_NAME`. Usa un secreto aleatorio propio de al menos 32 bytes. `.env` y los demás archivos `.env.*` están excluidos por `.gitignore`; `.env.example` contiene solo valores de muestra.

3. Ejecuta la migración inicial como se indica en la sección siguiente.

4. Inicia el servidor:

   ```powershell
   npm start
   ```

5. Abre <http://localhost:3000>. Para ejecutar las pruebas automatizadas:

   ```powershell
   npm test
   ```

## Base de datos y migración

El esquema está en [`base_datos/001_esquema_inicial.sql`](./base_datos/001_esquema_inicial.sql). Crea las tablas `app_users`, `app_projects`, `app_readings` y `app_login_attempts` con `CREATE TABLE IF NOT EXISTS`. No elimina, trunca ni altera las tablas heredadas `proyectos` y `lecturas`; tampoco importa sus filas ni asigna registros antiguos a una cuenta sin conocer a su propietario. Los datos nuevos de PendiU quedan aislados en las tablas `app_*`.

Antes de ejecutar SQL, verifica que `DB_NAME` señale la base correcta y conserva la copia de seguridad que corresponda a tu operación. Desde PowerShell, con el cliente `mysql` instalado, ejecuta:

```powershell
Get-Content .\base_datos\001_esquema_inicial.sql -Raw |
  mysql --host=TU_DB_HOST --port=4000 --user=TU_DB_USER --password --ssl-mode=VERIFY_IDENTITY --database=TU_DB_NAME
```

`mysql` pedirá la contraseña de forma interactiva. Sustituye host, usuario, puerto y nombre de base por los de TiDB; el puerto indicado es el valor habitual de TiDB Cloud, no una credencial. No copies credenciales a comandos compartidos, documentación ni commits. La aplicación no ejecuta migraciones automáticamente al arrancar.

### Diagrama

```mermaid
erDiagram
  APP_USERS ||--o{ APP_PROJECTS : owns
  APP_USERS ||--o{ APP_READINGS : owns
  APP_PROJECTS o|--o{ APP_READINGS : links

  APP_USERS {
    bigint id PK
    varchar name
    varchar email UK
    varchar password_hash
    timestamp created_at
    timestamp updated_at
  }
  APP_PROJECTS {
    bigint id PK
    bigint user_id FK
    varchar title
    varchar course
    date due_date
    enum priority
    enum status
    timestamp created_at
    timestamp updated_at
  }
  APP_READINGS {
    bigint id PK
    bigint user_id FK
    bigint project_id FK
    varchar title
    varchar url
    text tags_json
    boolean is_read
    timestamp created_at
    timestamp updated_at
  }
  APP_LOGIN_ATTEMPTS {
    char bucket_key PK
    tinyint attempts
    datetime window_started_at
    datetime blocked_until
  }
```

`APP_READINGS.project_id` es opcional; al borrar un proyecto, las lecturas vinculadas se conservan sin proyecto. Las claves foráneas eliminan en cascada los datos de una cuenta si esa cuenta se elimina desde una operación administrativa; la aplicación no ofrece una acción de borrado de cuenta.

## Datos de demostración opcionales

[`base_datos/demo.sql`](./base_datos/demo.sql) agrega un usuario y registros de demostración exclusivamente a las tablas `app_*`; se puede ejecutar más de una vez sin duplicar esos registros. Si el correo demo ya existe, el script no agrega datos a esa cuenta. Úsalo solo en una base de desarrollo o pruebas separada:

- Correo: `demo@pendiu.local`
- Contraseña: `PendiU-Demo-2026!`

La clave es pública y conocida: **no ejecutes este archivo en producción**. Los registros demo no se mezclan con cuentas existentes; el SQL no borra filas.

## Despliegue en Vercel

El repositorio incluye [`vercel.json`](./vercel.json) y una entrada Express en [`app.js`](./app.js), que Vercel sirve como una única función. Los archivos de `public/` se incluyen en esa función. Para desplegarlo por tu cuenta:

1. Importa el repositorio y selecciona la rama `version-final`.
2. Configura en Vercel las variables `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` y `SESSION_SECRET` para los entornos que vayas a utilizar. Genera un secreto distinto del local y no reutilices la clave demo.
3. Confirma que TiDB permita conexiones TLS desde el despliegue y que la migración ya se ejecutó en la base destino.
4. Despliega desde Vercel y revisa inicio de sesión, creación de registros y cierre de sesión en el dominio HTTPS asignado.

No se incluye ni se publica ningún secreto; este proyecto no se ha desplegado desde este cambio.

## Casos de prueba

La suite automatizada (`npm test`) cubre:

1. Rechazo de solicitudes mutables sin token CSRF, incluida una entrada Unicode malformada.
2. Registro, normalización de correo, campos públicos de sesión y cookie segura en producción.
3. Inicio de sesión con hash bcrypt, renovación del token CSRF, error genérico y limitación persistente de intentos.
4. Búsqueda y filtros de proyectos; consultas y escrituras acotadas al usuario de la sesión.
5. Fechas inválidas, edición y eliminación de proyectos y lecturas.
6. Rechazo de vínculos a proyectos de otra cuenta.
7. Actualización del estado de lectura.
8. Resumen de entregas y respuestas de estadísticas.

Pruebas manuales recomendadas:

1. Crear una cuenta y confirmar que `/app.html` muestra el panel vacío.
2. Crear, editar, filtrar y eliminar un proyecto; comprobar la confirmación antes de borrarlo.
3. Añadir una lectura con etiquetas y proyecto relacionado, marcarla como leída, editarla y eliminarla.
4. Revisar una fecha en calendario, navegar entre meses y confirmar que estados y entregas coinciden.
5. Comparar las cuatro gráficas con los registros de la cuenta después de crear o cambiar datos.
6. Editar el perfil, cambiar tema, cerrar sesión e iniciar sesión de nuevo.
7. Repetir el flujo en una ventana móvil y confirmar que no aparece navegación lateral ni datos de otra cuenta.

Las pruebas automatizadas usan una base simulada. La conexión real a TiDB, la ejecución de la migración y el despliegue en Vercel deben verificarse con una base y credenciales configuradas por el propietario.
