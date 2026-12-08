import { createBrowserRouter, Navigate, useLocation, useParams, type RouteObject } from "react-router";
import { PageLoadingFallback } from "./components/PageLoadingFallback";
import { BuilderLoadingFallback } from "./components/builder/BuilderLoadingFallback";
import { NotFound } from "./pages/NotFound";
import { SidebarLayout } from "./components/SidebarLayout";

/** Old paths keep working: they forward to the new address with the query string intact. */
/** Artwork Studio's own address. The studio runs in the Builder's Asset Workspace, without the garment. */
function ArtworkStudio() {
  const { assetId } = useParams();
  const { state } = useLocation();
  return <Navigate to={`/builder/ts-001?builder=redesign&section=artwork&asset=${encodeURIComponent(assetId ?? 'new')}`} state={state} replace />;
}

function Moved({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={to + search + hash} replace />;
}

/** Every route shows the Ceriga loader while its code loads on a cold start, never a blank page. */
function withLoader(routes: RouteObject[]): RouteObject[] {
  return routes.map((route) => (route.HydrateFallback || route.hydrateFallbackElement ? route : { ...route, HydrateFallback: PageLoadingFallback }));
}

export const router = createBrowserRouter(withLoader([
 { path: "/artwork", Component: ArtworkStudio },
 { path: "/artwork/:assetId", Component: ArtworkStudio },
 {path:"/artwork-studies",lazy:async()=>{const{ArtworkStudies}=await import("./pages/ArtworkStudies");return{Component:ArtworkStudies}}},
  ...(import.meta.env.DEV ? [{ path: '/garment-import-review', lazy: async () => ({ Component: (await import('./pages/GarmentImportReview')).GarmentImportReview }) }] : []),
  ...(import.meta.env.DEV ? [{ path: '/dev/clean-projects', lazy: async () => ({ Component: (await import('./pages/dev/CleanProjects')).CleanProjects }) }] : []),
  ...(import.meta.env.DEV ? [{ path: '/dev/builder-primitives', lazy: async () => ({ Component: (await import('./pages/dev/BuilderPrimitives')).BuilderPrimitives }) }] : []),
  {
    path: "/",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/Home")).Home }),
  },
  {
    path: "/s/:token",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/SharedView")).SharedView }),
  },
  {
    path: "/features",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/Features")).Features }),
  },
  {
    path: "/how-it-works",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/HowItWorks")).HowItWorks }),
  },
  {
    path: "/pricing",
    HydrateFallback: PageLoadingFallback,
    lazy: async () => ({ Component: (await import("./pages/PricingPage")).PricingPage }),
  },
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
    path: "/superadmin/orders/review",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminOrderReviewQueue }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminOrderReviewQueue"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminOrderReviewQueue />
          </SuperAdminLayout>
        ),
      };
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
    path: "/superadmin/statistics/:section",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminStatisticsDetail }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/statistics/SuperAdminStatisticsDetail"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminStatisticsDetail />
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
      const [{ SuperAdminLayout }, { SuperAdminAssignmentConsole }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/SuperAdminAssignmentConsole"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminAssignmentConsole />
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
    path: "/superadmin/crm/access/:audience/:userId",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRMAccessProfile }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/crm/SuperAdminCRMAccessProfile"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRMAccessProfile />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm/access/:audience",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRMAccessList }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/crm/SuperAdminCRMAccessList"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRMAccessList />
          </SuperAdminLayout>
        ),
      };
    },
  },
  {
    path: "/superadmin/crm/access",
    lazy: async () => {
      const [{ SuperAdminLayout }, { SuperAdminCRMAccess }] = await Promise.all([
        import("./components/superadmin/SuperAdminLayout"),
        import("./pages/superadmin/crm/SuperAdminCRMAccess"),
      ]);
      return {
        element: (
          <SuperAdminLayout>
            <SuperAdminCRMAccess />
          </SuperAdminLayout>
        ),
      };
    },
  },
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
    path: "/superadmin/measurement-guides",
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
      const [{ ManufacturerLayout }, { ManufacturerShipping }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerShipping"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerShipping />
          </ManufacturerLayout>
        ),
      };
    },
  },
  {
    path: "/manufacturer/production",
    lazy: async () => {
      const [{ ManufacturerLayout }, { ManufacturerProduction }] = await Promise.all([
        import("./components/manufacturer/ManufacturerLayout"),
        import("./pages/manufacturer/ManufacturerProduction"),
      ]);
      return {
        element: (
          <ManufacturerLayout>
            <ManufacturerProduction />
          </ManufacturerLayout>
        ),
      };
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
    path: "/manufacturer/settings",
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
  {
    path: "*",
    Component: NotFound,
  },
]));
