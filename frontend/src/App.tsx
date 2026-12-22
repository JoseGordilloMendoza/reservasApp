import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

import { Layout } from "./components/Layout";
import { RequirePlatform } from "./components/platform/RequirePlatform";
import { RequireAuth } from "./components/RequireAuth";
import { ScrollToTop } from "./components/ScrollToTop";
import { Notices } from "./components/Notices";
import { Spinner } from "./components/Spinner";

const BusinessPage = lazy(() => import("./pages/BusinessPage").then((module) => ({ default: module.BusinessPage })));
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { LoginPage } from "./pages/panel/LoginPage";

// Each of these is downloaded when its screen is first opened, not with the home page.
const MyBookingsPage = lazy(() => import("./pages/MyBookingsPage").then((m) => ({ default: m.MyBookingsPage })));
const SeriesPage = lazy(() => import("./pages/panel/SeriesPage").then((m) => ({ default: m.SeriesPage })));
const NewSeriesPage = lazy(() => import("./pages/panel/NewSeriesPage").then((m) => ({ default: m.NewSeriesPage })));
const SeriesDetailPage = lazy(() => import("./pages/panel/SeriesDetailPage").then((m) => ({ default: m.SeriesDetailPage })));
const NoticesPage = lazy(() => import("./pages/panel/NoticesPage").then((m) => ({ default: m.NoticesPage })));
const AgendaPage = lazy(() => import("./pages/panel/AgendaPage").then((m) => ({ default: m.AgendaPage })));
const BlocksPage = lazy(() => import("./pages/panel/BlocksPage").then((m) => ({ default: m.BlocksPage })));
const BookingDetailPage = lazy(() => import("./pages/panel/BookingDetailPage").then((m) => ({ default: m.BookingDetailPage })));
const BookingsPage = lazy(() => import("./pages/panel/BookingsPage").then((m) => ({ default: m.BookingsPage })));
const BusinessSettingsPage = lazy(() => import("./pages/panel/BusinessSettingsPage").then((m) => ({ default: m.BusinessSettingsPage })));
const CustomerDetailPage = lazy(() => import("./pages/panel/CustomerDetailPage").then((m) => ({ default: m.CustomerDetailPage })));
const CustomersPage = lazy(() => import("./pages/panel/CustomersPage").then((m) => ({ default: m.CustomersPage })));
const ChangePasswordPage = lazy(() => import("./pages/panel/ChangePasswordPage").then((m) => ({ default: m.ChangePasswordPage })));
const MorePage = lazy(() => import("./pages/panel/MorePage").then((m) => ({ default: m.MorePage })));
const NewPasswordPage = lazy(() => import("./pages/panel/NewPasswordPage").then((m) => ({ default: m.NewPasswordPage })));
const NewBookingPage = lazy(() => import("./pages/panel/NewBookingPage").then((m) => ({ default: m.NewBookingPage })));
const PanelHome = lazy(() => import("./pages/panel/PanelHome").then((m) => ({ default: m.PanelHome })));
const PanelLayout = lazy(() => import("./pages/panel/PanelLayout").then((m) => ({ default: m.PanelLayout })));
const RecoverPasswordPage = lazy(() => import("./pages/panel/RecoverPasswordPage").then((m) => ({ default: m.RecoverPasswordPage })));
const RulesSettingsPage = lazy(() => import("./pages/panel/RulesSettingsPage").then((m) => ({ default: m.RulesSettingsPage })));
const SchedulePage = lazy(() => import("./pages/panel/SchedulePage").then((m) => ({ default: m.SchedulePage })));
const ServicesPage = lazy(() => import("./pages/panel/ServicesPage").then((m) => ({ default: m.ServicesPage })));
const SettingsPage = lazy(() => import("./pages/panel/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const SpacesPage = lazy(() => import("./pages/panel/SpacesPage").then((m) => ({ default: m.SpacesPage })));
const SearchPage = lazy(() => import("./pages/SearchPage").then((m) => ({ default: m.SearchPage })));
const HowToBookPage = lazy(() => import("./pages/HowToBookPage").then((m) => ({ default: m.HowToBookPage })));
const SignInPage = lazy(() => import("./pages/SignInPage").then((m) => ({ default: m.SignInPage })));
const AccountPage = lazy(() => import("./pages/AccountPage").then((m) => ({ default: m.AccountPage })));
const AccountTicketPage = lazy(() => import("./pages/TicketPage").then((m) => ({ default: m.AccountTicketPage })));
const ReviewsPage = lazy(() => import("./pages/panel/ReviewsPage").then((m) => ({ default: m.ReviewsPage })));
const ActivityPage = lazy(() => import("./pages/platform/ActivityPage").then((m) => ({ default: m.ActivityPage })));
const BusinessAdminPage = lazy(() => import("./pages/platform/BusinessAdminPage").then((m) => ({ default: m.BusinessAdminPage })));
const BusinessesPage = lazy(() => import("./pages/platform/BusinessesPage").then((m) => ({ default: m.BusinessesPage })));
const NewBusinessPage = lazy(() => import("./pages/platform/NewBusinessPage").then((m) => ({ default: m.NewBusinessPage })));
const PlatformHome = lazy(() => import("./pages/platform/PlatformHome").then((m) => ({ default: m.PlatformHome })));
const PlatformLayout = lazy(() => import("./pages/platform/PlatformLayout").then((m) => ({ default: m.PlatformLayout })));
const TicketPage = lazy(() => import("./pages/TicketPage").then((m) => ({ default: m.TicketPage })));

/** Between one page and the next, only when it takes a moment. */
function PageLoading() {
  return (
    <div role="status" aria-label="Cargando" className="late grid min-h-dvh place-items-center text-accent-deep">
      <Spinner size={36} />
    </div>
  );
}

export function App() {
  return (
    <>
      <Notices />
      <ScrollToTop />
      <Suspense fallback={<PageLoading />}>
      <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="mis-reservas" element={<MyBookingsPage />} />
        <Route path="mis-reservas/:id" element={<AccountTicketPage />} />
        <Route path="buscar" element={<SearchPage />} />
        <Route path="como-reservar" element={<HowToBookPage />} />
        <Route path="entrar" element={<SignInPage />} />
        <Route path="mi-cuenta" element={<AccountPage />} />
        <Route path=":slug" element={<BusinessPage />} />
        <Route path=":slug/reserva/:token" element={<TicketPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="plataforma"
        element={
          <RequirePlatform>
            <PlatformLayout />
          </RequirePlatform>
        }
      >
        <Route index element={<PlatformHome />} />
        <Route path="negocios" element={<BusinessesPage />} />
        <Route path="negocios/nuevo" element={<NewBusinessPage />} />
        <Route path="negocios/:slug" element={<BusinessAdminPage />} />
        <Route path="actividad" element={<ActivityPage />} />
      </Route>

      <Route path="panel/entrar" element={<LoginPage />} />
      <Route path="panel/cambiar-contrasena" element={<ChangePasswordPage />} />
      <Route path="panel/recuperar" element={<RecoverPasswordPage />} />
      <Route path="panel/nueva-contrasena" element={<NewPasswordPage />} />
      <Route
        path="panel"
        element={
          <RequireAuth>
            <PanelLayout />
          </RequireAuth>
        }
      >
        <Route index element={<PanelHome />} />
        <Route path="reservas" element={<BookingsPage />} />
        <Route path="reservas/agenda" element={<AgendaPage />} />
        <Route path="reservas/nueva" element={<NewBookingPage />} />
        <Route path="reservas/:id" element={<BookingDetailPage />} />
        <Route path="clientes" element={<CustomersPage />} />
        <Route path="clientes/:id" element={<CustomerDetailPage />} />
        <Route path="fijos" element={<SeriesPage />} />
        <Route path="fijos/nuevo" element={<NewSeriesPage />} />
        <Route path="fijos/:id" element={<SeriesDetailPage />} />
        <Route path="bloqueos" element={<BlocksPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="ajustes/negocio" element={<BusinessSettingsPage />} />
        <Route path="ajustes/avisos" element={<NoticesPage />} />
        <Route path="ajustes/reglas" element={<RulesSettingsPage />} />
        <Route path="ajustes/espacios" element={<SpacesPage />} />
        <Route path="ajustes/espacios/:id/horario" element={<SchedulePage />} />
        <Route path="ajustes/servicios" element={<ServicesPage />} />
        <Route path="mas" element={<MorePage />} />
        <Route path="resenas" element={<ReviewsPage />} />
      </Route>
      </Routes>
      </Suspense>
    </>
  );
}
