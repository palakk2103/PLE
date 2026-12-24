import mongoose from 'mongoose';
import { encryptMessage, decryptMessage } from '../utils/chatEncryption.util.js';
import { generateChatCode } from '../utils/generateChatCode.js';

const adminManagedVendorThreadSchema = new mongoose.Schema(
    {
        chatCode: {
            type: String,
            trim: true,
            unique: true,
            sparse: true,
            index: true,
        },
        adminId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Admin',
            required: true,
            index: true,
        },
        managedVendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'ManagedVendorUser',
            required: true,
            index: true,
        },
        shopId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'ManagedShop',
            default: null,
            index: true,
        },
        lastMessage: {
            type: String,
            default: '',
            set: encryptMessage,
            get: decryptMessage,
        },
        lastSenderType: {
            type: String,
            enum: ['admin', 'managed_vendor'],
            default: 'managed_vendor',
        },
        lastActivity: { type: Date, default: Date.now, index: true },
        unreadCountAdmin: { type: Number, default: 0, min: 0 },
        unreadCountVendor: { type: Number, default: 0, min: 0 },
        status: {
            type: String,
            enum: ['active', 'archived', 'resolved'],
            default: 'active',
            index: true,
        },
    },
    {
        timestamps: true,
        toJSON: { getters: true },
        toObject: { getters: true },
    }
);

adminManagedVendorThreadSchema.index({ adminId: 1, managedVendorId: 1 }, { unique: true });

adminManagedVendorThreadSchema.pre('save', async function (next) {
    if (!this.chatCode) {
        const Model = this.constructor;
        for (let i = 0; i < 5; i++) {
            const candidate = generateChatCode('MCH');
            const exists = await Model.exists({ chatCode: candidate });
            if (!exists) {
                this.chatCode = candidate;
                break;
            }
        }
        if (!this.chatCode) {
            this.chatCode = `MCH-${String(this._id).slice(-6).toUpperCase()}`;
        }
    }
    next();
});

const AdminManagedVendorThread = mongoose.models.AdminManagedVendorThread || mongoose.model('AdminManagedVendorThread', adminManagedVendorThreadSchema);
export { AdminManagedVendorThread };
export default AdminManagedVendorThread;

