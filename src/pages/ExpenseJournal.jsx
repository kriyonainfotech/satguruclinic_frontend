import ExcelExportButton from '../components/ExcelExportButton';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PlusIcon, TrashIcon, CalendarIcon, EditIcon } from '../components/Icons';
import CustomSelect from '../components/CustomSelect';
import CalendarPicker from '../components/CalendarPicker';
import '../App.css';
import './Payments.css';
import moment from 'moment';
import axios from 'axios';
import usePermissions from '../permissions/usePermissions';

const MONTH_LIST = [
  { val: 'All', label: 'All Months' },
  { val: '01', label: 'January' },
  { val: '02', label: 'February' },
  { val: '03', label: 'March' },
  { val: '04', label: 'April' },
  { val: '05', label: 'May' },
  { val: '06', label: 'June' },
  { val: '07', label: 'July' },
  { val: '08', label: 'August' },
  { val: '09', label: 'September' },
  { val: '10', label: 'October' },
  { val: '11', label: 'November' },
  { val: '12', label: 'December' },
];

const journalRequest = (endpoint, method, path = '', data) => axios({
    method,
    url: `${import.meta.env.VITE_API_BASE_URL}/${endpoint}${path}`,
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    data,
});

function readBrowserJournal() {
    try {
        const members = JSON.parse(localStorage.getItem('homeMembers') || '[]');
        const expenses = JSON.parse(localStorage.getItem('homeExpenses') || '[]');
        if (members.length || expenses.length) return { members, expenses };
    } catch {
        return null;
    }
    return null;
}

