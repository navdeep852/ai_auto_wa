# 🤖 Grovyx Digital Solutions — Simplified Assistant Architecture Guide

This guide documents the simplified 3-step conversation flow, fallback behavior, and website link rules for **Grovyx Digital Solutions**.

---

## 📌 Simplified Conversation Flow Architecture

The AI Assistant follows a deterministic, 3-level conversation state machine:

### Level 1: General Services Inquiry
- **User Trigger:** *"Tell me about your services"* or *"What services do you offer?"*
- **Response:** Lists the 5 main service categories briefly (one line each, no deep detail).
```text
Grovyx offers 5 main service categories:
1. Web Development & Web Apps
2. Mobile & Web Apps
3. AI & WhatsApp Automation
4. Business Analytics & Dashboards
5. Custom Software & Retainers
```

---

### Level 2: Specific Service Highlights
- **User Trigger:** Client asks about or picks ONE specific service (e.g. *"Tell me more about your web development service"*).
- **Response:** Gives 2-3 key highlight bullets for that specific service only, ending with:
```text
Here are the key highlights of our Web Development & Web Apps service:
- Custom React/Next.js Web Applications & High-Converting Landing Pages
- Full Responsive UI/UX with SEO, Speed, & Performance Tuning
- Built-in CMS & Admin Dashboard with Cloud Hosting Setup

Our team member will call you soon to discuss this further.
```

---

### Level 3: Follow-Up Questions / Pricing / Negotiation / Anything Else
- **User Trigger:** Any follow-up question after a specific service has been detailed (e.g. *"How much does it cost?"*, *"How long does it take?"*, *"Can I get a discount?"*).
- **Response:** Redirects cleanly to a phone call without attempting further detail:
```text
I appreciate your interest and understand your query, but this is something we can discuss better on a call.
```
- **Rule:** The bot does NOT provide any scheduling link, Calendly, or booking mechanism.

---

### Special Case: Explicit Website Link Request
- **User Trigger:** ONLY if the client explicitly asks for a website link (e.g. *"What is your website link?"*).
- **Response:**
```text
You can visit our website here: https://grovyx.vercel.app/
```

---

## 🧪 Verification Command

```bash
node scripts/test-assistant.js
```
