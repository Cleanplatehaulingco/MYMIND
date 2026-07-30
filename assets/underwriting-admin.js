/*
 * Carrier Navigator — administrator pages.
 *
 * One module serves all five admin screens, branching on
 * document.body.dataset.adminPage. The shared rule across every screen: nothing
 * an administrator imports or extracts becomes active automatically. Drafts are
 * created, a human verifies them against the source page, and only then do they
 * affect a placement.
 */

import { api, clear, demoBanner, el, formatDate, money, showError } from "./underwriting-common.js";

const page = document.body.dataset.adminPage;
const root = document.getElementById("root");
const banners = document.getElementById("banners");
const pageActions = document.getElementById("pageActions");

function card(title, subtitle, children) {
  return el("section", { class: "cn-card" }, [
    el("h3", { text: title }),
    subtitle ? el("p", { class: "cn-sub", text: subtitle }) : null,
    ...(Array.isArray(children) ? children : [children])
  ]);
}

function field(label, input, hint) {
  return el("div", { class: "cn-field" }, [el("label", { text: label }), input, hint ? el("span", { class: "cn-hint", text: hint }) : null]);
}

function input(id, attributes = {}) {
  return el("input", { id, ...attributes });
}

function readValue(id) {
  const node = document.getElementById(id);
  if (!node) return undefined;
  if (node.type === "checkbox") return node.checked;
  return node.value === "" ? undefined : node.value;
}

function verificationChip(status) {
  return el("span", { class: status === "verified" ? "cn-verified" : "cn-unverified", text: status === "verified" ? "Verified" : "Unverified" });
}

function templateLink(name, label) {
  return el("a", { class: "btn", href: `/api/underwriting/templates/${name}`, download: "", text: label });
}

async function guard(action) {
  try {
    await action();
  } catch (error) {
    showError(banners, error.message + (error.issues && error.issues.length ? ` (${error.issues.map((issue) => issue.message).join("; ")})` : ""));
  }
}

// ---------------------------------------------------------------------------
// Carriers
// ---------------------------------------------------------------------------

