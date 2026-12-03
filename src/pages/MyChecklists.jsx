import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CalendarIcon, CheckCircleIcon, ClipboardListIcon } from '../components/Icons';
import './ChecklistTemplates.css';

const api = import.meta.env.VITE_API_BASE_URL + '/checklists/mine';
const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });

const dayFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const formatPeriod = (frequency, period) => {
  const dateKey = frequency === 'weekly' ? period.replace(/^week:/, '') : period;
  const date = new Date((frequency === 'monthly' ? dateKey + '-01' : dateKey) + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return period;
  if (frequency === 'monthly') return monthFormat.format(date);
  return (frequency === 'weekly' ? 'Week of ' : '') + dayFormat.format(date);
};

function ChecklistHistory({ checklist, columns }) {
  return (
    <div className="checklist-sheet-scroll" tabIndex={0} aria-label={checklist.title + ' history'}>
      <table className="checklist-sheet">
        <thead>
          <tr>
            <th scope="col">Work item</th>
            {columns.map(column => (
              <th scope="col" key={column.key} className={column.key === checklist.period ? 'checklist-current-period' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {checklist.items.map(item => (
            <tr key={item._id}>
              <th scope="row">{item.text}</th>
              {columns.map(column => {
                const current = column.key === checklist.period;
                const checked = current ? item.checked : item.checkedPeriods?.includes(column.key);
                return (
                  <td key={column.key} className={current ? 'checklist-current-period' : undefined}>
                    {checked && <CheckCircleIcon size={14} className="checklist-sheet-tick" role="img" aria-label="Completed" />}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MyChecklists() {
  const [checklists, setChecklists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const request = useRef(0);
  const mutation = useRef(false);

  const load = useCallback(async () => {
    if (mutation.current) return;
    const id = ++request.current;
    try {
      const { data } = await axios.get(api, auth());
      if (id !== request.current) return;
      setChecklists(data);
      setError('');
    } catch (err) {
      if (id === request.current) setError(err.response?.data?.message || 'Could not load your checklists.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    window.addEventListener('focus', load);
    return () => {
      ++request.current;
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);

  const toggleItem = async (checklist, item, checked) => {
    if (mutation.current) return;
    mutation.current = true;
    ++request.current;
    setSaving(item._id);
    setError('');
    let refresh = false;
    try {
      await axios.put(api + '/' + checklist._id + '/' + item._id, { period: checklist.period, checked }, auth());
      setChecklists(current => current.map(entry => entry._id === checklist._id && entry.period === checklist.period
        ? { ...entry, items: entry.items.map(row => row._id === item._id
          ? { ...row, checked, checkedPeriods: [
            ...(row.checkedPeriods || []).filter(period => period !== checklist.period),
            ...(checked ? [checklist.period] : []),
          ] }
          : row) }
        : entry));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save your progress.');
      refresh = [404, 409].includes(err.response?.status);
    } finally {
      mutation.current = false;
      setSaving(null);
      if (refresh) load();
    }
  };

  if (loading || (!error && !checklists.length)) return null;

  return (
    <section className="task-assigned-checklists" aria-labelledby="task-assigned-checklists-title">
      <h2 id="task-assigned-checklists-title">Assigned Checklists</h2>
      {error && <p role="alert">{error}</p>}
      <div className="checklist-sheet-list">
        {checklists.map(checklist => {
          const done = checklist.items.filter(item => item.checked).length;
          const total = checklist.items.length;
          const showingHistory = historyId === checklist._id;
          const columns = checklist.columns || [{ key: checklist.period, label: checklist.period }];
          return (
            <section className="checklist-card assigned-checklist-card" key={checklist._id}>
              <div className="assigned-checklist-header">
                <div className="assigned-checklist-identity">
                  <span className="assigned-checklist-icon" aria-hidden="true"><ClipboardListIcon size={18} /></span>
                  <div>
                    <h3>{checklist.title}</h3>
                    <div className="assigned-checklist-period">
                      <span className="assigned-checklist-frequency">{checklist.frequency}</span>
                      <span>{formatPeriod(checklist.frequency, checklist.period)}</span>
                    </div>
                  </div>
                </div>
                <div className="assigned-checklist-tools">
                  <div className="assigned-checklist-progress">
                    <span>{done} of {total} done</span>
                    <progress value={done} max={total || 1} aria-label={'Checklist progress for ' + checklist.title} />
                  </div>
                  {columns.length > 1 && (
                    <button type="button" className="assigned-checklist-history" aria-expanded={showingHistory}
                      onClick={() => setHistoryId(showingHistory ? null : checklist._id)}>
                      <CalendarIcon size={15} aria-hidden="true" /> {showingHistory ? 'Current checklist' : 'View history'}
                    </button>
                  )}
                </div>
              </div>
              {showingHistory ? <ChecklistHistory checklist={checklist} columns={columns} /> : (
                <ul className="assigned-checklist-items">
                  {checklist.items.map(item => (
                    <li key={item._id}>
                      <label className={item.checked ? 'is-checked' : undefined}>
                        <input type="checkbox" checked={item.checked} disabled={saving !== null}
                          onChange={event => toggleItem(checklist, item, event.target.checked)} />
                        <span>{item.text}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
