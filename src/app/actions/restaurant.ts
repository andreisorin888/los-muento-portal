"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { postToDiscord } from "@/lib/discord";

async function getActor() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) throw new Error("Neautentificat.");
  const m = await db.member.findUnique({
    where: { id: session.user.memberId },
    select: { id: true, rankLevel: true, status: true },
  });
  if (!m) throw new Error("Profil negăsit.");
  return m;
}

// ── Price management (Boss only) ──────────────────────────────────────────────

export async function saveFishProduct(data: {
  id?: string;
  name: string;
  unit: string;
  wholesalePrice: number;
  retailPrice: number;
  requiresClient: boolean;
  sortOrder?: number;
}): Promise<{ error?: string }> {
  try {
    const actor = await getActor();
    if (actor.rankLevel < 100) return { error: "Doar Boss-ul poate gestiona lista de prețuri." };
    if (!data.name.trim()) return { error: "Numele produsului este obligatoriu." };
    if (data.wholesalePrice < 0 || data.retailPrice < 0) return { error: "Prețurile nu pot fi negative." };

    if (data.id) {
      await db.fishProduct.update({
        where: { id: data.id },
        data: {
          name: data.name.trim(),
          unit: data.unit,
          wholesalePrice: data.wholesalePrice,
          retailPrice: data.retailPrice,
          requiresClient: data.requiresClient,
          sortOrder: data.sortOrder ?? 0,
        },
      });
    } else {
      await db.fishProduct.create({
        data: {
          name: data.name.trim(),
          unit: data.unit,
          wholesalePrice: data.wholesalePrice,
          retailPrice: data.retailPrice,
          requiresClient: data.requiresClient,
          sortOrder: data.sortOrder ?? 0,
        },
      });
    }

    revalidatePath("/restaurant");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

export async function toggleFishProduct(id: string, isActive: boolean): Promise<{ error?: string }> {
  try {
    const actor = await getActor();
    if (actor.rankLevel < 100) return { error: "Permisiuni insuficiente." };
    await db.fishProduct.update({ where: { id }, data: { isActive } });
    revalidatePath("/restaurant");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

// ── Stock distribution (Capo+) ────────────────────────────────────────────────

export async function distributeFishStock(data: {
  memberId: string;
  productId: string;
  quantity: number;
  note?: string;
}): Promise<{ error?: string }> {
  try {
    const actor = await getActor();
    if (actor.rankLevel < 60) return { error: "Doar Capo+ poate distribui stoc." };
    if (data.quantity <= 0) return { error: "Cantitatea trebuie să fie pozitivă." };

    await db.$transaction(async (tx) => {
      await tx.fishStockMovement.create({
        data: {
          memberId: data.memberId,
          productId: data.productId,
          quantity: data.quantity,
          type: "DISTRIBUTIE",
          note: data.note?.trim() || null,
          createdById: actor.id,
        },
      });
      await tx.fishStock.upsert({
        where: { memberId_productId: { memberId: data.memberId, productId: data.productId } },
        create: { memberId: data.memberId, productId: data.productId, quantity: data.quantity },
        update: { quantity: { increment: data.quantity } },
      });
    });

    revalidatePath("/restaurant");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

export async function correctFishStock(data: {
  memberId: string;
  productId: string;
  newQuantity: number;
  note: string;
}): Promise<{ error?: string }> {
  try {
    const actor = await getActor();
    if (actor.rankLevel < 60) return { error: "Doar Capo+ poate corecta stocul." };
    if (data.newQuantity < 0) return { error: "Cantitatea nu poate fi negativă." };
    if (!data.note.trim()) return { error: "Motivul corecției este obligatoriu." };

    const current = await db.fishStock.findUnique({
      where: { memberId_productId: { memberId: data.memberId, productId: data.productId } },
    });
    const diff = data.newQuantity - (current?.quantity ?? 0);

    await db.$transaction(async (tx) => {
      await tx.fishStockMovement.create({
        data: {
          memberId: data.memberId,
          productId: data.productId,
          quantity: diff,
          type: "CORECTIE",
          note: data.note.trim(),
          createdById: actor.id,
        },
      });
      await tx.fishStock.upsert({
        where: { memberId_productId: { memberId: data.memberId, productId: data.productId } },
        create: { memberId: data.memberId, productId: data.productId, quantity: data.newQuantity },
        update: { quantity: data.newQuantity },
      });
    });

    revalidatePath("/restaurant");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

// ── Log sale (all members) ────────────────────────────────────────────────────

export async function logFishSale(data: {
  productId: string;
  quantity: number;
  clientName?: string;
  note?: string;
}): Promise<{ error?: string }> {
  try {
    const actor = await getActor();
    if (data.quantity <= 0) return { error: "Cantitatea trebuie să fie pozitivă." };

    const product = await db.fishProduct.findUnique({ where: { id: data.productId } });
    if (!product || !product.isActive) return { error: "Produs inexistent sau inactiv." };
    if (product.requiresClient && !data.clientName?.trim()) {
      return { error: "Numele clientului este obligatoriu pentru acest produs." };
    }

    const stock = await db.fishStock.findUnique({
      where: { memberId_productId: { memberId: actor.id, productId: data.productId } },
    });
    if (!stock || stock.quantity < data.quantity) {
      return { error: `Stoc insuficient. Disponibil: ${stock?.quantity ?? 0} ${product.unit}.` };
    }

    const total = Math.round(data.quantity * product.retailPrice);

    await db.$transaction(async (tx) => {
      await tx.fishSale.create({
        data: {
          memberId: actor.id,
          productId: data.productId,
          quantity: data.quantity,
          unitPrice: product.retailPrice,
          total,
          clientName: data.clientName?.trim() || null,
          note: data.note?.trim() || null,
        },
      });
      await tx.fishStock.update({
        where: { memberId_productId: { memberId: actor.id, productId: data.productId } },
        data: { quantity: { decrement: data.quantity } },
      });
      await tx.fishStockMovement.create({
        data: {
          memberId: actor.id,
          productId: data.productId,
          quantity: -data.quantity,
          type: "VANZARE",
          note: data.clientName ? `Client: ${data.clientName}` : null,
          createdById: actor.id,
        },
      });
    });

    revalidatePath("/restaurant");
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

// ── Payment notes ─────────────────────────────────────────────────────────────

export type PaymentNoteItem = {
  productId: string;
  quantity: number;
  unitPrice: number;
  total: number;
  productName: string;
  unit: string;
};

export async function savePaymentNote(data: {
  clientName?: string;
  note?: string;
  items: PaymentNoteItem[];
}): Promise<{ error?: string; id?: string }> {
  try {
    const actor = await getActor();
    if (!data.items.length) return { error: "Nota de plată trebuie să conțină cel puțin un produs." };

    const member = await db.member.findUnique({
      where: { id: actor.id },
      select: { name: true },
    });

    const total = data.items.reduce((s, i) => s + i.total, 0);

    const noteRecord = await db.$transaction(async (tx) => {
      const n = await tx.paymentNote.create({
        data: {
          clientName: data.clientName?.trim() || null,
          note: data.note?.trim() || null,
          total,
          createdById: actor.id,
          items: {
            create: data.items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              total: i.total,
            })),
          },
        },
      });
      return n;
    });

    // Discord push
    const webhookUrl = process.env.DISCORD_RESTAURANT_WEBHOOK ?? "";
    if (webhookUrl) {
      const dateStr = new Date().toLocaleDateString("ro-RO");
      const lines = data.items
        .map((i) => `\`${i.productName.padEnd(18)}\` ${String(i.quantity % 1 === 0 ? i.quantity : i.quantity.toFixed(2)).padStart(5)} ${i.unit}  $${i.unitPrice}  →  **$${i.total}**`)
        .join("\n");
      const msg = [
        `🐟 **Notă de plată** — ${dateStr}`,
        data.clientName ? `👤 Client: **${data.clientName}**` : null,
        `📋 Creată de: **${member?.name ?? "—"}**`,
        ``,
        lines,
        `─────────────────────────────`,
        `💰 **TOTAL: $${total}**`,
        data.note ? `📝 ${data.note}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      await postToDiscord(webhookUrl, msg);
    }

    revalidatePath("/restaurant");
    return { id: noteRecord.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare necunoscută." };
  }
}

// ── Restaurant stats ──────────────────────────────────────────────────────────

export async function getRestaurantStats(memberId: string, rankLevel: number) {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setDate(startOfDay.getDate() - startOfDay.getDay());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const last7Days = new Date(now);
  last7Days.setDate(now.getDate() - 6);

  const whereOwn = { memberId };
  const whereAll = rankLevel >= 60 ? {} : whereOwn;

  const [salesAll, stockGlobal, dailySales] = await Promise.all([
    db.fishSale.findMany({
      where: whereAll,
      include: { member: { select: { name: true } }, product: { select: { name: true, unit: true } } },
      orderBy: { saleDate: "desc" },
      take: rankLevel >= 60 ? 200 : 50,
    }),
    rankLevel >= 60
      ? db.fishStock.findMany({ include: { product: { select: { name: true, unit: true } }, member: { select: { name: true } } } })
      : Promise.resolve([]),
    db.fishSale.findMany({
      where: { ...whereAll, saleDate: { gte: last7Days } },
      select: { saleDate: true, total: true, memberId: true },
    }),
  ]);

  const sumBy = (arr: { total: number; saleDate: Date }[], from: Date) =>
    arr.filter((s) => s.saleDate >= from).reduce((a, b) => a + b.total, 0);

  const ownSales = salesAll.filter((s) => s.memberId === memberId);

  const memberMap: Record<string, { name: string; total: number; count: number }> = {};
  if (rankLevel >= 60) {
    for (const s of salesAll) {
      if (!memberMap[s.memberId]) memberMap[s.memberId] = { name: s.member.name, total: 0, count: 0 };
      memberMap[s.memberId].total += s.total;
      memberMap[s.memberId].count += 1;
    }
  }

  const dayLabels: string[] = [];
  const dayTotals: number[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const label = d.toLocaleDateString("ro-RO", { weekday: "short" });
    dayLabels.push(label);
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);
    const dayTotal = dailySales
      .filter((s) => s.saleDate >= dayStart && s.saleDate < dayEnd && (rankLevel >= 60 || s.memberId === memberId))
      .reduce((a, b) => a + b.total, 0);
    dayTotals.push(dayTotal);
  }

  const homariSales = salesAll.filter((s) => s.clientName);

  return {
    myTotals: {
      today: sumBy(ownSales.map(s => ({...s, saleDate: s.saleDate})), startOfDay),
      week: sumBy(ownSales.map(s => ({...s, saleDate: s.saleDate})), startOfWeek),
      month: sumBy(ownSales.map(s => ({...s, saleDate: s.saleDate})), startOfMonth),
      count: ownSales.length,
    },
    allTotals: rankLevel >= 60 ? {
      today: sumBy(salesAll, startOfDay),
      week: sumBy(salesAll, startOfWeek),
      month: sumBy(salesAll, startOfMonth),
      count: salesAll.length,
    } : null,
    memberRanking: Object.values(memberMap).sort((a, b) => b.total - a.total),
    stockGlobal: stockGlobal.map((s) => ({
      memberName: s.member.name,
      productName: s.product.name,
      unit: s.product.unit,
      quantity: s.quantity,
    })),
    dailyChart: { labels: dayLabels, totals: dayTotals },
    homariSales: homariSales.map((s) => ({
      id: s.id,
      memberName: s.member.name,
      productName: s.product.name,
      unit: s.product.unit,
      quantity: s.quantity,
      total: s.total,
      clientName: s.clientName!,
      saleDate: s.saleDate.toISOString(),
    })),
  };
}

// ── Meniu public & comenzi clienți ───────────────────────────────────────────

export async function getPublicMenu() {
  const products = await db.fishProduct.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { centralStock: true },
  });
  return products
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
}

type OrderItemInput = {
  productId: string;
  quantity: number;
  unitPrice: number;
  total: number;
  productName: string;
  unit: string;
};

export async function placeRestaurantOrder(data: {
  clientName?: string;
  tableNote?: string;
  items: OrderItemInput[];
}): Promise<{ ok?: true; orderId?: string; error?: string }> {
  if (!data.items.length) return { error: "Coșul este gol." };
  const total = data.items.reduce((s, i) => s + i.total, 0);
  try {
    const order = await db.$transaction(async (tx) => {
      for (const item of data.items) {
        const stock = await tx.centralStock.findUnique({ where: { productId: item.productId } });
        const available = stock ? stock.quantity - stock.reservedQuantity : 0;
        if (available < item.quantity) {
          throw new Error(`„${item.productName}" nu mai este disponibil în cantitatea solicitată.`);
        }
        await tx.centralStock.update({
          where: { productId: item.productId },
          data: { reservedQuantity: { increment: item.quantity } },
        });
      }
      return tx.restaurantOrder.create({
        data: {
          clientName: data.clientName || null,
          tableNote: data.tableNote || null,
          total,
          items: {
            create: data.items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              total: i.total,
            })),
          },
        },
      });
    });

    const webhook = process.env.DISCORD_RESTAURANT_WEBHOOK;
    if (webhook) {
      const timeStr = new Date().toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
      const lines = data.items.map((i) => `• ${i.productName} × ${i.quantity} ${i.unit} = $${i.total}`).join("\n");
      const msg = [
        `🛒 **Comandă nouă** — ${timeStr}`,
        data.tableNote ? `📍 ${data.tableNote}` : null,
        data.clientName ? `👤 Client: ${data.clientName}` : null,
        ``,
        lines,
        `─────────────────────`,
        `💰 **TOTAL: $${total}**`,
      ].filter(Boolean).join("\n");
      postToDiscord(webhook, msg).catch(() => {});
    }

    revalidatePath("/restaurant");
    return { ok: true, orderId: order.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare la plasarea comenzii." };
  }
}

export async function claimRestaurantOrder(orderId: string): Promise<{ ok?: true; error?: string }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) return { error: "Autentificare necesară." };
  const memberId = session.user.memberId;
  const result = await db.restaurantOrder.updateMany({
    where: { id: orderId, status: "NOUA" },
    data: { status: "PRELUATA", claimedById: memberId, claimedAt: new Date() },
  });
  if (result.count === 0) return { error: "Comanda a fost deja preluată." };
  revalidatePath("/restaurant");
  return { ok: true };
}

export async function cancelRestaurantOrder(orderId: string): Promise<{ ok?: true; error?: string }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) return { error: "Autentificare necesară." };
  try {
    await db.$transaction(async (tx) => {
      const order = await tx.restaurantOrder.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order || order.status === "COMPLETATA" || order.status === "ANULATA") return;
      for (const item of order.items) {
        await tx.centralStock.updateMany({
          where: { productId: item.productId },
          data: { reservedQuantity: { decrement: item.quantity } },
        });
      }
      await tx.restaurantOrder.update({ where: { id: orderId }, data: { status: "ANULATA" } });
    });
    revalidatePath("/restaurant");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare la anulare." };
  }
}

