import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { SessionProvider } from "./lib/session";
import { ToastProvider } from "./lib/toast";
import { SavedProvider } from "./lib/saved";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <SessionProvider>
      <ToastProvider>
        <SavedProvider>
          <App />
        </SavedProvider>
      </ToastProvider>
    </SessionProvider>
  </BrowserRouter>,
);
