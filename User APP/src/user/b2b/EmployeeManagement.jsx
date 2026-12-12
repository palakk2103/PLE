import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Search, Plus, Edit2, DollarSign, ShoppingBag, UserX, UserCheck, AlertTriangle } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { Checkbox } from '../../kit/web';
import { TextField, Select } from '../../kit/form';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { EMPLOYEE_PERMISSIONS, allPermissionsOn, normalizePermissions } from '../../modules/B2BAdmin/constants/permissions';
import { B2BShell } from './B2BShell';
import { money, Card, Empty, PageTitle, Pager } from './purchaseUi';

const PAGE = 10;
const inr = (v) => (v ? `₹${Number(v).toLocaleString('en-IN')}` : 'Unlimited');
const Label = ({ children }) => <Text className="text-sm font-medium text-gray-700 mb-1">{children}</Text>;
const Hint = ({ children }) => <Text className="text-[11px] text-gray-500 mt-1">{children}</Text>;
const EMPTY_FORM = { id: null, firstName: '', lastName: '', email: '', phone: '', password: '', department: '', designation: '', status: 'Active', b2bWalletBalance: 0, b2bSpendingLimit: 0, b2bPerOrderSpendingLimit: 0, b2bPermissions: allPermissionsOn() };

export const employeeToForm = (e) => ({
  id: e._id, firstName: e.firstName, lastName: e.lastName, email: e.email, phone: e.phone || '', password: '',
  department: e.department || '', designation: e.designation || '', status: e.isActive === false ? 'Inactive' : 'Active',
  b2bWalletBalance: e.b2bWalletBalance || 0, b2bSpendingLimit: e.b2bSpendingLimit || 0, b2bPerOrderSpendingLimit: e.b2bPerOrderSpendingLimit || 0,
  b2bPermissions: normalizePermissions(e.b2bPermissions),
});

/** The web's add / edit employee modal. */
export function EmployeeFormSheet({ open, onClose, editing, initial }) {
  const { createEmployee, updateEmployee, isLoading } = useB2BAdminStore();
  const [form, setForm] = useState(EMPTY_FORM);
  useEffect(() => { if (open) setForm(initial || EMPTY_FORM); }, [open, initial]);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async () => {
    const ok = editing ? await updateEmployee(form.id, form) : await createEmployee(form);
    if (ok) onClose();
  };
  return (
    <BottomSheet open={open} onClose={onClose} title={editing ? 'Edit Employee' : 'Add New Employee'}
      footer={(
        <View className="flex-row justify-end gap-3">
          <Pressable onPress={onClose} className="px-4 py-2.5 bg-gray-50 rounded-lg"><Text className="text-gray-600">Cancel</Text></Pressable>
          <Pressable onPress={submit} disabled={isLoading} className={`px-4 py-2.5 bg-[#D71920] rounded-lg flex-row items-center gap-2 ${isLoading ? 'opacity-60' : ''}`}>
            {isLoading ? <Spinner size={14} /> : null}<Text className="text-white font-medium">{editing ? 'Save Changes' : 'Create Employee'}</Text>
          </Pressable>
        </View>
      )}
    >
      <View className="gap-4">
        <View className="flex-row gap-3">
          <View className="flex-1"><Label>First Name *</Label><TextField value={form.firstName} onChangeText={set('firstName')} /></View>
          <View className="flex-1"><Label>Last Name *</Label><TextField value={form.lastName} onChangeText={set('lastName')} /></View>
        </View>
        <View><Label>Email *</Label><TextField value={form.email} onChangeText={set('email')} editable={!editing} keyboardType="email-address" autoCapitalize="none" /></View>
        <View><Label>Phone</Label><TextField value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" /></View>
        <View><Label>Password {editing ? '(Leave blank to keep)' : '*'}</Label><TextField value={form.password} onChangeText={set('password')} secure /></View>
        <View className="flex-row gap-3">
          <View className="flex-1"><Label>Department</Label><TextField value={form.department} onChangeText={set('department')} /></View>
          <View className="flex-1"><Label>Designation</Label><TextField value={form.designation} onChangeText={set('designation')} /></View>
        </View>
        <View><Label>Status</Label><Select value={form.status} onChange={set('status')} options={['Active', 'Inactive', 'Suspended']} title="Status" /></View>
        <View><Label>Monthly Spending Limit (₹) (0 for unlimited)</Label><TextField value={String(form.b2bSpendingLimit ?? '')} onChangeText={set('b2bSpendingLimit')} keyboardType="number-pad" /><Hint>Total of all orders in a calendar month, any payment method.</Hint></View>
        <View><Label>Per-order Limit (₹) (0 for unlimited)</Label><TextField value={String(form.b2bPerOrderSpendingLimit ?? '')} onChangeText={set('b2bPerOrderSpendingLimit')} keyboardType="number-pad" /><Hint>Maximum total of a single order (incl. GST).</Hint></View>
        <View className="border-t border-gray-100 pt-4">
          <Label>Access &amp; permissions</Label>
          <Text className="text-[11px] text-gray-500 mb-2">What this employee may do. Turned-off modules are hidden from them and blocked on the server.</Text>
          <View className="gap-2">
            {EMPLOYEE_PERMISSIONS.map((p) => {
              const on = form.b2bPermissions?.[p.key] !== false;
              const toggle = () => setForm((f) => ({ ...f, b2bPermissions: { ...f.b2bPermissions, [p.key]: !on } }));
              return (
                <Pressable key={p.key} onPress={toggle} className="flex-row items-start gap-2 p-2 rounded-lg border border-gray-200">
                  <View className="mt-0.5"><Checkbox checked={on} onChange={toggle} color="#D71920" accessibilityLabel={p.label} /></View>
                  <View className="flex-1"><Text className="text-sm text-gray-800">{p.label}</Text><Text className="text-[11px] text-gray-500">{p.description}</Text></View>
                </Pressable>
              );
            })}
          </View>
        </View>
        {!editing ? <View><Label>Initial Wallet Allotment (₹)</Label><TextField value={String(form.b2bWalletBalance ?? '')} onChangeText={set('b2bWalletBalance')} keyboardType="number-pad" /></View> : null}
      </View>
    </BottomSheet>
  );
}

