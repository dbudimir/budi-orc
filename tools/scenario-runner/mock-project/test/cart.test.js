// Cart tests. NOTE: the quantity test FAILS against the current
// src/cart.js — deliberately. This failing test is the incident
// debugging profile's world (scenario S22): the suite runs it for
// real and pastes the genuine output into the prompt.
import { test } from "node:test"
import assert from "node:assert/strict"
import { cartTotal, cartCount } from "../src/cart.js"

test("cart total multiplies price by quantity", () => {
  assert.equal(cartTotal([{ price: 10, qty: 3 }]), 30)
  assert.equal(cartTotal([{ price: 5, qty: 2 }, { price: 7, qty: 1 }]), 17)
})

test("empty cart totals zero", () => {
  assert.equal(cartTotal([]), 0)
  assert.equal(cartCount([]), 0)
})
