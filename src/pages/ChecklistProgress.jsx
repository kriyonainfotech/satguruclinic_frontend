import ExcelExportButton from '../components/ExcelExportButton';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ClipboardListIcon, XIcon } from '../components/Icons';
import CustomSelect from '../components/CustomSelect';

const completionTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});
const clinicDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const monthNames = Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, index, 1)))
);
const statusOptions = [
  { value: '', label: 'All statuses' },
  { value: 'Completed', label: 'Completed' },
  { value: 'In progress', label: 'In progress' },
  { value: 'Not started', label: 'Not started' },
  { value: 'Access off', label: 'Access off' },
];

async function loadMonthlyReport(month, frequency, memberId, templates, config) {
  const base = import.meta.env.VITE_API_BASE_URL + '/checklists';
  const first = month + '-01';
  const getReport = params => axios.get(base + '/reports/progress', {
    ...config, params: { ...params, ...(memberId ? { memberId } : {}) },
  }).then(({ data }) => data);
  try {
    const firstReport = await getReport({ date: first, range: 'month', frequency });
    if (firstReport.range === 'month') return firstReport;
    if (firstReport.date !== first || !Array.isArray(firstReport.reports)) {
      throw new Error('Restart the backend to view monthly reports.');
    }

    // Servers with date-specific reports can supply the month one day at a time.
    const today = firstReport.today || clinicDate.format(new Date());
    const [year, monthNumber] = month.split('-').map(Number);
    const days = month === today.slice(0, 7) ? Number(today.slice(8)) : new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const reports = [];
    const members = new Map();
    const seen = new Set();
    const addDate = (result, date) => {
      if (result.date !== date) throw new Error('Restart the backend to view monthly reports.');
      for (const member of result.members || []) members.set(member.id, member);
      for (const entry of result.reports) {
        if (entry.frequency !== frequency) continue;
        const period = entry.period || (frequency === 'daily' ? date : entry.periodLabel);
        const key = [entry.id, period].join(':');
        if (!seen.has(key)) reports.push({ ...entry, period, reportDate: date });
        seen.add(key);
      }
    };
    addDate(firstReport, first);
    for (let day = 2; day <= days; day += 5) {
      const dates = Array.from({ length: Math.min(5, days - day + 1) }, (_, index) =>
        month + '-' + String(day + index).padStart(2, '0'));
      const results = await Promise.all(dates.map(date => getReport({ date })));
      results.forEach((result, index) => addDate(result, dates[index]));
    }
    return { date: first, today, reports, members: [...members.values()] };
  } catch (error) {
    const { status, data } = error.response || {};
    if (status !== 404 && !(status === 400 && /^invalid checklist\.?$/i.test(data?.message?.trim()))) throw error;
    const today = clinicDate.format(new Date());
    if (month !== today.slice(0, 7)) throw new Error('Restart the backend to view past months.');
    const matching = templates.filter(template => template.frequency === frequency && /^[a-f0-9]{24}$/i.test(template._id));
    const reports = await Promise.all(matching.map(async template => {
      try {
        const { data: progress } = await axios.get(base + '/' + template._id + '/progress', config);
        return { ...progress, id: template._id, frequency, reportDate: today };
      } catch (error) {
        if ([403, 404].includes(error.response?.status)) return null;
        throw error;
      }
    }));
    return { date: first, today, reports: reports.filter(Boolean), currentDateOnly: true };
  }
}