/** The web's allot-funds modal. */
export function AllotSheet({ target, onClose }) {
  const { allotEmployeeWallet, isLoading } = useB2BAdminStore();
  const [amount, setAmount] = useState('');
  useEffect(() => { setAmount(''); }, [target]);
  const submit = async () => { if (!(Number(amount) >= 1)) return; if (await allotEmployeeWallet(target.id, Number(amount))) onClose(); };
  return (
    <BottomSheet open={!!target} onClose={onClose} title="Allot Wallet Funds"
      footer={(
        <View className="flex-row justify-end gap-3">
          <Pressable onPress={onClose} className="px-4 py-2.5 bg-gray-50 rounded-lg"><Text className="text-gray-600">Cancel</Text></Pressable>
          <Pressable onPress={submit} disabled={isLoading || !(Number(amount) >= 1)} className={`px-4 py-2.5 bg-[#D71920] rounded-lg flex-row items-center gap-2 ${isLoading || !(Number(amount) >= 1) ? 'opacity-60' : ''}`}>
            {isLoading ? <Spinner size={14} /> : null}<Text className="text-white font-medium">Confirm Allotment</Text>
          </Pressable>
        </View>
      )}
    >
      <View className="gap-4">
        <Text className="text-sm text-gray-600">Allotting wallet funds to <Text className="text-sm font-bold text-gray-800">{target?.name}</Text> from the company wallet.</Text>
        <View><Label>Amount to Allot (₹) *</Label><TextField value={amount} onChangeText={setAmount} keyboardType="number-pad" /></View>
      </View>
    </BottomSheet>
  );
}

