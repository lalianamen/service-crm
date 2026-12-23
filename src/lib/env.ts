import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} is not set. See .env.example.`);
  return value;
}

export const env = {
  get appUrl() {
    return required("APP_URL").replace(/\/$/, "");
  },
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get authDatabaseUrl() {
    return required("AUTH_DATABASE_URL");
  },
  get authSecret() {
    return required("AUTH_SECRET");
  },
  /** Without the keys from Google the site works, but has no Google button. */
  get google() {
    const [clientId, clientSecret] = [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET];
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
  /** Without this key addresses are typed by hand, with no suggestions. */
  get geoapifyKey() {
    return process.env.GEOAPIFY_API_KEY || null;
  },
  /** Claude API. Without it the assistant says what it needs and everything else works. */
  get anthropicKey() {
    return process.env.ANTHROPIC_API_KEY || null;
  },
  /** The key and the address came from the hosting, not from the owner: paid with the free credits that keep the site running. */
  get freeAssistant() {
    return Boolean(process.env.ANTHROPIC_BASE_URL);
  },
  /** Twilio calls the site; this token proves that it is Twilio. Without it there is no telephony. */
  get twilioToken() {
    return process.env.TWILIO_AUTH_TOKEN || null;
  },
  /** Without a storage the site works, but photos and files are off. */
  get files() {
    const { FILES_URL: url, FILES_KEY_ID: accessKeyId, FILES_SECRET: secretAccessKey, FILES_REGION: region } = process.env;
    return url && accessKeyId && secretAccessKey && region ? { url: url.replace(/\/$/, ""), accessKeyId, secretAccessKey, region } : null;
  },
  /** 32 random bytes in base64. Without it, and the address, no copies are made. */
  get backup() {
    const { BACKUP_KEY: key, BACKUP_DATABASE_URL: url } = process.env;
    return key && url ? { key, url } : null;
  },
  /** Gmail with an app password, or any mail server. Without either the site works, but sends no email. */
  get mail() {
    const { GMAIL_USER: user, GMAIL_APP_PASSWORD: pass, SMTP_URL: url } = process.env;
    if (user && pass) return { transport: { host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass.replace(/\s/g, "") } }, from: user };
    return url ? { transport: url, from: required("MAIL_FROM") } : null;
  },
  get openSignup() {
    return process.env.SIGNUP === "open";
  },
  get setupToken() {
    return process.env.SETUP_TOKEN || null;
  },
};
