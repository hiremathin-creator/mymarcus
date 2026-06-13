import { Resend } from "resend";
import { logger } from "./logger";

const FROM_EMAIL = process.env.FROM_EMAIL ?? "MyMarcus <noreply@mymarcus.app>";

let resendClient: Resend | null = null;

function getClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    logger.warn("RESEND_API_KEY not set — transactional emails are disabled");
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

export async function sendWelcomeEmail(to: string, name: string | null): Promise<void> {
  const client = getClient();
  if (!client) return;

  const displayName = name ?? to.split("@")[0];
  try {
    await client.emails.send({
      from: FROM_EMAIL,
      to,
      subject: "Welcome to MyMarcus",
      text: [
        `Hi ${displayName},`,
        "",
        "Your MyMarcus workspace is ready.",
        "",
        "Start by adding a person — a mentor, founder, or thinker you want to learn from — then upload their content (articles, YouTube videos, tweets, or notes). Ask questions and get answers drawn strictly from what you've uploaded.",
        "",
        "— The MyMarcus team",
      ].join("\n"),
    });
  } catch (err) {
    logger.error({ err, to }, "Failed to send welcome email");
  }
}

export async function sendAccountDeletedEmail(to: string): Promise<void> {
  const client = getClient();
  if (!client) return;

  try {
    await client.emails.send({
      from: FROM_EMAIL,
      to,
      subject: "Your MyMarcus account has been deleted",
      text: [
        "Your MyMarcus account and all associated content have been permanently deleted.",
        "",
        "If you didn't request this, please contact us immediately.",
        "",
        "— The MyMarcus team",
      ].join("\n"),
    });
  } catch (err) {
    logger.error({ err, to }, "Failed to send account deletion confirmation email");
  }
}
