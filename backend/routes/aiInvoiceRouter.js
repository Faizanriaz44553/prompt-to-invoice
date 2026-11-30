import express from "express";
import dotenv from "dotenv";

dotenv.config();

const aiInvoiceRouter = express.Router();

const GROQ_API_KEY = process.env.GROQ_API_KEY?.trim();

function buildInvoicePrompt(promptText) {
  const invoiceTemplate = {
    invoiceNumber: `INV-${Math.floor(Math.random() * 9000) + 1000}`,
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    fromBusinessName: "",
    fromEmail: "",
    fromAddress: "",
    fromPhone: "",
    client: {
      name: "",
      email: "",
      address: "",
      phone: "",
    },
    items: [
      {
        id: "1",
        description: "Service or product description",
        qty: 1,
        unitPrice: 100,
      },
    ],
    taxPercent: 0,
    notes: "",
  };

  return `
Extract invoice details from the user input and return a single flat JSON object matching the exact schema below.

Strict Rules:
- Return ONLY the flat JSON object (do NOT wrap it inside "invoice", "data", or any outer key).
- Every item inside "items" MUST have a non-empty "description" string, numeric "qty", and numeric "unitPrice".
- Dates must be in YYYY-MM-DD format. Current year is 2026.
- "taxPercent" must be a number (e.g., 10 for 10%, 0 if none).

Exact JSON Schema:
${JSON.stringify(invoiceTemplate, null, 2)}

User input:
${promptText}
`;
}

function normalizeAIInvoice(rawObj, fallbackPrompt) {
  // Unwrap if model wrapped inside { invoice: {...} } or { data: {...} }
  const src =
    rawObj?.invoice && typeof rawObj.invoice === "object"
      ? rawObj.invoice
      : rawObj?.data && typeof rawObj.data === "object"
      ? rawObj.data
      : rawObj || {};

  const rawItems = Array.isArray(src.items)
    ? src.items
    : Array.isArray(src.lineItems)
    ? src.lineItems
    : [];

  const items = rawItems
    .map((item, idx) => {
      const desc =
        item?.description ||
        item?.name ||
        item?.title ||
        item?.service ||
        item?.item ||
        "";
      const qty = Number(item?.qty ?? item?.quantity ?? item?.hours ?? 1);
      const unitPrice = Number(
        item?.unitPrice ?? item?.price ?? item?.rate ?? item?.amount ?? 0
      );

      return {
        id: String(item?.id || idx + 1),
        description: String(desc).trim(),
        qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
        unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0,
      };
    })
    .filter((item) => item.description.length > 0);

  // Fallback item if AI missed items array completely
  if (!items.length) {
    items.push({
      id: "1",
      description: String(fallbackPrompt).slice(0, 120),
      qty: 1,
      unitPrice: Number(src.total || src.amount || 0),
    });
  }

  const clientObj =
    typeof src.client === "string"
      ? { name: src.client, email: "", address: "", phone: "" }
      : src.client && typeof src.client === "object"
      ? src.client
      : {};

  return {
    invoiceNumber:
      src.invoiceNumber || `INV-${Math.floor(Math.random() * 9000) + 1000}`,
    issueDate: src.issueDate || new Date().toISOString().slice(0, 10),
    dueDate: src.dueDate || "",
    fromBusinessName: src.fromBusinessName || "",
    fromEmail: src.fromEmail || "",
    fromAddress: src.fromAddress || "",
    fromPhone: src.fromPhone || "",
    client: {
      name: String(clientObj.name || src.clientName || "").trim(),
      email: String(clientObj.email || src.clientEmail || "").trim(),
      address: String(clientObj.address || src.clientAddress || "").trim(),
      phone: String(clientObj.phone || src.clientPhone || "").trim(),
    },
    items,
    taxPercent: Number(src.taxPercent ?? src.tax ?? 0) || 0,
    notes: String(src.notes || "").trim(),
  };
}

async function getAvailableGroqModels() {
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: {
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(payload?.error?.message || "Failed to fetch Groq models");
  }

  const allIds = (payload?.data || [])
    .map((m) => m.id)
    .filter(
      (id) =>
        id &&
        !id.includes("whisper") &&
        !id.includes("guard") &&
        !id.includes("tts") &&
        !id.includes("embed") &&
        !id.includes("orpheus")
    );

  const preferredOrder = [
    "openai/gpt-oss-120b",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-20b",
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant",
  ];

  return [
    ...preferredOrder.filter((id) => allIds.includes(id)),
    ...allIds.filter((id) => !preferredOrder.includes(id)),
  ];
}

async function tryGenerateWithGroq(modelName, prompt) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages: [
        {
          role: "system",
          content:
            "You output strictly a flat JSON object matching the exact schema keys requested. Never wrap the JSON in outer keys.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
    }),
  });

  const payload = await res.json();

  if (!res.ok) {
    const errMsg = payload?.error?.message || JSON.stringify(payload);
    throw new Error(errMsg);
  }

  const text = payload?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`Empty response from ${modelName}`);
  }

  return { text, modelName };
}

aiInvoiceRouter.post("/generate", async (req, res) => {
  try {
    if (!GROQ_API_KEY) {
      return res.status(500).json({
        success: false,
        message: "Server configuration failed: GROQ_API_KEY missing in .env.",
      });
    }

    const { prompt } = req.body || {};

    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({
        success: false,
        message: "Prompt text is required.",
      });
    }

    const cleanPrompt = String(prompt).trim();
    const fullPrompt = buildInvoicePrompt(cleanPrompt);
    const models = await getAvailableGroqModels();

    let lastError = null;
    let lastText = null;
    let usedModel = null;

    for (const modelName of models) {
      try {
        const result = await tryGenerateWithGroq(modelName, fullPrompt);
        lastText = result.text;
        usedModel = result.modelName;
        break;
      } catch (err) {
        console.warn(`Model ${modelName} failed:`, err.message);
        lastError = err;
      }
    }

    if (!lastText) {
      return res.status(502).json({
        success: false,
        message: "AI generation failed.",
        detail: lastError?.message || "Unknown AI error",
      });
    }

    const rawParsed = JSON.parse(lastText);
    const data = normalizeAIInvoice(rawParsed, cleanPrompt);

    console.log("Normalized AI Invoice:", JSON.stringify(data));

    return res.status(200).json({
      success: true,
      model: usedModel,
      data,
    });
  } catch (err) {
    console.error("AI invoice generation error:", err);

    return res.status(500).json({
      success: false,
      message: "Internal server error during AI invoice generation.",
      detail: err?.message || String(err),
    });
  }
});

export default aiInvoiceRouter;