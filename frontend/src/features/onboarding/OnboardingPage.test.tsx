import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, type MockRequest } from '../../test/api-mock';
import { expectNoA11yViolations } from '../../test/axe';
import { LANGUAGES, makeMe } from '../../test/fixtures';
import { ENDPOINT, fakeBrowser, restoreBrowser } from '../../test/fakePush';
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

  describe('paso 3: recordatorios (backlog 1)', () => {
    afterEach(() => {
      restoreBrowser();
      localStorage.clear();
    });

    function api() {
      const me = makeMe({ onboardingCompleted: false });
      return mockApi({
        'GET /me': { body: me },
        'GET /languages': { body: LANGUAGES },
        'GET /push/config': { body: { enabled: true, publicKey: 'AQAB' } },
        'POST /push-subscriptions': { body: { id: 'p1', createdAt: '2026-10-21T12:00:00.000Z' } },
        'PUT /preferences': ({ body }: MockRequest) => ({ body }),
        'PATCH /me': { body: { ...me, onboardingCompleted: true } },
      });
    }

    async function toStepThree() {
      renderApp('/app/bienvenida');
      expect(await screen.findByText('Paso 1 de 3 · Tus idiomas')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Empezar' }));
      return screen.findByRole('heading', { name: /^Paso 3 de 3/ });
    }

    it('"Sí, avisame": pide el permiso al tocar, suscribe y guarda la hora en un paso', async () => {
      const browser = fakeBrowser();
      const mock = api();
      await toStepThree();
      expect(browser.requestPermission).not.toHaveBeenCalled();
      await expectNoA11yViolations();

      const time = screen.getByLabelText('Hora del aviso');
      await userEvent.clear(time);
      await userEvent.type(time, '20:30');
      await userEvent.click(screen.getByRole('button', { name: 'Sí, avisame' }));

      expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
      expect(browser.requestPermission).toHaveBeenCalledTimes(1);
      expect(mock.callsTo('POST', '/push-subscriptions')[0]?.body).toMatchObject({ endpoint: ENDPOINT });
      expect(mock.callsTo('PUT', '/preferences').at(-1)?.body).toMatchObject({
        notificationsEnabled: true,
        reminderLocalTime: '20:30',
      });
    });

    it('"Ahora no": no pide permiso y no vuelve a ofrecerse en este dispositivo', async () => {
      const browser = fakeBrowser();
      const mock = api();
      await toStepThree();
      await userEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
      expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
      expect(browser.requestPermission).not.toHaveBeenCalled();
      expect(mock.callsTo('POST', '/push-subscriptions')).toHaveLength(0);
      expect(localStorage.getItem('tipi.notify-asked')).not.toBeNull();
    });

    it('permiso bloqueado: lo explica y deja seguir', async () => {
      fakeBrowser('denied');
      api();
      await toStepThree();
      await userEvent.click(screen.getByRole('button', { name: 'Sí, avisame' }));
      expect(await screen.findByText('Las notificaciones quedaron bloqueadas')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Seguir' }));
      expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
    });

    it('iPhone en Safari (sin instalar): explica cómo instalar en vez de un botón que no funcionaría', async () => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
      );
      api();
      await toStepThree();
      expect(screen.getByText('En iPhone, primero instalá TIPI')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sí, avisame' })).not.toBeInTheDocument();
      await expectNoA11yViolations();
      await userEvent.click(screen.getByRole('button', { name: 'Entendido' }));
      expect(await screen.findByRole('heading', { level: 1, name: '¿Qué querés aprender hoy?' })).toBeInTheDocument();
    });
  });
});
