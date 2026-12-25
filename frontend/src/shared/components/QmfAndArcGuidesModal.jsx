import { useState } from 'react';
import { BookOpen, Calculator, X } from 'lucide-react';

const GUIDE_CONTENT = {
    qmf_policy: {
        title: 'QMF Policy (Quarterly Maintenance Fee)',
        sections: [
            {
                heading: '1. Variable Vendor-Specific Percentage',
                body: 'QMF is not one universal fixed percentage across all vendors. The Super Admin / authorised Admin sets each vendor’s applicable component percentages based on sales performance and business volume (for example, Vendor A at 1%, Vendor B at 2%).',
            },
            {
                heading: '2. Seven Configurable Components & 18% Tax',
                body: 'Platform %, Listing %, B2C %, B2B %, SourceNow %, CNS %, and Refurbished Items Sales % are each calculated separately against their own applicable sales base, combined into Total QMF, and 18% Tax (GST) is added on the Total QMF to generate one Consolidated QMFO.',
            },
            {
                heading: '3. Seven-Calendar-Day Dispute Window',
                body: 'Vendors have 7 calendar days from the exact QMFO generation date & time to dispute the entire bill, an individual component, or a specific transaction. Disputed and undisputed amounts are tracked separately. Accounts Team and Super Admin both have authority to review and resolve disputes.',
            },
            {
                heading: '4. e-NACH & Three-Month Zero-Interest Instalments',
                body: 'e-NACH mandate limits are ₹25,00,000 for Normal vendors and ₹1,00,00,000 for ₹5 Cr+ vendors. Failed debits retry up to 3 times (+1 day, +1 day), with 15 days notice before pausing selling access. Vendors may opt into 3 equal monthly instalments at 0% interest (no minimum bill). Leaving without accepting instalment terms triggers a 4-day waiting period before selling restriction; a missed instalment allows 2 days for resolution before restriction.',
            },
        ],
    },
    qmf_calc: {
        title: 'How QMF Is Calculated',
        sections: [
            {
                heading: '1. Component-Wise Sales Base Mapping',
                body: '• Platform % → General platform operational sales base\n• Listing % → Catalogue/listing-attributed sales\n• B2C % → Applicable B2C order sales\n• B2B % → Applicable B2B order sales\n• SourceNow % → SourceNow RFQs, Multi-RFQs & sourcing sales\n• CNS % → Chat Negotiation System (CNS) closed sales\n• Refurbished Items Sales % → Applicable sales generated from refurbished items',
            },
            {
                heading: '2. Refunds, Returns & Cancellations',
                body: 'Fully cancelled or reversed orders carry ₹0 QMF. Partial refunds or returns reduce the component’s sales base proportionally (Net Sales Base = Gross Sales − Refunds/Returns/Cancellations).',
            },
            {
                heading: '3. Worked Example',
                body: 'Suppose B2C Gross Sales = ₹1,20,000 and Refunds/Returns = ₹20,000 → Net B2C Base = ₹1,00,000. At B2C % = 1.5%, B2C QMF = ₹1,500. Suppose B2B Net Sales = ₹50,000 at B2B % = 1.0% → B2B QMF = ₹500. Total QMF Subtotal = ₹1,500 + ₹500 = ₹2,000 (Effective Consolidated Rate = 1.33%). Adding 18% Tax (₹360) gives Consolidated QMFO Total = ₹2,360.',
            },
            {
                heading: '4. How to Appeal a Generated Bill',
                body: 'Within 7 calendar days of QMFO generation, open the QMFO card, click "Raise Dispute / Submit Appeal", select a verified Principal from your registry, specify the disputed amount/component and grounds, attach supporting evidence, and submit.',
            },
        ],
        adminExtra: 'Admin Controls: Authorised Admin personnel can configure all 7 component percentages per vendor, inspect effective consolidated %, review sales reports, and inspect full rate-change audit logs.',
    },
    arc_policy: {
        title: 'ARC Policy (Annual Running Cost)',
        sections: [
            {
                heading: '1. Who Qualifies & Variable Rate',
                body: 'ARC applies to qualifying high-volume vendors (₹5 crore/month or above). Like QMF, ARC has no universal fixed rate—the authorised Admin sets each qualifying vendor’s applicable ARC percentage.',
            },
            {
                heading: '2. Annual Collection & Separate Identification',
                body: 'ARC is collected annually (not quarterly) and is billed/tracked separately from QMF so vendors and Admins can always distinguish ARC from quarterly QMF charges.',
            },
            {
                heading: '3. Monthly Turnover Review',
                body: 'PLE automatically reviews vendor sales every month and reclassifies vendors upward or downward when the ₹5 crore/month threshold is crossed, maintaining a complete audit history.',
            },
        ],
    },
    arc_calc: {
        title: 'How ARC Is Calculated',
        sections: [
            {
                heading: '1. Formula',
                body: 'ARC Amount = Qualifying Annual Sales Turnover × Vendor-Specific ARC %. Refunds, returns, and cancelled transactions are excluded from the qualifying sales base.',
            },
            {
                heading: '2. Worked Example',
                body: 'If a High-Volume vendor has qualifying annual net sales of ₹6,00,00,000 and an Admin-configured ARC rate of 0.25%, the Annual ARC bill = ₹6,00,00,000 × 0.25% = ₹1,50,000 (billed annually as a separate ARC_ANNUAL order).',
            },
        ],
        adminExtra: 'Admin Controls: Configure vendor-specific ARC %, select sales basis (PLE-Only vs All-Channel), and trigger/review automatic monthly turnover classifications.',
    },
};

export function QmfGuideButtons({ role = 'vendor' }) {
    const [openKey, setOpenKey] = useState(null);
    const active = openKey ? GUIDE_CONTENT[openKey] : null;

    return (
        <>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={() => setOpenKey('qmf_policy')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                    <BookOpen className="w-3.5 h-3.5" /> QMF Policy
                </button>
                <button
                    type="button"
                    onClick={() => setOpenKey('qmf_calc')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                    <Calculator className="w-3.5 h-3.5" /> How QMF Is Calculated
                </button>
                <button
                    type="button"
                    onClick={() => setOpenKey('arc_policy')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                    <BookOpen className="w-3.5 h-3.5" /> ARC Policy
                </button>
                <button
                    type="button"
                    onClick={() => setOpenKey('arc_calc')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                    <Calculator className="w-3.5 h-3.5" /> How ARC Is Calculated
                </button>
            </div>

            {active && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="text-lg font-bold text-slate-900">{active.title}</h3>
                            <button type="button" onClick={() => setOpenKey(null)} className="p-1 rounded hover:bg-slate-100">
                                <X className="w-5 h-5 text-slate-500" />
                            </button>
                        </div>
                        <div className="space-y-4 text-sm text-slate-700">
                            {active.sections.map((s, i) => (
                                <div key={i} className="space-y-1">
                                    <h4 className="font-semibold text-slate-900">{s.heading}</h4>
                                    <p className="whitespace-pre-line leading-relaxed">{s.body}</p>
                                </div>
                            ))}
                            {role === 'admin' && active.adminExtra && (
                                <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs">
                                    <strong>Admin Guide Note:</strong> {active.adminExtra}
                                </div>
                            )}
                        </div>
                        <div className="flex justify-end pt-2 border-t">
                            <button
                                type="button"
                                onClick={() => setOpenKey(null)}
                                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
