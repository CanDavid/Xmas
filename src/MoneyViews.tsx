import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { remove, save } from './api';
import { budgetTotals, displayDate, forCampaign, inputMoney, money, movementNames, nameOf, parseMoney, settlement, today } from './domain';
import type { Budget, Data, Movement, Person } from './domain';
import { Progress } from './GiftViews';
import { AsyncForm, Choice, Dialog, Empty, Field, optional, textField } from './ui';

export const budgetTitle = (row: Budget, data: Data) => [
  row.recipient_id && nameOf(data.people, row.recipient_id),
  row.celebration_id && nameOf(data.celebrations, row.celebration_id),
  row.giver_id && nameOf(data.people, row.giver_id),
].filter(Boolean).join(' · ') || 'Toda la campaña';

function DeleteRow({ table, row, close }: { table: 'budgets' | 'financial_movements'; row: Budget | Movement; close: () => void }) {
  return <AsyncForm label="Eliminar definitivamente" action={async () => { await remove(table, row); close(); }}>
    <p>¿Confirmas que quieres eliminar este registro?</p>
  </AsyncForm>;
}
const scope = (row?: Budget | null) => row?.giver_id ? 'giver' : row?.recipient_id && row.celebration_id ? 'combined' : row?.recipient_id ? 'recipient' : row?.celebration_id ? 'event' : 'global';
const budgetScopes = [
  { id: 'global', name: 'Global' }, { id: 'recipient', name: 'Por destinatario' }, { id: 'event', name: 'Por celebración' },
  { id: 'giver', name: 'Por familiar' }, { id: 'combined', name: 'Destinatario y celebración' },
];

export function Budgets({ data, campaign, committed }: { data: Data; campaign: string; committed: () => void }) {
  const [edit, setEdit] = useState<Budget | null | undefined>();
  const [target, setTarget] = useState('global');
  const [deleting, setDeleting] = useState(false);
  const rows = forCampaign(data.budgets, campaign).sort((a,b) => Number(scope(a) !== 'global') - Number(scope(b) !== 'global'));
  const close = () => { setEdit(undefined); setDeleting(false); };
  return <section className="stack">
    <div className="section-title"><h1>Presupuestos</h1><button className="primary" onClick={() => { setTarget('global'); setEdit(null); }}><Plus size={18}/> Añadir</button></div>
    {!rows.length && <Empty>Todavía no hay presupuestos en esta campaña.</Empty>}
    <div className="cards">{rows.map(row => {
      const stats = budgetTotals(row, data.gifts);
      const tone = stats.actual > row.limit_cents ? 'over' : row.limit_cents > 0 && stats.actual >= row.limit_cents * 0.8 ? 'near' : 'good';
      return <article className="item stack" key={row.id}>
        <div className="section-title"><h2>{budgetTitle(row, data)}</h2><button className="icon-btn" aria-label="Editar presupuesto" onClick={() => { setTarget(scope(row)); setEdit(row); }}><Pencil size={17}/></button></div>
        <div className="section-title"><strong className="amount">{money(row.limit_cents)}</strong><span>{Number.isFinite(stats.percentage) ? stats.percentage + ' % consumido' : 'Límite superado'}</span></div>
        <Progress value={stats.percentage} label="Presupuesto consumido" tone={tone}/>
        <dl className="figures">
          <div><dt>Previsto</dt><dd>{money(stats.expected)}</dd></div><div><dt>Real</dt><dd>{money(stats.actual)}</dd></div>
          <div><dt>Pendiente de comprar</dt><dd>{money(stats.pending)}</dd></div><div><dt>Restante</dt><dd>{money(stats.remaining)}</dd></div>
          {stats.excess > 0 && <div><dt>Exceso</dt><dd>{money(stats.excess)}</dd></div>}
        </dl>
      </article>;
    })}</div>
    {edit !== undefined && <Dialog title={deleting ? 'Eliminar presupuesto' : edit ? 'Editar presupuesto' : 'Nuevo presupuesto'} close={close}>
      {deleting && edit ? <DeleteRow table="budgets" row={edit} close={() => { committed(); close(); }}/>: <>
        <AsyncForm action={async form => {
          const limit = parseMoney(textField(form, 'amount'));
          if (limit === null) throw new Error('Introduce un límite para el presupuesto.');
          await save('budgets', { campaign_id: campaign, limit_cents: limit, recipient_id: optional(form, 'recipient'), celebration_id: optional(form, 'event'), giver_id: optional(form, 'giver') }, edit);
          committed(); close();
        }}>
          <Choice label="Tipo de presupuesto" name="scope" items={budgetScopes} value={target} onChange={setTarget} required/>
          {(target === 'recipient' || target === 'combined') && <Choice label="Destinatario" name="recipient" items={data.people.filter(p => p.recipient && (!p.archived || p.id === edit?.recipient_id))} value={edit?.recipient_id} required/>}
          {(target === 'event' || target === 'combined') && <Choice label="Celebración" name="event" items={forCampaign(data.celebrations, campaign)} value={edit?.celebration_id} required/>}
          {target === 'giver' && <Choice label="Familiar" name="giver" items={data.people.filter(p => p.giver && (!p.archived || p.id === edit?.giver_id))} value={edit?.giver_id} required/>}
          <Field label="Límite en euros"><input name="amount" required inputMode="decimal" defaultValue={inputMoney(edit?.limit_cents)}/></Field>
        </AsyncForm>
        {edit && <button className="danger link" onClick={() => setDeleting(true)}><Trash2 size={17}/> Eliminar presupuesto</button>}
      </>}
    </Dialog>}
  </section>;
}

