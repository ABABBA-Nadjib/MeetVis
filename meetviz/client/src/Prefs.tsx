import Icon from "./Icon";
import { useT } from "./i18n";

/** Theme (dark/light) and language (English/Arabic) switches. Preferences are remembered in localStorage. */
export default function Prefs() {
  const { lang, setLang, theme, setTheme, t } = useT();
  const label = theme === "dark" ? t("Switch to light mode") : t("Switch to dark mode");
  return (
    <div className="prefs">
      <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={label} title={label}><Icon name={theme === "dark" ? "sun" : "moon"} size={17} /></button>
      <button className="icon-btn lang" onClick={() => setLang(lang === "en" ? "ar" : "en")} aria-label={t("Switch language")} title={t("Switch language")}><Icon name="globe" size={16} />{lang === "en" ? "عربي" : "EN"}</button>
    </div>
  );
}
