import { Link, useNavigate, useLocation } from "react-router-dom";
import { useCartStore, useUIStore } from "../../../../shared/store/useStore";
import { useWishlistStore } from "../../../../shared/store/wishlistStore";
import { useAuthStore } from "../../../../shared/store/authStore";
import { useB2bStore } from "../../../../shared/store/b2bStore";
import appLogoBlack from "../../../../assets/PLELOGOBLACK-removebg-preview (1).png";
import appLogoWhite from "../../../../assets/PLEwhite-removebg-preview (3).png";

import SearchBar from "../../../../shared/components/SearchBar";
import { FiHeart, FiShoppingBag, FiUser, FiLogOut, FiGrid, FiBell, FiSun, FiMoon, FiMenu, FiFileText, FiSearch } from "react-icons/fi";
import Sidebar from '../../../../shared/components/Sidebar';
import { HiOutlineUserCircle } from "react-icons/hi";
import { useState, useRef, useEffect, useCallback } from "react";
// isSidebarOpen state moved inside component
import { motion, AnimatePresence } from "framer-motion";
import { useUserNotificationStore } from "../../store/userNotificationStore";
import { useThemeStore } from "../../../../shared/store/themeStore"; // needed for conditional logo
import api from "../../../../shared/utils/api";

import { useCampaignStore } from "../../../../shared/store/campaignStore";

import { performUserLogout } from "../../../../shared/utils/userLogout";
import { rememberCurrentPage } from '../../../../shared/utils/postLoginAction';

