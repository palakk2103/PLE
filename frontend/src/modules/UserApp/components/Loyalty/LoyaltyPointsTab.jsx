import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  FiAward,
  FiTrendingUp,
  FiGift,
  FiShoppingBag,
  FiInfo,
  FiArrowUpRight,
  FiArrowDownLeft,
  FiChevronRight,
  FiZap,
} from "react-icons/fi";
import { useLoyaltyStore } from "../../../../shared/store/loyaltyStore";

const MILESTONE_STEP = 500;

const TYPE_LABELS = {
  earn: "Earned on purchase",
  redeem: "Redeemed at checkout",
  refund_adjustment: "Refund adjustment",
  admin_credit: "Credited by PLE",
  admin_debit: "Debited by PLE",
  bonus: "Bonus points",
  campaign_reward: "Campaign reward",
  reversal: "Points reversed",
};

const formatNumber = (n) => Number(n || 0).toLocaleString("en-IN");
const formatRupees = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const StatCard = ({ label, value, hint, dotClass }) => (
  <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
    <span className="text-gray-400 text-[10px] font-bold uppercase tracking-wider">{label}</span>
    <p className="text-2xl font-black text-gray-800 mt-1">{formatNumber(value)}</p>
    {hint && (
      <span className="text-[10px] text-gray-500 font-semibold mt-1 flex items-center gap-1">
        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
        {hint}
      </span>
    )}
  </div>
);

