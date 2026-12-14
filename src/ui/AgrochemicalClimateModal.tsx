import { useEffect, useMemo, useRef, useState } from 'react';
import { webSupabaseClient } from '../backend/supabase/runtime';
import { climateLabels, climateRange, colombiaDateTime, criteriaForReading, evaluateClimateParameter, type ClimateMetric, type ClimateCriteria, type ClimateDashboard, type ClimateReading, type ClimateRule } from '../backend/supabase/climate';
import { X, Thermometer, Droplets, History, Download, RefreshCw, CalendarDays, ClipboardList } from 'lucide-react';
import './agrochemicalClimate.css';

const number = (v: number) => Number(v).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const time = (v: string) => new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota' });
function ParameterConditions({ criteria, value, metric, code = '' }: { criteria: ClimateCriteria; value: number; metric: ClimateMetric; code?: string }) {
  const evaluated = criteria.rules.filter(r => !code || r.code === code).map(rule => ({ rule, ...evaluateClimateParameter(rule, value, criteria.reference, metric) }));
  const order = { outside: 0, unknown: 1, reference: 2, within: 3 };
  return <section aria-label={metric === 'temperature' ? 'Evaluación de temperatura' : 'Evaluación de humedad'}><h3>{metric === 'temperature' ? 'Temperatura' : 'Humedad relativa'} · {number(value)} {metric === 'temperature' ? '°C' : '%'}</h3><div className="climate-summary" aria-live="polite">{Object.entries(climateLabels).map(([status, label]) => <div key={status} className={`climate-status ${status}`}><strong>{evaluated.filter(r => r.status === status).length}</strong><span>{label}</span></div>)}</div>
    <div className="climate-products">{evaluated.sort((a, b) => order[a.status] - order[b.status] || a.rule.name.localeCompare(b.rule.name)).map(({ rule, status, reasons }) => <details className={`climate-product ${status}`} key={rule.code}>
      <summary><span><b>{rule.name}</b><small>{rule.code}</small></span><span className={`climate-badge ${status}`}>{climateLabels[status]}</span></summary>
      {reasons.length > 0 && <ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      <p><b>Ficha:</b> {metric === 'temperature' ? rule.temperature_text : rule.humidity_text}</p><p>{rule.details}</p>
      {status !== 'within' && criteria.reference && <p>Los parámetros sin límite numérico usan la referencia preventiva interna. No es una certificación del estado del producto.</p>}
      <small>{criteria.source} · página {rule.page}</small>
    </details>)}</div></section>;
}
function ProductConditions({ criteria, t, h, code = '' }: { criteria: ClimateCriteria; t: number; h: number; code?: string }) {
  return <div className="climate-separated"><ParameterConditions criteria={criteria} value={t} metric="temperature" code={code} /><ParameterConditions criteria={criteria} value={h} metric="humidity" code={code} /></div>;
}
// Las fechas de lectura son días de Colombia. Cada día tiene dos turnos.
function shiftIndex(reading: ClimateReading) {
  const day = Date.parse(reading.reading_date + 'T00:00:00Z') / 86400000;
  return day * 2 + (reading.period === 'PM' ? 1 : 0);
}

function ClimateChart({ readings, metric, rule, criteria, from, to }: { readings: ClimateReading[]; metric: 'temperature_c' | 'humidity_percent'; rule?: ClimateRule; criteria?: ClimateCriteria; from: string; to: string }) {
  const temperature = metric === 'temperature_c';
  const title = temperature ? 'Temperatura (°C)' : 'Humedad relativa (%)';
  const limits: { value: number; label: string }[] = [];
  if (criteria) {
    if (temperature) {
      const has = !!rule && (rule.t_min !== null || rule.t_max !== null);
      const low = has ? rule!.t_min : criteria.reference?.t_min;
      const high = has ? rule!.t_max : criteria.reference?.t_max;
      if (low != null) limits.push({ value: low, label: `Mín. ${low}${has ? '' : ' ref.'}` });
      if (high != null) limits.push({ value: high, label: `Máx. ${high}${has ? '' : ' ref.'}` });
    } else {
      const high = rule?.h_max ?? criteria.reference?.h_max;
      if (high != null) limits.push({ value: high, label: `${rule?.h_max == null ? '<' : '≤'} ${high} %${rule?.h_max == null ? ' ref.' : ''}` });
    }
  }
  const values = readings.map(r => Number(r[metric]));
  const low = temperature ? Math.floor(Math.min(...values, ...limits.map(l => l.value), 20) - 3) : 0;
  const high = temperature ? Math.ceil(Math.max(...values, ...limits.map(l => l.value), 30) + 3) : 100;
  const start = new Date(`${from}T00:00:00-05:00`).getTime(), end = new Date(`${to}T23:59:59-05:00`).getTime();
  const x = (r: ClimateReading) => 48 + (new Date(r.measured_at).getTime() - start) / (end - start) * 550;
  const y = (v: number) => 170 - (v - low) / (high - low) * 135;
  return <section className="climate-chart"><h3>{title}</h3>{!readings.length ? <p>Sin mediciones en este periodo.</p> : <>
    <svg viewBox="0 0 660 205" role="img" aria-label={`${title}: ${readings.length} mediciones. Valores exactos en el historial.`}>
      {[0, .25, .5, .75, 1].map(f => <g key={f}><line x1="48" x2="610" y1={y(low + f * (high - low))} y2={y(low + f * (high - low))} stroke="#dce5de" /><text x="40" y={y(low + f * (high - low)) + 4} textAnchor="end">{number(low + f * (high - low))}</text></g>)}
      {limits.map(l => <g key={l.label}><line x1="48" x2="610" y1={y(l.value)} y2={y(l.value)} stroke="#a45c00" strokeDasharray="5 4" /><text x="605" y={y(l.value) - 5} textAnchor="end">{l.label}</text></g>)}
      {readings.map((r, i) => <g key={r.id}>{i > 0 && shiftIndex(r) === shiftIndex(readings[i - 1]) + 1 && <line x1={x(readings[i - 1])} y1={y(Number(readings[i - 1][metric]))} x2={x(r)} y2={y(Number(r[metric]))} stroke={temperature ? '#157f55' : '#2874a6'} strokeWidth="2" />}
        <circle cx={x(r)} cy={y(Number(r[metric]))} r="4" fill={temperature ? '#157f55' : '#2874a6'}><title>{time(r.measured_at)} · {r.period}: {number(r[metric])} {temperature ? '°C' : '%'}</title></circle></g>)}
      {Array.from({ length: from === to ? 5 : Math.round((end - start) / 86400000) }, (_, i) => {
        const instant = from === to ? start + i * 6 * 3600000 : start + (i + .5) * 86400000;
        const px = 48 + (instant - start) / (end - start) * 550;
        return <g key={i}><line x1={px} x2={px} y1="173" y2="178" stroke="#84978c" /><text x={px} y="195" textAnchor="middle" fontSize="10">{from === to ? `${String(i * 6).padStart(2, '0')}:00` : new Date(instant).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit' })}</text></g>;
      })}
    </svg><small>Mín. {number(Math.min(...values))} · Promedio {number(values.reduce((a, b) => a + b, 0) / values.length)} · Máx. {number(Math.max(...values))}</small></>}
  </section>;
}

function ProductHistoryChart({ readings, dashboard, code, metric }: { readings: ClimateReading[]; dashboard: ClimateDashboard; code: string; metric: ClimateMetric }) {
  if (!readings.length) return null;
  const colors = { outside: '#c74438', within: '#26864c', reference: '#4b85ac', unknown: '#c29432' };
  return <section className="climate-chart climate-product-history"><h3>{metric === 'temperature' ? 'Evaluación de temperatura' : 'Evaluación de humedad'}</h3><div className="climate-legend">{Object.entries(colors).map(([status, color]) => <span key={status}><i style={{ background: color }} />{climateLabels[status as keyof typeof climateLabels]}</span>)}</div>
    <div className="climate-bars">{readings.map(r => {
      const c = criteriaForReading(r, dashboard);
      const states = c?.rules.filter(item => !code || item.code === code).map(item => evaluateClimateParameter(item, Number(metric === 'temperature' ? r.temperature_c : r.humidity_percent), c.reference, metric).status) ?? [];
      return <div className="climate-bar-row" key={r.id}><small>{r.reading_date.slice(5)} {r.period}</small><div className="climate-bar" role="img" aria-label={`${time(r.measured_at)}: ${Object.keys(colors).map(status => `${states.filter(s => s === status).length} ${climateLabels[status as keyof typeof climateLabels]}`).join(', ')}`}>
        {Object.entries(colors).map(([status, color]) => { const n = states.filter(s => s === status).length; return n > 0 ? <span key={status} style={{ width: `${100 * n / states.length}%`, background: color }} title={`${n} ${climateLabels[status as keyof typeof climateLabels]}`}>{n}</span> : null; })}
        {!states.length && <span>Sin criterio histórico</span>}
      </div></div>;
    })}</div></section>;
}

export default function AgrochemicalClimateModal({ onClose }: { onClose: () => void }) {
  const [dashboard, setDashboard] = useState<ClimateDashboard | null>(null);
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(colombiaDateTime().slice(0, 10));
  const [showHistory, setShowHistory] = useState(false);
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState<ClimateReading | null>(null);
  const dialog = useRef<HTMLElement>(null);
  const range = useMemo(() => climateRange(anchor, mode), [anchor, mode]);
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; dialog.current?.focus(); return () => previous?.focus(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setSelected(null);
    void Promise.resolve(webSupabaseClient().rpc('climate_dashboard', { p_from: range.from, p_to: range.to })).then(({ data, error: problem }) => {
      if (!active) return;
      if (problem) { if (problem.code === '42501') setDashboard(null); setError('No se pudo consultar el control ambiental. Verifica conexión y permisos; los datos anteriores pueden estar desactualizados.'); }
      else { setDashboard(data as ClimateDashboard); setError(''); }
    }).catch(() => { if (active) setError('No se pudo consultar el control ambiental. Intenta actualizar.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [range.from, range.to, refreshKey]);
  async function exportMonth() {
    if (exporting) return;
    setExporting(true); setExportMessage('');
    const month = anchor.slice(0, 7);
    const fullMonth = climateRange(`${month}-01`, 'month');
    try {
      const { data, error: problem } = await webSupabaseClient().rpc('climate_dashboard', { p_from: fullMonth.from, p_to: fullMonth.to });
      if (problem || !data) throw new Error('No se pudo consultar el mes completo. Verifica la conexión y los permisos.');
      const { downloadClimateMonth } = await import('../platform/climateTemplateExport');
      await downloadClimateMonth(month, (data as ClimateDashboard).readings);
      setExportMessage(`Historial de ${month} exportado.`);
    } catch (problem) { setExportMessage(problem instanceof Error ? problem.message : 'No se pudo exportar el historial mensual.'); }
    finally { setExporting(false); }
  }
  const criteria = dashboard?.criteria.find(c => c.version === dashboard.current_version);
  const readings = (dashboard?.readings ?? []).filter(r => r.reading_date >= range.from && r.reading_date <= range.to).sort((a, b) => shiftIndex(a) - shiftIndex(b));
  const invalidHistoryRange = !!historyFrom && !!historyTo && historyFrom > historyTo;
  const historyReadings = invalidHistoryRange ? [] : readings.filter(r => (!historyFrom || r.reading_date >= historyFrom) && (!historyTo || r.reading_date <= historyTo));
  useEffect(() => { setHistoryFrom(''); setHistoryTo(''); }, [range.from, range.to]);
  const rule = criteria?.rules.find(r => r.code === code);
  const latest = readings.at(-1);
  const shown = selected ?? latest;
  const dateLabel = (date: string) => date.split('-').reverse().join('/');
  const summary = [
    { icon: Thermometer, label: 'Temperatura', value: latest ? number(latest.temperature_c) + ' °C' : '—', note: 'Última lectura' },
    { icon: Droplets, label: 'Humedad relativa', value: latest ? number(latest.humidity_percent) + ' %' : '—', note: 'Última lectura' },
    { icon: ClipboardList, label: 'Mediciones', value: dashboard ? readings.length : '—', note: readings.filter(r => r.period === 'AM').length + ' AM · ' + readings.filter(r => r.period === 'PM').length + ' PM' },
    { icon: CalendarDays, label: 'Última medición', value: latest ? dateLabel(latest.reading_date) : '—', note: latest ? new Date(latest.measured_at).toLocaleTimeString('es-CO', {timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit'}) + ' · Colombia' : 'Sin lectura' },
  ];
  const shownCriteria = shown && dashboard ? criteriaForReading(shown, dashboard) : undefined;
  return <div className="modal-backdrop"><section ref={dialog} tabIndex={-1} className="agro-expiration-modal climate-modal" role="dialog" aria-modal="true" aria-labelledby="climate-title" onKeyDown={event => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'Tab') { const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, a[href]'); if (!controls?.length) return; const first = controls[0], last = controls[controls.length - 1]; if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
  }}>
    <header className="evidence-header"><div><p className="eyebrow">Agroquímicos · Bodega Azul</p><h2 id="climate-title"><Thermometer size={22} /> Temperatura y humedad</h2></div>
      <div className="climate-actions">
      <button type="button" aria-expanded={showHistory} aria-controls="climate-measurement-history" onClick={() => setShowHistory(value => !value)}><History size={16}/>{showHistory ? 'Ocultar historial' : 'Ver historial'}</button>
        <button className="climate-download" title={`Excel MP-F-010 · Todas las lecturas de ${anchor.slice(0,7)}`} type="button" disabled={exporting || loading || !dashboard} onClick={() => void exportMonth()}><Download size={16}/>{exporting ? 'Exportando…' : 'Exportar historial mensual'}</button>
      </div><button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><X size={18} /></button></header>
    <div className="agro-expiration-body climate-body">
      {error && <p role="alert" className="climate-error">{error}</p>}
      <section className="climate-dashboard"><div className="climate-fields climate-toolbar">
        <label>Periodo<select value={mode} onChange={e => setMode(e.target.value as 'day' | 'week' | 'month')}><option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option></select></label>
        <label>Fecha del periodo<input type="date" value={anchor} onChange={e => { if (e.target.value) setAnchor(e.target.value); }} /></label>
        <label>Producto<select value={code} onChange={e => setCode(e.target.value)}><option value="">Todos los productos</option>{criteria?.rules.map(r => <option key={r.code} value={r.code}>{r.code} · {r.name}</option>)}</select></label>
        <button type="button" disabled={loading} onClick={() => setRefreshKey(v => v + 1)}><RefreshCw size={15}/>Actualizar registros</button>
      </div>
      <div id="climate-measurement-history" hidden={!showHistory}>
      <section className="climate-history" aria-label="Historial de mediciones">
        <h3>Historial de mediciones</h3>
        <p>Filtra las fechas dentro del periodo seleccionado: {range.from} a {range.to}.</p>
        <div className="climate-fields">
          <label>Desde<input type="date" aria-label="Historial desde" min={range.from} max={range.to} value={historyFrom} onInput={e => {setHistoryFrom(e.currentTarget.value);setSelected(null);}} /></label>
          <label>Hasta<input type="date" aria-label="Historial hasta" min={range.from} max={range.to} value={historyTo} onInput={e => {setHistoryTo(e.currentTarget.value);setSelected(null);}} /></label>
          <button type="button" onClick={() => {setHistoryFrom('');setHistoryTo('');setSelected(null);}}>Limpiar fechas</button>
        </div>
        {invalidHistoryRange ? <p role="alert">La fecha inicial debe ser anterior o igual a la final.</p> : <p>{historyReadings.length} mediciones en la lista. Las gráficas conservan el periodo completo.</p>}
        {!invalidHistoryRange && !historyReadings.length && <p>No hay mediciones para estas fechas.</p>}
        <ul className="climate-history-list">
          {[...historyReadings].reverse().map(r => {
            const c = dashboard ? criteriaForReading(r, dashboard) : undefined;
            const statusText = (metric: ClimateMetric) => {
              const values = c?.rules.filter(item => !code || item.code === code).map(item => evaluateClimateParameter(item, Number(metric === 'temperature' ? r.temperature_c : r.humidity_percent), c.reference, metric)) ?? [];
              return code ? values[0] ? climateLabels[values[0].status] : 'Sin criterio histórico' : `${values.filter(a => a.status === 'outside').length} / ${values.length} fuera de criterio`;
            };
            return <li key={r.id}>
              <div className="climate-history-heading"><strong>{time(r.measured_at)} · {r.period}</strong><button type="button" onClick={() => { setSelected(r); requestAnimationFrame(() => { const detail = dialog.current?.querySelector<HTMLDetailsElement>('.climate-detail'); if (detail) { detail.open = true; detail.scrollIntoView({block:'start'}); } }); }}>Ver productos</button></div>
              <div className="climate-history-measures"><div><b>Temperatura: {number(r.temperature_c)} °C</b><small>{statusText('temperature')}</small></div><div><b>Humedad: {number(r.humidity_percent)} %</b><small>{statusText('humidity')}</small></div></div>
              <span>{r.responsible_name}</span>{r.notes && <small>{r.notes}</small>}{!r.criteria_version && <small>Evaluación retrospectiva</small>}
            </li>;
          })}
        </ul>
      </section>
      </div>
      <div className="climate-kpis">
        {summary.map(({icon: Icon,label,value,note}) => <div key={label}>
          <Icon size={20} aria-hidden="true"/><span>{label}</span><strong>{value}</strong><small>{note}</small>
        </div>)}
      </div>
      <div className="climate-caption"><strong>{dateLabel(range.from)}{range.from !== range.to && ' – ' + dateLabel(range.to)}</strong>
        <span>Líneas discontinuas · {code ? 'Límites del producto o referencia interna' : 'Referencia preventiva interna'}</span>
      </div>
      {exportMessage && <p role="status">{exportMessage}</p>}
      {loading && <p role="status">Consultando mediciones…</p>}
      <div className="climate-charts"><ClimateChart readings={readings} metric="temperature_c" rule={rule} criteria={criteria} {...range} /><ClimateChart readings={readings} metric="humidity_percent" rule={rule} criteria={criteria} {...range} /></div>
      {dashboard && <div className="climate-separated climate-comparison"><ProductHistoryChart readings={readings} dashboard={dashboard} code={code} metric="temperature" /><ProductHistoryChart readings={readings} dashboard={dashboard} code={code} metric="humidity" /></div>}
      {!loading && !readings.length && <p>No hay mediciones registradas en este periodo.</p>}
      {criteria && <details className="climate-method"><summary>Criterios de evaluación · {criteria.rules.length} productos del PDF</summary><p>La lectura ambiental de Bodega Azul se compara con cada ficha del catálogo suministrado. No demuestra daño ni certifica la calidad del producto; tampoco representa mediciones individuales de cada envase.</p>
        {criteria.reference ? <><p><b>Referencia preventiva interna:</b> {criteria.reference.t_min}–{criteria.reference.t_max} °C y humedad menor al {criteria.reference.h_max} %. Solo completa parámetros sin límite numérico confirmado. Los límites de la ficha tienen prioridad.</p><p>{criteria.reference.note}</p>{criteria.reference.sources.map(s => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></p>)}</> : <p>Donde no existe límite numérico confirmado se muestra «Criterio incompleto».</p>}
        <p>Se conservan las advertencias de formulación. Cada barra representa una lectura. Los gráficos no rellenan lecturas faltantes. Una medición por mañana y por tarde.</p></details>}
      {shown && shownCriteria && <details className="climate-detail" open={!!selected || !!code}><summary>Detalle por producto</summary><section><h3>{selected ? 'Medición seleccionada' : 'Última medición del periodo'} · {time(shown.measured_at)}</h3><p>{number(shown.temperature_c)} °C · {number(shown.humidity_percent)} % · {shown.criteria_version ? 'Evaluación con los criterios conservados al registrar.' : 'Evaluación retrospectiva con los criterios actuales.'}</p><ProductConditions criteria={shownCriteria} t={Number(shown.temperature_c)} h={Number(shown.humidity_percent)} code={code} /></section></details>}
      </section>
    </div>
  </section></div>;
}
