import React from 'react';
import { money, inputCls } from './purchaseUi';

const BLANK = { description: '', sku: '', quantity: '', unitPrice: '' };

/** Rows that have anything typed in, with numbers as numbers. The server validates them. */
export const cleanPoItems = (items = []) => items
  .filter((i) => i.description || i.sku || i.quantity || i.unitPrice)
  .map((i) => ({ description: i.description, sku: i.sku || '', quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) }));

/** Optional line items copied from the PO document. PLE compares orders against them. */
const PoItemsEditor = ({ items = [], onChange }) => {
  const set = (index, key, value) => onChange(items.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const total = items.reduce((sum, i) => sum + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
  return (
    <div data-testid="po-items-editor" className="space-y-2">
      <p className="text-xs font-semibold text-gray-600">
        PO line items (optional, but they let PLE match your order faster). Use the product name or SKU, and the price before GST.
      </p>
      {items.map((row, i) => (
        <div key={i} className="grid grid-cols-12 gap-2">
          <input aria-label={`Item ${i + 1} description`} placeholder="Product name" maxLength={200} className={`${inputCls} col-span-5`} value={row.description} onChange={(e) => set(i, 'description', e.target.value)} />
          <input aria-label={`Item ${i + 1} SKU`} placeholder="SKU" maxLength={80} className={`${inputCls} col-span-2`} value={row.sku || ''} onChange={(e) => set(i, 'sku', e.target.value)} />
          <input aria-label={`Item ${i + 1} quantity`} placeholder="Qty" type="number" min="1" className={`${inputCls} col-span-2`} value={row.quantity} onChange={(e) => set(i, 'quantity', e.target.value)} />
          <input aria-label={`Item ${i + 1} unit price`} placeholder="Unit price" type="number" min="0.01" step="0.01" className={`${inputCls} col-span-2`} value={row.unitPrice} onChange={(e) => set(i, 'unitPrice', e.target.value)} />
          <button type="button" aria-label={`Remove item ${i + 1}`} className="col-span-1 text-red-600 text-sm font-bold" onClick={() => onChange(items.filter((_, n) => n !== i))}>×</button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button type="button" className="text-xs font-bold underline text-[#D71920]" onClick={() => onChange([...items, { ...BLANK }])}>+ Add item</button>
        {items.length > 0 && <span className="text-xs text-gray-500">Items total: {money(total)}</span>}
      </div>
    </div>
  );
};

export default PoItemsEditor;
