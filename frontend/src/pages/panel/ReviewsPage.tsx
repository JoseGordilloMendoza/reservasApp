import { ChatCircleText, Eye, EyeSlash, PencilSimple } from "@phosphor-icons/react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { Skeleton } from "../../components/Skeleton";
import { Stars } from "../../components/Stars";
import { TextAreaField } from "../../components/TextAreaField";
import { formatShortDate } from "../../lib/dates";
import { usePanelBusiness, useReplyToReview, useReviews, useSetReviewHidden } from "../../lib/panelQueries";
import type { PanelReview } from "../../lib/panelTypes";
import { formatCode } from "../../lib/payment";
import { reviewMonth } from "../../lib/reviews";

function ReplyForm({ review, onDone }: { review: PanelReview; onDone: () => void }) {
  const reply = useReplyToReview();
  const [text, setText] = useState(review.reply);

  function submit(event: FormEvent) {
    event.preventDefault();
    reply.mutate({ id: review.id, reply: text }, { onSuccess: onDone });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <TextAreaField
        label="Tu respuesta"
        rows={3}
        maxLength={500}
        hint="Se ve en tu página, debajo de la reseña. Agradece y, si algo salió mal, di qué harás."
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {reply.error && (
        <p role="alert" className="font-semibold text-danger">
          No pudimos guardar tu respuesta. {reply.error.message}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" busy={reply.isPending}>
          {reply.isPending ? "Guardando" : "Publicar respuesta"}
        </Button>
        <Button variant="plain" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function ReviewItem({ review, timeZone }: { review: PanelReview; timeZone: string }) {
  const [answering, setAnswering] = useState(false);
  const visibility = useSetReviewHidden();
  const ownHidden = review.hidden_by_business && !review.hidden;

  return (
    <li className={`grid gap-3 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm ${review.hidden || review.hidden_by_business ? "opacity-90" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-display text-xl font-bold leading-tight">{review.author_name}</p>
          <p className="text-sm text-muted first-letter:uppercase">{reviewMonth(review.created_at, timeZone)}</p>
        </div>
        <Stars rating={review.rating} size={20} />
      </div>
      {review.hidden && (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-edge-strong px-3 py-2 text-sm font-semibold">
          <EyeSlash aria-hidden="true" />
          El equipo de MiReserva la ocultó: no se ve en tu página ni cuenta para el promedio.
        </p>
      )}
      {ownHidden && (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-edge-strong px-3 py-2 text-sm font-semibold">
          <EyeSlash aria-hidden="true" />
          La ocultaste: no se ve en tu página ni cuenta para el promedio.
        </p>
      )}
      {review.comment ? <p className="whitespace-pre-line">{review.comment}</p> : <p className="text-sm text-muted">Sin comentario.</p>}
      <p className="text-sm text-muted">
        Por{" "}
        <Link to={`/panel/reservas/${review.booking.id}`} className="font-semibold text-text underline underline-offset-2">
          {review.booking.service}, {formatShortDate(review.booking.starts_at, timeZone)} ({formatCode(review.booking.code)})
        </Link>
      </p>

      {review.reply && !answering && (
        <div className="rounded-box border-l-4 border-line bg-paper px-3 py-2 text-sm">
          <p className="font-display font-bold">Tu respuesta</p>
          <p className="mt-0.5 whitespace-pre-line">{review.reply}</p>
        </div>
      )}
      {answering ? (
        <ReplyForm review={review} onDone={() => setAnswering(false)} />
      ) : (
        <Button variant="plain" onClick={() => setAnswering(true)}>
          <PencilSimple aria-hidden="true" />
          {review.reply ? "Cambiar respuesta" : "Responder"}
        </Button>
      )}
      {/* The owner's choice (D149). What the team hid is not theirs to show again. */}
      {!review.hidden && !answering && (
        <Button
          variant="plain"
          busy={visibility.isPending}
          busyLabel={review.hidden_by_business ? "Mostrando" : "Ocultando"}
          onClick={() => visibility.mutate({ id: review.id, hidden: !review.hidden_by_business })}
        >
          {review.hidden_by_business ? <Eye aria-hidden="true" /> : <EyeSlash aria-hidden="true" />}
          {review.hidden_by_business ? "Mostrar en mi página" : "Ocultar de mi página"}
        </Button>
      )}
    </li>
  );
}

/** What customers who went say, and the owner's answers (D123). The owner answers, and can hide one from the page (D149). */
export function ReviewsPage() {
  const business = usePanelBusiness();
  const [page, setPage] = useState(1);
  const reviews = useReviews(page);
  const timeZone = business.data?.timezone ?? "America/Lima";

  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Reseñas</h1>
      <p className="max-w-[65ch] text-muted">
        Solo dejan reseña quienes reservaron entrando con Google y ya fueron, una por reserva. Puedes responder cada una en
        público, y ocultar de tu página la que no quieras mostrar: deja de contar para el promedio y puedes volver a
        mostrarla cuando quieras. El promedio aparece en tu página desde 3 reseñas.
      </p>

      {reviews.isPending && (
        <div className="grid gap-3" aria-busy="true" aria-label="Cargando">
          <Skeleton className="h-[160px]" />
          <Skeleton className="h-[160px]" />
        </div>
      )}
      {reviews.isError && (
        <p role="alert" className="font-semibold text-danger">
          No pudimos cargar las reseñas. {reviews.error.message}
        </p>
      )}

      {reviews.isSuccess && reviews.data.count === 0 && (
        <div className="grid gap-2 rounded-box border border-dashed border-edge p-5">
          <p className="flex items-center gap-2 font-display text-xl font-bold">
            <ChatCircleText aria-hidden="true" />
            Todavía no tienes reseñas
          </p>
          <p className="text-muted">
            Llegan cuando marcas una reserva como atendida: tu cliente puede dejarla desde su boleto.
          </p>
        </div>
      )}

      {reviews.isSuccess && reviews.data.results.length > 0 && (
        <ul className="grid items-start gap-4 xl:grid-cols-2">
          {reviews.data.results.map((review) => (
            <ReviewItem key={review.id} review={review} timeZone={timeZone} />
          ))}
        </ul>
      )}

      {reviews.isSuccess && (reviews.data.previous || reviews.data.next) && (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="plain" disabled={!reviews.data.previous} onClick={() => setPage((current) => current - 1)}>
            Más nuevas
          </Button>
          <Button variant="plain" disabled={!reviews.data.next} onClick={() => setPage((current) => current + 1)}>
            Más antiguas
          </Button>
        </div>
      )}
    </div>
  );
}
