import { Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { sendEvent } from "../inngest/index.js";
import { DELIVERY_FEE, FREE_DELIVERY_ABOVE, TAX_RATE } from "../config/pricing.js";
import Stripe from "stripe";

// Create order
// POST /api/orders
export const createOrder = async (req: Request, res: Response) => {
  const { items, shippingAddress, paymentMethod } = req.body;

  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    !items.every((i: any) => Number.isInteger(i.quantity) && i.quantity > 0)
  ) {
    return res.status(400).json({ message: "Invalid order items" });
  }
  if (!shippingAddress?.address || !shippingAddress?.city) {
    return res.status(400).json({ message: "Delivery address is required" });
  }
  if (!["cash", "card"].includes(paymentMethod)) {
    return res.status(400).json({ message: "Invalid payment method" });
  }
  if (paymentMethod === "card" && !process.env.STRIPE_SECRET_KEY) {
    return res.status(400).json({ message: "Card payments are not enabled" });
  }

  //   Look up actual prices from the database
  const productIds = items.map((i: any) => i.product);
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
  });
  const productMap: Record<string, (typeof products)[0]> = {};
  products.forEach((p: any) => (productMap[p.id] = p));

  //   Check if product is in stock
  for (const item of items) {
    const product = productMap[item.product];
    if (!product || (product.stock ?? 0) < item.quantity) {
      return res.status(400).json({ message: "Product out of stock" });
    }
  }

  const orderItems = items.map((item: any) => {
    // looks up the product by id:
    // item.product = "abc123"
    // productMap["abc123"] = { name: "Apple", price: 2.99, stock: 10 }
    const dbProduct = productMap[item.product];
    if (!dbProduct) throw new Error(`Product ${item.product} not found`);
    return {
      product: dbProduct.id,
      name: dbProduct.name,
      image: dbProduct.image,
      price: dbProduct.price,
      quantity: item.quantity,
      unit: dbProduct.unit,
    };
  });

  const subtotal = orderItems.reduce(
    (sum: number, item: any) => sum + item.price * item.quantity,
    0,
  );
  const deliveryFee =
    FREE_DELIVERY_ABOVE > 0 && subtotal > FREE_DELIVERY_ABOVE ? 0 : DELIVERY_FEE;
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = Math.round((subtotal + deliveryFee + tax) * 100) / 100;

  //   create new order
  const order = await prisma.order.create({
    data: {
      userId: req.user!.id,
      items: orderItems,
      shippingAddress,
      paymentMethod,
      subtotal,
      deliveryFee,
      tax,
      total,
      statusHistory: [
        {
          status: "Placed",
          note: "Order placed successfully",
          timestamp: new Date(),
        },
      ],
    },
  });

  if (paymentMethod === "card") {
    // stripe payment link
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string);
    // create session
    const session = await stripe.checkout.sessions.create({
      success_url: `${process.env.CLIENT_URL || req.headers.origin}/orders?clearCart=true`,
      cancel_url: `${process.env.CLIENT_URL || req.headers.origin}/checkout`,
      line_items: [
        {
          price_data: {
            currency: "inr",
            product_data: {
              name: "Payment Groceries",
            },
            unit_amount: Math.round(total * 100),
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      metadata: { orderId: order.id },
    });
    return res.json({url:session.url})
  }
  // Cash order: reduce stock, then respond
  await prisma.$transaction(
    orderItems.map((item: any) =>
      prisma.product.update({
        where: { id: item.product },
        data: { stock: { decrement: item.quantity } },
      }),
    ),
  );
  res.json({ order });

  for (const item of orderItems) {
    await sendEvent("inventory/stock.updated", { productId: item.product });
  }
  // auto assign the rider after 5 minutes
  await sendEvent("order/placed", { orderId: order.id });
};

// Get user's orders
// Get /api/orders
export const getUserOrders = async (req: Request, res: Response) => {
  const { status } = req.query;

  //   Get all my orders EXCEPT ones where:
  //- payment method is card AND payment is not done yet
  const where: any = {
    userId: req.user?.id,
    NOT: [{ paymentMethod: "card", isPaid: false }],
  };

  if (status && status !== "all") {
    where.status = status;
  }

  const orders = await prisma.order.findMany({
    where,
    // join the deliveryPartner table but only give me name and phone, nothing else
    include: { deliveryPartner: { select: { name: true, phone: true } } },
    orderBy: { createdAt: "desc" },
  });

  res.json({ orders });
};

// Get single order
// GET /api/orders/:id
export const getSingleOrder = async (req: Request, res: Response) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id as string, userId: req.user?.id },
    include: {
      deliveryPartner: {
        select: { name: true, phone: true, avatar: true, vehicleType: true },
      },
    },
  });
  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }

  res.json({ order });
};

// Update order status (admin)
// PUT /api/orders/:id/status
export const updateOrderStatus = async (req: Request, res: Response) => {
  const { status, note } = req.body;
  const allowed = ["Placed", "Confirmed", "Assigned", "Packed", "Out for Delivery", "Delivered", "Cancelled"];
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const order = await prisma.order.findUnique({
    where: { id: req.params.id as string },
  });

  if (!order) {
    return res.status(404).json({ message: "Order not found" });
  }

  const history = (
    Array.isArray(order.statusHistory) ? order.statusHistory : []
  ) as any[];

  history.push({
    status,
    note: note || `Order ${status.toLowerCase()}`,
    timestamp: new Date(),
  });

  const updatedOrder = await prisma.order.update({
    where: { id: req.params.id as string },
    data: { status, statusHistory: history },
  });

  res.json({ order: updatedOrder });
};

// Get all orders (admin)
// GET /api/orders/all
export const getAllOrders = async (req: Request, res: Response) => {
  const orders = await prisma.order.findMany({
    where: { NOT: [{ paymentMethod: "card", isPaid: false }] },
    include: {
      user: { select: { name: true, email: true } },
      deliveryPartner: { select: { name: true, phone: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json({ orders });
};

// Get Order Location
// GET /api/orders/:id/location
export const getOrderLocation = async (req: Request, res: Response) => {
  const order = await prisma.order.findFirst({
    where: { id: req.params.id as string, userId: req.user!.id },
    select: { liveLocation: true, status: true },
  });
  if (!order) return res.status(404).json({ message: "Order not found" });

  res.json({ liveLocation: order.liveLocation, status: order.status });
};
