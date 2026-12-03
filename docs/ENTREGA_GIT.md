# Entrega en Git

Procedimiento para subir a GitHub el trabajo posterior al 23 de octubre de 2026. El paquete se aplica sobre el último commit de `main` (`cc7b36a`, 23 de octubre) y deja el repositorio con la estructura del anexo F del informe final. Cada integrante sube su parte con su propia identidad de Git, de modo que `git shortlog -sne` muestre a los dos autores.

El historial existente no se reescribe: los 7 commits de octubre quedan como están y los cambios nuevos se agregan encima.

## 1. Contenido del paquete

| Archivo | Contenido |
| --- | --- |
| `parche_renato.patch` | Servidor (`server/`), base de datos, operación (`ops/`, `docker-compose*.yml`, configuración de Nginx), documentación (`docs/`, `README.md`) y limpieza de `Documentos/`. |
| `parche_tomas.patch` | Cliente web hasta el 1 de diciembre: `client/src`, `client/index.html`, `client/public` (favicon) y la configuración de ESLint y Prettier de `client/`. |
| `parche_mejoras_cliente.patch` | Pantallas del cliente web de las mejoras M-01 a M-04 (catálogo, tienda, pedidos, cierre y cancelación de visitas), escritas por Claude a pedido de Renato. Se aplica **sobre** `parche_tomas.patch`. |
| `repositorio_final.zip` | El repositorio completo tal como queda al aplicar los tres parches. Sirve para comprobar el resultado y, si Git no funciona, para copiar los archivos a mano. |
| `ENTREGA_GIT.md` | Este documento. |

`parche_renato.patch` y `parche_tomas.patch` tocan carpetas distintas. `parche_mejoras_cliente.patch` modifica archivos que cambia `parche_tomas.patch`, por eso Tomás sube primero y Renato aplica el tercer parche después de traer lo de Tomás. Así las pantallas nuevas quedan a nombre de Renato, que las pidió, y no de Tomás, que no las escribió. Ningún parche incluye archivos `.env`, `node_modules` ni certificados.

Los parches se generaron contra `cc7b36a`. Si `main` cambió desde entonces, `git apply` lo avisa (sección 9).

## 2. Antes de empezar

1. **Permiso de escritura.** Renato invita a Tomás en GitHub (repositorio, *Settings*, *Collaborators*, *Add people*, permiso *Write*) y Tomás acepta la invitación que le llega por correo.
2. **Identidad de Git.** Cada uno usa el correo de su cuenta de GitHub. GitHub atribuye el commit a la cuenta cuyo correo coincide; si no coincide, el commit queda sin perfil. Sirve también el correo privado `ID+usuario@users.noreply.github.com` que GitHub muestra en *Settings*, *Emails*.
3. **Git instalado.** `git --version` debe responder. En macOS se instala con `xcode-select --install`.
4. **Autenticación.** Al ejecutar `git push`, Git pide el usuario de GitHub y un token de acceso personal (*Settings*, *Developer settings*, *Personal access tokens*) en lugar de la clave. Si está instalado GitHub CLI, basta `gh auth login` una vez.
5. **Ubicación de los parches.** Los comandos suponen que están en `~/Downloads`. Si están en otra carpeta, se cambia la ruta.

## 3. Los commits

Se hacen por grupos de carpetas para que cada commit cuente una sola cosa. Los mensajes siguen el formato Conventional Commits en español (`tipo(alcance): descripción`), definido en la sección 8.3 del informe. Cada mensaje termina con una línea `Co-Authored-By: Claude`, que deja en el historial el uso de IA que declara el anexo A del informe. Las pantallas de las mejoras M-01 a M-04 las escribió Claude a pedido de Renato; Tomás debe revisarlas antes de la presentación y no figura como autor de ese commit. Si un cambio lo hicieron los dos juntos, se agrega al final del mensaje la línea `Co-authored-by: Nombre <correo>` de la otra persona, solo si es cierto.

