import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { EditIcon, TrashIcon, ClipboardListIcon, PlusIcon, XIcon } from '../components/Icons';
import usePermissions from '../permissions/usePermissions';
import CustomSelect from '../components/CustomSelect';
import CustomMultiSelect from '../components/CustomMultiSelect';
import './ChecklistTemplates.css';
import ChecklistProgress from './ChecklistProgress';
import { paperChecklistPresets } from './paperChecklistPresets';

const teamFrequencies = ['daily', 'weekly', 'monthly'];
const frequencyLabel = value => value[0].toUpperCase() + value.slice(1);

const newTeamDraft = (frequency, templates) => {
  const preset = paperChecklistPresets.find(entry => entry.frequency === frequency);
  if (!preset || templates.some(template => template.title === preset.title && template.frequency === frequency)) {
    return { title: '', items: [], newItemText: '' };
  }
  return { title: preset.title, items: [], newItemText: '' };
};

const ChecklistTemplates = () => {
  const API_URL = import.meta.env.VITE_API_BASE_URL;
  const { can } = usePermissions();
  const canPublish = JSON.parse(localStorage.getItem('user') || '{}').role !== 'team';
  const perm = (action) => can('checklist-templates:' + action);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState('tasks');
  const [editorType, setEditorType] = useState('tasks');
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const drafts = useRef({});
  const [showModal, setShowModal] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentId, setCurrentId] = useState(null);
  
  const [frequency, setFrequency] = useState('');
  const [audienceMode, setAudienceMode] = useState('all');
  const [audience, setAudience] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamError, setTeamError] = useState('');
  const [changingVisibility, setChangingVisibility] = useState(null);
  const [progressTemplate, setProgressTemplate] = useState(undefined);
  const [title, setTitle] = useState('');
  const [items, setItems] = useState([]);
  const [newItemText, setNewItemText] = useState('');
  const presetItems = editorType === 'team' ? paperChecklistPresets.find(preset => preset.frequency === frequency)?.items || [] : [];
  const selectedPresetItems = [...new Set(items.filter(item => presetItems.includes(item.text)).map(item => item.text))];
  const visibleTemplates = templates.filter(template => Boolean(template.frequency) === (section === 'team'));

  useEffect(() => {
    fetchTemplates();
  }, []);

  useEffect(() => {
    if (!showModal || editorType !== 'team' || !canPublish) return;
    const controller = new AbortController();
    setTeamError('');
    axios.get(API_URL + '/checklists/team-members', {
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
    }).then(({ data }) => setTeamMembers(data))
      .catch(error => {
        if (!controller.signal.aborted) setTeamError(error.response?.data?.message || 'Could not load team members.');
      });
    return () => controller.abort();
  }, [showModal, editorType, canPublish, API_URL]);

  const fetchTemplates = async () => {
    try {
      const res = await axios.get(`${API_URL}/checklists`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      if (Array.isArray(res.data)) {
        setTemplates(res.data);
      } else {
        setTemplates([]);
      }
      setLoading(false);
    } catch (err) {
      console.error(err);
      setLoading(false);
    }
  };

  const applyDraft = draft => {
    setTitle(draft.title);
    setItems(draft.items);
    setNewItemText(draft.newItemText);
    setAudienceMode(draft.audienceMode || 'all');
    setAudience(draft.audience || []);
  };

  const openAddModal = () => {
    const initialFrequency = section === 'team' ? 'daily' : '';
    drafts.current = {};
    setEditorType(section);
    setFrequency(initialFrequency);
    applyDraft(initialFrequency ? newTeamDraft(initialFrequency, templates) : { title: '', items: [], newItemText: '' });
    setIsEdit(false);
    setCurrentId(null);
    setShowModal(true);
  };

  const changeFrequency = value => {
    if (!isEdit) {
      drafts.current[frequency] = { title, items, newItemText, audienceMode, audience };
      applyDraft(drafts.current[value] || newTeamDraft(value, templates));
    }
    setFrequency(value);
  };

  const openEditModal = (template) => {
    setEditorType(template.frequency ? 'team' : 'tasks');
    setTitle(template.title);
    setFrequency(template.frequency || '');
    setAudienceMode(Array.isArray(template.audience) ? 'selected' : 'all');
    setAudience(template.audience || []);
    setItems(template.items || []);
    setNewItemText('');
    setIsEdit(true);
    setCurrentId(template._id);
    setShowModal(true);
  };

  const changePresetItems = values => {
    setItems(current => [
      ...current.filter(item => !presetItems.includes(item.text) || values.includes(item.text)),
      ...values.filter(text => !current.some(item => item.text === text)).map(text => ({ text })),
    ]);
  };

  const handleAddItem = () => {
    if (newItemText.trim()) {
      setItems([...items, { text: newItemText.trim() }]);
      setNewItemText('');
    }
  };

  const handleRemoveItem = (index) => {
    const newItems = [...items];
    newItems.splice(index, 1);
    setItems(newItems);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saveInFlight.current) return;
    if (!title.trim()) return alert('Template Title is required');
    if (editorType === 'team' && !teamFrequencies.includes(frequency)) return alert('Select a frequency.');
    if (editorType === 'team' && audienceMode === 'selected' && !audience.length) return alert('Select at least one team member.');
    if (items.length === 0) return alert('At least one item is required');

    saveInFlight.current = true;
    setSaving(true);
    try {
      const isTeamChecklist = editorType === 'team';
      const payload = {
        title: title.trim(),
        items,
        ...(canPublish ? { frequency: isTeamChecklist ? frequency : null } : {}),
        ...(isTeamChecklist && canPublish ? { audience: audienceMode === 'all' ? null : audience } : {}),
      };
      const config = {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      };

      if (isEdit) {
        await axios.put(`${API_URL}/checklists/${currentId}`, payload, config);
      } else {
        await axios.post(`${API_URL}/checklists`, payload, config);
      }
      
      setShowModal(false);
      fetchTemplates();
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Error saving checklist');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  const toggleTaskVisibility = async (template) => {
    setChangingVisibility(template._id);
    try {
      const { data } = await axios.patch(API_URL + '/checklists/' + template._id + '/task-visibility', {
        taskVisible: template.taskVisible === false,
      }, { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      setTemplates(current => current.map(entry => entry._id === template._id ? { ...entry, taskVisible: data.taskVisible } : entry));
    } catch (error) {
      alert(error.response?.data?.message || 'Could not update checklist visibility.');
    } finally {
      setChangingVisibility(null);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this template?')) {
      try {
        await axios.delete(`${API_URL}/checklists/${id}`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        });
        fetchTemplates();
      } catch (err) {
        console.error(err);
        alert('Error deleting template');
      }
    }
  };

  return (
    <div className="task-page-container checklist-page-container">
      <div className="page-header" style={{ marginBottom: '24px' }}>
        <div>
          <h2>Checklist Templates</h2>
          
        </div>
        {perm('create') && (
          <button onClick={openAddModal} className="crm-btn crm-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PlusIcon size={16} /> {section === 'team' ? 'Add Team Checklist' : 'Add Task Checklist'}
          </button>
        )}
      </div>

      {canPublish && (
        <div className="checklist-sections" role="group" aria-label="Checklist type">
          <button type="button" aria-pressed={section === 'tasks'} onClick={() => setSection('tasks')}>Task Checklists</button>
          <button type="button" aria-pressed={section === 'team'} onClick={() => setSection('team')}>Team Checklists</button>
          {section === 'team' && <button type="button" className="checklist-open-report" onClick={() => setProgressTemplate(null)}>Full Report</button>}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>Loading templates...</div>
      ) : (
        <div className="checklist-grid">
          {visibleTemplates.map(t => (
            <div key={t._id} className="checklist-card">
              <div className="checklist-card-header">
                <div className="checklist-card-title">
                  <div className="icon-wrapper">
                    <ClipboardListIcon size={18} />
                  </div>
                  <div className="checklist-template-details">
                    <h3>{t.title}</h3>
                    {t.frequency && <span className="created-date">{t.frequency[0].toUpperCase() + t.frequency.slice(1)} {'·'} Published to team</span>}
                    {t.frequency && <span className="created-date">{t.audience === null || t.audience === undefined
                      ? 'All eligible team members' : t.audience.length + ' selected team members'}</span>}
                    <span className="created-date">Created {new Date(t.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </div>
                </div>
                <div className="checklist-card-actions">
                  {perm('edit') && <button onClick={() => openEditModal(t)} title="Edit"><EditIcon size={15} /></button>}
                  {perm('delete') && <button onClick={() => handleDelete(t._id)} title="Delete"><TrashIcon size={15} /></button>}
                </div>
              </div>
              
              <div className="checklist-card-body">
                {t.frequency && (
                  <button type="button" className="crm-btn crm-btn-outline checklist-progress-button" onClick={() => setProgressTemplate(t)}>
                    View Progress
                  </button>
                )}
                {!t.frequency && perm('edit') && (
                  <div className="checklist-task-visibility">
                    <span>{t.taskVisible === false ? 'Hidden from task picker' : 'Visible in task picker'}</span>
                    <button type="button" disabled={changingVisibility !== null} onClick={() => toggleTaskVisibility(t)}>
                      {t.taskVisible === false ? 'Show' : 'Hide'}
                    </button>
                  </div>
                )}
                <div className="items-count">ITEMS ({t.items?.length || 0})</div>
                <ul className="checklist-items-preview">
                  {(t.items || []).slice(0, 3).map((item, idx) => (
                    <li key={idx}>
                      <span className="check-circle"></span>
                      <span className="item-text">{item.text}</span>
                    </li>
                  ))}
                  {(t.items?.length || 0) > 3 && (
                    <li className="more-items" onClick={perm('edit') ? () => openEditModal(t) : undefined} style={{ cursor: perm('edit') ? 'pointer' : 'default', color: '#0284c7' }}>+{t.items.length - 3} more item(s)</li>
                  )}
                </ul>
              </div>
            </div>
          ))}
          {visibleTemplates.length === 0 && (
            <div style={{ gridColumn: '1 / -1', padding: '60px 20px', textAlign: 'center', background: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              <ClipboardListIcon size={48} color="#cbd5e1" style={{ marginBottom: '12px' }} />
              <h3 style={{ fontSize: '16px', color: '#334155', marginBottom: '8px' }}>{section === 'team' ? 'No Team Checklists' : 'No Task Checklists'}</h3>
              <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '16px' }}>{section === 'team' ? 'Publish a checklist for team members to tick in Task Management.' : 'Create a checklist to attach when assigning a task.'}</p>
              {perm('create') && <button onClick={openAddModal} className="crm-btn crm-btn-primary">{section === 'team' ? 'Add Team Checklist' : 'Add Task Checklist'}</button>}
            </div>
          )}
        </div>
      )}

      {progressTemplate !== undefined && <ChecklistProgress template={progressTemplate} templates={templates} onClose={() => setProgressTemplate(undefined)} />}

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content checklist-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{isEdit ? 'Edit' : 'Add'} {editorType === 'team' ? 'Team Checklist' : 'Task Checklist'}</h3>
              <button className="modal-close" onClick={() => setShowModal(false)}>
                <XIcon size={18} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit}>
              <div className="modal-body" style={{ padding: '20px' }}>
                {editorType === 'team' && canPublish && (
                  <div className="form-group checklist-frequency">
                    <label htmlFor="checklist-frequency">Frequency</label>
                    <CustomSelect
                      id="checklist-frequency"
                      value={frequency}
                      onChange={changeFrequency}
                      options={teamFrequencies.map(value => ({ value, label: frequencyLabel(value) }))}
                      disabled={saving}
                    />
                  </div>
                )}
                {editorType === 'team' && canPublish && (
                  <div className="form-group checklist-frequency">
                    <label htmlFor="checklist-audience">Show to</label>
                    <CustomSelect
                      id="checklist-audience"
                      value={audienceMode}
                      onChange={setAudienceMode}
                      options={[
                        { value: 'all', label: 'All eligible team members' },
                        { value: 'selected', label: 'Selected team members' },
                      ]}
                      disabled={saving}
                    />
                    {audienceMode === 'selected' && (
                      <>
                        <label htmlFor="checklist-team-members">Team members</label>
                        <CustomMultiSelect
                          id="checklist-team-members"
                          options={teamMembers.map(member => ({
                            value: member._id,
                            label: member.category ? member.name + ' (' + member.category + ')' : member.name,
                          }))}
                          values={audience}
                          onChange={setAudience}
                          placeholder="Select team members"
                          disabled={saving}
                        />
                        {teamError && <p role="alert">{teamError}</p>}
                      </>
                    )}
                  </div>
                )}
                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: '600', color: '#334155' }}>Template Title</label>
                  <input 
                    type="text" 
                    value={title} 
                    onChange={e => setTitle(e.target.value)} 
                    placeholder="e.g. Traffic Ad Setup"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none' }}
                    autoFocus
                  />
                </div>
                
                <div className="form-group">
                  <div className="checklist-items-heading">
                    <label htmlFor="checklist-new-item">Checklist Items</label>
                    {editorType === 'team' && !isEdit && items.length > 0 && (
                      <button type="button" className="checklist-clear-items" onClick={() => setItems([])}>Clear items</button>
                    )}
                  </div>
                  {presetItems.length > 0 && (
                    <div className="checklist-preset-picker">
                      <label htmlFor="checklist-preset-items">Choose Items from Paper Checklist</label>
                      <CustomMultiSelect
                        id="checklist-preset-items"
                        options={presetItems.map(text => ({ value: text, label: text }))}
                        values={selectedPresetItems}
                        onChange={changePresetItems}
                        placeholder="Select checklist items"
                        searchPlaceholder="Search checklist items..."
                        disabled={saving}
                      />
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <input 
                      type="text" 
                      id="checklist-new-item"
                      value={newItemText} 
                      onChange={e => setNewItemText(e.target.value)} 
                      placeholder="Add a new item..."
                      style={{ flex: 1, padding: '10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', outline: 'none' }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddItem();
                        }
                      }}
                    />
                    <button type="button" onClick={handleAddItem} className="crm-btn crm-btn-primary" style={{ padding: '0 16px', borderRadius: '6px' }}>
                      Add
                    </button>
                  </div>
                  
                  <div className="items-list-container" style={{ background: '#f8fafc', borderRadius: '8px', padding: '12px', minHeight: '120px', maxHeight: '280px', overflowY: 'auto', border: '1px dashed #cbd5e1' }}>
                    {items.length === 0 ? (
                      <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '13.5px', marginTop: '30px' }}>No items added yet</div>
                    ) : (
                      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {items.map((item, idx) => (
                          <li key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', padding: '8px 12px', borderRadius: '6px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.02)', marginBottom: 0, borderLeft: '1px solid #e2e8f0' }}>
                            <span style={{ fontSize: '14px', color: '#334155', display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span className="check-circle"></span> {item.text}
                            </span>
                            <button type="button" onClick={() => handleRemoveItem(idx)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px', borderRadius: '4px' }}>
                              <XIcon size={14} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
              
              <div className="modal-footer" style={{ padding: '16px 20px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '10px', background: '#f8fafc', borderBottomLeftRadius: '12px', borderBottomRightRadius: '12px' }}>
                <button type="button" onClick={() => setShowModal(false)} className="crm-btn crm-btn-outline" style={{ background: '#fff', border: '1px solid #cbd5e1', color: '#475569' }}>Cancel</button>
                <button type="submit" className="crm-btn crm-btn-primary" disabled={saving}>{saving ? 'Saving...' : isEdit ? 'Save Changes' : editorType === 'team' ? 'Publish Checklist' : 'Create Checklist'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChecklistTemplates;