export default function ExpenseJournal({ title = 'Home Expense', moduleKey = 'home-expense', endpoint = 'home-expenses', allowBrowserImport = false }) {
    const isClinic = moduleKey === 'clinic-expense';
    const groupLabel = isClinic ? 'Category' : 'Member';
    const groupsLabel = isClinic ? 'Categories' : 'Members';
    const { can } = usePermissions();
    const perm = (action) => can(moduleKey + ':' + action);
    const [accounts, setAccounts] = useState(null);
    const [editingExpense, setEditingExpense] = useState(null);
    const [members, setMembers] = useState([]);
    const [expenses, setExpenses] = useState([]);
    const [loadError, setLoadError] = useState('');
    const [saveError, setSaveError] = useState('');
    const saving = useRef(false);
    const requestNumber = useRef(0);
    const [browserJournal, setBrowserJournal] = useState(() =>
        allowBrowserImport && JSON.parse(localStorage.getItem('user') || '{}').role === 'superadmin' ? readBrowserJournal() : null
    );

    const refresh = useCallback(async () => {
        const request = ++requestNumber.current;
        try {
            const { data } = await journalRequest(endpoint, 'get');
            if (request !== requestNumber.current) return;
            setAccounts(data.accounts || []);
            setMembers(data.members);
            setExpenses(data.expenses);
            setLoadError('');
        } catch (error) {
            if (request !== requestNumber.current) return;
            setMembers([]);
            setExpenses([]);
            setLoadError(error.response?.status === 404
                ? `The running backend does not have the ${title} API. Restart the backend and reload this page.`
                : error.response?.data?.message || `Could not load ${title}.`);
        }
    }, [endpoint, title]);

    useEffect(() => {
        refresh();
        const interval = window.setInterval(refresh, 15000);
        window.addEventListener('focus', refresh);
        return () => {
            ++requestNumber.current;
            window.clearInterval(interval);
            window.removeEventListener('focus', refresh);
        };
    }, [refresh]);

    const updateJournal = async (method, path, data, accountOnly = false) => {
        if (saving.current) return false;
        saving.current = true;
        setSaveError('');
        try {
            try {
                await journalRequest(endpoint, method, path, data);
            } catch (error) {
                const missingRoute = error.response?.status === 404 && typeof error.response.data === 'string';
                if (!missingRoute || method !== 'patch') throw error;
                if (!accountOnly) {
                    setSaveError('Restart the backend to save edits to the date, category, purpose or amount.');
                    return false;
                }
                await journalRequest(endpoint, 'patch', path + '/account', { account: data.account });
            }
            await refresh();
            return true;
        } catch (error) {
            setSaveError(error.response?.data?.message || `Could not save ${title}.`);
            return false;
        } finally {
            saving.current = false;
        }
    };

    const [activeMember, setActiveMember] = useState('All');

    // Filters
    const [currentYearStr] = useState(() => new Date().getFullYear().toString());
    const [currentMonthStr] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));

    const [selectedYear, setSelectedYear] = useState(currentYearStr);
    const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
    const [selectedDate, setSelectedDate] = useState('');

    // Modals
    const [showMemberModal, setShowMemberModal] = useState(false);
    const [newMemberName, setNewMemberName] = useState('');

    const [showExpenseModal, setShowExpenseModal] = useState(false);
    const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().substring(0, 10));
    const [expenseAmount, setExpenseAmount] = useState('');
    const [expensePurpose, setExpensePurpose] = useState('');
    const [expenseAccount, setExpenseAccount] = useState('');
    const [expenseMember, setExpenseMember] = useState('');

    const [fullPurposeText, setFullPurposeText] = useState(null);

    const handleAddMember = async (e) => {
        e.preventDefault();
        const name = newMemberName.trim();
        if (!name || !await updateJournal('post', '/members', { name })) return;
        setNewMemberName('');
        setShowMemberModal(false);
    };

    const openExpenseEditor = (expense) => {
        setSaveError('');
        setEditingExpense(expense);
        setExpenseDate(expense.date);
        setExpenseMember(expense.memberId);
        setExpensePurpose(expense.purpose);
        setExpenseAmount(String(expense.amount));
        setExpenseAccount(expense.account || '');
        setShowExpenseModal(true);
    };

    const handleAddExpense = async (e) => {
        e.preventDefault();
        const fields = {
            memberId: expenseMember,
            date: expenseDate,
            amount: Number(expenseAmount),
            purpose: expensePurpose.trim(),
            ...(isClinic ? { account: expenseAccount } : {}),
        };
        const accountOnly = editingExpense && ['memberId', 'date', 'amount', 'purpose']
            .every(field => fields[field] === editingExpense[field]);
        const path = editingExpense ? '/expenses/' + editingExpense.id : '/expenses';
        if (!await updateJournal(editingExpense ? 'patch' : 'post', path, fields, accountOnly)) return;
        setShowExpenseModal(false);
        setExpenseAmount('');
        setExpensePurpose('');
        setExpenseAccount('');
    };

    const handleDeleteMember = async (memberId, memberName, e) => {
        e.stopPropagation();
        if (window.confirm(`Are you sure you want to delete ${groupLabel.toLowerCase()} "${memberName}"?`) &&
            await updateJournal('delete', `/members/${memberId}`) && activeMember === memberId) {
            setActiveMember('All');
        }
    };

    const handleDeleteExpense = async (id) => {
        if (window.confirm('Delete this expense?')) {
            await updateJournal('delete', `/expenses/${id}`);
        }
    };

    const importBrowserJournal = async () => {
        if (window.confirm('Import the Home Expense records saved in this browser into the shared journal?') &&
            await updateJournal('post', '/import', browserJournal)) {
            localStorage.removeItem('homeMembers');
            localStorage.removeItem('homeExpenses');
            setBrowserJournal(null);
        }
    };

    const YEAR_OPTIONS = React.useMemo(() => {
        const years = new Set();
        const currentY = new Date().getFullYear();
        // Add a standard dynamic range: previous 5 years to next 5 years (e.g. 2021 to 2031)
        for (let y = currentY - 5; y <= currentY + 5; y++) {
            years.add(y.toString());
        }
        // Also add any years present in expenses data
        expenses.forEach(e => {
            if (e.date) years.add(e.date.substring(0, 4));
        });
        return Array.from(years).sort().reverse();
    }, [expenses]);

    const dateFilteredExpenses = expenses.filter(e => {
        if (selectedDate) {
            if (e.date !== selectedDate) return false;
        } else {
            if (selectedYear !== 'All') {
                if (e.date.substring(0, 4) !== selectedYear) return false;
            }
            if (selectedMonth !== 'All') {
                if (e.date.substring(5, 7) !== selectedMonth) return false;
            }
        }
        return true;
    });

    const filteredExpenses = dateFilteredExpenses.filter(e => {
        if (activeMember !== 'All' && e.memberId !== activeMember) return false;
        return true;
    });

    const groupOptions = members.map(group => ({ value: group.id, label: group.name }));
    const totalExpense = (isClinic ? filteredExpenses : dateFilteredExpenses).reduce((sum, e) => sum + e.amount, 0);
    const R = "\u20B9";

    return (
        <div className="payments-page-container">
            {/* Top Header Card */}
            <div className="payments-header-card">
                <div className="payments-header-left">
                    <div className="payments-icon-badge">
                        <CalendarIcon size={20} />
                    </div>
                    <div>
                        <h2 className="payments-title">{title}</h2>
                        {browserJournal && (
                            <button type="button" className="btn btn-sm" onClick={importBrowserJournal}>
                                Import browser records
                            </button>
                        )}
                        {loadError && <p role="alert">{loadError}</p>}
                        {isClinic && accounts?.length === 0 && <p role="alert">Restart the backend to save or change payment accounts.</p>}
                        {saveError && !showMemberModal && !showExpenseModal && <p role="alert">{saveError}</p>}
                    </div>
                </div>
                <div className="payments-header-controls">
                    {isClinic && (
                        <div className="payments-filter-select-wrap">
                            <CustomSelect
                                value={activeMember}
                                onChange={setActiveMember}
                                options={[{ value: 'All', label: 'All Categories' }, ...groupOptions]}
                                placeholder="Filter by Category"
                            />
                        </div>
                    )}
                    <div className="payments-filter-select-wrap">
                        <CalendarPicker
                            selectedDate={selectedDate}
                            onChange={(val) => { setSelectedDate(val); setSelectedMonth('All'); setSelectedYear('All'); }}
                            placeholder="Filter by Date"
                            enableYearMonthDropdown={true}
                        />
                    </div>
                    <div className="payments-filter-select-wrap payments-filter-month-wrap">
                        <CustomSelect
                            value={selectedMonth}
                            onChange={(val) => { setSelectedMonth(val); setSelectedDate(''); }}
                            options={MONTH_LIST.map(m => ({ value: m.val, label: m.label }))}
                            placeholder="Select Month"
                        />
                    </div>
                    <div className="payments-filter-select-wrap payments-filter-year-wrap">
                        <CustomSelect
                            value={selectedYear}
                            onChange={(val) => { setSelectedYear(val); setSelectedDate(''); }}
                            options={[{ value: 'All', label: 'All Years' }, ...YEAR_OPTIONS.map(y => ({ value: y, label: y }))]}
                            placeholder="Select Year"
                        />
                    </div>
                </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '10px', msOverflowStyle: 'none', scrollbarWidth: 'none' }}>
                {!isClinic && (
                    <>
                        <button
                            type="button"
                            onClick={() => setActiveMember('All')}
                            style={{
                                padding: '8px 20px',
                                borderRadius: '20px',
                                border: '1px solid #cbd5e1',
                                background: activeMember === 'All' ? '#1e293b' : '#fff',
                                color: activeMember === 'All' ? '#fff' : '#475569',
                                fontWeight: '600',
                                fontSize: '14px',
                                cursor: 'pointer',
                                whiteSpace: 'nowrap',
                                transition: 'all 0.2s'
                            }}
                        >
                            All {groupsLabel}
                        </button>
                        {members.map(m => (
                            <div
                                key={m.id}
                                onClick={() => setActiveMember(m.id)}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '8px 16px',
                                    borderRadius: '20px',
                                    border: '1px solid #cbd5e1',
                                    background: activeMember === m.id ? '#1e293b' : '#fff',
                                    color: activeMember === m.id ? '#fff' : '#475569',
                                    fontWeight: '600',
                                    fontSize: '14px',
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap',
                                    transition: 'all 0.2s',
                                    userSelect: 'none'
                                }}
                            >
                                <span>{m.name}</span>
                                {perm('members') && !m.builtIn && (
                                <span
                                    role="button"
                                    title={`Delete ${m.name}`}
                                    onClick={(e) => handleDeleteMember(m.id, m.name, e)}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        width: '18px',
                                        height: '18px',
                                        borderRadius: '50%',
                                        background: activeMember === m.id ? 'rgba(255,255,255,0.2)' : '#fee2e2',
                                        color: activeMember === m.id ? '#fff' : '#ef4444',
                                        fontSize: '13px',
                                        fontWeight: 'bold',
                                        lineHeight: 1,
                                        cursor: 'pointer',
                                        transition: 'all 0.2s'
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.background = '#ef4444';
                                        e.currentTarget.style.color = '#fff';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.background = activeMember === m.id ? 'rgba(255,255,255,0.2)' : '#fee2e2';
                                        e.currentTarget.style.color = activeMember === m.id ? '#fff' : '#ef4444';
                                    }}
                                >
                                    &times;
                                </span>
                                )}
                            </div>
                        ))}
                    </>
                )}
                {perm('members') && (
                <button
                    type="button"
                    onClick={() => setShowMemberModal(true)}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 20px',
                        borderRadius: '20px',
                        border: '1px dashed #94a3b8',
                        background: '#f8fafc',
                        color: '#475569',
                        fontWeight: '600',
                        fontSize: '14px',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        transition: 'all 0.2s'
                    }}
                >
                    <PlusIcon size={14} /> {isClinic ? 'Manage Categories' : 'Add Member'}
                </button>
                )}
            </div>

            {/* KPI Cards */}
            <div className="payments-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', marginTop: '20px' }}>
                <div className="payments-kpi-card kpi-theme-outflow" style={{ background: '#fff5f5' }}>
                    <div className="payments-kpi-header">
                        <span className="payments-kpi-label">TOTAL EXPENSE</span>
                        <div className="payments-kpi-icon">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>
                        </div>
                    </div>
                    <div className="payments-kpi-value">{R}{totalExpense.toLocaleString()}</div>
                </div>
                {!isClinic && members.map(m => {
                    const mTotal = dateFilteredExpenses.filter(e => e.memberId === m.id).reduce((sum, e) => sum + e.amount, 0);
                    return (
                        <div key={m.id} className="payments-kpi-card" style={{ border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                            <div className="payments-kpi-header">
                                <span className="payments-kpi-label" style={{ color: '#475569' }}>{m.name.toUpperCase()}</span>
                                <div className="payments-kpi-icon" style={{ color: '#64748b', background: '#e2e8f0' }}>
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                </div>
                            </div>
                            <div className="payments-kpi-value" style={{ color: '#0f172a' }}>{R}{mTotal.toLocaleString()}</div>
                        </div>
                    );
                })}
            </div>

            {/* Content Section */}
            <div>
                <div className="payments-section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                        <h3 className="payments-section-title">Expense Journal</h3>
                    </div>
                    <div className="payments-section-actions">
                        <ExcelExportButton filename={moduleKey} rows={filteredExpenses} columns={[
                          ["Date", expense => expense.date],
                          ["Category / Member", expense => members.find(member => member.id === expense.memberId)?.name],
                          ["Purpose", expense => expense.purpose],
                          ["Amount", expense => expense.amount],
                          ["Account", expense => expense.account],
                          ["Added by", expense => expense.addedBy?.name],
                        ]} />
                        {perm('expense-add') && (
                        <button
                            type="button"
                            disabled={isClinic && !accounts?.length}
                            onClick={() => {
                                if (members.length === 0) {
                                    alert(`Please add a ${groupLabel.toLowerCase()} first.`);
                                    return;
                                }
                                setSaveError('');
                                setEditingExpense(null);
                                setExpenseDate(moment().format('YYYY-MM-DD'));
                                setExpenseAmount('');
                                setExpensePurpose('');
                                setExpenseAccount('');
                                setExpenseMember(activeMember !== 'All' ? activeMember : isClinic ? '' : members[0].id);
                                setShowExpenseModal(true);
                            }}
                            className="payments-btn-primary"
                        >
                            <PlusIcon size={14} />
                            <span>Record Expense</span>
                        </button>
                        )}
                    </div>
                </div>

                <div className="desktop-table-container payments-table-card" style={{ marginTop: '20px' }}>
                    <table className="payments-data-table">
                        <thead>
                            <tr>
                                <th>DATE</th>
                                <th>{groupLabel.toUpperCase()}</th>
                                <th>PURPOSE</th>
                                <th>AMOUNT</th>
                                {isClinic && <th>ACCOUNT</th>}
                                <th>ADDED BY</th>
                                <th className="text-right">ACTION</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredExpenses.length === 0 ? (
                                <tr>
                                    <td colSpan={isClinic ? 7 : 6} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>No expenses found for selected filters.</td>
                                </tr>
                            ) : (
                                filteredExpenses.map(exp => {
                                    const member = members.find(m => m.id === exp.memberId);
                                    return (
                                        <tr key={exp.id}>
                                            <td>{moment(exp.date).format('DD MMM YYYY')}</td>
                                            <td>{member ? member.name : isClinic ? 'Uncategorized' : 'Unknown'}</td>
                                            <td>
                                                {exp.purpose.length > 30 ? (
                                                    <>
                                                        {exp.purpose.substring(0, 30)}...
                                                        <span
                                                            style={{ color: '#2563eb', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                                                            onClick={() => setFullPurposeText(exp.purpose)}
                                                        >
                                                            Read More
                                                        </span>
                                                    </>
                                                ) : (
                                                    exp.purpose
                                                )}
                                            </td>
                                            <td style={{ color: '#ef4444', fontWeight: 600 }}>{R}{exp.amount.toLocaleString()}</td>
                                            {isClinic && <td>{exp.account || 'Unspecified'}</td>}
                                            <td>{exp.addedBy?.name || "Unknown"}</td>
                                            <td className="text-right">
                                                <div className="payments-table-actions">
                                                    {isClinic && !!accounts?.length && perm('expense-account') && (
                                                        <button type="button" className="payments-icon-action-btn" title="Edit Expense" aria-label="Edit Expense" onClick={() => openExpenseEditor(exp)}><EditIcon size={15} /></button>
                                                    )}
                                                    {perm('expense-delete') && (
                                                    <button type="button" onClick={() => handleDeleteExpense(exp.id)} className="payments-icon-action-btn" title="Delete">
                                                        <TrashIcon size={15} />
                                                    </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Mobile Cards (Visible on sm/md) */}
                <div className="mobile-cards payments-mobile-cards-grid" style={{ marginTop: '20px' }}>
                    {filteredExpenses.length === 0 ? (
                        <div className="payments-cards-empty">
                            No expenses found for selected filters.
                        </div>
                    ) : (
                        filteredExpenses.map(exp => {
                            const member = members.find(m => m.id === exp.memberId);
                            const memberName = member ? member.name : isClinic ? 'Uncategorized' : 'Unknown';
                            const memberInitials = memberName.substring(0, 2).toUpperCase();
                            const formattedDate = moment(exp.date).format('DD MMM YYYY');
                            return (
                                <div key={exp.id} className="payment-invoice-card payment-col-card">
                                    <div className="pay-card-top-row">
                                        <div className="pay-card-client-wrap">
                                            <div className="pay-card-avatar avatar-expense">
                                                {memberInitials}
                                            </div>
                                            <div className="pay-card-client-info">
                                                <h4 className="pay-card-client-name" title={memberName}>{memberName}</h4>
                                                <span className="pay-card-id-badge">{formattedDate}</span>
                                                <span>Added by {exp.addedBy?.name || "Unknown"}</span>
                                            </div>
                                        </div>
                                        <span className="pay-exp-amount-pill">
                                            {R}{exp.amount.toLocaleString()}
                                        </span>
                                    </div>

                                    <div className="pay-card-metrics-row">
                                        <div className="pay-card-metric-col" style={{ gridColumn: 'span 2' }}>
                                            <span className="pay-card-metric-label">PURPOSE</span>
                                            <span className="pay-card-metric-val" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                {exp.purpose.length > 50 ? exp.purpose.substring(0, 50) + '...' : exp.purpose}
                                                {exp.purpose.length > 50 && (
                                                    <span
                                                        style={{ color: '#2563eb', cursor: 'pointer', fontSize: '12px', fontWeight: 600, display: 'inline-block' }}
                                                        onClick={() => setFullPurposeText(exp.purpose)}
                                                    >
                                                        Read More
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="pay-card-footer">
                                        <span className="pay-card-receipt-tag">{isClinic ? exp.account || 'Unspecified' : title}</span>
                                        <div className="pay-card-actions">
                                            {isClinic && !!accounts?.length && perm('expense-account') && (
                                                <button type="button" className="payments-icon-action-btn" title="Edit Expense" aria-label="Edit Expense" onClick={() => openExpenseEditor(exp)}><EditIcon size={15} /></button>
                                            )}
                                            {perm('expense-delete') && (
                                            <button type="button" onClick={() => handleDeleteExpense(exp.id)} className="pay-card-icon-btn" style={{ color: '#ef4444' }} title="Delete">
                                                <TrashIcon size={16} />
                                            </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* Add Member Modal */}
            {showMemberModal && (
                <>
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000 }} onClick={() => setShowMemberModal(false)}></div>
                    <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: '#fff', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '440px', zIndex: 1001, boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>Manage {groupsLabel}</h3>
                            <button onClick={() => setShowMemberModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: '20px' }}>&times;</button>
                        </div>
                        <form onSubmit={handleAddMember}>
                            {saveError && <p role="alert">{saveError}</p>}
                            <div style={{ marginBottom: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>Add New {groupLabel}</label>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <input
                                        type="text"
                                        value={newMemberName}
                                        onChange={(e) => setNewMemberName(e.target.value)}
                                        placeholder={isClinic ? "e.g. Lab Charges" : "Enter name"}
                                        required
                                        autoFocus
                                        style={{ flex: 1, padding: '10px', border: '1px solid #cbd5e1', borderRadius: '6px', outline: 'none', boxSizing: 'border-box' }}
                                    />
                                    <button type="submit" className="payments-btn-primary" style={{ border: 'none', whiteSpace: 'nowrap' }}>Add</button>
                                </div>
                            </div>
                        </form>

                        {members.length > 0 && (
                            <div style={{ marginTop: '20px', borderTop: '1px solid #f1f5f9', paddingTop: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#64748b', marginBottom: '10px' }}>Existing {groupsLabel} ({members.length})</label>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
                                    {members.map(m => (
                                        <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                                            <span style={{ fontWeight: 600, color: '#334155', fontSize: '14px' }}>{m.name}</span>
                                            {!m.builtIn && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleDeleteMember(m.id, m.name, e)}
                                                    style={{ background: '#fee2e2', color: '#ef4444', border: 'none', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600 }}
                                                    title={`Delete ${m.name}`}
                                                >
                                                    <TrashIcon size={12} /> Delete
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
                            <button type="button" onClick={() => setShowMemberModal(false)} style={{ padding: '8px 16px', background: '#f1f5f9', border: 'none', borderRadius: '6px', color: '#475569', cursor: 'pointer', fontWeight: 600 }}>Close</button>
                        </div>
                    </div>
                </>
            )}

            {/* Add Expense Modal */}
            {showExpenseModal && (
                <>
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000 }} onClick={() => setShowExpenseModal(false)}></div>
                    <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: '#fff', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '450px', zIndex: 1001, boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>{editingExpense ? 'Edit' : 'Record'} {title}</h3>
                            <button onClick={() => setShowExpenseModal(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: '20px' }}>&times;</button>
                        </div>
                        <form onSubmit={handleAddExpense}>
                            {saveError && <p role="alert">{saveError}</p>}
                            <div style={{ marginBottom: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>Date *</label>
                                <CalendarPicker
                                    selectedDate={expenseDate}
                                    onChange={(val) => setExpenseDate(val)}
                                    enableYearMonthDropdown={true}
                                />
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>{groupLabel} *</label>
                                <CustomSelect
                                    value={expenseMember}
                                    onChange={(val) => setExpenseMember(val)}
                                    options={groupOptions}
                                    placeholder={`Select ${groupLabel}`}
                                />
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>Purpose *</label>
                                <input
                                    type="text"
                                    value={expensePurpose}
                                    onChange={(e) => setExpensePurpose(e.target.value)}
                                    required
                                    style={{ width: '100%', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '6px', outline: 'none', boxSizing: 'border-box' }}
                                />
                            </div>
                            <div style={{ marginBottom: '16px' }}>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>Amount ({R}) *</label>
                                <input
                                    type="number"
                                    value={expenseAmount}
                                    onChange={(e) => setExpenseAmount(e.target.value)}
                                    required
                                    min="1"
                                    style={{ width: '100%', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '6px', outline: 'none', boxSizing: 'border-box' }}
                                />
                            </div>
                            {isClinic && (
                                <div style={{ marginBottom: '16px' }}>
                                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 'bold', color: '#1e293b', marginBottom: '6px' }}>Account *</label>
                                    <CustomSelect
                                        value={expenseAccount}
                                        onChange={setExpenseAccount}
                                        options={(accounts || []).map(account => ({ value: account, label: account }))}
                                        placeholder="Select Account"
                                    />
                                </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                                <button type="button" onClick={() => setShowExpenseModal(false)} style={{ padding: '8px 16px', background: '#f1f5f9', border: 'none', borderRadius: '6px', color: '#475569', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
                                <button type="submit" className="payments-btn-primary" style={{ border: 'none' }}>Save Expense</button>
                            </div>
                        </form>
                    </div>
                </>
            )}

            {/* Read More Purpose Modal */}
            {fullPurposeText && (
                <>
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000 }} onClick={() => setFullPurposeText(null)}></div>
                    <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', background: '#fff', padding: '24px', borderRadius: '12px', width: '90%', maxWidth: '400px', zIndex: 1001, boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', color: '#1e293b' }}>Expense Purpose</h3>
                            <button onClick={() => setFullPurposeText(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', fontSize: '20px' }}>&times;</button>
                        </div>
                        <div style={{ fontSize: '14px', color: '#475569', lineHeight: '1.6', wordBreak: 'break-word', maxHeight: '60vh', overflowY: 'auto' }}>
                            {fullPurposeText}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
                            <button type="button" onClick={() => setFullPurposeText(null)} className="payments-btn-primary" style={{ border: 'none' }}>Close</button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
