
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FiSearch, FiClock, FiTrendingUp } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import { getCatalogProducts } from '../../modules/UserApp/data/catalogData';
import api from '../utils/api';
import { useAuthStore } from '../store/authStore';
import { getChannelParam } from '../utils/salesChannel';

const RECENT_SEARCHES_KEY = 'recent-searches';
const MAX_RECENT_SEARCHES = 5;
const MAX_SUGGESTIONS = 5;

const SearchBar = ({ variant = 'default' }) => {
  const isDark = variant === 'dark';
  const isLight = variant === 'light';
  const [searchQuery, setSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [suggestions, setSuggestions] = useState([]);
  const [isFocused, setIsFocused] = useState(false);

  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Animated placeholder texts
  const placeholders = ["Search products...", "Find brands...", "Explore categories...", "Search deals...", "Discover new items..."];
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [charIdx, setCharIdx] = useState(0);
  const [displayedPlaceholder, setDisplayedPlaceholder] = useState('');

  // Cycle placeholder and typing effect
  useEffect(() => {
    const typeInterval = setInterval(() => {
      const current = placeholders[placeholderIdx];
      setCharIdx((i) => {
        if (i < current.length) {
          setDisplayedPlaceholder(current.slice(0, i + 1));
          return i + 1;
        } else {
          // pause before moving to next placeholder
          clearInterval(typeInterval);
          const pause = setTimeout(() => {
            setPlaceholderIdx((idx) => (idx + 1) % placeholders.length);
            setCharIdx(0);
            setDisplayedPlaceholder('');
          }, 1500);
          return i;
        }
      });
    }, 100);
    return () => clearInterval(typeInterval);
  }, [placeholderIdx]);

  const navigate = useNavigate();
  const location = useLocation();

  // Check if we're in the mobile app section
  const isMobileApp = location.pathname.startsWith('/app');

  // On the results page, show the search the buyer ran so they can see and refine it.
  useEffect(() => {
    if (location.pathname.endsWith('/search')) {
      setSearchQuery(new URLSearchParams(location.search).get('q') || '');
    }
  }, [location.pathname, location.search]);
  const searchRef = useRef(null);
  const suggestionsRef = useRef(null);
  const inputRef = useRef(null);

  // Popular searches (can be made dynamic later)
  const popularSearches = ['Diapers', 'Vegetables', 'Meat', 'Fruits', 'Baby Care'];



  // Get recent searches from localStorage
  const getRecentSearches = () => {
    try {
      const recent = localStorage.getItem(RECENT_SEARCHES_KEY);
      return recent ? JSON.parse(recent) : [];
    } catch {
      return [];
    }
  };

  // Save search to recent searches
  const saveRecentSearch = (query) => {
    if (!query.trim()) return;
    const recent = getRecentSearches();
    const updated = [query.trim(), ...recent.filter((s) => s !== query.trim())].slice(0, MAX_RECENT_SEARCHES);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  };

  // Update suggestions when query changes
  useEffect(() => {
    let cancelled = false;

    const fetchSuggestions = async () => {
      if (!searchQuery.trim()) {
        setSuggestions([]);
        setSelectedIndex(-1);
        return;
      }

      try {
        const response = await api.get('/products', {
          params: {
            q: searchQuery.trim(),
            page: 1,
            limit: MAX_SUGGESTIONS,
            sort: 'rating',
            channel: getChannelParam(useAuthStore.getState().user?.role),
          },
        });
        const payload = response?.data ?? response;
        const products = Array.isArray(payload?.products) ? payload.products : [];
        if (cancelled) return;

        setSuggestions(
          products.map((product) => ({
            type: 'product',
            id: product?._id || product?.id,
            name: product?.name || '',
            image: product?.image || product?.images?.[0] || '',
            price: Number(product?.price) || 0,
          }))
        );
      } catch {
        if (cancelled) return;
        const lowerQuery = searchQuery.toLowerCase();
        const fallback = getCatalogProducts()
          .filter((product) => String(product?.name || '').toLowerCase().includes(lowerQuery))
          .slice(0, MAX_SUGGESTIONS)
          .map((product) => ({
            type: 'product',
            id: product.id,
            name: product.name,
            image: product.image,
            price: Number(product.price) || 0,
          }));
        setSuggestions(fallback);
      }
      setSelectedIndex(-1);
    };

    fetchSuggestions();

    return () => {
      cancelled = true;
    };
  }, [searchQuery]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSuggestions([]);
    }
  }, [searchQuery]);

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        searchRef.current &&
        !searchRef.current.contains(event.target) &&
        suggestionsRef.current &&
        !suggestionsRef.current.contains(event.target)
      ) {
        setShowSuggestions(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle keyboard navigation
  const handleKeyDown = (e) => {
    if (!showSuggestions && (suggestions.length > 0 || getRecentSearches().length > 0)) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setShowSuggestions(true);
      }
      return;
    }

    const recentSearches = getRecentSearches();
    const totalItems = suggestions.length + (searchQuery.trim() ? 0 : recentSearches.length) + (searchQuery.trim() ? 0 : popularSearches.length);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < totalItems - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0) {
        handleSuggestionSelect(selectedIndex);
      } else {
        handleSubmit(e);
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      setSelectedIndex(-1);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      saveRecentSearch(searchQuery);
      const searchRoute = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
      navigate(searchRoute);
      setShowSuggestions(false);
    }
  };

  const handleSuggestionSelect = (index) => {
    const recentSearches = getRecentSearches();
    let selectedItem;

    if (searchQuery.trim()) {
      // Product suggestions
      if (index < suggestions.length) {
        selectedItem = suggestions[index];
        const productRoute = `/product/${selectedItem.id}`;
        navigate(productRoute);
      }
    } else {
      // Recent searches or popular searches
      if (index < recentSearches.length) {
        const query = recentSearches[index];
        setSearchQuery(query);
        saveRecentSearch(query);
        const searchRoute = `/search?q=${encodeURIComponent(query)}`;
        navigate(searchRoute);
      } else if (index < recentSearches.length + popularSearches.length) {
        const query = popularSearches[index - recentSearches.length];
        setSearchQuery(query);
        saveRecentSearch(query);
        const searchRoute = `/search?q=${encodeURIComponent(query)}`;
        navigate(searchRoute);
      }
    }
    setShowSuggestions(false);
    setSelectedIndex(-1);
  };

  const handleInputChange = (e) => {
    setSearchQuery(e.target.value);
    setShowSuggestions(true);
  };

  const handleInputFocus = () => {
    setIsFocused(true);
    setShowSuggestions(true);
  };

  const handleInputBlur = (e) => {
    // Delay blur to allow clicking on suggestions
    setTimeout(() => {
      if (!searchRef.current?.contains(document.activeElement)) {
        setIsFocused(false);
      }
    }, 200);
  };

  // Rotate placeholders when not focused and input is empty


  const recentSearches = getRecentSearches();
  const hasSuggestions = suggestions.length > 0 || recentSearches.length > 0 || popularSearches.length > 0;

  return (
    <div className="w-full relative" ref={searchRef}>
      <form onSubmit={handleSubmit} className="w-full">
        <div className="relative group">
          <FiSearch className={`absolute top-1/2 transform -translate-y-1/2 transition-colors z-10 ${isDark ? 'left-3 text-zinc-400 text-sm' : isLight ? 'left-3 text-gray-400 text-sm' : 'left-4 text-gray-400 group-focus-within:text-primary-500'}`} />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={handleInputChange}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            onKeyDown={handleKeyDown}
            className={isDark
              ? 'w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-zinc-600 transition-colors'
              : isLight
              ? 'w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-lg text-xs text-gray-800 focus:outline-none focus:border-gray-300 transition-colors'
              : 'w-full pl-12 pr-4 md:pl-12 md:pr-4 py-3 glass-card rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:shadow-glow transition-all duration-300 text-gray-700 placeholder:text-gray-400'}
          />
          {/* Animated placeholder overlay */}
          <motion.span
            initial={{ opacity: 0, x: 0 }}
            animate={{ 
              opacity: searchQuery ? 0 : 1, 
              x: windowWidth < 768 ? [0, 30] : 0 
            }}
            transition={{
              opacity: { duration: 0.2 },
              x: windowWidth < 768 
                ? { repeat: Infinity, repeatType: "loop", duration: 4, ease: "linear" } 
                : { duration: 0 }
            }}
            className={`absolute inset-y-0 right-4 flex items-center justify-start pointer-events-none z-10 whitespace-nowrap overflow-hidden text-ellipsis text-left ${isDark ? 'left-9 text-zinc-500 text-xs' : isLight ? 'left-9 text-gray-400 text-xs' : 'left-11 text-gray-400 text-sm'}`}
          >
            {displayedPlaceholder}
          </motion.span>
        </div>
      </form>

      {/* Autocomplete Dropdown */}
      {showSuggestions && hasSuggestions && (
        <div
          ref={suggestionsRef}
          className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-gray-200 z-50 max-h-96 overflow-y-auto"
        >
          {/* Product Suggestions */}
          {searchQuery.trim() && suggestions.length > 0 && (
            <div className="p-2">
              <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase">Products</div>
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion.id}
                  onClick={() => handleSuggestionSelect(index)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors ${selectedIndex === index ? 'bg-primary-50' : ''
                    }`}
                >
                  <img
                    src={suggestion.image}
                    alt={suggestion.name}
                    className="w-10 h-10 rounded-lg object-cover"
                  />
                  <div className="flex-1 text-left">
                    <p className="text-sm font-semibold text-gray-800">{suggestion.name}</p>
                    <p className="text-xs text-gray-600">₹{suggestion.price.toFixed(2)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Recent Searches */}
          {!searchQuery.trim() && recentSearches.length > 0 && (
            <div className="p-2 border-t border-gray-200">
              <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase flex items-center gap-2">
                <FiClock className="text-xs" />
                Recent Searches
              </div>
              {recentSearches.map((search, index) => (
                <button
                  key={index}
                  onClick={() => handleSuggestionSelect(index)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors text-left ${selectedIndex === index ? 'bg-primary-50' : ''
                    }`}
                >
                  <FiClock className="text-gray-400" />
                  <span className="text-sm text-gray-700">{search}</span>
                </button>
              ))}
            </div>
          )}

          {/* Popular Searches */}
          {!searchQuery.trim() && popularSearches.length > 0 && (
            <div className="p-2 border-t border-gray-200">
              <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase flex items-center gap-2">
                <FiTrendingUp className="text-xs" />
                Popular Searches
              </div>
              {popularSearches.map((search, index) => (
                <button
                  key={index}
                  onClick={() => handleSuggestionSelect(recentSearches.length + index)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors text-left ${selectedIndex === recentSearches.length + index ? 'bg-primary-50' : ''
                    }`}
                >
                  <FiTrendingUp className="text-gray-400" />
                  <span className="text-sm text-gray-700">{search}</span>
                </button>
              ))}
            </div>
          )}

          {/* No Results */}
          {searchQuery.trim() && suggestions.length === 0 && (
            <div className="p-4 text-center text-gray-500 text-sm">
              No products found for "{searchQuery}"
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBar;

