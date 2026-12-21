/*
 * ICMAM · interacción de la página (navegación, calculadora, demo y Monte Carlo).
 * Depende de calc.js (globalThis.ICMAMCalc). Todo el texto dinámico se inserta con
 * textContent: no se construye HTML a partir de entradas del usuario.
 */
(() => {
  "use strict";

  const C = globalThis.ICMAMCalc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function el(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === "class") node.className = v;
      else node.setAttribute(k, v);
    });
    kids.flat().forEach((k) => node.append(k instanceof Node ? k : document.createTextNode(String(k))));
    return node;
  }

  const usd = (x) => (Number.isFinite(x)
    ? `USD ${x.toLocaleString("es-ES", { maximumFractionDigits: x < 100 ? 2 : 0 })}`
    : "∞");
  const num = (x, d = 1) => x.toLocaleString("es-ES", { maximumFractionDigits: d });

  function kpi(label, value, note) {
    return el("div", { class: "kpi" }, el("span", {}, label), el("b", {}, value), note ? el("small", {}, note) : "");
  }

  function readForm(form) {
    return Object.fromEntries(Array.from(new FormData(form).entries(), ([k, v]) => [k, Number(v)]));
  }

  /* ---------- navegación: resaltar sección y peldaño visibles ---------- */
  function initScrollSpy() {
    if (!("IntersectionObserver" in window)) return;
    const tocLinks = new Map($$(".toc a").map((a) => [a.getAttribute("href").slice(1), a]));
    const ladderLinks = new Map($$(".ladder-mini a").map((a) => [a.getAttribute("href").slice(1), a]));
    const mark = (map, id) => map.forEach((a, key) => a.classList.toggle("active", key === id));
    const watch = (targets, map) => {
      const io = new IntersectionObserver((entries) => {
        entries.filter((e) => e.isIntersecting).forEach((e) => mark(map, e.target.id));
      }, { rootMargin: "-30% 0px -60% 0px" });
      targets.forEach((t) => io.observe(t));
    };
    watch($$("main section[id]"), tocLinks);
    watch($$(".stage[id]"), ladderLinks);
  }

  /* ---------- calculadora de economía unitaria ---------- */
  function initUnitEconomics() {
    const form = $("#ue-form");
    if (!form) return;
    const out = $("#ue-out");
    const miles = $("#ue-miles");
    const err = $("#ue-err");
    const render = () => {
      const v = readForm(form);
      try {
        const r = C.unitEconomics({ arpa: v.arpa, margen: v.margen / 100, churn: v.churn / 100, cac: v.cac });
        out.replaceChildren(
          kpi("Contribución mensual", usd(r.contribucionMensual), "ARPA × margen"),
          kpi("Vida media estimada", `${num(r.vidaMediaMeses)} meses`, "1 / churn"),
          kpi("LTV", usd(r.ltv), "contribución / churn"),
          kpi("Payback del CAC", `${num(r.paybackMeses)} meses`, "CAC / contribución"),
          kpi("LTV / CAC", Number.isFinite(r.ltvCac) ? `${num(r.ltvCac)}×` : "∞", "orientativo"),
        );
        miles.replaceChildren(...C.accountsForMilestones(v.arpa).map((m) => kpi(
          `${usd(m.arr)} ARR`, `${m.cuentas} cuenta${m.cuentas === 1 ? "" : "s"}`, `≈ ${usd(m.mrr)} MRR`,
        )));
        err.textContent = "";
      } catch (e) {
        err.textContent = `Revisa los supuestos: ${e.message}.`;
      }
    };
    form.addEventListener("input", render);
    render();
  }

  /* ---------- demo paso a paso ---------- */
  const DEMO = [
    { id: "AG-01", nombre: "Intake & Problem Framing",
      entrada: "“Nuestro modelo de tarificación de autos tiene 3 años. El comité de riesgos pide validarlo antes de la renovación anual y no tenemos manos.” — Aseguradora Demo (ficticia)",
      salida: "Ficha del problema: validar modelo de frecuencia-severidad de autos; criterio de éxito = expediente aceptado por el actuario jefe en ≤ 6 semanas.",
      detalle: "objetivo:    validación independiente + expediente\nrestricción: datos anonimizados, sin salir de su nube\nexito:       hallazgos materiales identificados y documentados\nfuera:       cambiar tarifas en producción" },
    { id: "AG-02", nombre: "Document and Data Interpreter",
      entrada: "Pólizas y siniestros sintéticos, 4 años; nota técnica del modelo actual.",
      salida: "Informe de calidad: 2,1 % de siniestros sin fecha de ocurrencia; exposición en días, no años; 3 categorías de vehículo con < 50 pólizas.",
      detalle: "filas_polizas:   120.000 (sintético)\nfilas_siniestros: 9.800 (sintético)\nfaltantes:       fecha_ocurrencia 2,1 %\nunidades:        exposicion -> convertida a años-póliza\naccion:          imputación documentada, sin borrar filas" },
    { id: "AG-03", nombre: "Academic Knowledge Mapper",
      entrada: "Ficha del problema.",
      salida: "Mapa de métodos pertinentes: GLM Poisson / Gamma, Tweedie, credibilidad de Bühlmann, valores extremos para grandes siniestros.",
      detalle: "nodo: frecuencia-severidad -> [GLM Poisson, GLM Gamma, Tweedie]\nnodo: segmentos pequeños    -> [credibilidad Bühlmann-Straub]\nnodo: cola de severidad     -> [EVT: peaks-over-threshold]\nnota: similitud semántica = hipótesis, no evidencia" },
    { id: "AG-04", nombre: "Researcher Matching",
      entrada: "Mapa de métodos.",
      salida: "Perfil requerido: especialista en EVT y credibilidad. En la demo no se nombra a ninguna persona real.",
      detalle: "requisito:     experiencia en EVT + seguros de daños\nconsentimiento: obligatorio antes de proponer\nestado demo:   perfil anónimo, sin persona asignada" },
    { id: "AG-05", nombre: "Mathematical Method Selector",
      entrada: "Métodos candidatos y calidad de datos.",
      salida: "Plan: benchmark del GLM actual frente a GLM con credibilidad y modelo de cola separado; validación temporal fuera de muestra (último año).",
      detalle: "M0: GLM actual (línea base)\nM1: GLM + credibilidad en segmentos pequeños\nM2: M1 + severidad de cola con POT (umbral por mean-excess)\nvalidacion: train 3 años / test 1 año, sin mezclar periodos" },
    { id: "AG-06", nombre: "Actuarial Risk Analyst",
      entrada: "Plan de experimentación.",
      salida: "Modelos M0–M2 ajustados con supuestos y coeficientes registrados.",
      detalle: "M0 deviance test: 1,000 (normalizada)\nM1 deviance test: 0,962\nM2 deviance test: 0,955\n(valores sintéticos de la demo)" },
    { id: "AG-07", nombre: "Market and Portfolio Risk Analyst",
      entrada: "No aplica a este caso.",
      salida: "Omitido con justificación: el problema no tiene componente de mercado. Queda en el registro.",
      detalle: "estado: omitido\nmotivo: sin exposición de inversión en el alcance" },
    { id: "AG-08", nombre: "Digital Asset Risk Analyst",
      entrada: "No aplica a este caso.",
      salida: "Omitido con justificación: no hay activos digitales en el alcance.",
      detalle: "estado: omitido\nmotivo: fuera de alcance" },
    { id: "AG-09", nombre: "Optimization and Simulation",
      entrada: "Parámetros de frecuencia y severidad.",
      salida: "Distribución de pérdida agregada anual por Monte Carlo: media, VaR y TVaR al 99,5 %. Ejecútalo abajo con tus parámetros.",
      detalle: "frecuencia: Poisson(λ)\nseveridad:  LogNormal(μ, σ)\nsalidas:    media, error estándar, VaR 99,5 %, TVaR 99,5 %\nsensibilidad: σ + 0,1", mc: true },
    { id: "AG-10", nombre: "Model Validation",
      entrada: "M0–M2 y simulaciones.",
      salida: "Hallazgo material (sintético): M0 subestima la cola de severidad; segmentos pequeños inestables. Riesgo de sobreajuste de M2: moderado.",
      detalle: "pruebas: fuera de muestra temporal, estabilidad de coeficientes,\n         lift por decil, sensibilidad a umbral EVT\nlimite:  4 años de datos; cola estimada con pocas observaciones" },
    { id: "AG-11", nombre: "Compliance and Governance",
      entrada: "Todo el registro.",
      salida: "Registro auditable: versiones de datos y código, fuentes, permisos y aprobaciones pendientes.",
      detalle: "datos:      hash v2026-12-demo\ncodigo:     commit registrado\npermisos:   lectura en sandbox; sin escritura en producción\npendiente:  aprobación del actuario revisor" },
    { id: "AG-12", nombre: "Commercial Opportunity Scoring",
      entrada: "Resultado y esfuerzo.",
      salida: "Siguiente paso propuesto: monitoreo trimestral del modelo como suscripción. Valor y precio = hipótesis a validar con el cliente.",
      detalle: "oportunidad: monitoreo recurrente (ruta a ARR)\nestado:      HIPÓTESIS\nno se estima ahorro ni reducción de siniestralidad" },
    { id: "AG-13", nombre: "Delivery and Evidence Manager",
      entrada: "Salidas aprobadas.",
      salida: "Expediente: problema, hipótesis, datos, método, resultados, límites, riesgo, coste y siguiente paso.",
      detalle: "expediente/\n  01_problema.md\n  02_datos_calidad.md\n  03_metodos_y_supuestos.md\n  04_resultados_oos.md\n  05_sensibilidad.md\n  06_limitaciones.md\n  07_aprobaciones.md", gate: "Gate humano: el actuario revisor del cliente firma antes de entregar. Sin firma, no hay entrega." },
  ];

  function initDemo() {
    const list = $("#demo-steps");
    const panel = $("#demo-panel");
    if (!list || !panel) return;
    let current = 0;
    const buttons = DEMO.map((s, i) => {
      const b = el("button", { type: "button" }, el("span", {}, s.id), s.nombre);
      b.addEventListener("click", () => show(i));
      list.append(el("li", {}, b));
      return b;
    });
    function show(i) {
      current = i;
      const s = DEMO[i];
      buttons.forEach((b, j) => {
        if (j === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        b.classList.toggle("done", j < i);
      });
      const prev = el("button", { class: "btn ghost", type: "button" }, "Anterior");
      const next = el("button", { class: "btn", type: "button" }, i === DEMO.length - 1 ? "Ver expediente" : "Siguiente agente");
      prev.disabled = i === 0;
      next.disabled = i === DEMO.length - 1;
      prev.addEventListener("click", () => show(current - 1));
      next.addEventListener("click", () => show(current + 1));
      const extra = [];
      if (s.mc) {
        const go = el("a", { href: "#mc" }, "Ir al simulador Monte Carlo");
        extra.push(el("p", {}, go));
      }
      if (s.gate) extra.push(el("div", { class: "gatebox" }, s.gate));
      panel.replaceChildren(
        el("div", { class: "head" }, el("h3", {}, `${s.id} · ${s.nombre}`), el("span", { class: "t t-s" }, "SIMULACIÓN")),
        el("div", { class: "io" }, el("div", {}, el("b", {}, "Entrada"), s.entrada), el("div", {}, el("b", {}, "Salida"), s.salida)),
        el("pre", {}, s.detalle),
        ...extra,
        el("div", { class: "btn-row mt" }, prev, next, el("small", {}, `Paso ${i + 1} de ${DEMO.length}`)),
      );
    }
    show(0);
  }

  /* ---------- Monte Carlo ---------- */
  function initMonteCarlo() {
    const form = $("#mc-form");
    const btn = $("#mc-run");
    if (!form || !btn) return;
    const out = $("#mc-out");
    const hist = $("#mc-hist");
    const err = $("#mc-err");
    const meta = $("#mc-meta");
    const run = () => {
      const v = readForm(form);
      btn.disabled = true;
      meta.textContent = "Simulando…";
      window.setTimeout(() => {
        try {
          const t0 = performance.now();
          const r = C.aggregateLoss({ lambda: v.lambda, mu: v.mu, sigma: v.sigma, years: v.years, seed: v.seed });
          const s = C.aggregateLoss({ lambda: v.lambda, mu: v.mu, sigma: r.params.sigma + 0.1, years: v.years, seed: v.seed });
          const ms = performance.now() - t0;
          const dVar = (s.var / r.var - 1) * 100;
          out.replaceChildren(
            kpi("Pérdida media anual", usd(r.mean), `± ${usd(1.96 * r.stdErr)} (IC 95 % Monte Carlo)`),
            kpi("VaR 99,5 %", usd(r.var), `${num(r.var / r.mean, 2)}× la media`),
            kpi("TVaR 99,5 %", usd(r.tvar), "media de la cola"),
            kpi("Sensibilidad sigma + 0,1", `${dVar >= 0 ? "+" : ""}${num(dVar)} % VaR`, "riesgo de especificación"),
          );
          const bins = C.histogram(r.sorted, 48);
          hist.replaceChildren(...bins.map((b) => {
            const bar = el("i", { title: `${usd(b.desde)} – ${usd(b.hasta)}` });
            bar.style.height = `${Math.max(1, b.rel * 100)}%`;
            if (b.hasta > r.var) bar.classList.add("tail");
            return bar;
          }));
          $("#mc-lo").textContent = usd(bins[0].desde);
          $("#mc-hi").textContent = `${usd(bins[bins.length - 1].hasta)} (p99,9)`;
          meta.textContent = `${r.params.years.toLocaleString("es-ES")} años · semilla ${v.seed} · ${num(ms, 0)} ms en este navegador (2 corridas)`;
          err.textContent = "";
        } catch (e) {
          err.textContent = `No se pudo simular: ${e.message}.`;
          meta.textContent = "";
        } finally {
          btn.disabled = false;
        }
      }, 20);
    };
    btn.addEventListener("click", run);
    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
    run();
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!C) return;
    initScrollSpy();
    initUnitEconomics();
    initDemo();
    initMonteCarlo();
  });
})();
