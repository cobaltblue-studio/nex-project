import crypto from "node:crypto";
import type { Express } from "express";
import { db } from "./db";
import { announcementEmailDeliveries } from "@shared/schema";

/** Opt-outs are stored as a delivery row under this slug (no schema change). */
export const OPT_OUT_SLUG = "optout:announcements";
const ORIGIN = "https://nexmusic.ai";

const sign = (email: string) =>
  crypto.createHmac("sha256", process.env.SESSION_SECRET || "dev").update(email.trim().toLowerCase()).digest("base64url").slice(0, 24);

export const unsubscribeUrl = (email: string) =>
  `${ORIGIN}/api/email/unsubscribe?e=${encodeURIComponent(email.trim().toLowerCase())}&t=${sign(email)}`;

export function registerEmailOptOut(app: Express) {
  app.get("/api/email/unsubscribe", async (req, res) => {
    const e = String(req.query.e ?? "").trim().toLowerCase();
    const t = String(req.query.t ?? "");
    const ok = e && t.length === 24 && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(sign(e)));
    if (ok) {
      await db
        .insert(announcementEmailDeliveries)
        .values({ campaignSlug: OPT_OUT_SLUG, recipientEmail: e, recipientKind: "optout" })
        .onConflictDoNothing();
    }
    res
      .status(ok ? 200 : 400)
      .type("html")
      .send(
        `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:16px/1.7 system-ui;background:#0b0e16;color:#e4e4e7;padding:40px"><h1 style="font-size:22px">${
          ok ? "수신 거부가 완료되었습니다 · You're unsubscribed" : "링크가 올바르지 않습니다 · Invalid link"
        }</h1><p>${ok ? "넥스 공지 메일을 더 보내지 않습니다. We won't send NEX announcement emails to this address." : ""}</p><p><a style="color:#ff7a1a" href="${ORIGIN}">nexmusic.ai</a></p></body>`,
      );
  });
}
