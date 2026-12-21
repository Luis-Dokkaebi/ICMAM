// Pruebas de calc.js. Ejecutar: node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../calc.js", import.meta.url), "utf8");
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src, ctx);
const C = ctx.ICMAMCalc;

test("ARR a MRR: hitos de referencia de la imagen", () => {
  assert.equal(C.mrrFromArr(1000).toFixed(2), "83.33");
  assert.equal(C.mrrFromArr(10000).toFixed(2), "833.33");
  assert.equal(C.mrrFromArr(100000).toFixed(2), "8333.33");
  assert.throws(() => C.mrrFromArr(-1), { name: "RangeError" });
});

test("cuentas necesarias por hito redondean hacia arriba", () => {
  const r = C.accountsForMilestones(500);
  assert.deepEqual(Array.from(r, (x) => x.cuentas), [1, 2, 17]);
  assert.throws(() => C.accountsForMilestones(0), { name: "RangeError" });
});

test("economía unitaria aplica LTV y payback", () => {
  const e = C.unitEconomics({ arpa: 1000, margen: 0.8, churn: 0.02, cac: 8000 });
  assert.equal(e.contribucionMensual, 800);
  assert.equal(e.ltv, 40000);
  assert.equal(e.paybackMeses, 10);
  assert.equal(e.ltvCac, 5);
  assert.equal(e.vidaMediaMeses, 50);
});

test("economía unitaria rechaza supuestos inválidos", () => {
  assert.throws(() => C.unitEconomics({ arpa: 1000, margen: 1.5, churn: 0.02, cac: 1 }), { name: "RangeError" });
  assert.throws(() => C.unitEconomics({ arpa: 1000, margen: 0.8, churn: 0, cac: 1 }), { name: "RangeError" });
  assert.throws(() => C.unitEconomics({ arpa: "x", margen: 0.8, churn: 0.1, cac: 1 }), { name: "TypeError" });
});

test("rng es reproducible con la misma semilla", () => {
  const a = C.rng(7); const b = C.rng(7);
  for (let i = 0; i < 5; i += 1) assert.equal(a(), b());
});

test("Monte Carlo reproducible y coherente: media ≈ λ·E[X], VaR <= TVaR", () => {
  const p = { lambda: 20, mu: 8, sigma: 1, years: 20000, seed: 42 };
  const r1 = C.aggregateLoss(p);
  const r2 = C.aggregateLoss(p);
  assert.equal(r1.var, r2.var);
  const teorica = 20 * Math.exp(8 + 0.5);
  assert.ok(Math.abs(r1.mean - teorica) / teorica < 0.03, `media ${r1.mean} vs ${teorica}`);
  assert.ok(r1.var > r1.mean && r1.tvar >= r1.var);
});

test("Monte Carlo acota parámetros fuera de rango", () => {
  const r = C.aggregateLoss({ lambda: 1e9, mu: 5, sigma: 0.5, years: 1e9 });
  assert.equal(r.params.lambda, C.LIMITS.lambda[1]);
  assert.equal(r.params.years, C.LIMITS.years[1]);
  assert.throws(() => C.aggregateLoss({ lambda: 5, mu: 5, sigma: 0.5, level: 1 }), { name: "RangeError" });
});

test("histograma normalizado a 1", () => {
  const r = C.aggregateLoss({ lambda: 5, mu: 5, sigma: 0.5, years: 2000 });
  const h = C.histogram(r.sorted, 20);
  assert.equal(h.length, 20);
  assert.equal(Math.max(...h.map((b) => b.rel)), 1);
});
