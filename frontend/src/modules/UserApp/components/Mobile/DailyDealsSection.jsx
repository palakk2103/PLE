import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { FiClock, FiZap } from "react-icons/fi";
import ProductCard from "../../../../shared/components/ProductCard";
import { getDailyDeals } from "../../data/catalogData";
import api from "../../../../shared/utils/api";

/**
 * Time left on the running Daily Deal campaign (the one ending first).
 * null when no campaign with an end date is running, so no timer is shown.
 */
function useDailyDealCountdown() {
  const [endsAt, setEndsAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    api
      .get("/campaigns", { params: { type: "daily_deal", limit: 20 } })
      .then((res) => {
        const list = res?.data ?? res;
        const ends = (Array.isArray(list) ? list : [])
          .map((campaign) => new Date(campaign?.endDate || 0).getTime())
          .filter((time) => time > Date.now());
        if (!cancelled && ends.length) setEndsAt(Math.min(...ends));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!endsAt) return undefined;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [endsAt]);

  const difference = endsAt ? endsAt - now : 0;
  if (difference <= 0) return null;
  return {
    days: Math.floor(difference / 86400000),
    hours: Math.floor((difference / 3600000) % 24),
    minutes: Math.floor((difference / 60000) % 60),
    seconds: Math.floor((difference / 1000) % 60),
  };
}

const DailyDealsSection = ({ products = null }) => {
  const fallback = getDailyDeals().slice(0, 5);
  const dailyDeals = Array.isArray(products) && products.length > 0
    ? products.slice(0, 5)
    : fallback;
  const timeLeft = useDailyDealCountdown();

  const formatTime = (value) => {
    return value.toString().padStart(2, "0");
  };

  if (dailyDeals.length === 0) {
    return null;
  }

  return (
    <div className="relative my-4 rounded-2xl overflow-hidden shadow-xl border-2 border-[#7B0A0A]/40 bg-gradient-to-br from-[#7B0A0A] via-[#960E0E] to-[#5E0606] dark:border-[rgba(123, 10, 10,0.35)] dark:bg-gradient-to-br dark:from-[#1A0808] dark:via-[#110505] dark:to-[#0D0D0D] dark:shadow-[0_0_40px_rgba(123, 10, 10,0.15)]">
      {/* Decorative Background Pattern */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute top-0 right-0 w-32 h-32 bg-white dark:bg-[rgba(123, 10, 10,0.15)] rounded-full blur-3xl"></div>
        <div className="absolute bottom-0 left-0 w-24 h-24 bg-white dark:bg-[rgba(123, 10, 10,0.10)] rounded-full blur-2xl"></div>
      </div>

      {/* Content */}
      <div className="relative px-3 py-5">
        {/* Header with Badge */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="bg-white/20 dark:bg-[rgba(123, 10, 10,0.20)] backdrop-blur-sm rounded-full p-2 md:p-3">
                <FiZap className="text-white text-lg md:text-2xl" />
              </div>
              <div>
                <h2 className="text-xl md:text-3xl font-extrabold text-white dark:text-white drop-shadow-lg uppercase tracking-tight">
                  Daily Deals
                </h2>
                <p className="text-xs md:text-sm text-white/90 dark:text-[#AAAAAA] font-medium">
                  Limited time offers
                </p>
              </div>
            </div>
            <Link
              to="/daily-deals"
              className="bg-white/20 dark:bg-[rgba(123, 10, 10,0.15)] dark:text-white dark:border dark:border-[rgba(123, 10, 10,0.30)] backdrop-blur-sm text-white text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-white/30 dark:hover:bg-[rgba(123, 10, 10,0.25)] transition-all">
              See All
            </Link>
          </div>

          {/* Prominent Countdown Timer */}
          {timeLeft && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 sm:p-4 shadow-2xl border-2 border-white/50 dark:border-[rgba(123, 10, 10,0.25)]">
              <div className="mb-1 sm:mb-2">
                <p className="text-[11px] sm:text-xs font-semibold text-gray-700 dark:text-[#AAAAAA] mb-1.5 sm:mb-2 ml-8 sm:ml-11">
                  Deal ends in
                </p>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <div className="bg-gradient-to-br from-[#7B0A0A] to-[#AE020B] dark:from-[#7B0A0A] dark:to-[#AA1010] rounded-md p-1.5 shadow-md dark:shadow-[0_0_10px_rgba(123, 10, 10,0.3)] transform translate-y-[2px]">
                    <FiClock className="text-white text-sm sm:text-base" />
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {timeLeft.days > 0 && (
                      <>
                        <div className="bg-gradient-to-br from-[#7B0A0A] to-[#AE020B] dark:from-[#7B0A0A] dark:to-[#AA1010] text-white rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[2.4rem] sm:min-w-[2.8rem] text-center shadow-lg dark:shadow-[0_4px_12px_rgba(123, 10, 10,0.30)] border border-white/20 dark:border-[rgba(123, 10, 10,0.30)]">
                          <div className="text-sm sm:text-base font-extrabold leading-tight">
                            {formatTime(timeLeft.days)}
                          </div>
                          <div className="text-[7px] sm:text-[8px] opacity-90 font-medium uppercase">Days</div>
                        </div>
                        <span className="text-[#7B0A0A] font-bold text-base sm:text-lg">:</span>
                      </>
                    )}
                    <div className="bg-gradient-to-br from-[#7B0A0A] to-[#AE020B] dark:from-[#7B0A0A] dark:to-[#AA1010] text-white rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[2.4rem] sm:min-w-[2.8rem] text-center shadow-lg dark:shadow-[0_4px_12px_rgba(123, 10, 10,0.30)] border border-white/20 dark:border-[rgba(123, 10, 10,0.30)]">
                      <div className="text-sm sm:text-base font-extrabold leading-tight">
                        {formatTime(timeLeft.hours)}
                      </div>
                      <div className="text-[7px] sm:text-[8px] opacity-90 font-medium uppercase">Hrs</div>
                    </div>
                    <span className="text-[#7B0A0A] font-bold text-base sm:text-lg">:</span>
                    <div className="bg-gradient-to-br from-[#7B0A0A] to-[#AE020B] dark:from-[#7B0A0A] dark:to-[#AA1010] text-white rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[2.4rem] sm:min-w-[2.8rem] text-center shadow-lg dark:shadow-[0_4px_12px_rgba(123, 10, 10,0.30)] border border-white/20 dark:border-[rgba(123, 10, 10,0.30)]">
                      <div className="text-sm sm:text-base font-extrabold leading-tight">
                        {formatTime(timeLeft.minutes)}
                      </div>
                      <div className="text-[7px] sm:text-[8px] opacity-90 font-medium uppercase">Min</div>
                    </div>
                    <span className="text-[#7B0A0A] font-bold text-base sm:text-lg">:</span>
                    <div className="bg-gradient-to-br from-[#7B0A0A] to-[#AE020B] dark:from-[#7B0A0A] dark:to-[#AA1010] text-white rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 min-w-[2.4rem] sm:min-w-[2.8rem] text-center shadow-lg dark:shadow-[0_4px_12px_rgba(123, 10, 10,0.30)] border border-white/20 dark:border-[rgba(123, 10, 10,0.30)] animate-pulse">
                      <div className="text-sm sm:text-base font-extrabold leading-tight">
                        {formatTime(timeLeft.seconds)}
                      </div>
                      <div className="text-[7px] sm:text-[8px] opacity-90 font-medium uppercase">Sec</div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </div>

        {/* Products Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 xs:gap-3 sm:gap-4 md:gap-6">
          {dailyDeals.map((product, index) => (
            <motion.div
              key={product.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              className="h-full">
              <ProductCard product={product} isFlashSale={true} />
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DailyDealsSection;
