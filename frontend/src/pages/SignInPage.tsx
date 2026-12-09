import { Check, Storefront, WarningCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { Box } from "../components/Box";
import {
  GoogleSignInButton,
  googleClientId,
} from "../components/GoogleSignInButton";
import { useAccount } from "../lib/customerSession";
import { signInWithGoogle } from "../lib/signIn";

const WHY = [
  "Ves tus reservas en cualquier celular o computadora.",
  "No vuelves a escribir tu nombre ni tu celular.",
  "Tus favoritos te siguen a donde entres.",
  "Tu reserva sale verificada: el negocio sabe que eres tú.",
  "Puedes dejar una reseña después de ir.",
];

/** Where the customer signs in (D130). Optional: booking never needs it. Owners are sent to their panel. */
export function SignInPage() {
  const account = useAccount();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Back to where they came from, only within the site.
  const back = params.get("volver")?.startsWith("/")
    ? params.get("volver")!
    : "/mis-reservas";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (account && !busy) return <Navigate to={back} replace />;

  async function enter(credential: string) {
    setBusy(true);
    setError("");
    try {
      await signInWithGoogle(credential);
      navigate(back, { replace: true });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No pudimos entrar con Google. Inténtalo otra vez.",
      );
      setBusy(false);
    }
  }

  return (
    // On a computer, why to sign in on one side and the way in on the other; one column on a phone.
    <div className="mx-auto grid max-w-[28rem] gap-6 pt-4 lg:max-w-[60rem] lg:grid-cols-2 lg:items-start lg:gap-x-12">
      {/* On a phone both columns melt into one, in the order a person needs: what it is, the button, why. */}
      <div className="grid gap-5 max-lg:contents">
        <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] max-lg:order-1 sm:text-4xl lg:text-5xl">
          Entra a tu cuenta
        </h1>
        <p className="text-lg max-lg:order-2">
          Con tu cuenta de Google, <strong>sin contraseña</strong>. Es opcional:
          puedes reservar sin entrar.
        </p>
        <ul className="grid gap-2 max-lg:order-4">
          {WHY.map((reason) => (
            <li key={reason} className="flex items-start gap-2">
              <Check
                aria-hidden="true"
                weight="bold"
                className="mt-1 shrink-0"
              />
              {reason}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-6 max-lg:contents lg:pt-16">
        <Box className="grid gap-5 p-6 max-lg:order-3">
          {googleClientId() ? (
            <GoogleSignInButton
              onCredential={(credential) => void enter(credential)}
              onError={setError}
            />
          ) : (
            <p className="rounded-box border border-dashed border-edge p-3 font-semibold">
              Entrar con Google no está disponible por ahora. Puedes reservar
              igual, sin cuenta.
            </p>
          )}
          {busy && (
            <p role="status" className="font-semibold">
              Entrando...
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-box border border-danger p-3 font-semibold text-danger"
            >
              <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
          <p className="text-sm text-muted">
            Lo que guardaste en este celular (favoritos y tus datos) pasa a tu
            cuenta. Al salir, este celular queda como estaba.
          </p>
        </Box>

        <Link
          to="/panel/entrar"
          className="flex items-center gap-3 rounded-box border border-edge bg-surface p-4 font-semibold text-text shadow-card-sm max-lg:order-5"
        >
          <Storefront aria-hidden="true" size={26} />
          <span>
            ¿Tienes un negocio?{" "}
            <span className="underline underline-offset-4">
              Entra a tu panel
            </span>
          </span>
        </Link>
      </div>
    </div>
  );
}
