"use client";

import { useState, useTransition } from "react";
import { placeRestaurantOrder } from "@/app/actions/restaurant";
import { restaurantIcon } from "@/lib/restaurant-icons";

type MenuItem = {
  id: string;
  name: string;
  unit: string;
  retailPrice: number;
  requiresClient: boolean;
  available: number;
};

type CartItem = {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  total: number;
};

const CATEGORIES = [
  { label: "Băuturi", names: ["Apă", "Cafea", "Ceai negru", "Lapte", "Limonadă", "Suc de mere", "Suc de pere", "Suc de prune", "Suc de fructe"] },
  { label: "Mâncare", names: ["Burger", "HotDog", "Pizza", "Gogoașă", "Înghețată", "Salată de fructe"] },
  { label: "Pește", names: ["Sturion", "Sturion prăjit", "Somn de munte prăjit", "Crap prăjit", "Scrumbie prăjită", "Ton prăjit", "Doradă prăjită"] },
  { label: "Sushi", names: ["Sushi din crap", "Sushi din ton"] },
  { label: "Fructe de mare", names: ["Homar la tigaie", "Stridii la tigaie"] },
  { label: "Alcool", names: ["Pahar cu vin", "Pahar cu șampanie", "Pahar cu whisky"] },
];

const s = {
  card: { background: "#111", borderRadius: 14, padding: "1.25rem", marginBottom: 16, border: "1px solid #1e1e1e" } as React.CSSProperties,
  catTitle: { fontSize: 10, letterSpacing: 3, textTransform: "uppercase" as const, color: "#c9a84c", marginBottom: 10, fontWeight: 700 },
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid #1a1a1a" } as React.CSSProperties,
  name: { fontSize: 14, display: "flex", alignItems: "center", gap: 8 } as React.CSSProperties,
  price: { fontSize: 13, color: "#c9a84c", fontWeight: 600, marginLeft: 8 },
  avail: { fontSize: 11, color: "#555" },
  qtyBox: { display: "flex", alignItems: "center", gap: 8 } as React.CSSProperties,
  qtyBtn: { width: 28, height: 28, borderRadius: 6, border: "1px solid #333", background: "#1a1a1a", color: "#fff", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" } as React.CSSProperties,
  qtyNum: { fontSize: 14, minWidth: 20, textAlign: "center" as const, color: "#fff" },
  input: { width: "100%", padding: "10px 14px", borderRadius: 8, border: "1px solid #333", background: "#1a1a1a", color: "#fff", fontSize: 14, outline: "none", marginTop: 6 } as React.CSSProperties,
  label: { fontSize: 12, color: "#888", display: "block" as const },
  btn: { width: "100%", padding: "14px", borderRadius: 10, border: "none", background: "#c9a84c", color: "#0a0a0f", fontWeight: 800, fontSize: 15, cursor: "pointer", marginTop: 8 } as React.CSSProperties,
  btnDisabled: { width: "100%", padding: "14px", borderRadius: 10, border: "none", background: "#2a2a1a", color: "#666", fontWeight: 800, fontSize: 15, cursor: "not-allowed", marginTop: 8 } as React.CSSProperties,
  error: { color: "#e06060", fontSize: 13, marginTop: 6 },
  total: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderTop: "2px solid #2a2a1a", marginTop: 8 } as React.CSSProperties,
};

