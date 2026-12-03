import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Data, Gift } from '../src/domain';

const owner = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const id = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const timestamp = '2026-12-01T10:00:00Z';
const common = { owner_id: owner, created_at: timestamp, updated_at: timestamp };
const campaign = { ...common, id, name: 'Campaña ficticia', season: 2026, archived: false };
const pin = '804275';
const fakeMail = 'pruebas@example.invalid';
const fakePassword = 'Fixture-No-Real-2026';

async function service(page: Page) {
  const data: Data = {
    household_settings: { ...common, active_campaign_id: id, revision: 1 },
    campaigns: [campaign], celebrations: [], people: [], stores: [], storage_locations: [],
    gifts: [], gift_images: [], budgets: [], financial_movements: [], gift_status_history: [],
  };
  let fail = false;
  let privateReads = 0;
  await page.routeWebSocket('wss://xmas-fixture.supabase.co/**', socket => socket.close());
  await page.route('https://xmas-fixture.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'content-type': 'application/json' };
    const respond = (json: unknown, status = 200) => route.fulfill({ status, headers, json });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path === '/auth/v1/token') return respond({
      access_token: 'fixture.' + Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: owner })).toString('base64url') + '.fixture',
      refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600,
      user: { id: owner, aud: 'authenticated', role: 'authenticated', email: fakeMail, app_metadata: {}, user_metadata: {}, created_at: timestamp },
    });
    if (path.endsWith('/xmas_allowed')) return respond(true);
    if (path.endsWith('/xmas_snapshot')) {
      privateReads++;
      return fail ? route.abort('failed') : respond(data);
    }
    if (path.endsWith('/xmas_save_gift')) {
      if (fail) return route.abort('failed');
      const { payload, gift } = route.request().postDataJSON() as { payload: Gift; gift: string };
      data.gifts.push({ ...common, ...payload, id: gift });
      return respond(gift);
    }
    if (path === '/rest/v1/gifts' && method === 'PATCH') {
      Object.assign(data.gifts[0], route.request().postDataJSON());
      return respond(data.gifts[0]);
    }
    if (path === '/rest/v1/photo_cleanup') return respond([]);
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers });
    return respond({ message: 'Ruta no prevista' }, 404);
  });
  return { fail: () => { fail = true; }, privateReads: () => privateReads };
}

async function unlock(page: Page) {
  await expect(page.getByText('Introduce tu código de acceso')).toBeVisible();
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click();
}

async function signIn(page: Page) {
  await page.goto('/Xmas/');
  await page.getByLabel('Correo electrónico').fill(fakeMail);
  await page.getByLabel('Contraseña', { exact: true }).fill(fakePassword);
  await page.getByRole('button', { name: 'Acceder', exact: true }).click();
  await page.getByLabel('Nuevo código').fill(pin);
  await page.getByLabel('Repetir código').fill(pin);
  await page.getByRole('button', { name: 'Guardar código' }).click();
}

test('la sesión requiere PIN, permite comprar y elimina los datos del DOM al ocultar o recargar', async ({ page }, testInfo) => {
  const backend = await service(page);
  await signIn(page);
  await expect(page.getByText('Introduce tu código de acceso')).toBeVisible();
  expect(backend.privateReads()).toBe(0);
  await expect(page.getByText(campaign.name)).toHaveCount(0);
  await unlock(page);
  await expect(page.getByRole('heading', { name: campaign.name })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('inicio-movil.png'), fullPage: true });
  await page.getByRole('button', { name: 'Añadir regalo' }).click();
  await page.getByLabel('Nombre del regalo').fill('Artículo ficticio');
  await page.getByLabel('Precio previsto por unidad').fill('19,99');
  await page.getByLabel('Estado', { exact: true }).selectOption('pending');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('navigation').getByRole('button', { name: 'Compras' }).click();
  await expect(page.getByRole('button', { name: 'Artículo ficticio' })).toBeVisible();
  await page.getByRole('button', { name: 'Comprado', exact: true }).click();
  await expect(page.getByLabel('Precio real por unidad')).toHaveValue('19,99');
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.getByText('La lista de compras está al día.')).toBeVisible();
  await page.getByRole('navigation').getByRole('button', { name: 'Regalos' }).click();
  await expect(page.getByRole('heading', { name: 'Artículo ficticio' })).toBeVisible();
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    if (original) Object.defineProperty(document, 'hidden', original);
  });
  await expect(page.getByText('Introduce tu código de acceso')).toBeVisible();
  await expect(page.getByText('Artículo ficticio')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Introduce tu código de acceso')).toBeVisible();
  await unlock(page);
  await expect(page.getByRole('heading', { name: campaign.name })).toBeVisible();
  await page.getByRole('button', { name: 'Bloquear aplicación' }).click();
  await expect(page.getByText(campaign.name)).toHaveCount(0);
});

test('la PWA carga el acceso sin red y los errores de guardado se muestran', async ({ page, context }) => {
  const backend = await service(page);
  await signIn(page);
  await unlock(page);
  await expect(page.getByRole('heading', { name: campaign.name })).toBeVisible();
  await page.getByRole('button', { name: 'Añadir regalo' }).click();
  await page.getByLabel('Nombre del regalo').fill('Artículo sin guardar');
  backend.fail();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('No se ha podido conectar');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Introduce tu código de acceso')).toBeVisible();
  await unlock(page);
  await expect(page.getByText('Conéctate a Internet para consultar tus datos.')).toBeVisible();
  await expect(page.getByText('Artículo sin guardar')).toHaveCount(0);
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key => (await (await caches.open(key)).keys()).map(request => request.url)))).flat());
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.every(url => url.startsWith('http://127.0.0.1:4175/Xmas/'))).toBe(true);
});
