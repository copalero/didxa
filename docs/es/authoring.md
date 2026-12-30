# Guía de Autoría y Publicación en Didxa (Español)

> **Sitio web del proyecto:** [didxa.org/es/](https://didxa.org/es/) (Español) · [didxa.org](https://didxa.org/) (English)

Todo lo que necesitas para escribir, editar, personalizar temas y publicar sitios web propios y gratuitos con **Didxa** usando archivos Markdown y Git.

## 1. Alojamiento gratuito (\$0/mes) y bajo consumo de datos

Cada portal compilado por Didxa es puro HTML y CSS estático (sin JavaScript innecesario ni bases de datos), por lo que:
- Carga rápido incluso en conexiones móviles lentas o zonas rurales.
- Se puede alojar **gratis (\$0/mes)** en **Cloudflare Pages** o **GitHub Pages** (sin tarjeta de crédito usando un subdominio gratuito como `tu-sitio.pages.dev`, o conectando tu propio dominio si ya tienes uno).
- Puedes exportar un respaldo completo sin conexión (`.tar.gz`) en cualquier momento con `npx didxa archive`.

## 2. Dos formas oficiales de escribir y publicar

La CLI `didxa` viene integrada dentro del repositorio `copalero/didxa` (no es parte de GitHub). Puedes trabajar de dos maneras manuales:

### Opción A — Directamente en tu navegador en GitHub.com (sin terminal)
Ideal si escribes desde un teléfono, tableta o computadora sin instalar nada:
1. Haz clic en **[Usar plantilla en 1 clic (`copalero/didxa-starter`)](https://github.com/copalero/didxa-starter/generate)** para crear tu propio repositorio de contenido ya configurado con GitHub Pages gratis (\$0/mes).
2. En tu nuevo repositorio, ve a **Settings → Pages** y elige **GitHub Actions** como fuente (**Source**).
3. Entra a `portals/my-site/content/<essays|posts|pages>/` y haz clic en **Add file → Create new file** (o abre un archivo `.md` existente y haz clic en el ícono de lápiz **Edit**).
3. Agrega un encabezado YAML mínimo (solo `title` es obligatorio):
   ```yaml
   ---
   title: "Tu título aquí"
   summary: "Resumen breve de una oración para tarjetas, SEO y feeds."
   publishedAt: 2026-12-30
   tags: [ensayo, oaxaca]
   ---
   ```
4. Escribe tu texto en Markdown y haz clic en **Commit changes**. GitHub Actions valida los enlaces, compila el sitio y lo publica automáticamente en cerca de un minuto.

### Opción B — En tu terminal local (vista previa en vivo y herramientas completas)
1. Instala **[Node.js 22+](https://nodejs.org/)** y **Git** una sola vez en tu computadora.
2. Abre **Terminal** (macOS), **Windows Terminal / PowerShell** (Windows) o la terminal de VS Code, entra a la carpeta de tu repositorio de contenido y ejecuta `npm install` una vez.
3. Usa la CLI de Didxa:
   ```bash
   # Crear un nuevo borrador con fecha y slug automático
   npx didxa new essay "Mi primer ensayo" --portal mi-portal --content .

   # Vista previa en vivo en tu navegador (incluye borradores)
   npx didxa dev --content . --out dist

   # Verificar enlaces internos, feeds y URLs persistentes
   npx didxa check --content .

   # Compilar para producción y registrar URLs en url-ledger.json
   npx didxa build --content . --out dist --update-ledger
   ```

## 3. Estructura de carpetas de un repositorio de contenido

```text
<tu-repositorio-de-contenido>/
  portals/
    <id-del-portal>/
      portal.yaml              # Configuración del portal (id, title, baseUrl, language, nav, ogImage)
      redirects.yaml           # Redirecciones permanentes 301 (opcional)
      url-ledger.json          # Registro automático de URLs persistentes
      content/
        essays/*.md            # -> /essays/<slug>/
        posts/*.md             # -> /posts/<slug>/
        releases/*.md          # -> /releases/<proyecto>/<version>/
        rooms/*.md             # -> /rooms/<slug>/ (modo pantalla completa layout: canvas)
        pages/*.md             # -> /<slug>/
      islands/*.ts             # Islas interactivas en TypeScript empaquetadas con Vite
      theme/
        theme.css              # Sobrescritura de colores, tipografía y espaciado
        fonts/*.woff2          # Fuentes autoalojadas sin depender de CDNs externos
        layouts.ts             # Sobrescritura opcional de menús y estructura HTML completa
      static/                  # Archivos copiados tal cual a la raíz (favicon.svg, imágenes)
```

**Carpetas con imágenes (page bundles):** Si un artículo tiene fotografías o diagramas, guarda el texto en `content/essays/<slug>/index.md` y coloca las imágenes junto a `index.md`.

## 4. Publicar desde Google Docs

1. **Exportación manual:** En Google Docs ve a **Archivo → Descargar → Markdown (`.md`)**, mueve el archivo a `portals/<id>/content/<sección>/<slug>.md`, elimina cualquier `# Título` duplicado al inicio, agrega el bloque YAML (`title`, `summary`, `publishedAt`) y haz commit.
2. **Sincronización automática (`didxa sync`):** Configura `sync.yaml` con el ID de tu carpeta en Google Drive y ejecuta `npx didxa sync --content .` para importar tus documentos manteniendo sus URLs intactas en futuras ediciones.

## 5. Personalizar diseño, menús y modo `layout: canvas`

- **Colores y tipografía:** Sobrescribe las variables CSS (`--dx-bg`, `--dx-fg`, `--dx-accent`, `--dx-font-heading`, etc.) en `portals/<id>/theme/theme.css`.
- **Menús y estructura completa:** Crea `portals/<id>/theme/layouts.ts` para reemplazar por completo el encabezado, menús (por ejemplo, pasar a un menú lateral) y pie de página.
- **Experiencias a pantalla completa:** Agrega `layout: canvas` en el encabezado YAML de cualquier página para eliminar los menús del portal y ocupar el 100% de la pantalla.

## 6. Renombrar una URL sin romper enlaces

Si cambias el nombre de un artículo publicado y `didxa build` avisa `PERSISTENT_URL_DROPPED`:
1. Agrega `aliases: ["/ruta/anterior/"]` al encabezado YAML del artículo (o una regla en `redirects.yaml`).
2. Ejecuta `npx didxa build --content . --out dist --update-ledger`.

## 7. Comunidad y muestra de sitios

¿Creaste un sitio, archivo comunitario, diccionario bilingüe o revista con Didxa? Compártelo en **[GitHub Discussions → Show and tell](https://github.com/copalero/didxa/discussions/categories/show-and-tell)**.
