import React, { useMemo } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getAccessToken, getSessionUser } from "../utils/authSession";
import { WORKER_HOME_PATH, getPostLoginPath } from "../utils/routeObject";

const isWorkerPath = (pathname) =>
  pathname === WORKER_HOME_PATH || pathname.startsWith(`${WORKER_HOME_PATH}/`);

/**
 * Signed-in pages only, and only the ones the active workspace covers: the
 * Worker workspace has the /me pages, every other role has the rest. A page
 * outside the workspace sends the user to their own home. The server enforces
 * the same split, this only keeps people off screens that would fail.
 */
const PrivateRoute = ({ children }) => {
  const location = useLocation();
  const authUser = useMemo(
    () => (getAccessToken() ? getSessionUser() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-read the session on navigation
    [location.pathname, location.search]
  );

  if (!authUser) {
    return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}${location.hash}` }} replace />;
  }

  const isWorker = String(authUser.permissionLevel || "").toUpperCase() === "WORKER";
  if (isWorker !== isWorkerPath(location.pathname)) {
    return <Navigate to={getPostLoginPath(authUser)} replace />;
  }

  return <>{children}</>;
};

export default PrivateRoute;