const DesktopHeader = () => {
    const { theme, toggleTheme } = useThemeStore();
    const isBusiness = useB2bStore((state) => state.userRole === 'business_buyer');
    
    const appLogo = {
        src: (theme === "dark" ? appLogoBlack : appLogoWhite),
        alt: "PLE Logo",
    };
    const navigate = useNavigate();
    const location = useLocation();
    const isMarketplaceTab = location.pathname === '/home' && new URLSearchParams(location.search).get('tab') === 'marketplace';
    const { user, isAuthenticated, logout } = useAuthStore();
    const itemCount = useCartStore((state) => state.getItemCount());
    const wishlistCount = useWishlistStore((state) => state.getItemCount());
    const unreadCount = useUserNotificationStore((state) => state.unreadCount);
    const ensureHydrated = useUserNotificationStore((state) => state.ensureHydrated);
    const toggleCart = useUIStore((state) => state.toggleCart);
    const quotations = useB2bStore((state) => state.quotations || []);
    const [liveRfqCount, setLiveRfqCount] = useState(0);
    const fetchRfqCount = useCallback(async () => {
        if (!isAuthenticated) {
            setLiveRfqCount(0);
            return;
        }
        try {
            const b2bToken = sessionStorage.getItem('b2bAdminToken') || localStorage.getItem('b2bAdminToken');
            const isB2B = user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee' || !!b2bToken;

            const [userRfqRes, b2bRfqRes] = await Promise.allSettled([
                api.get('/user/rfq'),
                isB2B ? api.get('/b2b-user/admin/rfq') : Promise.resolve({ data: [] })
            ]);
            let total = 0;
            if (userRfqRes.status === 'fulfilled' && userRfqRes.value) {
                const data = userRfqRes.value.data;
                const rfqList = Array.isArray(data) ? data : (data?.data || []);
                total += (Array.isArray(rfqList) ? rfqList.length : 0);
            }
            if (b2bRfqRes.status === 'fulfilled' && b2bRfqRes.value) {
                const data = b2bRfqRes.value.data;
                const rfqList = Array.isArray(data) ? data : (data?.data || []);
                total += (Array.isArray(rfqList) ? rfqList.length : 0);
            }
            setLiveRfqCount(total);
        } catch (err) {
            // Keep fallback count if API errors
            setLiveRfqCount(quotations.length || 0);
        }
    }, [isAuthenticated, user?.role, quotations.length]);

    useEffect(() => {
        fetchRfqCount();
    }, [fetchRfqCount, location.pathname]);

    const handleRfqClick = () => {
        const b2bToken = sessionStorage.getItem('b2bAdminToken') || localStorage.getItem('b2bAdminToken');
        if (user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee' || !!b2bToken) {
            navigate('/b2b-dashboard/rfqs');
        } else {
            navigate('/rfqs');
        }
    };

    const rfqCount = isAuthenticated ? liveRfqCount : (quotations.length || 0);

    const { campaigns, initialize } = useCampaignStore();
    useEffect(() => {
        initialize();
    }, [initialize]);

    const activeFestivalCampaign = campaigns.find(c => {
        if (c.type !== 'festival' || !c.isActive) return false;
        const now = new Date();
        const start = new Date(c.startDate);
        const end = new Date(c.endDate);
        return start <= now && end >= now;
    });

    const [showUserMenu, setShowUserMenu] = useState(false);
    const [liveBrands, setLiveBrands] = useState([]);
    useEffect(() => {
        api.get("/brands/all")
            .then((res) => {
                const list = res?.data ?? res;
                setLiveBrands(Array.isArray(list) ? list.map((b) => ({ ...b, id: b._id || b.id })) : []);
            })
            .catch(() => {});
    }, []);
    const [isSidebarOpen, setSidebarOpen] = useState(false);
    const userMenuRef = useRef(null);

    useEffect(() => {
        ensureHydrated();
    }, [ensureHydrated, isAuthenticated]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
                setShowUserMenu(false);
            }
        };

        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleLogout = () => {
        setShowUserMenu(false);
        performUserLogout('/');
    };

    if (isBusiness) {
        return (
            <header className="hidden md:block sticky top-0 z-[999] bg-[#0d0d0d] text-white border-b border-zinc-800 shadow-lg">
                <div className="w-full max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-20 flex items-center justify-between gap-4 lg:gap-6 xl:gap-8">
                    {/* Logo & Hamburger */}
                    <div className="flex items-center gap-3 lg:gap-4 flex-shrink-0">
                        <Link to="/home" className="flex items-center gap-2">
                            {appLogoWhite ? (
                                <img
                                    src={appLogoWhite}
                                    alt="OPLE Logo"
                                    className="h-10 lg:h-12 w-auto object-contain brightness-115"
                                />
                            ) : (
                                <span className="text-xl lg:text-2xl font-bold text-red-650">OPLE</span>
                            )}
                        </Link>
                        
                        <button
                            onClick={() => setSidebarOpen(true)}
                            className="p-2 text-zinc-450 hover:text-white transition-colors"
                            aria-label="Menu"
                        >
                            <FiMenu className="text-xl lg:text-2xl" />
                        </button>
                    </div>

                    {/* Navigation Links */}
                    <nav className="hidden lg:flex items-center gap-5 xl:gap-8 text-xs xl:text-sm font-semibold whitespace-nowrap flex-shrink-0">
                        <Link
                            to="/home"
                            className={`pb-1 px-1 border-b-2 transition-all ${isMarketplaceTab || location.pathname !== '/home' ? 'text-zinc-450 hover:text-white border-transparent' : 'text-white border-red-650'}`}
                        >
                            Home
                        </Link>

                        <Link
                            to="/home?tab=marketplace"
                            className={`pb-1 px-1 border-b-2 transition-all flex flex-col items-center leading-tight ${isMarketplaceTab ? 'text-white border-red-650' : 'text-zinc-450 hover:text-white border-transparent'}`}
                        >
                            <span className="text-[8px] uppercase font-normal opacity-70 tracking-wide">Other Shops</span>
                            <span>Marketplace</span>
                        </Link>

                        <Link to="/categories" className="relative group cursor-pointer text-zinc-450 hover:text-white transition-colors py-2 flex items-center gap-1">
                            <span>Categories</span>
                            <span className="text-[10px] opacity-70">▼</span>
                        </Link>

                        <Link to="/offers" className="text-zinc-450 hover:text-white transition-colors py-2">Offers</Link>

                        <div className="relative group cursor-pointer text-zinc-450 hover:text-white transition-colors py-2 flex items-center gap-1">
                            <span>Brands by PLE</span>
                            <span className="bg-red-600 text-white text-[8px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider scale-90 origin-left animate-pulse">New</span>
                            <span className="text-[10px] opacity-70">▼</span>
                            
                            {/* Hover Dropdown for Brands */}
                            <div className="absolute left-0 top-full mt-1 bg-zinc-950 text-white rounded-xl shadow-xl border border-zinc-800 p-2 z-[60] min-w-[200px] hidden group-hover:block">
                                <Link to="/brands" className="block px-3 py-2 text-sm font-bold text-white hover:bg-zinc-900 rounded-lg">All brands</Link>
                                {liveBrands.slice(0, 10).map((brand) => (
                                    <button
                                        key={brand.id}
                                        onClick={() => navigate(`/brand/${brand.id}`)}
                                        className="flex items-center gap-3 px-3 py-2 hover:bg-zinc-900 rounded-lg transition-colors text-left w-full text-zinc-300"
                                    >
                                        {brand.logo && (
                                            <img src={brand.logo} alt={brand.name} className="w-5 h-5 object-contain invert brightness-200" />
                                        )}
                                        <span className="text-sm font-medium">{brand.name}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </nav>

                    {/* Search Bar */}
                    <div className="flex-1 min-w-[160px] max-w-xs xl:max-w-sm">
                        <SearchBar variant="dark" />
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-3 lg:gap-5 flex-shrink-0">
                        {/* RFQ Icon */}
                        <button 
                            onClick={handleRfqClick} 
                            className="relative text-zinc-400 hover:text-white transition-colors flex flex-col items-center justify-center shrink-0 h-12 w-12 group"
                            title="Request for Quotation"
                        >
                            <div className="relative flex items-center justify-center h-6 w-6">
                                <FiFileText className="text-2xl text-zinc-300 group-hover:text-white transition-colors" />
                                {rfqCount > 0 && (
                                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E53E3E] text-white text-[10px] font-bold flex items-center justify-center shadow-md ring-2 ring-[#0d0d0d]">
                                        {rfqCount > 99 ? '99+' : rfqCount}
                                    </span>
                                )}
                            </div>
                            <span className="text-[9px] font-extrabold uppercase mt-1 tracking-wider leading-none text-zinc-400 group-hover:text-zinc-200">RFQ</span>
                        </button>

                        {/* Cart */}
                        <button
                            onClick={() => navigate('/cart')}
                            className="relative text-zinc-400 hover:text-white transition-colors flex flex-col items-center justify-center shrink-0 h-12 w-12 group"
                            title="Cart"
                        >
                            <div className="relative flex items-center justify-center h-6 w-6">
                                <FiShoppingBag className="text-2xl text-zinc-300 group-hover:text-white transition-colors" />
                                {itemCount > 0 && (
                                    <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E53E3E] text-white text-[10px] font-bold flex items-center justify-center shadow-md ring-2 ring-[#0d0d0d]">
                                        {itemCount > 99 ? '99+' : itemCount}
                                    </span>
                                )}
                            </div>
                            <span className="text-[9px] font-extrabold uppercase mt-1 tracking-wider leading-none opacity-0 select-none pointer-events-none">Cart</span>
                        </button>

                        {/* Theme Toggle */}
                        <button
                            onClick={toggleTheme}
                            className="relative text-zinc-450 hover:text-white transition-colors flex flex-col items-center justify-center shrink-0 h-12 w-12 rounded-full hover:bg-zinc-900 focus:outline-none"
                            title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
                        >
                            <div className="relative flex items-center justify-center h-6 w-6">
                                <motion.div
                                    key={theme}
                                    initial={{ scale: 0.6, rotate: -90, opacity: 0 }}
                                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                                    exit={{ scale: 0.6, rotate: 90, opacity: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="flex items-center justify-center"
                                >
                                    {theme === "light" ? (
                                        <FiMoon className="text-2xl" />
                                    ) : (
                                        <FiSun className="text-2xl text-yellow-500 animate-pulse" />
                                    )}
                                </motion.div>
                            </div>
                            <span className="text-[8px] font-extrabold uppercase mt-1 tracking-wider leading-none opacity-0 select-none pointer-events-none">Theme</span>
                        </button>

                        {/* Business User Account Info */}
                        <div ref={userMenuRef} className="relative">
                            <button
                                onClick={() => setShowUserMenu(!showUserMenu)}
                                className="flex items-center gap-2.5 p-1 hover:bg-zinc-900 rounded-full transition-all border border-transparent hover:border-zinc-800"
                            >
                                {user?.avatar ? (
                                    <img
                                        src={user.avatar}
                                        alt={user.name}
                                        className="w-8 h-8 rounded-full object-cover border border-zinc-700"
                                    />
                                ) : (
                                    <HiOutlineUserCircle className="text-zinc-400 text-3xl" />
                                )}
                                <div className="text-left hidden xl:block">
                                    <p className="text-xs font-bold text-white max-w-[120px] truncate leading-tight">
                                        {user?.name || "info"}
                                    </p>
                                    <p className="text-[9px] text-zinc-500 leading-none">
                                        Business Account
                                    </p>
                                </div>
                            </button>

                            <AnimatePresence>
                                {showUserMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 10 }}
                                        className="absolute right-0 mt-2 bg-zinc-950 text-white rounded-xl shadow-xl border border-zinc-800 p-2 z-[60] min-w-[200px]"
                                    >
                                        <div className="px-3 py-2 border-b border-zinc-900 mb-2">
                                            <p className="font-semibold text-white text-sm">
                                                {user?.name || "info"}
                                            </p>
                                            <p className="text-xs text-zinc-400 truncate">
                                                {user?.email || "info@company.com"}
                                            </p>
                                        </div>
                                        <Link
                                            to="/profile"
                                            onClick={() => setShowUserMenu(false)}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-zinc-900 rounded-lg transition-colors text-left w-full text-zinc-300"
                                        >
                                            <FiUser className="text-zinc-400" />
                                            <span className="text-sm">Profile</span>
                                        </Link>
                                        <Link
                                            to="/orders"
                                            onClick={() => setShowUserMenu(false)}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-zinc-900 rounded-lg transition-colors text-left w-full text-zinc-300"
                                        >
                                            <FiShoppingBag className="text-zinc-400" />
                                            <span className="text-sm">Orders</span>
                                        </Link>
                                        <button
                                            onClick={handleLogout}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-red-950/20 rounded-lg transition-colors text-left w-full text-red-400 mt-1"
                                        >
                                            <FiLogOut className="text-red-400" />
                                            <span className="text-sm">Logout</span>
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </div>
                {/* Sidebar */}
                <Sidebar
                    isOpen={isSidebarOpen}
                    onClose={() => setSidebarOpen(false)}
                    user={user}
                    onLogout={handleLogout}
                />
            </header>
        );
    }

    return (
        <header className="hidden md:block sticky top-0 z-[999] bg-[#ffffff] dark:!bg-black shadow-sm border-b border-gray-100 dark:!border-black">
            <div className="w-full max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 h-20 flex items-center justify-between gap-3 lg:gap-5 xl:gap-8">
                {/* Brand & Menu */}
                <div className="flex items-center gap-2 lg:gap-3 flex-shrink-0">
                    <Link to="/home" className="flex items-center">
                        {appLogo.src ? (
                            <div className="relative">
                                <img
                                    src={appLogo.src}
                                    alt={appLogo.alt}
                                    className="h-10 lg:h-12 w-auto object-contain"
                                    style={{ mixBlendMode: theme === "dark" ? "screen" : "multiply" }}
                                />
                                {theme !== "dark" && (
                                    <span 
                                        className="absolute text-[5px] font-normal text-[#7B0A0A]" 
                                        style={{ right: '4.5px', bottom: '15px' }}
                                    >
                                        TM
                                    </span>
                                )}
                            </div>
                        ) : (
                            <span className="text-xl lg:text-2xl font-bold text-[#7B0A0A]">PLE</span>
                        )}
                    </Link>

                    {/* Hamburger Menu */}
                    <button
                      onClick={() => setSidebarOpen(true)}
                      className="p-2 rounded-xl text-gray-650 dark:text-gray-300 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors"
                      aria-label="Menu"
                      title="All Categories & Menu"
                    >
                      <FiMenu className="text-xl lg:text-2xl" />
                    </button>
                </div>

                {/* Navigation Links */}
                <nav className="hidden lg:flex items-center gap-1 xl:gap-2 2xl:gap-3 flex-shrink-0">
                    <Link 
                        to="/home" 
                        className="px-2.5 py-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100/80 dark:hover:bg-neutral-800 font-medium text-xs xl:text-sm whitespace-nowrap transition-colors"
                    >
                        Home
                    </Link>
                    <Link 
                        to="/categories" 
                        className="px-2.5 py-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100/80 dark:hover:bg-neutral-800 font-medium text-xs xl:text-sm flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                        <FiGrid className="text-sm opacity-80" /> Categories
                    </Link>
                    <Link 
                        to="/brands" 
                        className="px-2.5 py-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100/80 dark:hover:bg-neutral-800 font-medium text-xs xl:text-sm whitespace-nowrap transition-colors"
                    >
                        Brands
                    </Link>
                    <Link 
                        to="/offers" 
                        className="px-2.5 py-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100/80 dark:hover:bg-neutral-800 font-medium text-xs xl:text-sm whitespace-nowrap transition-colors"
                    >
                        Offers
                    </Link>
                    {activeFestivalCampaign && (
                        <Link
                            to="/festival-campaign"
                            className="px-2.5 xl:px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100/80 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-[#7B0A0A] dark:text-red-400 font-bold text-xs xl:text-sm border border-red-200/80 dark:border-red-900/50 transition-all flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                        >
                            <span>✨</span>
                            <span className="hidden xl:inline">{activeFestivalCampaign.name}</span>
                            <span className="xl:hidden">Festive Sale</span>
                        </Link>
                    )}
                    <Link 
                        to="/refurbished-categories" 
                        className="px-2.5 py-1.5 rounded-lg text-gray-700 dark:text-gray-200 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100/80 dark:hover:bg-neutral-800 font-medium text-xs xl:text-sm whitespace-nowrap transition-colors"
                    >
                        Refurbished
                    </Link>
                </nav>

                {/* Search Bar */}
                <div className="flex-1 min-w-[180px] max-w-sm lg:max-w-md xl:max-w-xl mx-1 lg:mx-3">
                    <SearchBar />
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 lg:gap-2.5 xl:gap-3 flex-shrink-0">
                    {/* Wishlist */}
                    <button
                        onClick={() => navigate('/wishlist')}
                        className="relative p-2.5 text-gray-700 dark:text-gray-300 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
                        title="Wishlist"
                        aria-label="Wishlist"
                    >
                        <FiHeart className="text-xl lg:text-2xl" />
                        {wishlistCount > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#7B0A0A] text-white text-[11px] font-bold flex items-center justify-center shadow-sm">
                                {wishlistCount > 9 ? "9+" : wishlistCount}
                            </span>
                        )}
                    </button>

                    {/* Cart */}
                    <button
                        onClick={() => navigate('/cart')}
                        className="relative p-2.5 text-gray-700 dark:text-gray-300 hover:text-[#7B0A0A] dark:hover:text-[#FF4D4D] hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
                        title="View Cart"
                    >
                        <FiShoppingBag className="text-xl lg:text-2xl" />
                        {itemCount > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#7B0A0A] text-white text-[11px] font-bold flex items-center justify-center shadow-sm">
                                {itemCount > 9 ? "9+" : itemCount}
                            </span>
                        )}
                    </button>

                    {/* Theme Toggle */}
                    <button
                        onClick={toggleTheme}
                        className="relative p-2.5 text-gray-700 dark:text-[#C8B3A3] hover:text-[#7B0A0A] dark:hover:text-[#D18B4A] transition-colors rounded-full hover:bg-gray-100 dark:hover:bg-neutral-800 focus:outline-none"
                        title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
                    >
                        <motion.div
                            key={theme}
                            initial={{ scale: 0.6, rotate: -90, opacity: 0 }}
                            animate={{ scale: 1, rotate: 0, opacity: 1 }}
                            exit={{ scale: 0.6, rotate: 90, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="flex items-center justify-center"
                        >
                            {theme === "light" ? (
                                <FiMoon className="text-xl lg:text-2xl" />
                            ) : (
                                <FiSun className="text-xl lg:text-2xl text-yellow-500 animate-pulse" />
                            )}
                        </motion.div>
                    </button>

                    {/* User Menu */}
                    {isAuthenticated ? (
                        <div ref={userMenuRef} className="relative">
                            <button
                                onClick={() => setShowUserMenu(!showUserMenu)}
                                className="flex items-center gap-2 p-1.5 lg:px-2.5 lg:py-1.5 hover:bg-gray-100 dark:hover:bg-neutral-900 rounded-full transition-all border border-transparent hover:border-gray-200 dark:hover:border-neutral-800"
                            >
                                {user?.avatar ? (
                                    <img
                                        src={user.avatar}
                                        alt={user.name}
                                        className="w-8 h-8 rounded-full object-cover"
                                    />
                                ) : (
                                    <HiOutlineUserCircle className="text-gray-700 dark:text-gray-300 text-2xl lg:text-[28px]" />
                                )}
                                <span className="hidden xl:block text-xs lg:text-sm font-medium text-gray-750 dark:text-gray-200 max-w-[120px] truncate">{user?.name || "User"}</span>
                            </button>

                            <AnimatePresence>
                                {showUserMenu && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 10 }}
                                        className="absolute right-0 mt-2 bg-white dark:bg-black rounded-xl shadow-xl border border-gray-200 dark:border-neutral-800 p-2 z-[60] min-w-[200px]"
                                    >
                                        <div className="px-3 py-2 border-b border-gray-200 dark:border-neutral-800 mb-2">
                                            <p className="font-semibold text-gray-800 dark:text-gray-200 text-sm">
                                                {user?.name || "User"}
                                            </p>
                                            <p className="text-xs text-gray-550 dark:text-gray-400 truncate">
                                                {user?.email || ""}
                                            </p>
                                        </div>
                                        <Link
                                            to="/profile"
                                            onClick={() => setShowUserMenu(false)}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-neutral-900 rounded-lg transition-colors text-left w-full"
                                        >
                                            <FiUser className="text-gray-555 dark:text-gray-400" />
                                            <span className="text-gray-750 dark:text-gray-300 text-sm">Profile</span>
                                        </Link>
                                        <Link
                                            to="/orders"
                                            onClick={() => setShowUserMenu(false)}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 dark:hover:bg-neutral-900 rounded-lg transition-colors text-left w-full"
                                        >
                                            <FiShoppingBag className="text-gray-555 dark:text-gray-400" />
                                            <span className="text-gray-750 dark:text-gray-300 text-sm">Orders</span>
                                        </Link>
                                        <button
                                            onClick={handleLogout}
                                            className="flex items-center gap-3 px-3 py-2 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors text-left w-full text-red-650 mt-1"
                                        >
                                            <FiLogOut className="text-red-500 dark:text-red-400" />
                                            <span className="text-sm">Logout</span>
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    ) : (
                        <>
                        <Link to="/" className="text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-[#7B0A0A] whitespace-nowrap">
                            Switch portal
                        </Link>
                        <Link to="/login" onClick={rememberCurrentPage} className="px-5 py-2.5 bg-[#7B0A0A] text-white rounded-lg font-medium hover:bg-[#AE020B] transition-colors shadow-sm shadow-red-200">
                            Login
                        </Link>
                        </>
                    )}
                </div>
                {/* Sidebar */}
                <Sidebar
                  isOpen={isSidebarOpen}
                  onClose={() => setSidebarOpen(false)}
                  user={user}
                  onLogout={handleLogout}
                />
            </div>
        </header>
    );
};

export default DesktopHeader;
