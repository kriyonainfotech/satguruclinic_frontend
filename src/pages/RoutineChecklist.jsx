import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import CustomSelect from '../components/CustomSelect';
import { CheckSquareIcon, ChevronLeftIcon, ChevronRightIcon, EditIcon, EyeIcon, PlusIcon, TrashIcon, XIcon } from '../components/Icons';
import usePermissions from '../permissions/usePermissions';
import './RoutineChecklist.css';

const api = import.meta.env.VITE_API_BASE_URL + '/routine-checklists';
const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
const errorMessage = error => error.response?.data?.message || 'Could not connect. Please try again.';
const groups = [
  { key: 'daily', label: 'Daily work' },
  { key: 'weekly', label: 'Weekly work' },
  { key: 'monthly', label: 'Monthly work' },
];
const clinicDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});
const longDay = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
});
const longMonth = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const clinicDayKey = () => {
  const parts = Object.fromEntries(clinicDate.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join('-');
};
const utcDate = day => new Date(day + 'T00:00:00Z');
const periodFor = (frequency, day) => {
  if (frequency === 'monthly') return day.slice(0, 7);
  if (frequency !== 'weekly') return day;
  const date = utcDate(day);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
};
const isActive = (item, day, today) => day <= today && day >= item.startsOn && (!item.endsOn || day <= item.endsOn);
const personLabel = person => {
  const level = { admin: 'Admin', superadmin: 'Superadmin' }[person.role] ||
    { senior: 'Senior', junior: 'Junior' }[person.teamLevel] || 'Team';
  return [person.name, level, person.category].filter(Boolean).join(' · ');
};

function AddRoutineDialog({ onClose, onSaved }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState({ daily: '', weekly: '', monthly: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    element.querySelector('textarea').focus();
    return () => element.close();
  }, []);

  const items = groups.flatMap(({ key }) => draft[key].split(/\r?\n/)
    .map(text => text.trim()).filter(Boolean).map(text => ({ text, frequency: key })));

  const save = async event => {
    event.preventDefault();
    if (busy || !items.length) return;
    if (items.length > 250 || items.some(item => item.text.length > 200)) {
      setError('Add up to 250 items, with up to 200 characters on each line.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await axios.post(api + '/items/bulk', { items }, auth());
      onSaved(data[0].startsOn);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className="routine-dialog" aria-labelledby="routine-dialog-title" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <form className="routine-dialog-form" onSubmit={save}>
        <header className="routine-dialog-heading">
          <div>
            <h2 id="routine-dialog-title">Add routine work</h2>
            <p>Write one task per line. Save all three sections together.</p>
          </div>
          <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><XIcon size={18} /></button>
        </header>
        <div className="routine-dialog-fields">
          {groups.map(({ key, label }) => (
            <label key={key} htmlFor={'routine-add-' + key}>
              {label}
              <textarea id={'routine-add-' + key} rows={3} value={draft[key]} disabled={busy}
                onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
            </label>
          ))}
          {error && <p className="routine-error" role="alert">{error}</p>}
        </div>
        <footer className="routine-dialog-actions">
          <button type="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" data-primary="true" disabled={busy || !items.length}>
            {busy ? 'Saving…' : 'Save checklist'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function ChecklistOwner({ people, ownerId, onChange, disabled }) {
  const id = useId();
  if (!people.length) return null;
  return (
    <div className="routine-owner-field">
      <label htmlFor={id}>Checklist owner</label>
      <CustomSelect id={id} value={ownerId} disabled={disabled} onChange={onChange}
        options={[{ value: '', label: 'My checklist' }, ...people.map(person => ({
          value: person._id,
          label: personLabel(person),
        }))]} />
    </div>
  );
}

function RoutineList({ ownerId, busy, setBusy, onChanged }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(api, { ...auth(), params: { ownerId: ownerId || undefined }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setItems(data.items); })
      .catch(requestError => { if (!controller.signal.aborted) setError(errorMessage(requestError)); });
    return () => controller.abort();
  }, [ownerId, retry]);

  const changeItem = async (item, remove) => {
    if (busy || ownerId) return;
    setBusy(true);
    setError('');
    const url = api + '/items/' + item._id;
    try {
      if (remove) {
        await axios.delete(url, auth());
        setItems(current => current.filter(row => row._id !== item._id));
        setDeleting(null);
      } else {
        const { data } = await axios.patch(url, { text: editing.text.trim() }, auth());
        setItems(current => current.map(row => row._id === item._id ? { ...row, text: data.text } : row));
        setEditing(null);
      }
      onChanged();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  if (!items) return error ? (
    <div className="routine-list-error" role="alert">
      {error}
      <button type="button" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</button>
    </div>
  ) : <p role="status">Loading routine work…</p>;

  return (
    <>
      {error && <p className="routine-error" role="alert">{error}</p>}
      {!items.length && <p>No current routine work.</p>}
      {groups.map(({ key, label }) => {
        const section = items.filter(item => item.frequency === key);
        if (!section.length) return null;
        return (
          <section className="routine-list-group" key={key} aria-label={label}>
            <h3>{label}</h3>
            <ul>
              {section.map(item => (
                <li key={item._id} className="routine-list-item">
                  {editing?.id === item._id ? (
                    <form className="routine-editor" onSubmit={event => { event.preventDefault(); changeItem(item, false); }}>
                      <input aria-label="Routine item name" value={editing.text} maxLength={200} required
                        onChange={event => setEditing({ id: item._id, text: event.target.value })} />
                      <button type="submit" data-primary="true" disabled={busy || !editing.text.trim()}>Save</button>
                      <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <span>{item.text}</span>
                      {!ownerId && (
                        <div className="routine-item-actions">
                          {deleting === item._id ? (
                            <>
                              <button type="button" className="routine-delete" disabled={busy}
                                onClick={() => changeItem(item, true)}>Confirm delete</button>
                              <button type="button" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button>
                            </>
                          ) : (
                            <>
                              {!item.endsOn && <button type="button" aria-label={'Edit ' + item.text} disabled={busy}
                                onClick={() => { setDeleting(null); setEditing({ id: item._id, text: item.text }); }}>
                                <EditIcon size={14} /> Edit
                              </button>}
                              <button type="button" className="routine-delete" aria-label={'Delete ' + item.text} disabled={busy}
                                onClick={() => { setEditing(null); setDeleting(item._id); }}>
                                <TrashIcon size={14} /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function RoutineListDialog({ people, ownerId, setOwnerId, onClose, onChanged }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="routine-dialog" aria-labelledby="routine-list-title" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <header className="routine-dialog-heading">
        <h2 id="routine-list-title">Routine work list</h2>
        <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><XIcon size={18} /></button>
      </header>
      <div className="routine-dialog-fields">
        <ChecklistOwner people={people} ownerId={ownerId} onChange={setOwnerId} disabled={busy} />
        <RoutineList key={ownerId} ownerId={ownerId} busy={busy} setBusy={setBusy} onChanged={onChanged} />
      </div>
    </dialog>
  );
}

function scrollToToday(sheet, behavior) {
  const date = sheet.querySelector('thead [data-today="true"]');
  const label = sheet.querySelector('thead th');
  if (!date || !label) return;
  const available = sheet.clientWidth - label.offsetWidth;
  const left = sheet.scrollLeft + date.getBoundingClientRect().left - sheet.getBoundingClientRect().left -
    label.offsetWidth - (available - date.offsetWidth) / 2;
  sheet.scrollTo({ left, behavior });
}

function RoutineDateNavigation({ sheetRef, currentMonth }) {
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const update = () => {
      const start = sheet.scrollLeft <= 1;
      const end = sheet.scrollLeft + sheet.clientWidth >= sheet.scrollWidth - 1;
      setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
    };
    const frame = window.requestAnimationFrame(() => {
      if (currentMonth && window.matchMedia('(max-width: 640px)').matches) scrollToToday(sheet, 'instant');
      update();
    });
    sheet.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(sheet);
    return () => {
      window.cancelAnimationFrame(frame);
      sheet.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [sheetRef, currentMonth]);

  const scrollDates = direction => {
    const sheet = sheetRef.current;
    const [label, date] = sheet.querySelectorAll('thead th');
    if (!date) return;
    const count = Math.max(1, Math.floor((sheet.clientWidth - label.offsetWidth) / date.offsetWidth) - 1);
    sheet.scrollBy({ left: count * date.offsetWidth * direction });
  };

  return (
    <div className="routine-date-navigation" role="group" aria-label="Scroll checklist dates">
      <span>Swipe to see dates</span>
      <div className="routine-date-actions">
        {currentMonth && <button type="button" onClick={() => scrollToToday(sheetRef.current)} title="Show today's column">Today</button>}
        <button type="button" aria-label="Scroll to earlier dates" disabled={edges.start} onClick={() => scrollDates(-1)}>
          <ChevronLeftIcon size={17} />
        </button>
        <button type="button" aria-label="Scroll to later dates" disabled={edges.end} onClick={() => scrollDates(1)}>
          <ChevronRightIcon size={17} />
        </button>
      </div>
    </div>
  );
}

function RoutineSheet({ ownerId, day, month, busy, setBusy, openDay }) {
  const [report, setReport] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState(null);
  const [retry, setRetry] = useState(0);
  const sheetRef = useRef(null);
  const own = !ownerId;

  useEffect(() => {
    const controller = new AbortController();
    const params = { ownerId: ownerId || undefined, ...(month ? { month } : { date: day }) };
    axios.get(api, { ...auth(), params, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setReport(data); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); });
    return () => controller.abort();
  }, [ownerId, day, month, retry]);

  const save = async (request, update) => {
    if (busy) return false;
    setBusy(true);
    setSaveError('');
    try {
      const { data } = await request();
      setReport(current => ({ ...current, items: update(current.items, data) }));
      return true;
    } catch (error) {
      setSaveError(errorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return (
    <div className="routine-message" role="alert">
      {loadError}
      <button type="button" onClick={() => { setLoadError(''); setRetry(value => value + 1); }}>Retry</button>
    </div>
  );
  if (!report) return <p className="routine-message" role="status">Loading checklist…</p>;

  const { items, today } = report;
  const first = month ? month + '-01' : day;
  const last = utcDate(first);
  if (month) last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const days = month ? Array.from({ length: last.getUTCDate() }, (_, index) =>
    month + '-' + String(index + 1).padStart(2, '0')) : [day];
  const manage = own && !month && day === today;
  const { completed, possible } = items.reduce((total, item) => {
    const activeDays = days.filter(date => isActive(item, date, today));
    const periods = new Set(activeDays.map(date => periodFor(item.frequency, date)));
    return {
      completed: total.completed + item.checkedDates.filter(date => periods.has(periodFor(item.frequency, date))).length,
      possible: total.possible + periods.size,
    };
  }, { completed: 0, possible: 0 });

  const updateItem = async (item, changes) => {
    const saved = await save(
      () => axios.patch(api + '/items/' + item._id, changes, auth()),
      (rows, updated) => rows.map(row => row._id === item._id ? { ...row, text: updated.text, endsOn: updated.endsOn } : row)
    );
    if (saved) setEditing(null);
  };

  const markItem = (item, date, checked) => save(
    () => axios.put(api + '/items/' + item._id + '/mark', { date, checked }, auth()),
    rows => rows.map(row => {
      if (row._id !== item._id) return row;
      const checkedDates = checked
        ? [...row.checkedDates.filter(value => periodFor(row.frequency, value) !== periodFor(row.frequency, date)), date]
        : row.checkedDates.filter(value => value !== date);
      return { ...row, checkedDates };
    })
  );

  return (
    <>
      <div className="routine-sheet-heading">
        <h2>{month ? longMonth.format(utcDate(first)) : longDay.format(utcDate(day))}</h2>
        {possible > 0 && (
          <div className="routine-progress">
            <span aria-live="polite">{completed} of {possible} completed</span>
            <progress value={completed} max={possible} aria-label="Checklist completion" />
          </div>
        )}
      </div>
      {saveError && <p className="routine-message routine-error" role="alert">{saveError}</p>}
      {items.length === 0 ? (
        <p className="routine-message">{own ? 'No routine work for this period. Use Add routine work to start a checklist.' : 'No routine work for this period.'}</p>
      ) : (
        <>
          {month && <RoutineDateNavigation sheetRef={sheetRef} currentMonth={month === today.slice(0, 7)} />}
          <div ref={sheetRef} className="routine-table-scroll" tabIndex={0} role="region" aria-label="Routine checklist sheet">
            <table className={'routine-table' + (month ? ' routine-table-month' : ' routine-table-day')}>
              <thead>
                <tr>
                  <th scope="col">Routine work</th>
                  {days.map(date => (
                    <th key={date} scope="col" data-today={date === today}>
                      {month && date <= today
                        ? <button type="button" disabled={busy} onClick={() => openDay(date)}
                            aria-label={longDay.format(utcDate(date))}>{Number(date.slice(-2))}</button>
                        : Number(date.slice(-2))}
                    </th>
                  ))}
                  {manage && <th scope="col">Actions</th>}
                </tr>
              </thead>
              {groups.map(({ key, label }) => {
                const section = items.filter(item => item.frequency === key);
                if (!section.length) return null;
                return (
                  <tbody key={key}>
                    <tr className="routine-group">
                      <th scope="rowgroup">{label}</th>
                      <td colSpan={days.length + Number(manage)} />
                    </tr>
                    {section.map((item, index) => (
                      <tr key={item._id}>
                        <th scope="row">
                          {editing?.id === item._id ? (
                            <form className="routine-editor" onSubmit={event => {
                              event.preventDefault();
                              updateItem(item, { text: editing.text.trim() });
                            }}>
                              <input aria-label="Edit routine item" value={editing.text} maxLength={200} required
                                onChange={event => setEditing({ id: item._id, text: event.target.value })} />
                              <button type="submit" data-primary="true" disabled={busy || !editing.text.trim()}>Save</button>
                              <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                            </form>
                          ) : <span>{index + 1}. {item.text}</span>}
                          {!month && item.checkedDates.some(date => date !== day) && (
                            <small className="routine-other-date">Checked on {longDay.format(utcDate(item.checkedDates[0]))}</small>
                          )}
                        </th>
                        {days.map(date => {
                          const active = isActive(item, date, today);
                          const checked = item.checkedDates.includes(date);
                          const accessibleLabel = item.text + ', ' + longDay.format(utcDate(date));
                          return (
                            <td key={date} data-today={date === today} data-unavailable={!active}>
                              {active && own ? (
                                <label className="routine-check-cell" title={accessibleLabel}>
                                  <input type="checkbox" aria-label={accessibleLabel} checked={checked} aria-disabled={busy}
                                    onChange={event => markItem(item, date, event.target.checked)} />
                                </label>
                              ) : active ? (
                                <span className="routine-read-cell" data-checked={checked} aria-label={checked ? 'Completed' : 'Pending'} role="img">
                                  {checked ? '✓' : ''}
                                </span>
                              ) : <span className="routine-sr-only">Unavailable</span>}
                            </td>
                          );
                        })}
                        {manage && <td>
                          {item.endsOn ? <small>Last day</small> : (
                            <div className="routine-item-actions">
                              <button type="button" aria-label={'Edit ' + item.text} title="Edit item" disabled={busy}
                                onClick={() => setEditing({ id: item._id, text: item.text })}><EditIcon size={15} /></button>
                              <button type="button" disabled={busy} title="Keep history and stop repeating after today"
                                aria-label={'Stop repeating ' + item.text + ' after today'}
                                onClick={() => updateItem(item, { archive: true })}>Stop after today</button>
                            </div>
                          )}
                        </td>}
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        </>
      )}
      {items.length > 0 && (
        <p className="routine-legend">
          {own && 'Click a box to check or uncheck it. '}
          Weekly work has one check per Monday–Sunday week. Monthly work has one check per month.
        </p>
      )}
    </>
  );
}

export default function RoutineChecklist() {
  const { can } = usePermissions();
  const mayViewReports = can('routine-checklist:view-reports');
  const mayViewSupervisors = can('routine-checklist:view-supervisors');
  const mayViewOthers = mayViewReports || mayViewSupervisors;
  const [people, setPeople] = useState([]);
  const [peopleError, setPeopleError] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [view, setView] = useState('month');
  const [selectedDay, setDay] = useState('');
  const [selectedMonth, setMonth] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showList, setShowList] = useState(false);
  const [revision, setRevision] = useState(0);
  const today = clinicDayKey();
  const day = selectedDay || today;
  const month = selectedMonth || day.slice(0, 7);
  const shownOwner = mayViewOthers ? ownerId : '';
  const visiblePeople = mayViewOthers ? people : [];

  useEffect(() => {
    if (!mayViewReports && !mayViewSupervisors) return;
    const controller = new AbortController();
    axios.get(api + '/people', { ...auth(), signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setPeople(data);
        setPeopleError('');
        setOwnerId(current => data.some(person => person._id === current) ? current : '');
      })
      .catch(error => { if (!controller.signal.aborted) setPeopleError(errorMessage(error)); });
    return () => controller.abort();
  }, [mayViewReports, mayViewSupervisors]);

  const openDay = date => { setDay(date); setView('day'); };

  return (
    <section className="routine-page">
      <div className="routine-controls">
        <header className="routine-title">
          <div className="routine-icon" aria-hidden="true"><CheckSquareIcon size={23} /></div>
          <h1>Routine Checklist</h1>
          <div className="routine-title-actions">
            <button type="button" disabled={busy} onClick={() => setShowList(true)}><EyeIcon size={16} /> View list</button>
            {!shownOwner && (
              <button type="button" data-primary="true" disabled={busy} onClick={() => setShowAdd(true)}>
                <PlusIcon size={16} /> Add routine work
              </button>
            )}
          </div>
        </header>
        <fieldset className="routine-filters" disabled={busy} aria-label="Checklist filters">
          <div className="routine-view" role="group" aria-label="View by">
            <button type="button" aria-pressed={view === 'day'} onClick={() => setView('day')}>Day</button>
            <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>Month</button>
          </div>
          {view === 'day' ? (
            <label className="routine-period-field">Date
              <input type="date" value={day} max={today} onChange={event => {
                if (event.target.validity.valid) setDay(event.target.value);
              }} />
            </label>
          ) : (
            <label className="routine-period-field">Month
              <input type="month" value={month} max={today.slice(0, 7)} onChange={event => {
                if (event.target.validity.valid) setMonth(event.target.value);
              }} />
            </label>
          )}
          <ChecklistOwner people={visiblePeople} ownerId={shownOwner} onChange={setOwnerId} />
        </fieldset>
      </div>
      {mayViewOthers && peopleError && <p className="routine-message routine-error" role="alert">Could not load reporting users. {peopleError}</p>}
      <section className="routine-sheet" aria-label={shownOwner ? 'Reporting checklist' : 'My routine checklist'}>
        <RoutineSheet key={[shownOwner, view, view === 'month' ? month : day, revision].join(' ')} ownerId={shownOwner}
          day={day} month={view === 'month' ? month : null} busy={busy} setBusy={setBusy} openDay={openDay} />
      </section>
      {showAdd && <AddRoutineDialog onClose={() => setShowAdd(false)} onSaved={startsOn => {
        setShowAdd(false);
        setMonth(startsOn.slice(0, 7));
        setDay(startsOn);
        setView('month');
        setRevision(value => value + 1);
      }} />}
      {showList && <RoutineListDialog people={visiblePeople} ownerId={shownOwner} setOwnerId={setOwnerId}
        onClose={() => setShowList(false)} onChanged={() => setRevision(value => value + 1)} />}
    </section>
  );
}
