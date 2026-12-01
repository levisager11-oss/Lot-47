import { render } from "preact";
import { App } from "./app";
import { lang } from "./i18n";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/fraunces/latin-900.css";
import "@fontsource/schibsted-grotesk/latin-500.css";
import "@fontsource/schibsted-grotesk/latin-700.css";
import "@fontsource/schibsted-grotesk/latin-800.css";
import "./style.css";

document.documentElement.lang = lang();
const root = document.getElementById("app")!;
const params = new URLSearchParams(location.search);
// ?record=1: the game plays itself for a promo video (record.ts). Everyone else gets the game.
if (params.get("record") === "1") void import("./record").then((r) => r.record(params, (start) => render(<App record={start} />, root)));
else render(<App />, root);
