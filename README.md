# ShopPOS (Supabase version) - starter

Phase 1: login, shop setup, products (SKU and barcode generators), receiving stock with batches and expiry,
selling with a barcode scanner (first-expiry-first-out), expiring-soon list and expired write-off.

## Run it
1. Create a Supabase project and run `shoppos_supabase_schema.sql` in the SQL Editor.
2. Copy `.env.example` to `.env` and fill in your project URL and anon key (Project Settings > API).
3. `npm install` then `npm run dev` and open the address it prints (use Chrome or Edge).
4. Click "Create owner account", sign in, then fill in "Set up your shop".
   (If sign-up says to confirm your email, either confirm it or switch confirmation off in Authentication > Providers > Email.)
5. Deploy later with `npm run build` to any static host (Netlify, Vercel, Cloudflare Pages).

## Scanner
USB and Bluetooth scanners that act like a keyboard work anywhere on the Sell screen. Scan a product's barcode or SKU.

## Also included
Offline selling (sales save on the device and sync, with a banner showing what is waiting), sales history with voids,
customer debts with payments and WhatsApp reminders, dashboard, receipt printing (browser print, 80mm paper),
barcode label printing (set the label size in the printer driver), and `.github/workflows/ops.yml` for the nightly
backup and daily keep-alive (add the three secrets listed at the top of that file; store the repo as private).

## Staff and customer display
Owner > Staff creates logins, sets roles and branches, and deactivates people. This needs the small server function once:
`npx supabase login`, `npx supabase link --project-ref YOUR-REF`, `npx supabase functions deploy create-staff`.
Sell > Customer display opens a second window: drag it to the customer-facing screen and press F11. It follows the cart live.

## Phase 2 (run `shoppos_phase2.sql` after the main schema)
Purchase orders (partial deliveries, batch and expiry on receipt), transfers between branches (earliest expiry first, in transit
until the other branch receives), stocktake by scanning (review differences, then apply), and direct printing over Web Serial:
ESC/POS receipts with cash-drawer kick, TSPL labels. Direct printing works only for printers that appear as a COM port; for others use
the browser Print buttons. It is untested on real printers: test yours first.

## Not built yet
Payment-terminal integration, ZPL labels, purchase-order printing, reports beyond the dashboard.

## Phase 3 (run `shoppos_phase3_approvals.sql` after phase 2)
Admin approval for discounts and voids. Owner and managers set their own PIN on the Approvals screen. A cashier who wants a discount
(Sell > Get approval) or a void (Sales history > Request void) either types an admin PIN on the spot or sends the request to an admin,
who approves or rejects it on the Approvals screen. Each approval covers one sale and one exact amount, works once, and expires after
30 minutes. The server checks it, so the app cannot skip it. Managers and owners can still discount and void directly (discounts are audited).

## Phase 4 (run `shoppos_phase4_terminal_and_sync.sql` after phase 3)
Card terminal payments through Paystack Terminal (the `terminal-pay` function, see START_HERE.md), and live product sync: product changes
reach every signed-in device straight away. The sale function accepts a card-terminal payment only when the server has confirmed it for
that exact sale and amount.
