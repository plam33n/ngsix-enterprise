import React from "react";
import ReactDOM from "react-dom/client";
import { EuiProvider } from "@elastic/eui";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <EuiProvider colorMode="light">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </EuiProvider>
  </React.StrictMode>,
);
