export default function Notice({ type = 'info', children }) {
  if (!children) return null;
  const role = type === 'error' ? 'alert' : 'status';
  return (
    <div className={`notice notice-${type}`} role={role}>
      {children}
    </div>
  );
}