export default function MenuOrderForm({ menu }: { menu: MenuItem[] }) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [clientName, setClientName] = useState("");
  const [tableNote, setTableNote] = useState("");
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function setQty(productId: string, qty: number) {
    const item = menu.find((m) => m.id === productId);
    if (!item) return;
    const clamped = Math.min(Math.max(0, qty), item.available);
    setCart((prev) => {
      const next = { ...prev };
      if (clamped === 0) delete next[productId];
      else next[productId] = clamped;
      return next;
    });
  }

  const cartItems: CartItem[] = Object.entries(cart)
    .map(([productId, quantity]) => {
      const p = menu.find((m) => m.id === productId)!;
      return { productId, name: p.name, unit: p.unit, unitPrice: p.retailPrice, quantity, total: Math.round(quantity * p.retailPrice) };
    });

  const orderTotal = cartItems.reduce((s, i) => s + i.total, 0);
  const hasRequiresClient = cartItems.some((i) => menu.find((m) => m.id === i.productId)?.requiresClient);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!cartItems.length) { setError("Coșul este gol."); return; }
    if (hasRequiresClient && !clientName.trim()) { setError("Comanda conține homar — numele clientului este obligatoriu."); return; }
    start(async () => {
      const r = await placeRestaurantOrder({
        clientName: clientName || undefined,
        tableNote: tableNote || undefined,
        items: cartItems.map((i) => ({ productId: i.productId, quantity: i.quantity, unitPrice: i.unitPrice, total: i.total, productName: i.name, unit: i.unit })),
      });
      if (r.error) { setError(r.error); return; }
      setOrderId(r.orderId ?? "ok");
    });
  }

  if (orderId) {
    return (
      <div style={s.card}>
        <div style={{ textAlign: "center", padding: "2rem 0" }}>
          <p style={{ fontSize: 48, marginBottom: 16 }}>✅</p>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Comandă plasată!</h2>
          <p style={{ color: "#888", fontSize: 14 }}>Un angajat va prelua comanda în scurt timp.</p>
          {clientName && <p style={{ color: "#c9a84c", marginTop: 8, fontSize: 13 }}>Client: {clientName}</p>}
          <p style={{ color: "#555", fontSize: 11, marginTop: 16 }}>#{orderId.slice(-8).toUpperCase()}</p>
          <button onClick={() => { setOrderId(null); setCart({}); setClientName(""); setTableNote(""); }} style={{ ...s.btn, marginTop: 20, width: "auto", padding: "10px 24px" }}>
            Comandă nouă
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit}>
      {/* Menu by category */}
      {CATEGORIES.map((cat) => {
        const items = menu.filter((m) => cat.names.includes(m.name));
        if (!items.length) return null;
        return (
          <div key={cat.label} style={s.card}>
            <div style={s.catTitle}>{cat.label}</div>
            {items.map((item) => (
              <div key={item.id} style={{ ...s.row, borderBottom: items[items.length - 1].id === item.id ? "none" : "1px solid #1a1a1a" }}>
                <div>
                  <div style={s.name}>
                    <span>{restaurantIcon(item.name)}</span>
                    <span>{item.name}</span>
                    {item.requiresClient && <span style={{ fontSize: 10, color: "#e06060" }}>★</span>}
                  </div>
                  <span style={s.price}>${item.retailPrice.toLocaleString("ro-RO")}</span>
                  {item.unit === "kg" && <span style={{ ...s.price, fontSize: 10, color: "#555" }}>/kg</span>}
                  <span style={{ ...s.avail, marginLeft: 8 }}>disp: {item.available} {item.unit}</span>
                </div>
                <div style={s.qtyBox}>
                  <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, (cart[item.id] ?? 0) - 1)}>−</button>
                  <span style={s.qtyNum}>{cart[item.id] ?? 0}</span>
                  <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, (cart[item.id] ?? 0) + 1)}>+</button>
                </div>
              </div>
            ))}
          </div>
        );
      })}

      {/* Produse necategorizate */}
      {(() => {
        const known = CATEGORIES.flatMap((c) => c.names);
        const other = menu.filter((m) => !known.includes(m.name));
        if (!other.length) return null;
        return (
          <div style={s.card}>
            <div style={s.catTitle}>Alte produse</div>
            {other.map((item) => (
              <div key={item.id} style={{ ...s.row, borderBottom: other[other.length - 1].id === item.id ? "none" : "1px solid #1a1a1a" }}>
                <div>
                  <div style={s.name}><span>{restaurantIcon(item.name)}</span><span>{item.name}</span></div>
                  <span style={s.price}>${item.retailPrice.toLocaleString("ro-RO")}</span>
                  <span style={{ ...s.avail, marginLeft: 8 }}>disp: {item.available} {item.unit}</span>
                </div>
                <div style={s.qtyBox}>
                  <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, (cart[item.id] ?? 0) - 1)}>−</button>
                  <span style={s.qtyNum}>{cart[item.id] ?? 0}</span>
                  <button type="button" style={s.qtyBtn} onClick={() => setQty(item.id, (cart[item.id] ?? 0) + 1)}>+</button>
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Coș + detalii */}
      {cartItems.length > 0 && (
        <div style={s.card}>
          <div style={s.catTitle}>Comanda ta</div>
          {cartItems.map((item) => (
            <div key={item.productId} style={s.row}>
              <span style={{ fontSize: 13 }}>{restaurantIcon(item.name)} {item.name} × {item.quantity} {item.unit}</span>
              <span style={s.price}>${item.total.toLocaleString("ro-RO")}</span>
            </div>
          ))}
          <div style={s.total}>
            <span style={{ fontWeight: 700 }}>TOTAL</span>
            <span style={{ fontSize: 20, fontWeight: 900, color: "#c9a84c" }}>${orderTotal.toLocaleString("ro-RO")}</span>
          </div>
        </div>
      )}

      {/* Client + masă */}
      <div style={s.card}>
        <label style={s.label}>
          {hasRequiresClient ? "Nume client (obligatoriu — conține homar ★)" : "Nume client (opțional)"}
        </label>
        <input style={s.input} value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Prenume Nume" required={hasRequiresClient} />
        <label style={{ ...s.label, marginTop: 14 }}>Locație / notă masă (opțional)</label>
        <input style={s.input} value={tableNote} onChange={(e) => setTableNote(e.target.value)} placeholder="ex. Masa 5, Terasă..." />
        {error && <p style={s.error}>{error}</p>}
        <button type="submit" style={cartItems.length ? s.btn : s.btnDisabled} disabled={!cartItems.length || pending}>
          {pending ? "Se trimite..." : `Plasează comanda — $${orderTotal.toLocaleString("ro-RO")}`}
        </button>
        <p style={{ fontSize: 10, color: "#555", textAlign: "center", marginTop: 8 }}>★ Homarul necesită înregistrarea numelui clientului</p>
      </div>
    </form>
  );
}
