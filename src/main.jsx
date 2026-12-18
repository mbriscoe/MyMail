import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./style.css";

// Apply the saved appearance before the first React render.
try {
  document.documentElement.dataset.theme =
    JSON.parse(localStorage.getItem("mymail-dark")) === true ? "dark" : "light";
} catch {
  document.documentElement.dataset.theme = "light";
}

createRoot(document.getElementById("root")).render(<App />);
