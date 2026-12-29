import Joi from 'joi';

const objectId = Joi.string().trim().hex().length(24);

export const MAX_PRODUCT_PRICE = 10000000; // Rs 1 crore

const priceRule = Joi.number().greater(0).max(MAX_PRODUCT_PRICE).messages({
    'number.greater': 'Price must be greater than 0.',
    'number.max': 'Price cannot be more than Rs 1,00,00,000.',
});
const originalPriceRule = Joi.number().min(0).max(MAX_PRODUCT_PRICE).allow(null).messages({
    'number.max': 'Original price cannot be more than Rs 1,00,00,000.',
});
// An original price of 0 or null means "no discount shown"; otherwise it cannot be below the selling price.
export const originalNotBelowPrice = (value, helpers) => {
    const { price, originalPrice } = value;
    if (price !== undefined && Number(originalPrice) > 0 && Number(originalPrice) < Number(price)) {
        return helpers.message('Original price cannot be lower than the selling price.');
    }
    return value;
};

export const createProductSchema = Joi.object({
    name: Joi.string().trim().min(2).max(200).required(),
    description: Joi.string().allow('').optional(),
    price: priceRule.required(),
    originalPrice: originalPriceRule.optional(),
    unit: Joi.string().trim().pattern(/[A-Za-z]/).allow('').default('Piece').messages({ 'string.pattern.base': 'Unit must be a word such as Piece, Pair, Box or Kg, not a number.' }),
    categoryId: objectId.allow(null, '').optional(),
    subcategoryId: objectId.allow(null, '').optional(),
    isCustomCategory: Joi.boolean().optional(),
    customCategoryName: Joi.string().allow('', null).optional(),
    customParentCategoryId: objectId.allow(null, '').optional(),
    brandId: objectId.allow(null, '').optional(),
    isCustomBrand: Joi.boolean().optional(),
    customBrandName: Joi.string().allow('', null).optional(),
    stockQuantity: Joi.number().integer().min(0).default(0),
    lowStockThreshold: Joi.number().integer().min(0).default(10),
    stock: Joi.string().valid('in_stock', 'low_stock', 'out_of_stock').optional(),
    salesChannel: Joi.string().valid('B2C', 'B2B', 'BOTH').default('B2C'),
    totalAllowedQuantity: Joi.number().integer().min(0).allow(null).optional(),
    minimumOrderQuantity: Joi.number().integer().min(0).allow(null).optional(),
    warrantyPeriod: Joi.string().allow('', null).optional(),
    guaranteePeriod: Joi.string().allow('', null).optional(),
    hsnCode: Joi.string().allow('', null).optional(),
    taxRate: Joi.number().min(0).max(100).default(18),
    gstMode: Joi.string().valid('category', 'custom').default('category'),
    gstRate: Joi.number().min(0).max(100).optional(),
    flashSale: Joi.boolean().default(false),
    isNewArrival: Joi.boolean().default(false),
    isFeatured: Joi.boolean().optional(),
    isVisible: Joi.boolean().optional(),
    codAllowed: Joi.boolean().optional(),
    returnable: Joi.boolean().optional(),
    cancelable: Joi.boolean().optional(),
    taxIncluded: Joi.boolean().optional(),
    image: Joi.string().allow('').optional(),
    images: Joi.array().items(Joi.string()).optional(),
    tags: Joi.array().items(Joi.string()).optional(),
    seoTitle: Joi.string().allow('', null).optional(),
    seoDescription: Joi.string().allow('', null).optional(),
    relatedProducts: Joi.array().items(objectId).optional(),
    specifications: Joi.object().unknown(true).allow(null).optional(),
    faqs: Joi.array().items(
        Joi.object({
            question: Joi.string().trim().allow('').optional(),
            answer: Joi.string().trim().allow('').optional(),
        })
    ).optional(),
    variants: Joi.object({
        sizes: Joi.array().items(Joi.string()),
        colors: Joi.array().items(Joi.string()),
        attributes: Joi.array().items(
            Joi.object({
                name: Joi.string().trim().allow('').optional(),
                values: Joi.array().items(Joi.string().trim()).optional(),
            })
        ).optional(),
        prices: Joi.object().optional(),
        stockMap: Joi.object().optional(),
        imageMap: Joi.object().optional(),
        defaultVariant: Joi.object({
            size: Joi.string().allow('').optional(),
            color: Joi.string().allow('').optional(),
        }).optional(),
        defaultSelection: Joi.object().optional(),
    }).optional(),
}).unknown(true).custom(originalNotBelowPrice);

