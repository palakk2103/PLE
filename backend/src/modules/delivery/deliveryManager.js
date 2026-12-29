import { isPoRejected, PO_REJECTED_MESSAGE } from '../../services/companyPoOrder.service.js';
import ApiError from '../../utils/ApiError.js';
import deliveryProviderRegistry from './deliveryProviderRegistry.js';
import { DeliveryShipment } from '../../models/DeliveryShipment.model.js';
import { Order } from '../../models/Order.model.js';

export async function createShipment(context) {
    // Checked before the courier is called: a held order must not even get a shipment.
    if (context.orderMongoId || context.orderId) {
        const held = await Order.findOne(context.orderMongoId ? { _id: context.orderMongoId } : { orderId: String(context.orderId) }).select('companyPo');
        if (isPoRejected(held)) throw new ApiError(409, PO_REJECTED_MESSAGE);
    }
    const provider = deliveryProviderRegistry.getProvider(context.preferredProvider);
    const result = await provider.createShipment(context);

    // Save or update DeliveryShipment record
    const shipmentDoc = await DeliveryShipment.findOneAndUpdate(
        { orderId: String(context.orderId) },
        {
            orderId: String(context.orderId),
            orderMongoId: context.orderMongoId || null,
            vendorId: context.vendorId || null,
            providerName: provider.name,
            externalShipmentId: result.externalShipmentId,
            shiprocketOrderId: result.shiprocketOrderId,
            awbCode: result.awbCode,
            courierCompanyId: result.courierCompanyId,
            courierName: result.courierName,
            status: result.rawStatus === 'NEW' ? 'created' : 'pending',
            rawProviderStatus: result.rawStatus,
            trackingUrl: result.trackingUrl,
            pickupLocation: result.pickupLocation,
            timeline: [
                {
                    status: result.rawStatus || 'CREATED',
                    activity: 'Shipment created via deliveryManager',
                    timestamp: new Date(),
                    raw: result.rawResponse
                }
            ]
        },
        { upsert: true, new: true }
    );

    // Link tracking information back to Order document if order exists
    if (context.orderMongoId || context.orderId) {
        const orderQuery = context.orderMongoId
            ? { _id: context.orderMongoId }
            : { orderId: String(context.orderId) };

        // Booking moves this seller's part and the order from pending to processing, never backwards.
        await Order.updateOne(
            { ...orderQuery, vendorItems: { $elemMatch: { ...(context.vendorId && { vendorId: context.vendorId }), status: 'pending' } } },
            { $set: { 'vendorItems.$.status': 'processing' } }
        );
        await Order.updateOne({ ...orderQuery, status: 'pending' }, { $set: { status: 'processing' } });

        // On a split order each AWB stays on its own shipment, so sellers never overwrite each other
        // and the order keeps its own tracking number.
        if (!context.splitOrder) {
            await Order.updateOne(orderQuery, {
                $set: { trackingNumber: result.awbCode || result.externalShipmentId, shippedAt: new Date() }
            });
        }
    }

    return { shipment: shipmentDoc, result };
}

export async function cancelShipment(context) {
    const provider = deliveryProviderRegistry.getProvider(context.preferredProvider);
    const result = await provider.cancelShipment(context);

    if (context.orderId) {
        await DeliveryShipment.updateOne(
            { orderId: String(context.orderId) },
            {
                $set: { status: 'cancelled', rawProviderStatus: 'CANCELLED' },
                $push: {
                    timeline: {
                        status: 'CANCELLED',
                        activity: 'Shipment cancelled',
                        timestamp: new Date()
                    }
                }
            }
        );
    }

    return result;
}

export async function getTrackingInfo(context) {
    const provider = deliveryProviderRegistry.getProvider(context.preferredProvider);
    return await provider.getTrackingInfo(context);
}

export async function getETA(context) {
    const provider = deliveryProviderRegistry.getProvider(context.preferredProvider);
    return await provider.getETA(context);
}

export async function getQuote(context) {
    const provider = deliveryProviderRegistry.getProvider(context.preferredProvider);
    return await provider.getQuote(context);
}

export const deliveryManager = {
    createShipment,
    cancelShipment,
    getTrackingInfo,
    getETA,
    getQuote
};

export default deliveryManager;
