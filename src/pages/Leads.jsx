import ExcelExportButton from '../components/ExcelExportButton';
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import moment from 'moment';
import { useNavigate } from 'react-router-dom';
import './Leads.css';
import Button from '../components/Button';
import CustomSelect from '../components/CustomSelect';
import CalendarPicker from '../components/CalendarPicker';
import CustomTimePicker from '../components/CustomTimePicker';
import {
  EditIcon,
  TrashIcon,
  UsersIcon,
  UserIcon,
  PhoneIcon,
  HeartPulseIcon,
  SparkleIcon,
  CheckCircleIcon,
  XIcon,
  MailIcon,
  CalendarIcon,
  BellIcon,
  EyeIcon,
  ClockIcon
} from '../components/Icons';
import usePermissions from '../permissions/usePermissions';

const STATUS_OPTIONS = ['New', 'In Followup', 'Interested', 'Cold', 'Lost', 'Won', 'Low', 'Medium', 'High'];
const GENDER_OPTIONS = ['Male', 'Female', 'Other'];
const SOURCE_OPTIONS = ['Reference', 'Instagram', 'WhatsApp', 'LinkedIn', 'Other'];
const DISEASE_SUGGESTIONS = ['LHR', 'Dark Spot', 'Bridal', 'Hydra', 'Acne', 'Hair Fall', 'Pigmentation', 'PRP', 'Other'];

const getStatusStyle = (status) => {
  switch (status) {
    case 'Low': return { bg: '#fee2e2', color: '#b91c1c', border: '#fecaca' };
    case 'Medium': return { bg: '#fef3c7', color: '#b45309', border: '#fde68a' };
    case 'High': return { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
    case 'New': return { bg: '#dbeafe', color: '#1d4ed8', border: '#bfdbfe' };
    case 'In Followup': return { bg: '#ffedd5', color: '#c2410c', border: '#fed7aa' };
    case 'Interested': return { bg: '#d1fae5', color: '#047857', border: '#a7f3d0' };
    case 'Cold': return { bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' };
    case 'Won': return { bg: '#dcfce7', color: '#15803d', border: '#86efac' };
    case 'Lost': return { bg: '#fce7f3', color: '#be185d', border: '#fbcfe8' };
    default: return { bg: '#f1f5f9', color: '#475569', border: '#e2e8f0' };
  }
};

const getOrdinal = (n) => {
  const num = Number(n);
  if (!num || Number.isNaN(num)) return '';
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1: return `${num}st`;
    case 2: return `${num}nd`;
    case 3: return `${num}rd`;
    default: return `${num}th`;
  }
};

const getFollowUpByName = (lead) => {
  const list = Array.isArray(lead?.followUps) ? lead.followUps : [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]?.createdBy?.name) return list[i].createdBy.name;
  }
  return lead?.assignedTo?.name || '';
};

const getLatestFollowUp = (lead) => {
  const list = Array.isArray(lead?.followUps) ? lead.followUps : [];
  return list.length > 0 ? list[list.length - 1] : null;
};

const isNextFollowUpOverdue = (lead) => {
  if (!lead?.nextFollowUp) return false;
  if (lead.status === 'Won' || lead.status === 'Lost') return false;
  return moment(lead.nextFollowUp).startOf('day').isBefore(moment().startOf('day'));
};