const LoyaltyPointsTab = ({ isB2BUser }) => {
  const {
    availablePoints,
    lifetimeEarned,
    lifetimeRedeemed,
    b2cLifetimeEarned,
    b2bLifetimeEarned,
    conversionRatio,
    discountValue,
    nextMilestone,
    rules,
    history,
    fetchHistory,
    fetchBalance,
  } = useLoyaltyStore();
  const [historyLoading, setHistoryLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    fetchBalance();
    fetchHistory(1, 5).finally(() => active && setHistoryLoading(false));
    return () => {
      active = false;
    };
  }, [fetchHistory, fetchBalance]);

  const milestoneStart = Math.max(0, nextMilestone - MILESTONE_STEP);
  const milestoneProgress = Math.min(
    100,
    Math.max(0, ((availablePoints - milestoneStart) / MILESTONE_STEP) * 100),
  );
  const pointsToMilestone = Math.max(0, nextMilestone - availablePoints);
  const minRedeem = rules?.minRedeemPoints || 0;
  const canRedeem = availablePoints >= minRedeem;
  const showSplit = isB2BUser || b2bLifetimeEarned > 0;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      {rules && rules.enabled === false && (
        <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-3 text-xs font-semibold">
          <FiInfo className="mt-0.5 shrink-0" />
          The loyalty programme is paused right now. Your points are safe and will be usable again once it resumes.
        </div>
      )}

      {/* Balance hero */}
      <div className="bg-gradient-to-br from-[#AE020B] to-[#7B0A0A] text-white rounded-3xl p-5 sm:p-6 shadow-lg relative overflow-hidden">
        <FiAward className="absolute -right-6 -top-6 text-[9rem] opacity-10" />
        <div className="relative space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-red-100 text-[11px] font-bold uppercase tracking-wider">Available points</span>
              <p className="text-4xl sm:text-5xl font-black leading-tight mt-1">{formatNumber(availablePoints)}</p>
              <p className="text-sm text-red-100 font-semibold mt-1">
                Worth <span className="text-white font-black">{formatRupees(discountValue)}</span> off your next order
              </p>
            </div>
            <span className="shrink-0 bg-white/15 backdrop-blur px-3 py-1 rounded-full text-[10px] font-bold">
              {conversionRatio} pts = ₹1
            </span>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-semibold text-red-100 mb-1.5">
              <span>Next milestone: {formatNumber(nextMilestone)} pts</span>
              <span>{formatNumber(pointsToMilestone)} to go</span>
            </div>
            <div className="h-2 bg-white/20 rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-white rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${milestoneProgress}%` }}
                transition={{ duration: 0.8, ease: "easeOut" }}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <Link
              to="/"
              className="flex-1 bg-white text-[#7B0A0A] text-sm font-bold py-2.5 rounded-xl flex items-center justify-center gap-2 hover:bg-red-50 transition-colors"
            >
              <FiShoppingBag /> Shop &amp; earn more
            </Link>
            <div className="flex-1 bg-white/10 border border-white/20 text-xs font-semibold py-2.5 px-3 rounded-xl flex items-center justify-center text-center">
              {canRedeem
                ? "Use your points on the checkout page"
                : `Earn ${formatNumber(minRedeem - availablePoints)} more points to start redeeming`}
            </div>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className={`grid gap-3 ${showSplit ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2"}`}>
        <StatCard label="Total earned" value={lifetimeEarned} hint="Lifetime rewards" dotClass="bg-emerald-500" />
        <StatCard label="Total redeemed" value={lifetimeRedeemed} hint="Used as discounts" dotClass="bg-[#7B0A0A]" />
        {showSplit && (
          <>
            <StatCard label="Retail earned" value={b2cLifetimeEarned} hint="B2C shopping" dotClass="bg-blue-500" />
            <StatCard label="Business earned" value={b2bLifetimeEarned} hint="B2B purchases" dotClass="bg-purple-500" />
          </>
        )}
      </div>

      {/* How it works */}
      {rules && (
        <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
          <h3 className="font-extrabold text-gray-800 text-sm mb-3">How it works</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                icon: FiTrendingUp,
                title: "Earn",
                text: `${formatNumber(rules.purchaseToPointsRatio)} points for every ${formatRupees(rules.purchaseAmountUnit)} you spend`,
              },
              {
                icon: FiGift,
                title: "Redeem",
                text: `${conversionRatio} points = ₹1 off. Minimum ${formatNumber(minRedeem)} points per order`,
              },
              {
                icon: FiZap,
                title: "Save",
                text: `Cover up to ${rules.maxRedemptionPercent}% of your order value with points`,
              },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex items-start gap-3 bg-gray-50 rounded-xl p-3">
                <div className="w-9 h-9 shrink-0 rounded-xl bg-red-50 text-[#7B0A0A] flex items-center justify-center">
                  <Icon />
                </div>
                <div>
                  <p className="text-xs font-black text-gray-800">{title}</p>
                  <p className="text-[11px] text-gray-500 font-medium leading-snug mt-0.5">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent activity */}
      <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex justify-between items-center">
          <div>
            <h3 className="font-extrabold text-gray-800 text-sm">Recent activity</h3>
            <p className="text-[11px] text-gray-500 mt-0.5">Your latest points earned and spent</p>
          </div>
          <Link
            to="/loyalty-history"
            className="text-xs font-bold text-[#7B0A0A] hover:underline flex items-center gap-0.5"
          >
            View all <FiChevronRight />
          </Link>
        </div>

        {historyLoading && history.length === 0 ? (
          <div className="divide-y divide-gray-100">
            {[0, 1, 2].map((i) => (
              <div key={i} className="p-4 flex items-center gap-3 animate-pulse">
                <div className="w-10 h-10 rounded-xl bg-gray-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/2 bg-gray-100 rounded" />
                  <div className="h-2.5 w-1/3 bg-gray-100 rounded" />
                </div>
                <div className="h-4 w-12 bg-gray-100 rounded" />
              </div>
            ))}
          </div>
        ) : history.length === 0 ? (
          <div className="py-10 px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#7B0A0A] flex items-center justify-center mx-auto text-2xl">
              <FiAward />
            </div>
            <p className="text-sm font-bold text-gray-700 mt-3">No points activity yet</p>
            <p className="text-xs text-gray-500 mt-1">Place your first order to start earning rewards.</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {history.slice(0, 5).map((item) => {
              const isCredit = item.earnedPoints > 0;
              const points = isCredit ? item.earnedPoints : item.redeemedPoints;
              return (
                <li key={item._id} className="p-4 flex items-center gap-3 hover:bg-gray-50/70 transition-colors">
                  <div
                    className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${
                      isCredit ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                    }`}
                  >
                    {isCredit ? <FiArrowDownLeft /> : <FiArrowUpRight />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-800 truncate">
                      {item.description || TYPE_LABELS[item.type] || "Points update"}
                    </p>
                    <p className="text-[11px] text-gray-400 font-semibold mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span>{formatDate(item.date)}</span>
                      {item.orderId && (
                        <Link
                          to={`/orders/${item.orderId}`}
                          className="font-mono text-[#7B0A0A] hover:underline"
                        >
                          #{item.orderId}
                        </Link>
                      )}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-sm font-black ${isCredit ? "text-emerald-600" : "text-rose-600"}`}>
                      {isCredit ? "+" : "−"}
                      {formatNumber(points)}
                    </p>
                    <p className="text-[10px] text-gray-400 font-bold">Bal {formatNumber(item.balance)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </motion.div>
  );
};

export default LoyaltyPointsTab;
