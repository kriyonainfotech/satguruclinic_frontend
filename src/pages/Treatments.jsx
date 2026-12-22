import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Modal from '../components/Modal';
import CustomSelect from '../components/CustomSelect';
import { EditIcon, PlusIcon, TrashIcon } from '../components/Icons';
import usePermissions from '../permissions/usePermissions';
import './ServicesAndPackages.css';
import './Treatments.css';

const apiUrl = import.meta.env.VITE_API_BASE_URL;
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const errorMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function Treatments() {
    const { can } = usePermissions();
    const [treatments, setTreatments] = useState([]);
    const [medicines, setMedicines] = useState([]);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState('');
    const [formError, setFormError] = useState('');
    const [draft, setDraft] = useState(null);
    const [newMedicine, setNewMedicine] = useState(null);
    const [editingMedicine, setEditingMedicine] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let active = true;
        Promise.all([
            axios.get(`${apiUrl}/treatments`, auth()),
            axios.get(`${apiUrl}/medicines`, auth())
        ]).then(([treatmentResponse, medicineResponse]) => {
            if (!active) return;
            setTreatments(treatmentResponse.data);
            setMedicines(medicineResponse.data);
        }).catch(error => {
            if (active) setListError(errorMessage(error, 'Unable to load treatments and medicines'));
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, []);

    const openTreatment = (treatment) => {
        setFormError('');
        setNewMedicine(null);
        setEditingMedicine(null);
        setDraft(treatment || { name: '', medicines: [] });
    };

    const closeModal = () => {
        if (busy) return;
        setDraft(null);
        setNewMedicine(null);
        setEditingMedicine(null);
        setFormError('');
    };

    const selectMedicine = (medicine) => {
        setDraft(current => {
            if (current.medicines.some(item => item.medicine === medicine._id)) return current;
            return { ...current, medicines: [...current.medicines, { medicine: medicine._id, name: medicine.name }] };
        });
    };

    const addMedicine = async () => {
        if (!newMedicine?.trim() || busy) return;
        setBusy(true);
        setFormError('');
        try {
            const { data } = await axios.post(`${apiUrl}/medicines/quick`, { name: newMedicine.trim() }, auth());
            setMedicines(current => current.some(medicine => medicine._id === data._id) ? current : [...current, data]);
            selectMedicine(data);
            setNewMedicine(null);
        } catch (error) {
            setFormError(errorMessage(error, 'Unable to add medicine'));
        } finally {
            setBusy(false);
        }
    };

    const saveMedicineEdit = async () => {
        if (!editingMedicine || !editingMedicine.name.trim() || busy) return;
        setBusy(true);
        setFormError('');
        try {
            const { data } = await axios.put(
                `${apiUrl}/medicines/${editingMedicine.id}`,
                { name: editingMedicine.name.trim() },
                auth()
            );
            setMedicines(current => current.map(m => m._id === data._id ? data : m));
            setDraft(current => current ? {
                ...current,
                medicines: current.medicines.map(item =>
                    item.medicine === data._id ? { ...item, name: data.name } : item
                )
            } : current);
            setTreatments(current => current.map(treatment => ({
                ...treatment,
                medicines: treatment.medicines.map(item =>
                    item.medicine === data._id ? { ...item, name: data.name } : item
                )
            })));
            setEditingMedicine(null);
        } catch (error) {
            setFormError(errorMessage(error, 'Unable to update medicine'));
        } finally {
            setBusy(false);
        }
    };

    const saveTreatment = async (event) => {
        event.preventDefault();
        if (busy || newMedicine !== null || editingMedicine !== null || !draft.name.trim()) return;
        setBusy(true);
        setFormError('');
        const payload = { name: draft.name.trim(), medicineIds: draft.medicines.map(item => item.medicine) };
        try {
            const { data } = draft._id
                ? await axios.put(`${apiUrl}/treatments/${draft._id}`, payload, auth())
                : await axios.post(`${apiUrl}/treatments`, payload, auth());
            setTreatments(current => draft._id
                ? current.map(treatment => treatment._id === data._id ? data : treatment)
                : [data, ...current]);
            setDraft(null);
        } catch (error) {
            setFormError(errorMessage(error, 'Unable to save treatment'));
        } finally {
            setBusy(false);
        }
    };

    const deleteTreatment = async (id) => {
        if (busy || !window.confirm('Delete this treatment?')) return;
        setBusy(true);
        setListError('');
        try {
            await axios.delete(`${apiUrl}/treatments/${id}`, auth());
            setTreatments(current => current.filter(treatment => treatment._id !== id));
        } catch (error) {
            setListError(errorMessage(error, 'Unable to delete treatment'));
        } finally {
            setBusy(false);
        }
    };

    const medicineNames = new Map(medicines.map(medicine => [medicine._id, medicine.name]));
    const medicineName = item => medicineNames.get(item.medicine) || item.name;
    const options = medicines
        .filter(medicine => !draft?.medicines.some(item => item.medicine === medicine._id))
        .map(medicine => ({ value: medicine._id, label: medicine.name }))
        .sort((a, b) => a.label.localeCompare(b.label));

    return (
        <section className="task-page-container" aria-labelledby="treatment-heading">
            <div className="page-header">
                <h2 id="treatment-heading">Treatment</h2>
                <button type="button" className="sp-add-btn" onClick={() => openTreatment()} disabled={loading || busy}>
                    <PlusIcon size={16} /> Add Treatment
                </button>
            </div>
            {listError && <p role="alert">{listError}</p>}
            {loading && <p role="status">Loading treatments…</p>}
            {!loading && !listError && treatments.length === 0 && <p>No treatments added yet.</p>}
            <div className="sp-cards-grid">
                {treatments.map(treatment => (
                    <article className="sp-item-card" key={treatment._id}>
                        <h3 className="sp-card-name">{treatment.name}</h3>
                        <div className="sp-dosage-tags">
                            {treatment.medicines.map(item => (
                                <span key={item.medicine} className="sp-dosage-tag">{medicineName(item)}</span>
                            ))}
                        </div>
                        <div className="sp-card-footer">
                            {can('pharmacy-bills:edit') && (
                                <button type="button" className="sp-action-btn edit" aria-label={`Edit ${treatment.name}`}
                                    disabled={busy} onClick={() => openTreatment(treatment)}>
                                    <EditIcon size={14} />
                                </button>
                            )}
                            {can('pharmacy-bills:delete') && (
                                <button type="button" className="sp-action-btn delete" aria-label={`Delete ${treatment.name}`}
                                    disabled={busy} onClick={() => deleteTreatment(treatment._id)}>
                                    <TrashIcon size={14} />
                                </button>
                            )}
                        </div>
                    </article>
                ))}
            </div>
            {draft && (
                <Modal isOpen onClose={closeModal} title={draft._id ? 'Edit Treatment' : 'Add Treatment'}>
                    <form className="treatment-form" onSubmit={saveTreatment}>
                        <label htmlFor="treatment-name">Treatment Name</label>
                        <input id="treatment-name" className="holiday-input" value={draft.name} required disabled={busy}
                            onChange={event => setDraft({ ...draft, name: event.target.value })} />
                        <CustomSelect value="" options={options} placeholder="Select existing medicine" disabled={busy}
                            onChange={id => selectMedicine(medicines.find(medicine => medicine._id === id))} />
                        {draft.medicines.length > 0 && (
                            <ul className="treatment-medicines">
                                {draft.medicines.map(item => (
                                    <li key={item.medicine}>
                                        {editingMedicine?.id === item.medicine ? (
                                            <div className="treatment-medicine-edit">
                                                <input
                                                    type="text"
                                                    className="holiday-input"
                                                    aria-label={`Edit ${medicineName(item)}`}
                                                    value={editingMedicine.name}
                                                    disabled={busy}
                                                    autoFocus
                                                    onChange={event => setEditingMedicine({ ...editingMedicine, name: event.target.value })}
                                                    onKeyDown={event => {
                                                        if (event.key === 'Enter') {
                                                            event.preventDefault();
                                                            saveMedicineEdit();
                                                        } else if (event.key === 'Escape') {
                                                            event.preventDefault();
                                                            setEditingMedicine(null);
                                                            setFormError('');
                                                        }
                                                    }}
                                                />
                                                <div className="treatment-actions">
                                                    <button type="button" className="holiday-btn-cancel" disabled={busy}
                                                        onClick={() => { setEditingMedicine(null); setFormError(''); }}>
                                                        Cancel
                                                    </button>
                                                    <button type="button" className="holiday-btn-submit"
                                                        disabled={busy || !editingMedicine.name.trim()}
                                                        onClick={saveMedicineEdit}>
                                                        Save
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <span>{medicineName(item)}</span>
                                                <div className="treatment-medicine-actions">
                                                    {can('pharmacy-bills:medicine-edit') && medicineNames.has(item.medicine) && (
                                                        <button type="button" className="sp-action-btn edit" disabled={busy}
                                                            aria-label={`Edit ${medicineName(item)}`}
                                                            title="Edit Medicine"
                                                            onClick={() => {
                                                                setNewMedicine(null);
                                                                setFormError('');
                                                                setEditingMedicine({ id: item.medicine, name: medicineName(item) });
                                                            }}>
                                                            <EditIcon size={14} />
                                                        </button>
                                                    )}
                                                    <button type="button" className="sp-action-btn delete" disabled={busy}
                                                        aria-label={`Remove ${medicineName(item)}`}
                                                        title="Remove Medicine"
                                                        onClick={() => setDraft({ ...draft, medicines: draft.medicines.filter(m => m.medicine !== item.medicine) })}>
                                                        <TrashIcon size={14} />
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {can('pharmacy-bills:medicine-add') && (newMedicine === null ? (
                            <div>
                                <button type="button" className="holiday-btn-cancel" disabled={busy} onClick={() => { setEditingMedicine(null); setFormError(''); setNewMedicine(''); }}>
                                    <PlusIcon size={16} /> Add New Medicine
                                </button>
                            </div>
                        ) : (
                            <>
                                <label htmlFor="treatment-new-medicine">New Medicine Name</label>
                                <input id="treatment-new-medicine" className="holiday-input" value={newMedicine} disabled={busy}
                                    onChange={event => setNewMedicine(event.target.value)} />
                                <div className="treatment-actions">
                                    <button type="button" className="holiday-btn-cancel" disabled={busy} onClick={() => { setNewMedicine(null); setFormError(''); }}>
                                        Cancel
                                    </button>
                                    <button type="button" className="holiday-btn-submit" disabled={busy || !newMedicine.trim()} onClick={addMedicine}>
                                        Add to Medicines
                                    </button>
                                </div>
                            </>
                        ))}
                        {formError && <p role="alert">{formError}</p>}
                        <div className="treatment-actions">
                            <button type="button" className="holiday-btn-cancel" disabled={busy} onClick={closeModal}>Cancel</button>
                            <button type="submit" className="holiday-btn-submit" disabled={busy || !draft.name.trim() || newMedicine !== null || editingMedicine !== null}>
                                Save Treatment
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </section>
    );
}
