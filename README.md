# SmartWaste - Clean City. Green Tomorrow

AI-assisted waste management: identify waste, report problems with a photo and map pin, track complaints,
and earn a Rs 5 coupon for every verified complaint, spendable at partner stores.

## Run (Windows / Mac / Linux)
    pip install -r requirements.txt
    python app.py
Open http://localhost:5000 (phone on the same Wi-Fi: http://YOUR-LAPTOP-IP:5000).
Internet is needed for map tiles, the Poppins font and the AI model (MobileNet loads on first use).

## Demo logins (also one-click buttons on the login page)
| Role | Email | Password |
|---|---|---|
| Citizen (Nithisha) | citizen@smartwaste.local | citizen123 |
| Partner store owner | partner@smartwaste.local | partner123 |
| Municipal admin | admin@smartwaste.local | admin123 |

The first start creates smartwaste.db with demo data (about 120 reports, 5 stores, 27 products).
Delete that file to reset everything.

## 3-minute demo script
1. Log in as Citizen: dashboard with points, coupons, weekly chart and activity.
2. Report Waste: upload a photo to Identify, drop a pin, submit. You get an ID like SW-AB12CD.
3. Log in as Admin: Admin Review, Approve. Exactly one Rs 5 coupon is created for that citizen.
4. Citizen: Shop & Redeem, add items, use coupons, Pay (or "Simulate failure" to show coupons returned).
5. Partner: enter the customer's pickup code to hand over the order.

## Rules enforced on the server
- One coupon per approved complaint (database UNIQUE on report). Reject, duplicate and invalid give no coupon.
- Prices and discounts are recalculated on the server; coupons cover at most 50% of an order.
- Coupons are held at checkout, used only after payment succeeds, and returned on failure, cancel,
  sold-out items, or after 15 minutes.

## Files
app.py (API + database), templates/index.html, static/style.css, static/app.js, static/art.js (illustrations),
static/waste-data.js (bin rules), static/vendor/leaflet (map library), tests/test_app.py.
Run tests: python -m unittest tests.test_app

## Notes
Payment is a demo gateway (no real money). Change the demo passwords before real use.
Optional environment variables: SECRET_KEY, PORT. Waste kg is an estimate (0.65 kg per verified complaint).
