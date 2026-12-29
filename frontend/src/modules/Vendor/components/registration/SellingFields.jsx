/** Product categories (from the store's own list) and brands the vendor sells. */
const SellingFields = ({ categories, value, onChange, brands, onBrands }) => {
  const selected = String(value || '').split('\n').filter(Boolean);
  const toggle = (name) => onChange(
    (selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]).join('\n'),
  );
  return (
    <>
      {categories.length > 0 && (
        <fieldset data-testid="selling-categories">
          <legend className="block text-sm font-semibold text-gray-700 mb-2">
            Product categories you sell <span className="text-red-500">*</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((name) => {
              const on = selected.includes(name);
              return (
                <button key={name} type="button" aria-pressed={on} onClick={() => toggle(name)}
                  className={`px-3 py-2 rounded-xl border-2 text-xs font-semibold transition-colors ${on ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'}`}>
                  {name}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <label className="block text-sm font-semibold text-gray-700">
        Brands you sell (Optional)
        <input type="text" name="sellingBrands" value={brands} onChange={(e) => onBrands(e.target.value)} maxLength={500}
          placeholder="e.g. Samsung, boAt, Prestige"
          className="mt-2 w-full px-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 font-normal placeholder:text-gray-400" />
        <span className="block mt-1 text-[11px] font-normal text-gray-500">Separate brands with commas.</span>
      </label>
    </>
  );
};

export default SellingFields;
