/**
 * Shared layout for /privacy and /terms, plus <ToConfirm>, a visible marker
 * for statements the shop owner still has to confirm. Contact details come
 * from the server (STORE_EMAIL, STORE_ADDRESS), like the footer.
 */
import { useEffect, useState } from 'react';
import { storeApi } from '../api/api';

export const useStore = () => {
  const [store, setStore] = useState(storeApi.cached);
  useEffect(() => {
    storeApi.load().then(setStore).catch(() => {});
  }, []);
  return store || {};
};

/** Store email as a link, or a neutral text while it is loading. */
export const StoreEmail = ({ store }) =>
  store.email ? <a href={`mailto:${store.email}`}>{store.email}</a> : <span>the store's email address (see the footer)</span>;

/** Highlighted note: the shop owner must confirm or complete this. */
export const ToConfirm = ({ children }) => (
  <span className="legal-confirm" title="To be confirmed by the shop owner">
    <i className="bi bi-pencil-square me-1" aria-hidden="true" />
    <strong>To confirm by the shop owner:</strong> {children}
  </span>
);

export default function LegalPage({ title, updated, children }) {
  return (
    <div className="container py-5 page-fade">
      <article className="legal-page mx-auto">
        <h1 className="section-title mb-1">{title}</h1>
        <p className="text-muted small mb-4">Last updated: {updated}</p>
        {children}
      </article>
    </div>
  );
}
