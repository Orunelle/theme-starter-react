// An in-memory storefront API. It holds one product, guest and customer carts,
// and orders. Nothing here talks to a real store.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

export const storeId = "00000000-0000-4000-8000-000000000001";
export const credentials = {
  email: "shopper@example.test",
  password: "fixture-password-1",
};
export const productHandle = "oak-lounge-chair";
export const productNames = {
  en: "Oak lounge chair",
  ar: "كرسي استرخاء من البلوط",
};
export const unitPriceMinor = 1250000;
export const shippingMinor = 5000;

const productId = "00000000-0000-4000-8000-0000000000a1";
const accessToken = "fixture-access-token";
const guestCookie = `orunelle_cart_${storeId}`;
const refreshCookie = `orunelle_customer_refresh_${storeId}`;

const product = {
  id: productId,
  storeId,
  handle: productHandle,
  name: productNames.en,
  description: "<p>A comfortable place to pause.</p>",
  currency: "EGP",
  priceMinor: unitPriceMinor,
  compareAtPriceMinor: null,
  categoryId: null,
  availability: { variants: 2, inStock: true },
  translations: [
    { locale: "en-US", name: productNames.en },
    { locale: "ar-EG", name: productNames.ar },
  ],
  media: [
    {
      mediaType: "main_image",
      position: 0,
      asset: {
        resolvedCdnUrl: "/fixture-product.gif",
        altText: "Oak lounge chair",
        mimeType: "image/gif",
        width: 1200,
        height: 1200,
      },
    },
  ],
};
const variant = (id, sku, finish, availableQuantity) => ({
  id,
  productId,
  sku,
  size: "",
  color: "",
  options: { Finish: finish },
  priceOverrideMinor: null,
  availableQuantity,
  isActive: true,
});
export const variants = [
  variant("oak-natural", "OAK-NAT", "Natural", 3),
  variant("oak-dark", "OAK-DARK", "Dark", 1),
];
const address = {
  id: "address-1",
  label: "Home",
  recipientName: "Amina Hassan",
  phone: "01012345678",
  country: "EG",
  governorate: "EG-C",
  city: "EG-CITY",
  district: "Zamalek",
  street: "26 July Street",
  building: "12",
  floor: "2",
  apartment: "4",
  landmark: "",
  postalCode: "",
  isDefault: true,
};
const customer = {
  id: "customer-1",
  storeId,
  email: credentials.email,
  firstName: "Amina",
  lastName: "Hassan",
  phone: address.phone,
  locale: "en-US",
  marketingConsent: false,
};
const shipping = {
  id: "standard",
  name: "Standard delivery",
  amountMinor: shippingMinor,
};
const empty = { page: 1, limit: 20, total: 0, pages: 0 };

class Refused extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export async function startFixtureStore() {
  let state;
  function reset() {
    state = {
      carts: new Map(),
      merged: 0,
      orders: [],
      receipts: new Map(),
      requests: [],
      unhandled: new Set(),
    };
  }
  reset();
  const newCart = () => ({
    id: randomUUID(),
    currency: "EGP",
    version: 1,
    items: [],
  });

