export const statuses = {
  idea: 'Idea', pending: 'Pendiente de comprar', ordered: 'Pedido online',
  received: 'Comprado / recibido', wrapped: 'Envuelto', delivered: 'Entregado', cancelled: 'Cancelado',
} as const;
export type Status = keyof typeof statuses;
export const bought: Status[] = ['received', 'wrapped', 'delivered'];
export const movementNames = { received: 'Dinero recibido', advanced: 'Gasto adelantado', returned: 'Devolución al familiar', adjustment: 'Ajuste justificado' } as const;

export interface Row { id: string; owner_id: string; created_at: string; updated_at: string }
export interface Named { name: string; archived: boolean }
export interface Campaign extends Row, Named { season: number }
export interface Celebration extends Row { campaign_id: string; name: string; day: string; kind: 'tio' | 'noel' | 'reyes' | 'other' }
export interface Person extends Row, Named { recipient: boolean; giver: boolean; buyer: boolean; color: string; relationship: string | null; avatar: string | null }
export interface Store extends Row, Named { domain: string | null }
export interface Location extends Row, Named { name: string }
export interface Gift extends Row {
  campaign_id: string; name: string; description: string | null; quantity: number;
  celebration_id: string | null; recipient_id: string | null; giver_id: string | null; buyer_id: string | null;
  store_id: string | null; payer_id: string | null; location_id: string | null;
  payer_kind: 'unspecified' | 'parents' | 'giver' | 'other';
  expected_cents: number | null; actual_cents: number | null; refunded_cents: number;
  status: Status; product_url: string | null; reference: string | null; order_number: string | null;
  arrival_date: string | null; notes: string | null; purchased_on: string | null; delivered_on: string | null;
}
export interface GiftImage extends Row { gift_id: string; position: number; path: string }
export interface Budget extends Row { campaign_id: string; recipient_id: string | null; celebration_id: string | null; giver_id: string | null; limit_cents: number }
export interface Movement extends Row { campaign_id: string; person_id: string; gift_id: string | null; day: string; amount_cents: number; kind: keyof typeof movementNames; payment_method: string | null; notes: string | null }
export interface History extends Row { gift_id: string; status: Status }
export interface Settings { owner_id: string; active_campaign_id: string | null; revision: number; created_at: string; updated_at: string }
export interface Tables {
  campaigns: Campaign; celebrations: Celebration; people: Person; stores: Store; storage_locations: Location;
  gifts: Gift; gift_images: GiftImage; budgets: Budget; financial_movements: Movement; gift_status_history: History;
}
export type Table = keyof Tables;
export type Data = { [K in Table]: Tables[K][] } & { household_settings: Settings | null };
export const tables = ["campaigns","celebrations","people","stores","storage_locations","gifts","gift_images","budgets","financial_movements","gift_status_history"] as const satisfies readonly Table[];
export type Values<T extends Row> = Omit<T, keyof Row>;

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
export const money = (cents: number | null) => cents === null ? '—' : eur.format(cents / 100);
export const inputMoney = (cents: number | null | undefined) => cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',');
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const displayDate = (value: string | null) => value ? value.slice(0, 10).split('-').reverse().join('/') : '—';
export const madridDate = (value: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
export const dayDistance = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const parseMoney = (value: string, signed = false) => {
  const clean = value.trim().replace(',', '.');
  if (!clean) return null;
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(clean) || (!signed && clean.startsWith('-'))) throw new Error('Introduce un importe válido con hasta dos decimales.');
  const [whole, fraction = ''] = clean.replace(/^-/, '').split('.');
  const cents = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (clean.startsWith('-') ? -1 : 1);
  if (!Number.isSafeInteger(cents)) throw new Error('El importe es demasiado grande.');
  return cents;
};

export const forCampaign = <T extends { campaign_id: string }>(rows: T[], id: string) => rows.filter(row => row.campaign_id === id);
export const expected = (g: Gift) => g.expected_cents === null ? null : g.expected_cents * g.quantity;
export const actual = (g: Gift) => g.actual_cents === null ? null : g.actual_cents * g.quantity - g.refunded_cents;
export const incomplete = (g: Gift) => !g.celebration_id || !g.recipient_id || !g.giver_id;
export const totals = (gifts: Gift[]) => {
  const active = gifts.filter(gift => gift.status !== 'cancelled');
  return {
    count: active.length,
    expected: active.reduce((sum, gift) => sum + (expected(gift) ?? 0), 0),
    actual: active.reduce((sum, gift) => sum + (actual(gift) ?? 0), 0),
    pending: active.filter(gift => gift.status === 'idea' || gift.status === 'pending').reduce((sum, gift) => sum + (expected(gift) ?? 0), 0),
    purchased: active.filter(gift => bought.includes(gift.status)).length,
    toBuy: active.filter(gift => gift.status === 'pending').length,
    orders: active.filter(gift => gift.status === 'ordered').length,
    toWrap: active.filter(gift => gift.status === 'received').length,
    cancelledCosts: gifts.filter(gift => gift.status === 'cancelled').reduce((sum, gift) => sum + (actual(gift) ?? 0), 0),
  };
};

