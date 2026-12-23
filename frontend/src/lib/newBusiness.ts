import type { Category } from "./categories";
import type { Delivery, NewPlatformBranch, NewPlatformBusiness } from "./platformTypes";

// The form for opening a business: what is typed, what is wrong with it, and what the API gets.

export interface NewBusinessValues {
  name: string;
  slug: string;
  /** Chosen on purpose: one picked beforehand would go unnoticed, with the wrong rules and examples. */
  category: Category | "";
  ownerEmail: string;
  ownerFirstName: string;
  ownerLastName: string;
  /** An email to choose a password, or a temporary password to hand over. */
  delivery: Delivery;
  plan: string;
  /** In soles per month. */
  price: string;
  /** A trial counted in days from today, or an end date picked by hand. */
  term: "trial" | "date";
  trialDays: string;
  validUntil: string;
}

export type NewBusinessErrors = Partial<Record<keyof NewBusinessValues, string>>;

export const DEFAULT_TRIAL_DAYS = "30";

export const emptyBusiness = (): NewBusinessValues => ({
  name: "",
  slug: "",
  category: "",
  ownerEmail: "",
  ownerFirstName: "",
  ownerLastName: "",
  delivery: "email",
  plan: "",
  price: "",
  term: "trial",
  trialDays: DEFAULT_TRIAL_DAYS,
  validUntil: "",
});

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PRICE = /^\d{1,6}([.,]\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateNewBusiness(values: NewBusinessValues): NewBusinessErrors {
  const errors: NewBusinessErrors = {};

  if (!values.name.trim()) errors.name = "Escribe el nombre del negocio.";

  if (!values.category) errors.category = "Elige la categoría del negocio.";

  const slug = values.slug.trim();
  if (slug && !SLUG.test(slug)) errors.slug = "Solo minúsculas, números y guiones, por ejemplo canchas-el-sol.";

  if (!values.ownerEmail.trim()) errors.ownerEmail = "Escribe el correo del dueño.";
  else if (!EMAIL.test(values.ownerEmail.trim())) errors.ownerEmail = "Revisa el correo: parece incompleto.";

  const price = values.price.trim();
  if (!price) errors.price = "Escribe el precio mensual acordado.";
  else if (!PRICE.test(price)) errors.price = "Escribe el precio en soles, por ejemplo 80 o 79.90.";

  if (values.term === "trial") {
    const days = values.trialDays.trim();
    if (!/^\d+$/.test(days) || Number(days) < 1 || Number(days) > 365) errors.trialDays = "Entre 1 y 365 días.";
  } else if (!DATE.test(values.validUntil)) {
    errors.validUntil = "Elige hasta qué día vale.";
  }

  return errors;
}

/** What the API receives. Call it only with values that passed `validateNewBusiness`. */
export function toNewBusiness(values: NewBusinessValues): NewPlatformBusiness {
  const slug = values.slug.trim();
  const firstName = values.ownerFirstName.trim();
  const lastName = values.ownerLastName.trim();
  const plan = values.plan.trim();

  return {
    name: values.name.trim(),
    ...(slug ? { slug } : {}),
    category: values.category as Category,
    delivery: values.delivery,
    owner: {
      email: values.ownerEmail.trim(),
      ...(firstName ? { first_name: firstName } : {}),
      ...(lastName ? { last_name: lastName } : {}),
    },
    subscription: {
      ...(plan ? { plan_name: plan } : {}),
      price: Number(values.price.trim().replace(",", ".")).toFixed(2),
      ...(values.term === "trial" ? { trial_days: Number(values.trialDays.trim()) } : { valid_until: values.validUntil }),
    },
  };
}

/** Where the API's field names land in the form. */
export const SERVER_FIELD: Record<string, keyof NewBusinessValues> = {
  name: "name",
  slug: "slug",
  category: "category",
  "owner.email": "ownerEmail",
  "owner.first_name": "ownerFirstName",
  "owner.last_name": "ownerLastName",
  "subscription.plan_name": "plan",
  "subscription.price": "price",
  "subscription.trial_days": "trialDays",
  "subscription.valid_until": "validUntil",
};

// Another branch of a business (D150): the owner, category and rules come from it; the rest is typed here.

export interface NewBranchValues {
  name: string;
  slug: string;
  address: string;
  /** Start with the same spaces, hours and services; the prices are then changed where they differ. */
  copyCatalog: boolean;
  plan: string;
  price: string;
  term: "trial" | "date";
  trialDays: string;
  validUntil: string;
}

export type NewBranchErrors = Partial<Record<keyof NewBranchValues, string>>;

export const emptyBranch = (plan = "", price = ""): NewBranchValues => ({
  name: "",
  slug: "",
  address: "",
  copyCatalog: true,
  plan,
  price,
  term: "trial",
  trialDays: DEFAULT_TRIAL_DAYS,
  validUntil: "",
});

export function validateBranch(values: NewBranchValues): NewBranchErrors {
  // The same rules as a new business, on the fields a branch has.
  const found = validateNewBusiness({ ...emptyBusiness(), ...values, category: "otros", ownerEmail: "sede@ejemplo.pe", delivery: "credentials" });
  const errors: NewBranchErrors = {};
  for (const key of ["name", "slug", "price", "trialDays", "validUntil"] as const) {
    if (found[key]) errors[key] = found[key];
  }
  if (errors.name) errors.name = "Escribe el nombre de la sede, por ejemplo Peloteros Miraflores.";
  return errors;
}

export function toNewBranch(values: NewBranchValues): NewPlatformBranch {
  const slug = values.slug.trim();
  const plan = values.plan.trim();
  return {
    name: values.name.trim(),
    ...(slug ? { slug } : {}),
    address: values.address.trim(),
    copy_catalog: values.copyCatalog,
    subscription: {
      ...(plan ? { plan_name: plan } : {}),
      price: Number(values.price.trim().replace(",", ".")).toFixed(2),
      ...(values.term === "trial" ? { trial_days: Number(values.trialDays.trim()) } : { valid_until: values.validUntil }),
    },
  };
}
