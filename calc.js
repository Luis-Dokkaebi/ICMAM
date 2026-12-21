/*
 * ICMAM · cálculos puros (sin DOM) para la página.
 * Todo resultado que producen estas funciones es SIMULACIÓN sobre supuestos
 * editables o datos sintéticos; nunca un dato histórico de la empresa.
 * Se expone como globalThis.ICMAMCalc para poder probarlo con node:test.
 */
(() => {
  "use strict";

  const MONTHS_PER_YEAR = 12;
  const ARR_MILESTONES = [1000, 10000, 100000];
  const POISSON_INVERSION_LIMIT = 30;
  const LIMITS = Object.freeze({
    lambda: [0.5, 1000],
    mu: [0, 15],
    sigma: [0.05, 3],
    years: [1000, 20000],
  });

  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const clamp = (x, [lo, hi]) => Math.min(hi, Math.max(lo, x));

  /** ARR (ingresos recurrentes anuales) → MRR (mensuales), si el ingreso es estable. */
  function mrrFromArr(arr) {
    if (!isNum(arr) || arr < 0) throw new RangeError("ARR debe ser un número >= 0");
    return arr / MONTHS_PER_YEAR;
  }

  /** Cuentas necesarias para llegar a cada hito de ARR con un ingreso mensual por cuenta dado. */
  function accountsForMilestones(arpaMonthly, milestones = ARR_MILESTONES) {
    if (!isNum(arpaMonthly) || arpaMonthly <= 0) throw new RangeError("ARPA mensual debe ser > 0");
    return milestones.map((arr) => ({ arr, mrr: mrrFromArr(arr), cuentas: Math.ceil(arr / (arpaMonthly * MONTHS_PER_YEAR)) }));
  }

  /**
   * Economía unitaria simple. LTV = ARPA × margen / churn mensual.
   * Payback del CAC = CAC / (ARPA × margen). Solo orientativo hasta tener cohortes reales.
   */
  function unitEconomics({ arpa, margen, churn, cac }) {
    if (![arpa, margen, churn, cac].every(isNum)) throw new TypeError("Todos los supuestos deben ser numéricos");
    if (arpa <= 0 || cac < 0) throw new RangeError("ARPA debe ser > 0 y CAC >= 0");
    if (margen <= 0 || margen > 1) throw new RangeError("Margen bruto debe estar en (0, 1]");
    if (churn <= 0 || churn >= 1) throw new RangeError("Churn mensual debe estar en (0, 1)");
    const contribucion = arpa * margen;
    const ltv = contribucion / churn;
    return {
      contribucionMensual: contribucion,
      vidaMediaMeses: 1 / churn,
      ltv,
      paybackMeses: cac === 0 ? 0 : cac / contribucion,
      ltvCac: cac === 0 ? Infinity : ltv / cac,
    };
  }

  /** Generador pseudoaleatorio reproducible (mulberry32). */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normal(u) {
    const u1 = Math.max(u(), 1e-12);
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u());
  }

  /** Poisson por inversión (λ pequeño) o aproximación normal redondeada (λ grande, documentado). */
  function poisson(u, lambda) {
    if (lambda > POISSON_INVERSION_LIMIT) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(u)));
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do { k += 1; p *= u(); } while (p > L);
    return k - 1;
  }

  function quantile(sorted, p) {
    if (!sorted.length) throw new RangeError("Muestra vacía");
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return sorted[idx];
  }

  /**
   * Pérdida agregada anual: frecuencia Poisson(λ) × severidad LogNormal(μ, σ).
   * Devuelve media, error estándar, VaR y TVaR (Expected Shortfall) al nivel pedido.
   * Datos 100 % sintéticos: sirve para mostrar el método, no para tarificar.
   */
  function aggregateLoss({ lambda, mu, sigma, years = 10000, seed = 42, level = 0.995 }) {
    if (![lambda, mu, sigma, years, seed, level].every(isNum)) throw new TypeError("Parámetros numéricos requeridos");
    if (level <= 0.5 || level >= 1) throw new RangeError("Nivel debe estar en (0.5, 1)");
    const p = {
      lambda: clamp(lambda, LIMITS.lambda),
      mu: clamp(mu, LIMITS.mu),
      sigma: clamp(sigma, LIMITS.sigma),
      years: Math.round(clamp(years, LIMITS.years)),
    };
    const u = rng(seed);
    const losses = new Float64Array(p.years);
    let sum = 0;
    let sumSq = 0;
    for (let y = 0; y < p.years; y += 1) {
      const n = poisson(u, p.lambda);
      let s = 0;
      for (let i = 0; i < n; i += 1) s += Math.exp(p.mu + p.sigma * normal(u));
      losses[y] = s;
      sum += s;
      sumSq += s * s;
    }
    const sorted = Array.from(losses).sort((a, b) => a - b);
    const mean = sum / p.years;
    const variance = Math.max(0, sumSq / p.years - mean * mean);
    const varL = quantile(sorted, level);
    const tail = sorted.filter((x) => x >= varL);
    const tvar = tail.reduce((a, b) => a + b, 0) / tail.length;
    return { params: p, level, mean, stdErr: Math.sqrt(variance / p.years), var: varL, tvar, sorted };
  }

  /** Histograma de frecuencias relativas para dibujar barras. */
  function histogram(sorted, bins = 40) {
    if (!sorted.length) return [];
    const lo = sorted[0];
    const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.999))];
    const width = (hi - lo) / bins || 1;
    const counts = new Array(bins).fill(0);
    for (const x of sorted) {
      if (x > hi) continue;
      counts[Math.min(bins - 1, Math.floor((x - lo) / width))] += 1;
    }
    const max = Math.max(...counts);
    return counts.map((c, i) => ({ desde: lo + i * width, hasta: lo + (i + 1) * width, rel: max ? c / max : 0 }));
  }

  globalThis.ICMAMCalc = Object.freeze({
    ARR_MILESTONES, LIMITS, mrrFromArr, accountsForMilestones, unitEconomics, rng, quantile, aggregateLoss, histogram,
  });
})();
