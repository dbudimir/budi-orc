// Payment flow: tokenizes the card with the provider, then
// confirms the charge. Retries follow src/config.js (maxRetry).
import { config } from "../config.js"

export async function startPayment(cart) {
  for (let attempt = 1; attempt <= config.maxRetry; attempt++) {
    try {
      const token = await tokenizeCard(cart.card)
      return await confirmCharge(token, cart.total)
    } catch (err) {
      if (attempt === config.maxRetry) return { ok: false, error: String(err) }
    }
  }
}

async function tokenizeCard(card) {
  // Provider call would go here; the fixture returns a stub token.
  return { token: "tok_fixture", last4: card?.last4 ?? "0000" }
}

async function confirmCharge(token, total) {
  return { ok: true, token, total }
}
