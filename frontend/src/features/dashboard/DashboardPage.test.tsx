import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, LAYOUT_DEFAULTS, mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeItem, makeMe } from '../../test/fixtures';
import { renderApp } from '../../test/render';

const SUMMARY = (LAYOUT_DEFAULTS['GET /reviews/summary'] as { body: Record<string, unknown> }).body;

describe('Inicio: traducir (ADR-0019)', () => {
  it('solo el traductor; navegación con Traducir, Practicar (con pendientes) y Más', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'GET /reviews/summary': { body: { ...SUMMARY, dueNow: 7, streak: { current: 3, longest: 5 } } },
    });
    renderApp('/app');
    expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Texto a traducir/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Traducir' })).toBeInTheDocument();
    // Lo demás no está en el inicio.
    expect(screen.queryByText('Guardadas recientemente')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Palabra o expresión/)).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Traducir' })).toHaveAttribute('aria-current', 'page');
    expect(await within(nav).findByRole('link', { name: /^Practicar\W*7\W*para practicar$/ })).toHaveAttribute(
      'href',
      '/app/practica',
    );
    expect(within(nav).getByRole('link', { name: 'Más' })).toHaveAttribute('href', '/app/mas');
    expect(screen.getByRole('link', { name: 'Racha: 3 días. Ver progreso' })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('sin racha no muestra la llama (nada de reproches)', async () => {
    mockApi({ 'GET /me': { body: makeMe() }, 'GET /languages': { body: LANGUAGES } });
    renderApp('/app');
    await screen.findByRole('button', { name: 'Traducir' });
    expect(screen.queryByRole('link', { name: /Racha/ })).not.toBeInTheDocument();
  });

  it('cuenta demo: etiqueta y aviso corto de vencimiento', async () => {
    mockApi({
      'GET /me': { body: makeMe({ isDemo: true, email: null, demoExpiresAt: '2099-01-01T00:00:00.000Z' }) },
      'GET /languages': { body: LANGUAGES },
    });
    renderApp('/app');
    expect(await screen.findByText(/Cuenta de prueba: se borra el/)).toBeInTheDocument();
    expect(screen.getByText('Modo demo')).toBeInTheDocument();
  });
});

describe('Más', () => {
  it('reúne agregar, guardadas, progreso, configuración y cerrar sesión', async () => {
    mockApi({ 'GET /me': { body: makeMe() } });
    renderApp('/app/mas');
    expect(await screen.findByRole('heading', { level: 1, name: 'Más' })).toBeInTheDocument();
    for (const [name, href] of [
      [/Agregar una palabra/, '/app/agregar'],
      [/Guardadas recientemente/, '/app/biblioteca'],
      [/Progreso/, '/app/progreso'],
      [/Configuración/, '/app/configuracion'],
    ] as const) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    // "Más" queda marcado también en las pantallas que abre.
    expect(
      within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Más' }),
    ).toHaveClass('text-accent-text');
    await expectNoA11yViolations();
  });
});

describe('Agregar una palabra', () => {
  it('valida, guarda como manual y avisa', async () => {
    const mock = mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'POST /vocabulary': ({ body }) => ({ status: 201, body: makeItem({ term: (body as { term: string }).term }) }),
    });
    renderApp('/app/agregar');
    const save = await screen.findByRole('button', { name: 'Guardar para practicar' });
    await userEvent.click(save);
    expect(await screen.findByText('Escribí la palabra o expresión.')).toBeInTheDocument();
    expect(screen.getByText('Escribí el significado.')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/vocabulary')).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('Palabra o expresión (inglés)'), 'cozy');
    await userEvent.type(screen.getByLabelText('Significado (español)'), 'acogedor');
    await userEvent.click(save);
    expect(await screen.findByText('Guardaste «cozy». La vas a repasar en unos minutos.')).toBeInTheDocument();
    expect(mock.callsTo('POST', '/vocabulary')[0]?.body).toEqual({
      term: 'cozy',
      meaning: 'acogedor',
      notes: null,
      learningLanguage: 'en',
      nativeLanguage: 'es',
      lookupDirection: 'to_native',
      origin: 'manual',
    });
    await waitFor(() => expect(screen.getByLabelText('Palabra o expresión (inglés)')).toHaveValue(''));
    await expectNoA11yViolations();
  });

  it('palabra duplicada: enlaza a la existente', async () => {
    mockApi({
      'GET /me': { body: makeMe() },
      'GET /languages': { body: LANGUAGES },
      'POST /vocabulary': apiError(409, 'vocabulary_already_exists', 'Ya guardaste esta palabra.', [
        { field: 'term', issue: 'already_exists', existingId: 'abc-123' },
      ]),
    });
    renderApp('/app/agregar');
    await userEvent.type(await screen.findByLabelText('Palabra o expresión (inglés)'), 'bark');
    await userEvent.type(screen.getByLabelText('Significado (español)'), 'ladrar');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar para practicar' }));
    expect(await screen.findByRole('link', { name: 'Verla en la biblioteca' })).toHaveAttribute(
      'href',
      '/app/biblioteca/abc-123',
    );
  });
});
