/**
 * App entry point.
 * BrowserRouter gives clean URLs (/shop, /product/12). The Render Static Site
 * rewrites every unknown path to /index.html (see render.yaml), so refreshing
 * an inner page works.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './styles/theme.css'; // must come after Bootstrap so our overrides win

import App from './App';
import { wakeServer } from './api/api';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';

// Start waking the free API server while the page loads.
wakeServer();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <App />
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>
);
