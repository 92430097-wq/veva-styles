/**
 * Top navigation bar.
 * The mobile menu and the user dropdown are controlled with React state,
 * so Bootstrap's JavaScript bundle is not needed.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';

export default function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { count } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false); // mobile collapse
  const [userOpen, setUserOpen] = useState(false); // user dropdown
  const dropdownRef = useRef(null);

  // Close menus when the page changes.
  useEffect(() => {
    setMenuOpen(false);
    setUserOpen(false);
  }, [location.pathname]);

  // Close the dropdown when clicking anywhere else.
  useEffect(() => {
    const onClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const handleLogout = () => {
    logout();
    toast.info('You have been logged out.');
    navigate('/');
  };

  return (
    <nav className="navbar navbar-expand-lg navbar-veva sticky-top py-2">
      <div className="container">
        <Link className="navbar-brand" to="/">
          <i className="bi bi-gem me-2" />
          Veva Styles
        </Link>

        <div className="d-flex align-items-center gap-2 order-lg-last">
          {/* Cart icon with item count */}
          <NavLink to="/cart" className="nav-link position-relative px-2 fs-5" aria-label={`Cart, ${count} items`}>
            <i className="bi bi-bag" />
            {count > 0 && <span className="badge rounded-pill cart-badge">{count}</span>}
          </NavLink>

          {user ? (
            <div className="dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="btn btn-sm btn-outline-light dropdown-toggle"
                onClick={() => setUserOpen((o) => !o)}
                aria-expanded={userOpen}
              >
                <i className="bi bi-person-circle me-1" />
                <span className="d-none d-sm-inline">{user.name.split(' ')[0]}</span>
              </button>
              <ul className={`dropdown-menu dropdown-menu-end ${userOpen ? 'show' : ''}`}>
                <li className="px-3 py-2 small text-muted border-bottom">{user.email}</li>
                <li>
                  <Link className="dropdown-item" to="/dashboard">
                    <i className="bi bi-person me-2" />My account
                  </Link>
                </li>
                <li>
                  <Link className="dropdown-item" to="/dashboard?tab=orders">
                    <i className="bi bi-receipt me-2" />My orders
                  </Link>
                </li>
                {isAdmin && (
                  <li>
                    <Link className="dropdown-item" to="/admin">
                      <i className="bi bi-speedometer2 me-2" />Admin dashboard
                    </Link>
                  </li>
                )}
                <li><hr className="dropdown-divider" /></li>
                <li>
                  <button type="button" className="dropdown-item" onClick={handleLogout}>
                    <i className="bi bi-box-arrow-right me-2" />Log out
                  </button>
                </li>
              </ul>
            </div>
          ) : (
            <div className="d-none d-sm-flex gap-2">
              <Link to="/login" className="btn btn-sm btn-outline-light">Log in</Link>
              <Link to="/signup" className="btn btn-sm btn-accent">Sign up</Link>
            </div>
          )}

          <button
            className="navbar-toggler"
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label="Toggle navigation"
          >
            <span className="navbar-toggler-icon" />
          </button>
        </div>

        <div className={`collapse navbar-collapse ${menuOpen ? 'show' : ''}`}>
          <ul className="navbar-nav mx-auto">
            <li className="nav-item"><NavLink className="nav-link" to="/" end>Home</NavLink></li>
            <li className="nav-item"><NavLink className="nav-link" to="/shop">Shop</NavLink></li>
            {user && (
              <li className="nav-item"><NavLink className="nav-link" to="/dashboard">My Account</NavLink></li>
            )}
            {isAdmin && (
              <li className="nav-item">
                <NavLink className="nav-link" to="/admin">
                  <i className="bi bi-shield-lock me-1" />Admin
                </NavLink>
              </li>
            )}
            {!user && (
              <>
                <li className="nav-item d-sm-none"><NavLink className="nav-link" to="/login">Log in</NavLink></li>
                <li className="nav-item d-sm-none"><NavLink className="nav-link" to="/signup">Sign up</NavLink></li>
              </>
            )}
          </ul>
        </div>
      </div>
    </nav>
  );
}
