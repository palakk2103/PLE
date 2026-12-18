import ApiError from '../utils/ApiError.js';
import { cleanupRequestUploads } from './upload.js';

// Global error handler — must be last middleware in Express
const errorHandler = async (err, req, res, next) => {
    // A request that failed must not leave its uploaded temp files on the server
    await cleanupRequestUploads(req).catch(() => {});

    let error = err;

    // Multer upload errors (file too large, unexpected field, ...) are client errors
    if (err?.name === 'MulterError') {
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'File is too large.'
            : err.code === 'LIMIT_UNEXPECTED_FILE'
                ? `Unexpected file field: ${err.field}`
                : err.message;
        error = new ApiError(400, message);
    }

    // Wrap non-ApiError instances
    if (!(error instanceof ApiError)) {
        const statusCode = error.statusCode || 500;
        const message = error.message || 'Internal Server Error';
        error = new ApiError(statusCode, message, error.errors || [], err.stack);
    }



    // Mongoose duplicate key error
    if (err.code === 11000) {
        const field = Object.keys(err.keyValue)[0];
        error = new ApiError(409, `${field} already exists.`);
    }

    // Mongoose validation error
    if (err.name === 'ValidationError') {
        const errors = Object.values(err.errors).map((e) => ({
            field: e.path,
            message: e.message,
        }));
        error = new ApiError(400, 'Validation failed', errors);
    }

    // Mongoose cast error (invalid ObjectId)
    if (err.name === 'CastError') {
        error = new ApiError(400, `Invalid ${err.path}: ${err.value}`);
    }

    const response = {
        success: false,
        message: error.message,
        ...(error.errors?.length > 0 && { errors: error.errors }),
        ...(error.data && { data: error.data }),
        // Code details only when a developer asks for them: a server left on "development" must not leak them.
        ...(process.env.NODE_ENV === 'development' && process.env.EXPOSE_ERROR_STACK === 'true' && { stack: error.stack }),
    };

    res.status(error.statusCode || 500).json(response);
};

export default errorHandler;
