import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import moment from 'moment';
import './LeadProfile.css';
import { ChevronLeftIcon, PhoneIcon, MailIcon, UsersIcon, EditIcon, TrashIcon, CalendarIcon } from '../components/Icons';
import CustomSelect from '../components/CustomSelect';
import CalendarPicker from '../components/CalendarPicker';
import CustomTimePicker from '../components/CustomTimePicker';
import Button from '../components/Button';
import usePermissions from '../permissions/usePermissions';

const STATUS_OPTIONS = ['New', 'In Followup', 'Interested', 'Cold', 'Lost', 'Won', 'Low', 'Medium', 'High'];

const getStatusStyle = (status) => {
  switch (status) {
    case 'Low': return { bg: '#fee2e2', color: '#b91c1c' };
    case 'Medium': return { bg: '#fef3c7', color: '#b45309' };
    case 'High': return { bg: '#dcfce7', color: '#15803d' };
    case 'New': return { bg: '#dbeafe', color: '#1d4ed8' };
    case 'In Followup': return { bg: '#ffedd5', color: '#c2410c' };
    case 'Interested': return { bg: '#d1fae5', color: '#047857' };
    case 'Cold': return { bg: '#e0f2fe', color: '#0369a1' };
    case 'Won': return { bg: '#dcfce7', color: '#15803d' };
    case 'Lost': return { bg: '#fce7f3', color: '#be185d' };
    default: return { bg: '#f1f5f9', color: '#475569' };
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

const LeadProfile = () => {
  const { can } = usePermissions();
  const canEditHistory = can('leads:history-edit');
  const canFollowup = can('leads:followup') || can('reminders:followup');
  const { id } = useParams();
  const navigate = useNavigate();

  const [lead, setLead] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingReminder, setEditingReminder] = useState(null);
  const [deleteReminderTarget, setDeleteReminderTarget] = useState(null);
  const [deletingReminder, setDeletingReminder] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newFollowup, setNewFollowup] = useState({
    type: 'Phone',
    date: moment().format('YYYY-MM-DD'),
    time: moment().format('HH:mm'),
    status: 'In Followup',
    nextFollowUpDate: '',
    remarks: ''
  });

  const token = localStorage.getItem('token');
  const API_URL = import.meta.env.VITE_API_BASE_URL;

  const fetchLeadData = async () => {
    try {
      setLoading(true);
      const [leadRes, remRes] = await Promise.all([
        axios.get(`${API_URL}/leads/${id}`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_URL}/leads/${id}/reminders`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      setLead(leadRes.data);
      setReminders(Array.isArray(remRes.data) ? remRes.data : []);
      setNewFollowup(prev => ({ ...prev, status: leadRes.data.status || 'In Followup' }));
    } catch (err) {
      console.error('Error fetching lead profile:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeadData();
  }, [id, token, API_URL]);

  const handleAddFollowup = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.post(`${API_URL}/leads/${id}/reminders`, newFollowup, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setShowAddForm(false);
      setNewFollowup({
        type: 'Phone',
        date: moment().format('YYYY-MM-DD'),
        time: moment().format('HH:mm'),
        status: newFollowup.status || lead?.status || 'In Followup',
        nextFollowUpDate: '',
        remarks: ''
      });
      await fetchLeadData();
    } catch (err) {
      console.error('Error adding follow-up:', err);
      alert('Failed to add follow-up');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReminder = (rem) => {
    setDeleteReminderTarget(rem);
  };

  const confirmDeleteReminder = async () => {
    if (!deleteReminderTarget) return;
    try {
      setDeletingReminder(true);
      await axios.delete(`${API_URL}/leads/reminders/${deleteReminderTarget._id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReminders(prev => prev.filter(r => r._id !== deleteReminderTarget._id));
      setDeleteReminderTarget(null);
    } catch (err) {
      console.error(err);
      alert('Failed to delete follow-up');
    } finally {
      setDeletingReminder(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.put(`${API_URL}/leads/reminders/${editingReminder._id}`, editingReminder, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReminders(reminders.map(r => r._id === editingReminder._id ? { ...res.data, createdBy: r.createdBy } : r));
      if (editingReminder.nextFollowUpDate) {
        setLead(prev => prev ? { ...prev, nextFollowUp: editingReminder.nextFollowUpDate } : prev);
      }
      setEditingReminder(null);
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) return <div style={{ padding: '24px' }}>Loading...</div>;
  if (!lead) return <div style={{ padding: '24px' }}>Lead not found</div>;

  const statusSelectOptions = STATUS_OPTIONS.map(opt => ({ label: opt, value: opt }));
  const stStyle = getStatusStyle(lead.status);
  const displayName = lead.fullName || lead.uniqueCode || lead.mobile;
  const displayReminders = reminders.length > 0
    ? reminders
    : (lead.initialRemark && lead.initialRemark.trim()
        ? [{
            _id: 'initial_' + lead._id,
            callNumber: 1,
            type: 'Phone',
            status: lead.status,
            date: lead.date || lead.createdAt,
            time: '',
            remarks: lead.initialRemark.trim(),
            createdBy: lead.createdBy || null,
            nextFollowUpDate: lead.nextFollowUp || null,
            isVirtual: true
          }]
        : []);
  const nextCallNumber = displayReminders.length + 1;

  return (
    <div className="lead-profile-page">
      <div className="profile-header">
        <button className="icon-btn back-btn" onClick={() => navigate(-1)}>
          <ChevronLeftIcon size={18} />
        </button>
        <div>
          <h1>Lead Profile</h1>
          <p>{lead.uniqueCode || `#${lead._id.substring(lead._id.length - 6)}`}{lead.leadNo !== undefined ? ` • No. ${lead.leadNo}` : ''}</p>
        </div>
      </div>

      <div className="profile-content">
        <div className="profile-sidebar">
          <div className="profile-card banner-card">
            <div className="banner-bg"></div>
            <div className="avatar-container">
              <div className="avatar">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
            </div>
            <h2>{displayName}</h2>
            <span className="status-badge" style={{ background: stStyle.bg, color: stStyle.color }}>
              {lead.status}
            </span>
            <div className="quick-actions">
              <a href={`tel:${lead.mobile}`} className="btn-quick-call">
                <PhoneIcon size={14} /> Call
              </a>
              <a
                href={`https://wa.me/${lead.mobile.toString().replace(/[^0-9]/g, '').length === 10 ? '91' + lead.mobile.toString().replace(/[^0-9]/g, '') : lead.mobile.toString().replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-quick-text"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                WhatsApp
              </a>
            </div>
          </div>

          <div className="profile-card info-card">
            <div className="info-header">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
              LEAD INFORMATION
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>NO. / UNIQUE CODE</label>
                <span>{lead.leadNo ?? '-'} / {lead.uniqueCode || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>DATE</label>
                <span>{moment(lead.date || lead.createdAt).format('DD/MM/YYYY')}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-icon"><PhoneIcon size={14} /></div>
              <div className="info-content">
                <label>MO. NO</label>
                <span>{lead.mobile}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>GENDER</label>
                <span>{lead.gender || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>AREA</label>
                <span>{lead.area || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>DISEASE</label>
                <span>{lead.disease || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-icon"><MailIcon size={14} /></div>
              <div className="info-content">
                <label>EMAIL</label>
                <span>{lead.email || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-content">
                <label>SOURCE</label>
                <span>{lead.source || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              <div className="info-icon"><UsersIcon size={14} /></div>
              <div className="info-content">
                <label>FOLLOW UP BY</label>
                <span>{lead.assignedTo?.name || lead.adminId?.name || '-'}</span>
              </div>
            </div>
            <div className="info-item">
              {(() => {
                const isOverdue = lead.nextFollowUp && lead.status !== 'Won' && lead.status !== 'Lost' && moment(lead.nextFollowUp).startOf('day').isBefore(moment().startOf('day'));
                const followColor = isOverdue ? '#dc2626' : '#ea580c';
                return (
                  <>
                    <div className="info-icon" style={{ color: followColor }}><CalendarIcon size={14} /></div>
                    <div className="info-content">
                      <label style={{ color: followColor }}>NEXT FOLLOW-UP</label>
                      <span style={{ color: followColor, fontWeight: isOverdue ? 700 : 500 }}>
                        {lead.nextFollowUp ? moment(lead.nextFollowUp).format('DD/MM/YYYY') : 'No Date'}
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        <div className="profile-main">
          <div className="profile-card history-card">
            <div className="history-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#0f172a', fontWeight: '600' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4f46e5" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                Follow-Up History ({displayReminders.length})
              </div>
              {canFollowup && (
                <button
                  type="button"
                  onClick={() => setShowAddForm(prev => !prev)}
                  style={{
                    background: 'var(--primary-color, #144b79)',
                    color: 'white',
                    border: 'none',
                    padding: '7px 14px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer'
                  }}
                >
                  {showAddForm ? 'Close Form' : `+ Add ${getOrdinal(nextCallNumber)} Follow-Up`}
                </button>
              )}
            </div>

            {showAddForm && canFollowup && (
              <form
                onSubmit={handleAddFollowup}
                style={{ padding: '20px 24px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>TYPE</label>
                    <CustomSelect
                      options={['Phone', 'WhatsApp', 'Meeting', 'Email'].map(t => ({ label: t, value: t }))}
                      value={newFollowup.type}
                      onChange={(val) => setNewFollowup({ ...newFollowup, type: val })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>DATE</label>
                    <CalendarPicker
                      selectedDate={newFollowup.date}
                      onChange={(val) => setNewFollowup({ ...newFollowup, date: val })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>TIME</label>
                    <CustomTimePicker
                      value={newFollowup.time}
                      onChange={(val) => setNewFollowup({ ...newFollowup, time: val })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>STATUS</label>
                    <CustomSelect
                      options={statusSelectOptions}
                      value={newFollowup.status}
                      onChange={(val) => setNewFollowup({ ...newFollowup, status: val })}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>NEXT FOLLOW-UP DATE</label>
                    <CalendarPicker
                      selectedDate={newFollowup.nextFollowUpDate}
                      onChange={(val) => setNewFollowup({ ...newFollowup, nextFollowUpDate: val })}
                      placeholder="Select Next Date"
                    />
                  </div>
                </div>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                    {getOrdinal(nextCallNumber).toUpperCase()} CALL REMARK
                  </label>
                  <textarea
                    required
                    rows="3"
                    value={newFollowup.remarks}
                    onChange={(e) => setNewFollowup({ ...newFollowup, remarks: e.target.value })}
                    placeholder={`Enter ${getOrdinal(nextCallNumber)} follow-up remark...`}
                    style={{ width: '100%', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '8px', boxSizing: 'border-box', fontFamily: 'inherit' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button variant="primary" type="submit" disabled={saving}>
                    {saving ? 'Saving...' : `Save ${getOrdinal(nextCallNumber)} Follow-Up`}
                  </Button>
                </div>
              </form>
            )}

            <div className="timeline-container">
              {displayReminders.length === 0 ? (
                <div style={{ padding: '20px', color: '#64748b' }}>
                  No follow-up history found.
                </div>
              ) : (
                displayReminders.map((rem, i) => {
                  const callNum = rem.callNumber || (displayReminders.length - i);
                  const rStyle = getStatusStyle(rem.status);
                  return (
                    <div key={rem._id} className="timeline-item">
                      <div className="timeline-dot"></div>
                      <div className="timeline-content">
                        <div className="timeline-meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <span style={{ background: '#0f172a', color: 'white', fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px' }}>
                              {getOrdinal(callNum)} CALL
                            </span>
                            <span className="timeline-type">{(rem.type || 'Phone').toUpperCase()}</span>
                            {rem.status && (
                              <span style={{ background: rStyle.bg, color: rStyle.color, fontSize: '10px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px' }}>
                                {rem.status}
                              </span>
                            )}
                            <span className="timeline-date">
                              {moment(rem.date).format('DD/MM/YYYY')}{rem.time ? ` - ${rem.time}` : ''}
                            </span>
                            <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '500' }}>By {rem.createdBy?.name || 'Admin'}</span>
                          </div>
                          {canEditHistory && !rem.isVirtual && (
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="icon-btn" style={{ color: '#64748b', padding: '4px' }} onClick={() => setEditingReminder(rem)}><EditIcon size={14} /></button>
                              <button className="icon-btn" style={{ color: '#ef4444', padding: '4px' }} onClick={() => handleDeleteReminder(rem)}><TrashIcon size={14} /></button>
                            </div>
                          )}
                        </div>
                        <div className="timeline-remarks">
                          {rem.remarks || 'No remarks added.'}
                        </div>
                        {rem.nextFollowUpDate && (
                          <div className="timeline-next-step">
                            <CalendarIcon size={12} />
                            Next step: {moment(rem.nextFollowUpDate).format('DD/MM/YYYY')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {editingReminder && (
          <div className="modal-overlay">
            <div className="modal-content" style={{ maxWidth: '500px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ color: '#0f172a', margin: 0, fontSize: '20px' }}>Edit Follow-Up</h2>
                <button className="icon-btn" onClick={() => setEditingReminder(null)}>✕</button>
              </div>
              <form onSubmit={handleEditSubmit}>
                <div className="form-group">
                  <label>Status</label>
                  <CustomSelect
                    options={statusSelectOptions}
                    value={editingReminder.status || ''}
                    onChange={(val) => setEditingReminder({ ...editingReminder, status: val })}
                  />
                </div>
                <div className="form-group">
                  <label>Remarks</label>
                  <textarea
                    value={editingReminder.remarks || ''}
                    onChange={(e) => setEditingReminder({ ...editingReminder, remarks: e.target.value })}
                    rows="3"
                    style={{ width: '100%', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                  />
                </div>
                <div className="form-group">
                  <label>Next Follow-Up Date</label>
                  <input
                    type="date"
                    value={editingReminder.nextFollowUpDate ? moment(editingReminder.nextFollowUpDate).format('YYYY-MM-DD') : ''}
                    onChange={(e) => setEditingReminder({ ...editingReminder, nextFollowUpDate: e.target.value })}
                    style={{ width: '100%', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
                  <button type="button" onClick={() => setEditingReminder(null)} style={{ padding: '8px 16px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>Cancel</button>
                  <button type="submit" style={{ padding: '8px 16px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>Update</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {deleteReminderTarget && (
          <div className="modal-overlay" onClick={() => !deletingReminder && setDeleteReminderTarget(null)}>
            <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px', width: '92%', textAlign: 'center', padding: '28px 24px 22px', borderRadius: '16px' }}>
              <div style={{ width: '54px', height: '54px', borderRadius: '50%', background: '#fee2e2', color: '#dc2626', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '14px' }}>
                <TrashIcon size={24} />
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '19px', fontWeight: 700, color: '#0f172a' }}>Delete Follow-Up?</h3>
              <p style={{ margin: '0 0 22px 0', fontSize: '13.5px', lineHeight: 1.5, color: '#64748b' }}>
                Are you sure you want to delete this follow-up entry? This action cannot be undone.
              </p>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                <button
                  type="button"
                  disabled={deletingReminder}
                  onClick={() => setDeleteReminderTarget(null)}
                  style={{ flex: 1, padding: '10px 16px', borderRadius: '9px', fontSize: '13.5px', fontWeight: 600, background: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0', cursor: deletingReminder ? 'not-allowed' : 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingReminder}
                  onClick={confirmDeleteReminder}
                  style={{ flex: 1, padding: '10px 16px', borderRadius: '9px', fontSize: '13.5px', fontWeight: 600, background: '#dc2626', color: '#fff', border: '1px solid #dc2626', cursor: deletingReminder ? 'not-allowed' : 'pointer', opacity: deletingReminder ? 0.65 : 1 }}
                >
                  {deletingReminder ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LeadProfile;