async function renderCarriers() {
  const data = await api("/api/admin/carriers");
  clear(root);

  root.append(card("Add a carrier", "Leave the legal company name blank if it is not confirmed. The app flags it rather than guessing.", [
    el("div", { class: "cn-row" }, [
      field("Abbreviation", input("newAbbreviation", { maxlength: "20" })),
      field("Display name", input("newDisplayName")),
      field("Legal company name", input("newLegalName"), "Blank means \"needs administrator confirmation\".")
    ]),
    el("div", { class: "cn-row" }, [
      field("Agent portal URL", input("newAgentPortalUrl", { type: "url" })),
      field("E-application URL", input("newEApplicationUrl", { type: "url" })),
      field("Preferred order", input("newPreferredOrder", { type: "number", min: "0" }), "Used only as a final ranking tiebreaker.")
    ]),
    field("Contracting notes", el("textarea", { id: "newContractingNotes", rows: "2" })),
    el("button", {
      class: "btn primary", type: "button", text: "Create carrier",
      onclick: () => guard(async () => {
        await api("/api/admin/carriers", {
          method: "POST",
          body: {
            abbreviation: readValue("newAbbreviation"),
            displayName: readValue("newDisplayName"),
            legalName: readValue("newLegalName"),
            agentPortalUrl: readValue("newAgentPortalUrl"),
            eApplicationUrl: readValue("newEApplicationUrl"),
            preferredOrder: readValue("newPreferredOrder"),
            contractingNotes: readValue("newContractingNotes")
          }
        });
        renderCarriers();
      })
    })
  ]));

  data.carriers.forEach((carrier) => {
    const ids = (suffix) => `carrier-${carrier.id}-${suffix}`;
    root.append(el("section", { class: "cn-card" }, [
      el("div", { class: "cn-result-head" }, [
        el("div", {}, [
          el("h3", { style: "margin:0", text: `${carrier.displayName} (${carrier.abbreviation})` }),
          carrier.legalNameNeedsConfirmation
            ? el("p", { class: "cn-unverified", style: "margin:4px 0 0", text: "Legal company name needs administrator confirmation." })
            : el("p", { class: "cn-sub", style: "margin:4px 0 0", text: carrier.legalName })
        ]),
        verificationChip(carrier.verificationStatus)
      ]),
      el("div", { class: "cn-row", style: "margin-top:12px" }, [
        field("Legal company name", input(ids("legalName"), { value: carrier.legalName || "" })),
        field("Agent portal URL", input(ids("agentPortalUrl"), { value: carrier.agentPortalUrl || "", type: "url" })),
        field("E-application URL", input(ids("eApplicationUrl"), { value: carrier.eApplicationUrl || "", type: "url" }))
      ]),
      el("div", { class: "cn-row" }, [
        field("Logo URL", input(ids("logoUrl"), { value: carrier.logoUrl || "", type: "url" })),
        field("Preferred order", input(ids("preferredOrder"), { value: carrier.preferredOrder ?? "", type: "number", min: "0" }))
      ]),
      field("Contracting notes", el("textarea", { id: ids("contractingNotes"), rows: "2" }, [carrier.contractingNotes || ""])),
      field("Administrator notes", el("textarea", { id: ids("adminNotes"), rows: "2" }, [carrier.adminNotes || ""])),
      el("div", { class: "cn-checks" }, [
        el("label", { class: "cn-check" }, [
          el("input", { type: "checkbox", id: ids("enabled"), ...(carrier.enabled !== false ? { checked: true } : {}) }),
          el("span", { text: "Enabled for evaluations" })
        ]),
        el("label", { class: "cn-check" }, [
          el("input", { type: "checkbox", id: ids("verified"), ...(carrier.verificationStatus === "verified" ? { checked: true } : {}) }),
          el("span", { text: "Carrier information verified" })
        ])
      ]),
      el("div", { style: "display:flex;gap:8px;margin-top:12px;flex-wrap:wrap" }, [
        el("button", {
          class: "btn primary", type: "button", text: "Save carrier",
          onclick: () => guard(async () => {
            await api(`/api/admin/carriers/${encodeURIComponent(carrier.id)}`, {
              method: "PATCH",
              body: {
                legalName: readValue(ids("legalName")) || "",
                agentPortalUrl: readValue(ids("agentPortalUrl")),
                eApplicationUrl: readValue(ids("eApplicationUrl")),
                logoUrl: readValue(ids("logoUrl")),
                preferredOrder: readValue(ids("preferredOrder")),
                contractingNotes: readValue(ids("contractingNotes")),
                adminNotes: readValue(ids("adminNotes")),
                enabled: readValue(ids("enabled")),
                verificationStatus: readValue(ids("verified")) ? "verified" : "unverified"
              }
            });
            renderCarriers();
          })
        }),
        el("button", {
          class: "btn", type: "button", text: "Disable and remove",
          onclick: () => guard(async () => {
            if (!window.confirm(`Soft-delete ${carrier.displayName}? The record is retained for audit.`)) return;
            await api(`/api/admin/carriers/${encodeURIComponent(carrier.id)}`, { method: "DELETE" });
            renderCarriers();
          })
        })
      ])
    ]));
  });
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

async function renderProducts() {
  const data = await api("/api/admin/products");
  const carriersById = new Map(data.carriers.map((carrier) => [carrier.id, carrier]));
  clear(root);

  root.append(card("Add a product", "Every field here is a carrier business fact. Leave blank what you have not verified — a blank field reports \"no verified rule\" rather than being guessed.", [
    el("div", { class: "cn-row" }, [
      field("Carrier", el("select", { id: "newCarrierId" }, data.carriers.map((carrier) => el("option", { value: carrier.id, text: carrier.displayName })))),
      field("Product name", input("newProductName")),
      field("Issuing company", input("newIssuingCompany"))
    ]),
    el("div", { class: "cn-row" }, [
      field("Product type", input("newProductType", { value: "Final expense whole life" })),
      field("Minimum issue age", input("newMinIssueAge", { type: "number", min: "0", max: "120" })),
      field("Maximum issue age", input("newMaxIssueAge", { type: "number", min: "0", max: "120" }))
    ]),
    el("div", { class: "cn-row" }, [
      field("Minimum face amount", input("newMinFace", { type: "number", min: "0" })),
      field("Maximum face amount", input("newMaxFace", { type: "number", min: "0" })),
      field("Tobacco lookback (months)", input("newTobaccoLookback", { type: "number", min: "0" }), "Blank means any recorded use classifies as tobacco.")
    ]),
    el("div", { class: "cn-row" }, [
      field("Default benefit type", el("select", { id: "newDefaultBenefit" }, ["LEVEL", "GRADED", "MODIFIED", "GUARANTEED_ISSUE"].map((option) => el("option", { value: option, text: option })))),
      field("E-application URL", input("newProductEApp", { type: "url" })),
      field("Effective date", input("newProductEffective", { type: "date" }))
    ]),
    el("button", {
      class: "btn primary", type: "button", text: "Create product",
      onclick: () => guard(async () => {
        const lookback = readValue("newTobaccoLookback");
        await api("/api/admin/products", {
          method: "POST",
          body: {
            carrierId: readValue("newCarrierId"),
            name: readValue("newProductName"),
            issuingCompany: readValue("newIssuingCompany"),
            productType: readValue("newProductType"),
            minIssueAge: readValue("newMinIssueAge"),
            maxIssueAge: readValue("newMaxIssueAge"),
            minFaceAmount: readValue("newMinFace"),
            maxFaceAmount: readValue("newMaxFace"),
            defaultBenefitType: readValue("newDefaultBenefit"),
            eApplicationUrl: readValue("newProductEApp"),
            effectiveDate: readValue("newProductEffective"),
            tobaccoConfig: { lookbackMonths: lookback === undefined ? null : Number(lookback), marijuanaTreatedAs: "unspecified" }
          }
        });
        renderProducts();
      })
    })
  ]));

  data.products.forEach((product) => {
    const carrier = carriersById.get(product.carrierId);
    const states = data.stateAvailability.filter((row) => row.productId === product.id && row.available !== false).map((row) => row.state);
    const ids = (suffix) => `product-${product.id}-${suffix}`;
    root.append(el("section", { class: "cn-card" }, [
      el("div", { class: "cn-result-head" }, [
        el("div", {}, [
          el("h3", { style: "margin:0", text: product.name }),
          el("p", { class: "cn-sub", style: "margin:2px 0 0", text: `${carrier ? carrier.displayName : "Unknown carrier"} · ${product.productType || "type not recorded"}` })
        ]),
        verificationChip(product.verificationStatus)
      ]),
      product.demo ? el("div", { class: "cn-banner demo", style: "margin:10px 0" }, [el("strong", { text: product.demoNotice })]) : null,
      el("div", { class: "cn-meta" }, [
        el("span", {}, ["Issue ages: ", el("strong", { text: `${product.minIssueAge ?? "—"}–${product.maxIssueAge ?? "—"}` })]),
        el("span", {}, ["Face amounts: ", el("strong", { text: `${money(product.minFaceAmount)}–${money(product.maxFaceAmount)}` })]),
        el("span", {}, ["Effective: ", el("strong", { text: formatDate(product.effectiveDate) })]),
        el("span", {}, ["States: ", el("strong", { text: String(states.length) })])
      ]),
      el("div", { class: "cn-row", style: "margin-top:12px" }, [
        field("Issuing company", input(ids("issuingCompany"), { value: product.issuingCompany || "" })),
        field("E-application URL", input(ids("eapp"), { value: product.eApplicationUrl || "", type: "url" })),
        field("Expiration / superseded date", input(ids("expiration"), { value: product.expirationDate || "", type: "date" }))
      ]),
      field("States available", input(ids("states"), { value: states.join(", ") }), "Two-letter codes separated by commas."),
      el("div", { class: "cn-checks" }, [
        el("label", { class: "cn-check" }, [
          el("input", { type: "checkbox", id: ids("active"), ...(product.active !== false ? { checked: true } : {}) }),
          el("span", { text: "Active" })
        ]),
        el("label", { class: "cn-check" }, [
          el("input", { type: "checkbox", id: ids("verified"), ...(product.verificationStatus === "verified" ? { checked: true } : {}) }),
          el("span", { text: "Product data verified" })
        ])
      ]),
      el("button", {
        class: "btn primary", type: "button", text: "Save product", style: "margin-top:12px",
        onclick: () => guard(async () => {
          await api(`/api/admin/products/${encodeURIComponent(product.id)}`, {
            method: "PATCH",
            body: {
              issuingCompany: readValue(ids("issuingCompany")),
              eApplicationUrl: readValue(ids("eapp")),
              expirationDate: readValue(ids("expiration")),
              active: readValue(ids("active")),
              verificationStatus: readValue(ids("verified")) ? "verified" : "unverified"
            }
          });
          const stateList = String(readValue(ids("states")) || "").split(",").map((item) => item.trim().toUpperCase()).filter(Boolean);
          await api(`/api/admin/products/${encodeURIComponent(product.id)}/states`, { method: "POST", body: { states: stateList } });
          renderProducts();
        })
      })
    ]));
  });
}

// ---------------------------------------------------------------------------
// Build charts
// ---------------------------------------------------------------------------

async function renderBuildCharts() {
  const data = await api("/api/admin/build-charts");
  const productsById = new Map(data.products.map((product) => [product.id, product]));
  clear(root);

  root.append(card("Import a build chart from CSV", "Imports always land as drafts. Validation runs before anything is written: overlapping rows, impossible min/max values, height gaps, effective-date conflicts, and verified rows without a source are all reported.", [
    el("div", { style: "display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap" }, [templateLink("buildCharts", "Download CSV template")]),
    field("Paste CSV", el("textarea", { id: "chartCsv", rows: "6", placeholder: "carrier_abbreviation,product_name,chart_name,..." })),
    el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, [
      el("button", {
        class: "btn", type: "button", text: "Validate only",
        onclick: () => guard(async () => {
          const result = await api("/api/admin/build-charts/import", { method: "POST", body: { csv: readValue("chartCsv"), previewOnly: true } });
          window.alert(`${result.charts} charts, ${result.rows} rows.\nIssues: ${result.issues.length}\nWarnings: ${(result.warnings || []).map((warning) => warning.message).join("\n") || "none"}`);
        })
      }),
      el("button", {
        class: "btn primary", type: "button", text: "Import as drafts",
        onclick: () => guard(async () => {
          await api("/api/admin/build-charts/import", { method: "POST", body: { csv: readValue("chartCsv") } });
          renderBuildCharts();
        })
      })
    ])
  ]));

  root.append(card("Create a chart manually", null, [
    el("div", { class: "cn-row" }, [
      field("Product", el("select", { id: "chartProductId" }, data.products.map((product) => el("option", { value: product.id, text: product.name })))),
      field("Chart name", input("chartName")),
      field("Effective date", input("chartEffective", { type: "date" }))
    ]),
    el("div", { class: "cn-row" }, [
      field("Source page", input("chartSourcePage"), "Required before the chart can be verified."),
      field("Amputation adjustment notes", input("chartAmputationNotes"))
    ]),
    el("button", {
      class: "btn primary", type: "button", text: "Create draft chart",
      onclick: () => guard(async () => {
        await api("/api/admin/build-charts", {
          method: "POST",
          body: {
            productId: readValue("chartProductId"),
            name: readValue("chartName"),
            effectiveDate: readValue("chartEffective"),
            sourcePage: readValue("chartSourcePage"),
            amputationAdjustmentNotes: readValue("chartAmputationNotes")
          }
        });
        renderBuildCharts();
      })
    })
  ]));

  data.charts.forEach((chart) => {
    const rows = data.rows.filter((row) => row.chartId === chart.id).sort((a, b) => a.heightInches - b.heightInches);
    const product = productsById.get(chart.productId);
    root.append(el("section", { class: "cn-card" }, [
      el("div", { class: "cn-result-head" }, [
        el("div", {}, [
          el("h3", { style: "margin:0", text: chart.name }),
          el("p", { class: "cn-sub", style: "margin:2px 0 0", text: `${product ? product.name : "Unknown product"} · effective ${formatDate(chart.effectiveDate)} · ${rows.length} rows` })
        ]),
        el("span", { class: chart.status === "verified" ? "cn-verified" : "cn-unverified", text: chart.status })
      ]),
      chart.demo ? el("div", { class: "cn-banner demo", style: "margin:10px 0" }, [el("strong", { text: chart.demoNotice })]) : null,
      el("div", { class: "cn-table-wrap" }, [
        el("table", { class: "cn-compare" }, [
          el("thead", {}, [el("tr", {}, ["Height (in)", "Min weight", "Max weight", "Ages", "Sex", "Tobacco class", "Source"].map((header) => el("th", { scope: "col", text: header })))]),
          el("tbody", {}, rows.slice(0, 40).map((row) => el("tr", {}, [
            el("td", { text: String(row.heightInches) }),
            el("td", { text: row.minWeight ?? "—" }),
            el("td", { text: row.maxWeight ?? "—" }),
            el("td", { text: `${row.ageMin ?? "any"}–${row.ageMax ?? "any"}` }),
            el("td", { text: row.sex }),
            el("td", { text: row.tobaccoClass }),
            el("td", { text: row.sourcePage || "—" })
          ])))
        ])
      ]),
      rows.length > 40 ? el("p", { class: "cn-hint", text: `Showing the first 40 of ${rows.length} rows.` }) : null,
      chart.status !== "verified"
        ? el("button", {
          class: "btn primary", type: "button", text: "Verify chart", style: "margin-top:12px",
          onclick: () => guard(async () => {
            const result = await api(`/api/admin/build-charts/${encodeURIComponent(chart.id)}/verify`, { method: "POST", body: {} });
            if (result.warnings && result.warnings.length) window.alert(`Verified with warnings:\n${result.warnings.map((warning) => warning.message).join("\n")}`);
            renderBuildCharts();
          })
        })
        : null
    ]));
  });
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

async function renderRules() {
  const data = await api("/api/admin/rules");
  const productsById = new Map(data.products.map((product) => [product.id, product]));
  clear(root);

  root.append(card("Import rules from CSV", "Imported rules are created as DRAFT versions. They do not affect any placement until an administrator verifies each version against its source page.", [
    el("div", { style: "display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap" }, [templateLink("rules", "Download CSV template")]),
    field("Paste CSV", el("textarea", { id: "rulesCsv", rows: "6" })),
    el("button", {
      class: "btn primary", type: "button", text: "Import as drafts",
      onclick: () => guard(async () => {
        await api("/api/admin/rules/import", { method: "POST", body: { csv: readValue("rulesCsv") } });
        renderRules();
      })
    })
  ]));

  // --- no-code rule builder -------------------------------------------------
  const conditionRows = el("div", { id: "conditionRows" });
  const addConditionRow = (existing = {}) => {
    const rowId = `cond-${Math.random().toString(16).slice(2, 8)}`;
    conditionRows.append(el("div", { class: "cn-row", dataset: { conditionRow: rowId } }, [
      field("Fact path", input(`${rowId}-field`, { value: existing.field || "", placeholder: "condition.diabetes.answers.a1c" })),
      field("Operator", el("select", { id: `${rowId}-operator` }, data.operators.map((operator) => el("option", { value: operator, text: operator })))),
      field("Value", input(`${rowId}-value`, { value: existing.value || "", placeholder: "9" })),
      field("Second value (between)", input(`${rowId}-value2`, { value: existing.value2 || "" }))
    ]));
  };
  addConditionRow();

  root.append(card("Create a rule", "Rules are versioned. Editing a verified rule creates a new draft rather than silently changing historical case results.", [
    el("div", { class: "cn-row" }, [
      field("Carrier", el("select", { id: "ruleCarrierId" }, data.carriers.map((carrier) => el("option", { value: carrier.id, text: carrier.displayName })))),
      field("Product", el("select", { id: "ruleProductId" }, data.products.map((product) => el("option", { value: product.id, text: product.name })))),
      field("Rule name", input("ruleName"))
    ]),
    el("div", { class: "cn-row" }, [
      field("Category", el("select", { id: "ruleCategory" }, ["medical", "functional", "knockout", "build", "tobacco", "age", "state", "face-amount"].map((option) => el("option", { value: option, text: option })))),
      field("Priority", input("rulePriority", { type: "number", value: "50", min: "0", max: "1000" }), "Higher priority is evaluated first."),
      field("Result", el("select", { id: "ruleResult" }, data.results.map((result) => el("option", { value: result, text: result }))))
    ]),
    el("div", { class: "cn-row" }, [
      field("Effective start date", input("ruleEffectiveStart", { type: "date" })),
      field("Effective end date", input("ruleEffectiveEnd", { type: "date" })),
      field("Applicable states", input("ruleStates", { placeholder: "Blank for all states" }))
    ]),
    field("Condition logic", el("select", { id: "ruleLogic" }, [el("option", { value: "AND", text: "AND — every condition must be true" }), el("option", { value: "OR", text: "OR — any condition may be true" })])),
    conditionRows,
    el("button", { class: "btn", type: "button", text: "Add condition", onclick: () => addConditionRow() }),
    field("Required fields", input("ruleRequiredFields"), "Comma-separated fact paths. If any is missing the product reports INCOMPLETE instead of applying this rule."),
    field("Explanation template", input("ruleExplanation", { placeholder: "A heart attack on {{condition.heartAttack.lastEpisodeDate}} falls inside the 24-month lookback." })),
    field("Follow-up questions", input("ruleFollowUps", { placeholder: "condition.heartAttack.lastEpisodeDate = When was the most recent heart attack?" })),
    el("div", { class: "cn-row" }, [
      field("Source document ID", input("ruleSourceDocumentId"), "Required before this version can be verified."),
      field("Source page", input("ruleSourcePage"))
    ]),
    field("Administrator notes", el("textarea", { id: "ruleAdminNotes", rows: "2" })),
    el("button", {
      class: "btn primary", type: "button", text: "Create rule as draft",
      onclick: () => guard(async () => {
        const conditions = [...conditionRows.querySelectorAll("[data-condition-row]")].map((node) => {
          const rowId = node.dataset.conditionRow;
          const condition = {
            field: readValue(`${rowId}-field`),
            operator: readValue(`${rowId}-operator`)
          };
          const value = readValue(`${rowId}-value`);
          if (value !== undefined) condition.value = /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
          const value2 = readValue(`${rowId}-value2`);
          if (value2 !== undefined) condition.value2 = /^-?\d+(\.\d+)?$/.test(value2) ? Number(value2) : value2;
          return condition;
        }).filter((condition) => condition.field);

        const followUps = String(readValue("ruleFollowUps") || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
          const index = part.indexOf("=");
          const factPath = index === -1 ? part : part.slice(0, index).trim();
          return { key: factPath, field: factPath, text: index === -1 ? part : part.slice(index + 1).trim() };
        });

        await api("/api/admin/rules", {
          method: "POST",
          body: {
            carrierId: readValue("ruleCarrierId"),
            productId: readValue("ruleProductId"),
            name: readValue("ruleName"),
            category: readValue("ruleCategory"),
            priority: readValue("rulePriority"),
            effectiveStartDate: readValue("ruleEffectiveStart"),
            effectiveEndDate: readValue("ruleEffectiveEnd"),
            applicableStates: String(readValue("ruleStates") || "").split(",").map((item) => item.trim().toUpperCase()).filter(Boolean),
            conditionGroup: { operator: readValue("ruleLogic"), conditions, groups: [] },
            requiredFields: String(readValue("ruleRequiredFields") || "").split(",").map((item) => item.trim()).filter(Boolean),
            outcome: { result: readValue("ruleResult") },
            explanationTemplate: readValue("ruleExplanation"),
            followUpQuestions: followUps,
            sourceDocumentId: readValue("ruleSourceDocumentId"),
            sourcePage: readValue("ruleSourcePage"),
            adminNotes: readValue("ruleAdminNotes")
          }
        });
        renderRules();
      })
    })
  ]));

  root.append(el("h3", { text: "Existing rules" }));
  data.rules.forEach((rule) => {
    const versions = data.versions.filter((version) => version.ruleId === rule.id).sort((a, b) => b.version - a.version);
    const product = productsById.get(rule.productId);
    root.append(el("section", { class: "cn-card" }, [
      el("div", { class: "cn-result-head" }, [
        el("div", {}, [
          el("h3", { style: "margin:0", text: rule.name }),
          el("p", { class: "cn-sub", style: "margin:2px 0 0", text: `${product ? product.name : "Unknown product"} · ${rule.category} · priority ${rule.priority}` })
        ]),
        el("span", { class: "cn-pill", text: `${versions.length} version${versions.length === 1 ? "" : "s"}` })
      ]),
      rule.demo ? el("div", { class: "cn-banner demo", style: "margin:10px 0" }, [el("strong", { text: rule.demoNotice })]) : null,
      ...versions.map((version) => el("div", { class: "cn-question" }, [
        el("p", { text: `v${version.version} · ${version.status} · ${version.outcome ? version.outcome.result : "no result"}` }),
        el("small", { text: `Effective ${formatDate(version.effectiveStartDate)}${version.effectiveEndDate ? ` to ${formatDate(version.effectiveEndDate)}` : ""} · source ${version.sourceDocumentId || "not linked"} ${version.sourcePage || ""}` }),
        el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, [
          version.status === "draft"
            ? el("button", {
              class: "btn primary", type: "button", text: "Verify and activate",
              onclick: () => guard(async () => {
                await api(`/api/admin/rule-versions/${encodeURIComponent(version.id)}/verify`, { method: "POST", body: {} });
                renderRules();
              })
            })
            : null,
          version.status === "verified"
            ? el("button", {
              class: "btn", type: "button", text: "Retire",
              onclick: () => guard(async () => {
                await api(`/api/admin/rule-versions/${encodeURIComponent(version.id)}/retire`, { method: "POST", body: {} });
                renderRules();
              })
            })
            : null,
          el("button", {
            class: "btn", type: "button", text: "Copy into a new draft",
            onclick: () => guard(async () => {
              await api(`/api/admin/rules/${encodeURIComponent(rule.id)}/versions`, { method: "POST", body: { ...version, status: "draft" } });
              renderRules();
            })
          })
        ])
      ]))
    ]));
  });
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

