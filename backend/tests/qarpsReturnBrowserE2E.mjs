// Reproduce the client's B2B Order Confirmations screen with real API routes.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createServer } from '../../frontend/node_modules/vite/dist/node/index.js';
const { chromium } = createRequire(import.meta.url)('../../.payout-verification/node_modules/playwright');
Object.assign(process.env, { NODE_ENV:'test',EMAIL_TEST_MODE:'true',SMTP_USER:'',SMTP_PASS:'',
    FIREBASE_SERVICE_ACCOUNT:'', JWT_SECRET:crypto.randomUUID(),JWT_REFRESH_SECRET:crypto.randomUUID() });
const output=new URL('../../docs/qarps-verification/',import.meta.url);
await mkdir(output,{recursive:true});
let mongo,server,vite,browser,page;
const checks=[],errors=[];
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS',name)};
try {
    mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
    await mongoose.connect(mongo.getUri(),{dbName:'qarps_return_browser'});
    const [{default:Company},{default:User},{default:Vendor},{default:Order},{default:PO},{default:Qarps},service,{default:app}]=await Promise.all([
        import('../src/models/B2BCompany.model.js'),import('../src/models/User.model.js'),import('../src/models/Vendor.model.js'),
        import('../src/models/Order.model.js'),import('../src/models/PurchaseOrder.model.js'),import('../src/models/QarpsAssessment.model.js'),
        import('../src/services/qarps.service.js'),import('../src/app.js'),
    ]);
    process.env.SMTP_PASS='';
    const password=crypto.randomUUID();
    const company=await Company.create({companyName:'QARPS Browser Company',gstRegistered:false,
        businessEmail:'qarps-company@example.test',businessPhone:'9000000001',companyAddress:'Browser Test Address',
        companyType:'Private Limited Company',ownerSecretKey:password,verificationStatus:'Approved',status:'Active'});
    const buyer=await User.create({name:'Browser B2B Buyer',email:'qarps-buyer@example.test',password,role:'b2bAdmin',
        companyId:company._id,isVerified:true,isActive:true});
    const stranger=await User.create({name:'Other Buyer',email:'qarps-other@example.com',password,isVerified:true});
    const vendor=await Vendor.create({name:'Browser Seller',storeName:'QARPS Browser Store',email:'qarps-seller@example.test',password,status:'approved'});
    const today=new Date();
    async function fixture(number,days,codes=true) {
        const order=await Order.create({orderId:number,userId:buyer._id,companyId:company._id,vendorId:vendor._id,
            orderType:'b2b',status:'processing',paymentStatus:'paid',subtotal:1000,total:1000,
            items:[{productId:new mongoose.Types.ObjectId(),vendorId:vendor._id,name:'QARPS Browser Product',price:500,quantity:2}]});
        await service.activateQarpsForOrder(order._id);
        if(codes) await service.declareAndGenerateCodes({orderId:order._id,vendorId:vendor._id,actorId:vendor._id,
            totalPieces:2,totalCrates:1,crateAllocations:[{crateNumber:1,productAllocations:[{productName:'QARPS Browser Product',quantity:2}]}]});
        if(days!==null) await Order.updateOne({_id:order._id},{$set:{status:'delivered',deliveredAt:new Date(+today-days*86400000)}});
        await PO.create({poNumber:'PO-'+number,orderId:order._id,orderNumber:number,companyId:company._id,vendorId:vendor._id,
            sourceType:'DirectPurchase',companyDetails:{name:company.companyName,email:buyer.email,phone:'9000000001',address:'Test Address'},
            vendorDetails:{storeName:vendor.storeName,name:vendor.name,email:vendor.email,phone:'9000000002'},
            productDetails:{name:'QARPS Browser Product',qty:2,unitPrice:500,totalPrice:1000},pricing:{subtotal:1000,total:1000},
            deliveryInformation:{shippingAddress:'Test Address'},status:'Completed',paymentStatus:'Paid'});
        return order;
    }
    const eligible=await fixture('QARPS-ELIGIBLE',1);
    const undelivered=await fixture('QARPS-PAID-NOT-DELIVERED',null);
    const expired=await fixture('QARPS-EXPIRED',10);
    const noCodes=await fixture('QARPS-NO-CODES',1,false);
    check('Legacy delivered order initially has missing QARPS delivery',!(await Qarps.findOne({orderId:eligible._id})).shipping1.deliveredAt);
    const {handleOrderStatusTransition}=await import('../src/services/orderStatus.service.js');
    const futureOrder=await Order.create({orderId:'QARPS-NEW-DELIVERY',orderType:'b2b',status:'processing',userId:buyer._id,
        companyId:company._id,vendorId:vendor._id,total:1000,subtotal:1000,
        items:[{vendorId:vendor._id,name:'New delivery item',price:1000,quantity:1}]});
    await handleOrderStatusTransition(futureOrder,'delivered',{notifyCustomer:false,updatedByRole:'system'});
    const synced=await Qarps.findOne({orderId:futureOrder._id});
    check('Normal order delivery automatically activates and synchronises QARPS',synced?.shipping1?.deliveredAt && +synced.shipping1.deliveredAt===+futureOrder.deliveredAt);
    const calendar={shipping1:{deliveredAt:'2027-01-01T15:30:00+05:30'},items:[{assessmentCode:'ONE'}]};
    const policy={returnWindowDays:7,returnWindowStartsNextDay:false};
    const boundary=service.getQarpsReturnEligibility(calendar,policy,new Date('2027-01-07T23:59:59.999+05:30'));
    check('Seven calendar days expire at the end of day seven in IST',boundary.canRequest&&boundary.deadlineAt.toISOString()==='2027-01-07T18:29:59.999Z');
    check('Backend closes eligibility immediately after the cutoff',!service.getQarpsReturnEligibility(calendar,policy,new Date('2027-01-08T00:00:00+05:30')).canRequest);
    check('Existing next-day policy setting remains effective',service.getQarpsReturnEligibility(calendar,{...policy,returnWindowStartsNextDay:true},new Date('2027-01-08T12:00:00+05:30')).canRequest);

    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const apiOrigin=`http://127.0.0.1:${server.address().port}`;
    const root=fileURLToPath(new URL('../../frontend/',import.meta.url));process.chdir(root);
    vite=await createServer({root,server:{host:'127.0.0.1',port:0,proxy:{'/api':{target:apiOrigin,changeOrigin:true}}},
        define:{'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api')}});
    await vite.listen();const origin=`http://127.0.0.1:${vite.httpServer.address().port}`;
    browser=await chromium.launch({executablePath:process.env.PAYOUT_BROWSER_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
    const context=await browser.newContext({viewport:{width:1364,height:800}});
    await context.route('**/*',route=>['127.0.0.1','localhost'].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
    page=await context.newPage();page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/b2b/login');
    await page.locator('input[name="email"]').fill(buyer.email);
    await page.locator('input[name="password"]').fill(password);
    const login=page.waitForResponse(r=>r.url().includes('/b2b-user/auth/login')&&r.request().method()==='POST');
    await page.locator('button[type="submit"]').click();
    assert.equal((await login).status(),200);
    await page.waitForFunction(()=>!!(sessionStorage.getItem('b2bAdminToken')||localStorage.getItem('b2bAdminToken')));
    await page.waitForURL(url=>!url.pathname.includes('/login'));
    check('B2B buyer logs in through actual website and API',true);
    const token=await page.evaluate(()=>sessionStorage.getItem('b2bAdminToken')||localStorage.getItem('b2bAdminToken'));
    const headers={Authorization:`Bearer ${token}`};
    const otherLogin=await context.request.post(origin+'/api/user/auth/login',{data:{email:stranger.email,password}});
    assert.equal(otherLogin.status(),200);
    const otherToken=(await otherLogin.json()).data.accessToken;
    const foreignHeaders={Authorization:`Bearer ${otherToken}`};
    check('Other buyer cannot view this QARPS order',(await context.request.get(`${origin}/api/user/qarps/orders/${eligible._id}`,{headers:foreignHeaders})).status()===403);
    check('Other buyer cannot submit a return',(await context.request.post(`${origin}/api/user/qarps/orders/${eligible._id}/returns`,{headers:foreignHeaders,data:{scope:'ITEM',affectedCodes:['QNT-CRT1-01']}})).status()===403);
    async function openOrder(order) {
        await page.goto(origin+'/b2b-dashboard/purchase-orders');
        const search=page.getByPlaceholder('Search by PO Number, Vendor, Item...');await search.fill('PO-'+order.orderId);
        await page.getByRole('button',{name:'View PO',exact:true}).click();
        await page.getByRole('button',{name:'Return / QARPS',exact:true}).click();
        await page.getByRole('heading',{name:'Return / Replacement',exact:true}).waitFor();
    }
    await openOrder(eligible);
    await page.getByRole('button',{name:'Submit Return / Replacement Request',exact:true}).waitFor();
    check('Order Confirmations has a visible Return / QARPS shortcut and working return form',true);
    const loaded=await Qarps.findOne({orderId:eligible._id});
    const recorded=await Order.findById(eligible._id);
    check('Opening an old order repairs missing QARPS delivery using original timestamp',+loaded.shipping1.deliveredAt===+recorded.deliveredAt);
    const originalTime=+loaded.shipping1.deliveredAt;
    await page.getByPlaceholder('Affected Assessment Codes (comma-separated, e.g. QNT-CRT1-01, QNT-CRT1-02)').fill('QNT-CRT1-01');
    await page.getByPlaceholder('Evidence ZIP File URL').fill('https://example.test/return-evidence.zip');
    await page.getByPlaceholder('Describe issue...').fill('Browser test damaged item');
    const submitted=page.waitForResponse(r=>r.url().endsWith(`/qarps/orders/${eligible._id}/returns`)&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Submit Return / Replacement Request',exact:true}).click();
    assert.equal((await submitted).status(),201);
    let requests=(await Qarps.findOne({orderId:eligible._id})).returnRequests;
    check('Return request is saved with evidence and selected assessment code',requests.length===1&&requests[0].affectedCodes[0]==='QNT-CRT1-01'&&requests[0].evidenceZipUrl.includes('return-evidence.zip'));
    await page.getByRole('combobox').filter({has:page.locator('option[value="REPLACEMENT"]')}).selectOption('REPLACEMENT');
    await page.getByRole('combobox').filter({has:page.locator('option[value="WHOLE_ORDER"]')}).selectOption('WHOLE_ORDER');
    await page.getByPlaceholder('Affected Assessment Codes (comma-separated, e.g. QNT-CRT1-01, QNT-CRT1-02)').fill('');
    const replaced=page.waitForResponse(r=>r.url().endsWith(`/qarps/orders/${eligible._id}/returns`)&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Submit Return / Replacement Request',exact:true}).click();
    assert.equal((await replaced).status(),201);
    requests=(await Qarps.findOne({orderId:eligible._id})).returnRequests;
    check('Whole-order replacement submits all registered codes',requests.at(-1).requestType==='REPLACEMENT'&&requests.at(-1).affectedCodes.length===2);
    await page.screenshot({path:fileURLToPath(new URL('return-ready.png',output)),fullPage:true});
    await context.request.get(`${origin}/api/user/qarps/orders/${eligible._id}`,{headers});
    const replay=await Qarps.findOne({orderId:eligible._id});
    check('Repeated reads preserve delivery date and append a single sync audit',+replay.shipping1.deliveredAt===originalTime&&replay.auditTrail.filter(e=>e.eventType==='ORDER_DELIVERY_SYNCED').length===1);
    await Qarps.updateOne({orderId:eligible._id},{$set:{packingCompletedAt:new Date(originalTime-1000)}});
    const repeated=await service.updateShipping1State({orderId:eligible._id,actorId:vendor._id,
        status:'DELIVERED',deliveredAt:new Date(originalTime+86400000)});
    check('Repeated delivery preserves original deadline and active returns',+repeated.shipping1.deliveredAt===originalTime&&repeated.status==='RETURN_OR_DISPUTE_ACTIVE');
    const unknown=await context.request.post(`${origin}/api/user/qarps/orders/${eligible._id}/returns`,{headers,data:{scope:'ITEM',affectedCodes:['UNKNOWN'],reasonCategory:'GOOD_PRODUCT_VOLUNTARY',reasonDetails:'Invalid code test'}});
    check('Backend rejects assessment codes outside the order',unknown.status()===400);
    await openOrder(undelivered);
    check('Paid and Completed labels do not unlock returns before delivery',await page.getByText('Return / replacement becomes available after delivery is confirmed.',{exact:true}).count()===1 && await page.getByRole('button',{name:'Submit Return / Replacement Request',exact:true}).count()===0);
    await openOrder(expired);
    check('Expired order clearly explains why returns are unavailable',await page.getByText('The return / replacement window has expired.',{exact:true}).count()===1);
    await openOrder(noCodes);
    check('Delivered legacy order without assessment codes shows a clear seller action',await page.getByText('Delivery is recorded. The seller must provide the QARPS assessment codes before a return / replacement can be submitted.',{exact:true}).count()===1);
    await page.screenshot({path:fileURLToPath(new URL('awaiting-codes.png',output)),fullPage:true});
    let outage=true;
    await page.route(`**/api/user/qarps/orders/${noCodes._id}`,route=>outage
        ? route.fulfill({status:503,json:{message:'Temporary QARPS service error'}}) : route.continue());
    await page.reload();
    await page.getByPlaceholder('Search by PO Number, Vendor, Item...').fill('PO-'+noCodes.orderId);
    await page.getByRole('button',{name:'View PO',exact:true}).click();
    await page.getByRole('button',{name:'Return / QARPS',exact:true}).click();
    await page.getByRole('button',{name:'Retry QARPS',exact:true}).waitFor();
    check('API failure is visible instead of a fake ACTIVATED state',await page.getByText('Temporary QARPS service error',{exact:true}).count()>0);
    outage=false;
    await page.getByRole('button',{name:'Retry QARPS',exact:true}).click();
    await page.getByRole('heading',{name:'Return / Replacement',exact:true}).waitFor();
    check('Retry recovers against the real backend',await page.getByRole('button',{name:'Retry QARPS',exact:true}).count()===0);
    check('No unhandled browser exceptions',errors.length===0);
    console.log(`QARPS return browser summary: ${checks.length} passed`);
}catch(e){console.error(e.stack);process.exitCode=1;if(page)await page.screenshot({path:fileURLToPath(new URL('failure.png',output)),fullPage:true}).catch(()=>{});
}finally{
    await writeFile(new URL('results.json',output),JSON.stringify({passed:checks.length,checks,errors,success:!process.exitCode},null,2));
    await browser?.close();await vite?.close();server?.closeAllConnections();if(server)await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();await mongo?.stop();process.exit(process.exitCode||0);
}
