import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { storeApi } from '../api/api';

/**
 * Contact details come from the server (STORE_ADDRESS, STORE_EMAIL, STORE_PHONE and the
 * STORE_*_URL social links), so the footer never shows an address or number
 * that does not exist. Anything not set is simply not shown.
 */
export default function Footer() {
  const [store, setStore] = useState(storeApi.cached);

  useEffect(() => {
    storeApi.load().then(setStore).catch(() => {}); // keep the cached copy if the API sleeps
  }, []);

  const socials = [
    ['instagram', 'Instagram', 'bi-instagram'],
    ['facebook', 'Facebook', 'bi-facebook'],
    ['tiktok', 'TikTok', 'bi-tiktok'],
  ].filter(([key]) => store?.[key]);

  return (
    <footer className="footer-veva pt-5 pb-3 mt-5">
      <div className="container">
        <div className="row g-4">
          <div className="col-md-5">
            <h4 className="brand font-heading"><i className="bi bi-gem me-2" />Veva Styles</h4>
            <p className="small mb-3">
              Timeless men's fashion with character. Quality shirts, tailored pants, jackets,
              shoes and accessories, selected for the modern gentleman.
            </p>
            {socials.length > 0 && (
              <div className="social">
                {socials.map(([key, label, icon]) => (
                  <a key={key} href={store[key]} aria-label={label} target="_blank" rel="noopener noreferrer">
                    <i className={`bi ${icon}`} />
                  </a>
                ))}
              </div>
            )}
          </div>
          <div className="col-6 col-md-3">
            <h5>Shop</h5>
            <ul className="list-unstyled small">
              <li className="mb-1"><Link to="/shop">All products</Link></li>
              <li className="mb-1"><Link to="/shop?sort=newest">New arrivals</Link></li>
              <li className="mb-1"><Link to="/cart">Cart</Link></li>
            </ul>
          </div>
          <div className="col-6 col-md-4">
            <h5>Contact</h5>
            <ul className="list-unstyled small">
              {store?.address && (
                <li className="mb-1"><i className="bi bi-geo-alt me-2" />{store.address}</li>
              )}
              {store?.email && (
                <li className="mb-1">
                  <i className="bi bi-envelope me-2" />
                  <a href={`mailto:${store.email}`}>{store.email}</a>
                </li>
              )}
              {store?.phone && (
                <li className="mb-1">
                  <i className="bi bi-telephone me-2" />
                  <a href={`tel:${store.phone.replace(/[^\d+]/g, '')}`}>{store.phone}</a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <hr />
        <p className="small text-center mb-0">
          &copy; {new Date().getFullYear()} Veva Styles. All rights reserved.
          <span className="mx-2">·</span><Link to="/privacy">Privacy policy</Link>
          <span className="mx-2">·</span><Link to="/terms">Terms of sale</Link>
        </p>
      </div>
    </footer>
  );
}
