import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    getListingMasterData,
    searchCentralCatalogue,
    createVendorCatalogueProduct,
    createVendorChildSku,
    getMyAllotmentsAndLoas,
    requestVendorAllotment,
    getMyVendorListings,
    saveVendorListingDraft,
    submitVendorListing,
    getMyListingRevisions,
} from '../../../../shared/services/productListingService';

const STEPS = [
    '1. Catalogue ID',
    '2. BAS/CAS & LOA',
    '3. Product Info',
    '4. Child SKU',
    '5. Media & LOA',
    '6. B2C Offer',
    '7. B2B & RFQ',
    '8. Stock & Shipping',
    '9. Preview & Submit',
];

export default function VendorListingWizard() {
    const [viewMode, setViewMode] = useState('wizard'); // wizard | drafts | loa | revisions
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(true);

    const [brands, setBrands] = useState([]);
    const [categories, setCategories] = useState([]);
    const [allotments, setAllotments] = useState([]);
    const [myListings, setMyListings] = useState([]);
    const [revisions, setRevisions] = useState([]);

    // Search & Catalogue
    const [searchQ, setSearchQ] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [selectedCatalogue, setSelectedCatalogue] = useState(null);
    const [selectedSku, setSelectedSku] = useState(null);
    const [activeOfferId, setActiveOfferId] = useState(null);

    // Initiation & Offer Form
    const [offerForm, setOfferForm] = useState({
        sellingChannel: 'BOTH',
        productType: 'VARIATIONS',
        condition: 'new',
        fulfilmentMethod: 'VENDOR',
        searchKeywords: '',
        b2cOffer: { enabled: true, mrp: '', sellingPrice: '', gstRate: 18, hsnCode: '', taxIncluded: true, discountPercent: 0, returnable: true, returnDays: 7 },
        b2bOffer: { enabled: true, basePrice: '', pricingBasis: 'ITEM', moq: 5, fixedPriceEnabled: true, rfqEnabled: true, minRfqQty: 10, negotiablePrice: true, negotiableQty: true, quoteValidityDays: 7, responseTimeHours: 24, leadTimeDays: 3, commercialTerms: '' },
        inventory: { physicalStock: 50, reservedStock: 0, damagedStock: 0, warehouseLocation: 'Main Warehouse', reorderThreshold: 5, sharedChannelInventory: true },
        shipping: { dispatchLocation: '', pickupAddress: '', pinCode: '', grossWeightKg: 1, unitsPerCarton: 1, packagingType: 'Standard Box', dispatchLeadTimeDays: 2, carrierChannel: 'PLE_APPROVED_CARRIER' },
        warrantyAndCompliance: { warrantyProvider: 'Manufacturer', warrantyDuration: '1 Year', coverage: 'Standard', returnEligible: true, replacementEligible: true, doaHandling: '7-day DOA replacement', declarations: '' },
    });

    // New Catalogue & Child SKU Forms
    const [catForm, setCatForm] = useState({
        name: '', brandId: '', categoryId: '', manufacturer: '', modelNumber: '', mpn: '', gtin: '',
        description: '', shortDescription: '', countryOfOrigin: 'India', packageContents: '', numberOfItems: 1,
        specs: [], imagesText: '',
    });
    const [skuForm, setSkuForm] = useState({ title: '', attrName: 'RAM / Storage', attrValue: '', gtin: '', packageConfig: '' });
    const [allotForm, setAllotForm] = useState({ allotmentType: 'BAS_BRAND', brandId: '', categoryId: '', requestedBrandName: '', loaRequired: true, fileUrl: '', label: 'Brand Authorisation LOA' });

    const loadAll = async () => {
        setLoading(true);
        try {
            const [mRes, aRes, lRes, rRes] = await Promise.all([
                getListingMasterData(),
                getMyAllotmentsAndLoas(),
                getMyVendorListings(),
                getMyListingRevisions(),
            ]);
            setBrands(mRes?.data?.brands || []);
            setCategories(mRes?.data?.categories || []);
            setAllotments(aRes?.data?.allotments || []);
            setMyListings(lRes?.data?.listings || []);
            setRevisions(rRes?.data?.revisions || []);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to load listing workspace.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const handleSearchCatalogue = async (e) => {
        e?.preventDefault?.();
        try {
            const res = await searchCentralCatalogue({ q: searchQ });
            setSearchResults(res?.data?.catalogues || []);
        } catch {
            toast.error('Catalogue search failed.');
        }
    };

    const handleRequestAllotment = async (e) => {
        e.preventDefault();
        try {
            await requestVendorAllotment({
                allotmentType: allotForm.allotmentType,
                brandId: allotForm.brandId || undefined,
                categoryId: allotForm.categoryId || undefined,
                requestedBrandName: allotForm.requestedBrandName,
                loaRequired: Boolean(allotForm.loaRequired),
                loaDocument: allotForm.loaRequired && allotForm.fileUrl
                    ? { fileUrl: allotForm.fileUrl, label: allotForm.label }
                    : null,
            });
            toast.success('Allotment request submitted for Admin review.');
            setAllotForm((f) => ({ ...f, requestedBrandName: '', fileUrl: '' }));
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to submit allotment request.');
        }
    };

    const handleCreateCatalogue = async () => {
        try {
            const res = await createVendorCatalogueProduct({
                ...catForm,
                images: catForm.imagesText.split(',').map((s) => s.trim()).filter(Boolean),
            });
            const cat = res?.data?.catalogue;
            setSelectedCatalogue(cat);
            toast.success(cat?.suspectedDuplicateOf ? 'Catalogue created (flagged for duplicate check).' : 'Catalogue product created!');
            setStep(4);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create catalogue product.');
        }
    };

    const handleCreateSku = async () => {
        if (!selectedCatalogue?._id) return toast.error('Select or create a Catalogue Product first.');
        try {
            const res = await createVendorChildSku(selectedCatalogue._id, {
                title: skuForm.title || `${selectedCatalogue.name} (${skuForm.attrValue})`,
                variantAttributes: skuForm.attrValue ? [{ name: skuForm.attrName, value: skuForm.attrValue }] : [],
                gtin: skuForm.gtin,
                packageConfig: skuForm.packageConfig,
            });
            setSelectedSku(res?.data?.childSku);
            toast.success('Child SKU created!');
            setStep(5);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create Child SKU.');
        }
    };

    const handleSaveDraft = async (nextStep = step) => {
        try {
            const payload = {
                currentStep: nextStep,
                catalogueProductId: selectedCatalogue?._id || undefined,
                childSkuId: selectedSku?._id || undefined,
                sellingChannel: offerForm.sellingChannel,
                productType: offerForm.productType,
                condition: offerForm.condition,
                fulfilmentMethod: offerForm.fulfilmentMethod,
                searchKeywords: offerForm.searchKeywords.split(',').map((s) => s.trim()).filter(Boolean),
                b2cOffer: {
                    ...offerForm.b2cOffer,
                    enabled: ['B2C', 'BOTH'].includes(offerForm.sellingChannel),
                    mrp: Number(offerForm.b2cOffer.mrp || 0),
                    sellingPrice: Number(offerForm.b2cOffer.sellingPrice || 0),
                },
                b2bOffer: {
                    ...offerForm.b2bOffer,
                    enabled: ['B2B', 'BOTH'].includes(offerForm.sellingChannel),
                    basePrice: Number(offerForm.b2bOffer.basePrice || 0),
                    moq: Number(offerForm.b2bOffer.moq || 1),
                },
                inventory: offerForm.inventory,
                shipping: offerForm.shipping,
                warrantyAndCompliance: offerForm.warrantyAndCompliance,
            };
            const res = await saveVendorListingDraft(activeOfferId, payload);
            const saved = res?.data?.offer;
            if (saved?._id) setActiveOfferId(saved._id);
            setStep(nextStep);
            toast.success(`Draft saved (${saved?.submissionRef || 'LST'}). Resumable on Web & Mobile.`);
            loadAll();
            return saved;
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save draft.');
            return null;
        }
    };

    const handleSubmitFinal = async () => {
        const saved = await handleSaveDraft(9);
        const idToSubmit = saved?._id || activeOfferId;
        if (!idToSubmit) return;
        try {
            const res = await submitVendorListing(idToSubmit);
            toast.success(`Listing ${res?.data?.offer?.submissionRef} submitted for Admin approval!`);
            setViewMode('drafts');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Validation or BAS/CAS authorization failed.');
        }
    };

    const selectedCategoryObj = categories.find((c) => c._id === catForm.categoryId);

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">PLE Vendor Product Listing System</h1>
                    <p className="text-xs text-slate-600">
                        Catalogue → Child SKU → Seller Offer → Admin Approval → Publication (Shared B2B/B2C Inventory & Web-to-Mobile Sync)
                    </p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                    {[
                        ['wizard', '9-Step Listing Wizard'],
                        ['drafts', `My Listings & Drafts (${myListings.length})`],
                        ['loa', `LOA & BAS/CAS Directory (${allotments.length})`],
                        ['revisions', `Revision History (${revisions.length})`],
                    ].map(([id, label]) => (
                        <button
                            key={id}
                            onClick={() => setViewMode(id)}
                            className={`px-3 py-2 rounded-lg font-semibold ${viewMode === id ? 'bg-slate-900 text-white' : 'bg-white border text-slate-700'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="py-12 text-center text-slate-500">Loading listing workspace...</div>
            ) : (
                <>
                    {viewMode === 'wizard' && (
                        <div className="space-y-5">
                            {/* Initiation Bar */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-4 rounded-xl border text-xs">
                                <label className="space-y-1">
                                    <span className="font-semibold">Selling Channel</span>
                                    <select value={offerForm.sellingChannel} onChange={(e) => setOfferForm({ ...offerForm, sellingChannel: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white">
                                        <option value="B2C">B2C</option>
                                        <option value="B2B">B2B</option>
                                        <option value="BOTH">Both (B2C + B2B)</option>
                                    </select>
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Product Type</span>
                                    <select value={offerForm.productType} onChange={(e) => setOfferForm({ ...offerForm, productType: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white">
                                        <option value="SIMPLE">Simple Product</option>
                                        <option value="VARIATIONS">Product with Variations</option>
                                    </select>
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Condition</span>
                                    <select value={offerForm.condition} onChange={(e) => setOfferForm({ ...offerForm, condition: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white">
                                        <option value="new">New</option>
                                        <option value="refurbished">Refurbished</option>
                                        <option value="used">Used</option>
                                    </select>
                                </label>
                                <label className="space-y-1">
                                    <span className="font-semibold">Fulfilment</span>
                                    <select value={offerForm.fulfilmentMethod} onChange={(e) => setOfferForm({ ...offerForm, fulfilmentMethod: e.target.value })} className="w-full px-2.5 py-1.5 border rounded bg-white">
                                        <option value="VENDOR">Vendor Fulfilled</option>
                                        <option value="PLE_SPEEDZEEL">PLE / Speedzeel Fulfilment</option>
                                    </select>
                                </label>
                            </div>

                            {/* 9-Step Stepper */}
                            <div className="flex flex-wrap gap-1.5">
                                {STEPS.map((label, idx) => (
                                    <button
                                        key={label}
                                        onClick={() => setStep(idx + 1)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${step === idx + 1 ? 'bg-indigo-600 text-white' : 'bg-white border text-slate-600'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>

                            <div className="bg-white rounded-xl border p-5 space-y-4 text-xs">
                                {/* STEP 1 */}
                                {step === 1 && (
                                    <div className="space-y-4">
                                        <h2 className="text-base font-bold">Step 1: Central Catalogue Identification</h2>
                                        <form onSubmit={handleSearchCatalogue} className="flex flex-wrap gap-2">
                                            <input type="text" placeholder="Search by Name, Brand, Model, MPN, or GTIN/EAN/UPC..." value={searchQ} onChange={(e) => setSearchQ(e.target.value)} className="flex-1 px-3 py-2 border rounded-lg" />
                                            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold">Search Catalogue</button>
                                            <button type="button" onClick={() => setStep(2)} className="px-4 py-2 rounded-lg border border-indigo-600 text-indigo-700 font-semibold">
                                                Propose New Catalogue Product →
                                            </button>
                                        </form>
                                        {searchResults.map((c) => (
                                            <div key={c._id} className="border rounded-lg p-3 flex flex-wrap justify-between items-center gap-2 bg-slate-50">
                                                <div>
                                                    <strong>{c.name}</strong> ({c.catalogueCode}) · Brand: {c.brandId?.name} · MPN: {c.mpn || '—'} · GTIN: {c.gtin || '—'}
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        setSelectedCatalogue(c);
                                                        setCatForm((f) => ({ ...f, brandId: c.brandId?._id || '', categoryId: c.categoryId?._id || '' }));
                                                        setStep(4);
                                                    }}
                                                    className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold"
                                                >
                                                    Select Existing & Add Offer
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* STEP 2 */}
                                {step === 2 && (
                                    <div className="space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h2 className="text-base font-bold">Step 2: Brand & Category Allotment (BAS / CAS)</h2>
                                            <a
                                                href="/vendor/brand-category-applications"
                                                className="text-xs font-semibold text-indigo-600 hover:underline"
                                            >
                                                Need to register a new Brand or Category in Central Registry? Open Brand &amp; Category Applications →
                                            </a>
                                        </div>
                                        <form onSubmit={handleRequestAllotment} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-lg border">
                                            <select value={allotForm.allotmentType} onChange={(e) => setAllotForm({ ...allotForm, allotmentType: e.target.value })} className="px-3 py-2 border rounded bg-white">
                                                <option value="BAS_BRAND">BAS — Brand Allotment</option>
                                                <option value="CAS_CATEGORY">CAS — Category Allotment</option>
                                            </select>
                                            {allotForm.allotmentType === 'BAS_BRAND' ? (
                                                <>
                                                    <select value={allotForm.brandId} onChange={(e) => setAllotForm({ ...allotForm, brandId: e.target.value })} className="px-3 py-2 border rounded bg-white">
                                                        <option value="">-- Select Approved Brand or Enter New --</option>
                                                        {brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                                                    </select>
                                                    <input type="text" placeholder="Or Request New Brand Name" value={allotForm.requestedBrandName} onChange={(e) => setAllotForm({ ...allotForm, requestedBrandName: e.target.value })} className="px-3 py-2 border rounded bg-white" />
                                                </>
                                            ) : (
                                                <select value={allotForm.categoryId} onChange={(e) => setAllotForm({ ...allotForm, categoryId: e.target.value })} className="px-3 py-2 border rounded bg-white">
                                                    <option value="">-- Select Category --</option>
                                                    {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                                                </select>
                                            )}
                                            <label className="flex items-center gap-2 px-3 py-2 border rounded bg-white">
                                                <input type="checkbox" checked={allotForm.loaRequired} onChange={(e) => setAllotForm({ ...allotForm, loaRequired: e.target.checked })} />
                                                LOA Required? (Yes/No)
                                            </label>
                                            {allotForm.loaRequired && (
                                                <input type="text" placeholder="LOA Document URL" value={allotForm.fileUrl} onChange={(e) => setAllotForm({ ...allotForm, fileUrl: e.target.value })} className="px-3 py-2 border rounded bg-white sm:col-span-2" />
                                            )}
                                            <button type="submit" className="px-4 py-2 rounded bg-slate-900 text-white font-semibold">Request Allotment</button>
                                        </form>
                                        <div className="flex justify-end">
                                            <button onClick={() => setStep(3)} className="px-4 py-2 rounded bg-indigo-600 text-white font-semibold">Continue to Step 3 →</button>
                                        </div>
                                    </div>
                                )}

                                {/* STEP 3 */}
                                {step === 3 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 3: Catalogue Product Information</h2>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <input type="text" placeholder="Product Name *" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} className="px-3 py-2 border rounded" />
                                            <select value={catForm.brandId} onChange={(e) => setCatForm({ ...catForm, brandId: e.target.value })} className="px-3 py-2 border rounded bg-white">
                                                <option value="">Select Brand *</option>
                                                {brands.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                                            </select>
                                            <select value={catForm.categoryId} onChange={(e) => setCatForm({ ...catForm, categoryId: e.target.value })} className="px-3 py-2 border rounded bg-white">
                                                <option value="">Select Category *</option>
                                                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                                            </select>
                                            <input type="text" placeholder="Manufacturer" value={catForm.manufacturer} onChange={(e) => setCatForm({ ...catForm, manufacturer: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Model Number" value={catForm.modelNumber} onChange={(e) => setCatForm({ ...catForm, modelNumber: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="MPN" value={catForm.mpn} onChange={(e) => setCatForm({ ...catForm, mpn: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="GTIN / EAN / UPC" value={catForm.gtin} onChange={(e) => setCatForm({ ...catForm, gtin: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Country of Origin" value={catForm.countryOfOrigin} onChange={(e) => setCatForm({ ...catForm, countryOfOrigin: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Package Contents" value={catForm.packageContents} onChange={(e) => setCatForm({ ...catForm, packageContents: e.target.value })} className="px-3 py-2 border rounded" />
                                        </div>
                                        {selectedCategoryObj?.specFields?.length > 0 && (
                                            <div className="p-3 bg-slate-50 rounded border text-xs">
                                                <strong>Dynamic Category Specs ({selectedCategoryObj.name}):</strong> {selectedCategoryObj.specFields.map((s) => s.label).join(', ')}
                                            </div>
                                        )}
                                        <textarea rows={2} placeholder="Product Description" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full px-3 py-2 border rounded" />
                                        <button onClick={handleCreateCatalogue} className="px-4 py-2 rounded bg-slate-900 text-white font-semibold">
                                            Save Catalogue Product & Continue →
                                        </button>
                                    </div>
                                )}

                                {/* STEP 4 */}
                                {step === 4 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 4: Child SKU Configuration</h2>
                                        <p className="text-slate-600">Parent Catalogue: <strong>{selectedCatalogue?.name || 'None Selected'}</strong></p>
                                        {selectedCatalogue?.childSkus?.length > 0 && (
                                            <div className="space-y-1">
                                                {selectedCatalogue.childSkus.map((s) => (
                                                    <div key={s._id} className="flex justify-between items-center p-2 border rounded bg-slate-50">
                                                        <span><strong>{s.skuCode}</strong> — {s.title}</span>
                                                        <button onClick={() => { setSelectedSku(s); setStep(5); }} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">Select SKU</button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
                                            <input type="text" placeholder="SKU Title" value={skuForm.title} onChange={(e) => setSkuForm({ ...skuForm, title: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Variant Value (e.g. 16GB / 512GB)" value={skuForm.attrValue} onChange={(e) => setSkuForm({ ...skuForm, attrValue: e.target.value })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="SKU GTIN" value={skuForm.gtin} onChange={(e) => setSkuForm({ ...skuForm, gtin: e.target.value })} className="px-3 py-2 border rounded" />
                                            <button onClick={handleCreateSku} className="px-4 py-2 rounded bg-slate-900 text-white font-semibold">Create Child SKU →</button>
                                        </div>
                                    </div>
                                )}

                                {/* STEP 5 */}
                                {step === 5 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 5: Product Media & LOA Verification</h2>
                                        <input type="text" placeholder="Product Image URLs (comma-separated)" value={catForm.imagesText} onChange={(e) => setCatForm({ ...catForm, imagesText: e.target.value })} className="w-full px-3 py-2 border rounded" />
                                        <input type="text" placeholder="Search Keywords (comma-separated)" value={offerForm.searchKeywords} onChange={(e) => setOfferForm({ ...offerForm, searchKeywords: e.target.value })} className="w-full px-3 py-2 border rounded" />
                                        <button onClick={() => handleSaveDraft(6)} className="px-4 py-2 rounded bg-indigo-600 text-white font-semibold">Save Draft & Continue →</button>
                                    </div>
                                )}

                                {/* STEP 6 */}
                                {step === 6 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 6: B2C Seller Offer</h2>
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                            <input type="number" placeholder="MRP (₹)" value={offerForm.b2cOffer.mrp} onChange={(e) => setOfferForm({ ...offerForm, b2cOffer: { ...offerForm.b2cOffer, mrp: e.target.value } })} className="px-3 py-2 border rounded" />
                                            <input type="number" placeholder="Selling Price (₹)" value={offerForm.b2cOffer.sellingPrice} onChange={(e) => setOfferForm({ ...offerForm, b2cOffer: { ...offerForm.b2cOffer, sellingPrice: e.target.value } })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="HSN Code" value={offerForm.b2cOffer.hsnCode} onChange={(e) => setOfferForm({ ...offerForm, b2cOffer: { ...offerForm.b2cOffer, hsnCode: e.target.value } })} className="px-3 py-2 border rounded" />
                                            <input type="number" placeholder="GST %" value={offerForm.b2cOffer.gstRate} onChange={(e) => setOfferForm({ ...offerForm, b2cOffer: { ...offerForm.b2cOffer, gstRate: Number(e.target.value) } })} className="px-3 py-2 border rounded" />
                                        </div>
                                        <button onClick={() => handleSaveDraft(7)} className="px-4 py-2 rounded bg-indigo-600 text-white font-semibold">Save Draft & Continue →</button>
                                    </div>
                                )}

                                {/* STEP 7 */}
                                {step === 7 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 7: B2B Seller Offer & RFQ Configuration</h2>
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                            <input type="number" placeholder="B2B Base Price (₹)" value={offerForm.b2bOffer.basePrice} onChange={(e) => setOfferForm({ ...offerForm, b2bOffer: { ...offerForm.b2bOffer, basePrice: e.target.value } })} className="px-3 py-2 border rounded" />
                                            <input type="number" placeholder="MOQ" value={offerForm.b2bOffer.moq} onChange={(e) => setOfferForm({ ...offerForm, b2bOffer: { ...offerForm.b2bOffer, moq: Number(e.target.value) } })} className="px-3 py-2 border rounded" />
                                            <select value={offerForm.b2bOffer.pricingBasis} onChange={(e) => setOfferForm({ ...offerForm, b2bOffer: { ...offerForm.b2bOffer, pricingBasis: e.target.value } })} className="px-3 py-2 border rounded bg-white">
                                                <option value="ITEM">Per Item</option>
                                                <option value="PACK">Per Pack</option>
                                                <option value="CARTON">Per Carton</option>
                                            </select>
                                            <label className="flex items-center gap-2 px-3 py-2 border rounded">
                                                <input type="checkbox" checked={offerForm.b2bOffer.rfqEnabled} onChange={(e) => setOfferForm({ ...offerForm, b2bOffer: { ...offerForm.b2bOffer, rfqEnabled: e.target.checked } })} />
                                                Enable RFQ / CNS
                                            </label>
                                        </div>
                                        <button onClick={() => handleSaveDraft(8)} className="px-4 py-2 rounded bg-indigo-600 text-white font-semibold">Save Draft & Continue →</button>
                                    </div>
                                )}

                                {/* STEP 8 */}
                                {step === 8 && (
                                    <div className="space-y-3">
                                        <h2 className="text-base font-bold">Step 8: Shared Inventory, Shipping, Warranty & Compliance</h2>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <input type="number" placeholder="Physical Stock (Shared B2B/B2C)" value={offerForm.inventory.physicalStock} onChange={(e) => setOfferForm({ ...offerForm, inventory: { ...offerForm.inventory, physicalStock: Number(e.target.value) } })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Dispatch PIN Code" value={offerForm.shipping.pinCode} onChange={(e) => setOfferForm({ ...offerForm, shipping: { ...offerForm.shipping, pinCode: e.target.value } })} className="px-3 py-2 border rounded" />
                                            <input type="text" placeholder="Warranty Duration" value={offerForm.warrantyAndCompliance.warrantyDuration} onChange={(e) => setOfferForm({ ...offerForm, warrantyAndCompliance: { ...offerForm.warrantyAndCompliance, warrantyDuration: e.target.value } })} className="px-3 py-2 border rounded" />
                                        </div>
                                        <button onClick={() => handleSaveDraft(9)} className="px-4 py-2 rounded bg-indigo-600 text-white font-semibold">Save Draft & Preview →</button>
                                    </div>
                                )}

                                {/* STEP 9 */}
                                {step === 9 && (
                                    <div className="space-y-4">
                                        <h2 className="text-base font-bold">Step 9: Separate B2C & B2B Preview & Submission</h2>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="p-4 rounded-lg border bg-slate-50 space-y-1">
                                                <div className="font-bold text-sm">B2C Storefront Preview</div>
                                                <div>Product: {selectedCatalogue?.name || '—'} · SKU: {selectedSku?.skuCode || '—'}</div>
                                                <div>Selling Price: ₹{offerForm.b2cOffer.sellingPrice || 0} (MRP: ₹{offerForm.b2cOffer.mrp || 0})</div>
                                                <div>Shared Stock: {offerForm.inventory.physicalStock}</div>
                                            </div>
                                            <div className="p-4 rounded-lg border bg-indigo-50/40 space-y-1">
                                                <div className="font-bold text-sm">B2B & RFQ Preview</div>
                                                <div>Base Price: ₹{offerForm.b2bOffer.basePrice || 0} / {offerForm.b2bOffer.pricingBasis}</div>
                                                <div>MOQ: {offerForm.b2bOffer.moq} · RFQ Enabled: {offerForm.b2bOffer.rfqEnabled ? 'Yes' : 'No'}</div>
                                                <div>Fulfilment: {offerForm.fulfilmentMethod}</div>
                                            </div>
                                        </div>
                                        <div className="flex gap-2">
                                            <button onClick={() => handleSaveDraft(9)} className="px-4 py-2 rounded border font-semibold">Save Draft</button>
                                            <button onClick={handleSubmitFinal} className="px-5 py-2 rounded bg-emerald-600 text-white font-semibold">Submit for Admin Approval</button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {viewMode === 'drafts' && (
                        <div className="bg-white rounded-xl border p-5 space-y-3 text-xs">
                            <h2 className="text-base font-bold">My Listings & Resumable Drafts</h2>
                            {myListings.map((l) => (
                                <div key={l._id} className="border rounded-lg p-3 flex flex-wrap justify-between items-center gap-2">
                                    <div>
                                        <strong>{l.submissionRef}</strong> · {l.catalogueProductId?.name || 'Draft'} ({l.childSkuId?.skuCode || 'No SKU'}) · Channel: {l.sellingChannel} · Step {l.currentStep}/9
                                        {l.adminRemarks && <div className="text-amber-700">Admin Remarks: {l.adminRemarks}</div>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">{l.status}</span>
                                        <button
                                            onClick={() => {
                                                setActiveOfferId(l._id);
                                                setSelectedCatalogue(l.catalogueProductId);
                                                setSelectedSku(l.childSkuId);
                                                setStep(l.currentStep || 1);
                                                setViewMode('wizard');
                                            }}
                                            className="px-3 py-1 rounded bg-slate-900 text-white font-semibold"
                                        >
                                            Resume
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {viewMode === 'loa' && (
                        <div className="bg-white rounded-xl border p-5 space-y-3 text-xs">
                            <h2 className="text-base font-bold">Vendor-Isolated LOA & BAS/CAS Directory</h2>
                            {allotments.map((a) => (
                                <div key={a._id} className="border rounded-lg p-3 space-y-1">
                                    <div className="flex justify-between font-bold">
                                        <span>{a.allotmentType} — {a.brandId?.name || a.requestedBrandName || a.categoryId?.name}</span>
                                        <span>{a.status}</span>
                                    </div>
                                    <div>LOA Required: {a.loaRequired ? 'Yes' : 'No'} · Documents: {(a.loaDocuments || []).length}</div>
                                </div>
                            ))}
                        </div>
                    )}

                    {viewMode === 'revisions' && (
                        <div className="bg-white rounded-xl border p-5 space-y-2 text-xs">
                            <h2 className="text-base font-bold">Listing Revision History</h2>
                            {revisions.map((r) => (
                                <div key={r._id} className="border-b py-2">
                                    <strong>Rev #{r.revisionNumber} [{r.entityType}]</strong> · {r.reason} · Status: {r.approvalStatus} · {new Date(r.createdAt).toLocaleString()}
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
