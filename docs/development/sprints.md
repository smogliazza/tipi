# Sprints pendientes

> Estado: **plan, nada ejecutado** (2026-11-20). Para avanzar con uno, pedilo por su id, por ejemplo: «arrancá **OPS-01**». Al terminarlo se marca acá con el PR que lo cerró.

## Prioridades

| Prioridad | Significa |
|-----------|-----------|
| **P0** | Antes de publicar en redes o de la presentación. Riesgo de perder datos, bloquea usuarios o cuesta plata. |
| **P1** | Mejora clara del producto o del costo. Hacer en las próximas semanas. |
| **P2** | Importante, pero puede esperar o necesita diseño antes. |
| **P3** | En pausa por decisión propia. Se revisa más adelante. |

Tamaño: **S** = unas horas · **M** = uno o dos días · **L** = varios días, con migración o ADR.

## Resumen

| Id | Nombre | Categoría | Prioridad | Tamaño | Depende de |
|----|--------|-----------|-----------|--------|------------|
| [OPS-01](#ops-01--desplegar-lo-último-y-verificar) | Desplegar lo último y verificar | Operación | P0 | S | — |
| [OPS-02](#ops-02--backups-fuera-del-servidor) | Backups fuera del servidor | Operación | P0 | S | OPS-01 |
| [LAN-01](#lan-01--listo-para-público) | Listo para público | Lanzamiento | P0 | M | OPS-01 |
| [OPS-03](#ops-03--mudanza-a-ampere-a1) | Mudanza a Ampere A1 | Operación | P1 | S | OPS-02 |
| [OPS-04](#ops-04--monitoreo-y-alertas) | Monitoreo y alertas | Operación | P1 | S | OPS-01 |
| [DOC-01](#doc-01--guía-de-despliegue-en-oracle) | Guía de despliegue en Oracle | Documentación | P1 | S | — |
| [IA-01](#ia-01--caché-de-traducciones-de-larga-vida) | Caché de traducciones de larga vida | Costo de IA | P1 | M | — |
| [IA-02](#ia-02--banco-de-ejercicios-compartido) | Banco de ejercicios compartido | Costo de IA | P1 | L | IA-01 (ADR) |
| [LAN-02](#lan-02--presentación-a-plan-ceibal) | Presentación a Plan Ceibal | Lanzamiento | P1 | M | LAN-01 |
| [IA-03](#ia-03--medir-uso-y-costo) | Medir uso y costo | Costo de IA | P2 | S | IA-01 |
| [PRD-01](#prd-01--varios-significados-por-palabra) | Varios significados por palabra | Producto | P2 | L | — |
| [PRD-02](#prd-02--repaso-del-mes-historia-con-palabras-dominadas) | Repaso del mes: historia con palabras dominadas | Producto | P1 | L | — |
| [PRD-03](#prd-03--pista-que-evoluciona-traducción--definición) | Pista que evoluciona: traducción → definición | Producto | P1 | M | — |
| [TEC-01](#tec-01--mantenimiento-de-ci-y-dependencias) | Mantenimiento de CI y dependencias | Técnica | P2 | S | — |
| [TEC-02](#tec-02--actualizaciones-en-pausa) | Actualizaciones en pausa | Técnica | P3 | M | — |

**Orden recomendado:** OPS-01 → OPS-02 → LAN-01 → DOC-01 → IA-01 → IA-02 → OPS-03 / OPS-04 → LAN-02 → el resto. PRD-02 y PRD-03 pueden ir en paralelo a IA-01/IA-02; conviene PRD-03 antes que PRD-02, así el repaso del mes ya usa definiciones.

---

## Operación

### OPS-01 · Desplegar lo último y verificar

**P0 · S · Necesito de vos:** ejecutar comandos en el servidor y pasarme la salida.

- `git pull && make prod-backup && make prod-up` en `/opt/tipi`, para que entren la elección de significado, el prompt `exercises/v2` y el arreglo del backup.
- Revisar que `.env.prod` no fije `PROMPT_VERSION_EXERCISES=v1`.
- `crontab -l`: que la línea del backup use `/opt/tipi` y escriba el log.
- Desde tu compu: `make smoke URL=https://tipi-uy.duckdns.org`.

**Listo cuando:** el smoke test pasa, `make prod-backup` deja un `.dump` que pasa `make prod-restore-check`, y al día siguiente el log del cron muestra "Backup listo".

### OPS-02 · Backups fuera del servidor

**P0 · S · Depende de:** OPS-01 · **Necesito de vos:** elegir el destino.

Hoy los backups quedan en el mismo disco que la base: si se pierde la VM, se pierden con ella.

- Destino propuesto: **Oracle Object Storage**, gratis hasta 20 GB y en la misma cuenta. Alternativa: copiarlos a tu compu con `rsync`.
- Script `scripts/offsite-backup.sh` que sube el último `.dump` después del backup nocturno, con su propia retención (por ejemplo 30 días).
- Credenciales con permiso **solo de escritura** en el bucket, fuera del repo.
- Prueba mensual documentada: bajar un backup y `make prod-restore-check` con ese archivo.
- Actualizar `docs/operations/backup-restore.md`.

**Listo cuando:** el backup de esta noche aparece en el destino y se restauró con éxito en una base aparte.

### OPS-03 · Mudanza a Ampere A1

**P1 · S · Depende de:** OPS-02, para tener una copia afuera antes de mudar · **Necesito de vos:** crear la instancia en la consola de Oracle.

Solo si TIPI sigue en la micro de 1 GB.

- Crear la A1 (2 OCPU / 12 GB) en la misma subnet. Docker, git, make, `iptables` antes del REJECT.
- Mismo `.env.prod`, para que sigan valiendo las sesiones y las suscripciones de push.
- Backup en la micro → restaurar en la A1 → actualizar la IP en DuckDNS → certificado nuevo.
- Terminar la micro (con su disco) y borrar la Security List `tipi-base`.

**Listo cuando:** TIPI responde desde la A1 con los datos de antes y la micro ya no existe.

### OPS-04 · Monitoreo y alertas

**P1 · S · Depende de:** OPS-01 · **Necesito de vos:** crear cuentas gratuitas, si elegís servicios externos.

- Chequeo externo cada 5 minutos de `/api/v1/health/ready`, con aviso por email si cae. Por ejemplo UptimeRobot, con plan gratis.
- Aviso si el backup nocturno no corre: un *ping* al terminar el cron (Healthchecks.io gratis) o un email desde el script.
- Rotación de logs de Docker (`max-size` y `max-file` en `compose.prod.yaml`) para no llenar el disco.
- Aviso de disco por encima del 80 %.
- Documentarlo en `docs/operations/`.

**Listo cuando:** apagar el backend a propósito genera un aviso, y un cron que falla también.

---

## Lanzamiento

### LAN-01 · Listo para público

**P0 · M · Depende de:** OPS-01 · **Necesito de vos:** acceso a Google Cloud Console y a Groq, y decidir sobre la demo.

- **Google OAuth "In production":** con *Testing* solo entran los usuarios de prueba cargados a mano. La pantalla de consentimiento pide **página de inicio** y **política de privacidad** públicas.
- **Páginas públicas `/privacidad` y `/terminos`:** cortas y en español, a partir de `docs/security/privacy-and-threat-model.md`, enlazadas desde la portada y el pie. Tienen que cubrir que hay menores de edad (Plan Ceibal) y que lo que se traduce se manda a un proveedor de IA sin datos personales.
- **Tope de gasto mensual** en la consola de Groq, y revisar los límites por usuario (`RATE_LIMIT_TRANSLATIONS_*`).
- **Demo:** decidir si `DEMO_MODE=true` en producción. Si sí, `DEMO_MODE_ALLOW_IN_PRODUCTION=true`; las cuentas de prueba se borran solas.
- Revisar las cabeceras de seguridad con el smoke test y pasar la página por un validador de accesibilidad.

**Listo cuando:** una cuenta de Google cualquiera, que no esté en la lista de prueba, puede entrar; hay tope de gasto; las páginas legales están publicadas.

### LAN-02 · Presentación a Plan Ceibal

**P1 · M · Depende de:** LAN-01 · **Necesito de vos:** fecha, formato y qué piden.

- Recorrido de demostración de 5 minutos: traducir, guardar, practicar, notificaciones y progreso. Con cuenta de demo y palabras de ejemplo útiles para aula.
- Una página o PDF de una carilla: qué es TIPI, para quién, privacidad, accesibilidad (WCAG 2.1 AA verificado con axe), costo por estudiante (estimación de IA-03) y hoja de ruta.
- Capturas en celular y escritorio, en modo claro y oscuro.
- Revisar textos para edades escolares; por ejemplo, que la explicación del repaso se entienda a los 10–12 años.

**Listo cuando:** existe el material y el recorrido funciona en producción sin depender de tu cuenta personal.

---

## Costo de IA

### IA-01 · Caché de traducciones de larga vida

**P1 · M · Necesito de vos:** nada.

Hoy la caché de traducciones se comparte entre usuarios, pero vence a 30 días y depende del proveedor.

- **ADR-0021**, que cubre IA-01 e IA-02: contenido compartido, privacidad y números. Las palabras agregadas a mano nunca se comparten.
- Vencimiento de **180 días que se renueva con cada uso**: `expires_at` se corre en cada acierto de caché.
- **El proveedor deja de ser parte de la clave de búsqueda.** Queda guardado como dato, y cambiar de Groq a otro no tira lo guardado. Requiere una migración de Prisma para el índice único.
- `TRANSLATION_CACHE_TTL_DAYS=180` por defecto, y documentar el cambio en `docs/database/`.
- Tests: renovación, vencimiento, búsqueda que no depende del proveedor y que el origen se siga verificando bien al guardar.

**Listo cuando:** una traducción usada una vez por semana no vence nunca, y una que nadie usa en 6 meses se borra.

### IA-02 · Banco de ejercicios compartido

**P1 · L · Depende de:** IA-01, que deja el ADR · **Necesito de vos:** nada.

- Tabla nueva **sin usuario** (`shared_exercises`), con la clave *idioma que se aprende + idioma nativo + término + significado*.
- Al practicar, se elige una variante que **esa persona no vio**; si hay varias, la menos usada.
- **Se genera una nueva solo cuando ya las vio todas**, con un tope de **8 por tipo**. Se piden 2–3 variantes por llamada al modelo.
- "Este ejercicio está mal" retira la variante **para todos**.
- Solo entran palabras que vienen del traductor (origen verificado); las agregadas a mano siguen privadas.
- El servicio Python acepta "N variantes por tipo"; el formato `exercise-v1` no cambia. Contrato, fixtures y `language-service-contract.md` en el mismo cambio.
- Los ejercicios que ya existen se mantienen; el banco arranca vacío.
- Tests: rotación sin repetir, tope, retiro global, privacidad de palabras manuales, y dos personas que guardan la misma palabra → una sola generación.

**Listo cuando:** con dos cuentas que practican la misma palabra, la segunda no genera llamadas al modelo hasta haber visto todas las variantes.

### IA-03 · Medir uso y costo

**P2 · S · Depende de:** IA-01 · **Necesito de vos:** nada.

- Script o comando `make stats` que muestre, por semana: traducciones, aciertos de caché (%), ejercicios generados vs. reutilizados, tokens y costo estimado (de `provider_usage_logs`).
- Sin datos personales: solo números agregados.
- Sirve para comprobar el ahorro de IA-01 e IA-02 y para el costo por estudiante de LAN-02.

**Listo cuando:** el comando muestra la tasa de reutilización antes y después de IA-02.

---

## Producto

### PRD-01 · Varios significados por palabra

**P2 · L · Necesito de vos:** aprobar el diseño antes de implementar.

Poder practicar *bark* = «ladrar» y *bark* = «corteza» como dos entradas, cada una con su calendario. Va en **dos etapas**:

1. **Diseño (S), sin código:**
   - Bocetos de cómo se ven dos entradas de la misma palabra en Guardadas, en el detalle, en el contador y en el mensaje "Ya está en tu biblioteca".
   - Cómo se pregunta en la práctica para que quede claro qué sentido se practica.
   - Qué pasa con la exportación.
2. **Implementación (L):**
   - Migración del índice único (`vocabulary_items_user_term_key` → término + significado).
   - API y OpenAPI, y la interfaz.
   - Regla en los ejercicios: el otro significado de la misma palabra nunca es distractor ni respuesta ambigua.
   - Tests y documentación.

**Listo cuando:** se pueden guardar y practicar los dos sentidos sin preguntas ambiguas, y la biblioteca los muestra sin confusión.

### PRD-02 · Repaso del mes: historia con palabras dominadas

**P1 · L · Decidido (2026-11-20):** D1 b · D2 b · D3 a · D4 a, más abajo. **PRD-02a hecho** (ADR-0022); sigue PRD-02b.

**Idea:** un ejercicio nuevo que une varias palabras **dominadas** en un párrafo con sentido. Cada palabra dominada entra en este repaso **una vez por mes, 4 veces** (meses 1 a 4 después de dominarla). Así se sigue usando entre los repasos largos de la escalera (`… → 30 d → 180 d`).

#### Cómo funcionaría

- **Quién entra:** solo palabras en estado `mastered` (último escalón), no archivadas, del mismo par de idiomas.
- **Calendario propio:** al dominarse, la palabra queda con su primer repaso del mes a los 30 días y `consolidation_count = 0`. Cada repaso del mes hecho suma 1 y agenda el siguiente a +30 días; con 4 hechos, sale de este circuito. Lo calcula **NestJS**, como toda la repetición espaciada (AGENTS.md).
- **Armado:** se juntan las palabras que tocan este mes, de 2 a 6 por ejercicio. Si toca una sola, se suma alguna que toque en los próximos 7 días; si no hay ninguna, espera hasta que haya dos. Con más de 6, se arman varios ejercicios.
- **Largo del texto**, aproximado y con tolerancia de ±30 %:

  | Palabras | 2 | 3 | 4 | 5 | 6 |
  |----------|---|---|---|---|---|
  | Palabras del texto (aprox.) | 30 | 50 | 70 | 90 | 100 |

- **Qué hace la persona** (D1 b): lee el párrafo con **huecos numerados** y **escribe** la palabra de cada hueco. Junto a cada hueco va una pista: la **definición en el idioma que se aprende** si la palabra la tiene (PRD-03), o si no el significado en su idioma, el que eligió al guardarla. Sin banco de palabras: es recuperación activa, el ejercicio más exigente de TIPI. Se aceptan formas flexionadas (*barks*, *barked*) y un error de tipeo, como en `cloze`.
- **Resultado por palabra** (D2 b, lo decide NestJS):
  - **Correcta:** suma un repaso del mes (`consolidation_count + 1`) y agenda el siguiente a +30 días. La escalera no cambia.
  - **Con un error de tipeo:** cuenta como correcta, con calificación `hard`.
  - **Incorrecta o vacía:** es un **lapso**, como cualquier repaso fallado. Baja dos escalones (vuelve a "Repasando"), `lapse_count + 1`, y **sale del circuito mensual**. Si vuelve a dominarse, arranca otra vez con 4 repasos del mes (`consolidation_count = 0`).
- **Si no se hace** (D3 a): queda pendiente y se junta con las del mes siguiente. No se pierde ni cuenta como hecho.
- **Palabras ya dominadas al desplegar** (D4 a): entran todas. Su primer repaso del mes queda escalonado durante los primeros 30 días, para no juntar todo el primer día.
- **Dónde aparece:** en **Practicar**, una tarjeta "Repaso del mes" (con estrella) cuando hay uno disponible. El contador de pendientes no lo cuenta, para no mezclar. Opcional: el aviso diario lo menciona una vez.

#### ¿Python o Groq directo?

**Por el servicio Python**, que ya es quien llama a Groq. AGENTS.md lo exige: el backend nunca habla con proveedores de IA. Endpoint interno nuevo `POST /v1/stories`, con su contrato (JSON Schema + fixtures), prompt versionado `stories/v1` y reglas de calidad propias:

- cada término aparece exactamente una vez y queda como hueco `____N`, con sus **formas aceptadas** (1 a 5 por hueco, como `cloze`);
- el largo respeta la tabla;
- el texto está en el idioma que se aprende y es apto para todas las edades;
- en el texto no aparecen otras palabras del repaso fuera de los huecos.

Si la salida no cumple, se regenera una vez, como hoy con los ejercicios.

- **Modo demo** (identificado): arma el párrafo uniendo los ejemplos del diccionario demo de esas palabras.
- **Respaldo sin IA** (servicio caído): el mismo armado, con los ejemplos guardados de cada palabra y origen `fallback`, siempre etiquetado.
- **Costo:** una llamada por ejercicio y como mucho 4 repasos por palabra en toda su vida. Es acotado y se mide con IA-03.

#### Etapas

1. ✅ **PRD-02a · Diseño y ADR (S)** (hecho: [ADR-0022](../architecture/decisions/ADR-0022-repaso-del-mes.md), con boceto):
   - ADR-0022: calendario mensual, relación con la escalera (D2), formato del ejercicio y privacidad.
   - Boceto de la pantalla y textos.
2. **PRD-02b · Servicio Python (M):**
   - `POST /v1/stories`: esquemas Pydantic, prompt `stories/v1`, reglas de calidad, modo demo.
   - Contrato exportado con `make contracts`, fixtures, tests y `language-service-contract.md`.
3. **PRD-02c · Backend (L):**
   - Migración con el calendario del repaso del mes por palabra y una tabla de ejercicios de varias palabras (con sus palabras y el número de hueco de cada una).
   - Tipo de ejercicio nuevo `story_cloze`.
   - Endpoints `GET /reviews/monthly` y `POST /practice-sessions` con `kind: "monthly"` (o equivalente).
   - Evaluación por hueco (formas aceptadas + un error de tipeo), un intento por palabra en `review_attempts` y aplicación del lapso con `ladder-v1` (D2 b).
   - OpenAPI, `api-contracts.md`, `docs/database/` y tests e2e.
4. **PRD-02d · Frontend (M):**
   - Tarjeta en Practicar, ejercicio con un campo de texto por hueco (etiqueta "Hueco N: significado", accesible por teclado y lector de pantalla), resultado por hueco con la respuesta esperada y resumen.
   - Tests con axe y un E2E.
5. **PRD-02e · Verificación (S):**
   - Evaluación del prompt con Groq real (`make eval-language`) sobre casos de 2 a 6 palabras.
   - Medición de largo y calidad.
   - Capturas.

#### Decisiones (tomadas el 2026-11-20)

- **D1 · Qué hace la persona → (b) escribir cada palabra.** Descartadas: (a) huecos con banco de palabras; (c) preguntas de significado.
- **D2 · ¿Afecta la escalera? → (b) sí: fallar es un lapso** y la palabra vuelve a "Repasando". Acertar no cambia la escalera.
- **D3 · Si no completa el del mes → (a) queda pendiente** y se suma al mes siguiente.
- **D4 · Palabras ya dominadas hoy → (a) entran también**, escalonadas en los primeros 30 días después del despliegue.

**Listo cuando:** una palabra dominada aparece en 4 repasos del mes, uno por mes, siempre junto a otras 1 a 5 palabras, en un párrafo del largo esperado. En demo y sin IA también funciona, identificado.

### PRD-03 · Pista que evoluciona: traducción → definición

**P1 · M · Decidido (2026-11-20):** E1 a · E2 a · E3 a, más abajo. **PRD-03a y PRD-03b hechos**; sigue PRD-03c (frontend).

**Idea:** en los ejercicios de completar (`cloze`), la pista se vuelve más exigente a medida que la palabra avanza:

| Momento | Pista para *bark* (inglés → español) |
|---------|--------------------------------------|
| Primer ejercicio de completar (recién pasó de opción múltiple) | `Pista: ladrar`, la traducción, como hoy |
| Del siguiente en adelante | `Pista (en inglés): to make the short, loud sound that a dog makes`, una **definición en el idioma que se aprende**, sin la palabra |

Sirve para cualquier par de idiomas: la definición siempre va en el idioma que se aprende (francés → definición en francés).

#### Cómo funcionaría

- **De dónde sale la definición** (sin costo extra en el caso común):
  1. **Al traducir:** el prompt de traducción devuelve también una definición breve, para la traducción principal y para cada sentido. Queda en la caché compartida, así que cada palabra se paga una sola vez para todos.
  2. **Al guardar:** se guarda la definición **del significado elegido** en la palabra (campo nuevo `definition`). Así respeta la elección de «corteza» en lugar de «ladrar».
  3. **Palabras viejas o agregadas a mano:** la próxima vez que se generen sus ejercicios, el mismo lote pide la definición, sin una llamada aparte, y se guarda.
  4. **Sin definición** (servicio caído, sin IA): se sigue usando la traducción. Nunca queda un hueco sin pista.
- **Quién decide qué pista mostrar:** NestJS, al servir el ejercicio. La regla: hay definición si la palabra tiene una **y** ya respondió bien un ejercicio de completar desde su último lapso (E1 a + E2 a). En cualquier otro caso, la traducción. La pista deja de estar guardada en cada ejercicio y se arma a partir de la palabra, así los ejercicios ya existentes sirven igual, y también el banco compartido de IA-02.
- **Reglas de calidad** en Python para la definición:
  - no contiene el término ni sus formas (*bark*, *barks*, *barking*);
  - tiene como mucho unos 120 caracteres;
  - usa vocabulario simple, según el nivel de la persona;
  - corresponde al sentido elegido.

  Si no cumple, se descarta y se usa la traducción.
- **Pantalla:** "Pista (en inglés): …", con `lang="en"` para el lector de pantalla, y el botón **«Ver en español»** (E3 a). Al tocarlo se muestra la traducción y la respuesta correcta cuenta como `hard` ("Me costó"); nunca la vuelve incorrecta. El backend registra que se usó (un campo en el intento) y la calificación la decide él, no el cliente.
- **Repaso del mes (PRD-02):** como las palabras ya están dominadas, sus huecos usan la definición. Ese plan cambia la pista de traducción a definición.

#### Etapas

1. ✅ **PRD-03a · Servicio Python (M)** (hecho, rama `prd-03a-definiciones`):
   - `translate/v2`, con `definition` en la principal y en cada sentido. Es un cambio aditivo del contrato: las respuestas viejas siguen siendo válidas.
   - `exercises/v3`, que devuelve `definition` por palabra cuando se pide.
   - Reglas de calidad y definiciones del diccionario demo.
   - Contratos con `make contracts`, fixtures y tests.
2. ✅ **PRD-03b · Backend (M)** (hecho, rama `prd-03b-pista`):
   - Migración: `vocabulary_items.definition` (nullable, en el idioma que se aprende).
   - Guardarla al crear desde una traducción (verificada contra la caché, como el origen) y al generar ejercicios.
   - Elegir la pista al servir (E1 a, E2 a) y registrar en el intento si se pidió la traducción (E3 a → `hard`).
   - Exponerla en el detalle de la palabra, editable a mano.
   - Que la exportación la incluya.
   - OpenAPI, `docs/database/` y tests e2e.
3. **PRD-03c · Frontend (S):**
   - Etiqueta de la pista con su idioma.
   - Botón "Ver en español" (E3 a).
   - Definición visible y editable en el detalle de la palabra.
   - Tests con axe.
4. **PRD-03d · Verificación (S):**
   - Evaluar las definiciones con Groq real sobre palabras del diccionario: que no filtren la respuesta y que sean entendibles a nivel A2–B1.

#### Decisiones (tomadas el 2026-11-20)

- **E1 · Cuándo pasa a la definición → (a).**
  - (a) **Después del primer ejercicio de completar respondido bien**, *recomendado*: es literal a lo que pediste y no depende de la escalera.
  - (b) Por escalón: el escalón 2 lleva traducción y del 3 en adelante, definición.
- **E2 · Después de un lapso → (a).**
  - (a) El primer completar vuelve a tener traducción y después otra vez definición, *recomendado*.
  - (b) Sigue con definición.
- **E3 · Botón «Ver en español» → (a).**
  - (a) Sí, y si se usa cuenta como "Me costó", *recomendado*: evita frustración sin regalar la respuesta.
  - (b) No, solo definición.

**Listo cuando:** una palabra nueva muestra la traducción en su primer completar y la definición en inglés desde el segundo. La definición nunca contiene la palabra. Sin IA se sigue viendo la traducción.

---

## Documentación

### DOC-01 · Guía de despliegue en Oracle

**P1 · S · Necesito de vos:** nada.

- `docs/operations/oracle-cloud.md`:
  - usar la Ampere A1 (la micro de 1 GB no alcanza para construir);
  - en la Security List, *Source Port* vacío y el puerto en *Destination*;
  - reglas de `iptables` **antes** del REJECT;
  - DuckDNS como dominio gratuito;
  - por qué `curl` a la IP propia desde la VM no prueba nada;
  - límites del plan gratis.
- `deployment.md`: dejar de decir "todavía no se desplegó en un servidor público".
- `AGENTS.md`: commits con la identidad del dueño del repo (`smogliazza`), para que no se pierda al cambiar de sesión.

**Listo cuando:** alguien sin experiencia en Oracle puede seguir la guía de cero a HTTPS.

---

## Técnica

### TEC-01 · Mantenimiento de CI y dependencias

**P2 · S · Necesito de vos:** nada.

- GitHub avisa que `actions/checkout@v4`, `setup-node@v4`, `upload-artifact@v4`, `setup-uv@v6` y `pnpm/action-setup@v4` usan Node 20, que está obsoleto: pasarlos a las versiones actuales.
- Aviso de `pg` en el backend ("client.query() when the client is already executing a query"): encontrar la consulta en paralelo y corregirla antes de `pg@9`.
- Quitar `UV_NATIVE_TLS`, que está deprecado, a favor de `UV_SYSTEM_CERTS`, donde se use.
- `pnpm audit` y `pip-audit` al día.

**Listo cuando:** la CI corre sin avisos de deprecación propios.

### TEC-02 · Actualizaciones en pausa

**P3 · M · Necesito de vos:** decidir cuándo retomarlo.

Quedaron en pausa por decisión tuya:

- **Librería de Web Push:** evaluar reemplazar `web-push` si deja de mantenerse.
- **NestJS 12:** esperar a que madure y migrar con la guía oficial.
- **Más de un servidor:** separar la base o escalar solo si el uso lo pide. Requiere ADR (AGENTS.md).

**Listo cuando:** se decide retomarlo; hasta entonces no se toca.
