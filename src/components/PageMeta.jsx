import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { applyPageMeta, resolvePageMeta } from "../utils/pageMeta";
import { formatDepartmentDisplayName, getDepartmentNameFromRoute } from "../utils/routeObject";

const resolveDepartmentLabel = (slug) => {
  const name = getDepartmentNameFromRoute(slug);
  return name ? formatDepartmentDisplayName(name) : "";
};

/**
 * Route-aware head manager that updates document.title, description,
 * theme-color, Open Graph, and Twitter Card metadata on every navigation.
 */
export default function PageMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "";
    const meta = resolvePageMeta(pathname, hostname, resolveDepartmentLabel);
    applyPageMeta(meta, pathname);
  }, [pathname]);

  return null;
}
