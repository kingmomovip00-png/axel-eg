import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import multer from "multer";
import ImageKit from "imagekit";
import helmet from "helmet";
import morgan from "morgan";
import crypto from "crypto";
import admin from "firebase-admin";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = Number(process.env.PORT || 3000);
const env = (name, fallback = "") => {
  const value = process.env[name];
  if (value == null) return fallback;
  return String(value).trim().replace(/^(["'])(.*)\1$/, "$2").trim();
};
const ADMIN_EMAIL = env("ADMIN_EMAIL", "axel.support.eg@gmail.com").toLowerCase();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 20 }
});

app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(morgan("tiny"));
app.use(cors({
  origin(origin, cb) {
    const allowed = (process.env.FRONTEND_ORIGIN || "*").split(",").map(x => x.trim()).filter(Boolean);
    if (!origin || allowed.includes("*") || allowed.includes(origin)) return cb(null, true);
    return cb(new Error("CORS blocked"));
  }
}));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

const imagekit = new ImageKit({
  publicKey: env("IMAGEKIT_PUBLIC_KEY"),
  privateKey: env("IMAGEKIT_PRIVATE_KEY"),
  urlEndpoint: env("IMAGEKIT_URL_ENDPOINT")
});

const isImageKitConfigured = () => Boolean(
  env("IMAGEKIT_PUBLIC_KEY") && env("IMAGEKIT_PRIVATE_KEY") && env("IMAGEKIT_URL_ENDPOINT")
);

let db = null;
function initFirebaseAdmin() {
  if (admin.apps.length) return true;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (!raw) return false;
  try {
    const serviceAccount = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    db = admin.firestore();
    return true;
  } catch (error) {
    console.error("Firebase Admin init error:", error.message);
    return false;
  }
}
const firebaseReady = initFirebaseAdmin();

function requireFirebase(res) {
  if (!firebaseReady || !db) {
    res.status(503).json({ ok: false, error: "Firebase Admin غير مُعد. أضف FIREBASE_SERVICE_ACCOUNT_BASE64 إلى متغيرات البيئة." });
    return false;
  }
  return true;
}

async function requireAdmin(req, res, next) {
  if (!requireFirebase(res)) return;
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ ok: false, error: "تسجيل الدخول مطلوب" });
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    if ((decoded.email || "").toLowerCase() !== ADMIN_EMAIL) {
      return res.status(403).json({ ok: false, error: "غير مسموح" });
    }
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ ok: false, error: "جلسة الدخول غير صالحة" });
  }
}

const cleanFolder = (folder = "/axel") => {
  const safe = String(folder).replace(/[^a-zA-Z0-9/_-]/g, "").replace(/\/+/g, "/");
  return safe.startsWith("/") ? safe : `/${safe}`;
};
const makeOrderCode = () => `AX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
const asArray = value => Array.isArray(value) ? value : [];
const stamp = value => value?.toDate?.().toISOString?.() || value || null;
const serializeDoc = doc => ({ id: doc.id, ...doc.data() });

function paymobConfigured() {
  return Boolean(
    process.env.PAYMOB_BASE_URL &&
    process.env.PAYMOB_SECRET_KEY &&
    process.env.PAYMOB_PUBLIC_KEY &&
    process.env.PAYMOB_HMAC_SECRET &&
    process.env.PAYMOB_INTEGRATION_ID_CARD
  );
}

function paymobBool(value) { return value === true ? "true" : value === false ? "false" : String(value ?? ""); }
function verifyPaymobHmac(obj, received) {
  if (!obj || !received || !process.env.PAYMOB_HMAC_SECRET) return false;
  const fields = [
    obj.amount_cents, obj.created_at, obj.currency, obj.error_occured,
    obj.has_parent_transaction, obj.id, obj.integration_id, obj.is_3d_secure,
    obj.is_auth, obj.is_capture, obj.is_refunded, obj.is_standalone_payment,
    obj.is_voided, obj.order?.id, obj.owner, obj.pending,
    obj.source_data?.pan, obj.source_data?.sub_type, obj.source_data?.type, obj.success
  ];
  const value = fields.map(paymobBool).join("");
  const digest = crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET).update(value).digest("hex");
  try {
    return digest.length === received.length && crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(received));
  } catch { return false; }
}

function splitCustomerName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts.shift() || "AXEL", lastName: parts.join(" ") || "Customer" };
}

async function notifyTelegram(order) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  if (order.type === "qr_coupon" && order.text) {
    try { await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,text:order.text})}); }
    catch(error) { console.error("Telegram QR coupon notification failed:", error.message); }
    return;
  }
  if (order.type === "design" && order.text) {
    try {
      if (order.imageUrl) {
        const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,photo:order.imageUrl,caption:String(order.text).slice(0,1000)})});
        if (r.ok) return;
      }
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,text:`${order.text}${order.imageUrl ? "\n" + order.imageUrl : ""}`})});
    } catch(error) { console.error("Telegram design notification failed:", error.message); }
    return;
  }
  const items = Array.isArray(order.items) && order.items.length ? order.items : [{productName:order.productName,color:order.color,size:order.size,quantity:order.quantity}];
  const itemText = items.map((it,i)=>`${i+1}) ${it.productName||"منتج AXEL"} — ${it.color||""} — ${it.size||""} × ${Number(it.quantity||1)}`).join("\n");
  const text = ["🛍️ طلب جديد - AXEL",`رقم الطلب: ${order.orderCode}`,`العميل: ${order.customerName}`,`الهاتف: ${order.phone}`,`المنتجات:\n${itemText}`,`الإجمالي: ${order.total} جنيه`,`الخصم: ${order.discount||0} جنيه`,order.couponCode?`الكوبون: ${order.couponCode}`:"",`طريقة الدفع: ${order.paymentMethod}`,`حالة الدفع: ${order.paymentStatus}`,`العنوان: ${order.address}`].filter(Boolean).join("\n");
  try { const imageUrl=String(order.imageUrl||items[0]?.imageUrl||"").trim(); const endpoint=imageUrl?"sendPhoto":"sendMessage"; const body=imageUrl?{chat_id:chatId,photo:imageUrl,caption:text}:{chat_id:chatId,text}; await fetch(`https://api.telegram.org/bot${token}/${endpoint}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}); } catch(error){ console.error("Telegram notification failed:",error.message); }
}

// ---- WhatsApp order confirmation (Meta WhatsApp Cloud API). Never blocks or breaks an order. ----
function waPhone(p) {
  let d = String(p || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "20" + d.slice(1);
  else if (d.length === 10 && d.startsWith("1")) d = "20" + d;
  return /^\d{10,15}$/.test(d) ? d : "";
}
async function notifyWhatsApp(order) {
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return;
  try {
    const to = waPhone(order.phone);
    if (!to) { console.error("WhatsApp skipped: invalid phone for order", order.orderCode); return; }
    const clean = v => String(v == null ? "" : v).replace(/[\r\n\t]+/g, " ").trim().slice(0, 60) || "-";
    const body = {
      messaging_product: "whatsapp", to, type: "template",
      template: {
        name: process.env.WHATSAPP_TEMPLATE_NAME || "order_confirmation",
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "ar" },
        components: [{ type: "body", parameters: [
          { type: "text", text: clean(order.customerName) },
          { type: "text", text: clean(order.orderCode) },
          { type: "text", text: clean(`${order.total} جنيه`) }
        ] }]
      }
    };
    const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) console.error("WhatsApp send failed:", r.status, (await r.text()).slice(0, 300));
  } catch (error) { console.error("WhatsApp notification failed:", error.message); }
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "AXEL backend", imagekit: isImageKitConfigured(), firebaseAdmin: firebaseReady });
});
app.get("/api/config", (req, res) => res.json({ ok: true, imagekitUrlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT || null }));

// ---------- PUBLIC CATALOG ----------
app.get("/api/products", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const onlyActive = req.query.active !== "false";
    let ref = db.collection("products");
    if (onlyActive) ref = ref.where("active", "==", true);
    const snap = await ref.get();
    const products = snap.docs.map(serializeDoc).sort((a, b) => String(b.createdAt?.seconds || 0).localeCompare(String(a.createdAt?.seconds || 0)));
    res.json({ ok: true, products });
  } catch (error) {
    res.status(500).json({ ok: false, error: "فشل تحميل المنتجات" });
  }
});

app.get("/api/products/:id", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const snap = await db.collection("products").doc(req.params.id).get();
    if (!snap.exists || snap.data().active === false) return res.status(404).json({ ok: false, error: "المنتج غير موجود" });
    res.json({ ok: true, product: serializeDoc(snap) });
  } catch {
    res.status(500).json({ ok: false, error: "فشل تحميل المنتج" });
  }
});

app.get("/api/banners", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const snap = await db.collection("banners").where("active", "==", true).get();
    res.json({ ok: true, banners: snap.docs.map(serializeDoc) });
  } catch {
    res.status(500).json({ ok: false, error: "فشل تحميل البانرات" });
  }
});

app.get("/api/offers", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const snap = await db.collection("offers").where("active", "==", true).get();
    res.json({ ok: true, offers: snap.docs.map(serializeDoc) });
  } catch {
    res.status(500).json({ ok: false, error: "فشل تحميل العروض" });
  }
});

app.get("/api/banners/:id", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const snap = await db.collection("banners").doc(req.params.id).get();
    if (!snap.exists || snap.data().active === false) return res.status(404).json({ ok: false, error: "البانر غير موجود" });
    res.json({ ok: true, banner: serializeDoc(snap) });
  } catch { res.status(500).json({ ok: false, error: "فشل تحميل البانر" }); }
});