function MemberProgress({ member, items, status, showItems }) {
  const completed = new Map(member.completed.map(item => [item.itemId, item.at]));
  return (
    <details className="checklist-member-progress" open={showItems || undefined}>
      <summary>
        <span>
          <strong>{member.name}</strong>
          {member.category && <small>{member.category}</small>}
        </span>
        <span className="checklist-member-status">
          <span>{completed.size}/{items.length} done</span>
          <small>{status}{!member.canSee && ' / Access off'}</small>
        </span>
      </summary>
      <ul>
        {items.map(item => {
          const markedAt = completed.get(item.id);
          return (
            <li key={item.id}>
              <span>{item.text}</span>
              <small>{completed.has(item.id) ? (markedAt ? completionTime.format(new Date(markedAt)) : 'Done') : 'Pending'}</small>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function countItems(entries) {
  return entries.reduce((counts, entry) => {
    const done = entry.members.reduce((sum, member) => sum + member.completed.length, 0);
    counts.done += done;
    counts.pending += entry.members.length * entry.items.length - done;
    return counts;
  }, { done: 0, pending: 0 });
}

export default function ChecklistProgress({ template, templates, onClose }) {
  const [report, setReport] = useState(null);
  const [month, setMonth] = useState('');
  const [checklistId, setChecklistId] = useState(template?._id || '');
  const [memberId, setMemberId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [expandedDay, setExpandedDay] = useState(null);

  const today = clinicDate.format(new Date());
  const frequency = template?.frequency || 'daily';
  const selectedMonth = month || today.slice(0, 7);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setExpandedDay(null);
    setLoading(true);
    loadMonthlyReport(selectedMonth, frequency, memberId, templates, {
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
    }).then(data => {
      if (!controller.signal.aborted) setReport(data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        setError(error.response?.data?.message || (error.response ? 'Could not load checklist reports.' : error.message));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [selectedMonth, frequency, memberId, refresh, templates]);

  const [selectedYear, selectedMonthNumber] = selectedMonth.split('-');
  const currentYear = Number(today.slice(0, 4));
  const oldestYear = Math.min(currentYear, ...templates.filter(entry => entry.frequency === frequency && entry.createdAt)
    .map(entry => Number(entry.createdAt.slice(0, 4))).filter(Number.isFinite));
  const years = Array.from({ length: currentYear - oldestYear + 1 }, (_, index) => {
    const year = String(currentYear - index);
    return { value: year, label: year };
  });
  const months = monthNames.map((label, index) => ({ label, value: String(index + 1).padStart(2, '0') }))
    .filter(option => selectedYear + '-' + option.value <= today.slice(0, 7));
  const checklists = report?.reports || [];
  const checklistOptions = templates.filter(entry => entry.frequency === frequency).map(entry => ({ value: entry._id, label: entry.title }));
  if (template && !checklistOptions.some(option => option.value === template._id)) {
    checklistOptions.push({ value: template._id, label: template.title });
  }
  const names = new Map([
    ...(report?.members || []).map(member => [member.id, member.name]),
    ...checklists.flatMap(entry => entry.members.map(member => [member.id, member.name])),
  ]);
  const selectedMemberName = names.get(memberId);
  const memberOptions = [...names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
  const visible = checklists
    .filter(entry => (!checklistId || checklistId === entry.id) && frequency === entry.frequency)
    .map(entry => ({
      ...entry,
      members: entry.members.map(member => {
        const size = member.completed.length;
        const status = entry.items.length > 0 && size === entry.items.length ? 'Completed' : size ? 'In progress' : 'Not started';
        return { ...member, status };
      }).filter(member => (!memberId || memberId === member.id) &&
        (!statusFilter || (statusFilter === 'Access off' ? !member.canSee : member.status === statusFilter))),
    }))
    .filter(entry => entry.members.length > 0);
  const byDate = new Map();
  for (const entry of visible) {
    const date = entry.reportDate || report.date;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(entry);
  }
  const renderChecklist = entry => (
    <section key={entry.id + ':' + (entry.period || entry.periodLabel)} className="checklist-report-group">
      <h4>{entry.title}</h4>
      {entry.members.map(member => <MemberProgress key={member.id} member={member} items={entry.items} status={member.status} showItems={Boolean(memberId)} />)}
    </section>
  );
  const totals = countItems(visible);
  const personLabel = selectedMemberName || (memberId ? 'Selected team member' : 'All team members');
  const monthLabel = monthNames[Number(selectedMonthNumber) - 1] + ' ' + selectedYear;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content checklist-modal checklist-progress-modal" role="dialog" aria-modal="true"
        aria-labelledby="checklist-progress-heading" onClick={event => event.stopPropagation()}>
        <div className="modal-header checklist-report-header">
          <div className="checklist-report-title">
            <span className="checklist-report-icon" aria-hidden="true"><ClipboardListIcon size={20} /></span>
            <h3 id="checklist-progress-heading">{frequency === 'daily' ? 'Daily Checklist Report' : 'Checklist Report'}</h3>
          </div>
          <button type="button" className="modal-close" aria-label="Close report" onClick={onClose}><XIcon size={18} /></button>
        </div>

        <div className="modal-body checklist-progress-body">
          <div className="checklist-report-filters">
            <div className="checklist-report-person-field">
              <label htmlFor="report-member">Team member</label>
              <CustomSelect id="report-member" value={memberId} onChange={setMemberId}
                options={[{ value: '', label: 'All team members' }, ...memberOptions]} />
            </div>
            <div>
              <label htmlFor="report-month">Month</label>
              <CustomSelect id="report-month" value={selectedMonthNumber} options={months}
                onChange={value => setMonth(selectedYear + '-' + value)} />
            </div>
            <div>
              <label htmlFor="report-year">Year</label>
              <CustomSelect id="report-year" value={selectedYear} options={years} onChange={value => {
                const target = value + '-' + selectedMonthNumber;
                setMonth(target > today.slice(0, 7) ? today.slice(0, 7) : target);
              }} />
            </div>
            <details className="checklist-report-more">
              <summary>More filters{(checklistId || statusFilter) && ' (active)'}</summary>
              <div className="checklist-report-extra-fields">
                <div>
                  <label htmlFor="report-checklist">Checklist</label>
                  <CustomSelect id="report-checklist" value={checklistId} onChange={setChecklistId}
                    options={[{ value: '', label: 'All checklists' }, ...checklistOptions]} />
                </div>
                <div>
                  <label htmlFor="report-status">Status</label>
                  <CustomSelect id="report-status" value={statusFilter} onChange={setStatusFilter} options={statusOptions} />
                </div>
              </div>
            </details>
          </div>
          {error && <p className="checklist-report-error" role="alert">{error}</p>}
          {loading && <p className="checklist-report-empty" role="status">Loading checklist report...</p>}
          {!loading && !error && report && (
            <>
              <div className="checklist-report-context">
                <div>
                  <h4>{personLabel}</h4>
                  <p>{monthLabel}</p>
                </div>
                {checklistId && <span>{checklistOptions.find(option => option.value === checklistId)?.label}</span>}
              </div>
              <div className="checklist-progress-summary">
                <span><strong>{byDate.size}</strong> Dates with checklists</span>
                <span className="report-completed"><strong>{totals.done}</strong> Items done</span>
                <span className="report-pending"><strong>{totals.pending}</strong> Items pending</span>
              </div>
              {report.currentDateOnly && <p className="checklist-report-error">Showing only the current period. Restart the backend to load the full month.</p>}
              {!visible.length ? <p className="checklist-report-empty">No checklist entries match these filters.</p> : (
                <div className="checklist-report-table-wrap" tabIndex={0} aria-label="Checklist report by date">
                  <table className="checklist-report-table">
                    <thead>
                      <tr><th scope="col">Date</th><th scope="col">Done</th><th scope="col">Pending</th><th scope="col">Details</th></tr>
                    </thead>
                    <tbody>
                      {[...byDate].reverse().map(([day, entries]) => {
                        const counts = countItems(entries);
                        const expanded = expandedDay === day;
                        return (
                          <React.Fragment key={day}>
                            <tr>
                              <th scope="row">{entries[0].periodLabel}</th>
                              <td><span className="checklist-day-done">{counts.done}</span></td>
                              <td><span className="checklist-day-pending">{counts.pending}</span></td>
                              <td><button type="button" className="checklist-report-details-button" aria-expanded={expanded}
                                aria-controls={expanded ? 'checklist-day-' + day : undefined} onClick={() => setExpandedDay(expanded ? null : day)}>
                                {expanded ? 'Hide details' : 'View details'}
                              </button></td>
                            </tr>
                            {expanded && (
                              <tr id={'checklist-day-' + day} className="checklist-report-expanded">
                                <td colSpan={4}>{entries.map(renderChecklist)}</td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!report.currentDateOnly && <p className="checklist-report-note">Past dates use the currently saved checklist items and recipients.</p>}
            </>
          )}
        </div>

        <div className="modal-footer checklist-progress-footer">
          <ExcelExportButton filename={"checklist-report-" + selectedMonth} rows={visible.flatMap(entry => entry.members.flatMap(member => entry.items.map(item => ({ entry, member, item }))))} disabled={loading || Boolean(error)} columns={[
            ["Date / Period", row => row.entry.periodLabel],
            ["Checklist", row => row.entry.title],
            ["Team member", row => row.member.name],
            ["Item", row => row.item.text],
            ["Status", row => row.member.completed.some(item => item.itemId === row.item.id) ? "Done" : "Pending"],
            ["Completed at", row => { const time = row.member.completed.find(item => item.itemId === row.item.id)?.at; return time ? completionTime.format(new Date(time)) : ""; }],
          ]} />
          <button type="button" className="checklist-report-secondary" onClick={() => {
            setMonth('');
            setChecklistId('');
            setMemberId('');
            setStatusFilter('');
          }}>Reset Filters</button>
          <button type="button" className="checklist-report-secondary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh</button>
          <button type="button" className="crm-btn crm-btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
