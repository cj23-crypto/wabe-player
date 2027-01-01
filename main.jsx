import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import Wallpaper from "./Wallpaper.jsx";
import Mini from "./Mini.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {location.hash === "#wallpaper" ? <Wallpaper /> : location.hash === "#mini" ? <Mini /> : <App />}
  </React.StrictMode>
);
