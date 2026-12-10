import { createBrowserRouter, Navigate, useLocation, useParams } from "react-router";
import { Home } from "./pages/Home";
import { Features } from "./pages/Features";
import { HowItWorks } from "./pages/HowItWorks";
import { PricingPage } from "./pages/PricingPage";
import { Onboarding } from "./pages/Onboarding";
import { Login } from "./pages/Login";
import { Signup } from "./pages/Signup";
import { NotFound } from "./pages/NotFound";
import { RouteError } from "./components/RouteError";
import type { RouteObject } from "react-router";

/** Every top-level route gets a recoverable error screen; stale lazy page files reload once automatically. */
function withRouteErrors(routes: RouteObject[]): RouteObject[] {
  return routes.map(route => (route.errorElement || route.ErrorBoundary ? route : { ...route, errorElement: <RouteError /> }) as RouteObject);
}

/** Keep query string when renaming routes (e.g. /studio/manufacturer?productId=). */
function RedirectPreserveSearch({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} replace />;
}

function LegacyPriceReviewRedirect() {
  const { search, hash, state } = useLocation();
  const params = new URLSearchParams(search);
  params.set('view', 'pricing');
  if (!params.has('order') && typeof state?.startOrderId === 'string') {
    params.set('order', state.startOrderId);
  }
  return <Navigate to={`/superadmin/assignment?${params}${hash}`} replace />;
}

