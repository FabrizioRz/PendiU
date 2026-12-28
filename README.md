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
