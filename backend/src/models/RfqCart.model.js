import mongoose from 'mongoose';

/**
 * RFQ Cart (Procurement Requirements §3.1): the catalogue products a business user is collecting for
 * one Multi-item RFQ. Stored on the server so the web app and the mobile app share it.
 */
const rfqCartItemSchema = new mongoose.Schema({
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1 },
    configuration: { type: String, trim: true, maxlength: 1000 },
    specifications: { type: String, trim: true, maxlength: 2000 },
    instructions: { type: String, trim: true, maxlength: 1000 },
    addedAt: { type: Date, default: Date.now },
}, { _id: false });

const rfqCartSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: [rfqCartItemSchema],
}, { timestamps: true });

const RfqCart = mongoose.models.RfqCart || mongoose.model('RfqCart', rfqCartSchema);
export default RfqCart;
