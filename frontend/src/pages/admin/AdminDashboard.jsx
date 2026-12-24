/**
 * Admin dashboard shell: a sidebar (or top pills on mobile) to switch
 * between sections. The active section is kept in the URL (?tab=products).
 */
import { useSearchParams } from 'react-router-dom';
import AdminOverview from './AdminOverview';
import ManageProducts from './ManageProducts';
import ManageCategories from './ManageCategories';
import ManageOrders from './ManageOrders';
import ManageUsers from './ManageUsers';
import ManageEmails from './ManageEmails';

const SECTIONS = [
  { key: 'overview', label: 'Overview', icon: 'bi-speedometer2', component: AdminOverview },
  { key: 'products', label: 'Products', icon: 'bi-box-seam', component: ManageProducts },
  { key: 'categories', label: 'Categories', icon: 'bi-tags', component: ManageCategories },
  { key: 'orders', label: 'Orders', icon: 'bi-receipt', component: ManageOrders },
  { key: 'users', label: 'Users', icon: 'bi-people', component: ManageUsers },
  { key: 'emails', label: 'Emails', icon: 'bi-envelope', component: ManageEmails },
];

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const active = SECTIONS.find((s) => s.key === searchParams.get('tab')) || SECTIONS[0];
  const Section = active.component;

  return (
    <div className="container-fluid container-xl py-4 page-fade">
      <div className="row g-4">
        <aside className="col-lg-2">
          <h2 className="h6 text-uppercase text-muted mb-3 d-none d-lg-block" style={{ letterSpacing: '0.1em' }}>
            Admin panel
          </h2>
          <nav className="nav nav-pills flex-lg-column admin-sidebar flex-nowrap overflow-auto">
            {SECTIONS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={`nav-link text-start text-nowrap ${s.key === active.key ? 'active' : ''}`}
                onClick={() => setSearchParams(s.key === 'overview' ? {} : { tab: s.key })}
              >
                <i className={`bi ${s.icon}`} />
                {s.label}
              </button>
            ))}
          </nav>
        </aside>
        <section className="col-lg-10">
          <Section onNavigate={(tab) => setSearchParams({ tab })} />
        </section>
      </div>
    </div>
  );
}
