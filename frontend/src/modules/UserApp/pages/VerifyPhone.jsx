import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import MobileLayout from "../components/Layout/MobileLayout";
import PageTransition from "../../../shared/components/PageTransition";
import api from "../../../shared/utils/api";

const INPUT = "w-full rounded-xl border-2 border-gray-200 dark:border-neutral-700 bg-white dark:bg-[#111] text-gray-900 dark:text-white px-4 py-3 outline-none focus:border-[#7B0A0A]";
const BUTTON = "w-full rounded-xl bg-[#7B0A0A] py-3 font-bold text-white disabled:opacity-50";

const VerifyPhone = () => {
  const navigate = useNavigate();
  const { state } = useLocation();
  const next = state?.next || "/profile";
  const [status, setStatus] = useState(null);
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    api.get("/user/auth/phone/status")
      .then((res) => {
        const data = res?.data ?? res;
        setStatus(data);
        setPhone(data?.phone || "");
      })
      .catch(() => setStatus({ enabled: false }));
  }, []);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const res = await api.post("/user/auth/phone/send-otp", { phone });
      setSentTo((res?.data ?? res)?.phone || phone);
      setCode("");
      setWait(60);
      toast.success("Code sent by SMS");
    } catch {
      // the API client already shows the message
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/user/auth/phone/verify", { otp: code });
      toast.success("Phone number verified");
      navigate(next, { replace: true });
    } catch {
      // the API client already shows the message
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageTransition>
      <MobileLayout showBottomNav={false}>
        <div className="w-full max-w-md mx-auto px-4 py-8" data-testid="verify-phone">
          <h1 className="text-2xl font-black text-gray-900 dark:text-white mb-2">Verify your phone number</h1>

          {!status && <p className="text-gray-500">Loading...</p>}
          {status && !status.enabled && <p className="text-gray-600 dark:text-gray-300">Phone verification is not available yet.</p>}
          {status?.enabled && status.verified && <p className="text-green-600 font-bold">{status.phone} is verified.</p>}

          {status?.enabled && !status.verified && !sentTo && (
            <form onSubmit={send} className="space-y-3">
              <p className="text-sm text-gray-600 dark:text-gray-400">We will send a 6-digit code by SMS.</p>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                readOnly={Boolean(status.phone)}
                inputMode="numeric"
                placeholder="10-digit mobile number"
                aria-label="Mobile number"
                className={INPUT}
              />
              <button type="submit" disabled={busy || phone.length !== 10} className={BUTTON}>Send code</button>
            </form>
          )}

          {status?.enabled && !status.verified && sentTo && (
            <form onSubmit={verify} className="space-y-3">
              <p className="text-sm text-gray-600 dark:text-gray-400">Enter the code sent to {sentTo}.</p>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6-digit code"
                aria-label="Code"
                className={`${INPUT} tracking-[0.4em] text-center`}
              />
              <button type="submit" disabled={busy || code.length !== 6} className={BUTTON}>Verify</button>
              <button type="button" onClick={send} disabled={busy || wait > 0} className="w-full py-2 text-sm font-bold text-[#7B0A0A] dark:text-red-400 disabled:text-gray-400">
                {wait > 0 ? `Send again in ${wait}s` : "Send again"}
              </button>
            </form>
          )}

          <button type="button" onClick={() => navigate(next, { replace: true })} className="w-full mt-4 py-2 text-sm text-gray-500">
            {status?.verified || !status?.enabled ? "Continue" : "Skip for now"}
          </button>
        </div>
      </MobileLayout>
    </PageTransition>
  );
};

export default VerifyPhone;
