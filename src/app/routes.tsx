import { useRef } from "react";
import { createBrowserRouter, Navigate, Outlet, useLocation, useParams, type RouteObject } from "react-router";
import { RouteError } from "./components/RouteError";
import { PageLoadingFallback } from "./components/PageLoadingFallback";
import { BuilderLoadingFallback } from "./components/builder/BuilderLoadingFallback";
import { NotFound } from "./pages/NotFound";
import { SidebarLayout } from "./components/SidebarLayout";
import { replacedPageHref } from "./lib/ordersLinks";
import { useAuth } from "./contexts/AuthContext";

/** Old paths keep working: they forward to the new address with the query string intact. */
/** Artwork Studio's own address. The studio runs in the Builder's Asset Workspace, without the garment. */
function ArtworkStudio() {
  const { assetId } = useParams();
  const { state } = useLocation();
  // The cover shows while the studio's code loads; without it the dark page behind flashed through.
  return <><BuilderLoadingFallback /><Navigate to={`/builder/ts-001?builder=redesign&section=artwork&asset=${encodeURIComponent(assetId ?? 'new')}`} state={state} replace /></>;
}

function Moved({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={to + search + hash} replace />;
}

/** Every route shows the Ceriga loader while its code loads on a cold start, never a blank page. */
function withLoader(routes: RouteObject[]): RouteObject[] {
  return routes.map((route) => (route.HydrateFallback || route.hydrateFallbackElement ? route : { ...route, HydrateFallback: PageLoadingFallback }));
}

/** Every top-level route gets a recoverable error screen; stale lazy page files reload once automatically. */
function withRouteErrors(routes: RouteObject[]): RouteObject[] {
  return routes.map(route => (route.errorElement || route.ErrorBoundary ? route : { ...route, errorElement: <RouteError /> }) as RouteObject);
}

/** No public landing pages for now: signed-out visitors go to log in, signed-in people to their own area. */
function StartPage() {
  const { authReady, isAuthenticated, user } = useAuth();
  if (!authReady) return <PageLoadingFallback />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'manufacturer') return <Navigate to="/manufacturer" replace />;
  if (user?.role === 'worker') return <Navigate to="/worker" replace />;
  return <Navigate to="/dashboard" replace />;
}

/** Pages that open without an account. Factories, workers and Ceriga staff have their own sign-in checks. */
const OPEN_PAGES = /^\/$|^\/(s|login|signup|features|how-it-works|pricing|onboarding|reset-password|account-setup|team-invite|team-password|worker-invite|worker|manufacturer|superadmin)(\/|$)/;
/** Editors can hold unsaved work, so a sign-in that runs out while one is open never closes it. */
const EDITORS = /^\/(builder|artwork|packaging|labels|studio|create\/real-view)(\/|$)/;

/** Signed-out visitors go to log in, then come back to the page they asked for. */
function SignedInOnly() {
  const { authReady, isAuthenticated, usingSupabase } = useAuth();
  const { pathname, search, hash } = useLocation();
  const wasSignedIn = useRef(false);
  if (isAuthenticated) wasSignedIn.current = true;
  if (!usingSupabase || isAuthenticated || (wasSignedIn.current && EDITORS.test(pathname))) return <Outlet />;
  if (!authReady) return <PageLoadingFallback />;
  return <Navigate to={`/login?redirectTo=${encodeURIComponent(pathname + search + hash)}`} replace />;
}

function behindSignIn(routes: RouteObject[]): RouteObject[] {
  const open = (route: RouteObject) => OPEN_PAGES.test(route.path ?? '/') || route.path === '*';
  return [...routes.filter(open), { element: <SignedInOnly />, children: routes.filter(route => !open(route)) }];
}

/** Production review, Production calendar and Shipping are now part of Orders. */
function ReplacedByOrders() {
  const { pathname, search, hash, state } = useLocation();
  return <Navigate to={replacedPageHref(pathname, search, hash, typeof state?.startOrderId === 'string' ? state.startOrderId : undefined)} replace />;
}

