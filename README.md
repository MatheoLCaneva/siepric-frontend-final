# SIEPRIC-F · Frontend

Interfaz web del Sistema Inteligente de Evaluación y Priorización de Riesgo
Ciberregulatorio. Este repositorio contiene solamente el frontend; la API y la
infraestructura se mantienen por separado.

La aplicación permite trabajar con documentos regulatorios, revisar y corregir
los requisitos extraídos por el módulo NLP, asignar responsables, presentar y
revisar evidencias, importar activos por CSV y asociarlos a los requisitos.

## Estado actual

Esta base funcional se compila con Vite y se publica en un bucket S3 privado.
La aplicación y la API se consumen desde un único origen HTTPS. El acceso se
realiza con Cognito mediante Authorization Code y PKCE; React no almacena
tokens. La pantalla de usuarios permite a los administradores invitar personas,
asignar su rol y reenviar una invitación pendiente. El rol Usuario operativo
solo visualiza los documentos y requisitos que le fueron asignados.

La sección **Activos** acepta la plantilla CSV descargable desde la propia
interfaz. Las escalas de exposición, criticidad, sensibilidad y CIA van de 1 a
5; la cobertura de controles va de 0 a 100. La importación actualiza por código
de activo y no guarda filas parciales cuando existe un error.

La entrada **Administración SIEPRIC** abre el panel global para usuarios del
grupo Cognito `siepric-platform-admins`. Desde allí se crean organizaciones y se
invita a su primer administrador. Los datos regulatorios de cada tenant no se
exponen en este panel.

## Requisitos

- Node.js 22
- npm 10 o posterior
- backend de SIEPRIC-F disponible localmente

## Uso local

```bash
npm ci
cp .env.example .env
npm run dev
```

La interfaz queda disponible en `http://127.0.0.1:5173`.

La variable `VITE_API_URL` permite indicar dónde está la API. Para trabajar
localmente se utiliza:

```text
VITE_API_URL=http://127.0.0.1:8000
```

## Comandos

```bash
npm run dev       # desarrollo local
npm run build     # compilación para despliegue
npm run preview   # revisión del build
npm test          # pruebas unitarias e integración
npm run coverage  # pruebas con cobertura (meta 85 %)
```

## Pruebas y cobertura

La meta es 85 % de cobertura de líneas, sentencias, funciones y ramas sobre
`src/`, sumando pruebas unitarias e integración. Se mide con Vitest y el
proveedor V8, y el umbral está en `vite.config.js`.

- `tests/unit/`: el cliente HTTP (`api.js`) con `fetch` reemplazado.
- `tests/integration/`: componentes completos con Testing Library sobre un
  backend simulado (`tests/support/fakeApi.js`) que responde con la misma forma
  que la API real, incluida la carga prefirmada a S3.

El workflow `pruebas.yml` corre en cada pull request y antes de cada
despliegue, falla si la cobertura baja del 85 % y publica el reporte como
artifact.

## Repositorios relacionados

- `siepric-backend`: API, persistencia y procesamiento NLP.
- `siepric-infra`: recursos de AWS definidos con Terraform.

## Nota sobre credenciales

No se deben subir archivos `.env`, tokens, contraseñas ni datos de una entidad
real. Las configuraciones publicables deben agregarse a `.env.example` sin
valores sensibles.

## Despliegue continuo

El workflow `Desplegar frontend en dev` ejecuta `npm ci`, compila la aplicación,
sincroniza el resultado con S3 y, cuando existe una distribución, invalida
CloudFront. El rol de GitHub solo puede publicar en el bucket del frontend y
crear invalidaciones de esa distribución.