  function handle(method, route, body, headers, reply) {
    const cookies = Object.fromEntries(
      (headers.cookie ?? "")
        .split(";")
        .map((part) => part.trim().split("="))
        .filter((part) => part.length === 2),
    );
    const signedIn = headers.authorization === `Bearer ${accessToken}`;
    const needCustomer = () => {
      if (!signedIn) throw new Refused(401, "UNAUTHORIZED");
    };
    // Shoppers own a cart by customer session or by guest cookie, as in the API.
    const owner = () => (signedIn ? "customer" : cookies[guestCookie]);
    const cart = () => state.carts.get(owner()) ?? newCart();
    const totals = (items, withShipping) => {
      const subtotalMinor = items.reduce(
        (sum, line) => sum + line.unitPriceMinor * line.quantity,
        0,
      );
      const delivery = withShipping ? shippingMinor : 0;
      return {
        taxInclusive: true,
        subtotalMinor,
        shippingMinor: delivery,
        taxMinor: 0,
        discountMinor: 0,
        totalMinor: subtotalMinor + delivery,
        amountDueMinor: subtotalMinor + delivery,
        currency: "EGP",
      };
    };
    const quantityFor = (item) => {
      if (
        !Number.isInteger(body.quantity) ||
        body.quantity < 1 ||
        body.quantity > item.availableQuantity
      )
        throw new Refused(422, "INVALID_QUANTITY");
      return body.quantity;
    };

    if (method === "GET") {
      if (route === "/products")
        return [[product], { page: 1, limit: 20, total: 1, pages: 1 }];
      if (route === `/products/${productHandle}`) return [product];
      if (route === `/products/${productId}/variants`) return [variants];
      if (route === "/settings") return [{}];
      if (route === "/categories" || route === "/collections")
        return [[], empty];
      if (route === "/auth/providers")
        return [{ google: { enabled: false, origin: "" } }];
      if (route === "/cart") return [cart()];
      if (route === "/wishlist") {
        needCustomer();
        return [{ uncategorized: [], collections: [] }];
      }
      if (route === "/auth/me") {
        needCustomer();
        return [customer];
      }
      if (route === "/addresses") {
        needCustomer();
        return [[address]];
      }
      if (route === "/payments/methods") {
        needCustomer();
        return [[{ method: "cod", name: "Cash on delivery" }]];
      }
      if (route === "/orders") {
        needCustomer();
        return [
          state.orders,
          { page: 1, limit: 20, total: state.orders.length, pages: 1 },
        ];
      }
      if (route === "/geo/governorates")
        return [[{ code: "EG-C", name: "Cairo" }]];
      if (route === "/geo/cities") return [[{ id: "EG-CITY", name: "Cairo" }]];
      const order = state.orders.find(
        (item) => route === `/orders/${item.orderNumber}`,
      );
      if (order) {
        needCustomer();
        return [order];
      }
    }
    if (method === "POST" && route === "/auth/refresh") {
      if (cookies[refreshCookie] !== "fixture-refresh")
        throw new Refused(401, "UNAUTHORIZED");
      return [{ accessToken, user: customer }];
    }
    if (method === "POST" && route === "/auth/login") {
      if (
        body.email !== credentials.email ||
        body.password !== credentials.password
      )
        throw new Refused(401, "INVALID_CREDENTIALS");
      reply.cookie(refreshCookie, "fixture-refresh");
      return [{ accessToken, user: customer }];
    }
    if (method === "POST" && route === "/cart/items") {
      const item = variants.find((entry) => entry.id === body.variantId);
      if (!item) throw new Refused(422, "UNKNOWN_VARIANT");
      let id = owner();
      if (!id) {
        id = randomUUID();
        reply.cookie(guestCookie, id);
      }
      const current = state.carts.get(id) ?? newCart();
      const line = current.items.find((entry) => entry.variantId === item.id);
      const quantity = quantityFor(item);
      if (line) line.quantity += quantity;
      else
        current.items.push({
          id: `line-${item.id}`,
          variantId: item.id,
          productId,
          sku: item.sku,
          name: product.name,
          quantity,
          unitPriceMinor,
          availableQuantity: item.availableQuantity,
          unavailable: false,
          productHandle,
        });
      current.version++;
      state.carts.set(id, current);
      return [current];
    }
    if (route.startsWith("/cart/items/")) {
      const current = cart();
      const line = current.items.find(
        (entry) => entry.id === route.split("/").pop(),
      );
      if (!line) throw new Refused(404, "NOT_FOUND");
      if (method === "PATCH") line.quantity = quantityFor(line);
      else if (method === "DELETE")
        current.items = current.items.filter((entry) => entry !== line);
      else throw new Refused(405, "METHOD_NOT_ALLOWED");
      current.version++;
      return [current];
    }
    if (method === "POST" && route === "/cart/merge") {
      needCustomer();
      const guest = state.carts.get(body.sessionToken);
      if (!guest) throw new Refused(404, "NOT_FOUND");
      state.carts.delete(body.sessionToken);
      state.carts.set("customer", guest);
      state.merged++;
      return [guest];
    }
    if (method === "POST" && route === "/cart/summary") {
      needCustomer();
      if (body.addressId !== address.id)
        throw new Refused(422, "INVALID_ADDRESS");
      const chosen = body.shippingOptionId === shipping.id;
      return [
        {
          cart: cart(),
          totals: totals(cart().items, chosen),
          shippingOptions: [shipping],
          selectedShipping: chosen ? shipping : null,
        },
      ];
    }
    if (method === "POST" && route === "/orders/checkout") {
      needCustomer();
      const key = headers["idempotency-key"] ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(key))
        throw new Refused(422, "INVALID_REQUEST_KEY");
      const earlier = state.receipts.get(key);
      if (earlier) return [{ order: earlier, idempotent: true }];
      const items = cart().items;
      const due = totals(items, true);
      if (!items.length) throw new Refused(409, "CART_EMPTY");
      if (body.addressId !== address.id)
        throw new Refused(422, "INVALID_ADDRESS");
      if (body.shippingOptionId !== shipping.id)
        throw new Refused(422, "INVALID_SHIPPING");
      if (body.paymentMethod !== "cod")
        throw new Refused(422, "INVALID_PAYMENT_METHOD");
      if (body.expectedTotalMinor !== due.totalMinor)
        throw new Refused(409, "CART_PRICE_CHANGED");
      const order = {
        id: randomUUID(),
        orderNumber: `ORD-${1024 + state.orders.length}`,
        status: "confirmed",
        paymentStatus: "pending",
        paymentMethod: "cod",
        totals: due,
        delivery: shipping,
        items: items.map((line) => ({
          id: line.id,
          name: line.name,
          quantity: line.quantity,
          totalMinor: line.unitPriceMinor * line.quantity,
        })),
      };
      state.orders.push(order);
      state.receipts.set(key, order);
      state.carts.set("customer", newCart());
      return [{ order, idempotent: false }];
    }
    state.unhandled.add(`${method} ${route}`);
    throw new Refused(404, "NOT_FOUND");
  }

  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const route = new URL(request.url, "http://fixture").pathname.replace(
      /^\/api\/storefront\/fixture/,
      "",
    );
    const body = raw ? JSON.parse(raw) : {};
    const cookies = [];
    state.requests.push({ method: request.method, route, body });
    const envelope = { meta: { requestId: randomUUID() } };
    let status = 200;
    try {
      const [data, pagination] = handle(
        request.method,
        route,
        body,
        request.headers,
        {
          cookie: (name, value) =>
            cookies.push(`${name}=${value}; Path=/; HttpOnly; SameSite=Lax`),
        },
      );
      Object.assign(envelope, { success: true, data, error: null });
      if (pagination) envelope.meta.pagination = pagination;
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      status = error.status;
      Object.assign(envelope, {
        success: false,
        data: null,
        error: { code: error.code },
      });
    }
    response.writeHead(status, {
      "content-type": "application/json",
      ...(cookies.length ? { "set-cookie": cookies } : {}),
    });
    response.end(JSON.stringify(envelope));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    reset,
    get state() {
      return state;
    },
    sent: (method, route) =>
      state.requests.filter(
        (item) => item.method === method && item.route === route,
      ),
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
