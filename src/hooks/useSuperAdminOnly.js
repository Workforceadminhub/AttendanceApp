import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { getUserRole } from "../utils/getUserRole";
import { getPostLoginPath } from "../utils/routeObject";

/** Sends anyone who is not a Super Admin back to their own home. Returns whether to render. */
export function useSuperAdminOnly() {
  const navigate = useNavigate();
  const { isSuperAdmin, user } = getUserRole();
  useEffect(() => {
    if (!isSuperAdmin) {
      toast.error("You do not have permission to open this page.");
      navigate(getPostLoginPath(user), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, navigate]);
  return isSuperAdmin;
}
