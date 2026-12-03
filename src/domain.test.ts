import { describe, expect, it } from 'vitest';
import { actual, budgetTotals, detectStore, duplicates, expected, forCampaign, normalizedUrl, parseMoney, settlement, totals } from './domain';
import type { Budget, Gift, Movement, Store } from './domain';
import { failPin, makePin, mustLock, mustSignIn, validPin, verifyPin } from './pin';

const gift = (patch: Partial<Gift> = {}) => ({
  id: 'a', campaign_id: 'first', name: 'Juego de mesa espacial', quantity: 3, expected_cents: 1999, actual_cents: 1500,
  refunded_cents: 0, status: 'received', giver_id: 'relative', payer_kind: 'parents', ...patch,
} as Gift);
const movement = (kind: Movement['kind'], amount_cents: number, patch: Partial<Movement> = {}) =>
  ({ campaign_id: 'first', person_id: 'relative', gift_id: null, kind, amount_cents, ...patch } as Movement);

describe('importes y campañas', () => {
  it('conserva los céntimos, las cantidades y distingue cero de vacío', () => {
    expect(parseMoney('19,99')).toBe(1999);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('0')).toBe(0);
    expect(() => parseMoney('1,001')).toThrow();
    expect(expected(gift())).toBe(5997);
    expect(actual(gift())).toBe(4500);
    expect(actual(gift({ actual_cents: null }))).toBeNull();
  });
  it('separa los regalos cancelados y descuenta los reembolsos', () => {
    expect(totals([gift(), gift({ status: 'cancelled', refunded_cents: 3000 }), gift({ status: 'pending', actual_cents: null })]))
      .toMatchObject({ actual: 4500, cancelledCosts: 1500, pending: 5997, count: 2 });
  });
  it('mantiene los presupuestos independientes y limitados a su campaña', () => {
    const first = gift({ recipient_id: 'one' });
    const data = [first, gift({ campaign_id: 'second', recipient_id: 'one' }), gift({ recipient_id: 'two' })];
    const budget = { campaign_id: 'first', recipient_id: 'one', limit_cents: 4000 } as Budget;
    expect(forCampaign(data, 'first')).toHaveLength(2);
    expect(budgetTotals(budget, data)).toMatchObject({ actual: 4500, excess: 500, remaining: -500, percentage: 113 });
    expect(budgetTotals({ ...budget, recipient_id: null }, data).actual).toBe(9000);
  });
  it('consolida adelantos y permite pagos parciales sin contar la compra dos veces', () => {
    const moves = [movement('received', 3500), movement('advanced', 4500, { gift_id: 'a' }), movement('advanced', 500),
      movement('returned', 300), movement('adjustment', -100), movement('received', 2500, { campaign_id: 'second' })];
    expect(settlement('relative', 'first', [gift(), gift({ id: 'b', payer_kind: 'giver' })], moves))
      .toMatchObject({ direct: 4500, advanced: 5000, received: 3500, balance: 1700 });
  });
});

describe('enlaces y duplicados', () => {
  it('normaliza enlaces, identifica ASIN y conserva variantes relevantes', () => {
    expect(normalizedUrl('https://www.amazon.es/descripción/dp/B012345678?utm_medium=x')).toBe('amazon:B012345678');
    expect(normalizedUrl('https://www.example.net/cosa/?q=azul&gclid=y#tab')).toBe('example.net/cosa?q=azul');
    expect(normalizedUrl('javascript:alert(1)')).toBe('');
  });
  it('detecta tiendas por dominio y subdominio', () => {
    const stores = [{ name: 'DRIM', domain: 'drim.es' }, { name: 'Amazon', domain: 'amazon.es' }] as Store[];
    expect(detectStore('https://www.drim.es/1', stores)?.name).toBe('DRIM');
    expect(detectStore('https://www.amazon.de/1', stores)?.name).toBe('Amazon');
    expect(detectStore('https://drim.es.example.net/1', stores)).toBeNull();
  });
  it('detecta coincidencias por nombre, EAN y ASIN aunque el destinatario sea otro', () => {
    const draft = gift({ id: 'draft', product_url: 'https://amazon.es/dp/B012345678', reference: '123-123', recipient_id: 'other' });
    const rows = [gift({ name: 'JuÉgo de mesa espacial infantil' }), gift({ id: 'ean', name: 'Otro', reference: '123123' }),
      gift({ id: 'asin', name: 'Otro', product_url: 'https://amazon.com/gp/product/B012345678' }),
      gift({ id: 'foreign', campaign_id: 'second' }), gift({ id: 'cancelled', status: 'cancelled' }), draft];
    expect(duplicates(draft, rows, 'draft').map(g => g.id)).toEqual(['a','ean','asin']);
  });
});

describe('PIN y bloqueo', () => {
  it('solo acepta seis dígitos y deriva hashes con salt diferente', async () => {
    expect(validPin('12345')).toBe(false);
    expect(validPin('1234567')).toBe(false);
    expect(validPin('904371')).toBe(true);
    const a = await makePin('904371');
    const b = await makePin('904371');
    expect(a.hash).not.toBe(b.hash);
    expect(await verifyPin('904371', a)).toBe(true);
    expect(await verifyPin('904372', a)).toBe(false);
  });
  it('aplica esperas progresivas y fuerza la autenticación después de seis errores', () => {
    let a = { hash: '', salt: '', failures: 0, retryAt: 0 };
    for (let i = 0; i < 6; i++) {
      const next = failPin(a, 1000);
      expect(next.retryAt).toBeGreaterThanOrEqual(a.retryAt);
      a = next;
    }
    expect(mustSignIn(a)).toBe(true);
  });
  it('bloquea al ocultarse o superar la inactividad configurada', () => {
    expect(mustLock(5, 0, 10, true)).toBe(true);
    expect(mustLock(10, 0, 10, false)).toBe(true);
    expect(mustLock(9, 0, 10, false)).toBe(false);
  });
});
