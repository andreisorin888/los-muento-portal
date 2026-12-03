import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { RestaurantForms } from "./RestaurantForms";
import { getRestaurantStats, getActiveRestaurantOrders, getCentralStockList } from "@/app/actions/restaurant";

export const metadata = { title: "Restaurant" };

export default async function RestaurantPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) redirect("/login");

  const member = await db.member.findUnique({
    where: { id: session.user.memberId },
    select: { id: true, rankLevel: true },
  });
  if (!member) redirect("/login");

  const [products, myStocks, allMembers, recentSales, recentMovements, stats, activeOrders, centralStockData] = await Promise.all([
    db.fishProduct.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.fishStock.findMany({
      where: { memberId: member.id },
      include: { product: true },
    }),
    member.rankLevel >= 60
      ? db.member.findMany({
          where: { status: "ACTIV" },
          select: { id: true, name: true, rankName: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    db.fishSale.findMany({
      where: { memberId: member.id },
      include: { product: true },
      orderBy: { saleDate: "desc" },
      take: 20,
    }),
    member.rankLevel >= 60
      ? db.fishStockMovement.findMany({
          include: { member: { select: { name: true } }, product: true, createdBy: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 30,
        })
      : Promise.resolve([]),
    getRestaurantStats(member.id, member.rankLevel),
    getActiveRestaurantOrders(),
    getCentralStockList(),
  ]);

  return (
    <div className="h-page space-y-8">
      <div>
        <h1 className="text-3xl font-black tracking-tight">Restaurant</h1>
        <p className="text-muted mt-1">Gestiunea afacerii.</p>
      </div>

      <RestaurantForms
        rankLevel={member.rankLevel}
        memberId={member.id}
        stats={stats}
        products={products}
        activeOrders={activeOrders.map((o) => ({
          id: o.id,
          status: o.status as string,
          clientName: o.clientName,
          tableNote: o.tableNote,
          total: o.total,
          claimedByName: o.claimedBy?.name ?? null,
          claimedAt: o.claimedAt?.toISOString() ?? null,
          createdAt: o.createdAt.toISOString(),
          items: o.items.map((i) => ({
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            total: i.total,
            productName: i.product.name,
            unit: i.product.unit,
          })),
        }))}
        centralStockData={
          centralStockData
            ? {
                rows: centralStockData.rows.map((r) => ({
                  productId: r.productId,
                  quantity: r.quantity,
                  reservedQuantity: r.reservedQuantity,
                  productName: r.product.name,
                  unit: r.product.unit,
                })),
                products: centralStockData.products,
              }
            : null
        }
        myStocks={myStocks.map((s) => ({
          productId: s.productId,
          productName: s.product.name,
          unit: s.product.unit,
          quantity: s.quantity,
          retailPrice: s.product.retailPrice,
          requiresClient: s.product.requiresClient,
        }))}
        allMembers={allMembers}
        recentSales={recentSales.map((s) => ({
          id: s.id,
          productName: s.product.name,
          unit: s.product.unit,
          quantity: s.quantity,
          unitPrice: s.unitPrice,
          total: s.total,
          clientName: s.clientName,
          note: s.note,
          saleDate: s.saleDate.toISOString(),
        }))}
        recentMovements={recentMovements.map((m) => ({
          id: m.id,
          memberName: m.member.name,
          productName: m.product.name,
          unit: m.product.unit,
          quantity: m.quantity,
          type: m.type,
          note: m.note,
          createdByName: m.createdBy.name,
          createdAt: m.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
