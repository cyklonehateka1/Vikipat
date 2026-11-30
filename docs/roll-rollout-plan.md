# Roll system: how it works and the plan to start using it

## How a banner job works (customer walks in)

1. Staff open Orders and start a counter order. Name and phone first.
2. Pick Large-format print, pick the material (for example Flexy), type width and height.
3. The price appears by itself.
   - The system uses the narrowest roll the width fits.
   - It charges the size typed in: width x height ÷ 144 x the rate for the material, rounded to the nearest cedi. The roll width only decides which roll is cut.
   - 5.01 ft moves up to the next roll.
   - Wider than the widest roll: staff see "Width is more than the widest roll".
   - The customer only sees the price, never roll sizes.
4. Staff record the payment, then release the order to production.
5. The job moves: design, review, convert, print, finishing, delivery.
6. At convert, the metres are taken from the roll of that width with the least left that still fits.
   - If no roll fits, nothing is taken. The job note says which roll to use.
7. In Materials the roll gets thinner. Red at 10% or less.

## Plan

### Step 1: You (5 minutes)
- [ ] `git push origin main` from the vikipat folder.

### Step 2: Put real stock in (today)
Materials, Add material, Roll kind. For each roll material you really have:
- [ ] Print service
- [ ] Roll width
- [ ] How many rolls
- [ ] Metres on each roll (50 m, or 30 m for PVC, Photopaper, Flag, some Blue back)
- [ ] Low stock level (default idea: 20 m)

Used rolls: add them, then press Count on each and type the metres really left.

### Step 3: One real test (same day)
- [ ] Make a test banner order, for example 5 x 10 ft Flexy.
- [ ] Check the price matches what you expect.
- [ ] Move the job to convert.
- [ ] Check the right roll got thinner in Materials.
- [ ] Cancel the test order if it was only a test.

### Step 4: Staff (this week)
- [ ] Show staff videos 17, 18 and 19 (journeys folder).
- [ ] Decide who presses Receive rolls (new delivery) and who presses Count.
- [ ] Decide how often to count (suggestion: once a week).

### Step 5: Loose ends (later, only if needed)
- Flag and Cutting Only have no roll widths yet. Add them in Pricing studio if they come in rolls.
- Blue back is sometimes 30 m. Set the roll length per delivery when receiving.
- Receive rolls and Count only work online.
- Whole-line stock adjust is turned off for roll materials. Count roll by roll.
- The old extra-length setting was removed.
- Rolls are a flat drawing. A rotatable 3D version is possible but not needed.

## Questions for you
1. Which materials come in rolls that are not listed yet (Flag, Cutting Only)?
2. Who counts the rolls, and how often?
3. Do you want a low-stock alert by email when a roll is nearly finished?
