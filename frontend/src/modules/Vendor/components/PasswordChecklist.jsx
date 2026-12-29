import { FiCheck, FiCircle } from 'react-icons/fi';
import { passwordChecks } from '../utils/vendorPasswordRules';

const PasswordChecklist = ({ value }) => (
  <ul className="mt-2 space-y-1" data-testid="password-checklist">
    {passwordChecks(value).map((c) => (
      <li key={c.label} data-ok={c.ok} className={`flex items-center gap-1.5 text-[11px] ${c.ok ? 'text-green-700' : 'text-gray-500'}`}>
        {c.ok ? <FiCheck /> : <FiCircle className="text-[8px] mx-0.5" />} {c.label}
      </li>
    ))}
  </ul>
);

export default PasswordChecklist;
