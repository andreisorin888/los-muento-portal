"use client";

import { useState, useTransition } from "react";
import { Fish, Plus, Edit2, Package, TrendingUp, History, Users, Check, X, LayoutDashboard, FileText, Trash2, BookOpen, ShoppingBag, Refrigerator, RefreshCw } from "lucide-react";
import {
  saveFishProduct,
  toggleFishProduct,
  distributeFishStock,
  logFishSale,
  correctFishStock,
  savePaymentNote,
  claimRestaurantOrder,
  cancelRestaurantOrder,
  completeRestaurantOrder,
  upsertCentralStock,
  type PaymentNoteItem,
} from "@/app/actions/restaurant";
import { Field } from "@/components/ui";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { restaurantIcon } from "@/lib/restaurant-icons";
import { useRouter } from "next/navigation";

type Product = {
  id: string;
  name: string;
  unit: string;
  wholesalePrice: number;
  retailPrice: number;
  requiresClient: boolean;
  isActive: boolean;
  sortOrder: number;
};

type StockItem = {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  retailPrice: number;
  requiresClient: boolean;
};

type MemberOption = { id: string; name: string; rankName: string };

type Sale = {
  id: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  total: number;
  clientName: string | null;
  note: string | null;
  saleDate: string;
};

type Movement = {
  id: string;
  memberName: string;
  productName: string;
  unit: string;
  quantity: number;
  type: string;
  note: string | null;
  createdByName: string;
  createdAt: string;
};

type Stats = {
  myTotals: { today: number; week: number; month: number; count: number };
  allTotals: { today: number; week: number; month: number; count: number } | null;
  memberRanking: { name: string; total: number; count: number }[];
  stockGlobal: { memberName: string; productName: string; unit: string; quantity: number }[];
  dailyChart: { labels: string[]; totals: number[] };
  homariSales: { id: string; memberName: string; productName: string; unit: string; quantity: number; total: number; clientName: string; saleDate: string }[];
};

type CustomerOrder = {
  id: string;
  status: string;
  clientName: string | null;
  tableNote: string | null;
  total: number;
  claimedByName: string | null;
  claimedAt: string | null;
  createdAt: string;
  items: { quantity: number; unitPrice: number; total: number; productName: string; unit: string }[];
};

type CentralStockRow = {
  productId: string;
  quantity: number;
  reservedQuantity: number;
  productName: string;
  unit: string;
};

type Props = {
  rankLevel: number;
  memberId: string;
  stats: Stats;
  products: Product[];
  myStocks: StockItem[];
  allMembers: MemberOption[];
  recentSales: Sale[];
  recentMovements: Movement[];
  activeOrders: CustomerOrder[];
  centralStockData: { rows: CentralStockRow[]; products: { id: string; name: string; unit: string }[] } | null;
};

type Tab = "dashboard" | "stoc" | "vanzare" | "nota" | "cheatsheet" | "comenzi" | "frigider" | "pret" | "distributie" | "istoric";

function icon(name: string) {
  return restaurantIcon(name);
}

const CHEAT_CATEGORIES = [
  { label: "Băuturi", names: ["Apă", "Cafea", "Ceai negru", "Lapte", "Limonadă", "Suc de mere", "Suc de pere", "Suc de prune", "Suc de fructe"] },
  { label: "Mâncare", names: ["Burger", "HotDog", "Pizza", "Gogoașă", "Înghețată", "Salată de fructe"] },
  { label: "Pește", names: ["Sturion", "Sturion prăjit", "Somn de munte prăjit", "Crap prăjit", "Scrumbie prăjită", "Ton prăjit", "Doradă prăjită"] },
  { label: "Sushi", names: ["Sushi din crap", "Sushi din ton"] },
  { label: "Fructe de mare", names: ["Homar la tigaie", "Stridii la tigaie"] },
  { label: "Alcool", names: ["Pahar cu vin", "Pahar cu șampanie", "Pahar cu whisky"] },
];

function fmt(n: number) {
  return `$${n}`;
}

function fmtQty(q: number, unit: string) {
  return `${q % 1 === 0 ? q : q.toFixed(2)} ${unit}`;
}

function typeColor(t: string) {
  if (t === "DISTRIBUTIE") return "text-emerald-400";
  if (t === "VANZARE") return "text-pink";
  if (t === "CORECTIE") return "text-gold";
  return "text-muted";
}

// ── Product form (Boss) ───────────────────────────────────────────────────────

