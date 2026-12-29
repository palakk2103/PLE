import { useState } from 'react';
import { BookOpen, Calculator, X } from 'lucide-react';

const GUIDE_CONTENT = {
    qmf_policy: {
        title: 'QMF Policy (Quarterly Maintenance Fee)',
        sections: [
            {
                heading: '1. Three QMF Components',
                body: 'QMF consists of three components consolidated into one Quarterly Maintenance Fee Order (QMFO):\n• Base QMF: Flat slab rate on total eligible quarterly sales across the entire PLE ecosystem (B2C, B2B, CNS, SourceNow, and other eligible sales).\n• CNS Usage Fee: Additional 0.50% on completed Chat Negotiation System (CNS) transactions.\n• SourceNow Usage Fee: Additional 0.90% on completed SourceNow transactions.\nPlus applicable 18% statutory tax (GST) shown separately on the invoice.',
            },
            {
                heading: '2. Base QMF Rate Card (Flat Slabs on Total Eligible Quarterly Sales)',
                body: '• ₹0 – ₹10,000: Exempt (0%)\n• ₹10,001 – ₹50,000: 1.00%\n• ₹50,001 – ₹1,00,000: 1.50%\n• ₹1,00,001 – ₹5,00,000: 2.00%\n• ₹5,00,001 – ₹10,00,000: 2.50%\n• ₹10,00,001 – ₹20,00,000: 3.00%\n• ₹20,00,001 – ₹40,00,000: 3.50%\n• ₹40,00,001 – ₹75,00,000: 4.00%\n• ₹75,00,001 – ₹1,00,00,000: 4.50%\n• Above ₹1,00,00,000: 5.50%\n(Flat slab rates apply to the full eligible quarterly sales amount. Base QMF exemption ≤ ₹10,000 does not exempt CNS/SourceNow usage fees.)',
            },
            {
                heading: '3. Seven-Calendar-Day Dispute Window',
                body: 'Vendors have 7 calendar days from QMFO generation to dispute total eligible sales, sales attribution, slab application, CNS/SourceNow calculations, or refund/cancellation adjustments. Disputed and undisputed amounts are tracked separately, and Accounts Team and Super Admin both have review authority.',
            },
            {
                heading: '4. e-NACH & Three-Month Zero-Interest Instalments',
                body: 'e-NACH mandate limits are ₹25,00,000 for Standard vendors and ₹1,00,00,000 for ₹5 Cr+/month vendors. Failed debits retry up to 3 times (+1 day, +1 day), with 15 days notice before pausing selling access. Vendors may opt into 3 equal monthly instalments at 0% interest (no hidden fees, no minimum bill). Leaving without accepting triggers a 4-day waiting period before selling restriction; a missed instalment allows 2 days for resolution.',
            },
        ],
    },
    qmf_calc: {
        title: 'How QMF Is Calculated',
        sections: [
            {
                heading: '1. Formula',
                body: 'Total QMF = Base QMF + CNS Usage Fee + SourceNow Usage Fee (+ 18% Statutory Tax)\n• Base QMF = Total Eligible PLE Sales × Applicable Flat Slab %\n• CNS Usage Fee = Eligible Completed CNS Sales × 0.50%\n• SourceNow Usage Fee = Eligible Completed SourceNow Sales × 0.90%\nCNS and SourceNow transactions are included in Total Eligible Sales for Base QMF and additionally attract their respective usage fees.',
            },
            {
                heading: '2. Refunds, Returns, Cancellations & Attribution',
                body: 'Fully cancelled or refunded orders are excluded. Partial refunds proportionately adjust eligible transaction value. Duplicate transactions are not counted twice, and each transaction is attributed to only one sales channel.',
            },
            {
                heading: '3. Worked Example',
                body: 'Suppose Quarterly Sales are: Regular B2C = ₹20,00,000, Regular B2B = ₹15,00,000, CNS = ₹10,00,000, SourceNow = ₹5,00,000 → Total Eligible Sales = ₹50,00,000.\n• Step 1 (Base QMF): ₹50,00,000 falls in 4.00% slab → ₹2,00,000.\n• Step 2 (CNS Fee): ₹10,00,000 × 0.50% = ₹5,000.\n• Step 3 (SourceNow Fee): ₹5,00,000 × 0.90% = ₹4,500.\n• Step 4 (Total QMF before taxes): ₹2,00,000 + ₹5,000 + ₹4,500 = ₹2,09,500 (+ 18% Tax ₹37,710 = ₹2,47,210).',
            },
            {
                heading: '4. How to Appeal a Generated Bill',
                body: 'Within 7 calendar days of QMFO generation, open the QMFO card, click "Raise Dispute / Submit Appeal", select a verified Principal from your registry, choose the dispute scope/component/transaction, state your grounds, attach supporting evidence, and submit.',
            },
        ],
        adminExtra: 'Admin Controls: Authorised Admin personnel can review/update the Base QMF slab table, CNS % (0.50%), SourceNow % (0.90%), QMF Tax % (18%), inspect 90-day sales summaries, and generate/review QMFOs.',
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
