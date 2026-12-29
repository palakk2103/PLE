import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../../../shared/store/authStore';
import { useB2BAdminStore } from '../../B2BAdmin/store/b2bAdminStore';
import MobileLayout from '../components/Layout/MobileLayout';
import PageTransition from '../../../shared/components/PageTransition';
import RFQs from '../../B2BAdmin/pages/RFQs';

const RFQList = () => {
  const user = useAuthStore((state) => state.user);
  const isB2BSession = useB2BAdminStore((state) => state.isAuthenticated);
  const isB2BUser = isB2BSession || ['b2bAdmin', 'b2bEmployee'].includes(user?.role) || user?.isEmployee;
  // This is the business RFQ screen; a B2C customer's requests live on their own page.
  if (!isB2BUser) return <Navigate to="/consumer-rfqs" replace />;

  return (
    <MobileLayout>
      <PageTransition>
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <RFQs />
        </div>
      </PageTransition>
    </MobileLayout>
  );
};

export default RFQList;
