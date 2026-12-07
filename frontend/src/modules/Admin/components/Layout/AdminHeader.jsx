import { useState } from 'react';
import { FiMenu, FiBell, FiLogOut, FiSun, FiMoon } from 'react-icons/fi';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuthStore } from '../../store/adminStore';
import { ADMIN_LOGIN_ROUTE } from '../../config/adminRoutesConfig';
import { useNotificationStore } from '../../store/notificationStore';
import { useThemeStore } from '../../../../shared/store/themeStore';
import { useEffect } from 'react';
import toast from 'react-hot-toast';
import Button from '../Button';
import NotificationWindow from './NotificationWindow';
import logoImage from '../../../../assets/PLEwhite.png';

const AdminHeader = ({ onMenuClick }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAdminAuthStore();
  const { notifications, unreadCount, fetchNotifications } = useNotificationStore();
  const { theme, toggleTheme } = useThemeStore();
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000); // Poll every minute
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const handleLogout = () => {
    logout();
    toast.success('Logged out successfully');
    navigate(ADMIN_LOGIN_ROUTE);
  };

  const toggleNotifications = () => {
    setShowNotifications(!showNotifications);
  };

  // Get page name from pathname
  const getPageName = (pathname) => {
    const path = pathname.split('/').pop() || 'dashboard';
    const pageNames = {
      dashboard: 'Dashboard',
      products: 'Products',
      categories: 'Categories',
      brands: 'Brands',
      orders: 'Orders',
      customers: 'Customers',
      inventory: 'Inventory',
      campaigns: 'Campaigns',
      banners: 'Banners',
      reviews: 'Reviews',
      analytics: 'Analytics',
      content: 'Content',
      settings: 'Settings',
      more: 'More',
      'b2b-requests': 'Vendor Applications',
      'product-approvals': 'In-House Product Approval',
      'rfq-conversations': 'RFQ Conversations',
      raise: 'Raise RFQ',
      'internal-purchases': 'Internal Purchases',
      'sales-report': 'Seller Sales Report',
      new: 'New Request',
    };
    // A record id at the end of the URL (e.g. an RFQ) is not a page name.
    if (/^[0-9a-f]{24}$/i.test(path)) return 'Details';
    return pageNames[path] || path.charAt(0).toUpperCase() + path.slice(1);
  };

  const pageName = getPageName(location.pathname);

  return (
    <header
      className="bg-white dark:bg-[#121212] border-b border-gray-200 dark:border-white/10 fixed top-0 left-0 lg:left-64 right-0 z-30"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
      }}
    >
      <div className="flex items-center justify-between px-4 lg:px-6 py-4">
        {/* Left: Menu Button */}
        <div className="flex items-center gap-4">
          <Button
            onClick={onMenuClick}
            variant="icon"
            className="lg:hidden text-gray-700 dark:text-gray-200"
            icon={FiMenu}
          />

          {/* Page Heading - Desktop Only */}
          <div className="hidden lg:flex items-center gap-6">
            <img src={logoImage} alt="PLE Logo" className="h-10 w-auto object-contain" />
            <div>
              <h1 className="text-2xl font-bold text-gray-800 dark:text-white mb-1">{pageName}</h1>
              <p className="text-sm text-gray-600 dark:text-gray-300">Welcome back! Here's your business overview.</p>
            </div>
          </div>
        </div>

        {/* Right: Theme Toggle, Notifications & Logout */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Dark / Light Mode Toggle */}
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors border border-gray-200 dark:border-white/10 cursor-pointer shadow-2xs"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? (
              <FiSun className="w-5 h-5 text-amber-400" />
            ) : (
              <FiMoon className="w-5 h-5 text-gray-700" />
            )}
          </button>

          {/* Notifications */}
          <div className="relative">
            <Button
              data-notification-button
              onClick={toggleNotifications}
              variant="icon"
              className="text-gray-700 dark:text-gray-200"
              icon={FiBell}
            />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
            )}

            {/* Notification Window - positioned relative to this container */}
            <NotificationWindow
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              position="right"
            />
          </div>

          {/* Logout Button */}
          <Button
            onClick={handleLogout}
            variant="ghost"
            icon={FiLogOut}
            size="sm"
            className="text-gray-700 dark:text-gray-200 hover:bg-red-600 hover:text-white hover:border-red-600 border border-gray-300 dark:border-white/20"
          >
            Logout
          </Button>
        </div>
      </div>
    </header>
  );
};

export default AdminHeader;