// ---------- KASHIER PAYMENT METHODS ----------
app.get("/api/kashier/payment-methods", async (req, res) => {
  const secretKey = env("KASHIER_SECRET_KEY");
  const apiKey = env("KASHIER_API_KEY");
  const merchantId = env("KASHIER_MERCHANT_ID");
  const base = env("KASHIER_API_BASE_URL", "https://api.kashier.io").replace(/\/$/, "");
  if (!secretKey || !apiKey || !merchantId) return res.json({ ok: true, configured: false, methods: [] });
  try {
    const r = await fetch(`${base}/v2/merchants/${encodeURIComponent(merchantId)}/paymentMethods`, { headers: { Authorization: secretKey, "api-key": apiKey, Accept: "application/json" } });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ ok: false, error: data?.message || "تعذر قراءة طرق الدفع من Kashier" });
    // Kashier may return payment methods in different response shapes depending on
    // merchant/API version. Normalize common shapes before rendering checkout.
    const source = data?.data && typeof data.data === "object" ? data.data : data;
    const has = (...keys) => keys.some((key) => {
      const value = source?.[key] ?? data?.[key];
      return value === true || value === 1 || (typeof value === "string" && /^(true|enabled|active|1)$/i.test(value)) || (value && typeof value === "object" && value.enabled !== false && value.active !== false);
    });
    const methods = [];
    if (has("card", "cards", "credit", "credit_card", "creditCard", "debit", "bank_card")) methods.push({ id: "card", title: "بطاقات بنكية", subtitle: "Visa / Mastercard / Meeza", icon: "assets/icons/visa.svg" });
    if (has("wallet", "wallets", "mobile_wallet", "mobileWallet", "ewallet", "e_wallet")) methods.push({ id: "wallet", title: "المحافظ الإلكترونية", subtitle: "الدفع بالمحفظة عبر Kashier", icon: "assets/icons/vodafone-cash.svg" });
    if (has("bank_installments", "installments", "bankInstallments")) methods.push({ id: "bank_installments", title: "تقسيط بنكي", subtitle: "البنوك المتاحة في حساب Kashier", icon: "assets/icons/visa.svg" });
    // If the merchant credentials are present but this endpoint's response schema
    // is unfamiliar/empty, don't falsely tell customers that the merchant has no
    // enabled methods. Offer the standard Kashier card and wallet choices; Kashier
    // remains the authority when a checkout session is created.
    if (!methods.length) {
      methods.push(
        { id: "card", title: "بطاقات بنكية", subtitle: "Visa / Mastercard / Meeza", icon: "assets/icons/visa.svg" },
        { id: "wallet", title: "المحافظ الإلكترونية", subtitle: "الدفع بالمحفظة عبر Kashier", icon: "assets/icons/vodafone-cash.svg" }
      );
    }
    res.json({ ok: true, configured: true, methods });
  } catch { res.status(502).json({ ok: false, error: "تعذر الاتصال بـ Kashier" }); }
});

// ---------- IMAGEKIT DIRECT-UPLOAD AUTH ----------
// Vercel Functions have a request-body limit, so the browser uploads images
// directly to ImageKit. This endpoint only signs the short-lived upload request.
app.get("/api/imagekit/auth", requireAdmin, async (req, res) => {
  if (!isImageKitConfigured()) {
    return res.status(503).json({ ok: false, error: "ImageKit غير مُعد. راجع متغيرات ImageKit في Vercel." });
  }
  try {
    const expire = Math.floor(Date.now() / 1000) + 60 * 30;
    const token = crypto.randomBytes(32).toString("hex");
    const signature = crypto.createHmac("sha1", env("IMAGEKIT_PRIVATE_KEY"))
      .update(`${token}${expire}`)
      .digest("hex");
    res.json({
      ok: true,
      token,
      expire,
      signature,
      publicKey: env("IMAGEKIT_PUBLIC_KEY"),
      uploadUrl: "https://upload.imagekit.io/api/v1/files/upload",
      expiresInSeconds: 1800
    });
  } catch (error) {
    console.error("ImageKit auth error:", error.message);
    res.status(500).json({ ok: false, error: "تعذر تجهيز رفع الصور." });
  }
});

// ---------- ADMIN IMAGE UPLOAD ----------
app.post("/api/upload", requireAdmin, upload.array("files", 20), async (req, res) => {
  if (!isImageKitConfigured()) return res.status(503).json({ ok: false, error: "ImageKit غير مُعد" });
  const files = req.files?.length ? req.files : [];
  if (!files.length) return res.status(400).json({ ok: false, error: "لم يتم اختيار أي ملف" });
  try {
    const folder = cleanFolder(req.body.folder || "/axel");
    const results = [];
    for (const file of files) {
      if (!file.mimetype?.startsWith("image/")) return res.status(400).json({ ok: false, error: "مسموح برفع الصور فقط" });
      const result = await imagekit.upload({
        file: file.buffer.toString("base64"),
        fileName: file.originalname,
        folder,
        useUniqueFileName: true,
        tags: ["axel"]
      });
      results.push({ url: result.url, fileId: result.fileId, name: result.name, thumbnailUrl: result.thumbnailUrl || result.url });
    }
    res.json({ ok: true, files: results });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ ok: false, error: "فشل رفع الصورة" });
  }
});

app.delete("/api/upload/:fileId", requireAdmin, async (req, res) => {
  if (!isImageKitConfigured()) return res.status(503).json({ ok: false, error: "ImageKit غير مُعد" });
  try {
    await imagekit.deleteFile(req.params.fileId);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "فشل حذف الصورة" });
  }
});

// ---------- ADMIN PRODUCTS / BANNERS / OFFERS ----------
app.get("/api/admin/products", requireAdmin, async (req, res) => {
  const [snap, migration] = await Promise.all([
    db.collection("products").get(),
    db.collection("settings").doc("summerArchiveMigration").get()
  ]);
  res.json({ ok: true, products: snap.docs.map(serializeDoc), summerArchiveMigrated: migration.exists });
});

app.post("/api/admin/products/archive-summer", requireAdmin, async (req, res) => {
  try {
    const migrationRef = db.collection("settings").doc("summerArchiveMigration");
    const migration = await migrationRef.get();
    if (migration.exists) return res.status(409).json({ ok: false, error: "تم نقل المنتجات إلى أرشيف الصيف من قبل. المنتجات الجديدة لن تُنقل تلقائياً." });
    const snap = await db.collection("products").get();
    const products = snap.docs;
    let moved = 0;
    for (let i = 0; i < products.length; i += 450) {
      const batch = db.batch();
      products.slice(i, i + 450).forEach(doc => {
        batch.update(doc.ref, { category: "أرشيف الصيف", categories: ["أرشيف الصيف"], updatedAt: admin.firestore.FieldValue.serverTimestamp() });
        moved++;
      });
      await batch.commit();
    }
    await migrationRef.set({
      completed: true,
      movedCount: moved,
      completedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json({ ok: true, moved });
  } catch (error) {
    console.error("Summer archive migration failed:", error);
    res.status(500).json({ ok: false, error: "تعذر نقل المنتجات إلى أرشيف الصيف. لم يتم حذف أي منتج." });
  }
});

app.post("/api/admin/products", requireAdmin, async (req, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || "").trim();
    const salePrice = Number(body.salePrice || 0);
    const images = asArray(body.images).filter(x => x?.url);
    const colors = asArray(body.colors).map(String).filter(Boolean);
    const sizes = asArray(body.sizes).map(String).filter(Boolean);
    const stock = body.stock && typeof body.stock === "object" ? body.stock : {};
    let cats = asArray(body.categories).map(String).map(x => x.trim()).filter(Boolean);
    if (!cats.length) cats = [String(body.category || "تصميمات")];
    cats = [...new Set(cats)];
    if (!name || !salePrice || !images.length || !colors.length || !sizes.length) {
      return res.status(400).json({ ok: false, error: "أكمل اسم المنتج والسعر والصور والألوان والمقاسات" });
    }
    const ref = await db.collection("products").add({
      name,
      category: cats[0],
      categories: cats,
      salePrice,
      oldPrice: Number(body.oldPrice || 0),
      description: String(body.description || ""),
      offerPrice: Number(body.offerPrice || 0),
      offerColor: String(body.offerColor || ""),
      images,
      colors,
      sizes,
      stock,
      active: body.active !== false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.status(201).json({ ok: true, id: ref.id });
  } catch (error) {
    res.status(500).json({ ok: false, error: "فشل حفظ المنتج" });
  }
});

app.patch("/api/admin/products/:id", requireAdmin, async (req, res) => {
  try {
    const ref = db.collection("products").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: "المنتج غير موجود" });
    const allowed = ["name", "category", "categories", "salePrice", "oldPrice", "description", "offerPrice", "offerColor", "images", "colors", "sizes", "stock", "active"];
    const patch = {};
    for (const key of allowed) if (key in (req.body || {})) patch[key] = req.body[key];
    if ("categories" in patch) {
      const c = [...new Set(asArray(patch.categories).map(String).map(x => x.trim()).filter(Boolean))];
      if (c.length) { patch.categories = c; patch.category = c[0]; } else { delete patch.categories; }
    }
    patch.updatedAt = admin.firestore.FieldValue.serverTimestamp();
    await ref.update(patch);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "فشل تعديل المنتج" });
  }
});

app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
  try {
    const ref = db.collection("products").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: "المنتج غير موجود" });
    const images = asArray(snap.data().images);
    await ref.delete();
    if (isImageKitConfigured()) {
      await Promise.allSettled(images.map(img => img.fileId ? imagekit.deleteFile(img.fileId) : Promise.resolve()));
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "فشل حذف المنتج" });
  }
});

