import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUpiQr, upiPayLink } from "../../src/lib/upi-qr.ts";

test("a business QR gets a pay link with the fee filled in", () => {
  const qr = parseUpiQr("upi://pay?pa=kplcommittee@ybl&pn=KPL%20Committee&mc=5411&mode=02&purpose=00&tr=STQ0012345&sign=MEUCIQ");
  assert.equal(qr.business, true);
  assert.equal(qr.upiId, "kplcommittee@ybl");
  assert.equal(
    upiPayLink(qr, 350),
    "upi://pay?pa=kplcommittee@ybl&pn=KPL%20Committee&mc=5411&purpose=00&tr=STQ0012345&am=350.00&cu=INR",
  );
});

test("a Paytm for Business QR counts as a business QR, though it has no merchant code", () => {
  const qr = parseUpiQr("upi://pay?pa=paytm.s4vfy50@pty&pn=Paytm&tn=Verified Paytm Account");
  assert.equal(qr.business, true);
  assert.equal(upiPayLink(qr, 350), "upi://pay?pa=paytm.s4vfy50@pty&pn=Paytm&tn=Verified%20Paytm%20Account&am=350.00&cu=INR");
  assert.equal(parseUpiQr("upi://pay?pa=paytmqr281005050101abcdef@paytm&pn=Paytm%20Merchant").business, true);
});

test("a personal QR gets no pay link", () => {
  for (const text of ["upi://pay?pa=someone@okhdfcbank&pn=Some%20One&aid=uGICAgID", "upi://pay?pa=someone@ybl&pn=Some&mc=0000&mode=02",
    "upi://pay?pa=9876543210@ptyes&pn=Some%20One", "upi://pay?pa=paytm.someone@ptaxis&pn=Some%20One"]) {
    const qr = parseUpiQr(text);
    assert.equal(qr.business, false, text);
    assert.equal(upiPayLink(qr, 350), null);
  }
  assert.equal(upiPayLink(null, 350), null);
});

test("QR codes that are not UPI payments are refused", () => {
  assert.equal(parseUpiQr("https://example.com"), null);
  assert.equal(parseUpiQr("upi://pay?pn=No%20ID"), null);
  assert.equal(parseUpiQr("upi://pay?pa=not-an-id"), null);
});
