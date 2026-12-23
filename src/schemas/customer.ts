import { z } from "zod";

const text = (max: number) => z.string().trim().max(max, "too_long");

export const contactSchema = z
  .object({
    id: z.uuid().nullable(),
    type: z.enum(["phone", "email"]),
    label: text(50),
    value: text(320),
    is_primary: z.boolean(),
  })
  .superRefine((contact, ctx) => {
    if (!contact.value) return;
    if (contact.type === "email" && !z.email().safeParse(contact.value).success)
      ctx.addIssue({ code: "custom", path: ["value"], message: "bad_email" });
    if (contact.type === "phone" && contact.value.replace(/\D/g, "").length < 7)
      ctx.addIssue({ code: "custom", path: ["value"], message: "bad_phone" });
  });

export const addressSchema = z
  .object({
    id: z.uuid().nullable(),
    street: text(300),
    unit: text(50),
    city: text(100),
    state: text(50),
    zip: text(20),
    note: text(1000),
    is_office: z.boolean(),
  })
  .superRefine((address, ctx) => {
    if (!address.street && (address.unit || address.city || address.zip || address.note))
      ctx.addIssue({ code: "custom", path: ["street"], message: "street_required" });
  });

/** Shared by the form and the server. Empty contact and address rows are dropped. */
export const customerSchema = z
  .object({
    first_name: text(100),
    last_name: text(100),
    company_name: text(200),
    display_name: text(200),
    type: z.enum(["homeowner", "business"]),
    source: text(100),
    payment_terms_days: z
      .string()
      .trim()
      .regex(/^\d{0,3}$/, "bad_days")
      .refine((v) => Number(v) <= 365, "bad_days"),
    do_not_service: z.boolean(),
    sms_consent: z.boolean(),
    email_consent: z.boolean(),
    bills_to_customer_id: z.uuid().nullable(),
    contacts: z.array(contactSchema).max(20),
    addresses: z.array(addressSchema).max(50),
  })
  .superRefine((customer, ctx) => {
    const hasPhone = customer.contacts.some((c) => c.type === "phone" && c.value);
    if (!customer.first_name && !customer.last_name && !customer.company_name && !hasPhone)
      ctx.addIssue({ code: "custom", path: ["first_name"], message: "name_company_or_phone_required" });
  })
  .transform((customer) => {
    const contacts = customer.contacts.filter((c) => c.value);
    for (const type of ["phone", "email"] as const) {
      const same = contacts.filter((c) => c.type === type);
      const primary = same.find((c) => c.is_primary) ?? same[0];
      for (const contact of same) contact.is_primary = contact === primary;
    }
    const addresses = customer.addresses.filter((a) => a.street);
    const office = addresses.find((a) => a.is_office);
    for (const address of addresses) address.is_office = address === office;
    return {
      ...customer,
      payment_terms_days: customer.payment_terms_days === "" ? null : Number(customer.payment_terms_days),
      contacts,
      addresses,
    };
  });

export type CustomerInput = z.input<typeof customerSchema>;
export type CustomerData = z.output<typeof customerSchema>;

export const customerListSchema = z.object({
  q: z.string().trim().max(200).catch(""),
  filter: z.enum(["all", "needs_details", "do_not_service", "deleted"]).catch("all"),
  type: z.enum(["homeowner", "business"]).optional().catch(undefined),
  source: z.string().max(100).optional().catch(undefined),
  sort: z.enum(["recent", "name"]).catch("recent"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type CustomerListQuery = z.output<typeof customerListSchema>;
