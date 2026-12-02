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
