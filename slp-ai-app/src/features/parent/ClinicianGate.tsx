import { Navigate, Outlet } from 'react-router-dom';
import { isParentUnlocked } from './parentAuth';

// The clinician area has its own entrance (not inside the parent area). It is
// the same adult gate: on a family device the clinician works with the parent.
export function ClinicianGate() {
  if (!isParentUnlocked()) return <Navigate to="/clinician/unlock" replace />;
  return <Outlet />;
}
