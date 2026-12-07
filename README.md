# ILAM · Sistema de llenado asistido de Servicio Social (v1.0)

ILAM ayuda a los alumnos del TecNM Campus Cancún a preparar los formatos de Servicio Social sin errores y a la Oficina de Vinculación a revisarlos en un solo lugar.

- El **alumno** captura sus datos una sola vez, elige dependencia o vacante, ve una vista previa en tiempo real y descarga los seis formatos oficiales (ITC-VI-PO-002) en Word, ya llenos.
- La **Oficina de Vinculación** registra estudiantes, revisa y acepta o rechaza solicitudes, ve lo que el alumno corrigió en cada reenvío, publica vacantes, mantiene los catálogos y consulta indicadores.

El sistema no firma documentos, no certifica firmas ni sellos y no aprueba trámites: la decisión sigue siendo de Vinculación.

- **Repositorio:** https://github.com/juan-shmonk/ILAM-2
- **Versión final:** etiqueta `v1.0` (https://github.com/juan-shmonk/ILAM-2/tree/v1.0)
- **Página de presentación:** https://ilam.mfleon.com/

## Tecnologías

| Capa | Tecnología |
|---|---|
| Interfaz | React 18 + TypeScript, compilada con Vite 5; iconos Font Awesome; vista previa con docx-preview |
| Servidor | Node.js 20+ (módulo `node:http`, sin framework) en `app/server.js` |
| Formatos | Plantillas oficiales `.docx` llenadas con docxtemplater + PizZip |
| Base de datos | PostgreSQL 16 (Docker) o PGlite (PostgreSQL embebido, sin instalar nada) |
| Herramientas | Python 3 (`herramientas/`) para preparar las plantillas |

## Requisitos

- Windows 10/11 (también funciona en macOS y Linux).
- [Node.js](https://nodejs.org) 20 o superior.
- Opcional: Docker Desktop, si se quiere usar PostgreSQL en contenedor. Sin Docker, la app usa PGlite automáticamente.

## Instalación y ejecución

Obtén el código:

```powershell
git clone https://github.com/juan-shmonk/ILAM-2.git
cd ILAM-2
```

### Opción A: un clic (Windows con Docker Desktop)

1. Abre Docker Desktop.
2. Haz doble clic en `app/iniciar.bat`.
3. Se abre http://localhost:3000.

El script levanta PostgreSQL, instala dependencias, compila la interfaz y arranca el servidor.

### Opción B: sin Docker (PGlite)

```powershell
cd app
npm install
npm --prefix web install
npm --prefix web run build
$env:OFICINA_CONTRASENA = "Vinculacion2027"
node server.js
```

Abre http://localhost:3000. Los datos quedan en `%LOCALAPPDATA%\ServicioSocial\datos` (se puede cambiar con `DATOS_DIR`).

Las migraciones de `db/migraciones` se aplican solas al arrancar.

### Variables de entorno

| Variable | Uso | Valor por defecto |
|---|---|---|
| `OFICINA_CONTRASENA` | Contraseña del usuario `vinculacion` | (obligatoria para entrar como oficina) |
| `DATABASE_URL` | Conexión a PostgreSQL; si falta, se usa PGlite | — |
| `DATOS_DIR` | Carpeta de PGlite | `%LOCALAPPDATA%\ServicioSocial\datos` |
| `PORT` | Puerto del servidor | `3000` |

## Datos y usuarios de prueba

Carga los datos ficticios una sola vez, sobre una base vacía y después de abrir la app por primera vez:

Con Docker (opción A):

```powershell
docker compose exec -T db psql -U servicio -d servicio_social -f /semillas/datos_prueba.sql
```

Sin Docker (opción B), con el servidor detenido:

```powershell
cd app
node cargar_semillas.mjs
```

| Rol | Usuario | Contraseña | Qué permite revisar |
|---|---|---|---|
| Oficina de Vinculación | `vinculacion` | `Vinculacion2027` | Panel, estudiantes, revisión, vacantes, catálogos |
| Alumna con trámite completo | `22530305` | `L22530305` | Genera los seis formatos cuando la oficina acepta |
| Alumno con créditos insuficientes | `21530117` | `L21530117` | Avisos de datos faltantes y validación de créditos |
| Alumna recién registrada | `23530042` | `L23530042` | Asistente de primera captura |

Todos los datos son ficticios. Un alumno sin contraseña propia entra con `L` + matrícula.

## Funcionalidades

**Terminadas**

- Inicio de sesión por rol (alumno y oficina) y registro propio del alumno.
- Captura por secciones con datos reutilizados en todos los formatos y validaciones (matrícula, teléfono, NSS, correos, fechas, créditos).
- Selección de dependencia desde catálogo o postulación a vacantes.
- Vista previa en tiempo real del formato y aviso de los datos faltantes.
- Generación de seis formatos oficiales en Word: Hoja de datos, Solicitud, Carta de asignación, Tarjeta de control, Carta compromiso y Plan de trabajo.
- Revisión de la solicitud por la oficina (aceptar o rechazar con motivo), reenvío del alumno y comparación de cambios.
- Notificaciones de reenvíos, indicadores, catálogos y vacantes.

**Pendientes (backlog futuro)**

- Exportar directamente a PDF (hoy se descarga Word y se exporta desde Word).
- Identificador o QR de expediente.
- Carga de documentos firmados y comparación con el expediente; detección de firma y sello.
- Asistente de redacción con IA.
- Despliegue en servidor con HTTPS, sesiones persistentes y recuperación de contraseña por correo.

## Estructura

```
app/            servidor (server.js) e interfaz React (web/)
db/migraciones  esquema de la base, en orden
db/semillas     datos ficticios para pruebas
formatos/       plantillas oficiales .docx con sus campos
herramientas/   scripts de Python para preparar plantillas
landing-pag/    página de presentación de ILAM
```

## Equipo

| Integrante | Rol |
|---|---|
| Jorge Antonio Tobías Trujillo | Product Owner |
| Juan Miguel León Cupul | Scrum Master y Developer |
| Ricardo Sosa Cob | Developer |
| Carlos Roberto Dzul Tah | Developer |
