# Secretarial services plan

Source: the Vikipat Annex price list (Downloads, "VIKIPAT MEDIA SOLUTIONS PRICE LIST (2).docx").

## Goal

Secretarial orders are sold from a fixed catalogue. Staff choose a service and a quantity. They never type a price, so nobody can under-charge and pocket the difference. The "Other job" free-price line stays for other work only.

## Decisions

1. **Fixed catalogue, no free price.** Each service has a set price. The Secretarial order line has no price box.
2. **Two price columns: light and generator.** The list charges more when the shop runs on a generator. A shop-wide "power source" setting says which column applies. The manager or admin flips it when the power changes, and the change is logged. Staff do not choose it per order. The price used is saved on the order line, so a later change never alters old orders.
3. **Prices change in one place.** The admin Pricing screen gets a Secretarial tab, like the DTF prices. Every change is audited with who and when. Services can be switched off but not deleted.
4. **Totals are exact to the pesewa.** Most of these prices are GH¢1.50, GH¢2.50 and so on, so the whole-cedi rounding used for large format does not apply here (DTF already works this way).
5. **Order flow is unchanged.** Intake, in progress, deliver. Secretarial jobs record no materials, because paper and toner are not tracked.
6. **Staff only.** Secretarial lines cannot be ordered online, as today.
7. **70% deposit.** The list says work left behind needs 70% up front and 30% on collection. Walk-up copying is paid in full on the spot. The deposit rule needs the order to accept two payments and to block moving to "in progress" until 70% is in. Check how payments work before building it (see step 6).

## What the seed holds

A new table `secretarial_services` (migration 1720000042000) with 75 services in these groups: black and white photocopy, black and white printing, typing and printing, on internet service, colour printing, colour photocopy, lamination, binding A4 (14 thicknesses) and binding A3 (15 thicknesses). Prices are in pesewas. Lamination and binding have one price, so they have no generator price.

Entries needing the owner's answer:

| Entry | Problem | Seeded as |
|---|---|---|
| Printing A4 front and back (B&W) | Light 3.00, generator 2.50. Generator is normally dearer. | As printed, flagged |
| Full colour A3 picture with document | 7.00 / 8.00, cheaper than the A4 version at 8.00 / 10.00. | As printed, flagged |
| Scanning and emailing | Gives 4.00 / 5.00 / 6.00 without saying what decides it. | Three entries, switched off |

## Build steps

1. Done: table, seed and tests.
2. Service and endpoints: list the catalogue, save price changes (audited, versioned), save the power source.
3. Order creation: a `secretarial` line carries a service code and quantity. The server looks up the price for the current power source and rejects any price sent by the client. Remove the free price path for this kind.
4. Order form: replace the secretarial price box with a category and service picker plus quantity, showing the price and line total. It must also work offline, so the catalogue and power source are cached like the DTF prices.
5. Pricing screen: Secretarial tab, grouped by category, with light and generator columns and an on/off switch.
6. Deposit: if orders can already take part payments, add the 70% gate. If not, that is its own piece of work.
7. Reports: sales by secretarial service and by power source, so the owner can compare counts against cash.

## Open questions

- Who may change the power source: manager and admin only?
- Should a discount ever be allowed on secretarial work? Suggestion: no. If yes, admin approval only.
- What decides the three "scanning and emailing" prices?
