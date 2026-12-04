import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

/** Company-wide switch: must every purchase be placed against a company PO? */
const PoRequiredSetting = ({ load, save }) => {
  const [required, setRequired] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    load().then((res) => { if (active) setRequired(!!res?.data?.poRequired); }).catch(() => {});
    return () => { active = false; };
  }, [load]);

  if (required === null) return null;

  const toggle = async () => {
    try {
      setSaving(true);
      await save({ poRequired: !required });
      setRequired(!required);
      toast.success(!required ? 'A PO is now required for every purchase.' : 'A PO is now optional.');
    } catch {
      // The API client shows the server's reason.
    } finally {
      setSaving(false);
    }
  };

  return (
    <label data-testid="po-required-setting" className="flex items-start gap-3 bg-white border border-gray-200 rounded-xl p-4 cursor-pointer">
      <input type="checkbox" className="mt-1" checked={required} disabled={saving} onChange={toggle} />
      <span>
        <span className="block text-sm font-semibold text-gray-800">Require a PO for every purchase</span>
        <span className="block text-xs text-gray-500">
          When on, cart, chat offer, Source Now and RFQ purchases by your company cannot be placed without an eligible PO.
        </span>
      </span>
    </label>
  );
};

export default PoRequiredSetting;