export async function completeRestaurantOrder(orderId: string): Promise<{ ok?: true; error?: string }> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) return { error: "Autentificare necesară." };
  const memberId = session.user.memberId;
  try {
    await db.$transaction(async (tx) => {
      const order = await tx.restaurantOrder.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (!order) throw new Error("Comanda nu există.");
      if (order.status === "COMPLETATA") throw new Error("Comanda este deja finalizată.");
      if (order.status === "ANULATA") throw new Error("Comanda a fost anulată.");
      for (const item of order.items) {
        await tx.centralStock.updateMany({
          where: { productId: item.productId },
          data: {
            quantity: { decrement: item.quantity },
            reservedQuantity: { decrement: item.quantity },
          },
        });
        await tx.fishSale.create({
          data: {
            memberId,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: item.total,
            clientName: order.clientName,
            note: `Cmd #${orderId.slice(-6)} (meniu public)`,
          },
        });
      }
      await tx.restaurantOrder.update({
        where: { id: orderId },
        data: { status: "COMPLETATA", completedAt: new Date(), claimedById: memberId },
      });
    });
    revalidatePath("/restaurant");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Eroare la finalizare." };
  }
}

export async function getActiveRestaurantOrders() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) return [];
  return db.restaurantOrder.findMany({
    where: { status: { in: ["NOUA", "PRELUATA"] } },
    include: {
      items: { include: { product: { select: { name: true, unit: true } } } },
      claimedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function getCentralStockList() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.memberId) return null;
  const member = await db.member.findUnique({
    where: { id: session.user.memberId },
    select: { rankLevel: true },
  });
  if (!member || member.rankLevel < 60) return null;
  const rows = await db.centralStock.findMany({
    include: { product: { select: { name: true, unit: true, sortOrder: true } } },
    orderBy: { product: { sortOrder: "asc" } },
  });
  const products = await db.fishProduct.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, unit: true },
  });
  return { rows, products };
}

export async function upsertCentralStock(
  productId: string,
  quantity: number
): Promise<{ ok?: true; error?: string }> {
  const actor = await getActor().catch(() => null);
  if (!actor || actor.rankLevel < 60) return { error: "Permisiuni insuficiente." };
  if (quantity < 0) return { error: "Cantitatea nu poate fi negativă." };
  await db.centralStock.upsert({
    where: { productId },
    update: { quantity },
    create: { productId, quantity, reservedQuantity: 0 },
  });
  revalidatePath("/restaurant");
  revalidatePath("/meniu");
  return { ok: true };
}
