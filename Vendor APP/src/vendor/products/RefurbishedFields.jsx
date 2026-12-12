import { Pressable, View } from 'react-native';
import { SlidersHorizontal, Settings, CheckSquare, Percent, FileText } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { CONDITIONS, GRADES, WARRANTY_OPTIONS, COSMETIC_CONDITIONS, FUNCTIONAL_CONDITIONS } from '../../modules/Vendor/utils/refurbishedConstants';

function Head({ icon: Icon, children }) {
  return (
    <View className="flex-row items-center gap-1.5 mb-2">
      <Icon size={15} color="#AE020B" />
      <Text className="text-sm font-bold text-gray-800 dark:text-white">{children}</Text>
    </View>
  );
}

function Label({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

function Check({ label, checked, onChange }) {
  return (
    <Pressable onPress={() => onChange(!checked)} className="flex-row items-center gap-2.5 py-1.5">
      <Checkbox checked={checked} onChange={onChange} accessibilityLabel={label} />
      <Text className="text-xs text-gray-700 dark:text-gray-300 flex-1">{label}</Text>
    </Pressable>
  );
}

const YEARS = Array.from({ length: 10 }, (_, i) => String(new Date().getFullYear() - i));

/**
 * Port of Vendor/components/Refurbished/RefurbishedFieldsSection. `set(name, value)`
 * stands in for the web's synthetic change events. The web's side "storefront
 * live preview" card is left out on the phone.
 */
export function RefurbishedFields({ form, set }) {
  const {
    condition = 'brand_new', refurbishedGrade = '', refurbishedWarrantyDuration = 'none', deviceHealthBattery = 100,
    deviceHealthCosmetic = 'excellent', deviceHealthFunctional = 'fully_working', isTested = false, isFullyFunctional = false,
    isCertified = false, refurbishedOriginalMrp = '', refurbishedSellingPrice = '', accessoryCharger = false, accessoryBox = false,
    accessoryOthers = false, cosmeticDamageNotes = '', productAgeMonths = '', purchaseYear = '', repairHistory = '',
  } = form;
  const mrp = Number(refurbishedOriginalMrp);
  const sell = Number(refurbishedSellingPrice);

  return (
    <View className="gap-3">
      <View>
        <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Product Condition Settings</Text>
        <Text className="text-xs text-gray-500 mt-0.5">Specify if this is a brand new, refurbished, renewed, or open-box item and configure its specs.</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2">
        {Object.values(CONDITIONS).map((c) => {
          const on = condition === c.value;
          return (
            <Pressable key={c.value} onPress={() => set('condition', c.value)} style={{ width: '48.5%' }} className={`p-3 rounded-xl border-2 ${on ? 'border-[#AE020B] bg-red-50/40 dark:bg-red-950/20' : 'border-gray-200 dark:border-zinc-800'}`}>
              <View className={`self-start px-2 py-0.5 rounded mb-1.5 ${on ? 'bg-[#AE020B]' : 'bg-gray-100 dark:bg-white/10'}`}>
                <Text className={`text-[10px] font-bold uppercase ${on ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>{c.label}</Text>
              </View>
              <Text className="text-[11px] text-gray-500">{c.description}</Text>
            </Pressable>
          );
        })}
      </View>

      {condition !== 'brand_new' ? (
        <View className="gap-4 p-3.5 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10">
          <View>
            <Head icon={SlidersHorizontal}>Condition Grading & Warranty</Head>
            <Label>Certified Cosmetic Grade *</Label>
            <View className="gap-2">
              {Object.values(GRADES).map((g) => {
                const on = refurbishedGrade === g.value;
                return (
                  <Pressable key={g.value} onPress={() => set('refurbishedGrade', g.value)} className={`p-3 rounded-lg border ${on ? 'border-[#AE020B] bg-red-50/40 dark:bg-red-950/20' : 'border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'}`}>
                    <Text className="text-xs font-bold text-gray-900 dark:text-white">{g.label}</Text>
                    <Text className="text-[11px] text-gray-500 mt-0.5">{g.description}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View className="mt-3">
              <Label>Warranty Provided *</Label>
              <Select value={refurbishedWarrantyDuration} onChange={(v) => set('refurbishedWarrantyDuration', v)} options={WARRANTY_OPTIONS} title="Warranty" />
            </View>
          </View>

          <View className="gap-3">
            <Head icon={Settings}>Hardware Health Diagnostics</Head>
            {condition !== 'open_box' ? (
              <View>
                <Label>Battery Health (Maximum Capacity %)</Label>
                <View className="flex-row items-center gap-2">
                  {[80, 85, 90, 95, 100].map((v) => (
                    <Pressable key={v} onPress={() => set('deviceHealthBattery', v)} className={`px-2.5 py-1.5 rounded-lg border ${Number(deviceHealthBattery) === v ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-300 dark:border-zinc-700'}`}>
                      <Text className={`text-xs font-bold ${Number(deviceHealthBattery) === v ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{v}%</Text>
                    </Pressable>
                  ))}
                  <View className="flex-1">
                    <TextField
                      value={String(deviceHealthBattery)}
                      onChangeText={(v) => set('deviceHealthBattery', v === '' ? '' : Math.max(50, Math.min(100, Number(v) || 50)))}
                      keyboardType="number-pad"
                      maxLength={3}
                    />
                  </View>
                </View>
              </View>
            ) : null}
            <View>
              <Label>Cosmetic Condition Details</Label>
              <Select value={deviceHealthCosmetic} onChange={(v) => set('deviceHealthCosmetic', v)} options={COSMETIC_CONDITIONS} title="Cosmetic condition" />
            </View>
            <View>
              <Label>Functional Performance State</Label>
              <Select value={deviceHealthFunctional} onChange={(v) => set('deviceHealthFunctional', v)} options={FUNCTIONAL_CONDITIONS} title="Functional state" />
            </View>
          </View>

          <View>
            <Head icon={CheckSquare}>Testing & Verification</Head>
            <Check label="Diagnostic tests completed (30+ points checklist)" checked={isTested} onChange={(v) => set('isTested', v)} />
            <Check label="100% Fully Functional verified" checked={isFullyFunctional} onChange={(v) => set('isFullyFunctional', v)} />
            <Check label="Certified Refurbished / Inspected badge" checked={isCertified} onChange={(v) => set('isCertified', v)} />
          </View>
          <View>
            <Head icon={CheckSquare}>Box & Accessories Included</Head>
            <Check label="Compatible / OEM Charger included" checked={accessoryCharger} onChange={(v) => set('accessoryCharger', v)} />
            <Check label="Original retail box (or premium replacement box)" checked={accessoryBox} onChange={(v) => set('accessoryBox', v)} />
            <Check label="Other components (earphones, cables, guides)" checked={accessoryOthers} onChange={(v) => set('accessoryOthers', v)} />
          </View>

          <View className="gap-3">
            <Head icon={Percent}>Refurbished Pricing & Smart Savings</Head>
            <View className="flex-row gap-2">
              <View className="flex-1"><Label>Original MRP (New) (₹)</Label><TextField value={String(refurbishedOriginalMrp)} onChangeText={(v) => set('refurbishedOriginalMrp', v)} keyboardType="decimal-pad" placeholder="e.g., 69999" /></View>
              <View className="flex-1"><Label>Refurbished Price (₹)</Label><TextField value={String(refurbishedSellingPrice)} onChangeText={(v) => set('refurbishedSellingPrice', v)} keyboardType="decimal-pad" placeholder="e.g., 44999" /></View>
            </View>
            {mrp && sell && mrp > sell ? (
              <View className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 flex-row justify-between">
                <Text className="text-xs font-semibold text-emerald-800">Smart Discount Applied:</Text>
                <Text className="text-xs font-bold text-emerald-700">Save ₹{(mrp - sell).toLocaleString()} ({Math.round(((mrp - sell) / mrp) * 100)}% Off)</Text>
              </View>
            ) : null}
          </View>

          <View className="gap-3">
            <Head icon={FileText}>Cosmetic notes & usage metadata</Head>
            <View className="flex-row gap-2">
              <View className="flex-1"><Label>Usage (Months)</Label><TextField value={String(productAgeMonths)} onChangeText={(v) => set('productAgeMonths', v)} keyboardType="number-pad" placeholder="e.g., 8" /></View>
              <View className="flex-1"><Label>Purchase Year</Label><Select value={String(purchaseYear || '')} onChange={(v) => set('purchaseYear', v)} options={[{ value: '', label: 'Select Year' }, ...YEARS]} title="Purchase year" /></View>
            </View>
            <View><Label>Minor Cosmetic Flaws / Scratches Detail</Label><TextField multiline value={cosmeticDamageNotes} onChangeText={(v) => set('cosmeticDamageNotes', v)} placeholder="Minor hairline scratch on the top corner, nearly invisible from normal viewing distance." /></View>
            <View><Label>Repair & Replacement History Details</Label><TextField multiline value={repairHistory} onChangeText={(v) => set('repairHistory', v)} placeholder="Screen replacement completed with OEM factory parts. Back panel original." /></View>
          </View>

          <Text className="text-[11px] text-gray-500"><Text className="font-bold">Vetting Requirement:</Text> Refurbished items go through an automated catalog review upon submission. Complete details speed up approvals.</Text>
        </View>
      ) : null}
    </View>
  );
}

export default RefurbishedFields;
