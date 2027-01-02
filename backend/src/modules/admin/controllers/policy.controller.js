import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Settings from '../../../models/Settings.model.js';

export const POLICY_GROUPS = [
    'Retail customers',
    'Business customers',
    'Vendors',
    'Everyone',
];

// The built-in policy documents the Admin can rewrite. A document with no saved text shows
// the text that ships with the website and the app.
export const POLICY_SLUGS = [
    'terms',
    'privacy',
    'user-agreement',
    'return-policy',
    'shipping-policy',
    'warranty-policy',
    'business-terms',
    'business-user-agreement',
    'business-return-policy',
    'business-shipping-policy',
    'business-warranty-policy',
    'business-onboarding',
    'vendor-terms',
    'vendor-onboarding',
    'vendor-qmf-billing',
    'vendor-payout',
    'vendor-return-payout',
    'execution-acceptance',
    'trademark',
    'cookie',
];

const MAX_TITLE = 200;
const MAX_BODY = 500000;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const keyFor = (slug) => `policyDocument:${slug}`;

const VENDOR_STARTER_DOCS = {
    'vendor-terms': {
        title: 'Vendor Terms & Conditions',
        body: '## Overview\nVendor Terms & Conditions governing sellers on Peoples League of Electronics Private Limited.',
    },
    'vendor-onboarding': {
        title: 'Vendor Onboarding & KYC Policy',
        body: '## Overview\nRequirements for vendor registration, GST verification, BAS/CAS brand & category authorization, and Board of Authorisation (MX-BA) onboarding.',
    },
    'vendor-qmf-billing': {
        title: 'Vendor QMF & Billing Policy',
        body: '## Overview\nQuarterly Maintenance Fee (QMF), CNS & SourceNow usage fees, ARC, e-NACH mandate, and instalment terms for vendors.',
    },
    'vendor-payout': {
        title: 'Vendor Payout Policy',
        body: "## When PLE processes your payout\nThe delivery date is day one of the seven-calendar-day buyer return and refund period. It ends at the end of day seven in IST. PLE must process eligible amounts within the following 72 hours. For delivery on 1 January, the return window ends on 7 January and the processing deadline is the end of 10 January. No payout request is needed.\n\n## Your settlement\nThe breakdown shows gross value, recorded gateway charges, contractual deductions, refunds, holds and net payable. QMF is not deducted from individual payouts unless separately authorised under the applicable billing and collection framework. An approved refund reduces the relevant amount. Undisputed eligible amounts remain payable.\n\n## Confirming payment\nPLE initiation and provider processing are separate from bank credit. Paid means the credit was confirmed or reconciled. You can track the deadline, reasons for holds and settlement history in Payouts & Settlements.",
    },
    'vendor-return-payout': {
        title: 'Vendor Return & Payout Policy',
        body: '## Overview\nB2C & B2B return handling, pre-dispatch evidence, 32-hour dispute window, and vendor payout settlement policy.',
    },
};

const slugifyTitle = (title) =>
    String(title || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);

const formatDate = (date) => new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
}).format(date);

/**
 * Turns the Admin's text into the shape the policy screens render:
 * text before the first "## " line is the introduction, every "## " line starts a section,
 * and every other non-empty line is a paragraph (or a bullet when it starts with "-" or "•").
 */
export const parsePolicyBody = (body) => {
    const intro = [];
    const sections = [];
    for (const raw of String(body || '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        const heading = line.match(/^##\s+(.+)$/);
        if (heading) {
            sections.push({ heading: heading[1].trim(), clauses: [] });
            continue;
        }
        const text = line.replace(/^[-*•]\s+/, '• ');
        if (sections.length) sections[sections.length - 1].clauses.push(text);
        else intro.push(text);
    }
    return { intro: intro.join('\n\n'), sections };
};

// GET /api/policy-documents (public list of published/custom policies)
export const listPublicPolicies = asyncHandler(async (req, res) => {
    const groupFilter = req.query.group ? String(req.query.group).trim() : '';
    const saved = await Settings.find({ key: /^policyDocument:/ }).lean();
    const list = saved
        .map((s) => ({
            slug: s.key.replace(/^policyDocument:/, ''),
            title: s.value?.title || '',
            group: s.value?.group || 'Everyone',
            isCustom: Boolean(s.value?.isCustom),
            lastUpdated: formatDate(s.updatedAt),
        }))
        .filter((item) => !groupFilter || item.group === groupFilter);

    res.set('Cache-Control', 'no-cache');
    res.status(200).json(new ApiResponse(200, list, 'Public policy documents fetched.'));
});

// GET /api/policy-documents/:slug (public). `data` is null while the built-in text is in use.
export const getPublicPolicy = asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const setting = await Settings.findOne({ key: keyFor(slug) }).lean();
    if (!setting && !POLICY_SLUGS.includes(slug)) {
        throw new ApiError(404, 'Policy document not found.');
    }
    const starter = VENDOR_STARTER_DOCS[slug];
    const data = setting ? {
        slug,
        title: setting.value.title,
        group: setting.value.group || 'Everyone',
        isCustom: Boolean(setting.value.isCustom),
        lastUpdated: formatDate(setting.updatedAt),
        ...parsePolicyBody(setting.value.body),
        footer: '',
    } : starter ? {
        slug,
        title: starter.title,
        group: 'Vendors',
        isCustom: false,
        lastUpdated: formatDate(new Date()),
        ...parsePolicyBody(starter.body),
        footer: '',
    } : null;
    res.set('Cache-Control', 'no-cache');
    res.status(200).json(new ApiResponse(200, data, 'Policy document fetched.'));
});

