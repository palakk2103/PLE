import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { FiMessageSquare, FiSearch, FiShield, FiEye, FiPlus, FiRefreshCw, FiArrowRight } from "react-icons/fi";
import { motion } from "framer-motion";
import api from "../../../../shared/utils/api";
import socketService from "../../../../shared/utils/socket";
import { senderLabel } from "../../../../shared/utils/rfqConversation";

const SCOPES = [
  { key: "participant", label: "My conversations", hint: "RFQs you raised, PLE-shop RFQs, brokered sourcing and your vendor lines", icon: FiMessageSquare },
  { key: "monitor", label: "Buyer ↔ vendor (monitor)", hint: "Conversations between a company and a vendor. You can read them; you are not a participant.", icon: FiEye },
  { key: "all", label: "All", hint: "Everything", icon: FiShield },
];

const MODE_LABEL = { vendor: "Buyer ↔ Vendor", ple: "PLE shop", brokered: "Brokered sourcing" };

const timeAgo = (d) => {
  if (!d) return "";
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/**
 * One inbox for B2B RFQ conversations. Each row shows the RFQ reference, the buyer company, the
 * vendor/shop, who raised the RFQ and who sent the last message, so nothing needs to be opened to tell them apart.
 */
const AdminRFQConversations = () => {
  const navigate = useNavigate();
  const [scope, setScope] = useState("participant");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get("/admin/rfq/conversations", { params: { scope, q: q || undefined } });
      setRows(res?.data?.conversations || []);
      setCounts(res?.data?.counts || {});
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [scope, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  // Live: the server pings the admin room whenever an RFQ conversation gets a message.
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const refresh = () => load();
    socket.emit("join_admin_room");
    socket.on("rfq_conversation_update", refresh);
    return () => {
      socket.off("rfq_conversation_update", refresh);
      socket.emit("leave_admin_room");
    };
  }, [load]);

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5 max-w-[1350px] mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
            <FiMessageSquare className="text-[#C07A3D]" /> RFQ Conversations
          </h1>
          <p className="text-sm text-gray-500 font-semibold mt-1">
            Every RFQ conversation with its sender, buyer, vendor/shop and RFQ reference. You are only a participant where the RFQ is routed to you.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-600 hover:bg-gray-50 flex items-center gap-1.5">
            <FiRefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button onClick={() => navigate("/ple-ops-desk/b2b-enquiries/raise")} className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm">
            <FiPlus className="w-3.5 h-3.5" /> Raise RFQ for a vendor
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          {SCOPES.map((s) => {
            const Icon = s.icon;
            const active = scope === s.key;
            const n = s.key === "all" ? (counts.participant || 0) + (counts.monitor || 0) : counts[s.key];
            return (
              <button key={s.key} title={s.hint} onClick={() => setScope(s.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${active ? "bg-[#C07A3D] text-white border-[#C07A3D] shadow-sm" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"}`}>
                <Icon className="w-3.5 h-3.5" /> {s.label}
                {n != null && <span className={`ml-1 px-1.5 rounded-full text-[10px] ${active ? "bg-white/25" : "bg-gray-100"}`}>{n}</span>}
              </button>
            );
          })}
        </div>
        <div className="relative w-full lg:w-80">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search RFQ, company, vendor, sender..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#C07A3D]" />
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 bg-gray-50 border-b border-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-500">
          <div className="col-span-2">RFQ</div>
          <div className="col-span-2">Buyer company</div>
          <div className="col-span-2">Vendor / shop</div>
          <div className="col-span-2">Raised by</div>
          <div className="col-span-3">Last message</div>
          <div className="col-span-1 text-right">Your role</div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-gray-400 text-sm font-semibold">Loading conversations...</div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm font-semibold">No conversations here.</div>
        ) : (
          <div className="divide-y divide-gray-100" data-testid="rfq-conversation-list">
            {rows.map((r) => (
              <button key={r.key} onClick={() => navigate(`/ple-ops-desk/b2b-enquiries/${r.id}`)}
                className="w-full text-left grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 px-5 py-4 hover:bg-amber-50/40 transition-colors group">
                <div className="md:col-span-2 min-w-0">
                  <p className="font-mono text-xs font-black text-[#C07A3D]">{r.rfqId}</p>
                  <p className="text-xs font-semibold text-gray-800 truncate">{r.item}</p>
                  <p className="text-[10px] text-gray-400 font-bold mt-0.5">{r.status}</p>
                </div>
                <div className="md:col-span-2 min-w-0">
                  <p className="text-xs font-bold text-gray-800 truncate">{r.companyName}</p>
                  <p className="text-[10px] text-gray-400 font-semibold">Buyer</p>
                </div>
                <div className="md:col-span-2 min-w-0">
                  <p className="text-xs font-bold text-gray-800 truncate">{r.counterpart}</p>
                  <p className="text-[10px] font-semibold text-gray-400">
                    {r.kind === "vendor" ? "Your private line (invited vendor)" : MODE_LABEL[r.mode]}
                  </p>
                </div>
                <div className="md:col-span-2 min-w-0">
                  {r.initiatedBy?.role === "SuperAdmin" ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-indigo-600 text-white">
                      <FiShield className="w-3 h-3" /> Super Admin
                    </span>
                  ) : null}
                  <p className="text-xs font-semibold text-gray-700 truncate mt-0.5">{r.initiatedBy?.name || "—"}</p>
                  {r.initiatedBy?.role !== "SuperAdmin" && <p className="text-[10px] text-gray-400 font-semibold">{r.initiatedBy?.roleLabel}</p>}
                </div>
                <div className="md:col-span-3 min-w-0">
                  {r.lastMessage ? (
                    <>
                      <p className={`text-[10px] font-black truncate ${r.lastMessage.senderType === "SuperAdmin" ? "text-indigo-600" : r.lastMessage.senderType === "Vendor" ? "text-emerald-700" : "text-gray-700"}`}>
                        {senderLabel(r.lastMessage)}
                        {r.lastMessage.isInternalNote && <span className="ml-1 px-1 rounded bg-amber-200 text-amber-800 text-[8px] uppercase">note</span>}
                      </p>
                      <p className="text-xs text-gray-600 truncate">{r.lastMessage.message}</p>
                      <p className="text-[10px] text-gray-400 font-semibold">{timeAgo(r.lastActivity)} · {r.messageCount} message{r.messageCount === 1 ? "" : "s"}</p>
                    </>
                  ) : (
                    <p className="text-xs text-gray-400 italic">No messages yet</p>
                  )}
                </div>
                <div className="md:col-span-1 flex md:flex-col md:items-end items-center justify-between gap-1">
                  <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${r.adminRole === "participant" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                    {r.adminRole === "participant" ? "Participant" : "Monitor"}
                  </span>
                  <FiArrowRight className="text-gray-300 group-hover:text-[#C07A3D]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default AdminRFQConversations;
