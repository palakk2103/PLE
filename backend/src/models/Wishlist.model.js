import mongoose from 'mongoose';

const wishlistSchema = new mongoose.Schema(
    {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
        items: [
            {
                productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', index: true },
                addedAt: { type: Date, default: Date.now },
                // Options chosen when the item was saved from the cart, e.g. { size: 'M' }
                variant: { type: mongoose.Schema.Types.Mixed },
            },
        ],
    },
    { timestamps: true }
);

const Wishlist = mongoose.models.Wishlist || mongoose.model('Wishlist', wishlistSchema);
export default Wishlist;
