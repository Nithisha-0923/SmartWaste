"""SmartWaste - AI-assisted waste management with a rewards marketplace.

Run:  python app.py   ->  http://localhost:5000
"""
import os
import re
import random
import secrets
import sqlite3
import datetime as dt
from contextlib import contextmanager
from functools import wraps

from flask import Flask, g, jsonify, request, session, render_template, send_from_directory
from werkzeug.security import generate_password_hash, check_password_hash

BASE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DB_PATH", os.path.join(BASE, "smartwaste.db"))
UPLOAD_DIR = os.path.join(BASE, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

COUPON_VALUE = 5            # rupees per approved complaint
MAX_DISCOUNT_PCT = 50       # coupons may cover at most this % of an order
HOLD_MINUTES = 15           # unpaid orders release their coupons after this
POINTS_PER_REPORT = 10
KG_PER_VERIFIED = 0.65      # rough estimate of waste handled per verified complaint
CHAMPION_POINTS = 200
REPORT_TYPES = [
    "Overflowing bin", "Roadside dumping", "Missed collection",
    "Mixed / unsegregated waste", "Burning of waste", "Other",
]
GOOD = ("approved", "in_progress", "resolved")
DEFAULT_CENTER = (17.385, 78.4867)  # Hyderabad

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_HTTPONLY"] = True


def _secret():
    path = os.path.join(BASE, ".secret_key")
    if os.environ.get("SECRET_KEY"):
        return os.environ["SECRET_KEY"]
    if not os.path.exists(path):
        with open(path, "w") as f:
            f.write(secrets.token_hex(32))
    with open(path) as f:
        return f.read().strip()


app.secret_key = _secret()


# ----------------------------------------------------------------- helpers
class ApiError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.msg, self.code = msg, code


@app.errorhandler(ApiError)
def _api_error(e):
    return jsonify(error=e.msg), e.code


@app.errorhandler(413)
def _too_big(_):
    return jsonify(error="Photo is too large (max 5 MB)."), 413


@app.errorhandler(404)
def _nf(e):
    if request.path.startswith("/api/"):
        return jsonify(error="Not found."), 404
    return e


def utcnow():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


def fmt(t):
    return t.strftime("%Y-%m-%d %H:%M:%S")


def now():
    return fmt(utcnow())


def ago(**kw):
    return fmt(utcnow() - dt.timedelta(**kw))


def iso(s):
    return s.replace(" ", "T") + "Z" if s else None


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


@app.teardown_appcontext
def _close(_):
    db = g.pop("db", None)
    if db:
        db.close()


@contextmanager
def tx(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  pw TEXT NOT NULL, role TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, type TEXT, description TEXT,
  lat REAL, lng REAL, address TEXT, photo TEXT,
  status TEXT NOT NULL DEFAULT 'submitted', note TEXT,
  created_at TEXT, reviewed_at TEXT, resolved_at TEXT);
CREATE TABLE IF NOT EXISTS coupons(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, report_id TEXT UNIQUE NOT NULL,
  value INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'available',
  order_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS stores(
  id INTEGER PRIMARY KEY, owner_id INTEGER, name TEXT, category TEXT,
  tagline TEXT, emoji TEXT, color TEXT);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY, store_id INTEGER NOT NULL, name TEXT, category TEXT,
  price INTEGER, emoji TEXT, stock INTEGER, featured INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, user_id INTEGER, store_id INTEGER, status TEXT,
  subtotal INTEGER, discount INTEGER, total INTEGER, coupons_used INTEGER,
  code TEXT, created_at TEXT, paid_at TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER,
  name TEXT, price INTEGER, qty INTEGER);
CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id);
CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
CREATE INDEX IF NOT EXISTS idx_coupons_user ON coupons(user_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
"""

STORES = [
    ("GreenBasket Grocers", "Groceries", "Daily groceries & staples", "🛒", "#2e7d32"),
    ("FreshMart Veggies", "Fruits & Vegetables", "Farm-fresh produce", "🥬", "#43a047"),
    ("Eco Stationery Hub", "Stationery", "Recycled paper & school supplies", "✏️", "#1e88e5"),
    ("HomeCare Essentials", "Household", "Eco-friendly cleaning & home care", "🧴", "#00897b"),
    ("Organic Roots", "Groceries", "Organic staples & healthy snacks", "🌾", "#f9a825"),
]
# store index, name, category, price, emoji, stock, featured
PRODUCTS = [
    (0, "Groceries Combo", "Groceries", 299, "🧺", 40, 1),
    (0, "Basmati Rice 1 kg", "Groceries", 95, "🍚", 60, 0),
    (0, "Toor Dal 1 kg", "Groceries", 140, "🫘", 50, 0),
    (0, "Sunflower Oil 1 L", "Groceries", 155, "🌻", 45, 0),
    (0, "Tea Powder 250 g", "Groceries", 120, "🍵", 70, 0),
    (0, "Whole Wheat Atta 5 kg", "Groceries", 245, "🌾", 35, 0),
    (1, "Fresh Vegetables Pack", "Fruits & Vegetables", 45, "🥦", 80, 1),
    (1, "Tomatoes 1 kg", "Fruits & Vegetables", 30, "🍅", 90, 0),
    (1, "Onions 1 kg", "Fruits & Vegetables", 35, "🧅", 90, 0),
    (1, "Bananas (dozen)", "Fruits & Vegetables", 60, "🍌", 60, 0),
    (1, "Apples 1 kg", "Fruits & Vegetables", 150, "🍎", 40, 0),
    (1, "Spinach Bunch", "Fruits & Vegetables", 20, "🥬", 70, 0),
    (2, "Stationery Kit", "Stationery", 199, "✏️", 50, 1),
    (2, "Recycled Notebooks (5)", "Stationery", 150, "📓", 60, 0),
    (2, "Gel Pens (10)", "Stationery", 80, "🖊️", 100, 0),
    (2, "Sketch Pens Set", "Stationery", 120, "🖍️", 45, 0),
    (2, "Recycled A4 Paper", "Stationery", 280, "📄", 30, 0),
    (3, "Eco Dishwash Liquid 1 L", "Household", 130, "🧴", 55, 0),
    (3, "Compostable Garbage Bags", "Household", 90, "🗑️", 80, 1),
    (3, "Bamboo Brush Set", "Household", 99, "🪥", 60, 0),
    (3, "Floor Cleaner 1 L", "Household", 160, "🧽", 40, 0),
    (3, "Cotton Cloth Bags (3)", "Household", 75, "👜", 90, 0),
    (4, "Organic Honey 250 g", "Groceries", 220, "🍯", 35, 0),
    (4, "Millet Cookies", "Groceries", 90, "🍪", 70, 0),
    (4, "Cold-pressed Peanut Oil", "Groceries", 260, "🥜", 25, 0),
    (4, "Jaggery Powder 500 g", "Groceries", 85, "🍬", 55, 0),
    (4, "Mixed Nuts 200 g", "Groceries", 240, "🌰", 30, 0),
]
CATEGORIES = ["Groceries", "Fruits & Vegetables", "Stationery", "Household"]


def init_db():
    db = sqlite3.connect(DB_PATH, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    if db.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
        seed(db)
    db.close()


def _uid(db, name, email, pw, role, created):
    cur = db.execute(
        "INSERT INTO users(name,email,pw,role,created_at) VALUES(?,?,?,?,?)",
        (name, email, generate_password_hash(pw), role, created))
    return cur.lastrowid


def seed(db):
    """Demo data so the dashboard looks alive on first run."""
    rnd = random.Random(7)
    t0 = fmt(utcnow() - dt.timedelta(days=40))
    admin = _uid(db, "Municipal Admin", "admin@smartwaste.local", "admin123", "admin", t0)
    partner = _uid(db, "Sunita Rao", "partner@smartwaste.local", "partner123", "partner", t0)
    citizen = _uid(db, "Nithisha", "citizen@smartwaste.local", "citizen123", "citizen", t0)
    crowd = [_uid(db, n, f"{n.lower()}@example.local", secrets.token_hex(8), "citizen", t0)
             for n in ("Ravi", "Anita", "Imran", "Priya", "Kiran")]

    store_ids = []
    for i, (name, cat, tag, emoji, color) in enumerate(STORES):
        owner = partner if i < 2 else None
        cur = db.execute(
            "INSERT INTO stores(owner_id,name,category,tagline,emoji,color) VALUES(?,?,?,?,?,?)",
            (owner, name, cat, tag, emoji, color))
        store_ids.append(cur.lastrowid)
    for si, name, cat, price, emoji, stock, feat in PRODUCTS:
        db.execute(
            "INSERT INTO products(store_id,name,category,price,emoji,stock,featured) VALUES(?,?,?,?,?,?,?)",
            (store_ids[si], name, cat, price, emoji, stock, feat))

    areas = ["Madhapur", "Gachibowli", "Kondapur", "Ameerpet", "Banjara Hills", "Kukatpally",
             "Begumpet", "Miyapur", "Secunderabad", "Jubilee Hills", "Hitech City", "Uppal"]
    descs = {
        "Overflowing bin": "Community bin has been overflowing for days.",
        "Roadside dumping": "Garbage dumped on the roadside near the junction.",
        "Missed collection": "Door-to-door collection did not come this week.",
        "Mixed / unsegregated waste": "Wet and dry waste dumped together.",
        "Burning of waste": "Someone is burning waste in the open.",
        "Other": "Waste problem near the public park.",
    }

    def add_report(uid, hours_ago, typ, status, area=None, rid=None):
        area = area or rnd.choice(areas)
        created = utcnow() - dt.timedelta(hours=hours_ago)
        rid = rid or "SW-" + "".join(rnd.choice("0123456789ABCDEF") for _ in range(6))
        lat = DEFAULT_CENTER[0] + rnd.uniform(-0.07, 0.07)
        lng = DEFAULT_CENTER[1] + rnd.uniform(-0.07, 0.07)
        reviewed = resolved = None
        if status != "submitted":
            reviewed = fmt(created + dt.timedelta(hours=rnd.randint(2, 20)))
        if status == "resolved":
            resolved = fmt(created + dt.timedelta(hours=rnd.randint(24, 60)))
        db.execute(
            "INSERT INTO reports(id,user_id,type,description,lat,lng,address,status,created_at,reviewed_at,resolved_at)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            (rid, uid, typ, descs[typ], lat, lng, f"{area}, Hyderabad", status,
             fmt(created), reviewed, resolved))
        return rid

    # city-wide history: ~108 reports over the last 4 weeks
    buckets = [22, 27, 31, 28]
    for i, n in enumerate(buckets):
        for _ in range(n):
            hrs = rnd.uniform(0, 168) + 168 * (3 - i) + 1
            st = rnd.choices(["resolved", "approved", "in_progress", "rejected", "submitted"],
                             [38, 14, 10, 8, 30])[0]
            if hrs < 48:
                st = "submitted" if rnd.random() < 0.8 else st
            rid = add_report(rnd.choice(crowd), hrs, rnd.choice(REPORT_TYPES), st)
            if st in GOOD:
                db.execute("INSERT INTO coupons(user_id,report_id,value,status,created_at) "
                           "SELECT user_id,id,?,'available',reviewed_at FROM reports WHERE id=?",
                           (COUPON_VALUE, rid))

    # the demo citizen's 12 complaints
    mine = [
        (5, "Overflowing bin", "Madhapur Main Road", "submitted"),
        (50, "Roadside dumping", "Gachibowli Junction", "approved"),
        (60, "Missed collection", "Kondapur", "resolved"),
        (190, "Mixed / unsegregated waste", "Ameerpet Metro Station", "resolved"),
        (260, "Overflowing bin", "Banjara Hills Road No. 12", "resolved"),
        (330, "Roadside dumping", "Kukatpally Housing Board", "approved"),
        (400, "Burning of waste", "Begumpet Airport Road", "in_progress"),
        (470, "Missed collection", "Miyapur", "resolved"),
        (540, "Overflowing bin", "Hitech City", "approved"),
        (610, "Roadside dumping", "Secunderabad Station Road", "rejected"),
        (650, "Other", "Jubilee Hills Park", "rejected"),
        (690, "Mixed / unsegregated waste", "Uppal", "submitted"),
    ]
    mine_ids = []
    for hrs, typ, area, st in mine:
        mine_ids.append((add_report(citizen, hrs, typ, st, area), st))
    # make the latest approval / resolution look fresh on the dashboard
    db.execute("UPDATE reports SET reviewed_at=? WHERE id=?", (ago(hours=3), mine_ids[1][0]))
    db.execute("UPDATE reports SET reviewed_at=?, resolved_at=? WHERE id=?",
               (ago(hours=30), ago(hours=2), mine_ids[2][0]))
    for rid, st in mine_ids:
        if st in GOOD:
            db.execute("INSERT INTO coupons(user_id,report_id,value,status,created_at) "
                       "SELECT user_id,id,?,'available',reviewed_at FROM reports WHERE id=?",
                       (COUPON_VALUE, rid))

    # one past purchase that used 5 coupons
    s1 = store_ids[0]
    rice = db.execute("SELECT * FROM products WHERE name LIKE 'Basmati%'").fetchone()
    tea = db.execute("SELECT * FROM products WHERE name LIKE 'Tea Powder%'").fetchone()
    sub = rice["price"] + tea["price"]
    cur = db.execute(
        "INSERT INTO orders(user_id,store_id,status,subtotal,discount,total,coupons_used,code,created_at,paid_at)"
        " VALUES(?,?,?,?,?,?,?,?,?,?)",
        (citizen, s1, "completed", sub, 25, sub - 25, 5, "482910", ago(hours=26), ago(hours=26)))
    oid = cur.lastrowid
    for p in (rice, tea):
        db.execute("INSERT INTO order_items(order_id,product_id,name,price,qty) VALUES(?,?,?,?,1)",
                   (oid, p["id"], p["name"], p["price"]))
    ids = [r[0] for r in db.execute(
        "SELECT id FROM coupons WHERE user_id=? ORDER BY id LIMIT 5", (citizen,))]
    db.executemany("UPDATE coupons SET status='used', order_id=? WHERE id=?", [(oid, i) for i in ids])


# -------------------------------------------------------------------- auth
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def me():
    uid = session.get("uid")
    if not uid:
        return None
    return get_db().execute("SELECT id,name,email,role FROM users WHERE id=?", (uid,)).fetchone()


def need(*roles):
    def deco(f):
        @wraps(f)
        def wrapper(*a, **k):
            u = me()
            if not u:
                raise ApiError("Please log in.", 401)
            if roles and u["role"] not in roles:
                raise ApiError("You don't have access to this.", 403)
            return f(u, *a, **k)
        return wrapper
    return deco


def user_json(u):
    return {"id": u["id"], "name": u["name"], "email": u["email"], "role": u["role"]}


@app.post("/api/register")
def register():
    d = request.get_json(silent=True) or {}
    name = (d.get("name") or "").strip()
    email = (d.get("email") or "").strip().lower()
    pw = d.get("password") or ""
    role = d.get("role") if d.get("role") in ("citizen", "partner") else "citizen"
    if not 2 <= len(name) <= 60:
        raise ApiError("Please enter your name (2-60 characters).")
    if not EMAIL_RE.match(email):
        raise ApiError("Please enter a valid email.")
    if len(pw) < 6:
        raise ApiError("Password must be at least 6 characters.")
    db = get_db()
    try:
        uid = _uid(db, name, email, pw, role, now())
    except sqlite3.IntegrityError:
        raise ApiError("That email is already registered.", 409)
    if role == "partner":
        db.execute("INSERT INTO stores(owner_id,name,category,tagline,emoji,color) VALUES(?,?,?,?,?,?)",
                   (uid, f"{name}'s Store", "Groceries", "New partner store", "🏪", "#2e7d32"))
    session.clear()
    session["uid"] = uid
    return jsonify(user=user_json(me()))


@app.post("/api/login")
def login():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    row = get_db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not row or not check_password_hash(row["pw"], d.get("password") or ""):
        raise ApiError("Wrong email or password.", 401)
    session.clear()
    session["uid"] = row["id"]
    return jsonify(user=user_json(row))


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/me")
def whoami():
    u = me()
    return jsonify(user=user_json(u) if u else None)


# ----------------------------------------------------------------- reports
def sniff(b):
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    if b[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    return None


def report_json(r, reporter=None):
    d = {
        "id": r["id"], "type": r["type"], "description": r["description"],
        "lat": r["lat"], "lng": r["lng"], "address": r["address"],
        "photo": f"/uploads/{r['photo']}" if r["photo"] else None,
        "status": r["status"], "note": r["note"],
        "created_at": iso(r["created_at"]), "reviewed_at": iso(r["reviewed_at"]),
        "resolved_at": iso(r["resolved_at"]),
    }
    if reporter is not None:
        d["reporter"] = reporter
    return d


@app.get("/uploads/<path:name>")
def uploads(name):
    return send_from_directory(UPLOAD_DIR, name)


@app.after_request
def _headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/api/reports")
@need()
def create_report(u):
    f = request.form
    typ = f.get("type", "")
    if typ not in REPORT_TYPES:
        raise ApiError("Please choose an issue type.")
    try:
        lat, lng = float(f.get("lat", "")), float(f.get("lng", ""))
    except ValueError:
        raise ApiError("Please drop a pin on the map or use your location.")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ApiError("That location doesn't look right.")
    desc = (f.get("description") or "").strip()[:500]
    address = (f.get("address") or "").strip()[:200]
    photo_name = None
    file = request.files.get("photo")
    if file and file.filename:
        data = file.read()
        ext = sniff(data)
        if not ext:
            raise ApiError("Photo must be a JPG, PNG, WebP or GIF image.")
        photo_name = f"{secrets.token_hex(10)}.{ext}"
        with open(os.path.join(UPLOAD_DIR, photo_name), "wb") as out:
            out.write(data)
    db = get_db()
    rid = "SW-" + secrets.token_hex(3).upper()
    db.execute(
        "INSERT INTO reports(id,user_id,type,description,lat,lng,address,photo,status,created_at)"
        " VALUES(?,?,?,?,?,?,?,?,'submitted',?)",
        (rid, u["id"], typ, desc, lat, lng, address, photo_name, now()))
    return jsonify(id=rid, points=POINTS_PER_REPORT), 201


@app.get("/api/my/reports")
@need()
def my_reports(u):
    rows = get_db().execute(
        "SELECT * FROM reports WHERE user_id=? ORDER BY created_at DESC LIMIT 200", (u["id"],)).fetchall()
    return jsonify(reports=[report_json(r) for r in rows])


@app.get("/api/track/<rid>")
def track(rid):
    r = get_db().execute("SELECT * FROM reports WHERE id=?", (rid.strip().upper(),)).fetchone()
    if not r:
        raise ApiError("No complaint found with that ID.", 404)
    d = report_json(r)
    d.pop("lat"), d.pop("lng")
    return jsonify(report=d)


@app.post("/api/admin/reports/<rid>/review")
@need("admin")
def review(u, rid):
    d = request.get_json(silent=True) or {}
    action = d.get("action")
    note = (d.get("note") or "").strip()[:200] or None
    db = get_db()
    with tx(db):
        r = db.execute("SELECT * FROM reports WHERE id=?", (rid,)).fetchone()
        if not r:
            raise ApiError("Complaint not found.", 404)
        st = r["status"]
        if action in ("approve", "reject", "duplicate", "invalid"):
            if st != "submitted":
                raise ApiError("This complaint has already been reviewed.", 409)
            new = {"approve": "approved", "reject": "rejected",
                   "duplicate": "duplicate", "invalid": "invalid"}[action]
            db.execute("UPDATE reports SET status=?, note=?, reviewed_at=? WHERE id=?",
                       (new, note, now(), rid))
            if action == "approve":
                db.execute("INSERT INTO coupons(user_id,report_id,value,status,created_at) VALUES(?,?,?,?,?)",
                           (r["user_id"], rid, COUPON_VALUE, "available", now()))
        elif action == "start":
            if st != "approved":
                raise ApiError("Only approved complaints can be started.", 409)
            db.execute("UPDATE reports SET status='in_progress', note=COALESCE(?,note) WHERE id=?", (note, rid))
        elif action == "resolve":
            if st not in ("approved", "in_progress"):
                raise ApiError("Only approved complaints can be resolved.", 409)
            db.execute("UPDATE reports SET status='resolved', resolved_at=?, note=COALESCE(?,note) WHERE id=?",
                       (now(), note, rid))
        else:
            raise ApiError("Unknown action.")
        r = db.execute("SELECT * FROM reports WHERE id=?", (rid,)).fetchone()
    return jsonify(report=report_json(r))


@app.get("/api/admin/reports")
@need("admin")
def admin_reports(u):
    status = request.args.get("status")
    q = ("SELECT r.*, u.name AS reporter FROM reports r JOIN users u ON u.id=r.user_id")
    args = []
    if status:
        q += " WHERE r.status=?"
        args.append(status)
    q += " ORDER BY r.created_at DESC LIMIT 100"
    rows = get_db().execute(q, args).fetchall()
    return jsonify(reports=[report_json(r, r["reporter"]) for r in rows])


@app.get("/api/admin/summary")
@need("admin")
def admin_summary(u):
    db = get_db()
    by = {r["status"]: r["n"] for r in db.execute("SELECT status, COUNT(*) n FROM reports GROUP BY status")}
    c = db.execute("SELECT COUNT(*) n, SUM(status='used') used, SUM(status='available') av FROM coupons").fetchone()
    o = db.execute("SELECT COUNT(*) n FROM orders WHERE status IN ('paid','completed')").fetchone()["n"]
    return jsonify(by_status=by, coupons_issued=c["n"], coupons_used=c["used"] or 0,
                   coupons_available=c["av"] or 0, redeemed_value=(c["used"] or 0) * COUPON_VALUE, orders=o)


# ------------------------------------------------------------- stores/shop
def product_json(p):
    return {"id": p["id"], "name": p["name"], "category": p["category"], "price": p["price"],
            "emoji": p["emoji"], "stock": p["stock"], "store_id": p["store_id"],
            "store_name": p["store_name"], "featured": bool(p["featured"])}


PRODUCT_SQL = ("SELECT p.*, s.name AS store_name FROM products p "
               "JOIN stores s ON s.id=p.store_id")


@app.get("/api/stores")
def stores():
    rows = get_db().execute(
        "SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.store_id=s.id) AS products,"
        " (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id AND o.status IN ('paid','completed')) AS orders"
        " FROM stores s ORDER BY orders DESC, s.id").fetchall()
    return jsonify(stores=[dict(r) for r in rows], categories=CATEGORIES)


@app.get("/api/products")
def products():
    q, args, where = PRODUCT_SQL, [], []
    if request.args.get("category"):
        where.append("p.category=?")
        args.append(request.args["category"])
    if request.args.get("store_id"):
        where.append("p.store_id=?")
        args.append(request.args["store_id"])
    if request.args.get("q"):
        where.append("(p.name LIKE ? OR s.name LIKE ?)")
        args += [f"%{request.args['q']}%"] * 2
    if where:
        q += " WHERE " + " AND ".join(where)
    q += " ORDER BY p.featured DESC, p.name LIMIT 200"
    return jsonify(products=[product_json(p) for p in get_db().execute(q, args)])


# ---------------------------------------------------------------- checkout
def release(db, oid, status, note=None):
    db.execute("UPDATE coupons SET status='available', order_id=NULL WHERE order_id=? AND status='held'", (oid,))
    db.execute("UPDATE orders SET status=?, note=? WHERE id=?", (status, note, oid))


def expire_pending(db):
    ids = [r[0] for r in db.execute("SELECT id FROM orders WHERE status='pending' AND created_at<?",
                                    (ago(minutes=HOLD_MINUTES),))]
    if not ids:
        return
    with tx(db):
        for oid in ids:
            if db.execute("SELECT status FROM orders WHERE id=?", (oid,)).fetchone()["status"] == "pending":
                release(db, oid, "expired", "Payment window ended; coupons returned.")


def available_coupons(db, uid):
    return db.execute("SELECT COUNT(*) FROM coupons WHERE user_id=? AND status='available'", (uid,)).fetchone()[0]


def price_cart(db, items, want, strict):
    if not isinstance(items, list) or not items:
        raise ApiError("Your cart is empty.")
    merged = {}
    for it in items:
        try:
            pid, qty = int(it.get("product_id")), int(it.get("qty"))
        except (TypeError, ValueError, AttributeError):
            raise ApiError("Bad cart item.")
        if not 1 <= qty <= 20:
            raise ApiError("Quantity must be between 1 and 20.")
        merged[pid] = min(20, merged.get(pid, 0) + qty)
    lines, store_id = [], None
    for pid, qty in merged.items():
        p = db.execute(PRODUCT_SQL + " WHERE p.id=?", (pid,)).fetchone()
        if not p:
            raise ApiError("A product in your cart no longer exists.")
        if store_id is not None and p["store_id"] != store_id:
            raise ApiError("A cart can only contain items from one store.")
        store_id = p["store_id"]
        if p["stock"] < qty:
            raise ApiError(f"Only {p['stock']} left of {p['name']}." if p["stock"] else f"{p['name']} is sold out.", 409)
        lines.append({"product_id": pid, "name": p["name"], "emoji": p["emoji"],
                      "price": p["price"], "qty": qty, "store_name": p["store_name"]})
    subtotal = sum(l["price"] * l["qty"] for l in lines)
    cap = (subtotal * MAX_DISCOUNT_PCT // 100) // COUPON_VALUE
    try:
        want = int(want or 0)
    except (TypeError, ValueError):
        raise ApiError("Coupon count must be a number.")
    if want < 0:
        raise ApiError("Coupon count can't be negative.")
    if want > cap:
        if strict:
            raise ApiError(f"You can use at most {cap} coupons on this order.")
        want = cap
    return {"store_id": store_id, "lines": lines, "subtotal": subtotal, "max_coupons": cap, "coupons": want,
            "discount": want * COUPON_VALUE, "total": subtotal - want * COUPON_VALUE}


def order_json(db, o, show_code=False):
    items = [dict(r) for r in db.execute("SELECT name,price,qty FROM order_items WHERE order_id=?", (o["id"],))]
    s = db.execute("SELECT name,emoji FROM stores WHERE id=?", (o["store_id"],)).fetchone()
    d = {"id": o["id"], "status": o["status"], "subtotal": o["subtotal"], "discount": o["discount"],
         "total": o["total"], "coupons_used": o["coupons_used"], "created_at": iso(o["created_at"]),
         "paid_at": iso(o["paid_at"]), "note": o["note"], "items": items,
         "store_name": s["name"] if s else "", "store_emoji": s["emoji"] if s else "🏪"}
    if show_code and o["status"] in ("paid", "completed"):
        d["code"] = o["code"]
    if o["status"] == "pending":
        d["expires_at"] = iso(fmt(dt.datetime.strptime(o["created_at"], "%Y-%m-%d %H:%M:%S")
                                  + dt.timedelta(minutes=HOLD_MINUTES)))
    return d


@app.post("/api/checkout/quote")
@need()
def quote(u):
    d = request.get_json(silent=True) or {}
    db = get_db()
    expire_pending(db)
    q = price_cart(db, d.get("items"), d.get("coupons"), strict=False)
    avail = available_coupons(db, u["id"])
    if q["coupons"] > avail:
        q["coupons"] = avail
        q["discount"] = avail * COUPON_VALUE
        q["total"] = q["subtotal"] - q["discount"]
    q["available"] = avail
    return jsonify(quote=q, coupon_value=COUPON_VALUE, max_pct=MAX_DISCOUNT_PCT)


@app.post("/api/checkout")
@need("citizen", "admin", "partner")
def checkout(u):
    d = request.get_json(silent=True) or {}
    db = get_db()
    expire_pending(db)
    with tx(db):
        q = price_cart(db, d.get("items"), d.get("coupons"), strict=True)
        if q["coupons"] > available_coupons(db, u["id"]):
            raise ApiError("You don't have that many coupons available.", 409)
        cur = db.execute(
            "INSERT INTO orders(user_id,store_id,status,subtotal,discount,total,coupons_used,code,created_at)"
            " VALUES(?,?,?,?,?,?,?,?,?)",
            (u["id"], q["store_id"], "pending", q["subtotal"], q["discount"], q["total"], q["coupons"],
             f"{secrets.randbelow(900000) + 100000}", now()))
        oid = cur.lastrowid
        for l in q["lines"]:
            db.execute("INSERT INTO order_items(order_id,product_id,name,price,qty) VALUES(?,?,?,?,?)",
                       (oid, l["product_id"], l["name"], l["price"], l["qty"]))
        if q["coupons"]:
            db.execute("UPDATE coupons SET status='held', order_id=? WHERE id IN ("
                       "SELECT id FROM coupons WHERE user_id=? AND status='available' ORDER BY id LIMIT ?)",
                       (oid, u["id"], q["coupons"]))
    o = db.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
    return jsonify(order=order_json(db, o)), 201


@app.post("/api/orders/<int:oid>/pay")
@need()
def pay(u, oid):
    outcome = (request.get_json(silent=True) or {}).get("outcome", "success")
    db = get_db()
    expire_pending(db)
    message = None
    with tx(db):
        o = db.execute("SELECT * FROM orders WHERE id=? AND user_id=?", (oid, u["id"])).fetchone()
        if not o:
            raise ApiError("Order not found.", 404)
        if o["status"] != "pending":
            raise ApiError("This order expired or was already handled." if o["status"] == "expired"
                           else f"This order is already {o['status']}.", 409)
        if outcome != "success":
            release(db, oid, "failed", "Payment failed; coupons returned.")
            message = "Payment failed. Your coupons were returned."
        else:
            items = db.execute("SELECT * FROM order_items WHERE order_id=?", (oid,)).fetchall()
            short = None
            for it in items:
                p = db.execute("SELECT stock FROM products WHERE id=?", (it["product_id"],)).fetchone()
                if not p or p["stock"] < it["qty"]:
                    short = it["name"]
                    break
            if short:
                release(db, oid, "failed", f"{short} sold out; you were not charged and coupons were returned.")
                message = f"{short} just sold out. You were not charged and your coupons were returned."
            else:
                for it in items:
                    db.execute("UPDATE products SET stock=stock-? WHERE id=?", (it["qty"], it["product_id"]))
                db.execute("UPDATE coupons SET status='used' WHERE order_id=? AND status='held'", (oid,))
                db.execute("UPDATE orders SET status='paid', paid_at=? WHERE id=?", (now(), oid))
                message = "Payment successful!"
    o = db.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
    return jsonify(order=order_json(db, o, True), message=message, ok=o["status"] == "paid")


@app.post("/api/orders/<int:oid>/cancel")
@need()
def cancel(u, oid):
    db = get_db()
    with tx(db):
        o = db.execute("SELECT * FROM orders WHERE id=? AND user_id=?", (oid, u["id"])).fetchone()
        if not o:
            raise ApiError("Order not found.", 404)
        if o["status"] != "pending":
            raise ApiError("Only unpaid orders can be cancelled.", 409)
        release(db, oid, "cancelled", "Cancelled; coupons returned.")
    o = db.execute("SELECT * FROM orders WHERE id=?", (oid,)).fetchone()
    return jsonify(order=order_json(db, o))


@app.get("/api/orders")
@need()
def my_orders(u):
    db = get_db()
    expire_pending(db)
    rows = db.execute("SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30", (u["id"],)).fetchall()
    return jsonify(orders=[order_json(db, o, True) for o in rows])


@app.get("/api/coupons")
@need()
def coupons(u):
    db = get_db()
    expire_pending(db)
    rows = db.execute("SELECT c.*, r.type FROM coupons c JOIN reports r ON r.id=c.report_id "
                      "WHERE c.user_id=? ORDER BY c.id DESC", (u["id"],)).fetchall()
    counts = {"available": 0, "held": 0, "used": 0}
    for r in rows:
        counts[r["status"]] += 1
    return jsonify(coupons=[{"id": r["id"], "report_id": r["report_id"], "type": r["type"], "value": r["value"],
                             "status": r["status"], "created_at": iso(r["created_at"])} for r in rows],
                   counts=counts, value=COUPON_VALUE)


# ----------------------------------------------------------------- partner
@app.get("/api/partner/overview")
@need("partner", "admin")
def partner_overview(u):
    db = get_db()
    expire_pending(db)
    where, args = ("", []) if u["role"] == "admin" else ("WHERE owner_id=?", [u["id"]])
    stores_ = [dict(s) for s in db.execute(f"SELECT * FROM stores {where}", args)]
    ids = [s["id"] for s in stores_]
    ph = ",".join("?" * len(ids)) or "NULL"
    prods = [product_json(p) for p in db.execute(PRODUCT_SQL + f" WHERE p.store_id IN ({ph}) ORDER BY p.name", ids)]
    orders_ = []
    for o in db.execute(f"SELECT o.*, u.name AS buyer FROM orders o JOIN users u ON u.id=o.user_id "
                        f"WHERE o.store_id IN ({ph}) AND o.status IN ('paid','completed') "
                        f"ORDER BY o.created_at DESC LIMIT 50", ids):
        j = order_json(db, o)
        j["buyer"] = o["buyer"]
        orders_.append(j)
    sales = sum(o["total"] for o in orders_)
    redeemed = sum(o["discount"] for o in orders_)
    return jsonify(stores=stores_, products=prods, orders=orders_, sales=sales, redeemed=redeemed,
                   categories=CATEGORIES)


@app.post("/api/partner/orders/<int:oid>/complete")
@need("partner", "admin")
def partner_complete(u, oid):
    code = str((request.get_json(silent=True) or {}).get("code", "")).strip()
    db = get_db()
    with tx(db):
        o = db.execute("SELECT o.*, s.owner_id FROM orders o JOIN stores s ON s.id=o.store_id WHERE o.id=?",
                       (oid,)).fetchone()
        if not o or (u["role"] != "admin" and o["owner_id"] != u["id"]):
            raise ApiError("Order not found.", 404)
        if o["status"] != "paid":
            raise ApiError("Only paid orders can be handed over.", 409)
        if code != o["code"]:
            raise ApiError("That pickup code doesn't match.", 403)
        db.execute("UPDATE orders SET status='completed' WHERE id=?", (oid,))
    return jsonify(ok=True)


@app.post("/api/partner/products")
@need("partner", "admin")
def partner_add_product(u):
    d = request.get_json(silent=True) or {}
    db = get_db()
    try:
        sid, price, stock = int(d.get("store_id")), int(d.get("price")), int(d.get("stock"))
    except (TypeError, ValueError):
        raise ApiError("Please fill in store, price and stock.")
    st = db.execute("SELECT * FROM stores WHERE id=?", (sid,)).fetchone()
    if not st or (u["role"] != "admin" and st["owner_id"] != u["id"]):
        raise ApiError("That isn't your store.", 403)
    name = (d.get("name") or "").strip()[:80]
    cat = d.get("category")
    if not name or cat not in CATEGORIES or not (1 <= price <= 100000) or not (0 <= stock <= 100000):
        raise ApiError("Please check the product details.")
    db.execute("INSERT INTO products(store_id,name,category,price,emoji,stock) VALUES(?,?,?,?,?,?)",
               (sid, name, cat, price, (d.get("emoji") or "📦")[:4], stock))
    return jsonify(ok=True), 201


@app.post("/api/partner/products/<int:pid>/stock")
@need("partner", "admin")
def partner_stock(u, pid):
    try:
        stock = int((request.get_json(silent=True) or {}).get("stock"))
    except (TypeError, ValueError):
        raise ApiError("Stock must be a number.")
    db = get_db()
    p = db.execute("SELECT p.id, s.owner_id FROM products p JOIN stores s ON s.id=p.store_id WHERE p.id=?",
                   (pid,)).fetchone()
    if not p or (u["role"] != "admin" and p["owner_id"] != u["id"]) or not 0 <= stock <= 100000:
        raise ApiError("Can't update that product.", 403)
    db.execute("UPDATE products SET stock=? WHERE id=?", (stock, pid))
    return jsonify(ok=True)


# -------------------------------------------------------------- dashboards
def weekly(db, weeks):
    out, end = [], utcnow()
    for i in range(weeks):
        e = end - dt.timedelta(days=7 * (weeks - 1 - i))
        s = e - dt.timedelta(days=7)
        n = db.execute("SELECT COUNT(*) FROM reports WHERE created_at>? AND created_at<=?",
                       (fmt(s), fmt(e))).fetchone()[0]
        out.append({"label": f"Week {i + 1}", "count": n})
    return out


@app.get("/api/weekly")
@need()
def weekly_api(u):
    try:
        weeks = max(2, min(12, int(request.args.get("weeks", 4))))
    except ValueError:
        weeks = 4
    data = weekly(get_db(), weeks)
    return jsonify(weekly=data, total=sum(w["count"] for w in data))


@app.get("/api/dashboard")
@need()
def dashboard(u):
    db = get_db()
    expire_pending(db)
    uid, week = u["id"], ago(days=7)
    reps = db.execute("SELECT * FROM reports WHERE user_id=? ORDER BY created_at DESC", (uid,)).fetchall()
    good = [r for r in reps if r["status"] in GOOD]
    complaints = len(reps)
    points = complaints * POINTS_PER_REPORT
    avail = available_coupons(db, uid)
    stores_n = db.execute("SELECT COUNT(*) FROM stores").fetchone()[0]

    ev = []
    for r in reps:
        ev.append((r["created_at"], "report", f"Complaint {r['id']} submitted"))
        if r["reviewed_at"] and r["status"] in GOOD:
            ev.append((r["reviewed_at"], "coupon", f"You earned 1 coupon (₹{COUPON_VALUE})"))
        elif r["reviewed_at"] and r["status"] in ("rejected", "duplicate", "invalid"):
            ev.append((r["reviewed_at"], "rejected", f"Complaint {r['id']} was marked {r['status']}"))
        if r["resolved_at"]:
            ev.append((r["resolved_at"], "resolved", f"Complaint {r['id']} has been resolved"))
    for o in db.execute("SELECT * FROM orders WHERE user_id=? AND status IN ('paid','completed')", (uid,)):
        n = db.execute("SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id=?", (o["id"],)).fetchone()[0]
        s = db.execute("SELECT name FROM stores WHERE id=?", (o["store_id"],)).fetchone()
        ev.append((o["paid_at"] or o["created_at"], "order",
                   f"Purchased {n} item{'s' if n != 1 else ''} at {s['name'] if s else 'a store'}"))
    ev.sort(key=lambda e: e[0], reverse=True)
    activity = [{"at": iso(t), "kind": k, "text": x} for t, k, x in ev[:8]]
    unread = sum(1 for t, *_ in ev if t >= ago(hours=24))

    top = db.execute(
        "SELECT s.id,s.name,s.emoji,s.color,s.category,"
        " (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id AND o.status IN ('paid','completed')) n"
        " FROM stores s ORDER BY n DESC, s.id LIMIT 3").fetchall()
    featured = [product_json(p) for p in db.execute(PRODUCT_SQL + " WHERE p.featured=1 AND p.stock>0 ORDER BY p.id")]
    weeks = weekly(db, 4)
    return jsonify(
        user=user_json(u),
        stats={"complaints": complaints,
               "complaints_delta": sum(1 for r in reps if r["created_at"] >= week),
               "kg": round(len(good) * KG_PER_VERIFIED, 1),
               "kg_delta": round(sum(1 for r in good if (r["reviewed_at"] or "") >= week) * KG_PER_VERIFIED, 1),
               "coupons": avail, "stores": stores_n},
        points={"value": points, "next": CHAMPION_POINTS,
                "progress": min(100, round(points % CHAMPION_POINTS / CHAMPION_POINTS * 100))
                if points < CHAMPION_POINTS else 100},
        weekly=weeks, weekly_total=sum(w["count"] for w in weeks),
        top_stores=[dict(s) for s in top], featured=featured,
        activity=activity, unread=min(unread, 9), coupon_value=COUPON_VALUE)


@app.get("/api/analytics")
@need()
def analytics(u):
    db = get_db()
    by_type = {r["type"]: r["n"] for r in db.execute("SELECT type, COUNT(*) n FROM reports GROUP BY type")}
    by_status = {r["status"]: r["n"] for r in db.execute("SELECT status, COUNT(*) n FROM reports GROUP BY status")}
    total = sum(by_status.values())
    pts = [{"lat": round(r["lat"], 3), "lng": round(r["lng"], 3), "type": r["type"], "status": r["status"]}
           for r in db.execute("SELECT lat,lng,type,status FROM reports ORDER BY created_at DESC LIMIT 400")]
    resolved = by_status.get("resolved", 0)
    return jsonify(total=total, by_type=by_type, by_status=by_status, points=pts, weekly=weekly(db, 8),
                   resolved_rate=round(resolved / total * 100) if total else 0, center=DEFAULT_CENTER)


@app.get("/")
def index():
    return render_template("index.html", center=DEFAULT_CENTER, types=REPORT_TYPES)


init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=bool(os.environ.get("DEBUG")))
