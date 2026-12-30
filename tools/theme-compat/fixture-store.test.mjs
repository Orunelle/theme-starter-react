// The browser checks rely on this store refusing bad requests.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  credentials,
  startFixtureStore,
  unitPriceMinor,
  shippingMinor,
} from "./fixture-store.mjs";

test("a guest cart becomes one correctly priced order", async (t) => {
  const store = await startFixtureStore();
  t.after(() => store.close());
  let cookie = "",
    token = "";
  async function call(method, route, body, headers = {}) {
    const response = await fetch(
      `${store.origin}/api/storefront/fixture${route}`,
      {
        method,
        headers: {
          "content-type": "application/json",
          cookie,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    );
    for (const value of response.headers.getSetCookie())
      cookie += `${cookie ? "; " : ""}${value.split(";")[0]}`;
    const result = await response.json();
    return { status: response.status, code: result.error?.code, ...result };
  }
  const variantId = "oak-natural";
  assert.equal(
    (await call("POST", "/cart/items", { variantId, quantity: 4 })).code,
    "INVALID_QUANTITY",
  );
  await call("POST", "/cart/items", { variantId, quantity: 1 });
  await call("PATCH", "/cart/items/line-oak-natural", { quantity: 2 });
  assert.equal((await call("GET", "/cart")).data.items[0].quantity, 2);
  assert.equal((await call("GET", "/addresses")).status, 401);
  assert.equal(
    (await call("POST", "/auth/login", { ...credentials, password: "x" }))
      .status,
    401,
  );
  const guest = cookie.split("=")[1];
  token = (await call("POST", "/auth/login", credentials)).data.accessToken;
  await call("POST", "/cart/merge", { sessionToken: guest });
  const order = {
    addressId: "address-1",
    shippingOptionId: "standard",
    paymentMethod: "cod",
    expectedTotalMinor: unitPriceMinor * 2 + shippingMinor,
  };
  const key = { "idempotency-key": "00000000-0000-4000-8000-0000000000ff" };
  assert.equal(
    (await call("POST", "/orders/checkout", order)).code,
    "INVALID_REQUEST_KEY",
  );
  assert.equal(
    (
      await call(
        "POST",
        "/orders/checkout",
        { ...order, expectedTotalMinor: 1 },
        key,
      )
    ).code,
    "CART_PRICE_CHANGED",
  );
  assert.equal(
    (await call("POST", "/orders/checkout", order, key)).data.idempotent,
    false,
  );
  assert.equal(
    (await call("POST", "/orders/checkout", order, key)).data.idempotent,
    true,
  );
  assert.equal(store.state.orders.length, 1);
  assert.equal((await call("GET", "/cart")).data.items.length, 0);
});
