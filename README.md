# PromptToInvoice

An AI-powered full-stack invoicing web application that turns plain English or Roman Urdu prompts into structured, ready-to-print invoices.

**Live App:** [https://prompt-to-invoice-pzzu.vercel.app](https://prompt-to-invoice-pzzu.vercel.app)  
**Backend API:** [https://prompt-to-invoice-orpin.vercel.app](https://prompt-to-invoice-orpin.vercel.app)

---

## Features

- **Natural Language Invoice Generation:** Describe client details, line items, tax rates, due dates, and notes in English or Roman Urdu to automatically generate structured invoices via Groq LLM APIs.
- **Dashboard & Analytics:** Track total invoices, paid revenue, unpaid balances, and recent billing activity in real time.
- **Invoice Management:** Create, edit, preview, and manage payment statuses (`Paid` / `Unpaid`) across all client invoices.
- **Business Profile Setup:** Save company branding, address, and contact details for consistent invoice headers.
- **Authentication:** Secure user registration and login powered by JWT authentication.
- **Responsive UI:** Collapsible desktop sidebar and accessible mobile drawer navigation.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB Atlas (Mongoose)
- **AI Integration:** Groq API (`openai/gpt-oss-120b` / `qwen`)
- **Deployment:** Vercel (Frontend & Serverless Backend)

---

## Project Structure

```text
PromptToInvoice/
├── frontend/          # Next.js client application
│   ├── app/           # App Router pages (dashboard, invoices, login, signup)
│   ├── components/    # Reusable UI components & AppShell layout
│   ├── context/       # AuthContext for session & token management
│   └── assets/        # Custom styles and assets
└── backend/           # Express REST API (Vercel serverless compatible)
    ├── models/        # Mongoose schemas (User, Invoice, BusinessProfile)
    ├── routes/        # Auth, invoice, AI generation, and profile endpoints
    └── server.js      # Express entry point
