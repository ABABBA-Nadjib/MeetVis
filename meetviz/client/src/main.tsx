import { createRoot } from "react-dom/client";
import App from "./App";
import { PrefsProvider } from "./i18n";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<PrefsProvider><App /></PrefsProvider>);
