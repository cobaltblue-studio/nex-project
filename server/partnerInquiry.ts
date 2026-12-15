import type { Express } from "express";
import { isDeliverableEmail, sendEmail } from "./email";
import { NEX_FOUNDER_ADMIN_EMAIL } from "@shared/constants";

const TYPES = new Set(["sponsor", "license", "collab", "other"]);
const hits = new Map<string, number[]>(); // ponytail: in-memory per-IP limit; resets on deploy, move to DB if abused
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function registerPartnerInquiry(app: Express) {
  app.post("/api/partners/inquiry", async (req, res) => {
    const b = req.body ?? {};
    if (b.website) return res.json({ ok: true }); // honeypot
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const name = str(b.name, 80), company = str(b.company, 120), email = str(b.email, 200).toLowerCase();
    const type = TYPES.has(b.type) ? String(b.type) : "other", message = str(b.message, 3000);
    if (!name || !isDeliverableEmail(email) || message.length < 5 || b.consent !== true) {
      return res.status(400).json({ message: "invalid" });
    }
    const ip = String(req.headers["x-forwarded-for"] ?? req.ip ?? "").split(",")[0].trim();
    const now = Date.now(), recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= 5) return res.status(429).json({ message: "too_many" });
    hits.set(ip, [...recent, now]);

    const to = (process.env.NEX_FOUNDER_ADMIN_EMAIL || NEX_FOUNDER_ADMIN_EMAIL).trim();
    const label = { sponsor: "스폰서", license: "곡 사용권", collab: "협업", other: "기타" }[type];
    const r = await sendEmail({
      to,
      subject: `[NEX 파트너 문의] ${label} · ${company || name}`,
      html: `<p><b>유형</b> ${label}<br/><b>이름</b> ${esc(name)}<br/><b>회사</b> ${esc(company) || "-"}<br/><b>이메일</b> ${esc(email)}</p><p style="white-space:pre-wrap">${esc(message)}</p>`,
      text: `유형: ${label}\n이름: ${name}\n회사: ${company}\n이메일: ${email}\n\n${message}`,
    });
    if (!r.sent) return res.status(502).json({ message: "send_failed" });
    res.json({ ok: true });
  });
}