function LegacyCrmAccessRedirect(){const{audience,userId}=useParams();return <Navigate replace to={audience==='manufacturers'?'/superadmin/manufacturers':userId?(audience==='workers'?'/superadmin/workers/'+userId:'/superadmin/users/'+userId):'/superadmin/workers/roles'}/>;}
export const router = createBrowserRouter(behindSignIn(withRouteErrors(withLoader([
 { path: "/artwork", Component: ArtworkStudio },
 { path: "/artwork/:assetId", Component: ArtworkStudio },
 {path:"/artwork-studies",lazy:async()=>{const{ArtworkStudies}=await import("./pages/ArtworkStudies");return{Component:ArtworkStudies}}},
  ...(import.meta.env.DEV ? [{ path: '/garment-import-review', lazy: async () => ({ Component: (await import('./pages/GarmentImportReview')).GarmentImportReview }) }] : []),
  ...(import.meta.env.DEV ? [{ path: '/dev/clean-projects', lazy: async () => ({ Component: (await import('./pages/dev/CleanProjects')).CleanProjects }) }] : []),
  ...(import.meta.env.DEV ? [{ path: '/dev/builder-primitives', lazy: async () => ({ Component: (await import('./pages/dev/BuilderPrimitives')).BuilderPrimitives }) }] : []),
  {
    path: "/",
    Component: StartPage,
  },
  {
    path: "/s/:token",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/SharedView")).SharedView }),
  },
  { path: "/features", element: <Navigate to="/" replace /> },
  { path: "/how-it-works", element: <Navigate to="/" replace /> },
  { path: "/pricing", element: <Navigate to="/" replace /> },
  {
    path: "/onboarding",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/Onboarding")).Onboarding }),
  },
  {
    path: "/login",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/Login")).Login }),
  },
  {
    path: "/signup",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/Signup")).Signup }),
  },
  {
    path: "/dashboard",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Dashboard }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Dashboard"),
      ]);
      return {
        element: (
          <Layout>
            <Dashboard />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/inbox",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Notifications }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Notifications"),
      ]);
      return {
        element: (
          <Layout>
            <Notifications />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/help",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { default: Help }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Help"),
      ]);
      return {
        element: (
          <Layout>
            <Help />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/resources",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { default: Resources }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Resources"),
      ]);
      return {
        element: (
          <Layout>
            <Resources />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/support",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { SupportChatPage }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/SupportChatPage"),
      ]);
      return {
        element: (
          <Layout>
            <SupportChatPage />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/create/garment",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Catalog }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Catalog"),
      ]);
      return {
        element: (
          <Layout>
            <Catalog />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/builder/:productId?",
    HydrateFallback: BuilderLoadingFallback,
    lazy: async () => {
      const [{ Builder }, { BuilderDeviceGate }] = await Promise.all([import("./pages/Builder"), import("./components/builder/shell/BuilderDeviceGate")]);
      // Artwork Studio opens through the Builder (?asset=); the phone notice names it.
      return { Component: () => new URLSearchParams(location.search).has("asset")
        ? <BuilderDeviceGate editor="Artwork Studio" what="Designing artwork"><Builder /></BuilderDeviceGate>
        : <BuilderDeviceGate><Builder /></BuilderDeviceGate> };
    },
  },
  {
    path: "/projects",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Drafts }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Drafts"),
      ]);
      return {
        element: (
          <Layout>
            <Drafts />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/projects/drops/:id",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { DropDetail }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/DropDetail"),
      ]);
      return { element: <Layout><DropDetail /></Layout> };
    },
  },
  {
    path: "/create/real-view",
    // A focused full-screen flow, like the Builder and the tech pack upload.
    lazy: async () => {
      const { MockupRealView } = await import("./pages/MockupRealView");
      return { element: <MockupRealView /> };
    },
  },
  {
    path: "/create/new/:kind",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { NewProject }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/NewProject"),
      ]);
      return { element: <Layout><NewProject /></Layout> };
    },
  },
  {
    path: "/create",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Studio }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Studio"),
      ]);
      return {
        element: (
          <Layout>
            <Studio />
          </Layout>
        ),
      };
    },
  },
  { path: "/studio/design-tech-pack", lazy: async () => { const {DesignTechPack}=await import("./pages/DesignTechPack"); return {element:<DesignTechPack/>}; } },
  {
    path: "/studio/tech-pack",
    // A focused full-screen flow, like the Builder.
    lazy: async () => {
      const { TechPackIntake } = await import("./pages/TechPackIntake");
      return { element: <TechPackIntake /> };
    },
  },
  {
    path: "/studio/manufacturer",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { ManufacturerOrder }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/ManufacturerOrder"),
      ]);
      return {
        element: (
          <Layout>
            <ManufacturerOrder />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/studio/garment-photo-test",
    lazy: async () => {
      const { GarmentPhotoTest } = await import("./pages/GarmentPhotoTest");
      return { Component: GarmentPhotoTest };
    },
  },
  {
    path: "/packaging",
    // Packaging Studio: a focused full-screen editor, like the Builder.
    lazy: async () => {
      const [{ PackagingEditor }, { BuilderDeviceGate }] = await Promise.all([import("./pages/PackagingEditor"), import("./components/builder/shell/BuilderDeviceGate")]);
      return { element: <BuilderDeviceGate editor="Packaging Studio" what="Designing packaging"><PackagingEditor /></BuilderDeviceGate> };
    },
  },
  {
    path: "/labels",
    // Labels Studio: a focused full-screen editor, like Packaging Studio.
    lazy: async () => {
      const [{ LabelsEditor }, { BuilderDeviceGate }] = await Promise.all([import("./pages/LabelsEditor"), import("./components/builder/shell/BuilderDeviceGate")]);
      return { element: <BuilderDeviceGate editor="Labels Studio" what="Designing labels"><LabelsEditor /></BuilderDeviceGate> };
    },
  },
  {
    path: "/packaging/:productId",
    element: <Navigate to="/packaging" replace />,
  },
  {
    path: "/orders",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Orders }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Orders"),
      ]);
      return {
        element: (
          <Layout>
            <Orders />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/settings/ai-usage",
    lazy: async () => {
      const [{SidebarLayout:Layout},{AiUsage}]=await Promise.all([import('./components/SidebarLayout'),import('./pages/AiUsage')]);
      return {element:<Layout><AiUsage /></Layout>};
    },
  },
  {
    path: "/orders/billing",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Purchases }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Purchases"),
      ]);
      return {
        element: (
          <Layout>
            <Purchases />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/orders/:id/checkout/:optionId",
    lazy: async () => {
      const { OrderCheckout } = await import("./pages/OrderCheckout");
      return { element: <OrderCheckout /> };
    },
  },
  {
    path: "/orders/:id",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { OrderDetail }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/OrderDetail"),
      ]);
      return {
        element: (
          <Layout>
            <OrderDetail />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/delivery",
    lazy: async () => {
      const { default: Delivery } = await import("./pages/Delivery");
      return { Component: Delivery };
    },
  },
  {
    path: "/settings",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, mod] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Settings"),
      ]);
      const Settings = mod.default;
      return {
        element: (
          <Layout>
            <Settings />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/brand",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { BrandKit }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/BrandKit"),
      ]);
      return { element: <Layout><BrandKit /></Layout> };
    },
  },
  {
    path: "/library",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Library }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Library"),
      ]);
      return { element: <Layout><Library /></Layout> };
    },
  },
  { path: "/drafts", element: <Moved to="/projects" /> },
  { path: "/studio", element: <Moved to="/create" /> },
  { path: "/catalog", element: <Moved to="/create/garment" /> },
  { path: "/notifications", element: <Moved to="/inbox" /> },
  { path: "/purchases", element: <Moved to="/orders/billing" /> },
  {path:'/worker-invite',lazy:async()=>{const{WorkerInvitation}=await import('./pages/WorkerInvitation');return{Component:WorkerInvitation};}},
  ...['/worker','/worker/:page','/worker/orders/:orderId','/worker/quality/:orderId','/worker/workers/roles'].map(path=>({path,lazy:async()=>{const{WorkerWorkspace}=await import('./pages/WorkerWorkspace');return{Component:WorkerWorkspace};}})),
  {path:'/superadmin/workers/roles',lazy:async()=>{const[{SuperAdminLayout},{SuperAdminWorkerRoles}]=await Promise.all([import('./components/superadmin/SuperAdminLayout'),import('./pages/superadmin/SuperAdminWorkers')]);return{element:<SuperAdminLayout><SuperAdminWorkerRoles/></SuperAdminLayout>};}},
  {path:"/team-password",lazy:async()=>{const{TeamPasswordSetup}=await import("./pages/TeamPasswordSetup");return{Component:TeamPasswordSetup};}},
  {path:"/account-setup",lazy:async()=>{const{AccountSetup}=await import("./pages/AccountSetup");return{Component:AccountSetup};}},
  {path:"/team-invite",lazy:async()=>{const{TeamInvitation}=await import("./pages/TeamInvitation");return{Component:TeamInvitation};}},
  {
    path: "/messages",
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: "/manufacturer/login",
    lazy: async () => ({ Component: (await import("./pages/Login")).Login }),
  },
  {
    path: "/manufacturer/signup",
    lazy: async () => ({ Component: (await import("./pages/manufacturer/ManufacturerSignup")).ManufacturerSignup }),
  },
  {
    path: "/reset-password",
    lazy: async () => {
      const { ResetPassword } = await import("./pages/ResetPassword");
      return { Component: ResetPassword };
    },
  },
  {
    path: "/create/print",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { PrintOnDemand }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/PrintOnDemand"),
      ]);
      return {
        element: (
          <Layout>
            <PrintOnDemand />
          </Layout>
        ),
      };
    },
  },
  ...["quality-control", "quality-control/:orderId", "assignment", "assignment/quality/:orderId", "orders/review", "time-off", "shipping-onboard"].map(path => ({
    path: "/superadmin/" + path,
    Component: ReplacedByOrders,
  })),
  {
    path: "/superadmin",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminDashboard }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminDashboard"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminDashboard />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/users/:id",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminUserDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminUserDetail"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminUserDetail />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/users",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminUsers }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminUsers"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminUsers />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/orders/communication",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminOrderCommunication }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminOrderCommunication"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminOrderCommunication /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/orders/:id",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminOrderDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminOrderDetail"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminOrderDetail />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/orders",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminOrders }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminOrders"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminOrders />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: '/superadmin/schedule',
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminSchedule }] = await Promise.all([import('./components/superadmin/SuperAdminLayout'), import('./pages/superadmin/SuperAdminSchedule')]);
      return { element: <SuperAdminLayout><SuperAdminSchedule /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/statistics",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminStatistics }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminStatistics"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminStatistics />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/tasks",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminTasks }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminTasks"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminTasks /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/tasks/new",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminTaskEditor }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminTasks"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminTaskEditor /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/tasks/:taskId",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminTaskDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminTasks"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminTaskDetail /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/tasks/:taskId/edit",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminTaskEditor }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminTasks"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminTaskEditor /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/manufacturers/submissions",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminFactorySubmissions }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminFactorySubmissions"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminFactorySubmissions />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/manufacturers/:id",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminManufacturerDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminManufacturerDetail"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminManufacturerDetail />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/manufacturers",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminManufacturers }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminManufacturers"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminManufacturers />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/workers",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminWorkers }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminWorkers"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminWorkers /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/workers/:userId",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminWorkerDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminWorkers"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminWorkerDetail /></SuperAdminLayout> };
    },
  },
  {path:'/superadmin/crm/access/:audience/:userId',Component:LegacyCrmAccessRedirect},
  {path:'/superadmin/crm/access/:audience',Component:LegacyCrmAccessRedirect},
  {path:'/superadmin/crm/access',Component:LegacyCrmAccessRedirect},
  {
    path: "/superadmin/crm/bases/:baseId",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRMBase }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminCRMBase"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRMBase />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm/bases/:baseId/measurement-guides",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminMeasurementGuides }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminMeasurementGuides"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminMeasurementGuides />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm/products/:productId",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRMProduct }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminCRMProduct"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRMProduct />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRM }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminCRM"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRM />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/pricing",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminPricing }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminPricing"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminPricing />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/messages",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminMessages }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminMessages"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminMessages />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/feedback",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminFeedback }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminFeedback"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminFeedback /></SuperAdminLayout> };
    },
  },
  {
    path: "/superadmin/notifications",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminNotificationsPage }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminNotificationsPage"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminNotificationsPage />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/settings",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminSettings }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminSettings"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminSettings />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm/measurement-guides",
    lazy: async () => {
      const { Navigate } = await import("react-router");
      return {
        element: <Navigate to="/superadmin/crm/bases/tshirt/measurement-guides" replace />,
      };
    },
  },
  {
    path: "/superadmin/measurement-guides",
    lazy: async () => {
      const { Navigate } = await import("react-router");
      return {
        element: <Navigate to="/superadmin/crm/bases/tshirt/measurement-guides" replace />,
      };
    },
  },
  {
    path: "/lab/asset-drawing",
    lazy: async () => {
      const { AssetDrawingLab } = await import("./pages/AssetDrawingLab");
      return { Component: AssetDrawingLab };
    },
  },
  {
    path: "/manufacturer/onboarding",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerOnboarding }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerOnboarding"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerOnboarding />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {path: '/manufacturer/clients/:code', lazy: async () => { const [{ManufacturerLayout}, {FactoryCustomerHistory}] = await Promise.all([import('./components/manufacturer/ManufacturerLayout'), import('./components/manufacturer/FactoryHistoryOrders')]); return {element:<ManufacturerLayout><FactoryCustomerHistory/></ManufacturerLayout>}; }},
  {path: '/manufacturer/quotations',lazy:async()=>{const[{ManufacturerLayout},{ManufacturerQuotations}]=await Promise.all([import('./components/manufacturer/ManufacturerLayout'),import('./pages/manufacturer/ManufacturerQuotations')]);return{element:<ManufacturerLayout><ManufacturerQuotations/></ManufacturerLayout>};}},
  ...['quotations', 'fulfilment', 'production', 'quality', 'shipping'].map(section => ({
    path: '/manufacturer/' + section + '/:id',
    lazy: async () => { const { OrderPageRedirect } = await import('./pages/manufacturer/OrderPageRedirect'); return { element: <OrderPageRedirect/> }; },
  })),
  ...['production', 'quality', 'shipping'].map(section => ({
    path: '/manufacturer/' + section,
    lazy: async () => { const { StageListRedirect } = await import('./pages/manufacturer/OrderPageRedirect'); return { element: <StageListRedirect/> }; },
  })),
  {
    path: "/manufacturer/orders/:id",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerOrderDetail }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerOrderDetail"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerOrderDetail />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/orders",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerOrders }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerOrders"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerOrders />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: '/manufacturer/fulfilment',
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerFulfilment }] = await Promise.all([
        import('./components/manufacturer/ManufacturerLayout'),
        import('./pages/manufacturer/ManufacturerFulfilment'),
      ]);
      return { element: <ManufacturerLayout><ManufacturerFulfilment/></ManufacturerLayout> };
    },
  },
  { path: '/manufacturer/capacity', element: <Navigate to="/manufacturer/schedule?view=capacity" replace /> },
  {
    path: '/manufacturer/schedule',
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerSchedule }] = await Promise.all([import('./components/manufacturer/ManufacturerLayout'), import('./pages/manufacturer/ManufacturerSchedule')]);
      return { element: <ManufacturerLayout><ManufacturerSchedule /></ManufacturerLayout> };
    },
  },
  {
    path: '/manufacturer/settings/lines',
    lazy: async () => {
      const [{ ManufacturerLayout }, { CapacityLinesSettings }] = await Promise.all([import('./components/manufacturer/ManufacturerLayout'), import('./pages/manufacturer/CapacityLinesSettings')]);
      return { element: <ManufacturerLayout><CapacityLinesSettings /></ManufacturerLayout> };
    },
  },
  {
    path: '/manufacturer/settings/materials',
    lazy: async () => {
      const [{ ManufacturerLayout }, { MaterialsSettings }] = await Promise.all([import('./components/manufacturer/ManufacturerLayout'), import('./pages/manufacturer/MaterialsSettings')]);
      return { element: <ManufacturerLayout><MaterialsSettings /></ManufacturerLayout> };
    },
  },
  { path: '/manufacturer/materials', element: <Navigate to="/manufacturer/settings/materials" replace /> },
  // Keep old Operations bookmarks and notification links usable.
  ...['portfolio', 'verification', 'settings/products', 'settings/logistics',
    'settings/production-timeline', 'settings/shipping', 'settings/profile'].map(section => ({
    path: '/manufacturer/' + section,
    element: <Navigate to="/manufacturer/settings" replace />,
  })),
  {
    path: "/manufacturer/statistics",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerStatistics }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerStatistics"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerStatistics />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/team",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerTeam }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerTeam"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerTeam />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/messages",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerMessages }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerMessages"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerMessages />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/notifications",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerNotifications }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerNotifications"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerNotifications />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/settings/:section?",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerSettings }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerSettings"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerSettings />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerDashboard }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerDashboard"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerDashboard />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/lab",
    lazy: async () => {
      const { LabIndex } = await import("./pages/lab/LabIndex");
      return { Component: LabIndex };
    },
  },
  {
    path: "/lab/garment-json",
    lazy: async () => {
      const { GarmentJsonLab } = await import("./pages/lab/GarmentJsonLab");
      return { Component: GarmentJsonLab };
    },
  },
  {
    path: "/lab/create-designs",
    lazy: async () => {
      const { CreateDesignsLab } = await import("./pages/lab/CreateDesignsLab");
      return { Component: CreateDesignsLab };
    },
  },
  {
    path: "/lab/sleeve-color",
    lazy: async () => {
      const { SleeveColorLab } = await import("./pages/lab/SleeveColorLab");
      return { Component: SleeveColorLab };
    },
  },
  { path: "/create/manufacturer", element: <Moved to="/studio/manufacturer" /> },
  {
    path: "*",
    Component: NotFound,
  }
]))));

// Apply the portal palette before lazy routes render and on client navigation.
function applyPortalPalette(pathname: string) {
  document.documentElement.toggleAttribute('data-light-portal', /^\/(superadmin|manufacturer)(\/|$)/.test(pathname));
}

applyPortalPalette(router.state.location.pathname);
router.subscribe(({ location }) => applyPortalPalette(location.pathname));
