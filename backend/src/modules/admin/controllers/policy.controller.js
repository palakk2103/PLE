import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Settings from '../../../models/Settings.model.js';

// The policy documents the Admin can rewrite. A document with no saved text shows the text
// that ships with the website and the app.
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
    'execution-acceptance',
    'trademark',
    'cookie',
];

const MAX_TITLE = 200;
const MAX_BODY = 500000;

const keyFor = (slug) => `policyDocument:${slug}`;

const assertSlug = (slug) => {
    if (!POLICY_SLUGS.includes(slug)) throw new ApiError(404, 'Policy document not found.');
};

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

// GET /api/policy-documents/:slug (public). `data` is null while the built-in text is in use.
export const getPublicPolicy = asyncHandler(async (req, res) => {
    assertSlug(req.params.slug);
    const setting = await Settings.findOne({ key: keyFor(req.params.slug) }).lean();
    const data = setting ? {
        title: setting.value.title,
        lastUpdated: formatDate(setting.updatedAt),
        ...parsePolicyBody(setting.value.body),
        footer: '',
    } : null;
    res.set('Cache-Control', 'no-cache');
    res.status(200).json(new ApiResponse(200, data, 'Policy document fetched.'));
});

// GET /api/admin/policy-documents
export const listPolicies = asyncHandler(async (req, res) => {
    const saved = await Settings.find({ key: { $in: POLICY_SLUGS.map(keyFor) } }).lean();
    const byKey = new Map(saved.map((s) => [s.key, s]));
    const data = POLICY_SLUGS.map((slug) => {
        const s = byKey.get(keyFor(slug));
        return s
            ? { slug, edited: true, title: s.value.title, body: s.value.body, updatedAt: s.updatedAt }
            : { slug, edited: false };
    });
    res.status(200).json(new ApiResponse(200, data, 'Policy documents fetched.'));
});

// PUT /api/admin/policy-documents/:slug
export const savePolicy = asyncHandler(async (req, res) => {
    const { slug } = req.params;
    assertSlug(slug);
    const { title, body } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) throw new ApiError(400, 'Please enter the policy title.');
    if (typeof body !== 'string' || !body.trim()) throw new ApiError(400, 'Please enter the policy text.');
    if (title.length > MAX_TITLE) throw new ApiError(400, `The title can be at most ${MAX_TITLE} characters.`);
    if (body.length > MAX_BODY) throw new ApiError(400, 'The policy text is too long.');

    const setting = await Settings.findOneAndUpdate(
        { key: keyFor(slug) },
        { $set: { value: { title: title.trim(), body: body.trim() } } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();
    res.status(200).json(new ApiResponse(200, {
        slug, edited: true, title: setting.value.title, body: setting.value.body, updatedAt: setting.updatedAt,
    }, 'Policy published.'));
});

// DELETE /api/admin/policy-documents/:slug  (back to the built-in text)
export const resetPolicy = asyncHandler(async (req, res) => {
    const { slug } = req.params;
    assertSlug(slug);
    await Settings.deleteOne({ key: keyFor(slug) });
    res.status(200).json(new ApiResponse(200, { slug, edited: false }, 'Original policy restored.'));
});
