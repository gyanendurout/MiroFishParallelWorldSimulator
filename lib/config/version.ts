// Server-side only: keeps package.json out of client bundles (do not import from client components).
import packageJson from "../../package.json";

export const APP_VERSION: string = packageJson.version;
