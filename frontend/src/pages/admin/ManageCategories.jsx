/** Admin: list, add, edit, archive and restore categories. Nothing is deleted. */
import { useCallback, useEffect, useState } from 'react';
import { categoriesApi } from '../../api/api';
import { useToast } from '../../context/ToastContext';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import Modal, { ConfirmModal } from '../../components/Modal';
import ArchiveToggle from '../../components/ArchiveToggle';

export default function ManageCategories() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null); // null = closed, {} = new
  const [form, setForm] = useState({ name: '', description: '' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [view, setView] = useState('active'); // 'active' | 'archived'
  const [toArchive, setToArchive] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    categoriesApi
      .list({ archived: view })
      .then((d) => { setCategories(d.categories); setError(''); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [view]);

  useEffect(load, [load]);

  const openForm = (category = {}) => {
    setForm({ name: category.name || '', description: category.description || '' });
    setFormError('');
    setEditing(category);
  };
  const closeForm = () => !saving && setEditing(null);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Category name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = { name: form.name.trim(), description: form.description.trim() };
      if (editing.id) await categoriesApi.update(editing.id, payload);
      else await categoriesApi.create(payload);
      toast.success(editing.id ? 'Category updated.' : 'Category created.');
      setEditing(null);
      load();
    } catch (err) {
      setFormError(err.message); // e.g. 409 "A category with this name already exists."
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await categoriesApi.archive(toArchive.id);
      toast.success(`Category "${toArchive.name}" archived.`);
      setToArchive(null);
      load();
    } catch (err) {
      toast.error(err.message); // e.g. "This category still has 3 products..."
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (category) => {
    setRestoringId(category.id);
    try {
      await categoriesApi.restore(category.id);
      toast.success(`Category "${category.name}" restored.`);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h1 className="h3 section-title mb-0">Categories</h1>
        <div className="d-flex flex-wrap gap-2">
          <ArchiveToggle value={view} onChange={setView} />
          {view === 'active' && (
            <button type="button" className="btn btn-primary" onClick={() => openForm()}>
              <i className="bi bi-plus-lg me-1" />Add category
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <Loader label="Loading categories..." />
      ) : categories.length === 0 ? (
        view === 'archived'
          ? <EmptyState icon="bi-archive" title="No archived categories" />
          : <EmptyState icon="bi-tags" title="No categories yet" message="Create a category to organise your products." />
      ) : (
        <div className="card">
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead>
                <tr><th>Name</th><th>Description</th><th>Products</th><th className="text-end">Actions</th></tr>
              </thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="fw-semibold">{c.name}</td>
                    <td className="small text-muted">{c.description || '-'}</td>
                    <td><span className="badge bg-secondary">{c.product_count}</span></td>
                    <td className="text-end text-nowrap">
                      <button type="button" className="btn btn-sm btn-outline-dark me-1" onClick={() => openForm(c)} aria-label={`Edit ${c.name}`}>
                        <i className="bi bi-pencil" />
                      </button>
                      {view === 'active' ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => setToArchive(c)}
                          disabled={c.product_count > 0}
                          aria-label={`Archive ${c.name}`}
                          title={c.product_count > 0 ? 'Move its products to another category first' : 'Archive'}
                        >
                          <i className="bi bi-archive" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-success"
                          onClick={() => handleRestore(c)}
                          disabled={restoringId === c.id}
                          aria-label={`Restore ${c.name}`}
                        >
                          <i className="bi bi-arrow-counterclockwise me-1" />Restore
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        show={editing !== null}
        title={editing?.id ? 'Edit category' : 'Add category'}
        onClose={closeForm}
        footer={
          <>
            <button type="button" className="btn btn-outline-dark" onClick={closeForm} disabled={saving}>Cancel</button>
            <button type="submit" form="category-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner-border spinner-border-sm me-2" />}Save
            </button>
          </>
        }
      >
        {formError && <div className="alert alert-danger py-2">{formError}</div>}
        <form id="category-form" onSubmit={handleSave} noValidate>
          <div className="mb-3">
            <label className="form-label" htmlFor="c-name">Name</label>
            <input id="c-name" className="form-control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="form-label" htmlFor="c-desc">Description</label>
            <textarea id="c-desc" rows="3" className="form-control" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        show={Boolean(toArchive)}
        title="Archive category"
        message={toArchive && `Archive "${toArchive.name}"? It will be hidden from the store. You can restore it any time from the Archived list.`}
        confirmLabel="Archive"
        busy={archiving}
        onConfirm={handleArchive}
        onClose={() => !archiving && setToArchive(null)}
      />
    </>
  );
}
