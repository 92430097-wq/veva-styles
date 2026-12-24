/**
 * "Active / Archived" switch used on the admin lists.
 * Nothing in the store is deleted: archived records live under "Archived"
 * and can be restored from there.
 */
export default function ArchiveToggle({ value, onChange }) {
  return (
    <div className="btn-group btn-group-sm" role="group" aria-label="Show active or archived">
      {[
        ['active', 'Active', 'bi-check2-circle'],
        ['archived', 'Archived', 'bi-archive'],
      ].map(([key, label, icon]) => (
        <button
          key={key}
          type="button"
          className={`btn ${value === key ? 'btn-primary' : 'btn-outline-dark'}`}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          <i className={`bi ${icon} me-1`} />
          {label}
        </button>
      ))}
    </div>
  );
}
