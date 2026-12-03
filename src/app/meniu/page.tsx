import { db } from "@/lib/db";
import MenuOrderForm from "./MenuOrderForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Restaurant Los Muento — Meniu" };

export default async function MenuPage() {
  const products = await db.fishProduct.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { centralStock: true },
  });

  const menu = products
    .map((p) => ({
      id: p.id,
      name: p.name,
      unit: p.unit,
      retailPrice: p.retailPrice,
      requiresClient: p.requiresClient,
      available: p.centralStock
        ? Math.max(0, p.centralStock.quantity - p.centralStock.reservedQuantity)
        : 0,
    }))
    .filter((p) => p.available > 0);

  return (
    <div className="min-h-screen" style={{ background: "#0a0a0f", color: "#f0ece4" }}>
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="text-center mb-8">
          <p style={{ fontSize: 11, letterSpacing: 4, color: "#c9a84c", textTransform: "uppercase", marginBottom: 4 }}>
            Los Muento
          </p>
          <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: 1 }}>🐟 Restaurant</h1>
          <p style={{ fontSize: 13, color: "#666", marginTop: 4 }}>Plasează o comandă</p>
        </div>
        {menu.length === 0 ? (
          <div style={{ textAlign: "center", padding: "3rem 0", color: "#555" }}>
            <p style={{ fontSize: 32, marginBottom: 12 }}>🔒</p>
            <p>Restaurantul nu are stoc disponibil momentan.</p>
          </div>
        ) : (
          <MenuOrderForm menu={menu} />
        )}
      </div>
    </div>
  );
}