| Commit | Quién | Carpetas |
| --- | --- | --- |
| `feat(cliente)` catálogo, tienda, pedidos, cierre y cancelación de visitas (M-01 a M-04) | Renato, con Claude | `client/src` (parche de mejoras) |
| `feat(servidor)` boletas, pagos manuales, capas, paginación y mejoras M-01 a M-04 | Renato | `server/db`, `server/src` |
| `chore(servidor)` ESLint y Prettier | Renato | configuración y `package.json` de `server/` |
| `test(servidor)` 93 pruebas y concurrencia | Renato | `server/tests` |
| `feat(ops)` respaldo, restauración y HTTPS | Renato | `ops`, `docker-compose*.yml`, `client/nginx*.conf`, `client/vite.tunel.config.js`, `.env.example`, `.gitignore` |
| `docs` documentos técnicos y guías | Renato | `README.md`, `docs/*.md` |
| `docs` diagramas, capturas y evidencias | Renato | `docs/diagramas`, `capturas`, `evidencias`, `verificacion` |
| `docs` informe, gestión, video e histórico | Renato | el resto de `docs/` |
| `chore` limpieza de `Documentos/` | Renato | dos archivos de 1 byte y el nombre del informe de avance |
| `feat(cliente)` pantallas de pagos manuales | Tomás | `client/src` |
| `chore(cliente)` ESLint y Prettier | Tomás | configuración y `package.json` de `client/` |
| `feat(cliente)` favicon | Tomás | `client/index.html`, `client/public` |

## 4. Opción A (recomendada): cada integrante desde su computador

Primero sube Tomás; después, Renato (el parche de mejoras del cliente se aplica sobre lo de Tomás).

### 4.1 Tomás

Preparar la copia y aplicar el parche. `git log -1 --format=%h` debe responder `cc7b36a`. Se reemplaza `CORREO_DE_SU_CUENTA_DE_GITHUB` por el correo de la cuenta de Tomás. Si Tomás ya tiene una copia del repositorio, en lugar de las dos primeras líneas ejecuta `git pull origin main` dentro de ella:

```bash
git clone https://github.com/renatofhuaiquil-lab/conexsur.git Conexsur
cd Conexsur
git config user.name  "Tomás Galdames"
git config user.email "CORREO_DE_SU_CUENTA_DE_GITHUB"
git apply --whitespace=nowarn ~/Downloads/parche_tomas.patch
git status --short | head -5
```

Confirmar los cambios. Al terminar, `git status --short` no debe mostrar nada:

```bash
CO="Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Wf5zz8JdmSiYcGxtA9ezTr"

git add client/src
git commit -m "feat(cliente): pantallas de pagos manuales y mejoras de la interfaz" \
  -m "Pantalla Pagos del administrador con revisión de comprobantes y rendición de efectivo, pago por transferencia en el portal, registro de efectivo en la visita y en la ficha del cliente, aviso al superar el máximo de rechazos (D-01), manejo de errores y formato con Prettier." \
  -m "$CO"

git add client/eslint.config.js client/.prettierrc.json client/.prettierignore client/package.json client/package-lock.json
git commit -m "chore(cliente): configura ESLint y Prettier" \
  -m "Reglas de ESLint, formato con Prettier y los scripts lint, format y format:check." \
  -m "$CO"

git add client/index.html client/public
git commit -m "feat(cliente): agrega el favicon" \
  -m "Ícono SVG del sistema y su enlace en index.html. La prueba de humo del cliente (docs/verificacion/humo_pantallas.py) comprueba que responda." \
  -m "$CO"

git status --short
```

Subir:

```bash
git push origin main
```

### 4.2 Renato

Preparar la copia (después de que Tomás subió) y aplicar los dos parches. `git log -3` debe mostrar los commits de Tomás arriba de `cc7b36a`, y `git status --short` debe listar archivos modificados y nuevos:

```bash
git clone https://github.com/renatofhuaiquil-lab/conexsur.git Conexsur
cd Conexsur
git config user.name  "Renato Huaiquil"
git config user.email "renatofhuaiquil@gmail.com"
git log -3 --format='%h  %an  %s'
git apply --whitespace=nowarn ~/Downloads/parche_renato.patch
git apply --whitespace=nowarn ~/Downloads/parche_mejoras_cliente.patch
git status --short | head -5
```

