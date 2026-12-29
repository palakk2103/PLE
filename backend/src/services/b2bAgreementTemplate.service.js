import AgreementTemplate from '../models/AgreementTemplate.model.js';
import ApiError from '../utils/ApiError.js';

export const B2B_TEMPLATE_KEY = 'B2B_ACCEPTANCE_EXECUTION';

/** The B2B agreement template on offer right now (null when the Admin has none active). */
export const getActiveB2BTemplate = () =>
    AgreementTemplate.findOne({ templateKey: B2B_TEMPLATE_KEY, status: 'Active' }).sort({ createdAt: -1 }).lean();

/**
 * The applicant says which template they downloaded (templateId). If the Admin has published a newer one
 * since, they must download it again. Without a templateId (older clients) the active one is used.
 */
export const resolveTemplateForSigning = async (templateId) => {
    const active = await getActiveB2BTemplate();
    if (templateId && active && String(active._id) !== String(templateId)) {
        throw new ApiError(409, 'The Acceptance & Execution Agreement template has been updated. Download the new template, sign it, and upload it again.');
    }
    return active;
};

/** What is stored next to the signed file: the exact template version it was signed against. */
export const templateStamp = (template) => (template
    ? { templateId: template._id, templateVersion: template.version, templateUrl: template.url }
    : {});
