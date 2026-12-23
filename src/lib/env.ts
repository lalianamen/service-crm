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
  /** Without a storage the site works, but photos and files are off. */
  get files() {
    const { FILES_URL: url, FILES_KEY_ID: accessKeyId, FILES_SECRET: secretAccessKey, FILES_REGION: region } = process.env;
    return url && accessKeyId && secretAccessKey && region ? { url: url.replace(/\/$/, ""), accessKeyId, secretAccessKey, region } : null;
  },
  /** Without a mail server the site works, but cannot send password links. */
  get smtpUrl() {
    return process.env.SMTP_URL || null;
  },
  get mailFrom() {
    return required("MAIL_FROM");
  },
  get openSignup() {
    return process.env.SIGNUP === "open";
  },
  get setupToken() {
    return process.env.SETUP_TOKEN || null;
  },
};
