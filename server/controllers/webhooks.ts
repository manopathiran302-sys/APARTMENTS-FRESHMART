import { Request, Response } from "express";
import Stripe from "stripe";
import { prisma } from "../config/prisma.js";
import { sendEvent } from "../inngest/index.js";

export const stripeWebhook = async (request: Request, response: Response) => {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return response.sendStatus(503);

  let event;
  try {
    event = new Stripe(key).webhooks.constructEvent(
      request.body,
      request.headers["stripe-signature"] as string,
      secret,
    );
  } catch (err: any) {
    console.log("Webhook signature verification failed:", err.message);
    return response.sendStatus(400);
  }

  if (event.type === "checkout.session.completed") {
    const orderId = (event.data.object as any).metadata?.orderId;
    // Only the first delivery of this event changes anything
    const { count } = await prisma.order.updateMany({
      where: { id: orderId, isPaid: false },
      data: { isPaid: true },
    });
    if (count) {
      const order = await prisma.order.findUnique({ where: { id: orderId } });
      for (const item of (order?.items as any[]) || []) {
        await prisma.product.update({
          where: { id: item.product },
          data: { stock: { decrement: item.quantity } },
        });
        await sendEvent("inventory/stock.updated", { productId: item.product });
      }
      await sendEvent("order/placed", { orderId });
    }
  } else if (event.type === "checkout.session.expired") {
    const orderId = (event.data.object as any).metadata?.orderId;
    await prisma.order.deleteMany({ where: { id: orderId, isPaid: false } });
  }

  response.json({ received: true });
};