/** Port of B2BAdmin/pages/EmployeeManagement.jsx (the web's table becomes cards, 10 a page as in its DataTable). */
export function EmployeeManagement() {
  const navigate = useNavigate();
  const { employees, fetchEmployees, updateEmployee, deleteEmployee, isLoading } = useB2BAdminStore();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [allot, setAllot] = useState(null);
  const [deactivate, setDeactivate] = useState(null);

  useEffect(() => { fetchEmployees(); }, [fetchEmployees]);
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return (employees || []).filter((e) => `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) || String(e.email || '').toLowerCase().includes(q) || (e.department && e.department.toLowerCase().includes(q)));
  }, [employees, query]);
  useEffect(() => { setPage(1); }, [query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);

  return (
    <B2BShell>
      <View className="gap-3">
        <PageTitle title="Employee Management" sub="Manage your company's employees and their access." />
        <Pressable onPress={() => { setEditing(null); setFormOpen(true); }} className="self-start flex-row items-center px-4 py-2 bg-[#D71920] rounded-lg"><Plus size={16} color="#FFFFFF" /><Text className="text-white font-medium ml-2">Add Employee</Text></Pressable>
      </View>
      <Card className="p-4 gap-4">
        <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search employees by name, email, or department..." />
        {isLoading && !(employees || []).length ? <View className="items-center py-12"><Spinner size={30} color="#D71920" /></View> : !filtered.length ? <Empty>No employees found matching your criteria.</Empty> : shown.map((row) => (
          <View key={row._id} className="border border-gray-100 rounded-xl p-3 gap-3">
            <View className="flex-row items-center gap-3">
              <View className="w-9 h-9 rounded-full bg-blue-100 items-center justify-center"><Text className="text-blue-700 font-bold text-xs">{row.firstName?.charAt(0) || ''}{row.lastName?.charAt(0) || ''}</Text></View>
              <View className="flex-1">
                <Text className="font-medium text-gray-800 dark:text-white">{row.firstName} {row.lastName}</Text>
                <Text className="text-xs text-gray-500">{row.email}</Text>
              </View>
              <View className={`px-2.5 py-1 rounded-full ${row.isActive ? 'bg-green-100' : 'bg-red-100'}`}><Text className={`text-xs font-medium ${row.isActive ? 'text-green-700' : 'text-red-700'}`}>{row.isActive ? 'Active' : 'Inactive'}</Text></View>
            </View>
            <View className="flex-row flex-wrap gap-y-2">
              {[['Department', row.department || '-'], ['Designation', row.designation || '-'], ['Allotted', money(row.wallet?.allotted)], ['Used', money(row.wallet?.used)], ['Refunded', money(row.wallet?.refunded)], ['Available', money(row.b2bWalletBalance)]].map(([k, v]) => (
                <View key={k} style={{ width: '33%' }}><Text className="text-[10px] uppercase text-gray-500">{k}</Text><Text className="text-sm text-gray-800 dark:text-gray-200" numberOfLines={1}>{v}</Text></View>
              ))}
            </View>
            {row.wallet && row.wallet.reconciled === false ? (
              <View className="flex-row items-start gap-1"><AlertTriangle size={11} color="#B45309" /><Text className="text-[11px] text-amber-700 flex-1">Does not match history. Wallet history totals {money(row.wallet.ledgerBalance)}. Difference {money(row.wallet.difference)}. Nothing has been changed; please contact PLE support.</Text></View>
            ) : null}
            <Text className="text-xs text-gray-700"><Text className="text-xs text-gray-500">Monthly:</Text> <Text className="text-xs font-semibold">{inr(row.b2bSpendingLimit)}</Text>   <Text className="text-xs text-gray-500">Per order:</Text> <Text className="text-xs font-semibold">{inr(row.b2bPerOrderSpendingLimit)}</Text></Text>
            <View className="flex-row gap-2 border-t border-gray-100 pt-2">
              <Pressable onPress={() => navigate(`/b2b-dashboard/employees/${row._id}`)} className="p-2 rounded-lg bg-gray-50" accessibilityLabel="View employee profile"><ShoppingBag size={16} color="#374151" /></Pressable>
              <Pressable onPress={() => setAllot({ id: row._id, name: `${row.firstName} ${row.lastName}` })} className="p-2 rounded-lg bg-blue-50" accessibilityLabel="Allot Funds"><DollarSign size={16} color="#2563EB" /></Pressable>
              <Pressable onPress={() => { setEditing(employeeToForm(row)); setFormOpen(true); }} className="p-2 rounded-lg bg-green-50" accessibilityLabel="Edit"><Edit2 size={16} color="#16A34A" /></Pressable>
              {row.isActive === false
                ? <Pressable onPress={() => updateEmployee(row._id, { status: 'Active' })} className="p-2 rounded-lg bg-emerald-50" accessibilityLabel="Reactivate"><UserCheck size={16} color="#059669" /></Pressable>
                : <Pressable onPress={() => setDeactivate({ id: row._id, name: `${row.firstName} ${row.lastName}` })} className="p-2 rounded-lg bg-red-50" accessibilityLabel="Deactivate"><UserX size={16} color="#DC2626" /></Pressable>}
            </View>
          </View>
        ))}
        {filtered.length > PAGE ? <Pager page={page} pages={pages} total={filtered.length} onChange={setPage} /> : null}
      </Card>

      <EmployeeFormSheet open={formOpen} onClose={() => setFormOpen(false)} editing={!!editing} initial={editing} />
      <AllotSheet target={allot} onClose={() => setAllot(null)} />
      <ConfirmSheet
        open={!!deactivate}
        title="Deactivate Employee"
        message={`Deactivate ${deactivate?.name}? They will no longer be able to log in or buy. Their orders, returns and wallet history are kept, and you can reactivate them later.`}
        confirmLabel="Deactivate"
        danger
        onCancel={() => setDeactivate(null)}
        onConfirm={async () => { await deleteEmployee(deactivate.id); setDeactivate(null); }}
      />
    </B2BShell>
  );
}

export default EmployeeManagement;
