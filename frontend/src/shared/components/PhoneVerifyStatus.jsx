import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../utils/api";

/** "Verified" or a link to verify, under the phone number. Nothing while SMS is not configured. */
const PhoneVerifyStatus = () => {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    api.get("/user/auth/phone/status").then((res) => setStatus(res?.data ?? res)).catch(() => {});
  }, []);
  if (!status?.enabled) return null;
  return status.verified
    ? <p className="mt-1 text-xs font-bold text-green-600">Phone number verified</p>
    : <Link to="/verify-phone" className="mt-1 inline-block text-xs font-bold text-[#7B0A0A] dark:text-red-400 underline">Verify phone number</Link>;
};

export default PhoneVerifyStatus;
