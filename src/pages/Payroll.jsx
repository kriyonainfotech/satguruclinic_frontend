import ExcelExportButton from '../components/ExcelExportButton';
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import moment from 'moment';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  CalendarIcon, 
  DownloadIcon, 
  WalletIcon, 
  XIcon, 
  ChevronLeftIcon, 
  ChevronRightIcon, 
  SearchIcon, 
  ClockIcon, 
  CheckCircleIcon 
} from '../components/Icons';
import CustomSelect from '../components/CustomSelect';
import usePermissions from '../permissions/usePermissions';
import './Payroll.css';

// Minutes ko "9 hr 15 min" format me dikhata hai
const formatHrMin = (totalMinutes) => {
  const mins = Math.max(0, Math.round(totalMinutes || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
};

const IncentiveAmountForm = ({ amount, label, busy, onAdd }) => (
  <form className="payroll-incentive-amount" onSubmit={event => {
    event.preventDefault();
    onAdd(Number(new FormData(event.currentTarget).get('amount')));
  }}>
    <label>
      <span>{label} (₹)</span>
      <input type="number" name="amount" min="0" step="1" defaultValue={amount} required disabled={busy} />
    </label>
    <button type="submit" disabled={busy}>{busy ? 'Adding...' : 'Add'}</button>
  </form>
);

const Payroll = () => {
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const { can } = usePermissions();
  const perm = (action) => can('payroll:' + action);
  const [payrollData, setPayrollData] = useState({ summary: {}, details: [] });
  const [loading, setLoading] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(moment());
  const [activeTab, setActiveTab] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLogsForUser, setSelectedLogsForUser] = useState(null);
  
  // Pay Now Modal State
  const [payModalUser, setPayModalUser] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('Company Bank');
  const [payNotes, setPayNotes] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);

  // Sales Commission Modal State
  const [salesModalUserId, setSalesModalUserId] = useState(null);
  const manualSaleRequest = useRef(null);
  const [manualSaleSaving, setManualSaleSaving] = useState(false);
  const [manualSaleError, setManualSaleError] = useState('');
  const [manualSaleAmount, setManualSaleAmount] = useState('');
  const [manualLeadCount, setManualLeadCount] = useState('1');
  const [editingManualEntry, setEditingManualEntry] = useState(null);
  const [commissionUpdatingId, setCommissionUpdatingId] = useState(null);
  const salesModalRecord = (payrollData.details || []).find(d => d.user._id === salesModalUserId);

  // Lead Bonus Modal State
  const [leadsModalUserId, setLeadsModalUserId] = useState(null);
  const leadsModalRecord = (payrollData.details || []).find(d => d.user._id === leadsModalUserId);

  // endpoint: 'commission' for sales, 'lead-bonus' for leads
  const handleToggleCommission = async (item, add, endpoint = 'commission', amount) => {
    setCommissionUpdatingId(item._id);
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${import.meta.env.VITE_API_BASE_URL}/payroll/${endpoint}/${item._id}`, { add, ...(amount === undefined ? {} : { amount }) }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      await fetchPayroll(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Could not update incentive');
    } finally {
      setCommissionUpdatingId(null);
    }
  };

  const handleManualEntry = async (event, isLead = false) => {
    event.preventDefault();
    if (manualSaleSaving) return;
    const supported = isLead ? payrollData.supportsManualLeadCount : payrollData.supportsManualSaleCount;
    if (!supported) {
      setManualSaleError('Restart the backend to save monthly counts.');
      return;
    }
    const form = event.currentTarget;
    const fields = new FormData(form);
    const payload = {
      employeeId: isLead ? leadsModalUserId : salesModalUserId,
      date: fields.get('date'),
      ...(isLead ? { leadCount: Number(fields.get('leadCount')) } : {
        amount: Number(fields.get('amount')),
        saleCount: Number(fields.get('saleCount') ?? 1),
      }),
    };
    const key = JSON.stringify(payload);
    const editing = editingManualEntry;
    if (manualSaleRequest.current?.key !== key) {
      manualSaleRequest.current = { key, id: crypto.randomUUID() };
    }
    setManualSaleSaving(true);
    setManualSaleError('');
    try {
      const endpoint = isLead ? '/payroll/manual-leads' : '/payroll/manual-sales';
      const url = import.meta.env.VITE_API_BASE_URL + endpoint;
      const config = { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } };
      if (editing) {
        await axios.patch(url + '/' + editing._id, payload, config);
        setEditingManualEntry(null);
      } else {
        await axios.post(url, { ...payload, requestId: manualSaleRequest.current.id }, config);
      }
      manualSaleRequest.current = null;
      form.reset();
      setManualSaleAmount('');
      setManualLeadCount('1');
      await fetchPayroll(false);
    } catch (error) {
      setManualSaleError(error.response?.data?.message || 'Could not save the manual entry.');
    } finally {
      setManualSaleSaving(false);
    }
  };

  const editManualEntry = (entry, isLead) => {
    setEditingManualEntry(entry);
    if (isLead) setManualLeadCount(String(entry.leadCount));
    else setManualSaleAmount(String(entry.saleAmount));
    setManualSaleError('');
  };

  const cancelManualEdit = () => {
    setEditingManualEntry(null);
    setManualLeadCount('1');
    setManualSaleAmount('');
    setManualSaleError('');
  };

  const deleteManualEntry = async (entry, isLead) => {
    const label = isLead ? 'converted lead' : 'sale';
    if (manualSaleSaving || !window.confirm('Delete this manual ' + label + ' entry?')) return;
    setManualSaleSaving(true);
    setManualSaleError('');
    try {
      const endpoint = isLead ? '/payroll/manual-leads/' : '/payroll/manual-sales/';
      await axios.delete(import.meta.env.VITE_API_BASE_URL + endpoint + entry._id, {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
      });
      if (editingManualEntry?._id === entry._id) cancelManualEdit();
      await fetchPayroll(false);
    } catch (error) {
      setManualSaleError(error.response?.data?.message || 'Could not delete the manual entry.');
    } finally {
      setManualSaleSaving(false);
    }
  };

  const handleOpenPayModal = (record) => {
    setPayModalUser(record);
    // Default to the pending amount or earned live balance
    const defaultAmount = record.pendingAmount !== undefined ? record.pendingAmount : record.earned;
    setPayAmount(defaultAmount > 0 ? String(defaultAmount) : String(record.earned || 0));
    setPayAccount('Company Bank');
    setPayNotes(`Salary payment for ${currentMonth.format('MMMM YYYY')}`);
  };

  const handleConfirmDisburse = async (e) => {
    e.preventDefault();
    if (!payModalUser || !payAmount || Number(payAmount) <= 0) {
      alert('Please enter a valid salary amount');
      return;
    }
    setIsSubmittingPay(true);
    try {
      const token = localStorage.getItem('token');
      await axios.post(`${import.meta.env.VITE_API_BASE_URL}/payroll/disburse`, {
        employeeId: payModalUser.user._id,
        amount: Number(payAmount),
        month: currentMonth.format('MM'),
        year: currentMonth.format('YYYY'),
        account: payAccount,
        notes: payNotes
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      alert(`Salary payment of ₹${Number(payAmount).toLocaleString()} for ${payModalUser.user.name} recorded in Expenses successfully!`);
      setPayModalUser(null);
      fetchPayroll();
    } catch (err) {
      alert(err.response?.data?.message || 'Error processing salary payment');
    } finally {
      setIsSubmittingPay(false);
    }
  };

  const handleAddAllCommission = async (pendingItems, endpoint = 'commission') => {
    if (pendingItems.length === 0) return;
    setCommissionUpdatingId('all');
    try {
      const token = localStorage.getItem('token');
      await Promise.all(pendingItems.map(item =>
        axios.post(`${import.meta.env.VITE_API_BASE_URL}/payroll/${endpoint}/${item._id}`, { add: true }, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ));
    } catch (err) {
      alert(err.response?.data?.message || 'Error adding commission');
    } finally {
      await fetchPayroll(false);
      setCommissionUpdatingId(null);
    }
  };

  // Splits an invoice "work" string like "Consultation (₹300), Facial (₹1500)" into items with price
  const parseSaleItems = (work) => {
    if (!work) return [];
    const parts = [];
    let depth = 0;
    let current = '';
    for (const ch of work) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        parts.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    parts.push(current);
    return parts.map(p => p.trim()).filter(Boolean).map(part => {
      const priceMatches = [...part.matchAll(/(?:₹|Rs\.?)\s*([\d,.]+)/g)];
      const lastPrice = priceMatches.length ? priceMatches[priceMatches.length - 1] : null;
      const price = lastPrice ? Number(lastPrice[1].replace(/,/g, '')) : null;
      const parenIndex = part.indexOf(' (');
      const name = parenIndex > 0 ? part.slice(0, parenIndex) : part;
      return { name, price: Number.isFinite(price) ? price : null };
    });
  };

  useEffect(() => {
    setManualSaleAmount('');
    setManualLeadCount('1');
    setEditingManualEntry(null);
    setManualSaleError('');
  }, [salesModalUserId, leadsModalUserId, currentMonth]);

  const salesPercent = payrollData.incentives?.salesPercent ?? 5;
  const leadAmount = payrollData.incentives?.leadAmount ?? 25;

  // Sales commission + lead bonus summary with Add buttons (used in table and mobile cards)
  const renderIncentives = (record) => {
    const sales = record.salesSummary || {};
    const leads = record.leadsSummary || {};
    const rows = [
      {
        key: 'sales',
        label: 'Sales',
        rate: salesPercent + '%',
        value: `₹${(sales.totalSales || 0).toLocaleString()}`,
        count: `${sales.saleCount ?? sales.sales?.length ?? 0} sales`,
        added: sales.commissionAdded || 0,
        pending: sales.commissionPending || 0,
        onAdd: () => setSalesModalUserId(record.user._id),
        icon: (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
        )
      },
      // Lead conversion bonus sirf telecaller ke liye
      record.isTelecaller && {
        key: 'leads',
        label: 'Converted Leads',
        rate: '₹' + leadAmount,
        value: `${leads.totalLeads || 0}`,
        count: 'converted',
        added: leads.bonusAdded || 0,
        pending: leads.bonusPending || 0,
        onAdd: () => setLeadsModalUserId(record.user._id),
        icon: (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" />
            <line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" />
          </svg>
        )
      }
    ].filter(Boolean);

    return (
      <div className="incentive-stack">
        {rows.map(row => (
          <div key={row.key} className={`incentive-row incentive-${row.key}`}>
            <div className="incentive-icon">{row.icon}</div>
            <div className="incentive-body">
              <div className="incentive-label">
                {row.label} <span className="incentive-rate">{row.rate}</span>
              </div>
              <div className="incentive-value">
                {row.value} <span className="incentive-count">{row.count}</span>
              </div>
              <div className="incentive-earned">
                +₹{row.added.toLocaleString()} added
              </div>
            </div>
            <button
              type="button"
              onClick={row.onAdd}
              className={`incentive-add-btn ${row.pending > 0 ? 'has-pending' : ''}`}
              title={row.pending > 0 ? `₹${row.pending.toLocaleString()} pending - click to add` : 'View details'}
            >
              <span className="incentive-add-main">+ Add</span>
              {row.pending > 0 && <span className="incentive-add-due">₹{row.pending.toLocaleString()} due</span>}
            </button>
          </div>
        ))}
      </div>
    );
  };

  const fetchPayroll = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const month = currentMonth.format('MM');
      const year = currentMonth.format('YYYY');
      const res = await axios.get(`${import.meta.env.VITE_API_BASE_URL}/payroll?month=${month}&year=${year}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPayrollData(res.data);
    } catch (error) {
      console.error('Error fetching payroll', error);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchPayroll();
  }, [currentMonth]);

  const handlePrevMonth = () => setCurrentMonth(currentMonth.clone().subtract(1, 'month'));
  const handleNextMonth = () => setCurrentMonth(currentMonth.clone().add(1, 'month'));

  let filteredDetails = payrollData.details || [];
  
  if (activeTab !== 'All') {
    filteredDetails = filteredDetails.filter(d => {
      const r = d.user.role.toLowerCase();
      if (activeTab === 'Superadmins') return r === 'superadmin';
      if (activeTab === 'Admins') return r === 'admin';
      if (activeTab === 'Team') return r === 'team';
      return false;
    });
  }

  if (searchTerm) {
    filteredDetails = filteredDetails.filter(d => 
      d.user.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      d.user.email.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }

  // Grouping by Role/Category
  const groupedData = filteredDetails.reduce((acc, curr) => {
    const groupName = curr.user.category ? curr.user.category.toUpperCase() : curr.user.role.toUpperCase();
    if (!acc[groupName]) acc[groupName] = [];
    acc[groupName].push(curr);
    return acc;
  }, {});

  const formatTime12HourStr = (time24) => {
    if (!time24) return '';
    if (time24.toUpperCase().includes('AM') || time24.toUpperCase().includes('PM')) {
      return time24;
    }
    const [hours, minutes] = time24.split(':');
    let h = parseInt(hours, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    h = h ? h : 12;
    return `${h.toString().padStart(2, '0')}:${minutes} ${ampm}`;
  };

  const getFullMonthLogs = (records) => {
    if (!currentMonth) return [];
    
    const today = moment();
    let daysToShow = currentMonth.daysInMonth();
    if (today.isSame(currentMonth, 'month')) {
      daysToShow = today.date();
    } else if (today.isBefore(currentMonth, 'month')) {
      daysToShow = 0;
    }

    const fullLogs = [];
    for (let d = 1; d <= daysToShow; d++) {
      const dateStr = currentMonth.clone().date(d).format('YYYY-MM-DD');
      const existingRecord = records.find(r => moment(r.date).format('YYYY-MM-DD') === dateStr);
      
      if (existingRecord) {
        fullLogs.push(existingRecord);
      } else {
        const holiday = (payrollData.officialHolidays || []).find(h => h.date === dateStr);
        if (holiday) {
          fullLogs.push({
            date: dateStr,
            status: 'holiday',
            holidayName: holiday.title,
            isPaid: holiday.isPaid,
            isHalfDay: holiday.isHalfDay,
            isSynthetic: true
          });
        } else {
          fullLogs.push({
            date: dateStr,
            status: 'leave',
            isSynthetic: true
          });
        }
      }
    }
    
    return fullLogs.sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  return (
    <div className="payroll-page-container">
      {/* Top Header Card */}
      <div className="payroll-engine-card">
        <div className="payroll-engine-left">
          <div className="payroll-engine-icon-badge">
            <WalletIcon size={22} />
          </div>
          <div>
            <h3 className="payroll-engine-title">Payroll Engine</h3>
          </div>
        </div>

        <div className="payroll-month-navigator">
          <button 
            type="button" 
            onClick={handlePrevMonth} 
            className="payroll-month-nav-btn"
            title="Previous Month"
            aria-label="Previous Month"
          >
            <ChevronLeftIcon size={16} />
          </button>
          <span className="payroll-month-label">{currentMonth.format('MMMM YYYY')}</span>
          <button 
            type="button" 
            onClick={handleNextMonth} 
            className="payroll-month-nav-btn"
            title="Next Month"
            aria-label="Next Month"
          >
            <ChevronRightIcon size={16} />
          </button>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      {perm('summary') && (
      <div className="payroll-stats-grid">
        <div className="payroll-stat-card stat-payroll">
          <div className="payroll-stat-header">
            <span className="payroll-stat-label">Total Payroll</span>
            <div className="payroll-stat-icon">
              <WalletIcon size={16} />
            </div>
          </div>
          <div className="payroll-stat-value">₹{(payrollData.summary.totalPayroll || 0).toLocaleString()}</div>
          <div className="payroll-stat-desc">Fixed monthly commitment</div>
        </div>

        <div className="payroll-stat-card stat-working">
          <div className="payroll-stat-header">
            <span className="payroll-stat-label">Working Days</span>
            <div className="payroll-stat-icon">
              <CalendarIcon size={16} />
            </div>
          </div>
          <div className="payroll-stat-value">
            {payrollData.summary.workingDays || 0} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748b' }}>Days</span>
          </div>
          <div className="payroll-stat-desc">Calendar days</div>
        </div>

        <div className="payroll-stat-card stat-accrued">
          <div className="payroll-stat-header">
            <span className="payroll-stat-label">Accrued Till Date</span>
            <div className="payroll-stat-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
          </div>
          <div className="payroll-stat-value">₹{(payrollData.summary.accruedTillDate || 0).toLocaleString()}</div>
          <div className="payroll-stat-desc">Live balance earned by team</div>
        </div>

        <div className="payroll-stat-card stat-paid">
          <div className="payroll-stat-header">
            <span className="payroll-stat-label">Total Paid</span>
            <div className="payroll-stat-icon">
              <CheckCircleIcon size={16} />
            </div>
          </div>
          <div className="payroll-stat-value">₹{(payrollData.summary.totalPaid || 0).toLocaleString()}</div>
          <div className="payroll-stat-desc">Salary disbursed via expenses</div>
        </div>
      </div>
      )}

      {/* Filters & Search */}
      <div className="payroll-filter-bar">
        {user.role !== 'admin' ? (
          <div className="payroll-tabs-wrap">
            {['All', 'Superadmins', 'Admins', 'Team'].map(tab => (
              <button 
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`payroll-tab-btn ${activeTab === tab ? 'active' : ''}`}
              >
                {tab}
              </button>
            ))}
          </div>
        ) : (
          <div style={{ flex: 1 }}></div>
        )}

        {perm('pdf') && (
          <ExcelExportButton filename="payroll-summary" rows={filteredDetails} disabled={loading} columns={[
            ["Month", () => currentMonth.format("YYYY-MM")],
            ["Employee", record => record.user?.name],
            ["Category", record => record.user?.category],
            ["Full days", record => record.stats?.present],
            ["Half days", record => record.stats?.halfDay],
            ["Paid holidays", record => record.stats?.paidHolidays],
            ["Leave days", record => record.stats?.leave],
            ["Salary", record => record.salary],
            ["Sunday extra", record => record.sundayExtraPay || 0],
            ["Sales commission", record => record.salesSummary?.commissionAdded || 0],
            ["Lead bonus", record => record.leadsSummary?.bonusAdded || 0],
            ["Earned", record => record.earned],
            ["Paid", record => record.paid],
            ["Pending", record => record.pendingAmount],
          ]} />
        )}
        <div className="payroll-search-box">
          <SearchIcon size={15} className="payroll-search-icon" />
          <input 
            type="text" 
            placeholder="Search employee..." 
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="payroll-search-input"
          />
          {searchTerm && (
            <button 
              type="button" 
              onClick={() => setSearchTerm('')} 
              className="payroll-search-clear"
              title="Clear search"
            >
              <XIcon size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content / Tables */}
      {loading ? (
        <div style={{ background: '#fff', padding: '48px', textAlign: 'center', borderRadius: '12px', border: '1px solid #e2e8f0', color: '#64748b', fontWeight: 500 }}><div className="global-loader-container"><div className="global-spinner"></div><div>Loading payroll records...</div></div></div>
      ) : (
        <div>
          {Object.keys(groupedData).length === 0 ? (
            <div style={{ background: '#fff', padding: '48px', textAlign: 'center', borderRadius: '12px', border: '1px solid #e2e8f0', color: '#94a3b8' }}>
              No payroll records found for this period.
            </div>
          ) : (
            Object.keys(groupedData).map(group => (
              <div key={group} className="payroll-group-section">
                {/* Group Heading */}
                <div className="payroll-group-header">
                  <div className="payroll-group-accent"></div>
                  <h4 className="payroll-group-title">{group}</h4>
                  <span className="payroll-group-count">{groupedData[group].length}</span>
                </div>
                
                {/* Desktop View Table */}
                <div className="desktop-table-view">
                  <div className="payroll-table-container">
                    <table className="payroll-table">
                      <thead>
                        <tr>
                          <th>EMPLOYEE INFO</th>
                          <th>SHIFT & TIME</th>
                          <th>MONTH STATS</th>
                          <th>TOTAL DAYS</th>
                          <th>INCENTIVES</th>
                          <th>LIVE BALANCE</th>
                          <th className="text-right">ACTIONS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupedData[group].map((record) => (
                          <tr key={record.user._id}>
                            {/* Employee Info */}
                            <td>
                              <div className="emp-info-wrap">
                                <div className="emp-avatar-badge" style={{ border: `3px solid ${record.user.performanceScore !== undefined ? (record.user.performanceScore <= 80 ? '#ef4444' : record.user.performanceScore <= 90 ? '#eab308' : '#22c55e') : 'transparent'}` }}>
                                  {record.user.name.trim().charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="emp-name-text">{record.user.name.trim()}</div>
                                  <div className="emp-meta-text">
                                    <span>{record.user.email}</span>
                                    <span>&bull;</span>
                                    <span className="emp-timing-badge">{record.user.timingType}</span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Shift & Time */}
                            <td>
                              <div className="shift-time-list">
                                {record.user.timings && record.user.timings.length > 0 ? (
                                  record.user.timings.map((t, i) => (
                                    <div key={i} className="shift-time-item">
                                      <ClockIcon size={12} color="var(--primary-color, #144b79)" />
                                      <span>{formatTime12HourStr(t.startTime)} - {formatTime12HourStr(t.endTime)}</span>
                                    </div>
                                  ))
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>No shift</span>
                                )}
                              </div>
                            </td>

                            {/* Month Stats */}
                            <td>
                              <div className="month-stats-grid">
                                <div className="month-stat-box">
                                  <span className="month-stat-lbl">PRESENT</span>
                                  <span className="month-stat-val stat-val-present">{record.stats.present}</span>
                                </div>
                                <div className="month-stat-box">
                                  <span className="month-stat-lbl">HALF DAY</span>
                                  <span className="month-stat-val stat-val-half">{record.stats.halfDay}</span>
                                </div>
                                <div className="month-stat-box">
                                  <span className="month-stat-lbl">PAID HOL.</span>
                                  <span className="month-stat-val stat-val-holiday">{record.stats.paidHolidays || 0}</span>
                                </div>
                                <div className="month-stat-box">
                                  <span className="month-stat-lbl">LEAVE</span>
                                  <span className="month-stat-val stat-val-leave">{record.stats.leave}</span>
                                </div>
                              </div>
                            </td>

                            {/* Total Days */}
                            <td>
                              <div className="total-days-badge">
                                {typeof record.totalDays === 'number' ? Number(record.totalDays.toFixed(2)) : record.totalDays} <span className="total-days-sub">/ {record.daysInMonth} DAYS</span>
                              </div>
                            </td>

                            {/* Sales Commission & Lead Bonus */}
                            <td>{renderIncentives(record)}</td>

                            {/* Live Balance */}
                            <td>
                              <div className="live-balance-badge">
                                <WalletIcon size={14} color="#10b981" />
                                <span>₹{record.earned.toLocaleString()}</span>
                              </div>
                            </td>

                            {/* Actions */}
                            <td className="text-right">
                              <div className="payroll-actions-wrap">
                                {perm('logs') && (
                                <button 
                                  type="button"
                                  onClick={() => setSelectedLogsForUser(record)}
                                  className="payroll-btn-logs"
                                  title="View Attendance Logs"
                                  aria-label="View Attendance Logs"
                                >
                                  <CalendarIcon size={16} />
                                </button>
                                )}
                                {perm('pay') && (
                                <button 
                                  type="button"
                                  onClick={() => handleOpenPayModal(record)}
                                  className="payroll-btn-pay"
                                  title="Disburse payment"
                                >
                                  PAY NOW
                                </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile Responsive Cards */}
                <div className="mobile-card-view">
                  {groupedData[group].map((record) => (
                    <div key={record.user._id} className="payroll-mobile-card">
                      <div className="payroll-mobile-header">
                        <div className="emp-avatar-badge" style={{ border: `3px solid ${record.user.performanceScore !== undefined ? (record.user.performanceScore <= 80 ? '#ef4444' : record.user.performanceScore <= 90 ? '#eab308' : '#22c55e') : 'transparent'}` }}>
                          {record.user.name.trim().charAt(0).toUpperCase()}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="emp-name-text" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {record.user.name.trim()}
                          </div>
                          <div className="emp-meta-text">
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{record.user.email}</span>
                            <span>&bull;</span>
                            <span className="emp-timing-badge">{record.user.timingType}</span>
                          </div>
                        </div>
                      </div>

                      <div className="payroll-mobile-grid">
                        <div>
                          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700, marginBottom: '4px', textTransform: 'uppercase' }}>
                            SHIFT & TIME
                          </div>
                          <div className="shift-time-list">
                            {record.user.timings && record.user.timings.length > 0 ? (
                              record.user.timings.map((t, i) => (
                                <div key={i} className="shift-time-item" style={{ fontSize: '11px', padding: '2px 6px' }}>
                                  <ClockIcon size={10} color="var(--primary-color, #144b79)" />
                                  <span>{formatTime12HourStr(t.startTime)} - {formatTime12HourStr(t.endTime)}</span>
                                </div>
                              ))
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94a3b8' }}>-</span>
                            )}
                          </div>
                        </div>
                        <div>
                          <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 700, marginBottom: '4px', textTransform: 'uppercase' }}>
                            LIVE BALANCE
                          </div>
                          <div className="live-balance-badge" style={{ fontSize: '13px', padding: '3px 8px' }}>
                            <WalletIcon size={13} color="#10b981" />
                            <span>₹{record.earned.toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      {/* Month Stats Row */}
                      <div className="payroll-mobile-stats-row">
                        <div className="month-stat-box" style={{ flex: 1 }}>
                          <span className="month-stat-lbl">PRESENT</span>
                          <span className="month-stat-val stat-val-present" style={{ fontSize: '12px' }}>{record.stats.present}</span>
                        </div>
                        <div style={{ width: '1px', background: '#e2e8f0' }}></div>
                        <div className="month-stat-box" style={{ flex: 1 }}>
                          <span className="month-stat-lbl">HALF DAY</span>
                          <span className="month-stat-val stat-val-half" style={{ fontSize: '12px' }}>{record.stats.halfDay}</span>
                        </div>
                        <div style={{ width: '1px', background: '#e2e8f0' }}></div>
                        <div className="month-stat-box" style={{ flex: 1 }}>
                          <span className="month-stat-lbl">PAID HOL.</span>
                          <span className="month-stat-val stat-val-holiday" style={{ fontSize: '12px' }}>{record.stats.paidHolidays || 0}</span>
                        </div>
                        <div style={{ width: '1px', background: '#e2e8f0' }}></div>
                        <div className="month-stat-box" style={{ flex: 1 }}>
                          <span className="month-stat-lbl">LEAVE</span>
                          <span className="month-stat-val stat-val-leave" style={{ fontSize: '12px' }}>{record.stats.leave}</span>
                        </div>
                      </div>

                      <div className="incentive-mobile-wrap">{renderIncentives(record)}</div>

                      <div className="payroll-mobile-footer">
                        <div className="total-days-badge">
                          {typeof record.totalDays === 'number' ? Number(record.totalDays.toFixed(2)) : record.totalDays} <span className="total-days-sub">/ {record.daysInMonth} DAYS</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {perm('logs') && (
                          <button 
                            type="button"
                            onClick={() => setSelectedLogsForUser(record)}
                            className="payroll-btn-logs"
                            style={{ width: 'auto', padding: '0 10px', gap: '5px', fontSize: '11px', fontWeight: 600 }}
                          >
                            <CalendarIcon size={13} /> Logs
                          </button>
                          )}
                          {perm('pay') && (
                          <button 
                            type="button"
                            onClick={() => handleOpenPayModal(record)}
                            className="payroll-btn-pay"
                            style={{ padding: '6px 12px' }}
                          >
                            PAY NOW
                          </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Attendance Logs Drawer / Sidebar */}
      {selectedLogsForUser && (
        <>
          <div 
            className="payroll-drawer-overlay"
            onClick={() => setSelectedLogsForUser(null)}
          ></div>
          <div className="payroll-drawer">
            <div className="payroll-drawer-header">
              <div className="payroll-drawer-title-wrap">
                <div className="payroll-drawer-icon">
                  <CalendarIcon size={18} />
                </div>
                <h3 className="payroll-drawer-title">Attendance Logs</h3>
              </div>
              <button 
                type="button"
                onClick={() => setSelectedLogsForUser(null)} 
                className="payroll-drawer-close"
                title="Close"
                aria-label="Close"
              >
                <XIcon size={18} />
              </button>
            </div>
            
            <div className="payroll-drawer-top-banner">
              {perm('pdf') && (
                <ExcelExportButton filename={"attendance-" + currentMonth.format("YYYY-MM")} rows={getFullMonthLogs(selectedLogsForUser.records || [])} columns={[
                  ["Date", log => log.date],
                  ["Employee", () => selectedLogsForUser.user.name],
                  ["Status", log => log.sundayFullDay ? "Sunday Full Day" : log.status],
                  ["Clock in", log => log.clockIn ? moment(log.clockIn).utcOffset(330).format("HH:mm") : ""],
                  ["Clock out", log => log.clockOut ? moment(log.clockOut).utcOffset(330).format("HH:mm") : ""],
                  ["Sunday evening hours", log => log.sundayEveningHours || 0],
                  ["Sunday extra pay", log => log.sundayEveningPay || 0],
                ]} />
              )}
              {perm('pdf') && (
              <button 
                type="button"
                onClick={() => {
                  if (!selectedLogsForUser || !selectedLogsForUser.records) return;
                  
                  const doc = new jsPDF();
                  const shiftStr = (selectedLogsForUser.user.timings || []).map(t => `${formatTime12HourStr(t.startTime)} - ${formatTime12HourStr(t.endTime)}`).join(' | ') || 'No shift assigned';

                  // Pre-calculate late days & rows
                  let totalLateDays = 0;
                  let totalLateMins = 0;
                  
                  const headers = [['Date', 'Status', 'Time In', 'Time Out', 'Hours', 'Late By']];
                  const rows = getFullMonthLogs(selectedLogsForUser.records).map(log => {
                    const logDate = moment(log.date);
                    let statusLabel = log.status === 'half-day' ? 'Half Day' : (log.status === 'short-time' ? 'Short Time' : (log.status === 'leave' ? 'Leave' : (log.status === 'holiday' ? `Holiday` : 'Full Day')));
                    
                    let clockInStr = '-';
                    let clockOutStr = '-';
                    let hoursWorked = '-';
                    let lateMinStr = '-';
                    let isLate = false;
                    
                    if (log.status === 'holiday') {
                      clockInStr = log.isPaid ? 'Paid' : 'Unpaid';
                    } else if (log.clockIn) {
                      clockInStr = moment(log.clockIn).format('hh:mm A');
                      
                      if (selectedLogsForUser.user.timings && selectedLogsForUser.user.timings.length > 0) {
                         const shiftStart = selectedLogsForUser.user.timings[0].startTime;
                         if (shiftStart) {
                           const shiftStartMom = moment(log.date).set({
                              hour: parseInt(shiftStart.split(':')[0], 10),
                              minute: parseInt(shiftStart.split(':')[1], 10),
                              second: 0
                           });
                           const diffMins = moment(log.clockIn).diff(shiftStartMom, 'minutes');
                           if (diffMins > 0) {
                              isLate = true;
                              lateMinStr = formatHrMin(diffMins);
                              totalLateDays++;
                              totalLateMins += diffMins;
                           }
                         }
                      }
                      
                      if (log.clockOut) {
                        clockOutStr = moment(log.clockOut).format('hh:mm A');
                        hoursWorked = formatHrMin(moment(log.clockOut).diff(moment(log.clockIn), 'minutes'));
                      } else {
                        clockOutStr = 'Missed Out';
                      }
                    }
                    
                    if (log.sundayFullDay) statusLabel = 'Sunday Full Day';
                    if (log.sundayEveningHours > 0) {
                      statusLabel += '\nEvening: ' + formatHrMin(log.sundayEveningHours * 60) +
                        ' / Rs ' + log.sundayEveningPay.toLocaleString('en-IN');
                    }

                    return [
                      logDate.format('DD MMM YYYY'), 
                      statusLabel, 
                      clockInStr, 
                      clockOutStr, 
                      hoursWorked, 
                      { content: lateMinStr, styles: { textColor: isLate ? [220, 38, 38] : [100, 116, 139] } }
                    ];
                  });

                  // Header Background
                  doc.setFillColor(30, 41, 59); // Slate-800
                  doc.rect(0, 0, 210, 45, 'F');
                  
                  // Header Text
                  doc.setTextColor(255, 255, 255);
                  doc.setFontSize(18);
                  doc.setFont(undefined, 'bold');
                  doc.text(`Attendance Report - ${selectedLogsForUser.user.name}`, 14, 22);
                  
                  doc.setFontSize(11);
                  doc.setFont(undefined, 'normal');
                  doc.text(`${currentMonth.format('MMMM YYYY')}`, 14, 31);
                  doc.text(`Shift: ${shiftStr}`, 14, 38);

                  // Analytics Summary
                  doc.setTextColor(30, 41, 59);
                  doc.setFontSize(13);
                  doc.setFont(undefined, 'bold');
                  doc.text('Analytics Summary', 14, 58);

                  doc.setFontSize(10);
                  doc.setFont(undefined, 'normal');
                  const presentCount = selectedLogsForUser.stats?.present || 0;
                  const halfCount = selectedLogsForUser.stats?.halfDay || 0;
                  const leaveCount = selectedLogsForUser.stats?.leave || 0;
                  
                  doc.text(`Present: ${presentCount}`, 14, 68);
                  doc.text(`Half Days: ${halfCount}`, 60, 68);
                  doc.text(`Leaves: ${leaveCount}`, 110, 68);
                  doc.text(`Late Days: ${totalLateDays} (${formatHrMin(totalLateMins)} total)`, 155, 68);

                  // Financial Summary
                  doc.setFontSize(13);
                  doc.setFont(undefined, 'bold');
                  doc.text('Financial Summary', 14, 85);

                  doc.setFontSize(11);
                  doc.setFont(undefined, 'normal');
                  const bSalary = selectedLogsForUser.salary ? selectedLogsForUser.salary.toLocaleString('en-IN') : '0';
                  const eSalary = selectedLogsForUser.earned ? Math.round(selectedLogsForUser.earned).toLocaleString('en-IN') : '0';
                  
                  doc.text(`Base Salary: Rs. ${bSalary}`, 14, 95);
                  doc.text(`Earned Salary: Rs. ${eSalary}`, 70, 95);

                  // Separator
                  doc.setDrawColor(226, 232, 240);
                  doc.line(14, 105, 196, 105);

                  // Detailed Logs
                  doc.setFontSize(13);
                  doc.setFont(undefined, 'bold');
                  doc.text('Detailed Logs', 14, 120);

                  autoTable(doc, {
                    startY: 126,
                    head: headers,
                    body: rows,
                    theme: 'plain',
                    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold', halign: 'center' },
                    bodyStyles: { textColor: [51, 65, 85] },
                    styles: { cellPadding: 5, fontSize: 9 },
                    alternateRowStyles: { fillColor: [248, 250, 252] },
                    columnStyles: {
                       0: { halign: 'left' },
                       1: { halign: 'center' },
                       2: { halign: 'center' },
                       3: { halign: 'center' },
                       4: { halign: 'center' },
                       5: { halign: 'right' }
                    }
                  });
                  
                  const finalY = doc.lastAutoTable.finalY || 130;
                  doc.setFontSize(8);
                  doc.setTextColor(156, 163, 175);
                  doc.text(`Generated on: ${moment().format('D/M/YYYY, hh:mm:ss a')}`, 14, finalY + 15);

                  doc.save(`${selectedLogsForUser.user.name.replace(/\s+/g, '_')}_Attendance_${currentMonth.format('MMM_YYYY')}.pdf`);
                }}
                className="payroll-btn-download-pdf"
              >
                <DownloadIcon size={16} /> Download Detailed Report (PDF)
              </button>
              )}

              <div className="drawer-emp-meta">
                <h4 className="drawer-emp-name">{selectedLogsForUser.user.name}</h4>
                <div className="drawer-emp-shifts">
                  <ClockIcon size={13} color="var(--primary-color, #144b79)" />
                  <span>
                    {(selectedLogsForUser.user.timings || []).map(t => `${formatTime12HourStr(t.startTime)} - ${formatTime12HourStr(t.endTime)}`).join(' & ') || 'No shift assigned'}
                  </span>
                </div>
                <div className="drawer-emp-month">{currentMonth.format('MMMM YYYY')}</div>
              </div>
            </div>

            <div className="payroll-drawer-content">
              {selectedLogsForUser.records && getFullMonthLogs(selectedLogsForUser.records).length > 0 ? (
                getFullMonthLogs(selectedLogsForUser.records).map((log, index) => {
                  const logDate = moment(log.date);
                  let statusColor = '#10b981'; // present
                  let statusLabel = 'Full Day';
                  
                  if (log.status === 'half-day') {
                    statusColor = '#f59e0b';
                    statusLabel = 'Half Day';
                  } else if (log.status === 'leave') {
                    statusColor = '#ef4444';
                    statusLabel = 'Leave';
                  } else if (log.status === 'holiday') {
                    statusColor = '#8b5cf6';
                    statusLabel = `Holiday (${log.holidayName || 'Official'})`;
                  }

                  if (log.sundayFullDay) {
                    statusColor = '#10b981';
                    statusLabel = 'Sunday Full Day';
                  } else if (log.status === 'short-time') {
                    statusColor = '#f59e0b';
                    statusLabel = 'Short Time';
                  }

                  const timedShifts = (log.shifts || []).filter(shift => shift.clockIn);
                  const shifts = selectedLogsForUser.user.timings || [];
                  const showShiftDetails = shifts.length > 1 && log.status !== 'holiday';
                  const closedShifts = timedShifts.filter(shift => shift.clockOut);

                  // Show recorded working time without counting the break between shifts.
                  let hoursWorked = '-';
                  if (timedShifts.length) {
                    if (closedShifts.length) {
                      hoursWorked = formatHrMin(closedShifts.reduce((minutes, shift) =>
                        minutes + Math.max(0, moment(shift.clockOut).diff(moment(shift.clockIn), 'minutes')), 0));
                    }
                  } else if (log.clockIn && log.clockOut) {
                    hoursWorked = formatHrMin(moment(log.clockOut).diff(moment(log.clockIn), 'minutes'));
                  }
                  
                  let timeRange = 'No time logged';
                  if (log.status === 'holiday') {
                    timeRange = log.isPaid ? 'Paid Holiday' : 'Unpaid Holiday';
                    if (log.isHalfDay) {
                      timeRange += ' (Half Day)';
                    }
                  } else if (log.clockIn) {
                    timeRange = moment(log.clockIn).format('HH:mm');
                    if (log.clockOut) {
                      timeRange += ' - ' + moment(log.clockOut).format('HH:mm');
                    } else {
                      timeRange += ' - Missed Out';
                    }
                  }

                  return (
                    <div key={index} className="log-item-row">
                      <div className="log-date-col">
                        <div className="log-date-day">{logDate.format('ddd')}</div>
                        <div className="log-date-num">{logDate.format('DD')}</div>
                      </div>
                      <div className="log-info-col">
                        <div className="log-status-wrap">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={statusColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            {log.status === 'holiday' ? (
                              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                            ) : (
                              <>
                                <circle cx="12" cy="12" r="10" />
                                {log.status !== 'leave' && <polyline points="9 12 12 15 16 9" />}
                              </>
                            )}
                          </svg>
                          <span className="log-status-text">{statusLabel}</span>
                        </div>
                        {showShiftDetails ? (
                          <div className="log-timing-text">
                            {shifts.map((_, shiftIndex) => {
                              const punches = timedShifts.filter(shift => (shift.shiftIndex ?? 0) === shiftIndex);
                              const recorded = punches.map(shift => moment(shift.clockIn).format('HH:mm') + ' - ' +
                                (shift.clockOut ? moment(shift.clockOut).format('HH:mm') : 'No clock-out')).join(', ');
                              return <div key={shiftIndex}>Shift {shiftIndex + 1}: {recorded || 'No shift clock-in recorded'}</div>;
                            })}
                            {!timedShifts.length && log.clockIn && <div>Day log: {timeRange}</div>}
                          </div>
                        ) : <div className="log-timing-text">{timeRange}</div>}
                        {log.sundayEveningHours > 0 && (
                          <div className="log-timing-text" style={{ color: '#047857', fontWeight: 600 }}>
                            Evening extra: {formatHrMin(log.sundayEveningHours * 60)} {'·'} {'₹' + log.sundayEveningPay.toLocaleString('en-IN')}
                          </div>
                        )}
                      </div>
                      <div className="log-hours-col">
                        {hoursWorked}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '40px 0' }}>
                  No attendance logged this month.
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {/* Sales & Commission Modal */}
      {salesModalRecord && (
        <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => setSalesModalUserId(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '620px', width: '94%', maxHeight: 'calc(100dvh - 32px)', borderRadius: '12px', padding: 0, overflowY: 'auto' }}>
            <div style={{ background: '#144b79', color: '#fff', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#fff' }}>Sales Commission - {salesModalRecord.user.name}</h3>
                <div style={{ fontSize: '12px', opacity: 0.85 }}>{currentMonth.format('MMMM YYYY')} · {salesPercent}% of total sale</div>
              </div>
              <button
                type="button"
                onClick={() => setSalesModalUserId(null)}
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '20px', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', padding: '16px 20px 8px' }}>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>TOTAL SALES</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>₹{(salesModalRecord.salesSummary?.totalSales || 0).toLocaleString()}</div>
              </div>
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#047857', fontWeight: 700 }}>ADDED TO SALARY</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#047857' }}>₹{(salesModalRecord.salesSummary?.commissionAdded || 0).toLocaleString()}</div>
              </div>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#b45309', fontWeight: 700 }}>PENDING</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#b45309' }}>₹{(salesModalRecord.salesSummary?.commissionPending || 0).toLocaleString()}</div>
              </div>
            </div>

            <div style={{ padding: '8px 20px', fontSize: '12px', color: '#64748b' }}>
              Attendance Salary: <strong style={{ color: '#0f172a' }}>₹{(salesModalRecord.attendanceEarned || 0).toLocaleString()}</strong>
              {' + '}Commission: <strong style={{ color: '#10b981' }}>₹{(salesModalRecord.salesSummary?.commissionAdded || 0).toLocaleString()}</strong>
              {salesModalRecord.isTelecaller && (<>{' + '}Lead Bonus: <strong style={{ color: '#10b981' }}>₹{(salesModalRecord.leadsSummary?.bonusAdded || 0).toLocaleString()}</strong></>)}
              {' = '}Live Balance: <strong style={{ color: '#144b79' }}>₹{(salesModalRecord.earned || 0).toLocaleString()}</strong>
            </div>

            {perm('incentives') && (
              <form key={editingManualEntry?._id || salesModalUserId + currentMonth.format('YYYY-MM')} className="payroll-manual-sale" onSubmit={handleManualEntry}>
                <h4>{editingManualEntry ? 'Edit Manual Sale' : 'Record Monthly Sales'}</h4>
                <label>
                  Sale Date
                  <input type="date" name="date" required
                    min={currentMonth.clone().startOf('month').format('YYYY-MM-DD')}
                    max={currentMonth.clone().endOf('month').format('YYYY-MM-DD')}
                    defaultValue={editingManualEntry?.manualDate || (currentMonth.isSame(moment(), 'month') ? moment() : currentMonth.clone().startOf('month')).format('YYYY-MM-DD')} />
                </label>
                <label>
                  Number of Sales
                  <input type="number" name="saleCount" min="1" step="1" defaultValue={editingManualEntry?.saleCount ?? 1} required />
                </label>
                <label>
                  Total Sale Amount (₹)
                  <input type="number" name="amount" min="0" step="0.01" placeholder="0.00" value={manualSaleAmount}
                    onChange={event => setManualSaleAmount(event.target.value)} />
                </label>
                <div className="payroll-manual-sale-preview">
                  <span>Estimated commission ({salesPercent}%)</span>
                  <strong>{'₹' + Math.round((Number(manualSaleAmount) || 0) * salesPercent / 100).toLocaleString('en-IN')}</strong>
                </div>
                <button type="submit" disabled={manualSaleSaving || !payrollData.supportsManualSaleCount}>{manualSaleSaving ? 'Saving...' : editingManualEntry ? 'Save Changes' : 'Add Sales'}</button>
                {editingManualEntry ? (
                  <small><button type="button" className="payroll-manual-lead-cancel" onClick={cancelManualEdit}>Cancel edit</button></small>
                ) : <small>Enter the combined amount for these sales. Sales Book entries are counted separately.</small>}
                {!payrollData.supportsManualSaleCount && <p role="alert">Restart the backend to save monthly sale counts.</p>}
                {manualSaleError && <p role="alert">{manualSaleError}</p>}
              </form>
            )}

            {perm('incentives') && (salesModalRecord.salesSummary?.commissionPending || 0) > 0 && (
              <div style={{ padding: '4px 20px 8px' }}>
                <button
                  type="button"
                  disabled={!!commissionUpdatingId}
                  onClick={() => handleAddAllCommission(salesModalRecord.salesSummary.sales.filter(s => !s.commissionAdded))}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontSize: '13px', fontWeight: 700, cursor: commissionUpdatingId ? 'not-allowed' : 'pointer' }}
                >
                  {commissionUpdatingId === 'all' ? 'Adding...' : `+ Add All Defaults ₹${salesModalRecord.salesSummary.commissionPending.toLocaleString()} to Live Balance`}
                </button>
              </div>
            )}

            <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: '4px 20px 20px' }}>
              {(salesModalRecord.salesSummary?.sales || []).length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '30px 0' }}>
                  No sales this month.
                </div>
              ) : (
                salesModalRecord.salesSummary.sales.map(sale => (
                  <div key={sale._id} style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '10px', background: sale.commissionAdded ? '#f0fdf4' : '#fff' }}>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '6px' }}>
                      {sale.client} <span className="payroll-sale-count">{sale.saleCount ?? 1} {(sale.saleCount ?? 1) === 1 ? 'sale' : 'sales'}</span> <span style={{ fontSize: '11px', fontWeight: 500, color: '#64748b' }}>· {sale.date}</span>
                    </div>
                    {perm('incentives') && payrollData.supportsManualSaleChanges && sale.manualDate && !sale.commissionAdded && (
                      <div className="payroll-manual-lead-actions">
                        <button type="button" disabled={manualSaleSaving || !!commissionUpdatingId} onClick={() => editManualEntry(sale, false)}>Edit</button>
                        <button type="button" disabled={manualSaleSaving || !!commissionUpdatingId} onClick={() => deleteManualEntry(sale, false)}>Delete</button>
                      </div>
                    )}

                    {/* Services / packages / medicines in this sale with price */}
                    <div style={{ border: '1px solid #f1f5f9', borderRadius: '6px', marginBottom: '8px' }}>
                      {parseSaleItems(sale.work).map((item, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '5px 8px', fontSize: '12px', color: '#334155', borderBottom: '1px solid #f1f5f9' }}>
                          <span>{item.name}</span>
                          <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{item.price !== null ? `₹${item.price.toLocaleString()}` : '-'}</span>
                        </div>
                      ))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', fontSize: '12px', fontWeight: 700, color: '#0f172a', background: '#f8fafc' }}>
                        <span>Sale Total</span>
                        <span>₹{sale.saleAmount.toLocaleString()}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                      <div style={{ fontSize: '12px', color: '#334155' }}>
                        {sale.commissionAdded ? 'Credited commission' : salesPercent + '% of ₹' + sale.saleAmount.toLocaleString()} = <strong style={{ color: '#10b981' }}>₹{sale.commission.toLocaleString()}</strong>
                      </div>
                    {perm('incentives') && (sale.commissionAdded ? (
                      <button
                        type="button"
                        disabled={commissionUpdatingId === sale._id}
                        onClick={() => handleToggleCommission(sale, false)}
                        title="Remove this commission from salary"
                        style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #a7f3d0', background: '#ecfdf5', color: '#047857', fontSize: '12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        {commissionUpdatingId === sale._id ? '...' : '✓ Added (Undo)'}
                      </button>
                    ) : payrollData.supportsManualIncentives ? (
                      <IncentiveAmountForm key={sale.commission}
                        amount={sale.commission}
                        label="Commission"
                        busy={!!commissionUpdatingId}
                        onAdd={amount => handleToggleCommission(sale, true, 'commission', amount)}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={!!commissionUpdatingId}
                        onClick={() => handleToggleCommission(sale, true)}
                        title="Add this commission to total salary"
                        style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', background: '#144b79', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        {commissionUpdatingId === sale._id ? '...' : `+ Add ₹${sale.commission.toLocaleString()}`}
                      </button>
                    ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lead Bonus Modal */}
      {leadsModalRecord && (
        <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={() => setLeadsModalUserId(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '620px', width: '94%', borderRadius: '12px', padding: 0, overflow: 'hidden' }}>
            <div style={{ background: '#144b79', color: '#fff', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#fff' }}>Lead Bonus - {leadsModalRecord.user.name}</h3>
                <div style={{ fontSize: '12px', opacity: 0.85 }}>{currentMonth.format('MMMM YYYY')} · ₹{leadAmount} per converted lead</div>
              </div>
              <button
                type="button"
                onClick={() => setLeadsModalUserId(null)}
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '20px', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', padding: '16px 20px 8px' }}>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>CONVERTED LEADS</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a' }}>{leadsModalRecord.leadsSummary?.totalLeads || 0}</div>
              </div>
              <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#047857', fontWeight: 700 }}>ADDED TO SALARY</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#047857' }}>₹{(leadsModalRecord.leadsSummary?.bonusAdded || 0).toLocaleString()}</div>
              </div>
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '10px' }}>
                <div style={{ fontSize: '11px', color: '#b45309', fontWeight: 700 }}>PENDING</div>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#b45309' }}>₹{(leadsModalRecord.leadsSummary?.bonusPending || 0).toLocaleString()}</div>
              </div>
            </div>

            <div style={{ padding: '8px 20px', fontSize: '12px', color: '#64748b' }}>
              Attendance Salary: <strong style={{ color: '#0f172a' }}>₹{(leadsModalRecord.attendanceEarned || 0).toLocaleString()}</strong>
              {' + '}Commission: <strong style={{ color: '#10b981' }}>₹{(leadsModalRecord.salesSummary?.commissionAdded || 0).toLocaleString()}</strong>
              {' + '}Lead Bonus: <strong style={{ color: '#10b981' }}>₹{(leadsModalRecord.leadsSummary?.bonusAdded || 0).toLocaleString()}</strong>
              {' = '}Live Balance: <strong style={{ color: '#144b79' }}>₹{(leadsModalRecord.earned || 0).toLocaleString()}</strong>
            </div>

            {perm('incentives') && (
              <form key={editingManualEntry?._id || leadsModalUserId + currentMonth.format('YYYY-MM')} className="payroll-manual-sale payroll-manual-leads" onSubmit={event => handleManualEntry(event, true)}>
                <h4>{editingManualEntry ? 'Edit Manual Converted Leads' : 'Record Monthly Converted Leads'}</h4>
                <label>
                  Date
                  <input type="date" name="date" required
                    min={currentMonth.clone().startOf('month').format('YYYY-MM-DD')}
                    max={currentMonth.clone().endOf('month').format('YYYY-MM-DD')}
                    defaultValue={editingManualEntry?.manualDate || (currentMonth.isSame(moment(), 'month') ? moment() : currentMonth.clone().startOf('month')).format('YYYY-MM-DD')} />
                </label>
                <label>
                  Number of Converted Leads
                  <input type="number" name="leadCount" min="1" step="1" required value={manualLeadCount}
                    onChange={event => setManualLeadCount(event.target.value)} />
                </label>
                <div className="payroll-manual-sale-preview">
                  <span>Estimated bonus</span>
                  <strong>{'₹' + ((Number(manualLeadCount) || 0) * leadAmount).toLocaleString('en-IN')}</strong>
                </div>
                <button type="submit" disabled={manualSaleSaving || !payrollData.supportsManualLeadCount}>
                  {manualSaleSaving ? 'Saving...' : editingManualEntry ? 'Save Changes' : 'Add Converted Leads'}
                </button>
                {editingManualEntry ? (
                  <small><button type="button" className="payroll-manual-lead-cancel" onClick={cancelManualEdit}>Cancel edit</button></small>
                ) : <small>Enter conversions that are missing from the Leads page.</small>}
                {!payrollData.supportsManualLeadCount && <p role="alert">Restart the backend to save manual converted leads.</p>}
                {manualSaleError && <p role="alert">{manualSaleError}</p>}
              </form>
            )}

            {perm('incentives') && (leadsModalRecord.leadsSummary?.bonusPending || 0) > 0 && (
              <div style={{ padding: '4px 20px 8px' }}>
                <button
                  type="button"
                  disabled={!!commissionUpdatingId}
                  onClick={() => handleAddAllCommission(leadsModalRecord.leadsSummary.leads.filter(l => !l.bonusAdded), 'lead-bonus')}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontSize: '13px', fontWeight: 700, cursor: commissionUpdatingId ? 'not-allowed' : 'pointer' }}
                >
                  {commissionUpdatingId === 'all' ? 'Adding...' : `+ Add All Defaults ₹${leadsModalRecord.leadsSummary.bonusPending.toLocaleString()} to Live Balance`}
                </button>
              </div>
            )}

            <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: '4px 20px 20px' }}>
              {(leadsModalRecord.leadsSummary?.leads || []).length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '30px 0' }}>
                  No leads converted this month.
                </div>
              ) : (
                leadsModalRecord.leadsSummary.leads.map(lead => (
                  <div key={lead._id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '8px', background: lead.bonusAdded ? '#f0fdf4' : '#fff' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                        {lead.fullName} <span className="payroll-sale-count">{lead.leadCount ?? 1} {(lead.leadCount ?? 1) === 1 ? 'lead' : 'leads'}</span> <span style={{ fontSize: '11px', fontWeight: 500, color: '#64748b' }}>· {lead.date}</span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>
                        {lead.mobile}{lead.source ? ` · ${lead.source}` : ''}{lead.status ? ` · ${lead.status}` : ''}
                      </div>
                      {perm('incentives') && payrollData.supportsManualLeadChanges && lead.manualDate && !lead.bonusAdded && (
                        <div className="payroll-manual-lead-actions">
                          <button type="button" disabled={manualSaleSaving || !!commissionUpdatingId} onClick={() => editManualEntry(lead, true)}>Edit</button>
                          <button type="button" disabled={manualSaleSaving || !!commissionUpdatingId} onClick={() => deleteManualEntry(lead, true)}>Delete</button>
                        </div>
                      )}
                    </div>
                    {perm('incentives') && (lead.bonusAdded ? (
                      <button
                        type="button"
                        disabled={commissionUpdatingId === lead._id}
                        onClick={() => handleToggleCommission(lead, false, 'lead-bonus')}
                        title="Remove this lead bonus from salary"
                        style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #a7f3d0', background: '#ecfdf5', color: '#047857', fontSize: '12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        {commissionUpdatingId === lead._id ? '...' : '✓ Added (Undo)'}
                      </button>
                    ) : payrollData.supportsManualIncentives ? (
                      <IncentiveAmountForm key={lead.bonus}
                        amount={lead.bonus}
                        label="Bonus"
                        busy={!!commissionUpdatingId}
                        onAdd={amount => handleToggleCommission(lead, true, 'lead-bonus', amount)}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={!!commissionUpdatingId}
                        onClick={() => handleToggleCommission(lead, true, 'lead-bonus')}
                        title="Add this lead bonus to total salary"
                        style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', background: '#144b79', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        {commissionUpdatingId === lead._id ? '...' : `+ Add ₹${lead.bonus}`}
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pay Now / Salary Disbursal Modal */}
      {payModalUser && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content" style={{ maxWidth: '480px', width: '92%', borderRadius: '12px', padding: 0, overflow: 'visible' }}>
            <div style={{ background: '#144b79', color: '#fff', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTopLeftRadius: '12px', borderTopRightRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <WalletIcon size={20} color="#fff" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#fff' }}>Disburse Salary</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setPayModalUser(null)} 
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '20px', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleConfirmDisburse} style={{ padding: '20px' }}>
              {/* Employee Summary Card */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 16px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>{payModalUser.user.name}</span>
                  <span style={{ fontSize: '11px', background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '10px', fontWeight: 600 }}>
                    {currentMonth.format('MMMM YYYY')}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px', color: '#64748b' }}>
                  <div>Total Salary: <strong style={{ color: '#0f172a' }}>₹{(payModalUser.salary || 0).toLocaleString()}</strong></div>
                  <div>Live Balance: <strong style={{ color: '#10b981' }}>₹{(payModalUser.earned || 0).toLocaleString()}</strong></div>
                  {(payModalUser.salesSummary?.commissionAdded || 0) > 0 && (
                    <div>Sales Commission: <strong style={{ color: '#10b981' }}>₹{payModalUser.salesSummary.commissionAdded.toLocaleString()}</strong></div>
                  )}
                  {(payModalUser.leadsSummary?.bonusAdded || 0) > 0 && (
                    <div>Lead Bonus: <strong style={{ color: '#10b981' }}>₹{payModalUser.leadsSummary.bonusAdded.toLocaleString()}</strong></div>
                  )}
                  {payModalUser.paid > 0 && (
                    <div>Already Paid: <strong style={{ color: '#3b82f6' }}>₹{(payModalUser.paid || 0).toLocaleString()}</strong></div>
                  )}
                  {(payModalUser.sundayExtraPay || 0) > 0 && (
                    <div>Sunday evening extra included: <strong>{'₹' + payModalUser.sundayExtraPay.toLocaleString('en-IN')}</strong></div>
                  )}
                  {payModalUser.pendingAmount !== undefined && (
                    <div>Pending: <strong style={{ color: '#ef4444' }}>₹{(payModalUser.pendingAmount || 0).toLocaleString()}</strong></div>
                  )}
                </div>
              </div>

              {/* Amount Input */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Disburse Amount (₹) *
                </label>
                <input 
                  type="number" 
                  className="form-control" 
                  value={payAmount} 
                  onChange={e => setPayAmount(e.target.value)} 
                  placeholder="Enter amount" 
                  required 
                  min="1"
                  style={{ width: '100%', padding: '10px 12px', fontSize: '15px', fontWeight: 600, border: '1px solid #cbd5e1', borderRadius: '6px', boxSizing: 'border-box' }}
                />
              </div>

              {/* Payment Account */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Payment Account *
                </label>
                <CustomSelect 
                  value={payAccount} 
                  onChange={val => setPayAccount(val)}
                  options={[
                    { value: 'Company Bank', label: 'Company Bank' },
                    { value: 'Cash', label: 'Cash' },
                    { value: 'Personal Bank', label: 'Personal Bank' }
                  ]}
                  placeholder="Select Account"
                />
                <span style={{ fontSize: '11px', color: '#64748b', marginTop: '6px', display: 'block' }}>
                  Yeh entry Expenses me category <strong>Salary</strong> ke under automatically add ho jayegi.
                </span>
              </div>

              {/* Notes */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Notes / Reference (Optional)
                </label>
                <input 
                  type="text" 
                  className="form-control" 
                  value={payNotes} 
                  onChange={e => setPayNotes(e.target.value)} 
                  placeholder="e.g. Bank transfer, UTR number..."
                  style={{ width: '100%', padding: '10px 12px', fontSize: '13px', border: '1px solid #cbd5e1', borderRadius: '6px', boxSizing: 'border-box' }}
                />
              </div>

              {/* Footer Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '12px', marginTop: '8px' }}>
                <button 
                  type="button" 
                  onClick={() => setPayModalUser(null)} 
                  style={{ 
                    padding: '9px 18px', 
                    borderRadius: '7px', 
                    cursor: 'pointer', 
                    border: '1px solid #cbd5e1', 
                    background: '#f8fafc', 
                    color: '#475569', 
                    fontSize: '13.5px', 
                    fontWeight: 600,
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = '#e2e8f0'; e.currentTarget.style.color = '#1e293b'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.color = '#475569'; }}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmittingPay} 
                  style={{ 
                    padding: '9px 20px', 
                    borderRadius: '7px', 
                    cursor: isSubmittingPay ? 'not-allowed' : 'pointer', 
                    background: '#144b79', 
                    color: '#ffffff', 
                    border: 'none', 
                    fontSize: '13.5px', 
                    fontWeight: 600,
                    boxShadow: '0 2px 4px rgba(20, 75, 121, 0.25)',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={e => { if(!isSubmittingPay) e.currentTarget.style.background = '#0f395c'; }}
                  onMouseLeave={e => { if(!isSubmittingPay) e.currentTarget.style.background = '#144b79'; }}
                >
                  {isSubmittingPay ? 'Processing...' : 'Confirm & Add to Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Payroll;
