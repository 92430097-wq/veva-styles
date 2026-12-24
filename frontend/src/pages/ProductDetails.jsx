/** Product details: image, description, price, size selector, quantity and add to cart. */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { productsApi } from '../api/api';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import ProductImage from '../components/ProductImage';
import Loader from '../components/Loader';
import EmptyState from '../components/EmptyState';
import { formatPrice, parseSizes } from '../utils/format';

export default function ProductDetails() {
  const { id } = useParams();
  const { addItem, items } = useCart();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [size, setSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    setSize('');
    setQuantity(1);
    productsApi
      .get(id)
      .then((data) => setProduct(data.product))
      .catch((err) => setError(err.status === 404 ? 'not-found' : err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loader label="Loading product..." />;

  if (error === 'not-found' || !product) {
    return (
      <div className="container py-5">
        <EmptyState icon="bi-question-circle" title="Product not found" message={error !== 'not-found' ? error : 'This product may have been removed.'}>
          <Link to="/shop" className="btn btn-primary">Back to shop</Link>
        </EmptyState>
      </div>
    );
  }

  const sizes = parseSizes(product.sizes);
  // An archived product keeps its page (old links, past orders) but cannot be bought.
  const unavailable = Boolean(product.archived_at);
  const outOfStock = product.stock === 0 || unavailable;
  // How many of this product are already in the cart (all sizes)
  const inCart = items.filter((i) => i.productId === product.id).reduce((s, i) => s + i.quantity, 0);
  const maxQty = Math.max(0, product.stock - inCart);

  const handleAdd = () => {
    if (sizes.length > 0 && !size) {
      setSizeError(true);
      return;
    }
    if (quantity > maxQty) {
      toast.error(maxQty === 0 ? 'You already have all available stock in your cart.' : `Only ${maxQty} more can be added.`);
      return;
    }
    addItem(product, quantity, size);
    toast.success(`${product.name}${size ? ` (${size})` : ''} added to your cart.`);
  };

  return (
    <div className="container py-5 page-fade">
      <nav aria-label="breadcrumb">
        <ol className="breadcrumb">
          <li className="breadcrumb-item"><Link to="/">Home</Link></li>
          <li className="breadcrumb-item"><Link to="/shop">Shop</Link></li>
          {product.category_name && (
            <li className="breadcrumb-item">
              <Link to={`/shop?category=${product.category_id}`}>{product.category_name}</Link>
            </li>
          )}
          <li className="breadcrumb-item active" aria-current="page">{product.name}</li>
        </ol>
      </nav>

      <div className="row g-5">
        <div className="col-md-6">
          <div className="product-detail-img">
            <ProductImage src={product.image_url} alt={product.name} />
          </div>
        </div>

        <div className="col-md-6">
          {product.category_name && (
            <span className="badge bg-beige text-dark mb-2">{product.category_name}</span>
          )}
          <h1 className="mb-3">{product.name}</h1>
          <p className="fs-3 price mb-3">{formatPrice(product.price)}</p>

          {/* Stock status */}
          <p className="mb-4">
            {outOfStock ? (
              <span className="text-danger fw-semibold"><i className="bi bi-x-circle me-1" />{unavailable ? 'No longer available' : 'Out of stock'}</span>
            ) : product.stock <= 5 ? (
              <span className="text-accent fw-semibold"><i className="bi bi-exclamation-circle me-1" />Only {product.stock} left in stock</span>
            ) : (
              <span className="text-success fw-semibold"><i className="bi bi-check-circle me-1" />In stock</span>
            )}
          </p>

          <p className="text-muted mb-4" style={{ whiteSpace: 'pre-line' }}>{product.description}</p>

          {/* Size selector */}
          {sizes.length > 0 && (
            <div className="mb-4">
              <label className="form-label d-block">Size</label>
              <div className="d-flex flex-wrap gap-2" role="group" aria-label="Choose a size">
                {sizes.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`btn btn-size ${size === s ? 'active' : ''}`}
                    onClick={() => { setSize(s); setSizeError(false); }}
                    disabled={outOfStock}
                    aria-pressed={size === s}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {sizeError && <div className="text-danger small mt-2">Please select a size.</div>}
            </div>
          )}

          {/* Quantity + add to cart */}
          {!outOfStock && (
            <div className="d-flex flex-wrap gap-3 align-items-end mb-4">
              <div>
                <label className="form-label" htmlFor="qty">Quantity</label>
                <div className="input-group qty-input">
                  <button className="btn btn-outline-dark" type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
                    <i className="bi bi-dash" />
                  </button>
                  <input
                    id="qty"
                    type="number"
                    className="form-control"
                    min="1"
                    max={product.stock}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.min(product.stock, Number(e.target.value) || 1)))}
                  />
                  <button className="btn btn-outline-dark" type="button" onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))} aria-label="Increase quantity">
                    <i className="bi bi-plus" />
                  </button>
                </div>
              </div>
              <button type="button" className="btn btn-primary btn-lg flex-grow-1" onClick={handleAdd}>
                <i className="bi bi-bag-plus me-2" />Add to cart
              </button>
            </div>
          )}

          {inCart > 0 && (
            <div className="alert alert-info d-flex justify-content-between align-items-center">
              <span><i className="bi bi-bag-check me-2" />{inCart} in your cart</span>
              <Link to="/cart" className="btn btn-sm btn-primary">View cart</Link>
            </div>
          )}

          <ul className="list-unstyled small text-muted border-top pt-3 mt-4">
            <li className="mb-1"><i className="bi bi-truck me-2" />Free delivery on orders over $150</li>
            <li className="mb-1"><i className="bi bi-arrow-repeat me-2" />Free returns within 30 days</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
