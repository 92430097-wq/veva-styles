/** Home page: hero banner, feature strip, featured categories and new arrivals. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { categoriesApi, productsApi } from '../api/api';
import ProductCard from '../components/ProductCard';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import { categoryIcon } from '../utils/format';

export default function Home() {
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError('');
    Promise.all([categoriesApi.list(), productsApi.list({ sort: 'newest', limit: 8 })])
      .then(([catData, productData]) => {
        setCategories(catData.categories);
        setProducts(productData.products);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  return (
    <div className="page-fade">
      {/* ---------- Hero ---------- */}
      <section className="hero">
        <div className="container py-5">
          <div className="row">
            <div className="col-lg-7">
              <p className="eyebrow mb-3">New season collection</p>
              <h1 className="mb-4">Dress with quiet confidence.</h1>
              <p className="lead mb-4">
                Tailored shirts, rich leather and timeless layers in earthy tones,
                curated for the modern gentleman.
              </p>
              <div className="d-flex gap-3 flex-wrap justify-content-center justify-content-md-start">
                <Link to="/shop" className="btn btn-accent btn-lg px-4">
                  Shop now <i className="bi bi-arrow-right ms-1" />
                </Link>
                <a href="#new-arrivals" className="btn btn-outline-light btn-lg px-4"
                   onClick={(e) => { e.preventDefault(); document.getElementById('new-arrivals')?.scrollIntoView({ behavior: 'smooth' }); }}>
                  New arrivals
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Feature strip ---------- */}
      <section className="feature-strip py-3">
        <div className="container">
          <div className="row text-center g-3 small">
            <div className="col-6 col-md-3"><i className="bi bi-truck d-block mb-1" />Free delivery over $150</div>
            <div className="col-6 col-md-3"><i className="bi bi-arrow-repeat d-block mb-1" />30-day returns</div>
            <div className="col-6 col-md-3"><i className="bi bi-shield-check d-block mb-1" />Secure checkout</div>
            <div className="col-6 col-md-3"><i className="bi bi-award d-block mb-1" />Premium quality</div>
          </div>
        </div>
      </section>

      <div className="container py-5">
        {loading && <Loader label="Loading the store..." />}
        {error && (
          <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2">
            <span><i className="bi bi-exclamation-triangle me-2" />{error}</span>
            <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            {/* ---------- Categories ---------- */}
            <section className="mb-5">
              <h2 className="section-title">Shop by category</h2>
              <div className="row g-3">
                {categories.map((cat) => (
                  <div key={cat.id} className="col-6 col-md-4 col-lg">
                    <Link to={`/shop?category=${cat.id}`} className="category-tile">
                      <i className={`bi ${categoryIcon(cat.name)}`} />
                      <span className="fw-semibold">{cat.name}</span>
                      <small className="opacity-75">{cat.product_count} items</small>
                    </Link>
                  </div>
                ))}
              </div>
            </section>

            {/* ---------- New arrivals ---------- */}
            <section id="new-arrivals" className="mb-5">
              <div className="d-flex justify-content-between align-items-end mb-1">
                <h2 className="section-title">New arrivals</h2>
                <Link to="/shop" className="mb-4 text-decoration-none fw-semibold">
                  View all <i className="bi bi-arrow-right" />
                </Link>
              </div>
              {products.length === 0 ? (
                <EmptyState icon="bi-bag" title="No products yet" message="Check back soon for new arrivals." />
              ) : (
                <div className="row g-4">
                  {products.map((product) => (
                    <div key={product.id} className="col-6 col-md-4 col-lg-3">
                      <ProductCard product={product} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ---------- Promo banner ---------- */}
            <section className="promo-banner p-4 p-md-5 text-center">
              <h2 className="mb-2">Join the Veva Styles club</h2>
              <p className="mb-4">Create an account to track your orders and check out faster.</p>
              <Link to="/signup" className="btn btn-accent px-4">Create an account</Link>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