export function budgetTotals(budget: Budget, gifts: Gift[]) {
  const scoped = totals(gifts.filter(g => g.campaign_id === budget.campaign_id && (!budget.recipient_id || g.recipient_id === budget.recipient_id)
    && (!budget.celebration_id || g.celebration_id === budget.celebration_id) && (!budget.giver_id || g.giver_id === budget.giver_id)));
  const percentage = budget.limit_cents ? Math.round(scoped.actual / budget.limit_cents * 100) : scoped.actual ? Infinity : 0;
  return { ...scoped, percentage, remaining: budget.limit_cents - scoped.actual, excess: Math.max(0, scoped.actual - budget.limit_cents) };
}

export function settlement(person: string, campaign: string, gifts: Gift[], movements: Movement[]) {
  const assigned = gifts.filter(g => g.campaign_id === campaign && g.giver_id === person);
  const related = movements.filter(m => m.campaign_id === campaign && m.person_id === person);
  const sum = (kind: Movement['kind'], onlyUnlinked = false) => related.filter(row => row.kind === kind && (!onlyUnlinked || !row.gift_id)).reduce((acc, row) => acc + row.amount_cents, 0);
  const direct = assigned.filter(g => g.payer_kind === 'giver').reduce((acc, gift) => acc + (actual(gift) ?? 0), 0);
  const linkedAdvances = new Map<string, number>();
  for (const move of related) if (move.kind === 'advanced' && move.gift_id) linkedAdvances.set(move.gift_id, (linkedAdvances.get(move.gift_id) ?? 0) + move.amount_cents);
  const advanced = assigned.reduce((acc, gift) => acc + (gift.payer_kind === 'parents' && gift.actual_cents !== null
    ? actual(gift) ?? 0 : gift.payer_kind === 'giver' ? 0 : (linkedAdvances.get(gift.id) ?? 0)), sum('advanced', true));
  const received = sum('received');
  return { count: assigned.length, assigned: assigned.reduce((acc, gift) => acc + (actual(gift) ?? 0), 0), direct, advanced, received, balance: advanced - received + sum('returned') + sum('adjustment') };
}

export const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function safeUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return /^(https?):$/.test(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

const host = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');
const belongs = (hostname: string, domain: string) => hostname === domain || hostname.endsWith('.' + domain);
const amazon = (name: string) => ['amazon.es', 'amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.it'].some(domain => belongs(name, domain));
export function asin(value: string) {
  const url = safeUrl(value);
  return url && amazon(host(url)) ? url.pathname.match(/\/(?:dp|gp\/product)\/([a-z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() ?? null : null;
}
export function normalizedUrl(value: string) {
  const url = safeUrl(value);
  if (!url) return '';
  const item = asin(value);
  if (item) return 'amazon:' + item;
  for (const key of Array.from(url.searchParams.keys())) if (/^(utm_.+|fbclid|gclid|msclkid|ref|ref_)$/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return host(url) + url.pathname.replace(/\/+$/, '') + url.search;
}
export function detectStore(value: string, stores: Store[]) {
  const url = safeUrl(value);
  if (!url) return null;
  const name = host(url);
  return stores.find(store => !store.archived && store.domain && (belongs(name, store.domain.toLowerCase()) ||
    (store.domain === 'amazon.es' && (amazon(name) || name === 'amzn.to' || name === 'amzn.eu')))) ?? null;
}

function similarity(a: string, b: string) {
  if (a === b) return a.length > 0;
  if (a.length < 6 || b.length < 6) return false;
  const left = new Set(a.split(' '));
  const right = new Set(b.split(' '));
  const shared = [...left].filter(word => right.has(word)).length;
  return shared >= 2 && shared / Math.max(left.size, right.size) >= 0.75;
}

export function duplicates(draft: Pick<Gift, 'name' | 'reference' | 'product_url' | 'campaign_id'>, gifts: Gift[], editing?: string) {
  const item = normalize(draft.name);
  const ref = normalize(draft.reference ?? '').replaceAll(' ', '');
  const url = normalizedUrl(draft.product_url ?? '');
  return gifts.filter(g => g.id !== editing && g.campaign_id === draft.campaign_id && g.status !== 'cancelled' &&
    (similarity(item, normalize(g.name)) || (ref && ref === normalize(g.reference ?? '').replaceAll(' ', '')) || (url && url === normalizedUrl(g.product_url ?? ''))));
}

export function statusChange(gift: Gift, status: Status, value?: number | null): Partial<Gift> {
  const patch: Partial<Gift> = { status };
  if ((status === 'ordered' || bought.includes(status)) && !gift.purchased_on) patch.purchased_on = today();
  if (status === 'delivered' && !gift.delivered_on) patch.delivered_on = today();
  if (value !== undefined) patch.actual_cents = value;
  return patch;
}

export function defaultCelebrations(season: number): Values<Celebration>[] {
  return [
    { name: 'Caga Tió', day: season + '-12-24', kind: 'tio', campaign_id: '' },
    { name: 'Papá Noel', day: season + '-12-25', kind: 'noel', campaign_id: '' },
    { name: 'Reyes Magos', day: (season + 1) + '-01-06', kind: 'reyes', campaign_id: '' },
  ];
}
export const nameOf = (items: { id: string; name: string }[], id: string | null | undefined, fallback = 'Sin asignar') => items.find(item => item.id === id)?.name ?? fallback;
