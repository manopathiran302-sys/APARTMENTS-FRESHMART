// server.ts
import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import cors from "cors";
import authRouter from "./routes/authRoutes.js";
import productRouter from "./routes/productRotes.js";
import uploadRouter from "./routes/uploadRoutes.js";
import orderRouter from "./routes/orderRoutes.js";
import chatRouter from "./routes/chat.route.js";
import { serve } from "inngest/express";
import { inngest, functions } from "./inngest/index.js";
import addressRouter from "./routes/addressRoutes.js";
import deliveryPartnerRouter from "./routes/deliveryPartnerRoutes.js";
import adminRouter from "./routes/adminRoutes.js";
import { stripeWebhook } from "./controllers/webhooks.js";

const app = express();

app.post(
  "/api/stripe",
  express.raw({ type: "application/json" }),
  stripeWebhook,
);

// Middleware
app.use(cors());
app.use(express.json());

const port = process.env.PORT || 5000;

app.get("/api/health", (req: Request, res: Response) => {
  res.json({ ok: true });
});

app.use("/api/auth", authRouter);
app.use("/api/products", productRouter);
app.use("/api/upload", uploadRouter);
app.use("/api/orders", orderRouter);
<<<<<<< HEAD
=======
// Background jobs run only when Inngest is configured
>>>>>>> 461909f (Add my changes)
if (process.env.INNGEST_SIGNING_KEY) {
  app.use("/api/inngest", serve({ client: inngest, functions }));
}
app.use("/api/addresses", addressRouter);
app.use("/api/delivery", deliveryPartnerRouter);
app.use("/api/admin", adminRouter);
app.use("/api/chat", chatRouter);

app.use("/api", (req: Request, res: Response) => {
  res.status(404).json({ message: "Not found" });
});

// Serve the React build from the same service
const clientDist = path.resolve(import.meta.dirname, "../client/dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET") return next();
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

// Error handling
app.use((error: any, req: Request, res: Response, next: NextFunction) => {
  console.log(error);
  res.status(500).json({ message: error.message });
});

app.listen(port, () => {
  console.log(`Server is running at
