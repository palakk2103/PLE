import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { Navigate } from '../../../router';
import { Text } from '../../../kit/Text';
import { Spinner } from '../../../kit/Spinner';
import { useB2BAdminStore } from '../store/b2bAdminStore';
import { getMyB2BPermissions } from '../services/b2bAdminService';

/**
 * Page guard for the Enterprise panel (web: B2BAdmin/components/EmployeeAccessGuard).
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
    if (!isEmployee || !permission) return undefined;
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
  if (!checked) {
    return <View className="flex-1 items-center justify-center"><Spinner size={24} color="#AE020B" /></View>;
  }
  if (permissions?.[permission] === false) {
    return (
      <View className="flex-1 bg-gray-50 px-5 pt-16">
        <View className="bg-white rounded-xl border border-gray-100 p-8 items-center">
          <Lock size={30} color="#9CA3AF" />
          <Text className="mt-3 text-lg font-semibold text-gray-800">No access</Text>
          <Text className="mt-1 text-sm text-gray-600 text-center">
            Your company admin has not given you access to this section. Ask them to enable it in your employee permissions.
          </Text>
        </View>
      </View>
    );
  }
  return children;
};

export default EmployeeAccessGuard;
