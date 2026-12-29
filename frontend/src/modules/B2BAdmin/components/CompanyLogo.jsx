import React, { useEffect, useState } from 'react';
import { FiBriefcase } from 'react-icons/fi';
import { useB2BAdminStore } from '../store/b2bAdminStore';

/**
 * The company's one canonical logo (uploaded once in Company Profile), with the company
 * initials/icon as a fallback. Use this wherever company branding appears.
 */
const CompanyLogo = ({ size = 40, className = '', rounded = 'rounded-xl', fallbackClassName = '' }) => {
  const companyProfile = useB2BAdminStore((s) => s.companyProfile);
  const loadCompanyBranding = useB2BAdminStore((s) => s.loadCompanyBranding);
  const [broken, setBroken] = useState(false);
  const url = companyProfile?.companyLogo?.url;

  useEffect(() => {
    if (!companyProfile) loadCompanyBranding();
  }, [companyProfile, loadCompanyBranding]);

  useEffect(() => { setBroken(false); }, [url]);

  const style = { width: size, height: size };
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={`${companyProfile?.companyName || 'Company'} logo`}
        style={style}
        onError={() => setBroken(true)}
        className={`object-contain bg-white border border-gray-100 flex-shrink-0 ${rounded} ${className}`}
      />
    );
  }
  return (
    <div
      style={style}
      className={`bg-gradient-to-br from-[#D71920] to-[#B51218] flex items-center justify-center flex-shrink-0 text-white ${rounded} ${className} ${fallbackClassName}`}
      aria-label="Company logo placeholder"
    >
      <FiBriefcase style={{ fontSize: Math.round(size * 0.45) }} />
    </div>
  );
};

export default CompanyLogo;
