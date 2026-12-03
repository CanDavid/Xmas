import { expect, it } from 'vitest';
import { archive, csv, makeManifest, readArchive, remap, validateManifest } from './backup';
import type { Data } from './domain';

const owner = '3de8eb4b-81b8-4037-b491-0052f43ace1e';
const campaign = '28c4c195-31aa-40bd-95ef-1c1936af994d';
const gift = '5fa709aa-c78e-4269-a79b-87968aa30726';
const photo = 'a3f401f4-4dca-4983-86cf-5234df8f6dd3';
const at = '2026-01-01T10:00:00Z';
const common = { owner_id: owner, created_at: at, updated_at: at };
const bytes = new Uint8Array([255,216,255,217]);
const data: Data = {
  household_settings: null,
  campaigns: [{ ...common, id: campaign, name: 'Campaña ficticia', season: 2026, archived: false }],
  gifts: [{ ...common, id: gift, campaign_id: campaign, name: 'Artículo ficticio', description: null, quantity: 1, status: 'idea',
    payer_kind: 'unspecified', expected_cents: null, actual_cents: null, refunded_cents: 0, product_url: null, reference: null,
    order_number: null, arrival_date: null, notes: null, purchased_on: null, delivered_on: null, location_id: null, celebration_id: null,
    recipient_id: null, giver_id: null, buyer_id: null, payer_id: null, store_id: null }],
  gift_images: [{ ...common, id: photo, gift_id: gift, position: 0, path: owner + '/' + photo + '.jpg' }],
  celebrations: [], people: [], stores: [], storage_locations: [], budgets: [], financial_movements: [], gift_status_history: [],
};

it('exporta CSV UTF-8 y protege los campos libres de fórmulas', () => {
  expect(csv([['A;B',' =DDE()', 'un "dato"', 0, '19,95']])).toBe('\uFEFF"A;B";"\' =DDE()";"un ""dato""";"0";"19,95"\r\n');
});
it('incluye datos y fotos en el ZIP y restaura con nuevas relaciones', () => {
  const bundle = readArchive(archive(makeManifest(data), { [photo]: bytes }));
  expect(bundle.files['fotos/' + photo + '.jpg']).toEqual(bytes);
  const copies = remap(bundle.manifest, owner);
  expect(copies.campaigns[0].id).not.toBe(campaign);
  expect(copies.gifts[0].campaign_id).toBe(copies.campaigns[0].id);
  expect(copies.gift_images[0].gift_id).toBe(copies.gifts[0].id);
  expect(copies.gift_images[0].path).toBe(owner + '/' + copies.gift_images[0].id + '.jpg');
});
it('rechaza versiones desconocidas, referencias rotas y fotos ausentes', () => {
  const manifest = makeManifest(data);
  expect(() => validateManifest({ ...manifest, version: 2 })).toThrow();
  expect(() => validateManifest({ ...manifest, rows: { ...manifest.rows, campaigns: [] } })).toThrow('relación');
  expect(() => archive(manifest, {})).toThrow('fotografía');
});
