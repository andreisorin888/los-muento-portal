"use client";

import { useState, useTransition } from "react";
import { Fish, Plus, Edit2, Package, TrendingUp, History, Users, ChevronDown, Check, X } from "lucide-react";
import {
  saveFishProduct,
  toggleFishProduct,
  distributeFishStock,
  logFishSale,
  correctFishStock,
} from "@/app/actions/restaurant";
import { Field } from "@/components/ui";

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

type Props = {
  rankLevel: number;
  memberId: string;
  products: Product[];
  myStocks: StockItem[];
  allMembers: MemberOption[];
  recentSales: Sale[];
  recentMovements: Movement[];
};

type Tab = "stoc" | "vanzare" | "pret" | "distributie" | "istoric";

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

export function RestaurantForms({ rankLevel, memberId, products, myStocks, allMembers, recentSales, recentMovements }: Props) {
  const isBoss = rankLevel >= 100;
  const isCapo = rankLevel >= 60;

  const defaultTab: Tab = myStocks.length > 0 ? "stoc" : isBoss ? "pret" : "stoc";
  const [tab, setTab] = useState<Tab>(defaultTab);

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

  const tabs: { id: Tab; label: string }[] = [
    { id: "stoc", label: "Stocul meu" },
    { id: "vanzare", label: "Înregistrează vânzare" },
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
                        {s.productName}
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
                    <span>{s.productName} — {fmtQty(s.quantity, s.unit)}{s.clientName ? ` • Client: ${s.clientName}` : ""}</span>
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
                      {s.productName} (disponibil: {fmtQty(s.quantity, s.unit)})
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
                    <td className="td font-medium">{p.name}</td>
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
                  <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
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
                    <td className="td">{m.productName}</td>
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