function LegacyCrmAccessRedirect(){const{audience,userId}=useParams();return <Navigate replace to={audience==='manufacturers'?'/superadmin/manufacturers':userId?(audience==='workers'?'/superadmin/workers/'+userId:'/superadmin/users/'+userId):'/superadmin/workers/roles'}/>;}
export const router = createBrowserRouter(withRouteErrors([
  {path:'/worker-invite',lazy:async()=>{const{WorkerInvitation}=await import('./pages/WorkerInvitation');return{Component:WorkerInvitation};}},
  ...['/worker','/worker/:page','/worker/orders/:orderId','/worker/quality/:orderId','/worker/workers/roles'].map(path=>({path,lazy:async()=>{const{WorkerWorkspace}=await import('./pages/WorkerWorkspace');return{Component:WorkerWorkspace};}})),
  {path:'/superadmin/workers/roles',lazy:async()=>{const[{SuperAdminLayout},{SuperAdminWorkerRoles}]=await Promise.all([import('./components/superadmin/SuperAdminLayout'),import('./pages/superadmin/SuperAdminWorkers')]);return{element:<SuperAdminLayout><SuperAdminWorkerRoles/></SuperAdminLayout>};}},
  {path:"/team-password",lazy:async()=>{const{TeamPasswordSetup}=await import("./pages/TeamPasswordSetup");return{Component:TeamPasswordSetup};}},
  {path:"/team-invite",lazy:async()=>{const{TeamInvitation}=await import("./pages/TeamInvitation");return{Component:TeamInvitation};}},
  {
    path: "/messages",
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: "/",
    Component: Home,
  },
  {
    path: "/features",
    Component: Features,
  },
  {
    path: "/how-it-works",
    Component: HowItWorks,
  },
  {
    path: "/pricing",
    Component: PricingPage,
  },
  {
    path: "/onboarding",
    Component: Onboarding,
  },
  {
    path: "/login",
    Component: Login,
  },
  {
    path: "/signup",
    Component: Signup,
  },
  {
    path: "/manufacturer/login",
    Component: Login,
  },
  {
    path: "/manufacturer/signup",
    Component: Signup,
  },
  {
    path: "/reset-password",
    lazy: async () => {
      const { ResetPassword } = await import("./pages/ResetPassword");
      return { Component: ResetPassword };
    },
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
    path: "/notifications",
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
    path: "/catalog",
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
    lazy: async () => {
      const { Builder } = await import("./pages/Builder");
      return { Component: Builder };
    },
  },
  {
    path: "/projects",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Projects }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Projects"),
      ]);
      return {
        element: (
          <Layout>
            <Projects />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/drafts",
    element: <Navigate to="/projects" replace />,
  },
  {
    path: "/create",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { Create }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/Create"),
      ]);
      return {
        element: (
          <Layout>
            <Create />
          </Layout>
        ),
      };
    },
  },
  {
    path: "/create/manufacturer",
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
  {
    path: "/studio",
    element: <RedirectPreserveSearch to="/create" />,
  },
  {
    path: "/studio/manufacturer",
    element: <RedirectPreserveSearch to="/create/manufacturer" />,
  },
  {
    path: "/packaging",
    lazy: async () => {
      const [{ SidebarLayout: Layout }, { PackagingOnly }] = await Promise.all([
        import("./components/SidebarLayout"),
        import("./pages/PackagingOnly"),
      ]);
      return {
        element: (
          <Layout>
            <PackagingOnly />
          </Layout>
        ),
      };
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
    path: "/orders/:id/checkout/:optionId",
    lazy: async () => {
      const { OrderCheckout } = await import("./pages/OrderCheckout");
      return { element: <OrderCheckout /> };
    },
  },
  ...["/orders/:id", "/orders/:id/fulfilment"].map(path => ({
    path,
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
  })),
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
    path: "/superadmin/quality-control",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminProductionReview }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminProductionReview"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminProductionReview /></SuperAdminLayout> };
    },
  },
  ...["/superadmin/quality-control/:orderId", "/superadmin/assignment/quality/:orderId"].map(path => ({
    path,
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminProductionReview }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminProductionReview"),
      ]);
      return { element: <SuperAdminLayout><SuperAdminProductionReview /></SuperAdminLayout> };
    },
  })),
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
    path: "/superadmin/orders/review",
    element: <LegacyPriceReviewRedirect />,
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
    path: "/superadmin/time-off",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminTimeOff }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminTimeOff"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminTimeOff />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/assignment",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminProductionReview }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminProductionReview"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminProductionReview />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/shipping-onboard",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminShippingOnboard }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminShippingOnboard"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminShippingOnboard />
          </SuperAdminLayout>
        ),
      };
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
  {path: '/manufacturer/quotations/:id',lazy:async()=>{const[{ManufacturerLayout},{ManufacturerQuotations}]=await Promise.all([import('./components/manufacturer/ManufacturerLayout'),import('./pages/manufacturer/ManufacturerQuotations')]);return{element:<ManufacturerLayout><ManufacturerQuotations/></ManufacturerLayout>};}},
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
    path: "/manufacturer/materials",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerMaterials }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerMaterials"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerMaterials />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/shipping",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  {
    path: "/manufacturer/quality",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  {
    path: "/manufacturer/quality/:orderId",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  {
    path: "/manufacturer/shipping/:orderId",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  ...['/manufacturer/fulfilment', '/manufacturer/fulfilment/:orderId'].map(path => ({
    path,
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerFulfilment }] = await Promise.all([
        import('./components/manufacturer/ManufacturerLayout'),
        import('./pages/manufacturer/ManufacturerFulfilment'),
      ]);
      return { element: <ManufacturerLayout><ManufacturerFulfilment/></ManufacturerLayout> };
    },
  })),
  {
    path: "/manufacturer/production/:orderId",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  {
    path: "/manufacturer/production",
    lazy: async () => {
      const { LegacyFulfilmentRoute } = await import('./pages/manufacturer/ManufacturerFulfilment');
      return { element: <LegacyFulfilmentRoute/> };
    },
  },
  {
    path: "/manufacturer/capacity",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerCapacity }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerCapacity"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerCapacity />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/portfolio",
    element: <RedirectPreserveSearch to="/manufacturer/settings/profile" />,
  },
  {
    path: "/manufacturer/verification",
    element: <Navigate to="/manufacturer/settings/profile?view=certifications" replace />,
  },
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
  {
    path: "*",
    Component: NotFound,
  },
]));

// Apply the portal palette before lazy routes render and on client navigation.
function applyPortalPalette(pathname: string) {
  document.documentElement.toggleAttribute('data-light-portal', /^\/(superadmin|manufacturer)(\/|$)/.test(pathname));
}

applyPortalPalette(router.state.location.pathname);
router.subscribe(({ location }) => applyPortalPalette(location.pathname));
