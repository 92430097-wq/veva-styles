/** Admin: list, search, add, edit, archive and restore products (add/edit in a modal form). Nothing is deleted. */
import { useCallback, useEffect, useState } from 'react';
import { categoriesApi, productsApi } from '../../api/api';
import { useToast } from '../../context/ToastContext';
import Loader from '../../components/Loader';
import EmptyState from '../../components/EmptyState';
import ProductImage from '../../components/ProductImage';
import Pagination from '../../components/Pagination';
import Modal, { ConfirmModal } from '../../components/Modal';
import ArchiveToggle from '../../components/ArchiveToggle';
import { formatPrice } from '../../utils/format';

const EMPTY_FORM = { name: '', description: '', price: '', stock: '', image_url: '', sizes: '', category_id: '' };

export default function ManageProducts() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modal form state
  const [editing, setEditing] = useState(null); // null = closed, {} = new, product = edit
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [formServerError, setFormServerError] = useState('');
  const [saving, setSaving] = useState(false);

  const [view, setView] = useState('active'); // 'active' | 'archived'
  const [toArchive, setToArchive] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    productsApi
      .list({ page, limit: 10, search, sort: 'newest', archived: view })
      .then((data) => {
        setProducts(data.products);
        setPagination(data.pagination);
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [page, search, view]);

  useEffect(load, [load]);
  useEffect(() => {
    categoriesApi.list().then((d) => setCategories(d.categories)).catch(() => {});
  }, []);

  // ---------- Modal helpers ----------
  const openNew = () => {
    setForm(EMPTY_FORM);
    setFormErrors({});
    setFormServerError('');
    setEditing({});
  };

  const openEdit = (product) => {
    setForm({
      name: product.name,
      description: product.description || '',
      price: String(product.price),
      stock: String(product.stock),
      image_url: product.image_url || '',
      sizes: product.sizes || '',
      category_id: product.category_id ? String(product.category_id) : '',
    });
    setFormErrors({});
    setFormServerError('');
    setEditing(product);
  };

  const closeModal = () => !saving && setEditing(null);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setFormErrors({ ...formErrors, [e.target.name]: '' });
  };

  const validate = () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Name is required.';
    if (form.price === '' || Number.isNaN(Number(form.price)) || Number(form.price) < 0) next.price = 'Price must be 0 or more.';
    if (form.stock === '' || !Number.isInteger(Number(form.stock)) || Number(form.stock) < 0) next.stock = 'Stock must be a whole number, 0 or more.';
    if (form.image_url && !/^https?:\/\/.+/i.test(form.image_url.trim())) next.image_url = 'Image URL must start with http:// or https://';
    setFormErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormServerError('');
    if (!validate()) return;

    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      stock: Number(form.stock),
      image_url: form.image_url.trim(),
      sizes: form.sizes.trim(),
      category_id: form.category_id ? Number(form.category_id) : null,
    };

    setSaving(true);
    try {
      if (editing.id) {
        await productsApi.update(editing.id, payload);
        toast.success('Product updated.');
      } else {
        await productsApi.create(payload);
        toast.success('Product created.');
      }
      setEditing(null);
      load();
    } catch (err) {
      setFormServerError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await productsApi.archive(toArchive.id);
      toast.success(`"${toArchive.name}" was archived.`);
      setToArchive(null);
      // Go back a page if we just archived the last item on this page.
      if (products.length === 1 && page > 1) setPage(page - 1);
      else load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (product) => {
    setRestoringId(product.id);
    try {
      const { message } = await productsApi.restore(product.id);
      toast.success(message || `"${product.name}" restored.`);
      if (products.length === 1 && page > 1) setPage(page - 1);
      else load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRestoringId(null);
    }
  };

  const changeView = (next) => {
    setView(next);
    setPage(1);
  };

  const field = (name, label, type = 'text', col = 'col-md-6', extra = {}) => (
    <div className={col}>
      <label className="form-label" htmlFor={`p-${name}`}>{label}</label>
      <input
        id={`p-${name}`}
        name={name}
        type={type}
        className={`form-control ${formErrors[name] ? 'is-invalid' : ''}`}
        value={form[name]}
        onChange={handleChange}
        {...extra}
      />
      <div className="invalid-feedback">{formErrors[name]}</div>
    </div>
  );

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h1 className="h3 section-title mb-0">Products</h1>
        <div className="d-flex flex-wrap gap-2">
          <ArchiveToggle value={view} onChange={changeView} />
          {view === 'active' && (
            <button type="button" className="btn btn-primary" onClick={openNew}>
              <i className="bi bi-plus-lg me-1" />Add product
            </button>
          )}
        </div>
      </div>

      <form
        className="input-group mb-3"
        style={{ maxWidth: 420 }}
        onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}
      >
        <span className="input-group-text"><i className="bi bi-search" /></span>
        <input className="form-control" placeholder="Search products..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        <button className="btn btn-outline-dark" type="submit">Search</button>
      </form>

      {error && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <Loader label="Loading products..." />
      ) : products.length === 0 ? (
        <EmptyState
          icon={view === 'archived' ? 'bi-archive' : 'bi-box-seam'}
          title={view === 'archived' ? 'No archived products' : 'No products found'}
          message={search ? 'Try another search.' : view === 'archived' ? '' : 'Add your first product.'}
        />
      ) : (
        <>
          <div className="card">
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead>
                  <tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Sizes</th><th className="text-end">Actions</th></tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <div className="table-thumb"><ProductImage src={p.image_url} alt={p.name} small /></div>
                          <span className="fw-semibold">{p.name}</span>
                        </div>
                      </td>
                      <td>{p.category_name || <span className="text-muted small">None</span>}</td>
                      <td>{formatPrice(p.price)}</td>
                      <td>
                        <span className={`badge ${p.stock === 0 ? 'bg-danger' : p.stock <= 5 ? 'bg-warning text-dark' : 'bg-success'}`}>{p.stock}</span>
                      </td>
                      <td className="small">{p.sizes || '-'}</td>
                      <td className="text-end text-nowrap">
                        <button type="button" className="btn btn-sm btn-outline-dark me-1" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`}>
                          <i className="bi bi-pencil" />
                        </button>
                        {view === 'active' ? (
                          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setToArchive(p)} aria-label={`Archive ${p.name}`} title="Archive">
                            <i className="bi bi-archive" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-success"
                            onClick={() => handleRestore(p)}
                            disabled={restoringId === p.id}
                            aria-label={`Restore ${p.name}`}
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
          <div className="small text-muted mt-2">{pagination.total} {view === 'archived' ? 'archived' : 'active'} products</div>
          <Pagination page={page} totalPages={pagination.totalPages} onChange={setPage} />
        </>
      )}

      {/* ---------- Add / edit modal ---------- */}
      <Modal
        show={editing !== null}
        title={editing?.id ? `Edit "${editing.name}"` : 'Add a new product'}
        onClose={closeModal}
        size="modal-lg"
        footer={
          <>
            <button type="button" className="btn btn-outline-dark" onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" form="product-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner-border spinner-border-sm me-2" />}
              {editing?.id ? 'Save changes' : 'Create product'}
            </button>
          </>
        }
      >
        {formServerError && <div className="alert alert-danger py-2">{formServerError}</div>}
        <form id="product-form" onSubmit={handleSave} noValidate>
          <div className="row g-3">
            {field('name', 'Name', 'text', 'col-12')}
            <div className="col-12">
              <label className="form-label" htmlFor="p-description">Description</label>
              <textarea id="p-description" name="description" rows="3" className="form-control" value={form.description} onChange={handleChange} />
            </div>
            {field('price', 'Price ($)', 'number', 'col-6 col-md-4', { min: 0, step: '0.01' })}
            {field('stock', 'Stock', 'number', 'col-6 col-md-4', { min: 0, step: 1 })}
            <div className="col-md-4">
              <label className="form-label" htmlFor="p-category">Category</label>
              <select id="p-category" name="category_id" className="form-select" value={form.category_id} onChange={handleChange}>
                <option value="">No category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            {field('sizes', 'Sizes (comma separated)', 'text', 'col-md-6', { placeholder: 'S,M,L,XL or 40,41,42' })}
            {field('image_url', 'Image URL', 'url', 'col-md-6', { placeholder: 'https://...' })}
            {form.image_url && (
              <div className="col-12">
                <div className="table-thumb" style={{ width: 96, height: 120 }}>
                  <ProductImage key={form.image_url} src={form.image_url} alt="Preview" small />
                </div>
                <small className="text-muted">Preview</small>
              </div>
            )}
          </div>
        </form>
      </Modal>

      <ConfirmModal
        show={Boolean(toArchive)}
        title="Archive product"
        message={toArchive && `Archive "${toArchive.name}"? It will be hidden from the store. Past orders keep their details, and you can restore it any time from the Archived list.`}
        confirmLabel="Archive"
        busy={archiving}
        onConfirm={handleArchive}
        onClose={() => !archiving && setToArchive(null)}
      />
    </>
  );
}
