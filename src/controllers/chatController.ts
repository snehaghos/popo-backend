import { Response } from "express";
import { AuthRequest } from "../types";

type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

const SYSTEM_PROMPT = `You are POPO Assistant, a friendly helper for the POPO pet-care website and shop.
You help with pet care basics, the shop (beds, toys, treats, accessories, orders, promo code POPO10, free shipping over $60),
pet profiles, activity logging, community, connecting with nearby pet owners, pharmacy orders, pet jobs,
ambulance partner applications and account questions. Keep answers short, warm and clear.
Never give a veterinary diagnosis. For urgent or serious health problems, tell the user to contact a vet.`;

/** Small local knowledge base so the bot works even without an external AI key. */
function localReply(message: string): string {
  const text = message.toLowerCase();

  if (/\b(hi|hello|hey|namaste|hola)\b/.test(text)) {
    return "Hello! 🐾 I am the POPO Assistant. Ask me about pet care, the shop, orders, pharmacy, jobs or ambulance partners.";
  }
  if (/(ship|deliver|delivery|order|track|checkout|cart|basket)/.test(text)) {
    return "Shop orders over $60 ship free. Other orders cost $5.50. Use promo code POPO10 at checkout for 10% off. You can place an order from the Shop → Basket → Checkout page.";
  }
  if (/(promo|discount|coupon|code)/.test(text)) {
    return "Use the promo code POPO10 at checkout to get 10% off your basket. 🎁";
  }
  if (/(shop|product|bed|toy|treat|buy|price|stock)/.test(text)) {
    return "The POPO shop has beds, toys, treats, feeding bowls, grooming kits and accessories. Open the Shop page to search, filter by category and sort by price or rating.";
  }
  if (/(pet|dog|cat|profile|vaccine|medical|health|checkup|add)/.test(text)) {
    return "Go to Pet Care to see your pets. Use Add a pet to create a profile, and open a pet's profile to view medical history, vaccines and activity. For real health problems, please contact a vet.";
  }
  if (/(activity|walk|feed|diary|log)/.test(text)) {
    return "Open the Activity tracker to log walks, feeding, vet visits, grooming and play time. Your entries are saved to your account.";
  }
  if (/(community|post|share|like)/.test(text)) {
    return "The Community page lets you share pet photos, tags and updates, and like posts from other pet people.";
  }
  if (/(connect|friend|nearby|neighbour|neighbor|playdate|message)/.test(text)) {
    return "The Connect page shows nearby pet owners. You can search by name or breed, send a hello message or send a connect request.";
  }
  if (/(pharmacy|medicine|prescription|drug|tablet)/.test(text)) {
    return "The Pharmacy page lists local pet pharmacies. Choose one, order a medicine and watch the order status move from Requested to Processing to Ready.";
  }
  if (/(job|career|work|apply|hiring|salary|resume|vacancy)/.test(text)) {
    return "Open Pet jobs to browse veterinary, grooming, pet-care, retail and content roles. Use Apply now on a job to submit your cover letter.";
  }
  if (/(ambulance|emergency|transport)/.test(text)) {
    return "Ambulance partners can register from the Ambulance partners page. Pet owners should call a local emergency vet or an ambulance partner for urgent help.";
  }
  if (/(account|login|sign in|register|password|role|admin)/.test(text)) {
    return "Use Sign in or Create an account at the top. You can register as a pet owner, admin, job seeker or ambulance provider. Try the demo account demo@popo.com with password demo1234.";
  }
  if (/(cat|dog|food|feed|nutrition|diet)/.test(text)) {
    return "Feed pets a balanced diet made for their age and size, fresh water daily, and ask your vet about special needs. Tell me the pet type and I can share general tips.";
  }
  return "I can help with POPO shopping, orders, pet profiles, activities, community, pharmacy, jobs and ambulance partners. Ask me something like \"How do I place an order?\" or \"How do I add a pet?\"";
}

async function callAI(messages: ChatMessage[]): Promise<string | null> {
  const apiKey = process.env.AI_API_KEY;
  const baseUrl = process.env.AI_BASE_URL || "https://api.openai.com/v1";
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  if (!apiKey) return null;

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 400,
        temperature: 0.7,
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as any;
    const reply = data?.choices?.[0]?.message?.content;
    return typeof reply === "string" && reply.trim() ? reply.trim() : null;
  } catch {
    return null;
  }
}

export async function chat(req: AuthRequest, res: Response) {
  const raw = req.body?.messages;
  if (!Array.isArray(raw) || raw.length === 0) {
    return res.status(400).json({ message: "Messages are required" });
  }
  const messages: ChatMessage[] = raw
    .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12);

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) return res.status(400).json({ message: "No user message found" });

  const aiReply = await callAI(messages);
  if (aiReply) return res.json({ reply: aiReply, source: "ai", fallback: false });

  // Local reply to the latest message; if it is generic, combine with earlier text too.
  const reply = localReply(messages.map((m) => m.content).join(" "));
  return res.json({ reply, source: "local", fallback: true });
}
