/**
 * Every date the web app prints uses this time zone, on the server and in the
 * browser alike. Without it the server (UTC in Docker) and a browser in Paris
 * print different hours and React reports a hydration error (#418).
 */
export const APP_TIME_ZONE = "Europe/Paris";
