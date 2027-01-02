// Additional requirement checks discovered during the final document review.
// Uses an isolated database and disables real email delivery.
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Vendor from '../src/models/Vendor.model.js';
import Order from '../src/models/Order.model.js';
import Notification from '../src/models/Notification.model.js';
import Payout from '../src/models/VendorOrderPayout.model.js';
import {
  createOrSyncPayoutForDeliveredOrder, holdVendorPayoutAdmin,
  releaseVendorPayoutHoldAdmin, processVendorPayoutLifecycle,
} from '../src/services/vendorPayout.service.js';
Object.assign(process.env,{NODE_ENV:'test',EMAIL_TEST_MODE:'true',SMTP_USER:'',SMTP_PASS:''});
const mongo=await MongoMemoryServer.create();
await mongoose.connect(mongo.getUri(),{dbName:'payout_requirement_recheck'});
const now=Date.now;
const results=[];
try {
  const vendor=await Vendor.create({name:'Requirement review vendor',storeName:'Review store',email:'review@example.test',password:'test-only',status:'approved'});
  const adminId=new mongoose.Types.ObjectId();
  const base={vendorId:vendor._id,status:'delivered',deliveredAt:new Date(),subtotal:1000,total:1000,
    items:[{vendorId:vendor._id,productId:new mongoose.Types.ObjectId(),name:'Review item',price:1000,quantity:1}]};
  const shippingOrder=await Order.create({...base,orderId:'RECHECK-SHIPPING',shipping:100,total:1100});
  const [shipping]=await createOrSyncPayoutForDeliveredOrder(shippingOrder.toObject());
  results.push({requirement:'5. Gross transaction value for a single-vendor order with shipping',
    expected:1100,actual:shipping.grossAmount,pass:shipping.grossAmount===1100});

  const holdOrder=await Order.create({...base,orderId:'RECHECK-HOLD'});
  const [held]=await createOrSyncPayoutForDeliveredOrder(holdOrder.toObject());
  await holdVendorPayoutAdmin({payoutId:held.payoutId,adminId,reason:'Review hold'});
  const later=new Date(+held.eligibilityExpiresAt+3600000);
  Date.now=()=>+later;
  await releaseVendorPayoutHoldAdmin({payoutId:held.payoutId,adminId,reason:'Review resolved'});
  await processVendorPayoutLifecycle(later);
  const events=await Notification.find({'data.payoutId':held.payoutId}).lean();
  const row=await Payout.findById(held._id).lean();
  for(const [label,event] of [['Eligibility expiry notification','ELIGIBILITY_EXPIRED'],['Eligible payout notification','PAYOUT_ELIGIBLE']]) {
    const count=events.filter(n=>n.data?.event===event).length;
    results.push({requirement:'8. '+label+' when hold is released after expiry before scheduler',expected:1,actual:count,
      currentStatus:row.status,pass:count===1});
  }
  for(const result of results) console.log(JSON.stringify(result));
  if(results.some(result=>!result.pass)) process.exitCode=1;
} finally {Date.now=now;await mongoose.disconnect();await mongo.stop();}
