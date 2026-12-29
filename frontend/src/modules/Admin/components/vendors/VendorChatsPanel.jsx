import { useEffect, useState, useRef, useCallback } from 'react';
import { FiMessageSquare, FiSearch, FiRefreshCw, FiSend, FiLock, FiSlash } from 'react-icons/fi';
import api from '../../../../shared/utils/api';
import toast from 'react-hot-toast';

const fmtWhen = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const VendorChatsPanel = ({ vendorId, storeName }) => {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedThread, setSelectedThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const fetchThreads = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const params = { vendorId, limit: 50 };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const res = await api.get('/admin/chat-hub/threads', { params });
      const data = res?.data?.data || res?.data || {};
      const list = data.threads || [];
      setThreads(list);
      if (list.length > 0 && !selectedThread) {
        setSelectedThread(list[0]);
      }
    } catch {
      toast.error('Failed to load vendor chats.');
    } finally {
      setLoading(false);
    }
  }, [vendorId, statusFilter, search]);

  useEffect(() => {
    fetchThreads();
  }, [fetchThreads]);

  const fetchMessages = useCallback(async (threadId) => {
    if (!threadId) return;
    setLoadingMsgs(true);
    try {
      const res = await api.get(`/admin/chat-hub/threads/${threadId}/messages`);
      const data = res?.data?.data || res?.data || {};
      setMessages(data.messages || []);
      if (data.thread) setSelectedThread(data.thread);
    } catch {
      toast.error('Failed to load messages.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (selectedThread?._id) {
      fetchMessages(selectedThread._id);
    } else {
      setMessages([]);
    }
  }, [selectedThread?._id, fetchMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendAdminReply = async (e) => {
    e.preventDefault();
    if (!reply.trim() || !selectedThread?._id || sending) return;
    setSending(true);
    try {
      const res = await api.post(`/admin/chat-hub/threads/${selectedThread._id}/messages`, {
        message: reply.trim(),
      });
      const created = res?.data?.data || res?.data;
      if (created) {
        setMessages((prev) => [...prev, created]);
      }
      setReply('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <FiMessageSquare className="text-indigo-600" />
            {storeName ? `${storeName} — Conversations` : 'Store Conversations'}
          </h2>
          <p className="text-xs text-gray-500">
            All customer and B2B chats allotted to this store, each with its unique Chat ID.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchThreads}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 hover:bg-gray-50 inline-flex items-center gap-1.5"
        >
          <FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col md:flex-row h-[540px]">
        {/* Left Thread List */}
        <div className="w-full md:w-80 border-b md:border-b-0 md:border-r border-gray-200 flex flex-col bg-gray-50/50">
          <div className="p-3 border-b border-gray-200 bg-white space-y-2">
            <div className="relative">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Chat ID or customer..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            <div className="flex gap-1">
              {['all', 'active', 'resolved', 'closed'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold capitalize ${
                    statusFilter === st ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
            {loading && threads.length === 0 ? (
              <p className="p-6 text-center text-xs text-gray-400">Loading chats...</p>
            ) : threads.length === 0 ? (
              <p className="p-6 text-center text-xs text-gray-400">No chats found for this store.</p>
            ) : (
              threads.map((t) => {
                const active = selectedThread?._id === t._id;
                return (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => setSelectedThread(t)}
                    className={`w-full text-left p-3 transition-colors border-l-4 ${
                      active ? 'bg-white border-l-indigo-600' : 'border-l-transparent hover:bg-gray-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {t.chatCode || `CHT-${String(t._id).slice(-6).toUpperCase()}`}
                      </span>
                      <span className="text-[10px] text-gray-400">{fmtWhen(t.lastActivity)}</span>
                    </div>
                    <p className="text-xs font-bold text-gray-800 truncate">
                      {t.customerName || 'Customer'}
                      {t.productName ? ` · ${t.productName}` : ''}
                    </p>
                    <p className="text-[11px] text-gray-500 truncate mt-0.5">{t.lastMessage || 'No messages yet'}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Message Viewer */}
        <div className="flex-1 flex flex-col bg-white min-w-0">
          {!selectedThread ? (
            <div className="flex-1 flex items-center justify-center text-xs text-gray-400">
              Select a conversation to view messages
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-2 bg-gray-50/40">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {selectedThread.chatCode || `CHT-${String(selectedThread._id).slice(-6).toUpperCase()}`}
                    </span>
                    <p className="text-sm font-bold text-gray-800 truncate">
                      {selectedThread.customerName || 'Customer'}
                    </p>
                    {selectedThread.isBlocked && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold inline-flex items-center gap-1">
                        <FiSlash className="text-[10px]" /> Blocked
                      </span>
                    )}
                    {['resolved', 'closed'].includes(selectedThread.status) && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-semibold inline-flex items-center gap-1">
                        <FiLock className="text-[10px]" /> {selectedThread.status}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {selectedThread.productName ? `Product: ${selectedThread.productName} · ` : ''}
                    Started {fmtWhen(selectedThread.startedAt || selectedThread.createdAt)}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {loadingMsgs ? (
                  <p className="text-center text-xs text-gray-400">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-gray-400">No messages in this conversation.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id || m._id} className={`flex ${m.sender === 'vendor' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-xl px-3 py-2 text-xs ${
                          m.sender === 'vendor'
                            ? 'bg-purple-50 text-gray-800 border border-purple-100'
                            : m.sender === 'admin'
                            ? 'bg-amber-50 text-amber-950 border border-amber-200'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        <p className="text-[10px] font-bold uppercase text-gray-400 mb-0.5">{m.sender}</p>
                        <p className="whitespace-pre-wrap break-words">{m.message}</p>
                        <p className="text-[10px] text-gray-400 mt-1">{fmtWhen(m.createdAt || m.time)}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSendAdminReply} className="p-3 border-t border-gray-200 flex items-center gap-2">
                <input
                  type="text"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Send admin intervention message..."
                  className="flex-1 px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="submit"
                  disabled={!reply.trim() || sending}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <FiSend /> Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default VendorChatsPanel;
