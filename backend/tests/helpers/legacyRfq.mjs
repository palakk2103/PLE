// Custom-item RFQs and Direct RFQs can no longer be created through the API, but records made
// earlier must keep working. These helpers insert such an old record the way the server used to.
import { randomBytes } from 'crypto';
import RFQ from '../../src/models/RFQ.model.js';
import User from '../../src/models/User.model.js';
import B2BCompany from '../../src/models/B2BCompany.model.js';
import { DirectRFQ } from '../../src/models/DirectRFQ.model.js';
import { routeRfqToOwner, notifyRfqRecipient } from '../../src/services/rfqRouting.service.js';
import { createNotification } from '../../src/services/notification.service.js';

const ref = (prefix) => `${prefix}-${randomBytes(3).toString('hex').toUpperCase()}`;

export const oldCustomRfq = async (userId, { status = 'Submitted', ...fields }) => {
    const user = await User.findById(userId).lean();
    const company = await B2BCompany.findById(user.companyId).lean();
    const rfq = new RFQ({
        rfqId: ref('RFQ'), companyId: user.companyId, companyName: company.companyName,
        createdByAdminId: userId, initiatedBy: { role: 'b2bAdmin', id: userId, name: user.name },
        priority: 'Medium', category: 'General', status, ...fields,
    });
    if (status === 'Submitted') await routeRfqToOwner(rfq);
    await rfq.save();
    if (status === 'Submitted') await notifyRfqRecipient(rfq);
    return String(rfq._id);
};

export const oldDirectRfq = async (userId, fields) => {
    const user = await User.findById(userId).lean();
    const drfq = await DirectRFQ.create({
        directRfqId: ref('DRFQ'), employeeId: userId, companyId: user.companyId, status: 'Pending Vendor', ...fields,
    });
    await createNotification({
        recipientId: drfq.vendorId, recipientType: 'vendor', title: 'New Direct RFQ',
        message: `${user.name} sent you Direct RFQ ${drfq.directRfqId}.`,
        type: 'system', data: { rfqId: drfq.directRfqId, id: String(drfq._id) },
    });
    return String(drfq._id);
};
