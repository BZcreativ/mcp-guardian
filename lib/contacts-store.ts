import type { ChainNamespace, TrustedContact } from "@/types/guardian";
import { DEFAULT_TRUSTED_CONTACTS } from "./guardian/contacts";

const CONTACTS_KEY = "mcp_guardian_contacts_v1";
const CONTACTS_EVENT = "mcp-guardian-contacts-updated";

let cachedRaw: string | null = null;
let cachedContacts: TrustedContact[] = DEFAULT_TRUSTED_CONTACTS;

export function loadContacts(): TrustedContact[] {
  if (typeof window === "undefined") return DEFAULT_TRUSTED_CONTACTS;
  try {
    const raw = window.localStorage.getItem(CONTACTS_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedContacts = DEFAULT_TRUSTED_CONTACTS;
      return DEFAULT_TRUSTED_CONTACTS;
    }
    if (raw === cachedRaw) return cachedContacts;
    const parsed = JSON.parse(raw);
    cachedRaw = raw;
    cachedContacts =
      Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : DEFAULT_TRUSTED_CONTACTS;
    return cachedContacts;
  } catch {
    return DEFAULT_TRUSTED_CONTACTS;
  }
}

export function getServerContactsSnapshot(): TrustedContact[] {
  return DEFAULT_TRUSTED_CONTACTS;
}

export function subscribeContacts(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(CONTACTS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(CONTACTS_EVENT, handler);
  };
}

export function addTrustedContact(input: {
  alias: string;
  address: string;
  chainNamespace?: ChainNamespace;
}): TrustedContact[] {
  const existing = loadContacts();
  const next: TrustedContact[] = [
    ...existing.filter(
      (c) => c.alias.toLowerCase() !== input.alias.trim().toLowerCase()
    ),
    {
      id: `contact-${Date.now()}`,
      alias: input.alias.trim(),
      address: input.address.trim(),
      chainNamespace: input.chainNamespace ?? "eip155",
      verifiedAt: new Date().toISOString(),
    },
  ];
  if (typeof window !== "undefined") {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(CONTACTS_KEY, serialized);
    cachedRaw = serialized;
    cachedContacts = next;
    window.dispatchEvent(new Event(CONTACTS_EVENT));
  }
  return next;
}

export function removeTrustedContact(id: string): TrustedContact[] {
  const existing = loadContacts();
  const next = existing.filter((c) => c.id !== id);
  if (typeof window !== "undefined") {
    const serialized = JSON.stringify(next);
    window.localStorage.setItem(CONTACTS_KEY, serialized);
    cachedRaw = serialized;
    cachedContacts = next.length > 0 ? next : DEFAULT_TRUSTED_CONTACTS;
    window.dispatchEvent(new Event(CONTACTS_EVENT));
  }
  return next;
}
