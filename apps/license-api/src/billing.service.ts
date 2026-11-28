import {
  BadRequestException, Injectable, ServiceUnavailableException,
} from "@nestjs/common";
import Stripe from "stripe";
import { DataSource } from "typeorm";
import { newLicenseKey } from "./accounts.service";
import { Account } from "./entities/account.entity";
import { License } from "./entities/license.entity";

export type PaidPlan = "pro" | "lifetime";

@Injectable()
export class BillingService {
  constructor(private readonly db: DataSource) {}

  private stripe() {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new ServiceUnavailableException("Checkout is unavailable.");
    return new Stripe(key, {timeout: 10_000, maxNetworkRetries: 1});
  }

  private priceFor(plan: PaidPlan) {
    return plan === "pro" ? process.env.STRIPE_PRO_PRICE_ID : process.env.STRIPE_LIFETIME_PRICE_ID;
  }

  async checkout(account: Account, plan: PaidPlan) {
    const stripe = this.stripe();
    const price = this.priceFor(plan);
    const web = process.env.WEB_APP_ORIGIN;
    if (!price || !web) throw new ServiceUnavailableException("This plan is unavailable.");
    const success = new URL("/account?checkout=success", web).toString();
    const cancel = new URL("/account?checkout=cancelled", web).toString();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{price, quantity: 1}],
      success_url: success,
      cancel_url: cancel,
      customer_email: account.email,
      metadata: {streamvault: "license-v1", accountId: account.id, plan},
    });
    if (!session.url) throw new ServiceUnavailableException("Checkout did not return a payment URL.");
    return {url: session.url};
  }

  async webhook(payload: Buffer | undefined, signature: string | undefined) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new ServiceUnavailableException("Payment fulfillment is unavailable.");
    if (!payload || !signature) throw new BadRequestException("Missing Stripe signature.");
    const stripe = this.stripe();
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(payload, signature, secret);
    } catch {
      throw new BadRequestException("Invalid Stripe signature.");
    }
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      await this.fulfill(stripe, event.data.object, event.created);
    } else if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const intent = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (charge.refunded && intent) {
        await this.db.transaction(async (manager) => {
          await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [intent]);
          await manager.update(License, {paymentIntentId: intent}, {active: false});
        });
      }
    }
    return {received: true};
  }

  private async fulfill(stripe: Stripe, session: Stripe.Checkout.Session, paidAt: number) {
    const {accountId, plan, streamvault} = session.metadata ?? {};
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (streamvault !== "license-v1" || !accountId || (plan !== "pro" && plan !== "lifetime")
      || session.mode !== "payment" || session.payment_status !== "paid" || !intent) return;

    await this.db.transaction(async (manager) => {
      await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [intent]);
      if (await manager.existsBy(License, {checkoutSessionId: session.id})) return;
      const payment = await stripe.paymentIntents.retrieve(intent, {expand: ["latest_charge"]});
      const charge = payment.latest_charge;
      if (payment.status !== "succeeded" || !charge || typeof charge === "string" || charge.refunded) return;
      if (!await manager.existsBy(Account, {id: accountId})) return;
      await manager.insert(License, {
        accountId, checkoutSessionId: session.id, paymentIntentId: intent,
        key: newLicenseKey(), tier: plan,
        expiresAt: plan === "pro" ? new Date(paidAt * 1000 + 365 * 86_400_000) : null,
      });
    });
  }
}
