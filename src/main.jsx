import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { MODULES } from "./data/modules.js";
import { validateModules } from "./data/validateModules.js";
import "./index.css";

// Log mistakes in modules.js to the console during development
if (import.meta.env.DEV) validateModules(MODULES);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
