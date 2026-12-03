import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { remap } from './backup';
import type { Manifest } from './backup';

const db = new PGlite();
const own = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
let campaign: string;
let gift: string;
let person: string;
const query = <T>(sql: string, values: unknown[] = []) => db.query<T>(sql, values);
const createCampaign = () => query<{ id: string }>("select public.xmas_new_campaign('Campaña ficticia',2026,'[{\"name\":\"Celebración ficticia\",\"day\":\"2026-12-24\",\"kind\":\"other\"}]'::jsonb) as id");

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${own}'),('${other}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant usage on schema auth to anon,authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon,authenticated;
    grant select,insert,delete on storage.objects to anon,authenticated;
    create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path,'/'); $$;
    create publication supabase_realtime;
  `);
  for (const migration of ['202612030001_initial.sql','202612030002_gift_photos.sql']) {
    await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
  }
  await query('insert into xmas_private.allowed_account(user_id) values ($1)', [own]);
}, 30000);
afterAll(async () => { await db.close(); });

async function actor(role: 'anon' | 'authenticated', id = '') {
  await db.exec('reset role');
  await query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec('set role ' + role);
}

describe.sequential('migraciones y RLS de PostgreSQL', () => {
  it('autoriza a una cuenta y protege filas, inserciones y fotos', async () => {
    await actor('authenticated', own);
    campaign = (await createCampaign()).rows[0].id;
    gift = (await query<{ id: string }>("insert into public.gifts(campaign_id,name) values ($1,'Artículo ficticio') returning id",[campaign])).rows[0].id;
    person = (await query<{ id: string }>("insert into public.people(name,giver) values ('Familiar ficticio',true) returning id")).rows[0].id;
    await query("insert into storage.objects(bucket_id,name) values ('xmas-photos',$1)", [own + '/aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa.jpg']);
    await actor('anon');
    await expect(query('select * from public.gifts')).rejects.toMatchObject({ code: '42501' });
    expect((await query('select * from storage.objects')).rows).toHaveLength(0);
    await actor('authenticated', other);
    expect((await query('select * from public.gifts')).rows).toHaveLength(0);
    expect((await query('select public.xmas_snapshot()')).rows[0]).toEqual({ xmas_snapshot: null });
    await expect(query("insert into public.campaigns(name,season) values ('Intruso',2026)")).rejects.toMatchObject({ code: '42501' });
    await expect(query("insert into storage.objects(bucket_id,name) values ('xmas-photos',$1)", [other + '/aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa.jpg'])).rejects.toMatchObject({ code: '42501' });
    expect((await query('select * from storage.objects')).rows).toHaveLength(0);
  });

  it('rechaza relaciones entre campañas y cambios con versiones antiguas', async () => {
    await actor('authenticated', own);
    const second = (await createCampaign()).rows[0].id;
    const event = (await query<{ id: string }>('select id from public.celebrations where campaign_id=$1', [second])).rows[0].id;
    await expect(query('update public.gifts set celebration_id=$1 where id=$2', [event,gift])).rejects.toMatchObject({ code: '23503' });
    const previous = (await query<{ version: string }>('select updated_at::text as version from public.gifts where id=$1', [gift])).rows[0].version;
    await query("update public.gifts set status='pending',giver_id=$1 where id=$2 and updated_at=$3", [person,gift,previous]);
    const conflict = await query('update public.gifts set quantity=4 where id=$1 and updated_at=$2 returning id', [gift,previous]);
    expect(conflict.rows).toHaveLength(0);
    await expect(query("select public.xmas_save_gift('{}',$1,$2,'{}','[]')",[gift,previous])).rejects.toThrow('otro dispositivo');
    expect((await query('select status from public.gift_status_history where gift_id=$1 order by created_at', [gift])).rows).toEqual([{ status: 'idea' },{ status: 'pending' }]);
  });

  it('copia el límite de una celebración aunque cambie su nombre', async () => {
    const event = (await query<{ id: string }>('select id from public.celebrations where campaign_id=$1', [campaign])).rows[0].id;
    await query('insert into public.budgets(campaign_id,celebration_id,limit_cents) values($1,$2,5000)', [campaign,event]);
    const created = (await query<{ id: string }>(
      "select public.xmas_new_campaign('Tercera campaña ficticia',2027,$1,$2) as id",
      [JSON.stringify([{ name: 'Título distinto', day: '2027-12-24', kind: 'other', source_id: event }]),campaign],
    )).rows[0].id;
    expect((await query('select b.limit_cents,c.name from public.budgets b join public.celebrations c on c.id=b.celebration_id where b.campaign_id=$1', [created])).rows)
      .toEqual([{ limit_cents: 5000, name: 'Título distinto' }]);
  });

  it('guarda y elimina fotos vinculadas y protege contra el borrado directo', async () => {
    const id = 'aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa';
    const path = own + '/' + id + '.jpg';
    const previous = (await query<{ version: string }>('select updated_at::text as version from public.gifts where id=$1', [gift])).rows[0].version;
    await query("select public.xmas_save_gift('{}',$1,$2,'{}',$3)", [gift,previous,JSON.stringify([{ id, path, position: 0 }])]);
    expect((await query('delete from storage.objects where name=$1 returning name', [path])).rows).toHaveLength(0);
    await query('delete from public.gift_images where id=$1', [id]);
    expect((await query('select path from public.photo_cleanup')).rows).toEqual([{ path }]);
    expect((await query('delete from storage.objects where name=$1 returning name', [path])).rows).toHaveLength(1);
    await query('select public.xmas_ack_photos($1)', [[path]]);
    expect((await query('select path from public.photo_cleanup')).rows).toHaveLength(0);
  });

  it('restaura datos en una transacción y conserva las liquidaciones vinculadas', async () => {
    await query("insert into public.financial_movements(campaign_id,person_id,gift_id,day,kind,amount_cents) values($1,$2,$3,'2026-12-03','received',1000)",[campaign,person,gift]);
    await expect(query('delete from public.gifts where id=$1',[gift])).rejects.toMatchObject({ code: '23503' });
    const { rows } = await query<{ payload: Manifest['rows'] }>('select public.xmas_snapshot() as payload');
    const next = remap({ format: 'gestiones-xmas', version: 1, date: new Date().toISOString(), rows: rows[0].payload }, own);
    next.gifts[0].quantity = 0;
    await expect(query('select public.xmas_restore($1)', [JSON.stringify(next)])).rejects.toMatchObject({ code: '23514' });
    expect((await query('select id from public.campaigns')).rows).toHaveLength(3);
    next.gifts[0].quantity = 1;
    await query('select public.xmas_restore($1)', [JSON.stringify(next)]);
    expect((await query('select id from public.campaigns')).rows).toHaveLength(6);
    expect((await query('select id from public.financial_movements')).rows).toHaveLength(2);
  });
});
