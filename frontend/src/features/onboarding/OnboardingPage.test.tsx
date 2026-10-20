import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { renderApp } from '../../test/render';

describe('Onboarding', () => {
  it('valida que los idiomas sean distintos', async () => {
    mockApi({ 'GET /me': { body: makeMe({ onboardingCompleted: false }) }, 'GET /languages': { body: LANGUAGES } });
    renderApp('/app/bienvenida');
    await userEvent.selectOptions(await screen.findByLabelText('El idioma que estás aprendiendo'), 'es');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Elegí un idioma distinto de tu idioma nativo.')).toBeInTheDocument();
    expect(screen.getByLabelText('El idioma que estás aprendiendo')).toHaveAttribute('aria-invalid', 'true');
  });

  it('guarda idiomas, zona horaria y onboarding, y lleva al panel', async () => {
    const me = makeMe({ onboardingCompleted: false });
    const mock = mockApi({
      'GET /me': { body: me },
      'GET /languages': { body: LANGUAGES },
      'PUT /preferences': ({ body }) => ({ body }),
      'PATCH /me': { body: { ...me, onboardingCompleted: true, timezone: 'America/Montevideo' } },
      'GET /vocabulary': { body: { data: [], meta: { page: 1, pageSize: 1, total: 0 } } },
    });
    renderApp('/app/bienvenida');
    await userEvent.selectOptions(await screen.findByLabelText('El idioma que estás aprendiendo'), 'pt');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Paso 2 de 2 · Cómo funciona el repaso')).toBeInTheDocument();
    await expectNoA11yViolations();
    await userEvent.selectOptions(screen.getByLabelText('Tu zona horaria'), 'America/Montevideo');
    await userEvent.click(screen.getByRole('button', { name: 'Empezar' }));

    expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
    expect(mock.callsTo('PUT', '/preferences')[0]?.body).toMatchObject({
      nativeLanguage: 'es',
      learningLanguage: 'pt',
    });
    await waitFor(() =>
      expect(mock.callsTo('PATCH', '/me')[0]?.body).toEqual({
        timezone: 'America/Montevideo',
        onboardingCompleted: true,
      }),
    );
  });
});