function cleanBannerDesign(d) {
  d = d && typeof d === "object" ? d : {};
  const n = (v, a, b, def) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : def; };
  return { fit: d.fit === "contain" ? "contain" : "cover", aspect: ["std", "tall", "square"].includes(d.aspect) ? d.aspect : "auto", zoom: n(d.zoom, 100, 250, 100), x: n(d.x, 0, 100, 50), y: n(d.y, 0, 100, 50) };
}
app.get("/api/admin/banners", requireAdmin, async (req, res) => {
  const snap = await db.collection("banners").get();
  res.json({ ok: true, banners: snap.docs.map(serializeDoc) });
});
app.post("/api/admin/banners", requireAdmin, async (req, res) => {
  const b = req.body || {};
  const mediaUrl = String(b.mediaUrl || b.videoUrl || b.imageUrl || "").trim();
  const mediaType = b.mediaType === "video" || b.videoUrl ? "video" : "image";
  if (!mediaUrl) return res.status(400).json({ ok: false, error: "ارفع الفيديو أولاً" });
  const price = Number(b.offerPrice || 0);
  if (b.productId && price <= 0) return res.status(400).json({ ok: false, error: "أدخل سعر العرض للمنتج المرتبط بالفيديو" });
  if (b.productId) { const p = await db.collection("products").doc(String(b.productId)).get(); if (!p.exists) return res.status(400).json({ ok: false, error: "المنتج المرتبط بالفيديو غير موجود" }); }
  const ref = await db.collection("banners").add({ slot: b.slot === "third" ? "third" : "second", design: cleanBannerDesign(b.design), imageUrl: mediaType === "image" ? mediaUrl : "", mediaUrl, videoUrl: mediaType === "video" ? mediaUrl : "", mediaType, fileId: b.fileId || "", productId: b.productId || "", offerPrice: price, offerColor: String(b.offerColor || ""), active: true, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  res.status(201).json({ ok: true, id: ref.id });
});
app.patch("/api/admin/banners/:id", requireAdmin, async (req, res) => {
  const bb = req.body || {}, upd = {};
  if ("active" in bb) upd.active = bb.active !== false;
  if ("design" in bb) upd.design = cleanBannerDesign(bb.design);
  if ("slot" in bb) upd.slot = bb.slot === "third" ? "third" : "second";
  if (!Object.keys(upd).length) return res.status(400).json({ ok: false, error: "لا توجد تعديلات" });
  await db.collection("banners").doc(req.params.id).update(upd);
  res.json({ ok: true });
});
app.delete("/api/admin/banners/:id", requireAdmin, async (req, res) => {
  const ref = db.collection("banners").doc(req.params.id); const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ ok: false, error: "البانر غير موجود" });
  const data = snap.data(); await ref.delete();
  if (data.fileId && isImageKitConfigured()) await Promise.allSettled([imagekit.deleteFile(data.fileId)]);
  res.json({ ok: true });
});

app.post("/api/admin/offers", requireAdmin, async (req, res) => {
  const { title, endsAt } = req.body || {};
  if (!title || !endsAt) return res.status(400).json({ ok: false, error: "أكمل بيانات العرض" });
  const ref = await db.collection("offers").add({ title: String(title), endsAt: new Date(endsAt), active: true, createdAt: admin.firestore.FieldValue.serverTimestamp() });
  res.status(201).json({ ok: true, id: ref.id });
});