Confirmar los cambios en grupos. Al terminar, `git status --short` no debe mostrar nada:

```bash
CO="Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Wf5zz8JdmSiYcGxtA9ezTr"

git add client/src
git commit -m "feat(cliente): catálogo, tienda, pedidos, cierre y cancelación de visitas (M-01 a M-04)" \
  -m "Pantallas del administrador (catálogo y pedidos), del portal (tienda y mis pedidos) y de visitas (cierre por el técnico y cancelación por el cliente). Las escribió Claude a pedido de Renato; Tomás debe revisarlas." \
  -m "$CO"

git add server/db server/src server/.env.example
git commit -m "feat(servidor): boletas, pagos manuales, capas, paginación y mejoras M-01 a M-04" \
  -m "Migración 003 con pagos por transferencia (comprobante) y efectivo (recibo) y migración 004 con cierre y cancelación de visitas, catálogo de productos y pedidos; módulos boletas, pagos, productos y pedidos; separación en rutas, controlador, servicio y repositorio en los 11 módulos; paginación de los listados y variables de la cuenta de transferencia." \
  -m "$CO"

git add server/eslint.config.js server/.prettierrc.json server/.prettierignore server/package.json server/package-lock.json
git commit -m "chore(servidor): configura ESLint y Prettier" \
  -m "Reglas de ESLint, formato con Prettier y los scripts lint, format y format:check." \
  -m "$CO"

git add server/tests
git commit -m "test(servidor): 93 pruebas automáticas y experimentos de concurrencia" \
  -m "Pruebas sobre PostgreSQL real (autenticación, clientes, visitas, cierre y cancelación de visitas, pagos, pedidos, paginación y utilidades) y verificación de concurrencia en server/tests/verificacion." \
  -m "$CO"

git add ops docker-compose.yml docker-compose.https.yml client/nginx.conf client/nginx.https.conf .env.example .gitignore client/vite.tunel.config.js
git commit -m "feat(ops): respaldo diario, prueba de restauración y configuración HTTPS" \
  -m "Servicio de respaldo con retención de 7 copias, scripts de restauración y de prueba, complemento docker-compose.https.yml, límite de 6 MB para comprobantes en Nginx y certificados fuera del repositorio." \
  -m "$CO"

git add README.md docs/*.md
git commit -m "docs: arquitectura, API, modelo de datos, pagos, pruebas y guías" \
  -m "Documentos técnicos en Markdown con el sistema tal como está implementado, guía de inicio, guía de despliegue con HTTPS y procedimiento de entrega." \
  -m "$CO"

git add docs/diagramas docs/capturas docs/evidencias docs/verificacion
git commit -m "docs: diagramas, capturas y evidencias de verificación" \
  -m "9 diagramas con sus fuentes, 26 capturas del sistema, salidas de npm test y de calidad, y scripts con salidas de la verificación de restricciones y de concurrencia." \
  -m "$CO"

git add -A docs
git commit -m "docs: informe final, gestión ágil, video y archivo histórico" \
  -m "Informe final, formulario de la guía 2.6, Gestión Ágil 1.3, video de demostración y versiones anteriores movidas a docs/historico." \
  -m "$CO"

git add -A Documentos "Documentos Fase 1 y 2"
git commit -m "chore: elimina archivos vacíos y renombra el informe de avance" \
  -m "Elimina Documentos Fase 1 y 2 y Documentos/Words (1 byte, creados desde la web de GitHub) y quita el sufijo (1) del informe de avance." \
  -m "$CO"

git status --short
```

Subir:

```bash
git push origin main
```

## 5. Opción B: un solo computador

Sirve si solo un computador puede subir al repositorio (el acuerdo del 26 de noviembre fue usar el de Tomás). La sesión de GitHub y la identidad de Git de ese computador son las de Tomás; los commits de Renato conservan a Renato como autor mediante las variables `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL`. En GitHub el commit aparece como escrito por Renato y confirmado por Tomás.

