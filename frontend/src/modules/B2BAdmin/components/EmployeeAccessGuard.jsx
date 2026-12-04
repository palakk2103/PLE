import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { FiLock } from 'react-icons/fi';
import { useB2BAdminStore } from '../store/b2bAdminStore';
import { getMyB2BPermissions } from '../services/b2bAdminService';

/**
 * Page guard for the Enterprise panel.
 *  - adminOnly pages: employees are sent to their RFQ page.
 *  - permission pages: employees without that permission see a "no access" note.
 * Company admins always pass. The server enforces the same rules; this only keeps the UI honest.
 */
const EmployeeAccessGuard = ({ permission, adminOnly = false, children }) => {
  const adminProfile = useB2BAdminStore((s) => s.adminProfile);
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const [permissions, setPermissions] = useState(adminProfile?.b2bPermissions || null);
  const [checked, setChecked] = useState(!isEmployee || !permission);

  useEffect(() => {
    if (!isEmployee || !permission) return;
    let alive = true;
    getMyB2BPermissions()
      .then((res) => { if (alive) setPermissions(res.data?.permissions || null); })
      .catch(() => {})
      .finally(() => { if (alive) setChecked(true); });
    return () => { alive = false; };
  }, [isEmployee, permission]);

  if (!isEmployee) return children;
  if (adminOnly) return <Navigate to="/b2b-dashboard/rfqs" replace />;
  if (!permission) return children;
  if (!checked) return <p className="text-sm text-gray-500">Loading…</p>;
  if (permissions?.[permission] === false) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-8 text-center max-w-lg mx-auto mt-10">
        <FiLock className="mx-auto text-3xl text-gray-400" />
        <h2 className="mt-3 text-lg font-semibold text-gray-800">No access</h2>
        <p className="mt-1 text-sm text-gray-600">Your company admin has not given you access to this section. Ask them to enable it in your employee permissions.</p>
      </div>
    );
  }
  return children;
};

export default EmployeeAccessGuard;
