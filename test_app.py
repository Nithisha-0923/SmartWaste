import io
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
_tmp = tempfile.mkdtemp()
os.environ["DB_PATH"] = os.path.join(_tmp, "t.db")

import app as smartwaste  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def login(c, email, pw):
    r = c.post("/api/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.data
    return c


class Base(unittest.TestCase):
    def client(self, email=None, pw=None):
        c = smartwaste.app.test_client()
        if email:
            login(c, email, pw)
        return c

    def citizen(self):
        return self.client("citizen@smartwaste.local", "citizen123")

    def admin(self):
        return self.client("admin@smartwaste.local", "admin123")


class AuthAndReports(Base):
    def test_requires_login(self):
        self.assertEqual(self.client().get("/api/dashboard").status_code, 401)
        self.assertEqual(self.client().post("/api/reports", data={}).status_code, 401)

    def test_bad_login(self):
        r = self.client().post("/api/login", json={"email": "x@y.z", "password": "no"})
        self.assertEqual(r.status_code, 401)

    def test_register_and_report_flow_one_coupon(self):
        c = self.client()
        r = c.post("/api/register", json={"name": "Test User", "email": "t1@example.com", "password": "secret1"})
        self.assertEqual(r.status_code, 200)
        r = c.post("/api/reports", data={"type": "Overflowing bin", "lat": "17.4", "lng": "78.4",
                                         "description": "x", "photo": (io.BytesIO(PNG), "a.png")},
                   content_type="multipart/form-data")
        self.assertEqual(r.status_code, 201)
        rid = r.get_json()["id"]
        self.assertTrue(rid.startswith("SW-"))
        self.assertEqual(c.get("/api/coupons").get_json()["counts"]["available"], 0)
        a = self.admin()
        self.assertEqual(a.post(f"/api/admin/reports/{rid}/review", json={"action": "approve"}).status_code, 200)
        # second review must be refused and must not mint a second coupon
        self.assertEqual(a.post(f"/api/admin/reports/{rid}/review", json={"action": "approve"}).status_code, 409)
        self.assertEqual(c.get("/api/coupons").get_json()["counts"]["available"], 1)
        # public tracking hides coordinates
        t = self.client().get(f"/api/track/{rid}").get_json()["report"]
        self.assertEqual(t["status"], "approved")
        self.assertNotIn("lat", t)

    def test_reject_gives_no_coupon(self):
        c = self.client()
        c.post("/api/register", json={"name": "Rej User", "email": "t2@example.com", "password": "secret1"})
        rid = c.post("/api/reports", data={"type": "Other", "lat": "17.4", "lng": "78.4"},
                     content_type="multipart/form-data").get_json()["id"]
        self.admin().post(f"/api/admin/reports/{rid}/review", json={"action": "reject"})
        self.assertEqual(c.get("/api/coupons").get_json()["counts"]["available"], 0)

    def test_citizen_cannot_review(self):
        r = self.citizen().post("/api/admin/reports/SW-000000/review", json={"action": "approve"})
        self.assertEqual(r.status_code, 403)

    def test_rejects_non_image_upload(self):
        r = self.citizen().post("/api/reports", data={"type": "Other", "lat": "17.4", "lng": "78.4",
                                                      "photo": (io.BytesIO(b"<script>"), "a.png")},
                                content_type="multipart/form-data")
        self.assertEqual(r.status_code, 400)

    def test_dashboard_matches_seed(self):
        d = self.citizen().get("/api/dashboard").get_json()
        self.assertEqual(d["stats"]["complaints"], 12)
        self.assertEqual(d["stats"]["coupons"], 3)
        self.assertEqual(d["points"]["value"], 120)
        self.assertEqual(len(d["weekly"]), 4)
        self.assertTrue(d["activity"])


class Checkout(Base):
    def setUp(self):
        self.c = self.client()
        n = len(smartwaste.get_db.__module__)  # noqa: F841 (keep import used)
        self.email = f"buyer{os.urandom(3).hex()}@example.com"
        self.c.post("/api/register", json={"name": "Buyer", "email": self.email, "password": "secret1"})
        self.admin_c = self.admin()
        for _ in range(4):
            rid = self.c.post("/api/reports", data={"type": "Other", "lat": "17.4", "lng": "78.4"},
                              content_type="multipart/form-data").get_json()["id"]
            self.admin_c.post(f"/api/admin/reports/{rid}/review", json={"action": "approve"})

    def counts(self):
        return self.c.get("/api/coupons").get_json()["counts"]

    def product(self, name):
        ps = self.c.get("/api/products").get_json()["products"]
        return next(p for p in ps if p["name"] == name)

    def test_quote_and_ignore_client_prices(self):
        p = self.product("Groceries Combo")  # 299
        q = self.c.post("/api/checkout/quote", json={"items": [{"product_id": p["id"], "qty": 2, "price": 1}],
                                                     "coupons": 4}).get_json()["quote"]
        self.assertEqual(q["subtotal"], 598)
        self.assertEqual(q["discount"], 20)
        self.assertEqual(q["total"], 578)

    def test_hold_pay_and_reuse(self):
        p = self.product("Groceries Combo")
        r = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}], "coupons": 3})
        self.assertEqual(r.status_code, 201)
        oid = r.get_json()["order"]["id"]
        self.assertEqual(self.counts(), {"available": 1, "held": 3, "used": 0})
        pay = self.c.post(f"/api/orders/{oid}/pay", json={"outcome": "success"}).get_json()
        self.assertTrue(pay["ok"])
        self.assertEqual(pay["order"]["total"], 284)
        self.assertEqual(self.counts(), {"available": 1, "held": 0, "used": 3})
        self.assertEqual(self.c.post(f"/api/orders/{oid}/pay", json={}).status_code, 409)

    def test_failed_payment_restores(self):
        p = self.product("Groceries Combo")
        oid = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}],
                                                 "coupons": 4}).get_json()["order"]["id"]
        self.c.post(f"/api/orders/{oid}/pay", json={"outcome": "fail"})
        self.assertEqual(self.counts()["available"], 4)

    def test_cancel_restores(self):
        p = self.product("Groceries Combo")
        oid = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}],
                                                 "coupons": 2}).get_json()["order"]["id"]
        self.c.post(f"/api/orders/{oid}/cancel")
        self.assertEqual(self.counts()["available"], 4)

    def test_cannot_overuse(self):
        p = self.product("Groceries Combo")
        r = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}], "coupons": 9})
        self.assertEqual(r.status_code, 409)
        cheap = self.product("Spinach Bunch")  # 20 -> cap 2 coupons
        r = self.c.post("/api/checkout", json={"items": [{"product_id": cheap["id"], "qty": 1}], "coupons": 3})
        self.assertEqual(r.status_code, 400)

    def test_cannot_use_someone_elses_coupons(self):
        other = self.client("citizen@smartwaste.local", "citizen123")
        p = self.product("Groceries Combo")
        other.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}], "coupons": 3})
        self.assertEqual(self.counts()["held"], 0)

    def test_expiry_returns_coupons(self):
        p = self.product("Groceries Combo")
        oid = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}],
                                                 "coupons": 2}).get_json()["order"]["id"]
        db = smartwaste.sqlite3.connect(smartwaste.DB_PATH, isolation_level=None)
        db.execute("UPDATE orders SET created_at=? WHERE id=?", (smartwaste.ago(minutes=30), oid))
        db.close()
        self.assertEqual(self.counts()["available"], 4)
        self.assertEqual(self.c.post(f"/api/orders/{oid}/pay", json={}).status_code, 409)

    def test_sold_out_before_payment_restores(self):
        pa = self.admin_c  # noqa: F841
        partner = self.client("partner@smartwaste.local", "partner123")
        p = self.product("Cold-pressed Peanut Oil")  # store 5 -> not partner's; use partner's store 1 item
        p = self.product("Tea Powder 250 g")
        db = smartwaste.sqlite3.connect(smartwaste.DB_PATH, isolation_level=None)
        db.execute("UPDATE products SET stock=1 WHERE id=?", (p["id"],))
        oid = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}],
                                                 "coupons": 2}).get_json()["order"]["id"]
        db.execute("UPDATE products SET stock=0 WHERE id=?", (p["id"],))
        db.close()
        res = self.c.post(f"/api/orders/{oid}/pay", json={"outcome": "success"}).get_json()
        self.assertFalse(res["ok"])
        self.assertEqual(self.counts()["available"], 4)
        self.assertEqual(partner.get("/api/partner/overview").status_code, 200)

    def test_partner_completes_with_code(self):
        p = self.product("Tomatoes 1 kg")
        oid = self.c.post("/api/checkout", json={"items": [{"product_id": p["id"], "qty": 1}],
                                                 "coupons": 0}).get_json()["order"]["id"]
        code = self.c.post(f"/api/orders/{oid}/pay", json={}).get_json()["order"]["code"]
        partner = self.client("partner@smartwaste.local", "partner123")
        self.assertEqual(partner.post(f"/api/partner/orders/{oid}/complete", json={"code": "000000"}).status_code, 403)
        self.assertEqual(partner.post(f"/api/partner/orders/{oid}/complete", json={"code": code}).status_code, 200)

    def test_one_store_per_cart(self):
        a, b = self.product("Tomatoes 1 kg"), self.product("Stationery Kit")
        r = self.c.post("/api/checkout", json={"items": [{"product_id": a["id"], "qty": 1},
                                                         {"product_id": b["id"], "qty": 1}], "coupons": 0})
        self.assertEqual(r.status_code, 400)


if __name__ == "__main__":
    unittest.main()