Usar la opción B solo para cambios que Renato escribió o revisó: el autor del commit debe corresponder a quien hizo el trabajo.

1. Preparar la copia y aplicar el parche de Tomás. Se reemplaza `CORREO_DE_SU_CUENTA_DE_GITHUB` por el correo de la cuenta de Tomás, y `git log -1 --format=%h` debe responder `cc7b36a`:

```bash
git clone https://github.com/renatofhuaiquil-lab/conexsur.git Conexsur
cd Conexsur
git config user.name  "Tomás Galdames"
git config user.email "CORREO_DE_SU_CUENTA_DE_GITHUB"
git log -1 --format=%h
git apply --whitespace=nowarn ~/Downloads/parche_tomas.patch
git status --short | head -5
```

2. Commits de Tomás: ejecutar primero esta línea y después el bloque de la sección 4.1 (Confirmar los cambios):

```bash
unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL
```

3. Aplicar los parches de Renato, encima de los commits de Tomás:

```bash
git apply --whitespace=nowarn ~/Downloads/parche_renato.patch
git apply --whitespace=nowarn ~/Downloads/parche_mejoras_cliente.patch
git status --short | head -5
```

4. Commits de Renato: ejecutar primero esta línea y después el bloque de la sección 4.2 (Confirmar los cambios en grupos):

```bash
export GIT_AUTHOR_NAME="Renato Huaiquil" GIT_AUTHOR_EMAIL="renatofhuaiquil@gmail.com"
```

5. Subir con `git push origin main`.

## 6. Evidencia del aporte por autor

Cuando los dos grupos de commits estén en GitHub, se guarda la salida de Git en el repositorio. Es el registro fechado del reparto por autor que pide la medida 3 de la sección 8.3 del informe. Lo ejecuta cualquiera de los dos desde su copia:

```bash
git pull origin main
CO="Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Wf5zz8JdmSiYcGxtA9ezTr"
git shortlog -sne main > docs/evidencias/git_shortlog.txt
git log --reverse --date=short --format='%h  %ad  %an <%ae>  %s' main > docs/evidencias/git_log.txt
git add docs/evidencias/git_shortlog.txt docs/evidencias/git_log.txt
git commit -m "docs(evidencias): agrega la salida de git shortlog y git log tras la entrega" -m "$CO"
git push origin main
```

`git_shortlog.txt` cuenta los commits por autor y `git_log.txt` lista cada commit con su fecha y su autor. Ninguno de los dos prueba quién escribió cada línea: el reparto por área del trabajo anterior al 1 de diciembre no se puede atribuir por commit, y el informe lo dice así (sección 7.2).

## 7. Actualizar el informe

El informe describe el estado al 1 de diciembre de 2026, antes de subir el paquete. Después de la subida se corrige lo siguiente en el documento Word (`docs/informe/Informe_Final_Proyecto_APT_CONEXSUR.docx`) y se vuelve a guardar el PDF:

| Sección y fila | Cambiar por |
| --- | --- |
| 8.1, *Ramas, etiquetas y pull requests* | Una rama (main) y dos etiquetas (etapa-2 y entrega-final). Sin pull requests. |
| 8.1, *Historial* | Los 7 commits de octubre, todos de la cuenta renatofhuaiquil-lab, y los commits de la entrega, de las cuentas de Renato y de Tomás (fecha de la subida y cantidad según `git_log.txt`). |
| 8.1, *Lo que falta en GitHub* | Nada del trabajo descrito en este informe falta en GitHub. |
| 8.1, *Paquete preparado* | Subido el (fecha). Ver docs/evidencias/git_log.txt. |
| 7.3, *Historial de Git por autor* | Los commits de la entrega tienen dos autores (docs/evidencias/git_shortlog.txt). El trabajo anterior al 1 de diciembre no se puede atribuir por commit. Estado: Parcial. |
| 8.3, *Autoría*, *Etiquetas* y las tres primeras medidas | Cumplida para los commits de la entrega. |
| 8.3, *Commits* | Cumplida en los commits de la entrega; los 7 de octubre no la siguen. |
| 8.4, última oración | Eliminar «las secciones 7.3 y 8.1 se actualizan con el resultado de la subida». |

