import React from 'react';
import { money } from './purchaseUi';

/** How much of each PO line is ordered, delivered and left. */
const PoLineUsage = ({ rows }) => {
  if (!rows?.length) return null;
  return (
    <div data-testid="po-line-usage" className="overflow-x-auto">
      <h3 className="text-sm font-bold mb-1">PO lines</h3>
      <table className="w-full text-xs text-left">
        <thead className="text-gray-500"><tr>{['Item', 'Price', 'On PO', 'Ordered', 'Delivered', 'Left'].map((h) => <th key={h} className="py-1 pr-3">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n} className="border-t border-gray-100">
              <td className="py-1 pr-3">{r.description}{r.sku ? ` (${r.sku})` : ''}</td>
              <td className="pr-3">{money(r.unitPrice)}</td>
              <td className="pr-3">{r.quantity}</td>
              <td className={`pr-3 ${r.ordered > r.quantity ? 'text-red-700 font-bold' : ''}`}>{r.ordered}</td>
              <td className="pr-3">{r.delivered}</td>
              <td>{r.remaining}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default PoLineUsage;
