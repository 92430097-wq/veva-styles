import { Link } from 'react-router-dom';

export default function Footer() {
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
            <div className="social">
              <a href="#" aria-label="Instagram" onClick={(e) => e.preventDefault()}><i className="bi bi-instagram" /></a>
              <a href="#" aria-label="Facebook" onClick={(e) => e.preventDefault()}><i className="bi bi-facebook" /></a>
              <a href="#" aria-label="TikTok" onClick={(e) => e.preventDefault()}><i className="bi bi-tiktok" /></a>
            </div>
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
              <li className="mb-1"><i className="bi bi-geo-alt me-2" />Beirut, Lebanon</li>
              <li className="mb-1"><i className="bi bi-envelope me-2" />contact@vevastyles.com</li>
              <li className="mb-1"><i className="bi bi-telephone me-2" />+961 70 000 000</li>
            </ul>
          </div>
        </div>
        <hr />
        <p className="small text-center mb-0">
          &copy; {new Date().getFullYear()} Veva Styles. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