export function Settlements({ data, campaign, committed }: { data: Data; campaign: string; committed: () => void }) {
  const [edit, setEdit] = useState<Movement | null | undefined>();
  const [person, setPerson] = useState('');
  const [kind, setKind] = useState<Movement['kind']>('received');
  const [deleting, setDeleting] = useState(false);
  const gifts = forCampaign(data.gifts, campaign);
  const movements = forCampaign(data.financial_movements, campaign);
  const relatives = data.people.filter(p => p.giver || gifts.some(g => g.giver_id === p.id) || movements.some(m => m.person_id === p.id));
  const open = (row: Movement | null, relative?: Person) => { setEdit(row); setKind(row?.kind ?? 'received'); setPerson(row?.person_id ?? relative?.id ?? ''); };
  const close = () => { setEdit(undefined); setDeleting(false); };
  return <section className="stack">
    <div className="section-title"><h1>Liquidaciones familiares</h1><button className="primary" onClick={() => open(null)} disabled={!relatives.length}><Plus size={18}/> Movimiento</button></div>
    {!relatives.length && <Empty>Añade en Familia a quienes regalan para registrar sus liquidaciones.</Empty>}
    <div className="cards">{relatives.map(p => {
      const stats = settlement(p.id, campaign, gifts, movements);
      return <article className="item stack" key={p.id}>
        <div className="item-head"><i className="avatar" style={{ backgroundColor: p.color }}>{p.avatar || p.name[0]}</i><h2>{p.name}</h2></div>
        <div className="section-title"><span>{stats.balance > 0 ? 'Pendiente de recibir' : stats.balance < 0 ? 'A favor del familiar' : 'Liquidado'}</span><strong className="amount">{money(Math.abs(stats.balance))}</strong></div>
        <dl className="figures">
          <div><dt>{stats.count} regalos asignados</dt><dd>{money(stats.assigned)}</dd></div>
          <div><dt>Pagado por el familiar</dt><dd>{money(stats.direct)}</dd></div>
          <div><dt>Adelantado por los padres</dt><dd>{money(stats.advanced)}</dd></div>
          <div><dt>Dinero recibido</dt><dd>{money(stats.received)}</dd></div>
        </dl>
        <button className="secondary" onClick={() => open(null, p)}>Registrar movimiento</button>
        {movements.filter(row => row.person_id === p.id).sort((a,b) => b.day.localeCompare(a.day)).map(row => <button className="event-line" key={row.id} onClick={() => open(row)}>
          <span>{movementNames[row.kind]}<small>{displayDate(row.day)}{row.notes ? ' · ' + row.notes : ''}</small></span><strong>{money(row.amount_cents)}</strong><Pencil size={14}/>
        </button>)}
      </article>;
    })}</div>
    {edit !== undefined && <Dialog title={deleting ? 'Eliminar movimiento' : edit ? 'Editar movimiento' : 'Nuevo movimiento'} close={close}>
      {deleting && edit ? <DeleteRow table="financial_movements" row={edit} close={() => { committed(); close(); }}/> : <>
        <AsyncForm action={async form => {
          const amount = parseMoney(textField(form, 'amount'), kind === 'adjustment');
          if (!amount) throw new Error('Introduce un importe distinto de cero.');
          const linked = optional(form, 'gift');
          const selectedGift = gifts.find(item => item.id === linked);
          if (kind === 'advanced' && selectedGift && (selectedGift.payer_kind === 'giver' || (selectedGift.payer_kind === 'parents' && selectedGift.actual_cents !== null))) {
            throw new Error('El pago de ese regalo ya se calcula desde su ficha. Edita el precio y quién pagó en Regalos.');
          }
          await save('financial_movements', { campaign_id: campaign, person_id: person, gift_id: linked, day: textField(form, 'day'),
            kind, amount_cents: amount, notes: optional(form, 'notes'), payment_method: optional(form, 'method') }, edit);
          committed(); close();
        }}>
          <Choice label="Familiar" name="person" items={relatives} value={person} onChange={setPerson} required/>
          <Choice label="Tipo de movimiento" name="kind" items={Object.entries(movementNames).map(([id,name]) => ({ id,name }))} value={kind} onChange={id => setKind(id as Movement['kind'])} required/>
          <div className="field-grid">
            <Field label="Fecha"><input type="date" name="day" required defaultValue={edit?.day ?? today()}/></Field>
            <Field label="Importe en euros"><input name="amount" inputMode="decimal" required defaultValue={inputMoney(edit?.amount_cents)}/></Field>
          </div>
          {kind === 'adjustment' && <p className="muted">Un ajuste positivo aumenta el saldo a cobrar. Uno negativo lo reduce.</p>}
          {kind === 'advanced' && <p className="muted">Para adelantos sin una ficha de regalo, registra el gasto aquí. Los regalos marcados como pagados por los padres ya cuentan por su precio real.</p>}
          <Choice key={person} label="Regalo relacionado" name="gift" items={gifts.filter(g => g.giver_id === person)} value={edit?.person_id === person ? edit.gift_id : null} empty="Ninguno"/>
          <Field label="Medio de pago"><input name="method" defaultValue={edit?.payment_method ?? ''}/></Field>
          <Field label="Observaciones"><textarea name="notes" required={kind === 'adjustment'} defaultValue={edit?.notes ?? ''}/></Field>
        </AsyncForm>
        {edit && <button className="danger link" onClick={() => setDeleting(true)}><Trash2 size={17}/> Eliminar movimiento</button>}
      </>}
    </Dialog>}
  </section>;
}
