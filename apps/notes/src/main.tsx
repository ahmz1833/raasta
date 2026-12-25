import "./index.css";
import { Settings } from "./Settings";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <Settings>
    <App />
  </Settings>,
);
