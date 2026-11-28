import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { applyPageMeta, resolvePageMeta } from "../utils/pageMeta";
import {
  formatDepartmentDisplayName,
  getDepartmentNameFromRoute,
  subscribeDepartmentCatalog,
} from "../utils/routeObject";
import { getUser } from "../utils/getUser";

const resolveDepartmentLabel = (slug) => {
  const fromCatalog = getDepartmentNameFromRoute(slug);
  if (fromCatalog) return formatDepartmentDisplayName(fromCatalog);

  // Before /api/departments finishes loading, fall back to the signed-in user's
  // own route/department so their tab title is accurate on first paint.
  const user = getUser();
  const userRoute = String(user?.route || "").replace(/^\//, "").toLowerCase();
  if (userRoute && userRoute === String(slug || "").replace(/^\//, "").toLowerCase() && user?.department) {
    return formatDepartmentDisplayName(user.department);
  }
  return "";
};

/**
 * Route-aware head manager that updates document.title, description,
 * theme-color, Open Graph, and Twitter Card metadata on every navigation
 * and whenever the live departments catalog loads or updates.
 */
export default function PageMeta() {
  const { pathname } = useLocation();
  const [catalogVersion, setCatalogVersion] = useState(0);

  useEffect(() => {
    return subscribeDepartmentCatalog(() => {
      setCatalogVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "";
    const meta = resolvePageMeta(pathname, hostname, resolveDepartmentLabel);
    applyPageMeta(meta, pathname);
  }, [pathname, catalogVersion]);

  return null;
}
