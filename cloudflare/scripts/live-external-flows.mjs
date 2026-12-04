// Manual opt-in live acceptance; payment checkout is completed in the real sandbox UI.
// Run from the repository root. Only ignored .runtime files hold accounts, receipts and results.
// No paid states, provider signatures or historical credit timestamps are inserted online.
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const origin = "https://campus-marketplace.campus-xuz313928.workers.dev", root = "cloudflare/.runtime/";
const file = root + "payment-acceptance-private.json", state = JSON.parse(await fs.readFile(file, "utf8")), actors = JSON.parse(await fs.readFile(root + "live-extreme-private.json", "utf8")), mail = JSON.parse(await fs.readFile(root + "email-acceptance-private.json", "utf8"));
const save = async () => {
  const value = JSON.stringify(state);
  JSON.parse(value);
  await fs.writeFile(file + ".tmp", value);
  await fs.rename(file + ".tmp", file);
};
const request = async (p, method, body, actor) => {
  const run = async () => {
    const r2 = await fetch(origin + "/api" + p, { method, headers: { "Content-Type": "application/json", ...actor?.accessToken ? { Authorization: "Bearer " + actor.accessToken } : {} }, ...body === void 0 ? {} : { body: JSON.stringify(body) }, signal: AbortSignal.timeout(45e3) });
    return { status: r2.status, ...await r2.json() };
  };
  let r = await run();
  if (r.status === 401 && actor?.refreshToken) {
    const renewal = await request("/auth/refresh", "POST", { refreshToken: actor.refreshToken });
    assert.equal(renewal.status, 200);
    Object.assign(actor, renewal.data);
    const source = actor === mail.session ? root + "email-acceptance-private.json" : root + "live-extreme-private.json";
    await fs.writeFile(source + ".tmp", JSON.stringify(actor === mail.session ? mail : actors));
    JSON.parse(await fs.readFile(source + ".tmp", "utf8"));
    await fs.rename(source + ".tmp", source);
    r = await run();
  }
  return r;
};
const api = async (p, method = "GET", body, who = "buyer") => {
  const actor = who === "buyer" ? mail.session : actors.accounts[who];
  const r = await request(p, method, body, actor);
  assert.equal(r.status, 200, p + " " + r.message);
  return r.data;
};
const stage = process.argv[2] || "prepare", name = process.argv[3] || "physical";
state.scenarios ??= {};
assert.equal(state.sandbox, true, "Only sandbox acceptance is allowed");
assert.equal((await api("/payment/availability")).sandbox, true);
if (stage === "prepare") {
  if (!state.scenarios[name]) {
    const category = (await api("/categories/tree"))[0];
    const virtual = name === "virtual";
    const goodsId = await api("/goods", "POST", { title: "[极端验收] 渠道" + name, description: "受控沙箱支付与退款闭环验收，不对外交易，不用于独立训练样本。", price: 0.02, categoryId: category.id, condition: "LIGHTLY_USED", images: ["/static/branding/campus.svg"], goodsType: virtual ? "VIRTUAL" : "PHYSICAL", ...virtual ? { virtualDeliveryMode: "DIGITAL_FILE" } : { deliveryMethod: "BOTH" } }, "seller");
    state.scenarios[name] = { goodsId };
    await save();
    state.scenarios[name].orderNo = await api("/orders", "POST", { goodsId });
    await save();
    await api("/orders/" + state.scenarios[name].orderNo + "/delivery", "POST", virtual ? { deliveryMethod: "VIRTUAL" } : name === "physical" ? { deliveryMethod: "EXPRESS", receiverName: "QA收货验收", receiverPhone: "00000000", receiverAddress: "受控测试不实际寄送" } : { deliveryMethod: "SELF_PICKUP" });
  }
  const s = state.scenarios[name];
  const payment = await api("/orders/" + s.orderNo + "/pay", "POST", {});
  assert.ok(payment.paymentUrl.startsWith("https://openapi-sandbox.dl.alipaydev.com/"));
  Object.assign(s, { paymentUrl: payment.paymentUrl, preparedAt: (/* @__PURE__ */ new Date()).toISOString() });
  await save();
  console.log(JSON.stringify({ scenario: name, orderNo: s.orderNo, goodsId: s.goodsId, amount: 0.02, sandbox: true, paymentPrepared: true }));
} else if (stage === "sync") {
  const s = state.scenarios[name];
  const result = await api("/payment/status/" + s.orderNo + "/sync", "POST", {});
  s.lastSync = result;
  await save();
  console.log(JSON.stringify(result));
} else if (stage === "fulfill") {
  const s = state.scenarios[name];
  let t = await api("/orders/" + s.orderNo);
  assert.ok(t.paymentVerified);
  if (name === "virtual" && t.status === "PAID") await api("/orders/" + s.orderNo + "/virtual-delivery", "POST", { deliveryNote: "[受控测试] 数字交付闭环验收内容，不包含第三方资料" }, "seller");
  if (name === "physical" && t.status === "PAID") await api("/orders/" + s.orderNo + "/ship", "POST", { company: "受控QA验收不实际寄送", trackingNumber: "QAACCEPTANCE1204" }, "seller");
  t = await api("/orders/" + s.orderNo);
  if (t.status !== "COMPLETED") t = await api("/orders/" + s.orderNo + "/confirm-receipt", "POST", {});
  assert.equal(t.status, "COMPLETED");
  assert.equal(t.creditStatus, "OBSERVING");
  s.fulfilledAt = (/* @__PURE__ */ new Date()).toISOString();
  await save();
  console.log(JSON.stringify({ scenario: name, status: t.status, creditStatus: t.creditStatus, creditEligibleAt: t.creditEligibleAt }));
} else if (stage === "refund") {
  const s = state.scenarios[name];
  let trade = await api("/orders/" + s.orderNo);
  assert.equal(trade.paymentVerified, true);
  if (!s.refund) {
    s.refund = await api("/orders/" + s.orderNo + "/refunds", "POST", { note: "[受控测试] 实际沙箱退款验收，无真实货款" });
    await save();
  }
  if (!s.refundDone) {
    const duplicate = await request("/orders/" + s.orderNo + "/refunds", "POST", { note: "[受控测试] 验证重复退款申请" }, mail.session);
    assert.equal(duplicate.status, 409);
  }
  const admin = JSON.parse(await fs.readFile(root + "live-extreme-admin-session-private.json", "utf8"));
  const adminActor = { accessToken: admin.bootstrapAccessToken };
  const approve = await request("/admin/refunds/" + s.refund.refundNo + "/approve", "PUT", {}, adminActor);
  assert.equal(approve.status, 200, approve.message);
  assert.equal(approve.data.status, "REFUNDED");
  const again = await request("/admin/refunds/" + s.refund.refundNo + "/approve", "PUT", {}, adminActor);
  assert.equal(again.status, 200, again.message);
  trade = await api("/orders/" + s.orderNo);
  assert.equal(trade.status, "REFUNDED");
  assert.equal(trade.creditStatus, "REVOKED");
  assert.equal(trade.pendingCaseCount, 0);
  const credit = await api("/credit/my");
  assert.equal(credit.bayesianScore, 50);
  s.refundDone = { status: trade.status, creditStatus: trade.creditStatus, refundedAmount: trade.refundedAmount, channelVerified: approve.data.channelVerified, duplicateApprovalIdempotent: true, checkedAt: (/* @__PURE__ */ new Date()).toISOString() };
  await save();
  console.log(JSON.stringify(s.refundDone));
} else if (stage === "partial") {
  const s = state.scenarios[name], trade = await api("/orders/" + s.orderNo);
  assert.equal(trade.status, "COMPLETED");
  const admin = JSON.parse(await fs.readFile(root + "live-extreme-admin-session-private.json", "utf8")), adminActor = { accessToken: admin.bootstrapAccessToken };
  if (!s.disputeId) {
    s.disputeId = await api("/disputes", "POST", { orderId: trade.id, description: "[受控测试] 虚拟交付差异场景，验证部分退款与信誉责任流程", attachments: [] });
    await save();
  }
  let record = await request("/admin/disputes/" + s.disputeId, "GET", void 0, adminActor);
  assert.equal(record.status, 200, record.message);
  if (["PENDING", "ESCALATED", "SUBMITTED", "PENDING_ARBITRATION"].includes(record.data.status)) {
    const claim = await request("/admin/disputes/" + s.disputeId + "/claim", "POST", {}, adminActor);
    assert.equal(claim.status, 200, claim.message);
  }
  const before = await api("/credit/my", "GET", void 0, "seller");
  const result = await request("/admin/disputes/" + s.disputeId + "/arbitrate", "POST", { result: "PARTIAL_REFUND", refundAmount: 0.01, reason: "[受控测试] 双方均为受控验收账号，按虚拟交付差异场景验证沙箱部分退款与责任记账，结束后申诉复核", penaltyType: "MISMATCH", responsibleUserId: actors.accounts.seller.id }, adminActor);
  assert.equal(result.status, 200, result.message);
  const after = await api("/credit/my", "GET", void 0, "seller");
  const t = await api("/orders/" + s.orderNo);
  assert.equal(t.refundedAmount, 0.01);
  assert.equal(t.status, "COMPLETED");
  assert.equal(t.creditStatus, "REVOKED");
  assert.equal(t.pendingCaseCount, 0);
  assert.ok(after.bayesianScore < before.bayesianScore);
  s.partialDone = { amount: t.refundedAmount, status: t.status, creditStatus: t.creditStatus, sellerBefore: before.bayesianScore, sellerAfter: after.bayesianScore, checkedAt: (/* @__PURE__ */ new Date()).toISOString() };
  await save();
  console.log(JSON.stringify(s.partialDone));
} else if (stage === "appeal") {
  const s = state.scenarios[name];
  assert.ok(s.partialDone);
  const before = await api("/credit/my", "GET", void 0, "seller");
  if (!s.appeal) {
    s.appeal = await api("/appeals", "POST", { targetType: "DISPUTE_DECISION", targetId: s.disputeId, reason: "[受控测试] 预设责任验证结束，双方均为受控测试账号，申请复核撤销测试责任，不恢复已退款的正履约证据" }, "seller");
    await save();
  }
  const duplicate = await request("/appeals", "POST", { targetType: "DISPUTE_DECISION", targetId: s.disputeId, reason: "[受控测试] 验证重复申诉拦截" }, actors.accounts.seller);
  assert.equal(duplicate.status, 409);
  const admin = JSON.parse(await fs.readFile(root + "live-extreme-admin-session-private.json", "utf8"));
  const approved = await request("/admin/appeals/" + s.appeal.id + "/review", "POST", { status: "APPROVED", reviewComment: "[受控测试] 核对双方受控测试标识与预设场景，撤销测试责任处罚；渠道部分退款事实保留，正履约证据继续撤销" }, { accessToken: admin.bootstrapAccessToken });
  assert.equal(approved.status, 200, approved.message);
  const after = await api("/credit/my", "GET", void 0, "seller");
  assert.equal(after.bayesianScore, 50);
  assert.equal(after.settledBreachCount, 0);
  const trade = await api("/orders/" + s.orderNo);
  assert.equal(trade.creditStatus, "REVOKED");
  assert.equal(trade.pendingCaseCount, 0);
  s.appealDone = { sellerBefore: before.bayesianScore, sellerAfter: after.bayesianScore, creditStatus: trade.creditStatus, refundStillPreserved: trade.refundedAmount === 0.01, checkedAt: (/* @__PURE__ */ new Date()).toISOString() };
  await save();
  console.log(JSON.stringify(s.appealDone));
} else if (stage === "regression") {
  const admin = JSON.parse(await fs.readFile(root + "live-extreme-admin-session-private.json", "utf8")), adminActor = { accessToken: admin.bootstrapAccessToken }, physical = state.scenarios.physical, virtual = state.scenarios.virtual;
  const checks = [];
  const check = async (name2, fn) => {
    await fn();
    checks.push(name2);
    console.log("PASS " + name2);
  };
  await check("Real SMTP receipt and public email registration", async () => {
    assert.ok(mail.verification?.inboxReceived && mail.verification?.registeredViaPublicApi && mail.verification?.incorrectCodeRejected && mail.verification?.emailVerified);
    const me = await api("/users/profile");
    assert.equal(me.emailVerified, true);
  });
  await check("Real paid physical order completed, full refund revoked its fulfillment evidence", async () => {
    const t = await api("/orders/" + physical.orderNo);
    assert.equal(t.paymentVerified, true);
    assert.equal(t.status, "REFUNDED");
    assert.equal(t.refundedAmount, 0.02);
    assert.equal(t.creditStatus, "REVOKED");
  });
  await check("Real paid virtual order completed, partial refund and appeal preserved the ledger", async () => {
    const t = await api("/orders/" + virtual.orderNo);
    assert.equal(t.paymentVerified, true);
    assert.equal(t.status, "COMPLETED");
    assert.equal(t.refundedAmount, 0.01);
    assert.equal(t.creditStatus, "REVOKED");
    assert.equal(t.pendingCaseCount, 0);
    assert.equal(virtual.partialDone.sellerBefore, 50);
    assert.equal(virtual.partialDone.sellerAfter, 33.33);
    assert.equal(virtual.appealDone.sellerAfter, 50);
  });
  await check("Five concurrent duplicate refund approvals remain idempotent", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => request("/admin/refunds/" + physical.refund.refundNo + "/approve", "PUT", {}, adminActor)));
    for (const r of results) {
      assert.equal(r.status, 200, r.message);
      assert.equal(r.data.status, "REFUNDED");
    }
  });
  await check("Executed refund cannot be rejected or lose its confirmed state", async () => {
    const r = await request("/admin/refunds/" + physical.refund.refundNo + "/reject", "PUT", { reason: "[受控测试] 不允许覆盖已经确认的退款" }, adminActor);
    assert.equal(r.status, 409);
    const after = await request("/admin/refunds/" + physical.refund.refundNo, "GET", void 0, adminActor);
    assert.equal(after.data.status, "REFUNDED");
    assert.equal(after.data.channelVerified, true);
  });
  await check("Other users cannot read the order or approve refunds", async () => {
    assert.equal((await request("/orders/" + physical.orderNo, "GET", void 0, actors.accounts.buyerB)).status, 403);
    assert.equal((await request("/admin/refunds/" + physical.refund.refundNo + "/approve", "PUT", {}, actors.accounts.buyerA)).status, 403);
  });
  await check("Tampered payment notification cannot overwrite a refunded order", async () => {
    const body = new URLSearchParams({ app_id: new URL(physical.paymentUrl).searchParams.get("app_id"), seller_id: state.sellerId, out_trade_no: physical.orderNo, trade_no: "QA-TAMPERED", trade_status: "TRADE_SUCCESS", total_amount: "99.99", sign_type: "RSA2", sign: "invalid" });
    const response = await fetch(origin + "/api/payment/alipay/notify", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(45e3) });
    assert.equal(response.status, 400);
    assert.equal((await api("/orders/" + physical.orderNo)).status, "REFUNDED");
  });
  await check("Fractional, negative, zero and excessive partial refunds are rejected online", async () => {
    const oldProbe = state.amountProbe ? await request("/admin/disputes/" + state.amountProbe, "GET", void 0, adminActor) : null;
    if (!state.amountProbe || oldProbe?.data?.status === "COMPLETED") {
      const t = await api("/orders/" + virtual.orderNo);
      state.amountProbe = await api("/disputes", "POST", { orderId: t.id, description: "[受控测试] 仅验证退款金额边界，未发生新的真实争议", attachments: [] });
      await save();
      const claim = await request("/admin/disputes/" + state.amountProbe + "/claim", "POST", {}, adminActor);
      assert.equal(claim.status, 200, claim.message);
    }
    for (const value of [1e-3, 0, -0.01, 0.03]) {
      const r = await request("/admin/disputes/" + state.amountProbe + "/arbitrate", "POST", { result: "PARTIAL_REFUND", refundAmount: value, reason: "[受控测试] 输入金额边界验证，不应生成渠道退款请求或新增退款流水" }, adminActor);
      assert.equal(r.status, 400, r.message);
    }
    const closed = await request("/admin/disputes/" + state.amountProbe + "/arbitrate", "POST", { result: "REJECT", reason: "[受控测试] 金额边界校验结束，没有新增退款事实，关闭本次验证记录" }, adminActor);
    assert.equal(closed.status, 200, closed.message);
  });
  await check("Matured ledger scores match the decay formula and the monthly cap", async () => {
    const evidence = JSON.parse(await fs.readFile(root + "credit-live-ledger-private.json", "utf8")), monthly = /* @__PURE__ */ new Set();
    for (const row of evidence.events.filter((x) => x.kind === "FULFILLMENT" && x.state === "SETTLED")) {
      assert.ok(Date.parse(row.mature_at) <= Date.now());
      const key = row.user_id + "-" + row.opponent_id + "-" + row.month;
      assert.ok(!monthly.has(key));
      monthly.add(key);
    }
    for (const id of [2, 3, 7, 8]) {
      const r = await api("/credit/user/" + id), asOf = Date.parse(r.asOf + "+08:00");
      let positive = 0, negative = 0;
      for (const e of evidence.events.filter((x) => x.user_id === id && x.state === "SETTLED")) {
        const w = e.weight * Math.pow(0.5, Math.max(0, asOf - Date.parse(e.completed_at)) / (60 * 864e5));
        if (e.kind === "FULFILLMENT") positive += w;
        else negative += w;
      }
      const expected = Math.round(1e4 * (1 + positive) / (2 + positive + negative)) / 100;
      assert.equal(r.bayesianScore, expected);
      assert.ok(r.bayesianScore > 50);
    }
  });
  await check("Repeated real maintenance runs do not double credit mature evidence", async () => {
    const before = await api("/credit/user/2");
    for (let n = 0; n < 2; n++) {
      const r = await request("/admin/maintenance", "POST", {}, adminActor);
      assert.equal(r.status, 200, r.message);
      assert.ok(r.data.completedAt);
    }
    const after = await api("/credit/user/2");
    assert.ok(Math.abs(before.bayesianScore - after.bayesianScore) <= 0.01);
    assert.equal(after.settledFulfillmentCount, before.settledFulfillmentCount);
    const s = await api("/credit/my", "GET", void 0, "seller");
    assert.equal(s.bayesianScore, 50);
  });
  await check("Five concurrent credit reads agree with the restored score", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => api("/credit/user/" + actors.accounts.seller.id)));
    assert.ok(results.every((r) => r.bayesianScore === 50));
  });
  state.regression = { passed: checks.length, checks, checkedAt: (/* @__PURE__ */ new Date()).toISOString() };
  await save();
  console.log(JSON.stringify({ passed: checks.length, sandboxPayments: 2, fullRefund: 0.02, partialRefund: 0.01, scorePath: [50, 33.33, 50] }));
} else throw Error("Unknown stage");