const Leads = () => {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const perm = (action) => can('leads:' + action);
  const canStatus = perm('status') || can('reminders:status');
  const canFollowup = perm('followup') || can('reminders:followup');
  const canAssign = perm('assign');

  const [leads, setLeads] = useState([]);
  const [todayReminders, setTodayReminders] = useState([]);
  const [remindersLoading, setRemindersLoading] = useState(true);
  const [isRemindersDrawerOpen, setIsRemindersDrawerOpen] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFollowupModalOpen, setIsFollowupModalOpen] = useState(false);
  const [viewingLead, setViewingLead] = useState(null);
  const [deleteLeadTarget, setDeleteLeadTarget] = useState(null);
  const [deletingLead, setDeletingLead] = useState(false);
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingLeadId, setEditingLeadId] = useState(null);
  const [selectedLeadForFollowup, setSelectedLeadForFollowup] = useState(null);
  const [followupHistory, setFollowupHistory] = useState([]);
  const [followupHistoryLoading, setFollowupHistoryLoading] = useState(false);
  const [savingFollowup, setSavingFollowup] = useState(false);

  const [showBirthdayModal, setShowBirthdayModal] = useState(false);
  const [todayBirthdayList, setTodayBirthdayList] = useState([]);

  const initialFormState = {
    leadNo: '',
    date: moment().format('YYYY-MM-DD'),
    uniqueCode: '',
    fullName: '',
    gender: '',
    mobile: '',
    area: '',
    status: 'New',
    assignedTo: '',
    disease: '',
    initialRemark: '',
    source: 'Reference',
    nextFollowUp: '',
    email: '',
    birthdate: ''
  };

  const initialFollowupState = {
    type: 'Phone',
    date: moment().format('YYYY-MM-DD'),
    time: moment().format('HH:mm'),
    status: 'In Followup',
    nextFollowUpDate: '',
    remarks: ''
  };

  const [formData, setFormData] = useState(initialFormState);
  const [followupData, setFollowupData] = useState(initialFollowupState);

  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const currentUserId = user.userId || user.id || user._id || '';
  const token = localStorage.getItem('token');
  const API_URL = import.meta.env.VITE_API_BASE_URL;

  const fetchLeads = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_URL}/leads`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setLeads(res.data);
    } catch (err) {
      console.error('Error fetching leads:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTodayReminders = async () => {
    try {
      setRemindersLoading(true);
      const res = await axios.get(`${API_URL}/leads/reminders/today`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setTodayReminders(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Error fetching today reminders:', err);
    } finally {
      setRemindersLoading(false);
    }
  };

  const fetchAllData = () => {
    fetchLeads();
    fetchTodayReminders();
  };

  const fetchLeadHistory = async (leadId) => {
    try {
      setFollowupHistoryLoading(true);
      const res = await axios.get(`${API_URL}/leads/${leadId}/reminders`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setFollowupHistory(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Error fetching follow-up history:', err);
      setFollowupHistory([]);
    } finally {
      setFollowupHistoryLoading(false);
    }
  };

  const fetchTeamMembers = async () => {
    if (!canAssign) return;
    try {
      let combined = [];
      if (user.role === 'superadmin') {
        const [adminRes, teamRes] = await Promise.all([
          axios.get(`${API_URL}/auth/users/admin`, { headers: { Authorization: `Bearer ${token}` } }),
          axios.get(`${API_URL}/auth/users/team`, { headers: { Authorization: `Bearer ${token}` } })
        ]);
        combined = [...(adminRes.data || []), ...(teamRes.data || [])];
      } else {
        const teamRes = await axios.get(`${API_URL}/auth/users/team`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        combined = [...(teamRes.data || [])];
      }

      // Include current logged-in user (panel owner) and keep them first by default
      if (currentUserId && !combined.some(m => m._id === currentUserId)) {
        combined.unshift({
          _id: currentUserId,
          name: user.name || 'Me',
          role: user.role || ''
        });
      }

      // Deduplicate and put current user at the top
      const seen = new Set();
      const unique = combined.filter(m => {
        if (!m || !m._id || seen.has(m._id)) return false;
        seen.add(m._id);
        return true;
      });
      unique.sort((a, b) => {
        if (a._id === currentUserId) return -1;
        if (b._id === currentUserId) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });

      setTeamMembers(unique);
    } catch (err) {
      console.error('Error fetching team:', err);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  useEffect(() => {
    fetchTeamMembers();
  }, [canAssign]);

  useEffect(() => {
    if (!isRemindersDrawerOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsRemindersDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRemindersDrawerOpen]);

  const handleInputChange = (e) => {
    let { name, value } = e.target;
    if (name === 'mobile') {
      value = value.replace(/\D/g, '').slice(0, 10);
    }
    setFormData({ ...formData, [name]: value });
  };

  const handleFollowupChange = (e) => {
    const { name, value } = e.target;
    setFollowupData({ ...followupData, [name]: value });
  };

  const openAddModal = () => {
    setEditingLeadId(null);
    setFormData({
      ...initialFormState,
      assignedTo: currentUserId
    });
    setIsModalOpen(true);
  };

  const handleMessageTodayBirthdays = () => {
    const today = moment().format('MM-DD');
    const bdays = leads.filter(lead => lead.birthdate && moment(lead.birthdate).format('MM-DD') === today);
    if (bdays.length === 0) {
      alert('No birthdays today.');
      return;
    }
    setTodayBirthdayList(bdays);
    setShowBirthdayModal(true);
  };

  const handleEdit = (lead) => {
    setEditingLeadId(lead._id);
    setFormData({
      leadNo: lead.leadNo !== undefined && lead.leadNo !== null ? String(lead.leadNo) : '',
      date: lead.date ? moment(lead.date).format('YYYY-MM-DD') : moment(lead.createdAt).format('YYYY-MM-DD'),
      uniqueCode: lead.uniqueCode || '',
      fullName: lead.fullName || '',
      gender: lead.gender || '',
      mobile: lead.mobile || '',
      area: lead.area || '',
      status: lead.status || 'New',
      assignedTo: lead.assignedTo?._id || '',
      disease: lead.disease || '',
      initialRemark: lead.initialRemark || lead.followUps?.[0]?.remarks || '',
      source: lead.source || 'Reference',
      nextFollowUp: lead.nextFollowUp ? moment(lead.nextFollowUp).format('YYYY-MM-DD') : '',
      email: lead.email || '',
      birthdate: lead.birthdate ? moment(lead.birthdate).format('YYYY-MM-DD') : ''
    });
    setIsModalOpen(true);
  };

  const handleDelete = (lead) => {
    setDeleteLeadTarget(lead);
  };

  const confirmDeleteLead = async () => {
    if (!deleteLeadTarget) return;
    try {
      setDeletingLead(true);
      await axios.delete(`${API_URL}/leads/${deleteLeadTarget._id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDeleteLeadTarget(null);
      fetchAllData();
    } catch (err) {
      console.error('Error deleting lead:', err);
      alert('Failed to delete lead');
    } finally {
      setDeletingLead(false);
    }
  };

  const handleInlineUpdate = async (id, field, value) => {
    try {
      const payload = { [field]: field === 'gender' ? (value || '') : (value || null) };
      await axios.put(`${API_URL}/leads/${id}`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchAllData();
    } catch (err) {
      console.error('Error updating lead:', err);
      alert('Failed to update lead');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.mobile.length !== 10) {
      alert('Mobile number must be exactly 10 digits');
      return;
    }
    try {
      const payload = { ...formData };
      if (!payload.nextFollowUp) payload.nextFollowUp = null;
      if (!payload.birthdate) payload.birthdate = null;
      if (!payload.assignedTo) payload.assignedTo = null;
      if (payload.leadNo === '') delete payload.leadNo;

      if (editingLeadId) {
        await axios.put(`${API_URL}/leads/${editingLeadId}`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
      } else {
        await axios.post(`${API_URL}/leads`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      setIsModalOpen(false);
      setFormData(initialFormState);
      setEditingLeadId(null);
      fetchAllData();
    } catch (err) {
      console.error('Error saving lead:', err);
      alert('Failed to save lead');
    }
  };

  const openFollowupModal = (lead) => {
    setSelectedLeadForFollowup(lead);
    setFollowupData({
      type: 'Phone',
      date: moment().format('YYYY-MM-DD'),
      time: moment().format('HH:mm'),
      status: lead.status || 'In Followup',
      nextFollowUpDate: '',
      remarks: ''
    });
    setIsFollowupModalOpen(true);
    fetchLeadHistory(lead._id);
  };

  const handleScheduleFollowup = async (e) => {
    e.preventDefault();
    if (!selectedLeadForFollowup) return;
    try {
      setSavingFollowup(true);
      await axios.post(
        `${API_URL}/leads/${selectedLeadForFollowup._id}/reminders`,
        followupData,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSelectedLeadForFollowup(prev => prev ? {
        ...prev,
        status: followupData.status || prev.status,
        nextFollowUp: followupData.nextFollowUpDate || prev.nextFollowUp
      } : prev);
      setFollowupData({
        type: 'Phone',
        date: moment().format('YYYY-MM-DD'),
        time: moment().format('HH:mm'),
        status: followupData.status || selectedLeadForFollowup.status || 'In Followup',
        nextFollowUpDate: '',
        remarks: ''
      });
      await fetchLeadHistory(selectedLeadForFollowup._id);
      fetchAllData();
    } catch (err) {
      console.error('Error scheduling followup:', err);
      alert('Failed to schedule followup');
    } finally {
      setSavingFollowup(false);
    }
  };

  // Metrics
  const metrics = {
    TOTAL: leads.length,
    TODAY_REMINDERS: todayReminders.length,
    NEW: leads.filter(l => l.status === 'New').length,
    IN_FOLLOWUP: leads.filter(l => l.status === 'In Followup').length,
    INTERESTED: leads.filter(l => l.status === 'Interested').length,
    COLD: leads.filter(l => l.status === 'Cold').length,
    WON: leads.filter(l => l.status === 'Won').length,
    LOST: leads.filter(l => l.status === 'Lost').length
  };

  // Dynamic disease options (merge defaults with diseases already used in leads)
  const diseaseSuggestions = Array.from(
    new Set([...DISEASE_SUGGESTIONS, ...leads.map(l => l.disease).filter(Boolean)])
  );

  // Filtering
  const filteredLeads = leads.filter(lead => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = !q ||
      lead.fullName?.toLowerCase().includes(q) ||
      lead.mobile?.includes(q) ||
      lead.email?.toLowerCase().includes(q) ||
      lead.uniqueCode?.toLowerCase().includes(q) ||
      lead.area?.toLowerCase().includes(q) ||
      lead.disease?.toLowerCase().includes(q) ||
      (lead.leadNo !== undefined && String(lead.leadNo).includes(q));

    const matchesStatus = statusFilter === 'All' || lead.status === statusFilter;

    let matchDate = true;
    if (dateFilter) {
      matchDate = moment(lead.date || lead.createdAt).format('YYYY-MM-DD') === dateFilter;
    }

    return matchesSearch && matchesStatus && matchDate;
  });

  const totalPages = Math.ceil(filteredLeads.length / itemsPerPage);
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentLeads = filteredLeads.slice(indexOfFirstItem, indexOfLastItem);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, dateFilter]);

  const statusSelectOptions = STATUS_OPTIONS.map(opt => ({ label: opt, value: opt }));
  const genderSelectOptions = [
    { label: 'Select Gender', value: '' },
    ...GENDER_OPTIONS.map(opt => ({ label: opt, value: opt }))
  ];
  const inlineGenderOptions = GENDER_OPTIONS.map(opt => ({ label: opt, value: opt }));
  const sourceSelectOptions = SOURCE_OPTIONS.map(opt => ({ label: opt, value: opt }));
  const teamSelectOptions = teamMembers.map(m => ({ label: m.name + (m.role ? ` (${m.role})` : ''), value: m._id }));

  const displayFollowupHistory = followupHistory.length > 0
    ? followupHistory
    : (selectedLeadForFollowup?.initialRemark && selectedLeadForFollowup.initialRemark.trim()
        ? [{
            _id: 'initial_' + selectedLeadForFollowup._id,
            callNumber: 1,
            type: 'Phone',
            status: selectedLeadForFollowup.status,
            date: selectedLeadForFollowup.date || selectedLeadForFollowup.createdAt,
            time: '',
            remarks: selectedLeadForFollowup.initialRemark.trim(),
            createdBy: selectedLeadForFollowup.createdBy || null,
            nextFollowUpDate: selectedLeadForFollowup.nextFollowUp || null
          }]
        : []);
  const nextCallNumber = displayFollowupHistory.length + 1;

  return (
    <div className="leads-page">
      <div className="page-header" style={{ marginBottom: '16px' }}>
        <h2>Leads &amp; Reminders</h2>
        <div className="excel-export-actions">
          <button
            type="button"
            className="btn-reminders-trigger"
            onClick={() => setIsRemindersDrawerOpen(true)}
            title="Open Today's Follow-Ups Slide Panel"
          >
            <BellIcon size={15} />
            <span>Today's Reminders</span>
            <span className="btn-reminders-count">{todayReminders.length}</span>
          </button>
          <ExcelExportButton filename="leads" rows={filteredLeads} columns={[
            ['No.', lead => lead.leadNo ?? ''],
            ['Date', lead => moment(lead.date || lead.createdAt).format('DD/MM/YYYY')],
            ['Unique Code', lead => lead.uniqueCode || ''],
            ['Name', lead => lead.fullName || ''],
            ['Gender', lead => lead.gender || ''],
            ['Mo. No', lead => lead.mobile || ''],
            ['Area', lead => lead.area || ''],
            ['Status', lead => lead.status || ''],
            ['Follow Up By', lead => getFollowUpByName(lead) || lead.adminId?.name || ''],
            ['Disease', lead => lead.disease || ''],
            ['1st Time Call Remark', lead => lead.followUps?.[0]?.remarks || lead.initialRemark || ''],
            ['2nd Time Call Followup', lead => lead.followUps?.[1]?.remarks || ''],
            ['3rd Time Followup', lead => lead.followUps?.[2]?.remarks || ''],
            ['Total Follow-Ups', lead => lead.followUpCount || 0],
            ['Next Follow-Up', lead => lead.nextFollowUp ? moment(lead.nextFollowUp).format('DD/MM/YYYY') : '']
          ]} />
          {perm('create') && (
            <button onClick={openAddModal} className="crm-btn crm-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              + Add Lead
            </button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="custom-metrics-grid">
        <div
          className={`custom-metric-card clickable ${statusFilter === 'All' ? 'metric-active' : ''}`}
          onClick={() => setStatusFilter('All')}
        >
          <div className="custom-metric-icon" style={{ background: '#e0e7ff', color: '#4f46e5' }}><UsersIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.TOTAL}</span>
            <span className="custom-metric-label">Total Leads</span>
          </div>
        </div>
        <div
          className={`custom-metric-card clickable ${isRemindersDrawerOpen ? 'metric-reminders-active' : ''}`}
          onClick={() => setIsRemindersDrawerOpen(true)}
          title="Click to open Today's Follow-Ups"
        >
          <div className="custom-metric-icon" style={{ background: '#fef3c7', color: '#d97706' }}><BellIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.TODAY_REMINDERS}</span>
            <span className="custom-metric-label">Today Follow-Up</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'New' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('New')}>
          <div className="custom-metric-icon" style={{ background: '#dbeafe', color: '#2563eb' }}><UserIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.NEW}</span>
            <span className="custom-metric-label">New</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'In Followup' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('In Followup')}>
          <div className="custom-metric-icon" style={{ background: '#ffedd5', color: '#ea580c' }}><PhoneIcon size={14} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.IN_FOLLOWUP}</span>
            <span className="custom-metric-label">In Followup</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'Interested' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('Interested')}>
          <div className="custom-metric-icon" style={{ background: '#dcfce7', color: '#16a34a' }}><HeartPulseIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.INTERESTED}</span>
            <span className="custom-metric-label">Interested</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'Cold' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('Cold')}>
          <div className="custom-metric-icon" style={{ background: '#e0f2fe', color: '#0284c7' }}><SparkleIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.COLD}</span>
            <span className="custom-metric-label">Cold</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'Won' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('Won')}>
          <div className="custom-metric-icon" style={{ background: '#dcfce7', color: '#16a34a' }}><CheckCircleIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.WON}</span>
            <span className="custom-metric-label">Won</span>
          </div>
        </div>
        <div className={`custom-metric-card clickable ${statusFilter === 'Lost' ? 'metric-active' : ''}`} onClick={() => setStatusFilter('Lost')}>
          <div className="custom-metric-icon" style={{ background: '#fce7f3', color: '#db2777' }}><XIcon size={18} /></div>
          <div className="custom-metric-info">
            <span className="custom-metric-value">{metrics.LOST}</span>
            <span className="custom-metric-label">Lost</span>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="filters-bar">
        <div className="filters-left" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Search name, code, phone, area, disease..."
            className="search-input"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />

          <div style={{ width: '160px' }}>
            <CustomSelect
              options={[{ label: 'All Status', value: 'All' }, ...statusSelectOptions]}
              value={statusFilter}
              onChange={(val) => setStatusFilter(val)}
            />
          </div>

          <div style={{ width: '180px' }}>
            <CalendarPicker
              selectedDate={dateFilter}
              onChange={(val) => setDateFilter(val)}
              placeholder="Filter by Date"
            />
          </div>

          {perm('birthday') && (
            <button
              type="button"
              onClick={handleMessageTodayBirthdays}
              className="btn-primary"
              style={{ background: '#25d366', borderColor: '#25d366' }}
              title="Message Today's Birthdays"
            >
              <SparkleIcon size={14} /> Msg Today Birthdays
            </button>
          )}
        </div>
      </div>

      {/* Leads Table with Sheet Columns */}
      <div className="leads-table-container">
        <div className="leads-table-scroll">
          <table className="leads-table leads-sheet-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>Date</th>
                <th>Code</th>
                <th>Name</th>
                <th>Gender</th>
                <th>Mo. No</th>
                <th>Area</th>
                <th>Status</th>
                <th>Follow Up By</th>
                <th>Disease</th>
                <th>Next Follow-Up</th>
                <th className="sticky-actions-col" style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="12" style={{ textAlign: 'center', padding: '32px' }}>Loading...</td></tr>
              ) : currentLeads.length > 0 ? (
                currentLeads.map((lead, index) => {
                  const followUps = Array.isArray(lead.followUps) ? lead.followUps : [];
                  const remarkCount = followUps.length || (lead.initialRemark ? 1 : 0);
                  const stStyle = getStatusStyle(lead.status);

                  return (
                    <tr key={lead._id}>
                      <td data-label="NO.">
                        <span className="lead-no-text">{lead.leadNo ?? (indexOfFirstItem + index + 1)}</span>
                      </td>
                      <td data-label="DATE">
                        <span className="nowrap-text">{moment(lead.date || lead.createdAt).format('DD/MM/YYYY')}</span>
                      </td>
                      <td data-label="CODE">
                        {lead.uniqueCode ? (
                          <span className="code-badge">{lead.uniqueCode}</span>
                        ) : (
                          <span className="muted-dash">-</span>
                        )}
                      </td>
                      <td data-label="NAME">
                        <div className="lead-info-cell">
                          <span
                            className="lead-name"
                            style={{ cursor: 'pointer', color: '#0f172a' }}
                            onClick={() => navigate(`/leads/${lead._id}`)}
                          >
                            {lead.fullName || '-'}
                          </span>
                          {lead.source && <span className="lead-source">{lead.source}</span>}
                        </div>
                      </td>
                      <td data-label="GENDER">
                        {perm('edit') ? (
                          <div className="table-inline-select" style={{ width: '90px' }}>
                            <CustomSelect
                              options={inlineGenderOptions}
                              value={lead.gender || ''}
                              placeholder="Gender"
                              onChange={(val) => handleInlineUpdate(lead._id, 'gender', val)}
                            />
                          </div>
                        ) : lead.gender ? (
                          <span className={`gender-badge ${lead.gender.toLowerCase()}`}>{lead.gender}</span>
                        ) : (
                          <span className="muted-dash">-</span>
                        )}
                      </td>
                      <td data-label="MO. NO">
                        <div className="lead-meta nowrap-text">
                          <PhoneIcon size={12} /> {lead.mobile}
                        </div>
                      </td>
                      <td data-label="AREA">
                        <span className="area-text">{lead.area || '-'}</span>
                      </td>
                      <td data-label="STATUS">
                        {canStatus ? (
                          <div className="table-inline-select" style={{ width: '108px' }}>
                            <CustomSelect
                              options={statusSelectOptions}
                              value={lead.status}
                              onChange={(val) => handleInlineUpdate(lead._id, 'status', val)}
                            />
                          </div>
                        ) : (
                          <span
                            className="status-pill"
                            style={{ background: stStyle.bg, color: stStyle.color, borderColor: stStyle.border }}
                          >
                            {lead.status}
                          </span>
                        )}
                      </td>
                      <td data-label="FOLLOW UP BY">
                        {(() => {
                          const followUpPerson = getFollowUpByName(lead);
                          const latestFollowUp = getLatestFollowUp(lead);
                          if (!followUpPerson) return <span className="muted-dash">-</span>;
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span style={{ fontSize: '12.5px', color: '#0f172a', fontWeight: '600', whiteSpace: 'nowrap' }}>
                                {followUpPerson}
                              </span>
                              {latestFollowUp?.date && (
                                <span style={{ fontSize: '10.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                                  {moment(latestFollowUp.date).format('DD/MM/YYYY')}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td data-label="DISEASE">
                        {lead.disease ? (
                          <span className="disease-badge">{lead.disease}</span>
                        ) : (
                          <span className="muted-dash">-</span>
                        )}
                      </td>
                      <td data-label="NEXT FOLLOW-UP">
                        {lead.nextFollowUp ? (
                          <span
                            className={`next-followup-badge nowrap-text ${isNextFollowUpOverdue(lead) ? 'overdue' : ''}`}
                            title={isNextFollowUpOverdue(lead) ? 'Follow-up date missed (overdue)' : 'Scheduled follow-up date'}
                          >
                            <CalendarIcon size={12} /> {moment(lead.nextFollowUp).format('DD/MM/YYYY')}
                          </span>
                        ) : (
                          <span className="muted-dash nowrap-text"><CalendarIcon size={12} /> No Date</span>
                        )}
                      </td>
                      <td data-label="ACTIONS" className="sticky-actions-col">
                        <div className="actions-cell" style={{ justifyContent: 'flex-end' }}>
                          <button
                            className="icon-btn"
                            style={{ color: '#2563eb' }}
                            onClick={() => setViewingLead(lead)}
                            title={remarkCount > 0 ? `View Call Remarks (${remarkCount})` : 'View Call Remarks & Details'}
                          >
                            <EyeIcon size={15} />
                          </button>
                          {perm('edit') && (
                            <button className="icon-btn" onClick={() => handleEdit(lead)} title="Edit Lead">
                              <EditIcon size={15} />
                            </button>
                          )}
                          <button
                            className="icon-btn"
                            style={{ color: '#10b981' }}
                            onClick={() => window.open(`https://wa.me/91${lead.mobile}`, '_blank')}
                            title="Send WhatsApp Message"
                          >
                            <PhoneIcon size={15} />
                          </button>
                          {perm('delete') && (
                            <button className="icon-btn" style={{ color: '#ef4444' }} onClick={() => handleDelete(lead)} title="Delete Lead">
                              <TrashIcon size={15} />
                            </button>
                          )}
                          {canFollowup && (
                            <button className="btn-followup nowrap-text" onClick={() => openFollowupModal(lead)}>
                              Follow Up
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="12" style={{ textAlign: 'center', padding: '40px' }}>No Leads Found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredLeads.length > 0 && (
          <div className="pagination-container">
            <span className="pagination-info">Showing {indexOfFirstItem + 1} - {Math.min(indexOfLastItem, filteredLeads.length)} of {filteredLeads.length} leads</span>
            <div className="pagination-controls">
              <button
                className="page-btn"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => prev - 1)}
              >
                &lt;
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(num => (
                <button
                  key={num}
                  className={`page-num-btn ${currentPage === num ? 'active' : ''}`}
                  onClick={() => setCurrentPage(num)}
                >
                  {num}
                </button>
              ))}
              <button
                className="page-btn"
                disabled={currentPage === totalPages || totalPages === 0}
                onClick={() => setCurrentPage(prev => prev + 1)}
              >
                &gt;
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Lead Modal */}
      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content lead-form-modal">
            <div className="modal-header-row">
              <div>
                <h2 style={{ color: '#0f172a', margin: 0, fontSize: '20px' }}>
                  {editingLeadId ? 'Edit Lead' : 'Add New Lead'}
                </h2>
                <p style={{ margin: '3px 0 0 0', fontSize: '12px', color: '#64748b' }}>
                  No. and Unique Code auto-generate if left blank.
                </p>
              </div>
              <button className="icon-btn" onClick={() => setIsModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="lead-form-grid">
                <div className="form-group">
                  <label>No.</label>
                  <input
                    type="number"
                    name="leadNo"
                    value={formData.leadNo}
                    onChange={handleInputChange}
                    placeholder="Auto (e.g. 6452)"
                  />
                </div>
                <div className="form-group">
                  <label>Date *</label>
                  <CalendarPicker
                    selectedDate={formData.date}
                    onChange={(val) => setFormData({ ...formData, date: val })}
                    placeholder="Select Date"
                  />
                </div>

                <div className="form-group">
                  <label>Unique Code</label>
                  <input
                    type="text"
                    name="uniqueCode"
                    value={formData.uniqueCode}
                    onChange={handleInputChange}
                    placeholder="Auto (e.g. DM6452)"
                  />
                </div>
                <div className="form-group">
                  <label>Name</label>
                  <input
                    type="text"
                    name="fullName"
                    value={formData.fullName}
                    onChange={handleInputChange}
                    placeholder="Enter lead name"
                  />
                </div>

                <div className="form-group">
                  <label>Gender</label>
                  <CustomSelect
                    options={genderSelectOptions}
                    value={formData.gender}
                    onChange={(val) => setFormData({ ...formData, gender: val })}
                    placeholder="Select Gender"
                  />
                </div>
                <div className="form-group">
                  <label>Mo. No *</label>
                  <input
                    type="tel"
                    name="mobile"
                    required
                    pattern="[0-9]{10}"
                    maxLength="10"
                    title="Please enter a valid 10-digit mobile number"
                    value={formData.mobile}
                    onChange={handleInputChange}
                    placeholder="10-digit mobile number"
                  />
                </div>

                <div className="form-group">
                  <label>Area</label>
                  <input
                    type="text"
                    name="area"
                    value={formData.area}
                    onChange={handleInputChange}
                    placeholder="e.g. Varachha, Amdavad"
                  />
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <CustomSelect
                    options={statusSelectOptions}
                    value={formData.status}
                    onChange={(val) => setFormData({ ...formData, status: val })}
                  />
                </div>

                {canAssign ? (
                  <div className="form-group">
                    <label>Follow Up By</label>
                    <CustomSelect
                      options={teamSelectOptions}
                      value={formData.assignedTo}
                      onChange={(val) => setFormData({ ...formData, assignedTo: val })}
                      placeholder="-- Select Staff --"
                    />
                  </div>
                ) : (
                  <div className="form-group">
                    <label>Follow Up By</label>
                    <input type="text" value={user.name || 'Assigned to you'} disabled style={{ background: '#f8fafc', color: '#64748b' }} />
                  </div>
                )}

                <div className="form-group">
                  <label>Disease</label>
                  <input
                    type="text"
                    name="disease"
                    list="lead-disease-options"
                    value={formData.disease}
                    onChange={handleInputChange}
                    placeholder="e.g. LHR, Dark Spot, Bridal, Hydra"
                  />
                  <datalist id="lead-disease-options">
                    {diseaseSuggestions.map(d => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div className="form-group">
                  <label>Source</label>
                  <CustomSelect
                    options={sourceSelectOptions}
                    value={formData.source}
                    onChange={(val) => setFormData({ ...formData, source: val })}
                  />
                </div>
                <div className="form-group">
                  <label>Next Follow-Up Date</label>
                  <CalendarPicker
                    selectedDate={formData.nextFollowUp}
                    onChange={(val) => setFormData({ ...formData, nextFollowUp: val })}
                    placeholder="Select Next Follow-Up Date"
                  />
                </div>

                <div className="form-group">
                  <label>Birth Date</label>
                  <CalendarPicker
                    selectedDate={formData.birthdate}
                    onChange={(val) => setFormData({ ...formData, birthdate: val })}
                    placeholder="Select Birth Date"
                  />
                </div>
                <div className="form-group">
                  <label>Email Address</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="Enter email (optional)"
                  />
                </div>

                <div className="form-group lead-form-full">
                  <label>Long Remark (1st Time Call)</label>
                  <textarea
                    name="initialRemark"
                    value={formData.initialRemark}
                    onChange={handleInputChange}
                    placeholder="Add 1st time call remark..."
                  />
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: '20px', display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
                <Button variant="secondary" type="button" onClick={() => setIsModalOpen(false)}>Cancel</Button>
                <Button variant="primary" type="submit">{editingLeadId ? 'Update Lead' : 'Save Lead'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unlimited Follow-Up Modal (with Status Change + Next Follow-Up Date + Live Call History) */}
      {isFollowupModalOpen && selectedLeadForFollowup && (
        <div className="modal-overlay">
          <div className="modal-content followup-modal-wide">
            <div className="modal-header-row">
              <div>
                <h2 style={{ margin: 0, color: '#0f172a', fontSize: '20px' }}>
                  Add {getOrdinal(nextCallNumber)} Follow-Up
                </h2>
                <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span>Lead: <strong style={{ color: '#0f172a' }}>{selectedLeadForFollowup.fullName || selectedLeadForFollowup.uniqueCode || selectedLeadForFollowup.mobile}</strong></span>
                  {selectedLeadForFollowup.uniqueCode && <span className="code-badge">{selectedLeadForFollowup.uniqueCode}</span>}
                  <span><PhoneIcon size={12} /> {selectedLeadForFollowup.mobile}</span>
                  {selectedLeadForFollowup.disease && <span className="disease-badge">{selectedLeadForFollowup.disease}</span>}
                </p>
              </div>
              <button className="icon-btn" onClick={() => setIsFollowupModalOpen(false)}>✕</button>
            </div>

            <div className="followup-modal-grid">
              {/* Left: New Follow-Up Form */}
              <form onSubmit={handleScheduleFollowup} className="followup-form-pane">
                <div style={{ marginBottom: '8px', fontSize: '11px', fontWeight: '600', color: '#64748b', letterSpacing: '0.5px' }}>
                  FOLLOW-UP TYPE
                </div>
                <div className="followup-types">
                  {['Phone', 'Email', 'Meeting', 'WhatsApp'].map(type => (
                    <div
                      key={type}
                      className={`followup-type ${followupData.type === type ? 'active' : ''}`}
                      onClick={() => setFollowupData({ ...followupData, type })}
                    >
                      {type === 'Phone' && <PhoneIcon size={14} />}
                      {type === 'Email' && <MailIcon size={14} />}
                      {type === 'Meeting' && <UsersIcon size={14} />}
                      {type === 'WhatsApp' && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                      )}
                      <span>{type}</span>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: '12px', marginBottom: '14px' }}>
                  <div className="form-group" style={{ flex: 1, margin: 0 }}>
                    <label>DATE</label>
                    <CalendarPicker
                      selectedDate={followupData.date}
                      onChange={(val) => setFollowupData({ ...followupData, date: val })}
                      placeholder="Select Date"
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1, margin: 0 }}>
                    <label>TIME</label>
                    <CustomTimePicker
                      value={followupData.time}
                      onChange={(val) => setFollowupData({ ...followupData, time: val })}
                      placeholder="Select Time"
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', marginBottom: '14px' }}>
                  <div className="form-group" style={{ flex: 1, margin: 0 }}>
                    <label>STATUS</label>
                    <CustomSelect
                      options={statusSelectOptions}
                      value={followupData.status}
                      onChange={(val) => setFollowupData({ ...followupData, status: val })}
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1, margin: 0 }}>
                    <label>NEXT FOLLOW-UP DATE</label>
                    <CalendarPicker
                      selectedDate={followupData.nextFollowUpDate}
                      onChange={(val) => setFollowupData({ ...followupData, nextFollowUpDate: val })}
                      placeholder="Select Next Date"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>{getOrdinal(nextCallNumber).toUpperCase()} CALL REMARK</label>
                  <textarea
                    name="remarks"
                    required
                    placeholder={`Enter ${getOrdinal(nextCallNumber)} follow-up remark...`}
                    value={followupData.remarks}
                    onChange={handleFollowupChange}
                  />
                </div>

                <Button variant="primary" type="submit" disabled={savingFollowup} style={{ width: '100%', padding: '12px' }}>
                  {savingFollowup ? 'Saving...' : `Save ${getOrdinal(nextCallNumber)} Follow-Up`}
                </Button>
              </form>

              {/* Right: Previous Follow-Up History */}
              <div className="followup-history-pane">
                <div className="followup-history-title">
                  <span>Follow-Up History ({displayFollowupHistory.length})</span>
                  <button
                    type="button"
                    className="link-profile-btn"
                    onClick={() => {
                      const id = selectedLeadForFollowup._id;
                      setIsFollowupModalOpen(false);
                      navigate(`/leads/${id}`);
                    }}
                  >
                    Open Full Profile →
                  </button>
                </div>

                <div className="followup-history-list">
                  {followupHistoryLoading ? (
                    <div className="followup-history-empty">Loading history...</div>
                  ) : displayFollowupHistory.length === 0 ? (
                    <div className="followup-history-empty">No follow-ups recorded yet. Add the 1st follow-up on the left.</div>
                  ) : (
                    displayFollowupHistory.map((item, idx) => {
                      const labelNum = item.callNumber || (displayFollowupHistory.length - idx);
                      const sStyle = getStatusStyle(item.status);
                      return (
                        <div className="followup-history-item" key={item._id}>
                          <div className="followup-history-item-top">
                            <span className="followup-call-badge">{getOrdinal(labelNum)} Call</span>
                            <span className="followup-type-mini">{item.type}</span>
                            {item.status && (
                              <span
                                className="status-pill status-pill-sm"
                                style={{ background: sStyle.bg, color: sStyle.color, borderColor: sStyle.border }}
                              >
                                {item.status}
                              </span>
                            )}
                          </div>
                          <div className="followup-history-remark">{item.remarks || 'No remarks.'}</div>
                          <div className="followup-history-item-meta">
                            <span>{moment(item.date).format('DD/MM/YYYY')} {item.time} • By {item.createdBy?.name || 'Admin'}</span>
                            {item.nextFollowUpDate && (
                              <span className="followup-next-mini">
                                Next: {moment(item.nextFollowUpDate).format('DD/MM/YYYY')}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Call Remarks & Lead Details View Modal */}
      {viewingLead && (() => {
        const vFollowUps = Array.isArray(viewingLead.followUps) ? viewingLead.followUps : [];
        const vStatusStyle = getStatusStyle(viewingLead.status);
        return (
          <div className="modal-overlay" onClick={() => setViewingLead(null)}>
            <div className="modal-content view-remarks-modal" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header-row">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h2 style={{ color: '#0f172a', margin: 0, fontSize: '20px' }}>
                      {viewingLead.fullName || viewingLead.uniqueCode || viewingLead.mobile}
                    </h2>
                    {viewingLead.uniqueCode && <span className="code-badge">{viewingLead.uniqueCode}</span>}
                    <span
                      className="status-pill"
                      style={{ background: vStatusStyle.bg, color: vStatusStyle.color, borderColor: vStatusStyle.border }}
                    >
                      {viewingLead.status}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#64748b' }}>
                    No. {viewingLead.leadNo ?? '-'} • Added {moment(viewingLead.date || viewingLead.createdAt).format('DD/MM/YYYY')}
                  </p>
                </div>
                <button className="icon-btn" onClick={() => setViewingLead(null)}>✕</button>
              </div>

              <div className="view-lead-meta-grid">
                <div className="view-meta-item">
                  <span className="view-meta-label">Mo. No</span>
                  <span className="view-meta-value">{viewingLead.mobile}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Gender</span>
                  <span className="view-meta-value">{viewingLead.gender || '-'}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Area</span>
                  <span className="view-meta-value">{viewingLead.area || '-'}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Disease</span>
                  <span className="view-meta-value">{viewingLead.disease || '-'}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Follow Up By</span>
                  <span className="view-meta-value">{getFollowUpByName(viewingLead) || '-'}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Next Follow-Up</span>
                  <span
                    className="view-meta-value"
                    style={{ color: viewingLead.nextFollowUp ? (isNextFollowUpOverdue(viewingLead) ? '#dc2626' : '#ea580c') : '#94a3b8' }}
                  >
                    {viewingLead.nextFollowUp ? moment(viewingLead.nextFollowUp).format('DD/MM/YYYY') : 'No Date'}
                  </span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Source</span>
                  <span className="view-meta-value">{viewingLead.source || '-'}</span>
                </div>
                <div className="view-meta-item">
                  <span className="view-meta-label">Email</span>
                  <span className="view-meta-value">{viewingLead.email || '-'}</span>
                </div>
              </div>

              <div className="view-remarks-section">
                <div className="view-remarks-header">
                  <h4>Call Remarks ({vFollowUps.length || (viewingLead.initialRemark ? 1 : 0)})</h4>
                  <button
                    type="button"
                    className="link-profile-btn"
                    onClick={() => {
                      const targetId = viewingLead._id;
                      setViewingLead(null);
                      navigate(`/leads/${targetId}`);
                    }}
                  >
                    Open Full Profile →
                  </button>
                </div>

                {(() => {
                  const displayList = vFollowUps.length > 0
                    ? vFollowUps
                    : (viewingLead.initialRemark ? [{ _id: 'initial', remarks: viewingLead.initialRemark, callNumber: 1, type: 'Phone' }] : []);
                  const slotLabel = (num) => {
                    if (num === 1) return '1st Time Call Remark';
                    if (num === 2) return '2nd Time Call Followup';
                    if (num === 3) return '3rd Time Call Followup';
                    return `${getOrdinal(num)} Time Call Followup`;
                  };

                  if (displayList.length === 0) {
                    return <div className="followup-history-empty">No call remarks added yet.</div>;
                  }

                  return (
                    <div className="view-remarks-list">
                      {displayList.map((item, idx) => {
                        const callNum = item.callNumber || (idx + 1);
                        const sStyle = getStatusStyle(item.status);
                        return (
                          <div className="view-remark-card" key={item._id || idx}>
                            <div className="view-remark-card-top">
                              <span className="followup-call-badge">{slotLabel(callNum)}</span>
                              {item.type && <span className="followup-type-mini">{item.type}</span>}
                              {item.status && (
                                <span
                                  className="status-pill status-pill-sm"
                                  style={{ background: sStyle.bg, color: sStyle.color, borderColor: sStyle.border }}
                                >
                                  {item.status}
                                </span>
                              )}
                              {item.date && (
                                <span className="view-remark-date">
                                  {moment(item.date).format('DD/MM/YYYY')} {item.time || ''}
                                </span>
                              )}
                            </div>
                            <div className="view-remark-text">
                              {item.remarks || 'No remark added.'}
                            </div>
                            {(item.createdBy?.name || item.nextFollowUpDate) && (
                              <div className="view-remark-footer">
                                <span>{item.createdBy?.name ? `By ${item.createdBy.name}` : ''}</span>
                                {item.nextFollowUpDate && (
                                  <span className="followup-next-mini">
                                    Next Follow-Up: {moment(item.nextFollowUpDate).format('DD/MM/YYYY')}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <div className="view-remarks-modal-footer">
                <button
                  type="button"
                  className="btn-primary"
                  style={{ background: '#25d366', borderColor: '#25d366' }}
                  onClick={() => window.open(`https://wa.me/91${viewingLead.mobile}`, '_blank')}
                >
                  <PhoneIcon size={14} /> WhatsApp
                </button>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <Button variant="secondary" type="button" onClick={() => setViewingLead(null)}>Close</Button>
                  {canFollowup && (
                    <Button
                      variant="primary"
                      type="button"
                      onClick={() => {
                        const leadToFollow = viewingLead;
                        setViewingLead(null);
                        openFollowupModal(leadToFollow);
                      }}
                    >
                      + Add Follow-Up
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Today's Reminders Slide-Out Drawer */}
      {isRemindersDrawerOpen && (
        <div className="reminders-drawer-backdrop" onClick={() => setIsRemindersDrawerOpen(false)}>
          <aside
            className="reminders-drawer-panel"
            onClick={(e) => e.stopPropagation()}
            aria-label="Today's Follow-Up Reminders"
          >
            <div className="reminders-drawer-header">
              <div className="reminders-slide-title">
                <div className="reminders-slide-icon">
                  <BellIcon size={16} />
                </div>
                <div>
                  <h3>Today's Reminders</h3>
                  <p>{moment().format('DD MMM YYYY')} • {todayReminders.length} follow-up{todayReminders.length === 1 ? '' : 's'} due</p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn reminders-drawer-close"
                onClick={() => setIsRemindersDrawerOpen(false)}
                title="Close"
              >
                ✕
              </button>
            </div>

            <div className="reminders-drawer-body">
              {remindersLoading ? (
                <div className="reminders-slide-empty">Loading today's reminders...</div>
              ) : todayReminders.length === 0 ? (
                <div className="reminders-drawer-empty">
                  <div className="reminders-empty-icon"><BellIcon size={24} /></div>
                  <h4>No follow-ups due today</h4>
                  <p>Leads jinka follow-up date aaj ({moment().format('DD/MM/YYYY')}) ka hai, wo yahan dikhenge.</p>
                </div>
              ) : (
                todayReminders.map(reminder => {
                  const lead = reminder.lead;
                  if (!lead) return null;
                  const fullLead = leads.find(l => l._id === lead._id) || lead;
                  const displayName = lead.fullName || lead.uniqueCode || lead.mobile;
                  const stStyle = getStatusStyle(lead.status);

                  return (
                    <div className="reminder-drawer-card" key={reminder._id}>
                      <div className="reminder-card-top">
                        <div className="reminder-card-identity">
                          <span
                            className="reminder-card-name"
                            onClick={() => {
                              setIsRemindersDrawerOpen(false);
                              navigate(`/leads/${lead._id}`);
                            }}
                            title="Open lead profile"
                          >
                            {displayName}
                          </span>
                          <div className="reminder-card-tags">
                            {lead.uniqueCode && <span className="code-badge">{lead.uniqueCode}</span>}
                            {lead.disease && <span className="disease-badge">{lead.disease}</span>}
                          </div>
                        </div>
                        <span className="reminder-type-pill">{reminder.type || 'Phone'}</span>
                      </div>

                      <div className="reminder-card-meta">
                        <span><PhoneIcon size={12} /> {lead.mobile}</span>
                        <span><ClockIcon size={12} /> {reminder.time || '12:00'}</span>
                      </div>

                      {(lead.area || reminder.remarks) && (
                        <div className="reminder-card-remark" title={reminder.remarks || ''}>
                          {lead.area && <span className="reminder-area-tag">{lead.area}</span>}
                          {reminder.remarks || 'Scheduled Follow-Up'}
                        </div>
                      )}

                      <div className="reminder-card-footer">
                        {canStatus ? (
                          <div className="reminder-status-select">
                            <CustomSelect
                              options={statusSelectOptions}
                              value={lead.status}
                              onChange={(val) => handleInlineUpdate(lead._id, 'status', val)}
                            />
                          </div>
                        ) : (
                          <span
                            className="status-pill"
                            style={{ background: stStyle.bg, color: stStyle.color, borderColor: stStyle.border }}
                          >
                            {lead.status}
                          </span>
                        )}

                        <div className="reminder-card-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ color: '#2563eb' }}
                            title="View Call Remarks"
                            onClick={() => {
                              setIsRemindersDrawerOpen(false);
                              setViewingLead(fullLead);
                            }}
                          >
                            <EyeIcon size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn reminder-wa-btn"
                            title="Send WhatsApp"
                            onClick={() => window.open(`https://wa.me/91${lead.mobile}`, '_blank')}
                          >
                            <PhoneIcon size={15} />
                          </button>
                          {canFollowup && (
                            <button
                              type="button"
                              className="btn-followup btn-followup-sm"
                              onClick={() => {
                                setIsRemindersDrawerOpen(false);
                                openFollowupModal(fullLead);
                              }}
                            >
                              Follow Up
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Custom Delete Lead Confirmation Modal */}
      {deleteLeadTarget && (
        <div className="modal-overlay" onClick={() => !deletingLead && setDeleteLeadTarget(null)}>
          <div className="modal-content delete-confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="delete-confirm-icon">
              <TrashIcon size={24} />
            </div>
            <h3 className="delete-confirm-title">Delete Lead?</h3>
            <p className="delete-confirm-text">
              Are you sure you want to delete{' '}
              <strong>{deleteLeadTarget.fullName || deleteLeadTarget.uniqueCode || deleteLeadTarget.mobile}</strong>?
              All follow-up history for this lead will also be permanently removed.
            </p>
            <div className="delete-confirm-actions">
              <button
                type="button"
                className="delete-btn-cancel"
                disabled={deletingLead}
                onClick={() => setDeleteLeadTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="delete-btn-confirm"
                disabled={deletingLead}
                onClick={confirmDeleteLead}
              >
                {deletingLead ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Birthday Wishes Modal */}
      {showBirthdayModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h2 style={{ color: '#0f172a', margin: 0, fontSize: '20px' }}>Today's Birthdays</h2>
              <button className="icon-btn" onClick={() => setShowBirthdayModal(false)}>✕</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxHeight: '400px', overflowY: 'auto' }}>
              {todayBirthdayList.map(lead => (
                <div key={lead._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div>
                    <div style={{ fontWeight: '600', color: '#1e293b' }}>{lead.fullName || lead.uniqueCode || lead.mobile}</div>
                    <div style={{ fontSize: '13px', color: '#64748b' }}>{lead.mobile}</div>
                  </div>
                  <button
                    className="btn-primary"
                    style={{ background: '#25d366', borderColor: '#25d366', padding: '6px 12px', fontSize: '13px' }}
                    onClick={() => {
                      const name = lead.fullName || 'Valued Client';
                      const message = encodeURIComponent(`Dear ${name},\n\nWishing you a very Happy Birthday! \uD83C\uDF89\uD83C\uDF82\n\nOn your special day, we pray for your excellent health, boundless energy, and lifelong happiness. May this coming year bring you peace of mind and a fit, healthy body. \n\nWarmest regards,\nThe Team at Satguru Clinic \uD83C\uDFE5\u2728`);
                      window.open(`https://wa.me/91${lead.mobile}?text=${message}`, '_blank');
                    }}
                  >
                    <PhoneIcon size={14} style={{ marginRight: '4px' }} /> Send Wish
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Leads;
