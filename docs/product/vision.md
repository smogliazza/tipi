# Visión del producto

> Estado: aprobado (Fase 0). Fuente: especificación técnica v2 de TIPI.

## Qué es TIPI

TIPI ayuda a convertir traducciones puntuales en vocabulario que la persona pueda **recordar y usar**. Cuando alguien traduce una palabra o expresión, ve sus sentidos relevantes y ejemplos naturales; puede guardarla y practicarla más adelante con ejercicios breves y situaciones variadas.

El recorrido central es:

```
traducir → comprender → guardar → practicar en contexto → recordar
```

## Qué no es

- No compite con Google Translate en velocidad ni en cantidad de idiomas.
- No es un curso completo, ni un chat libre con IA, ni una red social.
- No promete resultados garantizados: la repetición espaciada es una estrategia útil que vamos a medir, no una garantía.

La diferencia está en **conectar la traducción con la recuperación activa, el contexto y la práctica espaciada**.

## Para quién es (MVP)

- Adultos y jóvenes que estudian un idioma por su cuenta o lo necesitan para el trabajo o el estudio.
- Personas que ya traducen palabras sueltas a diario y se olvidan de ellas.

**Fuera del MVP:** niños, cuentas infantiles, paneles escolares o integración con Plan Ceibal. Una experiencia infantil requiere validación pedagógica, legal y de privacidad específica antes de diseñarse (ver [requisitos](requirements.md#fuera-del-mvp)).

## Principios

1. **La acción central es obvia.** Traducir y guardar para practicar debe estar a un toque desde cualquier pantalla principal.
2. **Sesiones breves.** Objetivo habitual de 1–3 minutos; entre 5 y 10 ejercicios por sesión por defecto (configurable).
3. **Contenido natural y útil.** Ejemplos y escenarios realistas, con propósito comunicativo. Nada de frases artificiales ni ejercicios genéricos.
4. **Gamificación ligera, positiva y opcional.** Progreso visible, hitos personales y rachas desactivables. Nunca castigar por perder una racha ni por tener repasos atrasados.
5. **Honestidad pedagógica y técnica.** No afirmar que un intervalo es "científicamente óptimo". Si una función no está disponible (por ejemplo, falta una clave de proveedor), se dice claramente; el modo demo siempre está identificado.
6. **Accesible, responsive y propia.** Mobile-first, navegable por teclado, compatible con lectores de pantalla y con una identidad visual propia (sin plantillas genéricas ni recursos de otras marcas).
7. **Privacidad por defecto.** Guardamos lo mínimo necesario, sin publicidad conductual ni venta de datos.

## Cómo sabremos si funciona

Métricas a medir cuando haya usuarios reales (no dependen de descargas ni rachas):

- Porcentaje de repasos programados que efectivamente se completan.
- Palabras recordadas correctamente después de una demora (por ejemplo, 7 y 30 días).
- Retención de usuarios a 1, 7 y 30 días.
- Coste de IA/traducción por usuario activo.

## Identidad visual

- Nombre provisional: **TIPI**.
- No se diseña logo ni mascota definitivos en esta etapa. La interfaz reserva espacios y tokens de diseño para incorporarlos sin rehacer pantallas.
- Textos en español natural del Río de la Plata, sin forzar modismos.

## Evolución prevista

1. Validar la web con adultos y estudiantes mayores.
2. Medir las métricas de arriba y el coste por usuario.
3. Solo después: PWA/notificaciones, apps móviles que reutilicen la misma API, y eventualmente un piloto educativo con docentes y un marco de privacidad adecuado.
