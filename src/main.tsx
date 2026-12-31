import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { bootIntro } from "./site/motion/intro-boot";

// Before the first render, so the home page never shows for a moment before its intro.
bootIntro();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
