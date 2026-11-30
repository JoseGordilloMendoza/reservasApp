import { CheckCircle, Star, WarningCircle } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "../lib/api";
import { bookingKey } from "../lib/bookingRef";
import type { BookingRef } from "../lib/bookingRef";
import { RATING_WORDS } from "../lib/reviews";
import type { BookingDetails } from "../lib/types";
import { Box } from "./Box";
import { Button } from "./Button";
import { GoogleSignInButton, googleClientId } from "./GoogleSignInButton";
import { Stars } from "./Stars";
import { TextAreaField } from "./TextAreaField";

/** Five stars to choose from: real radio buttons, drawn as stars, each saying what it means. */
function StarChoice({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="font-display text-base font-bold">Tu calificación</legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((stars) => (
          <label
            key={stars}
            className="press grid size-12 cursor-pointer place-items-center rounded-xl has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-line"
          >
            <input type="radio" name="rating" value={stars} checked={value === stars} onChange={() => onChange(stars)} className="sr-only" />
            <Star aria-hidden="true" size={34} weight={stars <= value ? "fill" : "regular"} />
            <span className="sr-only">
              {stars} {stars === 1 ? "estrella" : "estrellas"}: {RATING_WORDS[stars]}
            </span>
          </label>
        ))}
        <span aria-hidden="true" className="ml-2 font-semibold">
          {value ? RATING_WORDS[value] : ""}
        </span>
      </div>
    </fieldset>
  );
}

/**
 * The customer's review of a booking, on its ticket (D123). It can be written once the business marks the
 * booking as completed, and only by the Google account that made it: Google is asked again on publishing,
 * so a forwarded ticket link is not enough.
 */
export function ReviewBox({ booking, bookingRef }: { booking: BookingDetails; bookingRef: BookingRef }) {
  // Opened with the session, the account already proved who it is: Google is not asked again (D130).
  const signedIn = bookingRef.kind === "account";
  const queryClient = useQueryClient();
  const review = booking.review ?? null;
  const [editing, setEditing] = useState(!review);
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [deleting, setDeleting] = useState(false);
  const [said, setSaid] = useState("");
  const [googleError, setGoogleError] = useState("");

  const done = (updated: BookingDetails, message: string) => {
    queryClient.setQueryData(bookingKey(bookingRef), updated);
    // The business page shows the reviews too.
    void queryClient.invalidateQueries({ queryKey: ["business", booking.business.slug] });
    setSaid(message);
  };
  const write = useMutation({
    mutationFn: (credential?: string) =>
      api.writeReviewAt(bookingRef, { ...(credential ? { google_credential: credential } : {}), rating, comment: comment.trim() }),
    onSuccess: (updated) => {
      setEditing(false);
      done(updated, "Gracias. Tu reseña ya está publicada.");
    },
  });
  const remove = useMutation({
    mutationFn: (credential?: string) => api.deleteReviewAt(bookingRef, credential),
    onSuccess: (updated) => {
      setDeleting(false);
      setRating(0);
      setComment("");
      setEditing(true);
      done(updated, "Tu reseña se borró.");
    },
  });

  if (!signedIn && !googleClientId()) return null;
  if (!booking.can_review && !review) return null;
  const error = write.error ?? remove.error;

  return (
    <Box className="grid gap-4 p-5">
      <h2 className="font-display text-2xl font-bold leading-tight">
        {review && !editing ? "Tu reseña" : `¿Cómo te fue en ${booking.business.name}?`}
      </h2>

      {review && !editing && (
        <div className="grid gap-2">
          <Stars rating={review.rating} size={22} />
          {review.comment && <p className="whitespace-pre-line">{review.comment}</p>}
          {review.reply && (
            <div className="rounded-box border-l-4 border-line bg-paper px-3 py-2 text-sm">
              <p className="font-display font-bold">Respuesta de {booking.business.name}</p>
              <p className="mt-0.5 whitespace-pre-line">{review.reply}</p>
            </div>
          )}
          {!deleting && (
            <div className="mt-2 grid grid-cols-2 gap-3">
              {booking.can_review ? (
                <Button variant="plain" onClick={() => setEditing(true)}>
                  Cambiar
                </Button>
              ) : (
                <span />
              )}
              <Button variant="plain" onClick={() => setDeleting(true)}>
                Borrar
              </Button>
            </div>
          )}
          {deleting && (
            <div className="grid gap-3 rounded-box border border-edge p-3">
              <p className="font-semibold">
                {signedIn ? "¿Borrar tu reseña? Deja de verse en la página del negocio." : "Para borrarla, entra con la misma cuenta de Google con la que reservaste."}
              </p>
              {signedIn ? (
                <Button variant="ink" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
                  Sí, borrar
                </Button>
              ) : (
                <GoogleSignInButton onCredential={(credential) => remove.mutate(credential)} onError={setGoogleError} />
              )}
              <Button variant="plain" onClick={() => setDeleting(false)}>
                No borrar
              </Button>
            </div>
          )}
        </div>
      )}

      {editing && booking.can_review && (
        <div className="grid gap-4">
          <StarChoice value={rating} onChange={setRating} />
          <TextAreaField
            label="Cuéntalo (opcional)"
            rows={3}
            maxLength={500}
            placeholder="Qué te gustó, qué mejorarías."
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <p className="text-sm text-muted">
            Se publica con tu nombre y la inicial de tu apellido.
            {signedIn ? "" : " Para publicarla, entra con la misma cuenta de Google con la que reservaste."}
          </p>
          {rating > 0 ? (
            signedIn ? (
              <Button disabled={write.isPending} onClick={() => write.mutate(undefined)}>
                {write.isPending ? "Publicando" : "Publicar reseña"}
              </Button>
            ) : (
              <GoogleSignInButton onCredential={(credential) => write.mutate(credential)} onError={setGoogleError} />
            )
          ) : (
            <p className="text-sm font-semibold">Elige de 1 a 5 estrellas para publicar.</p>
          )}
          {review && (
            <Button variant="plain" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          )}
        </div>
      )}

      <p aria-live="polite" className="flex items-center gap-2 font-semibold empty:hidden">
        {said && <CheckCircle aria-hidden="true" weight="fill" />}
        {said}
      </p>
      {(error || googleError) && (
        <p role="alert" className="flex items-start gap-2 rounded-box border border-danger p-3 font-semibold text-danger">
          <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
          {error?.message ?? googleError}
        </p>
      )}
    </Box>
  );
}
