import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { DownloadIcon, EditIcon, EyeIcon, PlusIcon, TagIcon, TrashIcon } from '../components/Icons';
import Modal from '../components/Modal';
import usePermissions from '../permissions/usePermissions';

const ideasUrl = import.meta.env.VITE_API_BASE_URL + '/dashboard/ideas';
const maxIdeaLength = 2000;
const ideaDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

export default function DashboardIdeas() {
  const token = localStorage.getItem('token');
  const { can } = usePermissions();
  const allowed = can('dashboard-ideas');
  const trigger = useRef(null);
  const savedIdeas = useRef(null);
  const [mode, setMode] = useState(null);
  const [saved, setSaved] = useState(false);
  const [text, setText] = useState('');
  const [ideas, setIdeas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState(null);
  const [changeError, setChangeError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    if (mode !== 'view' || !allowed) return;
    savedIdeas.current?.focus();
    const controller = new AbortController();
    axios.get(ideasUrl, {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal
    }).then(({ data }) => {
      if (!controller.signal.aborted) setIdeas(data);
    }).catch(error => {
      if (!controller.signal.aborted) {
        setLoadError(error.response?.data?.message || 'Could not load your ideas.');
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [allowed, mode, token]);

  const saveIdea = async (event) => {
    event.preventDefault();
    const idea = text.trim();
    if (!idea || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await axios.post(ideasUrl, { text: idea }, {
        headers: { Authorization: 'Bearer ' + token }
      });
      setText('');
      setSaved(true);
      dismissIdeas();
    } catch (error) {
      setSaveError(error.response?.data?.message || 'Could not save your idea. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const editIdea = idea => {
    setEditing({ id: idea._id, text: idea.text });
    setChangeError('');
  };

  const saveEdit = async event => {
    event.preventDefault();
    const nextText = editing.text.trim();
    if (!nextText || saving) return;
    setSaving(true);
    setChangeError('');
    try {
      const { data } = await axios.put(ideasUrl + '/' + editing.id, { text: nextText }, {
        headers: { Authorization: 'Bearer ' + token }
      });
      setIdeas(current => current.map(item => item._id === data._id ? { ...item, text: data.text } : item));
      setEditing(null);
    } catch (error) {
      setChangeError(error.response?.data?.message || 'Could not update the idea. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteIdea = async id => {
    if (saving || !window.confirm('Delete this idea?')) return;
    setSaving(true);
    setChangeError('');
    try {
      await axios.delete(ideasUrl + '/' + id, { headers: { Authorization: 'Bearer ' + token } });
      setIdeas(current => current.filter(item => item._id !== id));
      savedIdeas.current?.focus();
    } catch (error) {
      setChangeError(error.response?.data?.message || 'Could not delete the idea. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const openIdeas = (event, nextMode) => {
    trigger.current = event.currentTarget;
    setDownloadStatus('');
    setDownloadError('');
    if (nextMode === 'view') {
      setLoading(true);
      setIdeas([]);
      setLoadError('');
      setEditing(null);
      setChangeError('');
    } else {
      setSaved(false);
      setSaveError('');
    }
    setMode(nextMode);
  };

  const dismissIdeas = () => {
    setMode(null);
    trigger.current?.focus();
  };

  const closeIdeas = () => {
    if (!saving) dismissIdeas();
  };

  const downloadIdeas = async () => {
    if (downloading || saving) return;
    setDownloading(true);
    setSaved(false);
    setDownloadStatus('');
    setDownloadError('');
    try {
      const { data } = await axios.get(ideasUrl, {
        headers: { Authorization: 'Bearer ' + token }
      });
      if (!data.length) {
        setDownloadStatus('No ideas saved yet.');
        return;
      }
      const { buildIdeasPdf } = await import('../utils/dashboardIdeasPdf');
      buildIdeasPdf(data).save('Satguru-Clinic-Saved-Ideas.pdf');
    } catch (error) {
      setDownloadError(error.response?.data?.message || 'Could not download the ideas PDF. Try again.');
    } finally {
      setDownloading(false);
    }
  };

  if (!allowed) return null;

  return (
    <div className="dashboard-ideas">
      <div className="dashboard-ideas-actions" role="group" aria-label="Ideas">
        <button
          type="button"
          className="dashboard-ideas-trigger dashboard-ideas-add"
          onClick={event => openIdeas(event, 'add')}
          aria-haspopup="dialog"
        >
          <span className="dashboard-ideas-add-icon"><TagIcon size={15} aria-hidden="true" /></span>
          Add Idea
        </button>
        <button
          type="button"
          className="dashboard-ideas-trigger dashboard-ideas-view"
          onClick={event => openIdeas(event, 'view')}
          aria-label="View ideas"
          title="View ideas"
          aria-haspopup="dialog"
        >
          <EyeIcon size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="dashboard-ideas-trigger dashboard-ideas-download"
          onClick={downloadIdeas}
          disabled={downloading || saving}
          aria-busy={downloading}
          aria-label={downloading ? 'Preparing ideas PDF' : 'Download ideas PDF'}
          title="Download ideas PDF"
        >
          <DownloadIcon size={18} />
        </button>
      </div>
      {downloadError ? (
        <span className="dashboard-ideas-status dashboard-ideas-error" role="alert">{downloadError}</span>
      ) : (downloadStatus || saved) && (
        <span className="dashboard-ideas-status" role="status">{downloadStatus || 'Idea saved.'}</span>
      )}
      <Modal isOpen={mode !== null} onClose={closeIdeas} title={mode === 'add' ? 'Add Idea' : 'Saved Ideas'}>
        <div className="dashboard-ideas-content" onKeyDown={event => { if (event.key === 'Escape') closeIdeas(); }}>
          {mode === 'add' ? (
            <form className="dashboard-ideas-form" onSubmit={saveIdea}>
              <label htmlFor="dashboard-idea-text">New idea</label>
              <textarea
                id="dashboard-idea-text"
                value={text}
                onChange={event => setText(event.target.value)}
                placeholder="Write your idea..."
                rows={3}
                maxLength={maxIdeaLength}
                readOnly={saving}
                autoFocus
                required
              />
              {saveError && <p role="alert" className="dashboard-ideas-error">{saveError}</p>}
              <button type="submit" className="payments-btn-primary" disabled={saving || !text.trim()}>
                <PlusIcon size={16} aria-hidden="true" /> {saving ? 'Saving...' : 'Save Idea'}
              </button>
            </form>
          ) : (
            <div className="dashboard-ideas-saved" ref={savedIdeas} tabIndex={-1} aria-live="polite">
              {loading && <p role="status">Loading ideas...</p>}
              {loadError && <p role="alert" className="dashboard-ideas-error">{loadError}</p>}
              {changeError && <p role="alert" className="dashboard-ideas-error">{changeError}</p>}
              {!loading && !loadError && ideas.length === 0 && <p>No ideas saved yet.</p>}
              {ideas.length > 0 && (
                <ul className="dashboard-ideas-list">
                  {ideas.map(idea => (
                    <li key={idea._id} className="dashboard-idea-row">
                      {editing?.id === idea._id ? (
                        <form className="dashboard-ideas-form dashboard-idea-edit" onSubmit={saveEdit}>
                          <label htmlFor="dashboard-idea-edit-text">Edit idea</label>
                          <textarea
                            id="dashboard-idea-edit-text"
                            value={editing.text}
                            onChange={event => setEditing({ ...editing, text: event.target.value })}
                            rows={3}
                            maxLength={maxIdeaLength}
                            readOnly={saving}
                            autoFocus
                            required
                          />
                          <div className="dashboard-idea-controls">
                            <button type="button" className="dashboard-idea-cancel" disabled={saving} onClick={() => { setEditing(null); setChangeError(''); }}>Cancel</button>
                            <button type="submit" className="payments-btn-primary" disabled={saving || !editing.text.trim()}>
                              {saving ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="dashboard-idea-body">
                            <p>{idea.text}</p>
                            <div className="dashboard-ideas-meta">
                              {idea.authorName && <span>{idea.authorName}</span>}
                              <time dateTime={idea.createdAt}>{ideaDate.format(new Date(idea.createdAt))}</time>
                            </div>
                          </div>
                          <div className="dashboard-idea-controls">
                            <button type="button" className="dashboard-idea-icon" aria-label="Edit idea" title="Edit idea" disabled={saving || !!editing} onClick={() => editIdea(idea)}>
                              <EditIcon size={15} aria-hidden="true" />
                            </button>
                            <button type="button" className="dashboard-idea-icon dashboard-idea-delete" aria-label="Delete idea" title="Delete idea" disabled={saving || !!editing} onClick={() => deleteIdea(idea._id)}>
                              <TrashIcon size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
