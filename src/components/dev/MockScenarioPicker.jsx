import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { SCENARIO_OPTIONS, getScenario, resetMocks, setScenario } from "../../mocks/scenarios";
import { MOCK_TOKEN, MOCK_USER } from "../../mocks/workerSelfService";
import { stashLeadershipSession } from "../../mocks/workspaces";
import { persistSession } from "../../utils/authSession";

/**
 * Dev-only control for switching the state each mocked endpoint returns.
 * App mounts it only when REACT_APP_USE_MOCKS is "true".
 */
export default function MockScenarioPicker() {
  const [open, setOpen] = useState(false);
  const [scenario, setLocal] = useState(getScenario);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const refresh = () => {
    setLocal(getScenario());
    queryClient.resetQueries();
  };

  const go = (path) => {
    setOpen(false);
    navigate(path);
  };

  return (
    <div className="fixed bottom-3 right-3 z-50 text-sm">
      {open && (
        <div
          id="mock-panel"
          className="mb-2 max-h-[70vh] w-64 space-y-3 overflow-y-auto overscroll-contain rounded-md border border-ink-900 bg-white p-3 shadow-lg"
        >
          {Object.entries(SCENARIO_OPTIONS).map(([key, { label, options }]) => (
            <label key={key} className="block">
              <span className="qc-label">{label}</span>
              <select
                value={scenario[key]}
                onChange={(event) => {
                  setScenario({ [key]: event.target.value });
                  refresh();
                }}
                className="qc-input"
              >
                {options.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="grid gap-2">
            <button type="button" className="qc-btn-secondary" onClick={() => go("/activate/demo-token")}>
              Open invitation link
            </button>
            <button
              type="button"
              className="qc-btn-secondary"
              onClick={() => {
                stashLeadershipSession();
                persistSession(MOCK_TOKEN, MOCK_USER, { permissionLevel: "WORKER" });
                queryClient.clear();
                go("/me");
              }}
            >
              Sign in as worker
            </button>
            <button
              type="button"
              className="qc-btn-ghost"
              onClick={() => {
                resetMocks();
                refresh();
              }}
            >
              Reset
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mock-panel"
        onClick={() => setOpen((value) => !value)}
        className="ml-auto flex min-h-touch items-center rounded-md border border-ink-900 bg-mustard-50 px-3 font-mono text-2xs uppercase tracking-tag text-ink-900"
      >
        Mock data
      </button>
    </div>
  );
}