async function renderDocuments() {
  const [documentData, carrierData, productData] = await Promise.all([
    api("/api/admin/documents"),
    api("/api/admin/carriers"),
    api("/api/admin/products")
  ]);
  clear(root);

  root.append(el("div", { class: "cn-banner legal" }, [
    el("strong", { text: "Extracted text never becomes an active rule" }),
    "If PDF text extraction is enabled, proposed rules enter the draft review queue below. An administrator compares each proposal against the source page and approves it into a draft version, which still requires a separate verification step before it affects any placement."
  ]));

  root.append(card("Register a carrier document", "Record the guide's metadata and where it lives. Store the file itself in your document system — this MVP tracks references, not file uploads.", [
    el("div", { class: "cn-row" }, [
      field("Carrier", el("select", { id: "docCarrierId" }, carrierData.carriers.map((carrier) => el("option", { value: carrier.id, text: carrier.displayName })))),
      field("Product (optional)", el("select", { id: "docProductId" }, [el("option", { value: "", text: "All products" }), ...productData.products.map((product) => el("option", { value: product.id, text: product.name }))])),
      field("Document name", input("docName"))
    ]),
    el("div", { class: "cn-row" }, [
      field("Document type", input("docType", { placeholder: "Field underwriting guide" })),
      field("Publication date", input("docPublicationDate", { type: "date" })),
      field("Effective date", input("docEffectiveDate", { type: "date" }))
    ]),
    el("div", { class: "cn-row" }, [
      field("Expiration date", input("docExpirationDate", { type: "date" })),
      field("Visibility", el("select", { id: "docVisibility" }, ["public", "agent-only", "proprietary", "internal"].map((option) => el("option", { value: option, text: option })))),
      field("File name / reference", input("docFileName", { placeholder: "carrier-guide-2026.pdf" }))
    ]),
    el("div", { class: "cn-row" }, [
      field("Reviewed by", input("docReviewedBy")),
      field("Reviewed at", input("docReviewedAt", { type: "date" }))
    ]),
    field("Source page references", el("textarea", { id: "docPages", rows: "2", placeholder: "Build chart p.12; medical rules pp.7-9" })),
    el("button", {
      class: "btn primary", type: "button", text: "Register document",
      onclick: () => guard(async () => {
        await api("/api/admin/documents", {
          method: "POST",
          body: {
            carrierId: readValue("docCarrierId"),
            productId: readValue("docProductId"),
            name: readValue("docName"),
            documentType: readValue("docType"),
            publicationDate: readValue("docPublicationDate"),
            effectiveDate: readValue("docEffectiveDate"),
            expirationDate: readValue("docExpirationDate"),
            visibility: readValue("docVisibility"),
            fileName: readValue("docFileName"),
            reviewedBy: readValue("docReviewedBy"),
            reviewedAt: readValue("docReviewedAt"),
            sourcePageReferences: readValue("docPages")
          }
        });
        renderDocuments();
      })
    })
  ]));

  root.append(card("Registered documents", null, documentData.documents.length
    ? documentData.documents.map((document_) => el("div", { class: "cn-question" }, [
      el("p", { text: `${document_.name} · ${document_.documentType || "type not recorded"}` }),
      el("small", { text: `${document_.visibility} · effective ${formatDate(document_.effectiveDate)} · ${document_.current ? "current" : "superseded"} · reviewed by ${document_.reviewedBy || "nobody yet"}` })
    ]))
    : [el("p", { class: "cn-empty", text: "No documents registered yet." })]));

  root.append(card("Draft review queue", documentData.draftQueue.length ? null : "Nothing is waiting for review.", documentData.draftQueue.length
    ? documentData.draftQueue.map((entry) => el("div", { class: "cn-question blocking" }, [
      el("p", { text: entry.proposedRule ? entry.proposedRule.name : "Proposed rule" }),
      el("small", { text: `Source page ${entry.sourcePage || "unknown"} · status ${entry.status}` }),
      entry.sourceExcerpt ? el("blockquote", { style: "border-left:3px solid var(--line);margin:8px 0;padding-left:10px;color:var(--muted)", text: entry.sourceExcerpt }) : null,
      el("div", { style: "display:flex;gap:8px" }, [
        el("button", {
          class: "btn primary", type: "button", text: "Approve into draft",
          onclick: () => guard(async () => {
            await api(`/api/admin/draft-queue/${encodeURIComponent(entry.id)}/approve`, { method: "POST", body: {} });
            renderDocuments();
          })
        }),
        el("button", {
          class: "btn", type: "button", text: "Reject",
          onclick: () => guard(async () => {
            await api(`/api/admin/draft-queue/${encodeURIComponent(entry.id)}/reject`, { method: "POST", body: {} });
            renderDocuments();
          })
        })
      ])
    ]))
    : [el("p", { class: "cn-empty", text: "The queue is empty." })]));
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const RENDERERS = {
  carriers: renderCarriers,
  products: renderProducts,
  buildCharts: renderBuildCharts,
  rules: renderRules,
  documents: renderDocuments
};

const TEMPLATE_LINKS = [
  ["carriers", "Carriers CSV"],
  ["products", "Products CSV"],
  ["stateAvailability", "State availability CSV"],
  ["buildCharts", "Build charts CSV"],
  ["rules", "Rules CSV"]
];

async function boot() {
  banners.append(demoBanner("Carrier records use real company names supplied by the owner, but every product, build chart, and rule seeded here is invented. Replace them with verified carrier guidelines before any client placement."));
  TEMPLATE_LINKS.forEach(([name, label]) => pageActions.append(templateLink(name, label)));
  const renderer = RENDERERS[page];
  if (!renderer) {
    showError(banners, `Unknown admin page "${page}".`);
    return;
  }
  try {
    await renderer();
  } catch (error) {
    if (error.status === 403) {
      showError(banners, "Administrator access is required for this page. Sign in with an owner, manager, or admin role.");
      return;
    }
    showError(banners, error.message);
  }
}

boot();