export const updateProductSchema = Joi.object({
    name: Joi.string().trim().min(2).max(200).optional(),
    description: Joi.string().allow('').optional(),
    price: priceRule.optional(),
    originalPrice: originalPriceRule.optional(),
    unit: Joi.string().trim().pattern(/[A-Za-z]/).allow('').optional().messages({ 'string.pattern.base': 'Unit must be a word such as Piece, Pair, Box or Kg, not a number.' }),
    categoryId: objectId.allow(null, '').optional(),
    subcategoryId: objectId.allow(null, '').optional(),
    isCustomCategory: Joi.boolean().optional(),
    customCategoryName: Joi.string().allow('', null).optional(),
    customParentCategoryId: objectId.allow(null, '').optional(),
    brandId: objectId.allow(null, '').optional(),
    isCustomBrand: Joi.boolean().optional(),
    customBrandName: Joi.string().allow('', null).optional(),
    stockQuantity: Joi.number().integer().min(0).optional(),
    lowStockThreshold: Joi.number().integer().min(0).optional(),
    stock: Joi.string().valid('in_stock', 'low_stock', 'out_of_stock').optional(),
    salesChannel: Joi.string().valid('B2C', 'B2B', 'BOTH').optional(),
    totalAllowedQuantity: Joi.number().integer().min(0).allow(null).optional(),
    minimumOrderQuantity: Joi.number().integer().min(0).allow(null).optional(),
    warrantyPeriod: Joi.string().allow('', null).optional(),
    guaranteePeriod: Joi.string().allow('', null).optional(),
    hsnCode: Joi.string().allow('', null).optional(),
    taxRate: Joi.number().min(0).max(100).optional(),
    gstMode: Joi.string().valid('category', 'custom').optional(),
    gstRate: Joi.number().min(0).max(100).optional(),
    flashSale: Joi.boolean().optional(),
    isNewArrival: Joi.boolean().optional(),
    isFeatured: Joi.boolean().optional(),
    isVisible: Joi.boolean().optional(),
    codAllowed: Joi.boolean().optional(),
    returnable: Joi.boolean().optional(),
    cancelable: Joi.boolean().optional(),
    taxIncluded: Joi.boolean().optional(),
    image: Joi.string().allow('', null).optional(),
    images: Joi.array().items(Joi.string()).optional(),
    tags: Joi.array().items(Joi.string()).optional(),
    seoTitle: Joi.string().allow('', null).optional(),
    seoDescription: Joi.string().allow('', null).optional(),
    relatedProducts: Joi.array().items(objectId).optional(),
    specifications: Joi.object().unknown(true).allow(null).optional(),
    faqs: Joi.array().items(
        Joi.object({
            question: Joi.string().trim().allow('').optional(),
            answer: Joi.string().trim().allow('').optional(),
        })
    ).optional(),
    variants: Joi.object({
        sizes: Joi.array().items(Joi.string()),
        colors: Joi.array().items(Joi.string()),
        attributes: Joi.array().items(
            Joi.object({
                name: Joi.string().trim().allow('').optional(),
                values: Joi.array().items(Joi.string().trim()).optional(),
            })
        ).optional(),
        prices: Joi.object().optional(),
        stockMap: Joi.object().optional(),
        imageMap: Joi.object().optional(),
        defaultVariant: Joi.object({
            size: Joi.string().allow('').optional(),
            color: Joi.string().allow('').optional(),
        }).optional(),
        defaultSelection: Joi.object().optional(),
    }).optional(),
}).unknown(true).custom(originalNotBelowPrice);

export const productIdParamSchema = Joi.object({
    id: objectId.required(),
});
