/**
 * Shop page: product grid with search, category filter, sorting and pagination.
 * The filters are kept in the URL (?search=&category=&sort=&page=) so a
 * filtered view can be bookmarked or shared, and the back button works.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { categoriesApi, productsApi } from '../api/api';
import ProductCard from '../components/ProductCard';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import Pagination from '../components/Pagination';

const PAGE_SIZE = 9;

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') || '';
  const category = searchParams.get('category') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page')) || 1;

  const [searchInput, setSearchInput] = useState(search);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  /** Update one or more URL parameters; any filter change goes back to page 1. */
  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (!('page' in changes)) next.delete('page');
    setSearchParams(next);
  };

  // Categories for the filter (loaded once)
  useEffect(() => {
    categoriesApi.list().then((data) => setCategories(data.categories)).catch(() => {});
  }, []);

  // Keep the search box in sync when the URL changes (e.g. back button)
  useEffect(() => setSearchInput(search), [search]);

  // Load products whenever a filter changes (or "Try again" is pressed)
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    setLoading(true);
    setError('');
    productsApi
      .list({ search, category, sort, page, limit: PAGE_SIZE })
      .then((data) => {
        setProducts(data.products);
        setPagination(data.pagination);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [search, category, sort, page, reloadKey]);

  const handleSearch = (e) => {
    e.preventDefault();
    updateParams({ search: searchInput.trim() });
  };

  const activeCategory = categories.find((c) => String(c.id) === category);

  return (
    <div className="container py-5 page-fade">
      <div className="mb-4">
        <h1 className="section-title">{activeCategory ? activeCategory.name : 'Shop all'}</h1>
        <p className="text-muted mb-0">
          {activeCategory?.description || 'Explore our full collection of men’s fashion.'}
        </p>
      </div>

      {/* ---------- Filters ---------- */}
      <div className="card card-beige mb-4">
        <div className="card-body">
          <div className="row g-2 align-items-center">
            <div className="col-md-5">
              <form onSubmit={handleSearch} className="input-group" role="search">
                <span className="input-group-text"><i className="bi bi-search" /></span>
                <input
                  type="search"
                  className="form-control"
                  placeholder="Search products..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  aria-label="Search products"
                />
                <button className="btn btn-primary" type="submit">Search</button>
              </form>
            </div>
            <div className="col-6 col-md-4">
              <select
                className="form-select"
                value={category}
                onChange={(e) => updateParams({ category: e.target.value })}
                aria-label="Filter by category"
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select"
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
                aria-label="Sort products"
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="name">Name A-Z</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* ---------- Results ---------- */}
      {!loading && !error && (
        <div className="d-flex justify-content-between align-items-center mb-3 small text-muted">
          <span>
            {pagination.total} product{pagination.total === 1 ? '' : 's'}
            {search && <> for &ldquo;<strong>{search}</strong>&rdquo;</>}
          </span>
          {(search || category) && (
            <button type="button" className="btn btn-sm btn-link" onClick={() => setSearchParams({})}>
              <i className="bi bi-x-circle me-1" />Clear filters
            </button>
          )}
        </div>
      )}

      {loading && <Loader label="Loading products..." />}
      {error && (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2">
          <span><i className="bi bi-exclamation-triangle me-2" />{error}</span>
          <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && products.length === 0 && (
        <EmptyState icon="bi-search" title="No products found" message="Try a different search or category.">
          <button type="button" className="btn btn-primary" onClick={() => setSearchParams({})}>Show all products</button>
        </EmptyState>
      )}

      {!loading && !error && products.length > 0 && (
        <>
          <div className="row g-4">
            {products.map((product) => (
              <div key={product.id} className="col-6 col-md-4">
                <ProductCard product={product} />
              </div>
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={pagination.totalPages}
            onChange={(p) => {
              updateParams({ page: String(p) });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </>
      )}
    </div>
  );
}
