import { SignOut, UserCircle } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { Box } from "../components/Box";
import { Button, buttonClass } from "../components/Button";
import { api } from "../lib/api";
import { keepAccount, useAccount } from "../lib/customerSession";
import { forgetRemembered } from "../lib/remembered";
import { signOut } from "../lib/signIn";
import { displayPhone } from "../lib/whatsapp";

/** The customer's own account (D130): who they are, what is remembered, and how to sign out. */
export function AccountPage() {
  const account = useAccount();
  const navigate = useNavigate();
  // Bring the copy on this device up to date: favorites or data changed on another phone.
  const fresh = useQuery({ queryKey: ["account"], queryFn: api.account, enabled: account !== null });
  useEffect(() => {
    if (fresh.data) keepAccount(fresh.data);
  }, [fresh.data]);

  if (!account) return <Navigate to="/entrar?volver=/mi-cuenta" replace />;

  return (
    <div className="mx-auto grid max-w-[28rem] gap-6 pt-4 lg:max-w-[60rem] lg:grid-cols-2 lg:items-start">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl lg:col-span-2">Mi cuenta</h1>

      <Box className="grid gap-4 p-6">
        <p className="flex items-center gap-3">
          <UserCircle aria-hidden="true" size={40} />
          <span className="grid">
            <span className="font-display text-xl font-bold leading-tight">{account.name || account.email}</span>
            <span className="break-all text-sm text-muted">{account.email}</span>
          </span>
        </p>
        <dl className="grid gap-1">
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-muted">Celular para tus reservas:</dt>
            <dd className="font-semibold">{account.phone ? displayPhone(account.phone) : "Aún no lo guardaste"}</dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-muted">Favoritos:</dt>
            <dd className="font-semibold">{account.favorites.length}</dd>
          </div>
        </dl>
        {account.phone && (
          <button
            type="button"
            onClick={forgetRemembered}
            className="inline-flex min-h-[44px] w-fit items-center px-1 text-sm font-semibold underline underline-offset-4"
          >
            Olvidar mi celular
          </button>
        )}
        <Link to="/mis-reservas" className={buttonClass("primary")}>
          Ver mis reservas
        </Link>
      </Box>

      <Box className="grid gap-3 p-6">
        <p className="text-muted">
          Al salir, tus favoritos y tus datos quedan en tu cuenta. En este celular vuelve lo que tenías antes de entrar.
        </p>
        <Button
          variant="plain"
          onClick={() => {
            signOut();
            navigate("/", { replace: true });
          }}
        >
          <SignOut aria-hidden="true" />
          Salir
        </Button>
      </Box>
    </div>
  );
}
