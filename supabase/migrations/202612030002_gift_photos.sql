begin;

create function public.xmas_ack_photos(paths text[]) returns void language sql security invoker set search_path = '' as $$
  delete from public.photo_cleanup where owner_id=(select auth.uid()) and path=any(paths);
$$;

create function public.xmas_save_gift(payload jsonb, gift uuid, version timestamptz, remove_ids uuid[], additions jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  current_gift public.gifts;
  changed public.gifts;
begin
  if not public.xmas_allowed() then raise exception 'Acceso denegado'; end if;
  if version is not null then
    select * into current_gift from public.gifts where id=gift and updated_at=version for update;
    if not found then raise exception 'Este regalo ha cambiado en otro dispositivo. Actualiza la lista y vuelve a abrirlo.'; end if;
  end if;
  changed := jsonb_populate_record(current_gift, payload);
  if version is null then
    insert into public.gifts (id,campaign_id,name,description,quantity,celebration_id,recipient_id,giver_id,buyer_id,store_id,payer_id,payer_kind,location_id,expected_cents,actual_cents,refunded_cents,status,product_url,reference,order_number,arrival_date,notes,purchased_on,delivered_on)
    values (gift,changed.campaign_id,changed.name,changed.description,changed.quantity,changed.celebration_id,changed.recipient_id,changed.giver_id,changed.buyer_id,changed.store_id,changed.payer_id,changed.payer_kind,changed.location_id,changed.expected_cents,changed.actual_cents,changed.refunded_cents,changed.status,changed.product_url,changed.reference,changed.order_number,changed.arrival_date,changed.notes,changed.purchased_on,changed.delivered_on);
  else
    update public.gifts
    set (name,description,quantity,celebration_id,recipient_id,giver_id,buyer_id,store_id,payer_id,payer_kind,location_id,expected_cents,actual_cents,refunded_cents,status,product_url,reference,order_number,arrival_date,notes,purchased_on,delivered_on)
      = (changed.name,changed.description,changed.quantity,changed.celebration_id,changed.recipient_id,changed.giver_id,changed.buyer_id,changed.store_id,changed.payer_id,changed.payer_kind,changed.location_id,changed.expected_cents,changed.actual_cents,changed.refunded_cents,changed.status,changed.product_url,changed.reference,changed.order_number,changed.arrival_date,changed.notes,changed.purchased_on,changed.delivered_on)
    where id=gift;
  end if;
  delete from public.gift_images where gift_id=gift and id=any(remove_ids);
  insert into public.gift_images(id,gift_id,position,path)
  select a.id,gift,a.position,a.path from jsonb_to_recordset(additions) a(id uuid,position integer,path text);
  return gift;
end;
$$;

revoke all on function public.xmas_ack_photos(text[]), public.xmas_save_gift(jsonb,uuid,timestamptz,uuid[],jsonb) from public, anon;
grant execute on function public.xmas_ack_photos(text[]), public.xmas_save_gift(jsonb,uuid,timestamptz,uuid[],jsonb) to authenticated;
commit;