Después se reemplazan los dos archivos del informe en `docs/informe/` y se sube el cambio. El informe se entrega con la fecha en que quede en el repositorio.

## 8. Etiquetas

Al final, cuando el informe actualizado ya esté en `main`, se marcan las dos etapas. `etapa-2` queda sobre el commit del 14 de octubre (`f89c89e`) y `entrega-final` sobre el último commit:

```bash
git tag -a etapa-2 f89c89e -m "Etapa 2: base del proyecto (API, esquema y cliente), publicada el 14 de octubre de 2026"
git tag -a entrega-final -m "Entrega final del proyecto CONEXSUR (Capstone PTY4614)"
git push origin etapa-2 entrega-final
```

## 9. Comprobación

```bash
git log --format='%h  %an <%ae>  %s' | head -30
git shortlog -sne main
git ls-remote --tags origin
git fetch origin && git diff --stat HEAD origin/main
```

El primer comando lista los últimos commits con su autor; el segundo cuenta los commits por autor (deben figurar Renato y Tomás); el tercero lista las etiquetas del repositorio remoto (`etapa-2` y `entrega-final`), y el último no debe mostrar diferencias. Para comparar con el paquete, se descomprime `repositorio_final.zip` y se comparan las carpetas (los archivos de la sección 6 y el informe actualizado figuran como diferencia, porque se crearon después):

```bash
unzip -q ~/Downloads/repositorio_final.zip -d ~/Downloads/final
diff -rq --exclude=.git Conexsur ~/Downloads/final/Conexsur
```

## 10. Cambios posteriores

Una vez entregado el paquete, cada cambio nuevo sigue las convenciones de la sección 8.3 del informe: una rama por tarjeta con el nombre `tipo/HU-NN-descripción`, un pull request que enlaza la tarjeta y explica qué cambia y cómo se probó, y revisión de la otra persona antes de unir a `main`.

```bash
git switch -c fix/HU-14-mensaje-de-error
git push -u origin fix/HU-14-mensaje-de-error
```

Los cambios y sus commits se hacen entre los dos comandos. Después se abre el pull request en GitHub y se pide la revisión a la otra persona.

## 11. Problemas frecuentes

| Síntoma | Causa y solución |
| --- | --- |
| `error: patch failed` o `does not apply` | Para `parche_mejoras_cliente.patch`: Renato aplicó el parche antes de que Tomás subiera sus commits; ejecutar `git pull origin main` y repetir. En los demás casos, `main` cambió después de preparar el paquete. Comprobar con `git log -1 --format=%h` (debe ser `cc7b36a` antes de aplicar). Si hay otro commit, avisar antes de seguir; como alternativa se copian los archivos de `repositorio_final.zip`. |
| `git add docs/*.md` responde `no matches found` | El comando se ejecutó fuera de la raíz del repositorio. Ejecutar `cd Conexsur`. |
| `git push` responde `rejected ... fetch first` | La otra persona subió antes. Ejecutar `git pull --rebase origin main` y repetir `git push origin main`. No usar `--force`. |
| `git push` responde 403 | La cuenta no tiene permiso de escritura: Tomás no aceptó la invitación (sección 2). |
| El commit aparece sin foto ni perfil en GitHub | El correo de `git config user.email` no es el de la cuenta de GitHub. Corregirlo antes de seguir; los commits ya subidos no se reescriben. |
| Algo salió mal antes del `git push` | Se descarta lo local y se parte de nuevo: `git reset --hard origin/main` y se aplica otra vez el parche. Solo antes de subir. |
| `git status` muestra archivos al terminar los commits | Quedó un grupo sin confirmar. Revisar con `git status --short` y agregarlo al commit de la carpeta que corresponda. |

Reglas que no cambian: no se suben archivos `.env` ni certificados, no se usa `git push --force` y no se reescribe el historial publicado.
