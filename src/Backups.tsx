import { useEffect, useRef, useState } from 'react';
import { Download, FileArchive, FileUp, Share2 } from 'lucide-react';
import { message } from './api';
import { backupLimit, csv, exportBackup, importBackup, readArchive } from './backup';
import { actual, budgetTotals, displayDate, expected, forCampaign, inputMoney, madridDate, movementNames, nameOf, settlement, statuses, today } from './domain';
import type { Data } from './domain';
import { budgetTitle } from './MoneyViews';
import { AsyncForm, Choice, Dialog, Field } from './ui';

function download(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Backups({ data, campaign, owner, committed }: { data: Data; campaign: string; owner: string; committed: () => void }) {
  const [type, setType] = useState('gifts');
  const [recipient, setRecipient] = useState('');
  const [event, setEvent] = useState('');
  const [bundle, setBundle] = useState<ReturnType<typeof readArchive>>();
  const [prepared, setPrepared] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const present = () => active.current && !document.hidden;
  const gifts = forCampaign(data.gifts, campaign);
  const events = forCampaign(data.celebrations, campaign);
  const exportCsv = () => {
    let rows: (string | number | null)[][];
    if (type === 'budgets') rows = [['Presupuesto', 'Límite EUR', 'Previsto EUR', 'Real EUR', 'Pendiente EUR', 'Restante EUR', 'Exceso EUR'], ...forCampaign(data.budgets, campaign).map(item => {
      const stats = budgetTotals(item, gifts);
      return [budgetTitle(item, data), inputMoney(item.limit_cents), inputMoney(stats.expected), inputMoney(stats.actual), inputMoney(stats.pending), inputMoney(stats.remaining), inputMoney(stats.excess)];
    })];
    else if (type === 'settlements') rows = [
      ['Familiar', 'Regalos asignados EUR', 'Pagado directamente EUR', 'Adelantado EUR', 'Recibido EUR', 'Saldo pendiente EUR'],
      ...data.people.filter(p => p.giver || gifts.some(gift => gift.giver_id === p.id)).map(p => {
        const stats = settlement(p.id, campaign, gifts, data.financial_movements);
        return [p.name, inputMoney(stats.assigned), inputMoney(stats.direct), inputMoney(stats.advanced), inputMoney(stats.received), inputMoney(stats.balance)];
      }), [], ['Familiar', 'Fecha', 'Movimiento', 'Importe EUR', 'Medio de pago', 'Observaciones'],
      ...forCampaign(data.financial_movements, campaign).map(item => [nameOf(data.people, item.person_id), displayDate(item.day), movementNames[item.kind], inputMoney(item.amount_cents), item.payment_method, item.notes]),
    ];
    else rows = [['Regalo','Cantidad','Destinatario','Celebración','Familiar','Responsable','Tienda','Estado','Previsto unitario EUR','Real unitario EUR','Previsto EUR','Real neto EUR','Fecha de compra','Fecha de entrega','Enlace','Referencia','Pedido','Recepción prevista','Ubicación','Notas'],
      ...gifts.filter(g => (!recipient || g.recipient_id === recipient) && (!event || g.celebration_id === event)).map(g => [
        g.name,g.quantity,nameOf(data.people,g.recipient_id,''),nameOf(events,g.celebration_id,''),nameOf(data.people,g.giver_id,''),nameOf(data.people,g.buyer_id,''),nameOf(data.stores,g.store_id,''),
        statuses[g.status],inputMoney(g.expected_cents),inputMoney(g.actual_cents),inputMoney(expected(g)),inputMoney(actual(g)),displayDate(g.purchased_on),displayDate(g.delivered_on),
        g.product_url,g.reference,g.order_number,displayDate(g.arrival_date),nameOf(data.storage_locations,g.location_id,''),g.notes,
      ])];
    download(new File([csv(rows)], 'xmas-' + type + '-' + today() + '.csv', { type: 'text/csv;charset=utf-8' }));
  };
  return <section className="stack">
    <h1>Copias de seguridad</h1>
    <p className="notice">Los archivos contienen información privada. Guárdalos en un lugar de confianza y haz una copia al finalizar cada campaña.</p>
    <article className="item stack"><h2>Exportar datos a Excel</h2>
      <Field label="Contenido"><select value={type} onChange={event => setType(event.target.value)}><option value="gifts">Regalos</option><option value="budgets">Presupuestos</option><option value="settlements">Liquidaciones familiares</option></select></Field>
      {type === 'gifts' && <div className="field-grid">
        <Choice label="Destinatario" name="recipient" items={data.people.filter(p => p.recipient)} value={recipient} onChange={setRecipient} empty="Todos"/>
        <Choice label="Celebración" name="event" items={events} value={event} onChange={setEvent} empty="Todas"/>
      </div>}
      <button className="secondary" disabled={!campaign} onClick={exportCsv}><Download size={18}/> Descargar CSV</button>
    </article>
    <article className="item stack"><h2>Copia completa</h2><p>Todas las campañas, su historial y sus fotografías.</p>
      <button className="primary" disabled={busy} onClick={async () => {
        setBusy(true); setError(''); setResult('');
        try {
          const bytes = await exportBackup(data, present);
          if (!present()) return;
          const file = new File([new Uint8Array(bytes)], 'gestiones-xmas-' + today() + '.zip', { type: 'application/zip' });
          setPrepared(file);
          setResult('Copia preparada.');
        } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
      }}><FileArchive size={18}/> {busy ? 'Procesando…' : 'Preparar copia ZIP'}</button>
      {prepared && <div className="button-row"><button className="secondary" onClick={() => download(prepared)}><Download size={17}/> Descargar ZIP</button>
        {navigator.canShare?.({ files: [prepared] }) && <button className="secondary" onClick={() => void navigator.share({ files: [prepared] }).catch(reason => {
          if (reason?.name !== 'AbortError') setError(message(reason));
        })}><Share2 size={17}/> Compartir archivo</button>}
      </div>}
    </article>
    <article className="item stack"><h2>Restaurar una copia</h2><p>La restauración añade una copia de las campañas y sus datos. Conserva los registros existentes.</p>
      <label className="file-button"><FileUp size={18}/> Seleccionar ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true); setError(''); setResult('');
        try {
          if (file.size > backupLimit) throw new Error('El archivo supera el límite de 64 MB.');
          const opened = readArchive(new Uint8Array(await file.arrayBuffer()));
          if (present()) setBundle(opened);
        } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
      }}/></label>
    </article>
    {error && <p className="error" role="alert">{error}</p>}
    {result && <p className="notice" role="status">{result}</p>}
    {bundle && <Dialog title="Confirmar restauración" close={() => setBundle(undefined)}><AsyncForm label="Restaurar como copia" action={async form => {
      if (form.get('confirm') !== 'on') throw new Error('Confirma que quieres añadir los registros de la copia.');
      await importBackup(bundle, owner, present);
      setBundle(undefined); setResult('Copia restaurada. Consulta las campañas importadas en Campañas.'); committed();
    }}>
      <p>Copia del {madridDate(bundle.manifest.date)} · {bundle.manifest.rows.campaigns.length} campañas</p>
      <ul>{bundle.manifest.rows.campaigns.map(c => <li key={c.id}>{c.name}</li>)}</ul>
      <p>{bundle.manifest.rows.gifts.length} regalos · {bundle.manifest.rows.gift_images.length} fotos · {bundle.manifest.rows.people.length} personas · {bundle.manifest.rows.budgets.length} presupuestos · {bundle.manifest.rows.financial_movements.length} movimientos</p>
      <label className="check"><input type="checkbox" required name="confirm"/> Confirmo que quiero añadir estos registros.</label>
    </AsyncForm></Dialog>}
  </section>;
}