function ProductForm({ product, onClose }: { product?: Product; onClose: () => void }) {
  const [name, setName] = useState(product?.name ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "kg");
  const [wholesale, setWholesale] = useState(String(product?.wholesalePrice ?? ""));
  const [retail, setRetail] = useState(String(product?.retailPrice ?? ""));
  const [requiresClient, setRequiresClient] = useState(product?.requiresClient ?? false);
  const [sortOrder, setSortOrder] = useState(String(product?.sortOrder ?? "0"));
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    start(async () => {
      const r = await saveFishProduct({
        id: product?.id,
        name,
        unit,
        wholesalePrice: parseInt(wholesale) || 0,
        retailPrice: parseInt(retail) || 0,
        requiresClient,
        sortOrder: parseInt(sortOrder) || 0,
      });
      if (r.error) { setError(r.error); return; }
      onClose();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Nume produs">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="ex. Somon, Homar..." />
          </Field>
        </div>
        <Field label="Unitate">
          <select className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="kg">kg</option>
            <option value="buc">buc</option>
            <option value="L">L</option>
          </select>
        </Field>
        <Field label="Ordine sortare">
          <input className="input" type="number" min="0" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </Field>
        <Field label="Preț angro ($)">
          <input className="input" type="number" min="0" value={wholesale} onChange={(e) => setWholesale(e.target.value)} required />
        </Field>
        <Field label="Preț retail ($)">
          <input className="input" type="number" min="0" value={retail} onChange={(e) => setRetail(e.target.value)} required />
        </Field>
      </div>
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input type="checkbox" className="h-4 w-4 rounded" checked={requiresClient} onChange={(e) => setRequiresClient(e.target.checked)} />
        <span className="text-sm">Necesită înregistrarea clientului (ex. homari)</span>
      </label>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn-ghost" onClick={onClose} disabled={pending}>Anulează</button>
        <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Se salvează..." : "Salvează"}</button>
      </div>
    </form>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function RestaurantForms({ rankLevel, memberId, stats, products, myStocks, allMembers, recentSales, recentMovements, activeOrders, centralStockData }: Props) {
  const isBoss = rankLevel >= 100;
  const isCapo = rankLevel >= 60;
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("dashboard");

  // Comenzi state
  const [orderPending, startOrder] = useTransition();
  const [orderMsg, setOrderMsg] = useState("");

  // Frigider state
  const [fridgeProductId, setFridgeProductId] = useState(centralStockData?.products[0]?.id ?? "");
  const [fridgeQty, setFridgeQty] = useState("");
  const [fridgeOk, setFridgeOk] = useState(false);
  const [fridgeError, setFridgeError] = useState("");
  const [fridgePending, startFridge] = useTransition();

  // Vânzare state
  const [saleProductId, setSaleProductId] = useState(myStocks[0]?.productId ?? "");
  const [saleQty, setSaleQty] = useState("");
  const [saleClient, setSaleClient] = useState("");
  const [saleNote, setSaleNote] = useState("");
  const [saleError, setSaleError] = useState("");
  const [saleOk, setSaleOk] = useState(false);
  const [salePending, startSale] = useTransition();

  const saleStock = myStocks.find((s) => s.productId === saleProductId);

  function submitSale(e: React.FormEvent) {
    e.preventDefault();
    setSaleError("");
    setSaleOk(false);
    startSale(async () => {
      const r = await logFishSale({
        productId: saleProductId,
        quantity: parseFloat(saleQty) || 0,
        clientName: saleClient || undefined,
        note: saleNote || undefined,
      });
      if (r.error) { setSaleError(r.error); return; }
      setSaleQty("");
      setSaleClient("");
      setSaleNote("");
      setSaleOk(true);
    });
  }

  // Distribuție state
  const [distMemberId, setDistMemberId] = useState(allMembers[0]?.id ?? "");
  const [distProductId, setDistProductId] = useState(products.find((p) => p.isActive)?.id ?? "");
  const [distQty, setDistQty] = useState("");
  const [distNote, setDistNote] = useState("");
  const [distError, setDistError] = useState("");
  const [distOk, setDistOk] = useState(false);
  const [distPending, startDist] = useTransition();

  function submitDist(e: React.FormEvent) {
    e.preventDefault();
    setDistError("");
    setDistOk(false);
    startDist(async () => {
      const r = await distributeFishStock({
        memberId: distMemberId,
        productId: distProductId,
        quantity: parseFloat(distQty) || 0,
        note: distNote || undefined,
      });
      if (r.error) { setDistError(r.error); return; }
      setDistQty("");
      setDistNote("");
      setDistOk(true);
    });
  }

  // Editare preț state
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [togglePending, startToggle] = useTransition();

  // Cheat sheet state
  const [cheatAngro, setCheatAngro] = useState(false);

  // Nota de plată state
  const [noteItems, setNoteItems] = useState<PaymentNoteItem[]>([]);
  const [noteClient, setNoteClient] = useState("");
  const [noteNote, setNoteNote] = useState("");
  const [noteProductId, setNoteProductId] = useState(products.find((p) => p.isActive)?.id ?? "");
  const [noteQty, setNoteQty] = useState("");
  const [noteError, setNoteError] = useState("");
  const [noteOk, setNoteOk] = useState(false);
  const [notePending, startNote] = useTransition();

  const noteTotal = noteItems.reduce((s, i) => s + i.total, 0);
  const hasHomarInNote = noteItems.some((i) => {
    const p = products.find((p) => p.id === i.productId);
    return p?.requiresClient;
  });

  function addNoteItem() {
    const product = products.find((p) => p.id === noteProductId);
    if (!product) return;
    const qty = parseFloat(noteQty);
    if (!qty || qty <= 0) return;
    setNoteItems((prev) => [
      ...prev,
      {
        productId: product.id,
        quantity: qty,
        unitPrice: product.retailPrice,
        total: Math.round(qty * product.retailPrice),
        productName: product.name,
        unit: product.unit,
      },
    ]);
    setNoteQty("");
  }

  function removeNoteItem(idx: number) {
    setNoteItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function submitNote(e: React.FormEvent) {
    e.preventDefault();
    setNoteError("");
    setNoteOk(false);
    if (!noteItems.length) { setNoteError("Adaugă cel puțin un produs."); return; }
    if (hasHomarInNote && !noteClient.trim()) { setNoteError("Nota conține homar — numele clientului este obligatoriu."); return; }
    startNote(async () => {
      const r = await savePaymentNote({ clientName: noteClient || undefined, note: noteNote || undefined, items: noteItems });
      if (r.error) { setNoteError(r.error); return; }
      setNoteItems([]);
      setNoteClient("");
      setNoteNote("");
      setNoteOk(true);
    });
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "comenzi", label: `Comenzi${activeOrders.length > 0 ? ` (${activeOrders.length})` : ""}` },
    { id: "stoc", label: "Stocul meu" },
    { id: "vanzare", label: "Înregistrează vânzare" },
    { id: "nota", label: "Notă de plată" },
    { id: "cheatsheet", label: "Cheat Sheet" },
    ...(isCapo ? [{ id: "frigider" as Tab, label: "Frigider" }] : []),
    ...(isBoss ? [{ id: "pret" as Tab, label: "Lista de prețuri" }] : []),
    ...(isCapo ? [{ id: "distributie" as Tab, label: "Distribuție stoc" }] : []),
    ...(isCapo ? [{ id: "istoric" as Tab, label: "Istoric mișcări" }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* Tab bar */}
      <div className="flex gap-1 p-1 rounded-xl bg-white/[.04] w-fit flex-wrap">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === t.id ? "bg-white/10 text-white" : "text-muted hover:text-white"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Dashboard ── */}
      {tab === "dashboard" && (
        <div className="space-y-6">
          {/* Stat cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: "Azi (al meu)", val: stats.myTotals.today },
              { label: "Săptămână", val: stats.myTotals.week },
              { label: "Luna curentă", val: stats.myTotals.month },
              { label: "Total tranzacții", val: stats.myTotals.count, money: false },
            ].map((c) => (
              <div key={c.label} className="h-card py-4 text-center">
                <p className="text-muted text-xs uppercase tracking-wider mb-1">{c.label}</p>
                <p className="text-2xl font-black text-gold">{c.money === false ? c.val : `$${c.val}`}</p>
              </div>
            ))}
          </div>

          {/* All totals (Capo+) */}
          {stats.allTotals && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: "Azi (total org)", val: stats.allTotals.today },
                { label: "Săptămână (org)", val: stats.allTotals.week },
                { label: "Luna (org)", val: stats.allTotals.month },
                { label: "Total tranz. (org)", val: stats.allTotals.count, money: false },
              ].map((c) => (
                <div key={c.label} className="h-card py-4 text-center">
                  <p className="text-muted text-xs uppercase tracking-wider mb-1">{c.label}</p>
                  <p className="text-2xl font-black text-violet">{c.money === false ? c.val : `$${c.val}`}</p>
                </div>
              ))}
            </div>
          )}

          {/* Bar chart ultimele 7 zile */}
          <div className="h-card">
            <p className="font-semibold mb-4 flex items-center gap-2"><TrendingUp className="h-4 w-4 text-pink" /> Vânzări ultimele 7 zile</p>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={stats.dailyChart.labels.map((l, i) => ({ name: l, total: stats.dailyChart.totals[i] }))}>
                <XAxis dataKey="name" tick={{ fill: "#9ca3af", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip formatter={(v: number) => [`$${v}`, "Total"]} contentStyle={{ background: "#1a1a2e", border: "1px solid #2d2d44", borderRadius: 8 }} />
                <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                  {stats.dailyChart.totals.map((_, i) => (
                    <Cell key={i} fill={i === stats.dailyChart.totals.length - 1 ? "#ec4899" : "#6d28d9"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Clasament membri (Capo+) */}
          {stats.memberRanking.length > 0 && (
            <div className="h-card">
              <p className="font-semibold mb-3 flex items-center gap-2"><Users className="h-4 w-4 text-violet" /> Clasament membri</p>
              <table className="w-full text-sm">
                <thead><tr><th className="th">#</th><th className="th">Membru</th><th className="th text-right">Vânzări</th><th className="th text-right">Total $</th></tr></thead>
                <tbody>
                  {stats.memberRanking.map((m, i) => (
                    <tr key={m.name} className="border-t border-panel/40">
                      <td className="td text-muted font-mono">{i + 1}</td>
                      <td className="td font-medium">{m.name}</td>
                      <td className="td text-right text-muted">{m.count}</td>
                      <td className="td text-right font-mono text-gold">${m.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Stoc global (Capo+) */}
          {stats.stockGlobal.length > 0 && (
            <div className="h-card">
              <p className="font-semibold mb-3 flex items-center gap-2"><Package className="h-4 w-4 text-pink" /> Stoc distribuit (global)</p>
              <table className="w-full text-sm">
                <thead><tr><th className="th">Membru</th><th className="th">Produs</th><th className="th text-right">Cantitate</th></tr></thead>
                <tbody>
                  {stats.stockGlobal.map((s, i) => (
                    <tr key={i} className="border-t border-panel/40">
                      <td className="td">{s.memberName}</td>
                      <td className="td text-muted">{icon(s.productName)} {s.productName}</td>
                      <td className="td text-right font-mono">{fmtQty(s.quantity, s.unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Homari (Capo+) */}
          {stats.homariSales.length > 0 && (
            <div className="h-card">
              <p className="font-semibold mb-3 flex items-center gap-2"><Fish className="h-4 w-4 text-gold" /> Evidență homari (clienți)</p>
              <table className="w-full text-sm">
                <thead><tr><th className="th">Data</th><th className="th">Vânzător</th><th className="th">Client</th><th className="th text-right">Cant.</th><th className="th text-right">Total</th></tr></thead>
                <tbody>
                  {stats.homariSales.map((s) => (
                    <tr key={s.id} className="border-t border-panel/40">
                      <td className="td font-mono text-xs text-muted">{new Date(s.saleDate).toLocaleDateString("ro-RO")}</td>
                      <td className="td">{s.memberName}</td>
                      <td className="td font-medium">{s.clientName}</td>
                      <td className="td text-right font-mono">{fmtQty(s.quantity, s.unit)}</td>
                      <td className="td text-right font-mono text-gold">${s.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Notă de plată ── */}
      {tab === "nota" && (
        <div className="h-card max-w-2xl space-y-5">
          <h2 className="font-semibold text-lg flex items-center gap-2"><FileText className="h-5 w-5 text-gold" /> Notă de plată</h2>

          {/* Adaugă produs în coș */}
          <div className="flex gap-2 items-end flex-wrap">
            <div className="flex-1 min-w-[160px]">
              <Field label="Produs">
                <select className="input" value={noteProductId} onChange={(e) => setNoteProductId(e.target.value)}>
                  {products.filter((p) => p.isActive).map((p) => (
                    <option key={p.id} value={p.id}>{icon(p.name)} {p.name} — ${p.retailPrice}/{p.unit}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Cantitate">
              <input className="input w-28" type="number" min="0.01" step="0.01" value={noteQty} onChange={(e) => setNoteQty(e.target.value)} placeholder="0" />
            </Field>
            <button type="button" className="btn-primary mb-0.5" onClick={addNoteItem} disabled={!noteQty || parseFloat(noteQty) <= 0}>
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Preview notă */}
          {noteItems.length > 0 && (
            <div className="rounded-xl border border-panel bg-white/[.02] overflow-hidden">
              <div className="px-4 py-3 border-b border-panel/60 text-xs text-muted uppercase tracking-wider font-semibold">
                Notă de plată — {new Date().toLocaleDateString("ro-RO")}
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-panel/40">
                    <th className="th">Produs</th>
                    <th className="th text-right">Cant.</th>
                    <th className="th text-right">Preț</th>
                    <th className="th text-right">Total</th>
                    <th className="th w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {noteItems.map((item, idx) => (
                    <tr key={idx} className="border-t border-panel/30">
                      <td className="td font-medium">{icon(item.productName)} {item.productName}</td>
                      <td className="td text-right font-mono">{fmtQty(item.quantity, item.unit)}</td>
                      <td className="td text-right font-mono text-muted">${item.unitPrice}/{item.unit}</td>
                      <td className="td text-right font-mono text-gold">${item.total}</td>
                      <td className="td">
                        <button type="button" onClick={() => removeNoteItem(idx)} className="text-muted hover:text-rose-400 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-panel">
                    <td colSpan={3} className="td text-right font-bold">TOTAL</td>
                    <td className="td text-right font-black text-gold text-base">${noteTotal}</td>
                    <td className="td"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {/* Client + notă */}
          <form onSubmit={submitNote} className="space-y-3">
            <Field label={`Nume client${hasHomarInNote ? " (obligatoriu — conține homar)" : " (opțional)"}`}>
              <input
                className="input"
                value={noteClient}
                onChange={(e) => setNoteClient(e.target.value)}
                placeholder="Prenume Nume"
                required={hasHomarInNote}
              />
            </Field>
            <Field label="Notă (opțional)">
              <input className="input" value={noteNote} onChange={(e) => setNoteNote(e.target.value)} placeholder="ex. Plătit în avans" />
            </Field>
            {noteError && <p className="text-sm text-rose-400">{noteError}</p>}
            {noteOk && <p className="text-sm text-emerald-400 flex items-center gap-1"><Check className="h-4 w-4" /> Notă salvată și trimisă pe Discord!</p>}
            <button type="submit" className="btn-gold w-full" disabled={notePending || !noteItems.length}>
              {notePending ? "Se trimite..." : "Salvează și trimite pe Discord"}
            </button>
          </form>
        </div>
      )}

      {/* ── Comenzi clienți ── */}
      {tab === "comenzi" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-pink" /> Comenzi active
            </h2>
            <div className="flex items-center gap-2">
              <a href="/meniu" target="_blank" rel="noopener noreferrer" className="btn-ghost text-xs flex items-center gap-1">
                🌐 Pagină publică meniu
              </a>
              <button className="btn-ghost text-xs flex items-center gap-1" onClick={() => { setOrderMsg(""); router.refresh(); }}>
                <RefreshCw className="h-3 w-3" /> Reîncarcă
              </button>
            </div>
          </div>

          {orderMsg && <p className="text-sm text-emerald-400 flex items-center gap-1"><Check className="h-4 w-4" /> {orderMsg}</p>}

          {activeOrders.length === 0 ? (
            <div className="h-card text-center py-8 text-muted">
              <ShoppingBag className="h-8 w-8 mx-auto mb-2 opacity-30" />
              <p>Nicio comandă activă momentan.</p>
              <p className="text-xs mt-1">Comenzile noi apar aici automat (reîncarcă pagina).</p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeOrders.map((order) => (
                <div key={order.id} className="h-card space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`badge text-xs font-semibold ${order.status === "NOUA" ? "text-pink" : "text-gold"}`}>
                          {order.status === "NOUA" ? "🆕 Nouă" : "🔄 Preluată"}
                        </span>
                        {order.claimedByName && <span className="text-xs text-muted">de {order.claimedByName}</span>}
                        <span className="text-xs text-muted font-mono">#{order.id.slice(-6).toUpperCase()}</span>
                      </div>
                      <p className="text-xs text-muted mt-1">
                        {new Date(order.createdAt).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" })}
                        {order.tableNote && ` · 📍 ${order.tableNote}`}
                        {order.clientName && ` · 👤 ${order.clientName}`}
                      </p>
                    </div>
                    <span className="font-black text-gold text-lg">${order.total}</span>
                  </div>

                  <div className="rounded-lg border border-panel/40 overflow-hidden">
                    {order.items.map((item, i) => (
                      <div key={i} className="flex items-center justify-between px-3 py-2 text-sm border-b border-panel/30 last:border-0">
                        <span>{icon(item.productName)} {item.productName} × {item.quantity} {item.unit}</span>
                        <span className="font-mono text-muted">${item.total}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 flex-wrap">
                    {order.status === "NOUA" && (
                      <button
                        className="btn-primary text-sm"
                        disabled={orderPending}
                        onClick={() => startOrder(async () => {
                          const r = await claimRestaurantOrder(order.id);
                          if (r.error) setOrderMsg(r.error);
                          else { setOrderMsg("Comandă preluată!"); router.refresh(); }
                        })}
                      >
                        Preia comanda
                      </button>
                    )}
                    {order.status === "PRELUATA" && (
                      <button
                        className="btn-gold text-sm"
                        disabled={orderPending}
                        onClick={() => startOrder(async () => {
                          const r = await completeRestaurantOrder(order.id);
                          if (r.error) setOrderMsg(r.error);
                          else { setOrderMsg("Comandă finalizată! Vânzarea a fost înregistrată."); router.refresh(); }
                        })}
                      >
                        <Check className="h-4 w-4" /> Finalizează
                      </button>
                    )}
                    <button
                      className="btn-danger text-sm"
                      disabled={orderPending}
                      onClick={() => startOrder(async () => {
                        const r = await cancelRestaurantOrder(order.id);
                        if (r.error) setOrderMsg(r.error);
                        else { setOrderMsg("Comandă anulată."); router.refresh(); }
                      })}
                    >
                      <X className="h-4 w-4" /> Anulează
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Frigider (stoc central) ── */}
      {tab === "frigider" && isCapo && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <Refrigerator className="h-5 w-5 text-violet" /> Frigider — stoc central
            </h2>
            <p className="text-xs text-muted">Stocul disponibil pentru comenzile din meniu</p>
          </div>

          {/* Adaugă / actualizează stoc */}
          {centralStockData && (
            <div className="h-card space-y-3 max-w-md">
              <h3 className="font-medium text-sm">Setează cantitate produs</h3>
              <Field label="Produs">
                <select className="input" value={fridgeProductId} onChange={(e) => setFridgeProductId(e.target.value)}>
                  {centralStockData.products.map((p) => (
                    <option key={p.id} value={p.id}>{icon(p.name)} {p.name} ({p.unit})</option>
                  ))}
                </select>
              </Field>
              <Field label="Cantitate disponibilă">
                <input className="input" type="number" min="0" step="0.01" value={fridgeQty} onChange={(e) => setFridgeQty(e.target.value)} placeholder="0" />
              </Field>
              {fridgeError && <p className="text-sm text-rose-400">{fridgeError}</p>}
              {fridgeOk && <p className="text-sm text-emerald-400 flex items-center gap-1"><Check className="h-4 w-4" /> Stoc actualizat!</p>}
              <button
                className="btn-primary"
                disabled={fridgePending || !fridgeQty}
                onClick={() => startFridge(async () => {
                  setFridgeError(""); setFridgeOk(false);
                  const r = await upsertCentralStock(fridgeProductId, parseFloat(fridgeQty) || 0);
                  if (r.error) setFridgeError(r.error);
                  else setFridgeOk(true);
                })}
              >
                {fridgePending ? "Se salvează..." : "Actualizează stoc"}
              </button>
            </div>
          )}

          {/* Stoc curent */}
          <div className="h-card">
            <h3 className="font-medium mb-3 text-sm text-muted uppercase tracking-wider">Stoc curent</h3>
            {!centralStockData || centralStockData.rows.length === 0 ? (
              <p className="text-muted text-sm">Niciun produs în frigider. Adaugă cantități de mai sus.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="th">Produs</th>
                    <th className="th text-right">Total</th>
                    <th className="th text-right">Rezervat</th>
                    <th className="th text-right">Disponibil</th>
                  </tr>
                </thead>
                <tbody>
                  {centralStockData.rows.map((r) => {
                    const avail = r.quantity - r.reservedQuantity;
                    return (
                      <tr key={r.productId} className="border-t border-panel/40">
                        <td className="td font-medium">{icon(r.productName)} {r.productName}</td>
                        <td className="td text-right font-mono">{r.quantity} {r.unit}</td>
                        <td className="td text-right font-mono text-muted">{r.reservedQuantity} {r.unit}</td>
                        <td className={`td text-right font-mono font-semibold ${avail > 0 ? "text-emerald-400" : "text-rose-400"}`}>
                          {avail} {r.unit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ── Cheat Sheet prețuri ── */}
      {tab === "cheatsheet" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-gold" /> Cheat Sheet Prețuri
            </h2>
            {isCapo && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[.04]">
                <button
                  onClick={() => setCheatAngro(false)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${!cheatAngro ? "bg-white/10 text-white" : "text-muted hover:text-white"}`}
                >
                  Prețuri client
                </button>
                <button
                  onClick={() => setCheatAngro(true)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${cheatAngro ? "bg-white/10 text-white" : "text-muted hover:text-white"}`}
                >
                  Prețuri angro
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {CHEAT_CATEGORIES.map((cat) => {
              const catProducts = products.filter((p) => p.isActive && cat.names.includes(p.name));
              if (catProducts.length === 0) return null;
              return (
                <div key={cat.label} className="h-card py-4">
                  <h3 className="text-xs uppercase tracking-widest text-gold mb-3 font-semibold border-b border-panel/40 pb-2">{cat.label}</h3>
                  <div>
                    {catProducts.map((p) => {
                      const price = cheatAngro && isCapo ? p.wholesalePrice : p.retailPrice;
                      const priceDisplay = price === 0
                        ? (cheatAngro ? "—" : "GRATUIT")
                        : `$${price.toLocaleString("ro-RO")}`;
                      const priceClass = price === 0
                        ? (cheatAngro ? "text-muted" : "text-emerald-400 text-xs font-semibold")
                        : "text-gold font-semibold";
                      return (
                        <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-panel/20 last:border-0">
                          <span className="text-sm flex items-center gap-2">
                            <span>{icon(p.name)}</span>
                            <span>{p.name}</span>
                            {p.requiresClient && <span className="text-xs text-rose-400">★</span>}
                          </span>
                          <span className={`font-mono text-sm ${priceClass}`}>
                            {priceDisplay}{p.unit === "kg" && price > 0 && <span className="text-muted text-xs">/kg</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Produse necategorizate */}
            {(() => {
              const knownNames = CHEAT_CATEGORIES.flatMap((c) => c.names);
              const other = products.filter((p) => p.isActive && !knownNames.includes(p.name));
              if (other.length === 0) return null;
              return (
                <div className="h-card py-4">
                  <h3 className="text-xs uppercase tracking-widest text-gold mb-3 font-semibold border-b border-panel/40 pb-2">Alte produse</h3>
                  <div>
                    {other.map((p) => {
                      const price = cheatAngro && isCapo ? p.wholesalePrice : p.retailPrice;
                      const priceDisplay = price === 0 ? (cheatAngro ? "—" : "GRATUIT") : `$${price.toLocaleString("ro-RO")}`;
                      const priceClass = price === 0 ? (cheatAngro ? "text-muted" : "text-emerald-400 text-xs font-semibold") : "text-gold font-semibold";
                      return (
                        <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-panel/20 last:border-0">
                          <span className="text-sm flex items-center gap-2">
                            <span>{icon(p.name)}</span>
                            <span>{p.name}</span>
                            {p.requiresClient && <span className="text-xs text-rose-400">★</span>}
                          </span>
                          <span className={`font-mono text-sm ${priceClass}`}>
                            {priceDisplay}{p.unit === "kg" && price > 0 && <span className="text-muted text-xs">/kg</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          <p className="text-xs text-muted">★ — necesită înregistrarea numelui clientului la vânzare</p>
        </div>
      )}

      {/* ── Stocul meu ── */}
      {tab === "stoc" && (
        <div className="h-card space-y-4">
          <h2 className="font-semibold text-lg flex items-center gap-2"><Package className="h-5 w-5 text-pink" /> Stocul meu</h2>
          {myStocks.length === 0 ? (
            <p className="text-muted text-sm">Nu ai stoc distribuit momentan.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="th">Produs</th>
                    <th className="th text-right">Cantitate</th>
                    <th className="th text-right">Preț retail</th>
                    <th className="th text-right">Valoare estimată</th>
                  </tr>
                </thead>
                <tbody>
                  {myStocks.map((s) => (
                    <tr key={s.productId} className="border-t border-panel/40">
                      <td className="td font-medium">
                        {icon(s.productName)} {s.productName}
                        {s.requiresClient && <span className="ml-2 badge text-xs">client req.</span>}
                      </td>
                      <td className="td text-right font-mono">{fmtQty(s.quantity, s.unit)}</td>
                      <td className="td text-right font-mono">{fmt(s.retailPrice)}/{s.unit}</td>
                      <td className="td text-right font-mono text-gold">{fmt(Math.round(s.quantity * s.retailPrice))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Recent sales mini */}
          {recentSales.length > 0 && (
            <div className="mt-6">
              <h3 className="font-medium mb-2 text-sm text-muted uppercase tracking-wider">Ultimele vânzări ale mele</h3>
              <div className="space-y-1">
                {recentSales.slice(0, 10).map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-sm py-1 border-t border-panel/30">
                    <span>{icon(s.productName)} {s.productName} — {fmtQty(s.quantity, s.unit)}{s.clientName ? ` • Client: ${s.clientName}` : ""}</span>
                    <span className="font-mono text-gold">{fmt(s.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Înregistrează vânzare ── */}
      {tab === "vanzare" && (
        <div className="h-card max-w-md space-y-4">
          <h2 className="font-semibold text-lg flex items-center gap-2"><TrendingUp className="h-5 w-5 text-emerald-400" /> Înregistrează vânzare</h2>
          {myStocks.length === 0 ? (
            <p className="text-muted text-sm">Nu ai stoc distribuit. Contactează un Capo pentru distribuție.</p>
          ) : (
            <form onSubmit={submitSale} className="space-y-4">
              <Field label="Produs">
                <select className="input" value={saleProductId} onChange={(e) => { setSaleProductId(e.target.value); setSaleClient(""); }}>
                  {myStocks.map((s) => (
                    <option key={s.productId} value={s.productId}>
                      {icon(s.productName)} {s.productName} (disponibil: {fmtQty(s.quantity, s.unit)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={`Cantitate (${saleStock?.unit ?? "kg"})`}>
                <input
                  className="input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={saleQty}
                  onChange={(e) => setSaleQty(e.target.value)}
                  required
                />
              </Field>
              {saleStock?.requiresClient && (
                <Field label="Numele clientului (obligatoriu)">
                  <input
                    className="input"
                    value={saleClient}
                    onChange={(e) => setSaleClient(e.target.value)}
                    placeholder="Prenume Nume client"
                    required
                  />
                </Field>
              )}
              <Field label="Notă (opțional)">
                <input className="input" value={saleNote} onChange={(e) => setSaleNote(e.target.value)} placeholder="ex. Plătit cash" />
              </Field>
              {saleStock && saleQty && !isNaN(parseFloat(saleQty)) && (
                <div className="rounded-xl bg-emerald/10 px-4 py-3 text-sm text-emerald-soft">
                  Total: <span className="font-bold">{fmt(Math.round(parseFloat(saleQty) * saleStock.retailPrice))}</span>
                  <span className="text-muted ml-2">({fmt(saleStock.retailPrice)}/{saleStock.unit})</span>
                </div>
              )}
              {saleError && <p className="text-sm text-rose-400">{saleError}</p>}
              {saleOk && <p className="text-sm text-emerald-400 flex items-center gap-1"><Check className="h-4 w-4" /> Vânzare înregistrată!</p>}
              <button type="submit" className="btn-primary w-full" disabled={salePending}>
                {salePending ? "Se înregistrează..." : "Înregistrează vânzarea"}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ── Lista de prețuri (Boss) ── */}
      {tab === "pret" && isBoss && (
        <div className="h-card space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg flex items-center gap-2"><Fish className="h-5 w-5 text-pink" /> Lista de prețuri</h2>
            <button className="btn-primary gap-2 text-sm" onClick={() => setAddingNew(true)}>
              <Plus className="h-4 w-4" /> Produs nou
            </button>
          </div>

          {addingNew && (
            <div className="rounded-xl border border-panel bg-white/[.03] p-4">
              <p className="font-medium mb-3">Produs nou</p>
              <ProductForm onClose={() => setAddingNew(false)} />
            </div>
          )}

          {editProduct && (
            <div className="rounded-xl border border-panel bg-white/[.03] p-4">
              <p className="font-medium mb-3">Editare: {editProduct.name}</p>
              <ProductForm product={editProduct} onClose={() => setEditProduct(null)} />
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="th">Produs</th>
                  <th className="th">Unitate</th>
                  <th className="th text-right">Angro</th>
                  <th className="th text-right">Retail</th>
                  <th className="th">Client req.</th>
                  <th className="th">Status</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-t border-panel/40">
                    <td className="td font-medium">{icon(p.name)} {p.name}</td>
                    <td className="td text-muted">{p.unit}</td>
                    <td className="td text-right font-mono">{fmt(p.wholesalePrice)}</td>
                    <td className="td text-right font-mono">{fmt(p.retailPrice)}</td>
                    <td className="td text-center">{p.requiresClient ? <Check className="h-4 w-4 text-emerald-400 inline" /> : <X className="h-4 w-4 text-muted inline" />}</td>
                    <td className="td">
                      <span className={`badge ${p.isActive ? "text-emerald-400" : "text-muted"}`}>{p.isActive ? "Activ" : "Inactiv"}</span>
                    </td>
                    <td className="td">
                      <div className="flex gap-2">
                        <button className="btn-ghost py-1 px-2 text-xs" onClick={() => setEditProduct(p)}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="btn-ghost py-1 px-2 text-xs"
                          disabled={togglePending}
                          onClick={() => startToggle(async () => { await toggleFishProduct(p.id, !p.isActive); })}
                        >
                          {p.isActive ? <X className="h-3.5 w-3.5 text-rose-400" /> : <Check className="h-3.5 w-3.5 text-emerald-400" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr><td colSpan={7} className="td text-muted text-center py-6">Nicio înregistrare. Adaugă primul produs.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Distribuție stoc (Capo+) ── */}
      {tab === "distributie" && isCapo && (
        <div className="h-card max-w-md space-y-4">
          <h2 className="font-semibold text-lg flex items-center gap-2"><Users className="h-5 w-5 text-violet" /> Distribuție stoc</h2>
          <form onSubmit={submitDist} className="space-y-4">
            <Field label="Membru">
              <select className="input" value={distMemberId} onChange={(e) => setDistMemberId(e.target.value)}>
                {allMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} — {m.rankName}</option>
                ))}
              </select>
            </Field>
            <Field label="Produs">
              <select className="input" value={distProductId} onChange={(e) => setDistProductId(e.target.value)}>
                {products.filter((p) => p.isActive).map((p) => (
                  <option key={p.id} value={p.id}>{icon(p.name)} {p.name} ({p.unit})</option>
                ))}
              </select>
            </Field>
            <Field label="Cantitate">
              <input
                className="input"
                type="number"
                min="0.01"
                step="0.01"
                value={distQty}
                onChange={(e) => setDistQty(e.target.value)}
                required
              />
            </Field>
            <Field label="Notă (opțional)">
              <input className="input" value={distNote} onChange={(e) => setDistNote(e.target.value)} placeholder="ex. Livrare din depozit" />
            </Field>
            {distError && <p className="text-sm text-rose-400">{distError}</p>}
            {distOk && <p className="text-sm text-emerald-400 flex items-center gap-1"><Check className="h-4 w-4" /> Stoc distribuit cu succes!</p>}
            <button type="submit" className="btn-primary w-full" disabled={distPending}>
              {distPending ? "Se distribuie..." : "Distribuie stoc"}
            </button>
          </form>
        </div>
      )}

      {/* ── Istoric mișcări (Capo+) ── */}
      {tab === "istoric" && isCapo && (
        <div className="h-card space-y-4">
          <h2 className="font-semibold text-lg flex items-center gap-2"><History className="h-5 w-5 text-gold" /> Istoric mișcări</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="th">Data</th>
                  <th className="th">Membru</th>
                  <th className="th">Produs</th>
                  <th className="th text-right">Cantitate</th>
                  <th className="th">Tip</th>
                  <th className="th">De la</th>
                  <th className="th">Notă</th>
                </tr>
              </thead>
              <tbody>
                {recentMovements.map((m) => (
                  <tr key={m.id} className="border-t border-panel/40">
                    <td className="td font-mono text-xs text-muted">{new Date(m.createdAt).toLocaleDateString("ro-RO")}</td>
                    <td className="td">{m.memberName}</td>
                    <td className="td">{icon(m.productName)} {m.productName}</td>
                    <td className={`td text-right font-mono ${m.quantity < 0 ? "text-rose-400" : "text-emerald-400"}`}>
                      {m.quantity > 0 ? "+" : ""}{fmtQty(m.quantity, m.unit)}
                    </td>
                    <td className={`td font-medium ${typeColor(m.type)}`}>{m.type}</td>
                    <td className="td text-muted">{m.createdByName}</td>
                    <td className="td text-muted text-xs">{m.note ?? "—"}</td>
                  </tr>
                ))}
                {recentMovements.length === 0 && (
                  <tr><td colSpan={7} className="td text-muted text-center py-6">Nicio mișcare înregistrată.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
