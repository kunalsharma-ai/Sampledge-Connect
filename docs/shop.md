# Catalogue & Shop, Orders (Business)

Two Business modules: **Catalogue & Shop** (`business.catalog`) and **Orders** (`business.orders`).
Console decides who has them, how many products a workspace may have (`maxProducts`, 500 unless
changed, empty = no limit) and whether its shop may take payments online (`onlinePayments`).

Code: `apps/api/src/business/shop/`, rules shared with web and phone in
`packages/contracts/src/shop.ts`, migration `235-shop`, tests `apps/api/test/shop.test.ts`.

## Catalogue

- Products and services with a price, an old price, tax rate, SKU, up to 8 pictures, a video link,
  up to 50 choices (own price, SKU and stock), collections, featured. States: draft, in the shop, hidden.
- Stock is a number, or empty for "not counted". A form that was open while something sold does not
  undo the sale (`seen`, `rev`).
- Amounts are whole numbers in the smallest unit of the currency. The currency can't change to one with
  other digits while there are products.
- Pictures pass the same safety check as every upload. One that is held is not shown to customers.
- Managers (owner, `business.manage`) change settings and coupons; everybody with the module works on
  products and collections.

## The shop page

`/shop/<address>` answers only while the shop is open and the workspace has the module. No account
needed. `?item=` and `?collection=` open one thing, so links can be shared. How much is in stock is
only told at 5 or fewer. The cart and the wishlist stay in the browser. "Ask about it" opens the
business's website chat when one is on.

The server works out every price again. When the total differs from what the page showed, the order
is refused and the new total is told.

## Orders

- Placed by a guest, by somebody signed in to SampConnect, or written down by the team.
- One order per `key`, however often it is sent. Stock is taken at once for all lines or none, and the
  coupon use is counted; cancelling gives both back once.
- Steps: new, confirmed, being prepared, on the way or ready to pick up, completed, or cancelled.
  Completed and cancelled are final. Invoice numbers follow each other and are given when an order is
  confirmed or paid.
- The customer's page `/shop/order/<token>` needs only its signed link: progress, invoice (print),
  paying, cancelling while new and unpaid, asking for a return for the days set in the settings.
- The customer is told about each step: in their chat with the business when they ordered signed in,
  else by email. When neither works, the order's history says so.
- **CRM:** a signed-in person is matched for sure; a typed email or phone is marked as a guess; somebody
  new becomes a lead with source Shop. Paid or completed makes a customer. Ordering is never a yes to
  offers.
- **Automation:** An order is placed, An order moves on, An order is paid.

## Payments

SampConnect holds and moves no money.

- By hand: the team records what it received; managers record refunds they gave.
- Online: the owner connects the business's **own** Razorpay or Stripe account in Settings →
  Integrations (`shop.razorpay`, `shop.stripe`, kept encrypted). The customer pays on that service's
  page. SampConnect always asks the service what was paid: after the customer returns, when its
  webhook calls, and every few minutes. A webhook only says "look now"; its signature is checked.
- Webhook address: `/api/v1/shop-payments/<razorpay|stripe>/<shop id>`, shown in the shop's settings.
  Events: `payment_link.paid`; `checkout.session.completed`, `checkout.session.async_payment_succeeded`.
- Unpaid online orders are cancelled after the hours set (48). The payment page is closed first and
  asked one last time. A payment that still arrives late is recorded, and the team is told to give it back.

Not built: refunds sent through Razorpay or Stripe, subscriptions, courier integrations.
