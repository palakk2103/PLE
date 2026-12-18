import express from 'express';
import { razorpayWebhook } from './controllers/sourceNowTransaction.controller.js';
import cors from 'cors';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

// Route imports
import publicRoutes from './routes/public.routes.js';
import userRoutes from './modules/user/routes/user.routes.js';
import adminRoutes from './modules/admin/routes/admin.routes.js';
import vendorRoutes from './modules/vendor/routes/vendor.routes.js';
import deliveryRoutes from './modules/delivery/routes/delivery.routes.js';
import deliveryWebhookRoutes from './routes/deliveryWebhook.routes.js';
import b2bUserRoutes from './modules/b2bUser/routes/index.js';
import fcmTokenRoutes from './routes/fcmTokenRoutes.js';
import walletRoutes from './routes/wallet.routes.js';

// Middleware imports
import { apiLimiter } from './middlewares/rateLimiter.js';
import { kycLinks, serveKycFile } from './services/kycFiles.service.js';
import errorHandler from './middlewares/errorHandler.js';
import notFound from './middlewares/notFound.js';
import { getRobotsTxt, getSitemapXml } from './controllers/seo.controller.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsRoot = path.resolve(__dirname, '../uploads');
const deliveryDocsRoot = path.resolve(uploadsRoot, 'delivery-docs');

// Nginx runs on the same machine, so read the visitor's real IP from its X-Forwarded-For header.
// Without this every visitor counts as 127.0.0.1 and they all share one rate limit.
// 'loopback' ignores the header on direct outside connections, so it cannot be faked.
app.set('trust proxy', 'loopback');

// Mongoose Map fields (variant prices, stock, images) would otherwise be sent as {} wherever a
// controller uses toObject(), so the customer saw the base price but was charged the variant's.
app.set('json replacer', (key, value) => (value instanceof Map ? Object.fromEntries(value) : value));

const isValidDeliveryDocToken = (relativePath, rawToken) => {
    if (!rawToken) return false;
    const [expRaw, providedSignature] = String(rawToken).split('.');
    const exp = Number(expRaw);
    if (!Number.isFinite(exp) || exp <= Date.now() || !providedSignature) return false;

    const payload = `${relativePath}|${exp}`;
    const expectedSignature = crypto
        .createHmac('sha256', process.env.JWT_SECRET || 'delivery-doc-secret')
        .update(payload)
        .digest('hex');

    if (providedSignature.length !== expectedSignature.length) return false;
    return crypto.timingSafeEqual(Buffer.from(providedSignature), Buffer.from(expectedSignature));
};

// ─── Security Middleware ─────────────────────────────────────────────────────
app.use(helmet());
app.use(mongoSanitize());
app.use(cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'x-idempotency-key', 'x-application-token', 'x-api-key', 'x-shiprocket-token', 'x-shiprocket-signature']
}));
app.options('*', cors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'x-idempotency-key', 'x-application-token', 'x-api-key', 'x-shiprocket-token', 'x-shiprocket-signature']
}));

// ─── Webhook Raw Body Routes (Must be mounted before global express.json) ─────
app.use('/api/delivery', deliveryWebhookRoutes);
// Razorpay webhook: the signature is computed over the exact raw body, so it must be read before express.json.
app.post('/api/payments/razorpay/webhook', express.raw({ type: '*/*', limit: '1mb' }), razorpayWebhook);

// ─── Body Parsing ────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Null bytes make MongoDB regex/cast calls throw (a 500); they are never valid input, so drop them.
const stripNullBytes = (v) => {
    if (typeof v === 'string') return v.includes('\u0000') ? v.replace(/\u0000/g, '') : v;
    if (Array.isArray(v)) return v.map(stripNullBytes);
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
        for (const k of Object.keys(v)) v[k] = stripNullBytes(v[k]);
    }
    return v;
};
app.use((req, _res, next) => {
    if (req.query) for (const k of Object.keys(req.query)) req.query[k] = stripNullBytes(req.query[k]);
    if (req.body) req.body = stripNullBytes(req.body);
    next();
});

// ─── Rate Limiting ───────────────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ─── SEO Endpoints ───────────────────────────────────────────────────────────
app.get('/robots.txt', getRobotsTxt);
app.get('/sitemap.xml', getSitemapXml);

// ─── Health Check ────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Server is running',
        timestamp: new Date().toISOString()
    });
});

// ─── API Routes ──────────────────────────────────────────────────────────────
app.use(
    '/uploads/delivery-docs',
    (req, res, next) => {
        const relativePath = `/uploads/delivery-docs${req.path}`;
        const token = req.query.docToken;
        if (!isValidDeliveryDocToken(relativePath, token)) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        next();
    },
    express.static(deliveryDocsRoot, { fallthrough: false })
);

// Everything else under /uploads is public, except the folders that hold people's documents.
// express.static decodes and normalises the path, so the check has to look at the same result:
// comparing the raw URL lets "%64elivery-docs" or "x/../delivery-docs" straight through.
const privateUploadRoots = [deliveryDocsRoot, path.resolve(uploadsRoot, 'tmp')].map((dir) => dir.toLowerCase());
const isPrivateUploadPath = (requestPath) => {
    let decoded;
    try { decoded = decodeURIComponent(requestPath); } catch { return true; }
    const target = path.resolve(uploadsRoot, `.${path.posix.normalize(`/${decoded.replace(/\\/g, '/')}`)}`).toLowerCase();
    return privateUploadRoots.some((root) => target === root || target.startsWith(root + path.sep));
};
app.use(
    '/uploads',
    (req, res, next) => {
        if (isPrivateUploadPath(req.path)) {
            return res.status(403).json({ success: false, message: 'Access denied.' });
        }
        next();
    },
    express.static(uploadsRoot)
);
app.get('/api/kyc-files/:token/:name', serveKycFile); // Private KYC files, short-lived signed links
app.use('/api', publicRoutes);            // Public: products, categories, brands, coupons, banners
app.use('/api/user', kycLinks, userRoutes);         // Customer: auth, addresses, wishlist, reviews, orders
app.use('/api/admin', kycLinks, adminRoutes);     // Admin: auth, vendors, orders, catalog, analytics
app.use('/api/vendor', kycLinks, vendorRoutes);     // Vendor: auth, products, orders, earnings
app.use('/api/delivery', kycLinks, deliveryRoutes); // Delivery: auth, orders
app.use('/api/b2b-user', kycLinks, b2bUserRoutes);  // B2B User: auth, employee management
app.use('/api/wallet', walletRoutes);      // Wallet System: B2B wallet, recharge, admin operations
app.use('/api/fcm-tokens', fcmTokenRoutes); // FCM Tokens


// ─── Error Handling ──────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