// ---------- QR SOCIAL COUPON: email OTP code, one verified email, one lifetime claim ----------
function normalizeClaimEmail(value) { return String(value || "").trim().toLowerCase(); }
function emailClaimHash(email) { return crypto.createHash("sha256").update(normalizeClaimEmail(email)).digest("hex"); }
const OTP_TTL_MS = 10 * 60 * 1000, OTP_RESEND_MS = 60 * 1000, OTP_MAX_ATTEMPTS = 5, OTP_MAX_SENDS_PER_HOUR = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const otpHash = (email, code) => crypto.createHash("sha256").update(`${normalizeClaimEmail(email)}:${code}:${env("OTP_SECRET", env("ADMIN_EMAIL"))}`).digest("hex");
const ipHits = new Map();
function ipLimited(req, max = 20, windowMs = 60 * 60 * 1000) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim() || "unknown";
  const now = Date.now(), arr = (ipHits.get(ip) || []).filter(t => now - t < windowMs);
  arr.push(now); ipHits.set(ip, arr);
  if (ipHits.size > 5000) ipHits.clear();
  return arr.length > max;
}
let mailer = null;
async function getMailer() {
  if (mailer) return mailer;
  const { default: nodemailer } = await import("nodemailer");
  const port = Number(env("SMTP_PORT", "465"));
  mailer = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: env("SMTP_SECURE", port === 465 ? "true" : "false") === "true", auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") } });
  return mailer;
}
async function sendOtpEmail(to, code) {
  const fromName = env("MAIL_FROM_NAME", "AXEL"), fromAddr = env("MAIL_FROM_ADDRESS", env("SMTP_USER"));
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;text-align:center;color:#222">
<h2 style="margin:0 0 8px">AXEL</h2><p style="margin:0 0 16px">كود التحقق الخاص بك لاستلام كوبون الخصم:</p>
<div style="font-size:34px;letter-spacing:8px;font-weight:bold;background:#f2f2f2;border-radius:10px;padding:14px 0;direction:ltr">${code}</div>
<p style="color:#666;font-size:13px;margin-top:16px">الكود صالح لمدة 10 دقائق. لو ماطلبتش الكود تجاهل الرسالة.</p></div>`;
  const text = `AXEL\nكود التحقق الخاص بك: ${code}\nالكود صالح لمدة 10 دقائق. لو ماطلبتش الكود تجاهل الرسالة.`;
  await (await getMailer()).sendMail({ from: { name: fromName, address: fromAddr }, to, subject: `${code} هو كود التحقق من AXEL`, text, html });
}

app.post("/api/qr-coupons/send-code", async (req, res) => {
  if (!requireFirebase(res)) return;
  if (!env("SMTP_HOST") || !env("SMTP_USER") || !env("SMTP_PASS")) return res.status(503).json({ ok:false, error:"خدمة الإيميل غير مفعّلة حاليًا. حاول لاحقًا." });
  const email = normalizeClaimEmail(req.body?.email);
  if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ ok:false, error:"اكتب بريد إلكتروني صحيح." });
  if (ipLimited(req)) return res.status(429).json({ ok:false, error:"محاولات كتير. استنى شوية وجرب تاني." });
  try {
    const ref = db.collection("qrCouponOtps").doc(emailClaimHash(email)), now = Date.now();
    const snap = await ref.get(), old = snap.exists ? snap.data() : {};
    if (old.lastSentAt && now - old.lastSentAt < OTP_RESEND_MS) return res.status(429).json({ ok:false, error:"استنى دقيقة قبل ما تطلب كود جديد.", retryAfter: Math.ceil((OTP_RESEND_MS - (now - old.lastSentAt)) / 1000) });
    const windowStart = old.windowStart && now - old.windowStart < 3600000 ? old.windowStart : now;
    const sends = windowStart === old.windowStart ? Number(old.sendCount || 0) : 0;
    if (sends >= OTP_MAX_SENDS_PER_HOUR) return res.status(429).json({ ok:false, error:"وصلت للحد الأقصى من الأكواد. جرّب بعد ساعة." });
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    await ref.set({ codeHash: otpHash(email, code), expiresAt: now + OTP_TTL_MS, attempts: 0, lastSentAt: now, windowStart, sendCount: sends + 1, name: String(req.body?.name || "").trim().slice(0, 80) });
    await sendOtpEmail(email, code);
    return res.json({ ok:true, message:"بعتنالك كود من 6 أرقام على بريدك.", resendAfter: OTP_RESEND_MS / 1000 });
  } catch (error) {
    console.error("QR send-code failed:", error.message);
    return res.status(500).json({ ok:false, error:"تعذر إرسال الكود. جرّب تاني بعد شوية." });
  }
});

app.post("/api/qr-coupons/verify-code", async (req, res) => {
  if (!requireFirebase(res)) return;
  const email = normalizeClaimEmail(req.body?.email), code = String(req.body?.code || "").trim();
  if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return res.status(400).json({ ok:false, error:"اكتب الكود المكوّن من 6 أرقام." });
  if (ipLimited(req, 60)) return res.status(429).json({ ok:false, error:"محاولات كتير. استنى شوية وجرب تاني." });
  try {
    const emailHash = emailClaimHash(email), otpRef = db.collection("qrCouponOtps").doc(emailHash);
    const snap = await otpRef.get();
    if (!snap.exists) return res.status(400).json({ ok:false, error:"اطلب كود جديد الأول." });
    const o = snap.data(), now = Date.now();
    if (now > Number(o.expiresAt || 0)) return res.status(400).json({ ok:false, error:"الكود انتهت صلاحيته. اطلب كود جديد." });
    if (Number(o.attempts || 0) >= OTP_MAX_ATTEMPTS) return res.status(429).json({ ok:false, error:"محاولات خاطئة كتير. اطلب كود جديد." });
    const given = Buffer.from(otpHash(email, code)), real = Buffer.from(String(o.codeHash || ""));
    if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
      await otpRef.update({ attempts: admin.firestore.FieldValue.increment(1) });
      return res.status(400).json({ ok:false, error:"الكود غير صحيح." });
    }
    await otpRef.delete();
    const claimRef = db.collection("qrCouponEmailClaims").doc(emailHash), claimEmail = email;
    let code2 = "AXEL" + crypto.randomBytes(4).toString("hex").toUpperCase();
    const claimData = await db.runTransaction(async tx => {
      const claimSnap = await tx.get(claimRef);
      if (claimSnap.exists) return { code: claimSnap.data().code, alreadyClaimed: true };
      const couponRef = db.collection("coupons").doc(code2), couponSnap = await tx.get(couponRef);
      if (couponSnap.exists) throw new Error("CODE_COLLISION");
      const ts = admin.firestore.FieldValue.serverTimestamp();
      tx.set(couponRef, { code: code2, type:"percent", value:20, minOrder:0, minQuantity:1, maxDiscount:0, usageLimit:1, usedCount:0, showOnHome:false, productIds:[], promoTitle:"خصم 20% من AXEL", promoText:"خصم 20% على أول أوردر", active:true, emailCoupon:true, emailHash, claimedEmail:claimEmail, createdAt:ts, updatedAt:ts });
      tx.create(claimRef, { code: code2, emailHash, email:claimEmail, uid:"otp", name:o.name || "", createdAt:ts });
      return { code: code2, alreadyClaimed: false };
    });
    if (!claimData.alreadyClaimed) {
      const msg = ["🎟️ كوبون QR جديد - AXEL", "الاسم: " + (o.name || "غير مذكور"), "البريد المؤكد: " + claimEmail, "الكوبون: " + claimData.code, "الخصم: 20% على أول أوردر"].join("\n");
      await notifyTelegram({ type:"qr_coupon", text:msg, customerName:o.name || "غير مذكور", email:claimEmail, couponCode:claimData.code });
    }
    return res.status(201).json({ ok:true, code:claimData.code, discount:20, alreadyClaimed:claimData.alreadyClaimed, message:claimData.alreadyClaimed ? "البريد ده استلم كوبونه قبل كده؛ ده نفس الكوبون السابق." : "مبروك! تم تأكيد بريدك وإصدار كوبونك." });
  } catch (error) {
    if (error.message === "CODE_COLLISION") return res.status(503).json({ ok:false, error:"حصل تعارض نادر في الكود. اضغط مرة أخرى لإعادة المحاولة." });
    console.error("QR verify-code failed:", error.message);
    return res.status(500).json({ ok:false, error:"حصلت مشكلة وإحنا بنجهز الكوبون. جرّب تاني بعد شوية." });
  }
});


// ---------- COUPONS ----------
app.get("/api/coupons/validate", async (req, res) => {
  if (!requireFirebase(res)) return;
  const code = String(req.query.code || "").trim().toUpperCase();
  const subtotal = Math.max(0, Number(req.query.subtotal || 0));
  const quantity = Math.max(1, Number(req.query.quantity || 1));
  const productId = String(req.query.productId || "").trim();
  const productIds = String(req.query.productIds || "").split(",").map(x=>x.trim()).filter(Boolean);
  if (!code) return res.status(400).json({ ok: false, error: "اكتب كود الخصم" });
  try {
    const snap = await db.collection("coupons").doc(code).get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: "كود الخصم غير صحيح" });
    const c = snap.data(); const now = Date.now();
    if (c.active === false || (c.expiresAt && new Date(c.expiresAt.toDate ? c.expiresAt.toDate() : c.expiresAt).getTime() < now) || (Number(c.usageLimit || 0) > 0 && Number(c.usedCount || 0) >= Number(c.usageLimit))) return res.status(400).json({ ok: false, error: "كود الخصم غير متاح حالياً" });
    if (subtotal < Number(c.minOrder || 0)) return res.status(400).json({ ok: false, error: `الحد الأدنى للطلب لاستخدام الكود هو ${Number(c.minOrder || 0)} ج` });
    if (quantity < Number(c.minQuantity || 1)) return res.status(400).json({ ok: false, error: `يجب شراء ${Number(c.minQuantity || 1)} قطع على الأقل لاستخدام الكود` });
    if (Array.isArray(c.productIds) && c.productIds.length && !c.productIds.some(x=>productIds.includes(x)||x===productId)) return res.status(400).json({ok:false,error:"هذا الكوبون غير متاح لهذا المنتج"});
    let discount = c.type === "fixed" ? Math.min(subtotal, Number(c.value || 0)) : subtotal * Math.min(100, Number(c.value || 0)) / 100;
    if (Number(c.maxDiscount || 0) > 0) discount = Math.min(discount, Number(c.maxDiscount));
    discount = Math.max(0, Math.round(discount * 100) / 100);
    res.json({ ok: true, coupon: { code, type: c.type, value: Number(c.value || 0), discount, minOrder: Number(c.minOrder || 0), minQuantity:Number(c.minQuantity||1), maxDiscount: Number(c.maxDiscount || 0) } });
  } catch { res.status(500).json({ ok: false, error: "تعذر التحقق من الكود" }); }
});

app.get("/api/coupons/featured", async (req,res)=>{
  if(!requireFirebase(res))return;
  try{const snap=await db.collection("coupons").where("active","==",true).where("showOnHome","==",true).limit(10).get(); const now=Date.now(); const list=snap.docs.map(serializeDoc).filter(c=>!(c.expiresAt&&new Date(c.expiresAt?.seconds?c.expiresAt.seconds*1000:c.expiresAt).getTime()<now)&&(!Number(c.usageLimit||0)||Number(c.usedCount||0)<Number(c.usageLimit||0))); const c=list[0]; if(!c)return res.json({ok:true,coupon:null}); res.json({ok:true,coupon:{code:c.code,type:c.type,value:Number(c.value||0),minOrder:Number(c.minOrder||0),minQuantity:Number(c.minQuantity||1),usageLimit:Number(c.usageLimit||0),usedCount:Number(c.usedCount||0),title:c.promoTitle||"خصم خاص",text:c.promoText||"استخدم الكود عند الطلب"}}); }catch{res.status(500).json({ok:false,error:"تعذر تحميل العرض"});}
});

app.get("/api/products/:id/reviews", async (req, res) => {
  if (!requireFirebase(res)) return;
  try { const snap = await db.collection("reviews").where("productId", "==", req.params.id).where("approved", "==", true).get(); const reviews=snap.docs.map(serializeDoc).sort((a,b)=>Number(b.createdAt?.seconds||0)-Number(a.createdAt?.seconds||0)); res.json({ok:true,reviews}); } catch { res.status(500).json({ok:false,error:"تعذر تحميل التقييمات"}); }
});
app.get("/api/reviews", async (req, res) => {
  if (!requireFirebase(res)) return;
  try { const snap = await db.collection("reviews").where("approved", "==", true).get(); const reviews=snap.docs.map(serializeDoc).sort((a,b)=>Number(b.createdAt?.seconds||0)-Number(a.createdAt?.seconds||0)).slice(0,50); res.json({ok:true,reviews}); } catch { res.status(500).json({ok:false,error:"تعذر تحميل التقييمات"}); }
});
app.post("/api/reviews", async (req,res)=>{
  if(!requireFirebase(res))return; const {productId,name,rating,comment}=req.body||{}; const r=Math.round(Number(rating||0)); if(!productId||!String(name||'').trim()||r<1||r>5||!String(comment||'').trim()) return res.status(400).json({ok:false,error:"اكتب الاسم والتقييم والرأي"});
  try { const p=await db.collection("products").doc(String(productId)).get(); if(!p.exists||p.data().active===false)return res.status(404).json({ok:false,error:"المنتج غير موجود"}); await db.collection("reviews").add({productId:String(productId),productName:p.data().name||"منتج AXEL",name:String(name).trim().slice(0,80),rating:r,comment:String(comment).trim().slice(0,800),approved:true,createdAt:admin.firestore.FieldValue.serverTimestamp()}); res.status(201).json({ok:true,message:"تم إضافة رأيك بنجاح"}); } catch { res.status(500).json({ok:false,error:"تعذر حفظ الرأي"}); }
});

// ---------- ADMIN COUPONS ----------
app.get("/api/admin/coupons", requireAdmin, async (req,res)=>{ const snap=await db.collection("coupons").get(); res.json({ok:true,coupons:snap.docs.map(serializeDoc)}); });
app.post("/api/admin/coupons", requireAdmin, async (req,res)=>{ const b=req.body||{}, code=String(b.code||'').trim().toUpperCase(), type=b.type==='fixed'?'fixed':'percent', value=Number(b.value||0); if(!code||!/^[A-Z0-9_-]{3,30}$/.test(code)||value<=0)return res.status(400).json({ok:false,error:"أدخل كودًا صحيحًا وقيمة الخصم"}); const ref=db.collection("coupons").doc(code); if((await ref.get()).exists)return res.status(400).json({ok:false,error:"كود الخصم موجود بالفعل"}); await ref.set({code,type,value,minOrder:Number(b.minOrder||0),minQuantity:Math.max(1,Number(b.minQuantity||1)),maxDiscount:Number(b.maxDiscount||0),usageLimit:Number(b.usageLimit||0),usedCount:0,showOnHome:Boolean(b.showOnHome),productIds:Array.isArray(b.productIds)?b.productIds.map(String).filter(Boolean):[],promoTitle:String(b.promoTitle||"خصم خاص"),promoText:String(b.promoText||"استخدم الكود عند الطلب"),expiresAt:b.expiresAt?new Date(b.expiresAt):null,active:b.active!==false,createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()}); res.status(201).json({ok:true}); });
app.patch("/api/admin/coupons/:id", requireAdmin, async (req,res)=>{ const patch={},b=req.body||{}; for(const k of ['type','value','minOrder','minQuantity','maxDiscount','usageLimit','active','showOnHome']) if(k in b) patch[k]=k==='type'?(b[k]==='fixed'?'fixed':'percent'):['active','showOnHome'].includes(k)?Boolean(b[k]):Number(b[k]||0); if('productIds' in b)patch.productIds=Array.isArray(b.productIds)?b.productIds.map(String).filter(Boolean):[]; if('expiresAt' in b)patch.expiresAt=b.expiresAt?new Date(b.expiresAt):null; if('promoTitle' in b)patch.promoTitle=String(b.promoTitle||""); if('promoText' in b)patch.promoText=String(b.promoText||""); patch.updatedAt=admin.firestore.FieldValue.serverTimestamp(); await db.collection('coupons').doc(String(req.params.id).toUpperCase()).update(patch); res.json({ok:true}); });
app.delete("/api/admin/coupons/:id", requireAdmin, async (req,res)=>{ await db.collection('coupons').doc(String(req.params.id).toUpperCase()).delete(); res.json({ok:true}); });

// ---------- ORDERS ----------
app.post("/api/orders", async (req, res) => {
  if (!requireFirebase(res)) return;
  const body=req.body||{};
  const items=Array.isArray(body.items)&&body.items.length?body.items.map(x=>({productId:String(x.productId||""),color:String(x.color||""),size:String(x.size||""),quantity:Math.max(1,Math.min(20,Number(x.quantity)||1)),bannerId:String(x.bannerId||""),designId:String(x.designId||"").slice(0,40),designSide:x.designSide==="back"?"back":"front",designPos:x.designPos&&typeof x.designPos==="object"?{x:cl(x.designPos.x),y:cl(x.designPos.y),s:cl(x.designPos.s)}:null})).filter(x=>x.productId&&x.color&&x.size):[{productId:String(body.productId||""),color:String(body.color||""),size:String(body.size||""),quantity:Math.max(1,Math.min(20,Number(body.quantity)||1)),bannerId:String(body.bannerId||"")}].filter(x=>x.productId&&x.color&&x.size);
  const { customerName, phone, email, address, paymentMethod = "غير محدد", couponCode = "" } = body;
  if (!items.length || !customerName || !phone || !email || !address) return res.status(400).json({ ok: false, error: "أكمل بيانات العميل والمنتجات" });
  try {
    const designMap={};
    for(const it of items){ if(!it.designId||designMap[it.designId])continue; const ds=await db.collection("communityDesigns").doc(it.designId).get(); const dd=ds.exists?ds.data():null; if(!dd||!["approved","private","pending"].includes(dd.status))return res.status(400).json({ok:false,error:"التصميم غير متاح"}); designMap[it.designId]=dd.imageUrl; }
    const orderCode=makeOrderCode(); let orderData;
    const orderRef=await db.runTransaction(async tx=>{
      const productRefs=items.map(i=>db.collection("products").doc(i.productId));
      const snaps=[]; for(const ref of productRefs) snaps.push(await tx.get(ref));
      const prepared=[]; let subtotal=0;
      for(let i=0;i<items.length;i++){
        const it=items[i], snap=snaps[i]; if(!snap.exists)throw new Error("PRODUCT_NOT_FOUND"); const p=snap.data(); if(p.active===false)throw new Error("PRODUCT_INACTIVE");
        const available=Number(p.stock?.[it.color]?.[it.size]||0); if(available<it.quantity)throw new Error("OUT_OF_STOCK");
        let unitPrice=Number(p.salePrice||0), offerApplied=false;
        if(it.bannerId){const bs=await tx.get(db.collection("banners").doc(it.bannerId));const b=bs.exists?bs.data():null;if(!b||b.active===false||String(b.productId||"")!==it.productId||Number(b.offerPrice||0)<=0)throw new Error("INVALID_BANNER_OFFER");unitPrice=Number(b.offerPrice);offerApplied=true;}
        const nextStock=structuredClone(p.stock||{}); nextStock[it.color]=nextStock[it.color]||{}; nextStock[it.color][it.size]=available-it.quantity; tx.update(productRefs[i],{stock:nextStock,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
        subtotal+=unitPrice*it.quantity; prepared.push({productId:it.productId,productName:p.name||"منتج AXEL",imageUrl:p.images?.find(x=>x.color===it.color)?.url||p.images?.[0]?.url||"",color:it.color,size:it.size,quantity:it.quantity,unitPrice,offerApplied,bannerId:it.bannerId,designId:it.designId||"",designImageUrl:it.designId?designMap[it.designId]:"",designSide:it.designSide||"",designPos:it.designPos||null});
      }
      const shipping=Number(process.env.SHIPPING_PRICE||50); let discount=0,appliedCoupon="";
      if(couponCode){const code=String(couponCode).trim().toUpperCase(),cs=await tx.get(db.collection("coupons").doc(code));if(!cs.exists)throw new Error("COUPON_INVALID");const c=cs.data(),now=Date.now(),totalQty=prepared.reduce((a,x)=>a+x.quantity,0);if(c.active===false||(c.expiresAt&&new Date(c.expiresAt.toDate?c.expiresAt.toDate():c.expiresAt).getTime()<now)||(Number(c.usageLimit||0)>0&&Number(c.usedCount||0)>=Number(c.usageLimit)))throw new Error("COUPON_INVALID");if(c.phoneCoupon&&(!c.phoneHash||phoneClaimHash(phone)!==c.phoneHash))throw new Error("COUPON_PHONE_MISMATCH");if(c.emailCoupon&&(!c.emailHash||emailClaimHash(email)!==c.emailHash))throw new Error("COUPON_EMAIL_MISMATCH");if(subtotal<Number(c.minOrder||0))throw new Error("COUPON_MIN_ORDER");if(totalQty<Number(c.minQuantity||1))throw new Error("COUPON_MIN_QTY"); if(Array.isArray(c.productIds)&&c.productIds.length&&!prepared.some(x=>c.productIds.includes(x.productId)))throw new Error("COUPON_PRODUCT"); discount=c.type==='fixed'?Math.min(subtotal,Number(c.value||0)):subtotal*Math.min(100,Number(c.value||0))/100;if(Number(c.maxDiscount||0)>0)discount=Math.min(discount,Number(c.maxDiscount));discount=Math.max(0,Math.round(discount*100)/100);appliedCoupon=code;tx.update(cs.ref,{usedCount:admin.firestore.FieldValue.increment(1),updatedAt:admin.firestore.FieldValue.serverTimestamp()});}
      const total=Math.max(0,subtotal-discount+shipping); const first=prepared[0];
      orderData={orderCode,items:prepared,productId:first.productId,productName:first.productName,imageUrl:first.imageUrl,color:first.color,size:first.size,quantity:first.quantity,unitPrice:first.unitPrice,offerApplied:first.offerApplied,bannerId:first.bannerId,couponCode:appliedCoupon,discount,customerName:String(customerName).trim(),phone:String(phone).trim(),email:String(email).trim().toLowerCase(),address:String(address).trim(),paymentMethod,paymentStatus:"pending",status:"جديد",subtotal,shipping,total,createdAt:admin.firestore.FieldValue.serverTimestamp(),updatedAt:admin.firestore.FieldValue.serverTimestamp()};
      const ref=db.collection("orders").doc();tx.set(ref,orderData);return ref;
    });
    // Do not notify Telegram when an order is merely created. Payment notifications are sent only after a verified successful-payment webhook.
    res.status(201).json({ok:true,orderId:orderRef.id,orderCode,total:orderData.total,paymentStatus:orderData.paymentStatus});
  }catch(error){const map={PRODUCT_NOT_FOUND:"المنتج غير موجود",PRODUCT_INACTIVE:"هناك منتج غير متاح حالياً",OUT_OF_STOCK:"إحدى الكميات المطلوبة غير متاحة",INVALID_BANNER_OFFER:"العرض المرتبط بالبانر غير صالح",COUPON_INVALID:"كود الخصم غير صالح أو منتهي أو استنفد عدد استخداماته",COUPON_MIN_ORDER:"الحد الأدنى للطلب لاستخدام الكود لم يتحقق",COUPON_MIN_QTY:"يجب شراء عدد القطع المطلوب للكوبون",COUPON_PRODUCT:"كود الخصم غير متاح للمنتجات المختارة",COUPON_PHONE_MISMATCH:"الكوبون ده مرتبط برقم الهاتف اللي استلمه؛ اكتب نفس الرقم في الطلب",COUPON_EMAIL_MISMATCH:"الكوبون ده مرتبط بالبريد الإلكتروني اللي استلمه؛ اكتب نفس البريد في الطلب"};res.status(400).json({ok:false,error:map[error.message]||"فشل إنشاء الطلب"});}
});

app.post("/api/kashier/checkout", async (req, res) => {
  const secretKey = env("KASHIER_SECRET_KEY"), apiKey = env("KASHIER_API_KEY"), merchantId = env("KASHIER_MERCHANT_ID");
  if (!secretKey || !apiKey || !merchantId) return res.status(503).json({ ok:false, error:"بوابة Kashier لم تُفعّل بعد. أضف KASHIER_SECRET_KEY وKASHIER_API_KEY وKASHIER_MERCHANT_ID في Vercel." });
  const orderId = String(req.body?.orderId||"").trim(), method = String(req.body?.method||"").trim();
  if (!orderId || !["card","wallet"].includes(method)) return res.status(400).json({ok:false,error:"بيانات الدفع غير مكتملة"});
  try {
    const ref=db.collection("orders").doc(orderId), snap=await ref.get(); if(!snap.exists)return res.status(404).json({ok:false,error:"الطلب غير موجود"});
    const order=snap.data();
    if(order.paymentStatus==='paid')return res.status(400).json({ok:false,error:"الطلب مدفوع بالفعل"});
    const appUrl=(process.env.APP_URL||`${req.protocol}://${req.get("host")}`).replace(/\/$/,"");
    const base=env("KASHIER_API_BASE_URL","https://api.kashier.io").replace(/\/$/,"");
    const allowedMethods=method;
    const expireAt=new Date(Date.now()+30*60*1000).toISOString();
    const payload={expireAt,maxFailureAttempts:3,paymentType:"credit",amount:Number(order.total||0).toFixed(2),currency:"EGP",order:order.orderCode,merchantId,merchantRedirect:`${appUrl}/checkout.html?payment=return&order=${encodeURIComponent(order.orderCode)}`,display:"ar",type:"one-time",allowedMethods,redirectMethod:null,metaData:{orderId,orderCode:order.orderCode},failureRedirect:false,description:`AXEL Order ${order.orderCode}`,interactionSource:"ECOMMERCE",enable3DS:true,serverWebhook:`${appUrl}/api/kashier/webhook`,customer:{email:order.email,reference:order.orderCode}};
    const r=await fetch(`${base}/v3/payment/sessions`,{method:"POST",headers:{Authorization:secretKey,"api-key":apiKey,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const data=await r.json().catch(()=>({}));
    if(!r.ok||!data.sessionUrl){console.error("Kashier session error",r.status,data);return res.status(502).json({ok:false,error:data?.message||"تعذر إنشاء جلسة الدفع من Kashier"});}
    await ref.update({kashierSessionId:data._id||data.sessionId||null,kashierMethod:method,paymentStatus:"pending",updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    res.json({ok:true,checkoutUrl:data.sessionUrl,sessionId:data._id||data.sessionId||null});
  } catch(e){console.error("Kashier checkout error",e.message);res.status(502).json({ok:false,error:"تعذر الاتصال بـ Kashier حالياً"});}
});

app.post("/api/kashier/webhook", async (req,res)=>{
  try{
    const data=req.body?.data||{}; const sig=String(req.get("x-kashier-signature")||""); const key=env("KASHIER_API_KEY");
    if(!key||!sig)return res.sendStatus(401);
    const keys=Array.isArray(data.signatureKeys)?[...data.signatureKeys].sort():[];
    const payload=keys.map(k=>`${k}=${encodeURIComponent(String(data[k]??""))}`).join("&");
    const expected=crypto.createHmac("sha256",key).update(payload).digest("hex");
    if(expected.toLowerCase()!==sig.toLowerCase())return res.sendStatus(401);
    const code=String(data.merchantOrderId||data.orderReference||"").trim(); if(!code)return res.sendStatus(200);
    const snap=await db.collection("orders").where("orderCode","==",code).limit(1).get(); if(snap.empty)return res.sendStatus(200);
    const ref=snap.docs[0].ref, order=snap.docs[0].data(), status=String(data.status||"").toUpperCase();
    const patch={kashierTransactionId:data.transactionId||null,kashierStatus:status,updatedAt:admin.firestore.FieldValue.serverTimestamp()};
    let shouldNotifyPaid = false;
    if(status==="SUCCESS" && order.paymentStatus !== "paid"){patch.paymentStatus="paid";patch.status=order.status==='ملغي'?'جديد':order.status;shouldNotifyPaid=true;}
    else if((status==="FAILURE"||status==="REJECTED"||status==="VOIDED"||status==="REVERSED") && order.paymentStatus !== "paid"){patch.paymentStatus="failed";patch.status="ملغي";}
    await ref.update(patch);
    // Notify only once, and only after Kashier confirms SUCCESS. Never notify for pending/failed payments.
    if(shouldNotifyPaid){ const paidOrder={...order,...patch,paymentStatus:"paid",id:ref.id}; await notifyTelegram(paidOrder); await notifyWhatsApp(paidOrder); }
    return res.sendStatus(200);
  }catch(e){console.error("Kashier webhook error",e.message);return res.sendStatus(500);}
});

app.post("/api/paymob/checkout", async (req, res) => {
  if (!requireFirebase(res)) return;
  if (!paymobConfigured()) return res.status(503).json({ ok: false, error: "بوابة Paymob لم تُفعّل بعد. أضف بيانات Paymob الحقيقية إلى متغيرات البيئة أولاً." });
  const orderId = String(req.body?.orderId || "").trim();
  if (!orderId) return res.status(400).json({ ok: false, error: "رقم الطلب غير موجود" });
  try {
    const ref = db.collection("orders").doc(orderId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ ok: false, error: "الطلب غير موجود" });
    const order = snap.data();
    if (order.paymentMethod !== "Paymob") return res.status(400).json({ ok: false, error: "هذا الطلب ليس دفعه إلكترونية" });
    const amount = Math.round(Number(order.total || 0) * 100);
    const integrationId = Number(process.env.PAYMOB_INTEGRATION_ID_CARD);
    if (!Number.isInteger(integrationId) || integrationId <= 0) return res.status(503).json({ ok: false, error: "PAYMOB_INTEGRATION_ID_CARD غير مضبوط بشكل صحيح" });
    const customer = splitCustomerName(order.customerName);
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const base = String(process.env.PAYMOB_BASE_URL).replace(/\/$/, "");
    const payload = {
      amount, currency: "EGP", payment_methods: [integrationId],
      items: [
        ...(Array.isArray(order.items)&&order.items.length?order.items.map(it=>({name:it.productName||"منتج AXEL",amount:Math.round(Number(it.unitPrice||0)*100),quantity:Number(it.quantity||1),description:`AXEL ${it.color||""} ${it.size||""}`})):[{name:order.productName||"منتج AXEL",amount:Math.round(Number(order.unitPrice||0)*100),quantity:Number(order.quantity||1),description:"AXEL T-shirt"}]),
        { name: "الشحن", amount: Math.round(Number(order.shipping || 0) * 100), quantity: 1, description: "شحن الطلب" }
      ],
      billing_data: { first_name: customer.firstName, last_name: customer.lastName, email: order.email, phone_number: order.phone, apartment: "NA", floor: "NA", street: order.address, building: "NA", shipping_method: "NA", postal_code: "NA", city: "NA", state: "NA", country: "EG" },
      customer: { first_name: customer.firstName, last_name: customer.lastName, email: order.email },
      special_reference: order.orderCode,
      notification_url: `${appUrl}/api/paymob/webhook`,
      redirection_url: `${appUrl}/checkout.html?payment=return&order=${encodeURIComponent(order.orderCode)}`
    };
    const r = await fetch(`${base}/v1/intention/`, { method: "POST", headers: { Authorization: `Token ${process.env.PAYMOB_SECRET_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.client_secret) {
      console.error("Paymob intention error", r.status, data);
      return res.status(502).json({ ok: false, error: "تعذر إنشاء عملية الدفع من Paymob. راجع بيانات Paymob وحالة Integration ID." });
    }
    await ref.update({ paymobIntentionId: data.id || null, paymobOrderId: data.intention_order_id || data.order_id || null, paymentStatus: "pending", updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    const checkoutUrl = `${base}/unifiedcheckout/?publicKey=${encodeURIComponent(process.env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(data.client_secret)}`;
    res.json({ ok: true, checkoutUrl });
  } catch (error) {
    console.error("Paymob checkout error", error.message);
    res.status(502).json({ ok: false, error: "تعذر الاتصال ببوابة Paymob حالياً" });
  }
});

app.get("/api/orders/status", async (req, res) => {
  if (!requireFirebase(res)) return;
  const code = String(req.query.code || "").trim();
  if (!code) return res.status(400).json({ ok: false, error: "رقم الطلب غير موجود" });
  const snap = await db.collection("orders").where("orderCode", "==", code).limit(1).get();
  if (snap.empty) return res.status(404).json({ ok: false, error: "الطلب غير موجود" });
  const d = snap.docs[0].data();
  res.json({ ok: true, order: { orderCode: d.orderCode, paymentStatus: d.paymentStatus, status: d.status, total: d.total } });
});

app.get("/api/orders/track", async (req, res) => {
  if (!requireFirebase(res)) return;
  const orderCode = String(req.query.code || "").trim();
  const phone = String(req.query.phone || "").trim();
  if (!orderCode || !phone) return res.status(400).json({ ok: false, error: "اكتب رقم الطلب ورقم الهاتف" });
  try {
    const snap = await db.collection("orders").where("orderCode", "==", orderCode).limit(1).get();
    if (snap.empty) return res.status(404).json({ ok: false, error: "لم يتم العثور على الطلب" });
    const data = snap.docs[0].data();
    if (!String(data.phone || "").replace(/\D/g, "").endsWith(phone.replace(/\D/g, ""))) return res.status(403).json({ ok: false, error: "رقم الهاتف غير مطابق" });
    res.json({ ok: true, order: { orderCode: data.orderCode, productName: data.productName, color: data.color, size: data.size, quantity: data.quantity, total: data.total, status: data.status, paymentMethod: data.paymentMethod, paymentStatus: data.paymentStatus, createdAt: stamp(data.createdAt) } });
  } catch {
    res.status(500).json({ ok: false, error: "تعذر تتبع الطلب الآن" });
  }
});

app.get("/api/admin/qr-coupons", requireAdmin, async (req, res) => {
  try {
    const snap = await db.collection("qrCouponEmailClaims").get();
    const claims = snap.docs.map(d => { const x=d.data(); return {id:d.id, email:x.email || "", code:x.code || "", uid:x.uid || "", createdAt:stamp(x.createdAt)}; }).sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
    res.json({ok:true, claims});
  } catch(error) { console.error("QR admin list failed:",error.message); res.status(500).json({ok:false,error:"تعذر تحميل تسجيلات كوبونات QR"}); }
});

app.get("/api/admin/orders", requireAdmin, async (req, res) => {
  const snap = await db.collection("orders").get();
  const orders = snap.docs.map(serializeDoc).sort((a, b) => Number(b.createdAt?.seconds || 0) - Number(a.createdAt?.seconds || 0));
  res.json({ ok: true, orders });
});

app.patch("/api/admin/orders/:id", requireAdmin, async (req, res) => {
  const allowedStatuses = ["جديد", "قيد التجهيز", "تم الشحن", "تم التوصيل", "ملغي", "مرتجع"];
  const allowedPayments = ["pending", "paid", "failed", "refunded"];
  const patch = {};
  if (allowedStatuses.includes(req.body?.status)) patch.status = req.body.status;
  if (allowedPayments.includes(req.body?.paymentStatus)) patch.paymentStatus = req.body.paymentStatus;
  patch.updatedAt = admin.firestore.FieldValue.serverTimestamp();
  await db.collection("orders").doc(req.params.id).update(patch);
  if (patch.status === "تم التوصيل") await accrueDesignCommission(req.params.id).catch(e => console.error("commission", e.message));
  res.json({ ok: true });
});

app.post("/api/visits", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const key = new Date().toISOString().slice(0, 10);
    await db.collection("analytics").doc(key).set({ visits: admin.firestore.FieldValue.increment(1), updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    res.json({ ok: true });
  } catch { res.status(500).json({ ok: false }); }
});

app.get("/api/admin/stats", requireAdmin, async (req, res) => {
  try {
    const [productsSnap, ordersSnap, analyticsSnap, couponsSnap] = await Promise.all([db.collection("products").get(), db.collection("orders").get(), db.collection("analytics").get(), db.collection("coupons").get()]);
    const products=productsSnap.docs.map(d=>d.data()), orders=ordersSnap.docs.map(d=>d.data()), coupons=couponsSnap.docs.map(d=>d.data());
    let sales=0,paid=0,paidOrders=0,pending=0,cancelled=0,refunded=0,visits=0,stockPieces=0,todayOrders=0,todaySales=0; const today=new Date(); today.setHours(0,0,0,0);
    for(const p of products){for(const colors of Object.values(p.stock||{}))for(const q of Object.values(colors||{}))stockPieces+=Number(q||0);}
    for(const o of orders){const total=Number(o.total||0);sales+=total;if(o.paymentStatus==='paid'){paid+=total;paidOrders++;}if(o.paymentStatus==='pending')pending++;if(o.status==='ملغي')cancelled++;if(o.paymentStatus==='refunded'||o.status==='مرتجع')refunded++;const created=o.createdAt?.seconds?o.createdAt.seconds*1000:0;if(created>=today.getTime()){todayOrders++;todaySales+=total;}}
    analyticsSnap.forEach(doc=>visits+=Number(doc.data().visits||0));
    const activeProducts=products.filter(p=>p.active!==false).length; const outOfStock=products.filter(p=>Object.values(p.stock||{}).every(c=>Object.values(c||{}).every(q=>Number(q||0)<=0))).length; const couponUses=coupons.reduce((a,c)=>a+Number(c.usedCount||0),0); const avgOrder=orders.length?sales/orders.length:0;
    res.json({ok:true,stats:{products:productsSnap.size,activeProducts,orders:orders.length,paidOrders,sales,paidSales:paid,pendingOrders:pending,cancelledOrders:cancelled,refundedOrders:refunded,visits,stockPieces,outOfStock,todayOrders,todaySales,avgOrder,coupons:coupons.length,couponUses}});
  } catch { res.status(500).json({ ok: false, error: "فشل تحميل الإحصائيات" }); }
});

app.post("/api/paymob/webhook", async (req, res) => {
  if (!paymobConfigured()) return res.status(503).json({ ok: false, error: "Paymob غير مُعد" });
  const obj = req.body?.obj;
  const receivedHmac = String(req.query?.hmac || "");
  if (!verifyPaymobHmac(obj, receivedHmac)) return res.status(401).json({ ok: false, error: "Invalid Paymob HMAC" });
   const merchantOrderId=String(obj?.order?.merchant_order_id||"").trim();
   const paymobOrderId=String(obj?.order?.id||"").trim();
   if(!merchantOrderId&&!paymobOrderId)return res.status(400).json({ok:false,error:"Paymob order reference missing"});
   try {
     let snap=merchantOrderId?await db.collection("orders").where("orderCode","==",merchantOrderId).limit(1).get():{empty:true,docs:[]};
     if(snap.empty&&paymobOrderId){ snap=await db.collection("orders").where("paymobOrderId","==",Number(paymobOrderId)).limit(1).get(); if(snap.empty)snap=await db.collection("orders").where("paymobOrderId","==",paymobOrderId).limit(1).get(); }
     if(snap.empty)return res.status(404).json({ok:false,error:"AXEL order not found"});
    const orderRef = snap.docs[0].ref;
    const current = snap.docs[0].data();
    const success = obj.success === true && obj.pending === false;
    const failed = obj.success === false && obj.pending === false;
    let changed = false;
    await db.runTransaction(async tx => {
      const fresh = await tx.get(orderRef);
      if (!fresh.exists) throw new Error("ORDER_NOT_FOUND");
      const order = fresh.data();
      const patch = { paymobTransactionId: obj.id || null, paymobOrderId: obj.order?.id || null, updatedAt: admin.firestore.FieldValue.serverTimestamp() };
      if (success && order.paymentStatus !== "paid") { patch.paymentStatus = "paid"; patch.status = order.status === "ملغي" ? "جديد" : order.status; changed = true; }
      else if (failed && order.paymentStatus !== "failed") {
        patch.paymentStatus = "failed"; patch.status = "ملغي";
        if (!order.stockRestored) {
          if (order.couponCode) { const couponRef=db.collection("coupons").doc(String(order.couponCode).toUpperCase()); const couponSnap=await tx.get(couponRef); if(couponSnap.exists) tx.update(couponRef,{usedCount:admin.firestore.FieldValue.increment(-1),updatedAt:admin.firestore.FieldValue.serverTimestamp()}); }
          const restoreItems=Array.isArray(order.items)&&order.items.length?order.items:[{productId:order.productId,color:order.color,size:order.size,quantity:order.quantity}];
          for(const it of restoreItems){const productRef=db.collection("products").doc(it.productId);const productSnap=await tx.get(productRef);if(productSnap.exists){const product=productSnap.data();const stock=structuredClone(product.stock||{});stock[it.color]=stock[it.color]||{};stock[it.color][it.size]=Number(stock[it.color][it.size]||0)+Number(it.quantity||0);tx.update(productRef,{stock,updatedAt:admin.firestore.FieldValue.serverTimestamp()});}}
          patch.stockRestored = true;
        }
        changed = true;
      }
      tx.update(orderRef, patch);
    });
    // Telegram is for confirmed paid orders only; failed/pending attempts must not trigger a new-order message.
    if (changed && success) { const paidOrder = { ...current, paymentStatus: "paid", status: current.status }; await notifyTelegram(paidOrder); await notifyWhatsApp(paidOrder); }
    res.json({ ok: true, received: true });
  } catch (error) {
    console.error("Paymob webhook error", error.message);
    res.status(500).json({ ok: false, error: "تعذر تحديث حالة الطلب" });
  }
});


// ================= AXEL V30: COMMUNITY DESIGNS + SIZE/DESIGNER TOOL + META CAPI =================
const DESIGN_COMMISSION = Number(env("DESIGN_COMMISSION", "0.07"));
const DESIGN_SALES_CAP = Number(env("DESIGN_SALES_CAP", "10"));
const cl = n => Math.max(0, Math.min(100, Number(n) || 0));
const cleanTxt = (v, n) => String(v || "").replace(/[<>]/g, "").trim().slice(0, n);
const designHits = new Map();
const dsn = d => { const x = d.data(); return { id: d.id, ...x, createdAt: x.createdAt?.toMillis?.() || 0, updatedAt: undefined }; };

app.post("/api/designs", upload.single("file"), async (req, res) => {
  if (!requireFirebase(res)) return;
  if (!isImageKitConfigured()) return res.status(503).json({ ok: false, error: "رفع الصور غير مفعّل" });
  const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim(), now = Date.now();
  const hits = (designHits.get(ip) || []).filter(t => now - t < 3600000);
  if (hits.length >= 8) return res.status(429).json({ ok: false, error: "حاولت كتير، جرّب بعد شوية" });
  hits.push(now); designHits.set(ip, hits);
  const f = req.file;
  if (!f || !/^image\/(png|jpe?g|webp)$/.test(f.mimetype)) return res.status(400).json({ ok: false, error: "ارفع صورة PNG أو JPG أو WEBP" });
  if (f.size > 5 * 1024 * 1024) return res.status(400).json({ ok: false, error: "حجم الصورة أكبر من 5 ميجا" });
  const b = req.body || {}, pub = b.visibility === "public";
  const name = cleanTxt(b.name, 60), designerName = cleanTxt(b.designerName, 60), designerPhone = cleanTxt(b.designerPhone, 20), designerEmail = cleanTxt(b.designerEmail, 120);
  if (pub && (!name || !designerName || !/^[0-9+\s-]{8,20}$/.test(designerPhone) || b.rights !== "1"))
    return res.status(400).json({ ok: false, error: "اكتب اسم التصميم واسمك ورقم موبايلك ووافق على إقرار الحقوق" });
  try {
    const up = await imagekit.upload({ file: f.buffer.toString("base64"), fileName: f.originalname || "design.png", folder: "/axel/community", useUniqueFileName: true, tags: ["axel-design"] });
    const ref = await db.collection("communityDesigns").add({
      name: name || "تصميم خاص", imageUrl: up.url, fileId: up.fileId, visibility: pub ? "public" : "private", status: pub ? "pending" : "private",
      designerName, designerPhone, designerEmail: cleanTxt(b.designerEmail, 120), salesCounted: 0, earnings: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    if (pub) await notifyTelegram({ type: "design", imageUrl: up.url, text: ["🎨 تصميم جديد من عميل - AXEL", `اسم التصميم: ${name}`, `المصمم: ${designerName}`, `الموبايل: ${designerPhone}`, designerEmail ? `الإيميل: ${designerEmail}` : "", `رقم التصميم: ${ref.id}`, "الحالة: في انتظار مراجعتك (designs-admin.html)"].filter(Boolean).join("\n") });
    res.status(201).json({ ok: true, id: ref.id, status: pub ? "pending" : "private" });
  } catch (e) { console.error("design upload", e.message); res.status(500).json({ ok: false, error: "تعذر رفع التصميم" }); }
});

app.get("/api/designs", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const snap = await db.collection("communityDesigns").where("status", "==", "approved").limit(80).get();
    const designs = snap.docs.map(dsn).sort((a, b) => b.createdAt - a.createdAt).map(x => ({ id: x.id, name: x.name, imageUrl: x.imageUrl, designerName: x.designerName }));
    res.json({ ok: true, designs });
  } catch { res.status(500).json({ ok: false, error: "تعذر تحميل التصميمات" }); }
});

app.post("/api/designs/mine", async (req, res) => {
  if (!requireFirebase(res)) return;
  try {
    const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(x => String(x || "")).filter(x => /^[A-Za-z0-9]{10,40}$/.test(x)))].slice(0, 40);
    if (!ids.length) return res.json({ ok: true, designs: [] });
    const snaps = await db.getAll(...ids.map(id => db.collection("communityDesigns").doc(id)));
    const designs = snaps.filter(x => x.exists).map(dsn).sort((a, b) => b.createdAt - a.createdAt).map(x => ({ id: x.id, name: x.name, imageUrl: x.imageUrl, status: x.status, visibility: x.visibility, salesCounted: Number(x.salesCounted || 0), earnings: Number(x.earnings || 0), createdAt: x.createdAt }));
    res.json({ ok: true, designs });
  } catch (e) { console.error("designs mine", e.message); res.status(500).json({ ok: false, error: "تعذر تحميل تصاميمك" }); }
});

app.get("/api/admin/designs", requireAdmin, async (req, res) => {
  try {
    const [ds, os] = await Promise.all([db.collection("communityDesigns").where("visibility", "==", "public").limit(300).get(), db.collection("orders").orderBy("createdAt", "desc").limit(150).get()]);
    const designs = ds.docs.map(dsn).sort((a, b) => b.createdAt - a.createdAt);
    const orders = os.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => (o.items || []).some(i => i.designId))
      .map(o => ({ id: o.id, orderCode: o.orderCode, status: o.status, paymentStatus: o.paymentStatus, customerName: o.customerName, phone: o.phone, items: (o.items || []).filter(i => i.designId) }));
    res.json({ ok: true, designs, orders, commission: DESIGN_COMMISSION, cap: DESIGN_SALES_CAP });
  } catch (e) { console.error(e.message); res.status(500).json({ ok: false, error: "تعذر التحميل" }); }
});

app.patch("/api/admin/designs/:id", requireAdmin, async (req, res) => {
  const st = req.body?.status;
  if (!["approved", "rejected"].includes(st)) return res.status(400).json({ ok: false, error: "حالة غير صالحة" });
  await db.collection("communityDesigns").doc(req.params.id).update({ status: st, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  res.json({ ok: true });
});

// Commission: 7% of item value, only for the first 10 units sold per approved public design, accrued once when the order is delivered.
async function accrueDesignCommission(orderId) {
  const oref = db.collection("orders").doc(orderId);
  await db.runTransaction(async tx => {
    const os = await tx.get(oref); if (!os.exists) return;
    const o = os.data(); if (o.commissionProcessed) return;
    const lines = (o.items || []).filter(i => i.designId); if (!lines.length) return;
    const refs = lines.map(i => db.collection("communityDesigns").doc(i.designId));
    const snaps = []; for (const r of refs) snaps.push(await tx.get(r));
    const acc = {}, rec = [];
    lines.forEach((l, i) => {
      const s = snaps[i]; if (!s.exists) return; const d = s.data(); if (d.status !== "approved") return;
      const cur = acc[l.designId] || { sold: Number(d.salesCounted || 0), earn: Number(d.earnings || 0), ref: refs[i] };
      const units = Math.min(Math.max(0, DESIGN_SALES_CAP - cur.sold), Number(l.quantity || 1));
      acc[l.designId] = cur; if (units <= 0) return;
      const amount = Math.round(units * Number(l.unitPrice || 0) * DESIGN_COMMISSION * 100) / 100;
      cur.sold += units; cur.earn = Math.round((cur.earn + amount) * 100) / 100; rec.push({ designId: l.designId, units, amount });
    });
    for (const id in acc) tx.update(acc[id].ref, { salesCounted: acc[id].sold, earnings: acc[id].earn, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    tx.update(oref, { commissionProcessed: true, commissions: rec });
  });
}

// ---------- META CONVERSIONS API (server-side, deduplicated with the browser Pixel by event_id) ----------
const META_PIXEL_ID = env("META_PIXEL_ID", "1666203224961839");
const sha = v => crypto.createHash("sha256").update(String(v || "").trim().toLowerCase()).digest("hex");
const egPhone = p => { let d = String(p || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "20" + d.slice(1); return d; };
const CAPI_EVENTS = ["ViewContent", "AddToCart", "InitiateCheckout", "Purchase", "CustomizeProduct"];
function pickCd(c) {
  c = c && typeof c === "object" ? c : {}; const o = {};
  if (Number.isFinite(Number(c.value))) o.value = Number(c.value);
  o.currency = "EGP"; if (c.content_name) o.content_name = cleanTxt(c.content_name, 120); if (c.content_type) o.content_type = "product";
  if (Array.isArray(c.content_ids)) o.content_ids = c.content_ids.slice(0, 30).map(String);
  if (Array.isArray(c.contents)) o.contents = c.contents.slice(0, 30).map(x => ({ id: String(x.id), quantity: Number(x.quantity || 1) }));
  if (c.num_items) o.num_items = Number(c.num_items) || 1; return o;
}
app.post("/api/meta/event", async (req, res) => {
  const token = env("META_CAPI_TOKEN"); if (!token) return res.json({ ok: false, skipped: true });
  try {
    const b = req.body || {}; if (!CAPI_EVENTS.includes(b.event_name) || !b.event_id) return res.status(400).json({ ok: false });
    const user = { client_ip_address: String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim(), client_user_agent: String(req.headers["user-agent"] || "") };
    if (b.fbp) user.fbp = String(b.fbp).slice(0, 120); if (b.fbc) user.fbc = String(b.fbc).slice(0, 200);
    const cd = pickCd(b.custom_data);
    if (b.event_name === "Purchase") {
      if (!requireFirebase(res)) return;
      const snap = await db.collection("orders").where("orderCode", "==", String(b.order_id || "")).limit(1).get();
      if (snap.empty) return res.status(404).json({ ok: false });
      const o = snap.docs[0].data();
      if (!(o.paymentStatus === "paid" || o.paymentMethod === "cod") || o.status === "ملغي") return res.json({ ok: false });
      user.em = [sha(o.email)]; user.ph = [sha(egPhone(o.phone))]; user.country = [sha("eg")];
      const it = o.items || [];
      Object.assign(cd, { value: Number(o.total || 0), currency: "EGP", order_id: o.orderCode, content_type: "product", content_ids: it.map(i => String(i.productId)), contents: it.map(i => ({ id: String(i.productId), quantity: Number(i.quantity || 1) })), num_items: it.reduce((a, i) => a + Number(i.quantity || 0), 0) });
    }
    const payload = { data: [{ event_name: b.event_name, event_time: Math.floor(Date.now() / 1000), event_id: String(b.event_id), action_source: "website", event_source_url: String(b.url || "").slice(0, 500), user_data: user, custom_data: cd }] };
    if (env("META_TEST_EVENT_CODE")) payload.test_event_code = env("META_TEST_EVENT_CODE");
    const r = await fetch(`https://graph.facebook.com/${env("META_GRAPH_VERSION", "v21.0")}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!r.ok) console.error("CAPI", r.status, await r.text());
    res.json({ ok: r.ok });
  } catch (e) { console.error("CAPI error", e.message); res.status(500).json({ ok: false }); }
});

app.use(express.static(__dirname, { index: "index.html", extensions: ["html"], setHeaders(res){ res.setHeader("Cache-Control", "no-cache, must-revalidate"); } }));
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ ok: false, error: "API endpoint غير موجود" });
  res.sendFile(path.join(__dirname, "index.html"));
});

// Vercel imports the Express app as a serverless function.
// Keep local development working with `npm start`.
if (!process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AXEL final backend running on port ${PORT}`);
    console.log(`ImageKit: ${isImageKitConfigured() ? "configured" : "missing config"}`);
    console.log(`Firebase Admin: ${firebaseReady ? "configured" : "missing config"}`);
  });
}

export default app;