// GET /api/admin/policy-documents
export const listPolicies = asyncHandler(async (req, res) => {
    const saved = await Settings.find({ key: /^policyDocument:/ }).lean();
    const bySlug = new Map(saved.map((s) => [s.key.replace(/^policyDocument:/, ''), s]));

    const builtIn = POLICY_SLUGS.map((slug) => {
        const s = bySlug.get(slug);
        return s
            ? {
                slug,
                edited: true,
                isCustom: false,
                group: s.value?.group || null,
                title: s.value.title,
                body: s.value.body,
                updatedAt: s.updatedAt,
            }
            : { slug, edited: false, isCustom: false };
    });

    const custom = saved
        .filter((s) => !POLICY_SLUGS.includes(s.key.replace(/^policyDocument:/, '')))
        .map((s) => {
            const slug = s.key.replace(/^policyDocument:/, '');
            return {
                slug,
                edited: true,
                isCustom: true,
                group: s.value?.group || 'Vendors',
                title: s.value?.title || slug,
                body: s.value?.body || '',
                updatedAt: s.updatedAt,
            };
        });

    res.status(200).json(new ApiResponse(200, [...builtIn, ...custom], 'Policy documents fetched.'));
});

// POST /api/admin/policy-documents (Create a new custom policy)
export const createPolicy = asyncHandler(async (req, res) => {
    const { title, group = 'Vendors', slug: rawSlug = '', body = '' } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
        throw new ApiError(400, 'Please enter the policy title.');
    }
    if (title.trim().length > MAX_TITLE) {
        throw new ApiError(400, `The title can be at most ${MAX_TITLE} characters.`);
    }
    const resolvedGroup = POLICY_GROUPS.includes(group) ? group : 'Vendors';
    const candidateSlug = String(rawSlug || '').trim().toLowerCase() || slugifyTitle(title);
    if (!candidateSlug || !SLUG_REGEX.test(candidateSlug)) {
        throw new ApiError(400, 'Please provide a valid URL slug (lowercase letters, numbers, hyphens).');
    }

    const existing = await Settings.findOne({ key: keyFor(candidateSlug) }).lean();
    if (existing || POLICY_SLUGS.includes(candidateSlug)) {
        throw new ApiError(409, `A policy with slug "${candidateSlug}" already exists.`);
    }

    const resolvedBody = typeof body === 'string' && body.trim()
        ? body.trim()
        : `## Overview\n${title.trim()} details will be updated here.`;

    if (resolvedBody.length > MAX_BODY) {
        throw new ApiError(400, 'The policy text is too long.');
    }

    const setting = await Settings.create({
        key: keyFor(candidateSlug),
        value: {
            title: title.trim(),
            body: resolvedBody,
            group: resolvedGroup,
            isCustom: true,
        },
    });

    res.status(201).json(new ApiResponse(201, {
        slug: candidateSlug,
        edited: true,
        isCustom: true,
        group: resolvedGroup,
        title: setting.value.title,
        body: setting.value.body,
        updatedAt: setting.updatedAt,
    }, 'New policy created.'));
});

// PUT /api/admin/policy-documents/:slug
export const savePolicy = asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const existing = await Settings.findOne({ key: keyFor(slug) }).lean();
    if (!POLICY_SLUGS.includes(slug) && !existing) {
        throw new ApiError(404, 'Policy document not found.');
    }
    const { title, body, group } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) throw new ApiError(400, 'Please enter the policy title.');
    if (typeof body !== 'string' || !body.trim()) throw new ApiError(400, 'Please enter the policy text.');
    if (title.length > MAX_TITLE) throw new ApiError(400, `The title can be at most ${MAX_TITLE} characters.`);
    if (body.length > MAX_BODY) throw new ApiError(400, 'The policy text is too long.');

    const resolvedGroup = POLICY_GROUPS.includes(group)
        ? group
        : (existing?.value?.group || (slug.startsWith('vendor-') ? 'Vendors' : undefined));
    const isCustom = !POLICY_SLUGS.includes(slug) || Boolean(existing?.value?.isCustom);

    const setting = await Settings.findOneAndUpdate(
        { key: keyFor(slug) },
        {
            $set: {
                value: {
                    title: title.trim(),
                    body: body.trim(),
                    ...(resolvedGroup ? { group: resolvedGroup } : {}),
                    ...(isCustom ? { isCustom: true } : {}),
                },
            },
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();
    res.status(200).json(new ApiResponse(200, {
        slug,
        edited: true,
        isCustom,
        group: setting.value?.group || null,
        title: setting.value.title,
        body: setting.value.body,
        updatedAt: setting.updatedAt,
    }, 'Policy published.'));
});

// DELETE /api/admin/policy-documents/:slug (restores built-in text, or deletes custom policy)
export const resetPolicy = asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const existing = await Settings.findOne({ key: keyFor(slug) }).lean();
    const isBuiltIn = POLICY_SLUGS.includes(slug);
    if (!isBuiltIn && !existing) {
        throw new ApiError(404, 'Policy document not found.');
    }
    await Settings.deleteOne({ key: keyFor(slug) });
    res.status(200).json(new ApiResponse(200, { slug, edited: false, deleted: !isBuiltIn }, isBuiltIn ? 'Original policy restored.' : 'Custom policy deleted.'));
});
