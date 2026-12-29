import { useEffect, useMemo, useState } from "react";
import { FiSearch, FiArrowLeft } from "react-icons/fi";
import { Link, useNavigate } from "react-router-dom";
import MobileLayout from "../components/Layout/MobileLayout";
import PageTransition from "../../../shared/components/PageTransition";
import api from "../../../shared/utils/api";

const BrandTile = ({ brand }) => {
  const [broken, setBroken] = useState(false);
  return (
    <Link
      to={`/brand/${brand._id}`}
      data-testid="brand-tile"
      className="flex flex-col items-center gap-2 rounded-2xl border border-gray-100 dark:border-[rgba(123,10,10,0.3)] bg-white dark:bg-[#0d0d0d] p-3 hover:shadow-md hover:border-[#7B0A0A]/40 transition-all">
      <div className="w-full aspect-square flex items-center justify-center rounded-xl bg-gray-50 dark:bg-white p-3">
        {brand.logo && !broken ? (
          <img src={brand.logo} alt="" loading="lazy" onError={() => setBroken(true)} className="w-full h-full object-contain" />
        ) : (
          <span className="text-3xl font-black text-gray-400">{String(brand.name || "?").charAt(0).toUpperCase()}</span>
        )}
      </div>
      <span className="w-full truncate text-center text-sm font-bold text-gray-800 dark:text-white">{brand.name}</span>
    </Link>
  );
};

const Brands = () => {
  const navigate = useNavigate();
  const [brands, setBrands] = useState([]);
  const [status, setStatus] = useState("loading");
  const [query, setQuery] = useState("");

  const load = () => {
    setStatus("loading");
    api.get("/brands/all")
      .then((res) => {
        const list = res?.data ?? res;
        setBrands(Array.isArray(list) ? list : []);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? brands.filter((b) => String(b.name || "").toLowerCase().includes(q)) : brands;
  }, [brands, query]);

  return (
    <PageTransition>
      <MobileLayout showBottomNav={true} showCartBar={true}>
        <div className="w-full max-w-6xl mx-auto px-4 py-4 pb-24">
          <div className="flex items-center gap-3 mb-4">
            <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-200">
              <FiArrowLeft />
            </button>
            <h1 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">All Brands</h1>
          </div>

          <div className="relative mb-4 max-w-md">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search brands"
              aria-label="Search brands"
              className="w-full rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-[#111] text-gray-900 dark:text-white pl-9 pr-3 py-2.5 text-sm outline-none focus:border-[#7B0A0A]"
            />
          </div>

          {status === "loading" && <p className="py-10 text-center text-gray-500">Loading brands...</p>}
          {status === "error" && (
            <div className="py-10 text-center">
              <p className="text-gray-600 dark:text-gray-300 mb-3">Could not load brands.</p>
              <button type="button" onClick={load} className="rounded-xl bg-[#7B0A0A] px-5 py-2.5 text-sm font-bold text-white">Try again</button>
            </div>
          )}
          {status === "ready" && !shown.length && (
            <p className="py-10 text-center text-gray-500">{brands.length ? "No brand matches that name." : "No brands yet."}</p>
          )}
          {status === "ready" && shown.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {shown.map((brand) => <BrandTile key={brand._id} brand={brand} />)}
            </div>
          )}
        </div>
      </MobileLayout>
    </PageTransition>
  );
};

export default Brands;
