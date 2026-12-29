import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import Wallpaper from "./Wallpaper.jsx";
import Mini from "./Mini.jsx";
import { runAiJob } from "./aiJob.js";

if (location.hash === "#ai") runAiJob(); // ventana escondida, sin interfaz
else ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {location.hash === "#wallpaper" ? <Wallpaper /> : location.hash === "#mini" ? <Mini /> : <App />}
  </React.StrictMode>
);
