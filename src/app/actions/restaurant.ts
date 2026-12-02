"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";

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
