import ApiError from '../utils/ApiError.js';
import { cleanupLocalFiles } from '../services/upload.service.js';

/**
 * Validates request body/params/query using a Joi schema
 * Usage: validate(schema, 'body' | 'params' | 'query')
 */
export const validate = (schema, source = 'body') =>
    (req, res, next) => {
        const { error, value } = schema.validate(req[source], { abortEarly: false, stripUnknown: true });
        if (error) {
            const errors = error.details.map((d) => ({
                field: d.path.join('.'),
                message: d.message,
            }));
            // A refused request must not leave its uploaded files behind
            const files = [req.file, ...(Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat())].filter(Boolean);
            return cleanupLocalFiles(files.map((f) => f.path)).catch(() => {}).then(() => next(new ApiError(400, 'Validation failed', errors)));
        }
        req[source] = value; // replace with sanitized value
        next();
    };
