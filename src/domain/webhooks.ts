/** What another program can be told about. */
export const webhookEvents = [
  "lead.created", "customer.created", "customer.updated", "job.created", "job.updated", "estimate.created", "estimate.updated", "invoice.created", "payment.created",
] as const;
export type WebhookEvent = (typeof webhookEvents)[number];
